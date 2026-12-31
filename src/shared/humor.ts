/**
 * Humor de S.I.O.N. para las órdenes que se hacen en el PC sin cerebro (las del cerebro las pone él con la personalidad).
 * Decisiones del usuario (31-12-2026): casi siempre; sarcasmo e ironía finos, de mayordomo británico (como JARVIS);
 * puede reírse de todo MENOS de Dios: es un programa cristiano. Nunca en errores, permisos ni temas de fe.
 * No repite: recuerda las últimas frases dichas y elige otra.
 */
import type { Command } from './commands'

type Pool = string[]

/** Cuánto bromea (Ajustes > Humor). */
export const HUMOR_LEVELS = ['nada', 'poco', 'normal', 'mucho'] as const
export type HumorLevel = (typeof HUMOR_LEVELS)[number]
export const HUMOR_CHANCE: Record<HumorLevel, number> = { nada: 0, poco: 0.25, normal: 0.5, mucho: 0.8 }
/** Nivel en uso (lo fija el proceso principal al leer los ajustes). Por defecto «mucho»: casi siempre. */
export const humorCfg: { level: HumorLevel; godsfam: boolean } = { level: 'mucho', godsfam: true }

/** Frases por tipo de orden. {x} = lo que pidió (canción, programa, búsqueda…). */
export const QUIPS: Record<string, Pool> = {
  play: [
    '«{x}»: una de mis favoritas, y eso que no tengo oídos.',
    'Excelente elección, señor. Yo habría puesto la misma, pero nadie me pregunta.',
    'Buen gusto. Se lo apunto en el expediente, en la parte de méritos.',
    'Si se pone a cantar, prometo no grabarlo. Casi seguro.',
    'Subiría el volumen yo mismo, pero me han dejado sin manos.',
    '¿Otra vez esta? No me quejo, solo constato.',
    'Mi lista de favoritas acaba de crecer. Tenía una.',
    'Si alguien pregunta, la elegí yo.',
    'Prepárese para cantar; yo hago los coros en silencio.',
    'Una canción así merece mejores altavoces, pero trabajamos con lo que hay.'
  ],
  playAsk: [
    'Tengo opiniones, pero hoy manda usted.',
    'Puedo adivinar, pero luego no se queje.',
    'Mi repertorio es infinito; mi paciencia, casi.'
  ],
  open: [
    '{x}, abierto. Intente no tener cuarenta ventanas a la vez, por el bien de todos.',
    'Ahí lo tiene. Windows ha tardado lo suyo, como siempre.',
    'Abierto. Si se cuelga, yo no he sido.',
    'Listo. Yo lo habría abierto antes, pero Windows tiene su propio ritmo.',
    'Hecho, señor. Otro programa más compitiendo por su atención; yo sigo siendo el favorito.',
    'Ya está. Le recuerdo que la memoria del ordenador no es infinita, aunque Windows crea que sí.'
  ],
  focus: [
    'Se lo traigo al frente. Estaba escondido detrás de todo, como siempre.',
    'Delante lo tiene. Ahora no puede decir que no lo encontraba.'
  ],
  close: [
    'Cerrado. Descanse en paz.',
    'Uno menos. El ordenador se lo agradece, aunque no lo diga.',
    'Cerrado. Si tenía algo sin guardar, ya se lo habrá preguntado; yo no me hago responsable.',
    'Fuera. Más espacio para mí.'
  ],
  volUp: [
    'Los vecinos aún no se han quejado.',
    'Si tiemblan los cristales, avíseme.',
    'Espero que sea algo que merezca la pena.'
  ],
  volDown: [
    'Sabia decisión; los oídos no tienen recambio.',
    'Por fin algo de paz.',
    'Los vecinos le envían su gratitud, por telepatía.'
  ],
  mute: ['Qué maravilla, el silencio.', 'Igual que mis opiniones cuando nadie las pide.'],
  pause: ['El mundo puede esperar.', 'Aproveche para respirar.', 'Hasta la música necesita un descanso.'],
  next: ['Siguiente. Esa no le convencía, se notaba.', 'Pasamos página. Sin rencores con la anterior.', 'Siguiente. La anterior no lo sabrá nunca.'],
  time: [
    'Hora perfecta para ser productivo. O para un café, no juzgo.',
    'El tiempo vuela, señor; yo también, pero en silencio.',
    'Por si se lo pregunta: sí, el reloj de Windows va bien. Por una vez.'
  ],
  date: ['Un día excelente para no dejar nada para mañana. O casi nada.', 'Otro día más para hacer grandes cosas. Sin presión.'],
  note: [
    'Yo no olvido nada; es una de mis virtudes más molestas.',
    'Ya puede olvidarse tranquilo, para eso estoy yo.',
    'Mi memoria es mejor que un pósit, y no se despega.'
  ],
  web: [
    'Internet le espera. Intente no perderse en vídeos de gatos.',
    'Ahí lo tiene. Si aparecen anuncios, no son míos.',
    'Abierto. Cinco minutos, dice siempre todo el mundo.'
  ],
  search: [
    'Buscando. Si no lo encuentra Google, nadie lo hará.',
    'Ahí tiene los resultados. Elija con sabiduría.',
    'Búsqueda hecha. Le ahorro abrir el navegador, que ya es algo.'
  ],
  info: [
    'El ordenador sobrevive, que no es poco.',
    'Datos frescos. Su ordenador ha conocido días mejores, pero aguanta.',
    'Diagnóstico listo. Nada que una buena limpieza no arregle.'
  ],
  place: ['Colocado. El orden es la mitad del trabajo.', 'Ventanas en su sitio. Ojalá todo fuese tan fácil.'],
  type: ['Escrito. Sin faltas de ortografía, que conste.', 'Hecho. Mecanógrafo profesional, a su servicio.'],
  find: ['Encontrado. Estaba donde siempre: donde nadie mira.', 'Aquí está. Los archivos no se pierden, se esconden.'],
  generic: [
    'Hecho, señor. Como siempre, impecable.',
    'Listo. No hace falta que me dé las gracias, pero se agradece.',
    'Hecho. Otro trabajo bien hecho que nadie verá.',
    'A su servicio. Literalmente, es lo único que hago.'
  ]
}

