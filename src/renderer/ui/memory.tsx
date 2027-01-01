import { useEffect, useState } from 'react'
import type { MemoryView } from '../../preload/index'
import { KIND_NAMES } from '../../shared/memory'

type Shortcut = MemoryView['shortcuts'][number]

/** Estado de la memoria compartida, dicho claro (nunca «sincronizado» si no lo está). */
export function syncText(v: MemoryView | null): { ok: boolean; text: string } {
  if (!v) return { ok: false, text: 'Cargando…' }
  const s = v.state
  if (s.kind === 'ok') return { ok: true, text: `Compartida con su cuenta de Cloudflare · al día a las ${new Date(s.at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}` }
  if (s.kind === 'error') return { ok: false, text: s.why }
  return { ok: false, text: s.why }
}

/** Memoria (Fase 2): lo que S.I.O.N. sabe de usted y sus atajos de voz, compartidos entre sus PCs. */
export function MemoryPage({ view, onView, onRun, busy }: { view: MemoryView | null; onView: (v: MemoryView) => void; onRun: (text: string) => void; busy: boolean }) {
  const [fact, setFact] = useState('')
  const [edit, setEdit] = useState<{ oldId?: string; phrase: string; steps: string; also: string; button: boolean } | null>(null)
  const [syncing, setSyncing] = useState(false)
  const st = syncText(view)
  const steps = (edit?.steps ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
  const canSave = !!edit && edit.phrase.trim().length >= 2 && steps.length > 0 && steps.length <= 12
  const open = (s?: Shortcut) => setEdit(s ? { oldId: s.id, phrase: s.phrase, steps: s.steps.join('\n'), also: (s.also ?? []).join('\n'), button: !!s.button } : { phrase: '', steps: '', also: '', button: true })
  return (
    <div className="page mem">
      <section className="p intro">
        <h2>Memoria</h2>
        <p>
          Lo que S.I.O.N. sabe de usted y sus atajos de voz. Recuerda lo que usted le pide («Sion, acuérdate de que mi canción favorita es…», «olvida lo de…») y, al acabar
          cada conversación, lo importante que salió en ella (lo marca como «lo dedujo de una conversación»; puede olvidarlo aquí). Si corrige un dato, el viejo se sustituye. También:
          «cuando diga “prepara el culto”, pon una instrumental, abre GOD&apos;S FAM…». Es la misma en este PC y en el de la iglesia.
        </p>
        <div className={`memsync ${st.ok ? 'ok' : 'warn'}`}>
          <span>{st.text}</span>
          <button
            type="button"
            className="quiet mem-sync"
            disabled={syncing}
            onClick={() => {
              setSyncing(true)
              void window.sion
                .memorySync()
                .then(onView)
                .finally(() => setSyncing(false))
            }}
          >
            {syncing ? 'Comprobando…' : 'Comprobar ahora'}
          </button>
        </div>
      </section>

      <section className="p memfacts">
        <header className="ph">
          <h2>Lo que sabe de usted</h2>
          <span className="dimc num">{view?.facts.length ?? 0}</span>
        </header>
        {!view?.facts.length && <p className="empty">Todavía no le ha pedido que recuerde nada.</p>}
        <ul className="memlist">
          {view?.facts.map((f) => (
            <li key={f.id}>
              <span>
                {f.text}
                {(f.kind || f.src === 'conversacion' || f.src === 'correccion') && (
                  <small className="dimc memkind">
                    {' '}
                    {[f.kind ? KIND_NAMES[f.kind] : '', f.src === 'conversacion' ? 'lo dedujo de una conversación' : f.src === 'correccion' ? 'corregido' : '', new Date(f.at).toLocaleDateString('es-ES')].filter(Boolean).join(' · ')}
                  </small>
                )}
              </span>
              <button type="button" className="quiet" aria-label={`Olvidar «${f.text}»`} onClick={() => void window.sion.memoryRemoveFact(f.id).then(onView)}>
                Olvidar
              </button>
            </li>
          ))}
        </ul>
        <form
          className="memadd"
          onSubmit={(e) => {
            e.preventDefault()
            if (!fact.trim()) return
            void window.sion.memoryAddFact(fact.trim()).then((v) => {
              onView(v)
              setFact('')
            })
          }}
        >
          <input className="mem-fact" maxLength={300} value={fact} placeholder="Por ejemplo: su canción favorita es Tu Hijo Soy" onChange={(e) => setFact(e.target.value)} />
          <button type="submit" disabled={!fact.trim()}>
            Apuntar
          </button>
        </form>
      </section>

      <section className="p memshort">
        <header className="ph">
          <h2>Atajos de voz</h2>
          <button type="button" className="link mem-new" onClick={() => open()}>
            Nuevo atajo
          </button>
        </header>
        {!view?.shortcuts.length && <p className="empty">Aún no hay atajos.</p>}
        <div className="scs">
          {view?.shortcuts.map((s) => (
            <div key={s.id} className="sc">
              <div className="sch">
                <b>«{s.phrase}»</b>
                {s.button && <span className="dimc">· botón en Acciones rápidas</span>}
              </div>
              {!!s.also?.length && <div className="dimc scalso">También: {s.also.map((a) => '«' + a + '»').join(', ')}</div>}
              <ol>
                {s.steps.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ol>
              <div className="actions">
                <button type="button" disabled={busy} onClick={() => onRun(s.phrase)}>
                  Hacerlo ahora
                </button>
                <button type="button" className="quiet" onClick={() => open(s)}>
                  Cambiar
                </button>
                <button type="button" className="quiet" onClick={() => void window.sion.memoryRemoveShortcut(s.id).then(onView)}>
                  Quitar
                </button>
              </div>
            </div>
          ))}
        </div>
        {edit && (
          <div className="scedit">
            <label>
              Lo que dirá usted
              <input className="sc-phrase" maxLength={60} value={edit.phrase} placeholder="prepara el culto" onChange={(e) => setEdit({ ...edit, phrase: e.target.value })} />
            </label>
            <label>
              Lo que hará S.I.O.N., un paso por línea
              <textarea
                className="sc-steps"
                rows={5}
                value={edit.steps}
                placeholder={'pon una instrumental de adoración en YouTube\nabre GOD\'S FAM\npon el logo en GOD\'S FAM\nabre OBS'}
                onChange={(e) => setEdit({ ...edit, steps: e.target.value })}
              />
            </label>
            <label>
              Otras formas de decirlo, una por línea (pueden ser raras: «abracadabra», «modo domingo»)
              <textarea className="sc-also" rows={2} value={edit.also} placeholder={'modo domingo\nque empiece la fiesta'} onChange={(e) => setEdit({ ...edit, also: e.target.value })} />
            </label>
            <label className="chk">
              <input type="checkbox" checked={edit.button} onChange={(e) => setEdit({ ...edit, button: e.target.checked })} /> Poner también un botón en «Acciones rápidas»
            </label>
            <div className="actions">
              <button
                type="button"
                className="sc-save"
                disabled={!canSave}
                onClick={() =>
                  void window.sion.memorySaveShortcut({ phrase: edit.phrase.trim(), steps, also: edit.also.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 10), button: edit.button, oldId: edit.oldId }).then((v) => {
                    onView(v)
                    setEdit(null)
                  })
                }
              >
                Guardar atajo
              </button>
              <button type="button" className="quiet" onClick={() => setEdit(null)}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

/** la memoria al día en cualquier parte de la ventana (también cuando cambia por voz o desde el otro PC) */
export function useMemory(): [MemoryView | null, (v: MemoryView) => void] {
  const [view, setView] = useState<MemoryView | null>(null)
  useEffect(() => {
    void window.sion.memory().then(setView)
    return window.sion.onMemory(setView)
  }, [])
  return [view, setView]
}
