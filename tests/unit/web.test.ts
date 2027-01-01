import { describe, expect, it } from 'vitest'
import { parseCommand } from '@shared/commands'
import { stripWakeHeard } from '@shared/wake'
import { claimsAction } from '@shared/brains'

describe('internet', () => {
  it('poner una canción concreta en YouTube', () => {
    expect(parseCommand('Pon Sublime gracia en YouTube')).toEqual({ kind: 'web', op: 'play', query: 'sublime gracia' })
    expect(parseCommand('ponme la canción Way Maker de Sinach en youtube')).toEqual({ kind: 'web', op: 'play', query: 'way maker de sinach' })
  })
  it('sin título: pregunta cuál (no abre la portada)', () => {
    expect(parseCommand('pon una canción en Youtube')).toEqual({ kind: 'web', op: 'play' })
    expect(parseCommand('Pon alguna canción en YouTube')).toEqual({ kind: 'web', op: 'play' })
    expect(parseCommand('pon música')).toEqual({ kind: 'web', op: 'play' })
  })
  it('buscar y abrir páginas', () => {
    expect(parseCommand('busca tutoriales de OBS en YouTube')).toEqual({ kind: 'web', op: 'youtube', query: 'tutoriales de obs' })
    expect(parseCommand('busca el tiempo en Madrid en Google')).toEqual({ kind: 'web', op: 'search', query: 'el tiempo en madrid' })
    expect(parseCommand('abre YouTube')).toEqual({ kind: 'web', op: 'open', site: 'youtube' })
    expect(parseCommand('abre gmail')).toEqual({ kind: 'web', op: 'open', site: 'gmail' })
    expect(parseCommand('abre OBS')).toMatchObject({ kind: 'open' })
    expect(parseCommand('entra a Youtube desde Google Chrome')).toEqual({ kind: 'web', op: 'open', site: 'youtube', browser: 'chrome' })
    expect(parseCommand('abre youtube en chrome')).toEqual({ kind: 'web', op: 'open', site: 'youtube', browser: 'chrome' })
  })
  it('con el navegador que diga', () => {
    expect(parseCommand('pon tu hijo soy en youtube con brave')).toEqual({ kind: 'web', op: 'play', query: 'tu hijo soy', browser: 'brave' })
    expect(parseCommand('busca sublime gracia en youtube en Brave')).toEqual({ kind: 'web', op: 'youtube', query: 'sublime gracia', browser: 'brave' })
    expect(parseCommand('abre brave')).toMatchObject({ kind: 'open' })
    expect(parseCommand('ponme una canción de Marcos Witt en Brave')).toEqual({ kind: 'web', op: 'play', query: 'marcos witt', browser: 'brave' })
    expect(parseCommand('quiero escuchar algo de Hillsong')).toEqual({ kind: 'web', op: 'play', query: 'hillsong' })
  })
  it('el cerebro dice que lo hace pero no manda la orden', () => {
    expect(claimsAction('Reproduzco «Tu Hijo Soy» en YouTube, señor.')).toBe(true)
    expect(claimsAction('Abro YouTube en Chrome.')).toBe(true)
    expect(claimsAction('ACCIONES: [{"kind":"web"}]')).toBe(true)
    expect(claimsAction('La capital de Francia es París.')).toBe(false)
    // su conversación del 1-1-2027: decía que lo hacía y no hacía nada
    for (const t of ['Buscando información actual sobre Segovia.', 'Buscando Deuteronomio 28:1-15 en la Traducción en Lenguaje Actual.', 'Leyendo Deuteronomio 18.', 'Sí, señor. Lo leo ahora mismo.', 'Un momento, señor, lo consulto.', 'Le proyecto el versículo.'])
      expect(claimsAction(t), t).toBe(true)
    // la memoria: decía que lo guardaba y no lo guardaba (1-1-2027)
    for (const t of ['Entendido, señor. Cuando diga «hora y fecha» le diré la hora y luego la fecha.', 'Apuntado, señor.', 'Queda guardado, señor.', 'Lo recordaré, señor.'])
      expect(claimsAction(t), t).toBe(true)
    expect(claimsAction('Su canción favorita es «Tu Hijo Soy», señor. La tengo apuntada desde hace un momento.')).toBe(false)
    // conversación normal: no es una promesa
    for (const t of ['Segovia es una ciudad de Castilla y León famosa por su acueducto romano.', 'Deuteronomio 28 habla de las bendiciones por obedecer.', 'Bien, gracias por preguntar.'])
      expect(claimsAction(t), t).toBe(false)
  })
})

describe('lo que suena en el navegador', () => {
  it('volumen del vídeo, no el de Windows', () => {
    expect(parseCommand('sube el volumen de YouTube')).toEqual({ kind: 'media', op: 'up' })
    expect(parseCommand('súbele el volumen al vídeo')).toEqual({ kind: 'media', op: 'up' })
    expect(parseCommand('baja el volumen de la canción')).toEqual({ kind: 'media', op: 'down' })
    expect(parseCommand('pon el volumen de youtube al 40')).toEqual({ kind: 'media', op: 'set', value: 40 })
    expect(parseCommand('silencia el vídeo')).toEqual({ kind: 'media', op: 'mute' })
    expect(parseCommand('súbele el volumen a tu hijo soy')).toEqual({ kind: 'media', op: 'up' })
    expect(parseCommand('baja un poco la música')).toEqual({ kind: 'media', op: 'down' })
    expect(parseCommand('sube el volumen')).toMatchObject({ kind: 'media', op: 'up', auto: true })
    expect(parseCommand('sube el volumen del ordenador')).toMatchObject({ kind: 'volume', op: 'up' })
  })
  it('pausa y siguiente', () => {
    expect(parseCommand('pausa el vídeo')).toEqual({ kind: 'media', op: 'pause' })
    expect(parseCommand('pausa')).toEqual({ kind: 'media', op: 'pause' })
    expect(parseCommand('reanuda la canción')).toEqual({ kind: 'media', op: 'play' })
    expect(parseCommand('pasa a la siguiente canción')).toEqual({ kind: 'media', op: 'next' })
  })
})

describe('llamada mal oída por Whisper', () => {
  it('quita la llamada aunque venga deformada', () => {
    expect(stripWakeHeard('Oresión Pon alguna canción en Youtube')).toBe('Pon alguna canción en Youtube')
    expect(stripWakeHeard('oye señor puedo poner alguna canción')).toBe('puedo poner alguna canción')
    expect(stripWakeHeard('Oye Sion, abre OBS.')).toBe('abre OBS.')
    expect(stripWakeHeard('Oyesion abre OBS')).toBe('abre OBS')
  })
  it('no se come una orden normal', () => {
    expect(stripWakeHeard('pon una canción')).toBe('pon una canción')
    expect(stripWakeHeard('abre OBS')).toBe('abre OBS')
  })
})
