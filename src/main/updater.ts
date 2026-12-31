/**
 * Actualizador propio de S.I.O.N.: comprueba en GitHub al arrancar (y cada 6 h), descarga en segundo plano,
 * comprueba firma Ed25519 y huella SHA-256, y lo aplica AL CERRAR el programa (sin molestar mientras se usa).
 * - pequeña: sustituye resources\app.asar (unos MB).
 * - completa: ejecuta el instalador en silencio (/S) tras cerrar.
 * Los datos del usuario (%APPDATA%\GodsFamSion) no se tocan nunca.
 */
import { app } from 'electron'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { ASSET_BASE, FEED_URL, hostAllowed, pickUpdate } from '@shared/update'
import { verifyManifest } from './updateVerify'
import { VERSION } from './version'

export type UpdateState =
  | { state: 'off'; detail: string }
  | { state: 'idle' | 'checking' | 'current' | 'error'; detail: string; checkedAt?: string }
  | { state: 'downloading'; version: string; kind: 'small' | 'full'; detail: string }
  | { state: 'ready'; version: string; kind: 'small' | 'full'; detail: string; notes: string }

/** Pruebas: SION_UPDATE_FEED=http://127.0.0.1:N/sion-update.json (solo este PC). */
const testOk = (u: string) => !!process.env.SION_UPDATE_FEED && /^http:\/\/127\.0\.0\.1:\d+\//.test(u)

async function get(url: string, max: number): Promise<Buffer> {
  if (!hostAllowed(url) && !testOk(url)) throw new Error('dirección no permitida')
  const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(10 * 60_000) })
  if (!hostAllowed(r.url) && !testOk(r.url)) throw new Error('redirección no permitida')
  if (!r.ok) throw new Error('HTTP ' + r.status)
  const len = Number(r.headers.get('content-length') ?? 0)
  if (len > max) throw new Error('archivo demasiado grande')
  const b = Buffer.from(await r.arrayBuffer())
  if (b.length > max) throw new Error('archivo demasiado grande')
  return b
}

export class Updater {
  st: UpdateState
  private dir: string
  private pending: { kind: 'small' | 'full'; file: string; version: string } | null = null
  private timer: NodeJS.Timeout | null = null

  constructor(
    dataDir: string,
    private resDir: string,
    private onChange: (s: UpdateState) => void,
    private log: (action: string, detail: string, ok: boolean, msg: string) => void
  ) {
    this.dir = join(dataDir, 'updates')
    const feed = process.env.SION_UPDATE_FEED
    this.st = app.isPackaged || feed ? { state: 'idle', detail: 'Sin comprobar todavía.' } : { state: 'off', detail: 'En la versión de desarrollo no se actualiza (se usa el acceso directo).' }
  }

  private set(s: UpdateState): void {
    this.st = s
    this.onChange(s)
  }

  private myResKey(): string | null {
    try {
      return readFileSync(join(this.resDir, 'res-key.txt'), 'utf8').trim()
    } catch {
      return null
    }
  }

  start(): void {
    if (this.st.state === 'off') return
    setTimeout(() => void this.check(), 20_000) // al arrancar, sin estorbar
    this.timer = setInterval(() => void this.check(), 6 * 3600_000)
  }

  async check(): Promise<UpdateState> {
    if (this.st.state === 'off' || this.st.state === 'downloading' || this.st.state === 'ready') return this.st
    this.set({ state: 'checking', detail: 'Buscando versión nueva…' })
    const now = new Date().toISOString()
    try {
      const feed = process.env.SION_UPDATE_FEED || FEED_URL
      const text = (await get(feed, 64_000)).toString('utf8')
      const m = verifyManifest(text)
      if (!m) throw new Error('la firma de la actualización no es válida: no se instala')
      const pick = pickUpdate(m, VERSION, this.myResKey())
      if (!pick) {
        this.set({ state: 'current', detail: `Está al día (versión ${VERSION}).`, checkedAt: now })
        return this.st
      }
      this.set({ state: 'downloading', version: m.version, kind: pick.kind, detail: `Descargando la versión ${m.version}…` })
      const base = process.env.SION_UPDATE_FEED ? process.env.SION_UPDATE_FEED.replace(/[^/]+$/, '') : ASSET_BASE(m.version)
      const url = base + pick.file.name
      const buf = await get(url, pick.file.size + 1024)
      if (buf.length !== pick.file.size || createHash('sha256').update(buf).digest('hex') !== pick.file.sha256) throw new Error('el archivo descargado no coincide con el firmado: no se instala')
      mkdirSync(this.dir, { recursive: true })
      let file: string
      if (pick.kind === 'small') {
        file = join(this.dir, 'app.asar.nuevo') // sin terminar en .asar: Electron no lo trata como archivo comprimido
        const asar = gunzipSync(buf)
        writeFileSync(file, asar)
      } else {
        file = join(this.dir, 'instalar-' + m.version + '.exe')
        writeFileSync(file, buf)
      }
      this.pending = { kind: pick.kind, file, version: m.version }
      this.log('update.download', `${VERSION} → ${m.version} (${pick.kind === 'small' ? 'pequeña' : 'completa'})`, true, '')
      this.set({ state: 'ready', version: m.version, kind: pick.kind, notes: m.notes, detail: `Versión ${m.version} lista: se instala al cerrar S.I.O.N.` })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      this.log('update.check', 'buscar actualización', false, msg)
      this.set({ state: 'error', detail: 'No se pudo comprobar: ' + msg, checkedAt: now })
    }
    return this.st
  }

  /** Al cerrar: deja un ayudante que espera a que el programa termine y aplica la actualización. */
  applyOnQuit(): void {
    if (this.timer) clearInterval(this.timer)
    const p = this.pending
    if (!p || !existsSync(p.file)) return
    this.pending = null
    const pid = process.pid
    const q = (s: string) => "'" + s.replace(/'/g, "''") + "'"
    let ps: string
    if (p.kind === 'small') {
      const target = join(process.resourcesPath, 'app.asar')
      ps = `$ErrorActionPreference='Stop'
try { Wait-Process -Id ${pid} -Timeout 60 } catch {}
Start-Sleep -Milliseconds 800
$t = ${q(target)}; $n = ${q(p.file)}
for ($i = 0; $i -lt 20; $i++) { try { Copy-Item -LiteralPath $t -Destination ($t + '.anterior') -Force; Copy-Item -LiteralPath $n -Destination $t -Force; Remove-Item -LiteralPath $n -Force; break } catch { Start-Sleep -Milliseconds 500 } }`
    } else {
      ps = `try { Wait-Process -Id ${pid} -Timeout 60 } catch {}
Start-Sleep -Milliseconds 800
Start-Process -FilePath ${q(p.file)} -ArgumentList '/S' -Wait
Remove-Item -LiteralPath ${q(p.file)} -Force -ErrorAction SilentlyContinue`
    }
    const script = join(this.dir, 'aplicar.ps1')
    writeFileSync(script, '\ufeff' + ps, 'utf8')
    // a través de «cmd /c start»: el ayudante queda sin padre y no muere aunque se cierre a la fuerza el árbol de procesos del programa
    const cmd = `/d /c start "" /b powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "${script}"`
    spawn('cmd.exe', [cmd], { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref()
    this.log('update.apply', `${VERSION} → ${p.version}`, true, p.kind)
  }

  /** Borra descargas viejas al arrancar (la actualización ya aplicada). */
  cleanup(): void {
    try {
      rmSync(join(this.dir, 'aplicar.ps1'), { force: true })
    } catch {
      /* nada */
    }
  }
}
