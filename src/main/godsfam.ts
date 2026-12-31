/**
 * Puente con GOD'S FAM en ESTE ordenador, por su propio control remoto (el del móvil, «Sunday»).
 *
 * - Puerto y PIN se leen solos de los datos de GOD'S FAM (%APPDATA%\GodsFam\data\godsfam.db, solo lectura):
 *   así funciona en cualquier PC donde estén instalados los dos, sin escribir nada.
 * - La conexión va cifrada y se fija al certificado propio de GOD'S FAM: si el que presenta no es EXACTAMENTE el de su
 *   carpeta, se corta (Node no acepta como raíz un certificado autofirmado sin «CA», por eso se compara la huella).
 * - Órdenes: las de la lista cerrada del móvil (siguiente, negro, logo…) y, si GOD'S FAM ya la tiene, la «orden
 *   escrita» (/api/ask) que hace su asistente con su propio motor: versículos, canciones, servicio, fondos, alertas, OBS…
 * Nunca escribe en los datos de GOD'S FAM ni enciende nada en él.
 */
import { randomUUID, X509Certificate } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { request as httpsRequest } from 'node:https'
import { request as httpRequest, type IncomingMessage } from 'node:http'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/** Órdenes del móvil que acepta GOD'S FAM (mismo formato que su SundayActionSchema). */
export type GfAction =
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'goLive' }
  | { type: 'mode'; mode: 'black' | 'white' | 'logo' | 'clear' }
  | { type: 'prepareNext' }
  | { type: 'selectItem'; itemId: string }
  | { type: 'videoPlayPause' }
  | { type: 'timerPlayPause' }

/** Lo que GOD'S FAM cuenta de sí mismo (parte de su SundayState que usamos). */
export interface GfState {
  service: { name: string; items: { id: string; title: string; kind: string }[] } | null
  liveItemId: string | null
  previewItemId: string | null
  live: { title: string; slides: { label?: string; text: string }[]; index: number } | null
  preview: { title: string } | null
  mode: string
  projectionOpen: boolean
  assistant?: { name: string; status: string; text: string } | null
}

export interface GfConfig {
  port: number
  pin: string
  enabled: boolean
}

export type GfProblem = 'notInstalled' | 'remoteOff' | 'notRunning' | 'refused' | 'noAsk' | 'error'
export class GfError extends Error {
  constructor(public problem: GfProblem, message: string) {
    super(message)
  }
}

/** Frases claras para cada problema (lo que dice S.I.O.N.). */
export const GF_PROBLEM: Record<GfProblem, string> = {
  notInstalled: 'No encuentro GOD\'S FAM en este ordenador.',
  remoteOff: 'Para manejar GOD\'S FAM necesito que encienda su control remoto: botón «Sunday» de la barra, una sola vez.',
  notRunning: 'GOD\'S FAM no está abierto.',
  refused: 'GOD\'S FAM no me ha dejado entrar. Puede que haya cambiado el PIN o me haya quitado el permiso de proyectar.',
  noAsk: 'Esta versión de GOD\'S FAM solo me deja pasar diapositivas, poner negro, blanco o el logo y preparar el siguiente. Para versículos y canciones hace falta actualizar GOD\'S FAM.',
  error: 'No he podido hablar con GOD\'S FAM.'
}

const DEVICE = 'S.I.O.N.'

export class GodsFam {
  private cookie = ''
  /** false si GOD'S FAM respondió 404 a /api/ask (versión sin orden escrita). Se vuelve a probar al reiniciar. */
  private askKnown: boolean | null = null

  constructor(private dir = process.env.SION_GODSFAM_DIR || join(process.env.APPDATA ?? '', 'GodsFam')) {}

  installed(): boolean {
    return existsSync(join(this.dir, 'data', 'godsfam.db'))
  }

  /** Lee puerto, PIN y si el control remoto está encendido. null si GOD'S FAM no está instalado. */
  config(): GfConfig | null {
    const file = join(this.dir, 'data', 'godsfam.db')
    if (!existsSync(file)) return null
    let db: DatabaseSync | null = null
    try {
      db = new DatabaseSync(file, { readOnly: true })
      const row = db.prepare("SELECT value FROM settings WHERE key = 'app'").get() as { value?: string } | undefined
      const j = JSON.parse(row?.value ?? '{}') as { remote?: { enabled?: boolean; port?: number; pin?: string } }
      return { enabled: !!j.remote?.enabled, port: Number(j.remote?.port) || 8765, pin: String(j.remote?.pin ?? '') }
    } catch {
      return null
    } finally {
      db?.close()
    }
  }

  /** Huella SHA-256 del certificado de GOD'S FAM (null = sin certificado: su página va sin cifrar). */
  private cert(): string | null {
    const f = join(this.dir, 'remote', 'certificado.pem')
    try {
      return existsSync(f) ? new X509Certificate(readFileSync(f)).fingerprint256 : null
    } catch {
      return null
    }
  }

