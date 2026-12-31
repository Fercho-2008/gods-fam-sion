import { StrictMode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { BrainStatus, CapState, SionApi, Turn, VoiceInfo } from '../preload/index'
import { PushToTalk, level, speakText, stopSpeaking } from './voice'
import type { OrbSettings } from '../preload/index'
import { isActive, type Mode } from '../shared/overlay'
import { Overlay } from './overlay'
import { WakeListener } from './wake'
import { stripWake } from '../shared/wake'

const levelNow = () => level.v
/** Lo que S.I.O.N. está diciendo (se enseña junto a la esfera si el ajuste lo permite). */
const said = { text: '' }
/** Tope del 10 %: el proceso principal avisa cada 5 s; en modo ahorro la esfera baja a 10 fotogramas/s. */
const cap = { economy: false }
window.sion.onCap((s) => {
  cap.economy = s.economy
})

/** Consumo de S.I.O.N. en este momento (media de 30 s), con el tope del 10 %. */
function CapPanel() {
  const [s, setS] = useState<CapState | null>(null)
  useEffect(() => {
    void window.sion.capStatus().then(setS)
    return window.sion.onCap(setS)
  }, [])
  const pct = (v: number | null) => (v === null ? 'midiendo…' : v.toFixed(1).replace('.', ',') + ' %')
  return (
    <section className="p voicep">
      <header className="ph">
        <h2>Consumo de S.I.O.N.</h2>
        <span className={s?.economy ? 'gold' : 'ok'}>{s?.economy ? 'Modo ahorro' : 'Normal'}</span>
      </header>
      <div className="vrow">
        <div>
          <b>Nunca más del {s?.limit ?? 10} % del ordenador</b>
          <p>
            Media de los últimos 30 segundos. Procesador: <b>{pct(s?.avg.cpu ?? null)}</b> · memoria: <b>{pct(s?.avg.ram ?? null)}</b>
            {s?.ramMB ? ` (${s.ramMB} MB)` : ''} · gráfica: <b>{s && s.avg.gpu === null && s.avg.cpu !== null ? 'sin medir' : pct(s?.avg.gpu ?? null)}</b>.
            {s?.economy ? ' Se ha pasado del tope: la esfera se mueve más despacio hasta que baje.' : ''}
          </p>
        </div>
      </div>
    </section>
  )
}

/** Ajustes de la esfera emergente y el tinte. */
function OrbPanel({ orb, onOrb }: { orb: OrbSettings | null; onOrb: (o: OrbSettings) => void }) {
  if (!orb) return null
  const set = (o: Partial<OrbSettings>) => void window.sion.setOrb({ ...orb, ...o }).then(onOrb)
  return (
    <section className="p voicep">
      <header className="ph">
        <h2>Esfera y tinte de pantalla</h2>
        <span className={orb.show ? 'ok' : 'dim'}>{orb.show ? 'Activado' : 'Desactivado'}</span>
      </header>
      <div className="vrow">
        <div>
          <b>Al activarse S.I.O.N.</b>
          <p>La pantalla se tiñe un instante de rojo, una luz recorre los bordes y aparece la esfera abajo, en cualquier pestaña. Si la ventana de S.I.O.N. no está delante, sale encima de los demás programas (sin tapar los clics).</p>
        </div>
        <div className="vact">
          <label className="chk">
            <input type="checkbox" checked={orb.show} onChange={(e) => set({ show: e.target.checked })} />
            Mostrar esfera y tinte
          </label>
        </div>
      </div>
      <div className="orbgrid">
        <label>
          Tinte de pantalla
          <input type="range" min={0.3} max={1.6} step={0.1} value={orb.tint} disabled={!orb.show} onChange={(e) => set({ tint: Math.round(Number(e.target.value) * 10) / 10 })} />
          <span>{orb.tint < 0.75 ? 'Suave' : orb.tint > 1.25 ? 'Fuerte' : 'Normal'}</span>
        </label>
        <label>
          Tamaño de la esfera
          <input type="range" min={160} max={400} step={10} value={orb.size} disabled={!orb.show} onChange={(e) => set({ size: Number(e.target.value) })} />
          <span>{orb.size} px</span>
        </label>
        <label>
          Tamaño de la letra
          <input type="range" min={11} max={26} step={1} value={orb.textSize} disabled={!orb.show} onChange={(e) => set({ textSize: Number(e.target.value) })} />
          <span style={{ fontSize: Math.min(orb.textSize, 18) }}>{orb.textSize} px</span>
        </label>
        <label className="chk wide">
          <input type="checkbox" checked={orb.showText} disabled={!orb.show} onChange={(e) => set({ showText: e.target.checked })} />
          Mostrar lo que dice junto a la esfera (si no, solo «Escuchando…», «Pensando…», «Respondiendo…»)
        </label>
      </div>
    </section>
  )
}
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
  /** pregunta del guardián pendiente (cerrar un programa la primera vez…) */
  confirm?: string
}

