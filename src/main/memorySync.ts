import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { emptyMemory, mergeMemory, MemorySchema, sameMemory, type Memory } from '@shared/memory'

/**
 * La memoria en este PC (memoria.json) y compartida por el almacén gratuito de Cloudflare (Workers KV) de la cuenta
 * del usuario, con la misma clave que el oído. Sin Internet sigue funcionando con la copia de este PC y sube los cambios
 * al volver. Nunca se borra nada al juntar: gana el cambio más reciente de cada elemento (mergeMemory).
 */
type Fetch = typeof fetch
export interface CfKey {
  account: string
  token: string
}
export type SyncState =
  | { kind: 'off'; why: string }
  | { kind: 'ok'; at: number }
  | { kind: 'error'; why: string; at: number }

const API = 'https://api.cloudflare.com/client/v4/accounts/'
const NS_TITLE = 'sion-memoria'
const KEY = 'memoria'

export class MemoryStore {
  memory: Memory = emptyMemory()
  state: SyncState = { kind: 'off', why: 'Aún no se ha sincronizado.' }
  private nsId = ''
  private running: Promise<SyncState> | null = null
  private again = false
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(
    private file: string,
    private key: () => CfKey | null,
    private f: Fetch = fetch,
    private onChange: () => void = () => {}
  ) {
    try {
      if (existsSync(file)) this.memory = MemorySchema.parse(JSON.parse(readFileSync(file, 'utf8')))
    } catch {
      // archivo estropeado: se guarda aparte (no se pierde) y se empieza con la copia de Cloudflare
      try {
        renameSync(file, file + '.estropeado-' + Date.now())
      } catch {
        /* nada */
      }
    }
  }

  private save() {
    const tmp = this.file + '.tmp'
    writeFileSync(tmp, JSON.stringify(this.memory, null, 1))
    renameSync(tmp, this.file)
  }

  /** cambia la memoria de este PC, la guarda y la sube (un momento después, por si hay más cambios seguidos) */
  update(fn: (m: Memory) => Memory): Memory {
    this.memory = fn(this.memory)
    this.save()
    this.onChange()
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.sync(), 1500)
    return this.memory
  }

  private async cf(path: string, init: RequestInit = {}): Promise<Response> {
    const k = this.key()!
    const ac = new AbortController()
    const t = setTimeout(() => ac.abort(), 15_000)
    try {
      return await this.f(API + k.account + path, { ...init, headers: { Authorization: `Bearer ${k.token}`, ...(init.headers ?? {}) }, signal: ac.signal })
    } finally {
      clearTimeout(t)
    }
  }

  private async namespace(): Promise<string> {
    if (this.nsId) return this.nsId
    const r = await this.cf('/storage/kv/namespaces?per_page=100')
    if (r.status === 401 || r.status === 403) throw new Error(PERM)
    if (!r.ok) throw new Error(`Cloudflare respondió ${r.status}.`)
    const list = ((await r.json()) as { result?: { id: string; title: string }[] }).result ?? []
    const hit = list.find((n) => n.title === NS_TITLE)
    if (hit) return (this.nsId = hit.id)
    const c = await this.cf('/storage/kv/namespaces', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: NS_TITLE }) })
    if (c.status === 401 || c.status === 403) throw new Error(PERM)
    const j = (await c.json()) as { success?: boolean; result?: { id: string } }
    if (!c.ok || !j.result?.id) throw new Error(`No he podido crear el almacén en Cloudflare (${c.status}).`)
    return (this.nsId = j.result.id)
  }

  /** baja la copia de Cloudflare, la junta con la de este PC y sube el resultado si hace falta */
  sync(): Promise<SyncState> {
    if (this.running) {
      this.again = true
      return this.running
    }
    this.running = this.doSync().finally(() => {
      this.running = null
      if (this.again) {
        this.again = false
        void this.sync()
      }
    })
    return this.running
  }

  private async doSync(): Promise<SyncState> {
    if (!this.key()) return (this.state = { kind: 'off', why: 'Solo en este PC: falta la clave de Cloudflare (Ajustes → Oído de Cloudflare).' })
    const now = Date.now()
    try {
      const ns = await this.namespace()
      const path = `/storage/kv/namespaces/${ns}/values/${KEY}`
      const g = await this.cf(path)
      if (g.status === 401 || g.status === 403) throw new Error(PERM)
      let remote = emptyMemory()
      if (g.ok) {
        try {
          remote = MemorySchema.parse(JSON.parse(await g.text()))
        } catch {
          /* copia de Cloudflare ilegible: la de este PC la sustituye */
        }
      } else if (g.status !== 404) throw new Error(`Cloudflare respondió ${g.status}.`)
      const merged = mergeMemory(this.memory, remote)
      if (!sameMemory(merged, this.memory)) {
        this.memory = merged
        this.save()
        this.onChange()
      }
      if (!sameMemory(merged, remote)) {
        // formato que documenta Cloudflare para escribir un valor: formulario con «value» y «metadata»
        const put = () => {
          const fd = new FormData()
          fd.append('value', JSON.stringify(merged))
          fd.append('metadata', '{}')
          return this.cf(path, { method: 'PUT', body: fd })
        }
        let p = await put()
        // un almacén recién creado tarda unos segundos en estar disponible en todas partes
        for (let i = 0; i < 3 && p.status === 404; i++) {
          await new Promise((r) => setTimeout(r, 2000))
          p = await put()
        }
        if (p.status === 401 || p.status === 403) throw new Error(PERM)
        if (!p.ok) {
          const detail = await p.text().catch(() => '')
          const msg = detail.match(/"message":"([^"]{1,120})"/)?.[1]
          throw new Error(`No he podido subir la memoria (${p.status}${msg ? ': ' + msg : ''}).`)
        }
      }
      return (this.state = { kind: 'ok', at: now })
    } catch (e) {
      const why = e instanceof Error ? (e.name === 'AbortError' ? 'Cloudflare no contesta.' : /fetch failed/i.test(e.message) ? 'Sin Internet: la memoria sigue en este PC y se compartirá al volver.' : e.message) : String(e)
      return (this.state = { kind: 'error', why, at: now })
    }
  }
}

export const PERM = 'La clave de Cloudflare no tiene permiso para el almacén (Workers KV). Hay que añadírselo en Cloudflare.'
