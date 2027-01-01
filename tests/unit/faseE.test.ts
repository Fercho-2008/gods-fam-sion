import { describe, expect, it } from 'vitest'
import { chatReason, cleanDraft, decide, emptyInit, greetReason, helpApp, helpReason, pendingReason, problemReason, rollDay, said, trackFg, urgentReason, type Reason } from '../../src/shared/initiative'

const MIN = 60_000
const T = 10 * 60 * MIN // un momento cualquiera
const calm = { busy: false, away: false, lastTalk: 0 }
const useful = (key = 'problema:x', now = T): Reason => problemReason({ text: 'Word no responde.', key, state: 'visto' }, now)

describe('Fase E: cuándo habla por su cuenta', () => {
  it('nunca mientras usted habla o S.I.O.N. está ocupado, ni siquiera lo urgente (espera)', () => {
    const u = urgentReason({ text: 'Se cayó la cámara.', state: 'supuesto' }, T)
    expect(decide([u], emptyInit('d'), { ...calm, busy: true }, 'normal', T)).toBeNull()
    expect(decide([u], emptyInit('d'), calm, 'normal', T)).toBe(u)
  })
  it('lo urgente siempre, aunque la iniciativa esté apagada o usted no esté', () => {
    const u = urgentReason({ text: 'Disco lleno.', state: 'comprobado' }, T)
    expect(decide([u], emptyInit('d'), { ...calm, away: true }, 'apagada', T)).toBe(u)
  })
  it('lo útil respeta la frecuencia elegida', () => {
    const st = { ...emptyInit('d'), lastUseful: T - 5 * MIN }
    expect(decide([useful()], st, calm, 'normal', T)).toBeNull() // Normal: cada 10 min
    expect(decide([useful()], st, calm, 'mucha', T)).not.toBeNull() // Mucha: cada 3 min
    expect(decide([useful()], { ...st, lastUseful: T - 11 * MIN }, calm, 'normal', T)).not.toBeNull()
    expect(decide([useful()], emptyInit('d'), calm, 'apagada', T)).toBeNull()
  })
  it('no habla a una habitación vacía ni justo después de una conversación', () => {
    expect(decide([useful()], emptyInit('d'), { ...calm, away: true }, 'normal', T)).toBeNull()
    expect(decide([useful()], emptyInit('d'), { ...calm, lastTalk: T - 30_000 }, 'normal', T)).toBeNull()
  })
  it('0 repeticiones: lo ya dicho no se vuelve a decir', () => {
    const r = useful()
    const st = said(emptyInit('d'), r, T)
    expect(decide([useful('problema:x', T + 11 * MIN)], st, calm, 'normal', T + 11 * MIN)).toBeNull()
    const p = pendingReason({ id: 'f1', text: 'mejorar OBS', at: 0 }, T)
    const st2 = said(emptyInit('d'), p, T)
    expect(decide([pendingReason({ id: 'f1', text: 'mejorar OBS', at: 0 }, T + 60 * MIN)], st2, calm, 'mucha', T + 60 * MIN)).toBeNull()
    // al día siguiente el pendiente se puede recordar otra vez
    expect(rollDay(st2, 'otro').said['pendiente:f1']).toBeUndefined()
  })
  it('charla «siempre un poco»: en Normal como mucho 1 por hora; el saludo una vez al día', () => {
    const st = { ...emptyInit('d'), lastChat: T - 30 * MIN, lastUseful: T - 30 * MIN, said: { saludo: 1 } }
    const fg = { app: null, since: 0, title: '' }
    expect(decide([chatReason(fg, 'Bloc', T)], st, calm, 'normal', T)).toBeNull()
    expect(decide([chatReason(fg, 'Bloc', T)], { ...st, lastChat: T - 61 * MIN }, calm, 'normal', T)).not.toBeNull()
    const g = greetReason(9, T)
    expect(decide([g], emptyInit('d'), calm, 'normal', T)).toBe(g)
    expect(decide([greetReason(9, T)], said(emptyInit('d'), g, T), calm, 'normal', T + 2 * MIN)).toBeNull()
  })
  it('ofrecer ayuda tras 20 min en el mismo programa (volver a S.I.O.N. un momento no cuenta)', () => {
    let t = trackFg({ app: null, since: 0, title: '' }, 'obs64', 'OBS 31', false, 0)
    t = trackFg(t, 'electron', 'S.I.O.N.', true, 5 * MIN)
    expect(t.app).toBe('OBS')
    expect(helpReason(t, 20, 15 * MIN)).toBeNull()
    expect(helpReason(t, 20, 21 * MIN)?.key).toBe('ayuda:OBS')
    expect(helpApp('chrome', 'YouTube')).toBeNull()
    expect(helpApp('electron', "GOD'S FAM 0.9.4")).toBe("GOD'S FAM")
  })
  it('lo que redacta la IA se limpia; «NADA» = no se dice nada', () => {
    expect(cleanDraft('NADA')).toBeNull()
    expect(cleanDraft('DECIR: «Buenos días, señor.»')).toBe('Buenos días, señor.')
    expect(cleanDraft('ACCIONES: [] algo')).toBeNull()
  })
})

describe('Fase E: arreglos de la prueba real', () => {
  it('Claude o el navegador con «GOD\'S FAM» en el título no son GOD\'S FAM', () => {
    expect(helpApp('claude', "Configurar otra app (partiendo de GOD'S FAM) — Claude")).toBeNull()
    expect(helpApp('brave', "GOD'S FAM - Buscar con Google")).toBeNull()
  })
  it('la charla sabe lo que acaba de decir para no repetirlo', () => {
    expect(chatReason({ app: null, since: 0, title: '' }, 'x', 0, ['La ventana no responde.']).facts).toMatch(/NO vuelvas/)
  })
})
