/**
 * Velocidad y tono de la voz, aplicados por S.I.O.N. al audio ya recibido (Fish Audio no deja elegirlos en su plan
 * gratuito). Código propio, sin paquetes:
 *  - wsola: cambia la duración SIN cambiar el tono (WSOLA: ventanas de 30 ms que se solapan a la mitad; cada una se
 *    busca ±8 ms donde mejor empalma con la anterior, así no «tartamudea»);
 *  - resample: cambia tono y duración a la vez (como acelerar una cinta);
 *  - tuneSamples: los dos juntos = velocidad y tono por separado.
 */

/** Cambia la duración sin cambiar el tono. speed 1,15 = 15 % más rápido (dura 1/1,15). */
export function wsola(x: Float32Array, sampleRate: number, speed: number): Float32Array {
  if (Math.abs(speed - 1) < 0.004) return x.slice()
  const N = 2 * Math.round(sampleRate * 0.015) // 30 ms
  const Hs = N / 2
  const tol = Math.round(sampleRate * 0.008)
  const target = Math.round(x.length / speed)
  if (x.length < N + 2 * tol + Hs) return resample(x, x.length / Math.max(1, target)) // demasiado corto: tal cual, ajustado
  const win = new Float32Array(N)
  for (let j = 0; j < N; j++) win[j] = 0.5 - 0.5 * Math.cos((2 * Math.PI * j) / N)
  const y = new Float32Array(target + N)
  const wsum = new Float32Array(target + N)
  const step = Math.max(1, Math.round(sampleRate / 11025)) // correlación con 1 de cada pocas muestras: igual de buena y más rápida
  let prev = 0
  for (let k = 0; ; k++) {
    const out = k * Hs
    if (out >= target) break
    const nominal = Math.round(out * speed)
    if (nominal + N >= x.length) break
    let best = nominal
    const nat = prev + Hs // lo que seguiría de forma natural a la ventana anterior
    if (k > 0 && nat + N <= x.length) {
      let bestC = -Infinity
      for (let d = -tol; d <= tol; d++) {
        const c0 = nominal + d
        if (c0 < 0 || c0 + N > x.length) continue
        let c = 0
        for (let j = 0; j < N; j += step) c += x[nat + j] * x[c0 + j]
        if (c > bestC) {
          bestC = c
          best = c0
        }
      }
    }
    for (let j = 0; j < N && out + j < y.length; j++) {
      y[out + j] += x[best + j] * win[j]
      wsum[out + j] += win[j]
    }
    prev = best
  }
  const res = new Float32Array(target)
  for (let i = 0; i < target; i++) res[i] = wsum[i] > 1e-3 ? y[i] / wsum[i] : 0
  return res
}

/** Cambia tono y duración a la vez: factor 1,12 = tono 12 % más agudo y dura 1/1,12 (interpolación lineal). */
export function resample(x: Float32Array, factor: number): Float32Array {
  if (Math.abs(factor - 1) < 1e-4) return x.slice()
  const n = Math.max(1, Math.floor((x.length - 1) / factor))
  const y = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const p = i * factor
    const k = Math.floor(p)
    const f = p - k
    y[i] = x[k] * (1 - f) + (x[k + 1] ?? x[k]) * f
  }
  return y
}

/** Velocidad (rate en %, −15…15) y tono (semis en semitonos, −3…3) por separado. */
export function tuneSamples(x: Float32Array, sampleRate: number, rate: number, semis: number): Float32Array {
  const s = 1 + rate / 100
  const p = Math.pow(2, semis / 12)
  if (Math.abs(s - 1) < 0.004 && Math.abs(p - 1) < 0.004) return x
  // estirar primero (p/s más largo, mismo tono) y luego «acelerar la cinta» p: dura 1/s y suena p veces más agudo
  return resample(wsola(x, sampleRate, s / p), p)
}
