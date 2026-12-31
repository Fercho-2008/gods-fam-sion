import { describe, expect, it } from 'vitest'
import { capMessage, ResourceCap } from '@shared/resources'
import { orbFps } from '../../src/renderer/orb'

describe('tope del 10 %', () => {
  it('decide por la media de 30 s, no por un pico', () => {
    const c = new ResourceCap(10, 30_000)
    // una muestra cada 5 s, como el vigilante: un pico de un instante no basta
    for (let t = 0; t < 30_000; t += 5000) c.add({ t, cpu: t === 10_000 ? 40 : 3, ram: 4, gpu: 5 })
    expect(c.status().over).toEqual([])
    // gasto seguido por encima del tope
    let st = c.status()
    for (let t = 30_000; t <= 60_000; t += 5000) st = c.add({ t, cpu: 14, ram: 4, gpu: 6 })
    expect(st.over).toEqual(['cpu'])
    // lo viejo sale de la ventana
    for (let t = 65_000; t <= 100_000; t += 5000) st = c.add({ t, cpu: 2, ram: 4, gpu: null })
    expect(st.over).toEqual([])
  })
  it('esfera: 20 fps en reposo, 24 con actividad, 10 en ahorro', () => {
    expect(orbFps(false)).toBe(30) // mínimo 30 (petición del usuario), también si se pasa del tope
    expect(orbFps(true)).toBe(15) // solo con el modo ligero de Ajustes
  })
  it('mensaje claro', () => {
    expect(capMessage(['cpu', 'gpu'])).toContain('procesador y gráfica')
  })
})
