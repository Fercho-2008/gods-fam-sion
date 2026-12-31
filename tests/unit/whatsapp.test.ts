/**
 * WhatsApp: entender la orden, los números y los contactos, y sobre todo que NADA se envía sin DOS «sí».
 * El envío real (navegador) se sustituye por un falso que apunta lo que habría enviado.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ shell: { openExternal: vi.fn(), openPath: vi.fn() }, app: {} }))

import { parseCommand, parseWhatsApp } from '../../src/shared/commands'
import { decide } from '../../src/shared/guardian'
import { normPhone, resolveContact, showPhone, waUrl, type WaContact } from '../../src/main/whatsapp'
import { makeCommands } from '../../src/main/commands'

describe('WhatsApp: la orden', () => {
  it('entiende «manda un whatsapp a X diciendo que…»', () => {
    expect(parseWhatsApp('manda un whatsapp a Juan diciendo que llego tarde')).toEqual({ kind: 'whatsapp', to: 'Juan', text: 'Llego tarde' })
    expect(parseWhatsApp('Oye SION, envíale un mensaje por whatsapp a mi madre que diga ya estoy en la iglesia.')).toEqual({ kind: 'whatsapp', to: 'mi madre', text: 'Ya estoy en la iglesia' })
    expect(parseCommand('escribe un wasap a Pedro: el ensayo es a las 7')).toEqual({ kind: 'whatsapp', to: 'Pedro', text: 'El ensayo es a las 7' })
  })
  it('guardar un número', () => {
    expect(parseWhatsApp('el número de Juan es 600 11 22 33')).toEqual({ kind: 'waContact', name: 'Juan', phone: '600 11 22 33' })
    expect(parseWhatsApp('guarda el teléfono de la pastora: +34 611 222 333')).toEqual({ kind: 'waContact', name: 'la pastora', phone: '+34 611 222 333' })
  })
  it('no confunde otras frases', () => {
    expect(parseWhatsApp('abre whatsapp')).toBeNull()
    expect(parseWhatsApp('manda un correo a Juan diciendo hola')).toBeNull()
  })
})

describe('WhatsApp: números y contactos', () => {
  it('formato internacional', () => {
    expect(normPhone('600 11 22 33')).toBe('34600112233')
    expect(normPhone('+34 600-11-22-33')).toBe('34600112233')
    expect(normPhone('0034600112233')).toBe('34600112233')
    expect(normPhone('+52 55 1234 5678')).toBe('525512345678')
    expect(normPhone('123')).toBeNull()
    expect(showPhone('34600112233')).toBe('+34 600 11 22 33')
  })
  it('encuentra el contacto aunque lo diga sin tildes o a medias', () => {
    const cs: WaContact[] = [
      { name: 'Mamá', phone: '34600000001' },
      { name: 'Pastor Andrés', phone: '34600000002' },
      { name: 'Juan Carlos', phone: '34600000003' }
    ]
    expect(resolveContact('mi mama', cs)?.phone).toBe('34600000001')
    expect(resolveContact('el pastor', cs)?.phone).toBe('34600000002')
    expect(resolveContact('andres', cs)?.phone).toBe('34600000002')
    expect(resolveContact('juan', cs)?.phone).toBe('34600000003')
    expect(resolveContact('Lucía', cs)).toBeNull()
    expect(resolveContact('600 00 00 02', cs)).toEqual({ name: 'Pastor Andrés', phone: '34600000002' })
  })
  it('enlace de WhatsApp Web con el texto escapado', () => {
    expect(waUrl('34600112233', '¿Vienes? Sí & no', 'https://web.whatsapp.com')).toBe('https://web.whatsapp.com/send?phone=34600112233&text=%C2%BFVienes%3F%20S%C3%AD%20%26%20no')
  })
  it('el guardián: enviar es doble confirmación y no se aprende', () => {
    expect(decide({ action: 'whatsapp.send' }, { approved: new Set(['whatsapp.send']) }).kind).toBe('double-confirm')
  })
})

describe('WhatsApp: doble confirmación', () => {
  function setup() {
    const sent: { to: string; text: string }[] = []
    const approved: string[] = []
    const contacts: WaContact[] = [{ name: 'Juan', phone: '34600112233' }]
    const cmds = makeCommands({
      notes: {} as never,
      log: () => null,
      approved: () => approved,
      remember: (k) => approved.push(k),
      ownPids: () => [],
      whatsapp: {
        contacts: () => contacts,
        prefix: () => '34',
        saveContact: (c) => contacts.push(c),
        send: async (to, text) => (sent.push({ to: to.phone, text }), { ok: true, say: `Enviado a ${to.name} por WhatsApp.` })
      }
    })
    return { cmds, sent, approved, contacts }
  }

  it('enseña a quién y el texto, pregunta dos veces y solo entonces envía', async () => {
    const { cmds, sent } = setup()
    const r1 = await cmds.run({ kind: 'whatsapp', to: 'juan', text: 'Llego tarde' })
    expect('confirm' in r1 && r1.confirm.question).toContain('Juan (+34 600 11 22 33)')
    expect('confirm' in r1 && r1.confirm.question).toContain('«Llego tarde»')
    expect('confirm' in r1 && r1.confirm.once).toBe(true)
    expect(sent).toHaveLength(0)
    const r2 = await cmds.answer(('confirm' in r1 && r1.confirm.id) as string, true, false)
    expect('confirm' in r2 && r2.confirm.question).toMatch(/^Segunda confirmación/)
    expect(sent).toHaveLength(0) // con un solo «sí» no se envía nada
    const r3 = await cmds.answer(('confirm' in r2 && r2.confirm.id) as string, true, false)
    expect(r3).toMatchObject({ ok: true, say: 'Enviado a Juan por WhatsApp.' })
    expect(sent).toEqual([{ to: '34600112233', text: 'Llego tarde' }])
  })

  it('por runMany (como llega del chat) sigue marcada como doble: sin «no volver a preguntar»', async () => {
    const { cmds } = setup()
    const r = await cmds.runMany([{ kind: 'whatsapp', to: 'Juan', text: 'Hola' }], [], 'prueba')
    expect('confirm' in r && r.confirm.once).toBe(true)
  })

  it('un «no» en la segunda pregunta no envía', async () => {
    const { cmds, sent } = setup()
    const r1 = await cmds.run({ kind: 'whatsapp', to: 'Juan', text: 'Hola' })
    const r2 = await cmds.answer(('confirm' in r1 && r1.confirm.id) as string, true, false)
    const r3 = await cmds.answer(('confirm' in r2 && r2.confirm.id) as string, false, false)
    expect(r3).toMatchObject({ ok: true, say: 'De acuerdo, no lo hago.' })
    expect(sent).toHaveLength(0)
  })

  it('«no volver a preguntar» no vale para enviar: la próxima vez vuelve a preguntar dos veces', async () => {
    const { cmds, sent, approved } = setup()
    const r1 = await cmds.run({ kind: 'whatsapp', to: 'Juan', text: 'Uno' })
    const r2 = await cmds.answer(('confirm' in r1 && r1.confirm.id) as string, true, true)
    await cmds.answer(('confirm' in r2 && r2.confirm.id) as string, true, true)
    expect(sent).toHaveLength(1)
    expect(approved).toEqual([])
    const again = await cmds.run({ kind: 'whatsapp', to: 'Juan', text: 'Dos' })
    expect('confirm' in again).toBe(true)
    expect(sent).toHaveLength(1)
  })

  it('cada pregunta sirve una sola vez (no se puede reenviar contestando otra vez)', async () => {
    const { cmds, sent } = setup()
    const r1 = await cmds.run({ kind: 'whatsapp', to: 'Juan', text: 'Hola' })
    const r2 = await cmds.answer(('confirm' in r1 && r1.confirm.id) as string, true, false)
    const id2 = ('confirm' in r2 && r2.confirm.id) as string
    await cmds.answer(id2, true, false)
    const again = await cmds.answer(id2, true, false)
    expect(again).toMatchObject({ ok: false })
    expect(sent).toHaveLength(1)
  })

  it('sin número guardado: lo dice y no envía; guardar el número es libre', async () => {
    const { cmds, sent, contacts } = setup()
    const r = await cmds.run({ kind: 'whatsapp', to: 'Lucía', text: 'Hola' })
    expect(r).toMatchObject({ ok: false })
    expect('say' in r && r.say).toContain('No tengo el número de «Lucía»')
    const s = await cmds.run({ kind: 'waContact', name: 'lucía', phone: '611 22 33 44' })
    expect(s).toMatchObject({ ok: true, say: 'Guardado: Lucía, +34 611 22 33 44. Solo queda en este ordenador.' })
    expect(contacts.at(-1)).toEqual({ name: 'Lucía', phone: '34611223344' })
    expect(sent).toHaveLength(0)
  })
})
