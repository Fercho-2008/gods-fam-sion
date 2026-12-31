/**
 * Buscar en Internet y contestar con fuentes (sin clave ni cuenta, coste 0 €): DuckDuckGo en versión HTML, se leen
 * las 2-3 mejores páginas y el cerebro contesta SOLO con lo que dicen, nombrando de dónde lo saca.
 * Se usa para lo que el cerebro no sabe o cambia con el tiempo (noticias, resultados, horarios, precios) y para
 * «cómo se hace X» en un programa (el piloto lo consulta cuando se atasca).
 */
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
type Fetch = typeof fetch

export interface SearchHit {
  title: string
  url: string
  snippet: string
}

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()

async function get(url: string, f: Fetch, ms: number): Promise<Response> {
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), ms)
  try {
    return await f(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'es-ES,es;q=0.9' }, signal: ac.signal, redirect: 'follow' })
  } finally {
    clearTimeout(t)
  }
}

/** Resultados de la búsqueda (título, dirección real y resumen). */
export async function search(query: string, f: Fetch = fetch): Promise<SearchHit[]> {
  const r = await get('https://html.duckduckgo.com/html/?kl=es-es&q=' + encodeURIComponent(query), f, 10_000)
  if (!r.ok) throw new Error(`el buscador respondió ${r.status}`)
  return parseResults(await r.text())
}

export function parseResults(html: string): SearchHit[] {
  const out: SearchHit[] = []
  const blocks = html.split(/class="result results_links/).slice(1)
  for (const b of blocks) {
    const a = b.match(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/)
    if (!a) continue
    let url = a[1].replace(/&amp;/g, '&')
    const real = url.match(/[?&]uddg=([^&]+)/)
    if (real) url = decodeURIComponent(real[1])
    if (url.startsWith('//')) url = 'https:' + url
    if (!/^https?:\/\//.test(url) || /duckduckgo\.com\/y\.js|[?&]ad_/.test(url)) continue // anuncios
    const sn = b.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/)
    out.push({ title: text(a[2]), url, snippet: sn ? text(sn[1]) : '' })
    if (out.length >= 8) break
  }
  return out
}

/** Texto principal de una página (sin menús, scripts ni estilos), recortado. */
export async function readPage(url: string, f: Fetch = fetch, max = 3500): Promise<string> {
  const r = await get(url, f, 7_000)
  if (!r.ok || !/text\/html|text\/plain/.test(r.headers.get('content-type') ?? 'text/html')) return ''
  const html = (await r.text()).slice(0, 1_500_000)
  const body = html
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
  const main = body.match(/<(article|main)[\s\S]*?<\/\1>/i)?.[0] ?? body
  return text(main).slice(0, max)
}

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '')
  } catch {
    return u
  }
}

/**
 * Busca y contesta. `ask` es el cerebro (con la personalidad de S.I.O.N.). Si el cerebro no puede, se dice lo que
 * dicen los resúmenes de los resultados, nunca algo inventado.
 */
export async function researchAnswer(query: string, ask: (prompt: string) => Promise<{ ok: boolean; text: string }>, f: Fetch = fetch): Promise<{ ok: boolean; say: string; sources: string[] }> {
  let hits: SearchHit[]
  try {
    hits = await search(query, f)
  } catch (e) {
    return { ok: false, say: 'No he podido buscar en Internet: ' + (e instanceof Error ? e.message : String(e)) + '. ¿Hay conexión?', sources: [] }
  }
  if (!hits.length) return { ok: false, say: `No he encontrado nada en Internet sobre «${query}».`, sources: [] }
  const top = hits.slice(0, 3)
  const pages = await Promise.all(top.map((h) => readPage(h.url, f).catch(() => '')))
  const sources = top.map((h) => host(h.url))
  const material = [
    ...top.map((h, i) => `[${i + 1}] ${h.title} (${host(h.url)})\nResumen: ${h.snippet}\n${pages[i] ? 'Texto: ' + pages[i] : ''}`),
    ...hits.slice(3, 6).map((h, i) => `[${i + 4}] ${h.title} (${host(h.url)}) — ${h.snippet}`)
  ].join('\n\n')
  const r = await ask(
    `(Búsqueda en Internet hecha por el programa para contestar al usuario.) Pregunta: «${query}».\n` +
      `Fecha de hoy: ${new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}.\n\n` +
      `Fuentes encontradas:\n${material}\n\n` +
      'Contesta la pregunta SOLO con lo que dicen estas fuentes, en 2-4 frases claras para leer en voz alta, y di de qué sitio lo sacas («según Wikipedia…»). ' +
      'Si las fuentes no lo dicen o se contradicen, dilo. No uses ACCIONES, ni listas, ni enlaces.'
  )
  if (r.ok && r.text.trim()) return { ok: true, say: r.text.replace(/ACCIONES:[\s\S]*?(\n|$)/, '').replace(/^DECIR:\s*/m, '').trim(), sources }
  // sin cerebro: lo que dice el primer resumen, tal cual y con su fuente
  const best = top.find((h) => h.snippet)
  return best ? { ok: true, say: `Según ${host(best.url)}: ${best.snippet}`, sources } : { ok: false, say: `He encontrado resultados sobre «${query}», pero no he podido leerlos.`, sources }
}
