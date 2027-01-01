/**
 * Órdenes pendientes (1-1-2027, petición del usuario: «en 20 segundos pon el logo en GOD'S FAM» contestaba «sí» y no
 * lo hacía). Cada orden se guarda con su hora en pendientes.json (sobrevive a cerrar S.I.O.N.) y, al llegar la hora,
 * se le pasa a S.I.O.N. como si el usuario la dijera en ese momento: así pasa por todo lo de siempre (IA, GOD'S FAM,
 * permisos y comprobaciones) y el resultado se le dice en voz alta.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

export interface Pending {
  id: string
  text: string
  at: number
  createdAt: number
}

export class Scheduler {
  private items: Pending[] = []
  private timers = new Map<string, NodeJS.Timeout>()

  constructor(
    private file: string,
    private fire: (p: Pending) => void,
    private now: () => number = Date.now
  ) {}

  /** Carga lo guardado. Lo que tocaba mientras S.I.O.N. estaba cerrado NO se hace tarde: se devuelve para avisar. */
  load(): Pending[] {
    let list: Pending[] = []
    try {
      if (existsSync(this.file)) list = (JSON.parse(readFileSync(this.file, 'utf8')) as Pending[]).filter((p) => p && typeof p.text === 'string' && typeof p.at === 'number')
    } catch {
      list = []
    }
    const late = list.filter((p) => p.at < this.now() - 60_000)
    this.items = list.filter((p) => !late.includes(p))
    for (const p of this.items) this.arm(p)
    if (late.length) this.save()
    return late
  }

  add(text: string, at: number): Pending {
    const p: Pending = { id: Math.random().toString(36).slice(2, 10), text: text.trim(), at, createdAt: this.now() }
    this.items.push(p)
    this.items.sort((a, b) => a.at - b.at)
    this.arm(p)
    this.save()
    return p
  }

  list(): Pending[] {
    return [...this.items]
  }

  /** Quita una (por id) o todas. Devuelve cuántas se han quitado. */
  cancel(id?: string): number {
    const out = id ? this.items.filter((p) => p.id === id) : [...this.items]
    for (const p of out) {
      clearTimeout(this.timers.get(p.id))
      this.timers.delete(p.id)
    }
    this.items = this.items.filter((p) => !out.includes(p))
    this.save()
    return out.length
  }

  private arm(p: Pending) {
    const run = () => {
      this.timers.delete(p.id)
      // los temporizadores de Node no pasan de ~24 días: si queda más, se vuelve a esperar
      if (p.at - this.now() > 1000) return this.arm(p)
      this.items = this.items.filter((x) => x.id !== p.id)
      this.save()
      this.fire(p)
    }
    this.timers.set(p.id, setTimeout(run, Math.min(Math.max(0, p.at - this.now()), 2_000_000_000)))
  }

  private save() {
    try {
      const tmp = this.file + '.tmp'
      writeFileSync(tmp, JSON.stringify(this.items, null, 1))
      renameSync(tmp, this.file)
    } catch {
      /* sin disco: siguen en memoria */
    }
  }
}
