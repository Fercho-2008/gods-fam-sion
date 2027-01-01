import { readyPieces, speakable, splitSentences } from '../shared/voice'
import { applySink, micConstraints } from './audioDevices'

/** Volumen actual (0–1) que mueve la esfera y las barras: de la voz de S.I.O.N. o del micrófono. */
export const level = { v: 0, source: 'none' as 'none' | 'sion' | 'mic' }

let ctx: AudioContext | null = null
const audio = () => (ctx ??= new AudioContext())

function meter(an: AnalyserNode, source: 'sion' | 'mic', alive: () => boolean) {
  const buf = new Uint8Array(an.fftSize)
  const tick = () => {
    if (!alive()) {
      if (level.source === source) level.v = 0
      return
    }
    an.getByteTimeDomainData(buf)
    let sum = 0
    for (const b of buf) sum += ((b - 128) / 128) ** 2
    level.v = Math.min(1, Math.sqrt(sum / buf.length) * 3.2)
    level.source = source
    setTimeout(tick, 33) // ~30 veces/s basta
  }
  tick()
}

// ---------- hablar ----------
let speakToken = 0
let current: AudioBufferSourceNode | null = null

/** Para de hablar al momento (p. ej. cuando el usuario empieza a hablar). */
export function stopSpeaking(): void {
  speakToken++
  try {
    current?.stop()
  } catch {
    /* ya parado */
  }
  current = null
}

/** Lee el texto frase a frase: pide la siguiente mientras suena la actual para que no haya pausas. */
export async function speakText(text: string, onError: (e: string) => void): Promise<void> {
  // nunca se queda colgado en «Respondiendo…»: cualquier fallo de audio termina la lectura
  try {
    await speakInner(text, onError)
  } catch (e) {
    onError('No he podido leer la respuesta en voz alta: ' + (e instanceof Error ? e.message : String(e)))
  }
}

/** Espera como mucho `ms`; si no, sigue (para no quedarse colgado). */
const atMost = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<void>((r) => setTimeout(r, ms))])

/** qué voz está hablando (o habló la última): Fish Audio, Inworld, Cartesia o Álvaro. La interfaz lo enseña. */
let voiceBy = ''
const byListeners = new Set<(v: string) => void>()
export const currentVoice = () => voiceBy
export function onVoiceBy(f: (v: string) => void): () => void {
  byListeners.add(f)
  return () => void byListeners.delete(f)
}

async function speakInner(text: string, onError: (e: string) => void): Promise<void> {
  stopSpeaking()
  const token = speakToken
  const parts = splitSentences(text)
  if (!parts.length) return
  const ac = audio()
  // con el programa en segundo plano, Chromium puede dejar el audio «suspendido» y resume() no acabar nunca
  if (ac.state === 'suspended') await atMost(ac.resume(), 1500)
  if (ac.state !== 'running') return onError('Windows no deja sonar el audio ahora mismo; la respuesta está escrita.')
  await atMost(applySink(ac), 1500) // por el altavoz elegido en Ajustes
  // pide dos frases a la vez (la voz las prepara en paralelo) y luego siempre una por delante
  const asked: Promise<Awaited<ReturnType<typeof window.sion.speak>>>[] = parts.slice(0, 2).map((p) => window.sion.speak(p))
  for (let i = 0; i < parts.length; i++) {
    const r = await asked[i]
    if (token !== speakToken) return
    if (i + 2 < parts.length) asked[i + 2] = window.sion.speak(parts[i + 2])
    if (!r.ok) return onError(r.error)
    if (r.by && r.by !== voiceBy) {
      voiceBy = r.by
      byListeners.forEach((f) => f(voiceBy))
    }
    const buf = await ac.decodeAudioData(r.mp3.slice().buffer)
    if (token !== speakToken) return
    await new Promise<void>((done) => {
      const src = ac.createBufferSource()
      const an = ac.createAnalyser()
      an.fftSize = 512
      src.buffer = buf
      src.connect(an).connect(ac.destination)
      current = src
      let playing = true
      const finish = () => {
        if (!playing) return
        playing = false
        clearTimeout(guard)
        done()
      }
      src.onended = finish
      // por si el audio no avisa al terminar: como mucho, lo que dura la frase + 2 s
      const guard = setTimeout(finish, buf.duration * 1000 + 2000)
      meter(an, 'sion', () => playing && token === speakToken)
      src.start()
    })
  }
}

type Spoken = Awaited<ReturnType<typeof window.sion.speak>>

/**
 * Habla MIENTRAS el cerebro escribe: cada vez que llega más texto (push) pide la voz de los trozos ya listos
 * (readyPieces: el primero puede cortarse en una coma) y los va sonando en orden, sin esperar a la respuesta entera.
 * Escape / stopSpeaking() lo para como a cualquier otra lectura.
 */
export class StreamSpeaker {
  private token = 0
  private asked: Promise<Spoken>[] = []
  private taken = 0
  private seen = ''
  private closed = false
  private wake: (() => void) | null = null
  private loop: Promise<void> | null = null
  constructor(
    private onError: (e: string) => void,
    private onStart: () => void
  ) {
    stopSpeaking()
    this.token = speakToken
  }

  private get alive() {
    return this.token === speakToken
  }

  /** ¿Ha empezado ya a pedir o sonar algo? */
  get started(): boolean {
    return this.asked.length > 0
  }

