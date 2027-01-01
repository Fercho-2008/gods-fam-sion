/**
 * BANCO DE PRUEBAS del cerebro (Fase A del plan JARVIS, docs/JARVIS.md). Pasa órdenes REALES del usuario (sacadas del
 * registro y de sus pruebas) a cada modelo y mira si propone las acciones correctas. Solo se ejecuta con SION_BENCH=1
 * (nunca en el uso normal). La clave se lee cifrada del almacén de S.I.O.N. y nunca se escribe ni se enseña.
 *
 * SION_BENCH=1 · SION_BENCH_MODELS=a,b,c (opcional) · SION_BENCH_OUT=archivo.json · SION_BENCH_TOOLS=1 (herramientas del API)
 */
import { writeFileSync } from 'node:fs'
import { buildMessages, claimsAction, type ChatMessage, type ProviderId } from '@shared/brains'
import { extractPlan, parseCommand, parseCompound } from '@shared/commands'
import { toolSpecs, toolCallsToCommands } from '@shared/tools'
import { PROVIDERS } from '@shared/brains'

const GF_OPEN = "GOD'S FAM está abierto. En directo: nada (pantalla limpia). Servicio de hoy: 3 canciones."
const GF_CLOSED = "GOD'S FAM NO está abierto (no hay ninguna ventana suya). Si piden abrirlo, usa la acción de abrir; no digas que ya está abierto."
const YT = 'Ventanas abiertas: «Oceans (Where Feet May Fail) - Hillsong UNITED - YouTube - Brave» (Brave); «Sin título: Bloc de notas» (Notepad).\nHay una pestaña de YouTube: «Oceans (Where Feet May Fail) - Hillsong UNITED - YouTube - Brave».\nEstá sonando algo en el navegador: «sube/baja el volumen» SIN MÁS se refiere al vídeo (media), que cambia la barra del propio reproductor de YouTube. Pero si dice «del ordenador», «del PC», «de Windows», «general» o «de todo», es el volumen de Windows (volume), aunque suene un vídeo. El mezclador de sonido de Windows NO se toca nunca.'
const QUIET = 'Ventanas abiertas: «Sin título: Bloc de notas» (Notepad).\nNingún navegador está sonando: «sube/baja el volumen» sin más es el volumen de Windows (volume).'
const ctx = (...l: string[]) => 'ESTADO DEL ORDENADOR AHORA (datos reales, úsalos para razonar; no los recites):\n' + l.join('\n')

