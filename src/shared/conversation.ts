/**
 * La conversación guardada en el núcleo (docs/JARVIS.md, Fase B): sobrevive a cerrar y abrir S.I.O.N.
 * Decisión del usuario (1-1-2027): si vuelve el MISMO DÍA sigue donde lo dejó; al día siguiente empieza limpia
 * (lo importante queda en la memoria). Se guarda cifrada (DPAPI) en su carpeta de datos.
 */
import { z } from 'zod'

export const MAX_SAVED = 60

export const SavedMsgZ = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().max(20000),
  meta: z.string().max(300).optional(),
  error: z.boolean().optional(),
  topic: z.boolean().optional()
})
export type SavedMsg = z.infer<typeof SavedMsgZ>
export const SavedConvZ = z.object({ at: z.string(), msgs: z.array(SavedMsgZ).max(MAX_SAVED) })
export type SavedConv = z.infer<typeof SavedConvZ>

/** ¿Las dos fechas son el mismo día en la hora del PC? */
export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/**
 * Lo que se guarda: solo papel, texto, etiqueta y si fue error. Las preguntas de permiso pendientes NO
 * (tras reiniciar ya no se pueden contestar) y lo vacío tampoco. Como mucho los últimos 60 mensajes.
 */
export function toSaved(msgs: { role: string; content: string; meta?: string; error?: boolean; confirm?: string; topic?: boolean }[], now = new Date()): SavedConv {
  const keep = msgs
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim() && !m.confirm)
    .slice(-MAX_SAVED)
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content.slice(0, 20000), ...(m.meta ? { meta: m.meta.slice(0, 300) } : {}), ...(m.error ? { error: true } : {}), ...(m.topic ? { topic: true } : {}) }))
  return { at: now.toISOString(), msgs: keep }
}

/** La conversación para seguir hoy, o null si es de otro día (o está rota). */
export function restore(raw: unknown, now = new Date()): SavedMsg[] | null {
  const p = SavedConvZ.safeParse(raw)
  if (!p.success || !p.data.msgs.length) return null
  const at = new Date(p.data.at)
  if (Number.isNaN(at.getTime()) || !sameDay(at, now)) return null
  return p.data.msgs
}
