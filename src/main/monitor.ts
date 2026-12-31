/**
 * Vigilante del tope del 10 % (decisión del usuario): mide SOLO lo que gasta S.I.O.N.
 * - Procesador y memoria: app.getAppMetrics() cada 5 s (lo da Electron, no cuesta nada).
 * - Gráfica: contadores «GPU Engine» de Windows con typeperf cada 60 s (lanzarlo cuesta ~0,4 s de procesador,
 *   por eso se espacia). Si typeperf falla, la gráfica queda «sin medir» (null), nunca inventada.
 * Si la media de 30 s pasa del tope → modo ahorro (la esfera baja a 10 fotogramas/s). Sale al bajar del 80 % del tope.
 * Lo que S.I.O.N. lanza fuera de Electron (la voz en Python, PowerShell) no entra aquí: se midió aparte (docs).
 */
import { app, BrowserWindow } from 'electron'
import { execFile } from 'node:child_process'
import { totalmem } from 'node:os'
import { DEFAULT_CAP, ResourceCap, type CapStatus } from '@shared/resources'

export interface CapState extends CapStatus {
  economy: boolean
  limit: number
  /** memoria de S.I.O.N. en MB (para enseñarla en Ajustes) */
  ramMB: number
}

function readGpu(pids: number[]): Promise<number | null> {
  return new Promise((res) => {
    execFile('typeperf', ['\\GPU Engine(*)\\Utilization Percentage', '-sc', '1'], { windowsHide: true, timeout: 8000 }, (err, out) => {
      if (err) return res(null)
      const rows = out.split(/\r?\n/).filter((l) => l.startsWith('"'))
      const head = rows[0]?.split('","') ?? []
      const vals = rows[1]?.split('","') ?? []
      if (!head.length || !vals.length) return res(null)
      let sum = 0
      head.forEach((h, i) => {
        const m = h.match(/pid_(\d+)_/)
        if (m && pids.includes(Number(m[1]))) sum += Number((vals[i] ?? '0').replace(/"/g, '').replace(',', '.')) || 0
      })
      res(Math.min(100, sum))
    })
  })
}

export class SionMonitor {
  private cap = new ResourceCap(DEFAULT_CAP)
  private gpu: number | null = null
  private tick = 0
  private timer: NodeJS.Timeout | null = null
  state: CapState = { avg: { cpu: null, ram: null, gpu: null }, over: [], economy: false, limit: DEFAULT_CAP, ramMB: 0 }

  constructor(private onChange: (s: CapState, entered: boolean) => void) {}

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => void this.sample(), 5000)
    this.timer.unref()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  async sample(): Promise<CapState> {
    const m = app.getAppMetrics()
    const pids = m.map((x) => x.pid)
    // percentCPUUsage ya es % del equipo entero (comprobado el 31-12-2026: 1 núcleo ocupado de 8 → 12,5)
    const cpu = Math.min(100, m.reduce((a, x) => a + x.cpu.percentCPUUsage, 0))
    const ramBytes = m.reduce((a, x) => a + x.memory.workingSetSize * 1024, 0)
    if (this.tick++ % 12 === 0) this.gpu = await readGpu(pids)
    const st = this.cap.add({ t: Date.now(), cpu, ram: (ramBytes / totalmem()) * 100, gpu: this.gpu })
    const was = this.state.economy
    // histéresis: entra al pasar el tope y sale al bajar del 80 % (si no, parpadearía)
    const high = (Object.keys(st.avg) as (keyof typeof st.avg)[]).some((k) => (st.avg[k] ?? 0) > DEFAULT_CAP * 0.8)
    const economy = st.over.length > 0 || (was && high)
    this.state = { ...st, economy, limit: DEFAULT_CAP, ramMB: Math.round(ramBytes / 1048576) }
    if (economy !== was) this.onChange(this.state, economy)
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('cap:status', this.state)
    return this.state
  }
}
