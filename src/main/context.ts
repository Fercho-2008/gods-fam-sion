/**
 * Lo que está pasando AHORA en el ordenador, en pocas líneas, para que el cerebro razone cada orden con datos reales
 * (qué ventanas hay, si el navegador tiene sonido, qué hay en GOD'S FAM) en vez de adivinar por las palabras.
 * Todo con tiempo límite: si algo tarda, se omite (nunca retrasa la respuesta más de ~1,5 s). Se guarda 3 s.
 */
import { listWindows, setAppVolume } from './apps'
import { describeGf } from './commands'
import type { GodsFam } from './godsfam'
import { isGfWindow } from './gfLaunch'

const BROWSERS = ['chrome', 'msedge', 'brave', 'firefox', 'opera']
const BROWSER_NAMES: Record<string, string> = { chrome: 'Chrome', msedge: 'Edge', brave: 'Brave', firefox: 'Firefox', opera: 'Opera' }

const within = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))])

let cache: { at: number; text: string } | null = null

export async function pcContext(d: { ownPids: () => number[]; gf?: GodsFam }, now = Date.now()): Promise<string> {
  if (cache && now - cache.at < 3000) return cache.text
  const own = d.ownPids()
  const gfOn = !!d.gf?.installed() && !!d.gf.config()?.enabled
  const [wins, audio, gf] = await Promise.all([
    within(listWindows(), 1500),
    within(setAppVolume(BROWSERS, 'get'), 1500),
    gfOn ? within(d.gf!.state(1200), 1500) : Promise.resolve(null)
  ])
  const lines: string[] = []
  if (wins) {
    // las ventanas de S.I.O.N. (también otra copia suya) no cuentan: «GOD'S FAM SION» NO es GOD'S FAM
    const list = wins.filter((w) => !own.includes(w.pid) && !/^(Program Manager|Configuración|Settings)$/.test(w.title) && !/sion|s\.i\.o\.n/i.test(w.title)).slice(0, 14)
    lines.push(
      list.length
        ? 'Ventanas abiertas: ' + list.map((w) => `«${w.title.slice(0, 70)}» (${BROWSER_NAMES[w.proc.toLowerCase()] ?? w.proc}${w.min ? ', minimizada' : ''})`).join('; ') + '.'
        : 'No hay ninguna ventana abierta (aparte de S.I.O.N.).'
    )
    const yt = list.find((w) => /youtube/i.test(w.title))
    if (yt) lines.push(`Hay una pestaña de YouTube: «${yt.title.slice(0, 80)}».`)
  }
  if (audio) {
    lines.push(
      audio.found
        ? 'Está sonando algo en el navegador: «sube/baja el volumen» SIN MÁS se refiere al vídeo (media), que cambia la barra del propio reproductor de YouTube. Pero si dice «del ordenador», «del PC», «de Windows», «general» o «de todo», es el volumen de Windows (volume), aunque suene un vídeo. El mezclador de sonido de Windows NO se toca nunca.'
        : 'Ningún navegador está sonando: «sube/baja el volumen» sin más es el volumen de Windows (volume).'
    )
  }
  const gfWin = wins ? wins.some((w) => !own.includes(w.pid) && isGfWindow(w.title, w.proc)) : null
  if (gfWin === false) lines.push("GOD'S FAM NO está abierto (no hay ninguna ventana suya). Si piden abrirlo, usa la acción de abrir; no digas que ya está abierto.")
  if (d.gf?.installed()) {
    if (gf) lines.push(`GOD'S FAM está abierto. ${describeGf(gf)}`)
    else if (gfOn) lines.push("GOD'S FAM no responde ahora mismo (puede que esté cerrado): si piden algo de proyección, la acción gf lo abre sola.")
    else lines.push("GOD'S FAM está instalado, pero su control remoto (Sunday) está apagado.")
  }
  const text = lines.length ? 'ESTADO DEL ORDENADOR AHORA (datos reales, úsalos para razonar; no los recites):\n' + lines.join('\n') : ''
  cache = { at: now, text }
  return text
}

/** Tras hacer algo, el estado cambia: la siguiente pregunta lo vuelve a mirar. */
export function forgetContext(): void {
  cache = null
}
