/**
 * ¿Esto se lo ha dicho el usuario a S.I.O.N.? (docs/JARVIS.md, Fase B). Solo se usa con lo oído SIN «Oye Sion»
 * (los 10 s de escucha tras cada respuesta). Decisión del usuario (1-1-2027): «escucha, pero filtra» lo que no suene
 * a él hablándole: diálogos de película, letras de canciones, frases que se inventa el oído con ruido.
 * Registro real: «Como ya sabéis, en una incursión, dos tierras se encuentran en Chocal, no es un fenómeno.»
 */
import { talkControl } from './talk'

// lo que el oído (Whisper) «oye» en el silencio o con música: nunca es el usuario
const HALLUCINATIONS = /(amara\.org|subt[ií]tulos? (realizad|por|de la comunidad)|gracias por ver|suscr[ií]bete|dale like|no olvides suscribirte|www\.|\.com\b|♪|🎵|\[m[uú]sica\]|\(m[uú]sica\)|^m[uú]sica\.?$|^aplausos\.?$)/i

const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zñ ]/g, ' ').replace(/\s+/g, ' ').trim()

// cómo se le habla a S.I.O.N.: una orden (imperativo), sí/no, gracias, o una pregunta a él o sobre el usuario
const ORDER_START = /^(oye |sion |por favor )?(abre|abreme|cierra|pon|ponme|quita|sube|baja|para|pausa|reanuda|sigue|continua|pasa|busca|buscame|dime|di|lee|leeme|mira|escribe|apunta|anota|recuerda|recuerdame|acuerdate|olvida|proyecta|haz|hazme|ensename|explicame|guia|ayudame|graba|emite|cambia|activa|desactiva|enciende|apaga|silencia|minimiza|maximiza|coloca|mueve|estudia|investiga|llama|manda|envia|traeme|repite|espera|callate|calla|cancela|vuelve|ve|vamos)\b/
const SHORT_REPLY = /^(si|no|vale|claro|gracias|muchas gracias|perfecto|de acuerdo|ok|okay|genial|bien|muy bien|adelante|hazlo|venga|exacto|eso|eso es|nada|nada mas|ya esta|listo|correcto|tambien|mejor no)( [a-zñ]+){0,4}$/
const TO_HIM = /\b(sion|tu|te|ti|usted|puedes|puede|sabes|sabe|tienes|tiene|eres|estas|me|mi|mis|conmigo|tengo|tenemos|hago|hacemos|nos|nuestro|nuestra)\b/
const QUESTION = /^(que|como|cuando|donde|cual|cuales|cuanto|cuanta|cuantos|cuantas|quien|por que|para que|hay|tengo|puedo|es|esta)\b/

export function likelyAddressed(text: string, mediaPlaying: boolean): boolean {
  const raw = text.trim()
  if (!raw || HALLUCINATIONS.test(raw)) return false
  const n = norm(raw)
  if (!n) return false
  if (!mediaPlaying) return true // sin nada sonando, lo que se oye es él (salvo lo inventado por el oído)
  const words = n.split(' ').length
  if (talkControl(raw) || /\bsion\b/.test(n)) return true
  if (words > 14) return false // nadie le da a S.I.O.N. una orden de 15 palabras con un vídeo de fondo; un diálogo, sí
  // segunda persona del plural o narración («como ya sabéis», «os digo»): es un vídeo hablándole a su público
  if (/\b(sabeis|vosotros|vosotras|os|habeis|teneis|estais|veis|ustedes saben|amigos|chicos|bienvenidos|hola a todos)\b/.test(n)) return false
  if (ORDER_START.test(n) || SHORT_REPLY.test(n)) return true
  if (QUESTION.test(n) && TO_HIM.test(n)) return true
  return false
}
