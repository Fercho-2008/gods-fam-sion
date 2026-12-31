/**
 * Ejecuta las órdenes simples (src/shared/commands.ts) pasando SIEMPRE por el guardián.
 * Devuelve lo que S.I.O.N. dice; si el guardián pide permiso, devuelve la pregunta y espera la respuesta.
 */
import { randomUUID } from 'node:crypto'
import { shell } from 'electron'
import { spawn } from 'node:child_process'
import { PLACE_TEXT, type Command, type Place } from '@shared/commands'
import { decide } from '@shared/guardian'
import type { ActionLog, LoggedAction } from './actionLog'
import type { Notes } from './notes'
import { closeWindow, findApp, findWindow, focusWindow, listWindows, placeWindow, procOf, setVolume, type AppEntry } from './apps'

export type CmdReply = { handled: false } | { handled: true; ok: boolean; say: string } | { handled: true; confirm: { id: string; question: string } }

interface Deps {
  notes: Notes
  log: () => ActionLog | null
  approved: () => string[]
  remember: (key: string) => void
  ownPids: () => number[]
}

const pending = new Map<string, { run: () => Promise<{ ok: boolean; say: string }>; key: string; action: string; detail: string; at: number }>()

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function launch(app: AppEntry): Promise<string> {
  if (app.path.startsWith('ms-settings:')) return shell.openExternal(app.path).then(() => '')
  if (app.builtin || app.path.startsWith('shell:AppsFolder\\')) {
    const [exe, args] = app.builtin ? [app.path, [] as string[]] : ['explorer.exe', [app.path]]
    // independiente de S.I.O.N.: si S.I.O.N. se cierra, el programa sigue abierto
    return new Promise((res) => {
      try {
        const p = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: false })
        p.on('error', (e) => res(e.message))
        p.unref()
        setTimeout(() => res(''), 150)
      } catch (e) {
        res(e instanceof Error ? e.message : String(e))
      }
    })
  }
  return shell.openPath(app.path)
}

/** Espera a que aparezca la ventana del programa (máx. ~12 s). */
async function waitWindow(query: string, proc: string | null, own: number[]) {
  for (let i = 0; i < 24; i++) {
    await sleep(500)
    const w = findWindow(await listWindows(), query, proc, own)
    if (w) return w
  }
  return null
}

