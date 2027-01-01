import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
vi.mock('../../src/main/apps', () => ({ uiAct: vi.fn(), uiSnapshot: vi.fn() }))
import { cleanEls } from '../../src/main/pilot'
import { Skills } from '../../src/main/skills'
import { SkillShareZ, mergeSkillShare, SkillZ, UNSAFE_TO_TEST, addProposal, skillId, skillStatus, skillsPrompt, testLine, type Skill } from '../../src/shared/skills'
import { CommandSchema, parseCommand } from '../../src/shared/commands'
import type { UiEl } from '../../src/main/apps'

const T = 1_800_000_000_000
const sk = (tests: boolean[]): Skill => SkillZ.parse({ id: 'calc-modo', goal: 'poner el modo científico', app: 'Calculadora', proc: 'calculatorapp', key: 'k', tests: tests.map((ok, i) => ({ at: T + i, ok, say: '' })), createdAt: T, updatedAt: T })

describe('Fase G: habilidades', () => {
  it('probada solo con las 3 últimas pruebas bien; falla si la última falló', () => {
    expect(skillStatus(sk([]))).toBe('a prueba')
    expect(skillStatus(sk([true, true]))).toBe('a prueba')
    expect(skillStatus(sk([true, true, true]))).toBe('probada')
    expect(skillStatus(sk([false, true, true, true]))).toBe('probada')
    expect(skillStatus(sk([true, true, true, false]))).toBe('falla')
    expect(testLine(sk([true, false, true]))).toBe('2 de 3')
  })

  it('el id es un nombre de archivo seguro', () => {
    expect(skillId("GOD'S FAM", 'poner el logo / ../../x')).toBe('god-s-fam-poner-el-logo-x')
    expect(skillId('', '')).toBe('habilidad')
  })

  it('el cerebro ve lo aprendido con su estado', () => {
    const p = skillsPrompt([sk([true, true, true])])
    expect(p).toContain('«poner el modo científico» en Calculadora [probada, pruebas 3 de 3]')
    expect(skillsPrompt([])).toBe('')
  })

  it('las propuestas no se repiten', () => {
    const a = addProposal([], { id: 'p1', what: 'Enviar SMS', why: 'avisar', asked: '', at: T })
    expect(a.added).toBe(true)
    const b = addProposal(a.list, { id: 'p2', what: 'enviar sms', why: '', asked: '', at: T })
    expect(b.added).toBe(false)
  })

  it('nunca se prueba solo lo que borra, envía o compra', () => {
    expect(UNSAFE_TO_TEST.test('borrar la escena')).toBe(true)
    expect(UNSAFE_TO_TEST.test('envía el correo')).toBe(true)
    expect(UNSAFE_TO_TEST.test('poner el modo científico')).toBe(false)
  })

  it('aprende probando de verdad: 3 pruebas desde cero, cierra solo lo que abrió, juzga aparte', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sion-skills-'))
    try {
      let open: number[] = []
      const closed: number[] = []
      let runs = 0
      const s = new Skills({
        dir: join(dir, 'habilidades'),
        resolve: async () => ({ name: 'Calculadora', proc: 'calculatorapp' }),
        windows: async () => open,
        closeWindow: async (h) => {
          closed.push(h)
          open = open.filter((x) => x !== h)
        },
        howTo: async () => ({ steps: ['Abra el menú', 'Elija «Científica»'], source: 'internet' }),
        exec: async () => {
          runs++
          open = [100 + runs]
          return { handled: true, ok: true, say: 'Hecho' }
        },
        judge: async () => ({ done: true }),
        recipeKey: (p, g) => `${p}|${g}`,
        log: () => {},
        waitMs: 0
      })
      const r = await s.learn('calculadora', 'poner el modo científico')
      expect(r.ok).toBe(true)
      expect(runs).toBe(3)
      expect(closed).toEqual([101, 102, 103])
      const [saved] = s.list()
      expect(skillStatus(saved)).toBe('probada')
      expect(saved.howto).toEqual(['Abra el menú', 'Elija «Científica»'])
      expect(existsSync(join(dir, 'habilidades', `${saved.id}.json`))).toBe(true)
      // si el juez no lo ve hecho, no cuenta aunque el piloto diga que sí
      const s2 = new Skills({ ...(s as unknown as { d: ConstructorParameters<typeof Skills>[0] }).d, judge: async () => ({ done: false, hint: 'sigue en estándar' }) })
      const r2 = await s2.learn('calculadora', 'poner el modo científico')
      expect(r2.ok).toBe(false)
      expect(skillStatus(s2.list()[0])).toBe('falla')
      // propuesta
      expect(s.propose('enviar SMS', 'avisar al pastor', '')).toMatch(/propuesta/)
      expect(s.proposals()).toHaveLength(1)
      // lo peligroso no se prueba
      expect((await s.learn('calculadora', 'borrar el historial')).ok).toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('órdenes de habilidades', () => {
    expect(parseCommand('aprende a poner el modo científico en la calculadora')).toEqual({ kind: 'learn', goal: 'poner el modo científico', app: 'calculadora' })
    expect(parseCommand('¿qué habilidades tienes?')).toEqual({ kind: 'skills', op: 'list' })
    expect(parseCommand('vuelve a probar la habilidad de la calculadora')).toEqual({ kind: 'skills', op: 'test', which: 'la calculadora' })
    expect(CommandSchema.parse({ kind: 'propose', what: 'enviar SMS' })).toMatchObject({ kind: 'propose' })
  })
})

describe('Fase G: habilidades compartidas entre PCs', () => {
  const mk = (id: string, updatedAt: number, tests: { at: number; ok: boolean; pc?: string }[] = []) => SkillZ.parse({ id, goal: id, app: 'Paint', proc: 'mspaint', key: 'mspaint|' + id, tests: tests.map((x) => ({ ...x, say: '' })), createdAt: T, updatedAt })
  it('gana la versión más reciente y se juntan las pruebas de los dos PCs', () => {
    const a = SkillShareZ.parse({ skills: [mk('zoom', T + 1, [{ at: 1, ok: true, pc: 'casa' }])] })
    const b = SkillShareZ.parse({ skills: [mk('zoom', T + 5, [{ at: 2, ok: false, pc: 'iglesia' }]), mk('regla', T)] })
    const m = mergeSkillShare(a, b)
    expect(m.skills.map((s) => s.id).sort()).toEqual(['regla', 'zoom'])
    const z = m.skills.find((s) => s.id === 'zoom')!
    expect(z.updatedAt).toBe(T + 5)
    expect(z.tests.map((x) => x.pc)).toEqual(['casa', 'iglesia'])
  })
  it('lo borrado en un PC no vuelve desde el otro; lo aprendido después de borrarlo sí', () => {
    const a = SkillShareZ.parse({ gone: { zoom: T + 10 } })
    const b = SkillShareZ.parse({ skills: [mk('zoom', T + 5)] })
    expect(mergeSkillShare(a, b).skills).toHaveLength(0)
    const c = SkillShareZ.parse({ skills: [mk('zoom', T + 20)] })
    expect(mergeSkillShare(a, c).skills).toHaveLength(1)
  })
  it('dos PCs de verdad (carpetas distintas) se pasan habilidades y recetas', async () => {
    const base = mkdtempSync(join(tmpdir(), 'sion-share-'))
    try {
      const deps = (pc: string) => ({ dir: join(base, pc, 'habilidades'), resolve: async () => ({ name: 'Paint', proc: 'mspaint' }), windows: async () => [] as number[], closeWindow: async () => {}, howTo: async () => null, exec: async () => ({ handled: true as const, ok: true, say: 'Hecho' }), judge: async () => ({ done: true }), recipeKey: (p: string, g: string) => p + '|' + g, log: () => {}, waitMs: 0, pc })
      const casa = new Skills(deps('casa'))
      const iglesia = new Skills(deps('iglesia'))
      await casa.learn('paint', 'poner el zoom al 200 %')
      let nube = SkillShareZ.parse({})
      nube = casa.importShare(nube, { 'mspaint|poner el zoom al 200 %': { app: 'Paint', goal: 'x', steps: [], uses: 1, at: '' } })
      expect(nube.recipes['mspaint|poner el zoom al 200 %']).toBeTruthy()
      nube = iglesia.importShare(nube, {})
      expect(iglesia.list().map((s) => s.goal)).toEqual(['poner el zoom al 200 %'])
      expect(iglesia.list()[0].tests.every((x) => x.pc === 'casa')).toBe(true)
      iglesia.remove(iglesia.list()[0].id)
      nube = iglesia.importShare(nube, {})
      nube = casa.importShare(nube, {})
      expect(casa.list()).toHaveLength(0)
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })
})

describe('Fase G: elementos más limpios (ideas de Windows-MCP)', () => {
  const el = (i: number, t: string, n: string, r: string, p = 'I'): UiEl => ({ i, t, n, a: '', p, v: '', s: '', en: true, r })
  const chrome = [el(1, 'TabItem', 'Pestaña 1', '0,0,200,30'), el(2, 'Edit', 'Barra de direcciones y de búsqueda', '100,40,800,30', 'V'), el(3, 'Button', 'Marcadores', '950,40,30,30')]
  const page = [el(10, 'Document', 'YouTube', '0,80,1280,900', ''), ...Array.from({ length: 45 }, (_, k) => el(11 + k, 'Button', `Vídeo ${k}`, `${10 + k},${100 + k * 10},100,20`))]
  it('en un navegador solo la página y la barra de direcciones', () => {
    const out = cleanEls([...chrome, ...page], 'brave')
    expect(out.some((e) => e.n === 'Pestaña 1')).toBe(false)
    expect(out.some((e) => e.n === 'Marcadores')).toBe(false)
    expect(out.some((e) => e.n.startsWith('Barra de direcciones'))).toBe(true)
    expect(out.some((e) => e.n === 'Vídeo 3')).toBe(true)
  })
  it('si el objetivo es del propio navegador, lo ve todo; fuera de navegadores no filtra', () => {
    expect(cleanEls([...chrome, ...page], 'brave', 'abre una pestaña nueva').some((e) => e.n === 'Pestaña 1')).toBe(true)
    expect(cleanEls([...chrome, ...page], 'obs64').some((e) => e.n === 'Marcadores')).toBe(true)
  })
  it('quita repetidos y desactivados', () => {
    const d = { ...el(5, 'Button', 'Aceptar', '0,0,1,1'), en: false }
    expect(cleanEls([el(1, 'Text', 'Hola', '0,0,1,1', ''), el(2, 'Text', 'Hola', '0,0,1,1', ''), d]).map((e) => e.i)).toEqual([1])
  })
})
