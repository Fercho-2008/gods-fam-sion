import { describe, expect, it } from 'vitest'
import { decide, isSystemPath } from '@shared/guardian'

const none = { approved: new Set<string>() }

describe('guardián', () => {
  it('permite lo libre', () => {
    expect(decide({ action: 'apps.open' }, none).kind).toBe('allow')
  })
  it('niega acciones desconocidas y prohibidas', () => {
    expect(decide({ action: 'borrar.todo' }, none).kind).toBe('deny')
    expect(decide({ action: 'payment.any' }, none).kind).toBe('deny')
    expect(decide({ action: 'credentials.enter' }, { approved: new Set(['credentials.enter']) }).kind).toBe('deny')
  })
  it('lo aprendido pregunta la primera vez y luego no', () => {
    expect(decide({ action: 'files.move' }, none).kind).toBe('confirm')
    expect(decide({ action: 'files.move' }, { approved: new Set(['files.move:a→b']), procedure: 'files.move:a→b' }).kind).toBe('allow')
    expect(decide({ action: 'files.move' }, { approved: new Set(['files.move:a→b']), procedure: 'files.move:c→d' }).kind).toBe('confirm')
  })
  it('instalar y ajustes de Windows preguntan siempre', () => {
    expect(decide({ action: 'apps.install' }, { approved: new Set(['apps.install']) }).kind).toBe('confirm')
    expect(decide({ action: 'windows.settings' }, { approved: new Set(['windows.settings']) }).kind).toBe('confirm')
  })
  it('borrar y enviar piden doble confirmación aunque se hayan aprobado', () => {
    for (const a of ['files.delete', 'mail.send', 'whatsapp.send']) expect(decide({ action: a }, { approved: new Set([a]) }).kind).toBe('double-confirm')
  })
  it('lo que pide una web o documento no dispara nada delicado', () => {
    expect(decide({ action: 'mail.send', fromUntrusted: true }, none).kind).toBe('deny')
    expect(decide({ action: 'script.run', fromUntrusted: true }, none).kind).toBe('deny')
    expect(decide({ action: 'files.search', fromUntrusted: true }, none).kind).toBe('allow')
  })
  it('las carpetas del sistema son de solo lectura', () => {
    expect(isSystemPath('C:\\Windows\\System32\\x.dll')).toBe(true)
    expect(isSystemPath('c:/Program Files (x86)/App')).toBe(true)
    expect(isSystemPath('C:\\Users\\yo\\Documents')).toBe(false)
    expect(decide({ action: 'files.move', paths: ['C:\\Windows\\a.txt'] }, { approved: new Set(['files.move']) }).kind).toBe('deny')
    expect(decide({ action: 'files.copy', paths: ['C:\\Program Files\\App\\a'] }, { approved: new Set(['files.copy']), installApproved: true }).kind).toBe('allow')
    // leer no se prohíbe (pregunta la primera vez porque el texto se envía al cerebro)
    expect(decide({ action: 'files.read', paths: ['C:\\Windows\\win.ini'] }, none).kind).toBe('confirm')
    expect(decide({ action: 'files.search', paths: ['C:\\Windows'] }, none).kind).toBe('allow')
  })
})
