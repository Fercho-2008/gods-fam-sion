/** Paneles del centro de mando. Todo lo que enseñan sale de datos reales del proceso principal. */
import { useEffect, useState } from 'react'
import type { AppStatus, PcHealth, QuickAction, TaskState } from '../../preload/index'
import { progress, type StepState } from '../../shared/tasks'
import { ACTIONS } from '../../shared/guardian'
import { Icon, type IconName } from './icons'
import { hms, useElapsed, useVisiblePoll } from './hooks'

const GB = (b: number) => (b / 1024 ** 3).toFixed(1).replace('.', ',')
const level = (v: number | null) => (v === null ? 'none' : v >= 90 ? 'hot' : v >= 70 ? 'warm' : 'ok')

function Meter({ icon, label, value, sub }: { icon: IconName; label: string; value: number | null; sub?: string }) {
  return (
    <div className="meter">
      <Icon name={icon} size={26} className="mi" />
      <div className="mb">
        <div className="mt">
          <span>{label}</span>
          <b className="num">{value === null ? '—' : `${value} %`}</b>
        </div>
        <div className={`bar ${level(value)}`}>
          <i style={{ width: `${value ?? 0}%` }} />
        </div>
        {sub && <small>{sub}</small>}
      </div>
    </div>
  )
}

/** Salud del PC + programas, en la columna izquierda. */
export function HealthPanel({ apps, onAdd }: { apps: AppStatus[]; onAdd: () => void }) {
  const [h, setH] = useState<PcHealth | null>(null)
  useVisiblePoll(() => window.sion.pcHealth().then(setH), 5000)
  const busy = !!h && ((h.cpu ?? 0) >= 85 || h.ram.pct >= 90)
  return (
    <section className="p health">
      <header className="ph">
        <h2>
          <Icon name="pulso" /> Salud del sistema
        </h2>
        {h && <span className={`tag ${busy ? 'warn' : 'good'}`}>{busy ? 'Exigido' : 'Normal'}</span>}
      </header>
      <div className="meters">
        <Meter icon="cpu" label="Procesador" value={h?.cpu ?? null} />
        <Meter icon="ram" label="Memoria" value={h?.ram.pct ?? null} sub={h ? `${GB(h.ram.used)} de ${GB(h.ram.total)} GB` : undefined} />
        <Meter
          icon="gpu"
          label="Gráfica"
          value={h?.gpu ?? null}
          sub={!h ? undefined : h.gpu === null ? 'midiendo… (cada 30 s)' : h.gpuTemp !== null ? `${h.gpuTemp} °C` : 'temperatura no disponible'}
        />
        <div className="meter">
          <Icon name="red" size={26} className="mi" />
          <div className="mb">
            <div className="mt">
              <span>Red</span>
              <b className={h ? (h.online ? 'okc' : 'errc') : ''}>{!h ? '—' : h.online ? 'Conectado' : 'Sin Internet'}</b>
            </div>
            <small>{h?.wifi ? `Wifi «${h.wifi.ssid}»${h.wifi.signal !== null ? ` · señal ${h.wifi.signal} %` : ''}` : h?.online ? 'Por cable' : ' '}</small>
          </div>
        </div>
      </div>
      <header className="ph sub">
        <h2>
          <Icon name="apps" /> Programas
        </h2>
        <button type="button" className="link" onClick={onAdd}>
          Añadir
        </button>
      </header>
      <ul className="applist">
        {apps.map((a) => (
          <li key={a.id} className={a.state}>
            <span>{a.name}</span>
            <em>{APP_STATE[a.state]}</em>
          </li>
        ))}
        {!apps.length && <li className="instalada"><span>Comprobando programas…</span></li>}
      </ul>
    </section>
  )
}
export const APP_STATE: Record<AppStatus['state'], string> = { abierta: 'Abierto', instalada: 'Instalado', 'no-instalada': 'No instalado' }

const STEP_ICON: Record<StepState, string> = { pending: '', running: '', done: '✓', error: '✕', waiting: '?', skipped: '–' }
const STATUS_TEXT: Record<TaskState['status'], string> = { running: 'En curso', waiting: 'Esperando por usted', paused: 'En pausa', done: 'Completada', error: 'Con errores', stopped: 'Detenida' }

