/**
 * Voz de Cartesia (api.cartesia.ai, modelo Sonic). Hasta 10 claves (el usuario tiene 4 y pidió sitio para más):
 * se usa la primera con saldo; cuando una se queda sin créditos se pasa a la siguiente y, sin ninguna, a Álvaro.
 * Las claves agotadas se recuerdan hasta el mes siguiente (el saldo gratis se renueva cada mes).
 * Solo se envía el texto a decir; las claves van cifradas (secrets) y nunca a la interfaz.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { cartesiaSpeech } from '@shared/voice'

/** huecos para claves (el usuario pidió más de 4 «por si acaso»); en Ajustes solo salen las puestas + una libre */
export const CARTESIA_SLOTS = 10
export const CARTESIA_URL = 'https://api.cartesia.ai/tts/bytes'
export const CARTESIA_VERSION = '2026-08-14'

export type CartesiaResult = { ok: true; mp3: Buffer } | { ok: false; error: string; spent?: boolean }

interface Deps {
  key: (slot: number) => string | null
  voiceId: () => string
  rate: () => number
  file: string
  fetch?: typeof fetch
  now?: () => Date
}

const month = (d: Date) => d.toISOString().slice(0, 7)

export class Cartesia {
  /** clave (por hueco) → mes en que se agotó o 'bad' si Cartesia la rechazó */
  private state: Record<string, string> = {}
  private cache = new Map<string, Buffer>()

  constructor(private d: Deps) {
    try {
      if (existsSync(d.file)) this.state = JSON.parse(readFileSync(d.file, 'utf8'))
    } catch { /* roto: de cero */ }
  }

  private save(): void {
    try { writeFileSync(this.d.file, JSON.stringify(this.state)) } catch { /* sin disco */ }
  }

  private now(): Date {
    return this.d.now?.() ?? new Date()
  }

  /** ¿Se puede usar ese hueco? (tiene clave, Cartesia no la rechazó y no se agotó este mes) */
  usable(slot: number): boolean {
    if (!this.d.key(slot)) return false
    const s = this.state[slot]
    return !s || (s !== 'bad' && s !== month(this.now()))
  }

  /** Estado de cada hueco para Ajustes. */
  slots(): ('vacía' | 'lista' | 'agotada' | 'rechazada')[] {
    return Array.from({ length: CARTESIA_SLOTS }, (_, i) => {
      if (!this.d.key(i)) return 'vacía'
      const s = this.state[i]
      return s === 'bad' ? 'rechazada' : s === month(this.now()) ? 'agotada' : 'lista'
    })
  }

  /** Al cambiar una clave, se vuelve a probar. */
  reset(slot: number): void {
    delete this.state[slot]
    this.save()
  }

  ready(): boolean {
    return !!this.d.voiceId().trim() && Array.from({ length: CARTESIA_SLOTS }, (_, i) => i).some((i) => this.usable(i))
  }

  clearCache(): void {
    this.cache.clear()
  }

  async speak(text: string, noCache = false): Promise<CartesiaResult> {
    const voice = this.d.voiceId().trim()
    if (!voice) return { ok: false, error: 'Falta el ID de la voz de Cartesia (Ajustes → Voz).' }
    const ck = voice + '|' + this.d.rate() + '|' + text
    const hit = !noCache && this.cache.get(ck)
    if (hit) return { ok: true, mp3: hit }
    let last = 'No hay ninguna clave de Cartesia con saldo.'
    let spent = true
    for (let i = 0; i < CARTESIA_SLOTS; i++) {
      if (!this.usable(i)) continue
      const key = this.d.key(i)!
      let res: Response
      try {
        res = await (this.d.fetch ?? fetch)(CARTESIA_URL, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + key, 'Cartesia-Version': CARTESIA_VERSION, 'Content-Type': 'application/json' },
          body: JSON.stringify(cartesiaSpeech(text, voice, this.d.rate())),
          signal: AbortSignal.timeout(20_000)
        })
      } catch {
        return { ok: false, error: 'No llego a Cartesia (¿hay Internet?).' }
      }
      if (res.ok) {
        const mp3 = Buffer.from(await res.arrayBuffer())
        if (text.length <= 200) {
          this.cache.set(ck, mp3)
          if (this.cache.size > 80) this.cache.delete(this.cache.keys().next().value!)
        }
        return { ok: true, mp3 }
      }
      const body = await res.text().catch(() => '')
      let code = ''
      let msg = ''
      try {
        const j = JSON.parse(body) as { error_code?: string; message?: string; title?: string }
        code = j.error_code ?? ''
        msg = j.message ?? j.title ?? ''
      } catch { msg = body.slice(0, 160) }
      if (code === 'quota_exceeded' || res.status === 402 || /credit|quota|cr[eé]dito/i.test(msg)) {
        this.state[i] = month(this.now()) // sin saldo este mes: la siguiente
        this.save()
        last = 'Las claves de Cartesia se han quedado sin saldo este mes.'
        continue
      }
      if (res.status === 401 || res.status === 403) {
        this.state[i] = 'bad'
        this.save()
        last = 'Cartesia ha rechazado una clave (¿está bien copiada?).'
        continue
      }
      spent = false
      if (res.status === 404 || /voice/i.test(msg)) return { ok: false, error: 'Cartesia no encuentra esa voz: revise el ID de la voz.', spent }
      return { ok: false, error: `Cartesia ha fallado (${res.status}${msg ? ': ' + msg.slice(0, 120) : ''}).`, spent }
    }
    return { ok: false, error: last, spent }
  }
}
