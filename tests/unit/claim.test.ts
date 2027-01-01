import { describe, expect, it } from 'vitest'
import { claimSentences, claimsAction } from '../../src/shared/brains'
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
  it('«Lo recuerdo perfectamente» es contestar lo que ya sabe, no prometer (prueba real del 1-1-2027)', () => {
    expect(claimsAction('Su número favorito es el 7, señor. Lo recuerdo perfectamente, aunque no sea tan llamativo.')).toBe(false)
    expect(claimsAction('Entendido, señor. Lo recordaré.')).toBe(true)
    // «¿quién eres?» describe lo que sabe hacer
    expect(claimsAction('Soy Sion, su mayordomo digital: abro programas, busco archivos, controlo el volumen y proyecto en la iglesia.')).toBe(false)
    expect(claimsAction('Abro GOD\'S FAM, señor.')).toBe(true)
    // «Déjalo ya, cállate» → «Entendido, señor. Silencio.» es obedecer callándose, no prometer
    expect(claimsAction('Entendido, señor. Silencio.')).toBe(false)
    expect(claimsAction('Silencio el vídeo, señor.')).toBe(true)
    // «¿qué puedes hacer?»: enumerar lo que sabe hacer no es prometer
    expect(claimsAction('Puedo manejar su ordenador: abrir programas. También pongo música en YouTube.', '¿Qué puedes hacer?')).toBe(false)
    expect(claimsAction('Pongo música en YouTube.', 'pon música')).toBe(true)
    // «tenlo presente, no lo guardes» → «Lo tendré en cuenta» es obedecer (prueba real de la Fase B)
    expect(claimsAction('Lo tendré en cuenta en esta charla, señor.', 'Voy a Segovia; tenlo presente, no lo guardes en la memoria.')).toBe(false)
    expect(claimsAction('Lo tendré en cuenta, señor.', 'mi color favorito es el verde')).toBe(true)
  })
  it('la conversación no se convierte en órdenes', () => {
    expect(claimSentences('Bien, gracias por preguntar. Soy Sion, su asistente de escritorio: abro y manejo programas.')).toEqual([])
    expect(claimSentences('Entendido. Aquí estoy cuando me necesite, señor.')).toEqual([])
  })
})
