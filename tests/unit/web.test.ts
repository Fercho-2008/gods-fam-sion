import { describe, expect, it } from 'vitest'
import { parseCommand } from '@shared/commands'
import { stripWakeHeard } from '@shared/wake'
import { claimsAction } from '@shared/brains'

describe('internet', () => {
  it('poner una canción concreta en YouTube', () => {
    expect(parseCommand('Pon Sublime gracia en YouTube')).toEqual({ kind: 'web', op: 'play', query: 'sublime gracia' })
    expect(parseCommand('ponme la canción Way Maker de Sinach en youtube')).toEqual({ kind: 'web', op: 'play', query: 'way maker de sinach' })
  })
  it('sin título: pregunta cuál (no abre la portada)', () => {
    expect(parseCommand('pon una canción en Youtube')).toEqual({ kind: 'web', op: 'play' })
    expect(parseCommand('Pon alguna canción en YouTube')).toEqual({ kind: 'web', op: 'play' })
    expect(parseCommand('pon música')).toEqual({ kind: 'web', op: 'play' })
  })
  it('buscar y abrir páginas', () => {
    expect(parseCommand('busca tutoriales de OBS en YouTube')).toEqual({ kind: 'web', op: 'youtube', query: 'tutoriales de obs' })
    expect(parseCommand('busca el tiempo en Madrid en Google')).toEqual({ kind: 'web', op: 'search', query: 'el tiempo en madrid' })
    expect(parseCommand('abre YouTube')).toEqual({ kind: 'web', op: 'open', site: 'youtube' })
    expect(parseCommand('abre gmail')).toEqual({ kind: 'web', op: 'open', site: 'gmail' })
    expect(parseCommand('abre OBS')).toMatchObject({ kind: 'open' })
    expect(parseCommand('entra a Youtube desde Google Chrome')).toEqual({ kind: 'web', op: 'open', site: 'youtube' })
    expect(parseCommand('abre youtube en chrome')).toEqual({ kind: 'web', op: 'open', site: 'youtube' })
  })
  it('el cerebro dice que lo hace pero no manda la orden', () => {
    expect(claimsAction('Reproduzco «Tu Hijo Soy» en YouTube, señor.')).toBe(true)
    expect(claimsAction('Abro YouTube en Chrome.')).toBe(true)
    expect(claimsAction('ACCIONES: [{"kind":"web"}]')).toBe(true)
    expect(claimsAction('La capital de Francia es París.')).toBe(false)
  })
})

describe('llamada mal oída por Whisper', () => {
  it('quita la llamada aunque venga deformada', () => {
    expect(stripWakeHeard('Oresión Pon alguna canción en Youtube')).toBe('Pon alguna canción en Youtube')
    expect(stripWakeHeard('oye señor puedo poner alguna canción')).toBe('puedo poner alguna canción')
    expect(stripWakeHeard('Oye Sion, abre OBS.')).toBe('abre OBS.')
    expect(stripWakeHeard('Oyesion abre OBS')).toBe('abre OBS')
  })
  it('no se come una orden normal', () => {
    expect(stripWakeHeard('pon una canción')).toBe('pon una canción')
    expect(stripWakeHeard('abre OBS')).toBe('abre OBS')
  })
})
