import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { SettingsSchema, type Settings } from '@shared/settings'
import { byId, keyShared, KeyEntriesSchema, mergeByAt, normPrefs, prefsChanged, sameEntries, SharedSchema, stampKeys, stampPrefs, type KeyEntry, type KeyStamps, type Pref, type Shared, type Vault } from '@shared/share'
import { NO_KEY, Serial, syncError, type CfKv, type SyncState } from './memorySync'

/**
 * Ajustes y claves compartidos por el almacén de Cloudflare de su cuenta (valor «ajustes»). Los ajustes van tal cual;
 * las claves, cifradas con AES-256-GCM y una clave sacada de la contraseña del usuario (scrypt): sin la contraseña
 * nadie puede leerlas, tampoco Cloudflare. La contraseña se guarda en este PC cifrada por Windows (secreto «vault.pass»).
 */
export interface SecretsLike {
  names(): string[]
  get(name: string): string | null
  set(name: string, value: string): void
  remove(name: string): void
}
export const WRONG_PASS = 'La contraseña no es la misma que puso en el otro PC: las claves no se han compartido.'
/** SION_SHARE_KV solo para pruebas con la cuenta real: así no tocan la configuración compartida de verdad */
const KV_NAME = process.env.SION_SHARE_KV || 'ajustes'

