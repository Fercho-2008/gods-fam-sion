import { join } from 'node:path'

/** Datos del usuario en %APPDATA%\GodsFamSion (separados de la instalación). GODSFAMSION_DATA_DIR lo cambia (pruebas). */
export function dataDir(): string {
  if (process.env.GODSFAMSION_DATA_DIR) return process.env.GODSFAMSION_DATA_DIR
  const base = process.env.APPDATA ?? join(process.env.HOME ?? '.', '.config')
  return join(base, 'GodsFamSion')
}
