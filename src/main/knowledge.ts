/**
 * LO QUE S.I.O.N. SABE DE CADA PROGRAMA («modo estudio», petición del usuario del 1-1-2027: que aprenda solo a usar
 * los programas, que lo guarde y que sepa guiarle paso a paso; «si mañana le digo una cosa nueva, que sepa hacerla»).
 *
 * Por programa guarda un pequeño manual en `knowledge/<proceso>.json`:
 * - summary: para qué sirve y cómo está organizado (pantallas, pestañas, menús), escrito por la IA al estudiarlo.
 * - screens: las pantallas/pestañas que vio y los controles de cada una (nombres reales, leídos por dentro).
 * - howtos: cómo se hace cada cosa, en pasos para una persona. De tres fuentes: el manual del propio programa
 *   (GOD'S FAM: su ayuda, leída de GitHub), lo que S.I.O.N. consiguió hacer de verdad («probado») e Internet.
 * El piloto lo lee antes de actuar (así una orden nueva se resuelve con lo aprendido) y el modo guía lo usa para explicar.
 * La carpeta va dentro de los datos de S.I.O.N., así que se copia y sincroniza con el resto de la memoria.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type HowToSource = 'manual' | 'probado' | 'internet'
export interface HowTo { goal: string; steps: string[]; source: HowToSource; at: string; uses?: number }
export interface Screen { name: string; controls: string[] }
export interface AppKnowledge { app: string; proc: string; updatedAt: string; summary: string; screens: Screen[]; howtos: HowTo[]; sources: string[] }

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
const STOP = new Set('el la los las un una unos unas de del al a en y o que se lo le como para por con mi su sus me es esto eso este esta hacer hace pon poner quiero'.split(' '))
const words = (s: string) => norm(s).split(' ').filter((w) => w.length > 2 && !STOP.has(w))
/** raíz corta (sin plurales ni terminaciones verbales comunes) para comparar «programa»/«programar», «vídeos»/«vídeo» */
const root = (w: string) => w.replace(/(aciones|acion|ando|iendo|ados|adas|ado|ada|ar|er|ir|es|s)$/, '').slice(0, 7)

/**
 * Cuánto de lo que se PIDE (a) cubre lo que se sabe (b): palabras de `a` que están en `b`, por raíz. 0…1.
 * Se mide sobre lo pedido (1-1-2027: «programar un vídeo con Kairós» casaba con «Poner un vídeo» solo por «vídeo»).
 */
export function similarity(a: string, b: string): number {
  const A = new Set(words(a).map(root))
  const B = new Set(words(b).map(root))
  if (!A.size || !B.size) return 0
  let n = 0
  for (const w of A) if (B.has(w)) n++
  return n / A.size
}

