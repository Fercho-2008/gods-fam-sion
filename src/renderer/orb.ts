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
    hg.addColorStop(0, rgb(main, 0.11 + lvl * 0.3)); hg.addColorStop(0.55, rgb(main, 0.03 + lvl * 0.08)); hg.addColorStop(1, rgb(main, 0))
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

/** Fotogramas por segundo: 30 como mínimo (petición del usuario); solo el «modo ligero» de Ajustes (apagado por defecto) baja a 15. */
export function orbFps(light: boolean): number {
  return light ? 15 : 30
}

export interface OrbOptions {
  /** hay voz, piensa o escucha: animación a 30 fps */
  active?: () => boolean
  /** modo ligero (Ajustes): menos fotogramas y la base quieta */
  light?: () => boolean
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
    const light = opt.light?.() ?? false
    const fps = orbFps(light)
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
    const size = Math.min(W, H * 1.02)
    drawScene(sx, off, W / 2, H * 0.44, size, col, light ? 0 : ms / 1000, dim ? 0.4 : 0.92)
    sx.globalAlpha = 1
  }
  raf = requestAnimationFrame(frame)
  return () => cancelAnimationFrame(raf)
}

/** Base 3D + haz de luz + esfera (ya dibujada en `off`), centrada en (cx, cy). La misma en el centro y entre pestañas. */
export function drawScene(sx: CanvasRenderingContext2D, off: HTMLCanvasElement, cx: number, cy: number, size: number, col: OrbColors, t: number, alpha: number) {
  const by = cy + size * 0.34
  sx.globalAlpha = alpha
  base(sx, cx, by, size, col, t)
  const beam = sx.createLinearGradient(0, by, 0, cy)
  beam.addColorStop(0, rgb(col.main, 0.26)); beam.addColorStop(1, rgb(col.main, 0))
  sx.globalCompositeOperation = 'lighter'
  sx.fillStyle = beam; sx.beginPath(); sx.moveTo(cx - size * 0.17, by); sx.lineTo(cx + size * 0.17, by); sx.lineTo(cx + size * 0.08, cy); sx.lineTo(cx - size * 0.08, cy); sx.fill()
  sx.globalCompositeOperation = 'source-over'
  sx.drawImage(off, cx - size * 0.5, cy - size * 0.5, size, size)
  sx.globalAlpha = 1
}

/**
 * Base holográfica con volumen: sombra en el suelo, un disco con grosor (canto oscuro + cara de arriba con degradado),
 * borde iluminado delante, y anillos en perspectiva (la mitad de delante más viva y gruesa que la de atrás).
 */
function base(x: CanvasRenderingContext2D, cx: number, by: number, size: number, col: OrbColors, t: number) {
  const ell = (rx: number, ry: number, dy = 0, a0 = 0, a1 = TAU) => { x.beginPath(); x.ellipse(cx, by + dy, rx, ry, 0, a0, a1) }
  const R = size * 0.26, r = size * 0.068, th = size * 0.04
  // sombra en el suelo
  x.save(); x.translate(cx, by + th); x.scale(1, 0.2)
  const sh = x.createRadialGradient(0, 0, 0, 0, 0, size * 0.5)
  sh.addColorStop(0, 'rgba(0,0,0,0.6)'); sh.addColorStop(0.6, 'rgba(0,0,0,0.25)'); sh.addColorStop(1, 'rgba(0,0,0,0)')
  x.fillStyle = sh; x.beginPath(); x.arc(0, 0, size * 0.5, 0, TAU); x.fill(); x.restore()
  // aros 3D alrededor del disco: la mitad de atrás se dibuja antes del disco (queda tapada)
  const bands = [
    { R: size * 0.33, h: size * 0.022, dy: -size * 0.012, n: 60, on: 5, speed: 0.18, a: 1 },
    { R: size * 0.42, h: size * 0.012, dy: size * 0.004, n: 72, on: 2, speed: -0.11, a: 0.45 }
  ]
  bands.forEach((b) => band(x, cx, by, col, t, b, false))
  // canto del disco (grosor): banda entre la elipse de arriba y la de abajo, oscura con un reflejo rojo en el centro
  const side = x.createLinearGradient(cx - R, 0, cx + R, 0)
  side.addColorStop(0, 'rgba(14,3,3,0.97)'); side.addColorStop(0.3, 'rgba(70,10,8,0.97)'); side.addColorStop(0.5, rgb(col.main, 0.75)); side.addColorStop(0.7, 'rgba(70,10,8,0.97)'); side.addColorStop(1, 'rgba(14,3,3,0.97)')
  x.fillStyle = side
  x.beginPath(); x.ellipse(cx, by, R, r, 0, 0, Math.PI); x.ellipse(cx, by + th, R, r, 0, Math.PI, 0, true); x.closePath(); x.fill()
  x.strokeStyle = 'rgba(0,0,0,0.45)'; x.lineWidth = 1
  for (let i = 1; i < 12; i++) { const a = (i / 12) * Math.PI, px = cx + Math.cos(a) * R, py = by + Math.sin(a) * r; x.beginPath(); x.moveTo(px, py); x.lineTo(px, py + th); x.stroke() }
  // cara de arriba: degradado de atrás (oscuro) a delante (más claro)
  const top = x.createLinearGradient(0, by - r, 0, by + r)
  top.addColorStop(0, 'rgba(12,3,3,0.95)'); top.addColorStop(1, 'rgba(45,8,8,0.95)')
  x.fillStyle = top; ell(R, r); x.fill()
  x.globalCompositeOperation = 'lighter'
  // charco de luz bajo el haz
  x.save(); x.translate(cx, by); x.scale(1, r / R)
  const pool = x.createRadialGradient(0, 0, 0, 0, 0, R * 0.8)
  pool.addColorStop(0, rgb(col.second, 0.4)); pool.addColorStop(0.35, rgb(col.main, 0.25)); pool.addColorStop(1, rgb(col.main, 0))
  x.fillStyle = pool; x.beginPath(); x.arc(0, 0, R * 0.8, 0, TAU); x.fill(); x.restore()
  // anillos grabados en la cara de arriba
  for (const k of [0.45, 0.72]) {
    x.strokeStyle = rgb(col.main, 0.18); x.lineWidth = 1; ell(R * k, r * k, 0, Math.PI, TAU); x.stroke()
    x.strokeStyle = rgb(col.main, 0.45); x.lineWidth = 1.4; ell(R * k, r * k, 0, 0, Math.PI); x.stroke()
  }
  // borde: atrás fino, delante iluminado y grueso; abajo, el canto inferior
  x.strokeStyle = rgb(col.main, 0.35); x.lineWidth = 1; ell(R, r, 0, Math.PI, TAU); x.stroke()
  x.strokeStyle = rgb(col.second, 0.85); x.lineWidth = 2.2; ell(R, r, 0, 0.15, Math.PI - 0.15); x.stroke()
  x.strokeStyle = rgb(col.main, 0.7); x.lineWidth = 1.5; ell(R, r, th, 0.1, Math.PI - 0.1); x.stroke()
  bands.forEach((b) => band(x, cx, by, col, t, b, true))
  x.globalCompositeOperation = 'source-over'
}

