import { contextBridge, ipcRenderer } from 'electron';

export interface PortInfo { path: string; manufacturer: string; vendorId?: string; productId?: string; }

contextBridge.exposeInMainWorld('radio', {
  listPorts: (): Promise<PortInfo[]> => ipcRenderer.invoke('ports:list'),
  connect: (path: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('radio:connect', path),
  disconnect: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('radio:disconnect'),
  handshake: (): Promise<{ ok: boolean; error?: string; sent?: string; received?: string; bytes?: number }> =>
    ipcRenderer.invoke('radio:handshake'),
  read: (): Promise<{ ok: boolean; error?: string; model?: string; channelCount?: number; settings?: any; channels?: any[] }> =>
    ipcRenderer.invoke('radio:read'),
  applySettings: (edit: any): Promise<{ ok: boolean; error?: string; settings?: any }> =>
    ipcRenderer.invoke('radio:applySettings', edit),
  writeChannels: (edits: any[]): Promise<{ ok: boolean; error?: string; channels?: any[] }> =>
    ipcRenderer.invoke('radio:writeChannels', edits),
  save: (): Promise<{ ok: boolean; error?: string; path?: string }> => ipcRenderer.invoke('codeplug:save'),
  onProgress: (cb: (p: { phase: string; done: number; total: number }) => void) =>
    ipcRenderer.on('read:progress', (_e, p) => cb(p)),
});
