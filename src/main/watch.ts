/**
 * Vigilante del ordenador (docs/JARVIS.md, Fase D): sin IA y sin capturas de pantalla.
 * - Ventanas: el programa aparte SionWatch.exe (resources/win/SionWatch.cs) avisa solo de lo que cambia.
 *   Se compila una vez con el compilador que ya trae Windows (Add-Type de PowerShell) y se guarda con la huella del código.
 * - Procesador, memoria y disco del ordenador: os/fs de Node cada 10 s (no cuesta nada).
 * - Dispositivos: la ventana de S.I.O.N. avisa con «devicechange» (sin abrir ninguna cámara ni micrófono).
 * - OBS: sus propios eventos por el WebSocket (escena, emisión, grabación, salir), si está configurado.
 * Todo queda en un registro de sucesos con lo seguro que es cada uno (src/shared/environment.ts).
 */
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statfsSync } from 'node:fs'
import { cpus, freemem, totalmem } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import {
  MAX_EVENTS,
  deviceEvents,
  ignoredWindow,
  resourceEvents,
  shouldAnnounce,
  windowEvent,
  type Device,
  type EnvEvent,
  type EnvSnapshot,
  type ProcRow,
  type WinEvent
} from '@shared/environment'

export interface WatchDeps {
  dataDir: string
  resources: string
  ownPids(): number[]
  /** algo urgente que merece decirse ya (S.I.O.N. decide cuándo; ver shouldAnnounce) */
  announce(ev: EnvEvent): void
  /** cada suceso, para el registro de acciones */
  logged?(ev: EnvEvent): void
  /** OBS: ¿está configurado? se pide escuchar sus eventos cuando aparece su ventana */
  obsWatch?(on: boolean): void
  /** Fase E: la ventana que el usuario tiene delante (own = es de S.I.O.N.) */
  foreground?(proc: string, title: string, own: boolean): void
}

export class PcWatch {
  snap: EnvSnapshot = { events: [] }
  private child: ChildProcessWithoutNullStreams | null = null
  private restarts: number[] = []
  private timer: NodeJS.Timeout | null = null
  private lastCpu = cpus().map((c) => c.times)
  private high: Record<string, number | undefined> = {}
  private said = new Set<string>()
  private lastSaid = new Map<string, number>()
  private lastAny = 0
  private devices: Device[] | null = null
  private wins = new Map<number, { proc: string; title: string; pid: number }>()
  private waiting = new Map<string, (rows: ProcRow[]) => void>()
  private stopped = false
  /** true cuando el ejecutable del vigilante está en marcha y ha dicho «ready» */
  ready = false
  /** el usuario lleva 5 min sin tocar teclado ni ratón (Fase E: no se le habla a una habitación vacía) */
  away = false

  constructor(private d: WatchDeps) {}

  start(): void {
    this.stopped = false
    this.timer = setInterval(() => this.sample(), 10_000)
    this.timer.unref()
    this.sample()
    void this.launch().catch((e) => this.add({ t: Date.now(), kind: 'watch-error', text: `No he podido poner en marcha el vigilante de ventanas: ${String(e?.message ?? e).slice(0, 120)}`, level: 'info', state: 'comprobado' }))
  }

  stop(): void {
    this.stopped = true
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    try {
      this.child?.stdin.end('quit\n')
    } catch {
      /* ya cerrado */
    }
    this.child = null
  }

  /** ¿Hay ahora una ventana de este programa? (procesos en minúscula, sin .exe) */
  isOpen(procs: string[]): boolean {
    for (const w of this.wins.values()) if (procs.includes(w.proc.toLowerCase())) return true
    return false
  }

  add(ev: EnvEvent): void {
    this.snap.events.push(ev)
    if (this.snap.events.length > MAX_EVENTS) this.snap.events.splice(0, this.snap.events.length - MAX_EVENTS)
    this.d.logged?.(ev)
    if (shouldAnnounce(ev, this.lastSaid, this.lastAny, ev.t)) {
      this.lastSaid.set(ev.key ?? ev.text, ev.t)
      this.lastAny = ev.t
      this.d.announce(ev)
    }
  }

  /** Memoria y procesador de cada programa, medidos ahora (tarda ~1 s). null si el vigilante no está. */
  procs(timeoutMs = 4000): Promise<ProcRow[] | null> {
    const c = this.child
    if (!c || !this.ready) return Promise.resolve(null)
    const id = Math.random().toString(36).slice(2, 8)
    return new Promise((res) => {
      const t = setTimeout(() => {
        this.waiting.delete(id)
        res(null)
      }, timeoutMs)
      this.waiting.set(id, (rows) => {
        clearTimeout(t)
        res(rows)
      })
      c.stdin.write(`procs ${id}\n`)
    })
  }

  /** La ventana de S.I.O.N. informa de los dispositivos (cada vez que cambian). */
  setDevices(list: Device[]): void {
    const now = Date.now()
    if (this.devices) for (const ev of deviceEvents(this.devices, list, now, this.isOpen(['obs64', 'obs32', 'obs']))) this.add(ev)
    this.devices = list
    this.snap.devices = { list, at: now }
  }

