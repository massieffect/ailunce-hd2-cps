import { app, BrowserWindow, ipcMain } from 'electron';
import { SerialPort } from 'serialport';
import * as path from 'node:path';
import { buildHandshake, HD2_RADIO_ID, DEFAULT_BAUD } from '../protocol/rdtp.js';
import { readCodeplug, type BlockLengths } from './reader.js';
import { writeBlock } from './writer.js';
import { codeplugToJson, applySettings, parseSettings, applyChannel, SETTINGDATA_TYPE, CHDATA_TYPE, OFF, type SettingsEdit, type ChannelEdit } from '../codeplug/hd2.js';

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
const RADIO_VIDS = ['1a86', '10c4', '0403', '067b']; // CH34x, CP210x, FTDI, Prolific
ipcMain.handle('ports:list', async () => {
  const list = await SerialPort.list();
  return list
    .map((p) => {
      const vid = (p.vendorId ?? '').toLowerCase();
      const isRadio = RADIO_VIDS.includes(vid) || /usbserial|wchusb|SLAB|usbmodem\d/i.test(p.path);
      return { path: p.path, manufacturer: p.manufacturer ?? '', vendorId: p.vendorId, productId: p.productId, isRadio };
    })
    // hide obvious non-radio system/bluetooth ports to reduce confusion
    .filter((p) => p.isRadio || !/debug-console|Bluetooth|Beats|AirPods|-Incoming-|CricutAIR/i.test(p.path));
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

let lastBlob: Buffer | null = null;
let lastLengths: BlockLengths = {};

ipcMain.handle('radio:read', async () => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    const { blob, lengths } = await readCodeplug(port, (phase, done, total) => {
      win?.webContents.send('read:progress', { phase, done, total });
    });
    const parsed = codeplugToJson(blob);
    lastBlob = blob; lastLengths = lengths;
    return { ok: true, model: parsed.model, channelCount: parsed.channelCount, settings: parsed.settings, channels: parsed.channels };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

// Apply setting edits and write ONLY the settings block back to the radio, then verify.
ipcMain.handle('radio:applySettings', async (_e, edit: SettingsEdit) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    applySettings(lastBlob, edit);
    const len = lastLengths[SETTINGDATA_TYPE] ?? 148;
    const data = lastBlob.subarray(OFF.settingData, OFF.settingData + len);
    await writeBlock(port, SETTINGDATA_TYPE, Buffer.from(data), (phase, done, total) => {
      win?.webContents.send('read:progress', { phase, done, total });
    });
    return { ok: true, settings: parseSettings(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('codeplug:save', async () => {
  if (!lastBlob) return { ok: false, error: 'nothing read yet' };
  const { dialog } = await import('electron');
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const res = await dialog.showSaveDialog(win!, { defaultPath: `HD2_codeplug_${ts}.bin`, filters: [{ name: 'Codeplug', extensions: ['bin'] }] });
  if (res.canceled || !res.filePath) return { ok: false, error: 'canceled' };
  const fs = await import('node:fs');
  fs.writeFileSync(res.filePath, lastBlob);
  fs.writeFileSync(res.filePath.replace(/\.bin$/, '.json'), JSON.stringify(codeplugToJson(lastBlob), null, 2));
  return { ok: true, path: res.filePath };
});

ipcMain.handle('radio:writeChannels', async (_e, edits: ChannelEdit[]) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    for (const e of edits) applyChannel(lastBlob, e);
    const len = lastLengths[CHDATA_TYPE] ?? 198002;
    const data = lastBlob.subarray(OFF.chData, OFF.chData + len);
    await writeBlock(port, CHDATA_TYPE, Buffer.from(data), (phase, done, total) => {
      win?.webContents.send('read:progress', { phase, done, total });
    });
    return { ok: true, channels: codeplugToJson(lastBlob).channels };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
