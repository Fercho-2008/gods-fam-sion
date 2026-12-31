import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ActionLog } from '../../src/main/actionLog'

let dir = ''
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }))

describe('registro de acciones', () => {
  it('guarda, termina y lista lo último primero, y persiste al reabrir', () => {
    dir = mkdtempSync(join(tmpdir(), 'sion-log-'))
    const file = join(dir, 'sion.db')
    const log = new ActionLog(file)
    const a = log.add({ action: 'apps.open', detail: 'OBS', verdict: 'allow', approvedBy: 'auto', result: 'pending', message: '' })
    log.add({ action: 'mail.send', detail: 'al pastor', verdict: 'double-confirm', approvedBy: 'none', result: 'cancelled', message: 'el usuario dijo no' })
    log.finish(a, 'ok', 'abierto')
    log.close()
    const again = new ActionLog(file)
    const r = again.recent()
    expect(r.map((x) => x.action)).toEqual(['mail.send', 'apps.open'])
    expect(r[1]).toMatchObject({ result: 'ok', message: 'abierto', approvedBy: 'auto' })
    again.close()
  })
})
