import { describe, expect, it } from 'vitest'
import { parseCommand } from '../../src/shared/commands'

describe('órdenes del modo estudio y del modo guía', () => {
  it('estudiar un programa', () => {
    expect(parseCommand("estudia GOD'S FAM")).toEqual({ kind: 'study', app: "god's fam" })
    expect(parseCommand('aprende a usar OBS')).toEqual({ kind: 'study', app: 'obs' })
    expect(parseCommand('estúdiate el programa Reaper')).toEqual({ kind: 'study', app: 'reaper' })
  })
  it('guiar paso a paso', () => {
    expect(parseCommand("guíame para programar un vídeo con Kairós en GOD'S FAM")).toEqual({ kind: 'guide', goal: 'programar un video con kairos', app: "god's fam" })
    expect(parseCommand("enséñame a crear una canción en GOD'S FAM")).toEqual({ kind: 'guide', goal: 'crear una cancion', app: "god's fam" })
    expect(parseCommand("¿Cómo se pone el logo en GOD'S FAM?")).toEqual({ kind: 'guide', goal: 'pone el logo', app: "god's fam" })
  })
  it('preguntas sin decir el programa, si son cosas de GOD\'S FAM (lo que dijo el usuario el 1-1-2027)', () => {
    expect(parseCommand('¿Cómo programo un vídeo que se ponga en determinado tiempo ?')).toEqual({ kind: 'guide', goal: 'programo un video que se ponga en determinado tiempo', app: "god's fam" })
    expect(parseCommand('¿cómo pongo un vídeo dentro de 5 minutos?')).toMatchObject({ kind: 'guide', app: "god's fam" })
    expect(parseCommand('¿cómo hago una tortilla?')).toBeNull()
    expect(parseCommand('¿cómo pongo una canción en YouTube?')?.kind).not.toBe('guide')
  })
  it('parar la guía; lo de antes sigue igual', () => {
    expect(parseCommand('para la guía')).toEqual({ kind: 'stopTask' })
    expect(parseCommand('para el vídeo')?.kind).toBe('media')
    expect(parseCommand('abre el bloc de notas')?.kind).toBe('open')
  })
})
