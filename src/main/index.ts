import { app, BrowserWindow, ipcMain, safeStorage, session, shell } from 'electron'
import { EDGE_TTS_PIN } from '@shared/voice'
import { transcribe } from './voice/ears'
import { Tts } from './voice/tts'
import { FloatHost } from './floatHost'
import { createSplash, SPLASH_MIN_MS } from './splash'
import { initApps, loadStoreApps } from './apps'
import { makeCommands } from './commands'
import { Notes } from './notes'
import { SionMonitor } from './monitor'
import { extractPlan, parseCommand, parseCompound } from '@shared/commands'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { PROVIDERS, nextProvider, type ProviderId } from '@shared/brains'
import { countRequest, parseSettings, today, type Settings } from '@shared/settings'
import { ActionLog } from './actionLog'
import { chat, checkKey, type Quota } from './brain'
import { dataDir } from './paths'
import { SecretStore } from './secrets'
import { VERSION } from './version'

/** Una sola instancia: si ya está abierto, se enfoca esa ventana. */
if (!app.requestSingleInstanceLock()) app.quit()

let win: BrowserWindow | null = null
let log: ActionLog | null = null
let secrets: SecretStore
let settings: Settings
let settingsFile = ''

const ProviderZ = z.enum(['nvidia', 'gemini', 'groq'])
const HistoryZ = z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(20_000) })).max(200)

function saveSettings(): void {
  const tmp = settingsFile + '.tmp'
  writeFileSync(tmp, JSON.stringify(settings, null, 1))
  renameSync(tmp, settingsFile)
}

/** Lo que cada proveedor dijo que queda en su última respuesta (Groq lo dice; Gemini y NVIDIA no). */
const quotas: Partial<Record<ProviderId, Quota>> = {}

