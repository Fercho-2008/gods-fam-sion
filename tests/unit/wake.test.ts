import { describe, expect, it } from 'vitest'
import { isWakeCall, stripWake, wakeGrammar } from '@shared/wake'

describe('«Oye Sion» flexible', () => {
  it('acepta las variantes', () => {
    for (const t of ['oye sion', 'Oye Sión, abre OBS', 'hey sion', 'ey sion qué tal', 'hola sión', 'oye zion', 'oye si on', 'oyé sion'])
      expect(isWakeCall(t), t).toBe(true)
  })
  it('no salta con palabras en -sión ni sin la llamada', () => {
    for (const t of ['la televisión', 'oye la decisión', 'misión cumplida', 'sion', 'abre OBS', 'oye hermano', 'hola qué tal'])
      expect(isWakeCall(t), t).toBe(false)
  })
  it('quita la llamada y deja la orden', () => {
    expect(stripWake('Oye Sion, abre OBS.')).toBe('abre OBS.')
    expect(stripWake('¡Hey Sión! ¿Qué hora es?')).toBe('¿Qué hora es?')
    expect(stripWake('Oye S.I.O.N. prepara el culto')).toBe('prepara el culto')
    expect(stripWake('Oye Sion.')).toBe('')
    expect(stripWake('abre OBS')).toBe('abre OBS')
  })
  it('la gramática lleva llamadas, señuelos y [unk]', () => {
    const g = wakeGrammar()
    expect(g).toContain('oye sion')
    expect(g).toContain('televisión')
    expect(g.at(-1)).toBe('[unk]')
  })
})
