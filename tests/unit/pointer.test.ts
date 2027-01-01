import { describe, expect, it } from 'vitest'
import { parseRect, pointerHint, stepTarget } from '../../src/shared/pointer'

const btn = { x: 1000, y: 100, w: 80, h: 30 }

describe('llevar el ratón hasta el botón del paso', () => {
  it('encima del botón: «Ahí, pulse»', () => {
    expect(pointerHint({ x: 1040, y: 115 }, btn)).toMatchObject({ inside: true, text: 'Ahí, pulse.' })
  })
  it('dice hacia dónde y cuánto', () => {
    expect(pointerHint({ x: 300, y: 115 }, btn).text).toBe('Ahí no. Bastante más a la derecha.')
    expect(pointerHint({ x: 950, y: 115 }, btn).text).toBe('Casi. Un poco más a la derecha.')
    expect(pointerHint({ x: 1040, y: 400 }, btn).text).toBe('Ahí no. Más arriba.')
    expect(pointerHint({ x: 1300, y: 300 }, btn).text).toBe('Ahí no. Más a la izquierda y arriba.')
  })
  it('el botón del paso es el que está entre «…» y se ve', () => {
    const els = [
      { n: 'Kairós', en: true, r: '1000,100,80,30' },
      { n: 'Logo', en: true, r: '1100,100,60,30' },
      { n: 'Oculto', en: true, r: '' }
    ]
    expect(stepTarget('Pulse «Kairós» (el reloj)', els)?.n).toBe('Kairós')
    expect(stepTarget('Pulse «A las…» o «Logo»', els)?.n).toBe('Logo')
    expect(stepTarget('Elija el vídeo', els)).toBeNull()
    expect(parseRect('10,20,30,40')).toEqual({ x: 10, y: 20, w: 30, h: 40 })
    expect(parseRect('')).toBeNull()
  })
})
