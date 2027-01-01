import { describe, expect, it } from 'vitest'
import { parseCommand, parseCompound } from '@shared/commands'

// Red de seguridad (1-1-2027): cuando la IA dice «Abro GOD'S FAM» sin escribir la orden, S.I.O.N. la entiende solo.
// Estas frases del usuario tienen que entenderse sin IA.
const local = (t: string) => parseCompound(t) ?? (parseCommand(t) ? [parseCommand(t)!] : null)

describe('lo básico se entiende sin IA', () => {
  it.each([
    ['abre GOD\'S FAM', 'open'],
    ['abre gods fam', 'open'],
    ['cierra Brave', 'close'],
    ['para el vídeo', 'media'],
    ['pausa la canción', 'media'],
    ['para', 'media'],
    ['baja el volumen del vídeo', 'media']
  ])('«%s»', (t, kind) => {
    const r = local(t)
    expect(r, t).not.toBeNull()
    expect(r![0].kind).toBe(kind)
  })
})
