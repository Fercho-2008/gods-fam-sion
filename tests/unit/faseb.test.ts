import { describe, expect, it } from 'vitest'
import { talkControl } from '../../src/shared/talk'
import { likelyAddressed } from '../../src/shared/addressed'
import { isStopCall } from '../../src/shared/wake'
import { restore, toSaved } from '../../src/shared/conversation'

describe('Fase B: control de la conversación sin IA', () => {
  it('espera / eso no / continúa / cambiando de tema', () => {
    expect(talkControl('Espera.')).toBe('hush')
    expect(talkControl('Sion, cállate')).toBe('hush')
    expect(talkControl('Eso no.')).toBe('notThat')
    expect(talkControl('No, eso no')).toBe('notThat')
    expect(talkControl('Continúa')).toBe('resume')
    expect(talkControl('Sigue, por favor')).toBe('resume')
    expect(talkControl('Cambiando de tema')).toBe('newTopic')
    expect(talkControl('otra cosa')).toBe('newTopic')
  })
  it('una orden que empieza igual NO es control', () => {
    expect(talkControl('espera a que acabe el vídeo y pon el logo')).toBeNull()
    expect(talkControl('para la tarea')).toBeNull()
    expect(talkControl('sigue con la canción siguiente en YouTube')).toBeNull()
    expect(talkControl('abre GOD\'S FAM')).toBeNull()
  })
})

describe('Fase B: cortarle con palabras mientras habla', () => {
  it('solo frases que son SOLO la palabra', () => {
    expect(isStopCall('espera')).toBe(true)
    expect(isStopCall('cállate')).toBe(true)
    expect(isStopCall('para')).toBe(true)
    expect(isStopCall('sion')).toBe(true)
    expect(isStopCall('oye sion')).toBe(true)
    expect(isStopCall('[unk] para [unk]')).toBe(true)
    // S.I.O.N. diciendo «para usted» o «la canción» no le corta
    expect(isStopCall('para [unk] canción')).toBe(false)
    expect(isStopCall('televisión')).toBe(false)
  })
})

describe('Fase B: filtrar lo que no es el usuario (escucha de 10 s)', () => {
  it('con un vídeo sonando, el diálogo del vídeo no cuenta', () => {
    expect(likelyAddressed('Como ya sabéis, en una incursión, dos tierras se encuentran en Chocal, no es un fenómeno.', true)).toBe(false)
    expect(likelyAddressed('Subtítulos realizados por la comunidad de Amara.org', true)).toBe(false)
    expect(likelyAddressed('Y entonces el capitán miró al horizonte y supo que nada volvería a ser igual', true)).toBe(false)
  })
  it('con un vídeo sonando, lo que le dice él sí cuenta', () => {
    expect(likelyAddressed('baja el volumen', true)).toBe(true)
    expect(likelyAddressed('sí', true)).toBe(true)
    expect(likelyAddressed('gracias', true)).toBe(true)
    expect(likelyAddressed('¿qué hora es?', true)).toBe(false) // pregunta sin «me/tú»: con vídeo, dudosa
    expect(likelyAddressed('¿qué tengo pendiente?', true)).toBe(true)
    expect(likelyAddressed('espera', true)).toBe(true)
  })
  it('sin nada sonando, todo cuenta salvo lo que se inventa el oído', () => {
    expect(likelyAddressed('¿qué hora es?', false)).toBe(true)
    expect(likelyAddressed('Gracias por ver el vídeo', false)).toBe(false)
  })
})

describe('Fase B: conversación que sobrevive a reiniciar', () => {
  const msgs = [
    { role: 'user', content: 'me llamo Fernando' },
    { role: 'assistant', content: 'Encantado, señor.' },
    { role: 'assistant', content: '¿Cierro OBS?', confirm: 'abc' }
  ]
  it('el mismo día sigue; las preguntas de permiso pendientes no se guardan', () => {
    const s = toSaved(msgs, new Date(2027, 0, 1, 10))
    expect(s.msgs).toHaveLength(2)
    expect(restore(JSON.parse(JSON.stringify(s)), new Date(2027, 0, 1, 23, 59))?.map((m) => m.content)).toEqual(['me llamo Fernando', 'Encantado, señor.'])
  })
  it('al día siguiente empieza limpia', () => {
    expect(restore(toSaved(msgs, new Date(2027, 0, 1, 23)), new Date(2027, 0, 2, 0, 5))).toBeNull()
    expect(restore({ rota: true })).toBeNull()
  })
})

import { tidyReply } from '../../src/shared/persona'
describe('Fase B: la misma personalidad, sin coletillas', () => {
  it('quita «Por supuesto, señor» del principio, frases repetidas y «señor» de más', () => {
    expect(tidyReply('Por supuesto, señor. Son las siete y cuarto.')).toBe('Son las siete y cuarto.')
    expect(tidyReply('Pausado en Brave. Pausado en Brave.')).toBe('Pausado en Brave.')
    expect(tidyReply('Hecho, señor. OBS graba, señor. Todo listo, señor.')).toBe('Hecho, señor. OBS graba. Todo listo.')
    expect(tidyReply('Entendido, señor.')).toBe('Entendido, señor.')
    expect(tidyReply('¡Claro! Abro el bloc de notas.')).toBe('Abro el bloc de notas.')
  })
})
