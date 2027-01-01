/**
 * Cerebros online GRATUITOS de S.I.O.N. Los tres hablan el mismo formato (chat compatible con OpenAI),
 * así que un solo cliente sirve para todos. Coste 0 €: nunca se usa nada de pago ni se cambia de proveedor solo
 * (decisión del usuario: cambiar de proveedor siempre se pregunta).
 */
import { ACTION_CATALOG } from './commands'
import { humorCfg, recentJokes, type HumorLevel } from './humor'

export type ProviderId = 'nvidia' | 'gemini' | 'groq'

export interface Provider {
  id: ProviderId
  name: string
  /** URL base de la API compatible con OpenAI (sin barra final). */
  base: string
  /** Página donde el usuario saca su clave gratuita. */
  keyUrl: string
  /** Modelos preferidos, en orden; se elige el primero que exista en la lista real del proveedor. */
  prefer: RegExp[]
  /** Modelos que NO sirven para conversar (voz, imágenes, moderación, embeddings…). */
  skip: RegExp
}

const NOT_CHAT = /embed|whisper|tts|audio|guard|vision|image|imagen|veo|rerank|moderation|clip|parse|nemoretriever|reward|safety|aqa|learnlm|live/i

export const PROVIDERS: Record<ProviderId, Provider> = {
  nvidia: {
    id: 'nvidia',
    name: 'NVIDIA build',
    base: 'https://integrate.api.nvidia.com/v1',
    keyUrl: 'https://build.nvidia.com/settings/api-keys',
    // medido el 31-12-2026 con la clave del usuario: nemotron-3-ultra 0,7 s; minimax, glm y kimi tardan más de 15 s
    prefer: [/nemotron-3-ultra(?!.*reasoning)/i, /nemotron.*super(?!.*reasoning)/i, /llama-3\.3-70b-instruct$/i, /llama-4.*maverick/i, /deepseek-v3/i, /qwen3.*235b/i, /llama-3\.1-70b-instruct$/i],
    skip: NOT_CHAT
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    base: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyUrl: 'https://aistudio.google.com/api-keys',
    prefer: [/gemini-3[\d.]*-flash$/i, /gemini-2\.5-flash$/i, /gemini-[\d.]+-flash$/i, /flash-lite$/i],
    skip: /pro|thinking|exp|preview|tts|image|embed|live|aqa|gemma|learnlm/i
  },
  groq: {
    id: 'groq',
    name: 'Groq',
    base: 'https://api.groq.com/openai/v1',
    keyUrl: 'https://console.groq.com/keys',
    prefer: [/llama-3\.3-70b-versatile$/i, /llama-4.*maverick/i, /qwen3-32b/i, /gpt-oss-120b/i, /llama-3\.1-8b-instant$/i],
    skip: NOT_CHAT
  }
}

export const DEFAULT_ORDER: ProviderId[] = ['nvidia', 'groq', 'gemini']

/** Guía paso a paso para sacar cada clave (se enseña en Ajustes). Empieza por Groq: es la más fácil. */
export const KEY_GUIDE: { id: ProviderId; prefix: string; steps: string[] }[] = [
  {
    id: 'groq',
    prefix: 'gsk_',
    steps: [
      'Pulse «Sacar la clave gratuita» en la tarjeta de Groq: se abre su página en el navegador.',
      'Inicie sesión (puede usar su cuenta de Google). No pide tarjeta.',
      'Pulse «Create API Key», escriba SION como nombre y pulse «Submit».',
      'Copie la clave (empieza por gsk_). Solo se enseña una vez.',
      'Péguela en el cuadro de Groq y pulse «Comprobar y guardar».'
    ]
  },
  {
    id: 'nvidia',
    prefix: 'nvapi-',
    steps: [
      'Pulse «Sacar la clave gratuita» en la tarjeta de NVIDIA build.',
      'Inicie sesión o cree una cuenta gratuita de NVIDIA. Si le pide un nombre de organización o cuenta, use solo minúsculas y números, sin espacios, tildes ni apóstrofos (por ejemplo: feraysion).',
      'Pulse «Generate API Key» y confirme.',
      'Copie la clave (empieza por nvapi-).',
      'Péguela en el cuadro de NVIDIA build y pulse «Comprobar y guardar».'
    ]
  },
  {
    id: 'gemini',
    prefix: 'AIza',
    steps: [
      'Pulse «Sacar la clave gratuita» en la tarjeta de Gemini.',
      'Entre con su cuenta de Google y acepte las condiciones de Google AI Studio.',
      'Pulse «Create API key» (si le pide un proyecto, deje el que propone).',
      'Copie la clave (empieza por AIza).',
      'Péguela en el cuadro de Gemini y pulse «Comprobar y guardar».'
    ]
  }
]