  private sample(): void {
    const now = Date.now()
    const cur = cpus().map((c) => c.times)
    let idle = 0
    let all = 0
    cur.forEach((t, i) => {
      const p = this.lastCpu[i]
      if (!p) return
      idle += t.idle - p.idle
      all += t.user - p.user + (t.nice - p.nice) + (t.sys - p.sys) + (t.idle - p.idle) + (t.irq - p.irq)
    })
    this.lastCpu = cur
    const cpu = all > 0 ? 100 - (idle / all) * 100 : null
    const ram = (1 - freemem() / totalmem()) * 100
    let diskGB: number | null = this.snap.disk && now - this.snap.disk.at < 5 * 60_000 ? this.snap.disk.value : null
    if (diskGB === null) {
      try {
        const s = statfsSync(process.env.SystemDrive ? process.env.SystemDrive + '\\' : 'C:\\')
        diskGB = (s.bavail * s.bsize) / 1024 ** 3
        this.snap.disk = { value: diskGB, at: now, state: 'comprobado' }
      } catch {
        diskGB = null
      }
    }
    if (cpu !== null) this.snap.cpu = { value: cpu, at: now, state: 'comprobado' }
    this.snap.ram = { value: ram, at: now, state: 'comprobado' }
    for (const ev of resourceEvents({ cpu, ram, diskGB }, this.high, this.said, now)) this.add(ev)
  }

  private async exePath(): Promise<string> {
    const src = join(this.d.resources, 'win', 'SionWatch.cs')
    const bin = join(this.d.dataDir, 'bin')
    mkdirSync(bin, { recursive: true })
    const exe = join(bin, `SionWatch-${createHash('sha1').update(readFileSync(src)).digest('hex').slice(0, 10)}.exe`)
    if (existsSync(exe)) return exe
    const q = (s: string) => `'${s.replace(/'/g, "''")}'`
    const ps = `$ErrorActionPreference='Stop'; Add-Type -Path ${q(src)} -OutputAssembly ${q(exe)} -OutputType ConsoleApplication`
    await new Promise<void>((res, rej) =>
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { windowsHide: true, timeout: 60_000 }, (e, _o, err) =>
        e ? rej(new Error(String(err || e.message).slice(0, 200))) : res()
      )
    )
    return exe
  }

  private async launch(): Promise<void> {
    const exe = await this.exePath()
    if (this.stopped) return
    const c = spawn(exe, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    this.child = c
    this.ready = false
    createInterface({ input: c.stdout }).on('line', (l) => this.onLine(l))
    c.on('exit', () => {
      if (this.child !== c) return
      this.child = null
      this.ready = false
      if (this.stopped) return
      // se reinicia solo, pero no en bucle (como mucho 3 veces cada 10 min)
      const now = Date.now()
      this.restarts = this.restarts.filter((t) => now - t < 10 * 60_000)
      if (this.restarts.length >= 3) {
        this.add({ t: now, kind: 'watch-error', text: 'El vigilante de ventanas se ha parado varias veces; lo dejo apagado hasta reiniciar S.I.O.N.', level: 'info', state: 'comprobado' })
        return
      }
      this.restarts.push(now)
      setTimeout(() => void this.launch().catch(() => {}), 3000)
    })
    c.on('error', () => {})
  }

  private onLine(line: string): void {
    let m: { e: string; [k: string]: unknown }
    try {
      m = JSON.parse(line)
    } catch {
      return
    }
    if (m.e === 'ready') {
      this.ready = true
      this.child?.stdin.write('list\n')
      return
    }
    if (m.e === 'list') {
      this.wins.clear()
      for (const w of (m.wins as WinEvent[]) ?? []) this.wins.set(w.h, { proc: w.proc, title: w.title, pid: w.pid })
      this.d.obsWatch?.(this.isOpen(['obs64', 'obs32', 'obs']))
      return
    }
    if (m.e === 'procs') {
      const cb = this.waiting.get(String(m.id))
      if (cb) {
        this.waiting.delete(String(m.id))
        cb((m.list as ProcRow[]) ?? [])
      }
      return
    }
    if (m.e === 'fg') {
      this.d.foreground?.(String(m.proc ?? ''), String(m.title ?? ''), this.d.ownPids().includes(Number(m.pid)))
      return
    }
    if (m.e === 'input') {
      this.away = m.away === 1
      return
    }
    if (m.e === 'open' || m.e === 'close' || m.e === 'closehung' || m.e === 'hung' || m.e === 'unhung') {
      const w = m as unknown as WinEvent
      const wasObs = this.isOpen(['obs64', 'obs32', 'obs'])
      if (w.e === 'open') this.wins.set(w.h, { proc: w.proc, title: w.title, pid: w.pid })
      if (w.e === 'close' || w.e === 'closehung') this.wins.delete(w.h)
      const isObs = this.isOpen(['obs64', 'obs32', 'obs'])
      if (isObs !== wasObs) this.d.obsWatch?.(isObs)
      if (ignoredWindow(w, this.d.ownPids(), w.pid)) return
      const ev = windowEvent(w, Date.now())
      if (ev) this.add(ev)
    }
  }
}
