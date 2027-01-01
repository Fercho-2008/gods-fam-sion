/** Secciones de la navegación. Las que aún no tienen nada detrás lo dicen claramente («Pendiente»). */
import { useEffect, useState } from 'react'
import type { AppStatus, QuickAction, TaskState } from '../../preload/index'
import { progress } from '../../shared/tasks'
import { APP_STATE, TaskSteps, logText } from './panels'
import { Icon, type IconName } from './icons'
import { useVisiblePoll } from './hooks'

/** Añadir un programa propio: se elige entre los del menú Inicio (así S.I.O.N. sabe abrirlo y reconocerlo). */
function AddApp({ onChanged }: { onChanged: () => void }) {
  const [names, setNames] = useState<string[]>([])
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => {
    void window.sion.startMenuApps().then(setNames)
  }, [])
  async function add() {
    setErr('')
    const r = await window.sion.addApp(name)
    if (!r.ok) return setErr(r.error)
    setName('')
    onChanged()
  }
  return (
    <section className="p appcard addapp">
      <header className="ph">
        <h2>
          <Icon name="apps" /> Añadir programa
        </h2>
      </header>
      <p className="addhelp">Escriba el nombre y elija uno de los programas que tiene instalados.</p>
      <form
        className="keyrow addrow"
        onSubmit={(e) => {
          e.preventDefault()
          void add()
        }}
      >
        <input list="startmenu" value={name} placeholder="Por ejemplo: Adobe Premiere Pro" onChange={(e) => setName(e.target.value)} aria-label="Nombre del programa" />
        <datalist id="startmenu">
          {names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <button type="submit" disabled={!name.trim()}>
          Añadir
        </button>
      </form>
      {err && <div className="note err addhelp">{err}</div>}
    </section>
  )
}

export function AppsPage({ apps, onRun, busy, onChanged }: { apps: AppStatus[]; onRun: (text: string) => void; busy: boolean; onChanged: () => void }) {
  return (
    <div className="page">
      <section className="p intro">
        <h2>Aplicaciones</h2>
        <p>
          Lo que S.I.O.N. sabe de cada programa <b>ahora mismo</b>. «Instalado» y «Abierto» se comprueban en este PC. Una <b>integración propia</b> (por ejemplo, saber qué escena tiene OBS)
          solo aparece cuando existe de verdad: hasta entonces se indica como pendiente.
        </p>
      </section>
      <div className="appcards">
        {apps.map((a) => (
          <section key={a.id} className={`p appcard ${a.state}`}>
            <header className="ph">
              <h2>{a.name}</h2>
              <span className={`tag ${a.state === 'abierta' ? 'good' : 'idle'}`}>{APP_STATE[a.state]}</span>
            </header>
            <dl>
              <dt>Lo que puede hacer hoy</dt>
              <dd>{a.integration}</dd>
              <dt>Integración propia</dt>
              <dd className={a.planned ? 'pend' : 'dimc'}>{a.planned ? `Pendiente: ${a.planned}` : 'No prevista por ahora'}</dd>
            </dl>
            <div className="tact">
              {a.state === 'instalada' && (
                <button type="button" disabled={busy} onClick={() => onRun(`abre ${a.name}`)}>
                  Abrir
                </button>
              )}
              {a.state === 'abierta' && (
                <>
                  <button type="button" disabled={busy} onClick={() => onRun(`maximiza ${a.name}`)}>
                    Traer delante
                  </button>
                  <button type="button" className="quiet" disabled={busy} onClick={() => onRun(`cierra ${a.name}`)}>
                    Cerrar
                  </button>
                </>
              )}
              <button type="button" className="quiet rm" title="Quitar de la lista (el programa no se desinstala)" onClick={() => void window.sion.removeApp(a.id).then(onChanged)}>
                Quitar de la lista
              </button>
            </div>
          </section>
        ))}
        <AddApp onChanged={onChanged} />
      </div>
    </div>
  )
}

