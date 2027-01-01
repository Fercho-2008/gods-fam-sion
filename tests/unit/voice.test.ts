import { describe, expect, it } from 'vitest'
import { speakable, splitSentences, VOICE } from '@shared/voice'
import { transcribe } from '../../src/main/voice/ears'

describe('texto para leer en voz alta', () => {
  it('quita formato y enlaces', () => {
    expect(speakable('**Hola** _Señor_, mire https://ejemplo.com y [esto](http://x).')).toBe('Hola Señor, mire el enlace y esto.')
  })
  it('S.I.O.N. se lee «Sion», no letra a letra', () => {
    expect(speakable('Soy S.I.O.N., a su servicio. Hable con SION o con S. I. O. N.')).toBe('Soy Sion, a su servicio. Hable con Sion o con Sion.')
    expect(speakable('S.I.O.N. al habla.')).toBe('Sion al habla.')
    expect(splitSentences('Soy S.I.O.N. Encantado.')).toEqual(['Soy Sion. Encantado.'])
  })
  it('trocea en frases, junta las muy cortas y corta las larguísimas', () => {
    expect(splitSentences('Sí. Claro. Ahora mismo lo preparo, Señor.')).toEqual(['Sí. Claro. Ahora mismo lo preparo, Señor.'])
    const largo = 'palabra, '.repeat(60) + 'fin.'
    const parts = splitSentences(largo, 120)
    expect(parts.length).toBeGreaterThan(3)
    expect(parts.every((p) => p.length <= 121)).toBe(true)
    expect(splitSentences('¿Qué tal? Bien, gracias. ¡Estupendo!').join(' ')).toContain('¿Qué tal?')
  })
  it('GOD\'S FAM se lee «Gods Fam»', () => {
    expect(speakable("Abro GOD'S FAM. Parte de GOD’S FAM")).toBe('Abro Gods Fam. Parte de Gods Fam')
  })
  it('comillas y emojis no se leen', () => {
    expect(speakable('Busque “Bloc de notas” 😀 en Inicio')).toBe('Busque Bloc de notas en Inicio')
  })
  it('voz elegida por el usuario: Álvaro 2', () => {
    expect(VOICE).toEqual({ voice: 'es-ES-AlvaroNeural', rate: '+5%', pitch: '-10Hz' })
  })
})

describe('oído (Whisper de Groq, respuestas simuladas)', () => {
  const audio = new Uint8Array(5000)
  it('envía el audio y devuelve el texto', async () => {
    let body: FormData | undefined
    const f = (async (_u: string, init: RequestInit) => {
      body = init.body as FormData
      return new Response(JSON.stringify({ text: ' Abre OBS, por favor. ' }), { status: 200 })
    }) as unknown as typeof fetch
    expect(await transcribe(audio, 'audio/webm;codecs=opus', 'k', f)).toEqual({ ok: true, text: 'Abre OBS, por favor.', by: 'Groq' })
    expect(body!.get('language')).toBe('es')
    expect(body!.get('model')).toBe('whisper-large-v3-turbo')
  })
  it('grabación vacía o frase fantasma = no entendido', async () => {
    expect((await transcribe(new Uint8Array(10), 'audio/webm', 'k')).ok).toBe(false)
    const f = (async () => new Response(JSON.stringify({ text: 'Subtítulos realizados por la comunidad de Amara.org' }), { status: 200 })) as unknown as typeof fetch
    expect((await transcribe(audio, 'audio/webm', 'k', f)).ok).toBe(false)
  })
  it('frases fantasma de Whisper', async () => {
    const { isPhantom } = await import('../../src/main/voice/ears')
    for (const t of ['¡Suscríbete al canal!', 'Gracias.', 'Subtítulos por la comunidad de Amara.org', '¡Gracias por ver!', 'Música']) expect(isPhantom(t)).toBe(true)
    for (const t of ['Abre OBS', 'Gracias por la ayuda con el culto', '¿Qué tiempo hace?']) expect(isPhantom(t)).toBe(false)
  })
  it('la pista repetida en el ruido («Sion.», «GOD\'S FAM, OBS») no cuenta como orden; la pista no lleva órdenes', async () => {
    const { isPhantom, WHISPER_HINT } = await import('../../src/main/voice/ears')
    for (const t of ['Sion.', '.', "GOD'S FAM, OBS.", 'Oye Sion', 'YouTube, Brave.']) expect(isPhantom(t)).toBe(true)
    for (const t of ["Oye Sion, abre GOD'S FAM", 'Sion, pon Juan 3:16']) expect(isPhantom(t)).toBe(false)
    expect(WHISPER_HINT).not.toMatch(/abre|pon|proyecta/i)
  })
  it('error de clave = mensaje claro', async () => {
    const f = (async () => new Response('{}', { status: 401 })) as unknown as typeof fetch
    const r = await transcribe(audio, 'audio/webm', 'k', f)
    expect(r).toMatchObject({ ok: false })
  })
})

describe('pronunciación de Brave', () => {
  it('se dice «breiv», sin tocar «bravo» ni «brave» en minúscula de otra frase', () => {
    expect(speakable('Le pongo la canción en Brave.')).toBe('Le pongo la canción en Breiv.')
    expect(speakable('¡Bravo, señor!')).toBe('¡Bravo, señor!')
  })
})
