/**
 * Llevar el ratón del usuario hasta el botón del paso (petición del usuario, 1-1-2027: «que siga mi ratón, diciéndome
 * ahí no, un poco más a la derecha…»). Todo en píxeles reales de la pantalla.
 */
export interface Rect { x: number; y: number; w: number; h: number }

/** «x,y,ancho,alto» (lo que da UI Automation) → Rect, o null */
export function parseRect(r?: string): Rect | null {
  const m = r?.match(/^(-?\d+),(-?\d+),(\d+),(\d+)$/)
  if (!m) return null
  const [x, y, w, h] = m.slice(1).map(Number)
  return w > 0 && h > 0 ? { x, y, w, h } : null
}

/** Qué decirle según dónde está el ratón respecto al botón. inside = está encima: «ahí, pulse». */
export function pointerHint(p: { x: number; y: number }, r: Rect): { inside: boolean; text: string; dist: number } {
  const m = 4 // un poco de margen
  const inside = p.x >= r.x - m && p.x <= r.x + r.w + m && p.y >= r.y - m && p.y <= r.y + r.h + m
  // distancia al borde más cercano del botón (no al centro: un botón ancho ya está «cerca» por un lado)
  const dx = p.x < r.x ? r.x - p.x : p.x > r.x + r.w ? r.x + r.w - p.x : 0
  const dy = p.y < r.y ? r.y - p.y : p.y > r.y + r.h ? r.y + r.h - p.y : 0
  const dist = Math.round(Math.hypot(dx, dy))
  if (inside) return { inside, text: 'Ahí, pulse.', dist: 0 }
  const how = (v: number) => (Math.abs(v) > 450 ? 'bastante más' : Math.abs(v) > 120 ? 'más' : 'un poco más')
  const parts: string[] = []
  // la dirección que más falta, primero; la otra solo si también falta bastante
  const h = dx ? `${how(dx)} a la ${dx > 0 ? 'derecha' : 'izquierda'}` : ''
  const v = dy ? `${how(dy)} ${dy > 0 ? 'abajo' : 'arriba'}` : ''
  if (Math.abs(dx) >= Math.abs(dy)) {
    parts.push(h)
    if (v && Math.abs(dy) > 25) parts.push(v.replace(/^(bastante más|más|un poco más) /, (s) => (s.startsWith('un poco') ? 'un poco ' : '')))
  } else {
    parts.push(v)
    if (h && Math.abs(dx) > 25) parts.push(h.replace(/^(bastante más|más|un poco más) /, (s) => (s.startsWith('un poco') ? 'un poco ' : '')))
  }
  const txt = parts.filter(Boolean).join(' y ')
  return { inside, dist, text: (dist < 60 ? 'Casi. ' : 'Ahí no. ') + txt.charAt(0).toUpperCase() + txt.slice(1) + '.' }
}

/** El botón del paso: el nombre entre «…» del paso que se vea ahora (el más parecido si hay varios). */
export function stepTarget<T extends { n: string; r?: string; en: boolean }>(step: string, els: T[]): T | null {
  const names = [...step.matchAll(/«([^»]{1,60})»/g)].map((m) => m[1].replace(/[…\.]+$/, '').trim().toLowerCase())
  if (!names.length) return null
  const vis = els.filter((e) => e.n && e.en && parseRect(e.r))
  for (const n of names) {
    const exact = vis.find((e) => e.n.trim().toLowerCase().replace(/[…\.]+$/, '') === n)
    if (exact) return exact
  }
  for (const n of names) {
    const part = vis.find((e) => e.n.trim().toLowerCase().startsWith(n))
    if (part) return part
  }
  return null
}
