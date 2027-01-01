import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { parseWhen } from '../../src/shared/when'
import { parseCommand } from '../../src/shared/commands'
import { claimsAction } from '../../src/shared/brains'
import { Scheduler } from '../../src/main/scheduler'

const now = new Date(2027, 0, 1, 14, 38, 0)

describe('órdenes para luego', () => {
  it('lee «en 20 segundos…» delante y detrás', () => {
    expect(parseWhen("en 20 segundos pon el logo en GOD'S FAM", now)).toEqual({ text: "pon el logo en GOD'S FAM", at: now.getTime() + 20_000 })
    expect(parseWhen("pon el logo en GOD'S FAM dentro de cinco minutos", now)).toEqual({ text: "pon el logo en GOD'S FAM", at: now.getTime() + 300_000 })
    expect(parseWhen('dentro de media hora recuérdame que saque la pizza', now)?.at).toBe(now.getTime() + 1_800_000)
    expect(parseWhen('en un minuto y medio proyecta Juan 3:16', now)?.at).toBe(now.getTime() + 90_000)
  })
  it('lee «a las…»', () => {
    const a = parseWhen('a las 19:30 proyecta Juan 3:16', now)!
    expect(a.text).toBe('proyecta Juan 3:16')
    expect(new Date(a.at).getHours()).toBe(19)
    expect(new Date(a.at).getMinutes()).toBe(30)
    // «a las 7» a las 14:38 = las 19:00 de hoy
    expect(new Date(parseWhen('pon el logo a las 7', now)!.at).getHours()).toBe(19)
  })
  it('no confunde órdenes normales', () => {
    expect(parseWhen("pon el logo en GOD'S FAM", now)).toBeNull()
    expect(parseWhen('abre el programa en la otra pantalla', now)).toBeNull()
    expect(parseWhen('busca un vídeo de 5 minutos', now)).toBeNull()
  })
  it('parseCommand da later y pending', () => {
    expect(parseCommand("en 20 segundos pon el logo por defecto en GOD'S FAM")).toMatchObject({ kind: 'later', text: "pon el logo por defecto en GOD'S FAM" })
    expect(parseCommand('¿qué tienes pendiente?')).toEqual({ kind: 'pending', op: 'list' })
    expect(parseCommand('cancela las órdenes pendientes')).toEqual({ kind: 'pending', op: 'cancel' })
  })
  it('la IA prometiendo hacerlo luego sin acción cuenta como promesa', () => {
    expect(claimsAction("Perfecto, señor. Cuento 20 segundos y pongo el logo por defecto en GOD'S FAM.")).toBe(true)
    expect(claimsAction('En 20 segundos pondré una imagen en GOD\'S FAM. ¿Alguna en concreto?')).toBe(true)
  })
  it('el programador la hace a su hora, la guarda y avisa de las que se perdieron', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sion-sched-'))
    const fired: string[] = []
    const s = new Scheduler(join(dir, 'p.json'), (p) => fired.push(p.text))
    s.add('pon el logo', Date.now() + 50)
    s.add('proyecta Juan 3:16', Date.now() + 60_000)
    expect(s.list()).toHaveLength(2)
    await new Promise((r) => setTimeout(r, 120))
    expect(fired).toEqual(['pon el logo'])
    // otro arranque: lo de dentro de un minuto sigue; cancelar lo quita
    const s2 = new Scheduler(join(dir, 'p.json'), () => undefined)
    expect(s2.load()).toEqual([])
    expect(s2.list().map((p) => p.text)).toEqual(['proyecta Juan 3:16'])
    expect(s2.cancel()).toBe(1)
    s.cancel()
    // si ya pasó la hora mientras estaba cerrado, no se hace: se devuelve para avisar
    const s3 = new Scheduler(join(dir, 'q.json'), () => fired.push('NO'), () => Date.now() + 10 * 60_000)
    const s4 = new Scheduler(join(dir, 'q.json'), () => undefined)
    s4.add('tarde', Date.now() + 1000)
    s4.cancel = s4.cancel.bind(s4)
    const late = s3.load()
    expect(late.map((p) => p.text)).toEqual(['tarde'])
    s3.cancel()
    s4.cancel()
  })
})
