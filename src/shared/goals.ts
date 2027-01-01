/**
 * Tareas con objetivo (docs/JARVIS.md, Fase F). Una tarea guarda su objetivo, estado, pasos hechos, errores, resultado y
 * condición de fin; se guarda en disco tras cada paso y sigue al reiniciar S.I.O.N. Puro: sin Electron.
 * Sin límite fijo de 12 pasos: se para por TIEMPO, por CUPO de IA o por SEGURIDAD (lo delicado siempre pregunta).
 */
import { z } from 'zod'

export const GOAL_STATUS = ['running', 'paused', 'waiting', 'done', 'error', 'stopped'] as const
export type GoalStatus = (typeof GOAL_STATUS)[number]

const StepZ = z.object({ what: z.string().max(200), ok: z.boolean(), say: z.string().max(600), at: z.number() })
export const GoalZ = z.object({
  id: z.string().max(60),
  goal: z.string().max(1200),
  /** cuándo está terminada (la pone la IA al empezar si el usuario no la dice) */
  doneWhen: z.string().max(300).default(''),
  status: z.enum(GOAL_STATUS),
  priority: z.enum(['alta', 'normal', 'baja']).default('normal'),
  steps: z.array(StepZ).max(200).default([]),
  errors: z.number().int().default(0),
  result: z.string().max(1500).default(''),
  /** qué necesita del usuario, dicho exactamente (si está esperando) */
  needs: z.string().max(400).default(''),
  createdAt: z.number(),
  updatedAt: z.number(),
  /** tiempo trabajando de verdad (sin contar pausas ni esperas) y peticiones de IA gastadas */
  workMs: z.number().default(0),
  ai: z.number().int().default(0),
  /** límites actuales (al decir «sigue» tras llegar a uno, se amplían) */
  maxMs: z.number().default(0),
  maxAi: z.number().int().default(0),
  /** quién la empezó: usted, o S.I.O.N. investigando por su cuenta (esas cuentan para el límite diario) */
  by: z.enum(['usuario', 'sion']).default('usuario'),
  /** búsquedas en Internet hechas en esta tarea */
  web: z.number().int().default(0),
  /** número de la tarea en el panel */
  board: z.string().max(80).optional()
})
export type Goal = z.infer<typeof GoalZ>

export const LIMITS = { ms: 20 * 60_000, ai: 40, steps: 80, errorsInRow: 3, /** búsquedas por tarea que usted pide */ webPerTask: 5 }

export function newGoal(goal: string, now: number, doneWhen = '', id = `g${now.toString(36)}${Math.random().toString(36).slice(2, 5)}`, by: 'usuario' | 'sion' = 'usuario'): Goal {
  return GoalZ.parse({ id, goal: goal.trim().slice(0, 1200), doneWhen, status: 'running', createdAt: now, updatedAt: now, maxMs: LIMITS.ms, maxAi: LIMITS.ai, by })
}

/** ¿Se ha pasado de algún límite? Devuelve qué decirle (null = puede seguir). */
export function overLimit(g: Goal): string | null {
  if (g.workMs >= g.maxMs) return `llevo ${Math.round(g.workMs / 60_000)} minutos con ella`
  if (g.ai >= g.maxAi) return `he gastado ${g.ai} peticiones de IA en ella`
  if (g.steps.length >= LIMITS.steps) return `llevo ${g.steps.length} pasos`
  let row = 0
  for (let i = g.steps.length - 1; i >= 0 && !g.steps[i].ok; i--) row++
  if (row >= LIMITS.errorsInRow) return `han fallado ${row} pasos seguidos`
  return null
}

/** «sigue» tras un límite: se amplía otro tanto. */
export function extend(g: Goal): Goal {
  return { ...g, maxMs: g.workMs + LIMITS.ms, maxAi: g.ai + LIMITS.ai, status: 'running', needs: '' }
}

/** Al arrancar S.I.O.N.: las que estaban en marcha o esperando siguen (la pregunta pendiente se vuelve a hacer). */
export function toResume(list: Goal[]): Goal[] {
  return list.filter((g) => g.status === 'running' || g.status === 'waiting')
}

/** La decisión de la IA en cada vuelta. */
export type GoalMove =
  | { do: 'act'; actions: unknown[]; why: string }
  | { do: 'done'; report: string }
  | { do: 'ask'; question: string }
  | { do: 'fail'; report: string }

export function parseMove(text: string): GoalMove | null {
  const m = text.replace(/<think>[\s\S]*?<\/think>/g, '').match(/\{[\s\S]*\}/)
  if (!m) return null
  let o: Record<string, unknown>
  try {
    o = JSON.parse(m[0])
  } catch {
    return null
  }
  const s = (k: string) => String(o[k] ?? '').trim()
  switch (o.do) {
    case 'act':
      return Array.isArray(o.actions) && o.actions.length ? { do: 'act', actions: o.actions.slice(0, 4), why: s('why').slice(0, 200) } : null
    case 'done':
      return { do: 'done', report: s('report').slice(0, 1500) || 'Hecho.' }
    case 'ask':
      return s('question') ? { do: 'ask', question: s('question').slice(0, 400) } : null
    case 'fail':
      return { do: 'fail', report: s('report').slice(0, 1500) || 'No he podido.' }
    default:
      return null
  }
}