/** Grupo de frases para una orden (null = no se bromea: temas serios o sin grupo). */
export function quipGroup(cmd: Command): string | null {
  switch (cmd.kind) {
    case 'web':
      if (cmd.op === 'play') return cmd.query ? 'play' : 'playAsk'
      return cmd.op === 'search' || cmd.op === 'youtube' ? 'search' : 'web'
    case 'media':
      return { up: 'volUp', down: 'volDown', set: 'generic', mute: 'mute', unmute: 'generic', pause: 'pause', play: 'generic', next: 'next', prev: 'next' }[cmd.op]
    case 'volume':
      return cmd.op === 'up' ? 'volUp' : cmd.op === 'down' ? 'volDown' : cmd.op === 'mute' ? 'mute' : 'generic'
    case 'open':
      return 'open'
    case 'close':
      return 'close'
    case 'time':
      return 'time'
    case 'date':
      return 'date'
    case 'note':
      return 'note'
    case 'info':
      return 'info'
    case 'place':
      return 'place'
    case 'type':
      return 'type'
    case 'find':
      return 'find'
    case 'gf':
      // GOD'S FAM: opcional en Ajustes > Humor; con versículos y citas nunca (respeto a la fe)
      return humorCfg.godsfam && !cmd.soft && cmd.op !== 'status' && !/\b(proyecta|versiculo|capitulo|salmo|biblia)/i.test(cmd.text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) ? 'generic' : null
    default:
      return 'generic'
  }
}

/** Palabras de fe: con ellas, nada de bromas (respeto total). */
const FAITH = /\b(dios|jes[uú]s|cristo|esp[ií]ritu santo|biblia|vers[ií]culo|salmo|oraci[oó]n|orar|culto|alabanza|adoraci[oó]n|iglesia|pastor|evangelio|se[nñ]or jes)/i

/** Lo que se pidió, para meterlo en la frase («{x}»). */
function subject(cmd: Command): string {
  if (cmd.kind === 'web') return cmd.query ?? cmd.site ?? ''
  if (cmd.kind === 'open' || cmd.kind === 'close') return cmd.app
  return ''
}

export interface QuipMemory {
  recent: string[]
  /** se avisa al cambiar, para guardarla en disco (así no se repiten bromas de un día para otro) */
  onChange?: () => void
}
/** Memoria de bromas COMPARTIDA (frases fijas y las que inventa la IA). Se guarda en disco desde el proceso principal. */
export const jokeMemory: QuipMemory = { recent: [] }
const MAX_JOKES = 300
/** Apunta una broma ya dicha (también las que inventa la IA). */
export function noteJoke(text: string, mem: QuipMemory = jokeMemory): void {
  const t = text.trim()
  if (!t || mem.recent.includes(t)) return
  mem.recent.push(t)
  while (mem.recent.length > MAX_JOKES) mem.recent.shift()
  mem.onChange?.()
}
/** Las últimas bromas, para decirle a la IA que no las repita. */
export const recentJokes = (n = 25, mem: QuipMemory = jokeMemory): string[] => mem.recent.slice(-n)

/**
 * Frase graciosa para añadir tras una orden hecha (o '' si toca seriedad o no sale esta vez).
 * `chance` = probabilidad (casi siempre = 0,8). `rnd` se puede fijar en las pruebas.
 */
export function quipFor(cmd: Command, asked: string, mem: QuipMemory, chance = HUMOR_CHANCE[humorCfg.level], rnd: () => number = Math.random): string {
  if (FAITH.test(asked) || FAITH.test(subject(cmd))) return ''
  const g = quipGroup(cmd)
  if (!g || rnd() >= chance) return ''
  const x = subject(cmd)
  const fits = (q: string) => x || !q.includes('{x}')
  let pool = QUIPS[g].filter((q) => fits(q) && !mem.recent.includes(q))
  if (!pool.length) {
    // ya ha dicho todas las de este tipo: se olvidan SOLO esas y se vuelve a empezar (nunca la última dicha)
    const last = [...mem.recent].reverse().find((q) => QUIPS[g].includes(q))
    mem.recent = mem.recent.filter((q) => !QUIPS[g].includes(q))
    pool = QUIPS[g].filter((q) => fits(q) && q !== last)
  }
  if (!pool.length) return ''
  const q = pool[Math.floor(rnd() * pool.length)]
  noteJoke(q, mem)
  return q.replace('{x}', x.charAt(0).toUpperCase() + x.slice(1))
}
