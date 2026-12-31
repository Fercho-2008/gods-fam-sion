import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Cartesia, CARTESIA_URL, CARTESIA_VERSION } from '../../src/main/voice/cartesia'
import { cartesiaSpeech, splitSentences } from '../../src/shared/voice'

const file = () => join(mkdtempSync(join(tmpdir(), 'sion-ca-')), 'cartesia.json')

/** Cartesia de imitación: cada clave tiene un saldo; responde como la API real (JSON con error_code). */
function fakeApi(balance: Record<string, number>, seen: { key: string; body: ReturnType<typeof cartesiaSpeech>; version: string }[]) {
  return (async (url: string, init: RequestInit) => {
    expect(url).toBe(CARTESIA_URL)
    const h = init.headers as Record<string, string>
    const key = h.Authorization.replace('Bearer ', '')
    const body = JSON.parse(String(init.body))
    seen.push({ key, body, version: h['Cartesia-Version'] })
    if (!(key in balance)) return new Response(JSON.stringify({ error_code: 'unauthorized', message: 'Invalid API key' }), { status: 401 })
    if (balance[key] < body.transcript.length) return new Response(JSON.stringify({ error_code: 'quota_exceeded', message: 'The account has exceeded quota' }), { status: 402 })
    balance[key] -= body.transcript.length
    return new Response(new Uint8Array([1, 2, 3]), { status: 200 })
  }) as unknown as typeof fetch
}

describe('voz de Cartesia', () => {
  it('gasta las claves por orden y pasa a la siguiente sin saldo; sin ninguna, avisa (habla Álvaro)', async () => {
    const seen: Parameters<typeof fakeApi>[1] = []
    const keys: (string | null)[] = ['sk_car_uno', 'sk_car_dos', null, 'sk_car_cuatro', null, null, null, null, null, null]
    const bal = { sk_car_uno: 30, sk_car_dos: 30, sk_car_cuatro: 30 }
    const c = new Cartesia({ key: (i) => keys[i], voiceId: () => 'voz-1', rate: () => 5, file: file(), fetch: fakeApi(bal, seen) })
    const t = 'Hola, señor, a su servicio.' // 27 letras
    expect((await c.speak(t, true)).ok).toBe(true)
    expect(seen.at(-1)!.key).toBe('sk_car_uno')
    expect((await c.speak(t, true)).ok).toBe(true) // la 1 sin saldo → la 2
    expect(seen.at(-1)!.key).toBe('sk_car_dos')
    expect(c.slots().slice(0, 4)).toEqual(['agotada', 'lista', 'vacía', 'lista'])
    expect(c.slots()).toHaveLength(10)
    expect((await c.speak(t, true)).ok).toBe(true) // la 2 sin saldo → la 4 (la 3 está vacía)
    expect(seen.at(-1)!.key).toBe('sk_car_cuatro')
    const r = await c.speak(t, true)
    expect(r.ok).toBe(false)
    expect(c.ready()).toBe(false) // index.ts pasa entonces a Álvaro
    expect(seen.every((s) => s.version === CARTESIA_VERSION)).toBe(true)
  })

  it('las claves agotadas vuelven al mes siguiente; las rechazadas no', async () => {
    const seen: Parameters<typeof fakeApi>[1] = []
    let now = new Date('2026-12-31T20:00:00Z')
    const f = file()
    const c = new Cartesia({ key: (i) => (i === 0 ? 'sk_car_uno' : i === 1 ? 'sk_car_mala' : null), voiceId: () => 'v', rate: () => 0, file: f, now: () => now, fetch: fakeApi({ sk_car_uno: 0 }, seen) })
    await c.speak('Hola.', true)
    expect(c.slots().slice(0, 2)).toEqual(['agotada', 'rechazada'])
    now = new Date('2027-01-01T10:00:00Z')
    // se recuerda en disco (otro arranque)
    const c2 = new Cartesia({ key: (i) => (i === 0 ? 'sk_car_uno' : i === 1 ? 'sk_car_mala' : null), voiceId: () => 'v', rate: () => 0, file: f, now: () => now })
    expect(c2.slots().slice(0, 2)).toEqual(['lista', 'rechazada'])
  })

  it('no gasta dos veces la misma frase (la recuerda)', async () => {
    const seen: Parameters<typeof fakeApi>[1] = []
    const c = new Cartesia({ key: (i) => (i === 0 ? 'sk_car_uno' : null), voiceId: () => 'v', rate: () => 5, file: file(), fetch: fakeApi({ sk_car_uno: 1000 }, seen) })
    await c.speak('¿Qué canción le pongo, señor?')
    await c.speak('¿Qué canción le pongo, señor?')
    expect(seen.length).toBe(1)
  })

  it('pide español, la velocidad de Ajustes y convierte «…» en una pausa', () => {
    const b = cartesiaSpeech('Una estrategia… brillante — sin duda <script>', 'v', 5)
    expect(b.language).toBe('es')
    expect(b.generation_config.speed).toBe(1.05)
    expect(b.transcript).toBe('Una estrategia <break time="450ms"/> brillante <break time="300ms"/> sin duda script')
    expect(cartesiaSpeech('x', 'v', 40).generation_config.speed).toBe(1.4)
  })

  it('«…» no parte la frase en dos (la ironía va en una sola entonación)', () => {
    expect(splitSentences('Cerrar lo que acaba de abrir... una estrategia brillante.')).toEqual(['Cerrar lo que acaba de abrir… una estrategia brillante.'])
  })
})
