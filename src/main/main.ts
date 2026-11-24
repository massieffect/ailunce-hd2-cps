import { app, BrowserWindow, ipcMain } from 'electron';
import { SerialPort } from 'serialport';
import * as path from 'node:path';
import { buildHandshake, HD2_RADIO_ID, DEFAULT_BAUD } from '../protocol/rdtp.js';

// esbuild bundles this file as CommonJS, so Node provides __dirname natively.
declare const __dirname: string;

let win: BrowserWindow | null = null;
let port: SerialPort | null = null;

function createWindow() {
  win = new BrowserWindow({
    width: 980,
    height: 680,
    title: 'Ailunce HD2 CPS',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, 'index.html'));
}

// --- serial helpers ---
function openPort(pathName: string, baud: number): Promise<void> {
  return new Promise((resolve, reject) => {
    port = new SerialPort({ path: pathName, baudRate: baud, autoOpen: false });
    port.open((err) => (err ? reject(err) : resolve()));
  });
}

/** Write bytes, then collect everything that arrives within `quietMs` of silence (or `maxMs`). */
function sendAndCollect(frame: Uint8Array, quietMs = 300, maxMs = 2500): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (!port || !port.isOpen) return reject(new Error('port not open'));
    const chunks: Buffer[] = [];
    let quiet: NodeJS.Timeout;
    const done = () => { port?.off('data', onData); clearTimeout(quiet); clearTimeout(hard); resolve(Buffer.concat(chunks)); };
    const onData = (d: Buffer) => { chunks.push(d); clearTimeout(quiet); quiet = setTimeout(done, quietMs); };
    const hard = setTimeout(done, maxMs);
    port.on('data', onData);
    port.write(Buffer.from(frame), (err) => { if (err) { port?.off('data', onData); reject(err); } });
  });
}

// --- IPC ---
ipcMain.handle('ports:list', async () => {
  const list = await SerialPort.list();
  return list.map((p) => ({ path: p.path, manufacturer: p.manufacturer ?? '', vendorId: p.vendorId, productId: p.productId }));
});

ipcMain.handle('radio:connect', async (_e, pathName: string) => {
  try {
    if (port?.isOpen) await new Promise<void>((r) => port!.close(() => r()));
    await openPort(pathName, DEFAULT_BAUD);
    return { ok: true };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:disconnect', async () => {
  if (port?.isOpen) await new Promise<void>((r) => port!.close(() => r()));
  port = null;
  return { ok: true };
});

ipcMain.handle('radio:handshake', async () => {
  try {
    const frame = buildHandshake(HD2_RADIO_ID);
    const resp = await sendAndCollect(frame);
    return { ok: true, sent: Buffer.from(frame).toString('hex'), received: resp.toString('hex'), bytes: resp.length };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
