import { contextBridge, ipcRenderer } from 'electron'
import type { ProviderId } from '../shared/brains'

export interface ProviderStatus {
  id: ProviderId
  name: string
  keyUrl: string
  /** «••••abcd» si hay clave guardada; la clave completa nunca llega a la interfaz. */
  hint: string | null
  model: string | null
  today: number
}
export interface BrainStatus {
  active: ProviderId
  order: ProviderId[]
  providers: ProviderStatus[]
}
export type ChatReply =
  | { ok: true; text: string; model: string; ms: number; provider: ProviderId }
  | { ok: false; error: string; suggest?: ProviderId | null }
export interface Turn {
  role: 'user' | 'assistant'
  content: string
}

/** Puente cerrado entre la interfaz y el proceso principal. */
const api = {
  info: (): Promise<{ version: string; dataDir: string; userName: string }> => ipcRenderer.invoke('app:info'),
  recentLog: (): Promise<unknown[]> => ipcRenderer.invoke('log:recent'),
  brainStatus: (): Promise<BrainStatus> => ipcRenderer.invoke('brain:status'),
  setKey: (id: ProviderId, key: string): Promise<{ ok: true; model: string; status: BrainStatus } | { ok: false; error: string }> =>
    ipcRenderer.invoke('brain:setKey', id, key),
  removeKey: (id: ProviderId): Promise<BrainStatus> => ipcRenderer.invoke('brain:removeKey', id),
  setActive: (id: ProviderId): Promise<BrainStatus> => ipcRenderer.invoke('brain:setActive', id),
  chat: (history: Turn[]): Promise<ChatReply> => ipcRenderer.invoke('brain:chat', history)
}

contextBridge.exposeInMainWorld('sion', api)
export type SionApi = typeof api
