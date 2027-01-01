import { describe, expect, it } from 'vitest'
import { bibleVersion, parsePassage, readPassage } from '../../src/main/bibleweb'
import { extractPlan, parseGf } from '@shared/commands'

// misma estructura que la página de BibleGateway (1-1-2027), con texto inventado: el texto bíblico real tiene derechos
const PAGE = `<div class="dropdown-display-text">Deuteronomio 28:1-3</div>
<div class="passage-text"><div class='passage-content passage-class-0'><div class="version-TLA result-text-style-normal text-html">
 <h3><span class="text Deut-28-1">Título de la sección</span></h3><p class="chapter-2"><span class="text Deut-28-1"><span class="chapternum">28 </span>Primera frase,</span></p>
 <p><span class="text Deut-28-1">sigue el uno<sup class="footnote" data-fn="#fes-TLA-1a">[<a href="#fes">a</a>]</sup> &laquo;con comillas&raquo;,</span> <span class="text Deut-28-2"><sup class="versenum">2 </sup>el dos &amp; más:</span></p>
 <p><span class="text Deut-28-3"><sup class="versenum">3 </sup>»el tres.</span></p> <a class="full-chap-link" href="/x">Read full chapter</a>
<div class="footnotes"><h4>Footnotes</h4><ol><li>nota que no se lee</li></ol></div></div></div></div>`

describe('leer la Biblia de Internet', () => {
  it('saca solo el texto: sin título, números de versículo ni notas', () => {
    const p = parsePassage(PAGE)!
    expect(p.ref).toBe('Deuteronomio 28:1-3')
    expect(p.text).toBe('Primera frase, sigue el uno «con comillas», el dos & más: »el tres.')
    expect(p.text).not.toMatch(/Título|nota que|28 |\b2 |\[a\]/)
  })
  it('una página sin pasaje (libro mal escrito) no da texto', () => {
    expect(parsePassage('<html><div class="search-results">nada</div></html>')).toBeNull()
  })
  it('traducciones como las dice el usuario', () => {
    expect(bibleVersion('TLA').code).toBe('TLA')
    expect(bibleVersion('rvr 60').code).toBe('RVR1960')
    expect(bibleVersion('Reina Valera').code).toBe('RVR1960')
    expect(bibleVersion('dios habla hoy').code).toBe('DHH')
    expect(bibleVersion(undefined).code).toBe('RVR1960')
  })
  it('lee con la traducción pedida y lo dice', async () => {
    let asked = ''
    const f = (async (url: string) => {
      asked = url
      return new Response(PAGE, { status: 200 })
    }) as unknown as typeof fetch
    const r = await readPassage('Deuteronomio 28:1-3', 'TLA', f)
    expect(asked).toContain('search=Deuteronomio%2028%3A1-3&version=TLA')
    expect(r.ok).toBe(true)
    expect(r.say).toMatch(/^Deuteronomio 28:1-3, Traducción en Lenguaje Actual\. Primera frase/)
  })
  it('sin Internet lo dice claro', async () => {
    const f = (async () => {
      throw new Error('offline')
    }) as unknown as typeof fetch
    expect((await readPassage('Juan 3:16', undefined, f)).say).toMatch(/Internet/)
  })
})

describe('órdenes de leer (su conversación del 1-1-2027)', () => {
  it('«Lee Deuteronomio 28, del 1 al 15, en TLA» se lee de Internet, no en GOD\'S FAM', () => {
    expect(parseGf('Lee Deuteronomio 28, del 1 al 15, en TLA.')).toEqual({ kind: 'bible', ref: 'Deuteronomio 28:1-15', version: 'tla' })
    expect(parseGf('léeme Juan 3:16')).toEqual({ kind: 'bible', ref: 'Juan 3:16' })
    expect(parseGf('lee primera de corintios 13 del 4 al 7')).toEqual({ kind: 'bible', ref: '1 Corintios 13:4-7' })
    expect(parseGf('qué dice el salmo veintitrés')).not.toEqual(expect.objectContaining({ kind: 'gf' }))
    expect(parseGf('lee Deuteronomio 18')).toEqual({ kind: 'bible', ref: 'Deuteronomio 18' })
  })
  it('proyectar sigue yendo a GOD\'S FAM', () => {
    expect(parseGf('proyecta Juan 3:16')).toEqual(expect.objectContaining({ kind: 'gf' }))
  })
  it('ACCIONES y DECIR en la misma línea se entienden (antes no hacía nada)', () => {
    expect(extractPlan('ACCIONES: [{"kind":"date"}]  DECIR: Le consulto el calendario, señor.')).toEqual({ actions: [{ kind: 'date' }], say: 'Le consulto el calendario, señor.' })
    expect(extractPlan('ACCIONES: [{"kind":"bible","ref":"Juan 3:16"}]\nDECIR: Se lo leo.')?.actions).toEqual([{ kind: 'bible', ref: 'Juan 3:16' }])
  })
})