function vaultKey(pass: string, salt: Buffer): Buffer {
  return scryptSync(pass.normalize('NFC'), salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
}
export function sealVault(entries: Record<string, KeyEntry>, pass: string, saltB64?: string): Vault {
  const salt = saltB64 ? Buffer.from(saltB64, 'base64') : randomBytes(16)
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', vaultKey(pass, salt), iv)
  const data = Buffer.concat([c.update(JSON.stringify(entries), 'utf8'), c.final()])
  return { salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') }
}
/** null = contraseña equivocada (o caja estropeada) */
export function openVault(v: Vault, pass: string): Record<string, KeyEntry> | null {
  try {
    const d = createDecipheriv('aes-256-gcm', vaultKey(pass, Buffer.from(v.salt, 'base64')), Buffer.from(v.iv, 'base64'))
    d.setAuthTag(Buffer.from(v.tag, 'base64'))
    const text = Buffer.concat([d.update(Buffer.from(v.data, 'base64')), d.final()]).toString('utf8')
    return KeyEntriesSchema.parse(JSON.parse(text))
  } catch {
    return null
  }
}
const hash = (v: string) => createHash('sha256').update('sion-clave:' + v).digest('base64').slice(0, 22)

export interface ShareState {
  prefs: SyncState
  keys: SyncState
  hasPass: boolean
}

export class ShareSync {
  prefsState: SyncState = { kind: 'off', why: 'Aún no se ha sincronizado.' }
  keysState: SyncState = { kind: 'off', why: 'Falta su contraseña para compartir las claves.' }
  private local: Pref[] = []
  private serial = new Serial(() => this.doSync())
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(
    private file: string,
    private kv: CfKv,
    private settings: () => Settings,
    /** ajustes que han llegado del otro PC: ya están puestos en el objeto de ajustes; hay que guardarlos y avisar */
    private applied: (sections: string[]) => void,
    private secrets: SecretsLike,
    private onChange: () => void = () => {}
  ) {
    try {
      if (existsSync(file)) this.local = SharedSchema.parse(JSON.parse(readFileSync(file, 'utf8'))).prefs
    } catch {
      this.local = []
    }
  }

  state(): ShareState {
    return { prefs: this.prefsState, keys: this.keysState, hasPass: !!this.secrets.get('vault.pass') }
  }

  private save() {
    const tmp = this.file + '.tmp'
    writeFileSync(tmp, JSON.stringify({ v: 1, prefs: this.local }, null, 1))
    renameSync(tmp, this.file)
  }

  /** se ha guardado algo en este PC: si es algo que viaja, se sube un momento después */
  changed(kind: 'settings' | 'secret', id = ''): void {
    if (kind === 'secret' && !keyShared(id)) return
    if (kind === 'settings' && !prefsChanged(this.settings() as unknown as Record<string, unknown>, this.local)) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.sync(), 2500)
  }

  sync(): Promise<ShareState> {
    return this.serial.run()
  }

  /** ¿vale esta contraseña para las claves que ya hay en Cloudflare? (si aún no hay ninguna, cualquiera vale) */
  async checkPass(pass: string): Promise<{ ok: true; first: boolean } | { ok: false; error: string }> {
    if (!this.kv.ready()) return { ok: false, error: NO_KEY }
    try {
      const text = await this.kv.get(KV_NAME)
      const remote = text ? SharedSchema.safeParse(JSON.parse(text)) : null
      const vault = remote?.success ? remote.data.vault : undefined
      if (!vault) return { ok: true, first: true }
      return openVault(vault, pass) ? { ok: true, first: false } : { ok: false, error: 'No coincide con la contraseña que puso en su otro PC.' }
    } catch (e) {
      return { ok: false, error: syncError(e, 'la configuración') }
    }
  }

  private async doSync(): Promise<ShareState> {
    const now = Date.now()
    if (!this.kv.ready()) {
      this.prefsState = { kind: 'off', why: NO_KEY }
      return this.state()
    }
    try {
      const text = await this.kv.get(KV_NAME)
      let remote: Shared = { v: 1, prefs: [] }
      if (text) {
        const r = SharedSchema.safeParse(JSON.parse(text))
        if (r.success) remote = r.data
      }
      // ---- ajustes ----
      const s = this.settings() as unknown as Record<string, unknown>
      const mine = byId(stampPrefs(s, this.local, now))
      const merged = mergeByAt(mine, byId(remote.prefs))
      const changed: string[] = []
      for (const [id, p] of Object.entries(merged)) {
        if (p === mine[id] || JSON.stringify(p.value) === JSON.stringify(s[id])) continue
        const shape = (SettingsSchema.shape as Record<string, { safeParse(v: unknown): { success: boolean; data?: unknown } }>)[id]
        const ok = shape?.safeParse(p.value)
        if (!ok?.success) {
          merged[id] = mine[id] // de una versión más nueva que esta: se deja lo de este PC sin tocar
          continue
        }
        s[id] = ok.data
        changed.push(id)
      }
      this.local = Object.values(merged).filter((p) => p.id in mine)
      this.save()
      if (changed.length) this.applied(changed)
      // ---- claves (solo con la contraseña) ----
      let vault = remote.vault
      const pass = this.secrets.get('vault.pass')
      if (!pass) this.keysState = { kind: 'off', why: 'Falta su contraseña para compartir las claves.' }
      else {
        const values: Record<string, string> = {}
        for (const id of this.secrets.names()) {
          if (!keyShared(id)) continue
          const v = this.secrets.get(id)
          if (v) values[id] = v
        }
        let stamps: KeyStamps = {}
        try {
          stamps = JSON.parse(this.secrets.get('vault.stamps') ?? '{}') as KeyStamps
        } catch {
          stamps = {}
        }
        const local = stampKeys(values, stamps, now, hash)
        const theirs = vault ? openVault(vault, pass) : {}
        if (!theirs) this.keysState = { kind: 'error', why: WRONG_PASS, at: now }
        else {
          const all = mergeByAt(local.entries, theirs)
          let keysChanged = false
          for (const [id, e] of Object.entries(all)) {
            if (e === local.entries[id]) continue
            const had = local.entries[id]
            if (e.del) {
              if (had && !had.del) this.secrets.remove(id)
              local.stamps[id] = { at: e.at, h: '', del: true }
            } else if (e.v !== undefined) {
              if (!had || had.del || had.v !== e.v) {
                this.secrets.set(id, e.v)
                keysChanged = true
              }
              local.stamps[id] = { at: e.at, h: hash(e.v) }
            }
          }
          this.secrets.set('vault.stamps', JSON.stringify(local.stamps))
          // aunque aún no haya claves, la caja se sube: así los otros PCs comprueban que la contraseña es la misma
          if (!vault || !sameEntries(all, theirs)) vault = sealVault(all, pass, vault?.salt)
          if (keysChanged) this.onChange()
          this.keysState = { kind: 'ok', at: now }
        }
      }
      const out: Shared = { v: 1, prefs: normPrefs(this.local), vault }
      const before: Shared = { v: 1, prefs: normPrefs(remote.prefs), vault: remote.vault }
      if (JSON.stringify(out) !== JSON.stringify(before)) await this.kv.put(KV_NAME, JSON.stringify(out), 'la configuración')
      this.prefsState = { kind: 'ok', at: now }
    } catch (e) {
      this.prefsState = { kind: 'error', why: syncError(e, 'la configuración'), at: now }
      if (this.secrets.get('vault.pass') && this.keysState.kind !== 'error') this.keysState = { kind: 'error', why: this.prefsState.why, at: now }
    }
    this.onChange()
    return this.state()
  }
}
