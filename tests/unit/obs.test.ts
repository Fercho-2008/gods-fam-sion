/**
 * OBS: se prueba contra un OBS SIMULADO que habla el mismo protocolo que obs-websocket 5 (saludo, reto de la contraseña,
 * peticiones y códigos de cierre). Servidor WebSocket mínimo con node:http, sin paquetes.
 */
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { Socket } from 'node:net'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { Obs, obsAuth, pickName } from '../../src/main/obs'
import { parseCommand } from '../../src/shared/commands'
import { decide } from '../../src/shared/guardian'

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

function frame(payload: Buffer, op = 1): Buffer {
  const len = payload.length
  const head = len < 126 ? Buffer.from([0x80 | op, len]) : Buffer.from([0x80 | op, 126, len >> 8, len & 255])
  return Buffer.concat([head, payload])
}
function readFrames(buf: Buffer): { op: number; data: Buffer }[] {
  const out: { op: number; data: Buffer }[] = []
  let i = 0
  while (i + 2 <= buf.length) {
    const op = buf[i] & 15
    let len = buf[i + 1] & 127
    let p = i + 2
    if (len === 126) {
      len = buf.readUInt16BE(p)
      p += 2
    }
    const mask = buf.subarray(p, p + 4)
    p += 4
    const data = Buffer.from(buf.subarray(p, p + len)).map((b, k) => b ^ mask[k % 4])
    out.push({ op, data: Buffer.from(data) })
    i = p + len
  }
  return out
}

interface FakeState {
  scenes: string[]
  current: string
  recording: boolean
  streaming: boolean
  vcam: boolean
  muted: Record<string, boolean>
  requests: string[]
}

