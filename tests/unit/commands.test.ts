import { describe, expect, it } from 'vitest'
import { extractPlan, matchScore, parseCommand, parseCompound } from '@shared/commands'

describe('órdenes simples sin IA', () => {
  it('abrir', () => {
    expect(parseCommand('Abre OBS')).toEqual({ kind: 'open', app: 'obs', place: undefined })
    expect(parseCommand('Oye Sion, ábreme el programa de GOD\'S FAM, por favor')).toMatchObject({ kind: 'open', app: "god's fam" })
    expect(parseCommand('abre Chrome a la izquierda')).toEqual({ kind: 'open', app: 'chrome', place: 'left' })
    expect(parseCommand('Abre el bloc de notas')).toMatchObject({ kind: 'open', app: 'bloc de notas' })
    // como lo escribe a veces Whisper
    expect(parseCommand('Habré el bloque notas.')).toMatchObject({ kind: 'open', app: 'bloque notas' })
    expect(parseCommand('Abra el blog de notas')).toMatchObject({ kind: 'open', app: 'blog de notas' })
  })
  it('cerrar', () => {
    expect(parseCommand('Cierra Spotify.')).toEqual({ kind: 'close', app: 'spotify' })
    expect(parseCommand('ciérrame la calculadora')).toEqual({ kind: 'close', app: 'calculadora' })
  })
  it('colocar', () => {
    expect(parseCommand('Pon OBS a la derecha')).toEqual({ kind: 'place', app: 'obs', place: 'right' })
    expect(parseCommand('mueve chrome a la otra pantalla')).toEqual({ kind: 'place', app: 'chrome', place: 'other-screen' })
    expect(parseCommand('Maximiza el explorador')).toEqual({ kind: 'place', app: 'explorador', place: 'max' })
    expect(parseCommand('minimiza spotify')).toEqual({ kind: 'place', app: 'spotify', place: 'min' })
  })
  it('volumen, hora y fecha', () => {
    expect(parseCommand('Sube el volumen')).toEqual({ kind: 'media', op: 'up', auto: true })
    expect(parseCommand('Suba el volumen.')).toEqual({ kind: 'media', op: 'up', auto: true })
    expect(parseCommand('suben el volumen al video')).toMatchObject({ kind: 'media', op: 'up' })
    expect(parseCommand('bájele el volumen a la canción')).toMatchObject({ kind: 'media', op: 'down' })
    expect(parseCommand('baja el volumen un poco')).toEqual({ kind: 'media', op: 'down', auto: true })
    expect(parseCommand('Pon el volumen al 40')).toEqual({ kind: 'volume', op: 'set', value: 40 })
    expect(parseCommand('volumen al cincuenta por ciento')).toEqual({ kind: 'volume', op: 'set', value: 50 })
    expect(parseCommand('Silencia')).toEqual({ kind: 'volume', op: 'mute' })
    expect(parseCommand('¿Qué hora es?')).toEqual({ kind: 'time' })
    expect(parseCommand('¿Qué día es hoy?')).toEqual({ kind: 'date' })
  })
  it('notas', () => {
    expect(parseCommand('Apunta que mañana hay ensayo a las 7.')).toEqual({ kind: 'note', text: 'Mañana hay ensayo a las 7.' })
    expect(parseCommand('Oye Sion, escribe una nota: comprar cables HDMI')).toEqual({ kind: 'note', text: 'Comprar cables HDMI' })
    expect(parseCommand('toma nota de llamar a Juan el lunes')).toEqual({ kind: 'note', text: 'Llamar a Juan el lunes' })
    expect(parseCommand('Anótame pilas para los micros')).toEqual({ kind: 'note', text: 'Pilas para los micros' })
    expect(parseCommand('Lee mis notas')).toEqual({ kind: 'notes', op: 'read' })
    expect(parseCommand('¿Qué tengo apuntado?')).toEqual({ kind: 'notes', op: 'read' })
    expect(parseCommand('Abre mis notas')).toEqual({ kind: 'notes', op: 'open' })
    expect(parseCommand('¿Qué es una nota musical?')).toBeNull()
  })
  it('órdenes encadenadas', () => {
    expect(parseCompound('Abre Chrome y ponlo a la derecha')).toEqual([{ kind: 'open', app: 'chrome', place: undefined }, { kind: 'place', app: 'chrome', place: 'right' }])
    expect(parseCompound('Abre el bloc de notas y escribe hola mundo')).toEqual([{ kind: 'open', app: 'bloc de notas', place: undefined }, { kind: 'type', app: 'bloc de notas', text: 'hola mundo' }])
    expect(parseCompound('abre OBS, luego sube el volumen')).toEqual([{ kind: 'open', app: 'obs', place: undefined }, { kind: 'media', op: 'up', auto: true }])
    expect(parseCompound('Apunta comprar pan y leche')).toBeNull() // una sola nota
    expect(parseCompound('Abre el blog de notas y crea una nueva nota')).toBeNull() // va al cerebro
    expect(parseCommand('Abre notas y crea una nueva nota')).toBeNull() // ya no busca un programa llamado así
    expect(parseCommand('Abre notas')).toMatchObject({ kind: 'open', app: 'notas' })
  })
  it('escribir en un programa', () => {
    expect(parseCommand('Escribe «Bienvenidos al culto» en el bloc de notas')).toEqual({ kind: 'type', app: 'bloc de notas', text: 'Bienvenidos al culto' })
  })
  it('plan del cerebro: solo acciones del catálogo', () => {
    expect(extractPlan('ACCIONES: [{"kind":"open","app":"bloc de notas"},{"kind":"type","app":"bloc de notas","text":"Nueva nota"}]\nDECIR: Abro el bloc de notas.')).toEqual({
      actions: [{ kind: 'open', app: 'bloc de notas' }, { kind: 'type', app: 'bloc de notas', text: 'Nueva nota' }],
      say: 'Abro el bloc de notas.'
    })
    expect(extractPlan('ACCIONES: [{"kind":"delete","path":"C:/Windows"}]\nDECIR: hecho')).toBeNull()
    expect(extractPlan('Hola, señor.')).toBeNull()
  })
  it('órdenes de Windows sin gastar peticiones', () => {
    expect(parseCommand('Abre la configuración de sonido')).toEqual({ kind: 'settingsPage', page: 'sonido' })
    expect(parseCommand('Configuración del bluetooth')).toEqual({ kind: 'settingsPage', page: 'bluetooth' })
    expect(parseCommand('¿Cuánta batería me queda?')).toEqual({ kind: 'info', what: 'bateria' })
    expect(parseCommand('¿Cuánto espacio libre tengo en el disco?')).toEqual({ kind: 'info', what: 'disco' })
    expect(parseCommand('¿A qué wifi estoy conectado?')).toEqual({ kind: 'info', what: 'wifi' })
    expect(parseCommand('Pon el modo oscuro')).toEqual({ kind: 'setting', name: 'modoOscuro', value: 'on' })
    expect(parseCommand('Apaga el bluetooth')).toEqual({ kind: 'setting', name: 'bluetooth', value: 'off' })
    expect(parseCommand('Baja el brillo al 40')).toEqual({ kind: 'setting', name: 'brillo', value: 40 })
    expect(parseCommand('Bloquea el ordenador')).toEqual({ kind: 'lock' })
    expect(parseCommand('Abre la carpeta de descargas')).toEqual({ kind: 'openFolder', where: 'descargas' })
    expect(parseCommand('Abre mis fotos')).toEqual({ kind: 'openFolder', where: 'imagenes' })
    expect(parseCommand('¿Qué hay en mi pantalla ahora mismo?')).toEqual({ kind: 'look', target: 'screen' })
    expect(parseCommand('Mira la imagen del cartel del concierto que tengo en el escritorio y dime qué pone')).toEqual({ kind: 'look', target: 'file', name: 'cartel del concierto', where: 'escritorio', question: 'dime que pone' })
    expect(parseCommand('Mira la foto boda.jpg')).toEqual({ kind: 'look', target: 'file', name: 'boda jpg' })
    expect(parseCommand('Mira la pantalla y dime qué error sale')).toEqual({ kind: 'look', target: 'screen', question: 'dime que error sale' })
  })
  it('lo demás va al cerebro', () => {
    for (const t of ['¿Qué es un centro de mando?', 'Pon una canción alegre para el culto del domingo que viene', 'Hola', 'Cuéntame un chiste', 'pon el coro', 'quita el sonido de fondo de la grabación de ayer por la tarde porque se oye fatal'])
      expect(parseCommand(t), t).toBeNull()
  })
  it('parecido de nombres', () => {
    expect(matchScore('obs', 'OBS Studio')).toBeGreaterThan(50)
    expect(matchScore('chrome', 'Google Chrome')).toBeGreaterThan(30)
    expect(matchScore('gods fam', "GOD'S FAM")).toBeGreaterThan(30)
    expect(matchScore('obs', 'Microsoft Edge')).toBe(0)
    expect(matchScore('obs', 'OBS Studio')).toBeGreaterThan(matchScore('obs', 'Obsidian Notes Helper'))
  })
})
