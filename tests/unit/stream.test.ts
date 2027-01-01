import { describe, expect, it } from 'vitest'
import { breathSplit, forVoice, fishSpeech, pauseAfter, readyPieces, speakable, splitSentences, trimBounds } from '../../src/shared/voice'
import { readStream } from '../../src/main/brain'

/** Simula que el cerebro escribe letra a letra y devuelve los trozos que se mandan a la voz, en orden. */
function speakAsTyped(full: string): string[] {
  const out: string[] = []
  let taken = 0
  for (let i = 1; i <= full.length; i++) {
    const r = readyPieces(full.slice(0, i), taken, false)
    out.push(...r.pieces)
    taken = r.upto
  }
  out.push(...readyPieces(full, taken, true).pieces)
  return out
}

describe('hablar mientras escribe', () => {
  it('el primer trozo sale en la primera coma (con 60 letras) y luego frase a frase; al final, el resto', () => {
    const t = 'Por supuesto, señor, ahora mismo le preparo el culto del domingo, con calma. Ya está. ¿Algo más?'
    expect(speakAsTyped(t)).toEqual(['Por supuesto, señor, ahora mismo le preparo el culto del domingo,', 'con calma.', 'Ya está.', '¿Algo más?'])
  })

  it('no empieza con una coma demasiado pronto ni corta en «...»', () => {
    const t = 'Claro, señor. Cerrar lo que acaba de abrir... una estrategia brillante.'
    expect(speakAsTyped(t)).toEqual(['Claro, señor.', 'Cerrar lo que acaba de abrir... una estrategia brillante.'])
  })

  it('no lee nada hasta tener una frase o el primer trozo largo', () => {
    expect(readyPieces('Hola señor, qu', 0, false).pieces).toEqual([])
    expect(readyPieces('Hola señor.', 0, false).pieces).toEqual([]) // aún podría seguir la frase («Hola señor.» + espacio)
    expect(readyPieces('Hola señor. Bien', 0, false).pieces).toEqual(['Hola señor.'])
  })

  it('lee la respuesta en streaming del cerebro y avisa con el texto acumulado', async () => {
    const sse = ['data: {"choices":[{"delta":{"content":"Hola, "}}]}\n', 'data: {"choices":[{"delta":{"content":"seño', 'r."},"finish_reason":"stop"}]}\n\ndata: [DONE]\n']
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const s of sse) c.enqueue(new TextEncoder().encode(s))
        c.close()
      }
    })
    const seen: string[] = []
    const r = await readStream(new Response(body, { headers: { 'content-type': 'text/event-stream' } }), (t) => seen.push(t))
    expect(r).toEqual({ text: 'Hola, señor.', finish: 'stop' })
    expect(seen).toEqual(['Hola, ', 'Hola, señor.'])
  })

  it('pausa según cómo acaba el trozo: coma corta, punto normal, pregunta y «…» más', () => {
    expect(pauseAfter('Por supuesto, señor,')).toBe(0.16)
    expect(pauseAfter('El culto empieza a las once;')).toBe(0.26)
    expect(pauseAfter('Subo el volumen —')).toBe(0.3)
    expect(pauseAfter('Tengo dos noticias:')).toBe(0.22)
    expect(pauseAfter('Ya está.')).toBe(0.28)
    expect(pauseAfter('¿Algo más?')).toBe(0.32)
    expect(pauseAfter('Una decisión valiente…')).toBe(0.38)
  })

  it('«;», «—», «--» y «:» siempre llevan su pausa; las comas solo en frases largas', () => {
    expect(breathSplit('El culto empieza a las once; todavía tiene tiempo.')).toEqual(['El culto empieza a las once;', 'todavía tiene tiempo.'])
    expect(breathSplit(speakable('Subo el volumen al máximo -- los vecinos estarán encantados.'))).toEqual(['Subo el volumen al máximo —', 'los vecinos estarán encantados.'])
    expect(breathSplit('Tengo dos noticias: el micrófono funciona.')).toEqual(['Tengo dos noticias:', 'el micrófono funciona.'])
    // coma corta: la frase entera (cortada sonaría a frase acabada)
    expect(breathSplit('Si quiere, se lo abro ahora mismo.')).toEqual(['Si quiere, se lo abro ahora mismo.'])
    // coma entre dos partes largas: donde uno respira
    expect(breathSplit('He abierto el programa de proyección en la pantalla grande, y ya tiene preparada la canción del principio.')).toEqual([
      'He abierto el programa de proyección en la pantalla grande,',
      'y ya tiene preparada la canción del principio.'
    ])
    // citas y números no se cortan
    expect(breathSplit(speakable('Lea Juan 3:16 y el 3,5 por ciento.'))).toHaveLength(1)
    expect(speakable('Juan 3:16 - 18')).toBe('Juan, capítulo 3, versículos del 16 al 18')
    // a la voz no le llega la raya (Fish la lee como un sonido raro); la pausa sí se pone
    expect(forVoice('el proyector ya está encendido —')).toBe('el proyector ya está encendido')
    expect(fishSpeech('Subo el volumen -- los vecinos – encantados — sí', 'v').text).toBe('Subo el volumen los vecinos encantados sí')
    expect(forVoice('Juan 3:16-18, bien-hecho')).toBe('Juan 3:16-18, bien-hecho')
    expect(pauseAfter('el proyector ya está encendido —')).toBe(0.3)
    // la frase de la prueba real: solo corta en «;», «—» y «:», no en la coma corta de «la música, lista»
    const f = 'Lo he preparado todo; el proyector ya está encendido — y la música, lista: cuando quiera, empezamos.'
    expect(splitSentences(f).flatMap(breathSplit)).toEqual(['Lo he preparado todo;', 'el proyector ya está encendido —', 'y la música, lista:', 'cuando quiera, empezamos.'])
    expect(speakAsTyped(f).flatMap(breathSplit)).toEqual(['Lo he preparado todo;', 'el proyector ya está encendido —', 'y la música, lista:', 'cuando quiera, empezamos.'])
  })
  it('quita el silencio del principio y del final (con 15 ms de margen)', () => {
    const sr = 1000
    const d = new Float32Array(1000)
    for (let i = 100; i < 700; i++) d[i] = Math.sin(i) * 0.5 + 0.5 // voz de 100 a 700
    expect(trimBounds(d, sr)).toEqual([85, 715])
    expect(trimBounds(new Float32Array(10), sr)).toEqual([0, 10])
  })
})