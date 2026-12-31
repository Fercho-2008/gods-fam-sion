import { describe, expect, it } from 'vitest'
import { QUIPS, humorCfg, quipFor, type QuipMemory } from '@shared/humor'
import { claimsAction, personaPrompt } from '@shared/brains'
import { voiceCfg, voiceParams } from '@shared/voice'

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

describe('ajustes de humor y voz', () => {
  it('sin humor no bromea ni en las órdenes ni en el cerebro', () => {
    humorCfg.level = 'nada'
    expect(quipFor({ kind: 'time' }, '', { recent: [] }, undefined, () => 0)).toBe('')
    expect(personaPrompt(new Date())).not.toMatch(/Comenta con gracia/)
    humorCfg.level = 'mucho'
    expect(personaPrompt(new Date())).toMatch(/CASI SIEMPRE/)
  })
  it('velocidad y tono van al motor de voz con su signo', () => {
    expect(voiceParams()).toEqual({ voice: 'es-ES-AlvaroNeural', rate: '+5%', pitch: '-10Hz' })
    voiceCfg.rate = -10; voiceCfg.pitch = 0
    expect(voiceParams()).toMatchObject({ rate: '-10%', pitch: '+0Hz' })
    voiceCfg.rate = 5; voiceCfg.pitch = -10
  })
})

describe('promesas sin acción', () => {
  it('detecta «Subo el volumen…» y «Perdone…; lo corrijo» para volver a pedir las acciones', () => {
    expect(claimsAction('Subo el volumen del vídeo. A ver si así se oye.')).toBe(true)
    expect(claimsAction('Perdone, señor; tenía la acción mal dirigida. Lo corrijo ahora mismo.')).toBe(true)
    expect(claimsAction('La fotosíntesis es el proceso por el que las plantas…')).toBe(false)
  })
})
