import { useEffect, useState } from 'react'
import type { ShareState } from '../../main/shareSync'
import type { SyncState } from '../../main/memorySync'

const hour = (at: number) => new Date(at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
const line = (s: SyncState, ok: string) => (s.kind === 'ok' ? { ok: true, text: `${ok} · al día a las ${hour(s.at)}` } : { ok: false, text: s.why })

/** Ajustes → «Mis otros PCs»: la misma configuración en todos sus ordenadores (Cloudflare + una contraseña suya). */
export function SharePanel() {
  const [st, setSt] = useState<ShareState | null>(null)
  const [pass, setPass] = useState('')
  const [pass2, setPass2] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => {
    void window.sion.share().then(setSt)
    return window.sion.onShare(setSt)
  }, [])
  const save = async (p: string) => {
    setBusy(true)
    setMsg(null)
    try {
      const r = await window.sion.shareSetPass(p)
      if (!r.ok) return setMsg({ ok: false, text: r.error })
      setSt(r.state)
      setPass('')
      setPass2('')
      setMsg({ ok: true, text: !p ? 'Contraseña quitada: las claves ya no se comparten desde este PC.' : r.first ? 'Contraseña guardada. Use la MISMA en sus otros PCs.' : 'Contraseña correcta: claves traídas de su otro PC.' })
    } finally {
      setBusy(false)
    }
  }
  const sync = async () => {
    setBusy(true)
    try {
      setSt(await window.sion.shareSync())
    } finally {
      setBusy(false)
    }
  }
  const prefs = st ? line(st.prefs, 'Ajustes compartidos') : null
  const keys = st ? line(st.keys, 'Claves compartidas, cifradas') : null
  const first = !st?.hasPass
  return (
    <section className="p voicep sharep">
      <header className="ph">
        <h2>Mis otros PCs</h2>
        <button disabled={busy} onClick={() => void sync()}>
          {busy ? 'Comprobando…' : 'Comprobar ahora'}
        </button>
      </header>
      <div className="vrow">
        <div>
          <b>La misma configuración en todos sus ordenadores</b>
          <p>
            Con la clave de Cloudflare (en «Oído de Cloudflare») S.I.O.N. comparte sus ajustes: voz, tono y velocidad, navegador, cerebros, humor, esfera, OBS, programas y permisos. No se comparten el micrófono y el altavoz, «Oye Sion» ni los contactos de WhatsApp, porque son de cada PC.
          </p>
        </div>
        <div className="vact">{prefs && <span className={prefs.ok ? 'ok' : 'dim'}>{prefs.text}</span>}</div>
      </div>
      <div className="vrow">
        <div>
          <b>Claves y voces {st?.hasPass ? '(contraseña puesta)' : ''}</b>
          <p>
            Para que también viajen las claves (cerebros, voces, oído de Groq, Gmail, OBS), elija una contraseña y póngala igual en cada PC. Las claves suben <b>cifradas con esa contraseña</b>: ni Cloudflare puede leerlas.
            Si la olvida, no se pierde nada de este PC: se pone otra y listo.
          </p>
          {keys && st?.hasPass && <p className={keys.ok ? 'ok' : 'err'}>{keys.text}</p>}
        </div>
        <div className="vact">
          <input className="share-pass" type="password" placeholder={first ? 'Contraseña nueva (mín. 8)' : 'Cambiar contraseña'} value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" />
          <input className="share-pass2" type="password" placeholder="Repítala" value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" />
          <button disabled={busy || pass.length < 8 || pass !== pass2} onClick={() => void save(pass)}>
            Guardar
          </button>
          {st?.hasPass && (
            <button disabled={busy} onClick={() => void save('')}>
              Quitar
            </button>
          )}
          {pass && pass2 && pass !== pass2 && <span className="err">No coinciden.</span>}
          {msg && <span className={msg.ok ? 'ok' : 'err'}>{msg.text}</span>}
        </div>
      </div>
    </section>
  )
}
