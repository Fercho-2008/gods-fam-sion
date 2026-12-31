import { generateKeyPairSync, sign } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { cmpVersion, hostAllowed, pickUpdate, type Manifest } from '@shared/update'
import { verifyManifest } from '../../src/main/updateVerify'

const h = (c: string) => c.repeat(64)
const M: Manifest = {
  app: 'gods-fam-sion',
  version: '0.2.0',
  date: '2027-01-01',
  notes: 'pruebas',
  resKey: h('a'),
  asar: { name: 'app-0.2.0.asar.gz', size: 100, sha256: h('b') },
  full: { name: 'GodsFamSion-0.2.0-instalar.exe', size: 1000, sha256: h('c') }
}

describe('actualizaciones', () => {
  it('compara versiones', () => {
    expect(cmpVersion('0.10.0', '0.9.9')).toBeGreaterThan(0)
    expect(cmpVersion('1.0.0', '1.0.0')).toBe(0)
  })
  it('pequeña si los recursos son los mismos; completa si cambian; nada si ya está al día', () => {
    expect(pickUpdate(M, '0.1.0', h('a'))?.kind).toBe('small')
    expect(pickUpdate(M, '0.1.0', h('d'))?.kind).toBe('full')
    expect(pickUpdate(M, '0.1.0', null)?.kind).toBe('full')
    expect(pickUpdate(M, '0.2.0', h('a'))).toBeNull()
  })
  it('solo descarga de GitHub por https', () => {
    expect(hostAllowed('https://github.com/x')).toBe(true)
    expect(hostAllowed('https://release-assets.githubusercontent.com/x')).toBe(true)
    expect(hostAllowed('http://github.com/x')).toBe(false)
    expect(hostAllowed('https://github.com.malo.es/x')).toBe(false)
  })
  it('acepta solo manifiestos firmados con la clave buena', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519')
    const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
    const manifest = JSON.stringify(M)
    const sig = sign(null, Buffer.from(manifest), privateKey).toString('base64')
    expect(verifyManifest(JSON.stringify({ manifest, sig }), pub)?.version).toBe('0.2.0')
    // cambiado después de firmar → rechazado
    expect(verifyManifest(JSON.stringify({ manifest: manifest.replace('0.2.0', '9.9.9'), sig }), pub)).toBeNull()
    // firmado con otra clave (la de verdad del programa no coincide) → rechazado
    expect(verifyManifest(JSON.stringify({ manifest, sig }))).toBeNull()
  })
})
