import { describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Knowledge, parseGodsFamHelp, similarity } from '../../src/main/knowledge'

const SAMPLE = `export const HELP_ABOUT =
  'GOD\\'S FAM es el programa ' +
  'de proyección.'
export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'cancion-nueva', title: 'Crear una canción',
    keys: ['cancion'],
    steps: 'Pulse «Nueva canción» en la barra de arriba. Escriba el título. ' +
      'Pulse «Guardar».'
  },
]`

describe('modo estudio: lo que sabe de cada programa', () => {
  it('lee la ayuda de GOD\'S FAM sin ejecutarla', () => {
    const r = parseGodsFamHelp(SAMPLE)
    expect(r.about).toBe("GOD'S FAM es el programa de proyección.")
    expect(r.howtos).toEqual([{ goal: 'Crear una canción', steps: ['Pulse «Nueva canción» en la barra de arriba.', 'Escriba el título.', 'Pulse «Guardar».'] }])
  })

  // la ayuda REAL de GOD'S FAM (si el repositorio está en este PC)
  const real = 'C:/Users/82sev/Desktop/APP/gods-fam/src/shared/sion/help.ts'
  it.skipIf(!existsSync(real))('lee la ayuda real de GOD\'S FAM entera', () => {
    const src = readFileSync(real, 'utf8')
    const r = parseGodsFamHelp(src)
    const topics = (src.match(/title:\s*'/g) ?? []).length
    expect(r.howtos.length).toBe(topics)
    expect(r.about).toMatch(/GOD'S FAM es el programa/)
    for (const h of r.howtos) expect(h.steps.length, h.goal).toBeGreaterThan(0)
  })

  it('encuentra lo parecido aunque se diga de otra forma', () => {
    expect(similarity('programar un vídeo para dentro de 10 minutos', 'Programar vídeos con Kairós')).toBeGreaterThan(0.34)
    expect(similarity('crear una canción nueva', 'Crear una canción')).toBeGreaterThan(0.5)
    expect(similarity('poner el logo', 'Crear una canción')).toBe(0)
    // lo que pasó de verdad el 1-1-2027: Kairós NO es «Poner un vídeo o una imagen»
    expect(similarity('programa un video con kairos', 'Poner un vídeo o una imagen')).toBeLessThan(0.5)
  })

  it('guarda, lo probado manda sobre el manual, y da el contexto para la IA', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sion-know-'))
    try {
      const k = new Knowledge(dir)
      k.addHowTo('GodsFam', "GOD'S FAM", 'Crear una canción', ['paso del manual'], 'manual')
      k.addHowTo('GodsFam', "GOD'S FAM", 'crear una canción', ['pulsar «Nueva canción»', 'escribir el título'], 'probado')
      k.addHowTo('GodsFam', "GOD'S FAM", 'Crear una canción', ['otro del manual'], 'manual') // no pisa lo probado
      const again = new Knowledge(dir) // desde el disco
      expect(again.get('godsfam')?.howtos).toHaveLength(1)
      expect(again.get('godsfam')?.howtos[0].source).toBe('probado')
      expect(again.context('GodsFam', 'hacer una canción nueva')).toMatch(/Nueva canción/)
      expect(again.context('GodsFam', 'poner el logo')).not.toMatch(/Nueva canción/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
