import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Inworld, INWORLD_URL } from '../../src/main/voice/inworld'
import { inworldSpeech } from '../../src/shared/voice'

const file = () => join(mkdtempSync(join(tmpdir(), 'sion-iw-')), 'inworld.json')
const none = (n: number): (string | null)[] => Array.from({ length: n }, () => null)

/** Inworld de imitación: saldo por clave; responde como la API real (audioContent en Base64). */
function fakeApi(balance: Record<string, number>, seen: { auth: string; body: Record<string, unknown> }[], rejectReasoning = false) {
  return (async (url: string, init: RequestInit) => {
    expect(url).toBe(INWORLD_URL)
    const auth = (init.headers as Record<string, string>).Authorization
    const body = JSON.parse(String(init.body))
    seen.push({ auth, body })
    const key = auth.replace('Basic ', '')
    if (rejectReasoning && body.synthesisContext) return new Response(JSON.stringify({ code: 3, message: 'Invalid synthesisContext' }), { status: 400 })
    if (!(key in balance)) return new Response(JSON.stringify({ code: 16, message: 'Unauthenticated' }), { status: 401 })
    if (balance[key] < body.text.length) return new Response(JSON.stringify({ code: 8, message: 'Insufficient credits' }), { status: 402 })
    balance[key] -= body.text.length
    return new Response(JSON.stringify({ audioContent: Buffer.from('MP3!').toString('base64'), usage: { processedCharactersCount: body.text.length } }), { status: 200 })
  }) as unknown as typeof fetch
}

describe('voz de Inworld', () => {
  it('pide español con tono automático, «Basic <clave>» y devuelve el audio', async () => {
    const seen: Parameters<typeof fakeApi>[1] = []
    const keys = none(10)
    keys[0] = 'QUJDREVGR0hJSktMTU5PUA=='
    const iw = new Inworld({ key: (i) => keys[i], voiceId: () => 'voz_es', rate: () => 5, file: file(), fetch: fakeApi({ 'QUJDREVGR0hJSktMTU5PUA==': 999 }, seen) })
    const r = await iw.speak('Por supuesto, señor… una estrategia brillante.', true)
    expect(r.ok && r.mp3.toString()).toBe('MP3!')
    expect(seen[0].auth).toBe('Basic QUJDREVGR0hJSktMTU5PUA==')
    expect(seen[0].body).toMatchObject({ voiceId: 'voz_es', modelId: 'inworld-tts-2', language: 'es-ES', audioConfig: { audioEncoding: 'MP3', speakingRate: 1.05 }, synthesisContext: { reasoning: 'REASONING_ON' } })
  })

  it('sin saldo pasa a la siguiente clave; sin ninguna, no está lista (sigue Cartesia)', async () => {
    const seen: Parameters<typeof fakeApi>[1] = []
    const keys = none(10)
    keys[0] = 'clave-uno-aaaaaaaaaaaaaaa'
    keys[2] = 'clave-tres-aaaaaaaaaaaaaa'
    const iw = new Inworld({ key: (i) => keys[i], voiceId: () => 'v', rate: () => 0, file: file(), fetch: fakeApi({ 'clave-uno-aaaaaaaaaaaaaaa': 10, 'clave-tres-aaaaaaaaaaaaaa': 40 }, seen) })
    expect((await iw.speak('Hola, señor, a su servicio.', true)).ok).toBe(true) // 27 > 10 → la 3
    expect(seen.at(-1)!.auth).toBe('Basic clave-tres-aaaaaaaaaaaaaa')
    expect(iw.slots().slice(0, 3)).toEqual(['agotada', 'vacía', 'lista'])
    expect((await iw.speak('Otra frase bastante más larga que antes.', true)).ok).toBe(false)
    expect(iw.ready()).toBe(false)
  })

  it('si Inworld no admite el tono automático, lo pide sin él (y no lo vuelve a intentar)', async () => {
    const seen: Parameters<typeof fakeApi>[1] = []
    const keys = none(10)
    keys[0] = 'clave-uno-aaaaaaaaaaaaaaa'
    const iw = new Inworld({ key: (i) => keys[i], voiceId: () => 'v', rate: () => 0, file: file(), fetch: fakeApi({ 'clave-uno-aaaaaaaaaaaaaaa': 999 }, seen, true) })
    expect((await iw.speak('Hola.', true)).ok).toBe(true)
    expect((await iw.speak('Adiós.', true)).ok).toBe(true)
    expect(seen.map((s) => !!s.body.synthesisContext)).toEqual([true, false, false])
  })

  it('no deja meter instrucciones entre corchetes en el texto', () => {
    expect(inworldSpeech('Hola [say angrily] señor', 'v', 0).text).toBe('Hola say angrily señor')
  })
})
