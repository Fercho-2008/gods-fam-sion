/**
 * Preparar el directo de la iglesia (petición del usuario, 1-1-2027), en Google Chrome con sus cuentas abiertas:
 * YouTube Studio → «Emitir en directo» → «Editar»: título y miniatura, «Guardar» (SIN empezar a emitir) → enlace
 * («Compartir»). Facebook, con el perfil de la página de la iglesia → «Foto/vídeo»: la misma imagen y el texto con el
 * enlace. «Publicar» lo pulsa solo `publish()`, después del permiso del usuario.
 *
 * Pasos fijos, medidos a mano en su Chrome el 1-1-2027 (el piloto con IA improvisando se perdía: entraba en una
 * emisión programada antigua y la web deshacía el título escrito por dentro). Cada paso comprueba lo que se ve.
 */
import { spawn } from 'node:child_process'
import { basename } from 'node:path'
import { listWindows, uiAct, uiSnapshot, uiWait, type UiEl } from './apps'

export interface LiveResult {
  ok: boolean
  say: string
  /** enlace del directo (youtube.com/live/…) */
  link?: string
  /** la publicación de Facebook está escrita y esperando «Publicar» */
  readyToPublish?: boolean
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function openChrome(url: string): void {
  const c = spawn('cmd.exe', ['/c', 'start', '', 'chrome', url], { detached: true, stdio: 'ignore', windowsHide: true })
  c.on('error', () => {})
  c.unref()
}

/** la ventana de Chrome cuyo título encaje (la pestaña activa da el título) */
async function chromeWin(title: RegExp, ms: number): Promise<number | null> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const w = (await listWindows().catch(() => [])).find((x) => /^chrome$/i.test(x.proc ?? '') && title.test(x.title ?? ''))
    if (w) return w.h
    await sleep(700)
  }
  return null
}

/** espera a que aparezca un elemento (nombre y tipo) y lo devuelve */
async function el(h: number, name: RegExp, type: string | null, ms = 12000, after = -1): Promise<UiEl | null> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const els = await uiSnapshot(h).catch(() => [] as UiEl[])
    const hit = els.find((e) => e.i > after && name.test(e.n ?? '') && (!type || e.t === type) && e.en !== false)
    if (hit) return hit
    await sleep(700)
  }
  return null
}

async function press(h: number, name: RegExp, type: string | null, what: string, ms?: number): Promise<string | null> {
  const e = await el(h, name, type, ms)
  if (!e) return `no encuentro ${what}`
  const r = await uiAct(h, e, e.t === 'TabItem' ? 'select' : 'click').catch((x: unknown) => String(x))
  return r === 'ok' ? null : `no he podido pulsar ${what} (${r})`
}

async function write(h: number, name: RegExp, text: string, what: string): Promise<string | null> {
  const e = await el(h, name, 'Edit')
  if (!e) return `no encuentro ${what}`
  const r = await uiAct(h, e, 'type', text).catch((x: unknown) => String(x))
  if (r !== 'ok') return `no he podido escribir en ${what} (${r})`
  await sleep(500)
  const now = await el(h, name, 'Edit', 3000)
  const want = text.slice(0, 40).toLowerCase()
  return now && (now.v ?? '').toLowerCase().includes(want.slice(0, Math.min(want.length, 30))) ? null : `lo escrito no aparece en ${what}`
}

/** elige un archivo en el cuadro «Abrir» de Windows que abre Chrome */
async function pickFile(h: number, path: string): Promise<string | null> {
  const box = await el(h, /^Nombre:$/, 'Edit', 10000)
  if (!box) return 'no se ha abierto el cuadro para elegir la imagen'
  if ((await uiAct(h, box, 'type', path).catch(() => 'error')) !== 'ok') return 'no he podido escribir la ruta de la imagen'
  await sleep(300)
  return press(h, /^Abrir$/, 'Button', '«Abrir»', 4000)
}