  /** Llega más texto (el texto COMPLETO hasta ahora, no solo lo nuevo). */
  push(full: string, final = false): void {
    if (!this.alive || this.closed) return
    // si el cerebro cambia lo ya escrito (no debería), se deja de leer por aquí y no se repite nada
    if (!full.startsWith(this.seen.slice(0, this.taken))) return void this.close()
    this.seen = full
    const { pieces, upto } = readyPieces(full, this.taken, final)
    this.taken = upto
    if (!pieces.length) return
    for (const p of pieces) this.asked.push(window.sion.speak(speakable(p))) // «Sion», «God's Fam»… como en la lectura normal
    if (!this.loop) {
      this.onStart()
      this.loop = this.play().catch((e) => this.onError('No he podido leer la respuesta en voz alta: ' + (e instanceof Error ? e.message : String(e))))
    }
    this.wake?.()
  }

  /** Ya no llegará más texto. Devuelve cuando termina de hablar. */
  async end(final: string): Promise<void> {
    this.push(final, true)
    this.close()
    await this.loop
  }

  /** Deja de aceptar texto (lo que ya suena, acaba). */
  close(): void {
    this.closed = true
    this.wake?.()
  }

  private async play(): Promise<void> {
    const ac = audio()
    if (ac.state === 'suspended') await atMost(ac.resume(), 1500)
    if (ac.state !== 'running') return this.onError('Windows no deja sonar el audio ahora mismo; la respuesta está escrita.')
    await atMost(applySink(ac), 1500)
    for (let i = 0; ; ) {
      if (!this.alive) return
      if (i >= this.asked.length) {
        if (this.closed) return
        await new Promise<void>((r) => (this.wake = r))
        this.wake = null
        continue
      }
      const r = await this.asked[i++]
      if (!this.alive) return
      if (!r.ok) return this.onError(r.error)
      if (r.by && r.by !== voiceBy) {
        voiceBy = r.by
        byListeners.forEach((f) => f(voiceBy))
      }
      const buf = await ac.decodeAudioData(r.mp3.slice().buffer)
      if (!this.alive) return
      await playBuffer(ac, buf, this.token)
    }
  }
}

/** Suena un audio ya decodificado; vuelve al terminar (o si no avisa, lo que dura + 2 s). */
function playBuffer(ac: AudioContext, buf: AudioBuffer, token: number): Promise<void> {
  return new Promise<void>((done) => {
    const src = ac.createBufferSource()
    const an = ac.createAnalyser()
    an.fftSize = 512
    src.buffer = buf
    src.connect(an).connect(ac.destination)
    current = src
    let playing = true
    const finish = () => {
      if (!playing) return
      playing = false
      clearTimeout(guard)
      done()
    }
    src.onended = finish
    const guard = setTimeout(finish, buf.duration * 1000 + 2000)
    meter(an, 'sion', () => playing && token === speakToken)
    src.start()
  })
}

/** Reproduce un audio ya hecho (las muestras de Cartesia), por el altavoz elegido. */
export async function playMp3(mp3: Uint8Array): Promise<void> {
  stopSpeaking()
  const token = speakToken
  const ac = audio()
  if (ac.state === 'suspended') await atMost(ac.resume(), 1500)
  await atMost(applySink(ac), 1500)
  const buf = await ac.decodeAudioData(mp3.slice().buffer)
  if (token !== speakToken) return
  await new Promise<void>((done) => {
    const src = ac.createBufferSource()
    const an = ac.createAnalyser()
    an.fftSize = 512
    src.buffer = buf
    src.connect(an).connect(ac.destination)
    current = src
    let playing = true
    const guard = setTimeout(() => src.onended?.(new Event('ended')), buf.duration * 1000 + 2000)
    src.onended = () => {
      if (!playing) return
      playing = false
      clearTimeout(guard)
      done()
    }
    meter(an, 'sion', () => playing && token === speakToken)
    src.start()
  })
}

// ---------- escuchar (solo mientras se pulsa) ----------
export class PushToTalk {
  private rec: MediaRecorder | null = null
  private stream: MediaStream | null = null
  private chunks: Blob[] = []
  private on = false

  get recording(): boolean {
    return this.on
  }

  async start(): Promise<void> {
    if (this.on) return
    stopSpeaking()
    this.on = true
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: await micConstraints({ echoCancellation: true, noiseSuppression: true, channelCount: 1 }) })
    if (!this.on) return this.release() // soltó antes de que se abriera el micrófono
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm'
    this.rec = new MediaRecorder(this.stream, { mimeType: mime, audioBitsPerSecond: 32000 })
    this.chunks = []
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data)
    this.rec.start(250)
    const ac = audio()
    const an = ac.createAnalyser()
    an.fftSize = 512
    ac.createMediaStreamSource(this.stream).connect(an)
    meter(an, 'mic', () => this.on)
  }

  /** Suelta: deja de grabar, cierra el micrófono y devuelve el audio. */
  async stop(): Promise<{ data: Uint8Array; mime: string } | null> {
    if (!this.on) return null
    this.on = false
    const rec = this.rec
    if (!rec) {
      this.release()
      return null
    }
    await new Promise<void>((res) => {
      rec.onstop = () => res()
      rec.stop()
    })
    this.release()
    const blob = new Blob(this.chunks, { type: rec.mimeType })
    return { data: new Uint8Array(await blob.arrayBuffer()), mime: rec.mimeType }
  }

  /** Escape: deja de grabar y tira lo grabado (no se manda nada). */
  cancel(): void {
    if (!this.on) return
    this.on = false
    try { this.rec?.stop() } catch { /* ya parado */ }
    this.chunks = []
    this.release()
  }

  private release(): void {
    this.stream?.getTracks().forEach((t) => t.stop()) // apaga el micrófono (se apaga el piloto)
    this.stream = null
    this.rec = null
  }
}
