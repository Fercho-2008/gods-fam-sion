import { createPublicKey, verify } from 'node:crypto'
import { ManifestZ, SignedZ, type Manifest } from '@shared/update'
import { UPDATE_PUBLIC_KEY } from './updateKey'

/** Comprueba la firma del manifiesto con la clave pública que va dentro del programa. */
export function verifyManifest(text: string, keyB64 = UPDATE_PUBLIC_KEY): Manifest | null {
  try {
    const s = SignedZ.parse(JSON.parse(text))
    const key = createPublicKey({ key: Buffer.from(keyB64, 'base64'), format: 'der', type: 'spki' })
    if (!verify(null, Buffer.from(s.manifest, 'utf8'), key, Buffer.from(s.sig, 'base64'))) return null
    return ManifestZ.parse(JSON.parse(s.manifest))
  } catch {
    return null
  }
}
