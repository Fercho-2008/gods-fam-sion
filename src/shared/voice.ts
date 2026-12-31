/** Voz de S.I.O.N. («Álvaro 2» = es-ES-AlvaroNeural, tono −10 Hz). Velocidad +5 % (el usuario la quería un pelín más rápida). */
export const VOICE = { voice: 'es-ES-AlvaroNeural', rate: '+5%', pitch: '-10Hz' } as const

/** Velocidad (%) y tono (Hz) elegidos en Ajustes; el motor de voz de Microsoft no deja elegir emociones ni entonación. */
export const voiceCfg = { rate: 5, pitch: -10 }
const sign = (n: number) => (n >= 0 ? '+' : '') + n
/** Parámetros que se envían al motor de voz. */
export function voiceParams(): { voice: string; rate: string; pitch: string } {
  return { voice: VOICE.voice, rate: sign(voiceCfg.rate) + '%', pitch: sign(voiceCfg.pitch) + 'Hz' }
}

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
    .replace(/[“”«»"]/g, '')
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '') // emojis: no se leen
    // «S.I.O.N.» (o «SION» en mayúsculas) se lee como una palabra: «Sion», no letra a letra
    // el punto final se conserva solo si cierra la frase (detrás viene mayúscula o nada)
    .replace(/\bS\.\s?I\.\s?O\.\s?N(\.?)/gi, (_m, dot: string, at: number, all: string) => {
      const rest = all.slice(at + _m.length)
      return dot && (/^\s*$/.test(rest) || /^\s+[A-ZÁÉÍÓÚÑ¿¡]/.test(rest)) ? 'Sion.' : 'Sion'
    })
    .replace(/\bSION\b/g, 'Sion')
    // «GOD'S FAM» se dice «Gods Fam» (no letra a letra ni «God es»)
    .replace(/\bGOD['’]?S\s+FAM\b/gi, 'Gods Fam')
    // citas bíblicas: «Juan 3:16» se leía «Juan tres y dieciséis» (como una hora) → «Juan, capítulo 3, versículo 16»
    .replace(/\b([A-ZÁÉÍÓÚÑ][a-záéíóúñü]+)\s+(\d{1,3}):(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\b/g, (m, book: string, c: string, v: string, to?: string) =>
      /^(Las|La|A|Son|Hora|Horas)$/.test(book) ? m : `${book}, capítulo ${c}, ${to ? `versículos del ${v} al ${to}` : `versículo ${v}`}`
    )
    // el navegador «Brave» se dice en inglés: «breiv» (no «bra-ve»)
    .replace(/\bBrave\b/g, 'Breiv')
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
  // el PRIMER trozo, corto (≤ 90): la voz tarda según la longitud y así empieza a hablar antes
  if (out[0] && out[0].length > 90) {
    const s = out[0]
    let cut = s.lastIndexOf(', ', 90)
    if (cut < 25) cut = s.lastIndexOf(' ', 80)
    if (cut > 0) out.splice(0, 1, s.slice(0, cut + 1).trim(), s.slice(cut + 1).trim())
  }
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
