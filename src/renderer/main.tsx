import { StrictMode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { BrainStatus, SionApi, Turn } from '../preload/index'
import { KEY_GUIDE, type ProviderId } from '../shared/brains'
import { startOrb } from './orb'
import './app.css'

declare global {
  interface Window {
    sion: SionApi
  }
}

type Tab = 'centro' | 'ajustes'
interface Msg extends Turn {
  meta?: string
  error?: boolean
  suggest?: ProviderId | null
}

/** Nivel que mueve la esfera: compartido entre el chat y la esfera sin re-renderizar React. */
const orbLevel = { v: 0.06 }

function Clock() {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="clock">
      <span>{now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
      <b>{now.toLocaleTimeString('es-ES')}</b>
    </div>
  )
}

function Stage({ thinking }: { thinking: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let t = 0
    // reposo: respiración suave; pensando: pulsos
    return startOrb(ref.current!, () => {
      t += 1 / 30
      return orbLevel.v + (thinking ? Math.max(0, Math.sin(t * 5)) * 0.35 : Math.sin(t) * 0.02)
    })
  }, [thinking])
  return (
    <section className="p stage">
      <canvas ref={ref} />
      <div className="name">
        <b>S.I.O.N.</b>
        <span>GOD&apos;S FAM</span>
      </div>
      <div className="online">
        ESTADO <span className={thinking ? 'gold' : 'ok'}>{thinking ? 'PENSANDO' : 'EN LÍNEA'}</span>
      </div>
      <div className="acro">
        <b>S</b>ervicio <b>I</b>nteligente de <b>O</b>peraciones y <b>N</b>ecesidades
      </div>
    </section>
  )
}

