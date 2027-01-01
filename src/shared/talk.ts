/**
 * Control de la conversación SIN IA (docs/JARVIS.md, Fase B): frases cortas que no son órdenes ni preguntas, sino
 * cómo lleva la charla el usuario. Se resuelven en el PC, al momento y sin gastar peticiones.
 * Solo cuentan si la frase es SOLO eso («espera», «eso no», «continúa»…): «espera a que acabe el vídeo y pon…» no.
 */
export type TalkControl = 'hush' | 'notThat' | 'resume' | 'newTopic'

const norm = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zñ ]/g, ' ')
    .replace(/\b(sion|oye|por favor|senor|vale|venga|anda|ya)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const RULES: [TalkControl, RegExp][] = [
  ['hush', /^(espera|esperate|espere|un momento|un segundo|calla|callate|silencio|para|basta|stop|shh+|chiton|dejalo|dejalo ahi|no sigas)( un momento| un segundo)?$/],
  ['notThat', /^(eso no|asi no|no eso no|no no|no era eso|no es eso|te has equivocado|me has entendido mal|no me refiero a eso|eso no es)$/],
  ['resume', /^(continua|continue|sigue|siga|sigue hablando|sigue por donde ibas|que decias|adelante|continua por favor)$/],
  ['newTopic', /^(cambiando de tema|cambio de tema|otra cosa|hablemos de otra cosa|olvida eso|dejemos eso|a otra cosa|nuevo tema)$/]
]

export function talkControl(text: string): TalkControl | null {
  const n = norm(text)
  if (!n || n.split(' ').length > 7) return null
  for (const [k, re] of RULES) if (re.test(n)) return k
  return null
}
