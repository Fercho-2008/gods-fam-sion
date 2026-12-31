import { describe, expect, it } from 'vitest'
import { QUIPS, quipFor, type QuipMemory } from '@shared/humor'

describe('humor de S.I.O.N.', () => {
  it('casi siempre comenta y mete lo que se pidió', () => {
    const mem: QuipMemory = { recent: [] }
    const q = quipFor({ kind: 'web', op: 'play', query: 'tu hijo soy' }, 'pon tu hijo soy', mem, 1, () => 0)
    expect(q).toBe('«Tu hijo soy»: una de mis favoritas, y eso que no tengo oídos.')
  })
  it('no repite frases seguidas', () => {
    const mem: QuipMemory = { recent: [] }
    const said = new Set<string>()
    for (let i = 0; i < QUIPS.play.length; i++) said.add(quipFor({ kind: 'web', op: 'play', query: 'way maker' }, '', mem, 1))
    expect(said.size).toBe(QUIPS.play.length)
  })
  it('nunca bromea con la fe', () => {
    const mem: QuipMemory = { recent: [] }
    expect(quipFor({ kind: 'web', op: 'play', query: 'cuán grande es Dios' }, 'pon cuán grande es Dios', mem, 1)).toBe('')
    expect(quipFor({ kind: 'open', app: 'gods fam' }, 'abre GOD\'S FAM para el culto', mem, 1)).toBe('')
  })
  it('a veces no comenta (no en todas)', () => {
    const mem: QuipMemory = { recent: [] }
    expect(quipFor({ kind: 'time' }, '', mem, 0.8, () => 0.9)).toBe('')
  })
})
