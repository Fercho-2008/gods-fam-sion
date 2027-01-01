import { z } from 'zod'

/**
 * Memoria de S.I.O.N. (Fase 2 «Presencia y memoria», pedida el 1-1-2027): lo que el usuario le pide recordar y sus
 * atajos de voz («prepara el culto» = varios pasos). Se comparte entre sus PCs por su cuenta de Cloudflare
 * (src/main/memorySync.ts). Solo guarda lo que el usuario le dice: «no hace falta que recuerde todo».
 *
 * Cada elemento lleva su fecha de cambio y, si se borra, se queda como «borrado» (sin texto) para que el otro PC
 * también lo borre: al juntar dos copias gana siempre el cambio más reciente de cada elemento.
 */
const Id = z.string().min(1).max(80)
export const FactSchema = z.object({ id: Id, text: z.string().max(300), at: z.number(), del: z.boolean().optional() })
export const ShortcutSchema = z.object({
  id: Id,
  phrase: z.string().max(60),
  steps: z.array(z.string().trim().min(1).max(200)).max(12),
  /** también sale como botón en «Acciones rápidas» */
  button: z.boolean().optional(),
  /** otras formas de decirlo, por raras que sean («abracadabra», «modo domingo»): hacen lo mismo */
  also: z.array(z.string().max(60)).max(10).optional(),
  at: z.number(),
  del: z.boolean().optional()
})
export const MemorySchema = z.object({
  v: z.literal(1).default(1),
  facts: z.array(FactSchema).max(500).default([]),
  shortcuts: z.array(ShortcutSchema).max(100).default([])
})
export type Fact = z.infer<typeof FactSchema>
export type Shortcut = z.infer<typeof ShortcutSchema>
export type Memory = z.infer<typeof MemorySchema>
export const emptyMemory = (): Memory => ({ v: 1, facts: [], shortcuts: [] })

/** minúsculas, sin acentos ni signos, sin «oye Sion» delante: así «¡Prepara el culto!» = «prepara el culto» */
export function plainPhrase(t: string): string {
  return t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:oye |hey |ey |hola )?(?:sion|zion|s i o n)\b\s*/, '')
    .replace(/^(?:por favor|porfa)\s+/, '')
    .replace(/\s+(?:por favor|porfa)$/, '')
    .trim()
}

/** el id de un atajo sale de su frase: el mismo atajo creado en los dos PCs es el mismo (no sale dos veces) */
export const shortcutId = (phrase: string) => 's:' + plainPhrase(phrase).slice(0, 70)

let seq = 0
export const newFactId = (now: number) => `f:${now.toString(36)}${(seq++ % 1296).toString(36).padStart(2, '0')}${Math.random().toString(36).slice(2, 6)}`

const live = <T extends { del?: boolean }>(xs: T[]) => xs.filter((x) => !x.del)
export const liveFacts = (m: Memory) => live(m.facts)
export const liveShortcuts = (m: Memory) => live(m.shortcuts)

/** Junta dos copias (la de este PC y la de Cloudflare): por cada elemento, el cambio más reciente. */
export function mergeMemory(a: Memory, b: Memory): Memory {
  const join = <T extends { id: string; at: number }>(x: T[], y: T[]) => {
    const map = new Map<string, T>()
    for (const it of [...x, ...y]) {
      const old = map.get(it.id)
      if (!old || it.at > old.at) map.set(it.id, it)
    }
    return [...map.values()].sort((p, q) => p.at - q.at)
  }
  return { v: 1, facts: join(a.facts, b.facts), shortcuts: join(a.shortcuts, b.shortcuts) }
}

/** ¿Las dos copias dicen lo mismo? (para no subir si no ha cambiado nada) */
export const sameMemory = (a: Memory, b: Memory) => JSON.stringify(mergeMemory(a, emptyMemory())) === JSON.stringify(mergeMemory(b, emptyMemory()))

export function addFact(m: Memory, text: string, now: number): Memory {
  const t = text.trim().replace(/\s+/g, ' ').slice(0, 300)
  if (!t) return m
  // lo mismo dicho otra vez no se repite
  if (liveFacts(m).some((f) => plainPhrase(f.text) === plainPhrase(t))) return m
  return { ...m, facts: [...m.facts, { id: newFactId(now), text: t, at: now }] }
}
export const removeFact = (m: Memory, id: string, now: number): Memory => ({
  ...m,
  facts: m.facts.map((f) => (f.id === id ? { id: f.id, text: '', at: now, del: true } : f))
})
/** «olvida lo de mi canción favorita»: borra los datos que contienen esas palabras (todas las importantes) */
export function forgetFacts(m: Memory, about: string, now: number): { memory: Memory; removed: string[] } {
  const words = plainPhrase(about)
    .split(' ')
    .filter((w) => w.length > 2 && !STOP.has(w))
  if (!words.length) return { memory: m, removed: [] }
  const hit = liveFacts(m).filter((f) => {
    const p = ' ' + plainPhrase(f.text) + ' '
    return words.every((w) => p.includes(w))
  })
  let out = m
  for (const f of hit) out = removeFact(out, f.id, now)
  return { memory: out, removed: hit.map((f) => f.text) }
}
const STOP = new Set(['que', 'los', 'las', 'del', 'por', 'con', 'una', 'uno', 'para', 'sobre', 'eso', 'esto', 'esa', 'ese', 'todo', 'sus'])

