import { tuneSamples } from '../shared/tune'
import { breathSplit, forVoice, pauseAfter, readyPieces, speakable, splitSentences, trimBounds } from '../shared/voice'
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
/** trozos ya programados para sonar (se encadenan sin huecos): Escape los para todos */
const scheduled = new Set<AudioBufferSourceNode>()

/** lo que se está leyendo y por qué trozo va (para «continúa» tras cortarle; Fase B) */
let progress: { texts: string[]; at: number; when: number } | null = null
let interrupted: string[] | null = null
/** Lo que faltaba por decir cuando le cortaron (desde el trozo que sonaba), una sola vez. */
export function takeInterrupted(): string | null {
  const r = interrupted?.join(' ').trim() || null
  interrupted = null
  return r
}

/** Para de hablar al momento (p. ej. cuando el usuario empieza a hablar). */
export function stopSpeaking(): void {
  if (progress && ctx) {
    // el trozo programado aún no ha empezado a sonar: se retoma desde el anterior (el que sonaba)
    const from = ctx.currentTime < progress.when ? progress.at - 1 : progress.at
    const rest = progress.texts.slice(Math.max(0, from))
    interrupted = rest.length ? rest : null
  }
  progress = null
  speakToken++
  for (const s of [...scheduled, ...(current ? [current] : [])]) {
    try {
      s.stop()
    } catch {
      /* ya parado */
    }
  }
  scheduled.clear()
  current = null
}

/** Lee el texto frase a frase: pide la siguiente mientras suena la actual para que no haya pausas. */
export async function speakText(text: string, onError: (e: string) => void): Promise<void> {
  // nunca se queda colgado en «Respondiendo…»: cualquier fallo de audio termina la lectura
  try {
    const parts = splitSentences(text)
    if (!parts.length) return
    const s = new StreamSpeaker(onError, () => {})
    s.add(parts)
    await s.end()
  } catch (e) {
    onError('No he podido leer la respuesta en voz alta: ' + (e instanceof Error ? e.message : String(e)))
  }
}

/** Espera como mucho `ms`; si no, sigue (para no quedarse colgado). */
const atMost = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<void>((r) => setTimeout(r, ms))])
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, ms)))

/** qué voz está hablando (o habló la última): Fish Audio, Inworld, Cartesia o Álvaro. La interfaz lo enseña. */
let voiceBy = ''
const byListeners = new Set<(v: string) => void>()
export const currentVoice = () => voiceBy
export function onVoiceBy(f: (v: string) => void): () => void {
  byListeners.add(f)
  return () => void byListeners.delete(f)
}

type Prepared = { ok: true; buf: AudioBuffer; by?: string } | { ok: false; error: string }

/** cuántos trozos se piden por delante del que suena (la voz los prepara en paralelo) */
const AHEAD = 3

/**
 * Lee en voz alta trozo a trozo, encadenados SIN huecos: a cada trozo se le quita el silencio que trae la voz al principio
 * y al final (Fish trae ~0,07 s + ~0,2 s) y se pone la pausa que toca según cómo acaba (pauseAfter: coma corta, punto
 * normal, pregunta algo más). El siguiente se pide y se decodifica mientras suena el actual y se programa al milímetro.
 * También habla MIENTRAS el cerebro escribe (push con el texto acumulado; readyPieces decide qué trozos ya se pueden leer).
 * Escape / stopSpeaking() lo para todo.
 */
