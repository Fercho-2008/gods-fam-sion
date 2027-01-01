import { describe, expect, it } from 'vitest'
import { checkCloudflare, hear, transcribeCloudflare } from '../../src/main/voice/ears'

const audio = new Uint8Array(5000)
const ACC = '0123456789abcdef0123456789abcdef'
const TOK = 'abcdefghijklmnopqrstuvwxyz0123456789ABCD'
type Call = { url: string; init?: RequestInit }
function fake(routes: (url: string) => Response, calls: Call[] = []): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init })
    return routes(String(url))
  }) as unknown as typeof fetch
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } })

describe('oído de Cloudflare (con Groq de reserva)', () => {
  it('manda el audio en base64 con español y la pista, al modelo turbo de su cuenta', async () => {
    const calls: Call[] = []
    const r = await transcribeCloudflare(audio, ACC, TOK, fake(() => json({ success: true, result: { text: ' Proyecta Juan 3:16 ' } }), calls))
    expect(r).toEqual({ ok: true, text: 'Proyecta Juan 3:16', by: 'Cloudflare' })
    expect(calls[0].url).toBe(`https://api.cloudflare.com/client/v4/accounts/${ACC}/ai/run/@cf/openai/whisper-large-v3-turbo`)
    const body = JSON.parse(String(calls[0].init?.body))
    expect(body.language).toBe('es')
    expect(body.vad_filter).toBe(true)
    expect(Buffer.from(body.audio, 'base64').length).toBe(5000)
    expect((calls[0].init?.headers as Record<string, string>).authorization).toBe(`Bearer ${TOK}`)
  })
  it('sin cupo en Cloudflare → pasa a Groq', async () => {
    const calls: Call[] = []
    const f = fake((u) => (u.includes('cloudflare') ? json({ success: false, errors: [{ code: 4006, message: 'you have used up your daily free allocation of 10,000 neurons' }] }, 429) : json({ text: 'Abre OBS' })), calls)
    const r = await hear(audio, 'audio/wav', { cf: { account: ACC, token: TOK }, groq: 'gsk_x' }, f)
    expect(r).toEqual({ ok: true, text: 'Abre OBS', by: 'Groq' })
    expect(calls.map((c) => (c.url.includes('groq') ? 'groq' : 'cf'))).toEqual(['cf', 'groq'])
  })
  it('si no entendió (ruido / pista repetida) NO gasta Groq', async () => {
    const calls: Call[] = []
    const r = await hear(audio, 'audio/wav', { cf: { account: ACC, token: TOK }, groq: 'gsk_x' }, fake(() => json({ success: true, result: { text: 'Sion.' } }), calls))
    expect(r.ok).toBe(false)
    expect(calls).toHaveLength(1)
  })
  it('sin clave de Cloudflare usa Groq como siempre; sin ninguna, lo dice', async () => {
    const r = await hear(audio, 'audio/wav', { groq: 'gsk_x' }, fake(() => json({ text: 'Hola' })))
    expect(r).toEqual({ ok: true, text: 'Hola', by: 'Groq' })
    const n = await hear(audio, 'audio/wav', {}, fake(() => json({})))
    expect(n.ok).toBe(false)
  })
  it('sin conexión o clave mala: mensaje claro y se prueba Groq', async () => {
    const bad = await transcribeCloudflare(audio, ACC, TOK, fake(() => json({ success: false, errors: [{ code: 10000, message: 'Authentication error' }] }, 403)))
    expect(bad).toMatchObject({ ok: false, retry: true })
    expect(!bad.ok && bad.error).toMatch(/clave/)
    const off = await transcribeCloudflare(audio, ACC, TOK, (async () => { throw new Error('offline') }) as unknown as typeof fetch)
    expect(off).toMatchObject({ ok: false, retry: true })
  })
  it('comprueba la clave sin gastar cupo y rechaza formatos raros', async () => {
    const calls: Call[] = []
    expect(await checkCloudflare(ACC, TOK, fake(() => json({ success: true, result: { status: 'active' } }), calls))).toEqual({ ok: true })
    expect(calls[0].url).toBe('https://api.cloudflare.com/client/v4/user/tokens/verify')
    expect((await checkCloudflare('no-es-un-id', TOK, fake(() => json({})))).ok).toBe(false)
    expect((await checkCloudflare(ACC, 'corto', fake(() => json({})))).ok).toBe(false)
    expect((await checkCloudflare(ACC, TOK, fake(() => json({ success: false }, 401)))).ok).toBe(false)
  })
})
