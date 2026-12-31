import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, deflateRawSync } from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'
import { docxText, documentText, findFiles, nameScore } from '../../src/main/files'
import { extractPlan } from '@shared/commands'
import { fixMojibake } from '../../src/main/actions'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))

/** .zip mínimo (deflate) para fabricar un .docx de prueba */
function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = []
  const central: Buffer[] = []
  let off = 0
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text, 'utf8')
    const data = deflateRawSync(raw)
    const n = Buffer.from(name)
    const h = Buffer.alloc(30)
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8)
    h.writeUInt32LE(crc32(raw), 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10)
    c.writeUInt32LE(crc32(raw), 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42)
    parts.push(h, n, data)
    central.push(c, n)
    off += 30 + n.length + data.length
  }
  const cd = Buffer.concat(central)
  const e = Buffer.alloc(22)
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(central.length / 2, 8); e.writeUInt16LE(central.length / 2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16)
  return Buffer.concat([...parts, cd, e])
}

describe('archivos', () => {
  it('puntúa por palabras del nombre, sin acentos', () => {
    expect(nameScore('horario del culto', 'Horario-Culto-Domingo.pdf')).toBe(1)
    expect(nameScore('informe anual', 'informe_anual_2026.docx')).toBe(1)
    expect(nameScore('boda', 'IMG_2031.jpg')).toBe(0)
    expect(nameScore('canciones', 'Cancionero navidad.pdf')).toBeGreaterThanOrEqual(0.5) // «canc…»
  })

  it('busca por tipo, nombre y los más recientes, sin salir de las carpetas dadas', async () => {
    const d = mkdtempSync(join(tmpdir(), 'sion-files-'))
    dirs.push(d)
    mkdirSync(join(d, 'Descargas', 'sub'), { recursive: true })
    mkdirSync(join(d, 'node_modules'), { recursive: true })
    writeFileSync(join(d, 'Descargas', 'Horario del culto.pdf'), 'x')
    writeFileSync(join(d, 'Descargas', 'sub', 'factura luz.pdf'), 'x')
    writeFileSync(join(d, 'Descargas', 'foto.jpg'), 'x')
    writeFileSync(join(d, 'node_modules', 'horario.pdf'), 'x')
    utimesSync(join(d, 'Descargas', 'sub', 'factura luz.pdf'), new Date(), new Date())
    utimesSync(join(d, 'Descargas', 'Horario del culto.pdf'), new Date(2020, 0, 1), new Date(2020, 0, 1))
    const all = await findFiles({ roots: [join(d, 'Descargas')], type: 'pdf' })
    expect(all.files.map((f) => f.name)).toEqual(['factura luz.pdf', 'Horario del culto.pdf']) // el más reciente primero
    const one = await findFiles({ roots: [d], name: 'horario culto', type: 'pdf' })
    expect(one.files.map((f) => f.name)).toEqual(['Horario del culto.pdf']) // node_modules no se mira
  })

  it('saca el texto de un Word (.docx) sin dependencias', async () => {
    const xml = '<w:document><w:body><w:p><w:r><w:t>Culto del domingo</w:t></w:r></w:p><w:p><w:r><w:t>Empieza a las 11 &amp; termina a la 1</w:t></w:r></w:p></w:body></w:document>'
    const buf = zip({ '[Content_Types].xml': '<Types/>', 'word/document.xml': xml })
    expect(docxText(buf)).toBe('Culto del domingo\nEmpieza a las 11 & termina a la 1')
    const d = mkdtempSync(join(tmpdir(), 'sion-docx-'))
    dirs.push(d)
    writeFileSync(join(d, 'a.docx'), buf)
    expect((await documentText(join(d, 'a.docx'), async () => ({ text: '', pages: 0, read: 0 }))).text).toContain('11 & termina')
  })

  it('repara el nombre del wifi que Windows entrega mal', () => {
    expect(fixMojibake('JesÃºs te ama!!!')).toBe('Jesús te ama!!!')
    expect(fixMojibake('Casa Peña')).toBe('Casa Peña')
    expect(fixMojibake('MOVISTAR_1A2B')).toBe('MOVISTAR_1A2B')
  })

  it('el cerebro solo puede pedir acciones del catálogo nuevo bien formadas', () => {
    expect(extractPlan('ACCIONES: [{"kind":"find","type":"pdf","where":"descargas","recent":true}]\nDECIR: Busco.')?.actions).toEqual([{ kind: 'find', type: 'pdf', where: 'descargas', recent: true }])
    expect(extractPlan('ACCIONES: [{"kind":"setting","name":"brillo","value":40}]\nDECIR: ok')?.actions).toEqual([{ kind: 'setting', name: 'brillo', value: 40 }])
    expect(extractPlan('ACCIONES: [{"kind":"find","where":"C:/Windows"}]\nDECIR: ok')).toBeNull() // carpeta fuera de la lista
    expect(extractPlan('ACCIONES: [{"kind":"setting","name":"registro","value":"on"}]\nDECIR: ok')).toBeNull()
  })
})
