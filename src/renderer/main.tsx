import { StrictMode, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { skillStatus, testLine, type SkillStatus } from '../shared/skills'
import { INIT_LEVELS, LEVEL_NAMES } from '../shared/initiative'
import type { InitiativeCfg } from '../preload/index'
import type { AppStatus, BrainStatus, CapState, ObsInfo, RecipeInfo, SionApi, SkillsView, TaskState, Turn, UpdateInfo, VoiceInfo, WaInfo, GmailInfo, CartesiaInfo, PaidVoice } from '../preload/index'
import { PushToTalk, StreamSpeaker, currentVoice, level, onVoiceBy, playMp3, speakText, stopSpeaking, takeInterrupted } from './voice'
import { talkControl } from '../shared/talk'
import { likelyAddressed } from '../shared/addressed'

/** la voz que está hablando (o la última que habló) */
function useVoiceBy(): string {
  const [v, setV] = useState(currentVoice())
  useEffect(() => onVoiceBy(setV), [])
  return v
}
import { audioCfg, listDevices, micConstraints, onAudioCfg, setAudioCfg } from './audioDevices'
import type { OrbSettings } from '../preload/index'
import { isActive, type Mode } from '../shared/overlay'
import { Overlay } from './overlay'
import { WakeListener } from './wake'
import { stripWakeHeard } from '../shared/wake'
import { KEY_GUIDE, type ProviderId } from '../shared/brains'
import { CORE_TEXT, coreActivity, coreState, type CoreInput, type CoreState } from '../shared/core'
import { startOrb } from './orb'
import { Icon, type IconName } from './ui/icons'
import { useVisiblePoll } from './ui/hooks'
import { ActivityPanel, HealthPanel, QuickPanel, TaskPanel } from './ui/panels'
import { AppsPage, HistoryPage, PendingPage, TasksPage } from './ui/pages'
import { MemoryPage, useMemory } from './ui/memory'
import { SharePanel } from './ui/share'
import './app.css'

declare global {
  interface Window {
    sion: SionApi
  }
}

const levelNow = () => level.v
/** Lo que S.I.O.N. está diciendo (se enseña junto a la esfera si el ajuste lo permite). */
const said = { text: '' }
/** Tope del 10 %: el proceso principal avisa cada 5 s; en modo ahorro la esfera baja a 10 fotogramas/s. */
const cap = { economy: false }
/** modo ligero de Ajustes (lo lee la esfera en cada fotograma) */
const ui = { light: false }
window.sion.onCap((s) => {
  cap.economy = s.economy
})

type Tab = 'centro' | 'apps' | 'tareas' | 'study' | 'habilidades' | 'memoria' | 'historial' | 'ajustes'
const NAV: { id: Tab; label: string; icon: IconName; soon?: boolean }[] = [
  { id: 'centro', label: 'Centro de mando', icon: 'centro' },
  { id: 'apps', label: 'Aplicaciones', icon: 'apps' },
  { id: 'tareas', label: 'Tareas', icon: 'tareas' },
  { id: 'historial', label: 'Historial', icon: 'historial' },
  { id: 'study', label: 'SION Study', icon: 'study', soon: true },
  { id: 'habilidades', label: 'Habilidades', icon: 'habilidades', soon: true },
  { id: 'memoria', label: 'Memoria', icon: 'memoria' },
  { id: 'ajustes', label: 'Ajustes', icon: 'ajustes' }
]

/** Texto del cerebro: **negrita** se ve en negrita y sin asteriscos; las almohadillas de títulos se quitan. */
function rich(t: string): ReactNode[] {
  return t
    .replace(/^#{1,6}\s+/gm, '')
    .split(/\*\*(.+?)\*\*/g)
    .map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part.replace(/\*\*/g, '')))
}

/** «Pon Tu hijo soy», «la de Way Maker», «Tu hijo soy, de Jaime Murrell» → el título (vacío si cancela). */
function songAnswer(t: string): string {
  const s = t.replace(/^\s*(?:vale|pues|venga|s[ií])[\s,]+/i, '').replace(/^\s*(?:pon(?:me)?|reproduce|toca|quiero)\s+/i, '').replace(/^\s*(?:la (?:canci[oó]n )?(?:de|que se llama)|el (?:tema|v[ií]deo) de)\s+/i, '').replace(/\s+(?:en|de) youtube\s*[.!]?$/i, '').replace(/[.!?¡¿«»"]/g, '').trim()
  return /^(no|nada|ninguna|d[eé]jalo|cancela|mejor no)$/i.test(s) ? '' : s
}

interface Msg extends Turn {
  meta?: string
  error?: boolean
  suggest?: ProviderId | null
  /** pregunta del guardián pendiente (cerrar un programa la primera vez…) */
  confirm?: string
  /** doble confirmación (enviar, borrar…): sin «no volver a preguntar» */
  once?: boolean
  /** «cambiando de tema»: lo de antes se queda en pantalla pero ya no se le manda a la IA (Fase B) */
  topic?: boolean
}
/** La conversación desde el último «cambiando de tema» (lo que se le manda a la IA). */
function sinceTopic<T extends { topic?: boolean }>(h: T[]): T[] {
  let i = -1
  for (let k = h.length - 1; k >= 0; k--) if (h[k].topic) { i = k; break }
  return i < 0 ? h : h.slice(i + 1)
}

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
            {s?.economy ? ' Se ha pasado del tope. Si el ordenador va justo, active el modo ligero en Ajustes.' : ''}
          </p>
        </div>
      </div>
    </section>
  )
}

/** Actualizaciones: se buscan solas y se instalan al cerrar S.I.O.N. */
function UpdatePanel({ version }: { version: string }) {
  const [st, setSt] = useState<UpdateInfo | null>(null)
  useEffect(() => {
    void window.sion.updateState().then(setSt)
    return window.sion.onUpdate(setSt)
  }, [])
  if (!st) return null
  const label = { off: 'Desarrollo', idle: 'Sin comprobar', checking: 'Buscando…', current: 'Al día', error: 'Sin conexión', downloading: 'Descargando…', ready: 'Lista al cerrar' }[st.state]
  return (
    <section className="p voicep">
      <header className="ph">
        <h2>Actualizaciones</h2>
        <span className={st.state === 'error' ? 'dim' : 'ok'}>{label}</span>
      </header>
      <div className="vrow">
        <div>
          <b>Versión {version}</b>
          <p>{st.detail} S.I.O.N. busca versiones nuevas solo, las descarga sin molestar y las instala la próxima vez que lo cierre. Sus ajustes, claves y notas no se tocan.</p>
          {st.state === 'ready' && st.notes && <p>Novedades: {st.notes}</p>}
        </div>
        <div className="vact">
          <button disabled={st.state === 'off' || st.state === 'checking' || st.state === 'downloading'} onClick={() => void window.sion.checkUpdate().then(setSt)}>
            Buscar ahora
          </button>
        </div>
      </div>
    </section>
  )
}

