/**
 * Motor de iniciativa de S.I.O.N. (docs/JARVIS.md, Fase E): decide SIN IA si merece la pena hablar por su cuenta.
 * La IA solo redacta la frase. Puro: sin Electron, para poder probarlo.
 * Decisiones del usuario (1-1-2027): frecuencia elegible, por defecto Normal; lo urgente siempre; nunca se calla solo;
 * ofrecer ayuda tras 20 min en el mismo programa; charla «siempre un poco»; investigar 3 al día (Fase F).
 */
export const INIT_LEVELS = ['apagada', 'poca', 'normal', 'mucha'] as const
export type InitLevel = (typeof INIT_LEVELS)[number]
export const LEVEL_NAMES: Record<InitLevel, string> = {
  apagada: 'Apagada (solo lo urgente)',
  poca: 'Poca (como mucho cada 30 min)',
  normal: 'Normal (como mucho cada 10 min)',
  mucha: 'Mucha (como mucho cada 3 min)'
}
const MIN = 60_000
/** Tiempo mínimo entre dos comentarios útiles, según la frecuencia. */
export const USEFUL_GAP: Record<InitLevel, number> = { apagada: Infinity, poca: 30 * MIN, normal: 10 * MIN, mucha: 3 * MIN }
/** La charla va más espaciada: «siempre un poco» (también en Normal). */
export const CHAT_GAP: Record<InitLevel, number> = { apagada: Infinity, poca: 180 * MIN, normal: 60 * MIN, mucha: 15 * MIN }
/** Después de hablar con él, se le deja tranquilo este rato (salvo urgencias). */
export const AFTER_TALK = 90_000

export type Priority = 'urgente' | 'util' | 'charla'
export type ReasonKind = 'problema' | 'pendiente' | 'ayuda' | 'saludo' | 'charla'

export interface Reason {
  kind: ReasonKind
  priority: Priority
  /** lo que pasa, con datos, para que la IA redacte (nunca se dice tal cual si hay IA) */
  facts: string
  /** lo que se dice si la IA no contesta (vacío = sin IA no se dice nada: la charla) */
  fallback: string
  /** para no repetir lo mismo */
  key: string
  created: number
  /** pasado este momento ya no tiene sentido decirlo */
  expires: number
}

export interface InitState {
  day: string
  lastUseful: number
  lastChat: number
  /** clave → cuándo se dijo */
  said: Record<string, number>
}
export const emptyInit = (day: string): InitState => ({ day, lastUseful: 0, lastChat: 0, said: {} })

export interface Moment {
  /** S.I.O.N. está escuchando, pensando o hablando */
  busy: boolean
  /** el usuario lleva 5 min sin tocar el ordenador */
  away: boolean
  /** la última vez que hablaron */
  lastTalk: number
}

/** Cuánto tiempo no se repite cada tipo de motivo. */
const REPEAT: Record<ReasonKind, number> = { problema: 30 * MIN, pendiente: 20 * 60 * MIN, ayuda: 20 * 60 * MIN, saludo: 20 * 60 * MIN, charla: 0 }
const RANK: Record<Priority, number> = { urgente: 0, util: 1, charla: 2 }

/**
 * Elige qué decir ahora (o nada). Reglas, por orden:
 * 1. nunca mientras él habla o S.I.O.N. está ocupado (se espera; no se pierde);
 * 2. lo urgente siempre, aunque la iniciativa esté apagada;
 * 3. lo demás solo si está en el ordenador, ha pasado un rato desde la última charla y lo permite la frecuencia;
 * 4. nada que ya haya dicho.
 */
