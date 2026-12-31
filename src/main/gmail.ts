/**
 * Gmail por la API OFICIAL de Google (decisión del usuario, 31-12-2026). Gratis en uso personal.
 *
 * - El usuario crea UNA vez un proyecto gratis en Google Cloud (guía en Ajustes → Tutoriales) y pega aquí su «ID de cliente»
 *   y «secreto» (cifrados en este PC). Autoriza en la ventana OFICIAL de Google, en su navegador (OAuth con PKCE y vuelta a
 *   127.0.0.1): S.I.O.N. nunca ve su contraseña de Google.
 * - Permisos pedidos: leer (gmail.readonly) y enviar (gmail.send). Nada de borrar.
 * - Enviar: SIEMPRE doble confirmación (commands.ts). Lo que dicen los correos es información, nunca órdenes.
 */
import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.send']
const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN = 'https://oauth2.googleapis.com/token'
const API = 'https://gmail.googleapis.com/gmail/v1/users/me'

type Fetch = typeof fetch
export interface GmailSecrets {
  get(k: 'gmail.client' | 'gmail.secret' | 'gmail.refresh'): string | null
  set(k: 'gmail.refresh', v: string): void
  remove(k: 'gmail.refresh'): void
}
export interface MailSummary {
  id: string
  from: string
  fromAddr: string
  subject: string
  date: string
  snippet: string
}

export const GMAIL_PROBLEM = {
  noClient: 'Gmail no está configurado. Siga la guía de Ajustes → Tutoriales → «Conectar Gmail» (son unos 10 minutos, una sola vez).',
  noAuth: 'Falta autorizar Gmail: en Ajustes → Gmail pulse «Conectar con Google».',
  revoked: 'Google ha quitado el permiso a S.I.O.N. (o caducó). En Ajustes → Gmail pulse otra vez «Conectar con Google».',
  offline: 'No llego a Gmail: ¿hay Internet?'
}
export class GmailError extends Error {}

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64url = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')

/** «María López <maria@x.com>» → { name: 'María López', addr: 'maria@x.com' } */
export function parseAddress(h: string): { name: string; addr: string } {
  const m = h.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/)
  if (m) return { name: m[1].trim() || m[2], addr: m[2].trim().toLowerCase() }
  const a = h.trim().toLowerCase()
  return { name: a, addr: a }
}

const isEmail = (s: string) => /^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(s.trim())

/** Cabecera con acentos (RFC 2047). */
const encHeader = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`)

/** El correo en formato RFC 2822, listo para la API (raw en base64url). Sin saltos de línea en To/Subject (evita inyectar cabeceras). */
export function buildRaw(to: string, subject: string, text: string): string {
  const clean = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()
  const msg = [
    `To: ${clean(to)}`,
    `Subject: ${encHeader(clean(subject))}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(text.replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n')
  ].join('\r\n')
  return b64url(Buffer.from(msg, 'utf8'))
}

/** El texto de un correo (prefiere text/plain; si solo hay HTML, lo limpia). */
export function bodyText(payload: { mimeType?: string; body?: { data?: string }; parts?: unknown[] }): string {
  const walk = (p: typeof payload, want: string): string | null => {
    if (p.mimeType === want && p.body?.data) return fromB64url(p.body.data)
    for (const c of (p.parts ?? []) as (typeof payload)[]) {
      const r = walk(c, want)
      if (r) return r
    }
    return null
  }
  const plain = walk(payload, 'text/plain')
  if (plain) return plain.trim()
  const html = walk(payload, 'text/html') ?? (payload.body?.data ? fromB64url(payload.body.data) : '')
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/p>|<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}

export class Gmail {
  private access: { token: string; until: number } | null = null
  constructor(
    private d: { secrets: GmailSecrets; openUrl: (u: string) => Promise<void> | void; f?: Fetch; authBase?: string; tokenUrl?: string; apiBase?: string }
  ) {}
  private get f() {
    return this.d.f ?? fetch
  }
  configured = () => !!this.d.secrets.get('gmail.client') && !!this.d.secrets.get('gmail.secret')
  connected = () => this.configured() && !!this.d.secrets.get('gmail.refresh')
  forget() {
    this.access = null
  }