const MODE_TEXT: Record<Mode, string> = { idle: 'EN LÍNEA', listening: 'ESCUCHANDO', transcribing: 'ENTENDIENDO', thinking: 'PENSANDO', speaking: 'HABLANDO' }

/** Barras de sonido: se mueven con la voz de S.I.O.N. o con el micrófono. */
function Wave() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let raf = 0, t = 0, smooth = 0, last = 0
    const draw = (ms: number) => {
      raf = requestAnimationFrame(draw)
      if (ms - last < 33) return
      last = ms
      t += 0.033
      const prev = smooth
      smooth += (level.v - smooth) * 0.35
      const cv = ref.current!
      const x = cv.getContext('2d')!
      const w = cv.clientWidth, h = cv.clientHeight, n = Math.max(24, Math.floor(w / 5))
      const resized = cv.width !== w || cv.height !== h
      // en silencio las barras están quietas: no se vuelve a dibujar lo mismo (tope del 10 %)
      if (!resized && smooth < 0.003 && prev < 0.003) return
      if (resized) {
        cv.width = w
        cv.height = h
      } else x.clearRect(0, 0, w, h)
      x.fillStyle = level.source === 'mic' ? 'rgb(255,190,70)' : 'rgb(255,120,80)'
      for (let i = 0; i < n; i++) {
        const v = Math.abs(Math.sin(i * 0.45 + t * 7) * Math.sin(i * 0.11 - t * 3)) * smooth * (1 - Math.abs(i / n - 0.5) * 1.2)
        const bh = 2 + v * (h - 2)
        x.globalAlpha = 0.35 + v * 0.65
        x.fillRect((i * w) / n, (h - bh) / 2, Math.max(1, w / n - 2), bh)
      }
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas className="wave" ref={ref} />
}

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

function Stage({ mode }: { mode: Mode }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const thinking = mode === 'thinking' || mode === 'transcribing'
  useEffect(() => {
    let t = 0
    // reposo: respiración suave; pensando: pulsos; hablando/escuchando: el volumen real
    return startOrb(
      ref.current!,
      () => {
        t += 1 / 30
        return 0.06 + level.v * 0.9 + (thinking ? Math.max(0, Math.sin(t * 5)) * 0.35 : Math.sin(t) * 0.02)
      },
      () => thinking,
      { active: () => thinking || mode !== 'idle' || level.v > 0.02, economy: () => cap.economy }
    )
  }, [thinking])
  return (
    <section className="p stage">
      <canvas ref={ref} />
      <div className="name">
        <b>S.I.O.N.</b>
        <span>GOD&apos;S FAM</span>
      </div>
      <div className="online">
        ESTADO <span className={mode === 'idle' ? 'ok' : 'gold'}>{MODE_TEXT[mode]}</span>
      </div>
      <div className="acro">
        <b>S</b>ervicio <b>I</b>nteligente de <b>O</b>peraciones y <b>N</b>ecesidades
      </div>
    </section>
  )
}

