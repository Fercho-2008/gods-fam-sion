/**
 * Resumen automático al acabar cada conversación (docs/JARVIS.md, Fase C). Decisión del usuario (1-1-2027):
 * «Lo importante, él decide»: S.I.O.N. elige qué merece recordarse, como mucho unas pocas cosas, nunca todo.
 * Se guarda con src «conversacion» (deducido, no dicho así): el cerebro sabe que no es tan seguro.
 */
import { z } from 'zod'
import { FACT_KINDS, type FactKind } from './memory'

/** Cuánto tiempo sin hablar cuenta como «conversación acabada». */
export const SUMMARY_IDLE_MS = 8 * 60_000
/** Con menos de esto dicho por él, no hay nada que resumir. */
export const SUMMARY_MIN_USER = 2

export const SUMMARY_SYSTEM = [
  'Eres la memoria de S.I.O.N., el asistente de escritorio del usuario. Te paso una conversación ya terminada y lo que YA está en la memoria.',
  'Saca SOLO lo que merece recordarse días después: datos personales que él haya contado, gustos y preferencias, proyectos en marcha, cosas pendientes, decisiones que tomó, fallos del ordenador o de programas que hayan salido, y cómo se hace algo que se aprendió.',
  'NO guardes: charla, bromas, preguntas de cultura general, órdenes sueltas ya hechas (abrir, volumen, poner una canción), nada que él haya pedido no guardar, ni contraseñas, números de tarjeta, datos bancarios o de salud.',
  'NO repitas lo que ya está en la memoria. Si corrige algo de la memoria, ponlo con la MISMA key que tiene allí.',
  'Como mucho 5. Si no hay nada importante, devuelve [] (lo normal es que haya poco o nada).',
  `Responde SOLO con JSON: [{"type":"${FACT_KINDS.join('|')}","key":"de qué trata en 2-4 palabras","text":"el dato en tercera persona, claro y corto"}]`
].join('\n')

const ItemZ = z.object({ type: z.enum(FACT_KINDS), key: z.string().trim().min(1).max(60), text: z.string().trim().min(3).max(300) })
export type SummaryItem = { kind: FactKind; key: string; text: string }

/** Lo que devuelve la IA → datos válidos (lo mal formado se descarta; nunca más de 5). */
export function parseSummary(reply: string): SummaryItem[] {
  const m = reply.match(/\[[\s\S]*\]/)
  if (!m) return []
  let raw: unknown
  try {
    raw = JSON.parse(m[0])
  } catch {
    return []
  }
  if (!Array.isArray(raw)) return []
  const out: SummaryItem[] = []
  for (const x of raw) {
    const p = ItemZ.safeParse(x)
    // nunca datos que parezcan contraseñas o tarjetas, aunque la IA los saque
    if (p.success && !/contrase|password|\b\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}\b|\bpin\b|iban/i.test(p.data.text)) out.push({ kind: p.data.type, key: p.data.key, text: p.data.text })
  }
  return out.slice(0, 5)
}

type M = { role: string; content: string; error?: boolean }
/** La parte de la conversación que falta por resumir (después del último mensaje ya resumido). */
export function toSummarize<T extends M>(msgs: T[], marker: string | null): T[] {
  let from = 0
  if (marker) {
    for (let i = msgs.length - 1; i >= 0; i--)
      if (msgs[i].content === marker) {
        from = i + 1
        break
      }
  }
  return msgs.slice(from).filter((m) => !m.error && (m.role === 'user' || m.role === 'assistant'))
}

/** El texto que se le manda a la IA: la conversación (recortada) y lo que ya sabe. */
export function summaryRequest(part: M[], memoryLines: string[]): string {
  const conv = part
    .slice(-40)
    .map((m) => `${m.role === 'user' ? 'USUARIO' : 'S.I.O.N.'}: ${m.content.replace(/\s+/g, ' ').slice(0, 500)}`)
    .join('\n')
  return `YA EN LA MEMORIA:\n${memoryLines.length ? memoryLines.join('\n') : '(nada)'}\n\nCONVERSACIÓN:\n${conv}`
}
