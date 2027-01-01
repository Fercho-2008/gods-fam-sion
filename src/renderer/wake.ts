/**
 * Escucha de «Oye Sion» (misma técnica que el SION de GOD'S FAM: Vosk en WebAssembly, con gramática cerrada y señuelos).
 * - El reconocimiento es LOCAL: el audio no sale del PC mientras espera la llamada.
 * - Al oír «Oye Sion», guarda lo dicho desde el principio de la frase y sigue grabando hasta que el usuario calla;
 *   ese trozo (y solo ese) se envía a Whisper para entender la orden.
 * - Mientras S.I.O.N. piensa o habla, no escucha (no se oye a sí mismo).
 */
import { WAKE_MIN_CONF, isStopCall, isWakeCall, wakeGrammar } from '../shared/wake'
import { level } from './voice'
import { micConstraints } from './audioDevices'

const RATE = 16000
const FRAME = 4096 // 256 ms
const MAX_BUFFER = RATE * 8 // lo dicho antes de la llamada que se guarda
const MAX_COMMAND = RATE * 15
const QUIET = 0.035 // volumen por debajo del cual es silencio

type VoskModule = typeof import('vosk-browser')
type Model = Awaited<ReturnType<VoskModule['createModel']>>
type Recognizer = InstanceType<Model['KaldiRecognizer']>
interface ResultMsg { result: { text?: string; partial?: string; result?: { word: string; conf: number }[] } }

export interface WakeEvents {
  onWake: () => void
  /** audio WAV de la frase completa («Oye Sion, …») o null si no dijo nada más */
  /** free = lo oyó en la escucha sin «Oye Sion» (tras una respuesta): hay que filtrar lo que no sea el usuario */
  onCommand: (wav: Uint8Array | null, free: boolean) => void
  onError: (msg: string) => void
  /** mientras S.I.O.N. habla, el usuario ha dicho «espera», «cállate», «para», «Sion»… (Fase B: cortarle con palabras) */
  onStop?: () => void
}

export class WakeListener {
  private model: Model | null = null
  private rec: Recognizer | null = null
  private stream: MediaStream | null = null
  private ctx: AudioContext | null = null
  private node: ScriptProcessorNode | null = null
  private buf: Float32Array[] = []
  private bufLen = 0
  private cmd: Float32Array[] | null = null
  private cmdLen = 0
  private heard = false // habló después de la llamada
  private quietFrames = 0
  private sinceWake = 0
  /** fotogramas de espera sin voz antes de rendirse (10 ≈ 2,5 s tras «Oye Sion»; más al esperar una respuesta) */
  private patience = 10
  private free = false
  busy = false
  /** S.I.O.N. está hablando: solo se atiende a «Oye Sion» y a las palabras para cortarle */
  speaking = false

  constructor(private ev: WakeEvents) {}

  get running(): boolean {
    return !!this.stream
  }

