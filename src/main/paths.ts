import { app } from 'electron'
import { join } from 'node:path'

/** Datos del usuario en %APPDATA%\GodsFamSion (separados de la instalación). GODSFAMSION_DATA_DIR lo cambia (pruebas). */
export function dataDir(): string {
  if (process.env.GODSFAMSION_DATA_DIR) return process.env.GODSFAMSION_DATA_DIR
  const base = process.env.APPDATA ?? join(process.env.HOME ?? '.', '.config')
  return join(base, 'GodsFamSion')
}

/**
 * Carpeta de recursos (scripts de Windows, voz, modelo de «Oye Sion», fuentes, iconos).
 * En desarrollo: <proyecto>/resources. Instalado: <instalación>/resources/res (fuera del .asar, se copian con extraResources).
 */
export function resDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'res') : join(app.getAppPath(), 'resources')
}
