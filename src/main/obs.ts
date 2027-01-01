/**
 * OBS por su servidor WebSocket (obs-websocket 5, viene dentro de OBS 28 o posterior). Solo 127.0.0.1: nunca otro ordenador.
 *
 * - Se conecta SOLO cuando se le pide algo de OBS y cierra la conexión tras 2 minutos sin órdenes: apagado = 0 recursos.
 * - La contraseña de OBS se guarda cifrada (SecretStore, nombre «obs») y nunca se dice ni se escribe en el chat.
 * - Mismo método que GOD'S FAM (src/main/obs/link.ts de su repositorio): el WebSocket que ya trae Node, sin paquetes.
 */
import { createHash, randomUUID } from 'node:crypto'
import { normName as norm, pickName } from '@shared/names'
export { pickName }

export const OBS_HOST = '127.0.0.1'
export const OBS_DEFAULT_PORT = 4455

export type ObsOp = 'scene' | 'scenes' | 'status' | 'record' | 'stream' | 'mute' | 'vcam'
/** Orden para OBS. name = escena o audio; on = encender/apagar (sin on, en silenciar = alternar). */
export interface ObsCmd {
  op: ObsOp
  name?: string
  on?: boolean
}

export type ObsProblem = 'off' | 'notRunning' | 'needPassword' | 'badPassword' | 'error'
export const OBS_PROBLEM: Record<ObsProblem, string> = {
  off: 'La conexión con OBS está apagada. Actívela en Ajustes → OBS.',
  notRunning: 'No consigo hablar con OBS. ¿Está abierto? Y en OBS: Herramientas → Ajustes del servidor WebSocket → «Habilitar servidor WebSocket».',
  needPassword: 'OBS pide contraseña. Escríbala en Ajustes → OBS (la de Herramientas → Ajustes del servidor WebSocket → Mostrar información de conexión).',
  badPassword: 'La contraseña de OBS no es correcta. Cámbiela en Ajustes → OBS.',
  error: 'OBS no ha respondido bien.'
}
export class ObsError extends Error {
  constructor(public problem: ObsProblem, message = OBS_PROBLEM[problem]) {
    super(message)
  }
}

