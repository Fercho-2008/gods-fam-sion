import { describe, expect, it } from 'vitest'
import { LIMITS, doneTwice, failedBefore, extend, goalLine, goalTurn, newGoal, overLimit, parseMove, pickGoal, toResume, GoalZ } from '../../src/shared/goals'
import { CommandSchema, parseCommand } from '../../src/shared/commands'
import { TaskBoard } from '../../src/shared/tasks'

const T = 1_800_000_000_000

describe('Fase F: tareas con objetivo', () => {
  it('una tarea nueva guarda objetivo, estado, límites y sobrevive a JSON', () => {
    const g = newGoal('  prepara OBS para el directo ', T, 'escenas revisadas', 'g1')
    expect(g).toMatchObject({ id: 'g1', goal: 'prepara OBS para el directo', doneWhen: 'escenas revisadas', status: 'running', maxMs: LIMITS.ms, maxAi: LIMITS.ai, steps: [] })
    expect(GoalZ.parse(JSON.parse(JSON.stringify(g)))).toEqual(g)
  })

  it('sin límite fijo de 12 pasos: para por tiempo, cupo de IA o fallos seguidos', () => {
    const g = newGoal('x', T)
    g.steps = Array.from({ length: 20 }, (_, i) => ({ what: `p${i}`, ok: true, say: '', at: T }))
    expect(overLimit(g)).toBeNull()
    expect(overLimit({ ...g, workMs: LIMITS.ms })).toMatch(/minutos/)
    expect(overLimit({ ...g, ai: LIMITS.ai })).toMatch(/peticiones/)
    const bad = { ...g, steps: [...g.steps, ...[1, 2, 3].map(() => ({ what: 'x', ok: false, say: '', at: T }))] }
    expect(overLimit(bad)).toMatch(/3 pasos seguidos/)
    // «sigue» amplía otro tanto
    const e = extend({ ...g, workMs: LIMITS.ms, status: 'paused', needs: 'límite' })
    expect(overLimit(e)).toBeNull()
    expect(e.status).toBe('running')
    expect(e.needs).toBe('')
  })

  it('al reiniciar siguen las que estaban en marcha o esperando, no las pausadas ni terminadas', () => {
    const mk = (id: string, status: 'running' | 'waiting' | 'paused' | 'done' | 'stopped') => ({ ...newGoal(id, T, '', id), status })
    expect(toResume([mk('a', 'running'), mk('b', 'waiting'), mk('c', 'paused'), mk('d', 'done'), mk('e', 'stopped')]).map((g) => g.id)).toEqual(['a', 'b'])
  })

  it('entiende las decisiones de la IA y rechaza lo que no vale', () => {
    expect(parseMove('<think>…</think> {"do":"act","actions":[{"kind":"obs","op":"status"}],"why":"mirar"}')).toEqual({ do: 'act', actions: [{ kind: 'obs', op: 'status' }], why: 'mirar' })
    expect(parseMove('{"do":"done","report":"Todo listo"}')).toEqual({ do: 'done', report: 'Todo listo' })
    expect(parseMove('{"do":"ask","question":"active el WebSocket"}')).toEqual({ do: 'ask', question: 'active el WebSocket' })
    expect(parseMove('{"do":"act","actions":[]}')).toBeNull()
    expect(parseMove('{"do":"ask"}')).toBeNull()
    expect(parseMove('hecho')).toBeNull()
  })

  it('cada vuelta le dice a la IA lo hecho con sus resultados reales', () => {
    const g = newGoal('prepara OBS', T, 'informe dado')
    g.steps.push({ what: 'Mirar OBS', ok: false, say: 'El WebSocket de OBS está apagado.', at: T })
    const s = goalTurn(g, 'ENTORNO: nada', T)
    expect(s).toContain('OBJETIVO: prepara OBS')
    expect(s).toContain('TERMINADA CUANDO: informe dado')
    expect(s).toContain('Mirar OBS → FALLÓ: El WebSocket de OBS está apagado.')
    expect(goalLine({ ...g, status: 'waiting', needs: 'active el WebSocket' })).toContain('Necesito: active el WebSocket')
  })

  it('«pausa la de OBS» elige la tarea por sus palabras; sin decir, la última', () => {
    const a = { ...newGoal('ordenar las descargas', T, '', 'a'), updatedAt: T + 5 }
    const b = { ...newGoal('preparar OBS para el directo', T, '', 'b'), updatedAt: T + 1 }
    expect(pickGoal([a, b], 'obs', ['running'])?.id).toBe('b')
    expect(pickGoal([a, b], undefined, ['running'])?.id).toBe('a')
    expect(pickGoal([a, b], undefined, ['paused'])).toBeNull()
  })

  it('órdenes: tarea y su control, también sin IA', () => {
    expect(CommandSchema.parse({ kind: 'goal', goal: 'prepara OBS', done: 'informe' })).toMatchObject({ kind: 'goal' })
    expect(parseCommand('pausa la tarea')).toEqual({ kind: 'goalCtl', op: 'pause' })
    expect(parseCommand('sigue con la tarea de OBS')).toEqual({ kind: 'goalCtl', op: 'resume', which: 'obs' })
    expect(parseCommand('¿cómo va la tarea?')).toEqual({ kind: 'goalCtl', op: 'status' })
    expect(parseCommand('para la tarea')).toEqual({ kind: 'stopTask' })
    expect(parseCommand('Encárgate de revisar el ordenador para el domingo.')).toEqual({ kind: 'goal', goal: 'revisar el ordenador para el domingo' })
    expect(parseCommand('ocúpate de ordenar mis descargas')).toEqual({ kind: 'goal', goal: 'ordenar mis descargas' })
  })

  it('no da vueltas: un fallo no se repite y lo que ya salió bien 2 veces tampoco', () => {
    const g = newGoal('x', T)
    g.steps.push({ what: 'Abrir OBS (a pantalla completa)', ok: false, say: 'no está', at: T })
    expect(failedBefore(g, 'Abrir OBS')).toBe(true)
    expect(failedBefore(g, 'Mirar OBS')).toBe(false)
    g.steps.push({ what: 'Consultar la IP', ok: true, say: '192.168.1.30', at: T })
    expect(doneTwice(g, 'Consultar la IP')).toBeNull()
    g.steps.push({ what: 'Consultar la IP', ok: true, say: '192.168.1.30', at: T })
    expect(doneTwice(g, 'Consultar la IP')).toBe('192.168.1.30')
  })

  it('el panel acepta pasos según se deciden y el estado «en pausa»', () => {
    const seen: string[] = []
    const b = new TaskBoard((t) => seen.push(t.status), () => T)
    const t = b.create('Tarea: x', [])
    const i = b.addStep(t.id, 'Mirar OBS')
    b.step(t.id, i, 'done', 'ok')
    b.setStatus(t.id, 'paused', 'límite')
    expect(b.get(t.id)).toMatchObject({ status: 'paused', note: 'límite', steps: [{ label: 'Mirar OBS', state: 'done' }] })
    b.setStatus(t.id, 'done')
    expect(b.get(t.id)?.endedAt).toBe(T)
  })
})