export async function prepareYouTube(title: string, image: string, progress: (s: string) => void): Promise<LiveResult> {
  openChrome('https://studio.youtube.com/')
  let h = await chromeWin(/YouTube Studio/i, 25000)
  if (!h) return { ok: false, say: 'No se ha abierto YouTube Studio en Chrome (¿está iniciada la sesión de la iglesia?).' }
  let err = await press(h, /^Emitir en directo$/, 'Button', '«Emitir en directo»', 20000)
  if (err) return { ok: false, say: `YouTube: ${err}.` }
  h = (await chromeWin(/Emisión en directo/i, 20000)) ?? h
  // si el canal no tiene permiso para emitir, lo dice YouTube: no se pide nada por él
  if (await el(h, /^Solicitar acceso a las emisiones en directo/, null, 2500)) return { ok: false, say: 'Este canal de YouTube todavía no puede emitir en directo (pide «Solicitar acceso»). ¿Está abierta la cuenta de la iglesia en Chrome?' }
  progress('Estoy en la sala de control de YouTube.')
  if ((err = await press(h, /^Editar$/, 'Button', '«Editar» de la emisión', 20000))) return { ok: false, say: `YouTube: ${err}.` }
  if ((err = await write(h, /^Añade un título/, title, 'el título'))) return { ok: false, say: `YouTube: ${err}.` }
  // miniatura: «Opciones» → «Cambiar» si ya hay una; si no, el botón de subir
  const opts = await el(h, /^Opciones$/, 'Button', 4000)
  if (opts) {
    await uiAct(h, opts, 'click').catch(() => '')
    if ((err = await press(h, /^Cambiar$/, 'MenuItem', '«Cambiar» miniatura', 5000))) return { ok: false, say: `YouTube: ${err}.` }
  } else if ((err = await press(h, /^(Subir archivo|Subir miniatura|Subir imagen)/, 'Button', 'el botón de subir la miniatura', 5000))) return { ok: false, say: `YouTube: ${err}.` }
  if ((err = await pickFile(h, image))) return { ok: false, say: `YouTube: ${err}.` }
  if (!(await el(h, new RegExp('^' + basename(image).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'Button', 15000))) return { ok: false, say: 'YouTube: la miniatura no aparece subida.' }
  if ((err = await press(h, /^Guardar$/, 'Button', '«Guardar»'))) return { ok: false, say: `YouTube: ${err}.` }
  await sleep(3000)
  const seen = await uiWait(h, [title.slice(0, 60)], 8000, 'Text').catch(() => '')
  if (!seen) return { ok: false, say: `YouTube: después de guardar no se ve el título «${title}»; no lo doy por hecho.` }
  progress('Título y miniatura guardados en YouTube, sin emitir.')
  // enlace para verlo
  if ((err = await press(h, /^Compartir$/, 'Button', '«Compartir»'))) return { ok: true, say: `YouTube listo, pero ${err}.` }
  const a = await el(h, /youtube\.com\/live\/|youtu\.be\//, 'Hyperlink', 8000)
  const link = a ? (a.v || a.n).replace(/\?feature=share$/, '') : undefined
  const close = await el(h, /^Cerrar$/, 'Button', 2000, a ? a.i - 40 : -1)
  if (close) await uiAct(h, close, 'click').catch(() => '')
  return { ok: true, say: link ? 'YouTube listo.' : 'YouTube listo, pero no he encontrado el enlace del directo.', link }
}

export async function prepareFacebook(image: string, text: string, page: string | undefined, progress: (s: string) => void): Promise<LiveResult> {
  openChrome('https://www.facebook.com/')
  const h = await chromeWin(/Facebook/i, 25000)
  if (!h) return { ok: false, say: 'No se ha abierto Facebook en Chrome.' }
  const who = await el(h, /^¿Qué estás pensando/, 'Button', 20000)
  if (!who) return { ok: false, say: 'Facebook: no encuentro el cuadro para publicar.' }
  const name = who.n.replace(/^¿Qué estás pensando,?\s*/, '').replace(/\?$/, '').trim()
  if (page && name && !name.toLowerCase().includes(page.toLowerCase().slice(0, 12))) return { ok: false, say: `Facebook está con el perfil «${name}», no con la página «${page}». Cámbielo en «Cuenta, tu perfil» y vuelvo a intentarlo.` }
  let err = await press(h, /^Foto\/vídeo$/, 'Button', '«Foto/vídeo»')
  if (err) return { ok: false, say: `Facebook: ${err}.` }
  if ((err = await pickFile(h, image))) return { ok: false, say: `Facebook: ${err}.` }
  if (!(await el(h, /^(Editar foto|Suprimir foto|Contenido multimedia subido)/, null, 15000))) return { ok: false, say: 'Facebook: la foto no aparece en la publicación.' }
  if ((err = await write(h, /^¿Qué estás pensando/, text, 'el texto de la publicación'))) return { ok: false, say: `Facebook: ${err}.` }
  if (!(await el(h, /^Publicar$/, 'Button', 5000))) return { ok: false, say: 'Facebook: no encuentro el botón «Publicar».' }
  progress(`Publicación escrita en Facebook como «${name || 'la página'}».`)
  return { ok: true, say: `Publicación de Facebook lista como «${name || 'la página'}».`, readyToPublish: true }
}

/** Pulsa «Publicar» en la publicación ya escrita (SOLO con el permiso del usuario) y comprueba que se cierra. */
export async function publishFacebook(): Promise<LiveResult> {
  const h = await chromeWin(/Crear publicación/i, 5000)
  if (!h) return { ok: false, say: 'Ya no veo la publicación de Facebook abierta.' }
  const err = await press(h, /^Publicar$/, 'Button', '«Publicar»', 5000)
  if (err) return { ok: false, say: `Facebook: ${err}.` }
  for (let i = 0; i < 20; i++) {
    await sleep(1000)
    const w = (await listWindows().catch(() => [])).find((x) => x.h === h)
    if (w && !/Crear publicación/i.test(w.title ?? '')) return { ok: true, say: 'Publicado en Facebook.' }
  }
  return { ok: false, say: 'He pulsado «Publicar», pero la ventana de la publicación sigue abierta: revíselo.' }
}
