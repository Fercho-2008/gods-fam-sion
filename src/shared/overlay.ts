/**
 * Esfera emergente y tinte de pantalla (copiado del SION de GOD'S FAM): al activarse S.I.O.N. la pantalla se tiñe
 * un instante con sus colores, una luz recorre los bordes y aparece la esfera, en cualquier pestaña y, si la ventana
 * de S.I.O.N. no está delante, encima de los demás programas (ventana transparente que no recibe clics).
 */
export type Mode = 'idle' | 'listening' | 'transcribing' | 'thinking' | 'speaking'

export interface OverlayState {
  mode: Mode
  /** texto corto junto a la esfera */
  text: string
  /** volumen 0–1 (voz de S.I.O.N. o micrófono) */
  level: number
  /** ajuste: mostrar esfera y tinte */
  show: boolean
  tint: number
  size: number
  showText: boolean
  noLabel?: boolean
  light?: boolean
  textSize: number
}

export const MODE_LABEL: Record<Mode, string> = {
  idle: '',
  listening: 'Escuchando…',
  transcribing: 'Entendiendo…',
  thinking: 'Pensando…',
  speaking: 'Respondiendo…'
}

export const isActive = (m: Mode): boolean => m !== 'idle'
/** Se despierta (destello de tinte y bordes) al pasar de reposo a escuchar. */
export const isWake = (prev: Mode, next: Mode): boolean => prev === 'idle' && next === 'listening'
