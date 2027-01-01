import { describe, expect, it } from 'vitest'
import { claimSentences } from '../../src/shared/brains'
import { parseCommand, parseCompound } from '../../src/shared/commands'

// lo que dijo la IA de verdad en el PC del usuario (registro del 1-1-2027) sin escribir ACCIONES
describe('la IA dice que lo hace pero no escribe la orden', () => {
  it('«Abro GOD\'S FAM, señor.» abre GOD\'S FAM', () => {
    const s = claimSentences("Abro GOD'S FAM, señor. A su servicio para el culto.")
    expect(s).toEqual(["abre GOD'S FAM"])
    expect(parseCommand(s[0])).toMatchObject({ kind: 'open' })
  })
  it('«Cierro Brave, señor. Ventana cerrada, paz mental recuperada.» cierra Brave', () => {
    const s = claimSentences('Cierro Brave, señor. Ventana cerrada, paz mental recuperada.')
    expect(s).toEqual(['cierra Brave'])
    expect(parseCommand(s[0])?.kind).toBe('close')
  })
  it('«Lo traigo al frente y lo maximizo… Abro GOD\'S FAM.»', () => {
    const s = claimSentences("Lo traigo al frente y lo maximizo, señor; a veces se esconde detrás de otras ventanas. Abro GOD'S FAM.")
    expect(s).toContain("abre GOD'S FAM")
  })
  it('«abre GOD\'S FAM y pon Juan 3:16» proyecta, no escribe «Juan 3:16»', () => {
    expect(parseCompound("abre GOD'S FAM y pon Juan 3:16")?.map((c) => c.kind)).toEqual(['open', 'gf'])
    expect(parseCompound('abre el bloc de notas y pon hola')?.map((c) => c.kind)).toEqual(['open', 'type'])
  })
  it('la conversación no se convierte en órdenes', () => {
    expect(claimSentences('Bien, gracias por preguntar. Soy Sion, su asistente de escritorio: abro y manejo programas.')).toEqual([])
    expect(claimSentences('Entendido. Aquí estoy cuando me necesite, señor.')).toEqual([])
  })
})
