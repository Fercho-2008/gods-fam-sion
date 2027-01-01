import { z } from 'zod'
import { DEFAULT_ORDER } from './brains'

/** voz de Fish Audio por defecto: «Castellano» (la 09, elegida por el usuario el 1-1-2027) */
export const FISH_DEFAULT_VOICE = '5bb94403e2a44a0fb0ae2829e97cdeda'
/** la que venía antes por defecto («Narrador Terror»): quien la tenga sin haberla cambiado pasa a la nueva */
const FISH_OLD_DEFAULT = 'f9488c0dd5b84b748fd51c6deda08846'

const Provider = z.enum(['nvidia', 'gemini', 'groq'])

export const QuickSchema = z.object({ label: z.string().trim().min(1).max(30), text: z.string().trim().min(2).max(200) })
export type QuickAction = z.infer<typeof QuickSchema>
export const DEFAULT_QUICK: QuickAction[] = [
  { label: 'Preparar culto', text: "abre GOD'S FAM y abre OBS" },
  { label: 'Estado del PC', text: 'cuánto espacio libre tengo en el disco y cuánta memoria libre tengo' },
  { label: 'Mirar la pantalla', text: '¿qué hay en mi pantalla?' },
  { label: 'Mis notas', text: 'abre mis notas' }
]

