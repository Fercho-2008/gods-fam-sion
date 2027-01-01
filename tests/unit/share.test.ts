import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseSettings, type Settings } from '@shared/settings'
import { stampKeys, stampPrefs } from '@shared/share'
import { CfKv } from '../../src/main/memorySync'
import { openVault, sealVault, ShareSync, WRONG_PASS, type SecretsLike } from '../../src/main/shareSync'
import { fakeCf, KEY } from './fakeCf'

/** claves en memoria (en la app van cifradas por Windows) */
function fakeSecrets(init: Record<string, string> = {}): SecretsLike & { data: Record<string, string> } {
  const data = { ...init }
  return { data, names: () => Object.keys(data), get: (n) => data[n] ?? null, set: (n, v) => void (data[n] = v), remove: (n) => void delete data[n] }
}

describe('ajustes y claves compartidos', () => {
  const dirs: string[] = []
  const tmp = () => {
    const d = mkdtempSync(join(tmpdir(), 'sion-share-'))
    dirs.push(d)
    return join(d, 'compartido.json')
  }
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))

  /** un PC con sus ajustes y sus claves */
  const pc = (cf: ReturnType<typeof fakeCf>, s: Settings, keys: Record<string, string>) => {
    const secrets = fakeSecrets(keys)
    const applied: string[][] = []
    const sync = new ShareSync(tmp(), new CfKv(() => KEY, cf.f), () => s, (x) => applied.push(x), secrets)
    return { s, secrets, applied, sync }
  }

  it('el PC nuevo se queda con la configuración del de casa (Brave, voz, tono, velocidad) y con sus claves', async () => {
    const cf = fakeCf()
    const casaS = parseSettings({ web: { browser: 'brave' }, voice: { paidRate: 7, paidSemis: -1.5, fishVoice: 'mi-voz' }, userName: 'Feray', audio: { micLabel: 'Micro de casa' } })
    const casa = pc(cf, casaS, { cloudflare: 'x:y', 'nvidia.1': 'nvapi-casa', fish: 'fish-casa', 'vault.pass': 'contraseña1' })
    await casa.sync.sync()
    // en Cloudflare las claves NO están en claro
    const stored = [...cf.kv.values()].join()
    expect(stored).not.toContain('nvapi-casa')
    expect(stored).toContain('brave')

    const iglesiaS = parseSettings({ audio: { micLabel: 'Micro de la iglesia' } })
    const iglesia = pc(cf, iglesiaS, { cloudflare: 'x:y', 'vault.pass': 'contraseña1' })
    const st = await iglesia.sync.sync()
    expect([st.prefs.kind, st.keys.kind]).toEqual(['ok', 'ok'])
    expect([iglesiaS.web.browser, iglesiaS.voice.paidRate, iglesiaS.voice.paidSemis, iglesiaS.voice.fishVoice, iglesiaS.userName]).toEqual(['brave', 7, -1.5, 'mi-voz', 'Feray'])
    expect(iglesiaS.audio.micLabel).toBe('Micro de la iglesia') // el micrófono es de cada PC
    expect([iglesia.secrets.data['nvidia.1'], iglesia.secrets.data.fish]).toEqual(['nvapi-casa', 'fish-casa'])
    expect(iglesia.applied.flat()).toContain('web')
  })

  it('un cambio en un PC llega al otro, también al revés, y quitar una clave la quita en los dos', async () => {
    const cf = fakeCf()
    const a = pc(cf, parseSettings({}), { 'groq.1': 'gsk-1', 'vault.pass': 'contraseña1' })
    await a.sync.sync()
    const b = pc(cf, parseSettings({}), { 'vault.pass': 'contraseña1' })
    await b.sync.sync()
    b.s.humor.level = 'poco'
    b.secrets.set('cartesia', 'sk-nueva')
    await b.sync.sync()
    await a.sync.sync()
    expect(a.s.humor.level).toBe('poco')
    expect(a.secrets.data.cartesia).toBe('sk-nueva')
    a.secrets.remove('groq.1')
    await a.sync.sync()
    await b.sync.sync()
    expect(b.secrets.data['groq.1']).toBeUndefined()
  })

  it('con otra contraseña no toca las claves (pero sí comparte los ajustes)', async () => {
    const cf = fakeCf()
    await pc(cf, parseSettings({ web: { browser: 'brave' } }), { 'nvidia.1': 'nvapi-1', 'vault.pass': 'contraseña1' }).sync.sync()
    const b = pc(cf, parseSettings({}), { 'nvidia.1': 'nvapi-mia', 'vault.pass': 'otra-distinta' })
    const st = await b.sync.sync()
    expect(st.keys).toMatchObject({ kind: 'error', why: WRONG_PASS })
    expect(b.secrets.data['nvidia.1']).toBe('nvapi-mia')
    expect(b.s.web.browser).toBe('brave')
    expect(await b.sync.checkPass('otra-distinta')).toMatchObject({ ok: false })
    expect(await b.sync.checkPass('contraseña1')).toEqual({ ok: true, first: false })
  })

  it('sin contraseña solo viajan los ajustes; sin clave de Cloudflare, nada', async () => {
    const cf = fakeCf()
    const a = pc(cf, parseSettings({}), { 'nvidia.1': 'nvapi-1' })
    const st = await a.sync.sync()
    expect([st.prefs.kind, st.keys.kind]).toEqual(['ok', 'off'])
    expect([...cf.kv.values()].join()).not.toContain('vault')
    const off = new ShareSync(tmp(), new CfKv(() => null, cf.f), () => parseSettings({}), () => {}, fakeSecrets())
    expect((await off.sync()).prefs.kind).toBe('off')
  })

  it('sin cambios no vuelve a subir nada', async () => {
    const cf = fakeCf()
    const a = pc(cf, parseSettings({}), { 'fish': 'f', 'vault.pass': 'contraseña1' })
    await a.sync.sync()
    const puts = () => cf.calls.filter((c) => c.startsWith('PUT')).length
    const n = puts()
    await a.sync.sync()
    expect(puts()).toBe(n)
  })

  it('fechas: lo que no tenía fecha vale 0; un cambio, la de ahora; la caja solo se abre con su contraseña', () => {
    const p1 = stampPrefs({ web: { browser: 'auto' } }, [], 50)
    expect(p1.find((p) => p.id === 'web')?.at).toBe(0)
    const p2 = stampPrefs({ web: { browser: 'brave' } }, p1, 60)
    expect(p2.find((p) => p.id === 'web')?.at).toBe(60)
    const k = stampKeys({ a: '1' }, {}, 70, (v) => 'h' + v)
    expect(k.entries.a.at).toBe(0)
    expect(stampKeys({}, k.stamps, 80, (v) => 'h' + v).entries.a).toEqual({ at: 80, del: true })
    const v = sealVault({ a: { v: 'secreto', at: 1 } }, 'contraseña1')
    expect(openVault(v, 'contraseña1')?.a.v).toBe('secreto')
    expect(openVault(v, 'contraseña2')).toBeNull()
  })
})
