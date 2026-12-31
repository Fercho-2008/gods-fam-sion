/** Encontrar un nombre (escena de OBS, contacto…) aunque el usuario lo diga sin tildes, en minúsculas o a medias. */
export const normName = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ ]+/g, ' ')
    .replace(/\b(la|el|los|las|de|del|a|al|escena|fuente|contacto|mi|mis)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** La escena (o el audio) que el usuario quiere decir, aunque lo diga sin tildes o a medias. null = ninguna se parece. */
export function pickName(query: string, names: string[]): string | null {
  const q = normName(query)
  if (!q) return null
  const exact = names.find((n) => normName(n) === q)
  if (exact) return exact
  const starts = names.filter((n) => normName(n).startsWith(q))
  if (starts.length === 1) return starts[0]
  const has = names.filter((n) => normName(n).includes(q) || q.includes(normName(n)))
  if (has.length === 1) return has[0]
  // por palabras: la que comparte más palabras (y sin empate)
  const words = q.split(' ')
  const scored = names.map((n) => ({ n, s: words.filter((w) => w.length > 2 && normName(n).split(' ').some((x) => x.startsWith(w) || w.startsWith(x))).length })).sort((a, b) => b.s - a.s)
  return scored[0]?.s && scored[0].s > (scored[1]?.s ?? 0) ? scored[0].n : null
}