/** Ajustes de S.I.O.N. (en %APPDATA%\GodsFamSion\settings.json). Todo campo nuevo con valor por defecto. */
export const SettingsSchema = z.object({
  userName: z.string().max(40).default('Señor'),
  /** los botones de «Acciones rápidas» ya pasaron a ser atajos de la memoria (1-1-2027) */
  quickInMemory: z.boolean().default(false),
  brain: z
    .object({
      order: z.array(Provider).default(DEFAULT_ORDER),
      active: Provider.default('nvidia'),
      /** Casi todo lo razona la IA (decisión del usuario, 31-12-2026); sin IA solo si no hay clave o la IA falla. */
      first: z.boolean().default(true),
      /** Modelo elegido por proveedor (se rellena al comprobar la clave). */
      models: z.record(z.string(), z.string()).default({})
    })
    .prefault({}),
  /** Leer en voz alta las respuestas. */
  voice: z.object({ speak: z.boolean().default(true), rate: z.number().int().min(-30).max(40).default(5), pitch: z.number().int().min(-40).max(20).default(-10),
    /** cartesia = voces de pago mientras haya saldo (Inworld → Cartesia → Álvaro); alvaro = siempre Álvaro, para no gastar */
    engine: z.enum(['cartesia', 'alvaro']).default('cartesia'),
    /** ID de la voz elegida en Cartesia: por defecto «Octavio», la que eligió el usuario (1-1-2027) */
    cartesiaVoice: z.string().max(100).default('9aea78cb-ba89-4a82-aa15-31b55a89b75d'),
    /** ID de la voz en Inworld (va ANTES que Cartesia; lo pega el usuario en Ajustes) */
    inworldVoice: z.string().max(200).default(''),
    /** ID de la voz en Fish Audio: «Castellano» (la 09, la que eligió el usuario el 1-1-2027) */
    fishVoice: z.string().max(100).default(FISH_DEFAULT_VOICE),
    /** orden de las voces de pago (el usuario lo cambia en Ajustes); después de todas, Álvaro */
    order: z.array(z.enum(['inworld', 'fish', 'cartesia'])).max(3).default(['fish', 'inworld', 'cartesia']),
    /** ID de voz propio de cada clave (otra cuenta = otra copia de la voz con otro ID); vacío = el general */
    keyVoices: z.record(z.string(), z.record(z.string(), z.string().max(200))).default({}),
    /** velocidad (%) y tono (semitonos) de las voces de pago: S.I.O.N. los aplica al audio (Fish no deja elegirlos) */
    paidRate: z.number().int().min(-15).max(15).default(0),
    paidSemis: z.number().min(-3).max(3).multipleOf(0.5).default(0) }).prefault({}),
  /** cuánto bromea: nada / poco / normal / mucho (por defecto, casi siempre) */
  humor: z.object({ level: z.enum(['nada', 'poco', 'normal', 'mucho']).default('mucho'), /** bromear también al manejar GOD'S FAM (nunca con versículos) */ godsfam: z.boolean().default(true) }).prefault({}),
  /**
   * Iniciativa (Fase E, decisiones del usuario del 1-1-2027): frecuencia elegible, Normal por defecto; ofrecer ayuda tras
   * 20 min en el mismo programa; investigar por su cuenta como mucho 3 veces al día (Fase F). Lo urgente se dice siempre.
   */
  initiative: z
    .object({
      level: z.enum(['apagada', 'poca', 'normal', 'mucha']).default('normal'),
      help: z.boolean().default(true),
      helpMinutes: z.number().int().min(5).max(120).default(20),
      researchPerDay: z.number().int().min(0).max(10).default(3)
    })
    .prefault({}),
  /** «Oye Sion»: deja el micrófono abierto escuchando la llamada (en este PC). Apagado hasta que el usuario lo encienda. */
  wake: z.object({ enabled: z.boolean().default(false) }).prefault({}),
  /** micrófono y altavoz elegidos (vacío = el predeterminado de Windows); por id y por nombre */
  audio: z.object({ micId: z.string().max(300).default(''), micLabel: z.string().max(300).default(''), outId: z.string().max(300).default(''), outLabel: z.string().max(300).default('') }).prefault({}),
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
      /** sin ninguna letra junto a la esfera flotante (ni lo que dice ni «Escuchando…») */
      noLabel: z.boolean().default(false),
      /** modo ligero: la esfera a 15 fotogramas y la base quieta (por si el PC va justo). Apagado por defecto. */
      light: z.boolean().default(false),
      textSize: z.number().int().min(11).max(26).default(15)
    })
    .prefault({}),
  /**
   * Acciones rápidas del centro de mando: cada una es una orden en palabras, que sigue el MISMO camino que si la
   * escribiera el usuario (órdenes del PC, guardián, permisos). Personalizables en Ajustes.
   */
  quick: z.array(QuickSchema).max(12).default(DEFAULT_QUICK),
  /** Programas del centro de mando: los que añade el usuario (por su nombre en el menú Inicio) y los fijos que ha quitado. */
  /** navegador para YouTube e Internet: auto = el predeterminado de Windows */
  web: z.object({ browser: z.enum(['auto', 'brave', 'chrome', 'edge', 'firefox', 'opera']).default('auto') }).prefault({}),
  /** OBS por su servidor WebSocket (127.0.0.1). Apagado hasta que el usuario lo active. La contraseña va cifrada aparte (secreto «obs»). */
  obs: z.object({ enabled: z.boolean().default(false), port: z.number().int().min(1).max(65535).default(4455) }).prefault({}),
  /** WhatsApp Web: contactos guardados SOLO en este ordenador y prefijo del país para los números de 9 cifras. */
  whatsapp: z.object({ contacts: z.array(z.object({ name: z.string().trim().min(1).max(60), phone: z.string().regex(/^\d{8,15}$/) })).max(300).default([]), prefix: z.string().regex(/^\d{1,4}$/).default('34') }).prefault({}),
  apps: z.object({ added: z.array(z.string().trim().min(1).max(80)).max(40).default([]), hidden: z.array(z.string().max(40)).max(40).default([]) }).prefault({}),
  /** Peticiones gastadas hoy por proveedor: { día: 'AAAA-MM-DD', n: { nvidia: 3 } } */
  usage: z.object({ day: z.string().default(''), n: z.record(z.string(), z.number()).default({}) }).prefault({})
})

export type Settings = z.infer<typeof SettingsSchema>

export function parseSettings(raw: unknown): Settings {
  const r = SettingsSchema.safeParse(raw ?? {})
  const s = r.success ? r.data : SettingsSchema.parse({})
  if (s.voice.fishVoice === FISH_OLD_DEFAULT) s.voice.fishVoice = FISH_DEFAULT_VOICE
  return s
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
