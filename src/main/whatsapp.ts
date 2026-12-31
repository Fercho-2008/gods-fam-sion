/**
 * WhatsApp por WhatsApp WEB en el navegador del usuario (decisión del usuario, 31-12-2026: no tiene WhatsApp Desktop).
 *
 * - Nada se escribe ni se envía antes de la DOBLE confirmación (la pide commands.ts).
 * - Tras el segundo «sí»: abre web.whatsapp.com/send?phone=…&text=… (el chat con el mensaje ya escrito) y pulsa «Enviar»
 *   por dentro (UI Automation): sin mover el ratón. Un mensaje cada vez, a una persona; nunca en masa.
 * - Los números se guardan solo en este ordenador (Ajustes → WhatsApp). Nunca se envían a la IA ni a Internet salvo a WhatsApp.
 */
import { spawn } from 'node:child_process'
import { shell } from 'electron'
import { pickName } from '@shared/names'
import { listWindows, uiSeekAct, uiWait, type WinInfo } from './apps'

export interface WaContact {
  name: string
  phone: string
}

/**
 * Número en formato internacional sin «+» (lo que pide WhatsApp). 9 cifras sin prefijo → se añade el del país (34 por
 * defecto). null si no parece un teléfono.
 */
export function normPhone(raw: string, prefix = '34'): string | null {
  let d = raw.replace(/[^\d+]/g, '')
  if (d.startsWith('+')) d = d.slice(1)
  else if (d.startsWith('00')) d = d.slice(2)
  else if (d.length === 9) d = prefix + d
  d = d.replace(/\D/g, '')
  return d.length >= 8 && d.length <= 15 ? d : null
}

/** «+34 600 11 22 33» para leerlo y confirmarlo. */
export function showPhone(p: string, prefix = '34'): string {
  if (p.startsWith(prefix) && p.length === prefix.length + 9) {
    const n = p.slice(prefix.length)
    return `+${prefix} ${n.slice(0, 3)} ${n.slice(3, 5)} ${n.slice(5, 7)} ${n.slice(7)}`
  }
  return '+' + p
}

/** ¿A quién? Un número escrito, o un contacto guardado por su nombre (aunque se diga a medias o sin tildes). */
export function resolveContact(to: string, contacts: WaContact[], prefix = '34'): { name: string; phone: string } | null {
  const digits = to.replace(/[\s.\-()]/g, '')
  if (/^\+?\d{8,15}$/.test(digits)) {
    const phone = normPhone(digits, prefix)
    if (!phone) return null
    const known = contacts.find((c) => c.phone === phone)
    return { name: known?.name ?? showPhone(phone, prefix), phone }
  }
  const name = pickName(to, contacts.map((c) => c.name))
  const c = name ? contacts.find((x) => x.name === name) : undefined
  return c ? { name: c.name, phone: c.phone } : null
}

export const waUrl = (phone: string, text: string, base = process.env.SION_WA_BASE || 'https://web.whatsapp.com') =>
  `${base}/send?phone=${phone}&text=${encodeURIComponent(text)}`

const BROWSER_PROCS = /^(brave|chrome|msedge|firefox|opera|vivaldi)$/i
/** Nombres (en español y en inglés) de lo que puede salir en WhatsApp Web. */
const SEND = ['Enviar', 'Send']
const USE_HERE = ['Usar aquí', 'Use here', 'Usar en esta ventana']
const LOGIN = ['Escanea el código', 'Scan the QR', 'Pasos para iniciar sesión', 'Steps to log in', 'Vincular con el número', 'Log in with phone', 'Usa WhatsApp en tu computadora', 'Usa WhatsApp en tu ordenador', 'Use WhatsApp on your computer']
const BAD_NUMBER = ['El número de teléfono compartido', 'Phone number shared via url is invalid']

export interface WaDeps {
  browserExe(): string | null
  /** Pruebas: argumentos extra para el navegador (p. ej. un perfil temporal). */
  extraArgs?: string[]
}

async function findWaWindow(before: Set<number>, ms: number): Promise<WinInfo | null> {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    const ws = await listWindows().catch(() => [] as WinInfo[])
    // primero una ventana NUEVA con WhatsApp; si no, cualquiera del navegador con WhatsApp delante
    const cand = ws.filter((w) => BROWSER_PROCS.test(w.proc) && /whatsapp/i.test(w.title))
    // una ventana ya abierta solo vale pasados 6 s (si el navegador abrió el chat como pestaña nueva en ella)
    const w = cand.find((x) => !before.has(x.h)) ?? (Date.now() - t0 > 6000 ? cand[0] : undefined)
    if (w) return w
    await new Promise((r) => setTimeout(r, 800))
  }
  return null
}

/** Abre el chat con el mensaje escrito y pulsa «Enviar». Solo se llama tras la doble confirmación. */
export async function sendWhatsApp(d: WaDeps, to: { name: string; phone: string }, text: string): Promise<{ ok: boolean; say: string }> {
  const url = waUrl(to.phone, text)
  const before = new Set((await listWindows().catch(() => [] as WinInfo[])).map((w) => w.h))
  const exe = d.browserExe()
  if (exe) spawn(exe, [...(d.extraArgs ?? []), url], { detached: true, stdio: 'ignore' }).unref()
  else await shell.openExternal(url)
  const w = await findWaWindow(before, 20_000)
  if (!w) return { ok: false, say: 'He abierto WhatsApp Web, pero no encuentro su ventana. No he enviado nada.' }
  // qué ha salido: el chat (botón Enviar), «usar aquí» (WhatsApp abierto en otra pestaña), el QR o un número sin WhatsApp
  let seen = await uiWait(w.h, [...SEND, ...USE_HERE, ...LOGIN, ...BAD_NUMBER], 20_000).catch(() => '')
  if (USE_HERE.some((x) => seen.toLowerCase().startsWith(x.toLowerCase()))) {
    await uiSeekAct(w.h, USE_HERE, 'click', 5000).catch(() => '')
    seen = await uiWait(w.h, [...SEND, ...LOGIN, ...BAD_NUMBER], 20_000).catch(() => '')
  }
  if (!seen) return { ok: false, say: 'WhatsApp Web no ha terminado de cargar (o no deja ver sus botones). No he enviado nada: lo tiene abierto con el mensaje escrito para enviarlo usted.' }
  if (LOGIN.some((x) => seen.toLowerCase().startsWith(x.toLowerCase())))
    return { ok: false, say: 'WhatsApp Web no tiene la sesión iniciada en este navegador. Escanee el código QR con el móvil (WhatsApp → Dispositivos vinculados) y pídamelo otra vez. No he enviado nada.' }
  if (BAD_NUMBER.some((x) => seen.toLowerCase().startsWith(x.toLowerCase()))) return { ok: false, say: `WhatsApp dice que el número ${showPhone(to.phone)} no es válido o no tiene WhatsApp. No he enviado nada.` }
  const r = await uiSeekAct(w.h, SEND, 'click', 8000, 'Button').catch((e: unknown) => (e instanceof Error ? e.message : String(e)))
  if (r !== 'ok') return { ok: false, say: `He dejado el mensaje escrito en WhatsApp Web, pero no he podido pulsar «Enviar» (${r}). Púlselo usted, por favor.` }
  return { ok: true, say: `Enviado a ${to.name} por WhatsApp.` }
}