export function decide(queue: Reason[], st: InitState, m: Moment, level: InitLevel, now: number, scale = 1): Reason | null {
  if (m.busy) return null
  // el saludo va antes que todo lo demás (salvo lo urgente): primero «buenas tardes», luego lo pendiente
  const rank = (r: Reason) => (r.kind === 'saludo' ? 0.5 : RANK[r.priority])
  const fresh = queue.filter((r) => r.expires > now && !isRepeat(r, st, now)).sort((a, b) => rank(a) - rank(b) || a.created - b.created)
  for (const r of fresh) {
    if (r.priority === 'urgente') return r
    if (level === 'apagada' || m.away || now - m.lastTalk < AFTER_TALK * scale) continue
    if (now - st.lastUseful < USEFUL_GAP[level] * scale) continue
    if (r.kind === 'saludo') return r // una vez al día; va antes que la charla
    if (r.priority === 'charla' && now - st.lastChat < CHAT_GAP[level] * scale) continue
    return r
  }
  return null
}

/** ¿Ya lo dijo hace poco? (cada tipo de motivo tiene su tiempo sin repetirse) */
export function isRepeat(r: Reason, st: InitState, now: number): boolean {
  return !!REPEAT[r.kind] && now - (st.said[r.key] ?? -Infinity) < REPEAT[r.kind]
}

/** Apunta que se ha dicho (no se repite y cuenta para la frecuencia). */
export function said(st: InitState, r: Reason, now: number): InitState {
  const s = { ...st, said: { ...st.said, [r.key]: now } }
  if (r.priority !== 'urgente') s.lastUseful = now
  if (r.priority === 'charla') s.lastChat = now
  return s
}

/** Al cambiar de día se olvida lo dicho (los pendientes se pueden recordar otra vez). */
export function rollDay(st: InitState, day: string): InitState {
  if (st.day === day) return st
  const keep = Object.fromEntries(Object.entries(st.said).filter(([k]) => k.startsWith('problema:')))
  return { ...st, day, said: keep }
}

