/**
 * Voz de Inworld (api.inworld.ai, modelo inworld-tts-2). Es la PRIMERA de la cadena (decisión del usuario, 1-1-2027):
 * Inworld → Cartesia → Álvaro. Inworld sí entona en español: con «synthesisContext.reasoning» el propio modelo decide
 * el tono leyendo la frase (la ironía de S.I.O.N. suena irónica). Si no admite eso, se repite sin él.
 * Autenticación: «Basic <clave tal cual la da el portal>» (ya viene en Base64).
 */
import { inworldSpeech } from '@shared/voice'
import { outOfCredit, readError, VoiceRing, type Attempt } from './ring'

export const INWORLD_URL = 'https://api.inworld.ai/tts/v1/voice'

export class Inworld extends VoiceRing {
  readonly name = 'Inworld'
  /** false si Inworld rechazó el tono automático (entonces se pide sin él) */
  private reasoning = true

  protected async attempt(key: string, text: string, voice: string): Promise<Attempt> {
    const ask = (reason: boolean) =>
      this.http(INWORLD_URL, {
        method: 'POST',
        headers: { Authorization: 'Basic ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify(inworldSpeech(text, voice, this.d.rate(), reason)),
        signal: AbortSignal.timeout(20_000)
      })
    let res = await ask(this.reasoning)
    if (res.status === 400 && this.reasoning) {
      const e = await readError(res.clone())
      if (/synthesis|reasoning|context|unknown field|invalid/i.test(e.msg) && !/voice/i.test(e.msg)) {
        this.reasoning = false
        res = await ask(false)
      }
    }
    if (res.ok) {
      const j = (await res.json()) as { audioContent?: string }
      if (!j.audioContent) return { kind: 'fail', error: 'Inworld no ha devuelto audio.' }
      return { kind: 'ok', mp3: Buffer.from(j.audioContent, 'base64') }
    }
    const { code, msg } = await readError(res)
    if (outOfCredit(res.status, code, msg)) return { kind: 'spent' }
    if (res.status === 401 || res.status === 403 || code === '16' || code === '7') return { kind: 'bad' }
    if (res.status === 429) return { kind: 'busy' }
    if (res.status === 404 || /voice/i.test(msg)) return { kind: 'fail', error: 'Inworld no encuentra esa voz: revise el ID de la voz.' }
    return { kind: 'fail', error: `Inworld ha fallado (${res.status}${msg ? ': ' + msg.slice(0, 120) : ''}).` }
  }
}
