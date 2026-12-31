import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Notes } from '../../src/main/notes'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))

describe('notas de S.I.O.N.', () => {
  it('añade con fecha, en un .txt legible, y lee las últimas', () => {
    const d = mkdtempSync(join(tmpdir(), 'notas-'))
    dirs.push(d)
    const n = Notes.inDocuments(d)
    expect(n.last()).toEqual([])
    n.add('Ensayo mañana a las 7', new Date(2026, 11, 31, 16, 5))
    n.add('Comprar\npilas', new Date(2026, 11, 31, 16, 6))
    const txt = readFileSync(n.file, 'utf8')
    expect(txt.startsWith('\ufeffNotas de S.I.O.N.')).toBe(true)
    expect(n.last()).toEqual(['[31/12/2026, 16:05] Ensayo mañana a las 7', '[31/12/2026, 16:06] Comprar pilas'])
    expect(n.file).toMatch(/S\.I\.O\.N\.[\\/]Notas\.txt$/)
  })
})