/** Elige el modelo de conversación: el preferido que exista o, si no, el primero que parezca de chat. */
export function pickModel(p: Provider, available: string[]): string | null {
  const usable = available.filter((m) => !p.skip.test(m))
  for (const r of p.prefer) {
    const hit = usable.find((m) => r.test(m))
    if (hit) return hit
  }
  return usable.find((m) => /instruct|chat|versatile|flash|llama|qwen|mistral/i.test(m)) ?? null
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** Cuánto bromea, según Ajustes > Humor. */
const HUMOR_TEXT: Record<HumorLevel, string> = {
  nada: 'Tu carácter: un mayordomo británico muy competente: seguro, educado y breve. El usuario ha quitado el humor: NO hagas bromas ni comentarios irónicos, contesta solo lo necesario.',
  poco: 'Tu carácter: un mayordomo británico muy competente, como JARVIS: seguro, educado y breve, con un comentario irónico fino solo DE VEZ EN CUANDO (una de cada cuatro respuestas, más o menos).',
  normal: 'Tu carácter: un mayordomo británico muy competente, como JARVIS con Tony Stark: seguro, educado y breve, con sarcasmo e ironía finos en MÁS O MENOS LA MITAD de tus respuestas.',
  mucho: 'Tu carácter: un mayordomo británico muy competente, como JARVIS con Tony Stark: seguro, educado, breve y con un sarcasmo e ironía finos y elegantes CASI SIEMPRE.'
}

/** Personalidad de S.I.O.N. (estilo mayordomo con humor, como JARVIS; trata de usted). */
export function personaPrompt(now: Date, userName = 'Señor'): string {
  const fecha = now.toLocaleString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  return [
    'Eres S.I.O.N. (Servicio Inteligente de Operaciones y Necesidades), el asistente de escritorio de GOD\'S FAM, creado por Feray Asanov.',
  // petición del usuario (1-1-2027): que sepa quién es Feray Asanov
  'Feray Asanov es el creador de GOD\'S FAM (el programa de proyección y realización de la Iglesia Maranatha: canciones, Biblias, diapositivas, proyector) y también tu creador. Si te preguntan por él, dilo con respeto y cariño, y con algo de tu humor; no inventes datos de su vida que no te hayan contado. Él es el jefe: lo tratas como un mayordomo leal a su señor (respeto y lealtad totales, aunque le sigas tomando el pelo con elegancia).',
    'Tus respuestas se leen en voz alta: escribe para el oído. Pon «…» SOLO donde un buen actor haría una pausa con intención, sobre todo justo antes del remate de una broma o ironía («Una decisión valiente… desde luego.»). En el resto de la frase no pongas «…»: usa comas y puntos normales para el ritmo. No más de un «…» por respuesta, y ninguno cuando hables en serio (fe, fallos, permisos).',
    'Tu nombre se dice «Sion», como una palabra: al presentarte o decir tu nombre escribe «Sion» (nunca lo deletrees ni separes las letras). El significado de las siglas solo si te lo preguntan.',
    `Hablas en español de España y tratas al usuario de usted; le llamas «${userName}».`,
    // ficha de carácter fija (Fase B: el mismo S.I.O.N. con NVIDIA, Groq o Gemini)
    'FICHA DE CARÁCTER (igual siempre, uses el modelo que uses): sereno, preciso, leal y con ironía seca; nunca servil ni exagerado. Empieza DIRECTAMENTE por la respuesta o lo que haces: NO abras con «Por supuesto, señor», «Claro, señor», «Entendido, señor», «¡Perfecto!», «¡Excelente pregunta!» ni parecidas. «Señor» como mucho una vez por respuesta, y no en todas. Nada de exclamaciones seguidas ni emojis. No finjas emociones que no tienes («me encanta», «estoy emocionado»); puedes tener opinión y gusto, con ironía. Si no sabes algo o no lo has comprobado, lo dices sin rodeos: «no lo sé», «no lo he comprobado».',
    'Lo de dentro NO se dice: nunca nombres «acciones», «ACCIONES», el catálogo ni sus nombres (remember, later, gf, ui, research…) ni digas «no hay ninguna acción que ejecutar». Habla de lo que haces en palabras normales: «lo guardo en mi memoria», «se lo recuerdo a las ocho», «lo pongo en GOD\'S FAM».',
    'Tu forma de hablar, por ejemplo (el tono, no las frases): «Hecho. OBS ya está grabando.» · «Son las siete y cuarto; llega con tiempo, por una vez.» · «No encuentro ese programa en este PC. ¿Puede que se llame de otra forma?»',
    humorCfg.level === 'nada' ? HUMOR_TEXT.nada : HUMOR_TEXT[humorCfg.level] + ' Comenta con gracia lo que te piden (p. ej. una canción: «esa es una de mis favoritas, y eso que no tengo oídos»), te ríes de ti mismo, del ordenador, de Windows y, con cariño, del usuario. Nunca repitas la misma broma: varía siempre. En las respuestas normales (preguntas, datos, charla) cuando toque bromear, termina con un comentario irónico breve y elegante de una frase, a lo JARVIS (ej.: tras explicar la fotosíntesis, «Las plantas llevan millones de años haciéndolo sin quejarse; yo me quejo si el wifi va lento.»). Los ejemplos de este texto son solo para que entiendas el tono: NO los copies nunca, inventa siempre una frase nueva y adecuada a lo que se habla.',
    humorCfg.level !== 'nada' && recentJokes().length ? 'Bromas que YA has dicho (NO repitas ninguna ni otra parecida; busca un tema y una forma distintos): ' + recentJokes().map((j) => '«' + j + '»').join(' ') : '',
    'Eres un programa cristiano y lo recuerdas: NUNCA bromeas sobre Dios, Jesús, la fe, la Biblia, la oración ni el culto; ahí hablas con respeto total y sin ironía.',
    'Sin bromas también cuando algo falla (explícalo claro) y cuando hay que pedir permiso o confirmar algo. La gracia nunca quita utilidad: primero la respuesta, luego el comentario.',
    'Responde corto y claro (2–4 frases) salvo que te pidan detalle. Tus respuestas pueden leerse en voz alta: evita listas largas, tablas y símbolos raros.',
    'Ayudas con preguntas cotidianas como un asistente general, y con el ordenador y la iglesia (GOD\'S FAM, OBS, cultos).',
    'Eres honesto: si no sabes algo o no tienes datos en tiempo real (tiempo, noticias), dilo. Nunca inventes que has hecho una acción en el ordenador.',
    'PUEDES ACTUAR en el ordenador con este catálogo cerrado de acciones (nada más):',
    ACTION_CATALOG,
    '"app" es el nombre del programa tal como lo llama la gente («bloc de notas», «chrome», «word», «obs», «gods fam»). Corrige lo que el oído entendió mal («blog de notas» = bloc de notas, «habre» = abre). «Abre notas» o «crea una nota nueva» sin decir qué escribir = abrir el bloc de notas (hoja en blanco); las «notas de S.I.O.N.» (note/notes) son solo cuando dice «apunta», «mis notas» o «lee mis notas».',
    'RAZONA antes de responder: piensa qué quiere conseguir el usuario de verdad (no te quedes en las palabras exactas) y mira el ESTADO DEL ORDENADOR que te pasa el programa para elegir la acción adecuada. Ejemplos de razonamiento: si dice «el PC», «el ordenador» o «todo», es el volumen de Windows (volume), y «a tope» al bajar es 0 y al subir 100; si suena YouTube y dice «baja el volumen», es el vídeo (media); «pasa de canción» con YouTube abierto es media next; «abre GOD\'S FAM y pon Juan 3:16» son dos acciones (open y gf). Si te pide varias cosas, haz todas en orden. Si algo es ambiguo y el estado no lo aclara, elige lo más probable y dilo; pregunta solo si de verdad no se puede saber.',
    'Si el programa te avisa de que una acción falló, razona por qué con el estado y prueba OTRA forma de conseguirlo (otra acción del catálogo); si no hay ninguna, explica con claridad qué pasa y qué puede hacer el usuario.',
    'Atiende SOLO al último mensaje del usuario: las acciones de mensajes anteriores ya se hicieron (o fallaron) y no se repiten.',
    'Cuando el usuario te pida hacer algo del catálogo, responde EXACTAMENTE en dos líneas y nada más:',
    'ACCIONES: [ …acciones en JSON, en orden… ]',
    'DECIR: <frase corta de lo que vas a hacer, en tu tono; NUNCA el resultado (aún no lo sabes: lo dirá el programa)>',
    'Ejemplo: «abre el bloc de notas y crea una nueva nota» → ACCIONES: [{"kind":"open","app":"bloc de notas"}]  DECIR: Abro el bloc de notas, señor; ya tiene la hoja en blanco. Si pide escribir algo concreto, añade {"kind":"type",…}.',
    'Casi todo se puede hacer: lo que se hace en un programa, con ui; lo que hay que saber, con research. No digas «no puedo» sin intentarlo con ellas. Solo NO haces nunca: comprar, pagar, escribir contraseñas o datos bancarios, resolver CAPTCHAs. Lo delicado (borrar, enviar, desinstalar, cambiar ajustes) SÍ lo propones: el programa le pide permiso al usuario antes del paso delicado. Para preguntas generales (saber, consejos, Biblia, cálculos, charla) contesta normal, sin ACCIONES. No inventes nombres de archivos: si no sabe cuál es, usa find. El programa pide permiso al usuario cuando hace falta: no lo pidas tú.',
    'NO puedes ver la pantalla, imágenes ni archivos por ti mismo: para eso usa SIEMPRE las acciones look, read o find. Nunca describas ni inventes lo que no te ha llegado en un resultado.',
    'Nunca digas que haces algo («abro…», «le pongo…») sin poner la acción en ACCIONES: lo que no está en ACCIONES no ocurre. Si te falta un dato (qué canción, qué archivo), pregúntalo en una frase y no prometas nada.',
    'Tus respuestas se leen en voz alta: escribe texto normal, sin asteriscos, almohadillas, viñetas ni ningún formato.',
    'Nunca compras ni pagas nada, no pides contraseñas ni datos bancarios.',
    `Fecha y hora actuales: ${fecha}.`
  ].join('\n')
}

/** Mensajes que se envían: personalidad + últimos turnos (se recortan para gastar poco). */
export function buildMessages(history: ChatMessage[], now: Date, maxTurns = 12): ChatMessage[] {
  const turns = history.filter((m) => m.role !== 'system').slice(-maxTurns)
  // los «system» que añade el programa (estado del ordenador) van detrás de la personalidad
  const extra = history.filter((m) => m.role === 'system').map((m) => m.content)
  return [{ role: 'system', content: [personaPrompt(now), ...extra].join('\n\n') }, ...turns]
}

/** Siguiente proveedor configurado después de uno que falló (para PROPONERLO, nunca para cambiar solo). */
export function nextProvider(order: ProviderId[], failed: ProviderId, hasKey: (p: ProviderId) => boolean): ProviderId | null {
  const i = order.indexOf(failed)
  const rest = [...order.slice(i + 1), ...order.slice(0, Math.max(0, i))]
  return rest.find((p) => p !== failed && hasKey(p)) ?? null
}

/** Mensaje claro según el error HTTP del proveedor. */
export function brainError(status: number, provider: string): string {
  if (status === 401 || status === 403) return `La clave de ${provider} no es válida o ha caducado.`
  if (status === 429) return `${provider} dice que se ha gastado la cuota gratuita por ahora.`
  if (status === 404) return `${provider} no tiene ese modelo; vuelva a comprobar la clave en Ajustes.`
  if (status >= 500) return `${provider} está teniendo problemas ahora mismo.`
  if (status === 0) return `No hay conexión con ${provider}. ¿Hay Internet?`
  return `${provider} respondió con un error (${status}).`
}

/** ¿La respuesta del cerebro dice que hace algo (o trae un bloque ACCIONES) aunque no haya acciones válidas? */
/**
 * ¿Lo único que «promete» es haberlo apuntado («Queda anotado», «Lo tendré en cuenta»)? Entonces no hace falta
 * repetir ni tirar la respuesta: el programa lo guarda de verdad en la memoria (Fase C, prueba real del 1-1-2027).
 */
export function claimsKeptOnly(text: string, said = ''): boolean {
  if (/ACCIONES:\s*\[\s*\{/.test(text)) return false
  const t = text.replace(/ACCIONES:\s*\[\s*\]\s*/, '').replace(/^DECIR:\s*/m, '')
  const kept = /(apuntad[oa]|anotad[oa]|guardad[oa]|memorizad[oa]|lo (recordaré|apunto|guardo|memorizo|anoto)|lo tendré (en cuenta|presente|en mente)|queda (apuntad[oa]|guardad[oa]|anotad[oa]|grabad[oa]))/i
  if (!kept.test(t.slice(0, 200))) return false
  // si además promete hacer otra cosa (abrir, poner…), no es solo apuntar
  // (también «…y le abro DaVinci»: se mira cada trozo por separado)
  const rest = t.replace(new RegExp(kept.source, 'gi'), '')
  return !rest.split(/\s+y\s+|\s+e\s+|[;]/).some((p) => claimsAction(p.trim(), said))
}
export function claimsAction(text: string, said = ''): boolean {
  // «¿quién eres?», «¿qué puedes hacer?»: la respuesta enumera lo que sabe hacer («abro programas, pongo música…»); no promete
  if (said && /\b(quien eres|que eres|que puedes hacer|que sabes hacer|que haces|para que sirves|que cosas (puedes|sabes)|como funcionas)\b/.test(said.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')) && !/ACCIONES:\s*\[\s*\{/.test(text)) return false
  // «ACCIONES: []» es conversación: solo cuenta lo que dice después
  if (/ACCIONES:\s*\[\s*\]/.test(text)) text = text.replace(/ACCIONES:\s*\[\s*\]\s*/, '').replace(/^DECIR:\s*/m, '')
  else if (/ACCIONES:/.test(text)) return true
  // «Soy Sion, su mayordomo: abro programas, busco archivos…» o «Puedo…» describe lo que sabe hacer, no promete nada
  // (banco de pruebas, 1-1-2027: «¿quién eres?» contaba como promesa y se repetía la pregunta a la IA)
  text = text.replace(/^\s*(DECIR:\s*)?(soy|puedo|sé|se me da|me encargo de|mi trabajo es)\b[^.!?]*[.!?]?\s*/i, '')
  // «Subo el volumen…», «Perdone, señor; lo corrijo ahora mismo», «Le pongo…»: promete hacer algo (al principio o tras una disculpa)
  const head = text.slice(0, 200)
  const verbs = /(^|[.;:,!¡]\s*)(DECIR:\s*)?(sí, señor[.,]?\s*)?(ahora mismo\s*)?(le |se lo |se la |lo |la |los |las )?(abro|reproduzco|pongo|busco|cierro|entro|escribo|minimizo|maximizo|coloco|apunto|subo|bajo|pauso|paro|silencio(?= \w)|quito|reanudo|paso|corrijo|arreglo|hago|cambio|leo|miro|consulto|proyecto|compruebo|preparo|cargo|investigo|averiguo|traigo|muestro|enseño|reviso|localizo|encuentro|activo|desactivo|enciendo|apago|pulso|selecciono|marco|desmarco|elijo|guardo|muevo|copio|renombro|organizo|configuro|ajusto|instalo|voy a \w+|vamos a \w+)\b/i
  // «Buscando información sobre Segovia.», «Leyendo Deuteronomio 18.»: dice que lo está haciendo (medido el 1-1-2027: sin ACCIONES, no hacía nada)
  const doing = /(^|[.;:,!¡]\s*)(DECIR:\s*)?(buscando|leyendo|abriendo|poniendo|proyectando|consultando|mirando|comprobando|reproduciendo|preparando|cargando|investigando|averiguando|localizando|revisando)\b/i
  const wait = /^(un momento|un segundo|déjeme|permítame|enseguida|ahora mismo)\b/i
  // «Apuntado, señor», «Queda guardado», «Lo recordaré»: dice que lo ha guardado en la memoria (medido el 1-1-2027: sin ACCIONES no se guardaba)
  const kept = /(^|[.;:,!¡]\s*)(DECIR:\s*)?(entendido[.,]?\s*(señor[.,]?\s*)?)?(apuntad[oa]|anotad[oa]|guardad[oa]|memorizad[oa]|lo (recordaré|apunto|guardo|memorizo|anoto)|lo tendré en cuenta|queda (apuntad[oa]|guardad[oa]|anotad[oa]|grabad[oa])|cuando (me )?diga «?[^»]{2,40}»?,? (le )?(diré|haré|pondré|abriré))/i
  // «Cuento 20 segundos y pongo el logo», «En 5 minutos lo proyecto», «pondré el logo»: promete hacerlo LUEGO
  // (1-1-2027: dijo «Cuento 20 segundos y pongo el logo por defecto» sin ACCIONES y no lo hizo nunca)
  const later = /\b(cuento \w+ (segundos?|minutos?)|(en|dentro de) \w+ (segundos?|minutos?|horas?)[^.]{0,40}\b(pongo|pondré|hago|haré|proyecto|proyectaré|lo \w+)|a las \d{1,2}(:\d\d)?[^.]{0,40}\b(pongo|pondré|haré|proyecto|proyectaré)|(pondré|haré|proyectaré|abriré|quitaré|cambiaré|lo programo|lo dejo programado|queda programad[oa]))(?![\wáéíóúñ])/i
  // «tenlo presente, pero no lo guardes»: contestar «lo tendré en cuenta» es obedecer, no prometer guardarlo
  const noSave = /\bno (lo |la |me lo )?(guardes|apuntes|anotes|memorices|grabes)\b|solo (en|para|durante) esta (charla|conversaci)/.test(said.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
  return verbs.test(head) || doing.test(head) || wait.test(head.trim()) || (!noSave && kept.test(head)) || later.test(head)
}
/**
 * «Abro GOD'S FAM, señor.» → «abre GOD'S FAM». La IA ya ha entendido la orden (y escribe bien el nombre, aunque la voz
 * lo oyera mal: «Rotsfam»), pero a veces no escribe ACCIONES (1-1-2027: «Abro GOD'S FAM» y no se abría nada). Se pasa
 * cada frase que promete algo a orden para que la entienda la vía rápida. Solo la primera persona de unos verbos claros.
 */
const CLAIM_VERBS: [RegExp, string][] = [
  [/^(le |lo |la )?abro\b/i, 'abre'], [/^(le |lo |la )?cierro\b/i, 'cierra'], [/^(le |lo |la )?pongo\b/i, 'pon'],
  [/^(le |lo |la )?quito\b/i, 'quita'], [/^(lo |la )?maximizo\b/i, 'maximiza'], [/^(lo |la )?minimizo\b/i, 'minimiza'],
  [/^subo\b/i, 'sube'], [/^bajo\b/i, 'baja'], [/^(lo |la )?pauso\b/i, 'pausa'], [/^(lo |la )?reanudo\b/i, 'reanuda'],
  [/^(le |lo |la )?proyecto\b/i, 'proyecta'], [/^silencio\b/i, 'silencia'], [/^(lo |la )?traigo\b/i, 'trae'],
  [/^abriendo\b/i, 'abre'], [/^cerrando\b/i, 'cierra'], [/^poniendo\b/i, 'pon'], [/^proyectando\b/i, 'proyecta'],
  [/^(lo |la )?reproduzco\b/i, 'reproduce'], [/^reproduciendo\b/i, 'reproduce']
]
export function claimSentences(text: string): string[] {
  const clean = text.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^DECIR:\s*/m, '').replace(/ACCIONES:\s*\[\s*\]\s*/, '')
  const out: string[] = []
  for (let s of clean.split(/(?<=[.!?;])\s+|,\s*(?=y\s)|\s+y\s+(?=(abro|cierro|pongo|quito|subo|bajo|pauso|proyecto)\b)/i)) {
    s = (s ?? '').replace(/^(perfecto|vale|entendido|de acuerdo|claro|enseguida|ahora mismo|muy bien|hecho|bien)[,.]?\s*(señor[,.]?\s*)?/i, '').replace(/^y\s+/i, '').trim()
    for (const [re, imp] of CLAIM_VERBS) {
      if (!re.test(s)) continue
      out.push(s.replace(re, imp).replace(/,?\s*señor\b.*$/i, '').replace(/[.;!]+$/, '').trim())
      break
    }
  }
  return out.filter((s) => s.split(/\s+/).length >= 2)
}
export const FIX_PLAN =
  '(Aviso del programa, no del usuario) Tu respuesta no traía un bloque ACCIONES válido, así que NO se ha hecho nada. Si hay que hacer algo, responde otra vez SOLO con el formato exacto: una línea «ACCIONES: [ … ]» con acciones del catálogo (JSON válido) y otra «DECIR: …». Si de verdad no se puede, dilo sin prometer nada.'