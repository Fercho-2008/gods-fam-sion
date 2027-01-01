/** Órdenes para luego: leer «en 20 segundos…», «a las 19:30…» (sin IA). Lo usa src/main/scheduler.ts. */

const UNITS: Record<string, number> = { segundo: 1, segundos: 1, seg: 1, minuto: 60, minutos: 60, min: 60, hora: 3600, horas: 3600 }
const WORDS: Record<string, number> = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cuarenta_y_cinco: 45, cincuenta: 50, noventa: 90 }

function num(s: string): number | null {
  const t = s.trim().replace(/\s+y\s+/g, '_y_')
  if (/^\d+([.,]\d+)?$/.test(t)) return Number(t.replace(',', '.'))
  return WORDS[t] ?? null
}

/**
 * «en 20 segundos pon el logo en GOD'S FAM», «pon el logo dentro de cinco minutos», «a las 19:30 proyecta Juan 3:16»,
 * «dentro de media hora…». Devuelve la orden sin la parte del tiempo y cuándo hacerla, o null si no es para luego.
 */
export function parseWhen(text: string, now = new Date()): { text: string; at: number } | null {
  const t = text.trim().replace(/[.!]+$/, '')
  const rel = '(?:en|dentro de)\\s+(media hora|(\\d+(?:[.,]\\d+)?|[a-záéíóú]+(?:\\s+y\\s+[a-záéíóú]+)?)\\s+(segundos?|seg|minutos?|min|horas?)(?:\\s+y\\s+medi[oa])?)'
  const abs = 'a las\\s+(\\d{1,2})(?:[:.h](\\d{2}))?(?:\\s*(?:de la|por la)\\s+(mañana|tarde|noche))?'
  const lead = '^(?:(?:oye|hey)\\s+)?(?:s\\.?i\\.?o\\.?n\\.?|si[oó]n)?[\\s,]*(?:por favor[\\s,]*)?'
  const cases: [RegExp, 'pre' | 'post'][] = [
    [new RegExp(lead + rel + '[\\s,]+(.{3,})$', 'i'), 'pre'],
    [new RegExp('^(.{3,}?)[\\s,]+' + rel + '$', 'i'), 'post']
  ]
  for (const [re, pos] of cases) {
    const m = t.match(re)
    if (!m) continue
    const [whole, n, unit, rest] = pos === 'pre' ? [m[1], m[2], m[3], m[4]] : [m[2], m[3], m[4], m[1]]
    let secs: number | null
    if (/^media hora$/i.test(whole)) secs = 1800
    else {
      const v = num((n ?? '').toLowerCase())
      secs = v === null ? null : v * (UNITS[(unit ?? '').toLowerCase()] ?? 0) + (/medi[oa]$/i.test(whole) ? (UNITS[(unit ?? '').toLowerCase()] ?? 0) / 2 : 0)
    }
    if (!secs || secs < 3 || secs > 7 * 86400) continue
    return { text: rest.trim(), at: now.getTime() + secs * 1000 }
  }
  const absCases: [RegExp, 'pre' | 'post'][] = [
    [new RegExp(lead + abs + '[\\s,]+(.{3,})$', 'i'), 'pre'],
    [new RegExp('^(.{3,}?)[\\s,]+' + abs + '$', 'i'), 'post']
  ]
  for (const [re, pos] of absCases) {
    const m = t.match(re)
    if (!m) continue
    const [h, mi, part, rest] = pos === 'pre' ? [m[1], m[2], m[3], m[4]] : [m[2], m[3], m[4], m[1]]
    let hh = Number(h)
    const mm = Number(mi ?? 0)
    if (hh > 23 || mm > 59) continue
    if ((part === 'tarde' || part === 'noche') && hh < 12) hh += 12
    const d = new Date(now)
    d.setHours(hh, mm, 0, 0)
    // «a las 7» sin más: la próxima vez que sean las 7 (si ya pasó por la mañana y cabe por la tarde, por la tarde)
    if (d.getTime() <= now.getTime()) {
      if (!part && hh < 12 && hh + 12 > now.getHours()) d.setHours(hh + 12)
      else d.setDate(d.getDate() + 1)
    }
    return { text: rest.trim(), at: d.getTime() }
  }
  return null
}

/** «dentro de 20 segundos», «a las 19:30», «mañana a las 7:00» */
export function whenText(at: number, now = Date.now()): string {
  const s = Math.round((at - now) / 1000)
  if (s < 90) return `dentro de ${Math.max(1, s)} segundos`
  if (s < 3600) return `dentro de ${Math.round(s / 60)} minutos`
  const d = new Date(at)
  const hm = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
  return new Date(now).toDateString() === d.toDateString() ? `a las ${hm}` : `mañana a las ${hm}`
}
