/**
 * Seguimiento de tareas REAL para el panel «Tarea activa»: cada paso es una orden que S.I.O.N. ejecuta de verdad
 * (src/main/commands.ts) y el porcentaje sale de los pasos terminados, nunca de una animación.
 */
import { PLACE_TEXT, type Command } from './commands'

export type StepState = 'pending' | 'running' | 'done' | 'error' | 'waiting' | 'skipped'
export type TaskStatus = 'running' | 'waiting' | 'paused' | 'done' | 'error' | 'stopped'
export interface TaskStep {
  label: string
  state: StepState
  /** lo que contestó el paso (o el error), para «Detalles» */
  note?: string
}
export interface TaskState {
  id: string
  title: string
  steps: TaskStep[]
  status: TaskStatus
  startedAt: number
  endedAt?: number
  /** lo que necesita o el último aviso (tareas con objetivo) */
  note?: string
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const q = (s?: string) => (s ? `«${s}»` : '')

/** Texto corto de un paso, en infinitivo («Abrir OBS»): es lo que se enseña en la lista y bajo la esfera. */
export function stepLabel(c: Command): string {
  switch (c.kind) {
    case 'open': return `Abrir ${cap(c.app)}${c.place ? ` (${PLACE_TEXT[c.place]})` : ''}`
    case 'close': return `Cerrar ${cap(c.app)}`
    case 'place': return `Colocar ${cap(c.app)}: ${PLACE_TEXT[c.place]}`
    case 'volume': return c.op === 'set' ? `Volumen al ${c.value} %` : c.op === 'up' ? 'Subir el volumen' : c.op === 'down' ? 'Bajar el volumen' : c.op === 'mute' ? 'Silenciar el sonido' : 'Devolver el sonido'
    case 'time': return 'Decir la hora'
    case 'date': return 'Decir la fecha'
    case 'note': return 'Apuntar una nota'
    case 'notes': return c.op === 'read' ? 'Leer las notas' : 'Abrir las notas'
    case 'gf': return c.op === 'status' ? "Mirar GOD'S FAM" : `GOD'S FAM: ${c.text}`
    case 'type': return `Escribir en ${cap(c.app)}`
    case 'find': return `Buscar ${c.type && c.type !== 'cualquiera' ? c.type : 'archivos'}${c.name ? ' ' + q(c.name) : ''}`
    case 'vlcAdd': return 'Añadir a VLC'
    case 'vlcCtl': return 'Manejar VLC'
    case 'liveprep': return 'Preparar el directo'
    case 'openFile': return `Abrir el archivo ${q(c.name) || 'más reciente'}`.trim()
    case 'openFolder': return `Abrir la carpeta ${cap(c.where)}`
    case 'read': return `Leer ${q(c.name) || 'el documento'}`
    case 'look': return c.target === 'screen' ? 'Mirar la pantalla' : `Mirar la imagen ${q(c.name)}`.trim()
    case 'setting': return `Ajustar ${SETTING_TEXT[c.name]}`
    case 'settingsPage': return `Abrir Configuración: ${c.page}`
    case 'media': return ({ up: 'Subir el volumen del vídeo', down: 'Bajar el volumen del vídeo', set: `Poner el vídeo al ${c.value ?? 0} %`, mute: 'Silenciar el vídeo', unmute: 'Quitar el silencio del vídeo', pause: 'Pausar', play: 'Reanudar', next: 'Pasar al siguiente', prev: 'Volver al anterior' } as const)[c.op]
    case 'web': return c.op === 'play' ? (c.query ? `Poner «${c.query}» en YouTube` : 'Preguntar qué canción') : c.op === 'open' ? `Abrir ${c.site ?? 'la página'}` : `Buscar «${c.query ?? ''}»`
    case 'info': return `Consultar ${INFO_TEXT[c.what]}`
    case 'newFolder': return `Crear la carpeta ${q(c.name)}`
    case 'lock': return 'Bloquear el ordenador'
    case 'stopTask': return 'Parar las tareas por detrás'
    case 'goal': return `Tarea: ${c.goal}`
    case 'learn': return `Aprender: ${c.goal} (${cap(c.app)})`
    case 'skills': return c.op === 'list' ? 'Decir las habilidades' : 'Volver a probar una habilidad'
    case 'propose': return `Apuntar la propuesta: ${c.what}`
    case 'goalCtl': return ({ pause: 'Pausar la tarea', resume: 'Seguir con la tarea', stop: 'Parar la tarea', status: 'Decir cómo va la tarea' } as const)[c.op]
    case 'later': return `Para luego: ${c.text}`
    case 'pending': return c.op === 'list' ? 'Decir lo pendiente' : 'Quitar lo pendiente'
    case 'study': return `Estudiar ${cap(c.app)}`
    case 'guide': return `Guiarle en ${cap(c.app)}: ${c.goal}`
    case 'research': return `Buscar en Internet: ${q(c.query)}`
    case 'remember': return 'Apuntar en la memoria'
    case 'forget': return `Olvidar ${q(c.about)}`
    case 'shortcut': return `Guardar el atajo ${q(c.phrase)}`
    case 'unshortcut': return `Borrar el atajo ${q(c.phrase)}`
    case 'bible': return `Leer ${c.ref}${c.version ? ' (' + c.version.toUpperCase() + ')' : ''}`
    case 'ui': return `${cap(c.app)}: ${c.goal}`
    case 'mail': return c.op === 'send' ? `Correo a ${c.to ?? ''}` : c.op === 'summary' ? 'Resumir correos' : 'Mirar correos'
    case 'whatsapp': return `WhatsApp a ${cap(c.to)}`
    case 'waContact': return `Guardar el número de ${cap(c.name)}`
    case 'obs': return ({ scene: `OBS: escena ${q(c.name ?? '')}`, scenes: 'OBS: decir las escenas', status: 'Mirar OBS', record: c.on === false ? 'OBS: parar la grabación' : 'OBS: grabar', stream: c.on === false ? 'OBS: parar el directo' : 'OBS: emitir en directo', mute: c.on === false ? `OBS: devolver el sonido a ${q(c.name ?? 'el micro')}` : `OBS: silenciar ${q(c.name ?? 'el micro')}`, vcam: c.on === false ? 'OBS: apagar la cámara virtual' : 'OBS: encender la cámara virtual' } as const)[c.op]
  }
}
const SETTING_TEXT: Record<string, string> = { modoOscuro: 'el modo oscuro', luzNocturna: 'la luz nocturna', brillo: 'el brillo', wifi: 'el wifi', bluetooth: 'el Bluetooth', noMolestar: '«No molestar»' }
const INFO_TEXT: Record<string, string> = { bateria: 'la batería', disco: 'el disco', memoria: 'la memoria', procesador: 'el procesador', ip: 'la IP', encendido: 'el tiempo encendido', wifi: 'el wifi' }

/** Progreso real: pasos terminados (bien o mal) entre el total. */
export function progress(t: TaskState): number {
  if (!t.steps.length) return 0
  const done = t.steps.filter((s) => s.state === 'done' || s.state === 'error' || s.state === 'skipped').length
  return Math.round((done / t.steps.length) * 100)
}

/** El paso que se está haciendo (o esperando permiso). */
export const currentStep = (t: TaskState): TaskStep | undefined => t.steps.find((s) => s.state === 'running' || s.state === 'waiting')

/** Tablero de tareas: guarda las últimas y avisa de cada cambio (el proceso principal lo envía a la ventana). */
export class TaskBoard {
  private list: TaskState[] = []
  private stopRequested = new Set<string>()
  private n = 0
  constructor(private onChange: (t: TaskState) => void = () => {}, private now: () => number = Date.now, private keep = 30) {}