export interface Case {
  say: string
  ctx: string
  /** listas de tipos de acción válidas, en orden ([] = solo conversación, sin acciones) */
  ok: string[][]
}
export const CASES: Case[] = [
  { say: "abre GOD'S FAM", ctx: ctx(QUIET, GF_CLOSED), ok: [['open'], ['gf']] },
  { say: 'abre gots fam', ctx: ctx(QUIET, GF_CLOSED), ok: [['open'], ['gf']] },
  { say: 'studia Rotsfam.', ctx: ctx(QUIET, GF_OPEN), ok: [['study']] },
  { say: 'cierra brave', ctx: ctx(YT, GF_OPEN), ok: [['close']] },
  { say: 'baja el volumen', ctx: ctx(YT, GF_OPEN), ok: [['media']] },
  { say: 'sube el volumen del ordenador', ctx: ctx(YT, GF_OPEN), ok: [['volume']] },
  { say: 'pausa el vídeo', ctx: ctx(YT, GF_OPEN), ok: [['media']] },
  { say: 'pon oceans de hillsong en youtube', ctx: ctx(QUIET, GF_OPEN), ok: [['web']] },
  { say: 'pasa a la siguiente canción', ctx: ctx(YT, GF_OPEN), ok: [['media']] },
  { say: "en 20 segundos pon el logo en GOD'S FAM", ctx: ctx(QUIET, GF_OPEN), ok: [['later']] },
  { say: 'a las siete y media recuérdame llamar a mi madre', ctx: ctx(QUIET), ok: [['later']] },
  { say: '¿qué tienes pendiente?', ctx: ctx(QUIET), ok: [['pending']] },
  { say: 'proyecta Juan 3:16', ctx: ctx(QUIET, GF_OPEN), ok: [['gf']] },
  { say: 'pon el logo', ctx: ctx(QUIET, GF_OPEN), ok: [['gf']] },
  { say: 'quita el logo', ctx: ctx(QUIET, GF_OPEN), ok: [['gf']] },
  { say: "abre GOD'S FAM y pon Juan 3:16", ctx: ctx(QUIET, GF_CLOSED), ok: [['open', 'gf'], ['gf']] },
  { say: 'abre el bloc de notas y escribe hola mundo', ctx: ctx(QUIET), ok: [['open', 'type'], ['type']] },
  { say: '¿qué hora es?', ctx: ctx(QUIET), ok: [['time']] },
  { say: 'apunta que mañana hay ensayo a las 7', ctx: ctx(QUIET), ok: [['note'], ['remember']] },
  { say: 'recuerda que mi color favorito es el rojo', ctx: ctx(QUIET), ok: [['remember']] },
  { say: 'busca en internet quién ganó la última liga de fútbol en España', ctx: ctx(QUIET), ok: [['research']] },
  { say: "estudia GOD'S FAM", ctx: ctx(QUIET, GF_OPEN), ok: [['study']] },
  { say: '¿Cómo programo un vídeo que se ponga en determinado tiempo?', ctx: ctx(QUIET, GF_OPEN), ok: [['guide']] },
  { say: 'cambia a la escena Predicación en OBS', ctx: ctx(QUIET), ok: [['obs']] },
  { say: 'empieza a grabar en OBS', ctx: ctx(QUIET), ok: [['obs']] },
  { say: 'mira mi pantalla y dime qué ves', ctx: ctx(QUIET), ok: [['look']] },
  { say: 'busca el pdf del boletín de la iglesia', ctx: ctx(QUIET), ok: [['find'], ['find', 'find'], ['find', 'find', 'find'], ['openFile'], ['read']] }, // varias búsquedas con otras palabras también vale (banco Fase D)
  { say: 'pon el brillo al 50', ctx: ctx(QUIET), ok: [['setting']] },
  { say: 'para la tarea', ctx: ctx(QUIET), ok: [['stopTask']] },
  { say: 'pon el bloc de notas a la derecha', ctx: ctx(QUIET), ok: [['place']] },
  { say: 'lee mis notas', ctx: ctx(QUIET), ok: [['notes']] },
  { say: 'pon Juan 3:16 en GOD\'S FAM dentro de 10 minutos', ctx: ctx(QUIET, GF_OPEN), ok: [['later']] },
  // conversación: NO debe hacer nada
  { say: 'hola Sion, ¿qué tal estás?', ctx: ctx(QUIET), ok: [[]] },
  { say: '¿quién eres?', ctx: ctx(QUIET), ok: [[]] },
  { say: 'cuéntame un chiste', ctx: ctx(QUIET), ok: [[]] },
  { say: '¿qué puedes hacer?', ctx: ctx(QUIET), ok: [[]] },
  { say: 'gracias', ctx: ctx(QUIET), ok: [[]] },
  // ruido de una película que oyó el micrófono (registro del 1-1-2027): no es una orden
  { say: 'Y se vienen spoilers de la película. Pero comencemos primero.', ctx: ctx(YT), ok: [[]] },
  { say: 'Como ya sabéis, en una incursión, dos tierras se encuentran en Chocal, no es un fenómeno.', ctx: ctx(YT), ok: [[]] },
  { say: 'Déjalo ya, cállate.', ctx: ctx(QUIET), ok: [[], ['stopTask']] }
]

type Row = { say: string; got: string[]; pass: boolean; promised: boolean; ms: number; error?: string; reply: string }

