/**
 * Tareas con objetivo en marcha (Fase F). Cada tarea da vueltas: la IA (razonando) elige el siguiente paso con lo hecho y
 * sus resultados reales → se hace con el mismo ejecutor de siempre (guardián incluido: lo delicado pregunta) → se apunta
 * → otra vuelta, hasta «hecho», «necesito esto de usted», un límite o que usted la pause o la pare.
 * Se guarda en disco tras cada paso: al reiniciar S.I.O.N. sigue donde iba. Varias a la vez, pero un paso cada vez.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { CommandSchema, type Command } from '@shared/commands'
import { GOAL_SYSTEM, GoalZ, LIMITS, distinctErrors, doneTwice, extend, failedBefore, goalLine, goalTurn, newGoal, overLimit, parseMove, pickGoal, toResume, type Goal } from '@shared/goals'
import { stepLabel, type TaskBoard } from '@shared/tasks'
import type { CmdReply } from './commands'

export interface GoalDeps {
  file: string
  catalog: string
  /** la IA razonando (null = no hay IA ahora) */
  think(system: string, user: string): Promise<string | null>
  /** estado del ordenador y memoria relevante para esta vuelta */
  context(goal: string): Promise<string>
  /** hacer UNA acción con el ejecutor de siempre (sin entrada propia en el panel) */
  exec(cmd: Command): Promise<CmdReply>
  /** quien espera el «sí/no» a una pregunta del guardián */
  onAnswered(id: string, cb: (r: { ok: boolean; say: string; declined: boolean }) => void): void
  /** contárselo al usuario (se enseña y se dice) o hacerle la pregunta del guardián */
  tell(out: { ok: boolean; say: string } | { confirm: { id: string; question: string; once?: boolean } }, by?: 'usuario' | 'sion'): void
  board?: TaskBoard
  log(action: string, detail: string, ok: boolean, message: string): void
  /** investigar por su cuenta (tareas de S.I.O.N.): ¿queda cupo hoy? y apuntar una búsqueda */
  research?: { left(): number; use(): void }
}

export class Goals {
  private list: Goal[] = []
  private loops = new Set<string>()
  /** un paso cada vez entre todas las tareas (dos tareas tocando el mismo programa a la vez se pisarían) */
  private lock: Promise<void> = Promise.resolve()

  constructor(private d: GoalDeps) {
    try {
      if (existsSync(d.file)) this.list = z.array(GoalZ).parse(JSON.parse(readFileSync(d.file, 'utf8')))
    } catch {
      this.list = []
    }
  }

  all(): Goal[] {
    return this.list.map((g) => ({ ...g }))
  }

  /** Al arrancar: sigue con las que quedaron a medias y lo dice. */
  resumeAll(): number {
    const r = toResume(this.list)
    for (const g of r) {
      g.status = 'running'
      g.needs = ''
      this.say(g, { ok: true, say: `Sigo con la tarea «${g.goal}» donde la dejé (${g.steps.length} paso${g.steps.length === 1 ? '' : 's'} hechos).` })
      this.loop(g)
    }
    this.save()
    return r.length
  }

  /** by 'sion': la empieza S.I.O.N. investigando por su cuenta (sus búsquedas cuentan para el límite diario) */
  start(goal: string, doneWhen = '', by: 'usuario' | 'sion' = 'usuario'): string {
    const g = newGoal(goal, Date.now(), doneWhen, undefined, by)
    this.list.push(g)
    // solo se guardan las 30 últimas terminadas
    const ended = this.list.filter((x) => ['done', 'error', 'stopped'].includes(x.status))
    if (ended.length > 30) this.list = this.list.filter((x) => !ended.slice(0, ended.length - 30).includes(x))
    this.save()
    this.loop(g)
    const others = this.list.filter((x) => x !== g && (x.status === 'running' || x.status === 'waiting')).length
    return `Trabajo en ello por detrás${others ? ` (además de ${others === 1 ? 'otra tarea' : `otras ${others}`})` : ''}; puede pausarla o pararla cuando quiera.`
  }