  create(title: string, cmds: Command[]): TaskState {
    const t: TaskState = { id: `t${++this.n}-${this.now()}`, title: title.trim().slice(0, 120) || 'Orden', steps: cmds.map((c) => ({ label: stepLabel(c), state: 'pending' })), status: 'running', startedAt: this.now() }
    this.list.unshift(t)
    this.list.length = Math.min(this.list.length, this.keep)
    this.emit(t)
    return t
  }
  get(id: string) {
    return this.list.find((t) => t.id === id)
  }
  all(): TaskState[] {
    return this.list.map((t) => ({ ...t, steps: t.steps.map((s) => ({ ...s })) }))
  }
  step(id: string, i: number, state: StepState, note?: string) {
    const t = this.get(id)
    if (!t || !t.steps[i]) return
    t.steps[i] = { ...t.steps[i], state, ...(note ? { note: note.slice(0, 300) } : {}) }
    t.status = state === 'waiting' ? 'waiting' : t.status === 'waiting' ? 'running' : t.status
    this.emit(t)
  }
  /** Fase F: las tareas con objetivo van añadiendo pasos según los deciden */
  addStep(id: string, label: string): number {
    const t = this.get(id)
    if (!t) return -1
    t.steps.push({ label: label.slice(0, 120), state: 'running' })
    if (t.steps.length > 60) t.steps.splice(0, t.steps.length - 60)
    this.emit(t)
    return t.steps.length - 1
  }
  /** estado de una tarea con objetivo (en pausa, esperando, en marcha…) y una nota */
  setStatus(id: string, status: TaskStatus, note?: string) {
    const t = this.get(id)
    if (!t) return
    if (status === 'done' || status === 'error' || status === 'stopped') return this.finish(id, status)
    t.status = status
    if (note) t.note = note.slice(0, 300)
    this.emit(t)
  }
  /** pedir que se pare: el paso en curso termina, los siguientes no se hacen */
  requestStop(id: string): boolean {
    const t = this.get(id)
    if (!t || t.endedAt) return false
    this.stopRequested.add(id)
    if (t.status === 'waiting') this.finish(id, 'stopped')
    return true
  }
  shouldStop(id: string) {
    return this.stopRequested.has(id)
  }
  finish(id: string, status: Exclude<TaskStatus, 'running' | 'waiting'>) {
    const t = this.get(id)
    if (!t || t.endedAt) return
    for (const s of t.steps) if (s.state === 'pending' || s.state === 'waiting' || s.state === 'running') s.state = 'skipped'
    t.status = status
    t.endedAt = this.now()
    this.stopRequested.delete(id)
    this.emit(t)
  }
  private emit(t: TaskState) {
    this.onChange({ ...t, steps: t.steps.map((s) => ({ ...s })) })
  }
}
