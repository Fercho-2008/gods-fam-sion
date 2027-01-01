import { describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Knowledge, similarity } from '../../src/main/knowledge'
import { learnGodsFamFromCode, visibleTexts } from '../../src/main/study'

const KAIROS = 'C:/Users/82sev/Desktop/APP/gods-fam/src/renderer/modules/kairos/KairosButton.tsx'

describe('modo estudio: aprender del código de GOD\'S FAM', () => {
  it('saca los textos que ve el usuario, no el código', () => {
    const t = visibleTexts(`<button title="Proyectar a una hora">Programar</button><span>{x}</span> const a = 'Dentro de un tiempo'; const b = 'kind'`)
    expect(t).toContain('Proyectar a una hora')
    expect(t).toContain('Programar')
    expect(t).toContain('Dentro de un tiempo')
    expect(t).not.toContain('kind')
  })

  it('el archivo de Kairós es el que más se parece a «programar un vídeo con Kairós»', () => {
    const goal = 'programar con Kairós un vídeo para dentro de 10 minutos'
    expect(similarity(goal, 'src renderer modules kairos Kairos Button tsx')).toBeGreaterThan(similarity(goal, 'src renderer modules songs Song Editor tsx'))
  })

  it.skipIf(!existsSync(KAIROS))('lee la pantalla real de Kairós y se la pasa a la IA (IA simulada)', async () => {
    const code = readFileSync(KAIROS, 'utf8')
    const dir = mkdtempSync(join(tmpdir(), 'sion-study-'))
    let asked = ''
    try {
      const knowledge = new Knowledge(dir)
      const steps = await learnGodsFamFromCode(
        {
          knowledge,
          fetchText: async (url) => (url.includes('/git/trees/') ? JSON.stringify({ tree: [{ path: 'src/renderer/modules/kairos/KairosButton.tsx', type: 'blob' }, { path: 'src/renderer/modules/songs/SongEditor.tsx', type: 'blob' }] }) : url.includes('kairos') ? code : ''),
          think: async (_s, user) => ((asked = user), '{"steps":["Pulse «Kairós»","Elija el vídeo"]}')
        },
        'godsfam',
        "GOD'S FAM",
        'programar con Kairós un vídeo para dentro de 10 minutos'
      )
      expect(steps).toEqual(['Pulse «Kairós»', 'Elija el vídeo'])
      expect(asked).toMatch(/PANTALLA kairos\/KairosButton\.tsx/)
      expect(asked.length).toBeGreaterThan(200) // de verdad lleva textos de la pantalla
      expect(knowledge.relevant('godsfam', 'pon el vídeo de bienvenida dentro de 5 minutos con kairos')[0]?.steps).toEqual(steps)
      if (process.env.SION_SHOW) writeFileSync(process.env.SION_SHOW, asked)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
