import { contextBridge, ipcRenderer } from 'electron'

/** Puente mínimo y cerrado entre la interfaz y el proceso principal. */
const api = {
  info: (): Promise<{ version: string; dataDir: string }> => ipcRenderer.invoke('app:info'),
  recentLog: (): Promise<unknown[]> => ipcRenderer.invoke('log:recent')
}

contextBridge.exposeInMainWorld('sion', api)
export type SionApi = typeof api
