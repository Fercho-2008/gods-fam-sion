import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { isTeaching, addFact, emptyMemory, forgetFacts, liveFacts, liveShortcuts, matchShortcut, memoryPrompt, mergeMemory, removeFact, removeShortcut, saveShortcut, shortcutRequest } from '@shared/memory'
import { MemoryStore, PERM } from '../../src/main/memorySync'
import { extractPlan } from '@shared/commands'

describe('memoria', () => {
  it('apunta, no repite lo mismo y olvida por palabras', () => {
    let m = addFact(emptyMemory(), 'Su canción favorita es Tu Hijo Soy', 1)
    m = addFact(m, 'su cancion favorita es tu hijo soy.', 2)
    expect(liveFacts(m)).toHaveLength(1)
    m = addFact(m, 'El culto es los domingos a las 11', 3)
    const r = forgetFacts(m, 'lo de mi canción favorita', 4)
    expect(r.removed).toEqual(['Su canción favorita es Tu Hijo Soy'])
    expect(liveFacts(r.memory).map((f) => f.text)).toEqual(['El culto es los domingos a las 11'])
  })
  it('junta las copias de los dos PCs: gana el cambio más reciente y los borrados también viajan', () => {
    const base = addFact(emptyMemory(), 'dato A', 1)
    const pcCasa = addFact(base, 'dato B (casa)', 5)
    const iglesia = removeFact(addFact(base, 'dato C (iglesia)', 6), base.facts[0].id, 7)
    const m = mergeMemory(pcCasa, iglesia)
    expect(liveFacts(m).map((f) => f.text).sort()).toEqual(['dato B (casa)', 'dato C (iglesia)'])
    expect(mergeMemory(iglesia, pcCasa)).toEqual(m) // da igual el orden
  })
  it('el mismo atajo creado en los dos PCs no sale repetido', () => {
    const a = saveShortcut(emptyMemory(), 'Prepara el culto', ['abre OBS'], 10)
    const b = saveShortcut(emptyMemory(), 'prepara el culto', ['abre GOD\'S FAM', 'pon el logo'], 20, true)
    const m = mergeMemory(a, b)
    expect(liveShortcuts(m)).toHaveLength(1)
    expect(liveShortcuts(m)[0].steps).toEqual(["abre GOD'S FAM", 'pon el logo'])
    expect(liveShortcuts(removeShortcut(m, liveShortcuts(m)[0].id, 30))).toHaveLength(0)
  })
  it('reconoce el atajo dicho de cualquier forma, y nada más', () => {
    const m = saveShortcut(emptyMemory(), 'prepara el culto', ['pon una instrumental en YouTube', "abre GOD'S FAM", 'pon el logo', 'prepara OBS'], 1)
    expect(matchShortcut('Oye Sion, ¡prepara el culto!', m)?.phrase).toBe('prepara el culto')
    expect(matchShortcut('Prepara el culto, por favor.', m)?.phrase).toBe('prepara el culto')
    expect(matchShortcut('prepara el culto del domingo que viene', m)).toBeNull()
    const req = shortcutRequest(matchShortcut('prepara el culto', m)!)
    expect(req).toContain('1. pon una instrumental en YouTube')
    expect(req).toContain('4. prepara OBS')
  })
  it('un atajo responde a otras frases, por raras que sean, y se puede cambiar y renombrar', () => {
    let m = saveShortcut(emptyMemory(), 'prepara el culto', ['abre OBS'], 1, true, ['abracadabra', 'Modo domingo'])
    expect(matchShortcut('¡Abracadabra!', m)?.phrase).toBe('prepara el culto')
    expect(matchShortcut('oye sion, modo domingo', m)?.phrase).toBe('prepara el culto')
    // cambiar los pasos conserva el botón y las otras frases
    m = saveShortcut(m, 'prepara el culto', ['abre OBS', 'pon el logo en GOD\'S FAM'], 2)
    const s = liveShortcuts(m)[0]
    expect([s.steps.length, s.button, s.also]).toEqual([2, true, ['abracadabra', 'Modo domingo']])
    // renombrar: el viejo desaparece (también en el otro PC) y se conserva todo lo demás
    m = saveShortcut(m, 'empieza el culto', s.steps, 3, undefined, undefined, 'prepara el culto')
    expect(liveShortcuts(m).map((x) => [x.phrase, x.button, x.also?.length])).toEqual([['empieza el culto', true, 2]])
    expect(matchShortcut('prepara el culto', m)).toBeNull()
    expect(matchShortcut('abracadabra', m)?.phrase).toBe('empieza el culto')
  })
  it('cambiar un atajo hablando tampoco hace sus pasos', () => {
    for (const t of ['cambia el atajo de prepara el culto para que no abra OBS', 'añade al atajo prepara el culto que abra Chrome', 'borra el atajo hora y fecha', 'también cuando diga abracadabra prepara el culto'])
      expect(isTeaching(t), t).toBe(true)
    expect(isTeaching('abracadabra')).toBe(false)
  })
  it('«cuando diga X, haz…» es crear un atajo (no hacerlo ahora)', () => {
    for (const t of ["Cuando diga «prepara el culto», pon una instrumental de adoración en YouTube, abre GOD'S FAM, pon el logo y abre OBS", 'Oye Sion, cuando te diga hora y fecha dime la hora', 'Crea un atajo que se llame buenos días', 'A partir de ahora, cada vez que diga culto abre OBS'])
      expect(isTeaching(t), t).toBe(true)
    for (const t of ['prepara el culto', '¿Cuándo es el culto?', 'pon una instrumental en YouTube', 'dime cuándo digo tonterías'])
      expect(isTeaching(t), t).toBe(false)
  })
  it('el cerebro recibe lo que sabe (para «pon mi canción favorita»)', () => {
    const m = saveShortcut(addFact(emptyMemory(), 'Su canción favorita es Tu Hijo Soy', 1), 'prepara el culto', ['abre OBS'], 2)
    const p = memoryPrompt(m)
    expect(p).toContain('- Su canción favorita es Tu Hijo Soy')
    expect(p).toContain('«prepara el culto»')
    expect(memoryPrompt(emptyMemory())).toBe('')
  })
  it('el cerebro puede apuntar, olvidar y crear atajos', () => {
    expect(extractPlan('ACCIONES: [{"kind":"remember","text":"su canción favorita es Tu Hijo Soy"}]\nDECIR: Apuntado.')?.actions[0]).toEqual({ kind: 'remember', text: 'su canción favorita es Tu Hijo Soy' })
    expect(extractPlan('ACCIONES: [{"kind":"shortcut","phrase":"prepara el culto","steps":["abre OBS","pon el logo en GOD\'S FAM"]}] DECIR: Hecho.')?.actions[0]).toMatchObject({ kind: 'shortcut', phrase: 'prepara el culto' })
    expect(extractPlan('ACCIONES: [{"kind":"shortcut","phrase":"x","steps":[]}]\nDECIR: .')).toBeNull()
  })
})