export function TaskSteps({ t, details }: { t: TaskState; details: boolean }) {
  return (
    <ol className="steps">
      {t.steps.map((s, i) => (
        <li key={i} className={s.state}>
          <span className="si">{STEP_ICON[s.state]}</span>
          <div>
            <span>{s.label}</span>
            {details && s.note && <small>{s.note}</small>}
          </div>
        </li>
      ))}
    </ol>
  )
}

/** La tarea en curso (o la última). El porcentaje sale de los pasos terminados. */
export function TaskPanel({ task }: { task: TaskState | null }) {
  const [details, setDetails] = useState(false)
  const live = !!task && (task.status === 'running' || task.status === 'waiting')
  const secs = useElapsed(task?.startedAt ?? Date.now(), task?.endedAt, live)
  if (!task)
    return (
      <section className="p task">
        <header className="ph">
          <h2>
            <Icon name="tareas" /> Tarea activa
          </h2>
        </header>
        <p className="empty">Ninguna tarea en curso. Pídale algo a Sion o pulse una acción rápida.</p>
      </section>
    )
  const pct = progress(task)
  return (
    <section className={`p task ${task.status}`}>
      <header className="ph">
        <h2 title={task.title}>
          <Icon name="tareas" /> {task.title}
        </h2>
        <span className="num dimc">{hms(secs)}</span>
      </header>
      <div className="tprog">
        <div className="bar task-bar">
          <i style={{ width: `${pct}%` }} />
        </div>
        <b className="num">{pct} %</b>
      </div>
      <div className={`tstat ${task.status}`}>{STATUS_TEXT[task.status]}</div>
      <TaskSteps t={task} details={details} />
      <div className="tact">
        <button type="button" className="stopb" disabled={!live} onClick={() => void window.sion.stopTask(task.id)}>
          <Icon name="stop" size={14} /> Detener tarea
        </button>
        <button type="button" className="quiet" onClick={() => setDetails(!details)}>
          {details ? 'Ocultar detalles' : 'Detalles'}
        </button>
      </div>
    </section>
  )
}

/** Acciones rápidas: cada una envía su orden por el mismo camino que si la escribiera el usuario. */
export function QuickPanel({ quick, busy, onRun, onEdit }: { quick: QuickAction[]; busy: boolean; onRun: (text: string) => void; onEdit: () => void }) {
  return (
    <section className="p quick">
      <header className="ph">
        <h2>
          <Icon name="rayo" /> Acciones rápidas
        </h2>
        <button type="button" className="link" onClick={onEdit}>
          Personalizar
        </button>
      </header>
      <div className="qgrid">
        {quick.map((q) => (
          <button key={q.label} type="button" className="qbtn" disabled={busy} title={`Orden: «${q.text}»`} onClick={() => onRun(q.text)}>
            {q.label}
          </button>
        ))}
      </div>
    </section>
  )
}

interface LogRow {
  at: string
  action: string
  detail: string
  result: string
}
const RESULT: Record<string, string> = { ok: 'hecho', error: 'falló', cancelled: 'cancelado', pending: 'pendiente' }
export function logText(r: LogRow) {
  return `${ACTIONS[r.action]?.label ?? r.action}${r.detail ? `: ${r.detail.split(/[\\/]/).pop()}` : ''}`
}

/** Registro de actividad: lo que S.I.O.N. ha hecho de verdad (el mismo registro que audita el guardián). */
export function ActivityPanel({ tick }: { tick: number }) {
  const [rows, setRows] = useState<LogRow[]>([])
  const load = () => window.sion.recentLog().then((l) => setRows((l as LogRow[]).slice(0, 30)))
  useVisiblePoll(load, 20_000)
  useEffect(() => {
    void load()
  }, [tick])
  return (
    <section className="p activity">
      <header className="ph">
        <h2>
          <Icon name="lista" /> Registro de actividad
        </h2>
        <span className="dimc">Últimas acciones</span>
      </header>
      <ul className="log">
        {rows.map((r, i) => (
          <li key={i} className={r.result}>
            <time className="num">{new Date(r.at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</time>
            <span>{logText(r)}</span>
            <em>{RESULT[r.result] ?? r.result}</em>
          </li>
        ))}
        {!rows.length && <li className="emptyl">Todavía no ha hecho nada en este PC.</li>}
      </ul>
    </section>
  )
}
