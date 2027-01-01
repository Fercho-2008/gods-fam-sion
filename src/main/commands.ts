/**
 * Ejecuta las órdenes simples (src/shared/commands.ts) pasando SIEMPRE por el guardián.
 * Devuelve lo que S.I.O.N. dice; si el guardián pide permiso, devuelve la pregunta y espera la respuesta.
 */
import { randomUUID } from 'node:crypto'
import { shell } from 'electron'
import { spawn } from 'node:child_process'
import { PLACE_TEXT, type Command, type Place } from '@shared/commands'
import { jokeMemory, noteJoke, quipFor } from '@shared/humor'
import { ACTIONS, decide } from '@shared/guardian'
import type { TaskBoard } from '@shared/tasks'
import { whenText } from '@shared/when'
import { parseRect, pointerHint, stepTarget } from '@shared/pointer'
import type { ActionLog, LoggedAction } from './actionLog'
import type { Notes } from './notes'
import { basicAction, GF_PROBLEM, GfError, type GodsFam, type GfState } from './godsfam'
import { describeEls, type Pilot } from './pilot'
import type { Obs } from './obs'
import { GF_PROCS, gfCopies, gfLauncherRunning, isGfWindow, newer, type GfCopy } from './gfLaunch'
import { normPhone, resolveContact, showPhone, type WaContact } from './whatsapp'
import { GmailError, type Gmail, type MailSummary } from './gmail'
import { closeWindow, findApp, findWindow, focusWindow, foreground, listWindows, uiSnapshot, revealWindows, showHidden, mediaKey, mediaVolume, ytPlay, placeWindow, procOf, setVolume, typeBack, typeInto, type AppEntry, type UiEl, type WinInfo } from './apps'

/** frases graciosas ya dichas (no se repiten hasta haber dicho muchas otras) */
const quipMem = jokeMemory

const BROWSERS = ['chrome', 'msedge', 'brave', 'firefox', 'opera']

export type Guarded = (action: string, detail: string, question: string, doIt: () => Promise<{ ok: boolean; say: string }>, key?: string) => Promise<CmdReply>
export type CmdReply = { handled: false; tried?: string; local?: boolean } | { handled: true; ok: boolean; say: string; done?: Command[]; left?: Command[] } | { handled: true; confirm: { id: string; question: string; once?: boolean } }

interface Deps {
  notes: Notes
  /** acciones de archivos, ver y Windows (src/main/actions.ts) */
  extra?: (cmd: Command, guarded: Guarded) => Promise<CmdReply>

  log: () => ActionLog | null
  approved: () => string[]
  remember: (key: string) => void
  ownPids: () => number[]
  /** panel «Tarea activa»: cada orden ejecutada aparece como paso real */
  tasks?: TaskBoard
  /** GOD'S FAM en este ordenador (por su control remoto) */
  gf?: GodsFam
  /** El piloto: hace cosas dentro de cualquier programa, por dentro, y aprende recetas. */
  pilot?: Pilot
  /** Modo estudio y modo guía (src/main/study.ts + knowledge.ts) */
  learn?: {
    /** «no lo veo»: dónde está lo del paso en lo que se ve ahora (o qué hacer antes), con los nombres reales */
    where?: (app: string, step: string, els: string) => Promise<string | null>
    study: (h: number, app: string, proc: string, stop: () => boolean, giveBack?: () => Promise<unknown>, userWin?: number) => Promise<{ ok: boolean; say: string }>
    /** los pasos para una persona: de lo aprendido, y si no lo sabe, lo aprende (ayuda, código, Internet) */
    stepsFor: (proc: string, app: string, goal: string, h?: number) => Promise<{ steps: string[]; source: string } | null>
    /** ¿ha hecho el usuario este paso? (mirando los elementos de ahora) */
    judge: (app: string, step: string, next: string | undefined, els: string) => Promise<{ done: boolean; hint?: string }>
    /** antes de que el piloto haga algo: que tenga a mano lo que se sabe (o lo aprenda) */
    prepare: (proc: string, app: string, goal: string, h?: number) => Promise<void>
  }
  /** Aviso de una tarea que ha terminado por detrás (el piloto trabaja en segundo plano): se enseña y se dice. */
  /** live = aviso al momento («un poco más a la derecha»): solo se dice si S.I.O.N. está libre y no se apunta en la conversación */
  later?: (out: { ok: boolean; say: string; live?: boolean } | { confirm: { id: string; question: string; once?: boolean } }) => void
  /** dónde está el ratón del usuario (píxeles reales de la pantalla), para la guía */
  cursor?: () => { x: number; y: number }
  /** OBS por su WebSocket (apagado salvo que el usuario lo active en Ajustes). */
  obs?: Obs
  /** La IA inventa una broma corta para lo que se acaba de hacer (null = no hay IA). */
  joke?: (asked: string, done: string) => Promise<string | null>
  /** Gmail (API oficial) y quien resume los correos (el cerebro, con los correos marcados como «no fiables»). */
  mail?: { gmail: Gmail; summarize(mails: string): Promise<string | null> }
  /** WhatsApp Web: contactos de este ordenador y el envío (solo tras la doble confirmación). */
  /** Fase G: habilidades probadas y propuestas (src/main/skills.ts) */
  skills?: { learn(app: string, goal: string): Promise<{ ok: boolean; say: string }>; retest(q: string): Promise<{ ok: boolean; say: string }>; describe(): string; propose(what: string, why: string, asked: string): string }
  /** Fase F: tareas con objetivo (src/main/goals.ts) */
  goals?: { start(goal: string, done?: string): string; ctl(op: 'pause' | 'resume' | 'stop' | 'status', which?: string): string; stopAll(): number }
  /** órdenes para luego (src/main/scheduler.ts) */
  schedule?: { add(text: string, at: number): { id: string; at: number }; list(): { text: string; at: number }[]; cancel(): number }
  whatsapp?: {
    contacts(): WaContact[]
    prefix(): string
    saveContact(c: WaContact): void
    send(to: { name: string; phone: string }, text: string): Promise<{ ok: boolean; say: string }>
  }
}

type RunOut = { ok: boolean; say: string; confirm?: { id: string; question: string; once?: boolean } }
const pending = new Map<string, { run: () => Promise<RunOut>; key: string; action: string; detail: string; at: number; then?: Command[]; said?: string[]; task?: { id: string; i: number } }>()

/** tareas del piloto trabajando por detrás, por ventana (una a la vez en cada programa) */
const jobs = new Map<number, Promise<void>>()
/** «para la tarea»: las tareas por detrás empezadas antes de esta marca se paran en el siguiente paso */
let stopMark = 0

/** la guía paso a paso en curso (una a la vez) */
interface Guide { name: string; steps: string[]; i: number; lastHint: string; startedAt: number; h: () => number; done: boolean; /** lo último que se vio en el programa */ els?: UiEl[] }
let guide: Guide | null = null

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

/** Espera a que aparezca la ventana del programa (máx. ~12 s). Con skip, solo una ventana NUEVA (no una que ya estaba). */
async function waitWindow(query: string, proc: string | null, own: number[], skip?: Set<number>) {
  for (let i = 0; i < 24; i++) {
    await sleep(500)
    // nada de lo que abre S.I.O.N. se queda escondido (petición del usuario, 1-1-2027): si su ventana sale oculta, se muestra
    if (proc && (i === 3 || i === 9 || i === 17)) await revealWindows([proc]).catch(() => 0)
    const wins = await listWindows()
    const w = findWindow(skip ? wins.filter((x) => !skip.has(x.h)) : wins, query, proc, own)
    if (w) return w
  }
  return null
}

