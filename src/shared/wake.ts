/**
 * «Oye Sion» flexible (decisión del usuario): acepta oye / hey / ey / hola + sion / sión / zion / si on, pero no salta
 * con palabras que solo terminan en «-sión» (televisión, decisión…) gracias a las palabras señuelo de la gramática.
 * La detección se hace EN ESTE PC (Vosk): no se envía audio hasta que se ha oído «Oye Sion».
 */
export const WAKE_PREFIXES = ['oye', 'hey', 'ey', 'hola', 'oiga']
export const WAKE_NAMES = ['sion', 'sión', 'zion', 'si on', 'sí on']

/** Señuelos: absorben lo que se parece sin serlo (sin ellos saltaría con cualquier «…sión»). */
const DECOYS = ['televisión', 'decisión', 'misión', 'visión', 'versión', 'ocasión', 'canción', 'pasión', 'son', 'oye', 'hola', 'hey', 'ven', 'hermano', 'qué tal']

export function wakeGrammar(): string[] {
  const calls = WAKE_PREFIXES.flatMap((p) => WAKE_NAMES.map((n) => `${p} ${n}`))
  return [...calls, ...STOP_WORDS, ...DECOYS, '[unk]']
}

const norm = (t: string) =>
  t
    .toLowerCase()
    .replace(/[¡!¿?.,;:…"«»]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** «oye» tal como lo confunde a veces el reconocedor o Whisper. */
const PREFIX_LIKE = /^(oye|oyes|oyé|olle|oie|oe|hey|ey|eh|hola|oiga)$/
const NAME_LIKE = /^(sion|sión|zion|sio|syon|scion)$/

/** ¿El texto empieza por una llamada? («oye sión pon…» → sí; «la televisión» → no) */
export function isWakeCall(text: string): boolean {
  const w = norm(text).split(' ')
  if (w.length >= 2 && PREFIX_LIKE.test(w[0]) && NAME_LIKE.test(w[1])) return true
  if (w.length >= 3 && PREFIX_LIKE.test(w[0]) && /^s[ií]$/.test(w[1]) && w[2] === 'on') return true
  return false
}

/** Quita la llamada del principio: «Oye Sion, abre OBS.» → «abre OBS.» (con la puntuación original del resto). */
export function stripWake(text: string): string {
  const m = text.match(/^\s*[¡¿"«]*\s*(oye|oyes|oyé|olle|oie|oe|hey|ey|eh|hola|oiga)[\s,]+(s[ií]\s?[oó]n|zion|sio|syon|scion|s\.\s?i\.\s?o\.\s?n\.?)[\s,.!?:;…]*/i)
  return m ? text.slice(m[0].length).trim() : text.trim()
}

/** Confianza mínima media de las palabras de la llamada (más alta = menos falsos avisos). */
export const WAKE_MIN_CONF = 0.6

/**
 * Tras una llamada ya reconocida en el PC, Whisper a veces escribe mal el principio: «Oresión pon…», «Oye señor, pon…»,
 * «Oyesion…». Aquí se quita también eso (solo se usa con la frase que sigue a un «Oye Sion» detectado).
 */
export function stripWakeHeard(text: string): string {
  const s = stripWake(text)
  if (s !== text.trim()) return s
  const m =
    text.match(/^\s*[¡¿"«]*\s*(?:[oh]?[a-záéíóú]{0,4}[szc]i?[oó]n)[\s,.!?:;…]+/i) ??
    text.match(/^\s*[¡¿"«]*\s*(?:oye|oy|hoy|olle|oie|oi|o|ey|hey|eh|hola)[\s,]+(?:se[ñn]or|sim[oó]n|si[oó]|zi[oó]n?|se[oó]n|sean|s[ií])[\s,.!?:;…]+/i)
  return m ? text.slice(m[0].length).trim() : s
}
/**
 * Cortarle mientras habla (Fase B; decisión del usuario, 1-1-2027: «con palabras», no con cualquier voz).
 * Solo cuenta si la frase oída es SOLO eso («¡espera!», «cállate», «para ya», «Sion»): S.I.O.N. dice «para» muchas
 * veces dentro de sus frases («para usted»), pero nunca una frase que sea solo «para».
 */
export const STOP_WORDS = ['espera', 'cállate', 'calla', 'silencio', 'para', 'para ya', 'basta', 'sion', 'sion para', 'sion espera']

export function isStopCall(text: string): boolean {
  const n = norm(text).replace(/\[unk\]/g, '').replace(/\s+/g, ' ').trim()
  return !!n && (STOP_WORDS.includes(n) || /^(oye |hey |ey )?si[oó]n( para| espera| calla| cállate)?$/.test(n))
}