import { app, BrowserWindow, ipcMain } from 'electron';
import { SerialPort } from 'serialport';
import * as path from 'node:path';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import * as os from 'node:os';
import { buildHandshake, HD2_RADIO_ID, DEFAULT_BAUD } from '../protocol/rdtp.js';
import { readCodeplug, readBlockInto, readAddrBook, type BlockLengths } from './reader.js';
import { patchFirmware, isValidFirmware, getPowerOnTone, FW_SIZE } from '../firmware/patch.js';
import { flashFirmware } from './flash.js';
import { parseTw, serializeTw } from '../codeplug/hd2v1.js';
import { C7000Session } from './c7000.js';
import { UV5RSession } from './uv5r.js';
import { parseBFF8HP, encodeBFF8HP, parseBFF8HPSettings, encodeBFF8HPSettings, parseBFDtmf, encodeBFDtmf, parseBFVfos, encodeBFVfos, BFF8HP_SETTINGS_SCHEMA, type BFChannel, type BFDtmf, type BFVfos } from '../codeplug/bff8hp.js';
import { RT97Session } from './rt97.js';
import { parseRT97, parseRT97Settings, encodeRT97, type RT97Channel, type RT97Settings } from '../codeplug/rt97.js';
import { DM32Session, parseDM32Buffer, buildDM32EditedPages, DM32_CFG_START, DM32_PAGE, type DM32Codeplug, type DM32Edits } from './dm32.js';
import {
  encodeDM32Channel, encodeDM32Zone, encodeDM32ScanList, encodeDM32RadioId, encodeDM32Contact, DM32_SETTINGS_SCHEMA,
  encodeDM32QuickText, encodeDM32RxGroup, parseDM32Settings, defaultDM32Vfo, encodeDM32Vfo, DM32_REC_SCREENS,
  DM32_VFO_BLOCK, DM32_VFO_A_OFF, DM32_VFO_B_OFF,
  type DM32Channel, type DM32Zone, type DM32ScanList, type DM32RadioId, type DM32Contact, type DM32QuickText, type DM32RxGroup, type DM32Vfo, type DM32RoamChannel,
} from '../codeplug/dm32.js';
import { AnytoneSession, type AnytoneCodeplug } from './anytone.js';
import { parseRdt } from '../codeplug/rdt.js';
import {
  encodeAnytoneChannel, encodeAnytoneChannelExt, CHANNEL_EXT_OFFSET, encodeAnytoneContact, encodeAnytoneRadioId,
  encodeAnytoneZoneName, encodeAnytoneZoneList, encodeZoneHidden, encodeAnytoneGroupList, encodeAnytoneScanList,
  parseAnytoneSettings, encodeAnytoneSettings, ANYTONE_SETTINGS_SCHEMA, SETTINGS_LEN,
  channelAddr, radioIdAddr, zoneNameAddr, zoneListAddr, grouplistAddr, scanlistAddr,
  CONTACT_BASE, CONTACT_STRIDE,
  encodeAnytoneDtmf, encodeAnytoneTwoTone, encodeAnytoneFiveTone, encodeAnytoneAprs, encodeAnytoneTalkAlias, encodeAnytoneRoamCh, encodeAnytoneRoamZone,
  DTMF_BASE, DTMF_STRIDE, TWOTONE_BASE, TWOTONE_STRIDE, FIVETONE_BASE, FIVETONE_STRIDE,
  ROAMCH_BASE, ROAMCH_STRIDE, ROAMZONE_BASE, ROAMZONE_STRIDE, type AnytoneAprs, type AnytoneTalkAlias, type AnytoneRoamCh,
  encodeAnytoneArc4, encodeAnytoneAes, encodeEncBitmap, encodeBasicEncCodes, ARC4_BASE, ARC4_STRIDE, ARC4_BITMAP, AES_BASE, AES_STRIDE, AES_BITMAP, GD_AES_BASE,
  mhzToFmBcd, encodeFmBitmap, FM_COUNT, FM_STRIDE,
  encodeAnytoneDtmfSettings, type AnytoneDtmfSettings,
  encodeAnytoneTwoToneSettings, type AnytoneTwoToneSettings, encodeAnytoneFiveToneSettings, type AnytoneFiveToneSettings,
  encodeAnytoneOffsetFreqs, encodeAnytoneHotKeys, type AnytoneHotKey, encodeSmsText, encodeSmsBytemap, encodeSmsIndex, smsMsgAddr, SMS_COUNT, SMS_MSG_STRIDE, encodeStatusMsgRegion, encodeStatusMsgBitmap, STATUSMSG_COUNT, encodeAnytoneAlarm, encodeAnytoneAlarmExt, type AnytoneAlarm,
  type AnytoneChannel, type AnytoneContact, type AnytoneRadioId, type AnytoneZone,
  type AnytoneGroupList, type AnytoneScanList,
  type AnytoneDtmf, type AnytoneTwoTone, type AnytoneFiveTone,
} from '../codeplug/anytone.js';
import { encodeV1AddrBook, parseV1AddrBook, v1AddrBookWriteAreas, AB_BITMAP_BLOCK, AB_BITMAP_OFF, AB_MAX, AB_REC, type V1AbContact } from '../codeplug/hd2v1_addrbook.js';
import { TwImageSession, twToImage, imageToTw, TW_FREQSET_OFFSET, composeImageFromRead, writeImageToRadio } from '../codeplug/hd2v1_twimage.js';
import { readV1, writeV1Channels, writeV1RadioIds, writeV1Contacts, writeV1Settings, writeV1Zones, writeV1RxGroupLists, writeV1QuickText, parseV1Freqset, encodeV1Freqset, V1_IARU, CHAN_BLOCK_BASE, CONTACT_BLOCK, ZONE_BLOCK, RXGL_BLOCK, QT_BLOCK, CONFIG_PAGES, SLOT_OFFSET, SLOT_STRIDE, ZONE_REGION_BLOCKS, RXGL_REGION_BLOCKS, QT_REGION_BLOCKS, CONTACT_REGION_BLOCKS, parseV1Contacts, V1_SETTINGS, type V1ReadResult, type V1Channel, type V1RadioId, type V1Contact, type V1Zone, type V1RxGroupList, type V1QuickText, type V1OneKeyCall, type V1Encryption, type V1Dtmf, type V1Fm, type V1Vfos, type V1Freqset } from '../codeplug/hd2v1_radio.js';
import { writeBlock, writeAddrBook, type AddrBookEntry } from './writer.js';
import { codeplugToJson, parseVfoChannels, writeVfoChannels, VFOCH_OFF, VFOCH_TYPE, VFOCH_BLOCK_LEN, applySettings, parseSettings, parseEncryption, applyEncryption, writeChannelData, parseRadioIds, writeRadioIdData, parseZones, writeZoneData, setZoneFormat, getZoneFormat, detectZoneFormat, parseContacts, writeContactData, parseRxGroups, writeRxGroupData, parseQuickText, writeQuickTextData, QUICKTEXT_TYPE, QUICKTEXT_BLOCK_LEN, parseFm, writeFmData, FM_TYPE, FM_BLOCK_LEN, parseFmSetting, applyFmSetting, type FmSettingEdit, parseOneTouch, writeOneTouchData, ONETOUCH_TYPE, ONETOUCH_BLOCK_LEN, parseScans, writeScanData, SCAN_TYPE, SCAN_BLOCK_LEN, parseDmrBasic, applyDmrBasic, DMRBASIC_TYPE, DMRBASIC_BLOCK_LEN, parseAlarms, writeAlarmData, ALARM_TYPE, ALARM_BLOCK_LEN, parseDtmf, writeDtmfData, DTMF_TYPE, DTMF_BLOCK_LEN, type DtmfEdit, parseDtmfSetting, applyDtmfSetting, type DtmfSettingEdit, parseVfoScan, applyVfoScan, VFOSCAN_TYPE, VFOSCAN_BLOCK_LEN, type VfoScanEdit, type ScanEdit, type DmrBasicEdit, type AlarmEdit, type QuickTextEdit, type FmEdit, type OneTouchEdit, BLOB_SIZE, SETTINGDATA_TYPE, CHDATA_TYPE, CHDATA_FULL_LEN, ENCRYPT_TYPE, ENC_BLOCK_LEN, RADIOID_TYPE, RADIOID_BLOCK_LEN, ZONE_TYPE, ZONE_BLOCK_LEN, CONTACT_TYPE, CONTACT_BLOCK_LEN, RXGROUP_TYPE, RXGROUP_BLOCK_LEN, OFF, type SettingsEdit, type ChannelEdit, type EncKey, type RadioIdEdit, type ZoneEdit, type ContactEdit, type RxGroupEdit } from '../codeplug/hd2.js';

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
// macOS exposes each USB serial port twice: /dev/tty.* (dial-IN, BLOCKS on open until carrier
// detect — this hangs "opening...") and /dev/cu.* (call-OUT, opens immediately). Always use cu.
export const toCu = (p: string) => p.replace('/dev/tty.', '/dev/cu.');

function openPort(pathName: string, baud: number): Promise<void> {
  return new Promise((resolve, reject) => {
    port = new SerialPort({ path: toCu(pathName), baudRate: baud, autoOpen: false });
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
const RADIO_VIDS = ['1a86', '10c4', '0403', '067b', '28e9']; // CH34x, CP210x, FTDI, Prolific, GD32/Anytone CDC (D878/GD-AT10G)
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
// V1 (.tw) working state: the original file bytes + parsed channels (with byte offsets), so Save
// overlays only edited name/RX/TX in place and leaves every other byte identical.
let lastTw: Buffer | null = null;
let lastTwChannels: import('../codeplug/hd2v1.js').TwChannel[] = [];
let lastTwPath: string | null = null;
let lastV1: V1ReadResult | null = null;
// OEM .tw opened as a full codeplug (decoded image + the readV1 result over it). Kept SEPARATE from lastV1 (the live
// radio baseline) so a file is never mistaken for what is on the radio.
let twImage: Buffer | null = null;
let twV1: V1ReadResult | null = null;   // baseline from the last live V1 radio read (for write-back)
let lastV1Path: string | null = null;

ipcMain.handle('radio:read', async () => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    const { blob, lengths } = await readCodeplug(port, (phase, done, total) => {
      win?.webContents.send('read:progress', { phase, done, total });
    });
    setZoneFormat(detectZoneFormat(blob));   // auto-detect stock 48-byte vs MassiOS 80-byte zones from the data (no manual toggle)
    const parsed = codeplugToJson(blob);
    lastBlob = blob; lastLengths = lengths;
    return { ok: true, zoneFormat: getZoneFormat().rec === 80 ? 'massios' : 'stock', model: parsed.model, versions: parsed.versions, channelCount: parsed.channelCount, settings: parsed.settings, channels: parsed.channels, zones: parsed.zones, encryption: parsed.encryption, radioIds: parsed.radioIds, contacts: parsed.contacts, rxGroups: parsed.rxGroups, quickText: parsed.quickText, fm: parsed.fm, oneTouch: parsed.oneTouch, vfoChannels: parsed.vfoChannels, scans: parsed.scans, dmrBasic: parsed.dmrBasic, alarms: parsed.alarms, dtmf: parsed.dtmf, dtmfSetting: parsed.dtmfSetting, vfoScan: parsed.vfoScan };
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

// Open a saved .json codeplug (the V3 format) as the working baseline — edit + Write without reading the radio.
// The exact bytes are embedded INSIDE the .json (base64 "_rawBase64"), so the .json is fully self-contained —
// no .bin companion needed. Older .json files (pre-embed) fall back to a .bin sibling if one is beside them.
// HD2 "always available": load a bundled default codeplug on launch so every screen is populated and
// editable with NO radio read (full parse, so contacts/RX-groups are present for the channel editor).
ipcMain.handle('codeplug:hd2Blank', async () => {
  const fs = await import('node:fs'); const pathMod = await import('node:path');
  for (const p of [pathMod.join(__dirname, '..', 'hd2-default.bin'), pathMod.join(__dirname, 'hd2-default.bin'), pathMod.join(process.cwd(), 'hd2-default.bin')]) {
    try {
      if (!fs.existsSync(p)) continue;
      const buf = fs.readFileSync(p);
      if (buf.length !== BLOB_SIZE) continue;
      lastBlob = Buffer.from(buf); lastLengths = {};
      const parsed = codeplugToJson(lastBlob);
      return { ok: true, blank: true, model: parsed.model, versions: parsed.versions, channelCount: parsed.channelCount, settings: parsed.settings, channels: parsed.channels, zones: parsed.zones, encryption: parsed.encryption, radioIds: parsed.radioIds, contacts: parsed.contacts, rxGroups: parsed.rxGroups, quickText: parsed.quickText, fm: parsed.fm, oneTouch: parsed.oneTouch, vfoChannels: parsed.vfoChannels, scans: parsed.scans, dmrBasic: parsed.dmrBasic, alarms: parsed.alarms, dtmf: parsed.dtmf, dtmfSetting: parsed.dtmfSetting, vfoScan: parsed.vfoScan };
    } catch { /* try next */ }
  }
  return { ok: false, error: 'no bundled default codeplug' };
});
ipcMain.handle('codeplug:open', async () => {
  const { dialog } = await import('electron');
  const res = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'Codeplug (JSON)', extensions: ['json'] }, { name: 'Raw codeplug', extensions: ['bin'] }] });
  if (res.canceled || !res.filePaths[0]) return { ok: false, error: 'canceled' };
  const fs = await import('node:fs');
  const srcPath = res.filePaths[0];
  let buf: Buffer;
  let openZoneFmt: 'massios' | 'stock' | undefined;
  if (/\.json$/i.test(srcPath)) {
    // Self-contained .json: exact bytes are embedded as base64 "_rawBase64". Read them straight out.
    let obj: Record<string, unknown>;
    try { obj = JSON.parse(fs.readFileSync(srcPath, 'utf8')); }
    catch { return { ok: false, error: 'this .json is not valid JSON' }; }
    if (obj && (obj._zoneFormat === 'massios' || obj._zoneFormat === 'stock')) openZoneFmt = obj._zoneFormat;
    const raw = obj && typeof obj._rawBase64 === 'string' ? (obj._rawBase64 as string) : '';
    if (raw) {
      buf = Buffer.from(raw, 'base64');
    } else {
      // Legacy .json (saved before bytes were embedded) → fall back to a .bin sibling if present.
      const sib = srcPath.replace(/\.json$/i, '.bin');
      if (!fs.existsSync(sib)) return { ok: false, error: 'This older .json has no embedded bytes and no .bin beside it. Open its .bin once (or read the radio) and Save again — the new .json will be self-contained.' };
      buf = fs.readFileSync(sib);
    }
  } else {
    buf = fs.readFileSync(srcPath); // raw .bin opened directly
  }
  if (buf.length !== BLOB_SIZE) return { ok: false, error: `not an HD2 codeplug (${buf.length} bytes, expected ${BLOB_SIZE})` };
  // Match the zone layout the file was saved with; legacy .json / raw .bin carry no tag → auto-detect from the data.
  setZoneFormat(openZoneFmt ? openZoneFmt === 'massios' : detectZoneFormat(buf));
  lastBlob = Buffer.from(buf); lastLengths = {};
  const parsed = codeplugToJson(lastBlob);
  return { ok: true, zoneFormat: getZoneFormat().rec === 80 ? 'massios' : 'stock', model: parsed.model, versions: parsed.versions, channelCount: parsed.channelCount, settings: parsed.settings, channels: parsed.channels, zones: parsed.zones, encryption: parsed.encryption, radioIds: parsed.radioIds, contacts: parsed.contacts, rxGroups: parsed.rxGroups, quickText: parsed.quickText, fm: parsed.fm, oneTouch: parsed.oneTouch, vfoChannels: parsed.vfoChannels, scans: parsed.scans, dmrBasic: parsed.dmrBasic, alarms: parsed.alarms, dtmf: parsed.dtmf, dtmfSetting: parsed.dtmfSetting, vfoScan: parsed.vfoScan };
});

