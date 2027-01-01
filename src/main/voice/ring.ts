/**
 * Voces de pago con VARIAS claves (Inworld, Cartesia…): se usa la primera clave con saldo; cuando una se queda sin
 * créditos se pasa a la siguiente. Las agotadas se recuerdan hasta el mes siguiente (el saldo gratis se renueva cada
 * mes); las rechazadas, hasta que el usuario cambie la clave. Las claves van cifradas (secrets) y nunca a la interfaz.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

/** huecos para claves (el usuario pidió más de 4 «por si acaso»); en Ajustes solo salen las puestas + una libre */
export const VOICE_SLOTS = 10

export type SlotState = 'vacía' | 'lista' | 'agotada' | 'rechazada'
export type VoiceResult = { ok: true; mp3: Buffer } | { ok: false; error: string }
/** Lo que contesta el servicio a una petición con una clave. */
export type Attempt = { kind: 'ok'; mp3: Buffer } | { kind: 'spent' } | { kind: 'bad' } | { kind: 'busy' } | { kind: 'fail'; error: string }

export interface RingDeps {
  key: (slot: number) => string | null
  voiceId: () => string
  /** ID de voz propio de una clave (vacío = el general) */
  slotVoice?: (slot: number) => string
  rate: () => number
  file: string
  fetch?: typeof fetch
  now?: () => Date
}

const month = (d: Date) => d.toISOString().slice(0, 7)

export abstract class VoiceRing {
  abstract readonly name: string
  private state: Record<string, string> = {}
  private cache = new Map<string, Buffer>()

  constructor(protected d: RingDeps) {
    try {
      if (existsSync(d.file)) this.state = JSON.parse(readFileSync(d.file, 'utf8'))
    } catch { /* roto: de cero */ }
  }

  /** Pide el audio con UNA clave. */
  protected abstract attempt(key: string, text: string, voice: string): Promise<Attempt>

  protected get http(): typeof fetch {
    return this.d.fetch ?? fetch
  }

  private save(): void {
    try { writeFileSync(this.d.file, JSON.stringify(this.state)) } catch { /* sin disco */ }
  }

  private now(): Date {
    return this.d.now?.() ?? new Date()
  }

  usable(slot: number): boolean {
    if (!this.d.key(slot)) return false
    const s = this.state[slot]
    return !s || (s !== 'bad' && s !== month(this.now()))
  }

  slots(): SlotState[] {
    return Array.from({ length: VOICE_SLOTS }, (_, i) => {
      if (!this.d.key(i)) return 'vacía'
      const s = this.state[i]
      return s === 'bad' ? 'rechazada' : s === month(this.now()) ? 'agotada' : 'lista'
    })
  }

  reset(slot: number): void {
    delete this.state[slot]
    this.save()
  }

  /** la voz que usa esa clave: la suya propia o la general */
  voiceFor(slot: number): string {
    return this.d.slotVoice?.(slot)?.trim() || this.d.voiceId().trim()
  }

  ready(): boolean {
    return Array.from({ length: VOICE_SLOTS }, (_, i) => i).some((i) => this.usable(i) && !!this.voiceFor(i))
  }

  clearCache(): void {
    this.cache.clear()
  }

  async speak(text: string, noCache = false): Promise<VoiceResult> {
    const first = Array.from({ length: VOICE_SLOTS }, (_, i) => i).find((i) => this.usable(i))
    if (first !== undefined && !this.voiceFor(first)) return { ok: false, error: `Falta el ID de la voz de ${this.name} (Ajustes → Voz).` }
    const hitKey = first === undefined ? '' : this.voiceFor(first) + '|' + this.d.rate() + '|' + text
    const hit = !noCache && hitKey && this.cache.get(hitKey)
    if (hit) return { ok: true, mp3: hit }
    let last = `No hay ninguna clave de ${this.name} con saldo.`
    for (let i = 0; i < VOICE_SLOTS; i++) {
      if (!this.usable(i)) continue
      const voice = this.voiceFor(i)
      if (!voice) continue
      const ck = voice + '|' + this.d.rate() + '|' + text
      let r: Attempt
      try {
        r = await this.attempt(this.d.key(i)!, text, voice)
      } catch {
        return { ok: false, error: `No llego a ${this.name} (¿hay Internet?).` }
      }
      if (r.kind === 'ok') {
        if (text.length <= 200) {
          this.cache.set(ck, r.mp3)
          if (this.cache.size > 80) this.cache.delete(this.cache.keys().next().value!)
        }
        return { ok: true, mp3: r.mp3 }
      }
      if (r.kind === 'spent') {
        this.state[i] = month(this.now()) // sin saldo este mes: la siguiente
        this.save()
        last = `Las claves de ${this.name} se han quedado sin saldo este mes.`
        continue
      }
      if (r.kind === 'bad') {
        this.state[i] = 'bad'
        this.save()
        last = `${this.name} ha rechazado una clave (¿está bien copiada?).`
        continue
      }
      if (r.kind === 'busy') {
        last = `${this.name} está saturado ahora mismo.`
        continue // demasiadas peticiones con esta clave: se prueba la siguiente (sin marcarla)
      }
      return { ok: false, error: r.error }
    }
    return { ok: false, error: last }
  }
}

/** Lee el error de un servicio: código y mensaje (JSON o texto). */
export async function readError(res: Response): Promise<{ code: string; msg: string }> {
  const body = await res.text().catch(() => '')
  try {
    const j = JSON.parse(body) as { error_code?: string; code?: unknown; message?: string; title?: string; error?: { message?: string; type?: string } }
    return { code: String(j.error_code ?? j.error?.type ?? j.code ?? ''), msg: j.message ?? j.error?.message ?? j.title ?? '' }
  } catch {
    return { code: '', msg: body.slice(0, 160) }
  }
}

/** ¿El error dice que no queda saldo? (cada servicio lo dice a su manera) */
export const outOfCredit = (status: number, code: string, msg: string) =>
  code === 'quota_exceeded' || status === 402 || /credit|quota|insufficient|balance|cr[eé]dito|saldo|billing|exhaust/i.test(msg + ' ' + code)