  async start(): Promise<void> {
    if (this.stream) return
    try {
      if (!this.model) {
        const bytes = await window.sion.wakeModel()
        if (!bytes) throw new Error('model')
        const vosk = await import('vosk-browser')
        const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/gzip' }))
        try {
          this.model = await vosk.createModel(url, -1)
        } finally {
          URL.revokeObjectURL(url)
        }
      }
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: await micConstraints({ channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }) })
    } catch (e) {
      this.ev.onError(e instanceof Error && e.message === 'model' ? 'Falta el modelo para «Oye Sion».' : 'No puedo abrir el micrófono para «Oye Sion».')
      await this.stop()
      return
    }
    this.ctx = new AudioContext({ sampleRate: RATE })
    const src = this.ctx.createMediaStreamSource(this.stream)
    this.node = this.ctx.createScriptProcessor(FRAME, 1, 1)
    this.node.onaudioprocess = (e) => this.feed(new Float32Array(e.inputBuffer.getChannelData(0)))
    src.connect(this.node)
    const mute = this.ctx.createGain() // el nodo necesita destino; volumen 0: nunca suena el micrófono
    mute.gain.value = 0
    this.node.connect(mute).connect(this.ctx.destination)
    this.newRec()
  }

  private newRec(): void {
    if (!this.model) return
    this.rec?.remove()
    const rec = new this.model.KaldiRecognizer(RATE, JSON.stringify(wakeGrammar()))
    rec.setWords(true)
    rec.on('result', (m) => this.onResult(m as unknown as ResultMsg))
    rec.on('partialresult', (m) => {
      // activación rápida: en cuanto «oye sion» aparece en lo parcial
      const p = ((m as unknown as ResultMsg).result.partial ?? '').replace(/\[unk\]/g, '').trim()
      if (p && isWakeCall(p) && !this.cmd && !this.busy) this.fire()
    })
    this.rec = rec
  }

  private onResult(m: ResultMsg): void {
    const text = m.result.text ?? ''
    if (this.speaking && !this.cmd && isStopCall(text)) {
      const ws = (m.result.result ?? []).filter((w) => w.word !== '[unk]')
      const c = ws.length ? ws.reduce((s, w) => s + w.conf, 0) / ws.length : 0
      if (c >= WAKE_MIN_CONF) {
        this.clearBuf()
        this.ev.onStop?.()
        return
      }
    }
    if (this.cmd || this.busy || !isWakeCall(text)) {
      if (!this.cmd) this.clearBuf()
      return
    }
    const words = (m.result.result ?? []).filter((w) => w.word !== '[unk]').slice(0, 2)
    const conf = words.length ? words.reduce((s, w) => s + w.conf, 0) / words.length : 0
    if (conf >= WAKE_MIN_CONF) this.fire()
    else this.clearBuf()
  }

  private fire(): void {
    this.cmd = [...this.buf] // incluye «oye sion» y lo que ya dijo detrás
    this.cmdLen = this.bufLen
    this.clearBuf()
    this.heard = false
    this.quietFrames = 0
    this.sinceWake = 0
    this.patience = 10
    this.free = false
    this.ev.onWake()
  }

  /**
   * S.I.O.N. acaba de hacer una pregunta: escucha la respuesta SIN «Oye Sion» durante unos segundos
   * (si no contesta, vuelve a esperar la llamada).
   */
  listenNow(seconds = 10): void {
    if (!this.stream) return
    this.busy = false
    this.speaking = false
    this.free = true
    this.cmd = []
    this.cmdLen = 0
    this.clearBuf()
    this.heard = false
    this.quietFrames = 0
    this.sinceWake = 0
    this.patience = Math.round((seconds * RATE) / FRAME)
  }

  private clearBuf(): void {
    this.buf = []
    this.bufLen = 0
  }

  private feed(data: Float32Array): void {
    let sum = 0
    for (let i = 0; i < data.length; i += 4) sum += data[i] * data[i]
    const vol = Math.min(1, Math.sqrt(sum / (data.length / 4)) * 6)
    if (this.cmd) {
      // grabando la orden: termina tras ~1,3 s de silencio (o 2,5 s si no dijo nada más), máx. 15 s
      level.v = vol
      level.source = 'mic'
      this.cmd.push(data)
      this.cmdLen += data.length
      this.sinceWake++
      if (vol > QUIET) {
        this.heard = true
        this.quietFrames = 0
      } else this.quietFrames++
      const done = (this.heard && this.quietFrames >= 5) || (!this.heard && this.sinceWake >= this.patience) || this.cmdLen >= MAX_COMMAND
      if (done) {
        const pcm = this.cmd
        this.cmd = null
        level.v = 0
        this.ev.onCommand(this.heard || (!this.free && this.cmdLen > RATE * 2) ? toWav(pcm) : null, this.free)
        this.newRec()
      }
      return
    }
    if (this.busy || !this.rec) return
    this.buf.push(data)
    this.bufLen += data.length
    while (this.bufLen > MAX_BUFFER && this.buf.length > 1) this.bufLen -= this.buf.shift()!.length
    this.rec.acceptWaveformFloat(data, RATE)
  }

  /** ¿Está grabando una orden ahora mismo? */
  get recording(): boolean {
    return !!this.cmd
  }

  /** Enter: manda YA lo que ha oído (sin esperar al silencio). */
  finishNow(): boolean {
    if (!this.cmd) return false
    const pcm = this.cmd
    const long = this.cmdLen > RATE * 0.6
    this.cmd = null
    level.v = 0
    this.ev.onCommand(long ? toWav(pcm) : null, false)
    this.newRec()
    return true
  }

  /** Escape: deja de escuchar y tira lo grabado (vuelve a esperar «Oye Sion»). */
  cancel(): boolean {
    if (!this.cmd) return false
    this.cmd = null
    level.v = 0
    this.clearBuf()
    this.newRec()
    return true
  }

  /** Mientras habla, escucha solo para que le corten; al acabar, se tira lo oído (era su propia voz). */
  setSpeaking(b: boolean): void {
    if (this.speaking && !b) {
      this.clearBuf()
      this.newRec()
    }
    this.speaking = b
  }

  /** S.I.O.N. está pensando: no escucha. */
  setBusy(b: boolean): void {
    if (this.busy && !b) {
      this.clearBuf()
      this.newRec()
    }
    this.busy = b
  }

  async stop(): Promise<void> {
    this.node?.disconnect()
    this.node = null
    this.stream?.getTracks().forEach((t) => t.stop()) // apaga el micrófono
    this.stream = null
    await this.ctx?.close().catch(() => {})
    this.ctx = null
    this.rec?.remove()
    this.rec = null
    this.cmd = null
    this.clearBuf()
  }
}

/** PCM float 16 kHz → WAV 16 bits mono (lo que entiende Whisper). */
export function toWav(parts: Float32Array[]): Uint8Array {
  const n = parts.reduce((s, p) => s + p.length, 0)
  const out = new DataView(new ArrayBuffer(44 + n * 2))
  const str = (o: number, s: string) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF')
  out.setUint32(4, 36 + n * 2, true)
  str(8, 'WAVE')
  str(12, 'fmt ')
  out.setUint32(16, 16, true)
  out.setUint16(20, 1, true)
  out.setUint16(22, 1, true)
  out.setUint32(24, RATE, true)
  out.setUint32(28, RATE * 2, true)
  out.setUint16(32, 2, true)
  out.setUint16(34, 16, true)
  str(36, 'data')
  out.setUint32(40, n * 2, true)
  let o = 44
  for (const p of parts)
    for (let i = 0; i < p.length; i++, o += 2) out.setInt16(o, Math.max(-1, Math.min(1, p[i])) * 0x7fff, true)
  return new Uint8Array(out.buffer)
}