export class StreamSpeaker {
  private token = 0
  private texts: string[] = []
  private asked: (Promise<Prepared> | undefined)[] = []
  private taken = 0
  private seen = ''
  private closed = false
  private wake: (() => void) | null = null
  private loop: Promise<void> | null = null
  /** el trozo que toca sonar ahora */
  private at = 0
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
    return this.texts.length > 0
  }

  /** Llega más texto del cerebro (el texto COMPLETO hasta ahora, no solo lo nuevo). */
  push(full: string, final = false): void {
    if (!this.alive || this.closed) return
    // si el cerebro cambia lo ya escrito (no debería), se deja de leer por aquí y no se repite nada
    if (!full.startsWith(this.seen.slice(0, this.taken))) return void this.close()
    this.seen = full
    const { pieces, upto } = readyPieces(full, this.taken, final)
    this.taken = upto
    this.add(pieces.map(speakable)) // «Sion», «God's Fam»… como en la lectura normal
  }

  /** Añade trozos ya listos para la voz. */
  add(pieces: string[]): void {
    if (!this.alive || this.closed || !pieces.length) return
    // «;», «—», «:» y las comas de frases largas: trozo aparte con su pausa (breathSplit)
    this.texts.push(...pieces.flatMap(breathSplit).filter((p) => p.trim()))
    // se piden YA (no cuando acabe el trozo que suena): así llegan a tiempo
    for (let k = this.at; k <= this.at + AHEAD; k++) this.ensure(k)
    if (!this.loop) {
      this.onStart()
      this.loop = this.play().catch((e) => this.onError('No he podido leer la respuesta en voz alta: ' + (e instanceof Error ? e.message : String(e))))
    }
    this.wake?.()
  }

  /** Ya no llegará más texto. Devuelve cuando termina de hablar. */
  async end(final?: string): Promise<void> {
    if (final !== undefined) this.push(final, true)
    this.close()
    await this.loop
  }

  /** Deja de aceptar texto (lo que ya suena, acaba). */
  close(): void {
    this.closed = true
    this.wake?.()
  }

  /** pide (y decodifica) el trozo i si aún no se ha pedido */
  private ensure(i: number): void {
    const ac = audio()
    if (i >= this.texts.length || this.asked[i]) return
    // la raya «—» solo marca la pausa (pauseAfter): a la voz NO se le manda, Fish la lee como algo raro (aviso del usuario, 1-1-2027)
    this.asked[i] = window.sion.speak(forVoice(this.texts[i])).then(
      async (r): Promise<Prepared> => (r.ok ? { ok: true, buf: tuned(ac, await ac.decodeAudioData(r.mp3.slice().buffer), r.tune), by: r.by } : r),
      (e): Prepared => ({ ok: false, error: String(e) })
    )
  }

  private async play(): Promise<void> {
    const ac = audio()
    // con el programa en segundo plano, Chromium puede dejar el audio «suspendido» y resume() no acabar nunca
    if (ac.state === 'suspended') await atMost(ac.resume(), 1500)
    if (ac.state !== 'running') return this.onError('Windows no deja sonar el audio ahora mismo; la respuesta está escrita.')
    await atMost(applySink(ac), 1500) // por el altavoz elegido en Ajustes
    let nextAt = 0
    let lastEnd = 0
    for (let i = 0; ; ) {
      if (!this.alive) return
      this.at = i
      for (let k = i; k <= i + AHEAD; k++) this.ensure(k)
      if (i >= this.texts.length) {
        if (this.closed) break
        await new Promise<void>((r) => (this.wake = r))
        this.wake = null
        continue
      }
      const r = (await this.asked[i])!
      if (!this.alive) return
      if (!r.ok) return this.onError(r.error)
      if (r.by && r.by !== voiceBy) {
        voiceBy = r.by
        byListeners.forEach((f) => f(voiceBy))
      }
      const d = r.buf.getChannelData(0)
      const [a, z] = trimBounds(d, r.buf.sampleRate)
      const when = Math.max(ac.currentTime + 0.02, nextAt)
      const dur = Math.max(0.05, (z - a) / r.buf.sampleRate)
      schedule(ac, r.buf, when, a / r.buf.sampleRate, dur, this.token)
      progress = { texts: this.texts, at: i, when }
      lastEnd = when + dur
      nextAt = lastEnd + pauseAfter(this.texts[i])
      i++
      // el siguiente se programa un poco antes de que acabe este (ya pedido y decodificado): sin huecos
      await sleep((lastEnd - 0.3 - ac.currentTime) * 1000)
    }
    // espera a que termine el último trozo
    while (this.alive && ac.currentTime < lastEnd) await sleep(Math.min(200, (lastEnd - ac.currentTime) * 1000 + 10))
    if (this.alive) progress = null // terminó entero: no hay nada que continuar
  }
}

/** Velocidad y tono elegidos para las voces de pago (Ajustes), aplicados al audio recibido (tuneSamples). */
function tuned(ac: AudioContext, buf: AudioBuffer, tune?: { rate: number; semis: number }): AudioBuffer {
  if (!tune || (!tune.rate && !tune.semis)) return buf
  const y = tuneSamples(buf.getChannelData(0), buf.sampleRate, tune.rate, tune.semis)
  const out = ac.createBuffer(1, y.length, buf.sampleRate)
  out.copyToChannel(y as Float32Array<ArrayBuffer>, 0)
  return out
}
/** Programa un trozo para sonar en `when` (reloj del audio), desde `offset` y durante `dur` segundos. */
function schedule(ac: AudioContext, buf: AudioBuffer, when: number, offset: number, dur: number, token: number): void {
  const src = ac.createBufferSource()
  const an = ac.createAnalyser()
  an.fftSize = 512
  src.buffer = buf
  src.connect(an).connect(ac.destination)
  scheduled.add(src)
  src.onended = () => scheduled.delete(src)
  src.start(when, offset, dur)
  // la esfera se mueve con la voz solo mientras suena este trozo
  const waitStart = () => {
    if (token !== speakToken) return
    if (ac.currentTime < when) return void setTimeout(waitStart, 20)
    meter(an, 'sion', () => token === speakToken && ac.currentTime < when + dur)
  }
  waitStart()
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
    const data = new Uint8Array(await blob.arrayBuffer())
    // a WAV 16 kHz mono: lo entienden seguro los dos oídos (Cloudflare no dice si acepta webm)
    try {
      return { data: await toWav16k(data), mime: 'audio/wav' }
    } catch {
      return { data, mime: rec.mimeType }
    }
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

/** Audio grabado (webm/opus) → WAV 16 kHz mono 16 bits. */
async function toWav16k(bytes: Uint8Array): Promise<Uint8Array> {
  const RATE = 16000
  const buf = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(bytes.slice().buffer)
  const n = buf.length
  const mono = new Float32Array(n)
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch)
    for (let i = 0; i < n; i++) mono[i] += d[i] / buf.numberOfChannels
  }
  const out = new DataView(new ArrayBuffer(44 + n * 2))
  const str = (o: number, s: string) => [...s].forEach((ch, i) => out.setUint8(o + i, ch.charCodeAt(0)))
  str(0, 'RIFF')
  out.setUint32(4, 36 + n * 2, true)
  str(8, 'WAVEfmt ')
  out.setUint32(16, 16, true)
  out.setUint16(20, 1, true)
  out.setUint16(22, 1, true)
  out.setUint32(24, RATE, true)
  out.setUint32(28, RATE * 2, true)
  out.setUint16(32, 2, true)
  out.setUint16(34, 16, true)
  str(36, 'data')
  out.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, mono[i])) * 0x7fff, true)
  return new Uint8Array(out.buffer)
}