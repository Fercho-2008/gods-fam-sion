/**
 * MODO ESTUDIO: S.I.O.N. aprende un programa él solo y lo apunta en su memoria (src/main/knowledge.ts).
 *
 * 1. Lo que el programa cuenta de sí mismo: de GOD'S FAM lee su ayuda y, si hace falta, el código de sus pantallas
 *    en GitHub (repositorio público; solo lee textos, nunca ejecuta nada).
 * 2. Mirar el programa por dentro: lee sus botones y menús y pasa por sus PESTAÑAS para ver qué hay en cada una.
 *    Seguridad: solo elige pestañas (no pulsa botones, no confirma, no borra, no proyecta) y al acabar vuelve a
 *    dejar la pestaña que estaba. Los menús clásicos se leen sin abrirlos.
 * 3. La IA escribe un resumen corto de cómo está organizado. Todo queda guardado para el piloto y para guiar.
 */
import { uiAct, uiSnapshot, MENU_TYPE, type UiEl } from './apps'
import { parseGodsFamHelp, similarity, type Knowledge } from './knowledge'

const GF_REPO = 'Fercho-2008/gods-fam'
export const isGodsFam = (app: string) => /god.?s\s*fam/i.test(app) && !/sion/i.test(app)

export interface StudyDeps {
  knowledge: Knowledge
  think: (system: string, user: string) => Promise<string | null>
  fetchText: (url: string) => Promise<string>
  stop?: () => boolean
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const CONTROL = new Set(['Button', 'MenuItem', 'TabItem', 'Edit', 'ComboBox', 'CheckBox', 'RadioButton', 'Slider', 'ListItem', 'Hyperlink', 'SplitButton', MENU_TYPE])
const controlNames = (els: UiEl[]) => [...new Set(els.filter((e) => e.n && CONTROL.has(e.t) && e.n.length < 60).map((e) => e.n.trim()))]

/** Ayuda de GOD'S FAM desde GitHub → manual (resumen + cómo-se-hace). Devuelve cuántos ha aprendido. */
export async function learnGodsFamHelp(d: StudyDeps, proc: string, app: string): Promise<number> {
  const src = await d.fetchText(`https://raw.githubusercontent.com/${GF_REPO}/main/src/shared/sion/help.ts`)
  const help = parseGodsFamHelp(src)
  const k = d.knowledge.open(proc, app)
  if (help.about && !k.summary) k.summary = help.about
  if (!k.sources.includes('ayuda de GitHub')) k.sources.push('ayuda de GitHub')
  d.knowledge.save(k)
  for (const h of help.howtos) d.knowledge.addHowTo(proc, app, h.goal, h.steps, 'manual')
  return help.howtos.length
}

/** Textos visibles de una pantalla sacados de su código (JSX y cadenas con letras): lo que el usuario ve. */
export function visibleTexts(code: string, max = 3500): string {
  const out = new Set<string>()
  for (const m of code.matchAll(/>\s*([^<>{}\n]{3,80}?)\s*</g)) if (/[a-záéíóúñ]{3}/i.test(m[1])) out.add(m[1].trim())
  for (const m of code.matchAll(/(?:title|label|placeholder|aria-label)=\{?['"`]([^'"`]{3,80})['"`]/g)) out.add(m[1].trim())
  for (const m of code.matchAll(/'([^'\n]{3,80})'/g)) if (/^[¿¡«A-ZÁÉÍÓÚÑ][^=<>{}()\[\];]*$/.test(m[1]) && / /.test(m[1])) out.add(m[1].trim())
  return [...out].join(' | ').slice(0, max)
}

/**
 * Lo que la ayuda no cuenta (p. ej. Kairós, que llegó después): busca en el código de GOD'S FAM las pantallas que
 * más se parecen a lo que se quiere hacer, saca sus textos visibles y la IA escribe los pasos. Se guarda como manual.
 */
export async function learnGodsFamFromCode(d: StudyDeps, proc: string, app: string, goal: string, seen = ''): Promise<string[] | null> {
  const tree = JSON.parse(await d.fetchText(`https://api.github.com/repos/${GF_REPO}/git/trees/main?recursive=1`)) as { tree?: { path: string; type: string }[] }
  const files = (tree.tree ?? [])
    .filter((f) => f.type === 'blob' && /^src\/renderer\/(modules|components)\/.+\.tsx$/.test(f.path))
    .map((f) => ({ path: f.path, s: similarity(goal, f.path.replace(/[/._-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2')) }))
    .filter((f) => f.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 2)
  if (!files.length) return null
  const texts: string[] = []
  for (const f of files) {
    const code = await d.fetchText(`https://raw.githubusercontent.com/${GF_REPO}/main/${f.path}`).catch(() => '')
    if (code) texts.push(`PANTALLA ${f.path.split('/').slice(-2).join('/')}: ${visibleTexts(code)}`)
  }
  if (!texts.length && !seen) return null
  const k = d.knowledge.get(proc)
  const reply = await d.think(
    'Eres S.I.O.N. Escribe los pasos para que una persona consiga el OBJETIVO en GOD\'S FAM. ' +
      (seen
        ? 'MANDA lo que SE VE DE VERDAD en el programa (lista LO QUE SE VE): usa SOLO esos nombres exactos y en el orden en que aparecen (el paso 1 es algo de la PANTALLA PRINCIPAL; lo que sale AL ABRIR un botón va después de abrirlo). Los textos del código solo sirven para entender para qué es cada cosa. '
        : 'Te paso los TEXTOS VISIBLES de sus pantallas sacados de su código: usa los nombres EXACTOS. ') +
      'Responde SOLO con JSON: {"steps":["Pulse «…»","Escriba …"]} (máx. 8 pasos) o {"steps":[]} si no se puede saber. No inventes botones.',
    [`OBJETIVO: ${goal}`, k?.summary ? `RESUMEN: ${k.summary.slice(0, 800)}` : '', seen ? `LO QUE SE VE DE VERDAD:\n${seen}` : '', ...texts].filter(Boolean).join('\n\n')
  )
  const m = reply?.match(/\{[\s\S]*\}/)
  let steps: string[] = []
  try {
    steps = m ? ((JSON.parse(m[0]) as { steps?: unknown }).steps as string[]).filter((s) => typeof s === 'string').slice(0, 8) : []
  } catch {
    steps = []
  }
  if (!steps.length) return null
  d.knowledge.addHowTo(proc, app, goal, steps, 'manual')
  const kk = d.knowledge.open(proc, app)
  if (!kk.sources.includes('código de GitHub')) (kk.sources.push('código de GitHub'), d.knowledge.save(kk))
  return steps
}

/**
 * Mirar DE VERDAD lo que hace falta para un objetivo, con el programa abierto (1-1-2027: el código decía «Se proyecta»
 * y el botón real de Kairós se llama «Programar»). Abre con cuidado lo que más se parece al objetivo (botones que
 * despliegan un panel o menú, pestañas), apunta lo que aparece y lo vuelve a cerrar. Nunca pulsa botones normales.
 * Devuelve el texto para la IA y guarda cada panel visto en la memoria del programa.
 */
export async function exploreFor(d: StudyDeps, h: number, app: string, key: string, goal: string): Promise<string> {
  const base = await uiSnapshot(h).catch(() => [] as UiEl[])
  if (!base.length) return ''
  const sig = (e: UiEl) => `${e.t}|${e.n}`
  const had = new Set(base.map(sig))
  const main = controlNames(base)
  const lines = [`PANTALLA PRINCIPAL (se ve ahora): ${main.slice(0, 90).join(', ')}`]
  const cands = base
    .filter((e) => e.n && e.en && (e.p.includes('E') || e.t === 'TabItem') && e.t !== MENU_TYPE)
    .map((e) => ({ e, s: similarity(goal, e.n) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 2)
  const k = d.knowledge.open(key, app)
  for (const { e } of cands) {
    const tab = e.t === 'TabItem'
    const before = tab ? base.find((t) => t.t === 'TabItem' && /select/i.test(t.s)) : undefined
    const r = await uiAct(h, e, tab ? 'select' : 'expand').catch(() => 'error')
    if (r !== 'ok') continue
    await sleep(1200)
    const now = await uiSnapshot(h).catch(() => [] as UiEl[])
    const fresh = now.filter((x) => x.n && !had.has(sig(x)) && !/^\d[\d:.,\s%°]*$/.test(x.n)).map((x) => `${x.t} «${x.n}»${x.v && !/^\d/.test(x.v) ? ` (=${x.v.slice(0, 30)})` : ''}`)
    const uniq = [...new Set(fresh)].slice(0, 50)
    if (uniq.length) {
      lines.push(`AL ${tab ? 'ELEGIR LA PESTAÑA' : 'ABRIR EL BOTÓN'} «${e.n}» APARECE: ${uniq.join(', ')}`)
      const name = `${tab ? 'Pestaña' : 'Panel'} «${e.n}»`
      k.screens = [...k.screens.filter((s) => s.name !== name), { name, controls: [...new Set(now.filter((x) => x.n && !had.has(sig(x)) && CONTROL.has(x.t)).map((x) => x.n))].slice(0, 40) }]
    }
    // dejarlo como estaba
    if (tab) {
      if (before) await uiAct(h, before, 'select').catch(() => '')
    } else await uiAct(h, e, 'collapse').catch(() => '')
    await sleep(400)
  }
  if (!k.sources.includes('mirándolo por dentro')) k.sources.push('mirándolo por dentro')
  d.knowledge.save(k)
  return lines.join('\n')
}

/** Estudiar un programa abierto (ventana h). Devuelve lo que se le dice al usuario. */
export async function studyProgram(d: StudyDeps, h: number, app: string, proc: string): Promise<{ ok: boolean; say: string }> {
  const parts: string[] = []
  let learned = 0
  if (isGodsFam(app)) {
    learned = await learnGodsFamHelp(d, proc, app).catch(() => 0)
    if (learned) parts.push(`He leído su ayuda en GitHub (${learned} explicaciones)`)
  }
  let base: UiEl[]
  try {
    base = await uiSnapshot(h)
  } catch {
    base = []
  }
  if (!base.length) {
    const k = d.knowledge.open(proc, app)
    d.knowledge.save(k)
    return learned
      ? { ok: true, say: `${parts.join('; ')}. Pero su ventana no deja ver sus botones por dentro: lo que sé es lo que cuenta su ayuda.` }
      : { ok: false, say: `${app} no deja ver sus botones por dentro: no puedo estudiarlo mirándolo. Puedo buscar en Internet cómo se usa si me lo pide.` }
  }
  const screens: { name: string; controls: string[] }[] = [{ name: 'Pantalla principal', controls: controlNames(base) }]
  // pestañas: se elige cada una (no se pulsa nada más) y se mira qué aparece; al acabar se vuelve a la que estaba
  const tabs = base.filter((e) => e.t === 'TabItem' && e.n && e.en).slice(0, 14)
  const before = tabs.find((t) => /select/i.test(t.s))
  const seen = new Set(screens[0].controls)
  for (const tab of tabs) {
    if (d.stop?.()) break
    if (tab === before) continue
    const r = await uiAct(h, tab, 'select').catch(() => 'error')
    if (r !== 'ok') continue
    await sleep(700)
    const now = await uiSnapshot(h).catch(() => [] as UiEl[])
    const fresh = controlNames(now).filter((n) => !seen.has(n))
    fresh.forEach((n) => seen.add(n))
    screens.push({ name: `Pestaña «${tab.n}»`, controls: fresh.slice(0, 40) })
  }
  if (before) await uiAct(h, before, 'select').catch(() => '')
  const k = d.knowledge.open(proc, app)
  k.screens = screens
  if (!k.sources.includes('mirándolo por dentro')) k.sources.push('mirándolo por dentro')
  // resumen de cómo está organizado (la IA, una sola vez)
  const reply = await d.think(
    'Eres S.I.O.N. Con la lista de pantallas y botones de un programa (leídos por dentro), escribe en español un resumen MUY claro (máx. 8 líneas) de para qué sirve y dónde está cada cosa (qué hay en cada pestaña o zona). Solo lo que se deduce de los nombres; no inventes.',
    [`PROGRAMA: ${app}`, k.summary ? `LO QUE YA SABÍA: ${k.summary.slice(0, 800)}` : '', ...screens.map((s) => `${s.name}: ${s.controls.slice(0, 40).join(', ')}`)].filter(Boolean).join('\n')
  )
  if (reply?.trim()) k.summary = reply.trim().slice(0, 2000)
  d.knowledge.save(k)
  parts.push(`He mirado ${screens.length - 1 > 0 ? `sus ${screens.length - 1} pestañas` : 'su pantalla'} por dentro sin tocar nada (${seen.size} botones y opciones)`)
  return { ok: true, say: `${parts.join('; ')}. Lo tengo guardado en mi memoria: ya puede pedirme cosas de ${app} o que le guíe paso a paso.` }
}
