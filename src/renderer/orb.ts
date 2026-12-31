/**
 * Esfera de S.I.O.N.: misma esfera que el SION de GOD'S FAM (orb3d.ts, «Reactor + Holograma») + base holográfica.
 * Ligera: canvas 2D, máx. 30 fotogramas/s y se para cuando la ventana no se ve (tope del 10 %).
 */
type V3 = [number, number, number]
type RGB = [number, number, number]
export interface OrbColors { main: RGB; second: RGB; core: RGB }
export const RED: OrbColors = { main: [255, 45, 35], second: [255, 190, 70], core: [255, 245, 225] }

export const ORB_W = 600
const C = ORB_W / 2
const F = 700
const TAU = Math.PI * 2

function rot(p: V3, yaw: number, pitch: number, roll = 0): V3 {
  let [x, y, z] = p
  let c = Math.cos(yaw), s = Math.sin(yaw)
  ;[x, z] = [x * c + z * s, -x * s + z * c]
  c = Math.cos(pitch); s = Math.sin(pitch)
  ;[y, z] = [y * c - z * s, y * s + z * c]
  if (roll) { c = Math.cos(roll); s = Math.sin(roll); [x, y] = [x * c - y * s, x * s + y * c] }
  return [x, y, z]
}
function proj(p: V3): [number, number, number, number] {
  const k = F / (F + p[2])
  return [C + p[0] * k, C + p[1] * k, k, p[2]]
}
const rgb = (c: RGB, o: number) => `rgba(${c[0]},${c[1]},${c[2]},${o})`

const FIB = Array.from({ length: 460 }, (_, i) => {
  const y = 1 - ((i + 0.5) / 460) * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996
  return [Math.cos(a) * r, y, Math.sin(a) * r, Math.random()] as [number, number, number, number]
})
const ICO = (() => {
  const p = (1 + Math.sqrt(5)) / 2
  const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l] }
  const v: V3[] = ([[-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0], [0, -1, p], [0, 1, p], [0, -1, -p], [0, 1, -p], [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1]] as V3[]).map(norm)
  const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
  const cache = new Map<string, number>()
  const mid = (a: number, b: number) => {
    const k = a < b ? `${a}_${b}` : `${b}_${a}`
    if (!cache.has(k)) { v.push(norm([(v[a][0] + v[b][0]) / 2, (v[a][1] + v[b][1]) / 2, (v[a][2] + v[b][2]) / 2])); cache.set(k, v.length - 1) }
    return cache.get(k)!
  }
  const edges = new Set<string>()
  for (const [a, b, c] of f) {
    const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a)
    for (const [x, y, z] of [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]) for (const [i, j] of [[x, y], [y, z], [z, x]]) edges.add(i < j ? `${i}_${j}` : `${j}_${i}`)
  }
  return { v: v.map((q) => [...q, Math.random()] as [number, number, number, number]), e: [...edges].map((s) => s.split('_').map(Number) as [number, number]) }
})()

