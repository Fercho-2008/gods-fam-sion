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

export async function chat(id: ProviderId, key: string, model: string, history: ChatMessage[], f: Fetch = fetch, now = new Date()): Promise<BrainResult> {
  const p = PROVIDERS[id]
  const t0 = Date.now()
  try {
    // Nemotron «piensa» antes de contestar y con la personalidad completa agotaba el límite sin escribir nada
    // (medido el 31-12-2026): se le pide contestar directamente
    const extra = /nemotron/i.test(model) ? { chat_template_kwargs: { enable_thinking: false } } : {}
    const r = await call(`${p.base}/chat/completions`, key, { method: 'POST', body: JSON.stringify({ model, messages: buildMessages(history, now), temperature: 0.7, max_tokens: 800, ...extra }) }, f)
    const quota = readQuota(r.headers)
    if (!r.ok) {
      const body = (await r.text().catch(() => '')).slice(0, 300)
      console.warn(`[cerebro] ${p.name} ${model}: HTTP ${r.status} ${body}`)
      return { ok: false, error: brainError(r.status, p.name), status: r.status, quota, detail: body }
    }
    const j = (await r.json()) as { choices?: { message?: { content?: string | null }; finish_reason?: string }[] }
    let text = j.choices?.[0]?.message?.content ?? ''
    // algunos modelos «piensan» en voz alta entre <think>…</think>: no se enseña
    text = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
    if (!text) {
      console.warn(`[cerebro] ${p.name} ${model}: vacía (${j.choices?.[0]?.finish_reason ?? '?'})`)
      return { ok: false, error: `${p.name} devolvió una respuesta vacía.`, status: 200, detail: j.choices?.[0]?.finish_reason ?? '' }
    }
    return { ok: true, text, model, ms: Date.now() - t0, quota }
  } catch (e) {
    const detail = e instanceof Error ? (e.name === 'AbortError' ? 'tardó más de 30 s' : e.message) : String(e)
    console.warn(`[cerebro] ${p.name} ${model}: ${detail}`)
    return { ok: false, error: brainError(0, p.name), status: 0, detail }
  }
}