  /** Petición https fijada a la huella: si el certificado del otro lado no es el de GOD'S FAM, se corta antes de enviar nada. */
  private tls(fp: string, opts: Record<string, unknown>, onRes: (res: IncomingMessage) => void): ReturnType<typeof httpsRequest> {
    // agent: false = conexión nueva cada vez (sin reutilizar sesiones TLS): así siempre llega el certificado y se comprueba
    const req = httpsRequest({ ...opts, agent: false, rejectUnauthorized: false, servername: 'localhost' }, onRes)
    req.on('socket', (sock) => {
      sock.once('secureConnect', () => {
        const peer = (sock as import('node:tls').TLSSocket).getPeerCertificate()
        if (!peer?.fingerprint256 || peer.fingerprint256 !== fp) req.destroy(new Error('CERT_MISMATCH'))
      })
    })
    return req
  }

  private ready(): GfConfig {
    const c = this.config()
    if (!c) throw new GfError('notInstalled', GF_PROBLEM.notInstalled)
    if (!c.enabled || !/^\d{6}$/.test(c.pin)) throw new GfError('remoteOff', GF_PROBLEM.remoteOff)
    return c
  }

  /** Petición al control remoto de GOD'S FAM (solo a este ordenador). */
  private send(c: GfConfig, method: 'GET' | 'POST', path: string, body?: unknown, timeout = 5000): Promise<{ status: number; json: Record<string, unknown>; res: IncomingMessage }> {
    const ca = this.cert()
    const proto = ca ? 'https' : 'http'
    const host = `localhost:${c.port}`
    const data = body === undefined ? undefined : JSON.stringify(body)
    const headers: Record<string, string> = { Host: host }
    if (method === 'POST') headers.Origin = `${proto}://${host}`
    if (data) headers['Content-Type'] = 'application/json'
    if (this.cookie) headers.Cookie = this.cookie
    return new Promise((resolve, reject) => {
      const opts = { host: '127.0.0.1', port: c.port, method, path, headers, timeout }
      const onRes = (res: IncomingMessage): void => {
        const sc = res.headers['set-cookie']?.[0]
        if (sc) this.cookie = sc.split(';')[0]
        let text = ''
        res.setEncoding('utf8')
        res.on('data', (d: string) => (text += d))
        res.on('end', () => {
          let json: Record<string, unknown> = {}
          try {
            json = JSON.parse(text)
          } catch {
            /* sin cuerpo */
          }
          resolve({ status: res.statusCode ?? 0, json, res })
        })
      }
      const req = ca ? this.tls(ca, opts, onRes) : httpRequest(opts, onRes)
      req.on('timeout', () => req.destroy(new Error('timeout')))
      req.on('error', (e: NodeJS.ErrnoException) => reject(e.code === 'ECONNREFUSED' ? new GfError('notRunning', GF_PROBLEM.notRunning) : new GfError('error', GF_PROBLEM.error + ` (${e.code ?? e.message})`)))
      if (data) req.write(data)
      req.end()
    })
  }

  /** Petición con sesión: entra con el PIN la primera vez o si la sesión caducó. */
  private async authed(method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
    const c = this.ready()
    if (!this.cookie) await this.login(c)
    let r = await this.send(c, method, path, body)
    if (r.status === 401) {
      this.cookie = ''
      await this.login(c)
      r = await this.send(c, method, path, body)
    }
    if (r.status === 403) throw new GfError('refused', GF_PROBLEM.refused)
    return r
  }

  private async login(c: GfConfig): Promise<void> {
    const r = await this.send(c, 'POST', '/api/login', { pin: c.pin, name: DEVICE })
    if (r.status !== 200 || !this.cookie) {
      this.cookie = ''
      throw new GfError('refused', r.status === 429 ? 'GOD\'S FAM me ha bloqueado un momento por intentos fallidos.' : GF_PROBLEM.refused)
    }
  }

  /** Lo que se ve ahora en GOD'S FAM (servicio, en directo, preparado…). */
  async state(waitMs = 2500): Promise<GfState> {
    const c = this.ready()
    if (!this.cookie) await this.login(c)
    const got = await this.stream(c, waitMs, (s) => !!s)
    if (got === 'unauthorized') {
      this.cookie = ''
      await this.login(c)
      const again = await this.stream(c, waitMs, (s) => !!s)
      if (again && again !== 'unauthorized') return again
      throw new GfError('error', GF_PROBLEM.error)
    }
    if (!got) throw new GfError('error', 'GOD\'S FAM no me ha contado qué tiene en pantalla.')
    return got
  }

