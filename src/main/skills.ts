/**
 * Aprender una habilidad (Fase G): «aprende a <objetivo> en <programa>».
 * 1. Lo que se sabe de cómo se hace: el manual del programa, lo ya aprendido o Internet (solo textos, nunca se ejecuta
 *    código de fuera). 2. Lo prueba de verdad con el piloto, por dentro del programa, varias veces, empezando cada vez con
 *    el programa recién abierto (si lo abrió S.I.O.N., lo cierra entre pruebas). 3. Una IA aparte mira el programa y
 *    juzga si se ha conseguido. 4. Lo guarda como archivo con cada resultado. Nada que borre, envíe o compre se prueba.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { ProposalZ, SkillShareZ, SkillZ, TESTS_NEEDED, UNSAFE_TO_TEST, addProposal, mergeSkillShare, type SkillShare, skillId, skillStatus, testLine, type Proposal, type Skill } from '@shared/skills'
import type { Command } from '@shared/commands'
import type { CmdReply } from './commands'

export interface SkillDeps {
  dir: string
  /** el programa: su nombre bonito y su proceso (null = no está instalado) */
  resolve(app: string): Promise<{ name: string; proc: string } | null>
  /** ventanas abiertas de ese programa ahora mismo */
  windows(app: string): Promise<number[]>
  closeWindow(h: number): Promise<unknown>
  /** pasos para una persona (manual, lo aprendido o Internet) */
  howTo(proc: string, app: string, goal: string): Promise<{ steps: string[]; source: string } | null>
  /** hacerlo de verdad, esperando el resultado (el piloto) */
  exec(cmd: Command): Promise<CmdReply>
  /** ¿está conseguido? mirando el programa ahora (una IA aparte) */
  judge(app: string, goal: string): Promise<{ done: boolean; hint?: string }>
  recipeKey(proc: string, goal: string): string
  log(action: string, detail: string, ok: boolean, message: string): void
  /** nombre de este PC (se apunta en cada prueba: lo probado en un PC puede fallar en otro) */
  pc?: string
  /** se ha aprendido o borrado algo: compartirlo */
  changed?(): void
  /** espera entre pruebas (que el programa termine de cerrarse); las pruebas lo ponen a 0 */
  waitMs?: number
  /** avisos mientras aprende (se enseñan y se dicen) */
  progress?(say: string): void
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class Skills {
  private busy = false
  constructor(private d: SkillDeps) {
    mkdirSync(d.dir, { recursive: true })
  }

  private get propFile() {
    return join(this.d.dir, '..', 'propuestas.json')
  }

  list(): Skill[] {
    const out: Skill[] = []
    for (const f of existsSync(this.d.dir) ? readdirSync(this.d.dir) : []) {
      if (!f.endsWith('.json')) continue
      try {
        out.push(SkillZ.parse(JSON.parse(readFileSync(join(this.d.dir, f), 'utf8'))))
      } catch {
        /* un archivo roto no tumba a los demás */
      }
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  private save(s: Skill): void {
    const f = join(this.d.dir, `${s.id}.json`)
    writeFileSync(f + '.tmp', JSON.stringify(s, null, 1))
    renameSync(f + '.tmp', f)
  }

  private get goneFile() {
    return join(this.d.dir, '..', 'habilidades-borradas.json')
  }
  private gone(): Record<string, number> {
    try {
      return z.record(z.string(), z.number()).parse(JSON.parse(readFileSync(this.goneFile, 'utf8')))
    } catch {
      return {}
    }
  }
  remove(id: string): void {
    rmSync(join(this.d.dir, `${id}.json`), { force: true })
    writeFileSync(this.goneFile, JSON.stringify({ ...this.gone(), [id]: Date.now() }))
    this.d.changed?.()
  }

  /** Para compartir: lo de este PC (con los pasos exactos del piloto de cada una). */
  exportShare(recipes: Record<string, unknown>): SkillShare {
    const skills = this.list()
    const rec: Record<string, unknown> = {}
    for (const s of skills) if (recipes[s.key]) rec[s.key] = recipes[s.key]
    return SkillShareZ.parse({ v: 1, skills, gone: this.gone(), recipes: rec, proposals: this.proposals() })
  }
  /** Junta lo que llega del otro PC con lo de aquí; devuelve la copia juntada (para subirla) y las recetas que faltan. */
  importShare(remote: SkillShare, recipes: Record<string, unknown>): SkillShare {
    const merged = mergeSkillShare(this.exportShare(recipes), remote)
    const keep = new Set(merged.skills.map((s) => s.id))
    for (const s of this.list()) if (!keep.has(s.id)) rmSync(join(this.d.dir, `${s.id}.json`), { force: true })
    for (const s of merged.skills) this.save(s)
    writeFileSync(this.goneFile, JSON.stringify(merged.gone))
    writeFileSync(this.propFile, JSON.stringify(merged.proposals, null, 1))
    return merged
  }

  proposals(): Proposal[] {
    try {
      return z.array(ProposalZ).parse(JSON.parse(readFileSync(this.propFile, 'utf8')))
    } catch {
      return []
    }
  }
  propose(what: string, why: string, asked: string): string {
    const { list, added } = addProposal(this.proposals(), { id: `p${Date.now().toString(36)}`, what, why, asked, at: Date.now() })
    if (added) {
      writeFileSync(this.propFile, JSON.stringify(list, null, 1))
      this.d.changed?.()
    }
    this.d.log('skill.propose', what, true, why)
    return added
      ? `Eso todavía no sé hacerlo: me falta ${what.replace(/[.]$/, '')}. No me lo invento ni me cambio a mí mismo: lo dejo apuntado como propuesta en Memoria → Habilidades, y usted decide.`
      : `Eso todavía no sé hacerlo; ya lo tenía apuntado como propuesta (${what.replace(/[.]$/, '')}).`
  }
  setProposal(id: string, status: Proposal['status']): Proposal[] {
    const list = this.proposals().map((p) => (p.id === id ? { ...p, status } : p))
    writeFileSync(this.propFile, JSON.stringify(list, null, 1))
    this.d.changed?.()
    return list
  }

  /** Aprender y probar. times = cuántas pruebas (3 para darla por probada). */
  async learn(appQ: string, goal: string, times = TESTS_NEEDED): Promise<{ ok: boolean; say: string }> {
    if (this.busy) return { ok: false, say: 'Ya estoy aprendiendo otra cosa; cuando acabe, pídamelo otra vez.' }
    if (UNSAFE_TO_TEST.test(goal)) return { ok: false, say: `Eso no lo aprendo probándolo yo solo: «${goal}» borra, envía o cambia algo que no se puede deshacer. Si quiere, le guío paso a paso y lo hace usted.` }
    const app = await this.d.resolve(appQ)
    if (!app) return { ok: false, say: `No encuentro «${appQ}» instalado en este ordenador, así que no puedo aprenderlo aquí.` }
    this.busy = true
    try {
      const id = skillId(app.name, goal)
      const old = this.list().find((s) => s.id === id)
      // 1. cómo se hace (solo textos: el manual, lo aprendido o Internet)
      const how = await this.d.howTo(app.proc, app.name, goal).catch(() => null)
      const s: Skill = old ?? SkillZ.parse({ id, goal, app: app.name, proc: app.proc, key: this.d.recipeKey(app.proc, goal), createdAt: Date.now(), updatedAt: Date.now() })
      if (how?.steps.length) {
        s.howto = how.steps.slice(0, 30)
        if (how.source && !s.sources.includes(how.source)) s.sources = [...s.sources, how.source].slice(-10)
      }
      this.d.progress?.(`Aprendo a «${goal}» en ${app.name}${how?.steps.length ? ` (${how.steps.length} pasos sacados de ${how.source})` : ''}. Lo pruebo ${times} veces de verdad, empezando cada vez de cero.`)
      // 2. probarlo de verdad, cada vez con el programa recién abierto si lo abrí yo
      const before = new Set(await this.d.windows(app.name))
      const userHadIt = before.size > 0
      const n = userHadIt ? 1 : times // con su ventana abierta no la cierro: una sola prueba
      for (let i = 0; i < n; i++) {
        const r = await this.d.exec({ kind: 'ui', app: app.name, goal })
        const said = r.handled && 'say' in r ? r.say : 'no se pudo hacer'
        const asked = r.handled && 'confirm' in r
        let ok = !asked && r.handled && 'ok' in r && r.ok
        let say = asked ? 'me pedía permiso para algo delicado: no lo hago en una prueba' : said
        // 3. una IA aparte mira el programa y juzga
        if (ok) {
          await sleep((this.d.waitMs ?? 1500) / 2.5)
          const j = await this.d.judge(app.name, goal).catch(() => ({ done: false, hint: 'no he podido mirarlo' }))
          ok = j.done
          if (!ok) say = `el piloto dijo que sí, pero al mirar no se ve hecho${j.hint ? ` (${j.hint})` : ''}`
        }
        s.tests = [...s.tests, { at: Date.now(), ok, say: say.slice(0, 400), ...(this.d.pc ? { pc: this.d.pc } : {}) }].slice(-30)
        this.d.log('skill.test', `${app.name}: ${goal} · prueba ${i + 1}`, ok, say.slice(0, 200))
        // empezar de cero: cerrar solo las ventanas que abrí yo
        if (!userHadIt) {
          for (const h of await this.d.windows(app.name)) if (!before.has(h)) await this.d.closeWindow(h).catch(() => undefined)
          await sleep(this.d.waitMs ?? 1500)
        }
        if (!ok && i === 0 && !old) break // si la primera ya falla, no sigue insistiendo
      }
      s.updatedAt = Date.now()
      this.save(s)
      this.d.changed?.()
      const st = skillStatus(s)
      const last = s.tests.slice(-n)
      const okN = last.filter((t) => t.ok).length
      this.d.log('skill.learn', `${app.name}: ${goal}`, st === 'probada', `${st} · ${testLine(s)}`)
      if (st === 'probada') return { ok: true, say: `Aprendido: «${goal}» en ${app.name}. Lo he probado ${n} veces desde cero y ha salido bien las ${n}. Queda guardado como habilidad; la próxima vez lo hago directamente.` }
      if (userHadIt && okN) return { ok: true, say: `Lo he conseguido en su ventana de ${app.name}, pero como la tenía abierta no la he cerrado para repetirlo: queda como habilidad «a prueba» (1 prueba). Si cierra ${app.name} y me lo pide otra vez, lo pruebo ${TESTS_NEEDED} veces.` }
      const why = last.filter((t) => !t.ok).map((t) => t.say.replace(/\s+/g, ' ').slice(0, 160)).at(-1) ?? ''
      return { ok: false, say: `No lo he conseguido de forma fiable: ${okN} de ${last.length} pruebas bien. ${why ? `Lo que falla: ${why}.` : ''} Queda apuntado para mejorarlo; no lo doy por aprendido.`.replace(/\s+/g, ' ').trim() }
    } finally {
      this.busy = false
    }
  }

  /** Volver a probar una que ya tiene (p. ej. tras actualizarse el programa). */
  async retest(q: string): Promise<{ ok: boolean; say: string }> {
    const k = q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    const s = this.list().find((x) => `${x.goal} ${x.app}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(k)) ?? this.list().find((x) => k.split(/\W+/).filter((w) => w.length > 3).some((w) => x.goal.toLowerCase().includes(w)))
    if (!s) return { ok: false, say: `No tengo ninguna habilidad que se parezca a «${q}».` }
    return this.learn(s.app, s.goal)
  }

  describe(): string {
    const l = this.list()
    if (!l.length) return 'Todavía no he aprendido ninguna habilidad. Pídame «aprende a … en …» y lo pruebo de verdad.'
    const by = (st: string) => l.filter((s) => skillStatus(s) === st)
    const parts = [
      by('probada').length ? `Probadas: ${by('probada').map((s) => `«${s.goal}» en ${s.app}`).join(', ')}.` : '',
      by('a prueba').length ? `A prueba: ${by('a prueba').map((s) => `«${s.goal}» en ${s.app}`).join(', ')}.` : '',
      by('falla').length ? `Fallan: ${by('falla').map((s) => `«${s.goal}» en ${s.app}`).join(', ')}.` : ''
    ]
    return parts.filter(Boolean).join(' ')
  }
}
