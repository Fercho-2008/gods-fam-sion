/**
 * Tope de recursos de S.I.O.N. (decisión del usuario: nunca más del 10 %).
 * Se mide SOLO lo que gastan los procesos de S.I.O.N. (no el ordenador entero), como media de una ventana de tiempo,
 * para no saltar por un pico de un instante (p. ej. al empezar a hablar).
 */
export interface ResourceSample {
  /** ms */
  t: number
  /** % de CPU de todo el equipo usado por S.I.O.N. (0–100) */
  cpu: number
  /** % de la RAM total usado por S.I.O.N. (0–100) */
  ram: number
  /** % de GPU usado por S.I.O.N. (0–100), o null si no se puede medir */
  gpu: number | null
}

export type Metric = 'cpu' | 'ram' | 'gpu'

export interface CapStatus {
  avg: Record<Metric, number | null>
  over: Metric[]
}

export const DEFAULT_CAP = 10
export const DEFAULT_WINDOW_MS = 30_000

export class ResourceCap {
  private samples: ResourceSample[] = []
  constructor(
    readonly limit = DEFAULT_CAP,
    readonly windowMs = DEFAULT_WINDOW_MS
  ) {}

  add(s: ResourceSample): CapStatus {
    this.samples.push(s)
    const from = s.t - this.windowMs
    this.samples = this.samples.filter((x) => x.t >= from)
    return this.status()
  }

  status(): CapStatus {
    const n = this.samples.length
    const mean = (k: Metric): number | null => {
      const v = this.samples.map((x) => x[k]).filter((x): x is number => x !== null)
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
    }
    const avg = { cpu: mean('cpu'), ram: mean('ram'), gpu: mean('gpu') }
    // con muy pocas muestras no se decide (evita parar por el arranque)
    const over = n < 3 ? [] : (Object.keys(avg) as Metric[]).filter((k) => (avg[k] ?? 0) > this.limit)
    return { avg, over }
  }
}

/** Texto para el usuario cuando se pasa del tope. */
export function capMessage(over: Metric[], limit = DEFAULT_CAP): string {
  const names: Record<Metric, string> = { cpu: 'procesador', ram: 'memoria', gpu: 'gráfica' }
  return `He pausado lo que estaba haciendo: estaba usando más del ${limit} % de ${over.map((m) => names[m]).join(' y ')}.`
}
