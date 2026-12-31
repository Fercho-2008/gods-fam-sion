import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { PROVIDERS, brainError, buildMessages, nextProvider, pickModel } from '@shared/brains'
import { countRequest, parseSettings } from '@shared/settings'
import { chat, checkKey } from '../../src/main/brain'
import { SecretStore } from '../../src/main/secrets'

describe('elegir modelo', () => {
  it('elige el preferido y salta los que no son de conversación', () => {
    expect(pickModel(PROVIDERS.groq, ['whisper-large-v3', 'llama-3.1-8b-instant', 'llama-3.3-70b-versatile'])).toBe('llama-3.3-70b-versatile')
    expect(pickModel(PROVIDERS.nvidia, ['nvidia/nv-embed-v1', 'meta/llama-3.3-70b-instruct', 'meta/llama-guard-4-12b'])).toBe('meta/llama-3.3-70b-instruct')
    expect(pickModel(PROVIDERS.gemini, ['gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-2.5-flash-preview-tts', 'text-embedding-004'])).toBe('gemini-2.5-flash')
  })
  it('si no hay preferido, uno de chat; si no hay ninguno, null', () => {
    expect(pickModel(PROVIDERS.groq, ['mistral-saba-24b'])).toBe('mistral-saba-24b')
    expect(pickModel(PROVIDERS.groq, ['whisper-large-v3'])).toBeNull()
  })
})

describe('proveedores', () => {
  it('propone el siguiente con clave, nunca el que falló', () => {
    expect(nextProvider(['nvidia', 'gemini', 'groq'], 'nvidia', (p) => p !== 'gemini')).toBe('groq')
    expect(nextProvider(['nvidia', 'gemini', 'groq'], 'groq', () => true)).toBe('nvidia')
    expect(nextProvider(['nvidia', 'gemini', 'groq'], 'nvidia', (p) => p === 'nvidia')).toBeNull()
  })
  it('errores claros', () => {
    expect(brainError(429, 'Groq')).toContain('cuota')
    expect(brainError(401, 'Groq')).toContain('clave')
    expect(brainError(0, 'Groq')).toContain('Internet')
  })
  it('personalidad delante y solo los últimos turnos', () => {
    const h = Array.from({ length: 30 }, (_, i) => ({ role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant', content: String(i) }))
    const m = buildMessages(h, new Date(2026, 11, 31, 10, 0), 12)
    expect(m).toHaveLength(13)
    expect(m[0].role).toBe('system')
    expect(m[0].content).toContain('S.I.O.N.')
    expect(m[0].content).toContain('usted')
    expect(m.at(-1)!.content).toBe('29')
  })
})

describe('ajustes', () => {
  it('valores por defecto y contador diario', () => {
    let s = parseSettings({ basura: 1, brain: { active: 'xx' } })
    expect(s.brain.active).toBe('nvidia')
    s = countRequest(s, 'groq', new Date(2026, 11, 31))
    s = countRequest(s, 'groq', new Date(2026, 11, 31))
    expect(s.usage.n.groq).toBe(2)
    s = countRequest(s, 'groq', new Date(2027, 0, 1))
    expect(s.usage).toEqual({ day: '2027-01-01', n: { groq: 1 } })
  })
})

describe('claves cifradas', () => {
  let dir = ''
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }))
  const fake = { available: () => true, encrypt: (t: string) => Buffer.from([...Buffer.from(t)].map((b) => b ^ 0x5a)), decrypt: (b: Buffer) => Buffer.from([...b].map((x) => x ^ 0x5a)).toString() }
  it('no guarda la clave en claro, la recupera y enseña solo el final', () => {
    dir = mkdtempSync(join(tmpdir(), 'sion-keys-'))
    const f = join(dir, 'keys.json')
    const s = new SecretStore(f, fake)
    s.set('groq', '  gsk_ABCDEFGH12345678  ')
    expect(readFileSync(f, 'utf8')).not.toContain('gsk_ABCDEFGH')
    const again = new SecretStore(f, fake)
    expect(again.get('groq')).toBe('gsk_ABCDEFGH12345678')
    expect(again.hint('groq')).toBe('••••5678')
    again.remove('groq')
    expect(new SecretStore(f, fake).has('groq')).toBe(false)
  })
  it('sin cifrado disponible no guarda', () => {
    dir = mkdtempSync(join(tmpdir(), 'sion-keys-'))
    const s = new SecretStore(join(dir, 'k.json'), { ...fake, available: () => false })
    expect(() => s.set('groq', 'clave-de-prueba')).toThrow()
  })
})

describe('cliente del cerebro (sin red: respuestas simuladas)', () => {
  const json = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status })
  it('comprueba la clave y elige modelo', async () => {
    const r = await checkKey('groq', 'k', json(200, { data: [{ id: 'llama-3.3-70b-versatile' }, { id: 'whisper-large-v3' }] }) as typeof fetch)
    expect(r).toEqual({ ok: true, model: 'llama-3.3-70b-versatile', count: 2 })
    const bad = await checkKey('groq', 'k', json(401, {}) as typeof fetch)
    expect(bad.ok).toBe(false)
  })
  it('conversa, quita el «pensamiento» y envía la clave solo en la cabecera', async () => {
    let seen: RequestInit | undefined
    let url = ''
    const f = (async (u: string, init: RequestInit) => {
      url = u
      seen = init
      return new Response(JSON.stringify({ choices: [{ message: { content: '<think>hmm</think> A su servicio.' } }] }), { status: 200 })
    }) as unknown as typeof fetch
    const r = await chat('nvidia', 'secreta', 'm', [{ role: 'user', content: 'hola' }], f)
    expect(r).toMatchObject({ ok: true, text: 'A su servicio.' })
    expect(url).toBe('https://integrate.api.nvidia.com/v1/chat/completions')
    expect((seen!.headers as Record<string, string>).authorization).toBe('Bearer secreta')
    expect(String(seen!.body)).not.toContain('secreta')
  })
  it('cuota agotada = error claro, sin lanzar', async () => {
    const r = await chat('gemini', 'k', 'm', [{ role: 'user', content: 'hola' }], json(429, {}) as typeof fetch)
    expect(r).toMatchObject({ ok: false, status: 429 })
  })
  it('sin red = error claro', async () => {
    const r = await chat('groq', 'k', 'm', [], (async () => { throw new Error('offline') }) as typeof fetch)
    expect(r.ok).toBe(false)
  })
})
