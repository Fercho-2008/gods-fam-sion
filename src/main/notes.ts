/**
 * Notas de S.I.O.N.: un archivo de texto normal en Documentos\S.I.O.N\Notas.txt (se abre con el Bloc de notas).
 * Cada nota en una línea, con la fecha delante. Solo se AÑADE: S.I.O.N. nunca borra ni cambia notas.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export class Notes {
  constructor(readonly file: string) {}

  static inDocuments(documents: string): Notes {
    // sin punto final: Windows lo quita de los nombres de carpeta
    return new Notes(join(documents, 'S.I.O.N', 'Notas.txt'))
  }

  /** Crea el archivo si no existe (BOM UTF-8: el Bloc de notas antiguo muestra bien las tildes). */
  ensure(): void {
    mkdirSync(join(this.file, '..'), { recursive: true })
    if (!existsSync(this.file)) writeFileSync(this.file, '\ufeffNotas de S.I.O.N.\r\n\r\n', 'utf8')
  }

  add(text: string, now = new Date()): void {
    this.ensure()
    const stamp = now.toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    appendFileSync(this.file, `[${stamp}] ${text.replace(/\s*\r?\n\s*/g, ' ').trim()}\r\n`, 'utf8')
  }

  /** Últimas notas (más recientes al final). */
  last(n = 5): string[] {
    if (!existsSync(this.file)) return []
    return readFileSync(this.file, 'utf8')
      .split(/\r?\n/)
      .filter((l) => /^\[\d/.test(l))
      .slice(-n)
  }
}
