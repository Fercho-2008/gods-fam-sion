/**
 * Lo que S.I.O.N. sabe del ordenador (docs/JARVIS.md, Fase D): sucesos que llegan solos (ventanas, dispositivos,
 * OBS, recursos), cada uno con lo seguro que es. Puro: sin Electron ni Windows, para poder probarlo.
 * - comprobado: medido o preguntado ahora mismo (OBS contestó, memoria medida).
 * - visto: lo ha visto pasar (una ventana que se abrió, una cámara que se desconectó).
 * - supuesto: deducido, no comprobado (que OBS usaba esa cámara porque estaba abierto).
 * - sin comprobar: no se puede saber ahora (OBS sin WebSocket, la gráfica sin medir).
 */
export type Certainty = 'comprobado' | 'visto' | 'supuesto' | 'sin comprobar'
export type EnvLevel = 'info' | 'aviso' | 'urgente'

export interface EnvEvent {
  t: number
  kind: string
  text: string
  level: EnvLevel
  state: Certainty
  /** programa al que se refiere (obs64, godsfam…) */
  app?: string
  /** para no repetir el mismo aviso */
  key?: string
}

export interface Reading {
  value: number
  at: number
  state: Certainty
}

export interface EnvSnapshot {
  events: EnvEvent[]
  cpu?: Reading
  ram?: Reading
  /** GB libres en el disco del sistema */
  disk?: Reading
  gpu?: Reading
  /** dispositivos conectados ahora (los da la ventana de S.I.O.N.) y cuándo se leyeron */
  devices?: { list: Device[]; at: number }
}

export const MAX_EVENTS = 150