/** Autenticación de obs-websocket 5: base64(sha256(base64(sha256(contraseña + sal)) + reto)). */
export function obsAuth(password: string, salt: string, challenge: string): string {
  const secret = createHash('sha256').update(password + salt).digest('base64')
  return createHash('sha256').update(secret + challenge).digest('base64')
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`)

interface Pending {
  resolve(d: Record<string, unknown>): void
  reject(e: Error): void
  timer: ReturnType<typeof setTimeout>
}

export interface ObsDeps {
  config(): { enabled: boolean; port: number }
  password(): string | null
  /** pruebas: cierre por inactividad más rápido */
  idleMs?: number
  /** Fase D: los eventos de OBS (escena, emisión, grabación, salir) mientras se vigila */
  onEvent?(type: string, data: Record<string, unknown>): void
}

/** General (1) + Escenas (4) + Salidas (64): pocos eventos, solo los que importan. */
const WATCH_EVENTS = 1 | 4 | 64

export class Obs {
  private ws: WebSocket | null = null
  private ready: Promise<void> | null = null
  private pending = new Map<string, Pending>()
  private idle: ReturnType<typeof setTimeout> | null = null

  constructor(private d: ObsDeps) {}

  get connected(): boolean {
    return !!this.ws && this.ready !== null
  }

  /** Cierra la conexión (al cambiar los ajustes, al salir o tras un rato sin usarla). */
  close(): void {
    if (this.idle) clearTimeout(this.idle)
    this.idle = null
    const ws = this.ws
    this.ws = null
    this.ready = null
    if (ws) {
      ws.onopen = ws.onclose = ws.onerror = ws.onmessage = null
      try {
        ws.close()
      } catch {
        /* ya cerrado */
      }
    }
    for (const p of this.pending.values()) {
      clearTimeout(p.timer)
      p.reject(new ObsError('notRunning'))
    }
    this.pending.clear()
  }

  private touch(): void {
    if (this.idle) clearTimeout(this.idle)
    if (this.watching) return // vigilando: la conexión sigue abierta mientras OBS lo esté
    this.idle = setTimeout(() => this.close(), this.d.idleMs ?? 120_000)
  }

  private watching = false
  /**
   * Fase D: escuchar a OBS mientras su ventana está abierta. Devuelve si ha conectado
   * (false = sin WebSocket o sin contraseña: lo que pase en OBS queda «sin comprobar»).
   */
  async watch(on: boolean): Promise<boolean> {
    this.watching = on
    if (!on) {
      this.touch()
      return false
    }
    try {
      await this.connect()
      if (this.idle) clearTimeout(this.idle)
      return true
    } catch {
      return false
    }
  }

  private connect(): Promise<void> {
    if (this.ready) return this.ready
    const cfg = this.d.config()
    if (!cfg.enabled) return Promise.reject(new ObsError('off'))
    this.ready = new Promise<void>((resolve, reject) => {
      let done = false
      const fail = (e: ObsError) => {
        if (done) return
        done = true
        clearTimeout(timer)
        this.close()
        reject(e)
      }
      const timer = setTimeout(() => fail(new ObsError('notRunning')), 4000)
      let ws: WebSocket
      try {
        ws = new WebSocket(`ws://${OBS_HOST}:${cfg.port}`, 'obswebsocket.json')
      } catch {
        return fail(new ObsError('notRunning'))
      }
      this.ws = ws
      ws.onerror = () => fail(new ObsError('notRunning'))
      ws.onclose = (ev) => {
        // 4009 = contraseña incorrecta, 4008/4007 = falta o no se identificó
        if (!done) return fail(new ObsError(ev.code === 4009 ? 'badPassword' : ev.code === 4008 || ev.code === 4007 ? 'needPassword' : 'notRunning'))
        this.close()
      }
      ws.onmessage = (ev) => {
        let m: { op: number; d: Record<string, unknown> }
        try {
          m = JSON.parse(String(ev.data))
        } catch {
          return
        }
        if (m.op === 0) {
          const auth = m.d.authentication as { challenge: string; salt: string } | undefined
          // sin vigilar: solo órdenes; vigilando (Fase D): los pocos eventos que importan
          const id: Record<string, unknown> = { rpcVersion: 1, eventSubscriptions: this.d.onEvent ? WATCH_EVENTS : 0 }
          if (auth) {
            const pass = this.d.password()
            if (!pass) return fail(new ObsError('needPassword'))
            id.authentication = obsAuth(pass, auth.salt, auth.challenge)
          }
          ws.send(JSON.stringify({ op: 1, d: id }))
        } else if (m.op === 2) {
          done = true
          clearTimeout(timer)
          resolve()
        } else if (m.op === 5) {
          try {
            this.d.onEvent?.(String(m.d.eventType ?? ''), (m.d.eventData as Record<string, unknown>) ?? {})
          } catch {
            /* un fallo al apuntar un evento no corta la conexión */
          }
        } else if (m.op === 7) {
          const p = this.pending.get(String(m.d.requestId ?? ''))
          if (!p) return
          this.pending.delete(String(m.d.requestId))
          clearTimeout(p.timer)
          const st = m.d.requestStatus as { result: boolean; comment?: string; code?: number } | undefined
          if (st?.result) p.resolve((m.d.responseData as Record<string, unknown>) ?? {})
          else p.reject(new ObsError('error', `OBS dice: ${st?.comment || 'error ' + (st?.code ?? '?')}`))
        }
      }
    })
    return this.ready
  }

  async request(type: string, data?: Record<string, unknown>): Promise<Record<string, unknown>> {
    await this.connect()
    this.touch()
    const ws = this.ws
    if (!ws) throw new ObsError('notRunning')
    const requestId = randomUUID()
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId)
        reject(new ObsError('error', 'OBS no responde.'))
      }, 5000)
      this.pending.set(requestId, { resolve, reject, timer })
      ws.send(JSON.stringify({ op: 6, d: { requestType: type, requestId, ...(data ? { requestData: data } : {}) } }))
    })
  }

  private async scenes(): Promise<{ names: string[]; current: string }> {
    const r = await this.request('GetSceneList')
    // OBS las da de abajo arriba; se dicen en el orden en que se ven
    const names = ((r.scenes as { sceneName: string }[]) ?? []).map((s) => s.sceneName).reverse()
    return { names, current: String(r.currentProgramSceneName ?? '') }
  }

  /** Probar la conexión desde Ajustes. */
  async test(): Promise<{ ok: boolean; say: string; scenes?: string[] }> {
    try {
      const v = await this.request('GetVersion')
      const s = await this.scenes()
      return { ok: true, say: `Conectado con OBS ${String(v.obsVersion ?? '')}: ${s.names.length} ${s.names.length === 1 ? 'escena' : 'escenas'}.`, scenes: s.names }
    } catch (e) {
      return { ok: false, say: e instanceof Error ? e.message : String(e) }
    }
  }

  /** Hace la orden y devuelve lo que se le dice al usuario. Los errores se devuelven explicados, nunca se lanzan. */
  async run(c: ObsCmd): Promise<{ ok: boolean; say: string }> {
    try {
      switch (c.op) {
        case 'scenes': {
          const s = await this.scenes()
          return { ok: true, say: s.names.length ? `En OBS hay ${s.names.length} escenas: ${list(s.names)}. Ahora está «${s.current}».` : 'OBS no tiene escenas.' }
        }
        case 'scene': {
          const s = await this.scenes()
          const name = pickName(c.name ?? '', s.names)
          if (!name) return { ok: false, say: `No encuentro la escena «${c.name ?? ''}» en OBS. Las que hay son: ${list(s.names)}.` }
          if (name === s.current) return { ok: true, say: `OBS ya está en la escena «${name}».` }
          await this.request('SetCurrentProgramScene', { sceneName: name })
          return { ok: true, say: `Escena «${name}» en OBS.` }
        }
        case 'status': {
          const [sc, st, rec] = await Promise.all([this.request('GetCurrentProgramScene'), this.request('GetStreamStatus'), this.request('GetRecordStatus')])
          const scene = String(sc.currentProgramSceneName ?? sc.sceneName ?? '')
          const tc = (x: unknown) => String(x ?? '').replace(/\.\d+$/, '')
          return {
            ok: true,
            say: `OBS está en la escena «${scene}». ${st.outputActive ? `Emitiendo en directo (${tc(st.outputTimecode)}).` : 'No está emitiendo.'} ${rec.outputActive ? `Grabando (${tc(rec.outputTimecode)}).` : 'No está grabando.'}`
          }
        }
        case 'record': {
          const rec = await this.request('GetRecordStatus')
          const on = c.on ?? !rec.outputActive
          if (on === !!rec.outputActive) return { ok: true, say: on ? 'OBS ya está grabando.' : 'OBS no está grabando.' }
          await this.request(on ? 'StartRecord' : 'StopRecord')
          return { ok: true, say: on ? 'Grabación empezada en OBS.' : 'Grabación parada. OBS la guarda en su carpeta de grabaciones.' }
        }
        case 'stream': {
          const st = await this.request('GetStreamStatus')
          const on = c.on ?? !st.outputActive
          if (on === !!st.outputActive) return { ok: true, say: on ? 'OBS ya está emitiendo en directo.' : 'OBS no está emitiendo.' }
          await this.request(on ? 'StartStream' : 'StopStream')
          return { ok: true, say: on ? 'Emisión en directo empezada en OBS.' : 'Emisión en directo parada.' }
        }
        case 'vcam': {
          const v = await this.request('GetVirtualCamStatus')
          const on = c.on ?? !v.outputActive
          if (on === !!v.outputActive) return { ok: true, say: on ? 'La cámara virtual de OBS ya está encendida.' : 'La cámara virtual de OBS ya está apagada.' }
          await this.request(on ? 'StartVirtualCam' : 'StopVirtualCam')
          return { ok: true, say: on ? 'Cámara virtual de OBS encendida.' : 'Cámara virtual de OBS apagada.' }
        }
        case 'mute': {
          const input = await this.audioInput(c.name)
          if (!input.name) return { ok: false, say: input.say }
          if (c.on === undefined) {
            const r = await this.request('ToggleInputMute', { inputName: input.name })
            return { ok: true, say: r.inputMuted ? `«${input.name}» silenciado en OBS.` : `«${input.name}» vuelve a sonar en OBS.` }
          }
          await this.request('SetInputMute', { inputName: input.name, inputMuted: c.on })
          return { ok: true, say: c.on ? `«${input.name}» silenciado en OBS.` : `«${input.name}» vuelve a sonar en OBS.` }
        }
      }
    } catch (e) {
      return { ok: false, say: e instanceof ObsError ? e.message : `OBS: ${e instanceof Error ? e.message : String(e)}` }
    }
  }

  /** El audio que quiere decir: por nombre; «micro» = el micrófono de OBS; «escritorio/ordenador» = el audio del escritorio. */
  private async audioInput(name?: string): Promise<{ name: string; say: string }> {
    const q = norm(name ?? '')
    const special = await this.request('GetSpecialInputs')
    if (!q || /^(micro|microfono|mic)( principal)?$/.test(q)) {
      const mic = String(special.mic1 ?? '')
      if (mic) return { name: mic, say: '' }
    }
    if (/^(audio )?(escritorio|ordenador|pc|sistema)$/.test(q)) {
      const desk = String(special.desktop1 ?? '')
      if (desk) return { name: desk, say: '' }
    }
    const r = await this.request('GetInputList')
    const names = ((r.inputs as { inputName: string }[]) ?? []).map((i) => i.inputName)
    const found = pickName(name ?? '', names)
    return found ? { name: found, say: '' } : { name: '', say: `No encuentro «${name ?? 'el micrófono'}» en OBS. Lo que hay: ${list(names.slice(0, 12))}.` }
  }
}