export function TasksPage({ tasks }: { tasks: TaskState[] }) {
  const STATUS: Record<TaskState['status'], string> = { running: 'En curso', waiting: 'Esperando por usted', paused: 'En pausa', done: 'Completada', error: 'Con errores', stopped: 'Detenida' }
  return (
    <div className="page">
      <section className="p intro">
        <h2>Tareas</h2>
        <p>Cada orden que S.I.O.N. ejecuta queda aquí con sus pasos reales (las de esta sesión; al cerrar el programa se vacía).</p>
      </section>
      {!tasks.length && <p className="empty">Todavía no ha hecho ninguna tarea en esta sesión.</p>}
      <div className="tasklist">
        {tasks.map((t) => (
          <section key={t.id} className={`p task ${t.status}`}>
            <header className="ph">
              <h2 title={t.title}>{t.title}</h2>
              <span className="dimc num">
                {new Date(t.startedAt).toLocaleTimeString('es-ES')} · {STATUS[t.status]} · {progress(t)} %
              </span>
            </header>
            <TaskSteps t={t} details />
            {(t.status === 'running' || t.status === 'waiting') && (
              <div className="tact">
                <button type="button" className="stopb" onClick={() => void window.sion.stopTask(t.id)}>
                  <Icon name="stop" size={14} /> Detener tarea
                </button>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}

interface LogRow {
  at: string
  action: string
  detail: string
  verdict: string
  approvedBy: string
  result: string
  message: string
}
const VERDICT: Record<string, string> = { allow: 'Permitido', confirm: 'Con su permiso', 'double-confirm': 'Doble permiso', deny: 'Bloqueado' }
const RESULT: Record<string, string> = { ok: 'Hecho', error: 'Falló', cancelled: 'Cancelado', pending: 'Pendiente' }

export function HistoryPage() {
  const [rows, setRows] = useState<LogRow[]>([])
  useVisiblePoll(() => window.sion.recentLog().then((l) => setRows(l as LogRow[])), 15_000)
  return (
    <div className="page">
      <section className="p intro">
        <h2>Historial</h2>
        <p>Registro de todo lo que S.I.O.N. ha hecho en este PC y quién lo permitió. Lo guarda el guardián y no se puede borrar desde aquí.</p>
      </section>
      <section className="p">
        <table className="hist">
          <thead>
            <tr>
              <th>Cuándo</th>
              <th>Qué</th>
              <th>Permiso</th>
              <th>Resultado</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={r.result}>
                <td className="num">{new Date(r.at).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
                <td title={r.detail}>{logText(r)}</td>
                <td>{VERDICT[r.verdict] ?? r.verdict}</td>
                <td>
                  {RESULT[r.result] ?? r.result}
                  {r.message ? <small> · {r.message}</small> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="empty">Todavía no hay nada en el historial.</p>}
      </section>
    </div>
  )
}

/** Sección que todavía no existe: se dice qué hará y qué falta, sin datos inventados. */
export function PendingPage({ icon, title, what, needs }: { icon: IconName; title: string; what: string[]; needs: string }) {
  return (
    <div className="page">
      <section className="p pending">
        <Icon name={icon} size={44} className="pi" />
        <h2>{title}</h2>
        <span className="tag idle">Pendiente</span>
        <p>Esta sección todavía no está hecha. Cuando lo esté, servirá para:</p>
        <ul>
          {what.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
        <p className="dimc">{needs}</p>
      </section>
    </div>
  )
}

/** Editor de las acciones rápidas (en Ajustes). */
export function QuickEditor({ quick, onSave }: { quick: QuickAction[]; onSave: (q: QuickAction[]) => void }) {
  const [rows, setRows] = useState(quick)
  const [msg, setMsg] = useState('')
  useEffect(() => setRows(quick), [quick])
  const valid = rows.every((r) => r.label.trim() && r.text.trim().length >= 2)
  return (
    <section className="p voicep" id="quick-editor">
      <header className="ph">
        <h2>Acciones rápidas</h2>
        <span className="dimc">Hasta 12. Cada una es una orden en palabras, como si la escribiera usted.</span>
      </header>
      <div className="qedit">
        {rows.map((r, i) => (
          <div key={i} className="qrow">
            <input aria-label="Nombre del botón" maxLength={30} value={r.label} placeholder="Nombre del botón" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <input aria-label="Orden" maxLength={200} value={r.text} placeholder="Orden, p. ej. «abre OBS y pon el volumen al 30»" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
            <button type="button" className="quiet" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
              Quitar
            </button>
          </div>
        ))}
        <div className="actions">
          <button type="button" disabled={rows.length >= 12} onClick={() => setRows([...rows, { label: '', text: '' }])}>
            Añadir acción
          </button>
          <button
            type="button"
            disabled={!valid}
            onClick={() =>
              void window.sion.setQuick(rows.map((r) => ({ label: r.label.trim(), text: r.text.trim() }))).then((q) => {
                onSave(q)
                setMsg('Guardado.')
              })
            }
          >
            Guardar
          </button>
          {msg && <span className="ok">{msg}</span>}
        </div>
      </div>
    </section>
  )
}
