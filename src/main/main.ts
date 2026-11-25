import { app, BrowserWindow, ipcMain } from 'electron';
import { SerialPort } from 'serialport';
import * as path from 'node:path';
import { buildHandshake, HD2_RADIO_ID, DEFAULT_BAUD } from '../protocol/rdtp.js';
import { readCodeplug, readBlockInto, readAddrBook, type BlockLengths } from './reader.js';
import { patchFirmware, isValidFirmware, getPowerOnTone, FW_SIZE } from '../firmware/patch.js';
import { flashFirmware } from './flash.js';
import { writeBlock, writeAddrBook, type AddrBookEntry } from './writer.js';
import { codeplugToJson, applySettings, parseSettings, parseEncryption, applyEncryption, writeChannelData, parseRadioIds, writeRadioIdData, parseZones, writeZoneData, parseContacts, writeContactData, parseRxGroups, writeRxGroupData, parseQuickText, writeQuickTextData, QUICKTEXT_TYPE, QUICKTEXT_BLOCK_LEN, parseFm, writeFmData, FM_TYPE, FM_BLOCK_LEN, parseFmSetting, applyFmSetting, type FmSettingEdit, parseOneTouch, writeOneTouchData, ONETOUCH_TYPE, ONETOUCH_BLOCK_LEN, parseScans, writeScanData, SCAN_TYPE, SCAN_BLOCK_LEN, parseDmrBasic, applyDmrBasic, DMRBASIC_TYPE, DMRBASIC_BLOCK_LEN, parseAlarms, writeAlarmData, ALARM_TYPE, ALARM_BLOCK_LEN, parseDtmf, writeDtmfData, DTMF_TYPE, DTMF_BLOCK_LEN, type DtmfEdit, parseDtmfSetting, applyDtmfSetting, type DtmfSettingEdit, parseVfoScan, applyVfoScan, VFOSCAN_TYPE, VFOSCAN_BLOCK_LEN, type VfoScanEdit, type ScanEdit, type DmrBasicEdit, type AlarmEdit, type QuickTextEdit, type FmEdit, type OneTouchEdit, BLOB_SIZE, SETTINGDATA_TYPE, CHDATA_TYPE, CHDATA_FULL_LEN, ENCRYPT_TYPE, ENC_BLOCK_LEN, RADIOID_TYPE, RADIOID_BLOCK_LEN, ZONE_TYPE, ZONE_BLOCK_LEN, CONTACT_TYPE, CONTACT_BLOCK_LEN, RXGROUP_TYPE, RXGROUP_BLOCK_LEN, OFF, type SettingsEdit, type ChannelEdit, type EncKey, type RadioIdEdit, type ZoneEdit, type ContactEdit, type RxGroupEdit } from '../codeplug/hd2.js';

// esbuild bundles this file as CommonJS, so Node provides __dirname natively.
declare const __dirname: string;

let win: BrowserWindow | null = null;
let port: SerialPort | null = null;

function createWindow() {
  win = new BrowserWindow({
    width: 980,
    height: 680,
    title: 'Massi CPS',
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
    return { ok: true, model: parsed.model, versions: parsed.versions, channelCount: parsed.channelCount, settings: parsed.settings, channels: parsed.channels, zones: parsed.zones, encryption: parsed.encryption, radioIds: parsed.radioIds, contacts: parsed.contacts, rxGroups: parsed.rxGroups, quickText: parsed.quickText, fm: parsed.fm, oneTouch: parsed.oneTouch, scans: parsed.scans, dmrBasic: parsed.dmrBasic, alarms: parsed.alarms, dtmf: parsed.dtmf, dtmfSetting: parsed.dtmfSetting, vfoScan: parsed.vfoScan };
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

// Open a saved .bin codeplug as the working baseline — lets you edit + Write without reading the radio.
ipcMain.handle('codeplug:open', async () => {
  const { dialog } = await import('electron');
  const res = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'Codeplug', extensions: ['bin'] }] });
  if (res.canceled || !res.filePaths[0]) return { ok: false, error: 'canceled' };
  const fs = await import('node:fs');
  const buf = fs.readFileSync(res.filePaths[0]);
  if (buf.length !== BLOB_SIZE) return { ok: false, error: `not an HD2 codeplug (${buf.length} bytes, expected ${BLOB_SIZE})` };
  lastBlob = Buffer.from(buf); lastLengths = {};
  const parsed = codeplugToJson(lastBlob);
  return { ok: true, model: parsed.model, versions: parsed.versions, channelCount: parsed.channelCount, settings: parsed.settings, channels: parsed.channels, zones: parsed.zones, encryption: parsed.encryption, radioIds: parsed.radioIds, contacts: parsed.contacts, rxGroups: parsed.rxGroups, quickText: parsed.quickText, fm: parsed.fm, oneTouch: parsed.oneTouch, scans: parsed.scans, dmrBasic: parsed.dmrBasic, alarms: parsed.alarms, dtmf: parsed.dtmf, dtmfSetting: parsed.dtmfSetting, vfoScan: parsed.vfoScan };
});

