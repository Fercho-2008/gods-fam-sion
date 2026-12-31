import { brainError } from '@shared/brains'

/**
 * Oído de S.I.O.N.: el audio grabado mientras el usuario pulsa «Hablar» se envía a Whisper de Groq (gratuito)
 * y vuelve como texto. Solo se graba mientras se pulsa: nunca escucha a escondidas.
 */
export const WHISPER_MODEL = 'whisper-large-v3-turbo'

/** Frases que Whisper «oye» en el silencio o el ruido (vienen de subtítulos de vídeos con los que aprendió). */
export function isPhantom(text: string): boolean {
  const t = text.toLowerCase().replace(/[¡!¿?.,…"«»]/g, '').trim()
  if (!t) return true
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
  form.append('prompt', "Oye Sion, pon una canción en YouTube. Abre GOD'S FAM y OBS.")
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
