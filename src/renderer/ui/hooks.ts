import { useEffect, useRef, useState } from 'react'

/**
 * Llama a `fn` al montar y cada `ms` mientras la ventana se ve. Si la ventana está oculta o minimizada no pregunta
 * nada (ahorro: tope del 10 %), y al volver a verse pregunta enseguida.
 */
export function useVisiblePoll(fn: () => unknown, ms: number) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    let t: ReturnType<typeof setInterval> | null = null
    const go = () => void ref.current()
    const sync = () => {
      if (t) clearInterval(t)
      t = null
      if (document.visibilityState === 'visible') {
        go()
        t = setInterval(go, ms)
      }
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      if (t) clearInterval(t)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [ms])
}

/** Segundos desde `from`, actualizado cada segundo solo mientras `live` (una tarea en curso). */
export function useElapsed(from: number, to: number | undefined, live: boolean) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!live) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [live])
  return Math.max(0, Math.round(((to ?? (live ? now : Date.now())) - from) / 1000))
}

export const hms = (s: number) => [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':')
