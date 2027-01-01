/** Atajos de teclado que el piloto puede pulsar (puro: sin Electron). */
/** «ctrl+l», «m», «alt+r»… → formato de SendKeys. Solo UNA combinación y nunca las que cierran, borran o salen. */
export function shortcutKeys(s: string): string | null {
  const k = s.trim().toLowerCase().replace(/\s+/g, '')
  if (!/^((ctrl|control|alt|shift|mayús|mayus)\+){0,2}([a-z0-9ñ]|f([1-9]|1[0-2])|espacio|space|enter|intro|esc|tab|up|down|left|right|arriba|abajo|izquierda|derecha)$/.test(k)) return null
  if (/^(alt\+f4|ctrl\+(w|q|x|d|s|p|n|o|shift\+q|shift\+w|shift\+delete)|shift\+delete)$/.test(k) || /\bf4$/.test(k) && k.includes('alt')) return null
  const parts = k.split('+')
  const key = parts.pop()!
  const mods = parts.map((m) => (m === 'alt' ? '%' : m.startsWith('shift') || m.startsWith('may') ? '+' : '^')).join('')
  const named: Record<string, string> = { espacio: ' ', space: ' ', enter: '{ENTER}', intro: '{ENTER}', esc: '{ESC}', tab: '{TAB}', up: '{UP}', arriba: '{UP}', down: '{DOWN}', abajo: '{DOWN}', left: '{LEFT}', izquierda: '{LEFT}', right: '{RIGHT}', derecha: '{RIGHT}' }
  const base = named[key] ?? (/^f\d+$/.test(key) ? `{${key.toUpperCase()}}` : key)
  return mods + base
}