// Cloudflare de mentira: el almacén (KV) en un Map, con los mismos caminos y respuestas que el de verdad
function fakeCf(opts: { deny?: boolean } = {}) {
  const kv = new Map<string, string>()
  const spaces: { id: string; title: string }[] = []
  const calls: string[] = []
  const f = (async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    calls.push(method + ' ' + url.replace(/^.*\/accounts\/[^/]+/, ''))
    if (opts.deny) return new Response('{"success":false}', { status: 403 })
    if (url.includes('/storage/kv/namespaces?')) return Response.json({ success: true, result: spaces })
    if (url.endsWith('/storage/kv/namespaces') && method === 'POST') {
      const ns = { id: 'ns' + (spaces.length + 1), title: JSON.parse(String(init.body)).title }
      spaces.push(ns)
      return Response.json({ success: true, result: ns })
    }
    const m = url.match(/namespaces\/([^/]+)\/values\/(.+)$/)
    if (m && method === 'PUT') {
      // como el de verdad: solo acepta el formulario con «value» (con texto suelto respondía 404)
      if (!(init.body instanceof FormData)) return new Response('{"success":false}', { status: 404 })
      kv.set(m[1] + '/' + m[2], String(init.body.get('value')))
      return Response.json({ success: true })
    }
    if (m) return kv.has(m[1] + '/' + m[2]) ? new Response(kv.get(m[1] + '/' + m[2])) : new Response('not found', { status: 404 })
    return new Response('?', { status: 400 })
  }) as unknown as typeof fetch
  return { f, kv, calls, spaces }
}
const KEY = { account: 'c'.repeat(32), token: 't'.repeat(40) }

