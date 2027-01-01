import { contextBridge, ipcRenderer } from 'electron'
import type { ProviderId } from '../shared/brains'
import type { Proposal, Skill } from '../shared/skills'
export type SkillsView = { skills: Skill[]; proposals: Proposal[] }

/** Micrófono y altavoz elegidos (vacío = el de Windows). */
export interface AudioDevices {
  micId: string
  micLabel: string
  outId: string
  outLabel: string
}

export interface ProviderStatus {
  id: ProviderId
  name: string
  keyUrl: string
  /** «••••abcd» si hay clave guardada; la clave completa nunca llega a la interfaz. */
  hint: string | null
  model: string | null
  today: number
  /** lo que el proveedor dijo que queda (solo Groq lo manda) */
  quota: { remaining: number; limit: number; reset: string; at: string } | null
}
export interface BrainStatus {
  active: ProviderId
  order: ProviderId[]
  providers: ProviderStatus[]
}
export type ChatReply =
  | { ok: true; text: string; model: string; ms: number; provider: ProviderId; cmd?: CmdReply }
  | { ok: false; error: string; suggest?: ProviderId | null; ask?: string }
export interface UpdateInfo {
  state: 'off' | 'idle' | 'checking' | 'current' | 'error' | 'downloading' | 'ready'
  detail: string
  version?: string
  kind?: 'small' | 'full'
  notes?: string
  checkedAt?: string
}
export type PaidVoice = 'inworld' | 'fish' | 'cartesia'
export interface CartesiaInfo {
  engine: 'cartesia' | 'alvaro'
  voiceId: string
  slots: ('vacía' | 'lista' | 'agotada' | 'rechazada')[]
  hints: (string | null)[]
  keyVoices: string[]
  order: PaidVoice[]
  /** velocidad (%) y tono (semitonos) de las voces de pago */
  tune: { rate: number; semis: number }
  note: string
}
export interface VoiceInfo {
  ready: boolean
  python: string | null
  detail: string
  /** leer las respuestas en voz alta */
  speak: boolean
  /** hay clave de Groq para el oído */
  ears: boolean
  /** oídos con clave, en el orden en que se usan (Cloudflare, Groq) */
  earsBy?: string[]
  /** velocidad (%) y tono (Hz) de la voz */
  rate?: number
  pitch?: number
}
/** Lo que S.I.O.N. ha aprendido a hacer dentro de un programa (Ajustes > Lo que ha aprendido). */
export interface RecipeInfo { key: string; app: string; goal: string; steps: { act: string; n: string; t: string; text?: string }[]; uses: number; at: string }
/** OBS en Ajustes: la contraseña nunca vuelve a la interfaz, solo si hay una guardada. */
export interface GmailInfo { configured: boolean; connected: boolean; account: string }
export interface WaInfo { contacts: { name: string; phone: string }[]; prefix: string }
export interface ObsInfo { enabled: boolean; port: number; hasPassword: boolean }
export type CmdReply = { handled: false; tried?: string; local?: boolean } | { handled: true; ok: boolean; say: string } | { handled: true; confirm: { id: string; question: string; once?: boolean } }
export interface OrbSettings {
  show: boolean
  tint: number
  size: number
  showText: boolean
  noLabel: boolean
  light: boolean
  textSize: number
}
export interface CapState {
  avg: { cpu: number | null; ram: number | null; gpu: number | null }
  over: ('cpu' | 'ram' | 'gpu')[]
  economy: boolean
  limit: number
  ramMB: number
}
export interface Turn {
  role: 'user' | 'assistant'
  content: string
}

export type { TaskState, TaskStep } from '../shared/tasks'
export type { PcHealth, AppStatus } from '../main/health'
export type { QuickAction } from '../shared/settings'
import type { TaskState } from '../shared/tasks'
import type { PcHealth, AppStatus } from '../main/health'
import type { QuickAction } from '../shared/settings'
import type { Fact, Shortcut } from '../shared/memory'
import type { SyncState } from '../main/memorySync'
import type { ShareState } from '../main/shareSync'
export interface InitiativeCfg {
  level: 'apagada' | 'poca' | 'normal' | 'mucha'
  help: boolean
  helpMinutes: number
  researchPerDay: number
}

export interface MemoryView {
  facts: Fact[]
  shortcuts: Shortcut[]
  state: SyncState
}

