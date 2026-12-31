/** Página de la esfera flotante (ventana transparente encima de todo, ver src/main/floatHost.ts). */
import { useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import type { OverlayState } from '../shared/overlay'
import { Overlay } from './overlay'

declare global {
  interface Window {
    sionFloat: { onState: (cb: (s: OverlayState) => void) => void }
  }
}

let state: OverlayState = { mode: 'idle', text: '', level: 0, show: true, tint: 1, size: 280, showText: true, noLabel: false, light: false, textSize: 15 }
let lvl = 0
const subs = new Set<() => void>()
window.sionFloat.onState((s) => {
  lvl = s.level
  const changed = s.mode !== state.mode || s.text !== state.text || s.tint !== state.tint || s.size !== state.size || s.showText !== state.showText || s.noLabel !== state.noLabel || s.light !== state.light || s.textSize !== state.textSize
  state = s
  if (changed) subs.forEach((f) => f())
})
const level = () => lvl

function Float() {
  const s = useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => state
  )
  return <Overlay mode={s.mode} text={s.showText ? s.text : ''} bare={!!s.noLabel} light={!!s.light} textSize={s.textSize} tint={s.tint} size={s.size} level={level} />
}

createRoot(document.getElementById('root')!).render(<Float />)