function Chat({ status, onThinking, onOpenSettings, onStatus }: { status: BrainStatus | null; onThinking: (b: boolean) => void; onOpenSettings: () => void; onStatus: (s: BrainStatus) => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const anyKey = status?.providers.some((p) => p.hint) ?? false
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [msgs, busy])

  async function send(history: Msg[]) {
    setBusy(true)
    onThinking(true)
    const r = await window.sion.chat(history.filter((m) => !m.error).map(({ role, content }) => ({ role, content })))
    onThinking(false)
    setBusy(false)
    if (r.ok) {
      setMsgs([...history, { role: 'assistant', content: r.text, meta: `${status?.providers.find((p) => p.id === r.provider)?.name ?? r.provider} · ${(r.ms / 1000).toFixed(1)} s` }])
      orbLevel.v = 0.5 // destello al responder (la voz lo moverá de verdad)
      setTimeout(() => (orbLevel.v = 0.06), 700)
    } else setMsgs([...history, { role: 'assistant', content: r.error, error: true, suggest: r.suggest }])
    void window.sion.brainStatus().then(onStatus)
  }

  function submit() {
    const t = text.trim()
    if (!t || busy) return
    setText('')
    void send([...msgs, { role: 'user', content: t }])
  }

  async function switchTo(id: ProviderId) {
    onStatus(await window.sion.setActive(id))
    // reintenta la última pregunta con el proveedor elegido por el usuario
    const history = msgs.filter((m) => !m.error)
    if (history.at(-1)?.role === 'user') void send(history)
  }

  return (
    <section className="p chat">
      <header className="ph">
        <h2>Conversación</h2>
        <span className="gold">{status ? (status.providers.find((p) => p.id === status.active)?.name ?? '') : ''}</span>
      </header>
      <div className="msgs" ref={list}>
        {!anyKey && (
          <div className="empty">
            Para hablar conmigo necesito un cerebro gratuito.{' '}
            <button className="link" onClick={onOpenSettings}>
              Ponga una clave en Ajustes
            </button>
            .
          </div>
        )}
        {anyKey && msgs.length === 0 && <div className="empty">A su servicio, Señor. ¿En qué puedo ayudarle?</div>}
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role}${m.error ? ' err' : ''}`}>
            <p>{m.content}</p>
            {m.meta && <small>{m.meta}</small>}
            {m.error && m.suggest && i === msgs.length - 1 && (
              <div className="ask">
                ¿Pruebo con {status?.providers.find((p) => p.id === m.suggest)?.name}?
                <button onClick={() => void switchTo(m.suggest!)}>Sí, probar</button>
              </div>
            )}
          </div>
        ))}
        {busy && <div className="msg assistant typing">Pensando…</div>}
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <textarea
          value={text}
          placeholder="Escriba a S.I.O.N.… (Intro para enviar)"
          rows={2}
          maxLength={4000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
        />
        <button type="submit" disabled={busy || !text.trim()}>
          Enviar
        </button>
      </form>
    </section>
  )
}

function ProviderCard({ p, active, onStatus }: { p: BrainStatus['providers'][number]; active: boolean; onStatus: (s: BrainStatus) => void }) {
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  async function save() {
    setBusy(true)
    setMsg(null)
    const r = await window.sion.setKey(p.id, key)
    setBusy(false)
    if (r.ok) {
      setKey('')
      setMsg({ ok: true, text: `Clave correcta. Modelo: ${r.model}` })
      onStatus(r.status)
    } else setMsg({ ok: false, text: r.error })
  }
  return (
    <div className={`p prov${active ? ' on' : ''}`}>
      <header className="ph">
        <h2>{p.name}</h2>
        <span className={p.hint ? 'ok' : 'dim'}>{p.hint ? `Clave guardada ${p.hint}` : 'Sin clave'}</span>
      </header>
      <div className="prow">
        <span>Modelo</span>
        <b>{p.model ?? '—'}</b>
      </div>
      <div className="prow">
        <span>Peticiones hoy</span>
        <b>{p.today}</b>
      </div>
      <a className="link" href={p.keyUrl} target="_blank" rel="noreferrer">
        Sacar la clave gratuita
      </a>
      <div className="keyrow">
        <input type="password" autoComplete="off" spellCheck={false} placeholder={p.hint ? 'Pegar otra clave para cambiarla' : 'Pegue aquí la clave'} value={key} onChange={(e) => setKey(e.target.value)} />
        <button disabled={busy || key.trim().length < 8} onClick={() => void save()}>
          {busy ? 'Comprobando…' : 'Comprobar y guardar'}
        </button>
      </div>
      {msg && <div className={msg.ok ? 'note ok' : 'note err'}>{msg.text}</div>}
      <div className="actions">
        {p.hint && !active && <button onClick={() => void window.sion.setActive(p.id).then(onStatus)}>Usar este cerebro</button>}
        {active && p.hint && <span className="gold">En uso</span>}
        {p.hint && (
          <button className="quiet" onClick={() => void window.sion.removeKey(p.id).then(onStatus)}>
            Quitar clave
          </button>
        )}
      </div>
    </div>
  )
}

function Settings({ status, onStatus }: { status: BrainStatus | null; onStatus: (s: BrainStatus) => void }) {
  if (!status) return null
  return (
    <div className="settings">
      <section className="p intro">
        <h2>Cerebros gratuitos</h2>
        <p>
          S.I.O.N. piensa con cerebros online gratuitos. Las claves se comprueban antes de guardarse y se guardan <b>cifradas con la protección de Windows</b>: solo su usuario en este
          ordenador puede leerlas. Coste 0 €: si un cerebro agota su cuota, S.I.O.N. le preguntará antes de usar otro.
        </p>
      </section>
      <div className="provs">
        {status.providers.map((p) => (
          <ProviderCard key={p.id} p={p} active={p.id === status.active} onStatus={onStatus} />
        ))}
      </div>
      <section className="p guide">
        <header className="ph">
          <h2>Cómo sacar las claves, paso a paso</h2>
          <span className="dim">Con una basta para empezar. Empiece por Groq: es la más fácil.</span>
        </header>
        <div className="gcols">
          {status.providers.map((p) => KEY_GUIDE.find((g) => g.id === p.id)!).map((g) => (
            <div key={g.id} className={status.providers.find((p) => p.id === g.id)?.hint ? 'gdone' : ''}>
              <h3>
                {status.providers.find((p) => p.id === g.id)?.name}
                {status.providers.find((p) => p.id === g.id)?.hint && <span className="ok"> · hecho</span>}
              </h3>
              <ol>
                {g.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </div>
          ))}
        </div>
        <ul className="warn">
          <li>
            <b>Nunca pegue una clave en un chat, correo o mensaje:</b> solo aquí. Quien la tenga puede gastar su cuota.
          </li>
          <li>
            Si una página le pide <b>tarjeta o un plan de pago, no siga</b>: S.I.O.N. solo usa lo gratuito.
          </li>
          <li>
            <b>En otro ordenador hay que ponerlas otra vez</b>: se guardan cifradas solo para este usuario de Windows en este PC. Puede usar las mismas claves en
            varios ordenadores (comparten la cuota del día).
          </li>
        </ul>
      </section>
    </div>
  )
}

function App() {
  const [tab, setTab] = useState<Tab>('centro')
  const [version, setVersion] = useState('')
  const [status, setStatus] = useState<BrainStatus | null>(null)
  const [thinking, setThinking] = useState(false)
  useEffect(() => {
    void window.sion.info().then((i) => setVersion(i.version))
    void window.sion.brainStatus().then(setStatus)
  }, [])
  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <img src="./icon.png" alt="" />
          <div>
            <b>S.I.O.N.</b>
            <span className="by">
              by <b>Feray Asanov</b>
            </span>
          </div>
        </div>
        <Clock />
        <nav className="tabs">
          <button className={tab === 'centro' ? 'on' : ''} onClick={() => setTab('centro')}>
            Centro de mando
          </button>
          <button className={tab === 'ajustes' ? 'on' : ''} onClick={() => setTab('ajustes')}>
            Ajustes
          </button>
        </nav>
        <span className="ver">versión {version}</span>
      </header>
      {tab === 'centro' ? (
        <main className="centro">
          <Stage thinking={thinking} />
          <Chat status={status} onThinking={setThinking} onOpenSettings={() => setTab('ajustes')} onStatus={setStatus} />
        </main>
      ) : (
        <Settings status={status} onStatus={setStatus} />
      )}
      <footer className="foot">
        <img src="./logo-godsfam.png" alt="" />
        <div>
          <small>PARTE DE</small>
          <b>GOD&apos;S FAM</b>
        </div>
      </footer>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
