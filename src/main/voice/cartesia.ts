/**
 * Voz de Cartesia (api.cartesia.ai, modelo Sonic, voz «Octavio» por defecto). Va DESPUÉS de Inworld: se usa cuando
 * las claves de Inworld se quedan sin saldo; sin ninguna, habla Álvaro. Ver ring.ts (varias claves).
 */
import { cartesiaSpeech } from '@shared/voice'
import { outOfCredit, readError, VoiceRing, VOICE_SLOTS, type Attempt } from './ring'

export const CARTESIA_SLOTS = VOICE_SLOTS
export const CARTESIA_URL = 'https://api.cartesia.ai/tts/bytes'
export const CARTESIA_VERSION = '2026-08-14'

export class Cartesia extends VoiceRing {
  readonly name = 'Cartesia'

  protected async attempt(key: string, text: string, voice: string): Promise<Attempt> {
    const res = await this.http(CARTESIA_URL, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Cartesia-Version': CARTESIA_VERSION, 'Content-Type': 'application/json' },
      body: JSON.stringify(cartesiaSpeech(text, voice, this.d.rate())),
      signal: AbortSignal.timeout(20_000)
    })
    if (res.ok) return { kind: 'ok', mp3: Buffer.from(await res.arrayBuffer()) }
    const { code, msg } = await readError(res)
    if (outOfCredit(res.status, code, msg)) return { kind: 'spent' }
    if (res.status === 401 || res.status === 403) return { kind: 'bad' }
    if (res.status === 429) return { kind: 'busy' }
    if (res.status === 404 || /voice/i.test(msg)) return { kind: 'fail', error: 'Cartesia no encuentra esa voz: revise el ID de la voz.' }
    return { kind: 'fail', error: `Cartesia ha fallado (${res.status}${msg ? ': ' + msg.slice(0, 120) : ''}).` }
  }
}