/** Programas con los que tiene sentido ofrecer ayuda (no el navegador, ni el Explorador). */
const HELP_APPS: Record<string, string> = {
  obs64: 'OBS',
  obs32: 'OBS',
  photoshop: 'Photoshop',
  resolve: 'DaVinci Resolve',
  reaper: 'REAPER',
  winword: 'Word',
  excel: 'Excel',
  powerpnt: 'PowerPoint',
  audacity: 'Audacity',
  blender: 'Blender',
  'adobe premiere pro': 'Premiere',
  illustrator: 'Illustrator',
  afterfx: 'After Effects',
  canva: 'Canva',
  gimp: 'GIMP'
}
export function helpApp(proc: string, title: string): string | null {
  // solo la ventana de GOD'S FAM de verdad (su título EMPIEZA por «GOD'S FAM»): Claude o el navegador con «GOD'S FAM» en el título no cuentan
  if (/^god'?s ?fam\b/i.test(title) && !/sion/i.test(title) && !/^(claude|chrome|msedge|brave|firefox|opera|code|explorer)$/i.test(proc)) return "GOD'S FAM"
  return HELP_APPS[proc.toLowerCase()] ?? null
}

/** Sigue cuánto tiempo lleva en el mismo programa (cambiar un momento a S.I.O.N. no cuenta). */
export interface FgTrack {
  app: string | null
  since: number
  title: string
}
export function trackFg(t: FgTrack, proc: string, title: string, own: boolean, now: number): FgTrack {
  if (own) return t
  const app = helpApp(proc, title)
  if (app === t.app) return { ...t, title }
  return { app, since: now, title }
}

export function helpReason(t: FgTrack, minutes: number, now: number): Reason | null {
  if (!t.app || now - t.since < minutes * MIN) return null
  const mins = Math.round((now - t.since) / MIN)
  return {
    kind: 'ayuda',
    priority: 'util',
    facts: `Lleva ${mins} minutos seguidos con ${t.app} (ventana «${t.title.slice(0, 80)}»). Ofrécete a ayudar con algo concreto de ese programa, en una pregunta corta, sin agobiar.`,
    fallback: `Lleva un rato con ${t.app}. ¿Le echo una mano con algo?`,
    key: `ayuda:${t.app}`,
    created: now,
    expires: now + 10 * MIN
  }
}

export function pendingReason(fact: { id: string; text: string; at: number }, now: number): Reason {
  return {
    kind: 'pendiente',
    priority: 'util',
    facts: `Quedó pendiente de otro día (apuntado el ${new Date(fact.at).toLocaleDateString('es-ES')}): «${fact.text}». Recuérdaselo en una frase y pregunta si lo miráis ahora.`,
    fallback: `Por cierto, quedó pendiente: ${fact.text.replace(/[.]$/, '')}. ¿Lo miramos?`,
    key: `pendiente:${fact.id}`,
    created: now,
    expires: now + 8 * 60 * MIN
  }
}

export function problemReason(ev: { text: string; key?: string; state: string }, now: number): Reason {
  return {
    kind: 'problema',
    priority: 'util',
    facts: `El vigilante ha visto esto [${ev.state}]: ${ev.text} Cuéntaselo en una frase y ofrece ayuda si tiene sentido. Si es [supuesto] o [visto], no lo des por comprobado.`,
    fallback: ev.text,
    key: `problema:${ev.key ?? ev.text}`,
    created: now,
    expires: now + 5 * MIN
  }
}

export function urgentReason(ev: { text: string; key?: string; state: string }, now: number): Reason {
  return { ...problemReason(ev, now), priority: 'urgente', facts: `URGENTE, lo ha visto el vigilante [${ev.state}]: ${ev.text} Díselo ya, claro y corto, sin bromas.`, expires: now + 15 * MIN }
}

export function greetReason(hour: number, now: number): Reason {
  const when = hour < 13 ? 'buenos días' : hour < 21 ? 'buenas tardes' : 'buenas noches'
  return {
    kind: 'saludo',
    priority: 'charla',
    facts: `Es la primera vez que le ves hoy (${when}). Salúdale en una frase corta, con tu carácter. NO menciones pendientes ni avisos (se dicen aparte, después).`,
    fallback: `${when[0].toUpperCase()}${when.slice(1)}, señor.`,
    key: 'saludo',
    created: now,
    expires: now + 30 * MIN
  }
}

export function chatReason(fg: FgTrack, fgTitle: string, now: number, recent: string[] = [], proc = ''): Reason {
  return {
    kind: 'charla',
    priority: 'charla',
    facts: `No hay nada urgente ni pendiente. Tiene delante la ventana «${fgTitle.slice(0, 80)}»${proc ? ` (programa: ${proc})` : ''}${fg.app ? ` = ${fg.app}` : ''}; el título es solo el de esa ventana, no supongas más.${recent.length ? ` Ya dijiste hace poco: ${recent.map((x) => `«${x.slice(0, 120)}»`).join('; ')}. NO vuelvas sobre esos temas.` : ''} Di UN comentario breve y con gracia sobre lo que está haciendo o la hora, sin preguntarle nada obligatorio. Si no se te ocurre nada que valga la pena, responde solo: NADA`,
    fallback: '',
    key: `charla:${now}`,
    created: now,
    expires: now + 2 * MIN
  }
}

/** Instrucción para que la IA redacte (solo redacta: la decisión ya está tomada). */
export const DRAFT_SYSTEM = [
  'Eres S.I.O.N., el asistente de escritorio del usuario: mayordomo tipo JARVIS, irónico y fino, le tratas de usted («señor»), español de España.',
  'Vas a hablar POR TU CUENTA (él no te ha preguntado nada). Escribe SOLO la frase que dirás en voz alta: una o dos frases, como mucho 30 palabras, sin saludos de relleno, sin «ACCIONES», sin comillas, sin emojis.',
  'No prometas hacer nada: si quieres ayudar, pregúntale. No inventes datos que no estén en el motivo.'
].join('\n')

/** Limpia lo que escribe la IA; null si no vale (vacío, «NADA» o demasiado largo). */
export function cleanDraft(text: string | null): string | null {
  if (!text) return null
  const t = text.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^\s*(DECIR|S\.I\.O\.N\.)\s*:\s*/i, '').replace(/^["«]|["»]$/g, '').replace(/\s+/g, ' ').trim()
  if (!t || /^nada\.?$/i.test(t) || /ACCIONES\s*:/.test(t)) return null
  return t.length > 320 ? null : t
}