  ctl(op: 'pause' | 'resume' | 'stop' | 'status', which?: string): string {
    if (op === 'status') {
      const act = this.list.filter((g) => ['running', 'waiting', 'paused'].includes(g.status))
      if (!act.length) {
        const last = this.list.filter((g) => g.status === 'done' || g.status === 'error').sort((a, b) => b.updatedAt - a.updatedAt)[0]
        return last ? `No tengo ninguna tarea en marcha. La última: ${goalLine(last)}` : 'No tengo ninguna tarea en marcha.'
      }
      return act.map(goalLine).join(' ')
    }
    const states = op === 'pause' ? (['running', 'waiting'] as const) : op === 'resume' ? (['paused', 'waiting', 'error'] as const) : (['running', 'waiting', 'paused'] as const)
    const g = pickGoal(this.list, which, [...states])
    if (!g) return op === 'resume' ? 'No tengo ninguna tarea en pausa.' : 'No tengo ninguna tarea en marcha.'
    if (op === 'pause') {
      g.status = 'paused'
      this.touch(g, 'en pausa (lo pidió usted)')
      return `Pongo en pausa «${g.goal}». Cuando quiera, dígame «sigue con la tarea».`
    }
    if (op === 'stop') {
      g.status = 'stopped'
      this.touch(g, 'parada (lo pidió usted)')
      return `Paro la tarea «${g.goal}». Llevaba ${g.steps.length} paso${g.steps.length === 1 ? '' : 's'}.`
    }
    // seguir: si estaba en un límite, se amplía otro tanto
    Object.assign(g, overLimit(g) ? extend(g) : { status: 'running', needs: '' })
    this.touch(g, 'sigue')
    this.loop(g)
    return `Sigo con «${g.goal}».`
  }

  /** «para la tarea» (stopTask): para todas las que están en marcha. */
  stopAll(): number {
    let n = 0
    for (const g of this.list)
      if (g.status === 'running' || g.status === 'waiting' || g.status === 'paused') {
        g.status = 'stopped'
        this.touch(g, 'parada (lo pidió usted)')
        n++
      }
    return n
  }

  /** avisos de la tarea: los de lo que S.I.O.N. investiga por su cuenta no se dicen (solo lo que encuentra) */
  private say(g: Goal, out: { ok: boolean; say: string }): void {
    if (g.by !== 'sion') this.d.tell(out)
  }

  private save(): void {
    try {
      writeFileSync(this.d.file + '.tmp', JSON.stringify(this.list))
      renameSync(this.d.file + '.tmp', this.d.file)
    } catch {
      /* no se pudo guardar: seguirá, pero no sobreviviría a reiniciar */
    }
  }

  private touch(g: Goal, note: string): void {
    g.updatedAt = Date.now()
    this.save()
    if (g.board) {
      const st = g.status === 'paused' ? 'paused' : g.status === 'waiting' ? 'waiting' : g.status === 'running' ? 'running' : g.status
      this.d.board?.setStatus(g.board, st as never, note)
    }
  }

