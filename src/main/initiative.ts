/**
 * Motor de iniciativa en marcha (Fase E): cada 20 s junta los motivos (vigilante, pendientes de la memoria, tiempo en
 * un programa, saludo, charla), decide con reglas fijas (src/shared/initiative.ts) y, si toca, pide a la IA que redacte
 * la frase. Sin IA se dice el texto de respaldo (la charla, no: sin IA no hay charla).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import {
  CHAT_GAP,
  DRAFT_SYSTEM,
  USEFUL_GAP,
  chatReason,
  cleanDraft,
  decide,
  emptyInit,
  greetReason,
  helpReason,
  isRepeat,
  pendingReason,
  rollDay,
  said,
  trackFg,
  type FgTrack,
  type InitLevel,
  type InitState,
  type Reason
} from '@shared/initiative'
import { today } from '@shared/settings'

export interface InitDeps {
  file: string
  /** cuánto esperar tras arrancar antes de recordar pendientes (2 min; las pruebas lo acortan) */
  warmMs?: number
  level(): InitLevel
  help(): { on: boolean; minutes: number }
  /** S.I.O.N. escuchando / pensando / hablando (lo dice la ventana) */
  busy(): boolean
  away(): boolean
  lastTalk(): number
  /** pendientes de la memoria apuntados ANTES de hoy */
  pending(): { id: string; text: string; at: number }[]
  /** la IA redacta (null si no hay IA ahora) */
  draft(system: string, user: string): Promise<string | null>
  /** lo que se sabe para redactar bien (memoria relevante y entorno) */
  context(facts: string): string
  humor(): string
  speak(text: string, r: Reason): void
  log(r: Reason, text: string | null, why: string): void
}

const StateZ = z.object({ day: z.string(), lastUseful: z.number(), lastChat: z.number(), said: z.record(z.string(), z.number()) })

export class Initiative {
  private queue: Reason[] = []
  private st: InitState
  private timer: NodeJS.Timeout | null = null
  private fg: FgTrack = { app: null, since: Date.now(), title: '' }
  private fgTitle = ''
  private fgProc = ''
  /** lo último que dijo por su cuenta (la charla no vuelve sobre ello) */
  private recent: string[] = []
  private started = Date.now()
  private running = false
  /** solo pruebas: acorta las esperas (SION_INIT_SCALE=0.01 → Normal cada 6 s) */
  private scale = Math.min(1, Number(process.env.SION_INIT_SCALE) || 1)

  constructor(private d: InitDeps) {
    let s: InitState = emptyInit(today())
    try {
      if (existsSync(d.file)) s = StateZ.parse(JSON.parse(readFileSync(d.file, 'utf8')))
    } catch {
      /* estado estropeado: se empieza de cero */
    }
    this.st = rollDay(s, today())
  }

  start(): void {
    this.timer = setInterval(() => void this.tick(), this.scale < 1 ? 5000 : 20_000)
    this.timer.unref()
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  push(r: Reason): void {
    if (this.queue.some((q) => q.key === r.key)) return
    this.queue.push(r)
    // lo urgente no espera a la vuelta: se intenta ya
    if (r.priority === 'urgente') void this.tick()
  }

  /** La ventana que tiene delante (del vigilante). */
  foreground(proc: string, title: string, own: boolean): void {
    if (!own) {
      this.fgTitle = title
      this.fgProc = proc
    }
    this.fg = trackFg(this.fg, proc, title, own, Date.now())
  }

  /** Para pruebas y para el panel: estado actual. */
  status(): { level: InitLevel; queue: number; lastUseful: number } {
    return { level: this.d.level(), queue: this.queue.length, lastUseful: this.st.lastUseful }
  }

  private save(): void {
    try {
      writeFileSync(this.d.file, JSON.stringify(this.st))
    } catch {
      /* no se pudo guardar: como mucho repetirá algo tras reiniciar */
    }
  }

  private gather(now: number): void {
    const level = this.d.level()
    const h = this.d.help()
    if (h.on) {
      const r = helpReason(this.fg, h.minutes, now)
      if (r && !isRepeat(r, this.st, now)) this.push(r)
    }
    // pendientes de otros días, pasados 2 min desde que arrancó
    // (después del saludo; y nada que ya haya dicho hoy, para que no tape a lo demás)
    if (this.st.said.saludo && now - this.started > (this.d.warmMs ?? 2 * 60_000)) for (const f of this.d.pending()) { const r = pendingReason(f, now); if (!isRepeat(r, this.st, now)) this.push(r) }
    // saludo: una vez al día, al verle por primera vez
    if (!this.st.said.saludo && now - this.started > Math.min(20_000, this.d.warmMs ?? 20_000) && !this.d.away()) this.push(greetReason(new Date(now).getHours(), now))
    // charla: solo se prepara cuando de verdad podría tocar (así no se gasta IA)
    if (level !== 'apagada' && this.st.said.saludo && now - this.st.lastChat >= CHAT_GAP[level] * this.scale && now - this.st.lastUseful >= USEFUL_GAP[level] * this.scale && !this.d.away() && !this.queue.some((q) => q.priority !== 'charla')) this.push(chatReason(this.fg, this.fgTitle, now, this.recent, this.fgProc))
  }

  async tick(): Promise<void> {
    if (this.running) return
    this.running = true
    try {
      const now = Date.now()
      this.st = rollDay(this.st, today(new Date(now)))
      this.gather(now)
      this.queue = this.queue.filter((r) => r.expires > now && !isRepeat(r, this.st, now))
      const r = decide(this.queue, this.st, { busy: this.d.busy(), away: this.d.away(), lastTalk: this.d.lastTalk() }, this.d.level(), now, this.scale)
      if (!r) return
      this.queue = this.queue.filter((q) => q !== r)
      const humor = r.priority === 'urgente' ? 'Sin bromas.' : `Humor: ${this.d.humor()}.`
      // la fecha y la hora de verdad (sin ella la IA se inventa el día); como mucho 25 s redactando
      const when = new Date().toLocaleString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      const draft = this.d.draft(DRAFT_SYSTEM, `AHORA: ${when}.\nMOTIVO (${r.kind}): ${r.facts}\n${humor}\n\n${this.d.context(r.facts)}`).catch(() => null)
      const text = cleanDraft(await Promise.race([draft, new Promise<null>((res) => setTimeout(() => res(null), 25_000))])) ?? (r.fallback || null)
      // mientras redactaba puede haber empezado a hablar él: se deja para la próxima vuelta (salvo la charla, que caduca)
      if (this.d.busy()) {
        if (r.priority !== 'charla') this.queue.push(r)
        this.d.log(r, text, 'esperando: estaba ocupado')
        return
      }
      this.st = said(this.st, r, Date.now())
      this.save()
      if (!text) return this.d.log(r, null, 'sin nada que valga la pena decir')
      this.d.speak(text, r)
      this.recent = [...this.recent, text].slice(-4)
      this.d.log(r, text, 'dicho')
    } finally {
      this.running = false
    }
  }
}
