import { describe, expect, it } from 'vitest'
import { matchScore, parseCommand } from '@shared/commands'

describe('órdenes simples sin IA', () => {
  it('abrir', () => {
    expect(parseCommand('Abre OBS')).toEqual({ kind: 'open', app: 'obs', place: undefined })
    expect(parseCommand('Oye Sion, ábreme el programa de GOD\'S FAM, por favor')).toMatchObject({ kind: 'open', app: "god's fam" })
    expect(parseCommand('abre Chrome a la izquierda')).toEqual({ kind: 'open', app: 'chrome', place: 'left' })
    expect(parseCommand('Abre el bloc de notas')).toMatchObject({ kind: 'open', app: 'bloc de notas' })
  })
  it('cerrar', () => {
    expect(parseCommand('Cierra Spotify.')).toEqual({ kind: 'close', app: 'spotify' })
    expect(parseCommand('ciérrame la calculadora')).toEqual({ kind: 'close', app: 'calculadora' })
  })
  it('colocar', () => {
    expect(parseCommand('Pon OBS a la derecha')).toEqual({ kind: 'place', app: 'obs', place: 'right' })
    expect(parseCommand('mueve chrome a la otra pantalla')).toEqual({ kind: 'place', app: 'chrome', place: 'other-screen' })
    expect(parseCommand('Maximiza el explorador')).toEqual({ kind: 'place', app: 'explorador', place: 'max' })
    expect(parseCommand('minimiza spotify')).toEqual({ kind: 'place', app: 'spotify', place: 'min' })
  })
  it('volumen, hora y fecha', () => {
    expect(parseCommand('Sube el volumen')).toEqual({ kind: 'volume', op: 'up' })
    expect(parseCommand('baja el volumen un poco')).toEqual({ kind: 'volume', op: 'down' })
    expect(parseCommand('Pon el volumen al 40')).toEqual({ kind: 'volume', op: 'set', value: 40 })
    expect(parseCommand('volumen al cincuenta por ciento')).toEqual({ kind: 'volume', op: 'set', value: 50 })
    expect(parseCommand('Silencia')).toEqual({ kind: 'volume', op: 'mute' })
    expect(parseCommand('¿Qué hora es?')).toEqual({ kind: 'time' })
    expect(parseCommand('¿Qué día es hoy?')).toEqual({ kind: 'date' })
  })
  it('lo demás va al cerebro', () => {
    for (const t of ['¿Qué es un centro de mando?', 'Pon una canción alegre para el culto del domingo que viene', 'Hola', 'Cuéntame un chiste', 'pon el coro', 'quita el sonido de fondo de la grabación de ayer por la tarde porque se oye fatal'])
      expect(parseCommand(t), t).toBeNull()
  })
  it('parecido de nombres', () => {
    expect(matchScore('obs', 'OBS Studio')).toBeGreaterThan(50)
    expect(matchScore('chrome', 'Google Chrome')).toBeGreaterThan(30)
    expect(matchScore('gods fam', "GOD'S FAM")).toBeGreaterThan(30)
    expect(matchScore('obs', 'Microsoft Edge')).toBe(0)
    expect(matchScore('obs', 'OBS Studio')).toBeGreaterThan(matchScore('obs', 'Obsidian Notes Helper'))
  })
})
