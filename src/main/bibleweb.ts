/**
 * Leer un pasaje de la Biblia desde Internet (BibleGateway, sin clave ni cuenta, coste 0 €) para decirlo en voz alta.
 * Lo pidió el usuario el 1-1-2027: «que pueda leer de internet» (no desde GOD'S FAM). No se guarda nada.
 */
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
type Fetch = typeof fetch

/** Cómo llama el usuario a cada traducción → nombre en BibleGateway. */
const VERSIONS: [RegExp, string, string][] = [
  [/^(rvr|rv|rvr ?60|rvr ?1960|reina ?valera( 1960)?|reina)$/, 'RVR1960', 'Reina-Valera 1960'],
  [/^(tla|lenguaje actual|traduccion en lenguaje actual)$/, 'TLA', 'Traducción en Lenguaje Actual'],
  [/^(ntv|nueva traduccion viviente)$/, 'NTV', 'Nueva Traducción Viviente'],
  [/^(nvi|nueva version internacional)$/, 'NVI', 'Nueva Versión Internacional'],
  [/^(dhh|dios habla hoy)$/, 'DHH', 'Dios Habla Hoy'],
  [/^(lbla|la biblia de las americas)$/, 'LBLA', 'La Biblia de las Américas'],
  [/^(nbla|nueva biblia de las americas)$/, 'NBLA', 'Nueva Biblia de las Américas'],
  [/^(pdt|palabra de dios para todos)$/, 'PDT', 'Palabra de Dios para Todos'],
  [/^(rvc|reina valera contemporanea)$/, 'RVC', 'Reina Valera Contemporánea'],
  [/^(rva|rva ?2015|reina valera actualizada)$/, 'RVA-2015', 'Reina Valera Actualizada']
]
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()

export function bibleVersion(v?: string): { code: string; name: string } {
  const p = plain(v ?? '')
  const hit = VERSIONS.find(([re]) => re.test(p))
  return hit ? { code: hit[1], name: hit[2] } : { code: 'RVR1960', name: 'Reina-Valera 1960' }
}

const ENT: Record<string, string> = { laquo: '«', raquo: '»', iexcl: '¡', iquest: '¿', mdash: '—', ndash: '–', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' }
const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&(laquo|raquo|iexcl|iquest|mdash|ndash|hellip|lsquo|rsquo|ldquo|rdquo);/g, (_m, n: string) => ENT[n] ?? ' ')
    .replace(/&amp;/g, '&')

/** Solo el texto bíblico de la página: sin títulos, números de versículo, notas ni referencias cruzadas. */
export function parsePassage(html: string): { ref: string; text: string } | null {
  const start = html.search(/<div class="version-[^"]*result-text-style/)
  if (start < 0) return null
  let body = html.slice(start)
  const end = body.search(/<a class="full-chap-link"|<div class="footnotes|<div class="crossrefs|<\/div>\s*<\/div>\s*<\/div>/)
  if (end > 0) body = body.slice(0, end)
  const text = decode(
    body
      .replace(/<h[1-6][\s\S]*?<\/h[1-6]>/g, ' ')
      .replace(/<sup[\s\S]*?<\/sup>/g, '')
      .replace(/<span class="chapternum">[\s\S]*?<\/span>/g, '')
      .replace(/<(br|\/p)\s*\/?>/g, ' ')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return null
  const ref = decode(html.match(/<div class="dropdown-display-text">([^<]+)</)?.[1] ?? '').trim()
  return { ref, text }
}

export async function readPassage(ref: string, version: string | undefined, f: Fetch = fetch): Promise<{ ok: boolean; say: string }> {
  const v = bibleVersion(version)
  const url = `https://www.biblegateway.com/passage/?search=${encodeURIComponent(ref)}&version=${v.code}`
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), 12_000)
  try {
    const r = await f(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'es-ES,es;q=0.9' }, signal: ac.signal })
    if (!r.ok) return { ok: false, say: `La página de la Biblia respondió con un error (${r.status}).` }
    const p = parsePassage(await r.text())
    if (!p) return { ok: false, say: `No he encontrado «${ref}» en la ${v.name}. ¿Me dice el libro y el capítulo otra vez?` }
    const cut = p.text.length > 6000 ? p.text.slice(0, 6000).replace(/\s+\S*$/, '') + '… (es muy largo: le he leído el principio).' : p.text
    return { ok: true, say: `${p.ref || ref}, ${v.name}. ${cut}` }
  } catch {
    return { ok: false, say: 'No llego a la página de la Biblia. ¿Hay Internet?' }
  } finally {
    clearTimeout(t)
  }
}
