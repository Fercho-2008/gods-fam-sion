/**
 * Filtro de coletillas (docs/JARVIS.md, Fase B): sea cual sea el modelo, S.I.O.N. no empieza cada respuesta con
 * «Por supuesto, señor» ni repite frases («Pausado en Brave. Pausado en Brave.», visto en el registro del 1-1-2027).
 */
const OPENERS = /^\s*(¡\s*)?(por supuesto|claro que s[ií]|claro|entendido|perfecto|excelente|muy bien|de acuerdo|con mucho gusto|enseguida|a sus [oó]rdenes|como desee|faltar[ií]a m[aá]s|s[ií], señor)(,?\s*(señor|se[ñn]or\s+\w+))?\s*[.!,;:]+\s*/i

/** Quita la coletilla del principio («Por supuesto, señor. …») si queda algo detrás con sentido. */
export function stripOpener(text: string): string {
  const m = text.match(OPENERS)
  if (!m) return text
  const rest = text.slice(m[0].length)
  if (rest.trim().length < 8) return text // «Entendido, señor.» a secas es la respuesta entera: se deja
  return rest.charAt(0).toUpperCase() + rest.slice(1)
}

/** Frases repetidas seguidas (misma frase dos veces): se deja una. */
export function dedupeSentences(text: string): string {
  const parts = text.split(/(?<=[.!?…])\s+/)
  const out: string[] = []
  for (const p of parts) {
    const k = p.trim().toLowerCase().replace(/[.!?…\s]+$/, '')
    if (k && out.some((o) => o.trim().toLowerCase().replace(/[.!?…\s]+$/, '') === k)) continue
    out.push(p)
  }
  return out.join(' ')
}

/** «señor» una vez como mucho en una respuesta (el resto se quita con su coma). */
export function oneSir(text: string): string {
  let seen = false
  return text.replace(/,?\s*\bseñor\b(?=[\s.,;:!?…]|$)/gi, (m) => {
    if (!seen) {
      seen = true
      return m
    }
    return ''
  })
}

export function tidyReply(text: string): string {
  return oneSir(dedupeSentences(stripOpener(text))).replace(/\s+([.,;:!?])/g, '$1').trim()
}
