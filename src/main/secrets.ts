import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

/**
 * Claves de API guardadas CIFRADAS (en Windows, safeStorage usa DPAPI: solo su usuario de Windows en este PC
 * puede descifrarlas). Nunca se escriben en claro, nunca se envían a la interfaz completas y nunca van al repositorio.
 */
export interface Cipher {
  available(): boolean
  encrypt(text: string): Buffer
  decrypt(data: Buffer): string
}

export class SecretStore {
  private data: Record<string, string> = {}
  constructor(
    private file: string,
    private cipher: Cipher,
    /** se ha guardado o quitado una clave (para compartirla con los otros PCs) */
    public onChange: (name: string) => void = () => {}
  ) {
    if (existsSync(file)) {
      try {
        this.data = JSON.parse(readFileSync(file, 'utf8'))
      } catch {
        this.data = {}
      }
    }
  }

  set(name: string, value: string): void {
    if (!this.cipher.available()) throw new Error('El cifrado de Windows no está disponible: no se guarda la clave.')
    const v = value.trim()
    if (!v) return this.remove(name)
    this.data[name] = this.cipher.encrypt(v).toString('base64')
    this.save()
    this.onChange(name)
  }

  get(name: string): string | null {
    const v = this.data[name]
    if (!v) return null
    try {
      return this.cipher.decrypt(Buffer.from(v, 'base64'))
    } catch {
      return null
    }
  }

  names(): string[] {
    return Object.keys(this.data)
  }

  has(name: string): boolean {
    return this.get(name) !== null
  }

  /** Para enseñar en pantalla: solo los 4 últimos caracteres. */
  hint(name: string): string | null {
    const v = this.get(name)
    return v ? `••••${v.slice(-4)}` : null
  }

  remove(name: string): void {
    if (!(name in this.data)) return
    delete this.data[name]
    this.save()
    this.onChange(name)
  }

  private save(): void {
    const tmp = this.file + '.tmp'
    writeFileSync(tmp, JSON.stringify(this.data, null, 1))
    renameSync(tmp, this.file)
  }
}
