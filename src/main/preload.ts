import { contextBridge, ipcRenderer } from 'electron';

export interface PortInfo { path: string; manufacturer: string; vendorId?: string; productId?: string; }

contextBridge.exposeInMainWorld('radio', {
  listPorts: (): Promise<PortInfo[]> => ipcRenderer.invoke('ports:list'),
  connect: (path: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('radio:connect', path),
  disconnect: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('radio:disconnect'),
  handshake: (): Promise<{ ok: boolean; error?: string; sent?: string; received?: string; bytes?: number }> =>
    ipcRenderer.invoke('radio:handshake'),
  read: (): Promise<{ ok: boolean; error?: string; model?: string; channelCount?: number; channels?: any[] }> =>
    ipcRenderer.invoke('radio:read'),
  save: (): Promise<{ ok: boolean; error?: string; path?: string }> => ipcRenderer.invoke('codeplug:save'),
  onProgress: (cb: (p: { phase: string; done: number; total: number }) => void) =>
    ipcRenderer.on('read:progress', (_e, p) => cb(p)),
});
