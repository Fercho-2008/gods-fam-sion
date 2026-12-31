import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { EDGE_TTS_PIN, voiceParams } from '@shared/voice'

/**
 * Motor de voz: un proceso Python con edge-tts dentro de %APPDATA%\GodsFamSion\voz\venv.
 * Solo se arranca al hablar y se cierra tras 3 minutos sin uso (0 MB cuando no habla).
 */
const IDLE_MS = 10 * 60_000

export interface VoiceStatus {
  ready: boolean
  python: string | null
  detail: string
}

export class Tts {
  private proc: ChildProcessWithoutNullStreams | null = null
  private waiting = new Map<number, (r: { ok: true; mp3: Buffer } | { ok: false; error: string }) => void>()
  private nextId = 1
  private idle: NodeJS.Timeout | null = null

  constructor(
    private dir: string,
    private script: string,
    /** Python portátil con edge-tts que trae el instalador (si existe, la voz funciona sin preparar nada) */
    private bundled = ''
  ) {}

  private get venvPython(): string {
    const b = this.bundled && join(this.bundled, 'python.exe')
    if (b && existsSync(b)) return b
    return join(this.dir, 'venv', 'Scripts', 'python.exe')
  }

  /** Busca un Python 3.10+ en el equipo para crear el entorno de la voz. */
  findPython(): string | null {
    const candidates = [process.env.SION_PYTHON, 'C:\\Users\\' + (process.env.USERNAME ?? '') + '\\tools\\python312\\python.exe', 'py', 'python']
    for (const c of candidates) {
      if (!c) continue
      if (c.includes('\\') && !existsSync(c)) continue
      const args = c === 'py' ? ['-3', '-c', 'import sys;print(sys.version_info[:2]>=(3,10))'] : ['-c', 'import sys;print(sys.version_info[:2]>=(3,10))']
      const r = spawnSync(c, args, { encoding: 'utf8', timeout: 8000, windowsHide: true })
      if (r.status === 0 && r.stdout.trim() === 'True') return c
    }
    return null
  }

  status(): VoiceStatus {
    if (existsSync(this.venvPython)) {
      const r = spawnSync(this.venvPython, ['-c', 'import edge_tts;print(edge_tts.__version__)'], { encoding: 'utf8', timeout: 10000, windowsHide: true })
      if (r.status === 0) return { ready: true, python: this.venvPython, detail: `edge-tts ${r.stdout.trim()}` }
    }
    const py = this.findPython()
    return { ready: false, python: py, detail: py ? 'Falta preparar la voz.' : 'No se encuentra Python 3.10 o superior en este ordenador.' }
  }

  /** Crea el entorno y descarga edge-tts (versión fijada). Lo pide el usuario con «Preparar la voz». */
  async prepare(log: (s: string) => void = () => {}): Promise<VoiceStatus> {
    const py = this.findPython()
    if (!py) return this.status()
    const run = (cmd: string, args: string[]) =>
      new Promise<number>((res) => {
        const p = spawn(cmd, args, { windowsHide: true })
        p.stdout.on('data', (d) => log(String(d)))
        p.stderr.on('data', (d) => log(String(d)))
        p.on('close', (c) => res(c ?? 1))
        p.on('error', () => res(1))
      })
    if (!existsSync(this.venvPython)) await run(py, [...(py === 'py' ? ['-3'] : []), '-m', 'venv', join(this.dir, 'venv')])
    await run(this.venvPython, ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-input', EDGE_TTS_PIN])
    return this.status()
  }

  private start(): void {
    if (this.proc) return
    const p = spawn(this.venvPython, ['-u', this.script], { windowsHide: true })
    this.proc = p
    createInterface({ input: p.stdout }).on('line', (line) => {
      try {
        const m = JSON.parse(line) as { id?: number; ok?: boolean; mp3?: string; error?: string }
        if (m.id === undefined) return
        const cb = this.waiting.get(m.id)
        this.waiting.delete(m.id)
        cb?.(m.ok && m.mp3 ? { ok: true, mp3: Buffer.from(m.mp3, 'base64') } : { ok: false, error: m.error ?? 'error de voz' })
      } catch {
        /* línea que no es JSON: se ignora */
      }
    })
    p.on('close', () => {
      this.proc = null
      for (const cb of this.waiting.values()) cb({ ok: false, error: 'El motor de voz se cerró.' })
      this.waiting.clear()
    })
  }

  /** frases ya dichas (las preguntas y avisos se repiten mucho): salen al momento, sin conectarse */
  private cache = new Map<string, Buffer>()

  async speak(text: string): Promise<{ ok: true; mp3: Buffer } | { ok: false; error: string }> {
    if (!existsSync(this.venvPython)) return { ok: false, error: 'La voz no está preparada (Ajustes → Voz).' }
    const hit = this.cache.get(text)
    if (hit) {
      this.cache.delete(text)
      this.cache.set(text, hit)
      return { ok: true, mp3: hit }
    }
    const r = await this.synth(text)
    if (r.ok && text.length <= 160) {
      this.cache.set(text, r.mp3)
      if (this.cache.size > 60) this.cache.delete(this.cache.keys().next().value!)
    }
    return r
  }

  private synth(text: string): Promise<{ ok: true; mp3: Buffer } | { ok: false; error: string }> {
    this.start()
    if (this.idle) clearTimeout(this.idle)
    this.idle = setTimeout(() => this.stop(), IDLE_MS)
    const id = this.nextId++
    return new Promise((res) => {
      const t = setTimeout(() => {
        this.waiting.delete(id)
        res({ ok: false, error: 'La voz tardó demasiado (¿hay Internet?).' })
      }, 25_000)
      this.waiting.set(id, (r) => {
        clearTimeout(t)
        res(r)
      })
      // solo ASCII por la tubería (lo demás como \uXXXX): no depende de la codificación de Windows
      const line = JSON.stringify({ id, text: (text as string & { toWellFormed(): string }).toWellFormed(), ...voiceParams() }).replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
      this.proc!.stdin.write(line + '\n')
    })
  }

  /** Olvida las frases ya generadas (al cambiar la velocidad o el tono). */
  clearCache(): void {
    this.cache.clear()
  }

  /** Arranca el motor de voz antes de tener la respuesta (mientras piensa): así la primera frase sale antes. */
  warm(): void {
    if (!existsSync(this.venvPython)) return
    this.start()
    if (this.idle) clearTimeout(this.idle)
    this.idle = setTimeout(() => this.stop(), IDLE_MS)
  }

  stop(): void {
    if (this.idle) clearTimeout(this.idle)
    this.proc?.kill()
    this.proc = null
  }
}
