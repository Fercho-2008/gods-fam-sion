/**
 * Datos REALES para el centro de mando: salud del PC, red y estado de los programas.
 * Solo se miden cuando la ventana los pide (el panel está a la vista), con caché para no repetir trabajo:
 * - procesador y memoria del PC: os.cpus()/os.freemem() (gratis);
 * - gráfica: contadores «GPU Engine» con typeperf, como mucho cada 30 s (cuesta ~0,4 s de procesador);
 * - temperatura de la gráfica: nvidia-smi una vez; si da 0 o falla, «no disponible» (la GeForce 940M no la da);
 * - wifi: netsh cada 30 s; programas: tasklist + ventanas cada 15 s.
 * Nada se inventa: lo que no se puede medir va como null.
 */
import { net } from 'electron'
import { execFile } from 'node:child_process'
import { cpus, freemem, totalmem } from 'node:os'
import { fixMojibake } from './actions'
import { findApp, listApps, listWindows, procOf } from './apps'

export interface PcHealth {
  cpu: number | null
  ram: { used: number; total: number; pct: number }
  gpu: number | null
  /** segundos desde la última medida de la gráfica */
  gpuAge: number | null
  gpuTemp: number | null
  online: boolean
  wifi: { ssid: string; signal: number | null } | null
}

export type AppState = 'no-instalada' | 'instalada' | 'abierta'
export interface AppStatus {
  id: string
  name: string
  state: AppState
  /** qué puede hacer S.I.O.N. con él HOY (sin inventar integraciones) */
  integration: string
  /** integración propia prevista (OBS por WebSocket, GOD'S FAM…) que aún no existe */
  planned?: string
  /** añadido por el usuario (se puede quitar) */
  custom?: boolean
}

const run = (exe: string, args: string[], timeout = 10_000) =>
  new Promise<string>((res) => execFile(exe, args, { windowsHide: true, timeout }, (e, out) => res(e ? '' : String(out))))

let lastCpu = cpus().map((c) => c.times)
function cpuNow(): number | null {
  const now = cpus().map((c) => c.times)
  let idle = 0, all = 0
  now.forEach((t, i) => {
    const p = lastCpu[i]
    if (!p) return
    const d = (k: keyof typeof t) => t[k] - p[k]
    idle += d('idle')
    all += d('user') + d('nice') + d('sys') + d('idle') + d('irq')
  })
  lastCpu = now
  return all > 0 ? Math.round(100 - (idle / all) * 100) : null
}

