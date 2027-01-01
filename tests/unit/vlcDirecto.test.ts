import { describe, expect, it } from 'vitest'
import { shortcutKeys } from '../../src/shared/keys'
import { CommandSchema } from '../../src/shared/commands'

describe('atajos del piloto', () => {
  it('convierte a SendKeys', () => {
    expect(shortcutKeys('ctrl+l')).toBe('^l')
    expect(shortcutKeys('M')).toBe('m')
    expect(shortcutKeys('alt+r')).toBe('%r')
    expect(shortcutKeys('ctrl+shift+f5')).toBe('^+{F5}')
    expect(shortcutKeys('espacio')).toBe(' ')
  })
  it('nunca los que cierran, borran o guardan, ni textos largos', () => {
    for (const k of ['alt+f4', 'ctrl+w', 'ctrl+q', 'ctrl+s', 'ctrl+x', 'delete', 'supr', 'hola mundo', 'ctrl+alt+shift+a', '{DEL}']) expect(shortcutKeys(k)).toBeNull()
  })
})

describe('VLC y el directo', () => {
  it('añadir a VLC X veces', () => {
    expect(CommandSchema.safeParse({ kind: 'vlcAdd', where: 'descargas', times: 3 }).success).toBe(true)
    expect(CommandSchema.safeParse({ kind: 'vlcAdd', times: 50 }).success).toBe(false)
  })
  it('preparar el directo', () => {
    expect(CommandSchema.safeParse({ kind: 'liveprep', title: 'Culto de domingo', image: '', imageWhere: 'descargas' }).success).toBe(true)
  })
})