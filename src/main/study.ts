/**
 * MODO ESTUDIO: S.I.O.N. aprende un programa él solo y lo apunta en su memoria (src/main/knowledge.ts).
 *
 * 1. Lo que el programa cuenta de sí mismo: de GOD'S FAM lee su ayuda y, si hace falta, el código de sus pantallas
 *    en GitHub (repositorio público; solo lee textos, nunca ejecuta nada).
 * 2. Mirar el programa por dentro: lee sus botones y menús, pasa por sus PESTAÑAS y prueba los botones que ABREN algo
 *    (menús, paneles, cuadros) para ver qué sale (deepStudy). Seguridad: nunca los que borran, envían, proyectan o
 *    cambian la pantalla (NEVER_PRESS), nunca nada de dentro de lo que abre, y al acabar lo deja como estaba.
 *    Los menús clásicos se leen sin abrirlos.
 * 3. La IA escribe un resumen corto de cómo está organizado. Todo queda guardado para el piloto y para guiar.
 */
import { escFront, uiAct, uiSnapshot, MENU_TYPE, type UiEl } from './apps'
import { parseGodsFamHelp, similarity, type Knowledge } from './knowledge'

const GF_REPO = 'Fercho-2008/gods-fam'
export const isGodsFam = (app: string) => /god.?s\s*fam/i.test(app) && !/sion/i.test(app)