interface Band { R: number; h: number; dy: number; n: number; on: number; speed: number; a: number }
/**
 * Aro sólido en 3D (un cilindro bajo hecho de paneles que gira): cada panel se ilumina según hacia dónde mira
 * (luz delante a la izquierda), con canto superior brillante. Los paneles se agrupan por tono (pocas órdenes de dibujo).
 */
function band(x: CanvasRenderingContext2D, cx: number, by: number, col: OrbColors, t: number, b: Band, frontPass: boolean) {
  const ry = (b.R * 0.068) / 0.26, y0 = by + b.dy, L = 5, fills = Array.from({ length: L }, () => new Path2D()), rims = new Path2D()
  const off = t * b.speed, step = TAU / b.n
  for (let i = 0; i < b.n; i++) {
    if (i % (b.on + 1) === b.on) continue // hueco entre grupos de paneles
    const a0 = off + i * step, a1 = a0 + step * 0.92, am = (a0 + a1) / 2, front = Math.sin(am) > 0
    if (front !== frontPass) continue
    const x0 = cx + Math.cos(a0) * b.R, x1 = cx + Math.cos(a1) * b.R, t0 = y0 + Math.sin(a0) * ry, t1 = y0 + Math.sin(a1) * ry
    // tono: delante mira hacia nosotros (claro), atrás vemos la cara interior (oscura); luz que viene de delante-izquierda
    const lit = front ? 0.35 + 0.65 * Math.max(0, Math.cos(am - 2.1)) : 0.12 + 0.2 * Math.max(0, -Math.cos(am - 2.1))
    const p = fills[Math.min(L - 1, Math.floor(lit * L))]
    p.moveTo(x0, t0); p.lineTo(x1, t1); p.lineTo(x1, t1 + b.h); p.lineTo(x0, t0 + b.h); p.closePath()
    rims.moveTo(x0, t0); rims.lineTo(x1, t1)
  }
  x.globalCompositeOperation = 'source-over'
  for (let k = 0; k < L; k++) {
    const v = (k + 0.5) / L
    // del rojo muy oscuro al rojo vivo: se lee como metal pintado, no como una línea de luz
    x.fillStyle = `rgba(${Math.round(30 + v * (col.main[0] - 30))},${Math.round(6 + v * col.main[1] * 0.6)},${Math.round(6 + v * col.main[2] * 0.5)},${(0.75 + v * 0.25) * b.a})`
    x.fill(fills[k])
  }
  x.globalCompositeOperation = 'lighter'
  x.strokeStyle = rgb(frontPass ? col.second : col.main, (frontPass ? 0.8 : 0.25) * b.a); x.lineWidth = frontPass ? 1.4 : 1
  x.stroke(rims)
}