import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Fish, FISH_MODEL, FISH_URL } from '../../src/main/voice/fish'
import { pickSwitchQuip, VOICE_SWITCH_QUIPS } from '../../src/shared/voice'

describe('broma al cambiar de voz', () => {
  it('nunca repite la última', () => {
    let last = ''
    for (let i = 0; i < 50; i++) {
      const q = pickSwitchQuip(last)
      expect(q).not.toBe(last)
      expect(VOICE_SWITCH_QUIPS).toContain(q)
      last = q
    }
  })
})

const file = () => join(mkdtempSync(join(tmpdir(), 'sion-fish-')), 'fish.json')
const keysOf = (m: Record<number, string>) => (i: number) => m[i] ?? null

/** Fish Audio de imitación: saldo por clave, errores con x-fish-error-code como la API real. */
function fakeApi(balance: Record<string, number>, seen: { key: string; model: string; body: { text: string; reference_id: string } }[]) {
  return (async (url: string, init: RequestInit) => {
    expect(url).toBe(FISH_URL)
    const h = init.headers as Record<string, string>
    const key = h.Authorization.replace('Bearer ', '')
    const body = JSON.parse(String(init.body))
    seen.push({ key, model: h.model, body })
    if (!(key in balance)) return new Response(JSON.stringify({ status: 401, message: 'Invalid Token' }), { status: 401, headers: { 'x-fish-error-code': 'invalid_api_key' } })
    if (balance[key] < body.text.length) return new Response(JSON.stringify({ status: 402, message: 'Insufficient API credit for this model.' }), { status: 402, headers: { 'x-fish-error-code': 'insufficient_balance' } })
    if (body.reference_id === 'no-existe') return new Response(JSON.stringify({ status: 400, message: 'Reference not found' }), { status: 400 })
    balance[key] -= body.text.length
    return new Response(new Uint8Array([7, 7]), { status: 200, headers: { 'content-type': 'audio/mpeg' } })
  }) as unknown as typeof fetch
}

describe('voz de Fish Audio', () => {
  it('usa el modelo gratis, la voz elegida y «Bearer <clave>»', async () => {
    const seen: Parameters<typeof fakeApi>[1] = []
    const f = new Fish({ key: keysOf({ 0: 'fishclave0000000001' }), voiceId: () => 'f9488c0dd5b84b748fd51c6deda08846', rate: () => 5, file: file(), fetch: fakeApi({ fishclave0000000001: 999 }, seen) })
    expect((await f.speak('Hola, señor.', true)).ok).toBe(true)
    expect(seen[0]).toMatchObject({ key: 'fishclave0000000001', model: FISH_MODEL, body: { reference_id: 'f9488c0dd5b84b748fd51c6deda08846', text: 'Hola, señor.' } })
    expect(FISH_MODEL).toBe('s2.1-pro-free')
  })

  it('cada clave puede llevar su propio ID de voz (otra cuenta = otra copia de la voz)', async () => {
    const seen: Parameters<typeof fakeApi>[1] = []
    const f = new Fish({
      key: keysOf({ 0: 'fishclave0000000001', 1: 'fishclave0000000002' }),
      voiceId: () => 'voz-general',
      slotVoice: (i) => (i === 1 ? 'voz-de-la-cuenta-2' : ''),
      rate: () => 0,
      file: file(),
      fetch: fakeApi({ fishclave0000000001: 5, fishclave0000000002: 999 }, seen)
    })
    expect((await f.speak('Hola, señor, a su servicio.', true)).ok).toBe(true) // la 1 sin saldo → la 2 con SU voz
    expect(seen.map((s) => [s.key, s.body.reference_id])).toEqual([
      ['fishclave0000000001', 'voz-general'],
      ['fishclave0000000002', 'voz-de-la-cuenta-2']
    ])
    expect(f.slots().slice(0, 2)).toEqual(['agotada', 'lista'])
  })

  it('clave mala = rechazada; voz que no existe = se dice claro', async () => {
    const seen: Parameters<typeof fakeApi>[1] = []
    const f = new Fish({ key: keysOf({ 0: 'malaclave000000000x', 1: 'fishclave0000000001' }), voiceId: () => 'no-existe', rate: () => 0, file: file(), fetch: fakeApi({ fishclave0000000001: 999 }, seen) })
    const r = await f.speak('Hola.', true)
    expect(r.ok).toBe(false)
    expect(!r.ok && r.error).toMatch(/no encuentra esa voz/)
    expect(f.slots()[0]).toBe('rechazada')
  })
})
