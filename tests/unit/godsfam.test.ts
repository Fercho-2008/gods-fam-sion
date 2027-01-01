import { describe, expect, it } from 'vitest'
import { parseCommand } from '@shared/commands'
import { basicAction } from '../../src/main/godsfam'
import { humorCfg, quipGroup } from '@shared/humor'

describe("órdenes para GOD'S FAM", () => {
  it('citas bíblicas y «proyecta…» van a GOD\'S FAM con la frase tal cual', () => {
    expect(parseCommand('proyecta Juan 3:16')).toEqual({ kind: 'gf', text: 'proyecta Juan 3:16' })
    expect(parseCommand('Oye Sion, pon Juan 3:16.')).toMatchObject({ kind: 'gf', text: 'pon Juan 3:16', soft: true })
    expect(parseCommand('salmo 23')).toMatchObject({ kind: 'gf', text: 'salmo 23' })
    expect(parseCommand('primera de corintios 13 versículo 4')).toMatchObject({ kind: 'gf' })
    // leer se hace de Internet desde el 1-1-2027 (petición del usuario); proyectar sigue en GOD'S FAM
    expect(parseCommand('lee Juan tres dieciséis')).toEqual({ kind: 'bible', ref: 'Juan 3:16' })
  })
  it('lo que nombra GOD\'S FAM se le pasa sin «en GOD\'S FAM»', () => {
    expect(parseCommand("pon la canción Way Maker en GOD'S FAM")).toEqual({ kind: 'gf', text: 'pon la canción Way Maker' })
    expect(parseCommand('en gods fam pon el fondo de montañas')).toEqual({ kind: 'gf', text: 'pon el fondo de montañas' })
    expect(parseCommand("qué hay en directo en GOD'S FAM")).toMatchObject({ kind: 'gf', op: 'status' })
  })
  it('el CHECK de GOD\'S FAM', () => {
    for (const q of ['haz el check', 'haz un chequeo antes del culto', 'check de GOD\'S FAM', '¿Está todo listo para el culto?', 'comprueba que todo va bien']) expect(parseCommand(q)).toEqual({ kind: 'gf', text: 'haz el check' })
  })
  it('abrir o cerrar GOD\'S FAM sigue siendo de S.I.O.N.', () => {
    expect(parseCommand("abre GOD'S FAM")).toMatchObject({ kind: 'open' })
    expect(parseCommand('cierra gods fam')).toMatchObject({ kind: 'close' })
  })
  it('diapositivas y pantalla de la iglesia', () => {
    expect(parseCommand('siguiente diapositiva')).toMatchObject({ kind: 'gf' })
    expect(parseCommand('pon la pantalla en negro')).toMatchObject({ kind: 'gf' })
    expect(parseCommand('pon el logo')).toMatchObject({ kind: 'gf' })
    // lo de YouTube no cambia
    expect(parseCommand('pon tu hijo soy en youtube')).toMatchObject({ kind: 'web' })
    expect(parseCommand('pasa a la siguiente canción')).toMatchObject({ kind: 'media', op: 'next' })
  })
  it('las órdenes básicas se hacen con la lista del móvil (sirven con cualquier versión)', () => {
    expect(basicAction('siguiente diapositiva')).toEqual({ type: 'next' })
    expect(basicAction('pon la pantalla en negro')).toEqual({ type: 'mode', mode: 'black' })
    expect(basicAction('quita el logo')).toEqual({ type: 'mode', mode: 'logo' })
    expect(basicAction('limpia la pantalla')).toEqual({ type: 'mode', mode: 'clear' })
    expect(basicAction('proyecta Juan 3:16')).toBeNull()
  })
  it('humor con GOD\'S FAM: opcional, y nunca con versículos', () => {
    humorCfg.godsfam = true
    expect(quipGroup({ kind: 'gf', text: 'pon el logo' })).toBe('generic')
    expect(quipGroup({ kind: 'gf', text: 'proyecta Juan 3:16' })).toBeNull()
    expect(quipGroup({ kind: 'gf', text: 'salmo 23', soft: true })).toBeNull()
    humorCfg.godsfam = false
    expect(quipGroup({ kind: 'gf', text: 'pon el logo' })).toBeNull()
    humorCfg.godsfam = true
  })
})