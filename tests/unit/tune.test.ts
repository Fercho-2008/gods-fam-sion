import { describe, expect, it } from 'vitest'
import { resample, tuneSamples, wsola } from '../../src/shared/tune'

const SR = 16000
/** voz de prueba: 200 Hz con un armónico, 1 s */
function tone(f = 200, secs = 1): Float32Array {
  const x = new Float32Array(Math.round(SR * secs))
  for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * f * i) / SR) + 0.2 * Math.sin((4 * Math.PI * f * i) / SR)
  return x
}
/** frecuencia por los cruces por cero hacia arriba (uno por periodo en esta señal), en el tramo central */
function freq(x: Float32Array): number {
  const a = Math.floor(x.length * 0.2)
  const b = Math.floor(x.length * 0.8)
  const ups: number[] = []
  for (let i = a + 1; i < b; i++) if (x[i - 1] < 0 && x[i] >= 0) ups.push(i - x[i] / (x[i] - x[i - 1]))
  return ((ups.length - 1) * SR) / (ups[ups.length - 1] - ups[0])
}

describe('velocidad y tono de la voz', () => {
  it('wsola: 15 % más rápido dura 1/1,15 y NO cambia el tono', () => {
    const y = wsola(tone(), SR, 1.15)
    expect(y.length / SR).toBeCloseTo(1 / 1.15, 2)
    expect(Math.abs(freq(y) - 200) / 200).toBeLessThan(0.02)
  })
  it('wsola: 15 % más lento', () => {
    const y = wsola(tone(), SR, 0.85)
    expect(y.length / SR).toBeCloseTo(1 / 0.85, 2)
    expect(Math.abs(freq(y) - 200) / 200).toBeLessThan(0.02)
  })
  it('resample cambia tono y duración a la vez', () => {
    const y = resample(tone(), 1.25)
    expect(y.length / SR).toBeCloseTo(0.8, 2)
    expect(Math.abs(freq(y) - 250) / 250).toBeLessThan(0.02)
  })
  it('tono +2 semitonos sin cambiar la duración; −3 más grave', () => {
    const up = tuneSamples(tone(), SR, 0, 2)
    expect(up.length / SR).toBeCloseTo(1, 1)
    expect(Math.abs(freq(up) - 200 * 2 ** (2 / 12)) / 200).toBeLessThan(0.03)
    const down = tuneSamples(tone(), SR, 0, -3)
    expect(Math.abs(down.length / SR - 1)).toBeLessThan(0.02)
    expect(Math.abs(freq(down) - 200 * 2 ** (-3 / 12)) / 200).toBeLessThan(0.03)
  })
  it('velocidad y tono juntos; sin cambios = el mismo audio', () => {
    const y = tuneSamples(tone(), SR, 10, -2)
    expect(Math.abs(y.length / SR - 1 / 1.1)).toBeLessThan(0.02)
    expect(Math.abs(freq(y) - 200 * 2 ** (-2 / 12)) / 200).toBeLessThan(0.03)
    const x = tone()
    expect(tuneSamples(x, SR, 0, 0)).toBe(x)
  })
})
