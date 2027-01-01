/**
 * Voz de Fish Audio (api.fish.audio). Por defecto el modelo GRATIS «s2.1-pro-free» (0 € con uso razonable; solo admite
 * velocidad 1): así no gasta saldo. Varias claves (ring.ts), cada una con su ID de voz opcional.
 * Errores documentados: 402 insufficient_balance (sin saldo), 401 clave mala, 429 concurrency_exceeded (ocupado).
 */
import { fishSpeech } from '@shared/voice'
import { outOfCredit, readError, VoiceRing, type Attempt } from './ring'

export const FISH_URL = 'https://api.fish.audio/v1/tts'
/** s2.1-pro-free: gratis y rápido (~1,3 s por frase, medido el 1-1-2027); s3-pro-free tardaba ~26 s */
export const FISH_MODEL = 's2.1-pro-free'

export class Fish extends VoiceRing {
  readonly name = 'Fish Audio'

  protected async attempt(key: string, text: string, voice: string): Promise<Attempt> {
    const res = await this.http(FISH_URL, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', model: FISH_MODEL },
      body: JSON.stringify(fishSpeech(text, voice)),
      signal: AbortSignal.timeout(12_000) // si tarda más, pasa a la voz siguiente
    })
    if (res.ok) return { kind: 'ok', mp3: Buffer.from(await res.arrayBuffer()) }
    const fishCode = res.headers.get('x-fish-error-code') ?? ''
    const { code, msg } = await readError(res)
    if (/insufficient_balance|spend_limit/.test(fishCode) || outOfCredit(res.status, code || fishCode, msg)) return { kind: 'spent' }
    if (res.status === 401 || res.status === 403) return { kind: 'bad' }
    if (res.status === 429) return { kind: 'busy' }
    if (/reference not found/i.test(msg)) return { kind: 'fail', error: 'Fish Audio no encuentra esa voz: revise el ID de la voz.' }
    return { kind: 'fail', error: `Fish Audio ha fallado (${res.status}${msg ? ': ' + msg.slice(0, 120) : ''}).` }
  }
}