export function makeCommands(d: Deps) {
  function record(action: string, detail: string, verdict: LoggedAction['verdict'], result: LoggedAction['result'], message: string) {
    d.log()?.add({ action, detail, verdict, approvedBy: verdict === 'allow' ? 'auto' : 'user', result, message })
  }

  /**
   * Hace `doIt` si el guardián lo permite; si pide permiso, deja la pregunta pendiente (se hace al contestar «sí»).
   * `key` = procedimiento concreto para «no volver a preguntar» (p. ej. 'files.read'), por defecto la acción.
   */
  async function guarded(action: string, detail: string, question: string, doIt: () => Promise<{ ok: boolean; say: string }>, key = action): Promise<CmdReply> {
    const v = decide({ action }, { approved: new Set(d.approved()), procedure: key })
    if (v.kind === 'deny') return { handled: true, ok: false, say: v.reason }
    if (v.kind === 'allow') {
      const r = await doIt()
      record(action, detail, 'allow', r.ok ? 'ok' : 'error', r.ok ? '' : r.say.slice(0, 200))
      return { handled: true, ...r }
    }
    const id = randomUUID()
    // lo de doble confirmación (publicar, enviar, borrar) pregunta DOS veces y nunca ofrece «no volver a preguntar»
    if (ACTIONS[action]?.level === 'double') {
      pending.set(id, {
        run: async () => {
          const id2 = randomUUID()
          pending.set(id2, { run: doIt, key, action, detail, at: Date.now() })
          return { ok: true, say: '', confirm: { id: id2, once: true, question: 'Segunda confirmación: ¿seguro que lo hago? Después no se puede deshacer.' } }
        },
        key,
        action,
        detail,
        at: Date.now()
      })
      return { handled: true, confirm: { id, once: true, question } }
    }
    pending.set(id, { run: doIt, key, action, detail, at: Date.now() })
    return { handled: true, confirm: { id, question } }
  }

  /** Programas abiertos hace poco: su ventana puede tardar unos segundos en salir (las de la Tienda, más). */
  // Se guarda la ventana NUEVA que abre: «abre el bloc de notas y escribe…» escribe en el que acaba de abrir,
  // nunca en otro documento que el usuario ya tuviera abierto.
  const launched = new Map<string, { at: number; win: Promise<WinInfo | null> }>()
  const appKey = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  async function locate(app: string, entry: AppEntry | null, proc: string | null) {
    const l = launched.get(appKey(entry?.name ?? app))
    if (l && Date.now() - l.at < 60_000) {
      const w = await l.win
      if (w && (await listWindows()).some((x) => x.h === w.h)) return w
    }
    return findWindow(await listWindows(), app, proc, d.ownPids())
  }

  async function place(app: string, where: Place): Promise<{ ok: boolean; say: string }> {
    const entry = findApp(app)
    const proc = entry ? await procOf(entry) : null
    const w = await locate(app, entry, proc)
    if (!w) {
      const l = launched.get(appKey(entry?.name ?? app))
      if (l && Date.now() - l.at < 60_000) return { ok: false, say: `He intentado abrir ${entry?.name ?? app}, pero no ha salido ninguna ventana: puede que no esté instalado en este ordenador.` }
      return { ok: false, say: `No veo ninguna ventana de ${app} abierta.` }
    }
    const r = await placeWindow(w.h, where)
    if (r === 'una-pantalla') return { ok: false, say: 'Solo hay una pantalla conectada.' }
    return { ok: true, say: `${cap(entry?.name ?? app)} ${PLACE_TEXT[where]}.` }
  }

  /** wait: esperar al resultado real aunque el piloto suela trabajar por detrás (lo usan las tareas con objetivo) */
  async function run(cmd: Command, wait = false): Promise<CmdReply> {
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
          d.notes.ensure() // si aún no hay notas, se crea el archivo para que pueda escribir en él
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
      case 'obs': {
        const obs = d.obs
        if (!obs) return { handled: true, ok: false, say: 'Todavía no sé manejar OBS en este ordenador.' }
        const detail = `${cmd.op}${cmd.name ? ' ' + cmd.name : ''}${cmd.on === undefined ? '' : cmd.on ? ' (encender)' : ' (apagar)'}`
        // empezar o parar el directo: siempre se pregunta (se ve en Internet)
        if (cmd.op === 'stream') {
          const q = cmd.on === false ? '¿Paro la emisión en directo de OBS? Dejará de verse en Internet.' : cmd.on ? '¿Empiezo la emisión en directo en OBS? Se verá en Internet.' : '¿Cambio la emisión en directo de OBS (si está emitiendo, se para; si no, empieza)?'
          return guarded('obs.stream', detail, q, async () => obs.run(cmd))
        }
        return guarded('obs.control', detail, '', async () => obs.run(cmd))
      }
      case 'mail': {
        const m = d.mail
        if (!m) return { handled: true, ok: false, say: 'Todavía no sé usar Gmail en este ordenador.' }
        const fail = (e: unknown): CmdReply => ({ handled: true, ok: false, say: e instanceof GmailError ? e.message : 'Gmail ha fallado: ' + (e instanceof Error ? e.message : String(e)).slice(0, 160) })
        if (!m.gmail.configured() || !m.gmail.connected()) return fail(new GmailError(m.gmail.configured() ? 'Falta autorizar Gmail: en Ajustes → Gmail pulse «Conectar con Google».' : 'Gmail no está configurado. Siga la guía de Ajustes → Tutoriales → «Conectar Gmail» (unos 10 minutos, una sola vez).'))
        const who = (x: MailSummary) => x.from.replace(/\s*\(.*?\)\s*/g, ' ').trim()
        if (cmd.op === 'unread' || cmd.op === 'search' || cmd.op === 'summary') {
          const q = cmd.op === 'search' ? (cmd.query ?? '').trim() || 'in:inbox' : 'is:unread in:inbox'
          let r: Awaited<ReturnType<Gmail['list']>>
          try {
            r = await m.gmail.list(q, cmd.op === 'summary' ? 10 : 6)
          } catch (e) {
            return fail(e)
          }
          record('mail.read', `${cmd.op} ${q}`.slice(0, 200), 'allow', 'ok', `${r.mails.length} correos`)
          if (!r.mails.length) return { handled: true, ok: true, say: cmd.op === 'search' ? `No encuentro correos con «${q}».` : 'No tiene correos sin leer. Bandeja limpia, señor.' }
          if (cmd.op === 'summary') {
            const txt = r.mails.map((x, i) => `${i + 1}. De: ${who(x)} <${x.fromAddr}> · Asunto: ${x.subject} · ${x.snippet}`).join('\n')
            const s = await m.summarize(txt).catch(() => null)
            if (s) return { handled: true, ok: true, say: s }
          }
          const n = r.mails.length
          const head = cmd.op === 'search' ? `Encuentro ${n === 1 ? 'un correo' : n + ' correos'} con «${q}»` : `Tiene ${r.total > n ? 'más de ' + n : n === 1 ? 'un' : n} correo${n === 1 && r.total <= n ? '' : 's'} sin leer`
          return { handled: true, ok: true, say: `${head}: ` + r.mails.map((x) => `de ${who(x)}, «${x.subject}»`).join('; ') + '.' }
        }
        // enviar: DOBLE confirmación (decisión del usuario), enseñando la dirección EXACTA, el asunto y el texto
        const text = (cmd.text ?? '').trim()
        if (!cmd.to?.trim()) return { handled: true, ok: false, say: '¿A quién le mando el correo?' }
        if (!text) return { handled: true, ok: false, say: `¿Qué le digo en el correo?` }
        const v = decide({ action: 'mail.send' }, { approved: new Set(d.approved()) })
        if (v.kind === 'deny') return { handled: true, ok: false, say: v.reason }
        let to: { name: string; addr: string } | null
        try {
          to = await m.gmail.resolveTo(cmd.to)
        } catch (e) {
          return fail(e)
        }
        if (!to) return { handled: true, ok: false, say: `No sé qué dirección es «${cmd.to}»: no encuentro correos con ese nombre (o hay varios). Dígame su dirección de correo.` }
        const subject = (cmd.subject ?? '').trim() || text.split(/\s+/).slice(0, 6).join(' ')
        const detail = `Correo a ${to.addr}: ${subject}`.slice(0, 300)
        const id = randomUUID()
        const dest = to.name !== to.addr ? `${to.name} (${to.addr})` : to.addr
        pending.set(id, {
          run: async () => {
            const id2 = randomUUID()
            pending.set(id2, {
              run: async () => {
                try {
                  await m.gmail.send(to!.addr, subject, text)
                  return { ok: true, say: `Correo enviado a ${dest}.` }
                } catch (e) {
                  return { ok: false, say: e instanceof GmailError ? e.message : 'No he podido enviarlo: ' + (e instanceof Error ? e.message : String(e)).slice(0, 160) }
                }
              },
              key: 'mail.send',
              action: 'mail.send',
              detail,
              at: Date.now()
            })
            return { ok: true, say: '', confirm: { id: id2, once: true, question: `Segunda confirmación: ¿seguro que envío este correo a ${to!.addr}? Una vez enviado no se puede deshacer.` } }
          },
          key: 'mail.send',
          action: 'mail.send',
          detail,
          at: Date.now()
        })
        return { handled: true, confirm: { id, once: true, question: `Voy a enviar un correo a ${dest}. Asunto: «${subject}». Texto: «${text.length > 400 ? text.slice(0, 400) + '…' : text}». ¿Lo envío?` } }
      }
      case 'waContact': {
        const wa = d.whatsapp
        if (!wa) return { handled: true, ok: false, say: 'Todavía no sé usar WhatsApp en este ordenador.' }
        const phone = normPhone(cmd.phone, wa.prefix())
        if (!phone) return { handled: true, ok: false, say: `«${cmd.phone}» no parece un número de teléfono.` }
        const name = cap(cmd.name.trim())
        return guarded('whatsapp.contact', name, '', async () => {
          wa.saveContact({ name, phone })
          return { ok: true, say: `Guardado: ${name}, ${showPhone(phone, wa.prefix())}. Solo queda en este ordenador.` }
        })
      }
      case 'whatsapp': {
        const wa = d.whatsapp
        if (!wa) return { handled: true, ok: false, say: 'Todavía no sé usar WhatsApp en este ordenador.' }
        const to = resolveContact(cmd.to, wa.contacts(), wa.prefix())
        if (!to)
          return { handled: true, ok: false, say: `No tengo el número de «${cmd.to}». Dígame «el número de ${cap(cmd.to)} es …» o añádalo en Ajustes → WhatsApp, y se lo mando.` }
        const text = cmd.text.trim()
        if (!text) return { handled: true, ok: false, say: `¿Qué le digo a ${to.name}?` }
        const v = decide({ action: 'whatsapp.send' }, { approved: new Set(d.approved()) })
        if (v.kind === 'deny') return { handled: true, ok: false, say: v.reason }
        // DOBLE confirmación (decisión del usuario): 1.ª enseña a quién y el texto exacto; 2.ª «¿seguro?». Nunca se recuerda.
        const detail = `WhatsApp a ${to.name} (${showPhone(to.phone, wa.prefix())}): ${text}`.slice(0, 300)
        const id = randomUUID()
        pending.set(id, {
          run: async () => {
            const id2 = randomUUID()
            pending.set(id2, { run: () => wa.send(to, text), key: 'whatsapp.send', action: 'whatsapp.send', detail, at: Date.now() })
            return { ok: true, say: '', confirm: { id: id2, once: true, question: `Segunda confirmación: ¿seguro que envío este WhatsApp a ${to.name}? Una vez enviado no se puede deshacer.` } }
          },
          key: 'whatsapp.send',
          action: 'whatsapp.send',
          detail,
          at: Date.now()
        })
        return { handled: true, confirm: { id, once: true, question: `Voy a enviar por WhatsApp a ${to.name} (${showPhone(to.phone, wa.prefix())}) este mensaje: «${text}». ¿Lo envío?` } }
      }
      case 'stopTask': {
        const n = jobs.size + (d.goals?.stopAll() ?? 0)
        stopMark = Date.now()
        record('task.stop', 'parar tareas por detrás', 'allow', 'ok', `${n} en curso`)
        return { handled: true, ok: true, say: n ? `Paro ${n === 1 ? 'la tarea' : `las ${n} tareas`} por detrás: no doy ni un paso más.` : 'No estoy haciendo nada por detrás ahora mismo.' }
      }
      case 'goal': {
        if (!d.goals) return { handled: true, ok: false, say: 'Todavía no sé trabajar en tareas largas en este ordenador.' }
        record('goal.start', cmd.goal, 'allow', 'ok', cmd.done ?? '')
        return { handled: true, ok: true, say: d.goals.start(cmd.goal, cmd.done) }
      }
      case 'learn':
      case 'skills': {
        const sk = d.skills
        if (!sk) return { handled: true, ok: false, say: 'Todavía no sé aprender habilidades en este ordenador.' }
        if (cmd.kind === 'skills' && cmd.op === 'list') return { handled: true, ok: true, say: sk.describe() }
        const job = cmd.kind === 'learn' ? () => sk.learn(cmd.app, cmd.goal) : () => sk.retest(cmd.which ?? '')
        // aprender tarda (3 pruebas de verdad): por detrás, y avisa al terminar
        if (d.later) {
          void job()
            .then((out) => d.later!(out))
            .catch((e: unknown) => d.later!({ ok: false, say: `No he podido aprenderlo: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}` }))
          return { handled: true, ok: true, say: cmd.kind === 'learn' ? `Me pongo a aprender «${cmd.goal}» en ${cap(cmd.app)}: lo pruebo de verdad varias veces y le digo cómo ha ido.` : 'Vuelvo a probar esa habilidad y le digo cómo ha ido.' }
        }
        const out = await job()
        return { handled: true, ...out }
      }
      case 'propose':
        if (!d.skills) return { handled: true, ok: false, say: `Eso todavía no sé hacerlo: me falta ${cmd.what}.` }
        return { handled: true, ok: false, say: d.skills.propose(cmd.what, cmd.why ?? '', '') }
      case 'goalCtl':
        if (!d.goals) return { handled: true, ok: false, say: 'No tengo tareas largas en este ordenador.' }
        return { handled: true, ok: true, say: d.goals.ctl(cmd.op, cmd.which) }
      case 'later': {
        const s = d.schedule
        if (!s) return { handled: true, ok: false, say: 'Todavía no sé dejar órdenes para luego en este ordenador.' }
        let at: number
        if (cmd.at) {
          const [h, m] = cmd.at.split(':').map(Number)
          const x = new Date()
          x.setHours(h, m, 0, 0)
          if (x.getTime() <= Date.now()) x.setDate(x.getDate() + 1)
          at = x.getTime()
        } else at = Date.now() + (cmd.seconds ?? 0) * 1000
        if (at - Date.now() < 2500) return { handled: true, ok: false, say: '¿Para cuándo lo dejo? Dígame, por ejemplo, «en 20 segundos» o «a las 19:30».' }
        s.add(cmd.text, at)
        record('task.later', `${whenText(at)}: ${cmd.text}`.slice(0, 200), 'allow', 'ok', '')
        return { handled: true, ok: true, say: `Hecho: ${whenText(at)} haré «${cmd.text}» y le aviso. Puede seguir con lo suyo.` }
      }
      case 'pending': {
        const s = d.schedule
        if (!s) return { handled: true, ok: false, say: 'Todavía no sé dejar órdenes para luego en este ordenador.' }
        if (cmd.op === 'cancel') {
          const n = s.cancel()
          return { handled: true, ok: true, say: n ? `Quitado: ${n === 1 ? 'ya no haré la orden que tenía pendiente' : `ya no haré las ${n} órdenes que tenía pendientes`}.` : 'No tenía nada pendiente.' }
        }
        const l = s.list()
        if (!l.length) return { handled: true, ok: true, say: 'No tengo nada pendiente.' }
        return { handled: true, ok: true, say: `Tengo ${l.length === 1 ? 'una orden pendiente' : l.length + ' órdenes pendientes'}: ` + l.map((p) => `${whenText(p.at)}, «${p.text}»`).join('; ') + '.' }
      }
      case 'study':
      case 'guide': {
        const learn = d.learn
        if (!learn) return { handled: true, ok: false, say: 'Todavía no sé estudiar programas en este ordenador.' }
        const entry = findApp(cmd.app)
        const proc = entry ? await procOf(entry).catch(() => null) : null
        let w = await locate(cmd.app, entry, proc)
        const name = entry?.name ?? w?.title ?? cmd.app
        // la memoria va por el NOMBRE del programa (GOD'S FAM es «electron» en desarrollo y «GodsFam» instalado)
        const pr = name
        const startedAt = Date.now()
        const stopped = () => stopMark > startedAt
        const key = -startedAt // en la lista de tareas por detrás (para «para la tarea»)
        const background = (p: Promise<void>) => {
          const j = p.finally(() => jobs.get(key) === j && jobs.delete(key))
          jobs.set(key, j)
        }
        if (cmd.kind === 'study') {
          // la ventana en la que trabaja el usuario: se le devuelve tras cada botón que pruebe (algunos programas se ponen delante)
          const mine = await foreground().catch(() => 0)
          if (!w) {
            if (!entry) return { handled: true, ok: false, say: `No encuentro el programa «${cmd.app}» en este ordenador.` }
            const o = await run({ kind: 'open', app: cmd.app })
            if (o.handled && 'ok' in o && !o.ok) return o
            w = (await launched.get(appKey(entry.name))?.win) ?? (await waitWindow(cmd.app, proc, d.ownPids()))
            if (!w) return { handled: true, ok: false, say: `He abierto ${entry.name}, pero su ventana no ha salido a tiempo. Pídamelo otra vez en unos segundos.` }
            await sleep(1500)
            if (mine && (await foreground().catch(() => 0)) === w.h) await focusWindow(mine).catch(() => '')
          }
          const h = w.h
          const job = async () => {
            const giveBack = async () => {
              if (mine && mine !== h && (await foreground().catch(() => 0)) !== mine) await focusWindow(mine).catch(() => '')
            }
            const r = await learn.study(h, name, pr, stopped, giveBack, mine)
            record('learn.study', name, 'allow', r.ok ? 'ok' : 'error', r.say.slice(0, 300))
            return r
          }
          if (!d.later) {
            const r = await job()
            return { handled: true, ...r }
          }
          background(job().then((r) => d.later!(r)).catch((e: unknown) => d.later!({ ok: false, say: `No he podido estudiar ${name}: ${e instanceof Error ? e.message.slice(0, 120) : String(e)}` })))
          return { handled: true, ok: true, say: `Me pongo a estudiar ${name} por detrás: miro sus pestañas y pruebo los botones que abren menús y paneles (nunca los que borran, proyectan o cambian algo), y lo dejo como estaba${/god.?s\s*fam/i.test(name) ? ' y leo su ayuda en GitHub' : ''}. Siga con lo suyo: le aviso al terminar.` }
        }
        // ---- modo guía: el usuario lo hace con su ratón; S.I.O.N. dice cada paso y mira si lo ha hecho ----
        const got = await learn.stepsFor(pr, name, cmd.goal, w?.h).catch(() => null)
        if (!got?.steps.length) return { handled: true, ok: false, say: `No sé todavía cómo se hace «${cmd.goal}» en ${name}, y no lo he encontrado ni en su ayuda ni en Internet. Si quiere, pídame que estudie ${name} y lo vuelvo a intentar.` }
        const steps = got.steps
        record('learn.guide', `${name}: ${cmd.goal}`.slice(0, 200), 'allow', 'ok', `${steps.length} pasos (${got.source})`)
        const first = `${w ? '' : `Primero abra ${name}. `}Paso 1 de ${steps.length}: ${steps[0]}`
        if (!d.later) return { handled: true, ok: true, say: `Así se hace en ${name} (${got.source}):\n${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}` }
        // la guía en curso: la mueve lo que ve en la pantalla Y lo que dice el usuario («ya», «siguiente», «no lo veo»…)
        const g: Guide = { name, steps, i: 0, lastHint: '', startedAt, h: () => w?.h ?? 0, done: false }
        guide = g
        background(
          (async () => {
            let prev = ''
            let calls = 0
            let seenI = -1
            const until = Date.now() + 15 * 60_000
            while (g.i < steps.length && Date.now() < until && !stopped() && calls < 40 && guide === g) {
              await sleep(1500)
              if (!w) {
                w = await locate(cmd.app, entry, proc)
                if (!w) continue
              }
              const els = await uiSnapshot(w.h).catch(() => [])
              if (!els.length) continue
              g.els = els
              // solo cuenta un cambio de verdad (se abre o se cierra algo, aparece un botón): no el reloj, la CPU o
              // los segundos que faltan (1-1-2027: GOD'S FAM cambia números cada segundo y se mandaban 10 avisos)
              const shape = [...new Set(els.filter((e) => e.n).map((e) => `${e.t}|${e.n.replace(/\d+([.,:]\d+)*\s*(%|°C?|min|s)?/g, '#')}`))].sort().join('\n')
              // el usuario ha pasado de paso hablando: la pantalla de ahora es la nueva referencia
              if (seenI !== g.i) {
                seenI = g.i
                prev = shape
                continue
              }
              if (shape === prev) continue // no ha cambiado nada que importe: no se gasta IA
              prev = shape
              const now = describeEls(els, 140)
              calls++
              const at = g.i
              const r = await learn.judge(name, steps[at], steps[at + 1], now).catch(() => ({ done: false }) as { done: boolean; hint?: string })
              if (stopped() || guide !== g || g.i !== at) continue
              if (r.done) {
                g.i++
                seenI = g.i
                g.lastHint = ''
                d.later!({ ok: true, say: g.i < steps.length ? `Bien. Paso ${g.i + 1} de ${steps.length}: ${steps[g.i]}` : `¡Hecho! Ya lo ha conseguido en ${name}. Lo tengo apuntado por si quiere que la próxima vez lo haga yo.` })
              } else if (r.hint && !g.lastHint) {
                // una sola ayuda por paso (no agobiar); la siguiente, cuando pase al paso siguiente
                g.lastHint = r.hint
                d.later!({ ok: true, say: r.hint })
              }
            }
            if (g.i < steps.length && !stopped() && guide === g) d.later!({ ok: false, say: `Dejo de guiarle en ${name} (iba por el paso ${g.i + 1}: ${steps[g.i]}). Si quiere, pídamelo otra vez.` })
            g.done = true
            if (guide === g) guide = null
          })().catch(() => undefined)
        )
        // seguir el ratón del usuario y llevarle hasta el botón del paso («ahí no, un poco más a la derecha… ahí, pulse»)
        const cursor = d.cursor
        if (cursor)
          void (async () => {
            let last = { x: -1, y: -1 }
            let lastSaid = 0
            let lastText = ''
            let saidInside = -1
            while (!g.done && guide === g && !stopped()) {
              await sleep(450)
              const target = g.els ? stepTarget(steps[g.i] ?? '', g.els) : null
              const r = parseRect(target?.r)
              if (!r) continue
              const p = cursor()
              const moved = Math.hypot(p.x - last.x, p.y - last.y)
              last = p
              const hint = pointerHint(p, r)
              if (hint.inside) {
                // encima del botón: se dice una vez por paso (y al volver a él si se había ido)
                if (saidInside !== g.i) {
                  saidInside = g.i
                  lastSaid = Date.now()
                  lastText = hint.text
                  d.later!({ ok: true, say: hint.text, live: true })
                  record('guide.pointer', `paso ${g.i + 1}: ${target?.n}`, 'allow', 'ok', hint.text)
                }
                continue
              }
              if (saidInside === g.i && hint.dist > 40) saidInside = -1
              // solo mientras lo mueve (si lo deja quieto, no se le agobia) y sin repetir la misma frase enseguida
              if (moved < 25 || Date.now() - lastSaid < 2600) continue
              if (hint.text === lastText && Date.now() - lastSaid < 6000) continue
              lastSaid = Date.now()
              lastText = hint.text
              d.later!({ ok: true, say: hint.text, live: true })
                  record('guide.pointer', `paso ${g.i + 1}: ${target?.n}`, 'allow', 'ok', hint.text)
            }
          })().catch(() => undefined)
        return { handled: true, ok: true, say: `Le guío en ${name}, paso a paso; yo miro la pantalla y le digo el siguiente cuando vea que lo ha hecho. ${first}` }
      }
      case 'ui': {
        const pilot = d.pilot
        if (!pilot) return { handled: true, ok: false, say: 'Todavía no sé manejar programas por dentro en este ordenador.' }
        const v = decide({ action: 'ui.control' }, { approved: new Set(d.approved()) })
        if (v.kind === 'deny') return { handled: true, ok: false, say: v.reason }
        // la ventana del programa (si no está abierto, se abre y se espera a que salga)
        const entry = findApp(cmd.app)
        const proc = entry ? await procOf(entry) : null
        let w = await locate(cmd.app, entry, proc)
        let opened = ''
        // la ventana en la que trabaja el usuario: se le devuelve si el programa se la quita (trabaja por detrás)
        const mine = d.later ? await foreground().catch(() => 0) : 0
        if (!w) {
          if (!entry) return { handled: true, ok: false, say: `No encuentro el programa «${cmd.app}» en este ordenador.` }
          const o = await run({ kind: 'open', app: cmd.app })
          if (o.handled && 'ok' in o && !o.ok) return o
          w = (await launched.get(appKey(entry.name))?.win) ?? (await waitWindow(cmd.app, proc, d.ownPids()))
          if (!w) return { handled: true, ok: false, say: `He abierto ${entry.name}, pero su ventana no ha salido a tiempo. Pídamelo otra vez en unos segundos.` }
          opened = `Abro ${entry.name}. `
          await sleep(1200) // que termine de dibujarse
          if (mine && mine !== w.h && (await foreground().catch(() => 0)) === w.h) await focusWindow(mine).catch(() => '')
        }
        const name = entry?.name ?? w.title
        const pr = proc ?? w.proc.toLowerCase()
        const startedAt = Date.now()
        const target = w.h
        // tras cada paso: si el programa se ha puesto delante (los menús clásicos de Windows lo hacen al abrirse),
        // se le devuelve su ventana al usuario en cuanto el menú se cierra (con el menú abierto, quitarle el foco lo cerraría)
        const giveBack = async (act: string) => {
          if (!mine || mine === target || act === 'expand') return
          if ((await foreground().catch(() => 0)) === target) await focusWindow(mine).catch(() => '')
        }
        const go = async (confirmed: boolean): Promise<RunOut> => {
          const r = await pilot.run(w!.h, name, pr, cmd.goal, confirmed || !!cmd.confirmed, { stop: () => stopMark > startedAt, afterStep: giveBack })
          await giveBack('end')
          if (r.needs && !confirmed) return ask(r.needs, r.say)
          return { ok: r.ok, say: opened + r.say }
        }
        // pulsar algo delicado: siempre con permiso; enviar o publicar, con doble confirmación (decisión del usuario)
        const ask = (what: string, intro: string): RunOut => {
          const send = /enviar|send|publicar|publish|post|compartir|tuitear/i.test(what)
          const id = randomUUID()
          const detail = `${name}: ${cmd.goal} → «${what}»`
          const first = `${opened}${intro} ¿Lo hago?`
          pending.set(id, {
            run: async () => {
              if (!send) return go(true)
              const id2 = randomUUID()
              pending.set(id2, { run: () => go(true), key: 'ui.send', action: 'ui.send', detail, at: Date.now() })
              return { ok: true, say: '', confirm: { id: id2, once: true, question: `Segunda confirmación: ¿seguro que quiere que lo haga (${what} en ${name})? Después no se puede deshacer.` } }
            },
            key: send ? 'ui.send' : 'ui.risky',
            action: send ? 'ui.send' : 'ui.risky',
            detail,
            at: Date.now()
          })
          return { ok: false, say: first, confirm: { id, once: send || undefined, question: first } }
        }
        const job = async (): Promise<RunOut> => {
          // lo que ya sabe de este programa (o lo aprende ahora: ayuda, código, Internet) para no empezar de cero
          await d.learn?.prepare(name, name, cmd.goal, w!.h).catch(() => undefined)
          const out = await go(false)
          record('ui.control', `${name}: ${cmd.goal}`.slice(0, 200), 'allow', out.ok ? 'ok' : 'error', out.say.slice(0, 200))
          return out
        }
        // EN SEGUNDO PLANO (petición del usuario, 1-1-2027): S.I.O.N. contesta ya y sigue escuchando; el piloto trabaja
        // por dentro del programa sin tocar su ratón ni su teclado y, al terminar, le avisa. Una tarea por ventana a la vez.
        if (d.later && !wait) {
          const h = w.h
          const waiting = jobs.has(h)
          const before = jobs.get(h) ?? Promise.resolve()
          const p = before
            .then(job)
            .then((out) => d.later!(out.confirm ? { confirm: out.confirm } : { ok: out.ok, say: out.say || 'Hecho.' }))
            .catch((e: unknown) => d.later!({ ok: false, say: `No he podido terminarlo en ${name}: ${e instanceof Error ? e.message.slice(0, 120) : String(e)}` }))
            .finally(() => jobs.get(h) === p && jobs.delete(h))
          jobs.set(h, p)
          const queued = waiting ? `Cuando acabe lo que estoy haciendo en ${name}, ` : ''
          return { handled: true, ok: true, say: `${opened}${queued}${waiting ? 'me pongo' : 'Me pongo'} con ello en ${name}, por detrás. Siga con lo suyo: le aviso al terminar.` }
        }
        const out = await job()
        return out.confirm ? { handled: true, confirm: out.confirm } : { handled: true, ok: out.ok, say: out.say }
      }
      case 'gf': {
        const gf = d.gf
        if (!gf || !gf.installed()) return cmd.soft ? { handled: false } : { handled: true, ok: false, say: GF_PROBLEM.notInstalled }
        const v = decide({ action: 'godsfam.control' }, { approved: new Set(d.approved()) })
        if (v.kind === 'deny') return { handled: true, ok: false, say: v.reason }
        const fail = (e: unknown): CmdReply => {
          const say = e instanceof GfError ? e.message : GF_PROBLEM.error
          record('godsfam.control', cmd.text, 'allow', 'error', say)
          return { handled: true, ok: false, say }
        }
        const done = (say: string): CmdReply => {
          record('godsfam.control', cmd.text, 'allow', 'ok', say.slice(0, 200))
          return { handled: true, ok: true, say }
        }
        const attempt = async (): Promise<CmdReply> => {
          if (cmd.op === 'status') return done((/conectad|enlazad|vinculad|funciona|listo|abierto|puedes|puede/i.test(cmd.text) ? 'Sí, estoy conectado con GOD\'S FAM. ' : '') + describeGf(await gf.state()))
          const basic = basicAction(cmd.text)
          if (basic) {
            if (basic.type === 'mode') {
              // en GOD'S FAM el botón cambia (pon/quita): se mira antes cómo está para hacer lo que se pide
              const s = await gf.state()
              const off = /\bquita\b/i.test(cmd.text)
              const name = { black: 'el negro', white: 'el blanco', logo: 'el logo', clear: 'la pantalla limpia' }[basic.mode]
              if (off && s.mode !== basic.mode) return done(`No estaba puesto ${name}.`)
              if (!off && s.mode === basic.mode) return done(`Ya está puesto ${name}.`)
              await gf.action(basic)
              return done(off ? `Quito ${name}.` : { black: 'Pantalla en negro.', white: 'Pantalla en blanco.', logo: 'Pongo el logo.', clear: 'Quito la letra de la pantalla.' }[basic.mode])
            }
            await gf.action(basic)
            return done({ next: 'Siguiente.', prev: 'Anterior.', goLive: 'Enviado a directo.', prepareNext: 'Preparo lo siguiente del servicio.', videoPlayPause: 'Hecho.', timerPlayPause: 'Hecho.', selectItem: 'Preparado.' }[basic.type])
          }
          const reply = await gf.ask(cmd.text)
          if (!reply) {
            record('godsfam.control', cmd.text, 'allow', 'error', 'no entendida')
            return { handled: true, ok: false, say: 'GOD\'S FAM no ha entendido «' + cmd.text + '». Dígamelo de otra forma, por ejemplo «proyecta Juan 3:16» o «pon la canción…».' }
          }
          // GOD'S FAM contesta, pero diciendo que no lo ha encontrado o no puede: eso NO está hecho (el cerebro lo
          // razona después: «el versículo que dice que Dios es amor» → 1 Juan 4:8)
          if (/^(no he (encontrado|entendido|podido)|no (hay|tengo|encuentro|existe|puedo|s[eé])\b|no está|lo siento|perdone)/i.test(reply.trim())) {
            record('godsfam.control', cmd.text, 'allow', 'error', reply.slice(0, 200))
            return { handled: true, ok: false, say: reply }
          }
          return done(reply)
        }
        try {
          return await attempt()
        } catch (e) {
          if (!(e instanceof GfError && e.problem === 'notRunning')) return fail(e)
          // GOD'S FAM cerrado: se abre y se espera a que su control remoto conteste (máx. ~40 s, arranca despacio)
          const o = await run({ kind: 'open', app: "god's fam" })
          if (o.handled && 'confirm' in o) return o
          if (!o.handled || !o.ok) return o.handled ? o : fail(e)
          for (let i = 0; i < 40; i++) {
            await sleep(1000)
            try {
              await gf.state(1500)
              break
            } catch (x) {
              if (!(x instanceof GfError && x.problem === 'notRunning')) break
            }
          }
          try {
            const r = await attempt()
            return r.handled && 'say' in r && r.ok ? { ...r, say: 'Abro GOD\'S FAM. ' + r.say } : r
          } catch (e2) {
            return fail(e2)
          }
        }
      }
      case 'media': {
        // lo que suena en el navegador: el volumen del reproductor de YouTube (nunca el mezclador de Windows)
        // y teclas multimedia para pausa / siguiente (Chrome, Edge y Brave se las pasan a YouTube)
        // un navegador con la ventana oculta no sale en la lista y no se podría parar: primero se vuelve a mostrar
        if ((await revealWindows(BROWSERS).catch(() => 0)) > 0) await sleep(400)
        if (['pause', 'play', 'next', 'prev'].includes(cmd.op)) {
          const op = cmd.op as 'pause' | 'play' | 'next' | 'prev'
          const wins = (await listWindows().catch(() => [] as WinInfo[])).filter((w) => /youtube/i.test(w.title) && BROWSERS.includes(w.proc.toLowerCase()))
          // el navegador que dijo (p. ej. «en Brave») primero
          const want = (cmd as { browser?: string }).browser
          wins.sort((a, b) => Number(!!want && b.proc.toLowerCase().includes(want)) - Number(!!want && a.proc.toLowerCase().includes(want)))
          if (!wins.length) {
            // sin YouTube: la tecla multimedia (Spotify, otros reproductores)
            await mediaKey(op)
            record('media.control', op, 'allow', 'ok', 'tecla multimedia')
            return { handled: true, ok: true, say: { pause: 'He pulsado pausa.', play: 'He pulsado reproducir.', next: 'Paso al siguiente.', prev: 'Vuelvo al anterior.' }[op] }
          }
          const titleBefore = new Map(wins.map((w) => [w.h, w.title]))
          const r = await ytPlay(wins.map((w) => w.h), op)
          const where = (h: number) => { const w = wins.find((x) => x.h === h); return w ? ' en ' + (w.proc.toLowerCase() === 'msedge' ? 'Edge' : cap(w.proc.toLowerCase())) : '' }
          let ok = true
          let say: string
          if (!r.target) say = op === 'play' ? 'El vídeo ya se está reproduciendo.' : 'El vídeo ya está en pausa.'
          else if (op === 'play' || op === 'pause') {
            const want2 = op === 'play' ? 'playing' : 'paused'
            if (r.after === want2) say = (op === 'play' ? 'Reproduciendo' : 'Pausado') + where(r.target) + '.'
            else if (!r.after) say = (op === 'play' ? 'He pulsado reproducir' : 'He pulsado pausa') + where(r.target) + ', pero no puedo comprobar si ha funcionado.'
            else { ok = false; say = `He pulsado ${op === 'play' ? 'reproducir' : 'pausa'}${where(r.target)}, pero el vídeo sigue ${op === 'play' ? 'en pausa' : 'sonando'}.` }
          } else {
            await sleep(1200)
            const now = (await listWindows().catch(() => [] as WinInfo[])).find((w) => w.h === r.target)
            const changed = now && now.title !== titleBefore.get(r.target)
            if (changed) say = `${op === 'next' ? 'Siguiente' : 'Anterior'}${where(r.target)}: ${now!.title.replace(/\s*-\s*YouTube.*$/i, '').replace(/^\(\d+\)\s*/, '')}.`
            else { ok = false; say = op === 'next' ? 'He pedido el siguiente vídeo a YouTube, pero sigue el mismo.' : 'YouTube solo vuelve al anterior dentro de una lista de reproducción.' }
          }
          record('media.control', op, 'allow', ok ? 'ok' : 'error', `${say} [${r.states}]`)
          return { handled: true, ok, say }
        }
        // el volumen del REPRODUCTOR de YouTube (sus teclas): el mezclador de Windows no se toca nunca (petición del usuario, 1-1-2027)
        const wins = (await listWindows().catch(() => [] as WinInfo[])).filter((w) => /youtube/i.test(w.title) && BROWSERS.includes(w.proc.toLowerCase()))
        const want = (cmd as { browser?: string }).browser
        wins.sort((a, b) => Number(!!want && b.proc.toLowerCase().includes(want)) - Number(!!want && a.proc.toLowerCase().includes(want)))
        const yt = wins[0]
        if (!yt && cmd.auto && (cmd.op === 'up' || cmd.op === 'down')) return run({ kind: 'volume', op: cmd.op }) // no hay vídeo: el volumen general de Windows
        if (!yt) return { handled: true, ok: false, say: 'No veo ningún vídeo de YouTube abierto. El mezclador de sonido no lo toco.' }
        const r = await mediaVolume(BROWSERS, yt.h, cmd.op, cmd.value ?? 0)
        const b = r.ytBefore ?? -1
        const a = r.ytAfter ?? -1
        const pressed = (r as { pressed?: string }).pressed ?? ''
        let ok = true
        let say: string
        if (cmd.op === 'mute') say = a === 0 || (b !== 0 && a < 0) ? 'Vídeo silenciado.' : b === 0 ? 'El vídeo ya estaba silenciado.' : ((ok = false), 'He pulsado silenciar en YouTube, pero sigue sonando.')
        else if (cmd.op === 'unmute') say = b === 0 ? (a > 0 ? `Le he quitado el silencio al vídeo (${a} %).` : ((ok = false), 'He pulsado quitar el silencio en YouTube, pero sigue silenciado.')) : 'El vídeo no estaba silenciado.'
        else if (!pressed) say = b < 0 ? ((ok = false), 'No puedo leer la barra de volumen de YouTube: ¿está el vídeo a la vista?') : `El vídeo ya está al ${b} %.`
        else if (a < 0 || b < 0) say = `He cambiado el volumen en YouTube${cmd.op === 'set' ? '' : cmd.op === 'down' ? ' (más bajo)' : ' (más alto)'}, pero no puedo leer su barra para comprobarlo.`
        else if (a === b) {
          ok = false
          say = a === 100 && cmd.op === 'up' ? 'YouTube ya está al máximo.' : a === 0 && cmd.op === 'down' ? 'El vídeo ya está al mínimo.' : 'He pulsado las teclas de volumen en YouTube, pero su barra no se ha movido.'
        } else say = b === 0 && a > 0 ? `YouTube estaba silenciado: le he quitado el silencio (${a} %).` : `${a < b ? 'Bajo' : 'Subo'} YouTube del ${b} al ${a} %.`
        record('media.control', 'volumen ' + cmd.op + (cmd.value !== undefined ? ' ' + cmd.value : ''), 'allow', ok ? 'ok' : 'error', say)
        return { handled: true, ok, say }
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
        // abierto pero con la ventana escondida: se muestra primero (así cuenta como abierto y no se abre otro)
        if (proc) await revealWindows([proc]).catch(() => 0)
        // si ya está abierto, se trae al frente (no se abre otro)
        const open = findWindow(await listWindows(), cmd.app, proc, own)
        if (open && !entry.builtin) {
          if (cmd.place) await placeWindow(open.h, cmd.place)
          else if ((await focusWindow(open.h)) !== 'ok') {
            record('apps.open', entry.name, 'allow', 'error', 'no se pudo traer al frente')
            return { handled: true, ok: false, say: `${entry.name} está abierto, pero Windows no me deja ponerlo delante. Púlselo en la barra de tareas.` }
          }
          record('apps.open', entry.name, 'allow', 'ok', 'ya estaba abierto')
          return { handled: true, ok: true, say: `${entry.name} ya estaba abierto: se lo traigo${cmd.place ? ' ' + PLACE_TEXT[cmd.place] : ''}.` }
        }
        // GOD'S FAM: puede haber varias copias (una instalada vieja que no lee los datos nuevos): se abre la más nueva
        const isGf = /god.?s\s*fam/i.test(entry.name) && !/sion/i.test(entry.name)
        // GOD'S FAM a veces sigue abierto con la ventana ESCONDIDA (y no deja abrir otra copia): se saca la que ya hay
        const unhide = () => (isGf ? showHidden(GF_PROCS, "GOD'S FAM", 'sion').catch(() => 0) : Promise.resolve(0))
        const hidden = await unhide()
        if (hidden) {
          await sleep(400)
          if ((await listWindows()).some((x) => x.h === hidden)) {
            record('apps.open', entry.name, 'allow', 'ok', 'estaba abierto con la ventana escondida: sacada')
            if (cmd.place) await placeWindow(hidden, cmd.place)
            return { handled: true, ok: true, say: `${entry.name} ya estaba abierto, pero con la ventana escondida: se la he sacado${cmd.place ? ' ' + PLACE_TEXT[cmd.place] : ''}.` }
          }
        }
        const prev = new Set((await listWindows()).map((x) => x.h))
        let note = ''
        let err = ''
        if (isGf) {
          const copies = await gfCopies().catch(() => [] as GfCopy[])
          const best = copies[0]
          const inst = copies.find((x) => x.kind === 'instalado')
          if (best && process.env.SION_TEST_GF_DRYRUN) return { handled: true, ok: true, say: `(prueba) Abriría GOD'S FAM ${best.version} (${best.kind}): ${best.path}` }
          if (best) {
            err = await shell.openPath(best.path)
            if (inst && best !== inst && newer(best.version, inst.version)) note = ` El GOD'S FAM instalado es el ${inst.version}, más viejo: abro el del escritorio (${best.version}). Conviene actualizar el instalado.`
          } else err = await launch(entry)
        } else err = await launch(entry)
        if (err) {
          record('apps.open', entry.name, 'allow', 'error', err)
          return { handled: true, ok: false, say: `No he podido abrir ${entry.name}: ${err}` }
        }
        // COMPROBAR antes de decir que está hecho: que su ventana salga de verdad (GOD'S FAM tarda más: puede actualizarse al abrir)
        const win = isGf
          ? (async () => {
              let told = false
              // 60 s; y mientras el acceso del escritorio siga actualizando y compilando, hasta 4 min
              for (let i = 0; i < 480; i++) {
                await sleep(500)
                const w = (await listWindows()).find((x) => !prev.has(x.h) && !own.includes(x.pid) && isGfWindow(x.title, x.proc))
                if (w) return w
                if (i === 20 || i % 20 === 19) {
                  const busy = await gfLauncherRunning().catch(() => false)
                  if (busy && !told) {
                    told = true
                    d.later?.({ ok: true, say: 'GOD\'S FAM se está actualizando antes de abrirse; tarda un poco. Le aviso cuando salga.' })
                  }
                  if (i >= 119 && !busy) break
                }
                // la copia nueva puede haber avisado a una ya abierta y escondida (y cerrarse): cada 5 s se mira si hay una que sacar
                if (i % 10 === 9) {
                  const h = await unhide()
                  const again = h ? (await listWindows()).find((x) => x.h === h) : undefined
                  if (again) return again
                }
              }
              return null
            })()
          : waitWindow(cmd.app, proc, own, prev)
        launched.set(appKey(entry.name), { at: Date.now(), win })
        const w = await win
        if (!w) {
          record('apps.open', entry.name, 'allow', 'error', 'no ha salido ninguna ventana')
          return { handled: true, ok: false, say: `He intentado abrir ${entry.name}, pero su ventana no ha salido.${isGf ? ' Puede que se haya cerrado con un error al arrancar.' : ''}` }
        }
        if (isGf) {
          // la versión vieja sale y se cierra con un error: se mira que siga abierta y sin error
          await sleep(3000)
          const still = (await listWindows()).find((x) => x.pid === w.pid && isGfWindow(x.title, x.proc))
          const errWin = (await listWindows()).find((x) => x.pid === w.pid && /error/i.test(x.title))
          if (!still || errWin) {
            record('apps.open', entry.name, 'allow', 'error', errWin ? errWin.title : 'se ha cerrado')
            return { handled: true, ok: false, say: `GOD'S FAM ha salido pero ${errWin ? 'con un error («' + errWin.title + '»)' : 'se ha cerrado nada más abrir'}.${note || ' Puede que esta copia sea más vieja que sus datos.'}` }
          }
        }
        record('apps.open', entry.name, 'allow', 'ok', 'ventana comprobada' + (note ? ' · copia del escritorio' : ''))
        if (cmd.place) await placeWindow(w.h, cmd.place)
        return { handled: true, ok: true, say: `${entry.name} abierto${cmd.place ? ' ' + PLACE_TEXT[cmd.place] : ''}.${note}` }
      }      case 'place': {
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
          // se COMPRUEBA: la ventana tiene que desaparecer (y el programa, si no tiene más ventanas)
          const alive = (pid: number) => { try { process.kill(pid, 0); return true } catch { return false } }
          for (let i = 0; i < 12; i++) {
            await sleep(500)
            const now = await listWindows().catch(() => [] as WinInfo[])
            if (now.some((x) => x.h === w.h)) continue
            if (!alive(w.pid) || now.some((x) => x.pid === w.pid)) return { ok: true, say: `${name} cerrado.` }
          }
          const still = (await listWindows().catch(() => [] as WinInfo[])).some((x) => x.h === w.h)
          if (still) return { ok: false, say: `He pedido a ${name} que se cierre, pero sigue abierto: seguramente le pregunta algo (guardar cambios). Mírelo en la pantalla.` }
          return { ok: false, say: `La ventana de ${name} se ha ido, pero el programa sigue abierto en segundo plano.` }
        }
        const v = decide({ action: 'apps.close' }, { approved: new Set(d.approved()), procedure: key })
        if (v.kind === 'deny') return { handled: true, ok: false, say: v.reason }
        if (v.kind === 'allow') {
          const r = await doIt()
          record('apps.close', name, 'allow', r.ok ? 'ok' : 'error', r.say)
          return { handled: true, ...r }
        }
        const id = randomUUID()
        pending.set(id, { run: doIt, key, action: 'apps.close', detail: name, at: Date.now() })
        return { handled: true, confirm: { id, question: `¿Cierro ${name}? Es la primera vez que me lo pide.` } }
      }
      case 'type': {
        const entry = findApp(cmd.app)
        const proc = entry ? await procOf(entry) : null
        // si se acaba de abrir (orden anterior), se espera a SU ventana nueva
        const w = await locate(cmd.app, entry, proc)
        if (!w) {
          const l = launched.get(appKey(entry?.name ?? cmd.app))
          const say = l && Date.now() - l.at < 60_000 ? `He intentado abrir ${entry?.name ?? cmd.app}, pero no ha salido ninguna ventana donde escribir.` : `No veo ${entry?.name ?? cmd.app} abierto para escribir en él.`
          return { handled: true, ok: false, say }
        }
        const name = entry?.name ?? w.title
        const key = 'apps.type:' + (proc ?? w.proc.toLowerCase())
        const doIt = async () => {
          // por detrás (sin quitarle la ventana al usuario); si ese programa no lo deja, como una persona con el teclado
          if ((await typeBack(w.h, cmd.text).catch(() => '')) === 'ok') return { ok: true, say: `Escrito en ${name}, por detrás (sin quitarle su ventana).` }
          await typeInto(w.h, cmd.text)
          return { ok: true, say: `Escrito en ${name}.` }
        }
        const v = decide({ action: 'apps.type' }, { approved: new Set(d.approved()), procedure: key })
        if (v.kind === 'deny') return { handled: true, ok: false, say: v.reason }
        if (v.kind === 'allow') {
          const r = await doIt()
          record('apps.type', `${name}: ${cmd.text.slice(0, 80)}`, 'allow', 'ok', '')
          return { handled: true, ...r }
        }
        const id = randomUUID()
        pending.set(id, { run: doIt, key, action: 'apps.type', detail: `${name}: ${cmd.text.slice(0, 80)}`, at: Date.now() })
        return { handled: true, confirm: { id, question: `¿Escribo «${cmd.text.slice(0, 120)}» en ${name}? Es la primera vez que me pide escribir ahí.` } }
      }
      default:
        return d.extra ? d.extra(cmd, guarded) : { handled: true, ok: false, say: 'Eso todavía no sé hacerlo en este ordenador.' }
    }
  }

  /**
   * Varias órdenes seguidas (encadenadas o el plan del cerebro). Si una necesita permiso, se para ahí y lo
   * que falta se hace al contestar «sí» (con «no» no se hace nada más).
   */
  async function runMany(cmds: Command[], said: string[] = [], title = '', resume?: { id: string; from: number }, noQuip = false, noBoard = false): Promise<CmdReply> {
    const tb = d.tasks
    // «ábrelo y escribe / haz X en él»: si el programa ya está abierto, no se trae al frente (se trabaja por detrás,
    // sin quitarle su ventana al usuario; medido el 1-1-2027: el «abrir» del plan ponía el Bloc de notas delante)
    if (!resume && d.later) {
      const keep: Command[] = []
      for (let i = 0; i < cmds.length; i++) {
        const c = cmds[i]
        const same = (o: Command) => (o.kind === 'type' || o.kind === 'ui') && findApp(o.app)?.name === findApp(c.kind === 'open' ? c.app : '')?.name
        if (c.kind === 'open' && !c.place && findApp(c.app) && cmds.slice(i + 1).some(same)) {
          const entry = findApp(c.app)!
          // el paso «ui» ya abre el programa él solo (y le devuelve su ventana al usuario)
          if (cmds.slice(i + 1).some((o) => o.kind === 'ui' && same(o))) continue
          if (await locate(c.app, entry, await procOf(entry).catch(() => null)).catch(() => null)) continue
        }
        keep.push(c)
      }
      if (keep.length && keep.length < cmds.length) cmds = keep
    }
    // noBoard: la tarea con objetivo (Fase F) lleva su propia entrada en el panel
    const task = noBoard ? undefined : (resume ?? (tb && cmds.length ? { id: tb.create(title || said[0] || 'Orden', cmds).id, from: 0 } : undefined))
    let allOk = true
    let lastOk: Command | null = null
    let failedAt: number | undefined
    for (let i = 0; i < cmds.length; i++) {
      const si = (task?.from ?? 0) + i
      if (task && tb?.shouldStop(task.id)) {
        tb.finish(task.id, 'stopped')
        said.push('Tarea detenida.')
        return { handled: true, ok: true, say: said.join(' ') }
      }
      if (task) tb?.step(task.id, si, 'running')
      let r: CmdReply
      try {
        r = await run(cmds[i])
      } catch (e) {
        r = { handled: true, ok: false, say: 'No he podido hacerlo: ' + (e instanceof Error ? e.message : String(e)).slice(0, 200) }
      }
      if (!r.handled) {
        if (task) tb?.step(task.id, si, 'skipped')
        continue
      }
      if ('confirm' in r) {
        const p = pending.get(r.confirm.id)
        if (p) {
          p.then = cmds.slice(i + 1)
          p.said = said
          if (task) p.task = { id: task.id, i: si }
        }
        if (task) tb?.step(task.id, si, 'waiting', r.confirm.question)
        return { handled: true, confirm: { id: r.confirm.id, once: r.confirm.once, question: [...said, r.confirm.question].join(' ') } }
      }
      said.push(r.say)
      if (r.ok) lastOk = cmds[i]
      if (task) tb?.step(task.id, si, r.ok ? 'done' : 'error', r.say)
      if (!r.ok) {
        allOk = false
        failedAt = i
        break // si un paso falla, no se sigue a ciegas
      }
    }
    if (task) tb?.finish(task.id, allOk ? 'done' : 'error')
    // humor (casi siempre), solo si todo fue bien: nunca en errores ni permisos
    // sin bromas en las guías, los estudios y lo pendiente (se mezclaban con el paso: «Paso 1 de 5: ya sabe, señor…»)
    if (allOk && lastOk && !noQuip && !cmds.some((c) => ['guide', 'study', 'later', 'pending', 'stopTask', 'goal', 'goalCtl'].includes(c.kind))) {
      const q = quipFor(lastOk, title || said.join(' '), quipMem)
      if (q) {
        // la broma la inventa la IA para ESTA situación (sin repetir); la lista fija solo si no hay IA o tarda
        const ai = d.joke ? await Promise.race([d.joke(title || '', said.join(' ')).catch(() => null), sleep(2500).then(() => null)]) : null
        if (ai) noteJoke(ai)
        said.push(ai || q)
      }
    }
    return { handled: true, ok: allOk, say: said.join(' '), ...(failedAt !== undefined ? { done: cmds.slice(0, failedAt), left: cmds.slice(failedAt) } : {}) }
  }

  /** Respuesta del usuario a una pregunta del guardián. `remember` = «sí, y no volver a preguntar». */
  /** Fase F: quien espera la respuesta a una pregunta (una tarea con objetivo), por id de la pregunta */
  const answerHooks = new Map<string, (r: { ok: boolean; say: string; declined: boolean }) => void>()
  function onAnswered(id: string, cb: (r: { ok: boolean; say: string; declined: boolean }) => void) {
    answerHooks.set(id, cb)
  }
  async function answer(id: string, yes: boolean, remember: boolean): Promise<CmdReply> {
    const r = await answerInner(id, yes, remember)
    const h = answerHooks.get(id)
    if (h) {
      answerHooks.delete(id)
      // doble confirmación: se sigue esperando la segunda respuesta
      if (r.handled && 'confirm' in r) answerHooks.set(r.confirm.id, h)
      else h({ ok: r.handled && 'ok' in r ? r.ok && yes : false, say: r.handled && 'say' in r ? r.say : '', declined: !yes })
    }
    return r
  }
  async function answerInner(id: string, yes: boolean, remember: boolean): Promise<CmdReply> {
    const p = pending.get(id)
    pending.delete(id)
    const tb = d.tasks
    if (!p || Date.now() - p.at > 5 * 60_000) {
      if (p?.task) tb?.finish(p.task.id, 'stopped')
      return { handled: true, ok: false, say: 'Esa pregunta ya caducó. Pídamelo otra vez.' }
    }
    if (!yes || (p.task && tb?.shouldStop(p.task.id))) {
      d.log()?.add({ action: p.action, detail: p.detail, verdict: 'confirm', approvedBy: 'user', result: 'cancelled', message: 'el usuario dijo que no' })
      if (p.task) tb?.finish(p.task.id, 'stopped')
      return { handled: true, ok: true, say: p.then?.length ? 'De acuerdo, no lo hago, y dejo el resto.' : 'De acuerdo, no lo hago.' }
    }
    // lo de doble confirmación nunca se recuerda (enviar, borrar…)
    if (remember && !['double', 'forbidden'].includes(ACTIONS[p.action]?.level ?? '')) d.remember(p.key)
    if (p.task) tb?.step(p.task.id, p.task.i, 'running')
    const r = await p.run()
    // doble confirmación: el «sí» lleva a la segunda pregunta
    if (r.confirm) return { handled: true, confirm: r.confirm }
    d.log()?.add({ action: p.action, detail: p.detail, verdict: 'confirm', approvedBy: 'user', result: r.ok ? 'ok' : 'error', message: remember ? 'no volver a preguntar' : '' })
    if (p.task) tb?.step(p.task.id, p.task.i, r.ok ? 'done' : 'error', r.say)
    if (r.ok && p.then?.length) return runMany(p.then, [r.say], '', p.task ? { id: p.task.id, from: p.task.i + 1 } : undefined)
    if (p.task) tb?.finish(p.task.id, r.ok ? 'done' : 'error')
    return { handled: true, ...r }
  }
  /**
   * Lo que el usuario contesta mientras le guía (1-1-2027: «ya» y «no aparece» iban a la IA, que se inventaba
   * pasos): «ya», «siguiente», «repite», «atrás» y «no lo veo» los lleva la guía. null = no es para la guía.
   */
  async function guideReply(text: string): Promise<CmdReply | null> {
    const g = guide
    if (!g || g.done || stopMark > g.startedAt) return null
    const t = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[¿?¡!.,;:«»"]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(oye |hey )?(sion |zion )?/, '')
    const n = g.steps.length
    const step = (k: number) => `Paso ${k + 1} de ${n}: ${g.steps[k]}`
    if (/^(ya|listo|hecho|ya esta|ya lo he hecho|ya lo hice|siguiente|siguiente paso|y ahora|y ahora que|vale ya|ok ya|ya ya|hecho ya|que mas|continua|sigue|vale|ok|perfecto)$/.test(t)) {
      g.i++
      g.lastHint = ''
      if (g.i >= n) {
        g.done = true
        guide = null
        return { handled: true, ok: true, say: `¡Hecho! Ya lo ha conseguido en ${g.name}.` }
      }
      return { handled: true, ok: true, say: step(g.i) }
    }
    if (/^(para|paralo|deja|dejalo|cancela|termina|quita|acaba)( ya)?( la| esta| esa)? guia$|^(ya esta bien|dejalo|no quiero seguir|para de guiarme|deja de guiarme)$/.test(t)) {
      g.done = true
      guide = null
      return { handled: true, ok: true, say: `Vale, dejo de guiarle en ${g.name}. Cuando quiera, me lo vuelve a pedir.` }
    }
    if (/^(repite|repitelo|otra vez|que paso era|cual era|en que paso (voy|estamos|estoy)|no te he oido|como)$/.test(t)) return { handled: true, ok: true, say: step(g.i) }
    if (/^(atras|anterior|paso anterior|vuelve atras|el anterior)$/.test(t)) {
      g.i = Math.max(0, g.i - 1)
      g.lastHint = ''
      return { handled: true, ok: true, say: step(g.i) }
    }
    if (/\b(no (lo |la )?(veo|encuentro|aparece|sale|esta|hay|me sale|me aparece)|donde (esta|lo encuentro|se pulsa)|no se donde|no (lo )?entiendo|no funciona|ayuda)\b/.test(t)) {
      const h = g.h()
      const els = h ? await uiSnapshot(h).catch(() => []) : []
      if (!els.length) return { handled: true, ok: true, say: `No veo ${g.name} abierto. Ábralo y seguimos: ${step(g.i)}` }
      const w = await d.learn?.where?.(g.name, g.steps[g.i], describeEls(els, 160)).catch(() => null)
      return { handled: true, ok: true, say: w ?? `Ahora mismo no lo veo en la pantalla de ${g.name}. ${step(g.i)}` }
    }
    return null
  }
  return { run, runMany, answer, guideReply, onAnswered }
}

/** Lo que hay en GOD'S FAM contado en una o dos frases. */
export function describeGf(s: GfState): string {
  const parts: string[] = []
  if (s.mode === 'black') parts.push('La pantalla está en negro.')
  else if (s.mode === 'white') parts.push('La pantalla está en blanco.')
  else if (s.mode === 'logo') parts.push('Está puesto el logo.')
  if (s.live) {
    const n = s.live.slides.length
    parts.push(`En directo: «${s.live.title}»${n > 1 ? `, diapositiva ${s.live.index + 1} de ${n}` : ''}.`)
  } else parts.push('No hay nada en directo.')
  if (s.preview && s.preview.title !== s.live?.title) parts.push(`Preparado: «${s.preview.title}».`)
  const items = s.service?.items ?? []
  if (items.length) {
    const at = items.findIndex((i) => i.id === (s.liveItemId ?? s.previewItemId))
    const next = items[at + 1]
    parts.push(`El servicio tiene ${items.length} ${items.length === 1 ? 'elemento' : 'elementos'}${next ? `; lo siguiente es «${next.title}»` : ''}.`)
  } else parts.push('El servicio está vacío.')
  if (!s.projectionOpen) parts.push('La proyección está cerrada.')
  return parts.join(' ')
}
