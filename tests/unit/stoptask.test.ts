import { describe, expect, it } from 'vitest'
import { parseCommand } from '../../src/shared/commands'

describe('parar tareas por detrás', () => {
  it('reconoce las frases de parar la tarea', () => {
    for (const f of ['para la tarea', 'cancela la tarea', 'detén lo que estás haciendo', 'para todas las tareas', 'cancela la tarea del bloc de notas', 'deja lo que estás haciendo'])
      expect(parseCommand(f), f).toEqual({ kind: 'stopTask' })
  })
  it('«para» a secas o «para el vídeo» sigue siendo pausar', () => {
    expect(parseCommand('para')?.kind).toBe('media')
    expect(parseCommand('para el vídeo')?.kind).toBe('media')
  })
})
