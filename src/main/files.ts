/**
 * Archivos para S.I.O.N.: buscar SOLO en las carpetas del usuario (Documentos, Escritorio, Descargas, Imágenes,
 * Música, Vídeos) y sacar el texto de PDF (OCR de Windows), Word (.docx) y texto plano. Nunca escribe ni borra.
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import { extname, join, basename } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import type { FileType, Where } from '@shared/commands'

export const TYPE_EXT: Record<Exclude<FileType, 'cualquiera'>, string[]> = {
  pdf: ['.pdf'],
  imagen: ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp', '.heic', '.tif', '.tiff'],
  documento: ['.docx', '.doc', '.odt', '.rtf', '.pdf', '.txt', '.md'],
  hoja: ['.xlsx', '.xls', '.ods', '.csv'],
  presentacion: ['.pptx', '.ppt', '.odp', '.key'],
  video: ['.mp4', '.mov', '.mkv', '.avi', '.wmv', '.webm', '.m4v'],
  audio: ['.mp3', '.wav', '.m4a', '.flac', '.ogg', '.aac', '.wma'],
  texto: ['.txt', '.md', '.csv', '.log', '.json', '.xml', '.html']
}

export interface FoundFile {
  path: string
  name: string
  mtime: number
  size: number
  score: number
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim()
const SKIP = /^(\.|\$|node_modules$|appdata$|__pycache__$|\.git$|thumbs\.db$|desktop\.ini$)/i
const STOP = new Set(['el', 'la', 'los', 'las', 'de', 'del', 'un', 'una', 'archivo', 'documento', 'pdf', 'foto', 'imagen', 'que', 'se', 'llama', 'mi', 'mis'])

/** Puntuación del nombre: qué parte de las palabras pedidas aparece (también por el principio de la palabra). */
export function nameScore(query: string, fileName: string): number {
  const words = norm(query)
    .split(' ')
    .filter((w) => w && !STOP.has(w))
  if (!words.length) return 1
  const name = norm(fileName.replace(/\.[^.]+$/, ''))
  const parts = name.split(' ')
  let hit = 0
  for (const w of words) {
    if (name.includes(w)) hit += 1
    else if (w.length >= 4 && parts.some((p) => p.startsWith(w.slice(0, 4)))) hit += 0.6
  }
  return hit / words.length
}

export interface FindOpts {
  roots: string[]
  name?: string
  type?: FileType
  recent?: boolean
  limit?: number
  /** máx. de entradas recorridas y de tiempo (para no bloquear con carpetas enormes) */
  maxEntries?: number
  maxMs?: number
}

export async function findFiles(o: FindOpts): Promise<{ files: FoundFile[]; truncated: boolean }> {
  const exts = o.type && o.type !== 'cualquiera' ? new Set(TYPE_EXT[o.type]) : null
  const maxEntries = o.maxEntries ?? 40_000
  const t0 = Date.now()
  const found: FoundFile[] = []
  const queue: { dir: string; depth: number }[] = o.roots.map((dir) => ({ dir, depth: 0 }))
  const seen = new Set<string>()
  let n = 0
  let truncated = false
  while (queue.length) {
    if (n > maxEntries || Date.now() - t0 > (o.maxMs ?? 5000)) {
      truncated = true
      break
    }
    const { dir, depth } = queue.shift()!
    if (seen.has(dir.toLowerCase())) continue
    seen.add(dir.toLowerCase())
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of entries) {
      n++
      if (SKIP.test(e.name)) continue
      const p = join(dir, e.name)
      if (e.isDirectory()) {
        if (depth < 6) queue.push({ dir: p, depth: depth + 1 })
        continue
      }
      if (!e.isFile()) continue
      if (exts && !exts.has(extname(e.name).toLowerCase())) continue
      const score = o.name ? nameScore(o.name, e.name) : 1
      if (score < 0.5) continue
      found.push({ path: p, name: e.name, mtime: 0, size: 0, score })
    }
  }
  // fechas solo de los candidatos (stat de miles de archivos sería lento)
  const top = found.sort((a, b) => b.score - a.score).slice(0, 300)
  await Promise.all(
    top.map(async (f) => {
      try {
        const s = await stat(f.path)
        f.mtime = s.mtimeMs
        f.size = s.size
      } catch {
        /* sin permiso: se queda sin fecha */
      }
    })
  )
  top.sort((a, b) => (o.recent || !o.name ? b.mtime - a.mtime : b.score - a.score || b.mtime - a.mtime))
  return { files: top.slice(0, o.limit ?? 8), truncated }
}

/** Carpetas del usuario. `todo` = todas. */
export function rootsFor(where: Where | undefined, paths: Record<Exclude<Where, 'todo'>, string>): string[] {
  if (!where || where === 'todo') return Object.values(paths)
  return [paths[where]]
}

// ---- texto de documentos ----

/** Lee un archivo de un .zip (para .docx) sin dependencias: directorio central + inflate. */
function unzipEntry(buf: Buffer, wanted: string): Buffer | null {
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--)
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  if (eocd < 0) return null
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  for (let k = 0; k < count && p + 46 <= buf.length; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) return null
    const method = buf.readUInt16LE(p + 10)
    const csize = buf.readUInt32LE(p + 20)
    const nlen = buf.readUInt16LE(p + 28)
    const xlen = buf.readUInt16LE(p + 30)
    const clen = buf.readUInt16LE(p + 32)
    const off = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nlen)
    if (name === wanted) {
      const lnlen = buf.readUInt16LE(off + 26)
      const lxlen = buf.readUInt16LE(off + 28)
      const data = buf.subarray(off + 30 + lnlen + lxlen, off + 30 + lnlen + lxlen + csize)
      return method === 0 ? data : method === 8 ? inflateRawSync(data) : null
    }
    p += 46 + nlen + xlen + clen
  }
  return null
}

const XML_ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
export function docxText(buf: Buffer): string | null {
  const xml = unzipEntry(buf, 'word/document.xml')
  if (!xml) return null
  return xml
    .toString('utf8')
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<\/w:p>|<w:br\/>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|apos);/g, (_m, e: string) => XML_ENT[e])
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export const READABLE = ['.pdf', '.docx', '.txt', '.md', '.csv', '.log', '.json', '.xml', '.html', '.rtf']

/** Texto de un documento. El PDF lo lee el OCR de Windows (función `pdf` inyectada). */
export async function documentText(path: string, pdf: (p: string) => Promise<{ text: string; pages: number; read: number }>): Promise<{ text: string; note: string }> {
  const ext = extname(path).toLowerCase()
  if (ext === '.pdf') {
    const r = await pdf(path)
    return { text: r.text, note: r.read < r.pages ? `He leído las primeras ${r.read} de ${r.pages} páginas.` : '' }
  }
  const buf = await readFile(path)
  if (ext === '.docx') {
    const t = docxText(buf)
    if (t === null) throw new Error(`No he podido abrir «${basename(path)}» como Word.`)
    return { text: t, note: '' }
  }
  if (ext === '.rtf')
    return {
      text: buf
        .toString('latin1')
        .replace(/\\par[d]?/g, '\n')
        .replace(/\\'([0-9a-f]{2})/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16)))
        .replace(/\\[a-z]+-?\d* ?|[{}]/gi, '')
        .trim(),
      note: ''
    }
  return { text: buf.toString('utf8').replace(/^\uFEFF/, ''), note: '' }
}