/**
 * Crea o cambia un atajo. `also` = otras formas de decirlo (sin darlo, se conservan las que tenía);
 * `old` = su frase anterior si se le cambia el nombre (se conservan el botón y las otras frases).
 */
export function saveShortcut(m: Memory, phrase: string, steps: string[], now: number, button?: boolean, also?: string[], old?: string): Memory {
  const id = shortcutId(phrase)
  const clean = steps.map((s) => s.trim()).filter(Boolean).slice(0, 12)
  const oldId = old ? shortcutId(old) : id
  const prev = m.shortcuts.find((s) => s.id === oldId && !s.del) ?? m.shortcuts.find((s) => s.id === id && !s.del)
  const main = plainPhrase(phrase)
  const others = [...new Map((also ?? prev?.also ?? []).map((a) => a.trim().replace(/\s+/g, ' ').slice(0, 60)).filter((a) => plainPhrase(a) && plainPhrase(a) !== main).map((a) => [plainPhrase(a), a] as const)).values()].slice(0, 10)
  const sc: Shortcut = {
    id,
    phrase: phrase.trim().replace(/\s+/g, ' ').slice(0, 60),
    steps: clean,
    at: now,
    ...((button ?? prev?.button) ? { button: true } : {}),
    ...(others.length ? { also: others } : {})
  }
  const base = oldId !== id ? removeShortcut(m, oldId, now) : m
  return { ...base, shortcuts: [...base.shortcuts.filter((s) => s.id !== id), sc] }
}
export const removeShortcut = (m: Memory, id: string, now: number): Memory => ({
  ...m,
  shortcuts: m.shortcuts.map((s) => (s.id === id ? { id: s.id, phrase: '', steps: [], at: now, del: true } : s))
})

/** ¿Lo que ha dicho es uno de sus atajos? Vale igual con «oye Sion», «por favor» o signos. */
export function matchShortcut(text: string, m: Memory): Shortcut | null {
  const p = plainPhrase(text)
  if (!p) return null
  return liveShortcuts(m).find((s) => s.steps.length && [s.phrase, ...(s.also ?? [])].some((x) => plainPhrase(x) === p)) ?? null
}

/** «Cuando diga "prepara el culto", pon…», «cambia el atajo…», «también cuando diga…»: está CREANDO o CAMBIANDO un atajo
 *  (no hay que hacer los pasos ahora) */
export function isTeaching(text: string): boolean {
  const t = plainPhrase(text)
  return (
    /^(?:(?:a partir de ahora|desde ahora|de ahora en adelante) )?(?:tambien )?(?:cuando (?:yo )?(?:te )?diga|si (?:yo )?(?:te )?digo|cada vez que (?:te )?diga|(?:crea|creame|haz|hazme|guarda|guardame) un atajo|nuevo atajo)\b/.test(t) ||
    /^(?:cambia|cambiame|modifica|edita|arregla|corrige|ajusta|renombra|borra|quita|elimina|anade|agrega|pon|mete|saca)\b.{0,40}\batajo\b/.test(t) ||
    /\b(?:al|del|el|en el) atajo\b.{0,60}$/.test(t) && /^(?:anade|agrega|pon|mete|quita|saca|cambia|que (?:tambien|ademas|no))\b/.test(t)
  )
}
export const TEACH_NOTE =
  '(Aviso del programa) El usuario está CREANDO o CAMBIANDO un atajo de voz: responde SOLO con ACCIONES de atajos (shortcut o unshortcut). Para cambiar uno, manda shortcut con su misma frase y TODOS los pasos ya cambiados (y also con todas sus otras frases). NO hagas ahora ninguno de los pasos.'

/** Lo que se le manda al cerebro cuando dice un atajo: hacer todos los pasos, en orden. */
export function shortcutRequest(s: Shortcut): string {
  return `(Atajo del usuario «${s.phrase}») Haz TODO esto, en este orden, en un solo bloque ACCIONES:\n${s.steps.map((x, i) => `${i + 1}. ${x}`).join('\n')}`
}

/** Lo que sabe del usuario, para el cerebro (solo lo que él le pidió recordar). */
export function memoryPrompt(m: Memory): string {
  const f = liveFacts(m).slice(-60)
  const s = liveShortcuts(m).slice(-30)
  if (!f.length && !s.length) return ''
  return [
    'MEMORIA (lo que el usuario te pidió recordar; úsalo cuando venga a cuento, p. ej. «pon mi canción favorita» → la que diga aquí):',
    ...f.map((x) => '- ' + x.text),
    ...(s.length
      ? [
          'Sus atajos de voz (si dice la frase, el programa ya hace los pasos; para cambiarlos usa shortcut con la misma frase):',
          ...s.map((x) => `- «${x.phrase}»${x.also?.length ? ` (también: ${x.also.map((a) => '«' + a + '»').join(', ')})` : ''}: ${x.steps.map((p, i) => `${i + 1}) ${p}`).join(' ')}`)
        ]
      : [])
  ].join('\n')
}