export interface StudyDeps {
  knowledge: Knowledge
  think: (system: string, user: string) => Promise<string | null>
  fetchText: (url: string) => Promise<string>
  stop?: () => boolean
  /** devolverle al usuario la ventana en la que trabaja (al pulsar, algunos programas se ponen delante) */
  giveBack?: () => Promise<unknown>
  /** la ventana del usuario (para devolvérsela tras un Escape con el programa delante) */
  userWin?: number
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
  const all = (tree.tree ?? []).filter((f) => f.type === 'blob' && /^src\/renderer\/(modules|components)\/.+\.tsx$/.test(f.path)).map((f) => f.path)
  // qué pantallas mirar: la IA elige de la lista (1-1-2027: «programar un vídeo para que se proyecte a una hora» no
  // comparte palabras con «KairosButton.tsx», y por parecido de palabras no lo encontraba); si no contesta, por parecido
  let files: { path: string }[] = []
  const pick = await d
    .think(
      'Eres S.I.O.N. Te paso un OBJETIVO en GOD\'S FAM (programa de proyección para iglesias: canciones, Biblia, medios, fondos, temporizadores, Kairós = proyectar algo a una hora o dentro de un tiempo, alertas, reloj, logo…) y la lista de archivos de sus pantallas. Responde SOLO con los números de los 1 a 3 archivos donde más probablemente está la pantalla para conseguirlo, separados por comas. Si ninguno, 0.',
      `OBJETIVO: ${goal}\nARCHIVOS:\n${all.map((p, i) => `${i + 1}. ${p.replace('src/renderer/', '')}`).join('\n')}`
    )
    .catch(() => null)
  for (const n of (pick ?? '').match(/\d+/g) ?? []) {
    const p = all[Number(n) - 1]
    if (p && files.length < 3 && !files.some((f) => f.path === p)) files.push({ path: p })
  }
  if (!files.length)
    files = all
      .map((p) => ({ path: p, s: similarity(goal, p.replace(/[/._-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2')) }))
      .filter((f) => f.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 2)
  if (!files.length && !seen) return null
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
  const pool = base.filter((e) => e.n && e.en && (e.p.includes('E') || e.t === 'TabItem') && e.t !== MENU_TYPE && !NEVER_PRESS.test(e.n.trim()))
  let cands = pool
    .map((e) => ({ e, s: similarity(goal, e.n) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 2)
  // sin palabras en común («programar un vídeo a una hora» ↔ «Kairós»): la IA elige qué panel abrir
  if (!cands.length && pool.length) {
    const names = [...new Set(pool.map((e) => e.n))].slice(0, 60)
    const pick = await d.think('Eres S.I.O.N. Te paso un OBJETIVO y los botones de un programa que despliegan un panel o un menú. Responde SOLO con los números de 1 o 2 botones donde más probablemente se consigue, separados por comas, o 0.', `OBJETIVO: ${goal}\nBOTONES:\n${names.map((n, i) => `${i + 1}. ${n}`).join('\n')}`).catch(() => null)
    cands = ((pick ?? '').match(/\d+/g) ?? []).map((n) => names[Number(n) - 1]).filter(Boolean).slice(0, 2).map((n) => ({ e: pool.find((x) => x.n === n)!, s: 0 }))
  }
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

/**
 * Botones que NUNCA se pulsan al estudiar, aunque el usuario pida «prueba todo»: borran, envían, proyectan o cambian
 * lo que se ve en la pantalla de la iglesia, guardan o instalan algo, abren otra ventana o cierran el programa.
 */
const NEVER_PRESS = /eliminar|borrar|quitar|vaciar|papelera|cerrar|salir|enviar|proyect|directo|emergencia|^negro|^blanco|^logo$|limpiar|publicar|comprar|pagar|instalar|desinstalar|actualizar|restaurar|importar|exportar|guardar|nuevo|nueva|apagar|reiniciar|minimizar|maximizar|restaurar|siguiente|anterior|diapositiva|programar|aceptar|^s[ií](\s|$)|^(ok|yes|no)(\s|$)|permitir|confirmar|grabar|emitir|copia|sunday|external|^sion$|check|alertas?$|^reloj$|duplicar|favorit|añadir|agregar|crear|renombrar|reset|bloquear|pantalla completa|iniciar|detener|parar|play|reproduc|pausa|^media$|silenci|sonido|volumen|descargar|subir|compartir|imprimir|deshacer|rehacer|pegar|cortar/i
/** lo que cierra un cuadro sin hacer nada */
const CLOSE_NAME = /^(cerrar|cancelar|close|cancel|×|✕|x|volver)\b/i
/** «forma» de lo que se ve, sin números (reloj, CPU, segundos que faltan cambian solos) */
export const uiShape = (els: UiEl[]) =>
  [...new Set(els.filter((e) => e.n).map((e) => `${e.t}|${e.n.replace(/\d+([.,:]\d+)*\s*(%|°C?|min|s)?/g, '#')}`))].sort().join('\n')

/**
 * ESTUDIO A FONDO (petición del usuario, 1-1-2027: «puede tocar botones y probar todo y guardar como funciona; al
 * terminar que deje el programa como estaba»). Pulsa uno a uno los botones que ABREN algo (menús, paneles, cuadros),
 * apunta lo que aparece y lo vuelve a cerrar (Escape por detrás, su botón «Cerrar» o plegarlo). Los botones que solo
 * cambian de vista (pestañas de la biblioteca) se prueban y al final se vuelve a la que estaba. Nunca los de NEVER_PRESS,
 * nunca nada de DENTRO de lo que se abre (solo se mira), y tras cada paso se le devuelve la ventana al usuario.
 */
export async function deepStudy(d: StudyDeps, h: number, base: UiEl[]): Promise<{ screens: { name: string; controls: string[] }[]; tried: number; restored: boolean; skipped: string[]; stuck: string }> {
  const baseShape = uiShape(base)
  const sig = (e: UiEl) => `${e.t}|${e.n}`
  const had = new Set(base.map(sig))
  const screens: { name: string; controls: string[] }[] = []
  const skipped: string[] = []
  const switchers: UiEl[] = []
  const cands = base.filter((e) => {
    if (!e.n || !e.en || e.n.length > 40 || e.t === MENU_TYPE || !['Button', 'SplitButton', 'MenuItem', 'TabItem', 'Hyperlink'].includes(e.t)) return false
    if (NEVER_PRESS.test(e.n.trim())) return skipped.push(e.n), false
    return true
  })
  const uniq = cands.filter((e, i) => cands.findIndex((x) => x.n === e.n && x.t === e.t) === i).slice(0, 45)
  let tried = 0
  let stuck = ''
  const back = async () => {
    await d.giveBack?.().catch(() => undefined)
  }
  const snap = () => uiSnapshot(h).catch(() => [] as UiEl[])
  const isBase = async () => uiShape(await snap()) === baseShape
  // Cómo se deshace lo que abre un botón (medido en GOD'S FAM el 1-1-2027): plegarlo si se despliega; el botón
  // «Cerrar» del cuadro; Escape DE VERDAD en el cuadro (con el programa en segundo plano no llega: se pone delante un
  // instante); y si lo que cambió es la vista (de «Canciones» a «Biblia»), volver a pulsar la que estaba elegida al
  // principio (la que tenía la clase «active»/«sel»). Nunca se prueban a ciegas otros botones para arreglarlo.
  const ACTIVE = /(^|\s)(active|sel|selected|cur|current|on|is-active|checked|pressed)(\s|$)/
  async function restore(e: UiEl, expand: boolean, now: UiEl[]): Promise<boolean> {
    if (expand) {
      await uiAct(h, e, 'collapse').catch(() => '')
      await back()
      await sleep(600)
      if (await isBase()) return true
      now = await snap()
    }
    const close = now.find((x) => x.en && x.n && !had.has(sig(x)) && CLOSE_NAME.test(x.n.trim()) && ['Button', 'Hyperlink'].includes(x.t))
    if (close) {
      await uiAct(h, close, 'click').catch(() => '')
      await back()
      await sleep(700)
      if (await isBase()) return true
    }
    // Escape SOLO si se ha abierto un cuadro (en la ventana principal Escape puede hacer otras cosas)
    if ((await snap()).some((x) => x.t === 'Window' && !had.has(sig(x)))) {
      await escFront(h, d.userWin ?? 0).catch(() => '')
      await back()
      await sleep(700)
      if (await isBase()) return true
    }
    // solo el que DEJÓ de estar elegido al pulsar e (1-1-2027: «External» lleva «active» siempre que está encendido y
    // se pulsaba por error, abriendo su ventana); y nunca uno de los que no se tocan
    const nowSnap = await snap()
    const stillActive = (x: UiEl) => nowSnap.some((y) => y.t === x.t && y.n === x.n && ACTIVE.test(y.c ?? ''))
    const was = base.find((x) => x !== e && x.g === e.g && x.t === e.t && ACTIVE.test(x.c ?? '') && !stillActive(x) && !NEVER_PRESS.test(x.n))
    if (was) {
      switchers.push(e)
      await uiAct(h, was, was.t === 'TabItem' ? 'select' : 'click').catch(() => '')
      await back()
      await sleep(900)
      if (await isBase()) return true
    }
    return false
  }
  for (const e of uniq) {
    if (d.stop?.()) break
    const expand = e.p.includes('E')
    const r = await uiAct(h, e, expand ? 'expand' : e.t === 'TabItem' ? 'select' : 'click').catch(() => 'error')
    await back()
    if (r !== 'ok') continue
    tried++
    await sleep(1000)
    const now = await uiSnapshot(h).catch(() => [] as UiEl[])
    const fresh = [...new Set(now.filter((x) => x.n && !had.has(sig(x)) && !/^\d[\d:.,\s%°]*$/.test(x.n) && x.n.length < 80).map((x) => x.n.trim()))]
    if (fresh.length) screens.push({ name: `Al pulsar «${e.n}»`, controls: fresh.slice(0, 45) })
    // dejarlo como estaba, y si no se consigue, se para de estudiar (nunca se sigue con el programa cambiado)
    if (uiShape(now) !== baseShape && !(await restore(e, expand, now))) {
      stuck = e.n
      break
    }
    await back()
  }
  const restored = !stuck && uiShape(await uiSnapshot(h).catch(() => [] as UiEl[])) === baseShape
  await back()
  return { screens, tried, restored, skipped: [...new Set(skipped)], stuck }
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
  // a fondo: pulsar lo que abre algo, apuntar lo que sale y dejarlo como estaba
  const deep = d.stop?.() ? null : await deepStudy(d, h, await uiSnapshot(h).catch(() => base)).catch(() => null)
  if (deep) screens.push(...deep.screens)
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
  const tabsN = tabs.length ? tabs.length - (before ? 1 : 0) : 0
  parts.push(`He mirado ${tabsN ? `sus ${tabsN} pestañas` : 'su pantalla'} por dentro (${seen.size} botones y opciones)`)
  if (deep) {
    parts.push(`he probado ${deep.tried} botones que abren menús o paneles y he apuntado lo que sale en ${deep.screens.length}`)
    if (deep.skipped.length) parts.push(`no he tocado los que borran, proyectan o cambian algo (${deep.skipped.slice(0, 6).join(', ')}${deep.skipped.length > 6 ? '…' : ''})`)
  }
  const tail =
    deep && !deep.restored
      ? ` OJO: ${deep.stuck ? `al probar «${deep.stuck}» no he sabido dejarlo como estaba y he parado ahí` : `al terminar no he conseguido dejar ${app} exactamente como estaba`}; revise si hay algún menú o cuadro abierto.`
      : deep
        ? ' Lo he dejado todo como estaba.'
        : ''
  return { ok: true, say: `${parts.join('; ')}.${tail} Lo tengo guardado en mi memoria: ya puede pedirme cosas de ${app} o que le guíe paso a paso.` }
}
