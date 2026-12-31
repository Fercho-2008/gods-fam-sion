/**
 * Estado del núcleo (la esfera): sale SOLO de lo que S.I.O.N. está haciendo de verdad.
 * Sin tarea, sin voz y sin cerebro trabajando → «Reposo» (la esfera casi quieta: nada que sugiera actividad).
 */
import type { Mode } from './overlay'
import { currentStep, type TaskState } from './tasks'

export type CoreState = 'reposo' | 'escuchando' | 'pensando' | 'hablando' | 'ejecutando' | 'autorizacion' | 'error' | 'sin-conexion'

export const CORE_TEXT: Record<CoreState, string> = {
  reposo: 'Reposo',
  escuchando: 'Escuchando',
  pensando: 'Pensando',
  hablando: 'Respondiendo',
  ejecutando: 'Ejecutando',
  autorizacion: 'Esperando autorización',
  error: 'Error',
  'sin-conexion': 'Sin conexión'
}

export interface CoreInput {
  mode: Mode
  task: TaskState | null
  online: boolean
  /** cuándo falló lo último (ms); el estado «Error» dura 6 s */
  errorAt: number
  now: number
}

export function coreState(i: CoreInput): CoreState {
  if (i.mode === 'listening') return 'escuchando'
  if (i.task?.status === 'waiting') return 'autorizacion'
  if (i.task?.status === 'running') return 'ejecutando'
  if (i.mode === 'thinking' || i.mode === 'transcribing') return 'pensando'
  if (i.mode === 'speaking') return 'hablando'
  if (i.now - i.errorAt < 6000) return 'error'
  if (!i.online) return 'sin-conexion'
  return 'reposo'
}

/** Frase bajo la esfera: qué está haciendo, en palabras. */
export function coreActivity(s: CoreState, i: CoreInput, wakeOn: boolean): string {
  const step = i.task ? currentStep(i.task) : undefined
  switch (s) {
    case 'escuchando': return 'Le escucho…'
    case 'autorizacion': return step ? `Necesito su permiso: ${step.label.toLowerCase()}` : 'Necesito su permiso para seguir'
    case 'ejecutando': return step ? `${step.label}…` : i.task!.title
    case 'pensando': return i.mode === 'transcribing' ? 'Entendiendo lo que ha dicho…' : 'Pensando la respuesta…'
    case 'hablando': return 'Respondiendo'
    case 'error': return 'Algo ha fallado: mire la conversación'
    case 'sin-conexion': return 'Sin Internet: solo órdenes del PC (abrir programas, volumen, archivos…)'
    case 'reposo': return wakeOn ? 'En espera. Diga «Oye Sion» o escriba su petición' : 'En espera. Escriba su petición o mantenga pulsado para hablar'
  }
}
