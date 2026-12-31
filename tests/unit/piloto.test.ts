import { describe, expect, it, vi } from 'vitest'
vi.mock('../../src/main/apps', () => ({ uiAct: vi.fn(), uiSnapshot: vi.fn() }))
import { describeEls, FORBIDDEN_GOAL, parseStep, recipeKey, riskOf } from '../../src/main/pilot'
import { parseResults } from '../../src/main/websearch'
import { CommandSchema } from '../../src/shared/commands'
import { decide } from '../../src/shared/guardian'

describe('piloto: seguridad', () => {
  const ed = (v: string) => ({ n: 'Editor de texto', t: 'Edit', v })
  it('borrar o vaciar texto pide permiso', () => {
    expect(riskOf('type', ed('Culto del domingo a las 11'), '')).toMatch(/borrar el texto/)
  })
  it('sustituir un texto largo pide permiso; añadir o escribir en vacío no', () => {
    expect(riskOf('type', ed('Una línea larga que el usuario escribió con cuidado'), 'hola')).toMatch(/sustituir/)
    expect(riskOf('type', ed('Una línea larga que el usuario escribió con cuidado'), 'Una línea larga que el usuario escribió con cuidado. Y más.')).toBeNull()
    expect(riskOf('type', ed(''), 'hola')).toBeNull()
    expect(riskOf('type', { n: 'Buscar', t: 'Edit', v: 'gatos' }, 'perros')).toBeNull()
  })
  it('pulsar Eliminar, Enviar, Desinstalar… pide permiso; abrir menús no', () => {
    expect(riskOf('click', { n: 'Eliminar\tSupr', t: 'MenuItem', v: '' })).toBe('pulsar «Eliminar»')
    expect(riskOf('click', { n: 'Enviar', t: 'Button', v: '' })).toMatch(/Enviar/)
    expect(riskOf('click', { n: 'No guardar', t: 'Button', v: '' })).toMatch(/No guardar/)
    expect(riskOf('expand', { n: 'Eliminar', t: 'MenuItem', v: '' })).toBeNull()
    expect(riskOf('click', { n: 'Ajuste de línea', t: 'MenuItem', v: '' })).toBeNull()
  })
  it('contraseñas y pagos: nunca', () => {
    expect(FORBIDDEN_GOAL.test('escribe mi contraseña del correo')).toBe(true)
    expect(FORBIDDEN_GOAL.test('compra las entradas')).toBe(true)
    expect(FORBIDDEN_GOAL.test('cambia a la escena Predicación')).toBe(false)
  })
  it('el guardián: usar programas y buscar, libre; lo delicado se pregunta y enviar, dos veces', () => {
    const ctx = { approved: new Set<string>() }
    expect(decide({ action: 'ui.control' }, ctx).kind).toBe('allow')
    expect(decide({ action: 'web.research' }, ctx).kind).toBe('allow')
    expect(decide({ action: 'ui.risky' }, ctx).kind).toBe('confirm')
    expect(decide({ action: 'ui.send' }, ctx).kind).toBe('double-confirm')
  })
  it('el cerebro no puede saltarse el permiso (confirmed no está en el esquema)', () => {
    const r = CommandSchema.safeParse({ kind: 'ui', app: 'bloc de notas', goal: 'borra todo', confirmed: true })
    expect(r.success && 'confirmed' in r.data).toBe(false)
  })
})

describe('piloto: respuestas del cerebro', () => {
  it('saca el JSON aunque venga envuelto', () => {
    expect(parseStep('```json\n{"do":"click","i":4}\n```')).toEqual({ do: 'click', i: 4 })
    expect(parseStep('Voy a pulsar: {"do":"done","say":"Hecho"}')?.do).toBe('done')
    expect(parseStep('no sé')).toBeNull()
    expect(parseStep('{"i":3}')).toBeNull()
  })
  it('recetas: misma tarea con otras tildes o signos = misma receta', () => {
    expect(recipeKey('Notepad', 'Activa el ajuste de línea.')).toBe(recipeKey('notepad', 'activa el ajuste de linea'))
  })
  it('lista compacta sin desactivados', () => {
    const s = describeEls([
      { i: 1, t: 'Button', n: 'Guardar', a: '', p: 'I', v: '', s: '', en: true },
      { i: 2, t: 'Button', n: 'Rehacer', a: '', p: 'I', v: '', s: '', en: false }
    ])
    expect(s).toBe('1|Button|Guardar|||I')
  })
})

describe('buscar en Internet', () => {
  it('lee resultados de DuckDuckGo, saca la URL real y salta anuncios', () => {
    const html =
      '<div class="result results_links results_links_deep result--ad"><a class="result__a" href="/y.js?ad=1">Anuncio</a></div>' +
      '<div class="result results_links results_links_deep web-result"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fes.wikipedia.org%2Fwiki%2FMundial&amp;rut=x">Copa <b>Mundial</b></a>' +
      '<a class="result__snippet" href="#">La final se jugó en <b>2026</b>.</a></div>'
    const r = parseResults(html)
    expect(r).toHaveLength(1)
    expect(r[0].url).toBe('https://es.wikipedia.org/wiki/Mundial')
    expect(r[0].title).toBe('Copa Mundial')
    expect(r[0].snippet).toMatch(/2026/)
  })
})
