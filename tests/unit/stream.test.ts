import { describe, expect, it } from 'vitest'
import { pauseAfter, readyPieces, trimBounds } from '../../src/shared/voice'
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
    expect(pauseAfter('Por supuesto, señor,')).toBe(0.12)
    expect(pauseAfter('Ya está.')).toBe(0.28)
    expect(pauseAfter('¿Algo más?')).toBe(0.32)
    expect(pauseAfter('Una decisión valiente…')).toBe(0.38)
  })

  it('quita el silencio del principio y del final (con 15 ms de margen)', () => {
    const sr = 1000
    const d = new Float32Array(1000)
    for (let i = 100; i < 700; i++) d[i] = Math.sin(i) * 0.5 + 0.5 // voz de 100 a 700
    expect(trimBounds(d, sr)).toEqual([85, 715])
    expect(trimBounds(new Float32Array(10), sr)).toEqual([0, 10])
  })
})