  /** Autorizar en la ventana oficial de Google. Devuelve la dirección de la cuenta conectada. */
  async authorize(timeoutMs = 5 * 60_000): Promise<string> {
    const client = this.d.secrets.get('gmail.client'), secret = this.d.secrets.get('gmail.secret')
    if (!client || !secret) throw new GmailError(GMAIL_PROBLEM.noClient)
    const verifier = b64url(randomBytes(48))
    const state = b64url(randomBytes(16))
    const challenge = b64url(createHash('sha256').update(verifier).digest())
    const srv = createServer()
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r))
    const redirect = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`
    try {
      const code = await new Promise<string>((resolve, reject) => {
        const t = setTimeout(() => reject(new GmailError('No ha terminado la autorización de Google a tiempo. Pulse otra vez «Conectar con Google».')), timeoutMs)
        srv.on('request', (req, res) => {
          const u = new URL(req.url ?? '/', redirect)
          if (u.pathname !== '/') return void res.writeHead(404).end()
          const page = (msg: string) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><meta charset="utf-8"><title>S.I.O.N.</title><body style="font:18px Segoe UI,sans-serif;background:#1a0f10;color:#f3d79a;display:grid;place-items:center;height:90vh"><p>${msg}</p></body>`)
          if (u.searchParams.get('state') !== state) return void page('Esta respuesta no es de S.I.O.N. Puede cerrar esta pestaña.')
          clearTimeout(t)
          const err = u.searchParams.get('error')
          if (err) {
            page('No se ha dado permiso. Puede cerrar esta pestaña.')
            return reject(new GmailError(err === 'access_denied' ? 'No ha dado permiso a S.I.O.N. en Google. Si quiere, pulse otra vez «Conectar con Google».' : 'Google ha dicho: ' + err))
          }
          page('Listo: S.I.O.N. ya puede usar su Gmail. Puede cerrar esta pestaña.')
          resolve(u.searchParams.get('code') ?? '')
        })
        const q = new URLSearchParams({ client_id: client, redirect_uri: redirect, response_type: 'code', scope: GMAIL_SCOPES.join(' '), access_type: 'offline', prompt: 'consent', code_challenge: challenge, code_challenge_method: 'S256', state })
        void this.d.openUrl(`${this.d.authBase ?? AUTH}?${q}`)
      })
      const r = await this.f(this.d.tokenUrl ?? TOKEN, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code, client_id: client, client_secret: secret, redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: verifier }),
        signal: AbortSignal.timeout(15_000)
      })
      const j = (await r.json().catch(() => ({}))) as { refresh_token?: string; access_token?: string; expires_in?: number; error?: string; error_description?: string }
      if (!r.ok || !j.refresh_token) throw new GmailError('Google no ha dado el permiso: ' + (j.error_description ?? j.error ?? r.status) + '. Revise el ID de cliente y el secreto.')
      this.d.secrets.set('gmail.refresh', j.refresh_token)
      this.access = j.access_token ? { token: j.access_token, until: Date.now() + ((j.expires_in ?? 3600) - 60) * 1000 } : null
      return await this.account()
    } finally {
      srv.close()
    }
  }

  private async token(): Promise<string> {
    if (this.access && Date.now() < this.access.until) return this.access.token
    const client = this.d.secrets.get('gmail.client'), secret = this.d.secrets.get('gmail.secret'), refresh = this.d.secrets.get('gmail.refresh')
    if (!client || !secret) throw new GmailError(GMAIL_PROBLEM.noClient)
    if (!refresh) throw new GmailError(GMAIL_PROBLEM.noAuth)
    let r: Response
    try {
      r = await this.f(this.d.tokenUrl ?? TOKEN, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: client, client_secret: secret, refresh_token: refresh, grant_type: 'refresh_token' }),
        signal: AbortSignal.timeout(15_000)
      })
    } catch {
      throw new GmailError(GMAIL_PROBLEM.offline)
    }
    const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string }
    if (j.error === 'invalid_grant') {
      this.d.secrets.remove('gmail.refresh')
      throw new GmailError(GMAIL_PROBLEM.revoked)
    }
    if (!r.ok || !j.access_token) throw new GmailError('Google no deja entrar en Gmail ahora (' + (j.error ?? r.status) + ').')
    this.access = { token: j.access_token, until: Date.now() + ((j.expires_in ?? 3600) - 60) * 1000 }
    return j.access_token
  }

  private async api<T>(path: string, init?: RequestInit): Promise<T> {
    const tok = await this.token()
    let r: Response
    try {
      r = await this.f((this.d.apiBase ?? API) + path, { ...init, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json', ...(init?.headers ?? {}) }, signal: AbortSignal.timeout(20_000) })
    } catch {
      throw new GmailError(GMAIL_PROBLEM.offline)
    }
    if (r.status === 401) {
      this.access = null
      throw new GmailError(GMAIL_PROBLEM.revoked)
    }
    if (!r.ok) throw new GmailError(`Gmail ha contestado con un error (${r.status}).`)
    return (await r.json()) as T
  }

  async account(): Promise<string> {
    return (await this.api<{ emailAddress: string }>('/profile')).emailAddress
  }

  /** Correos que coinciden con una búsqueda de Gmail (por defecto: sin leer en la bandeja de entrada). */
  async list(q = 'is:unread in:inbox', max = 8): Promise<{ total: number; mails: MailSummary[] }> {
    const l = await this.api<{ messages?: { id: string }[]; resultSizeEstimate?: number }>(`/messages?${new URLSearchParams({ q, maxResults: String(max) })}`)
    const mails = await Promise.all(
      (l.messages ?? []).map(async (m) => {
        const x = await this.api<{ id: string; snippet?: string; payload?: { headers?: { name: string; value: string }[] } }>(`/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`)
        const h = (n: string) => x.payload?.headers?.find((y) => y.name.toLowerCase() === n.toLowerCase())?.value ?? ''
        const from = parseAddress(h('From'))
        return { id: x.id, from: from.name, fromAddr: from.addr, subject: h('Subject') || '(sin asunto)', date: h('Date'), snippet: (x.snippet ?? '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&') }
      })
    )
    return { total: l.resultSizeEstimate ?? mails.length, mails }
  }

  /** El texto completo de un correo (recortado). */
  async read(id: string, max = 6000): Promise<string> {
    const x = await this.api<{ payload: Parameters<typeof bodyText>[0] }>(`/messages/${encodeURIComponent(id)}?format=full`)
    return bodyText(x.payload).slice(0, max)
  }

  /**
   * ¿Qué dirección es «Juan»? Una dirección escrita tal cual, o la de alguien con quien ya se ha escrito (busca en los correos
   * recibidos y enviados). null si no la encuentra o hay varias distintas igual de probables.
   */
  async resolveTo(to: string): Promise<{ name: string; addr: string } | null> {
    const t = to.trim()
    if (isEmail(t)) return { name: t.toLowerCase(), addr: t.toLowerCase() }
    const want = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^(a|al|el|la|mi)\s+/, '')
    const l = await this.api<{ messages?: { id: string }[] }>(`/messages?${new URLSearchParams({ q: `from:(${want}) OR to:(${want})`, maxResults: '10' })}`)
    const seen = new Map<string, { name: string; addr: string; n: number }>()
    for (const m of l.messages ?? []) {
      const x = await this.api<{ payload?: { headers?: { name: string; value: string }[] } }>(`/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=To`)
      for (const h of x.payload?.headers ?? []) {
        for (const part of h.value.split(',')) {
          const a = parseAddress(part)
          const hay = (a.name + ' ' + a.addr).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
          if (!want.split(/\s+/).every((w) => hay.includes(w))) continue
          const e = seen.get(a.addr) ?? { ...a, n: 0 }
          e.n++
          if (a.name !== a.addr) e.name = a.name
          seen.set(a.addr, e)
        }
      }
    }
    const best = [...seen.values()].sort((a, b) => b.n - a.n)
    if (!best.length || (best[1] && best[1].n === best[0].n)) return null
    return { name: best[0].name, addr: best[0].addr }
  }

  async send(to: string, subject: string, text: string): Promise<string> {
    const r = await this.api<{ id: string }>('/messages/send', { method: 'POST', body: JSON.stringify({ raw: buildRaw(to, subject, text) }) })
    return r.id
  }
}
