import { join } from 'node:path'
import { BrowserWindow, screen } from 'electron'
import { isActive, type OverlayState } from '@shared/overlay'

/**
 * Esfera flotante (como en GOD'S FAM): cuando S.I.O.N. se activa y su ventana NO está delante, la esfera y el tinte
 * salen encima de todo en la pantalla de S.I.O.N. Transparente, sin marco, no coge el foco ni recibe clics.
 * Solo se crea la primera vez que hace falta y solo se ve mientras S.I.O.N. está activo.
 */
export class FloatHost {
  private win: BrowserWindow | null = null
  private ready = false
  private last: OverlayState | null = null
  private hideTimer: NodeJS.Timeout | null = null

  constructor(private control: () => BrowserWindow | null) {}

  private ensure(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win
    const win = new BrowserWindow({
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      title: 'S.I.O.N.',
      webPreferences: { preload: join(__dirname, '../preload/float.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: false }
    })
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setIgnoreMouseEvents(true)
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.webContents.on('render-process-gone', () => {
      if (this.win === win) this.win = null
    })
    win.webContents.once('did-finish-load', () => {
      this.ready = true
      if (this.last) win.webContents.send('float:state', this.last)
    })
    this.ready = false
    if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/float.html`)
    else void win.loadFile(join(__dirname, '../renderer/float.html'))
    this.win = win
    return win
  }

  update(s: OverlayState): void {
    this.last = s
    const ctl = this.control()
    const want = s.show && isActive(s.mode) && !!ctl && !ctl.isDestroyed() && !ctl.isFocused()
    if (!want && !this.win) return
    const win = this.ensure()
    if (this.ready) win.webContents.send('float:state', s)
    if (want) {
      if (this.hideTimer) clearTimeout(this.hideTimer)
      this.hideTimer = null
      if (!win.isVisible()) {
        win.setBounds(screen.getDisplayMatching(ctl!.getBounds()).workArea)
        win.showInactive()
        win.setAlwaysOnTop(true, 'screen-saver')
      }
    } else if (win.isVisible() && !this.hideTimer) {
      // deja terminar el fundido de salida
      this.hideTimer = setTimeout(() => {
        this.hideTimer = null
        if (this.win && !this.win.isDestroyed()) this.win.hide()
      }, 450)
    }
  }

  /** La ventana principal ganó o perdió el foco. */
  refresh(): void {
    if (this.last) this.update(this.last)
  }

  close(): void {
    if (this.hideTimer) clearTimeout(this.hideTimer)
    const w = this.win
    this.win = null
    if (w && !w.isDestroyed()) w.destroy()
  }
}