function brainStatus() {
  const day = today()
  return {
    active: settings.brain.active,
    order: settings.brain.order,
    providers: (Object.keys(PROVIDERS) as ProviderId[]).map((id) => ({
      id,
      name: PROVIDERS[id].name,
      keyUrl: PROVIDERS[id].keyUrl,
      hint: secrets.hint(id),
      model: settings.brain.models[id] ?? null,
      today: settings.usage.day === day ? (settings.usage.n[id] ?? 0) : 0,
      quota: quotas[id] ?? null
    }))
  }
}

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
  win.removeMenu() // sin la barra «File Edit View Window» de Electron (en inglés y sin uso)
  // pantalla de inicio (como GOD'S FAM): se ve al menos SPLASH_MIN_MS; SION_NO_SPLASH=1 la quita (pruebas)
  const splash = process.env.SION_NO_SPLASH ? null : createSplash(join(__dirname, '../../resources'), join(__dirname, '../renderer'))
  const t0 = Date.now()
  win.once('ready-to-show', () => {
    const wait = splash ? Math.max(0, SPLASH_MIN_MS - (Date.now() - t0)) : 0
    setTimeout(() => {
      win?.show()
      if (splash && !splash.isDestroyed()) splash.close()
    }, wait)
  })
  // la interfaz no navega fuera: los enlaces https se abren en el navegador del sistema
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
  secrets = new SecretStore(join(dir, 'keys.json'), {
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: (t) => safeStorage.encryptString(t),
    decrypt: (b) => safeStorage.decryptString(b)
  })
  settingsFile = join(dir, 'settings.json')
  settings = parseSettings(existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, 'utf8')) : {})
  // modelos de NVIDIA que en la cuenta gratuita tardan más de 15 s: se pasa al que contesta en <1 s
  if (/^(minimaxai|z-ai|moonshotai)\//.test(settings.brain.models.nvidia ?? '')) {
    settings.brain.models.nvidia = 'nvidia/nemotron-3-ultra-550b-a55b'
    saveSettings()
  }

  ipcMain.handle('app:info', () => ({ version: VERSION, dataDir: dir, userName: settings.userName }))

  // ---- tope del 10 % ----
  const monitor = new SionMonitor((s, entered) => {
    const names = { cpu: 'procesador', ram: 'memoria', gpu: 'gráfica' }
    log?.add({
      action: 'system.cap',
      detail: entered ? `modo ahorro: más del ${s.limit} % de ${s.over.map((k) => names[k]).join(' y ')}` : 'vuelve al modo normal',
      verdict: 'allow',
      approvedBy: 'auto',
      result: 'ok',
      message: `procesador ${s.avg.cpu?.toFixed(1)} % · memoria ${s.avg.ram?.toFixed(1)} % · gráfica ${s.avg.gpu === null ? 'sin medir' : s.avg.gpu.toFixed(1) + ' %'}`
    })
  })
  monitor.start()
  app.on('before-quit', () => monitor.stop())
  ipcMain.handle('cap:get', () => monitor.state)
  ipcMain.handle('log:recent', () => log?.recent(50) ?? [])
  ipcMain.handle('brain:status', () => brainStatus())

  // guardar una clave: primero se comprueba con el proveedor; solo si vale se guarda (cifrada)
  ipcMain.handle('brain:setKey', async (_e, idRaw: unknown, keyRaw: unknown) => {
    const id = ProviderZ.parse(idRaw)
    const key = z.string().min(8).max(400).parse(keyRaw).trim()
    const r = await checkKey(id, key)
    if (!r.ok) return { ok: false, error: r.error }
    secrets.set(id, key)
    settings.brain.models[id] = r.model
    // la primera clave que se guarda pasa a ser el cerebro en uso (el usuario no ha elegido otro con clave)
    if (!secrets.has(settings.brain.active)) settings.brain.active = id
    saveSettings()
    return { ok: true, model: r.model, status: brainStatus() }
  })
  ipcMain.handle('brain:removeKey', (_e, idRaw: unknown) => {
    const id = ProviderZ.parse(idRaw)
    secrets.remove(id)
    delete settings.brain.models[id]
    saveSettings()
    return brainStatus()
  })
  ipcMain.handle('brain:setActive', (_e, idRaw: unknown) => {
    settings.brain.active = ProviderZ.parse(idRaw)
    saveSettings()
    return brainStatus()
  })

  ipcMain.handle('brain:chat', async (_e, histRaw: unknown) => {
    const history = HistoryZ.parse(histRaw)
    if (settings.voice.speak) tts.warm() // la voz arranca mientras el cerebro piensa
    const id = settings.brain.active
    const key = secrets.get(id)
    const model = settings.brain.models[id]
    if (!key || !model) {
      const alt = nextProvider(settings.brain.order, id, (p) => secrets.has(p))
      return { ok: false, error: `No hay clave de ${PROVIDERS[id].name}. Póngala en Ajustes.`, suggest: alt }
    }
    settings = countRequest(settings, id)
    saveSettings()
    const r = await chat(id, key, model, history)
    if (r.quota) quotas[id] = r.quota
    if (r.ok) {
      // ¿el cerebro propone acciones? Solo las del catálogo, validadas, y cada una pasa por el guardián
      const plan = extractPlan(r.text)
      if (plan) {
        try {
          const cmd = await commands.runMany(plan.actions, plan.say ? [plan.say] : [])
          return { ...r, text: plan.say, provider: id, cmd }
        } catch (e) {
          return { ...r, text: 'No he podido hacerlo: ' + (e instanceof Error ? e.message : String(e)).slice(0, 200), provider: id }
        }
      }
      // si se le escapó el formato a medias, no se enseña el JSON
      return { ...r, text: r.text.replace(/ACCIONES:[\s\S]*?(\n|$)/, '').replace(/^DECIR:\s*/m, '').trim() || 'Hecho.', provider: id }
    }
    // no se cambia de proveedor solo: se PROPONE otro y el usuario decide
    return { ...r, suggest: nextProvider(settings.brain.order, id, (p) => secrets.has(p)) }
  })

  // ---- voz y oído ----
  const tts = new Tts(join(dir, 'voz'), join(app.getAppPath(), 'resources', 'voz', 'sion_voz.py'))
  app.on('before-quit', () => tts.stop())
  ipcMain.handle('voice:status', () => ({ ...tts.status(), speak: settings.voice.speak, ears: secrets.has('groq') }))
  ipcMain.handle('voice:prepare', async () => {
    const r = await tts.prepare()
    log?.add({ action: 'voice.prepare', detail: EDGE_TTS_PIN, verdict: 'confirm', approvedBy: 'user', result: r.ready ? 'ok' : 'error', message: r.detail })
    return { ...r, speak: settings.voice.speak, ears: secrets.has('groq') }
  })
  ipcMain.handle('voice:setSpeak', (_e, on: unknown) => {
    settings.voice.speak = z.boolean().parse(on)
    saveSettings()
    return settings.voice.speak
  })
  ipcMain.handle('voice:speak', async (_e, textRaw: unknown) => {
    const r = await tts.speak(z.string().min(1).max(1000).parse(textRaw))
    return r.ok ? { ok: true, mp3: new Uint8Array(r.mp3) } : r
  })
  ipcMain.handle('ears:transcribe', async (_e, audioRaw: unknown, mimeRaw: unknown) => {
    const audio = z.instanceof(Uint8Array).parse(audioRaw)
    if (audio.byteLength > 20 * 1024 * 1024) return { ok: false, error: 'Grabación demasiado larga.' }
    const key = secrets.get('groq')
    if (!key) return { ok: false, error: 'El oído usa Groq: ponga su clave de Groq en Ajustes.' }
    settings = countRequest(settings, 'groq')
    saveSettings()
    return transcribe(audio, z.string().max(80).parse(mimeRaw), key)
  })

  // ---- órdenes simples sin IA (abrir, cerrar, colocar, volumen, hora) ----
  initApps(dir, join(app.getAppPath(), 'resources'))
  setTimeout(() => void loadStoreApps(), 8000) // en segundo plano, cuando ya ha arrancado
  const commands = makeCommands({
    notes: Notes.inDocuments(process.env.GODSFAMSION_DATA_DIR ? join(dir, 'documentos') : app.getPath('documents')),
    log: () => log,
    approved: () => settings.approved,
    remember: (k) => {
      if (!settings.approved.includes(k)) settings.approved.push(k)
      saveSettings()
    },
    ownPids: () => app.getAppMetrics().map((m) => m.pid)
  })
  ipcMain.handle('cmd:run', async (_e, textRaw: unknown) => {
    const text = z.string().max(500).parse(textRaw)
    const many = parseCompound(text)
    const cmd = many ? null : parseCommand(text)
    if (!many && !cmd) return { handled: false }
    try {
      return many ? await commands.runMany(many) : await commands.run(cmd!)
    } catch (e) {
      return { handled: true, ok: false, say: 'No he podido hacerlo: ' + (e instanceof Error ? e.message : String(e)).slice(0, 200) }
    }
  })
  ipcMain.handle('cmd:answer', (_e, id: unknown, yes: unknown, remember: unknown) => commands.answer(z.string().parse(id), z.boolean().parse(yes), z.boolean().parse(remember)))

  // ---- «Oye Sion» ----
  const modelFile = join(app.getAppPath(), 'resources', 'sion', 'modelo-es.tar.gz')
  ipcMain.handle('wake:get', () => ({ enabled: settings.wake.enabled, model: existsSync(modelFile) }))
  ipcMain.handle('wake:set', (_e, on: unknown) => {
    settings.wake.enabled = z.boolean().parse(on)
    saveSettings()
    log?.add({ action: 'device.microphone', detail: 'Oye Sion ' + (settings.wake.enabled ? 'encendido' : 'apagado'), verdict: 'confirm', approvedBy: 'user', result: 'ok', message: '' })
    return { enabled: settings.wake.enabled, model: existsSync(modelFile) }
  })
  ipcMain.handle('wake:model', () => (existsSync(modelFile) ? new Uint8Array(readFileSync(modelFile)) : null))

  // ---- esfera emergente y tinte ----
  const float = new FloatHost(() => win)
  const OrbZ = z.object({ show: z.boolean(), tint: z.number().min(0.3).max(1.6), size: z.number().int().min(160).max(400), showText: z.boolean(), textSize: z.number().int().min(11).max(26) })
  ipcMain.handle('orb:get', () => settings.orb)
  ipcMain.handle('orb:set', (_e, raw: unknown) => {
    settings.orb = OrbZ.parse(raw)
    saveSettings()
    return settings.orb
  })
  const OverlayZ = z.object({ mode: z.enum(['idle', 'listening', 'transcribing', 'thinking', 'speaking']), text: z.string().max(200), level: z.number().min(0).max(1) })
  ipcMain.on('overlay:state', (e, raw: unknown) => {
    if (e.sender !== win?.webContents) return
    const r = OverlayZ.safeParse(raw)
    if (r.success) float.update({ ...r.data, ...settings.orb })
  })
  app.on('browser-window-focus', () => float.refresh())
  app.on('browser-window-blur', () => setTimeout(() => float.refresh(), 50))
  app.on('before-quit', () => float.close())

  // micrófono: solo audio y solo para la propia ventana (se graba mientras el usuario pulsa «Hablar»)
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => {
    const own = wc === win?.webContents
    const audioOnly = permission === 'media' && 'mediaTypes' in details && (details.mediaTypes ?? []).every((t) => t === 'audio')
    cb(own && audioOnly)
  })

  createWindow()
})

app.on('window-all-closed', () => {
  log?.close()
  app.quit()
})