function Chat({ status, voice, onVoice, wakeOn, mode, setMode, onOpenSettings, onStatus }: { status: BrainStatus | null; voice: VoiceInfo | null; onVoice: (v: VoiceInfo) => void; wakeOn: boolean; mode: Mode; setMode: (m: Mode) => void; onOpenSettings: () => void; onStatus: (s: BrainStatus) => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [preparing, setPreparing] = useState(false)
  const [text, setText] = useState('')
  const busy = mode === 'thinking' || mode === 'transcribing'
  const list = useRef<HTMLDivElement>(null)
  const ptt = useRef(new PushToTalk())
  const msgsRef = useRef(msgs)
  msgsRef.current = msgs
  const anyKey = status?.providers.some((p) => p.hint) ?? false
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [msgs, busy])

  async function say(text: string) {
    if (voice?.ready && voice.speak) {
      said.text = text
      setMode('speaking')
      await speakText(text, (e) => setMsgs((m) => [...m, { role: 'assistant', content: e, error: true }]))
    }
    setMode('idle')
  }

  async function answer(id: string, yes: boolean, remember: boolean) {
    setMsgs((m) => m.map((x) => (x.confirm === id ? { ...x, confirm: undefined } : x)))
    const r = await window.sion.answer(id, yes, remember)
    if (!r.handled) return
    // tras un «sí» puede quedar otro paso del plan que también pide permiso
    if ('confirm' in r) {
      setMsgs((m) => [...m, { role: 'assistant', content: r.confirm.question, confirm: r.confirm.id, meta: 'en este PC · sin IA' }])
      return say(r.confirm.question)
    }
    setMsgs((m) => [...m, { role: 'assistant', content: r.say, error: !r.ok, meta: 'en este PC · sin IA' }])
    await say(r.say)
  }

  async function send(history: Msg[]) {
    setMsgs(history)
    setMode('thinking')
    const last = history[history.length - 1]?.content ?? ''
    // ¿responde «sí» o «no» a una pregunta pendiente?
    const open = [...history].reverse().find((m) => m.role === 'assistant')
    if (open?.confirm) {
      const t = last.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zñ ]/g, '').trim()
      if (/^(si|vale|claro|adelante|hazlo|si por favor|de acuerdo|ok)\b/.test(t)) return answer(open.confirm, true, /no (me lo )?(vuelvas a preguntar|preguntes mas)/.test(t))
      if (/^(no|mejor no|cancela|dejalo)\b/.test(t)) return answer(open.confirm, false, false)
    }
    // órdenes simples: se hacen en el PC sin gastar peticiones
    const c = await window.sion.command(last)
    if (c.handled) {
      if ('confirm' in c) {
        setMsgs([...history, { role: 'assistant', content: c.confirm.question, confirm: c.confirm.id, meta: 'en este PC · sin IA' }])
        return say(c.confirm.question)
      }
      setMsgs([...history, { role: 'assistant', content: c.say, error: !c.ok, meta: 'en este PC · sin IA' }])
      return say(c.say)
    }
    // las respuestas de órdenes que fallaron SÍ cuentan (si no, el cerebro ve peticiones sin contestar y las repite)
    const r = await window.sion.chat(history.filter((m) => !m.error || !!m.meta).map(({ role, content }) => ({ role, content })))
    const brainName = r.ok ? `${status?.providers.find((p) => p.id === r.provider)?.name ?? r.provider} · ${(r.ms / 1000).toFixed(1)} s` : ''
    if (r.ok && r.cmd?.handled) {
      // el cerebro propuso acciones y el programa las ha hecho (o pide permiso para una)
      const c = r.cmd
      const meta = brainName + ' · hecho en este PC'
      if ('confirm' in c) {
        setMsgs([...history, { role: 'assistant', content: c.confirm.question, confirm: c.confirm.id, meta }])
        await say(c.confirm.question)
      } else {
        setMsgs([...history, { role: 'assistant', content: c.say, error: !c.ok, meta }])
        await say(c.say)
      }
      void window.sion.brainStatus().then(onStatus)
      return
    }
    if (r.ok) {
      setMsgs([...history, { role: 'assistant', content: r.text, meta: brainName }])
      if (voice?.ready && voice.speak) {
        said.text = r.text.replace(/\s+/g, ' ').slice(0, 600)
        setMode('speaking')
        await speakText(r.text, (e) => setMsgs((m) => [...m, { role: 'assistant', content: e, error: true }]))
      }
    } else setMsgs([...history, { role: 'assistant', content: r.error, error: true, suggest: r.suggest }])
    setMode('idle')
    void window.sion.brainStatus().then(onStatus)
  }

  // ---- pulsar para hablar (botón o Ctrl+Espacio mantenido) ----
  async function talkStart() {
    if (busy || ptt.current.recording) return
    if (!voice?.ears) {
      setMsgs((m) => [...m, { role: 'assistant', content: 'Para oírle necesito la clave de Groq (el oído). Póngala en Ajustes.', error: true }])
      return
    }
    setMode('listening')
    try {
      await ptt.current.start()
    } catch {
      setMode('idle')
      setMsgs((m) => [...m, { role: 'assistant', content: 'No puedo abrir el micrófono. ¿Está conectado y permitido en Windows?', error: true }])
    }
  }
  async function talkEnd() {
    const rec = await ptt.current.stop()
    if (!rec) return
    setMode('transcribing')
    const r = await window.sion.transcribe(rec.data, rec.mime)
    if (!r.ok) {
      setMode('idle')
      setMsgs((m) => [...m, { role: 'assistant', content: r.error, error: true }])
      return
    }
    void send([...msgsRef.current, { role: 'user', content: r.text, meta: 'por voz' }])
  }
  // ---- «Oye Sion» (escucha local; solo se envía la frase tras la llamada) ----
  const wake = useRef<WakeListener | null>(null)
  useEffect(() => {
    if (!wakeOn || !voice?.ears) return
    const w = new WakeListener({
      onWake: () => {
        stopSpeaking()
        setMode('listening')
      },
      onCommand: async (wav) => {
        if (!wav) return setMode('idle')
        setMode('transcribing')
        const r = await window.sion.transcribe(wav, 'audio/wav')
        const said = r.ok ? stripWake(r.text) : ''
        if (!said) {
          setMode('idle')
          if (!r.ok) setMsgs((m) => [...m, { role: 'assistant', content: r.error, error: true }])
          return
        }
        void send([...msgsRef.current, { role: 'user', content: said, meta: '«Oye Sion»' }])
      },
      onError: (msg) => setMsgs((m) => [...m, { role: 'assistant', content: msg, error: true }])
    })
    wake.current = w
    void w.start()
    return () => {
      void w.stop()
      wake.current = null
    }
  }, [wakeOn, voice?.ears])
  useEffect(() => {
    wake.current?.setBusy(mode !== 'idle' && mode !== 'listening')
  }, [mode])

  const talkRef = useRef({ talkStart, talkEnd })
  talkRef.current = { talkStart, talkEnd }
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && e.ctrlKey && !e.repeat) {
        e.preventDefault()
        void talkRef.current.talkStart()
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === 'Control') void talkRef.current.talkEnd()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', up as never)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', up as never)
    }
  }, [])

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
            {m.confirm && (
              <div className="ask">
                <button onClick={() => void answer(m.confirm!, true, false)}>Sí</button>
                <button onClick={() => void answer(m.confirm!, true, true)}>Sí, y no volver a preguntar</button>
                <button onClick={() => void answer(m.confirm!, false, false)}>No</button>
              </div>
            )}
            {m.error && m.suggest && i === msgs.length - 1 && (
              <div className="ask">
                ¿Pruebo con {status?.providers.find((p) => p.id === m.suggest)?.name}?
                <button onClick={() => void switchTo(m.suggest!)}>Sí, probar</button>
              </div>
            )}
          </div>
        ))}
        {mode === 'thinking' && <div className="msg assistant typing">Pensando…</div>}
        {mode === 'transcribing' && <div className="msg user typing">Entendiendo lo que ha dicho…</div>}
      </div>
      {voice && !voice.ready && voice.speak && (
        <div className="vhint">
          {preparing ? 'Preparando mi voz… (1–2 minutos, solo esta vez)' : 'Todavía no tengo voz: hay que prepararla una vez (descarga unos pocos MB).'}
          {!preparing && (
            <button
              type="button"
              disabled={!voice.python}
              onClick={() => {
                setPreparing(true)
                void window.sion.prepareVoice().then((v) => {
                  setPreparing(false)
                  onVoice(v)
                })
              }}
            >
              Preparar la voz ahora
            </button>
          )}
        </div>
      )}
      <div className="talk">
        <button
          type="button"
          className={mode === 'listening' ? 'hold on' : 'hold'}
          disabled={busy}
          onPointerDown={() => void talkStart()}
          onPointerUp={() => void talkEnd()}
          onPointerLeave={() => ptt.current.recording && void talkEnd()}
        >
          {mode === 'listening' ? 'Escuchando… suelte para enviar' : 'Mantener para hablar'}
        </button>
        <Wave />
        {mode === 'speaking' ? (
          <button type="button" className="quiet" onClick={() => stopSpeaking()}>
            Callar
          </button>
        ) : (
          <span className="hint">o Ctrl+Espacio</span>
        )}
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
      <div className="prow">
        <span>Le quedan hoy</span>
        <b title={p.quota ? 'Según ' + p.name + ' en su última respuesta' : ''}>
          {p.quota ? `${p.quota.remaining.toLocaleString('es-ES')} de ${p.quota.limit.toLocaleString('es-ES')}` : p.id === 'groq' ? 'se sabrá tras la próxima respuesta' : `${p.name} no lo dice`}
        </b>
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

