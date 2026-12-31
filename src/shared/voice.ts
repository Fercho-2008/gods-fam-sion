/** Voz de S.I.O.N. (decisión del usuario: «Álvaro 2» = es-ES-AlvaroNeural, tono −10 Hz, velocidad −6 %). */
export const VOICE = { voice: 'es-ES-AlvaroNeural', rate: '-6%', pitch: '-10Hz' } as const

/** Versión fijada y revisada de edge-tts (rany2/edge-tts, LGPL-3.0). No se instala otra sin revisarla. */
export const EDGE_TTS_PIN = 'edge-tts==7.4.3'

/**
 * Prepara el texto para leerlo en voz alta: quita símbolos de formato y enlaces, y lo trocea en frases
 * para que empiece a hablar enseguida (cada trozo ≤ maxLen caracteres).
 */
export function speakable(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .replace(/https?:\/\/[^\s)]+/g, 'el enlace')
    .replace(/[*_#`>|~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function splitSentences(text: string, maxLen = 220): string[] {
  const parts = speakable(text).match(/[^.!?¡¿…]+[.!?…]*|[¡¿][^.!?]*[.!?]*/g) ?? []
  const out: string[] = []
  let cur = ''
  for (const raw of parts) {
    const p = raw.trim()
    if (!p) continue
    if (!cur) cur = p
    else if ((cur + ' ' + p).length <= maxLen && cur.length < 60) cur += ' ' + p // junta frases muy cortas
    else {
      out.push(cur)
      cur = p
    }
  }
  if (cur) out.push(cur)
  // un trozo demasiado largo se corta por comas o espacios
  return out.flatMap((s) => {
    if (s.length <= maxLen) return [s]
    const res: string[] = []
    let rest = s
    while (rest.length > maxLen) {
      let cut = rest.lastIndexOf(', ', maxLen)
      if (cut < maxLen / 2) cut = rest.lastIndexOf(' ', maxLen)
      if (cut <= 0) cut = maxLen
      res.push(rest.slice(0, cut + 1).trim())
      rest = rest.slice(cut + 1).trim()
    }
    if (rest) res.push(rest)
    return res
  })
}
