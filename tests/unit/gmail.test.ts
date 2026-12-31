/**
 * Gmail contra un GOOGLE SIMULADO (fetch falso): autorización OAuth con PKCE y vuelta a 127.0.0.1, renovar el permiso,
 * leer, encontrar la dirección por un nombre, el correo que se envía (RFC 2822) y la DOBLE confirmación.
 */
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ shell: { openExternal: vi.fn(), openPath: vi.fn() }, app: {} }))

import { bodyText, buildRaw, Gmail, parseAddress } from '../../src/main/gmail'
import { parseCommand, parseMail } from '../../src/shared/commands'
import { makeCommands } from '../../src/main/commands'

const b64u = (s: string) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64u = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')

function fakeGoogle() {
  const store: Record<string, string> = { 'gmail.client': 'abc.apps.googleusercontent.com', 'gmail.secret': 'sec' }
  const sent: string[] = []
  const calls: string[] = []
  let challenge = ''
  let refreshCount = 0
  const msgs: Record<string, { From: string; To: string; Subject: string; snippet: string; body?: string }> = {
    m1: { From: 'Juan Pérez <juan.perez@gmail.com>', To: 'yo@gmail.com', Subject: 'Ensayo del sábado', snippet: '¿A qué hora quedamos?', body: 'Hola, ¿a qué hora es el ensayo?' },
    m2: { From: 'Banco <avisos@banco.es>', To: 'yo@gmail.com', Subject: 'Su extracto', snippet: 'Ya puede ver su extracto' }
  }
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } })
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    calls.push(url.pathname)
    if (url.host === 'oauth2.googleapis.com') {
      const p = new URLSearchParams(String(init?.body))
      if (p.get('grant_type') === 'authorization_code') {
        // PKCE: el verificador debe corresponder al reto que se mandó en la autorización
        const ok = createHash('sha256').update(p.get('code_verifier')!).digest('base64url') === challenge
        if (!ok || p.get('code') !== 'CODIGO' || p.get('client_secret') !== 'sec') return json({ error: 'invalid_grant' }, 400)
        return json({ access_token: 'AT1', refresh_token: 'RT1', expires_in: 3600 })
      }
      refreshCount++
      return p.get('refresh_token') === 'RT1' ? json({ access_token: 'AT2', expires_in: 3600 }) : json({ error: 'invalid_grant' }, 400)
    }
    const auth = (init?.headers as Record<string, string>)?.authorization
    if (!auth?.startsWith('Bearer AT')) return json({}, 401)
    const path = url.pathname.replace('/gmail/v1/users/me', '')
    if (path === '/profile') return json({ emailAddress: 'yo@gmail.com' })
    if (path === '/messages/send') {
      sent.push(unb64u(JSON.parse(String(init!.body)).raw))
      return json({ id: 'nuevo' })
    }
    if (path === '/messages') {
      const q = url.searchParams.get('q') ?? ''
      const ids = q.includes('is:unread') ? ['m1', 'm2'] : q.includes('juan') ? ['m1'] : []
      return json({ messages: ids.map((id) => ({ id })), resultSizeEstimate: ids.length })
    }
    const m = path.match(/^\/messages\/(\w+)$/)
    if (m && msgs[m[1]]) {
      const x = msgs[m[1]]
      const headers = Object.entries({ From: x.From, To: x.To, Subject: x.Subject, Date: 'Thu, 31 Dec 2026 10:00:00 +0100' }).map(([name, value]) => ({ name, value }))
      return json({ id: m[1], snippet: x.snippet, payload: { mimeType: 'multipart/alternative', headers, parts: [{ mimeType: 'text/plain', body: { data: b64u(x.body ?? x.snippet) } }] } })
    }
    return json({}, 404)
  }) as typeof fetch
  const secrets = { get: (k: string) => store[k] ?? null, set: (k: string, v: string) => void (store[k] = v), remove: (k: string) => void delete store[k] }
  // el «navegador»: Google devuelve al usuario a la dirección 127.0.0.1 con el código
  const openUrl = async (u: string) => {
    const a = new URL(u)
    challenge = a.searchParams.get('code_challenge')!
    expect(a.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send')
    expect(a.searchParams.get('code_challenge_method')).toBe('S256')
    const back = new URL(a.searchParams.get('redirect_uri')!)
    back.searchParams.set('code', 'CODIGO')
    back.searchParams.set('state', a.searchParams.get('state')!)
    await fetch(back)
  }
  const gmail = new Gmail({ secrets: secrets as never, openUrl, f })
  return { gmail, store, sent, calls, refreshes: () => refreshCount }
}

describe('Gmail: la orden', () => {
  it('entiende las frases', () => {
    expect(parseMail('¿Tengo correos nuevos?')).toEqual({ kind: 'mail', op: 'unread' })
    expect(parseMail('lee mis correos')).toEqual({ kind: 'mail', op: 'unread' })
    expect(parseMail('Oye SION, resúmeme mis correos')).toEqual({ kind: 'mail', op: 'summary' })
    expect(parseCommand('manda un correo a juan@gmail.com diciendo que el ensayo es a las 7')).toEqual({ kind: 'mail', op: 'send', to: 'juan@gmail.com', subject: 'El ensayo es a las 7', text: 'El ensayo es a las 7' })
    expect(parseMail('manda un whatsapp a Juan diciendo hola')).toBeNull()
  })
})