export const GOAL_SYSTEM = (catalog: string) =>
  [
    'Eres S.I.O.N. trabajando POR TU CUENTA en una tarea con objetivo, en el PC del usuario (Windows). Cada vuelta decides el SIGUIENTE paso mirando lo que ya hiciste y su resultado real.',
    'Piensa como una persona competente: primero mira cómo está todo (estado de OBS, ventanas, archivos…), luego cambia lo que haga falta y al final COMPRUEBA que ha quedado bien.',
    'Responde SOLO con UN objeto JSON en una línea:',
    '{"do":"act","actions":[<1 a 3 acciones del catálogo>],"why":"qué buscas con ellas, corto"}',
    '{"do":"done","report":"informe para el usuario: qué has encontrado, qué has cambiado y qué has comprobado, con datos reales de los resultados; lo que no pudiste, dilo"}',
    'El report y la question se leen EN VOZ ALTA: texto llano, sin asteriscos, almohadillas, listas ni enlaces; como mucho 6 frases, tratando de usted.',
    '{"do":"ask","question":"lo que necesitas de él, EXACTO (p. ej. «active el servidor WebSocket en OBS: Herramientas → Ajustes del servidor WebSocket»)"}',
    '{"do":"fail","report":"por qué no se puede, claro"}',
    'Haz SOLO lo que pide el objetivo. Si pide revisar, comprobar, mirar o un informe, usa solo acciones que MIRAN: no proyectes, no abras, no cambies ni pruebes nada «para ver si funciona» salvo que el objetivo lo pida con esas palabras. Lo que ya sabes por un resultado no lo vuelvas a consultar: úsalo.',
    'Si una acción FALLA, no la repitas (ni igual ni con otro nombre parecido): piensa qué significa el fallo. «No encuentro el programa» = no está instalado en este ordenador: no sigas intentando abrirlo; termina con fail explicándolo o haz lo demás que sí se pueda. Con dos fallos del mismo tipo, termina (fail o ask).',
    'Reglas: solo acciones del catálogo (el mismo formato JSON). No repitas un paso que ya salió bien. Si un paso falla, prueba otro camino o pregunta. No des por hecho nada que no aparezca en los RESULTADOS. Lo delicado (borrar, enviar, emitir en directo, pagar) lo pedirá el programa al usuario: tú propónlo igual si hace falta. Nunca contraseñas ni pagos.',
    'CATÁLOGO DE ACCIONES:',
    catalog
  ].join('\n')

/** Lo que se le manda a la IA en cada vuelta. */
export function goalTurn(g: Goal, context: string, now: number): string {
  const steps = g.steps.slice(-14).map((s, i) => `${g.steps.length - Math.min(14, g.steps.length) + i + 1}. ${s.what} → ${s.ok ? 'BIEN' : 'FALLÓ'}: ${s.say.replace(/\s+/g, ' ').slice(0, 300)}`)
  return [
    `OBJETIVO: ${g.goal}`,
    g.doneWhen ? `TERMINADA CUANDO: ${g.doneWhen}` : '',
    `HORA: ${new Date(now).toLocaleString('es-ES')}`,
    steps.length ? `LO HECHO Y SUS RESULTADOS REALES:\n${steps.join('\n')}` : 'Todavía no has hecho nada.',
    context
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** ¿Esta acción ya falló antes en la tarea? (no se repite a ciegas: se le devuelve a la IA para que cambie de camino) */
export function failedBefore(g: Goal, what: string): boolean {
  const k = (s: string) => s.toLowerCase().replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim()
  return g.steps.some((s) => !s.ok && k(s.what) === k(what))
}

/** ¿Ya salió bien 2 veces? (una para mirar y otra para comprobar tras un cambio; la tercera es dar vueltas) */
export function doneTwice(g: Goal, what: string): string | null {
  const k = (s: string) => s.toLowerCase().replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim()
  const ok = g.steps.filter((s) => s.ok && k(s.what) === k(what))
  return ok.length >= 2 ? ok.at(-1)!.say : null
}

/** Los fallos distintos de la tarea, para contarle qué pasó sin repetir lo mismo tres veces. */
export function distinctErrors(g: Goal, max = 3): string[] {
  return [...new Set(g.steps.filter((s) => !s.ok).map((s) => s.say.replace(/\s+/g, ' ').trim().slice(0, 160)))].slice(-max)
}

/** Frase para el panel y para «¿cómo va la tarea?». */
export function goalLine(g: Goal): string {
  const st: Record<GoalStatus, string> = { running: 'en marcha', paused: 'en pausa', waiting: 'esperando por usted', done: 'terminada', error: 'con errores', stopped: 'parada' }
  const last = g.steps.at(-1)
  return `«${g.goal}»: ${st[g.status]}, ${g.steps.length} paso${g.steps.length === 1 ? '' : 's'}${last ? `; lo último: ${last.what} (${last.ok ? 'bien' : 'falló'})` : ''}${g.needs ? `. Necesito: ${g.needs}` : ''}.`
}

/** Cuál es la tarea a la que se refiere («pausa la de OBS»): por palabras del objetivo; si no dice, la última activa. */
export function pickGoal(list: Goal[], which: string | undefined, states: GoalStatus[]): Goal | null {
  const cand = list.filter((g) => states.includes(g.status)).sort((a, b) => b.updatedAt - a.updatedAt)
  if (!which?.trim()) return cand[0] ?? null
  const words = which.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\W+/).filter((w) => w.length > 2)
  let best: Goal | null = null
  let score = 0
  for (const g of cand) {
    const t = g.goal.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    const s = words.filter((w) => t.includes(w)).length
    if (s > score) {
      score = s
      best = g
    }
  }
  return best ?? cand[0] ?? null
}