export class OrbAnim {
  yaw = 0; inner = 0; o1 = 0; o2 = 0; scan = 0; t = 0; slow = 0; cooldown = 0
  waves: { r: number; a: number }[] = []
  draw(x: CanvasRenderingContext2D, dt: number, lvl: number, col: OrbColors) {
    const { main, second, core } = col
    this.t += dt
    const boost = 1 + lvl * 2.2
    this.yaw += dt * 0.35 * boost; this.inner -= dt * 0.5 * boost; this.o1 += dt * 0.8 * boost; this.o2 -= dt * 0.55 * boost; this.scan += dt * 1.3 * (1 + lvl)
    const t = this.t
    this.cooldown -= dt
    if (lvl - this.slow > 0.16 && this.cooldown <= 0) { this.waves.push({ r: 175, a: Math.min(1, 0.5 + lvl) }); this.cooldown = 0.22 }
    this.slow += (lvl - this.slow) * Math.min(1, dt * 4)
    x.clearRect(0, 0, ORB_W, ORB_W)
    const hg = x.createRadialGradient(C, C, 50, C, C, 296)
    hg.addColorStop(0, rgb(main, 0.16 + lvl * 0.3)); hg.addColorStop(0.55, rgb(main, 0.05 + lvl * 0.08)); hg.addColorStop(1, rgb(main, 0))
    x.fillStyle = hg; x.fillRect(0, 0, ORB_W, ORB_W)
    x.globalCompositeOperation = 'lighter'
    const Ri = 104 * (1 + lvl * 0.38)
    for (const [px, py, pz, n] of FIB) {
      const R = Ri + Math.sin(t * 3 + n * 12) * 5 * (1 + lvl * 6), p = proj(rot([px * R, py * R, pz * R], this.inner, 0.4)), d = (Ri - p[3]) / (2 * Ri)
      x.fillStyle = rgb(n > 0.85 ? second : main, 0.1 + d * (0.7 + lvl * 0.3))
      const s = (1 + d * 2.8) * p[2] * (1 + lvl * 0.5)
      x.fillRect(p[0] - s / 2, p[1] - s / 2, s, s)
    }
    const cr = 30 + lvl * 44, cg = x.createRadialGradient(C, C, 0, C, C, cr * 2.2)
    cg.addColorStop(0, rgb(core, 1)); cg.addColorStop(0.25, rgb(second, 0.9)); cg.addColorStop(0.6, rgb(main, 0.35 + lvl * 0.3)); cg.addColorStop(1, rgb(main, 0))
    x.fillStyle = cg; x.beginPath(); x.arc(C, C, cr * 2.2, 0, TAU); x.fill()
    const pitch = 0.3 + Math.sin(t * 0.3) * 0.12, scanY = Math.sin(this.scan) * 175, Rm = 166 * (1 + lvl * 0.1)
    const P = ICO.v.map(([a, b, c, n]) => { const R = Rm * (1 + Math.sin(t * 6 + n * 20) * (0.02 + lvl * 0.26) * (0.4 + n)); return proj(rot([a * R, b * R, c * R], this.yaw, pitch)) })
    for (const [i, j] of ICO.e) {
      const p = P[i], q = P[j], d = (Rm - (p[3] + q[3]) / 2) / (2 * Rm), near = Math.max(0, 1 - Math.abs((p[1] + q[1]) / 2 - C - scanY) / 40)
      x.strokeStyle = rgb(near > 0.1 ? second : main, 0.05 + d * (0.45 + lvl * 0.35) + near * 0.5)
      x.lineWidth = (0.5 + d * 1.3 + lvl * 0.8) * p[2]
      x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]); x.stroke()
    }
    for (const p of P) { if (p[3] > 0) continue; const s = (2.4 + lvl * 2.5) * p[2]; x.fillStyle = rgb(core, 0.85); x.fillRect(p[0] - s / 2, p[1] - s / 2, s, s) }
    const g = x.createLinearGradient(0, C + scanY - 30, 0, C + scanY + 30)
    g.addColorStop(0, rgb(second, 0)); g.addColorStop(0.5, rgb(second, 0.09)); g.addColorStop(1, rgb(second, 0))
    x.fillStyle = g; x.beginPath(); x.arc(C, C, Rm + 6, 0, TAU); x.fill()
    const r1 = this.ring(x, 222 * (1 + lvl * 0.08), this.o1, 1.15, 0.35, 2.4 + lvl * 2, main, null, 1)
    const r2 = this.ring(x, 252 * (1 + lvl * 0.06), this.o2, 1.42, -0.6, 1.5 + lvl, second, [6, 4], 0.8)
    for (const [r, ph, c] of [[r1, this.o1 * 1.6, core], [r2, -this.o2 * 1.6, second]] as const) {
      const k = ((Math.floor((ph / TAU) * 96) % 96) + 96) % 96, p = r[k], front = p[3] < 0, s = (front ? 7 : 4) * p[2] * (1 + lvl * 0.6)
      const gg = x.createRadialGradient(p[0], p[1], 0, p[0], p[1], s * 3)
      gg.addColorStop(0, rgb(c, front ? 1 : 0.4)); gg.addColorStop(1, rgb(c, 0))
      x.fillStyle = gg; x.beginPath(); x.arc(p[0], p[1], s * 3, 0, TAU); x.fill()
    }
    for (const w of this.waves) { w.r += dt * 260; w.a -= dt * 1.6; if (w.a <= 0) continue; x.strokeStyle = rgb(second, w.a * 0.7); x.lineWidth = 2.5; x.beginPath(); x.arc(C, C, w.r, 0, TAU); x.stroke() }
    this.waves = this.waves.filter((w) => w.a > 0 && w.r < 300)
    x.globalCompositeOperation = 'source-over'
  }
  ring(x: CanvasRenderingContext2D, R: number, yaw: number, pitch: number, roll: number, width: number, color: RGB, dash: [number, number] | null, alpha: number) {
    const N = 96, pts: [number, number, number, number][] = []
    for (let i = 0; i <= N; i++) { const a = (i / N) * TAU; pts.push(proj(rot([Math.cos(a) * R, 0, Math.sin(a) * R], yaw, pitch, roll))) }
    // trazos agrupados de 4 en 4 segmentos (mismo aspecto, una cuarta parte de órdenes de dibujo: tope del 10 %)
    const G = 4
    for (let i = 0; i < N; i += G) {
      const p = pts[i], m = pts[Math.min(N, i + G / 2)], front = m[3] < 0
      x.strokeStyle = rgb(color, (front ? 0.95 : 0.22) * alpha)
      x.lineWidth = width * m[2] * (front ? 1 : 0.7)
      x.beginPath()
      x.moveTo(p[0], p[1])
      for (let j = i; j < Math.min(N, i + G); j++) {
        const q = pts[j + 1]
        if (dash && j % dash[0] >= dash[1]) x.moveTo(q[0], q[1])
        else x.lineTo(q[0], q[1])
      }
      x.stroke()
    }
    return pts
  }
}