/** Uso de la gráfica como el Administrador de tareas: el motor más ocupado (suma de todos los procesos). */
export function parseGpuTotal(out: string): number | null {
  const rows = out.split(/\r?\n/).filter((l) => l.startsWith('"'))
  const head = rows[0]?.split('","') ?? []
  const vals = rows[1]?.split('","') ?? []
  if (head.length < 2 || !vals.length) return null
  const sum = new Map<string, number>()
  head.forEach((h, i) => {
    const m = h.match(/(luid_[^_]+_[^_]+)_phys_\d+_eng_\d+_engtype_([^)\\]+)/i)
    if (!m) return
    const k = m[1] + m[2]
    sum.set(k, (sum.get(k) ?? 0) + (Number((vals[i] ?? '0').replace(/"/g, '').replace(',', '.')) || 0))
  })
  if (!sum.size) return null
  return Math.min(100, Math.round(Math.max(...sum.values())))
}

let gpu: { v: number | null; at: number } = { v: null, at: 0 }
let gpuBusy = false
async function refreshGpu() {
  if (gpuBusy || Date.now() - gpu.at < 30_000) return
  gpuBusy = true
  const out = await run('typeperf', ['\\GPU Engine(*)\\Utilization Percentage', '-sc', '1'])
  gpu = { v: parseGpuTotal(out), at: Date.now() }
  gpuBusy = false
}

let temp: number | null | undefined
async function readTemp() {
  if (temp !== undefined) return
  temp = null
  const out = await run('nvidia-smi', ['--query-gpu=temperature.gpu', '--format=csv,noheader,nounits'], 5000)
  const v = Number(out.trim().split(/\r?\n/)[0])
  temp = Number.isFinite(v) && v > 0 ? v : null
}

let wifi: { v: PcHealth['wifi']; at: number } = { v: null, at: 0 }
async function refreshWifi() {
  if (Date.now() - wifi.at < 30_000) return
  wifi.at = Date.now()
  const out = await run('cmd.exe', ['/d', '/c', 'chcp 65001 >nul & netsh wlan show interfaces'])
  const raw = out.match(/^\s*SSID\s*:\s*(.+)$/m)?.[1]?.trim()
  const sig = out.match(/(\d+)\s*%/)?.[1]
  wifi.v = raw ? { ssid: fixMojibake(raw), signal: sig ? Number(sig) : null } : null
}

export async function pcHealth(): Promise<PcHealth> {
  void refreshGpu()
  void readTemp()
  await refreshWifi()
  const total = totalmem(), used = total - freemem()
  return {
    cpu: cpuNow(),
    ram: { used, total, pct: Math.round((used / total) * 100) },
    gpu: gpu.v,
    gpuAge: gpu.at ? Math.round((Date.now() - gpu.at) / 1000) : null,
    gpuTemp: temp ?? null,
    online: net.isOnline(),
    wifi: wifi.v
  }
}

/** Programas que el usuario quiere tener a mano en el centro de mando. */
const KNOWN: { id: string; name: string; query: string; procs: string[]; title?: RegExp; planned?: string }[] = [
  { id: 'godsfam', name: "GOD'S FAM", query: "god's fam", procs: ["god's fam", 'gods fam', 'godsfam'], title: /^GOD'S FAM\b/, planned: 'ver el servicio abierto, lo proyectado y hacer comprobaciones. Falta que GOD\'S FAM pueda contárselo a S.I.O.N.' },
  { id: 'obs', name: 'OBS Studio', query: 'obs studio', procs: ['obs64', 'obs32', 'obs'], planned: 'ver la escena, las fuentes, la grabación y la emisión. Falta la conexión por el WebSocket de OBS' },
  { id: 'reaper', name: 'REAPER', query: 'reaper', procs: ['reaper'] },
  { id: 'photoshop', name: 'Photoshop', query: 'photoshop', procs: ['photoshop'] },
  { id: 'claude', name: 'Claude', query: 'claude', procs: ['claude'] },
  { id: 'chrome', name: 'Google Chrome', query: 'google chrome', procs: ['chrome'] },
  { id: 'edge', name: 'Microsoft Edge', query: 'microsoft edge', procs: ['msedge'] }
]

export function parseTasklist(out: string): Set<string> {
  const s = new Set<string>()
  for (const l of out.split(/\r?\n/)) {
    const m = l.match(/^"([^"]+)"/)
    if (m) s.add(m[1].toLowerCase().replace(/\.exe$/, ''))
  }
  return s
}

let apps: { v: AppStatus[]; at: number; key: string } = { v: [], at: 0, key: '' }
export const resetAppsCache = () => (apps.at = 0)

/** Nombres de los programas del menú Inicio (para sugerir al añadir uno). */
export const startMenuNames = () => [...new Set(listApps().map((a) => a.name))].sort((a, b) => a.localeCompare(b, 'es'))

/**
 * Estado real de los programas: los fijos (menos los que el usuario quitó) y los que ha añadido él.
 * Un programa añadido se reconoce como «abierto» por el ejecutable de su acceso directo.
 */
export async function appsStatus(list: { added: string[]; hidden: string[] } = { added: [], hidden: [] }): Promise<AppStatus[]> {
  const key = JSON.stringify(list)
  if (Date.now() - apps.at < 15_000 && apps.v.length && apps.key === key) return apps.v
  const [procs, wins] = await Promise.all([run('tasklist', ['/fo', 'csv', '/nh']).then(parseTasklist), listWindows().catch(() => [])])
  const fixed = KNOWN.filter((k) => !list.hidden.includes(k.id)).map((k) => {
    const open = k.procs.some((p) => procs.has(p)) || (!!k.title && wins.some((w) => k.title!.test(w.title)))
    const installed = open || !!findApp(k.query)
    return status(k.id, k.name, open, installed, k.planned)
  })
  const added = await Promise.all(
    list.added.map(async (name) => {
      const entry = findApp(name)
      const proc = entry ? await procOf(entry).catch(() => null) : null
      const open = (!!proc && procs.has(proc.toLowerCase().replace(/\.exe$/, ''))) || wins.some((w) => w.title.toLowerCase().includes(name.toLowerCase()))
      return { ...status(`+${name}`, entry?.name ?? name, open, open || !!entry), custom: true }
    })
  )
  apps = { at: Date.now(), key, v: [...fixed, ...added] }
  return apps.v
}

function status(id: string, name: string, open: boolean, installed: boolean, planned?: string): AppStatus {
  return {
    id,
    name,
    state: open ? 'abierta' : installed ? 'instalada' : 'no-instalada',
    integration: installed ? 'Abrir, cerrar, colocar ventanas y escribir' : '—',
    ...(planned ? { planned } : {})
  }
}