describe('Gmail: piezas', () => {
  it('direcciones y texto del correo', () => {
    expect(parseAddress('"María López" <Maria@X.com>')).toEqual({ name: 'María López', addr: 'maria@x.com' })
    expect(parseAddress('ana@x.com')).toEqual({ name: 'ana@x.com', addr: 'ana@x.com' })
    expect(bodyText({ mimeType: 'text/html', body: { data: b64u('<p>Hola&nbsp;<b>Juan</b></p><script>x()</script>') } })).toBe('Hola Juan')
  })
  it('el correo enviado: acentos bien y sin poder inyectar cabeceras', () => {
    const raw = unb64u(buildRaw('juan@x.com\r\nBcc: espia@x.com', 'Ensayo sábado', 'Línea 1\nLínea 2'))
    expect(raw).toContain('To: juan@x.com Bcc: espia@x.com\r\n') // el salto se quita: no hay cabecera Bcc nueva
    expect(raw).not.toMatch(/\r\nBcc:/)
    expect(raw).toContain('Subject: =?UTF-8?B?' + Buffer.from('Ensayo sábado').toString('base64') + '?=')
    expect(Buffer.from(raw.split('\r\n\r\n')[1].replace(/\r\n/g, ''), 'base64').toString('utf8')).toBe('Línea 1\r\nLínea 2')
  })
})

describe('Gmail contra Google simulado', () => {
  it('autoriza con PKCE, guarda el permiso cifrado y luego lee', async () => {
    const g = fakeGoogle()
    expect(g.gmail.connected()).toBe(false)
    expect(await g.gmail.authorize(10_000)).toBe('yo@gmail.com')
    expect(g.store['gmail.refresh']).toBe('RT1')
    const r = await g.gmail.list()
    expect(r.mails.map((m) => [m.from, m.subject])).toEqual([
      ['Juan Pérez', 'Ensayo del sábado'],
      ['Banco', 'Su extracto']
    ])
    expect(await g.gmail.read('m1')).toBe('Hola, ¿a qué hora es el ensayo?')
  })
  it('renueva el permiso solo y avisa si Google lo quitó', async () => {
    const g = fakeGoogle()
    g.store['gmail.refresh'] = 'RT1'
    await g.gmail.list()
    await g.gmail.list()
    expect(g.refreshes()).toBe(1) // se reutiliza mientras vale
    const h = fakeGoogle()
    h.store['gmail.refresh'] = 'CADUCADO'
    await expect(h.gmail.list()).rejects.toThrow('Google ha quitado el permiso')
    expect(h.store['gmail.refresh']).toBeUndefined()
  })
  it('encuentra la dirección de «Juan» en los correos', async () => {
    const g = fakeGoogle()
    g.store['gmail.refresh'] = 'RT1'
    expect(await g.gmail.resolveTo('juan')).toEqual({ name: 'Juan Pérez', addr: 'juan.perez@gmail.com' })
    expect(await g.gmail.resolveTo('Lucía')).toBeNull()
    expect(await g.gmail.resolveTo('Ana@Correo.es')).toEqual({ name: 'ana@correo.es', addr: 'ana@correo.es' })
  })

  it('S.I.O.N.: lista los sin leer, y enviar pide DOS «sí» antes de enviar', async () => {
    const g = fakeGoogle()
    g.store['gmail.refresh'] = 'RT1'
    const cmds = makeCommands({ notes: {} as never, log: () => null, approved: () => [], remember: () => {}, ownPids: () => [], mail: { gmail: g.gmail, summarize: async () => null } })
    const u = await cmds.run({ kind: 'mail', op: 'unread' })
    expect(u).toMatchObject({ ok: true, say: 'Tiene 2 correos sin leer: de Juan Pérez, «Ensayo del sábado»; de Banco, «Su extracto».' })
    const r1 = await cmds.run({ kind: 'mail', op: 'send', to: 'juan', subject: 'Ensayo', text: 'Es a las 7.' })
    expect('confirm' in r1 && r1.confirm.question).toBe('Voy a enviar un correo a Juan Pérez (juan.perez@gmail.com). Asunto: «Ensayo». Texto: «Es a las 7.». ¿Lo envío?')
    expect('confirm' in r1 && r1.confirm.once).toBe(true)
    const r2 = await cmds.answer(('confirm' in r1 && r1.confirm.id) as string, true, true)
    expect('confirm' in r2 && r2.confirm.question).toMatch(/^Segunda confirmación/)
    expect(g.sent).toHaveLength(0)
    const r3 = await cmds.answer(('confirm' in r2 && r2.confirm.id) as string, true, false)
    expect(r3).toMatchObject({ ok: true, say: 'Correo enviado a Juan Pérez (juan.perez@gmail.com).' })
    expect(g.sent).toHaveLength(1)
    expect(g.sent[0]).toContain('To: juan.perez@gmail.com')
  })
  it('sin configurar: lo explica y no hace nada', async () => {
    const g = fakeGoogle()
    delete g.store['gmail.client']
    const cmds = makeCommands({ notes: {} as never, log: () => null, approved: () => [], remember: () => {}, ownPids: () => [], mail: { gmail: g.gmail, summarize: async () => null } })
    const r = await cmds.run({ kind: 'mail', op: 'unread' })
    expect(r).toMatchObject({ ok: false })
    expect('say' in r && r.say).toContain('Tutoriales')
    expect(g.calls).toHaveLength(0)
  })
})
