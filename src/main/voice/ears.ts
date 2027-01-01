import { brainError } from '@shared/brains'

/**
 * Oído de S.I.O.N.: el audio grabado mientras el usuario pulsa «Hablar» se envía a Whisper de Groq (gratuito)
 * y vuelve como texto. Solo se graba mientras se pulsa: nunca escucha a escondidas.
 */
export const WHISPER_MODEL = 'whisper-large-v3-turbo'

/**
 * Pista de vocabulario para Whisper: SOLO palabras sueltas, nunca una orden. Antes era «Oye Sion, pon una canción en
 * YouTube. Abre GOD'S FAM y OBS.» y, con el micrófono oyendo solo ruido, Whisper devolvía la pista: «Abre GOD'S FAM.»
 * (medido el 1-1-2027: 3 de 3 veces). Así S.I.O.N. abría GOD'S FAM y OBS sin que nadie se lo pidiera.
 */
export const WHISPER_HINT = "Sion, GOD'S FAM, OBS, YouTube, Brave, versículo, diapositiva."
const HINT_WORDS = new Set(['oye', 'sion', 'sión', 'gods', 'god', 's', 'fam', 'obs', 'youtube', 'brave', 'versiculo', 'versículo', 'diapositiva', 'y'])

/** Frases que Whisper «oye» en el silencio o el ruido (subtítulos de vídeos con los que aprendió, o la propia pista). */
export function isPhantom(text: string): boolean {
  const t = text.toLowerCase().replace(/[¡!¿?.,…"«»:;]/g, '').trim()
  if (!t) return true
  // solo palabras de la pista («Sion.», «GOD'S FAM, OBS»): es la pista repetida, no una orden
  if (t.split(/[\s'’-]+/).filter(Boolean).every((w) => HINT_WORDS.has(w))) return true
  return /amara\.?org|subt[ií]tul|suscr[ií]b|dale (a )?like|gracias por (ver|vernos|su atenci[oó]n)|nos vemos en el pr[oó]ximo|^(gracias|m[uú]sica|aplausos|risas)$/.test(t)
}

export async function transcribe(audio: Uint8Array, mime: string, key: string, f: typeof fetch = fetch): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  if (audio.byteLength < 2000) return { ok: false, error: 'No he oído nada. Mantenga pulsado mientras habla.' }
  const ext = mime.includes('ogg') ? 'ogg' : mime.includes('wav') ? 'wav' : 'webm'
  const form = new FormData()
  form.append('file', new Blob([audio as Uint8Array<ArrayBuffer>], { type: mime }), `voz.${ext}`)
  form.append('model', WHISPER_MODEL)
  form.append('language', 'es')
  // pista de vocabulario: así escribe «Oye Sion» y los programas bien, en vez de «Oresión» u «oye señor»
  form.append('prompt', WHISPER_HINT)
  form.append('response_format', 'json')
  form.append('temperature', '0')
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 30_000)
  try {
    const r = await f('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', body: form, headers: { authorization: `Bearer ${key}` }, signal: ctl.signal })
    if (!r.ok) return { ok: false, error: brainError(r.status, 'El oído (Groq)') }
    const j = (await r.json()) as { text?: string }
    const text = (j.text ?? '').trim()
    // Whisper a veces «oye» frases típicas de subtítulos en el silencio
    if (!text || isPhantom(text)) return { ok: false, error: 'No le he entendido. ¿Puede repetirlo?' }
    return { ok: true, text }
  } catch {
    return { ok: false, error: brainError(0, 'El oído (Groq)') }
  } finally {
    clearTimeout(t)
  }
}
