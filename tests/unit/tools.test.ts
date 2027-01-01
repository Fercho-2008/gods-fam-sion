import { describe, expect, it } from 'vitest'
import { toolCallsToCommands, toolSpecs } from '../../src/shared/tools'
import { CommandSchema } from '../../src/shared/commands'
import { CASES } from '../../src/main/bench'

describe('herramientas del API (plan JARVIS, Fase A)', () => {
  it('una herramienta por acción del catálogo, con su esquema', () => {
    const t = toolSpecs()
    expect(t.length).toBe(CommandSchema.options.length)
    const open = t.find((x) => x.function.name === 'open')!
    expect(open.function.description).toMatch(/Programas/)
    expect(JSON.stringify(open.function.parameters)).toMatch(/"app"/)
    expect(JSON.stringify(open.function.parameters)).not.toMatch(/"kind"/)
  })
  it('lo que pide el modelo se valida; lo mal formado no se hace', () => {
    const r = toolCallsToCommands([
      { function: { name: 'open', arguments: '{"app":"GOD\'S FAM"}' } },
      { function: { name: 'volume', arguments: '{"op":"a tope"}' } },
      { function: { name: 'open', arguments: 'no es json' } }
    ])
    expect(r.map((x) => x.kind)).toEqual(['open', 'invalida:volume', 'invalida:open'])
  })
  it('el banco de pruebas tiene 40 órdenes reales', () => {
    expect(CASES.length).toBe(40)
  })
})
