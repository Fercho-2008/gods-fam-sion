/**
 * Esfera emergente + tinte (misma idea y aspecto que el SION de GOD'S FAM: SionOrb + SionAura).
 * Solo opacidad y transform (lo mueve la tarjeta gráfica); la esfera solo se dibuja mientras se ve.
 */
import { useEffect, useRef, useState } from 'react'
import { MODE_LABEL, isActive, isWake, type Mode } from '../shared/overlay'
import { easeGold, mixColors, OrbAnim, orbFps, ORB_W, RED } from './orb'
import './overlay.css'

const EASE = 'cubic-bezier(0.3, 0.1, 0.2, 1)'
const MOVES: Record<string, Keyframe[]> = {
  t: [{ transform: 'translateX(-100%)' }, { transform: 'translateX(250%)' }],
  r: [{ transform: 'translateY(-100%)' }, { transform: 'translateY(250%)' }],
  b: [{ transform: 'translateX(250%) scaleX(-1)' }, { transform: 'translateX(-100%) scaleX(-1)' }],
  l: [{ transform: 'translateY(250%) scaleY(-1)' }, { transform: 'translateY(-100%) scaleY(-1)' }]
}
const rgb = (c: number[]) => `${c[0]}, ${c[1]}, ${c[2]}`

function Aura({ mode, tint, flash }: { mode: Mode; tint: number; flash: number }) {
  const box = useRef<HTMLDivElement>(null)
  const tintEl = useRef<HTMLElement>(null)
  const edges = useRef<Record<string, HTMLElement | null>>({})
  useEffect(() => {
    if (!flash) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    box.current?.animate([{ opacity: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration: 2600, easing: 'ease-out' })
    tintEl.current?.animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], { duration: 2600, easing: 'ease-out' })
    if (!reduced) for (const [k, el] of Object.entries(edges.current)) el?.animate(MOVES[k], { duration: 1500, easing: EASE })
  }, [flash])
  const style = { '--au-a': rgb(RED.main), '--au-b': rgb(RED.second), '--au-k': String(tint) } as React.CSSProperties
  return (
    <>
      <div className={'sion-aura-hold' + (mode === 'listening' ? ' on' : '')} style={style} aria-hidden="true" />
      <div ref={box} className="sion-aura" style={style} aria-hidden="true">
        <i ref={tintEl} className="sion-aura-tint" />
        {(['t', 'r', 'b', 'l'] as const).map((k) => (
          <i key={k} className={'sion-aura-edge e-' + k}>
            <b ref={(el) => void (edges.current[k] = el)} />
          </i>
        ))}
      </div>
    </>
  )
}