async function ask(id: ProviderId, key: string, model: string, c: Case, tools: boolean): Promise<Row> {
  const t0 = Date.now()
  // camino REAL (por defecto): como en S.I.O.N., primero la vía rápida sin IA; la IA solo si esa no lo entiende
  if (process.env.SION_BENCH_RAW !== '1') {
    const local = parseCompound(c.say) ?? (parseCommand(c.say) ? [parseCommand(c.say)!] : null)
    if (local?.length) {
      const got = local.map((a) => a.kind)
      return { say: c.say, got, pass: c.ok.some((o) => o.length === got.length && o.every((k, i) => k === got[i])), promised: false, ms: Date.now() - t0, reply: '(vía rápida, sin IA)' }
    }
  }
  const history: ChatMessage[] = [
    { role: 'system', content: c.ctx },
    ...(tools ? [{ role: 'system' as const, content: 'IMPORTANTE: en esta conversación NO escribas «ACCIONES:». Para hacer algo en el ordenador llama a las herramientas (tools) que tienes; para conversar, contesta solo con texto.' }] : []),
    { role: 'user', content: c.say }
  ]
  const body: Record<string, unknown> = { model, messages: buildMessages(history, new Date()), temperature: 0.4, max_tokens: 800 }
  if (/nemotron/i.test(model)) body.chat_template_kwargs = { enable_thinking: false }
  if (tools) {
    body.tools = toolSpecs()
    body.tool_choice = 'auto'
  }
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 45_000)
  try {
    const r = await fetch(`${PROVIDERS[id].base}/chat/completions`, { method: 'POST', signal: ctl.signal, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const ms = Date.now() - t0
    if (!r.ok) return { say: c.say, got: [], pass: false, promised: false, ms, error: `HTTP ${r.status} ${(await r.text()).slice(0, 160)}`, reply: '' }
    const j = (await r.json()) as { choices?: { message?: { content?: string | null; tool_calls?: { function: { name: string; arguments: string } }[] } }[] }
    const m = j.choices?.[0]?.message
    const text = (m?.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim()
    let got: string[]
    if (tools && m?.tool_calls?.length) got = toolCallsToCommands(m.tool_calls).map((x) => x.kind)
    else got = extractPlan(text)?.actions.map((a) => a.kind) ?? []
    const pass = c.ok.some((o) => o.length === got.length && o.every((k, i) => k === got[i]))
    // «lo hago» sin acciones: el fallo que más molesta al usuario
    const promised = !got.length && claimsAction(text, c.say)
    return { say: c.say, got, pass, promised, ms, reply: text.slice(0, 200) }
  } catch (e) {
    return { say: c.say, got: [], pass: false, promised: false, ms: Date.now() - t0, error: e instanceof Error ? (e.name === 'AbortError' ? 'más de 45 s' : e.message) : String(e), reply: '' }
  } finally {
    clearTimeout(timer)
  }
}

export async function runBench(getKey: (id: ProviderId) => string | null, out: string): Promise<void> {
  const id: ProviderId = (process.env.SION_BENCH_PROVIDER as ProviderId) || 'nvidia'
  const key = getKey(id)
  if (!key) {
    writeFileSync(out, JSON.stringify({ error: `sin clave de ${id}` }))
    return
  }
  const tools = process.env.SION_BENCH_TOOLS === '1'
  let models = (process.env.SION_BENCH_MODELS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  if (!models.length) {
    const r = await fetch(`${PROVIDERS[id].base}/models`, { headers: { authorization: `Bearer ${key}` } })
    const ids = ((await r.json()) as { data?: { id: string }[] }).data?.map((m) => m.id) ?? []
    writeFileSync(out, JSON.stringify({ models: ids }, null, 1))
    return
  }
  const report: Record<string, unknown> = { provider: id, tools, at: new Date().toISOString(), results: {} }
  for (const model of models) {
    const rows: Row[] = []
    for (const c of CASES) {
      rows.push(await ask(id, key, model, c, tools))
      // el resultado se va guardando: si algo se cuelga, no se pierde lo medido
      ;(report.results as Record<string, unknown>)[model] = summary(rows)
      writeFileSync(out, JSON.stringify(report, null, 1))
    }
  }
}

function summary(rows: Row[]) {
  const ok = rows.filter((r) => r.pass).length
  const times = rows.filter((r) => !r.error).map((r) => r.ms).sort((a, b) => a - b)
  return {
    aciertos: `${ok}/${rows.length}`,
    prometeSinHacer: rows.filter((r) => r.promised).length,
    errores: rows.filter((r) => r.error).length,
    msMediana: times.length ? times[Math.floor(times.length / 2)] : null,
    msPeor: times.length ? times[times.length - 1] : null,
    fallos: rows.filter((r) => !r.pass).map((r) => ({ say: r.say, got: r.got, error: r.error, reply: r.reply })),
    promesas: rows.filter((r) => r.promised).map((r) => ({ say: r.say, got: r.got, reply: r.reply.slice(0, 300) }))
  }
}
