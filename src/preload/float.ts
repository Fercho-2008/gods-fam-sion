import { contextBridge, ipcRenderer } from 'electron'
import type { OverlayState } from '../shared/overlay'

/** La esfera flotante solo recibe el estado; no puede pedir nada. */
contextBridge.exposeInMainWorld('sionFloat', {
  onState: (cb: (s: OverlayState) => void) => ipcRenderer.on('float:state', (_e, s: OverlayState) => cb(s))
})