/** Nombres que entiende el usuario para los procesos más comunes. */
const PROC_NAMES: Record<string, string> = {
  obs64: 'OBS',
  obs32: 'OBS',
  obs: 'OBS',
  chrome: 'Chrome',
  msedge: 'Edge',
  brave: 'Brave',
  firefox: 'Firefox',
  explorer: 'el Explorador',
  notepad: 'el Bloc de notas',
  winword: 'Word',
  excel: 'Excel',
  powerpnt: 'PowerPoint',
  werfault: 'Windows (informe de errores)',
  reaper: 'REAPER',
  photoshop: 'Photoshop',
  claude: 'Claude',
  resolve: 'DaVinci Resolve'
}
export function appName(proc: string, title = ''): string {
  const p = proc.toLowerCase()
  if (/god'?s ?fam/i.test(title) && !/sion/i.test(title)) return "GOD'S FAM"
  return PROC_NAMES[p] ?? proc
}

export interface WinEvent {
  e: 'open' | 'close' | 'closehung' | 'hung' | 'unhung'
  h: number
  pid: number
  proc: string
  title: string
}

/** Ventanas que no interesan (S.I.O.N., el propio Windows). */
export function ignoredWindow(w: { proc: string; title: string }, ownPids: number[] = [], pid = -1): boolean {
  if (ownPids.includes(pid)) return true
  if (/sion|s\.i\.o\.n/i.test(w.title)) return true
  // dwm = la ventana «fantasma» que pone Windows encima de un programa que no responde (el aviso ya sale por el programa)
  return /^(dwm|TextInputHost|ShellExperienceHost|SearchApp|SearchHost|StartMenuExperienceHost|LockApp|ApplicationFrameHost|SystemSettings)$/i.test(w.proc)
}

/** Un suceso de ventana → lo que se apunta (o null si no interesa). */
export function windowEvent(w: WinEvent, now: number): EnvEvent | null {
  const name = appName(w.proc, w.title)
  const title = w.title.length > 60 ? w.title.slice(0, 57) + '…' : w.title
  // el informe de errores de Windows sale cuando un programa se ha cerrado por un fallo
  if (w.proc.toLowerCase() === 'werfault' && w.e === 'open') return { t: now, kind: 'crash', text: `Windows avisa de un fallo: «${title}».`, level: 'urgente', state: 'visto', app: 'werfault', key: `crash:${w.title}` }
  switch (w.e) {
    case 'open':
      return { t: now, kind: 'open', text: `Se abrió ${name}: «${title}».`, level: 'info', state: 'visto', app: w.proc }
    case 'close':
      return { t: now, kind: 'close', text: `Se cerró ${name} («${title}»).`, level: 'info', state: 'visto', app: w.proc }
    case 'closehung':
      return { t: now, kind: 'crash', text: `${name} se cerró mientras no respondía (lo cerraron o se cayó).`, level: 'aviso', state: 'visto', app: w.proc, key: `closehung:${w.proc}` }
    case 'hung':
      return { t: now, kind: 'hung', text: `${name} no responde («${title}»).`, level: /god'?s ?fam|obs/i.test(name) ? 'urgente' : 'aviso', state: 'visto', app: w.proc, key: `hung:${w.proc}` }
    case 'unhung':
      return { t: now, kind: 'unhung', text: `${name} vuelve a responder.`, level: 'info', state: 'visto', app: w.proc }
  }
}

export interface Device {
  kind: 'videoinput' | 'audioinput' | 'audiooutput'
  label: string
}
const KIND_NAMES: Record<Device['kind'], [string, string]> = {
  videoinput: ['la cámara', 'Se conectó la cámara'],
  audioinput: ['el micrófono', 'Se conectó el micrófono'],
  audiooutput: ['la salida de sonido', 'Se conectó la salida de sonido']
}
/** Nombre limpio («Logitech C920 (046d:082d)» → «Logitech C920»); las entradas «Predeterminado»/«Comunicaciones» no cuentan. */
export function cleanDevice(label: string): string | null {
  if (!label || /^(default|communications|predeterminado|comunicaciones)\b/i.test(label)) return null
  return label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim()
}
/**
 * Cambios de dispositivos. Con OBS abierto, una cámara que desaparece es urgente (seguramente era la de OBS:
 * supuesto, salvo que OBS lo confirme).
 */
export function deviceEvents(before: Device[], after: Device[], now: number, obsOpen: boolean): EnvEvent[] {
  const key = (d: Device) => `${d.kind}|${cleanDevice(d.label)}`
  const a = new Set(after.filter((d) => cleanDevice(d.label)).map(key))
  const b = new Set(before.filter((d) => cleanDevice(d.label)).map(key))
  const out: EnvEvent[] = []
  for (const d of before) {
    const n = cleanDevice(d.label)
    if (!n || a.has(key(d))) continue
    const cam = d.kind === 'videoinput'
    out.push({
      t: now,
      kind: 'device-remove',
      text: `Se desconectó ${KIND_NAMES[d.kind][0]} «${n}»${cam && obsOpen ? ' con OBS abierto: si OBS la usaba, esa fuente se ha quedado sin imagen' : ''}.`,
      level: cam && obsOpen ? 'urgente' : 'aviso',
      state: cam && obsOpen ? 'supuesto' : 'visto',
      key: `dev-:${key(d)}`
    })
  }
  for (const d of after) {
    const n = cleanDevice(d.label)
    if (!n || b.has(key(d))) continue
    out.push({ t: now, kind: 'device-add', text: `${KIND_NAMES[d.kind][1]} «${n}».`, level: 'info', state: 'visto', key: `dev+:${key(d)}` })
  }
  return out
}

/** Un evento de OBS (por su WebSocket: comprobado) → lo que se apunta. */
export function obsEvent(type: string, d: Record<string, unknown>, now: number): EnvEvent | null {
  const st = String(d.outputState ?? '')
  const ev = (text: string, level: EnvLevel = 'info', key?: string): EnvEvent => ({ t: now, kind: `obs:${type}`, text, level, state: 'comprobado', app: 'obs64', ...(key ? { key } : {}) })
  switch (type) {
    case 'StreamStateChanged':
      if (st === 'OBS_WEBSOCKET_OUTPUT_STARTED') return ev('OBS ha empezado a emitir.')
      if (st === 'OBS_WEBSOCKET_OUTPUT_STOPPED') return ev('OBS ha dejado de emitir.', 'aviso')
      if (st === 'OBS_WEBSOCKET_OUTPUT_RECONNECTING') return ev('OBS ha perdido la conexión de la emisión y está intentando reconectar.', 'urgente', 'obs-reconnect')
      if (st === 'OBS_WEBSOCKET_OUTPUT_RECONNECTED') return ev('OBS ha recuperado la conexión de la emisión.', 'aviso')
      return null
    case 'RecordStateChanged':
      if (st === 'OBS_WEBSOCKET_OUTPUT_STARTED') return ev('OBS ha empezado a grabar.')
      if (st === 'OBS_WEBSOCKET_OUTPUT_STOPPED') return ev(`OBS ha dejado de grabar${d.outputPath ? ` (guardado en ${String(d.outputPath)})` : ''}.`)
      return null
    case 'CurrentProgramSceneChanged':
      return ev(`En OBS se ha pasado a la escena «${String(d.sceneName ?? '')}».`)
    case 'ExitStarted':
      return ev('OBS se está cerrando.')
    default:
      return null
  }
}

/** Fotogramas perdidos entre dos lecturas de GetStats de OBS (aviso si pasa del 5 %). */
export function obsFrames(prev: Record<string, number> | null, cur: Record<string, number>, now: number): EnvEvent | null {
  if (!prev) return null
  const ratio = (skip: string, total: string) => {
    const dt = (cur[total] ?? 0) - (prev[total] ?? 0)
    const ds = (cur[skip] ?? 0) - (prev[skip] ?? 0)
    return dt > 30 ? ds / dt : 0
  }
  const out = ratio('outputSkippedFrames', 'outputTotalFrames')
  if (out > 0.05) return { t: now, kind: 'obs-frames', text: `OBS está perdiendo el ${Math.round(out * 100)} % de los fotogramas al emitir o grabar (el codificador no da abasto).`, level: 'urgente', state: 'comprobado', app: 'obs64', key: 'obs-frames-out' }
  const ren = ratio('renderSkippedFrames', 'renderTotalFrames')
  if (ren > 0.05) return { t: now, kind: 'obs-frames', text: `OBS no da abasto dibujando: pierde el ${Math.round(ren * 100)} % de los fotogramas (suele ser la gráfica).`, level: 'aviso', state: 'comprobado', app: 'obs64', key: 'obs-frames-render' }
  return null
}

/** Umbrales de recursos del ordenador entero (no de S.I.O.N.). Con margen para no avisar a cada pico. */
export const LIMITS = { cpu: 90, ram: 92, diskGB: 5, sustainMs: 30_000 }

/**
 * Lecturas de recursos → avisos, solo al CRUZAR el umbral (y otra vez cuando vuelve a bajar del 80 % de él).
 * high guarda desde cuándo está alto cada uno.
 */
export function resourceEvents(s: { cpu: number | null; ram: number | null; diskGB: number | null }, high: Record<string, number | undefined>, said: Set<string>, now: number): EnvEvent[] {
  const out: EnvEvent[] = []
  const check = (k: 'cpu' | 'ram', v: number | null, limit: number, text: (v: number) => string) => {
    if (v === null) return
    if (v >= limit) {
      high[k] ??= now
      if (now - high[k]! >= LIMITS.sustainMs && !said.has(k)) {
        said.add(k)
        out.push({ t: now, kind: `${k}-high`, text: text(v), level: 'aviso', state: 'comprobado', key: `${k}-high` })
      }
    } else if (v < limit * 0.8) {
      high[k] = undefined
      if (said.delete(k)) out.push({ t: now, kind: `${k}-ok`, text: k === 'cpu' ? 'El procesador ha vuelto a la normalidad.' : 'La memoria ha vuelto a la normalidad.', level: 'info', state: 'comprobado' })
    }
  }
  check('cpu', s.cpu, LIMITS.cpu, (v) => `El procesador lleva más de 30 s al ${Math.round(v)} %.`)
  check('ram', s.ram, LIMITS.ram, (v) => `La memoria está al ${Math.round(v)} %.`)
  if (s.diskGB !== null) {
    if (s.diskGB < LIMITS.diskGB && !said.has('disk')) {
      said.add('disk')
      out.push({ t: now, kind: 'disk-low', text: `Quedan solo ${s.diskGB.toFixed(1)} GB libres en el disco del sistema.`, level: 'urgente', state: 'comprobado', key: 'disk-low' })
    } else if (s.diskGB > LIMITS.diskGB * 2) said.delete('disk')
  }
  return out
}

/** ¿Se dice ahora en voz alta? Solo lo urgente, sin repetir la misma clave en 10 min ni más de uno por minuto. */
export function shouldAnnounce(ev: EnvEvent, last: Map<string, number>, lastAny: number, now: number): boolean {
  if (ev.level !== 'urgente') return false
  if (now - lastAny < 60_000) return false
  const k = ev.key ?? ev.text
  if (now - (last.get(k) ?? -Infinity) < 10 * 60_000) return false
  return true
}

const ago = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `hace ${s} s`
  const m = Math.round(s / 60)
  return m < 60 ? `hace ${m} min` : `hace ${Math.round(m / 60)} h`
}
/** Una lectura vieja deja de estar comprobada. */
export function aged(r: Reading | undefined, now: number, maxMs = 60_000): Certainty {
  if (!r) return 'sin comprobar'
  return now - r.at > maxMs ? 'sin comprobar' : r.state
}

/**
 * Para el cerebro: lo que ha pasado en los últimos 15 min y las lecturas, cada cosa con lo segura que es.
 * Las aperturas y cierres se resumen (no 40 líneas de pestañas).
 */
export function envPrompt(s: EnvSnapshot, now: number): string {
  const recent = s.events.filter((e) => now - e.t < 15 * 60_000)
  const lines: string[] = []
  const r = (name: string, x: Reading | undefined, unit: string) => {
    const st = aged(x, now)
    lines.push(x ? `${name}: ${Math.round(x.value * 10) / 10}${unit} [${st}, ${ago(now - x.at)}]` : `${name}: [sin comprobar]`)
  }
  r('Procesador del ordenador', s.cpu, ' %')
  r('Memoria del ordenador', s.ram, ' %')
  r('Disco del sistema libre', s.disk, ' GB')
  if (s.gpu) r('Gráfica', s.gpu, ' %')
  if (s.devices) {
    const by = (k: Device['kind']) => [...new Set(s.devices!.list.filter((d) => d.kind === k).map((d) => cleanDevice(d.label)).filter(Boolean))].join(', ') || 'ninguno'
    lines.push(`Conectados (Windows los ve; que den señal NO está comprobado) [visto, ${ago(now - s.devices.at)}]: micrófonos: ${by('audioinput')} · cámaras: ${by('videoinput')} · salidas de sonido: ${by('audiooutput')}`)
  } else lines.push('Micrófonos y cámaras conectados: [sin comprobar]')
  const important = recent.filter((e) => e.level !== 'info' || !/^(open|close)$/.test(e.kind)).slice(-12)
  const opens = recent.filter((e) => e.kind === 'open').length
  const closes = recent.filter((e) => e.kind === 'close').length
  if (important.length) lines.push('Sucesos (últimos 15 min):', ...important.map((e) => `- ${ago(now - e.t)}: ${e.text} [${e.state}]`))
  if (opens || closes) lines.push(`Ventanas en los últimos 15 min: ${opens} abiertas y ${closes} cerradas${recent.filter((e) => /^(open|close)$/.test(e.kind)).slice(-4).map((e) => ` · ${e.text}`).join('')}`)
  if (!important.length && !opens && !closes) lines.push('Sucesos: nada destacable en los últimos 15 min [visto].')
  return (
    'ENTORNO (vigilante de S.I.O.N.; cada dato dice lo seguro que es):\n' +
    lines.join('\n') +
    '\nREGLA: di que algo «funciona» o «va bien» SOLO si está [comprobado] ahora. Si es [visto], dilo como lo que vio; si es [supuesto], dilo como suposición; si es [sin comprobar], di que no lo ha podido comprobar.'
  )
}

/** ¿Pregunta por el estado del ordenador o por lo que gasta un programa? Entonces se mide en el momento. */
export function asksAboutPc(said: string): boolean {
  const t = said.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  return /\b(memoria|ram|procesador|cpu|grafica|disco|gasta|consume|consumiendo|gastando|lento|lenta|va (bien|mal)|funciona|rendimiento|cuelga|colgad|congelad|no responde|se ha (cerrado|caido)|que (esta )?pasa(ndo)?|estado del (ordenador|pc)|como (esta|va) el (ordenador|pc))\b/.test(t)
}

/** Lo medido de los programas, para el cerebro (los 8 que más gastan y, si los nombra, esos). */
export interface ProcRow {
  p: string
  n: number
  ws: number
  priv: number
  cpu: number
}
export function procsPrompt(rows: ProcRow[], said: string, now: number): string {
  const t = said.toLowerCase()
  const named = rows.filter((r) => t.includes(appName(r.p).toLowerCase()) || t.includes(r.p.toLowerCase()))
  const top = rows.slice(0, 8)
  const show = [...named, ...top.filter((r) => !named.includes(r))]
  const fmt = (r: ProcRow) => `${appName(r.p)} (${r.p}.exe): ${r.n} proceso${r.n === 1 ? '' : 's'}, ${r.ws} MB en uso, procesador ${r.cpu} %`
  return `PROGRAMAS MEDIDOS AHORA [comprobado, ${new Date(now).toLocaleTimeString('es-ES')}] (memoria de más a menos):\n${show.map(fmt).join('\n')}`
}
