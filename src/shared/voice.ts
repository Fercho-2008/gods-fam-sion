/** Voz de S.I.O.N. («Álvaro 2» = es-ES-AlvaroNeural, tono −10 Hz). Velocidad +5 % (el usuario la quería un pelín más rápida). */
export const VOICE = { voice: 'es-ES-AlvaroNeural', rate: '+5%', pitch: '-10Hz' } as const

/** Velocidad (%) y tono (Hz) elegidos en Ajustes; el motor de voz de Microsoft no deja elegir emociones ni entonación. */
export const voiceCfg = { rate: 5, pitch: -10 }
const sign = (n: number) => (n >= 0 ? '+' : '') + n
/** Parámetros que se envían al motor de voz. */
export function voiceParams(): { voice: string; rate: string; pitch: string } {
  return { voice: VOICE.voice, rate: sign(voiceCfg.rate) + '%', pitch: sign(voiceCfg.pitch) + 'Hz' }
}

/**
 * Petición a Cartesia (Sonic). En español Cartesia NO tiene emociones (solo en inglés, según su documentación);
 * la ironía sale de las pausas: «…» y « — » se convierten en pausas reales antes del remate.
 * Velocidad: la misma de Ajustes (+5 % → 1,05), dentro de lo que admite Cartesia (0,6–1,5).
 */
export function cartesiaSpeech(text: string, voiceId: string, rate: number) {
  const speed = Math.min(1.5, Math.max(0.6, Math.round((1 + rate / 100) * 100) / 100))
  const transcript = text
    .replace(/[<>]/g, ' ') // nada de etiquetas que no sean nuestras
    .replace(/\s*(…|\.\.\.)\s*/g, ' <break time="450ms"/> ')
    .replace(/\s+[—–]\s+/g, ' <break time="300ms"/> ')
    .replace(/\s+/g, ' ')
    .trim()
  return {
    model_id: 'sonic-3.6',
    transcript,
    voice: { id: voiceId },
    language: 'es',
    output_format: { container: 'mp3', sample_rate: 44100, bit_rate: 128000 },
    generation_config: { speed }
  }
}

/**
 * Petición a Inworld (inworld-tts-2). Inworld SÍ entona en español: con reasoning el modelo elige el tono leyendo la
 * frase (ironía incluida). «…» se deja tal cual (Inworld hace la pausa). Velocidad 0,5–1,5.
 */
export function inworldSpeech(text: string, voiceId: string, rate: number, reasoning = true) {
  const speakingRate = Math.min(1.5, Math.max(0.5, Math.round((1 + rate / 100) * 100) / 100))
  return {
    text: text.replace(/\[|\]/g, ' ').replace(/\s+/g, ' ').trim(), // nada de instrucciones que no sean nuestras
    voiceId,
    modelId: 'inworld-tts-2',
    language: 'es-ES',
    audioConfig: { audioEncoding: 'MP3', speakingRate },
    ...(reasoning ? { synthesisContext: { reasoning: 'REASONING_ON' } } : {})
  }
}

/**
 * Petición a Fish Audio (modelo gratis s2.1-pro-free: solo velocidad 1 y volumen 0, si no da error 400).
 * Fish entiende marcas de tono entre corchetes ([sarcastic]…): se quitan las que vengan en el texto (solo las nuestras).
 */
