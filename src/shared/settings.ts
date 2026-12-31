import { z } from 'zod'
import { DEFAULT_ORDER } from './brains'

const Provider = z.enum(['nvidia', 'gemini', 'groq'])

/** Ajustes de S.I.O.N. (en %APPDATA%\GodsFamSion\settings.json). Todo campo nuevo con valor por defecto. */
export const SettingsSchema = z.object({
  userName: z.string().max(40).default('Señor'),
  brain: z
    .object({
      order: z.array(Provider).default(DEFAULT_ORDER),
      active: Provider.default('nvidia'),
      /** Modelo elegido por proveedor (se rellena al comprobar la clave). */
      models: z.record(z.string(), z.string()).default({})
    })
    .prefault({}),
  /** Leer en voz alta las respuestas. */
  voice: z.object({ speak: z.boolean().default(true) }).prefault({}),
  /** Peticiones gastadas hoy por proveedor: { día: 'AAAA-MM-DD', n: { nvidia: 3 } } */
  usage: z.object({ day: z.string().default(''), n: z.record(z.string(), z.number()).default({}) }).prefault({})
})

export type Settings = z.infer<typeof SettingsSchema>

export function parseSettings(raw: unknown): Settings {
  const r = SettingsSchema.safeParse(raw ?? {})
  return r.success ? r.data : SettingsSchema.parse({})
}

export function today(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Suma una petición al contador del día (se reinicia al cambiar de día). */
export function countRequest(s: Settings, provider: string, now = new Date()): Settings {
  const day = today(now)
  const n = s.usage.day === day ? { ...s.usage.n } : {}
  n[provider] = (n[provider] ?? 0) + 1
  return { ...s, usage: { day, n } }
}