/** Texto de la ayuda de GOD'S FAM (src/shared/sion/help.ts) → cómo-se-hace. Solo lee cadenas: nunca ejecuta el código. */
export function parseGodsFamHelp(src: string): { about: string; howtos: { goal: string; steps: string[] }[] } {
  const lit = /'((?:[^'\\]|\\.)*)'/g
  const join = (chunk: string) => [...chunk.matchAll(lit)].map((m) => m[1].replace(/\\'/g, "'").replace(/\\n/g, ' ')).join('')
  const about = /HELP_ABOUT\s*=\s*((?:'(?:[^'\\]|\\.)*'\s*\+?\s*)+)/.exec(src)
  const howtos: { goal: string; steps: string[] }[] = []
  const re = /title:\s*'((?:[^'\\]|\\.)*)'[\s\S]*?steps:\s*((?:'(?:[^'\\]|\\.)*'\s*\+?\s*)+)/g
  for (const m of src.matchAll(re)) {
    const text = join(m[2]).trim()
    // una frase por paso (la ayuda está escrita en frases cortas)
    const steps = text.split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿«(])/).map((s) => s.trim()).filter(Boolean)
    if (steps.length) howtos.push({ goal: m[1].replace(/\\'/g, "'"), steps })
  }
  return { about: about ? join(about[1]) : '', howtos }
}

export class Knowledge {
  constructor(private dir: string) {}

  private file(proc: string) {
    return join(this.dir, `${norm(proc).replace(/ /g, '-') || 'programa'}.json`)
  }
  get(proc: string): AppKnowledge | null {
    try {
      const f = this.file(proc)
      return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as AppKnowledge) : null
    } catch {
      return null
    }
  }
  list(): AppKnowledge[] {
    if (!existsSync(this.dir)) return []
    return readdirSync(this.dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => {
        try {
          return JSON.parse(readFileSync(join(this.dir, f), 'utf8')) as AppKnowledge
        } catch {
          return null
        }
      })
      .filter((k): k is AppKnowledge => !!k)
  }
  forget(proc: string): boolean {
    const f = this.file(proc)
    if (!existsSync(f)) return false
    rmSync(f)
    return true
  }
  save(k: AppKnowledge): void {
    mkdirSync(this.dir, { recursive: true })
    k.updatedAt = new Date().toISOString()
    // que no crezca sin fin: lo más usado y lo más reciente primero
    k.howtos = k.howtos.sort((a, b) => (b.uses ?? 0) - (a.uses ?? 0) || b.at.localeCompare(a.at)).slice(0, 200)
    k.screens = k.screens.slice(0, 40)
    const f = this.file(k.proc)
    writeFileSync(f + '.tmp', JSON.stringify(k, null, 1))
    renameSync(f + '.tmp', f)
  }
  /** El manual de ese programa, o uno vacío para empezar a llenarlo. */
  open(proc: string, app: string): AppKnowledge {
    return this.get(proc) ?? { app, proc, updatedAt: '', summary: '', screens: [], howtos: [], sources: [] }
  }
  /** Apunta cómo se hace algo (si ya había uno para lo mismo, lo sustituye: lo probado manda sobre el manual). */
  addHowTo(proc: string, app: string, goal: string, steps: string[], source: HowToSource): void {
    if (!steps.length) return
    const k = this.open(proc, app)
    const i = k.howtos.findIndex((h) => norm(h.goal) === norm(goal))
    const neu: HowTo = { goal, steps: steps.slice(0, 20), source, at: new Date().toISOString(), uses: 1 }
    if (i >= 0) {
      if (k.howtos[i].source === 'probado' && source !== 'probado') return
      neu.uses = (k.howtos[i].uses ?? 0) + 1
      k.howtos[i] = neu
    } else k.howtos.push(neu)
    this.save(k)
  }
  /** Los cómo-se-hace que más se parecen a lo que se pide. */
  relevant(proc: string, goal: string, max = 4): HowTo[] {
    const k = this.get(proc)
    if (!k) return []
    return k.howtos
      .map((h) => ({ h, s: similarity(goal, h.goal) + (h.source === 'probado' ? 0.15 : 0) }))
      .filter((x) => x.s >= 0.5)
      .sort((a, b) => b.s - a.s)
      .slice(0, max)
      .map((x) => x.h)
  }
  /** Lo que se le pasa a la IA (piloto o guía): resumen, pantallas y lo más parecido que ya sabe hacer. Corto. */
  context(proc: string, goal: string): string {
    const k = this.get(proc)
    if (!k) return ''
    const parts: string[] = []
    if (k.summary) parts.push(k.summary.slice(0, 1500))
    if (k.screens.length) parts.push('Pantallas y pestañas: ' + k.screens.map((s) => `${s.name} (${s.controls.slice(0, 12).join(', ')})`).join(' · ').slice(0, 1500))
    const rel = this.relevant(proc, goal)
    if (rel.length) parts.push('Cómo se hacen cosas parecidas:\n' + rel.map((h) => `- ${h.goal} [${h.source}]: ${h.steps.join(' → ')}`).join('\n').slice(0, 2000))
    return parts.join('\n')
  }
}