function PopOrb({ mode, text, size, textSize, level, bare, light }: { mode: Mode; text: string; size: number; textSize: number; level: () => number; bare?: boolean; light?: boolean }) {
  const show = isActive(mode)
  const [mounted, setMounted] = useState(show)
  const ref = useRef<HTMLCanvasElement>(null)
  const modeRef = useRef(mode)
  modeRef.current = mode
  useEffect(() => {
    if (show) setMounted(true)
    else {
      const t = setTimeout(() => setMounted(false), 380)
      return () => clearTimeout(t)
    }
  }, [show])
  useEffect(() => {
    if (!mounted) return
    const cv = ref.current!
    const x = cv.getContext('2d')!
    const px = Math.round(size * Math.min(2, window.devicePixelRatio || 1))
    cv.width = cv.height = px
    const k = px / ORB_W
    const anim = new OrbAnim()
    // la esfera se dibuja aparte y luego se copia con la letra encima
    const off = document.createElement('canvas')
    off.width = off.height = ORB_W
    const ox = off.getContext('2d')!
    const fps = orbFps(!!light)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0, last = 0, smooth = 0, lastScale = 1, gold = 0
    const frame = (ms: number) => {
      raf = requestAnimationFrame(frame)
      if (last && ms - last < 1000 / fps - 2) return
      const dt = last ? Math.min(0.1, (ms - last) / 1000) : 1 / 30
      last = ms
      const m = modeRef.current
      const target = m === 'listening' || m === 'speaking' ? Math.min(1, level() * 1.6) : m === 'thinking' || m === 'transcribing' ? 0.25 : 0.08
      smooth += (target - smooth) * (1 - Math.pow(target > smooth ? 0.4 : 0.82, dt * 30))
      gold = easeGold(gold, m === 'thinking' || m === 'transcribing' ? 1 : 0, dt)
      const col = mixColors(gold)
      anim.draw(ox, reduced ? dt * 0.25 : dt, reduced ? smooth * 0.4 : smooth, col)
      const scale = reduced ? 1 : 1 + Math.min(1, smooth) * 0.22
      if (Math.abs(scale - lastScale) > 0.004) {
        lastScale = scale
        cv.style.transform = `scale(${scale.toFixed(3)})`
      }
      x.setTransform(1, 0, 0, 1, 0, 0)
      x.clearRect(0, 0, px, px)
      x.setTransform(k, 0, 0, k, 0, 0)
      // entre pestañas, solo la esfera (sin la base ni los anillos de abajo: petición del usuario)
      const cy = ORB_W / 2
      x.globalAlpha = 0.92; x.drawImage(off, 0, 0); x.globalAlpha = 1
      // «S.I.O.N.» con la misma letra que en el centro (Sora fina, plateada y ensanchada)
      x.save(); x.translate(ORB_W / 2, cy); x.scale(1.32, 1)
      x.font = '300 46px Sora, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'
      const tg = x.createLinearGradient(0, -24, 0, 24)
      tg.addColorStop(0, '#ffffff'); tg.addColorStop(0.5, '#d9d9de'); tg.addColorStop(0.55, '#9a9aa3'); tg.addColorStop(1, '#f2f2f5')
      // contorno y sombra oscuros debajo: sobre fondos claros las letras plateadas no se leían (petición del usuario, 1-1-2027)
      x.lineJoin = 'round'; x.lineWidth = 6; x.strokeStyle = 'rgba(0,0,0,0.78)'
      x.shadowColor = 'rgba(0,0,0,0.9)'; x.shadowBlur = 12; x.shadowOffsetY = 2
      x.strokeText('S.I.O.N.', 0, 0)
      x.shadowOffsetY = 0
      x.shadowColor = `rgba(${col.main.join(',')},0.7)`; x.shadowBlur = 14
      x.fillStyle = tg; x.fillText('S.I.O.N.', 0, 0)
      x.restore()
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [mounted, size, level, light])
  const label = bare ? '' : text || MODE_LABEL[mode]
  return (
    <div className={'sion-orb pos-bc' + (show ? ' in' : mounted ? ' out' : ' asleep')} style={{ width: size }} aria-hidden={!mounted}>
      <canvas ref={ref} style={{ width: size, height: size }} />
      {mounted && label && <div className="sion-orb-text" style={{ fontSize: textSize }}>{label}</div>}
    </div>
  )
}

/** Capa completa: tinte + bordes + esfera. `flash` cambia al despertar para repetir el destello. */
export function Overlay({ mode, text, tint, size, textSize = 15, level, noOrb, bare, light }: { mode: Mode; text: string; tint: number; size: number; textSize?: number; level: () => number; /** solo tinte (la esfera ya se ve en el programa) */ noOrb?: boolean; /** sin letra junto a la esfera */ bare?: boolean; /** modo ligero */ light?: boolean }) {
  const [flash, setFlash] = useState(0)
  const prev = useRef<Mode>('idle')
  useEffect(() => {
    if (isWake(prev.current, mode)) setFlash((f) => f + 1)
    prev.current = mode
  }, [mode])
  return (
    <>
      <Aura mode={mode} tint={tint} flash={flash} />
      {!noOrb && <PopOrb mode={mode} text={text} size={size} textSize={textSize} level={level} bare={bare} light={light} />}
    </>
  )
}
