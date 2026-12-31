// Fallos que el usuario encontró el 31-12-2026 usando S.I.O.N. de verdad.
import { describe, expect, it } from 'vitest'
import { parseCommand } from '@shared/commands'
import { speakable } from '@shared/voice'
import { buildMessages } from '@shared/brains'
import { findWindow } from '../../src/main/apps'

describe('encontrar la ventana de GOD\'S FAM', () => {
  const claude = { h: 1, title: "Configurar otra app (partiendo de GOD'S FAM) — Claude", proc: 'claude', pid: 10, min: false }
  const sion = { h: 2, title: "GOD'S FAM SION", proc: 'electron', pid: 20, min: false }
  const gf = { h: 3, title: "GOD'S FAM", proc: 'electron', pid: 30, min: true }
  it('una ventana que solo NOMBRA GOD\'S FAM no es GOD\'S FAM (si está cerrado, hay que abrirlo)', () => {
    expect(findWindow([claude, sion], "god's fam", null, [])).toBeNull()
  })
  it('con GOD\'S FAM abierto (aunque minimizado), encuentra su ventana y no la de S.I.O.N.', () => {
    expect(findWindow([claude, sion, gf], "god's fam", null, [])?.h).toBe(3)
  })
  it('la consola «GOD\'S FAM - preparando» del acceso directo no es GOD\'S FAM', () => {
    expect(findWindow([{ h: 6, title: "GOD'S FAM - preparando", proc: 'powershell', pid: 60, min: false }], "god's fam", null, [])).toBeNull()
  })
  it('los programas normales se siguen encontrando por su título', () => {
    expect(findWindow([{ h: 4, title: 'Sin título - Bloc de notas', proc: 'notepad', pid: 40, min: false }], 'bloc de notas', null, [])?.h).toBe(4)
    expect(findWindow([{ h: 5, title: 'OBS 30.2.0 - Perfil: Sin título - Escenas: Culto', proc: 'obs64', pid: 50, min: false }], 'obs', 'obs64', [])?.h).toBe(5)
  })
})

describe('volumen del PC (no del vídeo)', () => {
  it('«baja el sonido del pc a tope» = volumen de Windows a 0, no el vídeo', () => {
    expect(parseCommand('baja el sonido del pc a tope')).toEqual({ kind: 'volume', op: 'set', value: 0 })
    expect(parseCommand('sube el volumen del ordenador a tope')).toEqual({ kind: 'volume', op: 'set', value: 100 })
    expect(parseCommand('baja el volumen del pc')).toEqual({ kind: 'volume', op: 'down' })
    expect(parseCommand('pon el volumen del ordenador al 40')).toEqual({ kind: 'volume', op: 'set', value: 40 })
    expect(parseCommand('baja el volumen a tope')).toEqual({ kind: 'volume', op: 'set', value: 0 })
  })
  it('el vídeo sigue siendo el vídeo', () => {
    expect(parseCommand('baja el volumen del video')).toMatchObject({ kind: 'media', op: 'down' })
    expect(parseCommand('súbele el volumen a Tu hijo soy')).toMatchObject({ kind: 'media', op: 'up' })
    expect(parseCommand('baja el volumen')).toMatchObject({ kind: 'media', op: 'down', auto: true })
  })
})

describe('citas en voz alta', () => {
  it('«Juan 3:16» no se lee como una hora', () => {
    expect(speakable('Proyectando Juan 3:16.')).toBe('Proyectando Juan, capítulo 3, versículo 16.')
    expect(speakable('Romanos 8:28-30')).toBe('Romanos, capítulo 8, versículos del 28 al 30')
    expect(speakable('Proyecto 1 Corintios 13:4.')).toBe('Proyecto 1 Corintios, capítulo 13, versículo 4.')
  })
  it('las horas siguen siendo horas', () => {
    expect(speakable('El culto empieza a las 19:30.')).toBe('El culto empieza a las 19:30.')
  })
})

describe('el cerebro recibe el estado del ordenador', () => {
  it('el estado va en el mensaje de sistema, detrás de la personalidad', () => {
    const m = buildMessages([{ role: 'system', content: 'ESTADO DEL ORDENADOR AHORA: Hay una pestaña de YouTube.' }, { role: 'user', content: 'baja el volumen' }], new Date())
    expect(m).toHaveLength(2)
    expect(m[0].role).toBe('system')
    expect(m[0].content).toMatch(/RAZONA/)
    expect(m[0].content).toMatch(/pestaña de YouTube/)
    expect(m[1]).toEqual({ role: 'user', content: 'baja el volumen' })
  })
})