function VoicePanel({ voice, onVoice }: { voice: VoiceInfo | null; onVoice: (v: VoiceInfo) => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (!voice) return <section className="p voicep"><div className="ph"><h2>Voz y oído</h2><span className="dim">Comprobando…</span></div></section>
  return (
    <section className="p voicep">
      <header className="ph">
        <h2>Voz y oído</h2>
        <span className={voice.ready ? 'ok' : 'dim'}>{voice.ready ? `Voz lista (Álvaro · ${voice.detail})` : voice.detail}</span>
      </header>
      <div className="vrow">
        <div>
          <b>Voz de S.I.O.N.</b>
          <p>Álvaro (voz neuronal de Microsoft), un poco más grave y pausada. Necesita Internet. Se prepara una sola vez: descarga el componente edge-tts (unos pocos MB) dentro de la carpeta de S.I.O.N.</p>
        </div>
        <div className="vact">
          {!voice.ready && (
            <button
              disabled={busy || !voice.python}
              onClick={() => {
                setBusy(true)
                void window.sion.prepareVoice().then((v) => {
                  setBusy(false)
                  onVoice(v)
                })
              }}
            >
              {busy ? 'Preparando… (1–2 min)' : 'Preparar la voz'}
            </button>
          )}
          {voice.ready && (
            <button
              onClick={() => {
                setErr('')
                void speakText('A su servicio, Señor. Esta es mi voz.', setErr)
              }}
            >
              Probar la voz
            </button>
          )}
          <label className="chk">
            <input type="checkbox" checked={voice.speak} onChange={(e) => void window.sion.setSpeak(e.target.checked).then((speak) => onVoice({ ...voice, speak }))} />
            Leer las respuestas en voz alta
          </label>
        </div>
      </div>
      {err && <div className="note err vpad">{err}</div>}
      <div className="vrow">
        <div>
          <b>Oído</b>
          <p>Mantenga pulsado «Mantener para hablar» (o Ctrl+Espacio) mientras habla. Solo se graba mientras pulsa y el audio se envía a Whisper de Groq para pasarlo a texto.</p>
        </div>
        <div className="vact">{voice.ears ? <span className="ok">Listo (usa su clave de Groq)</span> : <span className="dim">Necesita la clave de Groq</span>}</div>
      </div>
    </section>
  )
}

function Settings({ status, onStatus, voice, onVoice, orb, onOrb, wake, onWake }: { status: BrainStatus | null; onStatus: (s: BrainStatus) => void; voice: VoiceInfo | null; onVoice: (v: VoiceInfo) => void; orb: OrbSettings | null; onOrb: (o: OrbSettings) => void; wake: { enabled: boolean; model: boolean } | null; onWake: (w: { enabled: boolean; model: boolean }) => void }) {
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
      <VoicePanel voice={voice} onVoice={onVoice} />
      {wake && (
        <section className="p voicep">
          <header className="ph">
            <h2>«Oye Sion»</h2>
            <span className={wake.enabled ? 'ok' : 'dim'}>{!wake.model ? 'Falta el modelo de voz' : wake.enabled ? 'Escuchando la llamada' : 'Apagado'}</span>
          </header>
          <div className="vrow">
            <div>
              <b>Activar S.I.O.N. diciendo «Oye Sion»</b>
              <p>
                Vale también «Hey Sion», «Hola Sion»… El micrófono queda abierto, pero la llamada se reconoce <b>en este ordenador</b>: no se envía nada hasta que dice «Oye Sion».
                Entonces se envía solo esa frase a Whisper (Groq) para entenderla. Necesita la clave de Groq.
              </p>
            </div>
            <div className="vact">
              <label className="chk">
                <input type="checkbox" checked={wake.enabled} disabled={!wake.model} onChange={(e) => void window.sion.setWake(e.target.checked).then(onWake)} />
                Escuchar «Oye Sion»
              </label>
            </div>
          </div>
        </section>
      )}
      <OrbPanel orb={orb} onOrb={onOrb} />
      <CapPanel />
    </div>
  )
}