/** Puente cerrado entre la interfaz y el proceso principal. */
const api = {
  pcHealth: (): Promise<PcHealth> => ipcRenderer.invoke('pc:health'),
  appsStatus: (): Promise<AppStatus[]> => ipcRenderer.invoke('apps:status'),
  startMenuApps: (): Promise<string[]> => ipcRenderer.invoke('apps:startMenu'),
  addApp: (name: string): Promise<{ ok: true } | { ok: false; error: string }> => ipcRenderer.invoke('apps:add', name),
  removeApp: (id: string): Promise<boolean> => ipcRenderer.invoke('apps:remove', id),
  quick: (): Promise<QuickAction[]> => ipcRenderer.invoke('quick:get'),
  setQuick: (q: QuickAction[]): Promise<QuickAction[]> => ipcRenderer.invoke('quick:set', q),
  memory: (): Promise<MemoryView> => ipcRenderer.invoke('memory:get'),
  memorySync: (): Promise<MemoryView> => ipcRenderer.invoke('memory:sync'),
  memoryAddFact: (text: string): Promise<MemoryView> => ipcRenderer.invoke('memory:addFact', text),
  memoryRemoveFact: (id: string): Promise<MemoryView> => ipcRenderer.invoke('memory:removeFact', id),
  memorySaveShortcut: (s: { phrase: string; steps: string[]; button: boolean; also: string[]; oldId?: string }): Promise<MemoryView> => ipcRenderer.invoke('memory:saveShortcut', s),
  memoryRemoveShortcut: (id: string): Promise<MemoryView> => ipcRenderer.invoke('memory:removeShortcut', id),
  onMemory: (fn: (v: MemoryView) => void): (() => void) => {
    const h = (_e: unknown, v: MemoryView) => fn(v)
    ipcRenderer.on('memory:update', h)
    return () => ipcRenderer.removeListener('memory:update', h)
  },
  share: (): Promise<ShareState> => ipcRenderer.invoke('share:get'),
  shareSync: (): Promise<ShareState> => ipcRenderer.invoke('share:sync'),
  shareSetPass: (pass: string): Promise<{ ok: true; first?: boolean; state: ShareState } | { ok: false; error: string }> => ipcRenderer.invoke('share:setPass', pass),
  onShare: (fn: (s: ShareState) => void): (() => void) => {
    const h = (_e: unknown, s: ShareState) => fn(s)
    ipcRenderer.on('share:update', h)
    return () => ipcRenderer.removeListener('share:update', h)
  },
  /** han llegado ajustes del otro PC: la interfaz vuelve a leerlos */
  onSettingsShared: (fn: (sections: string[]) => void): (() => void) => {
    const h = (_e: unknown, s: string[]) => fn(s)
    ipcRenderer.on('settings:shared', h)
    return () => ipcRenderer.removeListener('settings:shared', h)
  },
  /** una tarea que el piloto ha terminado por detrás (o que necesita permiso para seguir) */
  /** una orden pendiente que toca ahora: la ventana la hace como si el usuario la dijera */
  onDue: (fn: (text: string) => void): (() => void) => {
    const h = (_e: unknown, t: string) => fn(String(t))
    ipcRenderer.on('task:due', h)
    return () => ipcRenderer.removeListener('task:due', h)
  },
  onLater: (fn: (out: { ok: boolean; say: string; live?: boolean; meta?: string } | { confirm: { id: string; question: string; once?: boolean } }) => void): (() => void) => {
    const h = (_e: unknown, o: { ok: boolean; say: string; live?: boolean; meta?: string } | { confirm: { id: string; question: string; once?: boolean } }) => fn(o)
    ipcRenderer.on('task:later', h)
    return () => ipcRenderer.removeListener('task:later', h)
  },
  tasks: (): Promise<TaskState[]> => ipcRenderer.invoke('tasks:list'),
  stopTask: (id: string): Promise<boolean> => ipcRenderer.invoke('task:stop', id),
  onTask: (fn: (t: TaskState) => void): (() => void) => {
    const h = (_e: unknown, t: TaskState) => fn(t)
    ipcRenderer.on('task:update', h)
    return () => ipcRenderer.removeListener('task:update', h)
  },
  info: (): Promise<{ version: string; dataDir: string; userName: string }> => ipcRenderer.invoke('app:info'),
  recentLog: (): Promise<unknown[]> => ipcRenderer.invoke('log:recent'),
  brainStatus: (): Promise<BrainStatus> => ipcRenderer.invoke('brain:status'),
  setKey: (id: ProviderId, key: string): Promise<{ ok: true; model: string; status: BrainStatus } | { ok: false; error: string }> =>
    ipcRenderer.invoke('brain:setKey', id, key),
  removeKey: (id: ProviderId): Promise<BrainStatus> => ipcRenderer.invoke('brain:removeKey', id),
  /** ¿suena algo en el navegador? (para filtrar lo oído sin «Oye Sion») */
  soundPlaying: (): Promise<boolean> => ipcRenderer.invoke('pc:sound'),
  /** lo oído sin «Oye Sion» que se descartó por no sonar a él (queda en el registro para revisarlo) */
  logHeard: (text: string): void => ipcRenderer.send('heard:ignored', text),
  /** la conversación de hoy (Fase B: sobrevive a reiniciar) */
  loadConversation: (): Promise<{ role: 'user' | 'assistant'; content: string; meta?: string; error?: boolean; topic?: boolean }[] | null> => ipcRenderer.invoke('conv:load'),
  saveConversation: (msgs: Turn[]): Promise<boolean> => ipcRenderer.invoke('conv:save', msgs),
  /** Fase D: cámaras, micrófonos y salidas de sonido conectados (solo los nombres; nunca se abre ninguno) */
  reportDevices: (list: { kind: string; label: string }[]): void => ipcRenderer.send('env:devices', list),
  setActive: (id: ProviderId, temporary = false): Promise<BrainStatus> => ipcRenderer.invoke('brain:setActive', id, temporary),
  chat: (history: Turn[], note?: string): Promise<ChatReply> => ipcRenderer.invoke('brain:chat', history, note),
  /** el texto de la respuesta del cerebro según se va escribiendo (solo conversación, nunca ACCIONES) */
  onBrainPartial: (fn: (text: string) => void): (() => void) => {
    const h = (_e: unknown, t: string) => fn(t)
    ipcRenderer.on('brain:partial', h)
    return () => ipcRenderer.removeListener('brain:partial', h)
  },
  voiceStatus: (): Promise<VoiceInfo> => ipcRenderer.invoke('voice:status'),
  prepareVoice: (): Promise<VoiceInfo> => ipcRenderer.invoke('voice:prepare'),
  tuneVoice: (v: { rate: number; pitch: number }): Promise<{ rate: number; pitch: number }> => ipcRenderer.invoke('voice:tune', v),
  humor: (): Promise<string> => ipcRenderer.invoke('humor:get'),
  setHumor: (l: string): Promise<string> => ipcRenderer.invoke('humor:set', l),
  humorGf: (on?: boolean): Promise<boolean> => ipcRenderer.invoke('humor:gf', on),
  /** Fase E: iniciativa (frecuencia y ofrecer ayuda) */
  initiative: (): Promise<InitiativeCfg> => ipcRenderer.invoke('init:get'),
  setInitiative: (v: Partial<InitiativeCfg>): Promise<InitiativeCfg> => ipcRenderer.invoke('init:set', v),
  reportBusy: (busy: boolean): void => ipcRenderer.send('ui:busy', busy),
  recipes: (): Promise<RecipeInfo[]> => ipcRenderer.invoke('recipes:list'),
  obs: (): Promise<ObsInfo> => ipcRenderer.invoke('obs:get'),
  setObs: (v: { enabled?: boolean; port?: number; password?: string }): Promise<ObsInfo> => ipcRenderer.invoke('obs:set', v),
  testObs: (): Promise<{ ok: boolean; say: string; scenes?: string[] }> => ipcRenderer.invoke('obs:test'),
  gmail: (): Promise<GmailInfo> => ipcRenderer.invoke('gmail:get'),
  gmailClient: (v: { client: string; secret?: string }): Promise<GmailInfo> => ipcRenderer.invoke('gmail:client', v),
  gmailConnect: (): Promise<GmailInfo & { ok: boolean; say: string }> => ipcRenderer.invoke('gmail:connect'),
  gmailDisconnect: (): Promise<GmailInfo> => ipcRenderer.invoke('gmail:disconnect'),
  wa: (): Promise<WaInfo> => ipcRenderer.invoke('wa:get'),
  waSave: (c: { name: string; phone: string }): Promise<WaInfo> => ipcRenderer.invoke('wa:save', c),
  waRemove: (name: string): Promise<WaInfo> => ipcRenderer.invoke('wa:remove', name),
  waPrefix: (p: string): Promise<WaInfo> => ipcRenderer.invoke('wa:prefix', p),
  checkGf: (): Promise<{ ok: boolean; say: string }> => ipcRenderer.invoke('gf:check'),
  removeRecipe: (key: string): Promise<RecipeInfo[]> => ipcRenderer.invoke('recipes:remove', key),
  /** Fase G: habilidades probadas y propuestas */
  skills: (): Promise<SkillsView> => ipcRenderer.invoke('skills:list'),
  removeSkill: (id: string): Promise<SkillsView> => ipcRenderer.invoke('skills:remove', id),
  setProposal: (id: string, st: Proposal['status']): Promise<SkillsView> => ipcRenderer.invoke('proposals:set', id, st),
  audio: (): Promise<AudioDevices> => ipcRenderer.invoke('audio:get'),
  setAudio: (a: AudioDevices): Promise<AudioDevices> => ipcRenderer.invoke('audio:set', a),
  updateState: (): Promise<UpdateInfo> => ipcRenderer.invoke('update:get'),
  checkUpdate: (): Promise<UpdateInfo> => ipcRenderer.invoke('update:check'),
  onUpdate: (cb: (s: UpdateInfo) => void): (() => void) => {
    const f = (_e: unknown, s: UpdateInfo) => cb(s)
    ipcRenderer.on('update:state', f)
    return () => ipcRenderer.removeListener('update:state', f)
  },
  setSpeak: (on: boolean): Promise<boolean> => ipcRenderer.invoke('voice:setSpeak', on),
  speak: (text: string): Promise<{ ok: true; mp3: Uint8Array; by?: string; tune?: { rate: number; semis: number } } | { ok: false; error: string }> => ipcRenderer.invoke('voice:speak', text),
  command: (text: string, title?: string, local?: boolean): Promise<CmdReply> => ipcRenderer.invoke('cmd:run', text, title, local),
  answer: (id: string, yes: boolean, remember: boolean): Promise<CmdReply> => ipcRenderer.invoke('cmd:answer', id, yes, remember),
  wakeStatus: (): Promise<{ enabled: boolean; model: boolean }> => ipcRenderer.invoke('wake:get'),
  warmVoice: (): void => ipcRenderer.send('voice:warm'),
  paidVoice: (p: PaidVoice): Promise<CartesiaInfo> => ipcRenderer.invoke('paid:get', p),
  paidKey: (p: PaidVoice, slot: number, key: string): Promise<CartesiaInfo> => ipcRenderer.invoke('paid:key', p, slot, key),
  paidSet: (p: PaidVoice, v: { engine?: 'cartesia' | 'alvaro'; voiceId?: string; keyVoice?: { slot: number; voiceId: string }; move?: 'up' | 'down'; tune?: { rate: number; semis: number } }): Promise<CartesiaInfo> => ipcRenderer.invoke('paid:set', p, v),
  paidSample: (p: PaidVoice, i: number): Promise<{ ok: true; mp3: Uint8Array; text: string } | { ok: false; error: string }> => ipcRenderer.invoke('paid:sample', p, i),
  webBrowser: (): Promise<{ browser: string; installed: string[] }> => ipcRenderer.invoke('web:get'),
  setWebBrowser: (b: string): Promise<{ browser: string; installed: string[] }> => ipcRenderer.invoke('web:set', b),
  setWake: (on: boolean): Promise<{ enabled: boolean; model: boolean }> => ipcRenderer.invoke('wake:set', on),
  wakeModel: (): Promise<Uint8Array | null> => ipcRenderer.invoke('wake:model'),
  orbSettings: (): Promise<OrbSettings> => ipcRenderer.invoke('orb:get'),
  setOrb: (o: OrbSettings): Promise<OrbSettings> => ipcRenderer.invoke('orb:set', o),
  /** estado para la esfera flotante (cuando la ventana no está delante) */
  overlay: (s: { mode: string; text: string; level: number }): void => ipcRenderer.send('overlay:state', s),
  /** consumo de S.I.O.N. y si está en modo ahorro (tope del 10 %) */
  capStatus: (): Promise<CapState> => ipcRenderer.invoke('cap:get'),
  onCap: (fn: (s: CapState) => void): (() => void) => {
    const h = (_e: unknown, s: CapState) => fn(s)
    ipcRenderer.on('cap:status', h)
    return () => ipcRenderer.removeListener('cap:status', h)
  },
  transcribe: (audio: Uint8Array, mime: string): Promise<{ ok: true; text: string; by?: string } | { ok: false; error: string }> => ipcRenderer.invoke('ears:transcribe', audio, mime),
  setCloudflare: (account: string, token: string): Promise<{ ok: true; earsBy: string[] } | { ok: false; error: string }> => ipcRenderer.invoke('ears:setCloudflare', account, token)
}

contextBridge.exposeInMainWorld('sion', api)
export type SionApi = typeof api
