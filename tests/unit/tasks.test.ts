import { describe, expect, it } from 'vitest'
import { TaskBoard, currentStep, progress, stepLabel, type TaskState } from '@shared/tasks'
import { coreActivity, coreState } from '@shared/core'
import { parseGpuTotal, parseTasklist } from '../../src/main/health'

describe('tareas reales', () => {
  it('cada orden es un paso con su nombre', () => {
    expect(stepLabel({ kind: 'open', app: 'obs' })).toBe('Abrir Obs')
    expect(stepLabel({ kind: 'read', name: 'horario', type: 'pdf' })).toBe('Leer «horario»')
    expect(stepLabel({ kind: 'info', what: 'disco' })).toBe('Consultar el disco')
  })

  it('el porcentaje sale de los pasos terminados, y «detener» salta los que faltan', () => {
    const seen: TaskState[] = []
    let now = 1000
    const b = new TaskBoard((t) => seen.push(t), () => now)
    const t = b.create('Preparar culto', [{ kind: 'open', app: 'obs' }, { kind: 'open', app: "god's fam" }, { kind: 'volume', op: 'set', value: 30 }])
    expect(progress(t)).toBe(0)
    b.step(t.id, 0, 'running')
    expect(currentStep(b.get(t.id)!)?.label).toBe('Abrir Obs')
    b.step(t.id, 0, 'done', 'OBS abierto')
    expect(progress(b.get(t.id)!)).toBe(33)
    b.step(t.id, 1, 'waiting', '¿Abro GOD\'S FAM?')
    expect(b.get(t.id)!.status).toBe('waiting')
    expect(b.requestStop(t.id)).toBe(true)
    const end = b.get(t.id)!
    expect(end.status).toBe('stopped')
    expect(end.steps.map((s) => s.state)).toEqual(['done', 'skipped', 'skipped'])
    expect(progress(end)).toBe(100)
    expect(seen.length).toBeGreaterThan(3)
  })
})

describe('estado de la esfera', () => {
  const base = { mode: 'idle' as const, task: null, online: true, errorAt: 0, now: 100_000 }
  it('en reposo no aparenta actividad', () => {
    expect(coreState(base)).toBe('reposo')
    expect(coreActivity('reposo', base, false)).toMatch(/En espera/)
  })
  it('refleja lo que hace de verdad', () => {
    const b = new TaskBoard()
    const t = b.create('x', [{ kind: 'open', app: 'obs' }])
    b.step(t.id, 0, 'running')
    const running = { ...base, task: b.get(t.id)! }
    expect(coreState(running)).toBe('ejecutando')
    expect(coreActivity('ejecutando', running, false)).toBe('Abrir Obs…')
    expect(coreState({ ...base, mode: 'thinking' })).toBe('pensando')
    expect(coreState({ ...base, mode: 'listening' })).toBe('escuchando')
    expect(coreState({ ...base, online: false })).toBe('sin-conexion')
    expect(coreState({ ...base, errorAt: 97_000 })).toBe('error')
    expect(coreState({ ...base, errorAt: 90_000 })).toBe('reposo')
  })
})

describe('datos del PC', () => {
  it('gráfica: el motor más ocupado, sumando procesos', () => {
    const out = [
      '"(PDH-CSV 4.0)","\\\\PC\\GPU Engine(pid_10_luid_0x0_0x1_phys_0_eng_0_engtype_3D)\\Utilization Percentage","\\\\PC\\GPU Engine(pid_20_luid_0x0_0x1_phys_0_eng_0_engtype_3D)\\Utilization Percentage","\\\\PC\\GPU Engine(pid_10_luid_0x0_0x1_phys_0_eng_3_engtype_VideoDecode)\\Utilization Percentage"',
      '"12/31/2026 18:00:00.000","5.5","3.0","20.2"'
    ].join('\r\n')
    expect(parseGpuTotal(out)).toBe(20)
    expect(parseGpuTotal('')).toBeNull()
  })
  it('programas abiertos desde tasklist', () => {
    const s = parseTasklist('"obs64.exe","1234","Console","1","200.000 KB"\r\n"chrome.exe","55","Console","1","1 KB"')
    expect(s.has('obs64')).toBe(true)
    expect(s.has('chrome')).toBe(true)
    expect(s.has('reaper')).toBe(false)
  })
})