describe('memoria compartida por Cloudflare', () => {
  const dirs: string[] = []
  const tmp = () => {
    const d = mkdtempSync(join(tmpdir(), 'sion-mem-'))
    dirs.push(d)
    return join(d, 'memoria.json')
  }
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))

  it('lo apuntado en un PC aparece en el otro', async () => {
    const cf = fakeCf()
    const casa = new MemoryStore(tmp(), () => KEY, cf.f)
    const iglesia = new MemoryStore(tmp(), () => KEY, cf.f)
    casa.update((m) => addFact(m, 'Su canción favorita es Tu Hijo Soy', 100))
    expect((await casa.sync()).kind).toBe('ok')
    expect(cf.spaces.map((s) => s.title)).toEqual(['sion-memoria']) // crea su almacén una sola vez
    iglesia.update((m) => saveShortcut(m, 'prepara el culto', ['abre OBS'], 200))
    await iglesia.sync()
    await casa.sync()
    expect(liveFacts(iglesia.memory).map((f) => f.text)).toEqual(['Su canción favorita es Tu Hijo Soy'])
    expect(liveShortcuts(casa.memory).map((s) => s.phrase)).toEqual(['prepara el culto'])
    expect(cf.spaces).toHaveLength(1)
  })
  it('sin cambios no vuelve a subir nada', async () => {
    const cf = fakeCf()
    const s = new MemoryStore(tmp(), () => KEY, cf.f)
    s.update((m) => addFact(m, 'dato', 1))
    await s.sync()
    cf.calls.length = 0
    await s.sync()
    expect(cf.calls.filter((c) => c.startsWith('PUT'))).toEqual([])
  })
  it('se guarda en este PC aunque no haya clave, y lo dice', async () => {
    const file = tmp()
    const s = new MemoryStore(file, () => null, fakeCf().f)
    s.update((m) => addFact(m, 'dato sin nube', 1))
    const st = await s.sync()
    expect(st.kind).toBe('off')
    expect(JSON.parse(readFileSync(file, 'utf8')).facts[0].text).toBe('dato sin nube')
    expect(liveFacts(new MemoryStore(file, () => null).memory)[0].text).toBe('dato sin nube') // sigue al reabrir
  })
  it('si la clave no tiene permiso para el almacén, lo explica', async () => {
    const s = new MemoryStore(tmp(), () => KEY, fakeCf({ deny: true }).f)
    const st = await s.sync()
    expect(st).toMatchObject({ kind: 'error', why: PERM })
  })
  it('sin Internet no se pierde nada y lo dice claro', async () => {
    const off = (async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch
    const s = new MemoryStore(tmp(), () => KEY, off)
    s.update((m) => addFact(m, 'dato', 1))
    const st = await s.sync()
    expect(st.kind).toBe('error')
    expect(st.kind === 'error' && st.why).toMatch(/Sin Internet/)
    expect(liveFacts(s.memory)).toHaveLength(1)
  })
})