/** Texto que se manda a la voz: sin rayas ni guiones sueltos («—», «–», «--»), que Fish lee como un sonido raro. La pausa la pone S.I.O.N. */
export function forVoice(text: string): string {
  return text.replace(/\s*(?:—|–|--+)\s*/g, ' ').replace(/(?<=\s|^)-(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim()
}

export function fishSpeech(text: string, voiceId: string) {
  return {
    text: forVoice(text.replace(/\[|\]|<|>/g, ' ')),
    reference_id: voiceId,
    format: 'mp3',
    mp3_bitrate: 128,
    latency: 'balanced',
    normalize: true,
    language: 'es'
  }
}

/**
 * Mientras el cerebro escribe: qué trozos de `text` (desde el carácter `from`) ya se pueden leer en voz alta.
 * Un trozo acaba en fin de frase (. ! ? seguido de espacio; «…» no corta). El PRIMERO también puede acabar en una coma
 * si ya lleva 60 letras (con menos, la coma cortaba la entonación): así S.I.O.N. empieza a hablar antes de que la frase entera esté escrita.
 * final = el texto ya está completo (lo que quede es el último trozo).
 */
export function readyPieces(text: string, from: number, final: boolean): { pieces: string[]; upto: number } {
  const pieces: string[] = []
  let upto = from
  const re = /(?<![.…])[.!?](?=\s)|[,;:](?=\s)/g // «...» no corta: el último punto va detrás de otro
  re.lastIndex = from
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const end = m.index + 1
    const piece = text.slice(upto, end).trim()
    const comma = /[,;:]/.test(m[0])
    // (solo si no hay antes un «;», «—» o «:», que ya cortan con su pausa)
    if (comma && !(from === 0 && pieces.length === 0 && piece.length >= 60 && !/[;:](?=\s)|\s—\s/.test(piece.slice(0, -1)))) continue
    if (piece.replace(/[^\p{L}\p{N}]/gu, '').length === 0) continue
    pieces.push(piece)
    upto = end
  }
  if (final) {
    const rest = text.slice(upto).trim()
    if (rest.replace(/[^\p{L}\p{N}]/gu, '')) pieces.push(rest)
    upto = text.length
  }
  return { pieces, upto }
}

/**
 * Pausa (en segundos) que se deja DESPUÉS de un trozo, según cómo acaba. Medido el 1-1-2027 en la voz de Fish «Castellano»:
 * dentro de una misma frase sus pausas de punto son de 0,25-0,28 s; una coma natural, ~0,12 s.
 */
export function pauseAfter(piece: string): number {
  const t = piece.trim()
  if (/[?!]["»”)]*$/.test(t)) return 0.32
  if (/…["»”)]*$/.test(t)) return 0.38 // «…» al final de un trozo: el remate viene en el siguiente
  if (/[.]["»”)]*$/.test(t)) return 0.28
  if (/—$/.test(t)) return 0.3 // raya (o «--»)
  if (/;$/.test(t)) return 0.26
  if (/:$/.test(t)) return 0.22
  if (/,$/.test(t)) return 0.16
  return 0.2
}

/**
 * Dónde empieza y acaba la voz de verdad en un trozo de audio (quita el silencio que traen las voces al principio y al
 * final), con 15 ms de margen a cada lado. Devuelve [primera muestra, última muestra + 1].
 */
export function trimBounds(d: ArrayLike<number>, sampleRate: number, rel = 0.02): [number, number] {
  let peak = 0
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]))
  if (peak === 0) return [0, d.length]
  const thr = peak * rel
  let a = 0
  while (a < d.length && Math.abs(d[a]) < thr) a++
  let z = d.length - 1
  while (z > a && Math.abs(d[z]) < thr) z--
  const m = Math.round(sampleRate * 0.015)
  return [Math.max(0, a - m), Math.min(d.length, z + 1 + m)]
}

/**
 * Pausas DENTRO de un trozo (petición del usuario, 1-1-2027: «que las comas, punto y coma y -- los lea con las pausas debidas»).
 * Medido ese día con Fish «Castellano» (s2.1-pro-free): coma, «;», «:», «—» y «--» dentro de una frase unas veces hacen
 * pausa (0,12-0,15 s) y otras ninguna, al azar. Y un trozo pedido SUELTO baja el tono al final 3-5 semitonos, acabe como
 * acabe (coma, raya, «…», sin signo). Por eso:
 *  - en «;», «—» y «:» se corta siempre y S.I.O.N. pone la pausa (ahí una bajada de tono es natural);
 *  - en una coma solo si las dos partes son largas (≥ 30 letras: donde uno respira). En una coma corta («Si quiere, se lo
 *    abro») se deja la frase entera: cortada sonaría a frase acabada.
 */
export function breathSplit(piece: string): string[] {
  const out: string[] = []
  let rest = piece.trim()
  const letters = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').length
  for (;;) {
    const re = /[;:](?=\s)|\s—(?=\s)|,(?=\s)/g
    let cut = -1
    let m: RegExpExecArray | null
    while ((m = re.exec(rest))) {
      const end = m.index + m[0].length
      const a = rest.slice(0, end)
      const b = rest.slice(end)
      if (letters(b) < 4 || letters(a) < 4) continue
      if (m[0] === ',' && (letters(a) < 30 || letters(b) < 30)) continue
      cut = end
      break
    }
    if (cut < 0) break
    out.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) out.push(rest)
  return out
}
/** Bromas cortas al pasar a la voz siguiente porque la anterior se quedó sin saldo (decisión del usuario, 1-1-2027). */
export const VOICE_SWITCH_QUIPS = [
  'Se me ha acabado la voz de lujo, señor; sigo con la de repuesto.',
  'Cambio de garganta, señor. La anterior ha pedido vacaciones pagadas.',
  'Notará que sueno distinto. No estoy resfriado: es el presupuesto.',
  'La voz buena se ha quedado sin crédito. Esta es más modesta, pero igual de leal.',
  'Permítame un momento… ya está. Voz nueva, misma personalidad encantadora.',
  'Me han cambiado las cuerdas vocales sobre la marcha. Sigo a su servicio.'
]

/** Una broma de cambio de voz al azar, sin repetir la última. */
export function pickSwitchQuip(last: string, rnd = Math.random): string {
  const pool = VOICE_SWITCH_QUIPS.filter((q) => q !== last)
  return pool[Math.floor(rnd() * pool.length) % pool.length]
}

/** Muestras con ironía para elegir cómo suena (las pausas «…» y « — » marcan el remate). */
export const IRONY_SAMPLES = [
  'Por supuesto, señor. Cerrar el programa que acaba de abrir hace diez segundos… una estrategia brillante.',
  'Subo el volumen al máximo. Los vecinos estarán encantados — seguro que llevaban tiempo queriendo oír esta canción.',
  'Son las tres de la madrugada, señor. Un horario excelente para reorganizar todas sus carpetas… nadie lo dudaría.',
  'Le recuerdo que es la cuarta vez que me pide la misma canción. No es que lleve la cuenta… bueno, sí la llevo.',
  'Proyecto Juan 3:16. Al menos alguien en esta sala tiene las ideas claras.'
] as const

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
    .replace(/\.{3}/g, '…') // «...» = «…» (pausa, no tres finales de frase)
    // «--», «–» o « - » entre palabras = raya «—» (pausa), no se lee «guion»
    .replace(/\s*--+\s*|(?<!\d)\s+[-–]\s+(?!\d)/g, ' — ') // «Juan 3:16 - 18» no se toca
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
  // «…» NO corta la frase: es la pausa antes del remate irónico y debe ir en la misma entonación
  const parts = speakable(text).match(/[^.!?¡¿]+[.!?]*|[¡¿][^.!?]*[.!?]*/g) ?? []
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
  // (si lleva «;», «—» o «:» antes, ya se corta ahí con su pausa: breathSplit)
  if (out[0] && out[0].length > 90 && !/[;:](?=\s)|\s—\s/.test(out[0].slice(0, 90))) {
    const s = out[0]
    let cut = s.lastIndexOf(', ', 90)
    if (cut < 45) cut = s.lastIndexOf(' ', 80)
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