function App() {
  const [tab, setTab] = useState<Tab>('centro')
  const [version, setVersion] = useState('')
  const [status, setStatus] = useState<BrainStatus | null>(null)
  const [mode, setMode] = useState<Mode>('idle')
  const [voice, setVoice] = useState<VoiceInfo | null>(null)
  const [orb, setOrb] = useState<OrbSettings | null>(null)
  const [focused, setFocused] = useState(document.hasFocus())
  const [orbLabel, setOrbLabel] = useState('')
  const [wakeSt, setWakeSt] = useState<{ enabled: boolean; model: boolean } | null>(null)
  useEffect(() => {
    void window.sion.orbSettings().then(setOrb)
    void window.sion.wakeStatus().then(setWakeSt)
    const f = () => setFocused(true)
    const b = () => setFocused(false)
    window.addEventListener('focus', f)
    window.addEventListener('blur', b)
    return () => {
      window.removeEventListener('focus', f)
      window.removeEventListener('blur', b)
    }
  }, [])
  // estado para la esfera flotante: al cambiar de modo y, mientras está activa, el volumen ~15 veces/s
  const modeRef = useRef(mode)
  modeRef.current = mode
  useEffect(() => {
    const label = mode === 'speaking' && said.text ? said.text : { idle: '', listening: 'Escuchando…', transcribing: 'Entendiendo…', thinking: 'Pensando…', speaking: 'Respondiendo…' }[mode]
    if (mode !== 'speaking') said.text = ''
    setOrbLabel(label)
    window.sion.overlay({ mode, text: label, level: 0 })
    if (!isActive(mode)) return
    const t = setInterval(() => window.sion.overlay({ mode: modeRef.current, text: label, level: Math.min(1, level.v) }), 66)
    return () => clearInterval(t)
  }, [mode])
  useEffect(() => {
    void window.sion.info().then((i) => setVersion(i.version))
    void window.sion.brainStatus().then(setStatus)
    void window.sion.voiceStatus().then(setVoice)
  }, [])
  // el oído depende de la clave de Groq: se refresca al cambiar las claves
  useEffect(() => {
    if (status) void window.sion.voiceStatus().then(setVoice)
  }, [status?.providers.map((p) => p.hint).join()])
  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <img src="./logo-sion.png" alt="" />
          <div>
            <b>S.I.O.N.</b>
            <span className="by">
              by <b>Feray Asanov</b>
            </span>
          </div>
        </div>
        <Clock />
        <nav className="tabs">
          <button
            className={tab === 'centro' ? 'on' : ''}
            onClick={() => {
              setTab('centro')
              void window.sion.voiceStatus().then(setVoice)
            }}
          >
            Centro de mando
          </button>
          <button className={tab === 'ajustes' ? 'on' : ''} onClick={() => setTab('ajustes')}>
            Ajustes
          </button>
        </nav>
        <span className="ver">versión {version}</span>
      </header>
      {/* el centro de mando sigue vivo en otras pestañas: la conversación y Ctrl+Espacio funcionan en todas */}
      <main className="centro" hidden={tab !== 'centro'}>
        {tab === 'centro' && <Stage mode={mode} />}
        <Chat status={status} voice={voice} onVoice={setVoice} wakeOn={!!wakeSt?.enabled && !!wakeSt.model} mode={mode} setMode={setMode} onOpenSettings={() => setTab('ajustes')} onStatus={setStatus} />
      </main>
      {tab === 'ajustes' && <Settings status={status} onStatus={setStatus} voice={voice} onVoice={setVoice} orb={orb} onOrb={setOrb} wake={wakeSt} onWake={setWakeSt} />}
      {/* con la ventana delante, la esfera sale aquí; si no, la saca la ventana flotante encima de todo */}
      {orb?.show && focused && <Overlay mode={mode} text={orb.showText ? orbLabel : ''} textSize={orb.textSize} tint={orb.tint} size={orb.size} level={levelNow} noOrb={tab === 'centro'} />}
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