  /**
   * Escucha los eventos de GOD'S FAM hasta que un estado cumpla `until` (o pase el tiempo).
   * Devuelve el último estado que lo cumple, null si no llegó, o 'unauthorized'.
   */
  private stream(c: GfConfig, ms: number, until: (s: GfState) => boolean, onState?: (s: GfState) => void): Promise<GfState | null | 'unauthorized'> {
    const ca = this.cert()
    const host = `localhost:${c.port}`
    return new Promise((resolve) => {
      let done = false
      let buf = ''
      const finish = (v: GfState | null | 'unauthorized'): void => {
        if (done) return
        done = true
        clearTimeout(timer)
        req.destroy()
        resolve(v)
      }
      const opts = { host: '127.0.0.1', port: c.port, path: '/api/events', headers: { Host: host, Cookie: this.cookie } }
      const onRes = (res: IncomingMessage): void => {
        if (res.statusCode === 401) return finish('unauthorized')
        res.setEncoding('utf8')
        res.on('data', (d: string) => {
          buf += d
          let i
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const block = buf.slice(0, i)
            buf = buf.slice(i + 2)
            if (!/^event: state$/m.test(block)) continue
            try {
              const s = JSON.parse(/^data: (.+)$/m.exec(block)?.[1] ?? 'null') as GfState
              onState?.(s)
              if (s && until(s)) return finish(s)
            } catch {
              /* evento roto */
            }
          }
        })
      }
      const req = ca ? this.tls(ca, opts, onRes) : httpRequest(opts, onRes)
      req.on('error', () => finish(null))
      req.end()
      const timer = setTimeout(() => finish(null), ms)
    })
  }

  /** Orden de la lista del móvil. */
  async action(a: GfAction): Promise<void> {
    const r = await this.authed('POST', '/api/action', { id: randomUUID(), action: a })
    if (r.status === 503) throw new GfError('error', 'GOD\'S FAM no tiene nada en directo para eso.')
    if (r.status !== 200) throw new GfError('error', GF_PROBLEM.error)
  }

  /**
   * Orden escrita («proyecta Juan 3:16», «pon la canción Way Maker»): la hace GOD'S FAM con el motor de su asistente
   * (no hace falta tenerlo encendido) y contesta lo que haría. '' = no la ha entendido.
   * GfError('noAsk') si su versión aún no tiene esta puerta.
   */
  async ask(text: string): Promise<string> {
    const c = this.ready()
    if (this.askKnown === false) throw new GfError('noAsk', GF_PROBLEM.noAsk)
    if (!this.cookie) await this.login(c)
    const body = { id: randomUUID(), text }
    let r = await this.send(c, 'POST', '/api/ask', body, 25000)
    if (r.status === 401) {
      this.cookie = ''
      await this.login(c)
      r = await this.send(c, 'POST', '/api/ask', body, 25000)
    }
    if (r.status === 404) {
      this.askKnown = false
      throw new GfError('noAsk', GF_PROBLEM.noAsk)
    }
    if (r.status === 403) throw new GfError('refused', GF_PROBLEM.refused)
    if (r.status !== 200) throw new GfError('error', GF_PROBLEM.error)
    this.askKnown = true
    return typeof r.json.say === 'string' ? r.json.say : ''
  }
}
/**
 * Orden de GOD'S FAM que se puede hacer con la lista del móvil (también con versiones sin orden escrita).
 * null si hace falta el asistente de GOD'S FAM.
 */
export function basicAction(text: string): GfAction | null {
  const t = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[¡!¿?.,;:]/g, ' ').replace(/\s+/g, ' ').trim()
  if (/^(siguiente( diapositiva| estrofa| verso| versiculo)?|pasa (a la )?(siguiente|diapositiva)|adelante|la siguiente)$/.test(t)) return { type: 'next' }
  if (/^((diapositiva|estrofa|versiculo) anterior|anterior|atras|vuelve (a la )?anterior|la anterior)$/.test(t)) return { type: 'prev' }
  if (/^(pon (la pantalla en )?negro|pantalla (en )?negro|negro|quita el negro)$/.test(t)) return { type: 'mode', mode: 'black' }
  if (/^(pon (la pantalla en )?blanco|pantalla (en )?blanco|blanco|quita el blanco)$/.test(t)) return { type: 'mode', mode: 'white' }
  if (/^(pon el logo|logo|quita el logo|pantalla con el logo)$/.test(t)) return { type: 'mode', mode: 'logo' }
  if (/^(limpia(r)? la pantalla|limpiar|quita el texto|quita la letra)$/.test(t)) return { type: 'mode', mode: 'clear' }
  if (/^(envia(lo)? a directo|en directo|ponlo en directo|proyecta(lo)?( lo preparado)?)$/.test(t)) return { type: 'goLive' }
  if (/^(prepara (el )?siguiente( elemento)?|siguiente elemento|lo siguiente del servicio)$/.test(t)) return { type: 'prepareNext' }
  if (/^(pausa|reanuda|play) (el )?video( de gods fam)?$/.test(t)) return { type: 'videoPlayPause' }
  return null
}
