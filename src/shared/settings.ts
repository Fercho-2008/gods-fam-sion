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
  /** «Oye Sion»: deja el micrófono abierto escuchando la llamada (en este PC). Apagado hasta que el usuario lo encienda. */
  wake: z.object({ enabled: z.boolean().default(false) }).prefault({}),
  /** Acciones «aprendidas» que el usuario ya aprobó con «no volver a preguntar» (p. ej. 'apps.close:spotify'). */
  approved: z.array(z.string().max(200)).max(500).default([]),
  /** Esfera emergente y tinte de pantalla al activarse (como en GOD'S FAM). Activado por defecto. */
  orb: z
    .object({
      show: z.boolean().default(true),
      tint: z.number().min(0.3).max(1.6).default(1),
      size: z.number().int().min(160).max(400).default(280),
      /** mostrar lo que dice junto a la esfera (si no, solo «Escuchando…», «Pensando…»…) y tamaño de esa letra */
      showText: z.boolean().default(true),
      textSize: z.number().int().min(11).max(26).default(15)
    })
    .prefault({}),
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
