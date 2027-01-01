import { z } from 'zod'

/**
 * Ajustes y claves compartidos entre los PCs del usuario (pedido el 1-1-2027: «que sea prácticamente el mismo programa
 * con las mismas preferencias, incluso lo de que abra con Brave»). Van en el almacén de Cloudflare de su cuenta, en el
 * valor «ajustes»: los ajustes tal cual y las claves CIFRADAS con una contraseña suya (Cloudflare no puede leerlas).
 *
 * Cada apartado de los ajustes y cada clave lleva la fecha de su último cambio: al juntar gana el más reciente, y lo
 * que aún no tiene fecha (el PC nuevo con lo que traía de fábrica) vale 0, así que gana lo que ya estaba compartido.
 */

/** apartados de los ajustes que se comparten. Los de ESTE PC no: micrófono y altavoz, «Oye Sion» (micrófono abierto),
 *  el gasto del día y los contactos de WhatsApp (decisión anterior: solo en este ordenador). */
export const SHARED_SECTIONS = ['userName', 'brain', 'voice', 'humor', 'orb', 'web', 'obs', 'apps', 'approved'] as const
export type SharedSection = (typeof SHARED_SECTIONS)[number]

/** claves que no viajan: la de Cloudflare (hace falta para llegar al almacén) y las de la propia caja fuerte */
export const keyShared = (id: string) => id !== 'cloudflare' && !id.startsWith('vault.')

export const PrefSchema = z.object({ id: z.string().max(40), at: z.number(), value: z.unknown() })
export const VaultSchema = z.object({ salt: z.string().max(100), iv: z.string().max(100), tag: z.string().max(100), data: z.string().max(500_000) })
export const SharedSchema = z.object({ v: z.literal(1).default(1), prefs: z.array(PrefSchema).max(60).default([]), vault: VaultSchema.optional() })
export type Pref = z.infer<typeof PrefSchema>
export type Vault = z.infer<typeof VaultSchema>
export type Shared = z.infer<typeof SharedSchema>

export interface KeyEntry {
  v?: string
  at: number
  del?: boolean
}
export const KeyEntriesSchema = z.record(z.string().max(80), z.object({ v: z.string().max(5000).optional(), at: z.number(), del: z.boolean().optional() }))
/** lo que este PC sabe de cada clave: fecha del cambio y una huella para notar si ha cambiado */
export type KeyStamps = Record<string, { at: number; h: string; del?: boolean }>

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** pone fecha a los apartados de los ajustes de este PC que han cambiado desde la última vez */
export function stampPrefs(settings: Record<string, unknown>, prev: Pref[], now: number): Pref[] {
  return SHARED_SECTIONS.map((id) => {
    const cur = settings[id]
    const old = prev.find((p) => p.id === id)
    if (!old) return { id, at: 0, value: cur }
    return same(old.value, cur) ? old : { id, at: now, value: cur }
  })
}

/** ¿ha cambiado algún apartado compartido? (para no preguntar a Cloudflare por cada cambio que no viaja) */
export const prefsChanged = (settings: Record<string, unknown>, prev: Pref[]) => SHARED_SECTIONS.some((id) => !same(prev.find((p) => p.id === id)?.value, settings[id]))

/** junta por fecha; con la misma fecha gana la copia de Cloudflare (b) */
export function mergeByAt<T extends { at: number }>(a: Record<string, T>, b: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = { ...a }
  for (const [id, r] of Object.entries(b)) {
    const l = a[id]
    if (!l || r.at >= l.at) out[id] = r
  }
  return out
}

export const byId = <T extends { id: string }>(xs: T[]) => Object.fromEntries(xs.map((x) => [x.id, x])) as Record<string, T>

/** las claves de este PC con su fecha: las nuevas o cambiadas llevan la de ahora; las que tenía de antes sin fecha, 0 */
export function stampKeys(values: Record<string, string>, stamps: KeyStamps, now: number, hash: (v: string) => string): { stamps: KeyStamps; entries: Record<string, KeyEntry> } {
  const st: KeyStamps = { ...stamps }
  const entries: Record<string, KeyEntry> = {}
  for (const [id, v] of Object.entries(values)) {
    const h = hash(v)
    const old = st[id]
    if (!old) st[id] = { at: 0, h }
    else if (old.del || old.h !== h) st[id] = { at: now, h }
    entries[id] = { v, at: st[id].at }
  }
  // quitada en este PC: se borra también en los demás
  for (const [id, s] of Object.entries(st)) {
    if (id in values) continue
    if (!s.del) st[id] = { at: now, h: '', del: true }
    entries[id] = { at: st[id].at, del: true }
  }
  return { stamps: st, entries }
}

export const sameEntries = (a: Record<string, KeyEntry>, b: Record<string, KeyEntry>) => {
  const norm = (x: Record<string, KeyEntry>) => Object.keys(x).sort().map((k) => [k, x[k].at, x[k].del ? 1 : 0, x[k].v ?? ''])
  return same(norm(a), norm(b))
}
export const normPrefs = (p: Pref[]) => [...p].sort((x, y) => x.id.localeCompare(y.id))