export function makeCommands(d: Deps) {
  function record(action: string, detail: string, verdict: LoggedAction['verdict'], result: LoggedAction['result'], message: string) {
    d.log()?.add({ action, detail, verdict, approvedBy: verdict === 'allow' ? 'auto' : 'user', result, message })
  }

  async function place(app: string, where: Place): Promise<{ ok: boolean; say: string }> {
    const entry = findApp(app)
    const proc = entry ? await procOf(entry) : null
    const w = findWindow(await listWindows(), app, proc, d.ownPids())
    if (!w) return { ok: false, say: `No veo ninguna ventana de ${app} abierta.` }
    const r = await placeWindow(w.h, where)
    if (r === 'una-pantalla') return { ok: false, say: 'Solo hay una pantalla conectada.' }
    return { ok: true, say: `${cap(entry?.name ?? app)} ${PLACE_TEXT[where]}.` }
  }

  async function run(cmd: Command): Promise<CmdReply> {
    const now = new Date()
    switch (cmd.kind) {
      case 'time':
        return { handled: true, ok: true, say: `Son las ${now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}.` }
      case 'date':
        return { handled: true, ok: true, say: `Hoy es ${now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.` }
      case 'note': {
        const v = decide({ action: 'notes.write' }, { approved: new Set(d.approved()) })
        if (v.kind === 'deny') return { handled: true, ok: false, say: v.reason }
        d.notes.add(cmd.text, now)
        record('notes.write', cmd.text.slice(0, 120), 'allow', 'ok', d.notes.file)
        return { handled: true, ok: true, say: `Apuntado: «${cmd.text}».` }
      }
      case 'notes': {
        if (cmd.op === 'open') {
          const last = d.notes.last(1)
          if (!last.length) return { handled: true, ok: true, say: 'Todavía no tiene notas. Dígame «Apunta…» y la guardo.' }
          const err = await shell.openPath(d.notes.file)
          return { handled: true, ok: !err, say: err ? 'No he podido abrir sus notas: ' + err : 'Le abro sus notas.' }
        }
        const last = d.notes.last(5)
        if (!last.length) return { handled: true, ok: true, say: 'Todavía no tiene notas. Dígame «Apunta…» y la guardo.' }
        const lines = last.map((l) => l.replace(/^\[[^\]]+\]\s*/, '')).reverse()
        return { handled: true, ok: true, say: (last.length === 1 ? 'Su última nota: ' : `Sus últimas ${last.length} notas, de la más reciente a la más antigua: `) + lines.join('. ').replace(/\.\./g, '.') + (/[.!?]$/.test(lines.at(-1)!) ? '' : '.') }
      }
      case 'volume': {
        await setVolume(cmd.op, cmd.value ?? 0)
        record('system.status', 'volumen ' + cmd.op + (cmd.value !== undefined ? ' ' + cmd.value : ''), 'allow', 'ok', '')
        const say = { up: 'Subo el volumen.', down: 'Bajo el volumen.', mute: 'Sonido silenciado.', unmute: 'Sonido activado.', set: `Volumen al ${cmd.value} %.` }[cmd.op]
        return { handled: true, ok: true, say }
      }
      case 'open': {
        const v = decide({ action: 'apps.open' }, { approved: new Set(d.approved()) })
        if (v.kind === 'deny') return { handled: true, ok: false, say: v.reason }
        const entry = findApp(cmd.app)
        if (!entry) {
          record('apps.open', cmd.app, v.kind, 'error', 'no encontrado')
          return { handled: true, ok: false, say: `No encuentro ningún programa llamado «${cmd.app}» en el menú Inicio.` }
        }
        const proc = await procOf(entry)
        const own = d.ownPids()
        // si ya está abierto, se trae al frente (no se abre otro)
        const open = findWindow(await listWindows(), cmd.app, proc, own)
        if (open && !entry.builtin) {
          if (cmd.place) await placeWindow(open.h, cmd.place)
          else await focusWindow(open.h)
          record('apps.open', entry.name, 'allow', 'ok', 'ya estaba abierto')
          return { handled: true, ok: true, say: `${entry.name} ya estaba abierto: se lo traigo${cmd.place ? ' ' + PLACE_TEXT[cmd.place] : ''}.` }
        }
        const err = await launch(entry)
        if (err) {
          record('apps.open', entry.name, 'allow', 'error', err)
          return { handled: true, ok: false, say: `No he podido abrir ${entry.name}: ${err}` }
        }
        record('apps.open', entry.name, 'allow', 'ok', '')
        if (cmd.place) {
          const w = await waitWindow(cmd.app, proc, own)
          if (w) await placeWindow(w.h, cmd.place)
          return { handled: true, ok: true, say: w ? `Abro ${entry.name} ${PLACE_TEXT[cmd.place]}.` : `Abro ${entry.name}, pero no he visto su ventana para colocarla.` }
        }
        return { handled: true, ok: true, say: `Abro ${entry.name}.` }
      }
      case 'place': {
        const v = decide({ action: 'windows.arrange' }, { approved: new Set(d.approved()) })
        if (v.kind === 'deny') return { handled: true, ok: false, say: v.reason }
        const r = await place(cmd.app, cmd.place)
        record('windows.arrange', `${cmd.app} → ${cmd.place}`, 'allow', r.ok ? 'ok' : 'error', r.ok ? '' : r.say)
        return { handled: true, ...r }
      }
      case 'close': {
        const entry = findApp(cmd.app)
        const proc = entry ? await procOf(entry) : null
        const w = findWindow(await listWindows(), cmd.app, proc, d.ownPids())
        if (!w) return { handled: true, ok: false, say: `No veo ${cmd.app} abierto.` }
        const name = entry?.name ?? w.title
        const key = 'apps.close:' + (proc ?? w.proc.toLowerCase())
        const doIt = async () => {
          await closeWindow(w.h)
          return { ok: true, say: `Cierro ${name}. Si tenía algo sin guardar, el programa se lo preguntará.` }
        }
        const v = decide({ action: 'apps.close' }, { approved: new Set(d.approved()), procedure: key })
        if (v.kind === 'deny') return { handled: true, ok: false, say: v.reason }
        if (v.kind === 'allow') {
          const r = await doIt()
          record('apps.close', name, 'allow', 'ok', '')
          return { handled: true, ...r }
        }
        const id = randomUUID()
        pending.set(id, { run: doIt, key, action: 'apps.close', detail: name, at: Date.now() })
        return { handled: true, confirm: { id, question: `¿Cierro ${name}? Es la primera vez que me lo pide.` } }
      }
    }
  }

  /** Respuesta del usuario a una pregunta del guardián. `remember` = «sí, y no volver a preguntar». */
  async function answer(id: string, yes: boolean, remember: boolean): Promise<{ ok: boolean; say: string }> {
    const p = pending.get(id)
    pending.delete(id)
    if (!p || Date.now() - p.at > 5 * 60_000) return { ok: false, say: 'Esa pregunta ya caducó. Pídamelo otra vez.' }
    if (!yes) {
      d.log()?.add({ action: p.action, detail: p.detail, verdict: 'confirm', approvedBy: 'user', result: 'cancelled', message: 'el usuario dijo que no' })
      return { ok: true, say: 'De acuerdo, no lo hago.' }
    }
    if (remember) d.remember(p.key)
    const r = await p.run()
    d.log()?.add({ action: p.action, detail: p.detail, verdict: 'confirm', approvedBy: 'user', result: r.ok ? 'ok' : 'error', message: remember ? 'no volver a preguntar' : '' })
    return r
  }

  return { run, answer }
}
