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

/** retry = el fallo es del servicio (sin cupo, caído, lento): se prueba con el otro oído */
export type EarResult = { ok: true; text: string; by?: string } | { ok: false; error: string; retry?: boolean }

export async function transcribe(audio: Uint8Array, mime: string, key: string, f: typeof fetch = fetch): Promise<EarResult> {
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
    if (!r.ok) return { ok: false, error: brainError(r.status, 'El oído (Groq)'), retry: r.status === 429 || r.status >= 500 }
    const j = (await r.json()) as { text?: string }
    const text = (j.text ?? '').trim()
    // Whisper a veces «oye» frases típicas de subtítulos en el silencio
    if (!text || isPhantom(text)) return { ok: false, error: 'No le he entendido. ¿Puede repetirlo?' }
    return { ok: true, text, by: 'Groq' }
  } catch {
    return { ok: false, error: brainError(0, 'El oído (Groq)'), retry: true }
  } finally {
    clearTimeout(t)
  }
}

/**
 * Oído de Cloudflare Workers AI (decisión del usuario, 1-1-2027): el MISMO modelo que Groq (Whisper large v3 turbo) con
 * mucho más cupo gratis (10.000 «neuronas» al día ≈ 214 minutos de audio; se renueva a las 00:00 UTC). Va primero;
 * si falla por cupo o por el servicio, S.I.O.N. prueba con Groq. La clave se guarda cifrada como «cuenta:token».
 */
export const CF_MODEL = '@cf/openai/whisper-large-v3-turbo'
export const cfUrl = (account: string) => `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${CF_MODEL}`
/** ID de cuenta de Cloudflare: 32 cifras hexadecimales. Token: letras, números, _ y - (unos 40). */
export const CF_ACCOUNT_RE = /^[a-f0-9]{32}$/
export const CF_TOKEN_RE = /^[A-Za-z0-9_-]{30,}$/

export async function transcribeCloudflare(audio: Uint8Array, account: string, token: string, f: typeof fetch = fetch): Promise<EarResult> {
  if (audio.byteLength < 2000) return { ok: false, error: 'No he oído nada. Mantenga pulsado mientras habla.' }
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 20_000)
  try {
    const body = { audio: Buffer.from(audio).toString('base64'), language: 'es', initial_prompt: WHISPER_HINT, vad_filter: true }
    const r = await f(cfUrl(account), { method: 'POST', body: JSON.stringify(body), headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, signal: ctl.signal })
    const j = (await r.json().catch(() => ({}))) as { success?: boolean; result?: { text?: string }; errors?: { code?: number; message?: string }[] }
    if (!r.ok || j.success === false) {
      const msg = j.errors?.map((e) => `${e.code ?? ''} ${e.message ?? ''}`).join('; ') ?? ''
      const spent = r.status === 429 || /allocation|neuron|limit|quota/i.test(msg)
      const bad = r.status === 401 || r.status === 403 || /auth|token/i.test(msg)
      return {
        ok: false,
        retry: true,
        error: spent ? 'El oído de Cloudflare se ha quedado sin cupo por hoy (vuelve a las 01:00).' : bad ? 'Cloudflare no acepta la clave del oído: revísela en Ajustes.' : `El oído de Cloudflare ha fallado (${r.status}).`
      }
    }
    const text = (j.result?.text ?? '').trim()
    if (!text || isPhantom(text)) return { ok: false, error: 'No le he entendido. ¿Puede repetirlo?' }
    return { ok: true, text, by: 'Cloudflare' }
  } catch {
    return { ok: false, error: 'No hay conexión con el oído de Cloudflare.', retry: true }
  } finally {
    clearTimeout(t)
  }
}

/** Comprueba la clave de Cloudflare sin gastar cupo (verificación del token). */
export async function checkCloudflare(account: string, token: string, f: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!CF_ACCOUNT_RE.test(account)) return { ok: false, error: 'El ID de cuenta de Cloudflare son 32 letras y números (a-f, 0-9). Cópielo de «Account ID».' }
  if (!CF_TOKEN_RE.test(token)) return { ok: false, error: 'Eso no parece un token de Cloudflare. Cópielo con «Copy API Token».' }
  try {
    const r = await f('https://api.cloudflare.com/client/v4/user/tokens/verify', { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) })
    const j = (await r.json().catch(() => ({}))) as { success?: boolean; result?: { status?: string } }
    if (r.ok && j.success && j.result?.status === 'active') return { ok: true }
    return { ok: false, error: 'Cloudflare dice que ese token no vale o no está activo.' }
  } catch {
    return { ok: false, error: 'No he podido comprobar la clave: no hay conexión con Cloudflare.' }
  }
}

/** Los dos oídos en orden: Cloudflare (si hay clave) y, si falla por el servicio, Groq. */
export async function hear(audio: Uint8Array, mime: string, keys: { cf?: { account: string; token: string }; groq?: string }, f: typeof fetch = fetch): Promise<EarResult> {
  let first: EarResult | null = null
  if (keys.cf) {
    first = await transcribeCloudflare(audio, keys.cf.account, keys.cf.token, f)
    if (first.ok || !first.retry || !keys.groq) return first
  }
  if (keys.groq) return transcribe(audio, mime, keys.groq, f)
  return first ?? { ok: false, error: 'Para oírle necesito una clave del oído (Cloudflare o Groq) en Ajustes.' }
}