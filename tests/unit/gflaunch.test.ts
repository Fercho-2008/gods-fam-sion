import { describe, expect, it } from 'vitest'
import { gfCopies, isGfWindow, newer } from '../../src/main/gfLaunch'

describe('qué GOD\'S FAM se abre', () => {
  it('compara versiones', () => {
    expect(newer('0.9.4', '0.2.0')).toBe(true)
    expect(newer('0.2.0', '0.9.4')).toBe(false)
    expect(newer('1.0.0', '0.99.9')).toBe(true)
    expect(newer('0.9.4', '0.9.4')).toBe(false)
  })
  it('reconoce la ventana de GOD\'S FAM y no la de S.I.O.N.', () => {
    expect(isGfWindow("GOD'S FAM")).toBe(true)
    expect(isGfWindow("GOD'S FAM — Servicio 31-12")).toBe(true)
    expect(isGfWindow("GOD'S FAM SION")).toBe(false)
    expect(isGfWindow('S.I.O.N.')).toBe(false)
    expect(isGfWindow("GOD'S FAM", 'electron')).toBe(true)
    expect(isGfWindow("Configurar otra app (partiendo de GOD'S FAM) — Claude", 'claude')).toBe(false)
    expect(isGfWindow("GOD'S FAM - Brave", 'brave')).toBe(false)
  })
  it.runIf(process.platform === 'win32')('encuentra las copias de este PC, la más nueva primero (solo lee)', async () => {
    const c = await gfCopies()
    console.log('copias de GOD\'S FAM:', JSON.stringify(c))
    for (let i = 1; i < c.length; i++) expect(newer(c[i].version, c[i - 1].version)).toBe(false)
  }, 20_000)
})