/** OBS simulado. password = null → no pide contraseña. */
function fakeObs(password: string | null, state: FakeState): Promise<{ port: number; server: Server; sockets: Set<Socket> }> {
  const sockets = new Set<Socket>()
  const server = createServer()
  server.on('upgrade', (req, sock: Socket) => {
    sockets.add(sock)
    const accept = createHash('sha1').update(String(req.headers['sec-websocket-key']) + GUID).digest('base64')
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\nSec-WebSocket-Protocol: obswebsocket.json\r\n\r\n`)
    const send = (o: unknown) => sock.write(frame(Buffer.from(JSON.stringify(o))))
    const closeWith = (code: number) => {
      const b = Buffer.alloc(2)
      b.writeUInt16BE(code)
      sock.write(frame(b, 8))
      sock.end()
    }
    const salt = 'sal123'
    const challenge = 'reto456'
    send({ op: 0, d: { obsWebSocketVersion: '5.5.0', rpcVersion: 1, ...(password ? { authentication: { salt, challenge } } : {}) } })
    sock.on('data', (buf: Buffer) => {
      for (const f of readFrames(buf)) {
        if (f.op === 8) return void sock.end()
        if (f.op !== 1) continue
        const m = JSON.parse(f.data.toString()) as { op: number; d: Record<string, unknown> }
        if (m.op === 1) {
          if (password && m.d.authentication !== obsAuth(password, salt, challenge)) return closeWith(4009)
          send({ op: 2, d: { negotiatedRpcVersion: 1 } })
        } else if (m.op === 6) {
          const t = String(m.d.requestType)
          const rd = (m.d.requestData ?? {}) as Record<string, unknown>
          state.requests.push(t)
          let res: Record<string, unknown> = {}
          let ok = true
          switch (t) {
            case 'GetVersion': res = { obsVersion: '31.0.0' }; break
            case 'GetSceneList': res = { currentProgramSceneName: state.current, scenes: [...state.scenes].reverse().map((sceneName) => ({ sceneName })) }; break
            case 'SetCurrentProgramScene': ok = state.scenes.includes(String(rd.sceneName)); if (ok) state.current = String(rd.sceneName); break
            case 'GetCurrentProgramScene': res = { currentProgramSceneName: state.current }; break
            case 'GetRecordStatus': res = { outputActive: state.recording, outputTimecode: '00:12:03.120' }; break
            case 'StartRecord': state.recording = true; break
            case 'StopRecord': state.recording = false; break
            case 'GetStreamStatus': res = { outputActive: state.streaming, outputTimecode: '01:00:00.000' }; break
            case 'StartStream': state.streaming = true; break
            case 'StopStream': state.streaming = false; break
            case 'GetVirtualCamStatus': res = { outputActive: state.vcam }; break
            case 'StartVirtualCam': state.vcam = true; break
            case 'StopVirtualCam': state.vcam = false; break
            case 'GetSpecialInputs': res = { mic1: 'Mic/Aux', desktop1: 'Audio del escritorio' }; break
            case 'GetInputList': res = { inputs: Object.keys(state.muted).map((inputName) => ({ inputName })) }; break
            case 'SetInputMute': state.muted[String(rd.inputName)] = !!rd.inputMuted; break
            case 'ToggleInputMute': state.muted[String(rd.inputName)] = !state.muted[String(rd.inputName)]; res = { inputMuted: state.muted[String(rd.inputName)] }; break
            default: ok = false
          }
          send({ op: 7, d: { requestType: t, requestId: m.d.requestId, requestStatus: ok ? { result: true, code: 100 } : { result: false, code: 600, comment: 'No existe' }, responseData: res } })
        }
      }
    })
    sock.on('close', () => sockets.delete(sock))
  })
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ port: (server.address() as AddressInfo).port, server, sockets })))
}

const newState = (): FakeState => ({ scenes: ['Bienvenida', 'Alabanza', 'Predicación', 'Predicación cámara 2', 'Final'], current: 'Bienvenida', recording: false, streaming: false, vcam: false, muted: { 'Mic/Aux': false, 'Audio del escritorio': false, 'Micro púlpito': false }, requests: [] })

let cleanup: (() => void)[] = []
afterEach(() => {
  for (const c of cleanup) c()
  cleanup = []
})
async function setup(password: string | null, stored: string | null, enabled = true) {
  const st = newState()
  const f = await fakeObs(password, st)
  const obs = new Obs({ config: () => ({ enabled, port: f.port }), password: () => stored, idleMs: 300 })
  cleanup.push(() => {
    obs.close()
    for (const s of f.sockets) s.destroy()
    f.server.close()
  })
  return { obs, st, f }
}

describe('OBS simulado', () => {
  it('conecta con contraseña y dice las escenas', async () => {
    const { obs } = await setup('secreta', 'secreta')
    const r = await obs.test()
    expect(r).toMatchObject({ ok: true, scenes: ['Bienvenida', 'Alabanza', 'Predicación', 'Predicación cámara 2', 'Final'] })
    expect(r.say).toMatch(/OBS 31\.0\.0: 5 escenas/)
  })
  it('contraseña mal, sin contraseña, desactivado y OBS cerrado: lo explica', async () => {
    expect((await (await setup('secreta', 'otra')).obs.test()).say).toMatch(/no es correcta/)
    expect((await (await setup('secreta', null)).obs.test()).say).toMatch(/pide contraseña/)
    expect((await (await setup(null, null, false)).obs.test()).say).toMatch(/apagada/)
    const closed = new Obs({ config: () => ({ enabled: true, port: 1 }), password: () => null })
    expect((await closed.test()).say).toMatch(/¿Está abierto\?/)
  })
  it('cambia de escena aunque se diga sin tildes o a medias', async () => {
    const { obs, st } = await setup(null, null)
    expect(await obs.run({ op: 'scene', name: 'predicacion' })).toEqual({ ok: true, say: 'Escena «Predicación» en OBS.' })
    expect(st.current).toBe('Predicación')
    expect((await obs.run({ op: 'scene', name: 'la alabanza' })).ok).toBe(true)
    expect(st.current).toBe('Alabanza')
    expect((await obs.run({ op: 'scene', name: 'camara 2' })).say).toMatch(/Predicación cámara 2/)
    const no = await obs.run({ op: 'scene', name: 'ofrenda' })
    expect(no.ok).toBe(false)
    expect(no.say).toMatch(/No encuentro la escena «ofrenda».*Bienvenida, Alabanza/)
  })
  it('graba, emite, cámara virtual y estado, sin repetir lo que ya está', async () => {
    const { obs, st } = await setup(null, null)
    expect((await obs.run({ op: 'record', on: true })).say).toBe('Grabación empezada en OBS.')
    expect(st.recording).toBe(true)
    expect((await obs.run({ op: 'record', on: true })).say).toBe('OBS ya está grabando.')
    expect((await obs.run({ op: 'stream', on: true })).ok).toBe(true)
    expect(st.streaming).toBe(true)
    expect((await obs.run({ op: 'status' })).say).toBe('OBS está en la escena «Bienvenida». Emitiendo en directo (01:00:00). Grabando (00:12:03).')
    await obs.run({ op: 'vcam', on: true })
    expect(st.vcam).toBe(true)
    await obs.run({ op: 'record', on: false })
    expect(st.recording).toBe(false)
  })
  it('silencia el micro, el escritorio o un audio por su nombre', async () => {
    const { obs, st } = await setup(null, null)
    expect((await obs.run({ op: 'mute', name: 'micro', on: true })).say).toBe('«Mic/Aux» silenciado en OBS.')
    expect(st.muted['Mic/Aux']).toBe(true)
    await obs.run({ op: 'mute', name: 'escritorio', on: true })
    expect(st.muted['Audio del escritorio']).toBe(true)
    await obs.run({ op: 'mute', name: 'micro del pulpito', on: true })
    expect(st.muted['Micro púlpito']).toBe(true)
    expect((await obs.run({ op: 'mute', name: 'micro', on: false })).say).toMatch(/vuelve a sonar/)
  })
  it('cierra la conexión sola al rato sin órdenes (en reposo no gasta)', async () => {
    const { obs } = await setup(null, null)
    await obs.run({ op: 'scenes' })
    expect(obs.connected).toBe(true)
    await new Promise((r) => setTimeout(r, 450))
    expect(obs.connected).toBe(false)
    expect((await obs.run({ op: 'scenes' })).ok).toBe(true) // y vuelve a conectar sola
  })
})

describe('OBS: nombres, órdenes y permisos', () => {
  it('elige la escena que se parece', () => {
    const s = ['Bienvenida', 'Predicación', 'Predicación cámara 2']
    expect(pickName('predicacion', s)).toBe('Predicación')
    expect(pickName('bienvenida', s)).toBe('Bienvenida')
    expect(pickName('xyz', s)).toBeNull()
  })
  it('órdenes sin IA', () => {
    expect(parseCommand('cambia a la escena Predicación')).toEqual({ kind: 'obs', op: 'scene', name: 'predicacion' })
    expect(parseCommand('pon la escena de alabanza en OBS')).toEqual({ kind: 'obs', op: 'scene', name: 'alabanza' })
    expect(parseCommand('¿qué escenas hay?')).toEqual({ kind: 'obs', op: 'scenes' })
    expect(parseCommand('empieza a grabar')).toEqual({ kind: 'obs', op: 'record', on: true })
    expect(parseCommand('para la grabación')).toEqual({ kind: 'obs', op: 'record', on: false })
    expect(parseCommand('inicia la transmisión')).toEqual({ kind: 'obs', op: 'stream', on: true })
    expect(parseCommand('silencia el micro de OBS')).toEqual({ kind: 'obs', op: 'mute', name: 'micro', on: true })
    expect(parseCommand('enciende la cámara virtual')).toEqual({ kind: 'obs', op: 'vcam', on: true })
    // lo que no es de OBS sigue igual
    expect(parseCommand('silencia el sonido')?.kind).not.toBe('obs')
    expect(parseCommand('qué hay en directo')?.kind).not.toBe('obs')
  })
  it('emitir en directo siempre se pregunta; lo demás, libre', () => {
    const ctx = { approved: new Set<string>() }
    expect(decide({ action: 'obs.stream' }, ctx).kind).toBe('confirm')
    expect(decide({ action: 'obs.control' }, ctx).kind).toBe('allow')
  })
})
