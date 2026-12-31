import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ActionLog } from './actionLog'
import { dataDir } from './paths'
import { VERSION } from './version'

/** Una sola instancia: si ya está abierto, se enfoca esa ventana. */
if (!app.requestSingleInstanceLock()) app.quit()

let win: BrowserWindow | null = null
let log: ActionLog | null = null

function createWindow(): void {
  win = new BrowserWindow({
    width: 1400,
    height: 820,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#06080b',
    title: "GOD'S FAM SION",
    icon: join(__dirname, '../../resources/icon.png'),
    show: false,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, sandbox: true, nodeIntegration: false }
  })
  win.once('ready-to-show', () => win?.show())
  // nada de navegar fuera de la app: los enlaces se abren en el navegador del sistema
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://') && !url.startsWith(process.env.ELECTRON_RENDERER_URL ?? '\0')) e.preventDefault()
  })
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore()
    win.focus()
  }
})

app.whenReady().then(() => {
  const dir = dataDir()
  mkdirSync(dir, { recursive: true })
  log = new ActionLog(join(dir, 'sion.db'))
  ipcMain.handle('app:info', () => ({ version: VERSION, dataDir: dir }))
  ipcMain.handle('log:recent', () => log?.recent(50) ?? [])
  createWindow()
})

app.on('window-all-closed', () => {
  log?.close()
  app.quit()
})