ipcMain.handle('codeplug:save', async () => {
  if (!lastBlob) return { ok: false, error: 'nothing read yet' };
  const { dialog } = await import('electron');
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const res = await dialog.showSaveDialog(win!, { defaultPath: `HD2_codeplug_${ts}.json`, filters: [{ name: 'Codeplug (JSON)', extensions: ['json'] }] });
  if (res.canceled || !res.filePath) return { ok: false, error: 'canceled' };
  const fs = await import('node:fs');
  const jsonPath = res.filePath.endsWith('.json') ? res.filePath : res.filePath + '.json';
  fs.writeFileSync(jsonPath, JSON.stringify(codeplugToJson(lastBlob), null, 2));
  // keep the raw .bin sibling too (needed for exact write-back / backup)
  fs.writeFileSync(jsonPath.replace(/\.json$/, '.bin'), lastBlob);
  return { ok: true, path: jsonPath };
});

ipcMain.handle('radio:writeChannels', async (_e, edits: ChannelEdit[]) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    // Rebuild the whole block from the (possibly reordered/resized) array, then write it all.
    writeChannelData(lastBlob, edits);
    const data = lastBlob.subarray(OFF.chData, OFF.chData + CHDATA_FULL_LEN);
    await writeBlock(port, CHDATA_TYPE, Buffer.from(data), (phase, done, total) => {
      win?.webContents.send('read:progress', { phase, done, total });
    });
    return { ok: true, channels: codeplugToJson(lastBlob).channels };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:applyEncryption', async (_e, keys: EncKey[]) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    applyEncryption(lastBlob, keys);
    const data = lastBlob.subarray(OFF.encryptInfo, OFF.encryptInfo + ENC_BLOCK_LEN);
    await writeBlock(port, ENCRYPT_TYPE, Buffer.from(data), (phase, done, total) => {
      win?.webContents.send('read:progress', { phase, done, total });
    });
    return { ok: true, encryption: parseEncryption(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:writeRadioIds', async (_e, ids: RadioIdEdit[]) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    writeRadioIdData(lastBlob, ids);
    const data = lastBlob.subarray(OFF.radioIdList, OFF.radioIdList + RADIOID_BLOCK_LEN);
    await writeBlock(port, RADIOID_TYPE, Buffer.from(data), (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return { ok: true, radioIds: parseRadioIds(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:readRxGroups', async () => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read or open a codeplug first' };
    await readBlockInto(port, RXGROUP_TYPE, OFF.rxGroupList, lastBlob, (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }), 'Reading RX groups');
    return { ok: true, rxGroups: parseRxGroups(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:writeRxGroups', async (_e, groups: RxGroupEdit[]) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    writeRxGroupData(lastBlob, groups);
    const data = lastBlob.subarray(OFF.rxGroupList, OFF.rxGroupList + RXGROUP_BLOCK_LEN);
    await writeBlock(port, RXGROUP_TYPE, Buffer.from(data), (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return { ok: true, rxGroups: parseRxGroups(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

// Lazy-load the big contacts block on demand (kept out of the fast read).
ipcMain.handle('radio:readContacts', async () => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read or open a codeplug first' };
    await readBlockInto(port, CONTACT_TYPE, OFF.favoriteContact, lastBlob, (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }), 'Reading contacts');
    return { ok: true, contacts: parseContacts(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:writeContacts', async (_e, contacts: ContactEdit[]) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    writeContactData(lastBlob, contacts);
    const data = lastBlob.subarray(OFF.favoriteContact, OFF.favoriteContact + CONTACT_BLOCK_LEN);
    await writeBlock(port, CONTACT_TYPE, Buffer.from(data), (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return { ok: true, contacts: parseContacts(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:writeQuickText', async (_e, items: QuickTextEdit[]) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    writeQuickTextData(lastBlob, items);
    const data = lastBlob.subarray(OFF.quickText, OFF.quickText + QUICKTEXT_BLOCK_LEN);
    await writeBlock(port, QUICKTEXT_TYPE, Buffer.from(data), (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return { ok: true, quickText: parseQuickText(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:writeDtmf', async (_e, items: DtmfEdit[]) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    writeDtmfData(lastBlob, items);
    const data = lastBlob.subarray(OFF.dtmfData, OFF.dtmfData + DTMF_BLOCK_LEN);
    await writeBlock(port, DTMF_TYPE, Buffer.from(data), (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return { ok: true, dtmf: parseDtmf(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:writeDtmfSetting', async (_e, edit: DtmfSettingEdit) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    applyDtmfSetting(lastBlob, edit);
    const data = lastBlob.subarray(OFF.dtmfData, OFF.dtmfData + DTMF_BLOCK_LEN);
    await writeBlock(port, DTMF_TYPE, Buffer.from(data), (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return { ok: true, dtmfSetting: parseDtmfSetting(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:writeAddrBook', async (_e, contacts: AddrBookEntry[]) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!Array.isArray(contacts)) return { ok: false, error: 'no contacts' };
    if (contacts.length > 100000) return { ok: false, error: 'too many contacts (max 100000)' };
    await writeAddrBook(port, contacts, (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return { ok: true, written: contacts.length };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:readAddrBook', async (_e, limit?: number) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    const r = await readAddrBook(port, (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }), limit ?? 0);
    return { ok: true, total: r.total, addrBook: r.contacts };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:writeFmSetting', async (_e, edit: FmSettingEdit) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    applyFmSetting(lastBlob, edit);
    const data = lastBlob.subarray(OFF.fmData, OFF.fmData + FM_BLOCK_LEN);
    await writeBlock(port, FM_TYPE, Buffer.from(data), (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return { ok: true, fmSetting: parseFmSetting(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:writeVfoScan', async (_e, edit: VfoScanEdit) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    applyVfoScan(lastBlob, edit);
    const data = lastBlob.subarray(OFF.vfoScan, OFF.vfoScan + VFOSCAN_BLOCK_LEN);
    await writeBlock(port, VFOSCAN_TYPE, Buffer.from(data), (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return { ok: true, vfoScan: parseVfoScan(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:writeDmrBasic', async (_e, edit: DmrBasicEdit) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    applyDmrBasic(lastBlob, edit);
    const data = lastBlob.subarray(OFF.dmrBasic, OFF.dmrBasic + DMRBASIC_BLOCK_LEN);
    await writeBlock(port, DMRBASIC_TYPE, Buffer.from(data), (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return { ok: true, dmrBasic: parseDmrBasic(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:writeAlarms', async (_e, items: AlarmEdit[]) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    writeAlarmData(lastBlob, items);
    const data = lastBlob.subarray(OFF.alarmData, OFF.alarmData + ALARM_BLOCK_LEN);
    await writeBlock(port, ALARM_TYPE, Buffer.from(data), (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return { ok: true, alarms: parseAlarms(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:writeScans', async (_e, items: ScanEdit[]) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    writeScanData(lastBlob, items);
    const data = lastBlob.subarray(OFF.scanData, OFF.scanData + SCAN_BLOCK_LEN);
    await writeBlock(port, SCAN_TYPE, Buffer.from(data), (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return { ok: true, scans: parseScans(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:writeFm', async (_e, items: FmEdit[]) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    writeFmData(lastBlob, items);
    const data = lastBlob.subarray(OFF.fmData, OFF.fmData + FM_BLOCK_LEN);
    await writeBlock(port, FM_TYPE, Buffer.from(data), (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return { ok: true, fm: parseFm(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:writeOneTouch', async (_e, items: OneTouchEdit[]) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    writeOneTouchData(lastBlob, items);
    const data = lastBlob.subarray(OFF.oneTouch, OFF.oneTouch + ONETOUCH_BLOCK_LEN);
    await writeBlock(port, ONETOUCH_TYPE, Buffer.from(data), (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return { ok: true, oneTouch: parseOneTouch(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:writeZones', async (_e, zones: ZoneEdit[]) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    writeZoneData(lastBlob, zones);
    const data = lastBlob.subarray(OFF.zoneData, OFF.zoneData + ZONE_BLOCK_LEN);
    await writeBlock(port, ZONE_TYPE, Buffer.from(data), (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return { ok: true, zones: parseZones(lastBlob) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

// ---- Firmware (boot image + power-on tone). Patching is local/safe; flashing is separate. ----
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Safe DFU probe: knock the bootloader + read radio-type info. Sends NO firmware, no erase/write.
ipcMain.handle('firmware:dfuProbe', async () => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'connect to the radio port first (put it in DFU: power off, hold PTT+PF1, power on — then pick the port)' };
    const UPDATE = Buffer.from('557064617465', 'hex');            // "Update"
    const STARTLINK = Buffer.from('0223ebf0524557524954450d', 'hex'); // STX…"REWRITE"\r
    const INFO = Buffer.from('0223ebf0500d', 'hex');             // read radio-type info
    let buf = Buffer.alloc(0);
    const onData = (d: Buffer) => { buf = Buffer.concat([buf, d]); };
    port.on('data', onData);
    try {
      let knock = Buffer.alloc(0);
      for (let i = 0; i < 200; i++) { port.write(UPDATE); await sleep(8); if (buf.length) { knock = Buffer.from(buf); break; } }
      buf = Buffer.alloc(0);
      port.write(STARTLINK); await sleep(350);
      const link = Buffer.from(buf); buf = Buffer.alloc(0);
      port.write(INFO); await sleep(300);
      // nudge the IAP to re-print its menu so we can read the 1/2 options
      port.write(Buffer.from([0x0d])); await sleep(250);
      port.write(Buffer.from([0x0d])); await sleep(400);
      const info = Buffer.from(buf);
      const responded = knock.length + link.length + info.length > 0;
      const all = Buffer.concat([knock, link, info]).toString('latin1');
      // clean menu: printable only, collapse the '====' separators and blank runs into line breaks
      const menu = all.replace(/[^\x20-\x7e\r\n]/g, '').replace(/=+/g, '\n').replace(/[ \t]{2,}/g, ' ')
        .split(/[\r\n]+/).map((s) => s.trim()).filter(Boolean).join('\n');
      return { ok: true, responded, knock: knock.toString('hex'), link: link.toString('hex'), info: info.toString('hex'), infoAscii: info.toString('latin1').replace(/[^\x20-\x7e]/g, ''), menu };
    } finally { port.off('data', onData); }
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

// Flash the patched firmware over the IAP bootloader (radio must be in DFU: PTT+PF1).
ipcMain.handle('firmware:flash', async (_e, patch: { bootImage?: string; powerOnTone?: boolean }) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'connect to the port first (radio in DFU)' };
    if (!firmwareBase) return { ok: false, error: 'pick a base firmware .bin first' };
    const p: any = { powerOnTone: patch.powerOnTone };
    if (patch.bootImage) p.bootImage = Buffer.from(patch.bootImage, 'base64');
    const out = patchFirmware(firmwareBase, p);
    const res = await flashFirmware(port, out, (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return res;
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

let firmwareBase: Buffer | null = null;
ipcMain.handle('firmware:pickBase', async () => {
  const { dialog } = await import('electron');
  const res = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'HD2 firmware', extensions: ['bin'] }] });
  if (res.canceled || !res.filePaths[0]) return { ok: false, error: 'canceled' };
  const fs = await import('node:fs');
  const buf = fs.readFileSync(res.filePaths[0]);
  if (!isValidFirmware(buf)) return { ok: false, error: `not an HD2 firmware (${buf.length} bytes, expected ${FW_SIZE})` };
  firmwareBase = Buffer.from(buf);
  return { ok: true, path: res.filePaths[0], name: res.filePaths[0].split('/').pop(), powerOnTone: getPowerOnTone(firmwareBase) };
});

ipcMain.handle('firmware:savePatched', async (_e, patch: { bootImage?: string; powerOnTone?: boolean }) => {
  try {
    if (!firmwareBase) return { ok: false, error: 'pick a base firmware .bin first' };
    const p: any = { powerOnTone: patch.powerOnTone };
    if (patch.bootImage) p.bootImage = Buffer.from(patch.bootImage, 'base64');
    const out = patchFirmware(firmwareBase, p);
    const { dialog } = await import('electron');
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const res = await dialog.showSaveDialog(win!, { defaultPath: `HD2_firmware_patched_${ts}.bin`, filters: [{ name: 'HD2 firmware', extensions: ['bin'] }] });
    if (res.canceled || !res.filePath) return { ok: false, error: 'canceled' };
    const fs = await import('node:fs');
    fs.writeFileSync(res.filePath, out);
    return { ok: true, path: res.filePath };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
