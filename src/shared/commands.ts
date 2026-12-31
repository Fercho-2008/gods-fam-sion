/**
 * Órdenes simples que S.I.O.N. resuelve EN EL PC, sin gastar peticiones de IA (especificación §5.1):
 * abrir, cerrar y colocar programas, volumen, hora y fecha. Solo se reconocen frases cortas y claras;
 * todo lo demás va al cerebro.
 */
export type Place = 'left' | 'right' | 'max' | 'min' | 'restore' | 'other-screen'

export type Command =
  | { kind: 'open'; app: string; place?: Place }
  | { kind: 'close'; app: string }
  | { kind: 'place'; app: string; place: Place }
  | { kind: 'volume'; op: 'up' | 'down' | 'mute' | 'unmute' | 'set'; value?: number }
  | { kind: 'time' }
  | { kind: 'date' }
  | { kind: 'note'; text: string }
  | { kind: 'notes'; op: 'read' | 'open' }

/** minúsculas, sin acentos (salvo ñ), sin signos, sin «por favor» ni el nombre */
export function normalize(t: string): string {
  return t
    .toLowerCase()
    .replace(/ñ/g, '\u0001')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0001/g, 'ñ')
    .replace(/[¡!¿?.,;:…"«»()]/g, ' ')
    .replace(/\b(por favor|porfa|porfavor)\b/g, ' ')
    .replace(/^\s*(oye|hey|ey|hola)?\s*(sion|zion|s i o n)\b/, ' ')
    .replace(/\b(sion|zion)\s*$/, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const PLACE_WORDS: [RegExp, Place][] = [
  [/\b(a|en) la izquierda\b|\bmitad izquierda\b/, 'left'],
  [/\b(a|en) la derecha\b|\bmitad derecha\b/, 'right'],
  [/\b(en|a) (la )?(otra|segunda) pantalla\b|\b(en|a) (el )?(otro|segundo) monitor\b|\bal proyector\b/, 'other-screen'],
  [/\ba pantalla completa\b|\b(en )?grande\b|\bmaximizad[oa]\b/, 'max']
]

function placeOf(rest: string): { app: string; place?: Place } {
  for (const [re, p] of PLACE_WORDS) {
    if (re.test(rest)) return { app: cleanApp(rest.replace(re, ' ')), place: p }
  }
  return { app: cleanApp(rest) }
}

/** quita artículos y palabras de relleno: «el programa de OBS» → «obs» */
function cleanApp(s: string): string {
  return s
    .replace(/\b(me|te|nos|lo|la|los|las)\b(?=\s|$)/g, ' ')
    .replace(/^\s*(el|la|los|las|un|una|mi)\s+/, ' ')
    .replace(/\b(programa|aplicacion|app|ventana)( de| del)?\b/g, ' ')
    .replace(/^\s*(el|la|de|del)\s+/, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const NUM: Record<string, number> = { diez: 10, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, cero: 0 }

/** «Apunta que mañana hay ensayo a las 7» → «Mañana hay ensayo a las 7» (se guarda tal cual lo dijo, con mayúsculas). */
const NOTE_RE = /^\s*(?:(?:oye|hey|hola)\s+)?(?:s\.?\s?i\.?\s?o\.?\s?n\.?|si[oó]n|zion)?[\s,]*(?:por favor[\s,]*)?(?:ap[uú]nta(?:me)?|an[oó]ta(?:me)?|toma nota(?: de)?|(?:escribe|escr[ií]beme|crea|guarda|haz|hazme|pon) una nota(?: que diga| con)?|nota(?: nueva)?|recu[eé]rdame que|ap[uú]ntalo:?)\s*(?:que\s+|:\s*|,\s*)?(.+?)\s*$/i

export function parseCommand(text: string): Command | null {
  const t = normalize(text)
  // notas: el texto puede ser largo
  if (/^(lee|leeme|dime|repasa) (mis|las) notas$|^(que|cuales) notas tengo$|^que tengo apuntado$/.test(t)) return { kind: 'notes', op: 'read' }
  if (/^(abre|abreme|h?abre|ensename|muestrame) (mis|las) notas$/.test(t)) return { kind: 'notes', op: 'open' }
  const nm = text.match(NOTE_RE)
  if (nm && nm[1].replace(/[.\s]/g, '').length >= 2) {
    const body = nm[1].replace(/^[«"“]|[»"”]$/g, '').trim()
    return { kind: 'note', text: body.charAt(0).toUpperCase() + body.slice(1) }
  }
  if (!t || t.split(' ').length > 9) return null

  if (/^(que hora es|me dices la hora|dime la hora|la hora)$/.test(t)) return { kind: 'time' }
  if (/^(que dia es hoy|que fecha es( hoy)?|a que estamos( hoy)?|dime la fecha|que dia es)$/.test(t)) return { kind: 'date' }

  // volumen
  if (/^(sube|subir|aumenta|mas) (el )?(volumen|sonido)( un poco)?$|^mas volumen$/.test(t)) return { kind: 'volume', op: 'up' }
  if (/^(baja|bajar|disminuye|menos) (el )?(volumen|sonido)( un poco)?$|^menos volumen$/.test(t)) return { kind: 'volume', op: 'down' }
  if (/^(silencia|silencio|quita el sonido|mutea|pon en silencio)( el (sonido|volumen|ordenador))?$/.test(t)) return { kind: 'volume', op: 'mute' }
  if (/^(quita el silencio|activa el sonido|devuelve el sonido|pon sonido)$/.test(t)) return { kind: 'volume', op: 'unmute' }
  const vs = t.match(/^(pon )?(el )?(volumen|sonido) (al|a|en) (\d{1,3}|[a-z]+)( por ciento| %)?$/)
  if (vs) {
    const n = /^\d+$/.test(vs[5]) ? Number(vs[5]) : NUM[vs[5]]
    if (n !== undefined && n >= 0 && n <= 100) return { kind: 'volume', op: 'set', value: n }
  }

  // abrir
  let m = t.match(/^(h?abre|h?abreme|h?abrir|h?abrime|h?abra|h?abrame|abrime|lanza|inicia|arranca|ejecuta|enciende|pon en marcha) (.+)$/)
  if (m) {
    const r = placeOf(m[2])
    return r.app ? { kind: 'open', app: r.app, place: r.place } : null
  }
  // cerrar
  m = t.match(/^(cierra|cierrame|cierre|cierrelo|cerrar|sal de) (.+)$/)
  if (m) {
    const app = cleanApp(m[2])
    return app && !/^(sonido|volumen|silencio)$/.test(app) ? { kind: 'close', app } : null
  }
  // maximizar / minimizar / restaurar
  m = t.match(/^(maximiza|maximizame|agranda) (.+)$/)
  if (m && cleanApp(m[2])) return { kind: 'place', app: cleanApp(m[2]), place: 'max' }
  m = t.match(/^(minimiza|minimizame|esconde|oculta) (.+)$/)
  if (m && cleanApp(m[2])) return { kind: 'place', app: cleanApp(m[2]), place: 'min' }
  m = t.match(/^(restaura|restaurame) (.+)$/)
  if (m && cleanApp(m[2])) return { kind: 'place', app: cleanApp(m[2]), place: 'restore' }
  // colocar: «pon OBS a la izquierda», «mueve Chrome a la otra pantalla»
  m = t.match(/^(pon|ponme|coloca|colocame|mueve|lleva|manda|pasa) (.+)$/)
  if (m) {
    const r = placeOf(m[2])
    if (r.app && r.place) return { kind: 'place', app: r.app, place: r.place }
  }
  return null
}

/** Cómo se dice al usuario lo hecho. */
export const PLACE_TEXT: Record<Place, string> = {
  left: 'a la izquierda',
  right: 'a la derecha',
  max: 'a pantalla completa',
  min: 'minimizado',
  restore: 'restaurado',
  'other-screen': 'en la otra pantalla'
}

/** Puntuación de parecido entre lo dicho y el nombre de un programa (0 = nada). */
export function matchScore(query: string, name: string): number {
  const q = normalize(query).replace(/['’]/g, '')
  const n = normalize(name).replace(/['’]/g, '').replace(/[-_]/g, ' ')
  if (!q || !n) return 0
  if (n === q) return 100
  const qw = q.split(' ')
  const nw = n.split(' ')
  if (n.startsWith(q + ' ') || n.startsWith(q)) return 80 - Math.min(20, n.length - q.length)
  const hits = qw.filter((w) => nw.some((x) => x === w || (w.length >= 3 && x.startsWith(w)))).length
  if (hits === qw.length) return 60 - Math.min(20, nw.length - qw.length)
  if (n.replace(/ /g, '').includes(q.replace(/ /g, '')) && q.length >= 3) return 40
  return 0
}

/** Nombres que la gente dice para programas de Windows que no siempre tienen acceso directo. */
export const BUILTIN_APPS: Record<string, { label: string; exe: string; proc?: string }> = {
  'bloc de notas': { label: 'Bloc de notas', exe: 'notepad.exe', proc: 'notepad' },
  'bloque de notas': { label: 'Bloc de notas', exe: 'notepad.exe', proc: 'notepad' },
  'bloque notas': { label: 'Bloc de notas', exe: 'notepad.exe', proc: 'notepad' },
  'bloc notas': { label: 'Bloc de notas', exe: 'notepad.exe', proc: 'notepad' },
  'blog de notas': { label: 'Bloc de notas', exe: 'notepad.exe', proc: 'notepad' },
  'block de notas': { label: 'Bloc de notas', exe: 'notepad.exe', proc: 'notepad' },
  notepad: { label: 'Bloc de notas', exe: 'notepad.exe', proc: 'notepad' },
  calculadora: { label: 'Calculadora', exe: 'calc.exe', proc: 'calculatorapp' },
  explorador: { label: 'Explorador de archivos', exe: 'explorer.exe', proc: 'explorer' },
  'explorador de archivos': { label: 'Explorador de archivos', exe: 'explorer.exe', proc: 'explorer' },
  'mis archivos': { label: 'Explorador de archivos', exe: 'explorer.exe', proc: 'explorer' },
  paint: { label: 'Paint', exe: 'mspaint.exe', proc: 'mspaint' },
  'administrador de tareas': { label: 'Administrador de tareas', exe: 'taskmgr.exe', proc: 'taskmgr' },
  'panel de control': { label: 'Panel de control', exe: 'control.exe' },
  configuracion: { label: 'Configuración de Windows', exe: 'ms-settings:' },
  ajustes: { label: 'Configuración de Windows', exe: 'ms-settings:' }
}
