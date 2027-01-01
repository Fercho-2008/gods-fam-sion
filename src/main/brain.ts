import { PROVIDERS, brainError, buildMessages, pickModel, type ChatMessage, type ProviderId } from '@shared/brains'

/** Resultado de hablar con un cerebro. Nunca lanza: devuelve el error en palabras claras. */
export type BrainResult = { ok: true; text: string; model: string; ms: number; quota?: Quota } | { ok: false; error: string; status: number; quota?: Quota; detail?: string }

/** Cuota que el proveedor dice que queda (solo si la manda en las cabeceras: Groq sí; Gemini y NVIDIA no). */
export interface Quota { remaining: number; limit: number; reset: string; at: string }

export function readQuota(h: Headers): Quota | undefined {
  const rem = h.get('x-ratelimit-remaining-requests')
  const lim = h.get('x-ratelimit-limit-requests')
  if (rem === null || lim === null) return undefined
  return { remaining: Number(rem), limit: Number(lim), reset: h.get('x-ratelimit-reset-requests') ?? '', at: new Date().toISOString() }
}

type Fetch = typeof fetch

const TIMEOUT_MS = 30_000

async function call(url: string, key: string, init: RequestInit, f: Fetch): Promise<Response> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS)
  try {
    return await f(url, { ...init, signal: ctl.signal, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', ...(init.headers ?? {}) } })
  } finally {
    clearTimeout(t)
  }
}

/** Lista los modelos del proveedor y elige el de conversación. Sirve también para comprobar la clave. */
export async function checkKey(id: ProviderId, key: string, f: Fetch = fetch): Promise<{ ok: true; model: string; count: number } | { ok: false; error: string }> {
  const p = PROVIDERS[id]
  try {
    const r = await call(`${p.base}/models`, key, { method: 'GET' }, f)
    if (!r.ok) return { ok: false, error: brainError(r.status, p.name) }
    const j = (await r.json()) as { data?: { id: string }[] }
    const ids = (j.data ?? []).map((m) => m.id.replace(/^models\//, ''))
    const model = pickModel(p, ids)
    return model ? { ok: true, model, count: ids.length } : { ok: false, error: `${p.name} no ofrece ningún modelo de conversación con esta clave.` }
  } catch {
    return { ok: false, error: brainError(0, p.name) }
  }
}

/** Lee una respuesta en streaming (SSE de tipo OpenAI) y avisa con el texto acumulado cada vez que llega un trozo. */
export async function readStream(r: Response, onDelta: (text: string) => void): Promise<{ text: string; finish: string }> {
  let text = ''
  let finish = ''
  let buf = ''
  const dec = new TextDecoder()
  const line = (l: string) => {
    const s = l.trim()
    if (!s.startsWith('data:')) return
    const d = s.slice(5).trim()
    if (!d || d === '[DONE]') return
    try {
      const j = JSON.parse(d) as { choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[] }
      const c = j.choices?.[0]?.delta?.content
      if (c) {
        text += c
        onDelta(text)
      }
      if (j.choices?.[0]?.finish_reason) finish = j.choices[0].finish_reason
    } catch {
      /* trozo roto: se ignora */
    }
  }
  for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
    buf += dec.decode(chunk, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      line(buf.slice(0, nl))
      buf = buf.slice(nl + 1)
    }
  }
  if (buf) line(buf)
  return { text, finish }
}

/** onDelta: si se da, la respuesta llega a trozos (stream) y se avisa con el texto acumulado: así S.I.O.N. habla antes. */
export async function chat(id: ProviderId, key: string, model: string, history: ChatMessage[], f: Fetch = fetch, now = new Date(), onDelta?: (text: string) => void): Promise<BrainResult> {
  const p = PROVIDERS[id]
  const t0 = Date.now()
  try {
    // Nemotron «piensa» antes de contestar y con la personalidad completa agotaba el límite sin escribir nada
    // (medido el 31-12-2026): se le pide contestar directamente
    const extra = /nemotron/i.test(model) ? { chat_template_kwargs: { enable_thinking: false } } : {}
    const r = await call(`${p.base}/chat/completions`, key, { method: 'POST', body: JSON.stringify({ model, messages: buildMessages(history, now), temperature: 0.7, max_tokens: 800, ...extra, ...(onDelta ? { stream: true } : {}) }) }, f)
    const quota = readQuota(r.headers)
    if (!r.ok) {
      const body = (await r.text().catch(() => '')).slice(0, 300)
      console.warn(`[cerebro] ${p.name} ${model}: HTTP ${r.status} ${body}`)
      return { ok: false, error: brainError(r.status, p.name), status: r.status, quota, detail: body }
    }
    let text: string
    let finish: string
    if (onDelta && r.body && /event-stream/.test(r.headers.get('content-type') ?? '')) {
      ;({ text, finish } = await readStream(r, onDelta))
    } else {
      const j = (await r.json()) as { choices?: { message?: { content?: string | null }; finish_reason?: string }[] }
      text = j.choices?.[0]?.message?.content ?? ''
      finish = j.choices?.[0]?.finish_reason ?? ''
    }
    // algunos modelos «piensan» en voz alta entre <think>…</think>: no se enseña
    text = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
    if (!text) {
      console.warn(`[cerebro] ${p.name} ${model}: vacía (${finish || '?'})`)
      return { ok: false, error: `${p.name} devolvió una respuesta vacía.`, status: 200, detail: finish }
    }
    return { ok: true, text, model, ms: Date.now() - t0, quota }
  } catch (e) {
    const detail = e instanceof Error ? (e.name === 'AbortError' ? 'tardó más de 30 s' : e.message) : String(e)
    console.warn(`[cerebro] ${p.name} ${model}: ${detail}`)
    // si tardó demasiado NO es «sin conexión»: el servicio está saturado (pasó con NVIDIA el 1-1-2027)
    const slow = e instanceof Error && e.name === 'AbortError'
    return { ok: false, error: slow ? `${p.name} está tardando demasiado (más de 30 s): ahora mismo está saturado.` : brainError(0, p.name), status: 0, detail }
  }
}

/**
 * Pregunta «en bruto» (sin la personalidad de S.I.O.N. ni el historial): para tareas internas como el piloto, que
 * necesita respuestas cortas en JSON y gastar pocos tokens. Temperatura baja: decide, no conversa.
 */
export async function complete(id: ProviderId, key: string, model: string, system: string, user: string, f: Fetch = fetch): Promise<BrainResult> {
  const p = PROVIDERS[id]
  const t0 = Date.now()
  try {
    const extra = /nemotron/i.test(model) ? { chat_template_kwargs: { enable_thinking: false } } : {}
    const r = await call(`${p.base}/chat/completions`, key, { method: 'POST', body: JSON.stringify({ model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], temperature: 0.2, max_tokens: 400, ...extra }) }, f)
    const quota = readQuota(r.headers)
    if (!r.ok) return { ok: false, error: brainError(r.status, p.name), status: r.status, quota, detail: (await r.text().catch(() => '')).slice(0, 300) }
    const j = (await r.json()) as { choices?: { message?: { content?: string | null } }[] }
    const text = (j.choices?.[0]?.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim()
    return text ? { ok: true, text, model, ms: Date.now() - t0, quota } : { ok: false, error: `${p.name} devolvió una respuesta vacía.`, status: 200 }
  } catch (e) {
    return { ok: false, error: brainError(0, p.name), status: 0, detail: e instanceof Error ? e.message : String(e) }
  }
}

/**
 * Modelos que pueden VER imágenes (gratis), por proveedor. Se prueba en este orden y se usa el primero con clave.
 * Probado de verdad el 31-12-2026 con una imagen con texto: Gemini Flash ✅; en Groq, Qwen 3.8 ✅ (0,8 s; Llama 4 ya
 * no existe allí); en NVIDIA, Nemotron 3.5 VL responde a veces «filtro de contenido no disponible» (por eso va el último).
 */
export const VISION_MODELS: Record<ProviderId, string> = {
  gemini: '',
  groq: 'qwen/qwen3.8-27b',
  nvidia: 'nvidia/nemotron-3.5-super-vl-120b-a12b'
}
/** Opciones para que no gasten la respuesta «pensando» (como Nemotron en el chat). */
const VISION_EXTRA: Partial<Record<string, object>> = {
  'qwen/qwen3.8-27b': { reasoning_effort: 'none' },
  'nvidia/nemotron-3.5-super-vl-120b-a12b': { chat_template_kwargs: { enable_thinking: false } }
}

/** Pregunta sobre una imagen (data URL JPEG/PNG). system = personalidad corta; nunca lanza. */
export async function vision(id: ProviderId, key: string, model: string, system: string, question: string, dataUrl: string, f: Fetch = fetch): Promise<BrainResult> {
  const p = PROVIDERS[id]
  const t0 = Date.now()
  try {
    const body = {
      model,
      temperature: 0.4,
      max_tokens: 700,
      ...VISION_EXTRA[model],
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: [{ type: 'text', text: question }, { type: 'image_url', image_url: { url: dataUrl } }] }
      ]
    }
    const r = await call(`${p.base}/chat/completions`, key, { method: 'POST', body: JSON.stringify(body) }, f)
    const quota = readQuota(r.headers)
    if (!r.ok) {
      const detail = (await r.text().catch(() => '')).slice(0, 300)
      console.warn(`[vista] ${p.name} ${model}: HTTP ${r.status} ${detail}`)
      return { ok: false, error: brainError(r.status, p.name), status: r.status, quota, detail }
    }
    const j = (await r.json()) as { choices?: { message?: { content?: string | null } }[] }
    const text = (j.choices?.[0]?.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim()
    if (!text) return { ok: false, error: `${p.name} devolvió una respuesta vacía.`, status: 200 }
    return { ok: true, text, model, ms: Date.now() - t0, quota }
  } catch (e) {
    return { ok: false, error: brainError(0, p.name), status: 0, detail: e instanceof Error ? e.message : String(e) }
  }
}