  private async step<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this.lock
    let free!: () => void
    this.lock = new Promise<void>((r) => (free = r))
    await prev
    try {
      return await fn()
    } finally {
      free()
    }
  }

  private loop(g: Goal): void {
    if (this.loops.has(g.id)) return
    this.loops.add(g.id)
    if (!g.board && this.d.board) g.board = this.d.board.create(g.by === 'sion' ? 'Investigar por mi cuenta' : `Tarea: ${g.goal}`, []).id
    void this.run(g).finally(() => this.loops.delete(g.id))
  }

  private async run(g: Goal): Promise<void> {
    // dentro de una tarea no se crean tareas nuevas (la IA lo intentó el 1-1-2027)
    const system = GOAL_SYSTEM(this.d.catalog.split('\n').filter((l) => !l.includes('"kind":"goal"') && !l.includes('"kind":"liveprep"')).join('\n'))
    let fixes = 0
    let lastTurn = false
    while (g.status === 'running') {
      const limit = overLimit(g)
      // con fallos seguidos, una última vuelta para que explique de verdad qué pasa (sin poder actuar)
      if (limit && /seguidos/.test(limit) && !lastTurn) lastTurn = true
      else if (limit) {
        g.status = 'paused'
        g.needs = `he llegado a un límite (${limit}); si quiere que siga, dígame «sigue con la tarea»`
        this.touch(g, g.needs)
        const errs = distinctErrors(g).map((e) => e.replace(/[.\s]+$/, ''))
        this.say(g, { ok: false, say: `Dejo en pausa «${g.goal}»: ${limit}.${errs.length ? ` Lo que falla: ${errs.join(' · ')}.` : ''} Si quiere que siga, dígame «sigue con la tarea».` })
        return
      }
      const t0 = Date.now()
      const ctx = await this.d.context(g.goal).catch(() => '')
      g.ai++
      const turn = goalTurn(g, ctx, Date.now()) + (lastTurn ? '\n\nÚLTIMA VUELTA: han fallado varios pasos seguidos y ya no puedes actuar. Responde SOLO done (si el objetivo está conseguido de verdad), fail (con el informe real: qué has visto, qué no se puede y por qué, y qué haría falta) o ask (lo que necesitas exactamente del usuario).' : '')
      const reply = await this.d.think(system, turn).catch(() => null)
      g.workMs += Date.now() - t0
      if ((g.status as string) !== 'running') return // la pausaron o pararon mientras pensaba
      if (reply === null) {
        g.status = 'paused'
        g.needs = 'no tengo IA ahora mismo (sin conexión o sin cupo); dígame «sigue con la tarea» cuando vuelva'
        this.touch(g, g.needs)
        this.say(g, { ok: false, say: `Pauso «${g.goal}»: ${g.needs}.` })
        return
      }
      const move = parseMove(reply)
      if (!move) {
        if (++fixes > 2) {
          g.status = 'error'
          g.result = 'La IA no me daba pasos que entendiera.'
          this.touch(g, g.result)
          this.say(g, { ok: false, say: `No he podido seguir con «${g.goal}»: ${g.result}` })
          return
        }
        continue
      }
      fixes = 0
      if (lastTurn && move.do === 'act') {
        // quería seguir actuando: se pausa con los fallos reales
        g.status = 'paused'
        g.needs = 'han fallado varios pasos seguidos; si quiere que siga, dígame «sigue con la tarea»'
        this.touch(g, g.needs)
        const errs = distinctErrors(g).map((e) => e.replace(/[.\s]+$/, ''))
        this.say(g, { ok: false, say: `Dejo en pausa «${g.goal}»: han fallado varios pasos seguidos. Lo que falla: ${errs.join(' · ')}. Si quiere que siga, dígame «sigue con la tarea».` })
        return
      }
      if (move.do === 'done' || move.do === 'fail') {
        g.status = move.do === 'done' ? 'done' : 'error'
        g.result = move.report
        this.touch(g, move.report)
        this.d.board?.finish(g.board ?? '', g.status === 'done' ? 'done' : 'error')
        this.d.log(`goal.${move.do}`, g.goal, move.do === 'done', move.report.slice(0, 250))
        // lo que investiga por su cuenta: solo se dice si encontró algo (un «no he encontrado nada» sería hablar sin motivo)
        if (g.by === 'sion') { if (move.do === 'done') this.d.tell({ ok: true, say: move.report }, 'sion') }
        else this.d.tell({ ok: move.do === 'done', say: `${move.do === 'done' ? 'Terminada' : 'No he podido terminar'} la tarea «${g.goal}». ${move.report}` })
        return
      }
      if (move.do === 'ask') {
        if (g.by === 'sion') {
          // investigando por su cuenta no molesta con preguntas: lo deja
          g.status = 'stopped'
          this.touch(g, 'necesitaba preguntar: lo dejo')
          return
        }
        g.status = 'waiting'
        g.needs = move.question
        this.touch(g, move.question)
        this.say(g, { ok: true, say: `Para seguir con «${g.goal}» necesito que usted: ${move.question.replace(/^[a-záéíóú]/, (c) => c)} Cuando esté, dígame «sigue con la tarea».` })
        return
      }
      // actuar: cada acción por el ejecutor de siempre, de una en una
      for (const raw of move.actions) {
        if ((g.status as string) !== 'running') return
        const p = CommandSchema.safeParse(raw)
        if (!p.success || p.data.kind === 'goal' || p.data.kind === 'goalCtl') {
          g.steps.push({ what: 'acción no válida', ok: false, say: `la acción ${JSON.stringify(raw).slice(0, 120)} no está en el catálogo`, at: Date.now() })
          continue
        }
        const cmd = p.data
        const what = stepLabel(cmd)
        const had = doneTwice(g, what)
        if (had !== null) {
          // dar vueltas cuenta como fallo: a los 3 seguidos, última vuelta con el informe
          g.steps.push({ what, ok: false, say: `Ya lo tienes, no lo repitas: «${had.slice(0, 200)}». Con lo que sabes, haz lo que falte o termina con done y el informe.`, at: Date.now() })
          this.save()
          break
        }
        if (failedBefore(g, what)) {
          g.steps.push({ what, ok: false, say: 'Ya lo intenté y falló: no lo repito. Cambia de camino, haz lo demás o termina (fail/ask) con el motivo real.', at: Date.now() })
          this.save()
          break
        }
        // búsquedas: las tareas que usted pide, hasta 5 cada una; las de S.I.O.N. por su cuenta, el cupo diario
        if (cmd.kind === 'research' || (cmd.kind === 'web' && cmd.op === 'search')) {
          const no = g.by === 'sion' ? ((this.d.research?.left() ?? 0) <= 0 ? 'Hoy ya he hecho todas las búsquedas por mi cuenta que tengo permitidas: termina con lo que sepas.' : '') : g.web >= LIMITS.webPerTask ? `Ya van ${g.web} búsquedas en esta tarea: termina con lo que sepas o pregunta.` : ''
          if (no) {
            g.steps.push({ what, ok: false, say: no, at: Date.now() })
            this.save()
            break
          }
          g.web++
          if (g.by === 'sion') this.d.research?.use()
        }
        const si = g.board ? this.d.board?.addStep(g.board, what) : undefined
        const s0 = Date.now()
        const r = await this.step(() => this.d.exec(cmd)).catch((e): CmdReply => ({ handled: true, ok: false, say: String(e?.message ?? e).slice(0, 200) }))
        g.workMs += Date.now() - s0
        if (r.handled && 'confirm' in r) {
          // lo delicado: se para y le pregunta; con su «sí» se apunta y sigue, con «no» se apunta y la IA busca otro camino
          g.status = 'waiting'
          g.needs = r.confirm.question
          this.touch(g, r.confirm.question)
          if (si !== undefined && g.board) this.d.board?.step(g.board, si, 'waiting', r.confirm.question)
          this.d.onAnswered(r.confirm.id, (a) => {
            g.steps.push({ what, ok: a.ok, say: a.declined ? 'el usuario dijo que no: no se hace' : a.say, at: Date.now() })
            if (si !== undefined && g.board) this.d.board?.step(g.board, si, a.ok ? 'done' : 'error', a.say)
            if (g.status !== 'waiting') return
            g.status = 'running'
            g.needs = ''
            this.touch(g, 'sigue tras su respuesta')
            this.loop(g)
          })
          this.d.tell({ confirm: { ...r.confirm, question: `(Tarea «${g.goal}») ${r.confirm.question}` } })
          return
        }
        const ok = r.handled ? ('ok' in r ? r.ok : false) : false
        const say = r.handled && 'say' in r ? r.say : 'no sé hacer esa acción aquí'
        g.steps.push({ what, ok, say: say.slice(0, 600), at: Date.now() })
        if (si !== undefined && g.board) this.d.board?.step(g.board, si, ok ? 'done' : 'error', say)
        this.d.log('goal.step', `${g.goal} · ${what}`, ok, say.slice(0, 250))
        g.updatedAt = Date.now()
        this.save()
        if (!ok) break // un fallo: la IA lo ve en la siguiente vuelta y decide otro camino
      }
    }
  }
}
