import { describe, expect, it } from 'vitest'
import { asksAboutPc, deviceEvents, envPrompt, ignoredWindow, obsEvent, obsFrames, procsPrompt, resourceEvents, shouldAnnounce, windowEvent } from '../../src/shared/environment'

describe('Fase D: vigilante del ordenador', () => {
  it('desenchufar la cámara con OBS abierto es urgente y se dice como suposición', () => {
    const cam = { kind: 'videoinput' as const, label: 'Cam Link 4K (0fd9:0066)' }
    const mic = { kind: 'audioinput' as const, label: 'Predeterminado - Micrófono' }
    const [ev] = deviceEvents([cam, mic], [mic], 1, true)
    expect(ev.level).toBe('urgente')
    expect(ev.state).toBe('supuesto')
    expect(ev.text).toMatch(/Cam Link 4K/)
    expect(ev.text).not.toMatch(/0fd9/)
    // sin OBS abierto: solo un aviso de lo visto
    expect(deviceEvents([cam], [], 1, false)[0]).toMatchObject({ level: 'aviso', state: 'visto' })
    // las entradas «Predeterminado» no cuentan como dispositivo nuevo
    expect(deviceEvents([], [mic], 1, false)).toEqual([])
  })
  it('ventanas: colgada, fallo de Windows, S.I.O.N. no cuenta', () => {
    expect(windowEvent({ e: 'hung', h: 1, pid: 2, proc: 'obs64', title: 'OBS 31.0' }, 1)).toMatchObject({ level: 'urgente', state: 'visto' })
    expect(windowEvent({ e: 'hung', h: 1, pid: 2, proc: 'notepad', title: 'x' }, 1)?.level).toBe('aviso')
    expect(windowEvent({ e: 'open', h: 1, pid: 2, proc: 'WerFault', title: 'GOD\'S FAM ha dejado de funcionar' }, 1)?.kind).toBe('crash')
    expect(ignoredWindow({ proc: 'electron', title: 'GOD\'S FAM SION' })).toBe(true)
    expect(ignoredWindow({ proc: 'obs64', title: 'OBS' }, [5], 5)).toBe(true)
  })
  it('recursos: solo al cruzar el umbral y mantenerse 30 s, y una vez', () => {
    const high = {}, said = new Set<string>()
    expect(resourceEvents({ cpu: 95, ram: 50, diskGB: 100 }, high, said, 0)).toEqual([])
    expect(resourceEvents({ cpu: 95, ram: 50, diskGB: 100 }, high, said, 31_000)).toHaveLength(1)
    expect(resourceEvents({ cpu: 96, ram: 50, diskGB: 100 }, high, said, 60_000)).toEqual([])
    expect(resourceEvents({ cpu: 20, ram: 50, diskGB: 100 }, high, said, 70_000)[0].kind).toBe('cpu-ok')
    expect(resourceEvents({ cpu: 20, ram: 50, diskGB: 3 }, high, said, 80_000)[0]).toMatchObject({ kind: 'disk-low', level: 'urgente' })
  })
  it('avisar en voz alta: solo urgente, sin repetir en 10 min, uno por minuto', () => {
    const ev = { t: 0, kind: 'x', text: 'a', level: 'urgente' as const, state: 'visto' as const, key: 'k' }
    const last = new Map<string, number>()
    expect(shouldAnnounce(ev, last, -Infinity, 0)).toBe(true)
    last.set('k', 0)
    expect(shouldAnnounce(ev, last, 0, 5 * 60_000)).toBe(false)
    expect(shouldAnnounce({ ...ev, key: 'otro' }, last, 0, 30_000)).toBe(false)
    expect(shouldAnnounce({ ...ev, level: 'aviso' }, new Map(), -Infinity, 0)).toBe(false)
  })
  it('OBS: eventos y fotogramas perdidos', () => {
    expect(obsEvent('StreamStateChanged', { outputState: 'OBS_WEBSOCKET_OUTPUT_RECONNECTING' }, 1)?.level).toBe('urgente')
    expect(obsEvent('CurrentProgramSceneChanged', { sceneName: 'Púlpito' }, 1)?.text).toMatch(/Púlpito/)
    expect(obsEvent('InputVolumeMeters', {}, 1)).toBeNull()
    const a = { outputSkippedFrames: 0, outputTotalFrames: 1000, renderSkippedFrames: 0, renderTotalFrames: 1000 }
    expect(obsFrames(a, { ...a, outputSkippedFrames: 100, outputTotalFrames: 1900 }, 2)?.level).toBe('urgente')
    expect(obsFrames(a, { ...a, outputTotalFrames: 1900, renderTotalFrames: 1900 }, 2)).toBeNull()
  })
  it('para el cerebro: cada dato con lo seguro que es, y lo viejo pasa a «sin comprobar»', () => {
    const p = envPrompt({ events: [{ t: 0, kind: 'hung', text: 'OBS no responde.', level: 'urgente', state: 'visto' }], cpu: { value: 12, at: 0, state: 'comprobado' } }, 120_000)
    expect(p).toMatch(/OBS no responde\. \[visto\]/)
    expect(p).toMatch(/Procesador del ordenador: 12 % \[sin comprobar/)
    expect(p).toMatch(/SOLO si está \[comprobado\]/)
  })
  it('pregunta por el ordenador → se mide; lo nombrado va primero', () => {
    expect(asksAboutPc('¿por qué OBS gasta tanta memoria?')).toBe(true)
    expect(asksAboutPc('¿qué está pasando en el ordenador?')).toBe(true)
    expect(asksAboutPc('pon una canción de Hillsong')).toBe(false)
    const rows = [{ p: 'chrome', n: 20, ws: 1500, priv: 1400, cpu: 1 }, { p: 'obs64', n: 1, ws: 900, priv: 800, cpu: 8 }]
    expect(procsPrompt(rows, 'por qué OBS gasta tanto', 0).split('\n')[1]).toMatch(/^OBS \(obs64\.exe\)/)
  })
})

import { parseCommand } from '../../src/shared/commands'
describe('Fase D: «¿va bien GOD\'S FAM?» es una pregunta, no una orden', () => {
  it('la pregunta la contesta S.I.O.N.; las órdenes siguen yendo a GOD\'S FAM', () => {
    expect(parseCommand('¿Va bien GOD\'S FAM?')).toBeNull()
    expect(parseCommand('¿GOD\'S FAM se ha colgado?')).toBeNull()
    expect(parseCommand('pon el logo en GOD\'S FAM')).toMatchObject({ kind: 'gf' })
  })
})