// Open an older Ailunce HD2 V1 codeplug (the Retevis ".tw" format). READ-ONLY: we decode and
// display channels, but never write a .tw back or drive the V1 radio until round-trip is proven.
ipcMain.handle('codeplug:openV1', async () => {
  const { dialog } = await import('electron');
  const res = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'HD2 V1 codeplug (.tw)', extensions: ['tw'] }] });
  if (res.canceled || !res.filePaths[0]) return { ok: false, error: 'canceled' };
  const fs = await import('node:fs');
  try {
    const buf = fs.readFileSync(res.filePaths[0]);
    // Full decode: the OEM .tw is a compressed image of the whole codeplug (twcodec.ts); read it with the SAME
    // readV1() the radio uses, over an image-backed session (hd2v1_twimage.ts).
    try {
      const img = twToImage(buf);
      const r = await readV1(new TwImageSession(img) as any);
      r.freqset = parseV1Freqset(img.subarray(TW_FREQSET_OFFSET, TW_FREQSET_OFFSET + 16));
      twImage = img; twV1 = r; lastTwPath = res.filePaths[0]; lastTw = null;
      return { ...v1ReadPayload(r, ''), fullImage: true, path: res.filePaths[0] };
    } catch (e) { twImage = null; twV1 = null; /* not a full-image .tw — fall back to the legacy record parser */ }
    const cp = parseTw(buf);
    if (cp.channelCount === 0) return { ok: false, error: 'No channels found — is this an Ailunce HD2 V1 .tw file?' };
    lastTw = buf; lastTwChannels = cp.channels; lastTwPath = res.filePaths[0];
    // Map to the grid's channel shape (name/RX/TX editable; other fields preserved as raw for now).
    const channels = cp.channels.map((c, i) => ({
      num: i + 1, name: c.name, rxMHz: c.rxMHz, txMHz: c.txMHz,
      modeCode: 0, mode: 'Analog', bwCode: 0, bandwidth: '', pwCode: 0, power: '',
      rxTone: { type: 'off' }, txTone: { type: 'off' },
      colorCode: 0, slot: 0, txContact: 0, encrypt: false, encryptType: 0,
      approx: c.approx,
    }));
    return { ok: true, model: 'Ailunce HD2 V1 · .tw', channelCount: cp.channelCount, channels };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

// Save an edited V1 .tw. Overlays the grid's name/RX/TX onto the original bytes at their recorded
// offsets (every other byte untouched → unedited channels are byte-identical). Edits that change a
// field's byte length are refused and reported, never silently corrupting the record stream.
// Save an OEM-format .tw opened as a full image: replay the edits onto a copy of the image with the same write
// sequence the radio uses, put the FreqSet table at its image offset, and re-encode (byte-identical when unedited).
ipcMain.handle('codeplug:saveV1Image', async (_e, payload: V1WritePayload, saveAs: boolean) => {
  // After a live Read (no .tw open) compose the OEM image from what was read — the OEM can Save right after Read too.
  let fromRead = false;
  if (!twImage || !twV1) {
    if (!lastV1) return { ok: false, error: 'Read the radio or open an HD2 V1 .tw first' };
    twImage = composeImageFromRead(lastV1, payload.freqset ?? lastV1.freqset ?? V1_IARU[1], CHAN_BLOCK_BASE, CONTACT_BLOCK, ZONE_BLOCK, RXGL_BLOCK, QT_BLOCK, encodeV1Freqset);
    twV1 = await readV1(new TwImageSession(Buffer.from(twImage)) as any);
    twV1.freqset = parseV1Freqset(twImage.subarray(TW_FREQSET_OFFSET, TW_FREQSET_OFFSET + 16));
    lastTwPath = null; fromRead = true;
  }
  const img = Buffer.from(twImage);
  const sess = new TwImageSession(img);
  try {
    const edited = mergeV1Channels(twV1, payload);
    await applyV1Writes(sess, twV1, { ...payload, freqset: undefined }, edited);
    if (payload.freqset) encodeV1Freqset(img.subarray(TW_FREQSET_OFFSET, TW_FREQSET_OFFSET + 16), payload.freqset).copy(img, TW_FREQSET_OFFSET);
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
  let p = lastTwPath ?? '';
  if (saveAs || !p || fromRead) {
    const { dialog } = await import('electron');
    const r = await dialog.showSaveDialog(win!, { defaultPath: p || 'codeplug.tw', filters: [{ name: 'HD2 V1 codeplug (.tw)', extensions: ['tw'] }] });
    if (r.canceled || !r.filePath) return { ok: false, error: 'canceled' };
    p = r.filePath.endsWith('.tw') ? r.filePath : r.filePath + '.tw';
  }
  writeFileSync(p, imageToTw(img));
  // the saved file is the new baseline
  twImage = img; twV1 = await readV1(new TwImageSession(Buffer.from(img)) as any);
  twV1.freqset = parseV1Freqset(img.subarray(TW_FREQSET_OFFSET, TW_FREQSET_OFFSET + 16));
  lastTwPath = p;
  return { ok: true, path: p };
});

// Write the opened OEM .tw (plus Massi's edits) to the V1 radio as a whole codeplug — the OEM's Open-then-Write.
ipcMain.handle('radio:writeV1Image', async (_e, payload: V1WritePayload) => {
  if (!twImage || !twV1) return { ok: false, error: 'open an HD2 V1 .tw first' };
  const img = Buffer.from(twImage);
  try { await applyV1Writes(new TwImageSession(img), twV1, { ...payload, freqset: undefined }, mergeV1Channels(twV1, payload)); }
  catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
  if (payload.freqset) encodeV1Freqset(img.subarray(TW_FREQSET_OFFSET, TW_FREQSET_OFFSET + 16), payload.freqset).copy(img, TW_FREQSET_OFFSET);
  const list = await SerialPort.list();
  const hit = list.find((p) => RADIO_VIDS.includes((p.vendorId ?? '').toLowerCase()) || /usbserial|wchusb|SLAB/i.test(p.path));
  if (!hit) return { ok: false, error: 'no radio serial port found — is the cable plugged in?' };
  if (port?.isOpen) await new Promise<void>((r) => port!.close(() => r()));
  let session: C7000Session | null = null;
  try {
    session = await C7000Session.open(toCu(hit.path));
    await session.begin();
    // How far the radio's channel table currently reaches, so stale slots past the file's last channel are overwritten too.
    const radioNow = await readV1(session);
    const fileSlots = (await readV1(new TwImageSession(img) as any)).channels.reduce((m, c) => Math.max(m, (c.slotIndex ?? 0) + 1), 0);
    const radioSlots = radioNow.channels.reduce((m, c) => Math.max(m, (c.slotIndex ?? 0) + 1), 0);
    const chanBlocks = Math.ceil((SLOT_OFFSET + Math.max(fileSlots, radioSlots, 1) * SLOT_STRIDE) / 0x400);
    const contactBlocks = Math.min(CONTACT_REGION_BLOCKS, Math.ceil((Math.max(parseV1Contacts(Buffer.concat(Array.from({ length: CONTACT_REGION_BLOCKS }, (_, k) => img.subarray(0x10050 + k * 0x400, 0x10050 + (k + 1) * 0x400)))).length, radioNow.contacts.length) + 1) * 72 / 0x400));
    if ((payload as any).updateTime !== false) await session.writeEnable();   // OEM: only when "Update the Radio system time" = Yes
    const r = await writeImageToRadio(session, img, CONFIG_PAGES, [
      { base: CHAN_BLOCK_BASE, blocks: chanBlocks, what: 'channels' },
      { base: CONTACT_BLOCK, blocks: contactBlocks, what: 'contacts' },
      { base: ZONE_BLOCK, blocks: ZONE_REGION_BLOCKS, what: 'zones' },
      { base: RXGL_BLOCK, blocks: RXGL_REGION_BLOCKS, what: 'RX group lists' },
      { base: QT_BLOCK, blocks: QT_REGION_BLOCKS, what: 'quick text' },
    ], (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    // FreqSet from the file (image 0xB7050) — the OEM writes it last, just before END.
    if (!(await session.writeFreqset(Buffer.from(img.subarray(TW_FREQSET_OFFSET, TW_FREQSET_OFFSET + 16))))) throw new Error('FreqSet write not acknowledged');
    await session.end(); session = null;
    return { ok: true, chunksWritten: r.written + 1 };
  } catch (e: any) {
    try { await session?.end(); } catch { /* ignore */ }
    return { ok: false, error: String(e?.message ?? e) };
  }
});

ipcMain.handle('codeplug:saveV1', async (_e, edits: Array<{ name: string; rxMHz: number; txMHz: number }>) => {
  if (!lastTw || lastTwChannels.length === 0) return { ok: false, error: 'open a .tw first' };
  if (edits.length !== lastTwChannels.length) return { ok: false, error: `channel count changed (${edits.length} vs ${lastTwChannels.length}); add/remove isn’t supported for .tw yet` };
  const merged = lastTwChannels.map((c, i) => ({ ...c, name: edits[i].name, rxMHz: edits[i].rxMHz, txMHz: edits[i].txMHz }));
  const { buf, skipped } = serializeTw(lastTw, merged);
  const { dialog } = await import('electron');
  const def = lastTwPath ? lastTwPath.replace(/\.tw$/i, '') + '_edited.tw' : 'edited.tw';
  const res = await dialog.showSaveDialog(win!, { defaultPath: def, filters: [{ name: 'HD2 V1 codeplug (.tw)', extensions: ['tw'] }] });
  if (res.canceled || !res.filePath) return { ok: false, error: 'canceled' };
  const fs = await import('node:fs');
  const p = res.filePath.endsWith('.tw') ? res.filePath : res.filePath + '.tw';
  fs.writeFileSync(p, buf);
  return { ok: true, path: p, skipped };
});

// Shared by the live radio read and the OEM .tw file open: the renderer payload for a V1ReadResult.
function v1ReadPayload(res: V1ReadResult, version: string) {
  // Place each channel at its real SLOT (the OEM table can have holes); holes become empty placeholders.
  const chans: V1Channel[] = [];
  res.channels.forEach((c, i) => { const at = c.slotIndex ?? i; while (chans.length < at) chans.push({ num: chans.length + 1, name: '', rxMHz: 0, txMHz: 0, modeCode: 0, bwCode: 1, pwCode: 3, rxTone: { type: 'off' }, txTone: { type: 'off' }, colorCode: 1, slot: 0, scanAdd: false, empty: true }); chans.push({ ...c, src: i }); });
  // Map to the grid's channel shape. Spread the full parsed channel so EVERY extended field
  // (tot, vox, workAlone, relay, gps*, dmrMode, txAuthority, pttId, enc*, kill/wake, contact, ...)
  // reaches the renderer's channel editor — otherwise the modal shows defaults, not the radio's values.
  const channels = chans.map((c, i) => ({
    ...c,
    num: i + 1, mode: c.modeCode ? 'Digital' : 'Analog', src: c.empty ? undefined : c.src,
    bandwidth: '', power: '',
    txContact: c.contact ?? 0, encrypt: (c.encFamily ?? 0) !== 0, encryptType: c.encFamily ?? 0,
    autoScan: c.scanAdd,   // HD2 V1 "Scan Add" shows as the Auto Scan checkbox
    rxGroup: 0, rxGroupMembers: c.rxGroup ?? [],   // V1 rxGroup is a MEMBER LIST (number[]); expose separately (renderer rxGroup is a numeric id for other radios)
  }));
  const radioIds = res.radioIds.map((r) => ({ num: r.num, alias: r.alias, id: r.id }));
  const contacts = res.contacts.map((c) => ({ num: c.num, alias: c.alias, callType: c.callType, dmrId: c.dmrId, city: c.city, state: c.state, country: c.country }));
  return { ok: true as const, model: 'Ailunce HD2 V1 · .tw', version, channelCount: channels.length, channels, radioIds, contacts, zones: res.zones, rxGroupLists: res.rxGroupLists, quickText: res.quickText, oneKeyCall: res.oneKeyCall, encryption: res.encryption, dtmf: res.dtmf, fm: res.fm, vfos: res.vfos, freqset: res.freqset, v1Settings: res.settings, v1SettingsSchema: V1_SETTINGS, radioInfo: { model: res.info.model, serial: res.info.serial, firmware: version, date: res.info.date } };
}

// HD2 V1 Address Book (OEM Read Contacts / Write Contacts) — layout + session from the OEM V1.10 captures (hd2v1_addrbook.ts).
async function v1AbPort(): Promise<string | null> {
  const list = await SerialPort.list();
  const hit = list.find((p) => RADIO_VIDS.includes((p.vendorId ?? '').toLowerCase()) || /usbserial|wchusb|SLAB/i.test(p.path));
  if (port?.isOpen) await new Promise<void>((r) => port!.close(() => r()));
  return hit ? toCu(hit.path) : null;
}
ipcMain.handle('radio:readV1AddrBook', async () => {
  const path0 = await v1AbPort(); if (!path0) return { ok: false, error: 'no radio serial port found — is the cable plugged in?' };
  let session: C7000Session | null = null;
  try {
    session = await C7000Session.open(path0); await session.begin();
    const blocks = new Map<number, Uint8Array>();
    // bitmap first (count), then exactly the record blocks in use
    const bmBlocks = Math.ceil((AB_BITMAP_OFF + Math.ceil(AB_MAX / 8)) / 1024);
    for (let b = 0; b < bmBlocks; b++) {
      const d = await session.readBlock(AB_BITMAP_BLOCK + b); if (!d) throw new Error(`read failed at block 0x${(AB_BITMAP_BLOCK + b).toString(16)}`);
      blocks.set(AB_BITMAP_BLOCK + b, d);
      win?.webContents.send('read:progress', { phase: 'reading address book', done: b + 1, total: bmBlocks });
      if (d.subarray(b === 0 ? AB_BITMAP_OFF : 0).every((x) => x === 0xff)) break;   // rest of the bitmap is unused
    }
    const count = (() => { let k = 0; const at = (i: number) => blocks.get(AB_BITMAP_BLOCK + Math.floor((AB_BITMAP_OFF + (i >> 3)) / 1024))?.[(AB_BITMAP_OFF + (i >> 3)) % 1024] ?? 0xff; while (k < AB_MAX && !(at(k) & (1 << (k & 7)))) k++; return k; })();
    const recBlocks = Math.ceil((count * AB_REC) / 1024);
    for (let b = 0; b < recBlocks; b++) {
      const d = await session.readBlock(b); if (!d) throw new Error(`read failed at block 0x${b.toString(16)}`);
      blocks.set(b, d);
      win?.webContents.send('read:progress', { phase: 'reading address book', done: b + 1, total: recBlocks });
    }
    await session.end(); session = null;
    return { ok: true, contacts: parseV1AddrBook(blocks) };
  } catch (e: any) { try { await session?.end(); } catch { /* */ } return { ok: false, error: String(e?.message ?? e) }; }
});
ipcMain.handle('radio:writeV1AddrBook', async (_e, contacts: V1AbContact[]) => {
  const path0 = await v1AbPort(); if (!path0) return { ok: false, error: 'no radio serial port found — is the cable plugged in?' };
  let session: C7000Session | null = null;
  try {
    const chunks = encodeV1AddrBook(contacts);   // throws on > AB_MAX
    session = await C7000Session.open(path0); await session.begin();
    if (!(await session.addrBookWriteBegin())) throw new Error('the radio did not accept the address-book write session');
    const order = v1AddrBookWriteAreas(contacts.length).flatMap(([a, b]) => { const o: number[] = []; for (let k = a; k <= b; k += 4) o.push(k); return o; });
    let done = 0;
    for (const blk of order) {
      const ok = await session.write(0x31, blk, Buffer.from(chunks.get(blk)!), Math.floor((done * 100) / order.length));
      if (!ok) throw new Error(`write not acknowledged at block 0x${blk.toString(16)}`);
      done++; win?.webContents.send('read:progress', { phase: 'writing address book', done, total: order.length });
    }
    session = null;   // the OEM sends no END after Write Contacts — leave the radio as the OEM does
    return { ok: true, count: contacts.length };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

// Read the older HD2 (V1) live over the C7000 serial protocol. READ-ONLY.
ipcMain.handle('radio:readV1', async () => {
  // Find the radio's serial port; free the V3 port first so we can open it for the C7000 session.
  const list = await SerialPort.list();
  const hit = list.find((p) => RADIO_VIDS.includes((p.vendorId ?? '').toLowerCase()) || /usbserial|wchusb|SLAB/i.test(p.path));
  if (!hit) return { ok: false, error: 'no radio serial port found — is the cable plugged in?' };
  if (port?.isOpen) await new Promise<void>((r) => port!.close(() => r()));
  let session: C7000Session | null = null;
  try {
    session = await C7000Session.open(toCu(hit.path));
    const version = await session.begin();
    const res = await readV1(session, (done, total) => {
      win?.webContents.send('read:progress', { phase: 'reading channels', done, total });
    });
    await session.end(); session = null;
    lastV1 = res;                      // keep the baseline so Write can overlay onto it
    twImage = null; twV1 = null;       // a fresh radio read replaces any open/composed .tw document
    lastV1Path = hit.path;
    // DEBUG CAPTURE: dump the raw config region on every read so field offsets can be found by
    // diffing two reads (change a setting on the radio/CPS, read again, diff). Writes to Desktop/V1.
    try {
      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      // home-root is not TCC-protected (Desktop/Documents are), so this write always succeeds.
      writeFileSync(path.join(os.homedir(), `massi-config-${ts}.bin`), res.settingsRegion);
      writeFileSync(path.join(os.homedir(), 'massi-config-latest.bin'), res.settingsRegion);
      try { const dir = path.join(os.homedir(), 'Desktop', 'V1'); mkdirSync(dir, { recursive: true }); writeFileSync(path.join(dir, 'massi-config-latest.bin'), res.settingsRegion); } catch { /* Desktop may be TCC-blocked */ }
    } catch { /* non-fatal */ }
    return v1ReadPayload(res, version);
  } catch (e: any) {
    try { await session?.end(); } catch { /* ignore */ }
    return { ok: false, error: String(e?.message ?? e) };
  }
});

// PowerOn Logo (boot picture) for the HD2 V1 — read/write the 160×128 RGB565 image (40960 B)
// over the C7000 cable protocol (0x31 large bank, 40 blocks, "END" commit). Mirrors the OEM CPS.
async function openV1Session(): Promise<{ session: C7000Session; version: string } | { error: string }> {
  const list = await SerialPort.list();
  const hit = list.find((p) => RADIO_VIDS.includes((p.vendorId ?? '').toLowerCase()) || /usbserial|wchusb|SLAB/i.test(p.path));
  if (!hit) return { error: 'no radio serial port found — is the cable plugged in?' };
  if (port?.isOpen) await new Promise<void>((r) => port!.close(() => r()));
  const session = await C7000Session.open(toCu(hit.path));
  const version = await session.begin();
  return { session, version };
}

// Non-destructive scan: locate the boot-logo region on the radio and return it + the block offset.
ipcMain.handle('radio:readV1Logo', async () => {
  let session: C7000Session | null = null;
  try {
    const s = await openV1Session();
    if ('error' in s) return { ok: false, error: s.error };
    session = s.session;
    const res = await session.findLogo((done, total) =>
      win?.webContents.send('read:progress', { phase: 'scanning for logo', done, total }));
    await session.end(); session = null;
    if (!res.found)
      return { ok: false, error: 'no boot-logo region found on the radio (scan was non-destructive — nothing written)', candidates: res.candidates };
    return { ok: true, data: res.data!.toString('base64'), bytes: res.data!.length, blockOffset: res.blockOffset, candidates: res.candidates };
  } catch (e: any) {
    try { await session?.end(); } catch { /* ignore */ }
    return { ok: false, error: String(e?.message ?? e) };
  }
});

// Write the logo ONLY to a block offset a prior read located (never a guessed offset).
ipcMain.handle('radio:writeV1Logo', async (_e, b64: string, blockOffset: number) => {
  let session: C7000Session | null = null;
  try {
    if (!Number.isInteger(blockOffset) || blockOffset < 0)
      return { ok: false, error: 'Read from radio first — Write only targets the located logo region, never a guessed address' };
    const data = Buffer.from(b64, 'base64');
    const s = await openV1Session();
    if ('error' in s) return { ok: false, error: s.error };
    session = s.session;
    const ok = await session.writeLogo(blockOffset, data, (done, total) =>
      win?.webContents.send('read:progress', { phase: 'writing logo', done, total }));
    await session.end(); session = null;   // "END" commits + reboots
    return ok ? { ok: true } : { ok: false, error: 'logo write was not acknowledged by the radio' };
  } catch (e: any) {
    try { await session?.end(); } catch { /* ignore */ }
    return { ok: false, error: String(e?.message ?? e) };
  }
});

// Write edited channels back to the older HD2 (V1) over C7000. Edits EXISTING channels only
// (rename/retune/tones/mode/CC/slot) — the channel-presence bitmap is untouched, so add/remove
// isn't supported here. Requires a prior live Read (the baseline it overlays onto).
type V1WritePayload = { updateTime?: boolean; channels?: Array<Partial<V1Channel>>; radioIds?: V1RadioId[]; contacts?: V1Contact[]; settings?: Record<string, number | string | boolean>; zones?: V1Zone[]; rxGroupLists?: V1RxGroupList[]; quickText?: V1QuickText[]; oneKeyCall?: V1OneKeyCall[]; enc?: Partial<V1Encryption>; dtmf?: V1Dtmf; fm?: V1Fm; vfos?: Partial<V1Vfos>; freqset?: V1Freqset };
// The V1 write sequence, shared by the live radio (C7000Session) and .tw Save (TwImageSession over the image).
async function applyV1Writes(session: any, lv: V1ReadResult, payload: V1WritePayload, edited: V1Channel[]): Promise<number> {
  const chEdits = payload.channels;
  let chunks = 0;
  if (chEdits) {
    const res = await writeV1Channels(session, lv, edited, (phase, done, total) => {
      win?.webContents.send('read:progress', { phase, done, total });
    });
    if (res.failed.length) throw new Error(`some channel blocks were not acknowledged: ${res.failed.map((b) => '0x' + b.toString(16)).join(', ')}`);
    chunks += res.chunksWritten;
  }
  if (payload.contacts) {
    const r = await writeV1Contacts(session, lv, payload.contacts);
    chunks += r.written;
  }
  if (payload.zones) {
    const r = await writeV1Zones(session, lv, payload.zones);
    chunks += r.written;
  }
  if (payload.rxGroupLists) {
    const r = await writeV1RxGroupLists(session, lv, payload.rxGroupLists);
    chunks += r.written;
  }
  if (payload.quickText) {
    const r = await writeV1QuickText(session, lv, payload.quickText);
    chunks += r.written;
  }
  // Settings AND radio IDs both live in the 0x0F config partition, which the radio only commits
  // as a WHOLE on END — so they go through one full-partition write (read all config, overlay the
  // edits, write all 111 pages). A partial write silently corrupts the committed config.
  if (payload.settings || payload.radioIds || payload.oneKeyCall || payload.enc || payload.dtmf || payload.fm || payload.vfos || v1Presence(lv, edited)) {
    const r = await writeV1Settings(session, lv, payload.settings ?? {}, payload.radioIds, (phase, done, total) => {
      win?.webContents.send('read:progress', { phase, done, total });
    }, payload.oneKeyCall, payload.enc, payload.dtmf, payload.fm, payload.vfos, v1Presence(lv, edited));
    chunks += r.written;
  }
  return chunks;
}

// Per-slot presence for the channel bitmaps when the table's shape changed (count, holes, or order); undefined = unchanged.
function v1Presence(lv: V1ReadResult, edited: V1Channel[]): boolean[] | undefined {
  const before = lv.channels.map((c, i) => c.slotIndex ?? i);
  const after: number[] = []; edited.forEach((c, i) => { if (!c.empty) after.push(i); });
  if (JSON.stringify(before) === JSON.stringify(after)) return undefined;
  return edited.map((c) => !c.empty);
}
function mergeV1Channels(lv: V1ReadResult, payload: V1WritePayload): V1Channel[] {
  const chEdits = payload.channels;
  // Each edit carries `src` (its original index) once the list was re-ordered/inserted/deleted; a channel without a src
  // is new and starts from an empty analog channel (the codec lays it on the OEM new-channel record).
  const hasLayout = !!chEdits && (chEdits.length !== lv.channels.length || chEdits.some((e, i) => e.empty || (e.src !== undefined && e.src !== i)) || lv.channels.some((c, i) => c.slotIndex !== undefined && c.slotIndex !== i));
  const blank: V1Channel = { num: 0, name: '', rxMHz: 0, txMHz: 0, modeCode: 0, bwCode: 1, pwCode: 3, rxTone: { type: 'off' }, txTone: { type: 'off' }, colorCode: 1, slot: 0, scanAdd: false };
  return chEdits
    ? (hasLayout ? chEdits.map((e) => (e.src !== undefined && lv.channels[e.src] ? lv.channels[e.src] : blank)) : lv.channels).map((base, i) => {
      const e = chEdits[i] ?? {};
      if (e.empty) return { ...blank, empty: true };
      return {
        ...base,
        src: hasLayout ? e.src : undefined,
        name: e.name ?? base.name, rxMHz: e.rxMHz ?? base.rxMHz, txMHz: e.txMHz ?? base.txMHz,
        modeCode: e.modeCode ?? base.modeCode, bwCode: e.bwCode ?? base.bwCode, pwCode: e.pwCode ?? base.pwCode,   // pwCode was missing → TX Power edits were dropped (fixed 2026-12-19)
        rxTone: e.rxTone ?? base.rxTone, txTone: e.txTone ?? base.txTone,
        colorCode: e.colorCode ?? base.colorCode, slot: e.slot ?? base.slot,
        scanAdd: e.scanAdd ?? base.scanAdd,
        // extended boolean fields (offsets verified / HW round-trip before each is enabled)
        workAlone: e.workAlone ?? base.workAlone,
        relay: e.relay ?? base.relay, gpsEnable: e.gpsEnable ?? base.gpsEnable, txGps: e.txGps ?? base.txGps,
        tot: e.tot ?? base.tot, voxEnable: e.voxEnable ?? base.voxEnable, voxLevel: e.voxLevel ?? base.voxLevel,
        dmrMode: e.dmrMode ?? base.dmrMode, rxGpsInfo: e.rxGpsInfo ?? base.rxGpsInfo, txAuthDigital: e.txAuthDigital ?? base.txAuthDigital,
        txAuthority: e.txAuthority ?? base.txAuthority, pttId: e.pttId ?? base.pttId, fixedKeyDec: e.fixedKeyDec ?? base.fixedKeyDec,
        rxAllPc: e.rxAllPc ?? base.rxAllPc, promiscuous: e.promiscuous ?? base.promiscuous, promiscuousMode: e.promiscuousMode ?? base.promiscuousMode, gpsTiming: e.gpsTiming ?? base.gpsTiming,
        encFamily: e.encFamily ?? base.encFamily, aesVariant: e.aesVariant ?? base.aesVariant, encKey: e.encKey ?? base.encKey,
        contact: e.contact ?? base.contact, killCode: e.killCode ?? base.killCode, wakeCode: e.wakeCode ?? base.wakeCode,
        gpsContact: e.gpsContact ?? base.gpsContact, idSetting: e.idSetting ?? base.idSetting,
        dtmfEnable: e.dtmfEnable ?? base.dtmfEnable, dtmfSignal: e.dtmfSignal ?? base.dtmfSignal,
        rxGroup: (e as any).rxGroupMembers ?? base.rxGroup,   // renderer sends members as rxGroupMembers
      };
    })
    : lv.channels;
}

ipcMain.handle('radio:writeV1', async (_e, payload: { channels?: Array<Partial<V1Channel>>; radioIds?: V1RadioId[]; contacts?: V1Contact[]; settings?: Record<string, number | string | boolean>; zones?: V1Zone[]; rxGroupLists?: V1RxGroupList[]; quickText?: V1QuickText[]; oneKeyCall?: V1OneKeyCall[]; enc?: Partial<V1Encryption>; dtmf?: V1Dtmf; fm?: V1Fm; vfos?: Partial<V1Vfos>; freqset?: V1Freqset; updateTime?: boolean }) => {
  if (!lastV1) return { ok: false, error: 'read the radio first (Write overlays onto what was read)' };
  const path = lastV1Path;
  if (!path) return { ok: false, error: 'no radio port — read again' };
  const lv = lastV1;
  const edited = mergeV1Channels(lv, payload);
  if (port?.isOpen) await new Promise<void>((r) => port!.close(() => r()));
  let session: C7000Session | null = null;
  try {
    session = await C7000Session.open(toCu(path));
    await session.begin();
    // `68 0f 05` + clock: the OEM sends it only when "Update the Radio system time" = Yes (OEM capture 2026-12-20). An older
    // Massi note says config writes revert without it — not yet re-proven with a real change under "No" (PARITY_GAPS.md).
    if (payload.updateTime !== false) await session.writeEnable();
    const chunks = await applyV1Writes(session, lv, payload, edited);
    // FreqSet = the OEM's last frame before END (bank 0x0E, captured 2026-12-20).
    if (payload.freqset && !(await session.writeFreqset(encodeV1Freqset(Buffer.alloc(16, 0xff), payload.freqset)))) throw new Error('FreqSet write not acknowledged');
    await session.end(); session = null;   // END commits + reboots the radio
    // Refresh the baseline so the grid reflects what's now on the radio.
    lastV1 = { ...lv, channels: edited, radioIds: payload.radioIds ?? lv.radioIds, contacts: payload.contacts ?? lv.contacts, settings: payload.settings ?? lv.settings, zones: payload.zones ?? lv.zones, rxGroupLists: payload.rxGroupLists ?? lv.rxGroupLists, quickText: payload.quickText ?? lv.quickText, oneKeyCall: payload.oneKeyCall ?? lv.oneKeyCall, encryption: payload.enc ? { ...lv.encryption, ...payload.enc } : lv.encryption, dtmf: payload.dtmf ?? lv.dtmf, fm: payload.fm ?? lv.fm, vfos: payload.vfos ? { a: payload.vfos.a ?? lv.vfos.a, b: payload.vfos.b ?? lv.vfos.b } : lv.vfos, freqset: payload.freqset ?? lv.freqset };
    return { ok: true, chunksWritten: chunks };
  } catch (e: any) {
    try { await session?.end(); } catch { /* ignore */ }
    return { ok: false, error: String(e?.message ?? e) };
  }
});

// ---- Baofeng BF-F8HP (UV-5R protocol) ----
let lastBF: Buffer | null = null;   // baseline image from the last BF-F8HP read (for write-back)
function findRadioPort(list: Awaited<ReturnType<typeof SerialPort.list>>) {
  return list.find((p) => RADIO_VIDS.includes((p.vendorId ?? '').toLowerCase()) || /usbserial|wchusb|SLAB/i.test(p.path));
}
ipcMain.handle('radio:readBFF8HP', async () => {
  const hit = findRadioPort(await SerialPort.list());
  if (!hit) return { ok: false, error: 'no serial port found — plug in the BF-F8HP programming cable' };
  if (port?.isOpen) await new Promise<void>((r) => port!.close(() => r()));
  let s: UV5RSession | null = null;
  try {
    s = await UV5RSession.open(toCu(hit.path));
    const img = await s.download((done, total) => win?.webContents.send('read:progress', { phase: 'reading BF-F8HP', done, total }));
    await s.close(); s = null;
    lastBF = img;
    const channels = parseBFF8HP(img);
    return { ok: true, model: 'Baofeng BF-F8HP', channelCount: channels.length, channels, settings: parseBFF8HPSettings(img), settingsSchema: BFF8HP_SETTINGS_SCHEMA, dtmf: parseBFDtmf(img), vfos: parseBFVfos(img) };
  } catch (e: any) {
    try { await s?.close(); } catch { /* ignore */ }
    return { ok: false, error: String(e?.message ?? e) };
  }
});
ipcMain.handle('radio:writeBFF8HP', async (_e, payload: BFChannel[] | { channels?: BFChannel[]; settings?: Record<string, number | boolean>; dtmf?: BFDtmf; vfos?: BFVfos }) => {
  if (!lastBF) return { ok: false, error: 'read the BF-F8HP first (need the baseline image to write back)' };
  const hit = findRadioPort(await SerialPort.list());
  if (!hit) return { ok: false, error: 'no serial port found' };
  const channels = Array.isArray(payload) ? payload : (payload.channels ?? parseBFF8HP(lastBF));
  const settings = Array.isArray(payload) ? undefined : payload.settings;
  const dtmf = Array.isArray(payload) ? undefined : payload.dtmf;
  const vfos = Array.isArray(payload) ? undefined : payload.vfos;
  const img = encodeBFF8HP(lastBF, channels);
  if (settings) encodeBFF8HPSettings(img, settings);
  if (dtmf) encodeBFDtmf(img, dtmf);
  if (vfos) encodeBFVfos(img, vfos);
  let s: UV5RSession | null = null;
  try {
    s = await UV5RSession.open(toCu(hit.path));
    await s.upload(img, (done, total) => win?.webContents.send('read:progress', { phase: 'writing BF-F8HP', done, total }));
    await s.close(); s = null;
    lastBF = img;
    return { ok: true };
  } catch (e: any) {
    try { await s?.close(); } catch { /* ignore */ }
    return { ok: false, error: String(e?.message ?? e) };
  }
});

// ---- Retevis RT97S (GMRS repeater) ----
let lastRT97: Buffer | null = null;   // baseline image from the last RT97 read
ipcMain.handle('radio:readRT97', async () => {
  const hit = findRadioPort(await SerialPort.list());
  if (!hit) return { ok: false, error: 'no serial port found — plug in the RT97 cable and power the repeater on' };
  if (port?.isOpen) await new Promise<void>((r) => port!.close(() => r()));
  let s: RT97Session | null = null;
  try {
    s = await RT97Session.open(toCu(hit.path));
    const img = await s.download((done, total) => win?.webContents.send('read:progress', { phase: 'reading RT97', done, total }));
    await s.close(); s = null;
    lastRT97 = img;
    return { ok: true, model: 'Retevis RT97S', channelCount: parseRT97(img).length, channels: parseRT97(img), settings: parseRT97Settings(img) };
  } catch (e: any) {
    try { await s?.close(); } catch { /* ignore */ }
    return { ok: false, error: String(e?.message ?? e) };
  }
});
ipcMain.handle('radio:writeRT97', async (_e, payload: { channels?: RT97Channel[]; settings?: RT97Settings }) => {
  if (!lastRT97) return { ok: false, error: 'read the RT97 first (need the baseline image to write back)' };
  const hit = findRadioPort(await SerialPort.list());
  if (!hit) return { ok: false, error: 'no serial port found' };
  const img = encodeRT97(lastRT97, payload.channels ?? parseRT97(lastRT97), payload.settings);
  let s: RT97Session | null = null;
  try {
    s = await RT97Session.open(toCu(hit.path));
    await s.upload(img, (done, total) => win?.webContents.send('read:progress', { phase: 'writing RT97', done, total }));
    await s.close(); s = null;
    lastRT97 = img;
    return { ok: true };
  } catch (e: any) {
    try { await s?.close(); } catch { /* ignore */ }
    return { ok: false, error: String(e?.message ?? e) };
  }
});

// ---- Motorola XPR 6550 (MOTOTRBO, first-gen) ----
// Native-macOS link: userspace RNDIS + TCP over node-usb, XNL/XCMP auth, ISH codeplug read.
// The usb-touching modules are imported LAZILY so the app launches even when the `usb` native
// module isn't ABI-rebuilt for Electron; a read then fails gracefully with a clear message.
// Cache of the last MOTOTRBO read: the raw ISH items (for a byte-safe write-back) and the parsed
// channels (so the editor's edits merge onto the exact bytes we read).
let lastTrboItems: Array<{ part: number; type: number; id: number; data: Uint8Array }> | null = null;
let lastTrboChannels: any[] | null = null;

// MOTOTRBO context help: parse the user's OWN installed OEM CPS help XML at runtime and hand the
// renderer a {FIELDKEY: {title,description,options,notes}} map so the help dock shows 1:1 OEM text
// on every screen. Massi ships NONE of Motorola's help prose (copyright — same rule as vendor
// binaries); it reads the licensed copy on disk. Returns {found:false} when the CPS isn't installed.
let trboHelpCache: { found: boolean; path: string | null; help: Record<string, unknown> } | null = null;
ipcMain.handle('mototrbo:help', async () => {
  if (trboHelpCache) return trboHelpCache;
  try {
    const { existsSync, readFileSync } = await import('node:fs');
    const { parseMototrboHelp, oemHelpCandidates } = await import('../codeplug/mototrbo_help.js');
    const envPath = process.env.MASSI_MOTOTRBO_HELP_XML;
    // Also look one folder level down on the Desktop / Downloads (e.g. "~/Desktop/MOTOROLA MAIN FOLDER/Motorola/MOTOTRBO CPS").
    const { readdirSync } = await import('node:fs');
    const nested: string[] = [];
    for (const base of [path.join(os.homedir(), 'Desktop'), path.join(os.homedir(), 'Downloads')]) {
      try { for (const d of readdirSync(base, { withFileTypes: true })) if (d.isDirectory()) {
        nested.push(path.join(base, d.name, 'Motorola', 'MOTOTRBO CPS', 'resources', 'help_en-us.xml'), path.join(base, d.name, 'MOTOTRBO CPS', 'resources', 'help_en-us.xml'));
      } } catch { /* folder missing */ }
    }
    const candidates = [envPath, ...oemHelpCandidates(os.homedir()), ...nested].filter(Boolean) as string[];
    const found = candidates.find((p) => { try { return existsSync(p); } catch { return false; } });
    if (!found) { trboHelpCache = { found: false, path: null, help: {} }; return trboHelpCache; }
    const help = parseMototrboHelp(readFileSync(found, 'utf8'));
    trboHelpCache = { found: true, path: found, help };
    return trboHelpCache;
  } catch (err: any) {
    return { found: false, path: null, help: {}, error: String(err?.message ?? err) };
  }
});

// ---- MOTOTRBO link address (OEM "IP to connect" toolbar box) ----
// The radio's USB IP = its editable "Radio IP" (NETSET_RDIPADDR). The radio does not answer DHCP, so Massi keeps the IP to
// connect to plus every Radio IP it has used/written, and the link ARP-probes them in order (stock 192.168.10.1 last).
function trboLinkCfgPath(): string { return path.join(app.getPath('userData'), 'mototrbo-link.json'); }
function trboLinkCfg(): { connectIp: string; known: string[] } {
  try { const j = JSON.parse(readFileSync(trboLinkCfgPath(), 'utf8')); return { connectIp: String(j.connectIp || '192.168.10.1'), known: Array.isArray(j.known) ? j.known.map(String) : [] }; }
  catch { return { connectIp: '192.168.10.1', known: [] }; }
}
function trboLinkSave(connectIp: string): void {
  const c = trboLinkCfg(); const known = [...new Set([connectIp, ...c.known])].slice(0, 12);
  try { writeFileSync(trboLinkCfgPath(), JSON.stringify({ connectIp, known }, null, 2)); } catch { /* best effort */ }
}
function trboLinkCandidates(): string[] { const c = trboLinkCfg(); return [c.connectIp, ...c.known]; }
ipcMain.handle('mototrbo:linkGet', async () => trboLinkCfg());
ipcMain.handle('mototrbo:linkSet', async (_e, ip: string) => {
  if (!/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(String(ip)) || String(ip).split('.').some((n) => Number(n) > 255)) return { ok: false, error: 'not a valid IP address' };
  trboLinkSave(String(ip)); return { ok: true, ...trboLinkCfg() };
});

ipcMain.handle('radio:mototrboRead', async () => {
  try {
    const { MototrboLink } = await import('./mototrbo_link.js');
    const { MototrboRadio, findPasswordBlock, quickRecover } = await import('./mototrbo.js');
    const { loadMototrboKeys, keysPath } = await import('./mototrbo_keys.js');
    const { channelsFromItems, contactsFromItems, zonesFromItems, radioConfigFromItems,
      scanListsFromItems, rxGroupsFromItems, capRxGroupsFromItems, radioSettingsFromItems, oneTouchFromItems, quickTextFromItems,
      networkFromItems, menuFromItems, accessoriesFromItems, controlButtonsFromItems, scanSettingsFromItems, digSigFromItems, digEmerFromItems, capPlusSystemFromItems, qciiSystemFromItems, mdcSystemFromItems, phoneSystemFromItems, programKeysFromItems, mdcSystemsFromItems, qciiSystemsFromItems, telemetryFromItems, privacyKeysFromItems, rasKeysFromItems, lastProgrammedFromItems, serialFromItems, digEmerSystemsFromItems, capSitesListsFromItems, capVoiceListsFromItems, capDataListsFromItems, roamListsFromItems, MOTOTRBO_DIGITAL_CONTACT_TYPE } = await import('../codeplug/mototrbo.js');
    const keys = loadMototrboKeys();
    if (!keys) return { ok: false, error: `MOTOTRBO auth keys not configured (${keysPath()})` };
    const prog = (phase: string, done: number, total: number) => win?.webContents.send('read:progress', { phase, done, total });
    const link = new MototrboLink(trboLinkCandidates());
    try {
      prog('connecting to radio', 0, 4);
      await link.connect();
      const radio = new MototrboRadio(link, keys);
      prog('authenticating', 1, 4);
      if (!(await radio.authenticate())) throw new Error('XNL authentication failed');
      await radio.drain();
      prog('unlocking', 2, 4);
      if (!(await radio.unlockSecurity())) throw new Error('security unlock refused by radio');
      prog('reading codeplug', 3, 4);
      const items = await radio.readCodeplug([0x80], (p, d, t) => prog(p, d, t));
      // Serial Number lives in the Security partition (0x81, RADIO_SECURITY_INFO type 4112). READ-ONLY, best effort:
      // a failure here never breaks the codeplug read. (Audit 2026-12-19: live read showed no serial.)
      let serial = '';
      try { const sec = await radio.readCodeplug([0x81]); serial = serialFromItems(sec as any); } catch { /* optional */ }
      const contacts = contactsFromItems(items as any);
      const zones = zonesFromItems(items as any);
      const radioCfg = radioConfigFromItems(items as any);
      const scanLists = scanListsFromItems(items as any);
      const rxGroups = rxGroupsFromItems(items as any);
      const capRxGroups = capRxGroupsFromItems(items as any);
      const settings = radioSettingsFromItems(items as any);
      // digital contact itemId → name, to resolve a channel's TGLISTIT reference to a readable name.
      const digContactById = new Map<number, string>();
      for (const ct of contacts) if (ct.kind === 'digital') digContactById.set(ct.itemId, ct.name);
      const parsed = channelsFromItems(items as any);
      lastTrboItems = items as any;
      lastTrboChannels = parsed;
      const rxGroupById = new Map<number, string>();
      for (const g of rxGroups) rxGroupById.set(g.itemId, g.name);
      const chans = parsed.map((c) => {
        const refType = (c.contactRef >>> 16) & 0xffff, refId = c.contactRef & 0xffff;
        const contactName = c.contactRef === 0 ? ''
          : (refType === MOTOTRBO_DIGITAL_CONTACT_TYPE ? (digContactById.get(refId) ?? `#${refId}`) : `#${refId}`);
        const glId = c.groupListRef & 0xffff;
        const groupListName = c.groupListRef === 0 ? '' : (rxGroupById.get(glId) ?? `#${glId}`);
        return {
          number: c.number, itemId: c.itemId, name: c.name, rxMHz: c.rxMHz, txMHz: c.txMHz,
          rxOffGrid: c.rxOffGrid, txOffGrid: c.txOffGrid,
          channelType: c.channelType, bandwidth: c.bandwidth, power: c.power,
          rxOnly: c.rxOnly, talkaround: c.talkaround, admit: c.admit, tot: c.tot,
          rxSquelchTy: c.rxSquelchTy, txSquelchTy: c.txSquelchTy,
          rxToneHz: c.rxToneHz, txToneHz: c.txToneHz, rxDpl: c.rxDpl, txDpl: c.txDpl,
          rxDplInvert: c.rxDplInvert, txDplInvert: c.txDplInvert,
          colorCode: c.colorCode, timeslot: c.timeslot, contactRef: c.contactRef, contactName,
          groupListRef: c.groupListRef, groupListName,
          autoScan: c.autoScan, vox: c.vox, loneWorker: c.loneWorker, optionBoard: c.optionBoard,
          emphasis: c.emphasis, rfAgc: c.rfAgc, audioEnh: c.audioEnh, squelchLevel: c.squelchLevel,
          allowInterrupt: c.allowInterrupt, inCallCrit: c.inCallCrit,
          tocEn: c.tocEn, rxRefFreq: c.rxRefFreq, txRefFreq: c.txRefFreq, totRekeyDelay: c.totRekeyDelay,
          rxSigSql: c.rxSigSql, voicePrivacy: c.voicePrivacy, intrptMsgDly: c.intrptMsgDly,
          devMedData: c.devMedData, opOnTich: c.opOnTich, revBurst: c.revBurst, plReqData: c.plReqData,
          prvtClStPop: c.prvtClStPop, iffilter: c.iffilter,
        };
      });
      const blk = findPasswordBlock(items);
      const password = blk ? quickRecover(blk.salt, blk.hash) : null;
      prog('done', 4, 4);
      // Codeplug Memory Usage (OEM Device Information ▸ Codeplug Memory Usage, IMG_0430). Used = sum of the
      // App-partition (part 0x80) ISH item data bytes read from the radio; "Channels and Zones" = channel
      // records (0x0FFB) + zone headers (0x0FFC) + zone/pool assignment lets (0x0FFD); "Other" = the rest.
      // Total = the XPR 6550 App_Partition codeplug capacity (162740 bytes, the value the OEM CPS reports for
      // this model). Computed from the real items read, so it reflects the radio's actual occupancy.
      const CPLG_CAPACITY = 162740;
      const p80 = (items as Array<{ part: number; type: number; data: Uint8Array }>).filter((it) => it.part === 0x80);
      const chZoneSet = new Set([0x0ffb, 0x0ffc, 0x0ffd]);
      const usedTotal = p80.reduce((a, it) => a + it.data.length, 0);
      const usedChZone = p80.filter((it) => chZoneSet.has(it.type)).reduce((a, it) => a + it.data.length, 0);
      const memFree = Math.max(0, CPLG_CAPACITY - usedTotal);
      const memoryUsage = { total: CPLG_CAPACITY, used: usedTotal, free: memFree, categories: [
        { desc: 'Free', bytes: memFree },
        { desc: 'Channels and Zones', bytes: usedChZone },
        { desc: 'Other', bytes: Math.max(0, usedTotal - usedChZone) },
      ] };
      return {
        ok: true, model: 'Motorola XPR 6550', channelCount: chans.length, channels: chans,
        password: password ?? radioCfg?.cpsPassword ?? null,
        deviceInfo: { memoryUsage, serial, ...(lastProgrammedFromItems(items as any) ?? {}) },
        basicPrivacyAvailable: !!(await import('./mototrbo_keys.js')).loadBasicPrivacyTable(),
        radioName: radioCfg?.radioName ?? '', radioId: radioCfg?.radioId ?? 0, language: radioCfg?.language ?? '',
        contacts: contacts.map((c) => ({ itemId: c.itemId, kind: c.kind, name: c.name, callId: c.callId, callType: c.callType, anType: c.anType, mdcSysRef: c.mdcSysRef, revertRef: c.revertRef, callFormat: c.callFormat, stripTones: c.stripTones, toneA: c.toneA, toneB: c.toneB, qciiSysRef: c.qciiSysRef, ringType: c.ringType, routeType: c.routeType, callRxTone: c.callRxTone, txMsgAlertTone: c.txMsgAlertTone })),
        mdcSystems: mdcSystemsFromItems(items as any),
        qciiSystems: qciiSystemsFromItems(items as any),
        telemetry: telemetryFromItems(items as any),
        privacyKeys: privacyKeysFromItems(items as any),
        rasKeys: rasKeysFromItems(items as any),
        zones: zones.map((z) => ({ itemId: z.itemId, name: z.name, zoneIndex: z.zoneIndex, zoneType: z.zoneType, isPool: z.isPool, channelNumbers: z.channelNumbers })),
        scanLists: scanLists.map((s) => ({ itemId: s.itemId, name: s.name, memberCount: s.memberRefs.length,
          priority1: s.priority1Ref, priority2: s.priority2Ref, designatedTx: s.designatedTxRef, memberRefs: s.memberRefs,
          plType: s.plType, talkback: s.talkback, channelMarker: s.channelMarker, signalingHoldMs: s.signalingHoldMs, prioritySampleMs: s.prioritySampleMs })),
        rxGroups: rxGroups.map((g) => ({ itemId: g.itemId, name: g.name, memberCount: g.memberRefs.length, memberRefs: g.memberRefs })),
        capRxGroups: capRxGroups.map((g) => ({ itemId: g.itemId, name: g.name, memberCount: g.memberRefs.length, memberRefs: g.memberRefs })),
        settings,
        oneTouch: oneTouchFromItems(items as any),
        programKeys: programKeysFromItems(items as any),
        quickText: quickTextFromItems(items as any),
        network: networkFromItems(items as any),
        menu: menuFromItems(items as any),
        accessories: accessoriesFromItems(items as any),
        controlButtons: controlButtonsFromItems(items as any),
        scan: scanSettingsFromItems(items as any),
        digSig: digSigFromItems(items as any),
        digEmer: digEmerFromItems(items as any, chans.map((c) => ({ itemId: c.itemId, name: c.name }))),
        phoneSystemList: (items as any[]).filter((it) => it.part === 0x80 && it.type === 0x0f88 && it.data.length >= 54).map((it) => ({ itemId: it.id, name: (() => { let n = ''; for (let i = 0; i < 32; i += 2) { const c = (it.data[22 + i] << 8) | it.data[23 + i]; if (!c) break; n += String.fromCharCode(c); } return n; })() })),
        digEmerSystemList: digEmerSystemsFromItems(items as any).map((s) => ({ itemId: s.itemId, name: s.name, settings: digEmerFromItems(items as any, chans.map((c) => ({ itemId: c.itemId, name: c.name })), s.itemId) })),
        capPlusSystem: capPlusSystemFromItems(items as any, contacts.filter((c) => c.kind === 'capplus').map((c) => ({ itemId: c.itemId, name: c.name }))),   // CPLayout: CAPPLUSESS contact → CAPACITY_PLUS_UCL (4002)
        qciiSystem: qciiSystemFromItems(items as any),
        mdcSystem: mdcSystemFromItems(items as any, chans.map((c) => ({ itemId: c.itemId, name: c.name }))),
        // Per-system lists (XPR6550 allows multiple systems): one full settings set per system block.
        qciiSystemList: qciiSystemsFromItems(items as any).map((s) => ({ itemId: s.itemId, name: s.name, settings: qciiSystemFromItems(items as any, s.itemId) })),
        mdcSystemList: mdcSystemsFromItems(items as any).map((s) => ({ itemId: s.itemId, name: s.name, settings: mdcSystemFromItems(items as any, chans.map((c) => ({ itemId: c.itemId, name: c.name })), s.itemId) })),
        phone: phoneSystemFromItems(items as any),
        // Capacity Plus Voice/Data channel lists + Sites table, and the Roam view of the scan lists.
        // Display-only (write gated): his conventional radio carries the empty default "List1" of each,
        // which is exactly what the OEM shows for this codeplug. Resolve the site row's list refs to names.
        ...(() => {
          const capVoice = capVoiceListsFromItems(items as any);
          const capData = capDataListsFromItems(items as any);
          const capSites = capSitesListsFromItems(items as any);
          const voiceById = new Map(capVoice.map((v) => [v.itemId, v.name] as const));
          const dataById = new Map(capData.map((v) => [v.itemId, v.name] as const));
          const refName = (ref: number, by: Map<number, string>) => ref === 0 ? '' : (by.get(ref & 0xffff) ?? `#${ref & 0xffff}`);
          return {
            capVoice: capVoice.map((v) => ({ itemId: v.itemId, name: v.name, memberCount: v.memberRefs.length, memberRefs: v.memberRefs })),
            capData: capData.map((v) => ({ itemId: v.itemId, name: v.name, memberCount: v.memberRefs.length, memberRefs: v.memberRefs })),
            capSites: capSites.map((l) => ({ itemId: l.itemId, name: l.name, rssi: l.rssiRaw > 127 ? l.rssiRaw - 256 : l.rssiRaw, sites: l.sites.map((s) => ({
              itemId: s.itemId, name: s.name, siteId: s.siteId,
              // FULL refs ([type:2][id:2]) end-to-end — stripping the type turned List1 (0x0FA70000) into None on the
              // next list write (audit 2026-12-19). Renderer option values carry the same full refs.
              voiceRef: s.voiceRef >>> 0, dataRef: s.dataRef >>> 0, rxGroupRef: s.rxGroupRef >>> 0,
              voiceName: refName(s.voiceRef, voiceById), dataName: refName(s.dataRef, dataById), rxGroupName: refName(s.rxGroupRef, rxGroupById),
            })) })),
            roam: roamListsFromItems(items as any).map((r) => ({ itemId: r.itemId, name: r.name, memberCount: r.memberRefs.length, memberRefs: r.memberRefs, rssiRaw: r.rssiRaw })),
          };
        })(),
      };
    } finally {
      try { await link.close(); } catch { /* ignore */ }
    }
  } catch (e: any) {
    return { ok: false, error: String(e?.message ?? e) };
  }
});

// Write edited MOTOTRBO channels back to the radio. Merges the renderer's edited field objects
// onto the cached parsed channels (preserving every unmapped byte), encodes, and writes ONLY the
// records whose bytes actually changed. Byte-safe: the driver backs up + verifies each item and
// restores on any failure. Fires only on an explicit user Write (never automatically).
ipcMain.handle('radio:mototrboWrite', async (_e, edited: any[], commit: boolean, settingsEdits?: Record<string, number | string>, networkEdits?: Record<string, number | string>, menuEdits?: Record<string, number | string>, accessoryEdits?: Record<string, number | string>, controlButtonEdits?: Record<string, number | string>, scanEdits?: Record<string, number | string>, digSigEdits?: Record<string, number | string>, digEmerEdits?: Record<string, number | string>, capPlusEdits?: Record<string, number | string>, qciiEdits?: Array<{ itemId: number; edits: Record<string, number | string> }>, mdcSysEdits?: Array<{ itemId: number; edits: Record<string, number | string> }>, phoneEdits?: Record<string, number | string>, telemetryEdits?: Array<{ itemId: number; desc?: string; ioConfig?: number; mode?: number; pulseMs?: number; targetVio?: number; channelRef?: number; callRef?: number; textRef?: number }>, zoneAssignEdits?: Array<{ zoneItemId: number; recordIds: number[] }>, zoneEdits?: Array<{ itemId: number; name: string }>, contactEdits?: Array<{ itemId: number; kind: string; name: string; callId: number; callType: number; anType?: number; mdcSysRef?: number; revertRef?: number; callFormat?: number; stripTones?: boolean; toneA?: number; toneB?: number; qciiSysRef?: number; ringType?: number; routeType?: number; callRxTone?: boolean; txMsgAlertTone?: number; phoneNumber?: string }>, listEdits?: { rxGroups?: Array<{ itemId: number; name: string; memberContactIds: number[] }>; capRxGroups?: Array<{ itemId: number; name: string; memberContactIds: number[] }>; scanLists?: Array<{ itemId: number; name: string; memberChannelIds: number[]; priority1: number; priority2: number; designatedTx: number; plType?: number; talkback?: boolean; channelMarker?: boolean; signalingHoldMs?: number; prioritySampleMs?: number }>; roam?: Array<{ itemId: number; name: string; memberChannelIds: number[]; rssi?: number }>; capVoice?: Array<{ itemId: number; name: string; memberChannelIds: number[] }>; capData?: Array<{ itemId: number; name: string; memberChannelIds: number[] }>; capSites?: Array<{ itemId: number; name: string; rssi?: number; sites: Array<{ letId: number; name: string; siteId: number; voiceRef: number; dataRef: number; rxGroupRef: number }> }> }, allowStructural?: boolean, privacyEdits?: Array<{ itemId: number; keyId: number; key: string; name: string }>, quickTextEdits?: string[], oneTouchEdits?: Array<{ slot: number; callMode: number; callType: number; contactRef: number; textRef: number; channelRef?: number }>, programKeyEdits?: Array<{ key: number; mode: number; contactRef: number }>, basicPrivacyIndex?: number, digEmerSysEdits?: Array<{ itemId: number; edits: Record<string, number | string> }>, systemOps?: { adds?: Array<{ kind: 'mdc' | 'qcii' | 'digemer'; name: string }>; dels?: Array<{ kind: 'mdc' | 'qcii' | 'digemer'; itemId: number }> }, zoneOrder?: number[]) => {
  try {
    if (!lastTrboItems || !lastTrboChannels) return { ok: false, error: 'read the radio first' };
    const { MototrboLink } = await import('./mototrbo_link.js');
    const { MototrboRadio } = await import('./mototrbo.js');
    const { loadMototrboKeys, keysPath } = await import('./mototrbo_keys.js');
    const { encodeChannelRecord, rebuildChannelList, rebuildZoneAssignments, applyZoneEdits, rebuildContactList, rebuildListMembers, applyListEdits, applyListName, applyScanHeaderRefs, blankChannelRecord, applyRadioSettings, applyNetwork, applyMenu, applyAccessories, applyControlButtons, applyScanSettings, applyDigSig, applyDigEmer, applyCapPlusSystem, applyQciiSystem, applyMdcSystem, applyPhoneSystem, applyTelemetry, applyPrivacyKeys, applyQuickText, applyOneTouch, applyProgramKeys, applyRoamHeader, applySiteListHeader, rebuildSiteList, MOTOTRBO_DIGITAL_CONTACT_TYPE, MOTOTRBO_CHANNEL_TYPE, MOTOTRBO_RXGROUP_HDR_TYPE, MOTOTRBO_RXGROUP_LET_TYPE, MOTOTRBO_RXGROUP_LET_LEN, MOTOTRBO_CAP_RXGROUP_HDR_TYPE, MOTOTRBO_CAP_RXGROUP_LET_TYPE, MOTOTRBO_CAP_RXGROUP_LET_LEN, MOTOTRBO_CAPPLUS_CONTACT_TYPE, MOTOTRBO_SCAN_HDR_TYPE, MOTOTRBO_SCAN_LET_TYPE, MOTOTRBO_SCAN_LET_LEN, MOTOTRBO_ROAM_HDR_TYPE, MOTOTRBO_ROAM_LET_TYPE, MOTOTRBO_ROAM_LET_LEN, MOTOTRBO_VOICE_HDR_TYPE, MOTOTRBO_VOICE_LET_TYPE, MOTOTRBO_VOICE_LET_LEN, MOTOTRBO_DATA_HDR_TYPE, MOTOTRBO_DATA_LET_TYPE, MOTOTRBO_DATA_LET_LEN, MOTOTRBO_SITES_HDR_TYPE, MOTOTRBO_RADIO_CFG_TYPE, MOTOTRBO_NETSET_TYPE, MOTOTRBO_MENU_TYPE } = await import('../codeplug/mototrbo.js');
    const { applyDynamicSize: applyTrboDynamicSize } = await import('../codeplug/mototrbo_integrity.js');
    const keys = loadMototrboKeys();
    if (!keys) return { ok: false, error: `MOTOTRBO auth keys not configured (${keysPath()})` };
    const EDITABLE = ['name', 'rxMHz', 'txMHz', 'channelType', 'bandwidth', 'power', 'rxOnly', 'talkaround',
      'admit', 'tot', 'rxSquelchTy', 'txSquelchTy', 'rxToneHz', 'txToneHz', 'rxDpl', 'txDpl', 'rxDplInvert',
      'txDplInvert', 'colorCode', 'timeslot', 'autoScan', 'vox', 'loneWorker', 'optionBoard', 'emphasis',
      'rfAgc', 'audioEnh', 'squelchLevel', 'allowInterrupt', 'inCallCrit',
      'tocEn', 'rxRefFreq', 'txRefFreq', 'totRekeyDelay', 'rxSigSql', 'voicePrivacy', 'intrptMsgDly',
      'devMedData', 'opOnTich', 'revBurst', 'plReqData', 'prvtClStPop', 'iffilter',
      'unmuteRule', 'compUdpHeader', 'enhancedGps',
      'contactRef', 'groupListRef', 'scanListRef', 'roamListRef', 'emSysRef', 'phoneSysRef', 'privacyAliasRef',
      'ipSiteConnect', 'ipscSlot', 'optionBoardTrunking', 'enhChannelAccess',
      'emCallInd', 'emAlarmInd', 'emAlarmAck',
      'capPlusBeacon', 'capPlusSlot1', 'capPlusSlot2', 'capPlusPrefLev',
      'restChanAcqTot', 'phoneGateway', 'scf1', 'scf2', 'gpsRevertRef', 'txSigSysRef', 'rxSigSysRef',
      'capVoiceRef', 'capDataRef', 'siteListRef'];   // Cap+ list refs: editable in the zone grid (OEM IMG_0415)
    const byId = new Map<number, any>();
    for (const c of lastTrboChannels) byId.set(c.itemId, c);
    // Build the full ordered channel list the renderer wants: merge edited fields onto the cached
    // record (existing), or clone a template record for a new channel (itemId < 0).
    const template = lastTrboChannels[0];
    // SAFETY: an existing channel (itemId≥0) MUST be found in the last read's cache. If it isn't, the
    // renderer's channel list has drifted from the cached read (e.g. a failed-read/retry left them out of
    // sync) — dropping it would silently DELETE a real channel from the radio. Refuse the whole write
    // instead; the caller re-reads and retries. (Proven hazard: a stale cache once diffed as −7 deletes.)
    const missingIds: number[] = [];
    const mergedChannels = edited.map((e) => {
      // Existing channel → its cached record. New channel (itemId<0) → clone a template: the dup
      // source (srcItemId) when duplicating, else channel 0, so reserved/feature bytes are faithful.
      if (e.itemId >= 0) {
        const base = byId.get(e.itemId);
        if (!base) { missingIds.push(e.itemId); return null; }
        const merged: any = { ...base };
        for (const k of EDITABLE) if (k in e) merged[k] = e[k];
        return merged;
      }
      const base = (e.srcItemId >= 0 ? byId.get(e.srcItemId) : null) ?? template;
      if (!base) return null;
      const merged: any = { ...base, itemId: -1, raw: blankChannelRecord(base.raw) };
      for (const k of EDITABLE) if (k in e) merged[k] = e[k];
      return merged;
    }).filter(Boolean);
    if (missingIds.length) return { ok: false, error: `write aborted: ${missingIds.length} edited channel(s) are not in the last read (id ${missingIds.slice(0, 6).join(', ')}${missingIds.length > 6 ? '…' : ''}). Re-read the radio and try again — refusing to write so existing channels aren't dropped.` };

    // Apply config-block edits first (shared blocks accumulate), then rebuild the channel pool +
    // zone chains onto that set. One final item set captures every change (field + structural).
    let work: any = lastTrboItems;
    if (settingsEdits && Object.keys(settingsEdits).length) work = applyRadioSettings(work, settingsEdits);
    if (networkEdits && Object.keys(networkEdits).length) work = applyNetwork(work, networkEdits);
    if (menuEdits && Object.keys(menuEdits).length) work = applyMenu(work, menuEdits);
    if (accessoryEdits && Object.keys(accessoryEdits).length) work = applyAccessories(work, accessoryEdits);
    if (controlButtonEdits && Object.keys(controlButtonEdits).length) work = applyControlButtons(work, controlButtonEdits);
    if (scanEdits && Object.keys(scanEdits).length) work = applyScanSettings(work, scanEdits);
    if (digSigEdits && Object.keys(digSigEdits).length) work = applyDigSig(work, digSigEdits);
    if (digEmerEdits && Object.keys(digEmerEdits).length) work = applyDigEmer(work, digEmerEdits);
    // Per-system Digital Emergency edits (multi-system; targets ONE system each).
    if (digEmerSysEdits) for (const se of digEmerSysEdits) if (se.edits && Object.keys(se.edits).length) work = applyDigEmer(work, se.edits, se.itemId);
    // New signaling systems (MDC / Quik-Call II / Digital Emergency): cloned from an existing one, lowest free id.
    const { addSystem, deleteSystem } = await import('../codeplug/mototrbo.js');
    for (const a of systemOps?.adds ?? []) work = addSystem(work, a.kind, a.name).items;
    if (capPlusEdits && Object.keys(capPlusEdits).length) work = applyCapPlusSystem(work, capPlusEdits);
    if (qciiEdits) for (const s of qciiEdits) if (s.edits && Object.keys(s.edits).length) work = applyQciiSystem(work, s.edits, s.itemId);
    if (mdcSysEdits) for (const s of mdcSysEdits) if (s.edits && Object.keys(s.edits).length) work = applyMdcSystem(work, s.edits, s.itemId);
    if (phoneEdits && Object.keys(phoneEdits).length) work = applyPhoneSystem(work, phoneEdits);
    if (telemetryEdits && telemetryEdits.length) work = applyTelemetry(work, telemetryEdits);
    // Enhanced Privacy key table (0x0FAB). Applied here; the write below turns any changed key slot into a
    // DELETE→CREATE (the only way the radio installs a key — HW-proven) and fills hidden values from the saved
    // key store. See src/codeplug/mototrbo_privacy.ts.
    if (privacyEdits) work = applyPrivacyKeys(work, privacyEdits as any);
    // Basic Privacy Key (index 1..255 → OEM table value in PRISVC_PKEY). Table is key material from the local key file.
    if (basicPrivacyIndex) {
      const { loadBasicPrivacyTable } = await import('./mototrbo_keys.js');
      const { applyBasicPrivacyIndex } = await import('../codeplug/mototrbo.js');
      const table = loadBasicPrivacyTable();
      if (!table) return { ok: false, error: 'Basic Privacy table not configured in the local key file — nothing was written.' };
      work = applyBasicPrivacyIndex(work, basicPrivacyIndex, table);
    }
    // Text Messages (Quick Text, 0x0FBB): the full desired message list. Rebuilds the 0x0FBB item set
    // (overwrite existing strings, add new cloned records, drop removed) — structural when count changes.
    if (quickTextEdits) work = applyQuickText(work, quickTextEdits);
    // Buttons page: One Touch Access (6 fixed slots) + Number Key Quick Contact (10 fixed keys). In-place
    // field overwrites (no structural change); byte-identical when unchanged.
    if (oneTouchEdits) work = applyOneTouch(work, oneTouchEdits);
    if (programKeyEdits) work = applyProgramKeys(work, programKeyEdits);
    // Zone add / delete: apply the desired zone-header set BEFORE the chain rebuilds. New zones
    // (itemId < 0) get a fresh 0x0FFC id + empty chain; existing zones not listed are dropped, and
    // rebuildZoneAssignments then only re-threads chains for the zones that survive (a deleted zone's
    // assignment lets are not rebuilt ⇒ they fall out and get diffed as deletes).
    if (zoneEdits && zoneEdits.length) work = applyZoneEdits(work, zoneEdits);
    // Contact add / delete / field edits (digital + analog UCL chains). On a digital-contact delete,
    // clear any channel TX-contact ref that pointed at the removed contact (else it dangles).
    if (contactEdits && contactEdits.length) {
      const cr = rebuildContactList(work, contactEdits as any);
      work = cr.items;
      if (cr.removedDigitalIds.length) {
        const removedRefs = new Set(cr.removedDigitalIds.map((id) => (((MOTOTRBO_DIGITAL_CONTACT_TYPE << 16) | id) >>> 0)));
        for (const ch of mergedChannels) if (removedRefs.has(((ch.contactRef ?? 0) >>> 0))) ch.contactRef = 0;
      }
    }
    // RX group lists + scan lists: name, members (chain), scan priority channels. Same DLL rebuild.
    if (listEdits?.rxGroups?.length) {
      // whole-list add/delete first (header create/delete), then names + members on the survivors.
      work = applyListEdits(work, MOTOTRBO_RXGROUP_HDR_TYPE, 0, listEdits.rxGroups.map((g) => ({ itemId: g.itemId, name: g.name })));
      for (const g of listEdits.rxGroups) if (g.itemId >= 0) work = applyListName(work, MOTOTRBO_RXGROUP_HDR_TYPE, g.itemId, 0, g.name);
      const mem = new Map(listEdits.rxGroups.filter((g) => g.itemId >= 0).map((g) => [g.itemId, g.memberContactIds] as const));
      work = rebuildListMembers(work, MOTOTRBO_RXGROUP_HDR_TYPE, MOTOTRBO_RXGROUP_LET_TYPE, MOTOTRBO_RXGROUP_LET_LEN, MOTOTRBO_DIGITAL_CONTACT_TYPE, mem);
    }
    // Capacity Plus RX group lists (CAPPLUS_RX_TG_LIST 0x0FA1/0x0FA0): same machinery as the digital RX group,
    // but members are Capacity Plus UCL contacts (ref type 0x0FA2). Integrity covers 4001/4000 (ASSC-paired).
    if (listEdits?.capRxGroups?.length) {
      work = applyListEdits(work, MOTOTRBO_CAP_RXGROUP_HDR_TYPE, 0, listEdits.capRxGroups.map((g) => ({ itemId: g.itemId, name: g.name })));
      for (const g of listEdits.capRxGroups) if (g.itemId >= 0) work = applyListName(work, MOTOTRBO_CAP_RXGROUP_HDR_TYPE, g.itemId, 0, g.name);
      const mem = new Map(listEdits.capRxGroups.filter((g) => g.itemId >= 0).map((g) => [g.itemId, g.memberContactIds] as const));
      work = rebuildListMembers(work, MOTOTRBO_CAP_RXGROUP_HDR_TYPE, MOTOTRBO_CAP_RXGROUP_LET_TYPE, MOTOTRBO_CAP_RXGROUP_LET_LEN, MOTOTRBO_CAPPLUS_CONTACT_TYPE, mem);
    }
    if (listEdits?.scanLists?.length) {
      work = applyListEdits(work, MOTOTRBO_SCAN_HDR_TYPE, 20, listEdits.scanLists.map((s) => ({ itemId: s.itemId, name: s.name })));
      for (const s of listEdits.scanLists) if (s.itemId >= 0) {
        work = applyListName(work, MOTOTRBO_SCAN_HDR_TYPE, s.itemId, 20, s.name);
        work = applyScanHeaderRefs(work, s.itemId, s.priority1, s.priority2, s.designatedTx,
          { plType: s.plType, talkback: s.talkback, channelMarker: s.channelMarker, signalingHoldMs: s.signalingHoldMs, prioritySampleMs: s.prioritySampleMs });
      }
      const mem = new Map(listEdits.scanLists.filter((s) => s.itemId >= 0).map((s) => [s.itemId, s.memberChannelIds] as const));
      work = rebuildListMembers(work, MOTOTRBO_SCAN_HDR_TYPE, MOTOTRBO_SCAN_LET_TYPE, MOTOTRBO_SCAN_LET_LEN, MOTOTRBO_CHANNEL_TYPE, mem);
    }
    // Roam lists (ST_SRCH): name + RSSI threshold + member channels. Same proven DLL-rebuild machinery.
    if (listEdits?.roam?.length) {
      work = applyListEdits(work, MOTOTRBO_ROAM_HDR_TYPE, 20, listEdits.roam.map((l) => ({ itemId: l.itemId, name: l.name })));
      for (const l of listEdits.roam) if (l.itemId >= 0) {
        work = applyListName(work, MOTOTRBO_ROAM_HDR_TYPE, l.itemId, 20, l.name);
        if (l.rssi != null) work = applyRoamHeader(work, l.itemId, l.rssi);
      }
      const mem = new Map(listEdits.roam.filter((l) => l.itemId >= 0).map((l) => [l.itemId, l.memberChannelIds] as const));
      work = rebuildListMembers(work, MOTOTRBO_ROAM_HDR_TYPE, MOTOTRBO_ROAM_LET_TYPE, MOTOTRBO_ROAM_LET_LEN, MOTOTRBO_CHANNEL_TYPE, mem);
    }
    // Capacity Plus Voice lists (TRUNK_PER): name + member channels.
    if (listEdits?.capVoice?.length) {
      work = applyListEdits(work, MOTOTRBO_VOICE_HDR_TYPE, 0, listEdits.capVoice.map((l) => ({ itemId: l.itemId, name: l.name })));
      for (const l of listEdits.capVoice) if (l.itemId >= 0) work = applyListName(work, MOTOTRBO_VOICE_HDR_TYPE, l.itemId, 0, l.name);
      const mem = new Map(listEdits.capVoice.filter((l) => l.itemId >= 0).map((l) => [l.itemId, l.memberChannelIds] as const));
      work = rebuildListMembers(work, MOTOTRBO_VOICE_HDR_TYPE, MOTOTRBO_VOICE_LET_TYPE, MOTOTRBO_VOICE_LET_LEN, MOTOTRBO_CHANNEL_TYPE, mem);
    }
    // Capacity Plus Data lists (DATA_REVERT): name + member channels.
    if (listEdits?.capData?.length) {
      work = applyListEdits(work, MOTOTRBO_DATA_HDR_TYPE, 0, listEdits.capData.map((l) => ({ itemId: l.itemId, name: l.name })));
      for (const l of listEdits.capData) if (l.itemId >= 0) work = applyListName(work, MOTOTRBO_DATA_HDR_TYPE, l.itemId, 0, l.name);
      const mem = new Map(listEdits.capData.filter((l) => l.itemId >= 0).map((l) => [l.itemId, l.memberChannelIds] as const));
      work = rebuildListMembers(work, MOTOTRBO_DATA_HDR_TYPE, MOTOTRBO_DATA_LET_TYPE, MOTOTRBO_DATA_LET_LEN, MOTOTRBO_CHANNEL_TYPE, mem);
    }
    // Capacity Plus Sites (LCP_STLST): header name + RSSI, then the full site-row let chain.
    if (listEdits?.capSites?.length) {
      work = applyListEdits(work, MOTOTRBO_SITES_HDR_TYPE, 0, listEdits.capSites.map((l) => ({ itemId: l.itemId, name: l.name })));
      for (const l of listEdits.capSites) if (l.itemId >= 0) work = applySiteListHeader(work, l.itemId, l.name, l.rssi ?? -108);
      const siteMap = new Map(listEdits.capSites.filter((l) => l.itemId >= 0).map((l) => [l.itemId, l.sites.map((s) => ({
        letId: s.letId, name: s.name, siteId: s.siteId,
        voiceRef: s.voiceRef >>> 0, dataRef: s.dataRef >>> 0, rxGroupRef: s.rxGroupRef >>> 0,
      }))] as const));
      work = rebuildSiteList(work, siteMap);
    }
    let newItems = rebuildChannelList(work, mergedChannels as any);
    // Zone↔channel assignment edits (reorder / add / remove a channel within a zone): rebuild every
    // zone chain from the edited membership (record ids; deleted records are filtered out).
    if (zoneAssignEdits && zoneAssignEdits.length) {
      const membership = new Map<number, number[]>();
      for (const z of zoneAssignEdits) membership.set(z.zoneItemId, z.recordIds);
      newItems = rebuildZoneAssignments(newItems, membership);
    }

    // Zone order (OEM Channels page drag) → ZP_ZI 1..n.
    if (zoneOrder && zoneOrder.length) { const { applyZoneOrder } = await import('../codeplug/mototrbo.js'); newItems = applyZoneOrder(newItems as any, zoneOrder) as any; }
    // Deleted signaling systems — applied LAST (after channels/contacts are rebuilt) so every reference to the system is
    // zeroed in the final item set and nothing re-writes it.
    for (const d of systemOps?.dels ?? []) newItems = deleteSystem(newItems as any, d.kind, d.itemId) as any;

    // Codeplug integrity: the Matrix OEM CPS computes a dynamic-size consistency field into the 0x000a
    // (RAD_CFG) header's data[284..287]; a structural edit leaves it stale, which the OEM then reports as
    // "corrupt". Recompute it over the post-edit item set, calibrating the rule off the cached (pre-edit)
    // read when that read was valid. The diff below then picks the 0x000a item up as an overwrite iff the
    // value actually changed. (Mechanism/validation: src/codeplug/mototrbo_integrity.ts + PARITY_GAPS.md.)
    try {
      const dyn = applyTrboDynamicSize(newItems as any, lastTrboItems as any);
      if (dyn?.changed) console.log(`[mototrbo] codeplug integrity: dynamic size ${dyn.oldVal} → ${dyn.newVal} (privacy/pwd ${dyn.countPrivacyPassword ? 'incl' : 'excl'}, ${dyn.calibrated ? 'calibrated' : 'default'})`);
    } catch { /* integrity recompute is best-effort; never block a write on it */ }

    // Diff newItems vs the cached read over part 0x80 → create / overwrite / delete.
    const origByKey = new Map<string, Buffer>();
    for (const it of (lastTrboItems as any)) if (it.part === 0x80) origByKey.set(`${it.type}:${it.id}`, Buffer.from(it.data));
    const newKeys = new Set<string>();
    const creates: Array<{ part: number; type: number; id: number; data: Buffer }> = [];
    const overwrites: Array<{ part: number; type: number; id: number; data: Buffer }> = [];
    for (const it of newItems) {
      if (it.part !== 0x80) continue;
      const key = `${it.type}:${it.id}`; newKeys.add(key);
      const data = Buffer.from(it.data); const orig = origByKey.get(key);
      if (!orig) creates.push({ part: 0x80, type: it.type, id: it.id, data });
      else if (!data.equals(orig)) overwrites.push({ part: 0x80, type: it.type, id: it.id, data });
    }
    const deletes: Array<{ part: number; type: number; id: number; data: Buffer }> = [];
    for (const it of (lastTrboItems as any)) {
      if (it.part !== 0x80) continue;
      if (!newKeys.has(`${it.type}:${it.id}`)) deletes.push({ part: 0x80, type: it.type, id: it.id, data: Buffer.from(it.data) });
    }
    if (!creates.length && !overwrites.length && !deletes.length) return { ok: true, written: 0, message: 'no changes to write' };
    const { planKeyWrites } = await import('../codeplug/mototrbo_privacy.js');
    const { loadPrivacyStore } = await import('./mototrbo_keys.js');
    const plan = planKeyWrites(creates as any, overwrites as any, deletes as any, loadPrivacyStore());
    if (plan.missing.length) {
      return { ok: false, error: `Enter the key value for Key ID ${plan.missing.join(', ')} on the Security screen. The radio hides key values, so Massi needs them to rewrite those key slots. Nothing was written.` };
    }
    // Key-slot recreates are expected delete→create pairs, not a user structural change — don't count them.
    const structural = plan.creates.length > 0 || plan.deletes.length > 0;
    if (structural && !allowStructural) {
      return { ok: false, error: `structural change (+${plan.creates.length} / −${plan.deletes.length} items) needs explicit confirmation`, needsStructuralConfirm: true, creates: plan.creates.length, deletes: plan.deletes.length };
    }
    const prog = (phase: string, done: number, total: number) => win?.webContents.send('read:progress', { phase, done, total });
    const res = await trboRunPlannedWrite(plan as any, commit, prog);
    // Radio IP changed → the radio now lives at the new address; connect there next time (old one stays in `known`).
    // Only a REAL change of Radio IP moves the connect address (an "edit" equal to the radio's current value is a no-op).
    const { networkFromItems: netRead } = await import('../codeplug/mototrbo.js');
    const curIp = String((netRead(lastTrboItems as any) as any[]).find((f) => f.name === 'NETSET_RDIPADDR')?.value ?? '');
    const newIp = networkEdits?.['NETSET_RDIPADDR'] && String(networkEdits['NETSET_RDIPADDR']) !== curIp ? String(networkEdits['NETSET_RDIPADDR']) : undefined;
    if (newIp) trboLinkSave(newIp);
    return { ok: true, written: res.written, created: res.created, deleted: res.deleted, keysLoaded: plan.recreate.length, radioIp: newIp ? String(newIp) : undefined };
  } catch (err: any) {
    return { ok: false, error: String(err?.message ?? err) };
  }
});

// Run a planned MOTOTRBO write. Key slots in `plan.recreate` go DELETE (session 1, no reset) → CREATE (session 2,
// together with the rest of the write) — the only way the radio installs an Enhanced Privacy key (HW-proven
// 2026-12-19). If session 2 fails after session 1 deleted the slots, a recovery session recreates them so the
// radio is never left without its key slots.
async function trboRunPlannedWrite(
  plan: { recreate: any[]; creates: any[]; overwrites: any[]; deletes: any[] }, commit: boolean,
  prog: (p: string, d: number, t: number) => void,
): Promise<{ written: number; created: number; deleted: number }> {
  if (plan.recreate.length) {
    prog('clearing privacy key slots', 0, plan.recreate.length);
    const a = await trboOpenRadio(prog);
    try { await a.radio.writeItemsStructural([], [], plan.recreate, (p, d, t) => prog('clearing privacy key slots', d, t), false); }
    finally { try { await a.link.close(); } catch { /* ignore */ } }
  }
  const structural = plan.creates.length + plan.recreate.length + plan.deletes.length > 0;
  try {
    const b = await trboOpenRadio(prog);
    try {
      if (structural) {
        const r = await b.radio.writeItemsStructural([...plan.recreate, ...plan.creates], plan.overwrites, plan.deletes, prog, commit);
        return { written: r.written, created: r.created, deleted: r.deleted };
      }
      const r = await b.radio.writeItems(plan.overwrites, prog, commit);
      return { written: r.written, created: 0, deleted: 0 };
    } finally { try { await b.link.close(); } catch { /* ignore */ } }
  } catch (err: any) {
    if (plan.recreate.length) {
      try {
        const c = await trboOpenRadio(prog);
        try { await c.radio.writeItemsStructural(plan.recreate, [], [], prog, true); }
        finally { try { await c.link.close(); } catch { /* ignore */ } }
        throw new Error(`${err?.message ?? err} — the privacy key slots were restored with your keys; the rest of the write was rolled back.`);
      } catch (e2: any) {
        if (String(e2?.message ?? '').includes('were restored')) throw e2;
        throw new Error(`${err?.message ?? err} — AND restoring the privacy key slots failed (${e2?.message ?? e2}). Power-cycle the radio, Read it, and Write again.`);
      }
    }
    throw err;
  }
}
ipcMain.handle('mototrbo:keystoreGet', async () => {
  const { loadPrivacyStore } = await import('./mototrbo_keys.js');
  return { ok: true, keys: Object.fromEntries(loadPrivacyStore()) };
});
ipcMain.handle('mototrbo:keystoreSave', async (_e, entries: Array<{ keyId: number; key: string }>) => {
  try {
    const { savePrivacyStore } = await import('./mototrbo_keys.js');
    return { ok: true, keys: Object.fromEntries(savePrivacyStore(entries ?? [])) };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

// ---- MOTOTRBO radio-to-radio CLONE (Device ▸ Clone) ----
// Source = the last LIVE radio read (lastTrboItems). Two steps, mirroring the simulate-then-write pattern
// that cloned 5 of the owner's XPR 6550s on HW (2026-12-19):
//   preview: connect the TARGET, read part 0x80, build the clone, return its identity + the diff. Writes nothing.
//   write:   reconnect, re-read, refuse unless the target is byte-identical to what was previewed (same radio,
//            unchanged), then structural write with commit=true (radio resets). Only part 0x80 is touched;
//            serial/calibration partitions 0x81/0x82 and Enhanced Privacy key values are never written.
let trboClonePlan: { name: string; id: number; target: Array<{ part: number; type: number; id: number; data: Buffer }>; result: any[] } | null = null;
async function trboOpenRadio(prog: (p: string, d: number, t: number) => void) {
  const { MototrboLink } = await import('./mototrbo_link.js');
  const { MototrboRadio } = await import('./mototrbo.js');
  const { loadMototrboKeys, keysPath } = await import('./mototrbo_keys.js');
  const keys = loadMototrboKeys();
  if (!keys) throw new Error(`MOTOTRBO auth keys not configured (${keysPath()})`);
  const link = new MototrboLink(trboLinkCandidates());
  prog('connecting to target radio', 0, 4);
  await link.connect();
  const radio = new MototrboRadio(link, keys);
  prog('authenticating', 1, 4);
  if (!(await radio.authenticate())) { try { await link.close(); } catch { /* ignore */ } throw new Error('XNL authentication failed'); }
  await radio.drain();
  prog('unlocking', 2, 4);
  if (!(await radio.unlockSecurity())) { try { await link.close(); } catch { /* ignore */ } throw new Error('security unlock refused by radio'); }
  return { link, radio };
}
ipcMain.handle('radio:mototrboCloneSource', async () => {
  if (!lastTrboItems) return { ok: false, error: 'Read the SOURCE radio first (⬇ Read) — the clone copies the last radio read.' };
  const { identityOf } = await import('../codeplug/mototrbo_clone.js');
  const { channelsFromItems, zonesFromItems, contactsFromItems } = await import('../codeplug/mototrbo.js');
  const items = lastTrboItems as any;
  return { ok: true, source: identityOf(items), channels: channelsFromItems(items).length, zones: zonesFromItems(items).length, contacts: contactsFromItems(items).length };
});
ipcMain.handle('radio:mototrboClonePreview', async (_e, name: string, id: number) => {
  trboClonePlan = null;
  try {
    if (!lastTrboItems) return { ok: false, error: 'Read the SOURCE radio first (⬇ Read) — the clone copies the last radio read.' };
    const { buildClone, validateCloneIdentity, diffItems } = await import('../codeplug/mototrbo_clone.js');
    const pre = validateCloneIdentity(String(name ?? ''), Number(id), lastTrboItems as any);
    if (pre) return { ok: false, error: pre };
    const prog = (phase: string, done: number, total: number) => win?.webContents.send('read:progress', { phase, done, total });
    const { link, radio } = await trboOpenRadio(prog);
    try {
      prog('reading target radio', 3, 4);
      const target = (await radio.readCodeplug([0x80], (p, d, t) => prog(p, d, t))) as any[];
      // Saved privacy keys covering every source key slot → load them onto the target (delete→create).
      const { loadPrivacyStore } = await import('./mototrbo_keys.js');
      const { fillKeySlots, isKeySlot } = await import('../codeplug/mototrbo_privacy.js');
      const saved = loadPrivacyStore();
      const srcSlotIds = (lastTrboItems as any[]).filter(isKeySlot).map((it) => it.data[0]);
      const haveKeys = srcSlotIds.length > 0 && srcSlotIds.every((k) => saved.has(k));
      const b = buildClone(lastTrboItems as any, target as any, String(name), Number(id), { useSourceKeySlots: haveKeys });
      if (b.problems.length) return { ok: false, error: b.problems.join(' ') };
      const result = haveKeys ? fillKeySlots(b.result as any, saved).items : b.result;
      trboClonePlan = { name: String(name), id: Number(id), target: target.map((it) => ({ part: it.part, type: it.type, id: it.id, data: Buffer.from(it.data) })), result };
      const d = diffItems(result as any, target as any);
      return { ok: true, before: b.before, after: b.after, creates: d.creates.length, overwrites: d.overwrites.length, deletes: d.deletes.length, keptTargetKeySlots: b.keptTargetKeySlots, keysLoaded: haveKeys ? srcSlotIds.length : 0 };
    } finally { try { await link.close(); } catch { /* ignore */ } }
  } catch (e: any) {
    return { ok: false, error: String(e?.message ?? e) };
  }
});
ipcMain.handle('radio:mototrboCloneWrite', async () => {
  const plan = trboClonePlan;
  if (!plan) return { ok: false, error: 'Preview the clone first.' };
  try {
    const { diffItems } = await import('../codeplug/mototrbo_clone.js');
    const prog = (phase: string, done: number, total: number) => win?.webContents.send('read:progress', { phase, done, total });
    const { link, radio } = await trboOpenRadio(prog);
    try {
      prog('re-reading target radio', 3, 4);
      const now = (await radio.readCodeplug([0x80], (p, d, t) => prog(p, d, t))) as any[];
      // Same radio, unchanged since preview? (A swapped or re-programmed radio must be previewed again.)
      const drift = diffItems(now as any, plan.target as any);
      if (drift.creates.length || drift.overwrites.length || drift.deletes.length) {
        trboClonePlan = null;
        return { ok: false, error: 'The connected radio is not the one you previewed (or it changed since). Nothing was written — preview again.' };
      }
      const d = diffItems(plan.result, now as any);
      if (!d.creates.length && !d.overwrites.length && !d.deletes.length) { trboClonePlan = null; return { ok: true, written: 0, message: 'target already matches — nothing to write' }; }
      try { await link.close(); } catch { /* ignore */ }
      // Key slots go delete→create (planKeyWrites); hidden values were already filled from the saved keys.
      const { planKeyWrites } = await import('../codeplug/mototrbo_privacy.js');
      const { loadPrivacyStore } = await import('./mototrbo_keys.js');
      const kplan = planKeyWrites(d.creates as any, d.overwrites as any, d.deletes as any, loadPrivacyStore());
      // Without saved keys the source's hidden slots may still differ from the target's (e.g. names): keep the
      // write honest — slots we can't fill are skipped from the recreate instead of installing junk keys.
      if (kplan.missing.length) kplan.recreate = kplan.recreate.filter((it: any) => !kplan.missing.includes(it.data[0]));
      const res = await trboRunPlannedWrite(kplan as any, true, prog);
      // The editor now mirrors the radio that was just programmed, so a later Write diffs against IT.
      lastTrboItems = plan.result as any;
      trboClonePlan = null;
      return { ok: true, written: res.written, created: res.created, deleted: res.deleted, name: plan.name, id: plan.id };
    } finally { try { await link.close(); } catch { /* ignore */ } }
  } catch (e: any) {
    return { ok: false, error: String(e?.message ?? e) };
  }
});

// ---- Baofeng DM-32UV (DP570UV) ----
// Extract printable name runs from a logical block (for the read-only CPS screens not yet fully parsed).
function dm32BlockNames(pages: Map<number, { addr: number; data: Buffer }>, lid: number, min = 3): string[] {
  const pg = pages.get(lid); if (!pg) return [];
  const out: string[] = []; let s = '';
  for (const b of pg.data) { if (b >= 0x20 && b < 0x7f) s += String.fromCharCode(b); else { if (s.length >= min && /[A-Za-z]/.test(s)) out.push(s); s = ''; } }
  return [...new Set(out)];
}
function dm32Extras(pages: Map<number, { addr: number; data: Buffer }>): Record<string, string[]> {
  return {
    roamZone: dm32BlockNames(pages, 0x65), roamChan: dm32BlockNames(pages, 0x66),
    emergency: dm32BlockNames(pages, 0x10), encrypt: dm32BlockNames(pages, 0x10),
    dtmf: dm32BlockNames(pages, 0x06), analogContacts: dm32BlockNames(pages, 0x03),
  };
}
let lastDM32: DM32Codeplug | null = null;
// Embedded Information (Tool menu): read-only version query, no PROGRAM mode, no codeplug touched.
ipcMain.handle('radio:dm32Info', async () => {
  const hit = findRadioPort(await SerialPort.list());
  if (!hit) return { ok: false, error: 'no serial port found — plug in the DM-32 cable and power the radio on' };
  if (port?.isOpen) await new Promise<void>((r) => port!.close(() => r()));
  let s: DM32Session | null = null;
  try {
    s = await DM32Session.open(toCu(hit.path));
    const info = await s.readInfo();
    await s.disconnect(); s = null;
    return { ok: true, info };
  } catch (e: any) {
    try { await s?.disconnect(); } catch { /* ignore */ }
    return { ok: false, error: String(e?.message ?? e) };
  }
});
ipcMain.handle('radio:readDM32', async () => {
  const hit = findRadioPort(await SerialPort.list());
  if (!hit) return { ok: false, error: 'no serial port found — plug in the DM-32 cable and power the radio on' };
  if (port?.isOpen) await new Promise<void>((r) => port!.close(() => r()));
  let s: DM32Session | null = null;
  try {
    s = await DM32Session.open(toCu(hit.path));
    const cp = await s.download((label, done, total) => win?.webContents.send('read:progress', { phase: `DM-32 ${label}`, done, total }));
    await s.disconnect(); s = null;
    lastDM32 = cp;
    return {
      ok: true, model: cp.model, firmware: cp.firmware, channelCount: cp.channels.length,
      channels: cp.channels, zones: cp.zones, scanLists: cp.scanLists, radioIds: cp.radioIds, contacts: cp.contacts,
      quickText: cp.quickText, rxGroups: cp.rxGroups, settings: cp.settings, settingsSchema: DM32_SETTINGS_SCHEMA,
      vfoA: cp.vfoA, vfoB: cp.vfoB, roamChannels: cp.roamChannels, records: cp.records, recScreens: DM32_REC_SCREENS, extras: dm32Extras(cp.pages),
    };
  } catch (e: any) {
    try { await s?.disconnect(); } catch { /* ignore */ }
    return { ok: false, error: String(e?.message ?? e) };
  }
});

// A blank/default DM-32 codeplug so selecting the radio shows every screen (like the CPS at launch),
// even before opening a file or reading the radio.
ipcMain.handle('codeplug:dm32Blank', async () => {
  // A fresh default codeplug = the bundled CPS "New" template (Sys 1, Encrypt 1, etc.), fully populated
  // and save-able. Opens every launch like the CPS, with no file to pick.
  const fs = await import('node:fs'); const pathMod = await import('node:path');
  for (const p of [pathMod.join(__dirname, '..', 'dm32-default.data'), pathMod.join(__dirname, 'dm32-default.data'), pathMod.join(process.cwd(), 'dm32-default.data')]) {
    try {
      if (!fs.existsSync(p)) continue;
      const buf = fs.readFileSync(p);
      const cp = parseDM32Buffer(buf);
      lastDM32 = cp; lastDM32File = null; lastDM32Buf = Buffer.from(buf);   // Save As prompts for a new file
      return { ...dm32OpenResult(cp, ''), blank: true, path: undefined };
    } catch { /* try next */ }
  }
  // Fallback (template missing): synthesized empty codeplug.
  const cp: DM32Codeplug = {
    model: 'Baofeng DM-32UV', firmware: '(default)', channels: [], zones: [], scanLists: [],
    radioIds: [], contacts: [], quickText: [], rxGroups: [], settings: parseDM32Settings(Buffer.alloc(0x1000)),
    vfoA: defaultDM32Vfo(1), vfoB: defaultDM32Vfo(2), roamChannels: [], records: {}, pages: new Map(),
  };
  lastDM32 = cp;
  return { ...dm32OpenResult(cp, ''), blank: true, path: undefined, channelCount: 0 };
});

// Open a saved DM-32 .data codeplug offline (no radio). Populates every screen just like a read.
let lastDM32File: string | null = null;
let lastDM32Buf: Buffer | null = null;   // full file image, so edits can be saved back to a .data file
function dm32OpenResult(cp: DM32Codeplug, path: string) {
  return {
    ok: true, model: cp.model, firmware: cp.firmware, channelCount: cp.channels.length, path,
    channels: cp.channels, zones: cp.zones, scanLists: cp.scanLists, radioIds: cp.radioIds, contacts: cp.contacts,
    quickText: cp.quickText, rxGroups: cp.rxGroups, settings: cp.settings, settingsSchema: DM32_SETTINGS_SCHEMA,
    vfoA: cp.vfoA, vfoB: cp.vfoB, roamChannels: cp.roamChannels, records: cp.records, recScreens: DM32_REC_SCREENS, extras: dm32Extras(cp.pages),
  };
}
// Auto-load the most recent valid DM-32 codeplug from Home/Desktop so Massi is always populated.
ipcMain.handle('codeplug:autoFindDM32', async () => {
  try {
    const fs = await import('node:fs'); const os = await import('node:os'); const pathMod = await import('node:path');
    const dirs = [os.homedir(), pathMod.join(os.homedir(), 'Desktop'), pathMod.join(os.homedir(), 'Desktop', 'Baofeng dm32')];
    let best: string | null = null, bestMtime = 0;
    for (const d of dirs) { try { for (const f of fs.readdirSync(d)) { if (!/\.data$/i.test(f)) continue; const p = pathMod.join(d, f); const st = fs.statSync(p); if (st.isFile() && st.size === 659456 && st.mtimeMs > bestMtime) { best = p; bestMtime = st.mtimeMs; } } } catch { /* ignore */ } }
    if (!best) return { ok: false, error: 'none found' };
    const buf = fs.readFileSync(best); const cp = parseDM32Buffer(buf);
    lastDM32 = cp; lastDM32File = best; lastDM32Buf = Buffer.from(buf);
    return dm32OpenResult(cp, best);
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});
// Re-open a known path without a dialog (auto-reload the last codeplug across relaunches).
ipcMain.handle('codeplug:reopenDM32', async (_e, path: string) => {
  try {
    const fs = await import('node:fs');
    if (!path || !fs.existsSync(path)) return { ok: false, error: 'file not found' };
    const buf = fs.readFileSync(path);
    const cp = parseDM32Buffer(buf);
    lastDM32 = cp; lastDM32File = path; lastDM32Buf = Buffer.from(buf);
    return dm32OpenResult(cp, path);
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});
ipcMain.handle('codeplug:openDM32', async () => {
  const { dialog } = await import('electron');
  const res = await dialog.showOpenDialog(win!, { title: 'Open DM-32 codeplug', filters: [{ name: 'DM-32 codeplug', extensions: ['data', 'bin', 'dat'] }, { name: 'All files', extensions: ['*'] }], properties: ['openFile'] });
  if (res.canceled || !res.filePaths[0]) return { ok: false, error: 'canceled' };
  try {
    const fs = await import('node:fs');
    const buf = fs.readFileSync(res.filePaths[0]);
    const cp = parseDM32Buffer(buf);
    lastDM32 = cp; lastDM32File = res.filePaths[0]; lastDM32Buf = Buffer.from(buf);
    return dm32OpenResult(cp, res.filePaths[0]);
  } catch (e: any) {
    return { ok: false, error: String(e?.message ?? e) };
  }
});
const DM32_ENCODERS = { channel: encodeDM32Channel, zone: encodeDM32Zone, scan: encodeDM32ScanList, radioId: encodeDM32RadioId, contact: encodeDM32Contact, quickText: encodeDM32QuickText, rxGroup: encodeDM32RxGroup };
ipcMain.handle('radio:writeDM32', async (_e, payload: {
  channels?: DM32Channel[]; zones?: DM32Zone[]; scanLists?: DM32ScanList[]; radioIds?: DM32RadioId[]; contacts?: DM32Contact[];
  quickText?: DM32QuickText[]; rxGroups?: DM32RxGroup[];
  settings?: Record<string, string | number | boolean>; vfoA?: DM32Vfo; vfoB?: DM32Vfo; roamChannels?: DM32RoamChannel[]; records?: Record<string, Array<Record<string, unknown>>>;
}) => {
  const cp = lastDM32;
  if (!cp) return { ok: false, error: 'read the DM-32 first (need the baseline pages to write back)' };
  const hit = findRadioPort(await SerialPort.list());
  if (!hit) return { ok: false, error: 'no serial port found' };
  let s: DM32Session | null = null;
  try {
    s = await DM32Session.open(toCu(hit.path));
    await s.connect();
    const wrote = await s.upload(payload, cp.pages, DM32_ENCODERS, (done, total) => win?.webContents.send('read:progress', { phase: 'writing DM-32', done, total }));
    await s.disconnect(); s = null;
    if (payload.channels) cp.channels = payload.channels;
    if (payload.zones) cp.zones = payload.zones;
    if (payload.scanLists) cp.scanLists = payload.scanLists;
    if (payload.radioIds) cp.radioIds = payload.radioIds;
    if (payload.contacts) cp.contacts = payload.contacts;
    if (payload.quickText) cp.quickText = payload.quickText;
    if (payload.rxGroups) cp.rxGroups = payload.rxGroups;
    if (payload.settings) cp.settings = { ...cp.settings, ...payload.settings };
    if (payload.vfoA) cp.vfoA = payload.vfoA;
    if (payload.vfoB) cp.vfoB = payload.vfoB;
    if (payload.roamChannels) cp.roamChannels = payload.roamChannels;
    if (payload.records) cp.records = payload.records;
    return { ok: true, wrote };
  } catch (e: any) {
    try { await s?.disconnect(); } catch { /* ignore */ }
    return { ok: false, error: String(e?.message ?? e) };
  }
});

// Save DM-32 edits to a .data file offline: patch the opened file image with every changed page.
ipcMain.handle('codeplug:saveDM32', async (_e, payload: DM32Edits) => {
  const cp = lastDM32, buf = lastDM32Buf;
  if (!cp || !buf) return { ok: false, error: 'open a .data codeplug first (File > Open) — saving needs the full file image' };
  try {
    const working = buildDM32EditedPages(payload, cp.pages, DM32_ENCODERS);
    const out = Buffer.from(buf);
    let changed = 0;
    for (const [lid, data] of working) {
      if (Buffer.compare(data, cp.pages.get(lid)!.data) === 0) continue;
      const off = cp.pages.get(lid)!.addr - DM32_CFG_START;
      if (off >= 0 && off + data.length <= out.length) { data.copy(out, off); changed++; }
    }
    const { dialog } = await import('electron');
    const base = (lastDM32File ?? 'codeplug.data').replace(/\.data$/i, '');
    const res = await dialog.showSaveDialog(win!, { title: 'Save DM-32 codeplug', defaultPath: `${base}-edited.data`, filters: [{ name: 'DM-32 codeplug', extensions: ['data'] }] });
    if (res.canceled || !res.filePath) return { ok: false, error: 'canceled' };
    const fs = await import('node:fs');
    fs.writeFileSync(res.filePath, out);
    for (const [lid, data] of working) cp.pages.set(lid, { addr: cp.pages.get(lid)!.addr, data: Buffer.from(data) });   // new baseline
    lastDM32Buf = out; lastDM32File = res.filePath;
    if (payload.settings) cp.settings = { ...cp.settings, ...payload.settings };
    if (payload.vfoA) cp.vfoA = payload.vfoA; if (payload.vfoB) cp.vfoB = payload.vfoB;
    return { ok: true, path: res.filePath, changed };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

// ---- Anytone D878UVII+ / Radioddity GD-AT10G (dmrconfig protocol) ----
let lastAnytone: AnytoneCodeplug | null = null;   // baseline from the last Anytone read (for write-back)

// Open an OEM .rdt codeplug FILE from disk (the Anytone/Radioddity CPS's own save format — a
// different layout from the radio flash image). Returns channels/zones in the same shape
// radio:readAnytone returns, so the editor populates identically. Write-back to the radio still
// requires a radio Read first (for the raw-record baseline) — see renderer.
ipcMain.handle('codeplug:openAnytoneRdt', async () => {
  const { dialog } = await import('electron');
  const res = await dialog.showOpenDialog(win!, { title: 'Open Anytone / GD-AT10G codeplug', properties: ['openFile'], filters: [{ name: 'Anytone codeplug', extensions: ['rdt'] }, { name: 'All files', extensions: ['*'] }] });
  if (res.canceled || !res.filePaths[0]) return { ok: false, error: 'canceled' };
  const fs = await import('node:fs');
  try {
    const buf = fs.readFileSync(res.filePaths[0]);
    const cp = parseRdt(buf);
    if (!cp.channels.length) return { ok: false, error: `no channels found — "${path.basename(res.filePaths[0])}" does not look like an Anytone/GD-AT10G .rdt codeplug` };
    return {
      ok: true, source: 'file', path: res.filePaths[0], model: cp.model || 'D878S', firmware: '',
      channelCount: cp.channels.length, channels: cp.channels, contacts: cp.contacts,
      radioIds: cp.radioIds, zones: cp.zones, groupLists: [], scanLists: [],
      settings: parseAnytoneSettings(Buffer.alloc(SETTINGS_LEN, 0)), settingsSchema: ANYTONE_SETTINGS_SCHEMA,
    };
  } catch (e: any) {
    return { ok: false, error: String(e?.message ?? e) };
  }
});

// Open a Motorola `.ctb` codeplug FILE (read-only import) — decode AES-256/gzip → LTD_CODEPLUG XML →
// the same payload shape radio:mototrboRead returns, so the editor populates unchanged. Write-from-file
// is gated off (non-destructive import), matching the Anytone `.rdt` posture.
ipcMain.handle('codeplug:openMototrboCtb', async (_e, ctbPath?: string) => {
  let filePath = ctbPath;
  if (!filePath) {
    const { dialog } = await import('electron');
    const res = await dialog.showOpenDialog(win!, { title: 'Open MOTOTRBO codeplug', properties: ['openFile'], filters: [{ name: 'MOTOTRBO codeplug', extensions: ['ctb'] }, { name: 'All files', extensions: ['*'] }] });
    if (res.canceled || !res.filePaths[0]) return { ok: false, error: 'canceled' };
    filePath = res.filePaths[0];
  }
  const { loadCtbKeys, keysPath } = await import('./mototrbo_keys.js');
  const { decodeCtb, parseCtbCodeplug } = await import('../codeplug/ctb.js');
  const fs = await import('node:fs');
  const keys = loadCtbKeys();
  if (!keys) return { ok: false, error: `.ctb decode key not configured (add "ctbKey"/"ctbIv" to ${keysPath()})` };
  try {
    const buf = fs.readFileSync(filePath);
    const xml = decodeCtb(buf, keys.key, keys.iv);
    const r = parseCtbCodeplug(xml);
    if (!r.ok) return r;
    // A .ctb carries the real Enhanced Privacy key values (the radio never returns them) — remember them in
    // Massi's local key store so Write/Clone can load them onto radios.
    let keysSaved = 0;
    try {
      const { savePrivacyStore } = await import('./mototrbo_keys.js');
      const pk = ((r as any).privacyKeys ?? []).filter((k: any) => String(k.key ?? '').replace(/[^0-9a-fA-F]/g, '').length === 10);
      if (pk.length) { savePrivacyStore(pk.map((k: any) => ({ keyId: k.keyId, key: k.key }))); keysSaved = pk.length; }
    } catch { /* key store is best-effort */ }
    // File imports don't carry the live ISH item set, so a subsequent radio WRITE has no base to merge
    // against — the renderer gates Write off for source:'file' (same as `.rdt`).
    return { ...r, source: 'file', path: filePath, keysSaved };
  } catch (e: any) {
    return { ok: false, error: String(e?.message ?? e) };
  }
});
// Dev/comparison convenience: a codeplug path in MASSI_AUTOLOAD_CTB is opened automatically on launch
// (used to load a sample .ctb into the build so screens can be compared to the OEM CPS side by side).
ipcMain.handle('app:autoloadCtb', async () => ({ path: process.env.MASSI_AUTOLOAD_CTB || '', view: process.env.MASSI_AUTOLOAD_VIEW || '' }));

ipcMain.handle('radio:readAnytone', async () => {
  const hit = findRadioPort(await SerialPort.list());
  if (!hit) return { ok: false, error: 'no serial port found — plug in the Anytone programming cable and set the radio to PROGRAM mode' };
  if (port?.isOpen) await new Promise<void>((r) => port!.close(() => r()));
  let s: AnytoneSession | null = null;
  try {
    s = await AnytoneSession.open(toCu(hit.path));
    const cp = await s.download((label, done, total) => win?.webContents.send('read:progress', { phase: `reading ${label}`, done, total }));
    await s.close(); s = null;
    lastAnytone = cp;
    // Firmware-version guard: codeplug offsets are validated against these exact (model, firmware) pairs.
    // An untested/newer firmware still reads (layouts rarely move + raw-baseline writes preserve unknown
    // bytes), but we warn so the user verifies a round-trip before trusting writes.
    // Model idents carry a leading "D" (e.g. "D878UV2", "D878S"), so match by substring.
    const TESTED_ANYTONE: Record<string, string[]> = { '878UV2': ['V101'], '878S': ['V100'] };
    const known = Object.entries(TESTED_ANYTONE).find(([m]) => cp.model.includes(m))?.[1];
    const fwTested = !!known && known.includes(cp.firmware);
    const fwNote = fwTested ? '' :
      !known ? `This radio reports model "${cp.model}" (fw ${cp.firmware || '?'}), which this app hasn't been tested against. Reads should be fine; verify a read→write→read round-trip before trusting writes.`
             : `This radio's firmware (${cp.firmware || '?'}) is newer/untested — tested: ${known.join(', ')}. Reads are safe; verify a write round-trip before relying on writes.`;
    return {
      ok: true, model: cp.model, firmware: cp.firmware, fwTested, fwNote, channelCount: cp.channels.length,
      channels: cp.channels, contacts: cp.contacts, radioIds: cp.radioIds,
      zones: cp.zones, groupLists: cp.groupLists, scanLists: cp.scanLists,
      settings: parseAnytoneSettings(cp.settings), settingsSchema: ANYTONE_SETTINGS_SCHEMA,
      dtmf: cp.dtmf, twoTone: cp.twoTone, fiveTone: cp.fiveTone, roamCh: cp.roamCh, roamZone: cp.roamZone, encKeys: cp.encKeys, basicEncCodes: cp.basicEncCodes, aprs: cp.aprs, talkAlias: cp.talkAlias,
      fmChannels: cp.fmChannels, fmVfoMHz: cp.fmVfoMHz, dtmfSettings: cp.dtmfSettings,
      twoToneSettings: cp.twoToneSettings, fiveToneSettings: cp.fiveToneSettings, offsetFreqs: cp.offsetFreqs, hotKeys: cp.hotKeys, sms: cp.sms, statusMsgs: cp.statusMsgs, alarm: cp.alarm,
    };
  } catch (e: any) {
    try { await s?.close(); } catch { /* ignore */ }
    return { ok: false, error: String(e?.message ?? e) };
  }
});
ipcMain.handle('radio:writeAnytone', async (_e, payload: {
  channels?: AnytoneChannel[]; contacts?: AnytoneContact[]; radioIds?: AnytoneRadioId[];
  zones?: AnytoneZone[]; groupLists?: AnytoneGroupList[]; scanLists?: AnytoneScanList[];
  settings?: Record<string, number | boolean | string>;
  dtmf?: AnytoneDtmf[]; twoTone?: AnytoneTwoTone[]; fiveTone?: AnytoneFiveTone[]; aprs?: AnytoneAprs; talkAlias?: AnytoneTalkAlias; roamCh?: AnytoneRoamCh[];
  roamZone?: Array<{ index: number; name: string; members: number[] }>;
  encKeys?: Array<{ type: 'ARC4' | 'AES'; id: number; key: string }>;
  basicEncCodes?: string[];
  fm?: { channels: number[]; vfo: number };
  dtmfSettings?: AnytoneDtmfSettings;
  twoToneSettings?: AnytoneTwoToneSettings;
  fiveToneSettings?: AnytoneFiveToneSettings;
  offsetFreqs?: number[];
  hotKeys?: AnytoneHotKey[];
  sms?: string[];
  statusMsgs?: string[];
  alarm?: AnytoneAlarm;
}) => {
  const lp = lastAnytone;
  if (!lp) return { ok: false, error: 'read the Anytone first (need the baseline to write back)' };
  const hit = findRadioPort(await SerialPort.list());
  if (!hit) return { ok: false, error: 'no serial port found' };
  // Encode each edited record against its raw baseline; write only records that actually changed.
  const changed = (rec: Buffer, base: Buffer | undefined) => !base || Buffer.compare(rec, base.subarray(0, rec.length)) !== 0;
  const chan = (payload.channels ?? []).map((c) => ({ rec: encodeAnytoneChannel(lp.rawCh.get(c.index) ?? Buffer.alloc(64, 0xff), c), addr: channelAddr(c.index), index: c.index }))
    .filter((e) => changed(e.rec, lp.rawCh.get(e.index)));
  // Per-channel extension (ch+0x2000): separate TX color code. Only write when the extension exists in the baseline.
  const chExt = (payload.channels ?? []).filter((c) => lp.rawChExt.has(c.index))
    .map((c) => ({ rec: encodeAnytoneChannelExt(lp.rawChExt.get(c.index)!, c), addr: channelAddr(c.index) + CHANNEL_EXT_OFFSET, index: c.index }))
    .filter((e) => changed(e.rec, lp.rawChExt.get(e.index)));
  const rids = (payload.radioIds ?? []).map((r) => ({ rec: encodeAnytoneRadioId(lp.rawRid.get(r.index) ?? Buffer.alloc(32, 0x00), r), addr: radioIdAddr(r.index), index: r.index }))
    .filter((e) => changed(e.rec, lp.rawRid.get(e.index)));
  const znames = (payload.zones ?? []).map((z) => ({ rec: encodeAnytoneZoneName(lp.rawZname.get(z.index) ?? Buffer.alloc(32, 0x00), z.name), addr: zoneNameAddr(z.index), index: z.index }))
    .filter((e) => changed(e.rec, lp.rawZname.get(e.index)));
  const zlists = (payload.zones ?? []).map((z) => ({ rec: encodeAnytoneZoneList(z.members), addr: zoneListAddr(z.index) }));
  const glists = (payload.groupLists ?? []).map((g) => ({ rec: encodeAnytoneGroupList(lp.rawGl.get(g.index) ?? Buffer.alloc(320, 0xff), g), addr: grouplistAddr(g.index), index: g.index }))
    .filter((e) => changed(e.rec, lp.rawGl.get(e.index)));
  const slists = (payload.scanLists ?? []).map((sl) => ({ rec: encodeAnytoneScanList(lp.rawSl.get(sl.index) ?? Buffer.alloc(192, 0xff), sl), addr: scanlistAddr(sl.index), index: sl.index }))
    .filter((e) => changed(e.rec, lp.rawSl.get(e.index)));
  const cts = (payload.contacts ?? []).map((c) => ({ rec: encodeAnytoneContact(lp.rawCt.get(c.index) ?? Buffer.alloc(100, 0x00), c), addr: CONTACT_BASE + c.index * CONTACT_STRIDE, index: c.index }))
    .filter((e) => changed(e.rec, lp.rawCt.get(e.index)));
  const dtmfW = (payload.dtmf ?? []).map((d) => ({ rec: encodeAnytoneDtmf(lp.rawDtmf.get(d.index) ?? Buffer.alloc(DTMF_STRIDE, 0x00), d), addr: DTMF_BASE + d.index * DTMF_STRIDE, index: d.index }))
    .filter((e) => changed(e.rec, lp.rawDtmf.get(e.index)));
  const ttW = (payload.twoTone ?? []).map((t) => ({ rec: encodeAnytoneTwoTone(lp.rawTwoTone.get(t.index) ?? Buffer.alloc(TWOTONE_STRIDE, 0x00), t), addr: TWOTONE_BASE + t.index * TWOTONE_STRIDE, index: t.index }))
    .filter((e) => changed(e.rec, lp.rawTwoTone.get(e.index)));
  const ftW = (payload.fiveTone ?? []).map((f) => ({ rec: encodeAnytoneFiveTone(lp.rawFiveTone.get(f.index) ?? Buffer.alloc(FIVETONE_STRIDE, 0x00), f), addr: FIVETONE_BASE + f.index * FIVETONE_STRIDE, index: f.index }))
    .filter((e) => changed(e.rec, lp.rawFiveTone.get(e.index)));
  const isGd = (lp.model ?? '').includes('878S');   // GD-AT10G idents "D878S" (hoisted; also used for AES below)
  // ⚠️ GD flash-sector hazard (HW-proven 2026-11-30): on the GD-AT10G, committing a targeted write to any block
  // in the 0x02501000–0x02501fff sector (APRS 0x02501000, analog-APRS 0x02501200, Talk Alias / ext 0x02501400)
  // ERASES the whole sector and, with it, the General settings region at 0x02500000 — a one-block Talk-Alias
  // write wiped 1311 bytes of general settings to 0xff. The GD has no independent ext-settings element there
  // (reads are real flash, but isolated writes trigger a cross-page erase). General-region writes (0x02500000)
  // are self-contained and safe. So on the GD we write ONLY the general region in this sector and skip the
  // ext-sector regions. (On the Anytone 878UV2 the erase granularity is per-page, so these stay enabled there.)
  const settingsRegion = payload.settings ? encodeAnytoneSettings(lp.settings, payload.settings) : undefined;
  const aprsRegion = (payload.aprs && !isGd) ? encodeAnytoneAprs(lp.rawAprs, payload.aprs) : undefined;
  const talkAliasRegion = (payload.talkAlias && lp.rawTalkAlias && !isGd) ? encodeAnytoneTalkAlias(lp.rawTalkAlias, payload.talkAlias) : undefined;
  const extSectorSkipped = isGd && (!!payload.aprs || !!payload.talkAlias);   // surfaced to the user in the write summary
  // Zone-hide bitmap: rebuild over the baseline from every zone's hidden flag; skip the write if unchanged.
  const zoneHiddenNew = payload.zones ? encodeZoneHidden(lp.rawZoneHidden, payload.zones) : undefined;
  const zoneHidden = zoneHiddenNew && changed(zoneHiddenNew, lp.rawZoneHidden) ? zoneHiddenNew : undefined;
  const roamChW = (payload.roamCh ?? []).map((c) => ({ rec: encodeAnytoneRoamCh(lp.rawRoamCh.get(c.index) ?? Buffer.alloc(ROAMCH_STRIDE, 0x00), c), addr: ROAMCH_BASE + c.index * ROAMCH_STRIDE, index: c.index }))
    .filter((e) => changed(e.rec, lp.rawRoamCh.get(e.index)));
  const roamZoneW = (payload.roamZone ?? []).map((z) => ({ rec: encodeAnytoneRoamZone(lp.rawRoamZone.get(z.index) ?? Buffer.alloc(ROAMZONE_STRIDE, 0xff), z), addr: ROAMZONE_BASE + z.index * ROAMZONE_STRIDE, index: z.index }))
    .filter((e) => changed(e.rec, lp.rawRoamZone.get(e.index)));
  // Encryption keys: slot = key id (ARC4 id 0 → slot 0). Records written over their baseline (new slots
  // start zero-filled, matching qdmr); both key bitmaps are REBUILT (SET=present) so the factory all-0xFF
  // normalizes and deleted keys drop out. A type's bitmap is only touched when that type is in play.
  const encIn = payload.encKeys ?? [];
  const arc4In = encIn.filter((k) => k.type === 'ARC4');
  const aesIn = encIn.filter((k) => k.type === 'AES');
  const arc4W = arc4In.map((k) => ({ rec: encodeAnytoneArc4(lp.rawArc4.get(k.id) ?? Buffer.alloc(ARC4_STRIDE, 0x00), k), addr: ARC4_BASE + k.id * ARC4_STRIDE, index: k.id }))
    .filter((e) => changed(e.rec, lp.rawArc4.get(e.index)));
  const encEdited = payload.encKeys !== undefined;
  // AES key write is model-specific:
  //  • GD-AT10G ("878S"): HW-proven 2026-11-29 — bank at GD_AES_BASE (0x024c8000), NO bitmap, and writing the
  //    region PAGE-ERASES the whole 0x1000 page, so we must rewrite EVERY present key in one session whenever
  //    the key set changes (else the others are wiped). Keys are raw hex, same [id+1][key][len@0x22] record.
  //  • Other models (Anytone 878UV2 etc.): AES write not yet HW-verified — stay disabled and warn, so a write
  //    can't silently fail or corrupt (on the Anytone 0x024c4000 is the real bank, but it's unproven here).
  type AesEdit = { rec: Buffer; addr: number; index: number };
  const aesRec = (k: { id: number; key: string }, base: number): AesEdit =>
    ({ rec: encodeAnytoneAes(lp.rawAes.get(k.id) ?? Buffer.alloc(AES_STRIDE, 0x00), k, isGd), addr: base + k.id * AES_STRIDE, index: k.id });  // GD left-aligns the key
  // Did the AES key set change vs the baseline on the radio?
  const aesChanged = encEdited && (aesIn.length !== lp.rawAes.size
    || aesIn.some((k) => changed(aesRec(k, 0).rec, lp.rawAes.get(k.id))));
  let aesW: AesEdit[] = [];
  let aesBlocked = false;
  const aesBitmap = undefined;                                    // GD has no bitmap; non-GD write is disabled
  if (isGd) {
    if (aesChanged) aesW = aesIn.map((k) => aesRec(k, GD_AES_BASE));  // page-safe: ALL present keys together
  } else {
    aesBlocked = encEdited && aesIn.some((k) => changed(aesRec(k, AES_BASE).rec, lp.rawAes.get(k.id)));
    void AES_BITMAP;
  }
  const basicEncRegion = payload.basicEncCodes ? ((r) => changed(r, lp.rawBasicEnc) ? r : undefined)(encodeBasicEncCodes(payload.basicEncCodes)) : undefined;
  const arc4Bitmap = encEdited && (arc4In.length > 0 || lp.rawArc4.size > 0) ? { addr: ARC4_BITMAP, bm: encodeEncBitmap(arc4In.map((k) => k.id), 0x20) } : undefined;
  const dtmfSetRegion = payload.dtmfSettings ? ((r) => changed(r, lp.rawDtmfSet) ? r : undefined)(encodeAnytoneDtmfSettings(lp.rawDtmfSet, payload.dtmfSettings)) : undefined;
  const twoToneSetRegion = payload.twoToneSettings ? ((r) => changed(r, lp.rawTwoToneSet) ? r : undefined)(encodeAnytoneTwoToneSettings(lp.rawTwoToneSet, payload.twoToneSettings)) : undefined;
  const fiveToneSetRegion = payload.fiveToneSettings ? ((r) => changed(r, lp.rawFiveToneSet) ? r : undefined)(encodeAnytoneFiveToneSettings(lp.rawFiveToneSet, payload.fiveToneSettings)) : undefined;
  const offsetFreqRegion = payload.offsetFreqs ? ((r) => changed(r, lp.rawOffsetFreq) ? r : undefined)(encodeAnytoneOffsetFreqs(payload.offsetFreqs)) : undefined;
  const hotKeyRegion = payload.hotKeys ? ((r) => changed(r, lp.rawHotKey) ? r : undefined)(encodeAnytoneHotKeys(payload.hotKeys)) : undefined;
  // Prefab SMS: dense rebuild. Write changed text blocks for slots 0..N-1, clear text of slots that were present
  // but are now beyond the new count, plus the inverted bytemap and the display-order index list.
  let smsText: Array<{ rec: Buffer; addr: number }> | undefined, smsBytemap: Buffer | undefined, smsIndex: Buffer | undefined;
  if (payload.sms) {
    const list = payload.sms.slice(0, SMS_COUNT);
    const prevMax = Math.max(0, ...Array.from(lp.rawSms.keys()).map((k) => k + 1));
    const edits: Array<{ rec: Buffer; addr: number }> = [];
    // The radio does NOT preserve un-rewritten bank text once the bytemap changes (HW-verified), so write
    // EVERY present slot's text (like qdmr), and clear any slot that was present but is now removed.
    for (let n = 0; n < Math.max(list.length, prevMax); n++) {
      if (n < list.length) edits.push({ rec: encodeSmsText(list[n]), addr: smsMsgAddr(n) });
      else if (lp.rawSms.has(n)) edits.push({ rec: Buffer.alloc(SMS_MSG_STRIDE, 0x00), addr: smsMsgAddr(n) });
    }
    smsText = edits.length ? edits : undefined;
    smsBytemap = encodeSmsBytemap(list.length);
    smsIndex = encodeSmsIndex(list.length);
  }
  let statusMsgRegion: Buffer | undefined, statusMsgBitmap: Buffer | undefined;
  if (payload.statusMsgs) {
    const sl = payload.statusMsgs.slice(0, STATUSMSG_COUNT);
    const reg = encodeStatusMsgRegion(sl); const bm = encodeStatusMsgBitmap(sl.length);
    statusMsgRegion = changed(reg, lp.rawStatusMsg) ? reg : undefined;
    statusMsgBitmap = changed(bm, lp.rawStatusMsgBm.subarray(0, bm.length)) ? bm : undefined;
  }
  const alarmRegion = payload.alarm ? ((r) => changed(r, lp.rawAlarm) ? r : undefined)(encodeAnytoneAlarm(lp.rawAlarm, payload.alarm)) : undefined;
  const alarmExtRegion = payload.alarm ? ((r) => changed(r, lp.rawAlarmExt) ? r : undefined)(encodeAnytoneAlarmExt(lp.rawAlarmExt, payload.alarm)) : undefined;
  // FM broadcast: dense rebuild — slot i = channel i's freq (BCD), remaining slots zeroed; bitmap = first N bits.
  let fmRegion: Buffer | undefined, fmBitmap: Buffer | undefined, fmVfo: Buffer | undefined;
  if (payload.fm) {
    const chs = payload.fm.channels ?? [];
    const region = Buffer.alloc(FM_COUNT * FM_STRIDE, 0x00);
    chs.forEach((mhz, i) => { if (i < FM_COUNT) mhzToFmBcd(mhz).copy(region, i * FM_STRIDE); });
    fmRegion = changed(region, lp.rawFmRegion) ? region : undefined;
    fmBitmap = encodeFmBitmap(chs.map((_, i) => i));              // first N slots valid
    const vfo = mhzToFmBcd(payload.fm.vfo ?? 0);
    fmVfo = changed(vfo, lp.rawFmVfo) ? vfo : undefined;
  }
  let s: AnytoneSession | null = null;
  try {
    s = await AnytoneSession.open(toCu(hit.path));
    await s.upload({ channels: chan, chExt, radioIds: rids, zoneNames: znames, zoneLists: zlists, groupLists: glists, scanLists: slists, contacts: cts, dtmf: dtmfW, twoTone: ttW, fiveTone: ftW, roamCh: roamChW, roamZone: roamZoneW, arc4: arc4W, aes: aesW, basicEncRegion, arc4Bitmap, aesBitmap, dtmfSetRegion, twoToneSetRegion, fiveToneSetRegion, offsetFreqRegion, hotKeyRegion, smsText, smsBytemap, smsIndex, statusMsgRegion, statusMsgBitmap, alarmRegion, alarmExtRegion, fmRegion, fmBitmap, fmVfo, aprsRegion, talkAliasRegion, zoneHidden, settingsRegion },
      (label, done, total) => win?.webContents.send('read:progress', { phase: `writing ${label}`, done, total }));
    await s.close(); s = null;
    if (settingsRegion) lp.settings = settingsRegion;
    // refresh baselines so a second write diffs against what's now on the radio
    for (const e of chan) lp.rawCh.set(e.index, e.rec);
    for (const e of rids) lp.rawRid.set(e.index, e.rec);
    for (const e of znames) lp.rawZname.set(e.index, e.rec);
    for (const e of glists) lp.rawGl.set(e.index, e.rec);
    for (const e of slists) lp.rawSl.set(e.index, e.rec);
    for (const e of cts) lp.rawCt.set(e.index, e.rec);
    for (const e of dtmfW) lp.rawDtmf.set(e.index, e.rec);
    for (const e of ttW) lp.rawTwoTone.set(e.index, e.rec);
    for (const e of ftW) lp.rawFiveTone.set(e.index, e.rec);
    if (aprsRegion) lp.rawAprs = aprsRegion;
    if (talkAliasRegion) lp.rawTalkAlias = talkAliasRegion;
    if (zoneHidden) lp.rawZoneHidden = zoneHidden;
    for (const e of chExt) lp.rawChExt.set(e.index, e.rec);
    for (const e of roamChW) lp.rawRoamCh.set(e.index, e.rec);
    for (const e of roamZoneW) lp.rawRoamZone.set(e.index, e.rec);
    for (const e of arc4W) lp.rawArc4.set(e.index, e.rec);
    if (isGd && aesW.length) { lp.rawAes.clear(); for (const e of aesW) lp.rawAes.set(e.index, e.rec); }  // GD page-safe: baseline = exactly what we wrote
    else for (const e of aesW) lp.rawAes.set(e.index, e.rec);
    if (basicEncRegion) lp.rawBasicEnc = basicEncRegion;
    if (encEdited) { lp.encKeys = encIn.map((k) => ({ slot: k.id, id: k.id, key: k.key, type: k.type })); }  // refresh baseline key set (slot=id)
    if (fmRegion) lp.rawFmRegion = fmRegion;
    if (fmVfo) lp.rawFmVfo = fmVfo;
    if (dtmfSetRegion) lp.rawDtmfSet = dtmfSetRegion;
    if (twoToneSetRegion) lp.rawTwoToneSet = twoToneSetRegion;
    if (fiveToneSetRegion) lp.rawFiveToneSet = fiveToneSetRegion;
    if (offsetFreqRegion) lp.rawOffsetFreq = offsetFreqRegion;
    if (hotKeyRegion) lp.rawHotKey = hotKeyRegion;
    if (payload.sms) { lp.rawSms.clear(); payload.sms.slice(0, SMS_COUNT).forEach((t, i) => lp.rawSms.set(i, encodeSmsText(t))); }
    if (statusMsgRegion) lp.rawStatusMsg = statusMsgRegion;
    if (statusMsgBitmap) lp.rawStatusMsgBm = statusMsgBitmap;
    if (alarmRegion) lp.rawAlarm = alarmRegion;
    if (alarmExtRegion) lp.rawAlarmExt = alarmExtRegion;
    const wrote = chan.length + chExt.length + rids.length + znames.length + zlists.length + glists.length + slists.length + cts.length + dtmfW.length + ttW.length + ftW.length + roamChW.length + roamZoneW.length + arc4W.length + aesW.length + (aprsRegion ? 1 : 0) + (talkAliasRegion ? 1 : 0) + (zoneHidden ? 1 : 0) + (fmRegion || fmBitmap || fmVfo ? 1 : 0) + (dtmfSetRegion ? 1 : 0) + (twoToneSetRegion ? 1 : 0) + (fiveToneSetRegion ? 1 : 0) + (offsetFreqRegion ? 1 : 0) + (hotKeyRegion ? 1 : 0) + (smsText || smsBytemap ? 1 : 0) + (statusMsgRegion || statusMsgBitmap ? 1 : 0) + (alarmRegion || alarmExtRegion ? 1 : 0);
    const warnings: string[] = [];
    if (aesBlocked) warnings.push(`AES-256 keys were NOT written: AES write is only verified on the Radioddity GD-AT10G ("878S"). This radio (${lp.model}) stores AES keys differently and that path isn't hardware-verified yet, so it's disabled to avoid corrupting the key bank. Your keys are kept in the codeplug. Basic/ARC4 encryption writes normally.`);
    if (extSectorSkipped) warnings.push(`APRS / Talk Alias settings were NOT written on this Radioddity GD-AT10G. On the GD those live in a flash sector that shares an erase block with the main settings, so writing them in isolation would wipe your General Settings. They're kept in the codeplug; all other settings wrote normally.`);
    return { ok: true, wrote, warnings };
  } catch (e: any) {
    try { await s?.close(); } catch { /* ignore */ }
    return { ok: false, error: String(e?.message ?? e) };
  }
});

ipcMain.handle('codeplug:save', async () => {
  if (!lastBlob) return { ok: false, error: 'nothing read yet' };
  const { dialog } = await import('electron');
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const res = await dialog.showSaveDialog(win!, { defaultPath: `HD2_codeplug_${ts}.json`, filters: [{ name: 'Codeplug (JSON)', extensions: ['json'] }] });
  if (res.canceled || !res.filePath) return { ok: false, error: 'canceled' };
  const fs = await import('node:fs');
  const jsonPath = res.filePath.endsWith('.json') ? res.filePath : res.filePath + '.json';
  // Self-contained .json: the human-readable parse PLUS the exact bytes embedded as base64, so this one
  // file is the whole codeplug — opens and writes back with zero loss, no .bin companion needed.
  // _zoneFormat records whether zones are the stock 48-byte or MassiOS 80-byte layout so Open reads them right.
  const out = { ...codeplugToJson(lastBlob), _zoneFormat: getZoneFormat().rec === 80 ? 'massios' : 'stock', _rawBase64: lastBlob.toString('base64') };
  fs.writeFileSync(jsonPath, JSON.stringify(out, null, 2));
  return { ok: true, path: jsonPath };
});

ipcMain.handle('radio:writeChannels', async (_e, edits: ChannelEdit[], vfos?: ChannelEdit[]) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!lastBlob) return { ok: false, error: 'read the radio first' };
    // Rebuild the whole block from the slot-numbered array (holes allowed, as the OEM), then write it all.
    writeChannelData(lastBlob, edits);
    const data = lastBlob.subarray(OFF.chData, OFF.chData + CHDATA_FULL_LEN);
    await writeBlock(port, CHDATA_TYPE, Buffer.from(data), (phase, done, total) => {
      win?.webContents.send('read:progress', { phase, done, total });
    });
    // VFOA/VFOB records (block 9) — only when edited AND the block was read (count 1..3), never onto an unread 0xff block.
    if (vfos && vfos.length && parseVfoChannels(lastBlob).length) {
      writeVfoChannels(lastBlob, vfos);
      await writeBlock(port, VFOCH_TYPE, Buffer.from(lastBlob.subarray(VFOCH_OFF, VFOCH_OFF + VFOCH_BLOCK_LEN)), (phase, done, total) => {
        win?.webContents.send('read:progress', { phase, done, total });
      });
    }
    const j = codeplugToJson(lastBlob);
    return { ok: true, channels: j.channels, vfoChannels: j.vfoChannels };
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

ipcMain.handle('radio:writeAddrBook', async (_e, contacts: AddrBookEntry[], pwd?: string) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    if (!Array.isArray(contacts)) return { ok: false, error: 'no contacts' };
    if (contacts.length > 100000) return { ok: false, error: 'too many contacts (max 100000)' };
    await writeAddrBook(port, contacts, (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }), pwd);
    return { ok: true, written: contacts.length };
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

ipcMain.handle('radio:readAddrBook', async (_e, limit?: number, pwd?: string) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'not connected' };
    const r = await readAddrBook(port, (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }), limit ?? 0, pwd);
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

// MassiOS zone format: true = 32-ch/80-byte zone records (needs MassiOS M1.0 firmware on the radio),
// false = stock 16-ch/48-byte. Sets the hd2 module state used by every subsequent parse/encode.
ipcMain.handle('zone:setFormat', async (_e, massiOS: boolean) => { setZoneFormat(!!massiOS); return { ok: true }; });

// Flash the patched firmware over the IAP bootloader (radio must be in DFU: PTT+PF1).
ipcMain.handle('firmware:flash', async (_e, patch: { bootImage?: string; powerOnTone?: boolean; zone32?: boolean }) => {
  try {
    if (!port || !port.isOpen) return { ok: false, error: 'connect to the port first (radio in DFU)' };
    if (!firmwareBase) return { ok: false, error: 'pick a base firmware .bin first' };
    const p: any = { powerOnTone: patch.powerOnTone, zone32: patch.zone32 };
    if (patch.bootImage) p.bootImage = Buffer.from(patch.bootImage, 'base64');
    const out = patchFirmware(firmwareBase, p);
    const res = await flashFirmware(port, out, (phase, done, total) => win?.webContents.send('read:progress', { phase, done, total }));
    return res;
  } catch (e: any) { return { ok: false, error: String(e?.message ?? e) }; }
});

let firmwareBase: Buffer | null = null;
// DM-32 Power On Picture: open/save the raw 240×320 RGB565 .bin offline (image<->bin conversion is in the renderer).
ipcMain.handle('picture:openBin', async () => {
  const { dialog } = await import('electron');
  const res = await dialog.showOpenDialog(win!, { title: 'Open Power On Picture', properties: ['openFile'], filters: [{ name: 'Picture (RGB565 bin)', extensions: ['bin', 'dat'] }, { name: 'All files', extensions: ['*'] }] });
  if (res.canceled || !res.filePaths[0]) return { ok: false, error: 'canceled' };
  const fs = await import('node:fs');
  const buf = fs.readFileSync(res.filePaths[0]);
  return { ok: true, path: res.filePaths[0], bytes: buf.length, data: buf.toString('base64') };
});
ipcMain.handle('picture:saveBin', async (_e, b64: string) => {
  const { dialog } = await import('electron');
  const res = await dialog.showSaveDialog(win!, { title: 'Save Power On Picture', defaultPath: 'poweron.bin', filters: [{ name: 'Picture (RGB565 bin)', extensions: ['bin'] }] });
  if (res.canceled || !res.filePath) return { ok: false, error: 'canceled' };
  const fs = await import('node:fs');
  fs.writeFileSync(res.filePath, Buffer.from(b64, 'base64'));
  return { ok: true, path: res.filePath };
});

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

ipcMain.handle('firmware:savePatched', async (_e, patch: { bootImage?: string; powerOnTone?: boolean; zone32?: boolean }) => {
  try {
    if (!firmwareBase) return { ok: false, error: 'pick a base firmware .bin first' };
    const p: any = { powerOnTone: patch.powerOnTone, zone32: patch.zone32 };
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

// --- update check: ask GitHub for the latest release tag, compare to our own version. No user data is
//     sent (generic User-Agent only); fails silently offline. Only pops up when a NEWER version exists. ---
const REPO_SLUG = 'massieffect/ailunce-hd2-cps';
function fetchJson(url: string, depth = 0): Promise<any> {
  return new Promise((resolve, reject) => {
    if (depth > 4) return reject(new Error('too many redirects'));
    const https = require('node:https');
    https.get(url, { headers: { 'User-Agent': 'Massi-CPS-update-check', 'Accept': 'application/vnd.github+json' }, timeout: 8000 }, (res: any) => {
      const sc = res.statusCode ?? 0;
      if (sc >= 300 && sc < 400 && res.headers.location) { res.resume(); return fetchJson(res.headers.location, depth + 1).then(resolve, reject); }
      if (sc !== 200) { res.resume(); return reject(new Error('HTTP ' + sc)); }
      let data = ''; res.setEncoding('utf8'); res.on('data', (c: string) => (data += c));
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    }).on('error', reject).on('timeout', function (this: any) { this.destroy(new Error('timeout')); });
  });
}
function cmpVer(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split(/[.\-+]/).map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split(/[.\-+]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
  return 0;
}
async function checkForUpdate(): Promise<{ current: string; latest?: string; newer: boolean; url: string; error?: string }> {
  const current = app.getVersion();
  const page = `https://github.com/${REPO_SLUG}/releases/latest`;
  try {
    const rel = await fetchJson(`https://api.github.com/repos/${REPO_SLUG}/releases/latest`);
    const latest = String(rel.tag_name ?? '').trim();
    return { current, latest, newer: !!latest && cmpVer(latest, current) > 0, url: rel.html_url || page };
  } catch (e: any) {
    return { current, newer: false, url: page, error: String(e?.message ?? e) };
  }
}
// Manual "Check for updates" (Help menu) — reports up-to-date / offline too.
ipcMain.handle('app:checkUpdate', async (_e, manual?: boolean) => {
  const r = await checkForUpdate();
  if (win) {
    const { dialog, shell } = await import('electron');
    if (r.newer) {
      const b = await dialog.showMessageBox(win, { type: 'info', title: 'Update available', message: `A newer version of Massi CPS is available: ${r.latest}`, detail: `You have ${r.current}. Open the download page?`, buttons: ['Download', 'Later'], defaultId: 0, cancelId: 1 });
      if (b.response === 0) shell.openExternal(r.url);
    } else if (manual) {
      dialog.showMessageBox(win, { type: 'info', title: 'Massi CPS', message: r.error ? "Couldn't check for updates" : `You're up to date (${r.current}).`, detail: r.error ? `Check your connection and try again.\n(${r.error})` : undefined, buttons: ['OK'] });
    }
  }
  return r;
});

// Help > About Massi CPS — native dialog; version comes from app.getVersion() so it's never stale.
ipcMain.handle('app:about', async () => {
  if (!win) return { ok: false };
  const { dialog, shell } = await import('electron');
  const v = app.getVersion();
  const detail =
    'A free, open-source multi-radio codeplug programmer.\n\n' +
    'Radios: Ailunce HD2 (V3 & V1), Baofeng DM-32UV, Baofeng BF-F8HP,\n' +
    'Anytone D878UVII+, Radioddity GD-AT10G, Retevis RT97S.\n\n' +
    'Includes MassiOS — optional open custom firmware for the Ailunce HD2\n' +
    '(32 channels per zone, multi-zone display).\n\n' +
    `github.com/${REPO_SLUG}\n` +
    'MIT License · No warranty — always keep a backup codeplug.\n\n' +
    'Not affiliated with or endorsed by Ailunce, Retevis, Anytone, Baofeng,\n' +
    'or Radioddity. All product names and trademarks are the property of\n' +
    'their respective owners.';
  const b = await dialog.showMessageBox(win, { type: 'info', title: 'About Massi CPS', message: `Massi CPS ${v}`, detail, buttons: ['OK', 'Project page (GitHub)'], defaultId: 0, cancelId: 0 });
  if (b.response === 1) shell.openExternal(`https://github.com/${REPO_SLUG}`);
  return { ok: true };
});

app.whenReady().then(() => {
  createWindow();
  // ~4s after launch, quietly check; only interrupts the user if a newer release exists.
  setTimeout(() => { checkForUpdate().then(async (r) => {
    if (r.newer && win) {
      const { dialog, shell } = await import('electron');
      const b = await dialog.showMessageBox(win, { type: 'info', title: 'Update available', message: `A newer version of Massi CPS is available: ${r.latest}`, detail: `You have ${r.current}. Open the download page?`, buttons: ['Download', 'Later'], defaultId: 0, cancelId: 1 });
      if (b.response === 0) shell.openExternal(r.url);
    }
  }).catch(() => {}); }, 4000);
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
