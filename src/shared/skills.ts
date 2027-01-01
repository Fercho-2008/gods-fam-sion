/**
 * HABILIDADES (docs/JARVIS.md, Fase G): procedimientos que S.I.O.N. ha aprendido Y probado de verdad en este PC.
 * Cada una es un archivo aparte (`habilidades/<id>.json`), nunca código: qué consigue, en qué programa, los pasos para
 * una persona, de dónde lo aprendió y el resultado de cada prueba. Los pasos exactos por dentro del programa son la
 * receta del piloto (misma clave), que se repite sin gastar IA y se vuelve a resolver si el programa cambia.
 * Si le falta una capacidad, no se la inventa ni se cambia a sí mismo: la apunta como PROPUESTA y usted decide.
 * Puro: sin Electron.
 */
import { z } from 'zod'

const TestZ = z.object({ at: z.number(), ok: z.boolean(), say: z.string().max(400), /** en qué PC se probó */ pc: z.string().max(60).optional() })
export const SkillZ = z.object({
  id: z.string().max(80),
  goal: z.string().max(200),
  app: z.string().max(80),
  proc: z.string().max(80),
  /** clave de la receta del piloto (proceso|objetivo) */
  key: z.string().max(300),
  howto: z.array(z.string().max(300)).max(30).default([]),
  sources: z.array(z.string().max(300)).max(10).default([]),
  tests: z.array(TestZ).max(30).default([]),
  uses: z.number().int().default(0),
  createdAt: z.number(),
  updatedAt: z.number()
})
export type Skill = z.infer<typeof SkillZ>
export type SkillStatus = 'probada' | 'a prueba' | 'falla'

export const TESTS_NEEDED = 3

/** Probada = las 3 últimas pruebas salieron bien; falla = la última salió mal. */
export function skillStatus(s: Skill): SkillStatus {
  const last = s.tests.slice(-TESTS_NEEDED)
  if (last.length && !last.at(-1)!.ok) return 'falla'
  return last.length === TESTS_NEEDED && last.every((t) => t.ok) ? 'probada' : 'a prueba'
}

export const skillId = (app: string, goal: string) =>
  `${app}-${goal}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70) || 'habilidad'

export function testLine(s: Skill): string {
  const last = s.tests.slice(-TESTS_NEEDED)
  return `${last.filter((t) => t.ok).length} de ${last.length}`
}

/** Para el cerebro: lo que sabe hacer de verdad (y lo que falló), con el programa y la orden para usarlo. */
export function skillsPrompt(list: Skill[]): string {
  if (!list.length) return ''
  return (
    'HABILIDADES APRENDIDAS EN ESTE PC (archivos aparte, probadas de verdad; se usan con {"kind":"ui","app":"…","goal":"<el objetivo tal cual>"}):\n' +
    list
      .slice(0, 40)
      .map((s) => `- «${s.goal}» en ${s.app} [${skillStatus(s)}, pruebas ${testLine(s)}]`)
      .join('\n')
  )
}

export const ProposalZ = z.object({
  id: z.string().max(40),
  what: z.string().max(200),
  why: z.string().max(300).default(''),
  asked: z.string().max(300).default(''),
  at: z.number(),
  status: z.enum(['nueva', 'aceptada', 'descartada']).default('nueva')
})
export type Proposal = z.infer<typeof ProposalZ>

/** Añade una propuesta sin repetir la misma capacidad (se compara sin mayúsculas ni tildes). */
export function addProposal(list: Proposal[], p: Omit<Proposal, 'status'>): { list: Proposal[]; added: boolean } {
  const k = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\W+/g, ' ').trim()
  if (list.some((x) => x.status !== 'descartada' && k(x.what) === k(p.what))) return { list, added: false }
  return { list: [...list, { ...p, status: 'nueva' as const }].slice(-50), added: true }
}

/** ¿El objetivo se puede probar varias veces sin riesgo? (nada que borre, envíe, compre, publique o instale) */
export const UNSAFE_TO_TEST = /\b(borra|elimina|suprime|env[ií]a|manda|publica|compra|paga|instala|desinstala|formatea|apaga|reinicia|cierra sesi[oó]n|vac[ií]a)/i

/** Lo que viaja entre sus PCs (valor «habilidades» del almacén de Cloudflare de su cuenta). */
export const SkillShareZ = z.object({
  v: z.literal(1).default(1),
  skills: z.array(SkillZ).max(300).default([]),
  /** borradas: id → cuándo (así no vuelven desde el otro PC) */
  gone: z.record(z.string().max(80), z.number()).default({}),
  /** pasos exactos del piloto de cada habilidad, por su clave */
  recipes: z.record(z.string().max(300), z.unknown()).default({}),
  proposals: z.array(ProposalZ).max(50).default([])
})
export type SkillShare = z.infer<typeof SkillShareZ>

/** Junta dos copias: gana la versión más reciente de cada habilidad; lo borrado después de su último cambio no vuelve. */
export function mergeSkillShare(a: SkillShare, b: SkillShare): SkillShare {
  const gone: Record<string, number> = { ...a.gone }
  for (const [id, at] of Object.entries(b.gone)) gone[id] = Math.max(gone[id] ?? 0, at)
  const byId = new Map<string, Skill>()
  for (const s of [...a.skills, ...b.skills]) {
    const o = byId.get(s.id)
    if (!o || s.updatedAt > o.updatedAt) byId.set(s.id, o ? { ...s, tests: mergeTests(o.tests, s.tests) } : s)
    else if (o) byId.set(s.id, { ...o, tests: mergeTests(o.tests, s.tests) })
  }
  const skills = [...byId.values()].filter((s) => !(gone[s.id] && gone[s.id] >= s.updatedAt))
  const props = new Map<string, Proposal>()
  for (const p of [...a.proposals, ...b.proposals]) {
    const o = props.get(p.id)
    if (!o || (o.status === 'nueva' && p.status !== 'nueva')) props.set(p.id, p)
  }
  return { v: 1, skills, gone, recipes: { ...b.recipes, ...a.recipes }, proposals: [...props.values()].slice(-50) }
}
function mergeTests(a: Skill['tests'], b: Skill['tests']): Skill['tests'] {
  const seen = new Set<string>()
  return [...a, ...b]
    .filter((t) => {
      const k = `${t.at}|${t.pc ?? ''}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .sort((x, y) => x.at - y.at)
    .slice(-30)
}