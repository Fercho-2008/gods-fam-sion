import { DatabaseSync } from 'node:sqlite'

/**
 * Registro de acciones de S.I.O.N.: qué se hizo, cuándo, con qué veredicto del guardián y con qué resultado.
 * Se guarda en SQLite local (%APPDATA%\GodsFamSion\sion.db). Nunca se borra solo: el usuario lo consulta en «Historial».
 */
export interface LoggedAction {
  id: number
  at: string
  action: string
  detail: string
  verdict: 'allow' | 'confirm' | 'double-confirm' | 'deny'
  approvedBy: 'auto' | 'user' | 'none'
  result: 'ok' | 'error' | 'cancelled' | 'pending'
  message: string
}

export class ActionLog {
  private db: DatabaseSync
  constructor(file: string) {
    this.db = new DatabaseSync(file)
    this.db.exec(`CREATE TABLE IF NOT EXISTS actions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      action TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      verdict TEXT NOT NULL,
      approved_by TEXT NOT NULL,
      result TEXT NOT NULL,
      message TEXT NOT NULL DEFAULT ''
    )`)
  }

  add(a: Omit<LoggedAction, 'id' | 'at'> & { at?: string }): number {
    const r = this.db
      .prepare('INSERT INTO actions (at, action, detail, verdict, approved_by, result, message) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(a.at ?? new Date().toISOString(), a.action, a.detail, a.verdict, a.approvedBy, a.result, a.message)
    return Number(r.lastInsertRowid)
  }

  finish(id: number, result: LoggedAction['result'], message = ''): void {
    this.db.prepare('UPDATE actions SET result = ?, message = ? WHERE id = ?').run(result, message, id)
  }

  recent(limit = 100): LoggedAction[] {
    const rows = this.db.prepare('SELECT id, at, action, detail, verdict, approved_by AS approvedBy, result, message FROM actions ORDER BY id DESC LIMIT ?').all(limit)
    return rows as unknown as LoggedAction[]
  }

  close(): void {
    this.db.close()
  }
}
