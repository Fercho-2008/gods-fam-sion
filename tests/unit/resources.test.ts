import { describe, expect, it } from 'vitest'
import { ResourceCap, capMessage } from '@shared/resources'

describe('tope del 10 %', () => {
  it('no salta por un pico de un instante', () => {
    const c = new ResourceCap(10, 30_000)
    for (let i = 0; i < 10; i++) c.add({ t: i * 1000, cpu: 2, ram: 1, gpu: null })
    const s = c.add({ t: 10_000, cpu: 60, ram: 1, gpu: null })
    expect(s.over).toEqual([])
  })
  it('salta si la media pasa del tope', () => {
    const c = new ResourceCap(10, 30_000)
    let s = c.add({ t: 0, cpu: 15, ram: 1, gpu: 12 })
    expect(s.over).toEqual([]) // pocas muestras
    s = c.add({ t: 1000, cpu: 15, ram: 1, gpu: 12 })
    s = c.add({ t: 2000, cpu: 15, ram: 1, gpu: 12 })
    expect(s.over).toEqual(['cpu', 'gpu'])
  })
  it('olvida las muestras viejas', () => {
    const c = new ResourceCap(10, 5_000)
    for (let i = 0; i < 5; i++) c.add({ t: i * 1000, cpu: 50, ram: 1, gpu: null })
    let s = c.status()
    expect(s.over).toEqual(['cpu'])
    for (let i = 10; i < 16; i++) s = c.add({ t: i * 1000, cpu: 1, ram: 1, gpu: null })
    expect(s.over).toEqual([])
  })
  it('mensaje claro', () => {
    expect(capMessage(['cpu', 'ram'])).toContain('procesador y memoria')
  })
})