/** Arranca la esfera en un canvas. `level()` da el volumen 0–1 (voz de S.I.O.N. o del usuario). Devuelve la función para pararla. */
/** Mientras piensa, la esfera pasa a dorado (como en GOD'S FAM: color de «procesando» [255,196,40]). */
export const GOLD: OrbColors = { main: [255, 196, 40], second: [255, 232, 150], core: [255, 250, 232] }
const mixC = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t].map(Math.round) as RGB
export const mixColors = (t: number): OrbColors => (t <= 0 ? RED : t >= 1 ? GOLD : { main: mixC(RED.main, GOLD.main, t), second: mixC(RED.second, GOLD.second, t), core: mixC(RED.core, GOLD.core, t) })
/** Acerca suavemente `cur` a `target` (0 rojo … 1 dorado) en ~0,4 s. */
export const easeGold = (cur: number, target: number, dt: number) => cur + (target - cur) * Math.min(1, dt * 6)

/**
 * Fotogramas por segundo: 30 cuando hay voz o cambia de color; 20 en reposo (se nota poco y gasta un tercio menos);
 * `economy()` (tope del 10 % superado) baja a 10.
 */
export function orbFps(active: boolean, economy: boolean): number {
  if (economy) return 10
  // en reposo, 15: la esfera va despacio (no debe parecer que trabaja) y gasta menos
  return active ? 24 : 15
}

export interface OrbOptions {
  /** hay voz, piensa o escucha: animación a 30 fps */
  active?: () => boolean
  /** tope del 10 % superado: 10 fps */
  economy?: () => boolean
  /** sin conexión: esfera apagada a medias */
  dim?: () => boolean
}

export function startOrb(stage: HTMLCanvasElement, level: () => number, gold: () => boolean = () => false, opt: OrbOptions = {}): () => void {
  let g = 0
  const sx = stage.getContext('2d')!
  const off = document.createElement('canvas')
  off.width = off.height = ORB_W
  const ox = off.getContext('2d')!
  const anim = new OrbAnim()
  let last = 0, smooth = 0, raf = 0
  const frame = (ms: number) => {
    raf = requestAnimationFrame(frame)
    const goal = gold() ? 1 : 0
    const active = (opt.active?.() ?? false) || Math.abs(goal - g) > 0.01 || anim.waves.length > 0
    const fps = orbFps(active, opt.economy?.() ?? false)
    if (last && ms - last < 1000 / fps - 2) return
    const dt = last ? Math.min(0.1, (ms - last) / 1000) : 1 / 30
    last = ms
    const target = level()
    smooth += (target - smooth) * (1 - Math.pow(target > smooth ? 0.4 : 0.82, dt * 30))
    g = easeGold(g, goal, dt)
    const col = mixColors(g)
    // en reposo gira a la mitad de velocidad: viva, pero sin aparentar actividad
    anim.draw(ox, active ? dt : dt * 0.5, smooth, col)
    const dim = opt.dim?.() ?? false
    // cambiar width/height vuelve a crear la memoria del lienzo: solo si cambia el tamaño
    const W = stage.clientWidth, H = stage.clientHeight
    if (stage.width !== W || stage.height !== H) {
      stage.width = W
      stage.height = H
    } else sx.clearRect(0, 0, W, H)
    const size = Math.min(W, H * 1.02), cx = W / 2, cy = H * 0.44, by = cy + size * 0.4
    sx.globalAlpha = dim ? 0.4 : 1
    sx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 5; i++) { sx.strokeStyle = rgb(i % 2 ? col.second : col.main, 0.5 - i * 0.08); sx.lineWidth = i ? 1 : 2; sx.beginPath(); sx.ellipse(cx, by, size * (0.2 + i * 0.09), size * (0.035 + i * 0.016), 0, 0, TAU); sx.stroke() }
    const beam = sx.createLinearGradient(0, by, 0, cy)
    beam.addColorStop(0, rgb(col.main, 0.28)); beam.addColorStop(1, rgb(col.main, 0))
    sx.fillStyle = beam; sx.beginPath(); sx.moveTo(cx - size * 0.2, by); sx.lineTo(cx + size * 0.2, by); sx.lineTo(cx + size * 0.08, cy); sx.lineTo(cx - size * 0.08, cy); sx.fill()
    sx.globalCompositeOperation = 'source-over'
    sx.drawImage(off, cx - size * 0.5, cy - size * 0.5, size, size)
    sx.globalAlpha = 1
  }
  raf = requestAnimationFrame(frame)
  return () => cancelAnimationFrame(raf)
}