const HUMOR_LABEL: Record<string, string> = { nada: 'Sin humor (serio)', poco: 'Poco (de vez en cuando)', normal: 'Normal (la mitad de las veces)', mucho: 'Mucho (casi siempre)' }
/** Humor de S.I.O.N. y forma de hablar (velocidad y tono de la voz). */
/** Tutoriales paso a paso (Ajustes → Tutoriales): conectar GOD'S FAM y OBS, con «Comprobar ahora». */
function TutorialsPanel() {
  const [open, setOpen] = useState<'' | 'gf' | 'obs' | 'gmail' | 'wa'>('')
  const [check, setCheck] = useState<{ ok: boolean; say: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const pick = (t: 'gf' | 'obs' | 'gmail' | 'wa') => (setOpen(open === t ? '' : t), setCheck(null))
  const run = async (f: () => Promise<{ ok: boolean; say: string }>) => {
    setBusy(true)
    setCheck(null)
    setCheck(await f())
    setBusy(false)
  }
  const goObs = () => document.querySelector('.obsp')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const goTo = (sel: string) => document.querySelector(sel)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return (
    <section className="p voicep tutp">
      <header className="ph">
        <h2>Tutoriales</h2>
      </header>
      <div className="tut-tabs" role="tablist">
        <button role="tab" aria-selected={open === 'gf'} className={open === 'gf' ? 'tut-tab on' : 'tut-tab'} onClick={() => pick('gf')}>
          Conectar GOD'S FAM
        </button>
        <button role="tab" aria-selected={open === 'obs'} className={open === 'obs' ? 'tut-tab on' : 'tut-tab'} onClick={() => pick('obs')}>
          Conectar OBS
        </button>
        <button role="tab" aria-selected={open === 'gmail'} className={open === 'gmail' ? 'tut-tab on' : 'tut-tab'} onClick={() => pick('gmail')}>
          Conectar Gmail
        </button>
        <button role="tab" aria-selected={open === 'wa'} className={open === 'wa' ? 'tut-tab on' : 'tut-tab'} onClick={() => pick('wa')}>
          Usar WhatsApp
        </button>
      </div>
      {!open && <p className="hint">Elija una guía. Cada una se hace una sola vez en cada ordenador.</p>}

      {open === 'gf' && (
        <div className="tut">
          <p>
            S.I.O.N. maneja GOD'S FAM por usted: proyecta versículos y canciones, pasa diapositivas, pone negro o el logo, prepara el servicio y hace el
            CHECK. Todo dentro de este ordenador, sin Internet.
          </p>
          <ol className="tut-steps">
            <li>
              <b>GOD'S FAM 0.9.4 o posterior.</b> Lo ve en GOD'S FAM, menú Configuración → «Actualizaciones…». Con una versión anterior solo podrá pasar
              diapositivas y poner negro o el logo.
            </li>
            <li>
              <b>Abra GOD'S FAM y pulse el botón «Sunday»</b> de la barra de herramientas (al lado de «Check»). Eso enciende su control remoto (el mismo que usa el móvil). Puede
              cerrar la ventana que sale: queda encendido.
            </li>
            <li>
              <b>Pulse «Comprobar ahora».</b> No hay que escribir nada: S.I.O.N. encuentra solo el puerto y el PIN de GOD'S FAM.
            </li>
          </ol>
          <div className="tut-check">
            <button onClick={() => void run(() => window.sion.checkGf())} disabled={busy}>
              {busy ? 'Comprobando…' : 'Comprobar ahora'}
            </button>
            {check && <span className={check.ok ? 'ok' : 'err'}>{check.say}</span>}
          </div>
          <h3>Qué puede decirle</h3>
          <ul className="tut-say">
            <li>«Proyecta Juan 3:16»</li>
            <li>«Pon el versículo que dice que Dios es amor»</li>
            <li>«Siguiente diapositiva» · «Anterior»</li>
            <li>«Pon la pantalla en negro» · «Pon el logo»</li>
            <li>«¿Qué hay en directo?»</li>
            <li>«Haz el check»</li>
          </ul>
          <h3>Si algo falla</h3>
          <dl className="tut-fix">
            <dt>«No encuentro GOD'S FAM en este ordenador»</dt>
            <dd>GOD'S FAM no está instalado con este usuario de Windows.</dd>
            <dt>«Necesito que encienda su control remoto»</dt>
            <dd>Haga el paso 2: botón «Sunday» en GOD'S FAM.</dd>
            <dt>«GOD'S FAM no está abierto»</dt>
            <dd>Ábralo, o dígale a S.I.O.N. «abre GOD'S FAM».</dd>
            <dt>«No me ha dejado entrar»</dt>
            <dd>Se cambió el PIN o se quitó el permiso a S.I.O.N. en la ventana «Sunday» de GOD'S FAM. Vuelva a dejarle entrar allí.</dd>
            <dt>«Esta versión solo me deja pasar diapositivas…»</dt>
            <dd>Actualice GOD'S FAM (paso 1).</dd>
          </dl>
        </div>
      )}

      {open === 'gmail' && (
        <div className="tut">
          <p>
            Para que S.I.O.N. lea, resuma y envíe sus correos, Google pide que usted cree una «llave» propia, gratis. Se hace una vez (unos 10 minutos)
            con la cuenta de Gmail que quiera usar. S.I.O.N. nunca ve su contraseña de Google.
          </p>
          <ol className="tut-steps">
            <li>
              Entre en <b>console.cloud.google.com</b> con su cuenta de Gmail. Arriba, en el selector de proyectos, pulse <b>«Proyecto nuevo»</b>, llámelo
              «SION» y créelo. No pide tarjeta.
            </li>
            <li>
              En el buscador de arriba escriba <b>«Gmail API»</b>, ábrala y pulse <b>«Habilitar»</b>.
            </li>
            <li>
              Vaya a <b>«Pantalla de consentimiento de OAuth»</b> (en las versiones nuevas: «Google Auth Platform»). Tipo de usuario <b>«Externo»</b>, nombre
              «SION» y su correo donde lo pida.
            </li>
            <li>
              En <b>«Público»</b> pulse <b>«Publicar app»</b> (pasar a «En producción»). Si la deja «En prueba», Google quita el permiso cada 7 días.
            </li>
            <li>
              En <b>«Clientes»</b> (o «Credenciales» → «Crear credenciales»), cree un <b>«ID de cliente de OAuth»</b> de tipo <b>«App de escritorio»</b> y pulse{' '}
              <b>«Descargar JSON»</b>.
            </li>
            <li>
              En <button className="link" onClick={() => goTo('.gmailp')}>Ajustes → Gmail</button> pegue el contenido de ese archivo (ábralo con el Bloc de
              notas) y pulse <b>«Guardar»</b> y luego <b>«Conectar con Google»</b>.
            </li>
            <li>
              Se abre Google en su navegador. Elija su cuenta. Saldrá <b>«Google no ha verificado esta aplicación»</b>: es normal, porque la app es suya. Pulse{' '}
              <b>«Configuración avanzada» → «Ir a SION»</b>, marque los permisos y pulse <b>«Continuar»</b>.
            </li>
          </ol>
          <p className="hint">Los nombres de los botones de Google pueden cambiar un poco con el tiempo; el orden de los pasos es el mismo.</p>
          <h3>Qué puede decirle</h3>
          <ul className="tut-say">
            <li>«¿Tengo correos nuevos?»</li>
            <li>«Resúmeme mis correos»</li>
            <li>«Busca los correos de Juan sobre el ensayo»</li>
            <li>«Manda un correo a juan@gmail.com diciendo que el ensayo es a las 7»</li>
          </ul>
          <h3>Si algo falla</h3>
          <dl className="tut-fix">
            <dt>«Gmail no está configurado»</dt>
            <dd>Faltan los pasos 1 a 6.</dd>
            <dt>«Falta autorizar Gmail» o «Google ha quitado el permiso»</dt>
            <dd>Pulse otra vez «Conectar con Google» en Ajustes → Gmail. Si pasa cada semana, haga el paso 4.</dd>
            <dt>«No sé qué dirección es…»</dt>
            <dd>Diga la dirección de correo completa. Con un nombre, S.I.O.N. la busca en los correos que ya se han escrito.</dd>
          </dl>
        </div>
      )}

      {open === 'wa' && (
        <div className="tut">
          <p>S.I.O.N. escribe por WhatsApp Web en su navegador. No hay que instalar nada.</p>
          <ol className="tut-steps">
            <li>
              Abra <b>web.whatsapp.com</b> en su navegador (el elegido en Ajustes → Internet) y vincúlelo con el móvil: en el móvil, WhatsApp →{' '}
              <b>Dispositivos vinculados → Vincular un dispositivo</b> y escanee el código. Solo la primera vez.
            </li>
            <li>
              Guarde sus contactos en <button className="link" onClick={() => goTo('.wap')}>Ajustes → WhatsApp</button>, o dígaselo hablando: «el número de
              Juan es 600 11 22 33». Se quedan solo en este ordenador.
            </li>
            <li>Pídale el mensaje. Antes de enviarlo le enseña a quién va y el texto exacto, y le pregunta dos veces.</li>
          </ol>
          <h3>Qué puede decirle</h3>
          <ul className="tut-say">
            <li>«Manda un WhatsApp a Juan diciendo que llego tarde»</li>
            <li>«Escríbele a mi madre que ya estoy en la iglesia»</li>
          </ul>
          <h3>Si algo falla</h3>
          <dl className="tut-fix">
            <dt>«WhatsApp Web no tiene la sesión iniciada»</dt>
            <dd>Haga el paso 1 en ese navegador.</dd>
            <dt>«No tengo el número de…»</dt>
            <dd>Haga el paso 2.</dd>
            <dt>«No he podido pulsar Enviar»</dt>
            <dd>El mensaje queda escrito en WhatsApp Web: púlselo usted. WhatsApp puede haber cambiado su página.</dd>
          </dl>
        </div>
      )}

      {open === 'obs' && (
        <div className="tut">
          <p>
            S.I.O.N. cambia las escenas de OBS, graba, emite en directo, silencia el micrófono y enciende la cámara virtual. Se conecta solo a OBS de
            este ordenador y solo cuando usted le pide algo. Empezar o parar el directo siempre lo pregunta antes.
          </p>
          <ol className="tut-steps">
            <li>
              <b>OBS 28 o posterior</b> (el servidor WebSocket ya viene dentro; no hay que instalar nada más).
            </li>
            <li>
              En OBS, abra el menú <b>Herramientas → «Ajustes del servidor WebSocket»</b>.
            </li>
            <li>
              Marque <b>«Habilitar servidor WebSocket»</b>, deje marcado «Habilitar autenticación» y pulse <b>«Aplicar»</b>.
            </li>
            <li>
              En esa misma ventana pulse <b>«Mostrar información de conexión»</b> y, junto a «Contraseña del servidor», <b>«Copiar»</b>.
            </li>
            <li>
              En S.I.O.N.:{' '}
              <a href="#" onClick={(e) => (e.preventDefault(), goObs())}>
                Ajustes → OBS
              </a>{' '}
              → «Activar», pegue la contraseña y pulse «Probar conexión». Debe decir «Conectado con OBS…».
            </li>
            <li>
              Ponga a las escenas <b>nombres claros</b> («Alabanza», «Predicación», «Anuncios»). S.I.O.N. las encuentra aunque las diga sin tildes o a
              medias.
            </li>
          </ol>
          <figure className="obs-mock" aria-label="Dibujo aproximado de la ventana de OBS">
            <div className="om-title">Ajustes del servidor WebSocket</div>
            <div className="om-body">
              <div className="om-group">Ajustes del servidor</div>
              <div className="om-row om-hl">
                <span className="om-box on" /> Habilitar servidor WebSocket <i className="om-n">3</i>
              </div>
              <div className="om-row">
                Puerto del servidor <span className="om-field">4455</span>
              </div>
              <div className="om-row">
                <span className="om-box on" /> Habilitar autenticación
              </div>
              <div className="om-row">
                Contraseña del servidor <span className="om-field">••••••••••</span> <span className="om-btn">Generar contraseña</span>
              </div>
              <div className="om-row om-hl">
                <span className="om-btn">Mostrar información de conexión</span> <i className="om-n">4</i>
              </div>
            </div>
            <figcaption>Así se ve en OBS (dibujo aproximado; los nombres son los de OBS en español).</figcaption>
          </figure>
          <h3>Qué puede decirle</h3>
          <ul className="tut-say">
            <li>«Cambia a la escena Predicación»</li>
            <li>«¿Qué escenas hay?» · «¿Cómo está OBS?»</li>
            <li>«Empieza a grabar» · «Para la grabación»</li>
            <li>«Inicia la transmisión» (pregunta antes)</li>
            <li>«Silencia el micro de OBS»</li>
            <li>«Enciende la cámara virtual»</li>
          </ul>
          <h3>Si algo falla</h3>
          <dl className="tut-fix">
            <dt>«No consigo hablar con OBS»</dt>
            <dd>OBS tiene que estar abierto y con «Habilitar servidor WebSocket» marcado (paso 3). Si en OBS el puerto no es 4455, cámbielo en Ajustes → OBS.</dd>
            <dt>«La contraseña de OBS no es correcta»</dt>
            <dd>Cópiela otra vez (paso 4). Si alguien pulsó «Generar contraseña» en OBS, la contraseña cambió.</dd>
            <dt>«OBS pide contraseña»</dt>
            <dd>Falta pegarla en Ajustes → OBS.</dd>
            <dt>«No encuentro la escena…»</dt>
            <dd>S.I.O.N. le dice las que hay: use uno de esos nombres.</dd>
          </dl>
        </div>
      )}
    </section>
  )
}

/** OBS por su servidor WebSocket: activar, contraseña (cifrada) y probar. Apagado por defecto. */
/** Ajustes → Gmail: llave propia de Google (cifrada en este PC) y permiso por la ventana oficial de Google. */
function GmailPanel() {
  const [info, setInfo] = useState<GmailInfo | null>(null)
  const [client, setClient] = useState('')
  const [secret, setSecret] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; say: string } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => void window.sion.gmail().then(setInfo), [])
  if (!info) return null
  const json = client.trim().startsWith('{')
  const save = async () => {
    setMsg(null)
    try {
      setInfo(await window.sion.gmailClient({ client, secret: json ? undefined : secret }))
      setClient('')
      setSecret('')
      setMsg({ ok: true, say: 'Guardado y cifrado. Ahora pulse «Conectar con Google».' })
    } catch (e) {
      setMsg({ ok: false, say: String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') })
    }
  }
  const connect = async () => {
    setBusy(true)
    setMsg({ ok: true, say: 'Se ha abierto Google en su navegador: elija su cuenta y dé permiso…' })
    const r = await window.sion.gmailConnect()
    setInfo(r)
    setMsg({ ok: r.ok, say: r.say })
    setBusy(false)
  }
  return (
    <section className="p voicep gmailp">
      <header className="ph">
        <h2>Gmail</h2>
        <span className={info.connected ? 'ok' : 'off'}>{info.connected ? 'Conectado' : info.configured ? 'Sin autorizar' : 'Sin configurar'}</span>
      </header>
      <p className="hint">
        Leer, resumir y enviar correos con la conexión oficial de Google. Enviar siempre pregunta dos veces. Guía paso a paso en Tutoriales → «Conectar Gmail».
      </p>
      {info.connected && (
        <div className="vrow">
          <div>
            <b>Cuenta</b>
            <p>{info.account || 'Conectada'}</p>
          </div>
          <div className="vact">
            <button className="ghost" onClick={() => void window.sion.gmailDisconnect().then((i) => (setInfo(i), setMsg(null)))}>
              Desconectar
            </button>
          </div>
        </div>
      )}
      <div className="vrow">
        <div>
          <b>Llave de Google</b>
          <p>{info.configured ? 'Guardada y cifrada. Pegue otra solo si la ha cambiado.' : 'Pegue el contenido del archivo .json que descargó de Google (o el ID y el secreto).'}</p>
        </div>
        <div className="vact gm-key">
          <input className="gm-client" value={client} placeholder="Contenido del .json o ID de cliente" autoComplete="off" onChange={(e) => setClient(e.target.value)} />
          {!json && <input className="gm-secret" type="password" value={secret} placeholder="Secreto" autoComplete="off" onChange={(e) => setSecret(e.target.value)} />}
          <button onClick={() => void save()} disabled={!client.trim()}>
            Guardar
          </button>
        </div>
      </div>
      {info.configured && (
        <div className="vrow">
          <div>
            <b>Permiso</b>
            <p>Se abre la página oficial de Google para que usted lo autorice.</p>
          </div>
          <div className="vact">
            <button onClick={() => void connect()} disabled={busy}>
              {busy ? 'Esperando a Google…' : info.connected ? 'Volver a conectar' : 'Conectar con Google'}
            </button>
          </div>
        </div>
      )}
      {msg && <p className={msg.ok ? 'hint' : 'hint bad'}>{msg.say}</p>}
    </section>
  )
}

/** Ajustes → WhatsApp: los contactos a los que S.I.O.N. puede escribir (solo en este ordenador). */
function WhatsAppPanel() {
  const [info, setInfo] = useState<WaInfo | null>(null)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => void window.sion.wa().then(setInfo), [])
  if (!info) return null
  const add = async () => {
    setErr('')
    if (!name.trim() || !phone.trim()) return setErr('Escriba el nombre y el número.')
    try {
      setInfo(await window.sion.waSave({ name: name.trim(), phone }))
      setName('')
      setPhone('')
    } catch {
      setErr('Ese número no parece un teléfono. Escríbalo con su prefijo, por ejemplo +34 600 11 22 33.')
    }
  }
  return (
    <section className="p voicep wap">
      <header className="ph">
        <h2>WhatsApp</h2>
        <span className="ok">{info.contacts.length} contacto{info.contacts.length === 1 ? '' : 's'}</span>
      </header>
      <p className="hint">
        S.I.O.N. escribe por WhatsApp Web en su navegador. Antes de enviar nada le enseña a quién y el texto exacto, y le pregunta dos veces. Los números
        se quedan solo en este ordenador. También puede decirle: «el número de Juan es 600 11 22 33».
      </p>
      <div className="vrow">
        <div>
          <b>Añadir contacto</b>
          <p>El nombre con el que usted lo llama al hablar.</p>
        </div>
        <div className="vact">
          <input className="wa-name" value={name} placeholder="Nombre" maxLength={60} onChange={(e) => setName(e.target.value)} />
          <input className="wa-phone" value={phone} placeholder="Número" maxLength={30} inputMode="tel" onChange={(e) => setPhone(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()} />
          <button onClick={() => void add()}>Añadir</button>
        </div>
      </div>
      {err && <p className="hint bad">{err}</p>}
      {info.contacts.length > 0 && (
        <ul className="wa-list">
          {info.contacts.map((c) => (
            <li key={c.name}>
              <b>{c.name}</b>
              <span>+{c.phone}</span>
              <button className="ghost" onClick={() => void window.sion.waRemove(c.name).then(setInfo)}>
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="vrow">
        <div>
          <b>Prefijo del país</b>
          <p>Se añade a los números de 9 cifras escritos sin prefijo.</p>
        </div>
        <div className="vact">
          <span className="wa-plus">+</span>
          <input className="obs-port" inputMode="numeric" defaultValue={info.prefix} maxLength={4} onBlur={(e) => /^\d{1,4}$/.test(e.target.value) && void window.sion.waPrefix(e.target.value).then(setInfo)} />
        </div>
      </div>
    </section>
  )
}

function ObsPanel() {
  const [info, setInfo] = useState<ObsInfo | null>(null)
  const [pass, setPass] = useState('')
  const [port, setPort] = useState('')
  const [test, setTest] = useState<{ ok: boolean; say: string } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => void window.sion.obs().then((i) => (setInfo(i), setPort(String(i.port)))), [])
  if (!info) return null
  const save = async (v: { enabled?: boolean; port?: number; password?: string }) => {
    setTest(null)
    if (v.enabled !== undefined) setInfo((i) => (i ? { ...i, enabled: v.enabled! } : i)) // se marca al momento
    setInfo(await window.sion.setObs(v))
  }
  const probar = async () => {
    setBusy(true)
    setTest(null)
    if (pass.trim()) {
      await save({ password: pass })
      setPass('')
    }
    const n = Number(port)
    if (Number.isInteger(n) && n > 0 && n !== info.port) await save({ port: n })
    setTest(await window.sion.testObs())
    setBusy(false)
  }
  return (
    <section className="p voicep obsp">
      <header className="ph">
        <h2>OBS</h2>
        <span className={info.enabled ? 'ok' : 'off'}>{info.enabled ? 'Activado' : 'Desactivado'}</span>
      </header>
      <p className="hint">
        Para que S.I.O.N. cambie escenas, grabe, emita o silencie el micrófono de OBS sin tocar nada. Solo se conecta a OBS de este ordenador y solo
        cuando usted le pide algo.
      </p>
      <div className="vrow">
        <div>
          <b>Manejar OBS</b>
          <p>Empezar o parar el directo siempre lo pregunta antes.</p>
        </div>
        <div className="vact">
          <label className="chk">
            <input type="checkbox" checked={info.enabled} onChange={(e) => void save({ enabled: e.target.checked })} />
            Activar
          </label>
        </div>
      </div>
      {info.enabled && (
        <>
          <ol className="obs-steps">
            <li>Abra OBS → menú <b>Herramientas → Ajustes del servidor WebSocket</b>.</li>
            <li>
              Marque <b>«Habilitar servidor WebSocket»</b> y pulse <b>«Mostrar información de conexión»</b>.
            </li>
            <li>Copie la contraseña aquí abajo y pulse «Probar conexión».</li>
          </ol>
          <div className="vrow">
            <div>
              <b>Contraseña de OBS</b>
              <p>{info.hasPassword ? 'Guardada y cifrada en este ordenador. Escriba otra solo si la ha cambiado en OBS.' : 'Se guarda cifrada en este ordenador.'}</p>
            </div>
            <div className="vact">
              <input type="password" value={pass} placeholder={info.hasPassword ? '•••••••• (guardada)' : 'Contraseña'} onChange={(e) => setPass(e.target.value)} autoComplete="off" />
              {info.hasPassword && (
                <button className="ghost" onClick={() => void save({ password: '' })}>
                  Quitar
                </button>
              )}
            </div>
          </div>
          <div className="vrow">
            <div>
              <b>Puerto</b>
              <p>Normalmente 4455; cámbielo solo si en OBS pone otro.</p>
            </div>
            <div className="vact">
              <input className="obs-port" inputMode="numeric" value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, '').slice(0, 5))} />
            </div>
          </div>
          <div className="vrow">
            <div>{test && <p className={test.ok ? 'ok' : 'err'}>{test.say}</p>}</div>
            <div className="vact">
              <button onClick={() => void probar()} disabled={busy}>
                {busy ? 'Probando…' : 'Probar conexión'}
              </button>
            </div>
          </div>
          <p className="hint">Luego dígale, por ejemplo: «cambia a la escena Predicación», «empieza a grabar», «silencia el micro de OBS» o «¿qué escenas hay?».</p>
        </>
      )}
    </section>
  )
}

const ACT_TEXT: Record<string, string> = { click: 'Pulsar', type: 'Escribir en', toggle: 'Marcar', select: 'Elegir', expand: 'Abrir', collapse: 'Cerrar' }

const SKILL_STATUS: Record<SkillStatus, string> = { probada: 'Probada', 'a prueba': 'A prueba', falla: 'Falla' }

/** Fase G: habilidades aprendidas y probadas de verdad, y lo que S.I.O.N. propone aprender (usted decide). */
function SkillsPanel() {
  const [v, setV] = useState<SkillsView | null>(null)
  const [open, setOpen] = useState('')
  useEffect(() => void window.sion.skills().then(setV), [])
  if (!v) return null
  const props = v.proposals.filter((p) => p.status === 'nueva')
  return (
    <section className="p voicep">
      <header className="ph">
        <h2>Habilidades</h2>
        <span className="ok">{v.skills.length ? `${v.skills.filter((s) => skillStatus(s) === 'probada').length} probadas de ${v.skills.length}` : 'Ninguna todavía'}</span>
      </header>
      <p className="hint">
        Pídale «aprende a poner el modo científico en la calculadora»: busca cómo se hace (el manual del programa o Internet, solo textos), lo prueba de verdad 3 veces empezando de cero y lo guarda aquí con cada resultado. Nunca prueba nada que borre, envíe o compre, ni se cambia a sí mismo.
      </p>
      {v.skills.map((s) => (
        <div className="vrow" key={s.id}>
          <div>
            <b>
              {s.app}: {s.goal}
            </b>
            <p>
              <span className={skillStatus(s) === 'probada' ? 'ok' : 'warn'}>{SKILL_STATUS[skillStatus(s)]}</span> · pruebas {testLine(s)} · {new Date(s.updatedAt).toLocaleDateString('es-ES')}
              {' · '}
              <a href="#" onClick={(e) => (e.preventDefault(), setOpen(open === s.id ? '' : s.id))}>
                {open === s.id ? 'ocultar' : 'ver pruebas y pasos'}
              </a>
            </p>
            {open === s.id && (
              <>
                {!!s.howto.length && (
                  <ol className="rsteps">
                    {s.howto.map((h, k) => (
                      <li key={k}>{h}</li>
                    ))}
                  </ol>
                )}
                <ul className="rsteps">
                  {s.tests.slice(-6).map((t, k) => (
                    <li key={k}>
                      {new Date(t.at).toLocaleString('es-ES', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}: {t.ok ? 'bien' : 'falló'}{t.pc ? ` (en ${t.pc})` : ''} — {t.say}
                    </li>
                  ))}
                </ul>
                {!!s.sources.length && <p className="hint">Aprendido de: {s.sources.join(' · ')}</p>}
              </>
            )}
          </div>
          <div className="vact">
            <button className="ghost" onClick={() => void window.sion.removeSkill(s.id).then(setV)}>
              Olvidar
            </button>
          </div>
        </div>
      ))}
      {!!props.length && <h3>Propone aprender</h3>}
      {props.map((p) => (
        <div className="vrow" key={p.id}>
          <div>
            <b>{p.what}</b>
            {p.why && <p>{p.why}</p>}
          </div>
          <div className="vact">
            <button className="ghost" onClick={() => void window.sion.setProposal(p.id, 'aceptada').then(setV)}>
              Me interesa
            </button>
            <button className="ghost" onClick={() => void window.sion.setProposal(p.id, 'descartada').then(setV)}>
              Descartar
            </button>
          </div>
        </div>
      ))}
    </section>
  )
}

/** Lo que S.I.O.N. ha aprendido a hacer dentro de los programas: se puede revisar y borrar. */
function RecipesPanel() {
  const [list, setList] = useState<RecipeInfo[] | null>(null)
  const [open, setOpen] = useState('')
  useEffect(() => void window.sion.recipes().then(setList), [])
  if (!list) return null
  return (
    <section className="p voicep">
      <header className="ph">
        <h2>Lo que ha aprendido</h2>
        <span className="ok">{list.length ? `${list.length} ${list.length === 1 ? 'tarea' : 'tareas'}` : 'Nada todavía'}</span>
      </header>
      <p className="hint">
        Cuando S.I.O.N. consigue hacer algo dentro de un programa (pulsando sus botones por dentro, sin usar su ratón), guarda los pasos. La próxima vez lo hace
        directamente. Si un paso ya no sirve, lo vuelve a resolver solo. Borre lo que no quiera que repita.
      </p>
      {!list.length && <p className="hint">Pídale algo en un programa, por ejemplo «en el bloc de notas activa el ajuste de línea».</p>}
      {list.map((r) => (
        <div className="vrow" key={r.key}>
          <div>
            <b>
              {r.app}: {r.goal}
            </b>
            <p>
              {r.steps.length} {r.steps.length === 1 ? 'paso' : 'pasos'} · usada {r.uses} {r.uses === 1 ? 'vez' : 'veces'} · {new Date(r.at).toLocaleDateString('es-ES')}
              {' · '}
              <a href="#" onClick={(e) => (e.preventDefault(), setOpen(open === r.key ? '' : r.key))}>
                {open === r.key ? 'ocultar pasos' : 'ver pasos'}
              </a>
            </p>
            {open === r.key && (
              <ol className="rsteps">
                {r.steps.map((s, k) => (
                  <li key={k}>
                    {ACT_TEXT[s.act] ?? s.act} «{s.n || s.t}»{s.text !== undefined ? `: «${s.text}»` : ''}
                  </li>
                ))}
              </ol>
            )}
          </div>
          <div className="vact">
            <button className="ghost" onClick={() => void window.sion.removeRecipe(r.key).then(setList)}>
              Olvidar
            </button>
          </div>
        </div>
      ))}
    </section>
  )
}

/** Fase E: cuánto habla S.I.O.N. por su cuenta. Lo urgente lo dice siempre. */
function InitiativePanel() {
  const [cfg, setCfg] = useState<InitiativeCfg | null>(null)
  useEffect(() => void window.sion.initiative().then(setCfg), [])
  if (!cfg) return null
  const set = (v: Partial<InitiativeCfg>) => void window.sion.setInitiative(v).then(setCfg)
  return (
    <section className="p voicep">
      <header className="ph">
        <h2>Iniciativa</h2>
        <span className="ok">{LEVEL_NAMES[cfg.level].split(' (')[0]}</span>
      </header>
      <div className="vrow">
        <div>
          <b>Cuánto habla por su cuenta</b>
          <p>
            Le cuenta lo que ve el vigilante, lo que quedó pendiente de otro día, le saluda y comenta algo de vez en cuando. Nunca mientras usted habla ni si no está en el
            ordenador. Lo urgente (una cámara que se cae con OBS abierto, un fallo, el disco lleno) lo dice siempre, aunque esté apagada.
          </p>
        </div>
        <div className="vact">
          <select value={cfg.level} onChange={(e) => set({ level: e.target.value as InitiativeCfg['level'] })}>
            {INIT_LEVELS.map((k) => (
              <option key={k} value={k}>
                {LEVEL_NAMES[k]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="vrow">
        <div>
          <b>Ofrecer ayuda</b>
          <p>Si lleva un rato seguido en OBS, GOD&apos;S FAM, Photoshop, DaVinci, Word… le pregunta si le echa una mano (una vez al día por programa).</p>
        </div>
        <div className="vact">
          <label className="chk">
            <input type="checkbox" checked={cfg.help} onChange={(e) => set({ help: e.target.checked })} />
            Tras
          </label>
          <select value={cfg.helpMinutes} disabled={!cfg.help} onChange={(e) => set({ helpMinutes: Number(e.target.value) })}>
            {[10, 20, 30, 45, 60].map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </div>
      </div>
    </section>
  )
}

function HumorPanel({ voice, onVoice }: { voice: VoiceInfo | null; onVoice: (v: VoiceInfo) => void }) {
  const [level, setLevel] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const [gf, setGf] = useState(true)
  useEffect(() => void window.sion.humor().then(setLevel), [])
  useEffect(() => void window.sion.humorGf().then(setGf), [])
  if (!level) return null
  const rate = voice?.rate ?? 5
  const pitch = voice?.pitch ?? -10
  const tune = (v: { rate: number; pitch: number }) => voice && void window.sion.tuneVoice(v).then((t) => onVoice({ ...voice, ...t }))
  const sign = (n: number) => (n > 0 ? '+' : '') + n
  return (
    <section className="p voicep">
      <header className="ph">
        <h2>Humor y forma de hablar</h2>
        <span className="ok">{HUMOR_LABEL[level]}</span>
      </header>
      <div className="vrow">
        <div>
          <b>Humor</b>
          <p>Sarcasmo e ironía finos, como un mayordomo británico. Nunca bromea con Dios ni la fe, ni cuando algo falla o pide permiso.</p>
        </div>
        <div className="vact">
          <select value={level} onChange={(e) => void window.sion.setHumor(e.target.value).then(setLevel)}>
            {Object.entries(HUMOR_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="vrow">
        <div>
          <b>Humor con GOD'S FAM</b>
          <p>Bromear también al manejar GOD'S FAM (diapositivas, negro, logo…). Con versículos y citas nunca bromea.</p>
        </div>
        <div className="vact">
          <label className="chk">
            <input type="checkbox" checked={gf} onChange={(e) => void window.sion.humorGf(e.target.checked).then(setGf)} />
            Bromear con GOD'S FAM
          </label>
        </div>
      </div>
      <div className="vrow">
        <div>
          <b>Velocidad de la voz: {sign(rate)} %</b>
          <p>Más a la derecha, habla más rápido. Normal: +5 %.</p>
        </div>
        <div className="vact">
          <input type="range" min={-30} max={40} step={5} value={rate} onChange={(e) => tune({ rate: +e.target.value, pitch })} />
        </div>
      </div>
      <div className="vrow">
        <div>
          <b>Tono de la voz: {sign(pitch)} Hz</b>
          <p>Más a la izquierda, más grave. Normal: −10 Hz. La voz de Microsoft no permite elegir emociones ni entonación, solo esto.</p>
        </div>
        <div className="vact">
          <input type="range" min={-40} max={20} step={5} value={pitch} onChange={(e) => tune({ rate, pitch: +e.target.value })} />
          <button
            disabled={!voice?.ready}
            onClick={() => {
              setErr('')
              void speakText('Así sueno ahora, señor. Si no le gusta, tengo más tonos que paciencia.', setErr)
            }}
          >
            Probar
          </button>
          <button onClick={() => tune({ rate: 5, pitch: -10 })}>Como al principio</button>
        </div>
      </div>
      {err && <div className="note err vpad">{err}</div>}
    </section>
  )
}

const BROWSER_LABEL: Record<string, string> = { auto: 'El predeterminado de Windows', brave: 'Brave', chrome: 'Google Chrome', edge: 'Microsoft Edge', firefox: 'Firefox', opera: 'Opera' }
/** Con qué navegador abre S.I.O.N. YouTube, las búsquedas y las páginas. */
function BrowserPanel() {
  const [st, setSt] = useState<{ browser: string; installed: string[] } | null>(null)
  useEffect(() => void window.sion.webBrowser().then(setSt), [])
  if (!st) return null
  return (
    <section className="p voicep">
      <header className="ph">
        <h2>Navegador para YouTube e Internet</h2>
        <span className="ok">{BROWSER_LABEL[st.browser]}</span>
      </header>
      <div className="vrow">
        <div>
          <b>Dónde abre S.I.O.N. las canciones, búsquedas y páginas</b>
          <p>También puede decirlo en la orden: «pon Tu hijo soy en YouTube con Brave».</p>
        </div>
        <div className="vact">
          <select value={st.browser} onChange={(e) => void window.sion.setWebBrowser(e.target.value).then(setSt)}>
            {['auto', ...st.installed].map((b) => (
              <option key={b} value={b}>{BROWSER_LABEL[b]}</option>
            ))}
          </select>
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
        <label className="wide labelpick">
          Letra junto a la esfera
          <select value={orb.noLabel ? 'nada' : orb.showText ? 'todo' : 'estado'} disabled={!orb.show} onChange={(e) => set({ noLabel: e.target.value === 'nada', showText: e.target.value === 'todo' })}>
            <option value="todo">Lo que dice S.I.O.N.</option>
            <option value="estado">Solo «Escuchando…», «Pensando…», «Respondiendo…»</option>
            <option value="nada">Ninguna: solo la esfera</option>
          </select>
        </label>
        <label className="chk wide">
          <input type="checkbox" checked={orb.light} onChange={(e) => set({ light: e.target.checked })} />
          Modo ligero: menos animación (la esfera a 15 imágenes por segundo y la base quieta). Úselo si el ordenador va justo.
        </label>
      </div>
    </section>
  )
}

/** Barras de sonido: se mueven con la voz de S.I.O.N. o con el micrófono; en silencio no se redibujan. */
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
      const w = cv.clientWidth, h = cv.clientHeight, n = Math.max(24, Math.floor(w / 6))
      const resized = cv.width !== w || cv.height !== h
      if (!resized && smooth < 0.003 && prev < 0.003) return
      if (resized) {
        cv.width = w
        cv.height = h
      } else x.clearRect(0, 0, w, h)
      x.fillStyle = level.source === 'mic' ? 'rgb(255,190,70)' : 'rgb(255,120,80)'
      for (let i = 0; i < n; i++) {
        const v = Math.abs(Math.sin(i * 0.45 + t * 7) * Math.sin(i * 0.11 - t * 3)) * smooth * (1 - Math.abs(i / n - 0.5) * 1.2)
        const bh = 2 + v * (h - 2)
        x.globalAlpha = 0.3 + v * 0.7
        x.fillRect((i * w) / n, (h - bh) / 2, Math.max(1, w / n - 3), bh)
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
  const d = now.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  return (
    <div className="clock">
      <span>{d.charAt(0).toUpperCase() + d.slice(1)}</span>
      <b className="num">{now.toLocaleTimeString('es-ES')}</b>
    </div>
  )
}

/** El núcleo: la esfera reacciona al estado real (dorada al pensar, ejecutar o esperar permiso; apagada sin conexión). */
function Stage({ core, activity, mode }: { core: CoreState; activity: string; mode: Mode }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const st = useRef({ core, mode })
  st.current = { core, mode }
  useEffect(() => {
    let t = 0
    return startOrb(
      ref.current!,
      () => {
        t += 1 / 30
        const c = st.current.core
        const busy = c === 'pensando' || c === 'ejecutando'
        return 0.05 + level.v * 0.9 + (busy ? Math.max(0, Math.sin(t * 5)) * 0.32 : c === 'autorizacion' ? Math.max(0, Math.sin(t * 2.2)) * 0.18 : Math.sin(t) * 0.015)
      },
      () => ['pensando', 'ejecutando', 'autorizacion'].includes(st.current.core),
      {
        active: () => st.current.core !== 'reposo' && st.current.core !== 'sin-conexion' || level.v > 0.02,
        light: () => ui.light,
        dim: () => st.current.core === 'sin-conexion'
      }
    )
  }, [])
  return (
    <section className={`stage core-${core}`}>
      <canvas ref={ref} />
      <div className="name">
        <b>S.I.O.N.</b>
        <span>GOD&apos;S FAM</span>
      </div>
      {core !== 'reposo' && (
      <div className="corebox">
        <div className={`corepill ${core}`} role="status">
          <i />
          {CORE_TEXT[core]}
        </div>
        <p className="doing">{activity}</p>
      </div>
      )}
      <div className="acro">
        <b>S</b>ervicio <b>I</b>nteligente de <b>O</b>peraciones y <b>N</b>ecesidades
      </div>
      {mode === 'speaking' && <span className="sr">S.I.O.N. está respondiendo</span>}
    </section>
  )
}

interface ChatProps {
  status: BrainStatus | null
  voice: VoiceInfo | null
  onVoice: (v: VoiceInfo) => void
  wakeOn: boolean
  mode: Mode
  setMode: (m: Mode) => void
  onOpenSettings: () => void
  onStatus: (s: BrainStatus) => void
  onBrain: (r: { provider: ProviderId; ok: boolean }) => void
  onError: () => void
}

/**
 * Conversación y voz. Devuelve dos piezas: el historial (centro de mando) y la barra de abajo (en todas las
 * secciones: se puede hablar con S.I.O.N. desde cualquier sitio).
 */
function useChat({ status, voice, onVoice, wakeOn, mode, setMode, onOpenSettings, onStatus, onBrain, onError }: ChatProps) {
  const voiceBy = useVoiceBy()
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [preparing, setPreparing] = useState(false)
  const [text, setText] = useState('')
  const [mics, setMics] = useState<number | null>(null)
  // micrófono elegido: al cambiarlo, «Oye Sion» vuelve a abrir el micrófono con el nuevo
  const [micKey, setMicKey] = useState('')
  useEffect(() => {
    void window.sion.audio().then((a) => {
      setAudioCfg(a)
      setMicKey(a.micId + a.micLabel)
    })
    return onAudioCfg(() => setMicKey(audioCfg.micId + audioCfg.micLabel))
  }, [])
  const [big, setBig] = useState(false)
  const busy = mode === 'thinking' || mode === 'transcribing'
  const list = useRef<HTMLDivElement>(null)
  const ptt = useRef(new PushToTalk())
  const msgsRef = useRef(msgs)
  msgsRef.current = msgs
  // la conversación de hoy vuelve al abrir (Fase B) y se guarda en el núcleo, cifrada, según cambia
  const convLoaded = useRef(false)
  useEffect(() => {
    void window.sion.loadConversation().then((saved) => {
      if (saved?.length && !msgsRef.current.length) setMsgs(saved.map((m) => ({ ...m })))
      convLoaded.current = true
    })
  }, [])
  useEffect(() => {
    if (!convLoaded.current) return
    const t = setTimeout(() => void window.sion.saveConversation(msgs), 600)
    return () => clearTimeout(t)
  }, [msgs])
  const anyKey = status?.providers.some((p) => p.hint) ?? false
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [msgs, busy])
  // micrófonos conectados (sin pedir permiso ni abrir ninguno: solo se cuentan)
  useEffect(() => {
    const count = () =>
      void navigator.mediaDevices?.enumerateDevices().then((d) => {
        setMics(d.filter((x) => x.kind === 'audioinput' && x.deviceId !== 'communications').length)
        // Fase D: el vigilante sabe qué se conecta y desconecta (solo nombres)
        window.sion.reportDevices(d.map((x) => ({ kind: x.kind, label: x.label })))
      })
    count()
    navigator.mediaDevices?.addEventListener('devicechange', count)
    return () => navigator.mediaDevices?.removeEventListener('devicechange', count)
  }, [])
  const push = (m: Msg) => {
    if (m.error) onError()
    setMsgs((x) => [...x, m])
  }

  /** Escape: esta respuesta ya no se lee en voz alta ni vuelve a abrir el micrófono (hasta la siguiente orden) */
  const hushed = useRef(false)
  async function say(text: string) {
    if (voice?.ready && voice.speak && !hushed.current) {
      said.text = text
      setMode('speaking')
      await speakText(text, (e) => push({ role: 'assistant', content: e, error: true }))
    }
    setMode('idle')
    awaitAnswer(text)
  }
  /** Si S.I.O.N. ha preguntado algo y «Oye Sion» está encendido, escucha la respuesta sin tener que llamarle otra vez. */
  // siempre, no solo tras una pregunta (decisión del usuario, 1-1-2027: «unos 10 segundos» tras responder o avisar)
  function awaitAnswer(_text: string) {
    if (hushed.current || !wakeOn || !wake.current?.running) return
    setMode('listening')
    wake.current.listenNow()
  }

  // lo que el piloto acaba por detrás: se enseña siempre; se dice en voz alta si S.I.O.N. no está hablando ni escuchando
  const modeRef = useRef(mode)
  modeRef.current = mode
  const sayRef = useRef(say)
  sayRef.current = say
  // SIEMPRE se le dice (petición del usuario, 1-1-2027: «si me tiene que decir algo me lo dice»): si S.I.O.N. está
  // hablando, escuchando o pensando, se guarda en cola y se dice en cuanto quede libre. Después se queda escuchando
  // la respuesta un momento, sin tener que decir «Oye Sion» (como en una llamada).
  const inbox = useRef<(() => Promise<void>)[]>([])
  const flushing = useRef(false)
  const sendRef = useRef<(h: Msg[]) => Promise<void>>(async () => undefined)
  async function flush() {
    if (flushing.current) return
    flushing.current = true
    try {
      while (inbox.current.length && modeRef.current === 'idle') {
        await inbox.current.shift()!()
        await new Promise((r) => setTimeout(r, 80)) // que se pinte el estado nuevo (escuchando, pensando…)
      }
    } finally {
      flushing.current = false
    }
  }
  useEffect(() => {
    if (mode === 'idle') void flush()
  }, [mode])
  const listenAfter = () => {
    if (hushed.current || !wakeOn || !wake.current?.running || modeRef.current !== 'idle') return
    setMode('listening')
    wake.current.listenNow()
  }
  const listenAfterRef = useRef(listenAfter)
  listenAfterRef.current = listenAfter
  useEffect(() => {
    const offLater = window.sion.onLater((o) => {
      const text = 'confirm' in o ? o.confirm.question : o.say
      // aviso al momento (la guía llevando el ratón: «un poco más a la derecha»): solo se dice si está libre; no se apunta
      if (!('confirm' in o) && o.live) {
        if (modeRef.current === 'idle' && !inbox.current.length && !flushing.current) void sayRef.current(text)
        return
      }
      if ('confirm' in o) push({ role: 'assistant', content: text, confirm: o.confirm.id, once: o.confirm.once, meta: 'tarea por detrás · en este PC' })
      else push({ role: 'assistant', content: text, error: !o.ok, meta: o.meta ?? 'tarea por detrás · en este PC' })
      inbox.current.push(async () => {
        await sayRef.current(text)
        listenAfter()
      })
      void flush()
    })
    // una orden pendiente que toca ahora: se hace como si el usuario la acabara de decir
    const offDue = window.sion.onDue((t) => {
      inbox.current.push(() => sendRef.current([...msgsRef.current, { role: 'user', content: t, meta: 'orden pendiente: la hago ahora' }]))
      void flush()
    })
    return () => {
      offLater()
      offDue()
    }
  }, [])

  async function answer(id: string, yes: boolean, remember: boolean) {
    setMsgs((m) => m.map((x) => (x.confirm === id ? { ...x, confirm: undefined } : x)))
    const r = await window.sion.answer(id, yes, remember)
    if (!r.handled) return
    // tras un «sí» puede quedar otro paso del plan que también pide permiso
    if ('confirm' in r) {
      push({ role: 'assistant', content: r.confirm.question, confirm: r.confirm.id, once: r.confirm.once, meta: 'en este PC · sin IA' })
      return say(r.confirm.question)
    }
    push({ role: 'assistant', content: r.say, error: !r.ok, meta: 'en este PC · sin IA' })
    await say(r.say)
  }

  sendRef.current = send
  async function send(history: Msg[]) {
    hushed.current = false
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
    // «¿Sigo con Groq mientras tanto?» → «sí»: se cambia (temporal) y se repite su última pregunta con toda la conversación
    if (open?.suggest && history.at(-1)?.role === 'user') {
      const t = last.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zñ ]/g, '').trim()
      if (/^(si|vale|claro|adelante|hazlo|si por favor|de acuerdo|ok|venga|sigue)\b/.test(t)) return switchTo(open.suggest, history.slice(0, -1))
      if (/^(no|mejor no|espera|dejalo)\b/.test(t)) {
        const s = 'De acuerdo, señor. Sigo con el que tiene; cuando vuelva a funcionar, seguimos.'
        setMsgs([...history, { role: 'assistant', content: s }])
        return say(s)
      }
    }
    // «espera», «eso no», «continúa», «cambiando de tema»: se resuelven aquí, sin IA (Fase B)
    const tc = talkControl(last)
    if (tc === 'hush') {
      stopSpeaking()
      setMode('idle')
      setTimeout(() => listenAfterRef.current(), 120) // se calla y se queda escuchando lo que venga
      return
    }
    if (tc === 'resume') {
      const rest = takeInterrupted()
      const s = rest ?? 'No tenía nada a medias, señor. ¿Qué quiere que haga?'
      setMsgs([...history, { role: 'assistant', content: rest ? 'Sigo: ' + rest : s, meta: rest ? 'continúo donde me cortó' : undefined }])
      return say(s)
    }
    if (tc === 'notThat') {
      if (open?.confirm) void window.sion.answer(open.confirm, false, false)
      const s = 'Entendido, eso no. ¿Qué quería exactamente?'
      setMsgs([...history.map((m) => (m.confirm ? { ...m, confirm: undefined } : m)), { role: 'assistant', content: s }])
      return say(s)
    }
    if (tc === 'newTopic') {
      const s = 'De acuerdo, cambiamos de tema. Dígame.'
      setMsgs([...history, { role: 'assistant', content: s, meta: 'nuevo tema', topic: true }])
      return say(s)
    }
    // respuesta a «¿Qué canción le pongo?»: se pone directamente, sin pasar por el cerebro
    const song = open && /^¿Qué canción le pongo/.test(open.content) ? songAnswer(last) : ''
    // órdenes simples: se hacen en el PC sin gastar peticiones
    const c = await window.sion.command(song ? `pon ${song} en youtube` : last)
    if (c.handled) {
      if ('confirm' in c) {
        setMsgs([...history, { role: 'assistant', content: c.confirm.question, confirm: c.confirm.id, once: c.confirm.once, meta: 'en este PC · sin IA' }])
        return say(c.confirm.question)
      }
      if (!c.ok) onError()
      setMsgs([...history, { role: 'assistant', content: c.say, error: !c.ok, meta: 'en este PC · sin IA' }])
      return say(c.say)
    }
    // las respuestas de órdenes que fallaron SÍ cuentan (si no, el cerebro ve peticiones sin contestar y las repite)
    // si la vía rápida lo intentó y no salió, el cerebro recibe qué pasó y razona otra forma
    const tried = 'tried' in c ? c.tried : undefined
    // habla y enseña la respuesta MIENTRAS el cerebro la escribe (solo conversación; las acciones van como siempre)
    const canSpeak = !!(voice?.ready && voice.speak && !hushed.current)
    const speaker = canSpeak ? new StreamSpeaker((e) => push({ role: 'assistant', content: e, error: true }), () => setMode('speaking')) : null
    const offPartial = window.sion.onBrainPartial((t) => {
      setMsgs([...history, { role: 'assistant', content: t, meta: 'escribiendo…' }])
      if (!hushed.current) speaker?.push(t)
    })
    // tras «cambiando de tema» se le dice que lo de antes se ha dejado a propósito (si no, contestaba «es nuestra primera conversación»)
    const cut = sinceTopic(history).length < history.length
    const turns = sinceTopic(history).filter((m) => !m.error || !!m.meta).map(({ role, content }) => ({ role, content }))
    const sent = cut ? [{ role: 'user' as const, content: '(Aviso del programa, no del usuario) El usuario cambió de tema hace un momento: lo hablado antes no se te pasa a propósito. Si pregunta por ello, dile que lo dejamos atrás al cambiar de tema; no digas que no habíais hablado.' }, { role: 'assistant' as const, content: 'Entendido.' }, ...turns] : turns
    const r = await window.sion.chat(sent, tried).finally(offPartial)
    const streamed = !!speaker?.started && !hushed.current
    if (speaker && (!r.ok || r.cmd?.handled)) speaker.close()
    if (r.ok) onBrain({ provider: r.provider, ok: true })
    else if (status) onBrain({ provider: status.active, ok: false })
    const brainName = r.ok ? `${status?.providers.find((p) => p.id === r.provider)?.name ?? r.provider} · ${(r.ms / 1000).toFixed(1)} s` : ''
    if (r.ok && r.cmd?.handled) {
      // el cerebro propuso acciones y el programa las ha hecho (o pide permiso para una)
      const c = r.cmd
      const meta = brainName + ' · hecho en este PC'
      if ('confirm' in c) {
        setMsgs([...history, { role: 'assistant', content: c.confirm.question, confirm: c.confirm.id, once: c.confirm.once, meta }])
        await say(c.confirm.question)
      } else {
        if (!c.ok) onError()
        setMsgs([...history, { role: 'assistant', content: c.say, error: !c.ok, meta }])
        await say(c.say)
      }
      void window.sion.brainStatus().then(onStatus)
      return
    }
    if (r.ok) {
      setMsgs([...history, { role: 'assistant', content: r.text, meta: brainName }])
      if (voice?.ready && voice.speak && !hushed.current) {
        said.text = r.text.replace(/\s+/g, ' ').slice(0, 600)
        setMode('speaking')
        if (streamed && speaker) await speaker.end(r.text) // ya iba hablando: solo termina lo que falta
        else await speakText(r.text, (e) => push({ role: 'assistant', content: e, error: true }))
      }
      setMode('idle')
      awaitAnswer(r.text)
      void window.sion.brainStatus().then(onStatus)
      return
    } else {
      // la IA no contesta (sin Internet, sin cupo…): lo que se puede hacer sin IA, se hace igualmente
      if ('local' in c && c.local) {
        const l = await window.sion.command(last, undefined, true)
        if (l.handled) {
          const meta = 'en este PC · sin IA (la IA no ha contestado)'
          if ('confirm' in l) {
            setMsgs([...history, { role: 'assistant', content: l.confirm.question, confirm: l.confirm.id, once: l.confirm.once, meta }])
            return say(l.confirm.question)
          }
          if (!l.ok) onError()
          setMsgs([...history, { role: 'assistant', content: l.say, error: !l.ok, meta }])
          return say(l.say)
        }
      }
      onError()
      if (r.suggest && r.ask) {
        // respaldo con permiso: lo pregunta en voz alta y escucha el «sí» sin tener que decir «Oye Sion»
        setMsgs([...history, { role: 'assistant', content: r.ask, error: true, suggest: r.suggest }])
        return say(r.ask)
      }
      setMsgs([...history, { role: 'assistant', content: tried ? `${tried} (${r.error})` : r.error, error: true, suggest: r.suggest }])
    }
    setMode('idle')
    void window.sion.brainStatus().then(onStatus)
  }

  // ---- pulsar para hablar (botón o Ctrl+Espacio mantenido). El micrófono solo se abre mientras se pulsa. ----
  async function talkStart() {
    if (busy || ptt.current.recording) return
    if (!voice?.ears) {
      push({ role: 'assistant', content: 'Para oírle necesito una clave del oído (Cloudflare o Groq). Póngala en Ajustes.', error: true })
      return
    }
    setMode('listening')
    try {
      await ptt.current.start()
    } catch {
      setMode('idle')
      push({ role: 'assistant', content: 'No puedo abrir el micrófono. ¿Está conectado y permitido en Windows?', error: true })
    }
  }
  async function talkEnd() {
    const rec = await ptt.current.stop()
    if (!rec) return
    setMode('transcribing')
    const r = await window.sion.transcribe(rec.data, rec.mime)
    if (!r.ok) {
      setMode('idle')
      push({ role: 'assistant', content: r.error, error: true })
      return
    }
    void send([...msgsRef.current, { role: 'user', content: r.text, meta: 'por voz' }])
  }
  // ---- «Oye Sion» (escucha local; solo se envía la frase tras la llamada). Apagado salvo que el usuario lo encienda. ----
  const wake = useRef<WakeListener | null>(null)
  useEffect(() => {
    if (!wakeOn || !voice?.ears) return
    const w = new WakeListener({
      onWake: () => {
        stopSpeaking()
        setMode('listening')
      },
      onCommand: async (wav, free) => {
        if (!wav) return setMode('idle')
        setMode('transcribing')
        const r = await window.sion.transcribe(wav, 'audio/wav')
        const said = r.ok ? stripWakeHeard(r.text) : ''
        if (!said) {
          setMode('idle')
          if (!r.ok && !free) push({ role: 'assistant', content: r.error, error: true })
          return
        }
        // oído sin «Oye Sion» (los 10 s tras una respuesta): si no suena a él hablándole (un vídeo, el oído
        // inventando con ruido), no se hace nada (decisión del usuario, 1-1-2027: «escucha, pero filtra»)
        if (free && !likelyAddressed(said, await window.sion.soundPlaying().catch(() => true))) {
          window.sion.logHeard(said)
          return setMode('idle')
        }
        void send([...msgsRef.current, { role: 'user', content: said, meta: free ? 'por voz' : '«Oye Sion»' }])
      },
      onError: (msg) => push({ role: 'assistant', content: msg, error: true }),
      // «espera», «cállate», «para», «Sion» mientras habla: se calla y escucha lo que venga (Fase B)
      onStop: () => {
        stopSpeaking()
        setMode('idle')
        setTimeout(() => listenAfterRef.current(), 120)
      }
    })
    wake.current = w
    void w.start()
    return () => {
      void w.stop()
      wake.current = null
    }
  }, [wakeOn, voice?.ears, micKey])
  useEffect(() => {
    // pensando: no escucha; hablando: escucha solo para que le corten (Fase B)
    wake.current?.setBusy(mode === 'thinking' || mode === 'transcribing')
    wake.current?.setSpeaking(mode === 'speaking')
    if (mode === 'listening' || mode === 'transcribing' || mode === 'thinking') window.sion.warmVoice()
  }, [mode])

  useEffect(() => {
    if (!big) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setBig(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [big])
  /** Escape: se calla y deja de escuchar (lo grabado se tira). */
  function hush() {
    hushed.current = true
    stopSpeaking()
    const was = ptt.current.recording || !!wake.current?.recording
    ptt.current.cancel()
    wake.current?.cancel()
    if (was || mode === 'speaking') setMode('idle')
  }
  /** Enter mientras escucha: manda ya lo oído, sin esperar al silencio. */
  function sendHeard(): boolean {
    if (ptt.current.recording) {
      void talkEnd()
      return true
    }
    return !!wake.current?.finishNow()
  }
  const talkRef = useRef({ talkStart, talkEnd, hush, sendHeard })
  talkRef.current = { talkStart, talkEnd, hush, sendHeard }
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && e.ctrlKey && !e.repeat) {
        e.preventDefault()
        void talkRef.current.talkStart()
      } else if (e.key === 'Escape') {
        talkRef.current.hush()
      } else if (e.key === 'Enter' && !e.repeat && talkRef.current.sendHeard()) {
        e.preventDefault() // ni salto de línea ni «pulsar» un botón
      }
    }
    const up = (e: KeyboardEvent) => {
      // el Espacio de Ctrl+Espacio NO debe «pulsar» el botón que tenga el foco (abría «Preparar culto» solo)
      if (e.code === 'Space' && (e.ctrlKey || ptt.current.recording)) e.preventDefault()
      if (e.code === 'Space' || e.key === 'Control') void talkRef.current.talkEnd()
    }
    // un botón pulsado con el ratón no se queda con el foco: si no, Espacio o Enter lo volvían a pulsar más tarde
    const click = (e: MouseEvent) => {
      if (e.detail > 0) (e.target as HTMLElement | null)?.closest?.('button')?.blur()
    }
    window.addEventListener('click', click, true)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', up as never)
    return () => {
      window.removeEventListener('click', click, true)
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
  /** una orden que no viene del cuadro de texto (acción rápida, botón de una aplicación) */
  function run(t: string) {
    if (busy) return
    void send([...msgsRef.current, { role: 'user', content: t, meta: 'acción rápida' }])
  }

  async function switchTo(id: ProviderId, base?: Msg[]) {
    onStatus(await window.sion.setActive(id, true))
    // reintenta la última pregunta con el proveedor elegido por el usuario, con toda la conversación (sin los errores)
    const history = (base ?? msgsRef.current).filter((m) => !m.error)
    if (history.at(-1)?.role === 'user') void send(history)
  }

  const history = (
    <section className={big ? 'p chat big' : 'p chat'}>
      <header className="ph">
        <h2>
          <Icon name="nube" /> Conversación
        </h2>
        <div className="chatact">
          {msgs.length > 0 && (
            <button type="button" className="link" onClick={() => setMsgs([])}>
              Vaciar
            </button>
          )}
          <button type="button" className="link" aria-pressed={big} onClick={() => setBig((b) => !b)}>
            {big ? 'Hacer pequeño' : 'Abrir en grande'}
          </button>
        </div>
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
            <p>{rich(m.content)}</p>
            {m.meta && <small>{m.meta}</small>}
            {m.confirm && (
              <div className="ask">
                <button onClick={() => void answer(m.confirm!, true, false)}>Sí</button>
                {!m.once && <button onClick={() => void answer(m.confirm!, true, true)}>Sí, y no volver a preguntar</button>}
                <button onClick={() => void answer(m.confirm!, false, false)}>No</button>
              </div>
            )}
            {m.error && m.suggest && i === msgs.length - 1 && (
              <div className="ask">
                {!/\?/.test(m.content) && <>¿Pruebo con {status?.providers.find((p) => p.id === m.suggest)?.name}?</>}
                <button onClick={() => void switchTo(m.suggest!)}>Sí, seguir con {status?.providers.find((p) => p.id === m.suggest)?.name}</button>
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
    </section>
  )

  const muted = !!voice && !voice.speak
  const bar = (
    <div className="talkbar">
      <button
        type="button"
        className={mode === 'listening' ? 'hold on' : 'hold'}
        disabled={busy}
        aria-label={mode === 'listening' ? 'Escuchando: suelte para enviar' : 'Mantener pulsado para hablar'}
        title="Mantener pulsado para hablar (o Ctrl+Espacio)"
        onPointerDown={() => void talkStart()}
        onPointerUp={() => void talkEnd()}
        onPointerLeave={() => ptt.current.recording && void talkEnd()}
      >
        <Icon name="mic" size={26} />
      </button>
      <div className={`talkline ${mode}`}>
        <Wave />
        <span className="tl">
          {mode === 'listening' ? (ptt.current.recording ? 'Escuchando… suelte para enviar' : 'Escuchando… hable ahora') : mode === 'transcribing' ? 'Entendiendo…' : mode === 'thinking' ? 'Pensando…' : mode === 'speaking' ? (voiceBy ? `Respondiendo con la voz de ${voiceBy}` : 'Respondiendo') : 'Mantener para hablar con Sion'}
        </span>
        <small className="dev">
          {mics === null ? '' : mics > 0 ? `Micrófono: ${mics === 1 ? 'conectado' : `${mics} conectados`}` : 'Sin micrófono'}
          {wakeOn ? ' · «Oye Sion» activo' : ''}
          {voiceBy ? <span className="vby"> · Voz: {voiceBy}</span> : ''}
        </small>
      </div>
      {mode === 'speaking' ? (
        <button type="button" className="mute" onClick={() => stopSpeaking()}>
          <Icon name="stop" size={16} /> Callar
        </button>
      ) : (
        <button
          type="button"
          className={`mute${muted ? ' on' : ''}`}
          disabled={!voice}
          aria-pressed={muted}
          onClick={() => voice && void window.sion.setSpeak(muted).then((speak) => onVoice({ ...voice, speak }))}
        >
          <Icon name={muted ? 'mudo' : 'voz'} size={16} /> {muted ? 'Voz apagada' : 'Silenciar'}
        </button>
      )}
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <textarea
          value={text}
          placeholder="Escriba su petición…"
          aria-label="Escriba su petición a S.I.O.N."
          rows={1}
          maxLength={4000}
          onChange={(e) => {
            if (!text) window.sion.warmVoice()
            setText(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
        />
        <button type="submit" disabled={busy || !text.trim()} aria-label="Enviar">
          <Icon name="enviar" size={18} />
        </button>
      </form>
    </div>
  )
  return { history, bar, run }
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
        <b className="num">{p.today}</b>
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

/** Micrófono y altavoz de S.I.O.N. (vacío = los de Windows). */
function AudioPanel() {
  const [devs, setDevs] = useState<{ mics: MediaDeviceInfo[]; outs: MediaDeviceInfo[] } | null>(null)
  const [cfg, setCfg] = useState({ ...audioCfg })
  const [lv, setLv] = useState<number | null>(null)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    const load = () => void listDevices().then(setDevs)
    load()
    navigator.mediaDevices?.addEventListener('devicechange', load)
    const off = onAudioCfg(() => setCfg({ ...audioCfg }))
    return () => {
      navigator.mediaDevices?.removeEventListener('devicechange', load)
      off()
    }
  }, [])
  if (!devs) return null
  const save = (c: typeof cfg) => void window.sion.setAudio(c).then((a) => setAudioCfg(a))
  const name = (d: MediaDeviceInfo, i: number, what: string) => d.label || `${what} ${i + 1}`
  const has = (list: MediaDeviceInfo[], id: string, label: string) => !id || list.some((d) => d.deviceId === id || (label && d.label === label))
  const micGone = !has(devs.mics, cfg.micId, cfg.micLabel)
  const outGone = !has(devs.outs, cfg.outId, cfg.outLabel)
  const pick = (list: MediaDeviceInfo[], id: string, label: string) => list.find((d) => d.deviceId === id)?.deviceId ?? list.find((d) => label && d.label === label)?.deviceId ?? ''
  // prueba del micrófono: se abre 5 s (solo al pulsar el botón) y se ve el nivel
  const testMic = async () => {
    setMsg('')
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: await micConstraints({ channelCount: 1 }) })
      const ac = new AudioContext()
      const an = ac.createAnalyser()
      an.fftSize = 512
      ac.createMediaStreamSource(st).connect(an)
      const buf = new Uint8Array(an.fftSize)
      const t0 = Date.now()
      const tick = () => {
        an.getByteTimeDomainData(buf)
        let sum = 0
        for (const b of buf) sum += ((b - 128) / 128) ** 2
        setLv(Math.min(1, Math.sqrt(sum / buf.length) * 3.2))
        if (Date.now() - t0 < 5000) setTimeout(tick, 50)
        else {
          st.getTracks().forEach((t) => t.stop())
          void ac.close()
          setLv(null)
        }
      }
      tick()
    } catch {
      setMsg('No he podido abrir ese micrófono. ¿Está conectado?')
    }
  }
  return (
    <section className="p voicep">
      <header className="ph">
        <h2>Micrófono y altavoz</h2>
        <span className={micGone || outGone ? 'dim' : 'ok'}>{micGone || outGone ? 'Uno no está conectado: uso el de Windows' : 'Listo'}</span>
      </header>
      <div className="vrow">
        <div>
          <b>Micrófono</b>
          <p>El que usan «Mantener para hablar» y «Oye Sion». Si no está conectado, uso el de Windows.</p>
        </div>
        <div className="vact">
          <select value={pick(devs.mics, cfg.micId, cfg.micLabel)} onChange={(e) => {
            const d = devs.mics.find((x) => x.deviceId === e.target.value)
            save({ ...cfg, micId: d?.deviceId ?? '', micLabel: d?.label ?? '' })
          }}>
            <option value="">El de Windows (predeterminado)</option>
            {devs.mics.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{name(d, i, 'Micrófono')}</option>)}
          </select>
          <button disabled={lv !== null} onClick={() => void testMic()}>{lv !== null ? 'Hable…' : 'Probar'}</button>
          {lv !== null && <span className="mlv"><i style={{ width: `${Math.round(lv * 100)}%` }} /></span>}
        </div>
      </div>
      <div className="vrow">
        <div>
          <b>Altavoz</b>
          <p>Por donde habla S.I.O.N. (altavoces, cascos…). Si no está conectado, uso el de Windows.</p>
        </div>
        <div className="vact">
          <select value={pick(devs.outs, cfg.outId, cfg.outLabel)} onChange={(e) => {
            const d = devs.outs.find((x) => x.deviceId === e.target.value)
            save({ ...cfg, outId: d?.deviceId ?? '', outLabel: d?.label ?? '' })
          }}>
            <option value="">El de Windows (predeterminado)</option>
            {devs.outs.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{name(d, i, 'Altavoz')}</option>)}
          </select>
          <button onClick={() => void speakText('Así me oye por aquí.', (e) => setMsg(e))}>Probar</button>
        </div>
      </div>
      {msg && <p className="note err">{msg}</p>}
    </section>
  )
}

const SLOT_LABEL: Record<string, string> = { vacía: 'Sin clave', lista: 'Con saldo', agotada: 'Sin saldo este mes', rechazada: 'Clave rechazada' }

const PAID: Record<PaidVoice, { name: string; voiceHelp: string; keyHelp: string; irony: string }> = {
  inworld: { name: 'Inworld', voiceHelp: 'El ID de la voz en Inworld (en el portal de Inworld, en su lista de voces).', keyHelp: 'clave del portal de Inworld', irony: 'Inworld entona en español: decide él solo el tono leyendo la frase (la ironía suena irónica).' },
  fish: { name: 'Fish Audio', voiceHelp: 'El ID de la voz en Fish Audio (en la página de la voz, «Copy Model Id»).', keyHelp: 'clave de fish.audio (API Keys)', irony: 'Usa el modelo GRATIS y rápido de Fish Audio (s2.1-pro-free): no gasta saldo, dentro de un uso razonable.' },
  cartesia: { name: 'Cartesia', voiceHelp: 'El ID de la voz en Cartesia (en su biblioteca de voces, «Copy ID»).', keyHelp: 'sk_car_…', irony: 'En español Cartesia no tiene emociones (solo en inglés): la ironía sale de las pausas y del ritmo.' }
}
const KNOWN_VOICES: Record<string, string> = { '9aea78cb-ba89-4a82-aa15-31b55a89b75d': 'Octavio', '5bb94403e2a44a0fb0ae2829e97cdeda': 'Castellano (la elegida)' }

/** Las voces de pago en el orden elegido (con flechas para cambiarlo); al final de todas, Álvaro. */
function PaidVoices() {
  const [order, setOrder] = useState<PaidVoice[] | null>(null)
  const [rev, setRev] = useState(0)
  useEffect(() => void window.sion.paidVoice('inworld').then((i) => setOrder(i.order)), [])
  if (!order) return null
  return (
    <>
      {order.map((p, i) => (
        <PaidVoicePanel key={p} p={p} pos={i} order={order} onOrder={setOrder} rev={rev} onShared={() => setRev((r) => r + 1)} />
      ))}
      <PaidTune />
    </>
  )
}

/** Velocidad y tono de las voces de pago (Fish, Inworld, Cartesia): S.I.O.N. los aplica al audio que recibe. */
function PaidTune() {
  const [t, setT] = useState<{ rate: number; semis: number } | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => void window.sion.paidVoice('fish').then((i) => setT(i.tune)), [])
  if (!t) return null
  const save = (v: { rate: number; semis: number }) => {
    setT(v)
    void window.sion.paidSet('fish', { tune: v }).then((i) => setT(i.tune))
  }
  const sg = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + String(Math.abs(n)).replace('.', ',')
  return (
    <section className="p voicep tunep">
      <header className="ph">
        <h2>Velocidad y tono (Fish, Inworld y Cartesia)</h2>
      </header>
      <div className="vrow">
        <div>
          <b>Velocidad: {sg(t.rate)} %</b>
          <p>Más a la derecha, habla más rápido. Normal: 0.</p>
        </div>
        <div className="vact">
          <input className="tune-rate" type="range" min={-15} max={15} step={1} value={t.rate} onChange={(e) => save({ ...t, rate: +e.target.value })} />
        </div>
      </div>
      <div className="vrow">
        <div>
          <b>Tono: {sg(t.semis)} semitonos</b>
          <p>Más a la izquierda, más grave, sin cambiar la velocidad. Normal: 0.</p>
        </div>
        <div className="vact">
          <input className="tune-semis" type="range" min={-3} max={3} step={0.5} value={t.semis} onChange={(e) => save({ ...t, semis: +e.target.value })} />
          <button
            onClick={() => {
              setErr('')
              void speakText('Así sueno ahora, señor. Si no le gusta, lo ajustamos… tengo más tonos que paciencia.', setErr)
            }}
          >
            Probar
          </button>
          <button onClick={() => save({ rate: 0, semis: 0 })}>Normal</button>
        </div>
      </div>
      {err && <div className="note err vpad">{err}</div>}
    </section>
  )
}

/** Una voz de pago: hasta 10 claves (salen las puestas y una libre; se gastan por orden, cada una con su ID de voz opcional), ID general, «Usar Álvaro» y muestras. */
function PaidVoicePanel({ p, pos, order, onOrder, rev, onShared }: { p: PaidVoice; pos: number; order: PaidVoice[]; onOrder: (o: PaidVoice[]) => void; rev: number; onShared: () => void }) {
  const T = PAID[p]
  const [info, setInfo] = useState<CartesiaInfo | null>(null)
  const [keys, setKeys] = useState<string[]>(Array(10).fill(''))
  const [kv, setKv] = useState<string[]>(Array(10).fill(''))
  const [vid, setVid] = useState('')
  const [err, setErr] = useState('')
  const [playing, setPlaying] = useState(-1)
  const load = (i: CartesiaInfo) => {
    setInfo(i)
    setVid(i.voiceId)
    setKv(i.keyVoices)
  }
  useEffect(() => void window.sion.paidVoice(p).then(load), [p, rev])
  if (!info) return null
  const usable = info.slots.some((s) => s === 'lista')
  const after = order[pos + 1]
  const next = after ? `pasa a ${PAID[after].name}` : 'habla Álvaro'
  const state = info.engine === 'alvaro' ? 'Usando Álvaro (no gasta)' : info.slots.every((s) => s === 'vacía') ? `Sin claves: ${next}` : !usable ? `Sin saldo: ${next}` : !info.voiceId && !info.keyVoices.some(Boolean) ? `Falta el ID de la voz: ${next}` : 'Activa'
  const fail = (e: unknown) => setErr(e instanceof Error ? e.message.replace(/^.*Error: /, '') : String(e))
  const saveKey = async (i: number) => {
    setErr('')
    try {
      load(await window.sion.paidKey(p, i, keys[i]))
      setKeys((k) => k.map((x, j) => (j === i ? '' : x)))
    } catch (e) {
      fail(e)
    }
  }
  const move = async (dir: 'up' | 'down') => {
    const i = await window.sion.paidSet(p, { move: dir })
    load(i)
    onOrder(i.order)
  }
  const sample = async (i: number) => {
    setErr('')
    setPlaying(i)
    const r = await window.sion.paidSample(p, i)
    if (r.ok) await playMp3(r.mp3).catch((e) => setErr(String(e)))
    else setErr(r.error)
    setPlaying(-1)
    void window.sion.paidVoice(p).then(load)
  }
  return (
    <section className={`p voicep ${p}p`}>
      <header className="ph">
        <h2>
          Voz de {T.name} ({pos + 1}.ª)
        </h2>
        <span className="ca-order">
          <button className="link ca-up" disabled={pos === 0} title="Usarla antes" onClick={() => void move('up')}>▲</button>
          <button className="link ca-down" disabled={pos === order.length - 1} title="Usarla después" onClick={() => void move('down')}>▼</button>
          <span className={info.engine === 'cartesia' && usable ? 'ok' : 'dim'}>{state}</span>
        </span>
      </header>
      {pos === 0 && <div className="vrow">
        <div>
          <b>Qué voz usa</b>
          <p>Orden: {order.map((o) => PAID[o].name).join(' → ')} → Álvaro. Con las flechas ▲▼ cambia el orden. «Usar Álvaro» no gasta nada (vale para todas).</p>
        </div>
        <div className="vact">
          <select className="ca-engine" value={info.engine} onChange={(e) => void window.sion.paidSet(p, { engine: e.target.value as 'cartesia' | 'alvaro' }).then(onShared)}>
            <option value="cartesia">Voces de pago (luego Álvaro)</option>
            <option value="alvaro">Usar Álvaro para no gastar</option>
          </select>
        </div>
      </div>}
      <div className="vrow">
        <div>
          <b>ID de la voz</b>
          <p>{T.voiceHelp} {KNOWN_VOICES[info.voiceId] ? `Ahora: ${KNOWN_VOICES[info.voiceId]}.` : ''}</p>
        </div>
        <div className="vact">
          <input className="ca-voice" value={vid} placeholder="ID de la voz" onChange={(e) => setVid(e.target.value.trim())} />
          <button disabled={vid === info.voiceId} onClick={() => void window.sion.paidSet(p, { voiceId: vid }).then(load).catch(() => setErr('Ese ID no es válido: solo letras, números, guiones y puntos.'))}>
            Guardar
          </button>
        </div>
      </div>
      {info.slots.map((s, i) => (s !== 'vacía' || i === info.slots.indexOf('vacía')) && (
        <div className="vrow" key={i}>
          <div>
            <b>Clave {i + 1}{info.hints[i] ? ` (${info.hints[i]})` : ''}</b>
            <p className={s === 'rechazada' ? 'bad' : ''}>
              {SLOT_LABEL[s]}
              {i === 0 ? ' · se gastan por orden: primero la 1, luego la 2…' : ''}
              {info.hints[i] ? (info.keyVoices[i] ? ' · con su propia voz' : ' · con la voz general') : ''}
            </p>
          </div>
          <div className="vact ca-keyrow">
            <input className="ca-key" type="password" autoComplete="off" value={keys[i]} placeholder={info.hints[i] ? 'Nueva clave (vacío = quitar)' : T.keyHelp} onChange={(e) => setKeys((k) => k.map((x, j) => (j === i ? e.target.value : x)))} />
            <button disabled={!keys[i] && !info.hints[i]} onClick={() => void saveKey(i)}>{keys[i] ? 'Guardar' : 'Quitar'}</button>
            {info.hints[i] && (
              <>
                <input className="ca-kvoice" value={kv[i]} placeholder="ID de voz de esta cuenta (opcional)" onChange={(e) => setKv((k) => k.map((x, j) => (j === i ? e.target.value.trim() : x)))} />
                <button disabled={kv[i] === info.keyVoices[i]} onClick={() => void window.sion.paidSet(p, { keyVoice: { slot: i, voiceId: kv[i] } }).then(load).catch(() => setErr('Ese ID no es válido: solo letras, números, guiones y puntos.'))}>
                  Guardar voz
                </button>
              </>
            )}
          </div>
        </div>
      ))}
      <div className="vrow">
        <div>
          <b>Muestras con ironía</b>
          <p>{T.irony} Cada muestra son unas 100 letras.</p>
        </div>
        <div className="vact ca-samples">
          {[0, 1, 2, 3, 4].map((i) => (
            <button key={i} disabled={playing >= 0 || !usable} onClick={() => void sample(i)}>
              {playing === i ? 'Sonando…' : `Muestra ${i + 1}`}
            </button>
          ))}
        </div>
      </div>
      {(err || info.note) && <div className="note err vpad">{err || 'Último aviso: ' + info.note}</div>}
    </section>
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
          <p>Mantenga pulsado el botón del micrófono (o Ctrl+Espacio) mientras habla. Solo se graba mientras pulsa y el audio se envía a Whisper (el mismo en Cloudflare y en Groq) para pasarlo a texto. Primero Cloudflare; si se queda sin cupo o falla, Groq.</p>
        </div>
        <div className="vact">{voice.ears ? <span className="ok">Listo: {(voice.earsBy ?? ['Groq']).join(' y luego ')}</span> : <span className="dim">Necesita una clave de Cloudflare o de Groq</span>}</div>
      </div>
      <CloudflareEar has={(voice.earsBy ?? []).includes('Cloudflare')} onChange={(earsBy) => onVoice({ ...voice, earsBy, ears: earsBy.length > 0 })} />
    </section>
  )
}

/** Clave del oído de Cloudflare (Workers AI): ID de cuenta + token, guardados cifrados. */
function CloudflareEar({ has, onChange }: { has: boolean; onChange: (earsBy: string[]) => void }) {
  const [acc, setAcc] = useState('')
  const [tok, setTok] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const save = async (a: string, t: string) => {
    setBusy(true)
    setMsg(null)
    try {
      const r = await window.sion.setCloudflare(a, t)
      if (r.ok) {
        onChange(r.earsBy)
        setAcc('')
        setTok('')
        setMsg({ ok: true, text: a ? 'Clave comprobada y guardada. El oído usa Cloudflare primero.' : 'Clave de Cloudflare quitada.' })
      } else setMsg({ ok: false, text: r.error })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="vrow cf-ear">
      <div>
        <b>Oído de Cloudflare {has ? '(puesto)' : ''}</b>
        <p>
          Gratis, unos 200 minutos de voz al día. En cloudflare.com (cuenta gratis): «Workers AI» → «Use REST API» → «Create a Workers AI API Token» → «Copy API Token», y copie también el «Account ID».
        </p>
      </div>
      <div className="vact">
        <input className="cf-acc" placeholder="Account ID" value={acc} onChange={(e) => setAcc(e.target.value)} spellCheck={false} />
        <input className="cf-tok" type="password" placeholder="API Token" value={tok} onChange={(e) => setTok(e.target.value)} spellCheck={false} />
        <button disabled={busy || !acc.trim() || !tok.trim()} onClick={() => void save(acc, tok)}>
          {busy ? 'Comprobando…' : 'Guardar'}
        </button>
        {has && (
          <button disabled={busy} onClick={() => void save('', '')}>
            Quitar
          </button>
        )}
        {msg && <span className={msg.ok ? 'ok' : 'err'}>{msg.text}</span>}
      </div>
    </div>
  )
}
function Settings({ status, onStatus, voice, onVoice, orb, onOrb, wake, onWake, version }: { status: BrainStatus | null; onStatus: (s: BrainStatus) => void; voice: VoiceInfo | null; onVoice: (v: VoiceInfo) => void; orb: OrbSettings | null; onOrb: (o: OrbSettings) => void; wake: { enabled: boolean; model: boolean } | null; onWake: (w: { enabled: boolean; model: boolean }) => void; version: string }) {
  if (!status) return null
  return (
    <div className="settings page">
      <section className="p intro">
        <h2>Cerebros gratuitos</h2>
        <p>
          S.I.O.N. piensa con cerebros online gratuitos, en este orden: NVIDIA, Groq y Gemini. Las claves se comprueban antes de guardarse y se guardan <b>cifradas con la protección de Windows</b>: solo su usuario en este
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
          <span className="dim">Con una basta para empezar.</span>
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
            <b>En otro ordenador</b>: ponga allí la clave de Cloudflare y su contraseña de «Mis otros PCs» (más abajo) y las demás claves llegan solas. Puede usar las mismas claves en
            varios ordenadores (comparten la cuota del día).
          </li>
        </ul>
      </section>
      <TutorialsPanel />
      <AudioPanel />
      <VoicePanel voice={voice} onVoice={onVoice} />
      <PaidVoices />
      <InitiativePanel />
      <HumorPanel voice={voice} onVoice={onVoice} />
      <SkillsPanel />
      <RecipesPanel />
      <ObsPanel />
      <GmailPanel />
      <WhatsAppPanel />
      <BrowserPanel />
      <SharePanel />
      <UpdatePanel version={version} />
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
      <footer className="credits">
        <img src="./logo-godsfam.png" alt="" />
        <span>
          Parte de <b>GOD&apos;S FAM</b> · versión <span className="num">{version}</span>
        </span>
      </footer>
    </div>
  )
}

/** Estado de una conexión en la barra superior. */
function Chip({ state, label, sub, title }: { state: 'ok' | 'warn' | 'off'; label: string; sub: string; title?: string }) {
  return (
    <div className={`chip ${state}`} title={title}>
      <i />
      <div>
        <b>{label}</b>
        <span>{sub}</span>
      </div>
    </div>
  )
}

function App() {
  const [tab, setTab] = useState<Tab>('centro')
  const [version, setVersion] = useState('')
  const [userName, setUserName] = useState('')
  const [status, setStatus] = useState<BrainStatus | null>(null)
  const [mode, setMode] = useState<Mode>('idle')
  const [voice, setVoice] = useState<VoiceInfo | null>(null)
  const [orb, setOrb] = useState<OrbSettings | null>(null)
  ui.light = !!orb?.light
  document.documentElement.classList.toggle('light', ui.light)
  const [focused, setFocused] = useState(document.hasFocus())
  const [orbLabel, setOrbLabel] = useState('')
  const [wakeSt, setWakeSt] = useState<{ enabled: boolean; model: boolean } | null>(null)
  const [online, setOnline] = useState(navigator.onLine)
  const [tasks, setTasks] = useState<TaskState[]>([])
  const [apps, setApps] = useState<AppStatus[]>([])
  const [brain, setBrain] = useState<{ provider: ProviderId; ok: boolean } | null>(null)
  const [mem, setMem] = useMemory()
  const [errorAt, setErrorAt] = useState(0)
  const [, rerender] = useState(0)
  useEffect(() => {
    void window.sion.orbSettings().then(setOrb)
    void window.sion.wakeStatus().then(setWakeSt)
    void window.sion.tasks().then(setTasks)
    const off = window.sion.onTask((t) => setTasks((l) => [t, ...l.filter((x) => x.id !== t.id)].slice(0, 30)))
    const f = () => setFocused(true)
    const b = () => setFocused(false)
    const on = () => setOnline(true)
    const no = () => setOnline(false)
    window.addEventListener('focus', f)
    window.addEventListener('blur', b)
    window.addEventListener('online', on)
    window.addEventListener('offline', no)
    return () => {
      off()
      window.removeEventListener('focus', f)
      window.removeEventListener('blur', b)
      window.removeEventListener('online', on)
      window.removeEventListener('offline', no)
    }
  }, [])
  // programas: solo mientras se ven (centro de mando o Aplicaciones)
  useVisiblePoll(() => (tab === 'centro' || tab === 'apps' ? window.sion.appsStatus().then(setApps) : null), 15_000)
  useEffect(() => {
    if (tab === 'centro' || tab === 'apps') void window.sion.appsStatus().then(setApps)
  }, [tab])
  // el estado «Error» dura 6 s: se vuelve a pintar una vez cuando caduca
  useEffect(() => {
    if (!errorAt) return
    const t = setTimeout(() => rerender((n) => n + 1), 6100)
    return () => clearTimeout(t)
  }, [errorAt])

  // estado para la esfera flotante: al cambiar de modo y, mientras está activa, el volumen ~15 veces/s
  const modeRef = useRef(mode)
  modeRef.current = mode
  // Fase E: S.I.O.N. no toma la iniciativa mientras escucha, piensa o habla
  useEffect(() => window.sion.reportBusy(mode !== 'idle'), [mode])
  useEffect(() => {
    const label =mode === 'speaking' && said.text ? said.text : { idle: '', listening: 'Escuchando…', transcribing: 'Entendiendo…', thinking: 'Pensando…', speaking: 'Respondiendo…' }[mode]
    if (mode !== 'speaking') said.text = ''
    setOrbLabel(label)
    window.sion.overlay({ mode, text: label, level: 0 })
    if (!isActive(mode)) return
    const t = setInterval(() => window.sion.overlay({ mode: modeRef.current, text: label, level: Math.min(1, level.v) }), 66)
    return () => clearInterval(t)
  }, [mode])
  useEffect(() => {
    void window.sion.info().then((i) => {
      setVersion(i.version)
      setUserName(i.userName)
    })
    void window.sion.brainStatus().then(setStatus)
    void window.sion.voiceStatus().then(setVoice)
    // ajustes o claves que llegan de otro PC: se vuelven a leer (sin recargar: la conversación no se pierde)
    const reload = () => {
      void window.sion.info().then((i) => setUserName(i.userName))
      void window.sion.brainStatus().then(setStatus)
      void window.sion.voiceStatus().then(setVoice)
      void window.sion.orbSettings().then(setOrb)
    }
    const a = window.sion.onSettingsShared(reload)
    const b = window.sion.onShare(reload)
    return () => {
      a()
      b()
    }
  }, [])
  // el oído depende de la clave de Groq: se refresca al cambiar las claves
  useEffect(() => {
    if (status) void window.sion.voiceStatus().then(setVoice)
  }, [status?.providers.map((p) => p.hint).join()])

  const wakeOn = !!wakeSt?.enabled && !!wakeSt.model
  const chat = useChat({ status, voice, onVoice: setVoice, wakeOn, mode, setMode, onOpenSettings: () => setTab('ajustes'), onStatus: setStatus, onBrain: setBrain, onError: () => setErrorAt(Date.now()) })
  const live = tasks.find((t) => t.status === 'running' || t.status === 'waiting') ?? null
  const shown = live ?? tasks[0] ?? null
  const ci: CoreInput = { mode, task: live, online, errorAt, now: Date.now() }
  const core = coreState(ci)
  const activity = coreActivity(core, ci, wakeOn)
  const busy = mode === 'thinking' || mode === 'transcribing' || !!live

  // cerebro en la barra superior: «Conectado» solo tras una respuesta correcta; sin clave o con fallo, se dice
  const active = status?.providers.find((p) => p.id === status.active)
  const brainChip: { state: 'ok' | 'warn' | 'off'; sub: string } = !active
    ? { state: 'off', sub: 'Comprobando…' }
    : !active.hint
      ? { state: 'off', sub: 'Sin clave' }
      : !online
        ? { state: 'off', sub: 'Sin Internet' }
        : brain?.provider === active.id
          ? brain.ok
            ? { state: 'ok', sub: 'Conectado' }
            : { state: 'warn', sub: 'Falló la última vez' }
          : { state: 'ok', sub: 'Clave lista' }

  let page: ReactNode = null
  if (tab === 'apps') page = <AppsPage apps={apps} onRun={chat.run} busy={busy} onChanged={() => void window.sion.appsStatus().then(setApps)} />
  else if (tab === 'tareas') page = <TasksPage tasks={tasks} />
  else if (tab === 'historial') page = <HistoryPage />
  else if (tab === 'study')
    page = (
      <PendingPage
        icon="study"
        title="SION Study"
        what={['Elegir un programa y estudiarlo por fases', 'Ver qué funciones están documentadas, observadas, probadas y verificadas', 'Consultar las pruebas, errores y limitaciones', 'Reanudar un estudio a medias']}
        needs="Necesita una forma segura de explorar programas y guardar lo aprendido. Se hará en una fase posterior; hasta entonces no se simula ningún aprendizaje."
      />
    )
  else if (tab === 'habilidades')
    page = (
      <PendingPage
        icon="habilidades"
        title="Habilidades"
        what={['Ver las habilidades que S.I.O.N. tiene y cuáles ha aprendido', 'Crear procedimientos propios de varios pasos', 'Activar o desactivar cada una']}
        needs="Hoy sus habilidades son las órdenes del catálogo (programas, archivos, ver, Windows). Esta sección llegará con SION Study."
      />
    )
  else if (tab === 'memoria') page = <MemoryPage view={mem} onView={setMem} onRun={chat.run} busy={busy} />

  else if (tab === 'ajustes')
    page = <Settings status={status} onStatus={setStatus} voice={voice} onVoice={setVoice} orb={orb} onOrb={setOrb} wake={wakeSt} onWake={setWakeSt} version={version} />

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <img src="./logo-sion.png" alt="" />
          <div>
            <small>GOD&apos;S FAM</small>
            <b>S.I.O.N.</b>
            <span className="slogan">One family. One purpose. One worship.</span>
          </div>
        </div>
        <nav className="tabs" aria-label="Secciones">
          {NAV.map((n) => (
            <button
              key={n.id}
              type="button"
              className={tab === n.id ? 'on' : ''}
              aria-current={tab === n.id ? 'page' : undefined}
              title={n.soon ? n.label + ' (pendiente)' : n.label}
              onClick={() => {
                setTab(n.id)
                if (n.id === 'centro') void window.sion.voiceStatus().then(setVoice)
              }}
            >
              <Icon name={n.icon} size={17} />
              <span>{n.label}</span>
              {n.soon && <em>pronto</em>}
            </button>
          ))}
        </nav>
        <div className="status">
          <Chip state={brainChip.state} label={active?.name ?? 'Cerebro'} sub={brainChip.sub} title="Cerebro en uso (orden: NVIDIA, Groq, Gemini)" />
          <Chip state={online ? 'ok' : 'off'} label="Internet" sub={online ? 'Conectado' : 'Sin conexión'} />
          <Clock />
          <button type="button" className="profile" title={`${userName || 'Usuario'} · Ajustes`} aria-label="Perfil y ajustes" onClick={() => setTab('ajustes')}>
            {(userName || 'S').charAt(0).toUpperCase()}
          </button>
        </div>
      </header>
      {/* la conversación vive en App: la barra de abajo y Ctrl+Espacio funcionan en todas las secciones.
          Los paneles solo existen mientras se ven (no miden nada en otras secciones). */}
      {tab === 'centro' ? (
        <main className="centro">
          <div className="col-left">
            <HealthPanel apps={apps} onAdd={() => setTab('apps')} />
          </div>
          <Stage core={core} activity={activity} mode={mode} />
          <div className="col-right">
            <TaskPanel task={shown} />
            <QuickPanel quick={(mem?.shortcuts ?? []).filter((s) => s.button).map((s) => ({ label: s.phrase.charAt(0).toUpperCase() + s.phrase.slice(1), text: s.phrase }))} busy={busy} onRun={chat.run} onEdit={() => setTab('memoria')} />
          </div>
          <div className="row-bottom">
            {chat.history}
            <ActivityPanel tick={tasks.length + (shown?.endedAt ?? 0)} />
          </div>
        </main>
      ) : (
        <main className="pagewrap">{page}</main>
      )}
      {chat.bar}
      <span className="by">
        by <b>Feray Asanov</b> · <span className="ver">versión {version}</span>
      </span>
      {/* con la ventana delante, la esfera sale aquí; si no, la saca la ventana flotante encima de todo */}
      {orb?.show && focused && <Overlay mode={mode} text={orb.showText ? orbLabel : ''} bare={orb.noLabel} light={orb.light} textSize={orb.textSize} tint={orb.tint} size={orb.size} level={levelNow} noOrb={tab === 'centro'} />}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
