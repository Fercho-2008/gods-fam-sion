/**
 * Actualizaciones de S.I.O.N. (reglas puras, sin Electron: se prueban con vitest).
 * - El aviso de versión nueva es un manifiesto JSON firmado con Ed25519 (clave privada solo en el PC del autor).
 * - Actualización PEQUEÑA: solo el programa (app.asar, unos MB) si los recursos pesados (Python, modelo, scripts)
 *   no han cambiado: se comprueba con `resKey` (huella de la carpeta res).
 * - Actualización COMPLETA: el instalador, cuando cambian los recursos.
 */
import { z } from 'zod'

export const REPO = 'Fercho-2008/gods-fam-sion'
/** Siempre apunta a la última versión publicada (sin API de GitHub ni límites de consultas). */
export const FEED_URL = `https://github.com/${REPO}/releases/latest/download/sion-update.json`
export const ASSET_BASE = (v: string) => `https://github.com/${REPO}/releases/download/v${v}/`

const FileZ = z.object({ name: z.string().regex(/^[\w.-]+$/), size: z.number().int().positive(), sha256: z.string().regex(/^[0-9a-f]{64}$/) })
export const ManifestZ = z.object({
  app: z.literal('gods-fam-sion'),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  date: z.string(),
  notes: z.string().max(2000).default(''),
  resKey: z.string().regex(/^[0-9a-f]{64}$/),
  asar: FileZ,
  full: FileZ
})
export type Manifest = z.infer<typeof ManifestZ>
/** Lo que se publica: el manifiesto como texto exacto + su firma (base64). */
export const SignedZ = z.object({ manifest: z.string().max(10_000), sig: z.string().max(200) })

export function cmpVersion(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0)
  return 0
}

/** Qué hay que descargar: nada, solo el programa o el instalador completo. */
export function pickUpdate(m: Manifest, current: string, myResKey: string | null): null | { kind: 'small' | 'full'; file: Manifest['asar'] } {
  if (cmpVersion(m.version, current) <= 0) return null
  return myResKey && myResKey === m.resKey ? { kind: 'small', file: m.asar } : { kind: 'full', file: m.full }
}

/** Solo se descarga de GitHub (y de sus servidores de archivos, adonde redirige). */
export function hostAllowed(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && ['github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com'].includes(u.hostname)
  } catch {
    return false
  }
}
