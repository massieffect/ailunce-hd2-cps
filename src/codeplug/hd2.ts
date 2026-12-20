// Parse an HD2 codeplug image (the 1,065,300-byte assembled blob) into structured data.
// Channel field layout recovered clean-room from the Retevis CPS (HD2_Channel, 64-byte record).

export const BLOB_SIZE = 1065300;

// block offsets in the assembled blob
export const OFF = {
  radioInfo: 14,
  radioVer: 82,
  settingData: 92,
  zoneData: 240,
  chData: 3442,
  radioIdList: 205346,
  scanData: 201644,
  vfoScan: 205262,
  dmrBasic: 205330,
  favoriteContact: 206116,
  rxGroupList: 556118,
  encryptInfo: 625620,
  quickText: 1058795,
  alarmData: 634590,
  dtmfData: 635648,
  dtmfSetting: 635658,
  fmData: 634848,
  oneTouch: 636780,
} as const;

// Every list block is [u16 count][maxCount × u16 index][maxCount × record].
const listBase = (off: number, maxCount: number) => off + 2 + maxCount * 2;
/** Rebuild a list block's count + identity index + records from raw-baseline entries. */
function writeListBlock(blob: Buffer, off: number, maxCount: number, rec: number, entries: { raw?: string }[], overlay: (o: number, e: any) => void, itemStart?: number): void {
  const n = Math.min(entries.length, maxCount);
  const base = itemStart !== undefined ? off + itemStart : listBase(off, maxCount);
  blob.writeUInt16LE(n, off);
  // Only (re)write the used index entries + used records. Unused slots keep their original bytes
  // (each block uses its own fill convention) so an unchanged block round-trips byte-identical.
  for (let i = 0; i < n; i++) blob.writeUInt16LE(i, off + 2 + i * 2);
  for (let i = 0; i < n; i++) {
    const o = base + i * rec;
    const e = entries[i];
    const raw = e.raw ? Buffer.from(e.raw, 'base64') : Buffer.alloc(rec, 0xff);
    Buffer.from(raw.subarray(0, rec)).copy(blob, o);
    overlay(o, e);
  }
}

// channel block: [u16 count][3000 × u16 index][3000 × 64-byte record]
const CH_COUNT_OFF = OFF.chData;           // 3442
const CH_REC0 = OFF.chData + 2 + 3000 * 2; // 9444
const CH_REC = 64;
const CH_MAX = 3000;
export const CHDATA_TYPE = 8;
export const CHDATA_FULL_LEN = 2 + 3000 * 2 + 3000 * CH_REC; // 198002 — always write the whole block

const asciiTrim = (b: Uint8Array) =>
  Buffer.from(b).toString('latin1').replace(/[\x00\xff].*$/s, '').replace(/\u0000+/g, '').trim();

// ---- enum tables (match the Retevis CPS) ----
export const MODE: Record<number, string> = { 0: 'Analog', 1: 'Digital' };
// OEM RetevisCps value tables (decompiled ChannelItems): BandWidth byte15 b0-1 = 1 12.5KHz / 3 25KHz; ChPower b2-3 = ExtraLow/Low/Middle/High.
export const BW: Record<number, string> = { 1: '12.5KHz', 3: '25KHz' };
export const POWER: Record<number, string> = { 0: 'Extra Low', 1: 'Low', 2: 'Middle', 3: 'High' };
export const ADMIT: Record<number, string> = { 0: 'Always', 1: 'Color Code Match', 2: 'Channel Free', 3: 'Receive Only' };
export const SLOT: Record<number, string> = { 0: 'Slot 1', 1: 'Slot 2' };
export const ENCTYPE: Record<number, string> = { 0: 'None', 1: 'Basic', 2: 'Enhanced', 3: 'AES128', 4: 'AES256' };
export const STEP: Record<number, string> = { 0: '2.5', 1: '5', 2: '6.25', 3: '10', 4: '12.5', 5: '20', 6: '25', 7: '50' };

// Standard CTCSS tones (Hz) and DCS codes (octal) — the CPS tone dropdown.
export const CTCSS_HZ = [
  67.0, 69.3, 71.9, 74.4, 77.0, 79.7, 82.5, 85.4, 88.5, 91.5, 94.8, 97.4, 100.0, 103.5,
  107.2, 110.9, 114.8, 118.8, 123.0, 127.3, 131.8, 136.5, 141.3, 146.2, 151.4, 156.7,
  159.8, 162.2, 165.5, 167.9, 171.3, 173.8, 177.3, 179.9, 183.5, 186.2, 189.9, 192.8,
  196.6, 199.5, 203.5, 206.5, 210.7, 218.1, 225.7, 229.1, 233.6, 241.8, 250.3, 254.1,
];
export const DCS_CODES = [
  23, 25, 26, 31, 32, 36, 43, 47, 51, 53, 54, 65, 71, 72, 73, 74, 114, 115, 116, 122, 125,
  131, 132, 134, 143, 145, 152, 155, 156, 162, 165, 172, 174, 205, 212, 223, 225, 226, 243,
  244, 245, 246, 251, 252, 255, 261, 263, 265, 266, 271, 274, 306, 311, 315, 325, 331, 332,
  343, 346, 351, 356, 364, 365, 371, 411, 412, 413, 423, 431, 432, 445, 446, 452, 454, 455,
  462, 464, 465, 466, 503, 506, 516, 523, 526, 532, 546, 565, 606, 612, 624, 627, 631, 632,
  654, 662, 664, 703, 712, 723, 731, 732, 734, 743, 754,
];

// Tone is encoded in a 16-bit field: bits0-11 = value, bits12-13 reserved, bits14-15 = type.
// type 0=off, 1=CTCSS (value = Hz×10), 2=DCS-N, 3=DCS-I (value = octal code as decimal).
export type Tone =
  | { type: 'off' }
  | { type: 'ctcss'; hz: number; custom?: boolean }  // custom: Anytone non-standard CTCSS (byte index 51, freq stored separately)
  | { type: 'dcsN'; code: number }  // code is the octal DCS code, e.g. 23 means D023
  | { type: 'dcsI'; code: number };

export function decodeTone(v: number): Tone {
  const vt = (v >> 14) & 0x3;
  const num = v & 0xfff;
  if (vt === 0) return { type: 'off' };
  if (vt === 1) return { type: 'ctcss', hz: num / 10 };
  const code = parseInt(num.toString(8), 10); // stored as octal-in-decimal -> back to octal digits
  return vt === 2 ? { type: 'dcsN', code } : { type: 'dcsI', code };
}
export function encodeTone(existing: number, t: Tone): number {
  // 'off' only clears the type bits (14-15); the CPS keeps the last value + reserved bits 0-13.
  if (t.type === 'off') return existing & 0x3fff;
  let vt = 1, num = 0;
  if (t.type === 'ctcss') { vt = 1; num = Math.round(t.hz * 10); }
  else if (t.type === 'dcsN') { vt = 2; num = parseInt(String(t.code), 8); }
  else if (t.type === 'dcsI') { vt = 3; num = parseInt(String(t.code), 8); }
  return (existing & 0x3000) | ((vt & 0x3) << 14) | (num & 0xfff);
}
/** short label like "100.0" / "D023N" / "Off" */
export function toneLabel(t: Tone): string {
  if (t.type === 'off') return 'Off';
  if (t.type === 'ctcss') return t.hz.toFixed(1);
  return 'D' + String(t.code).padStart(3, '0') + (t.type === 'dcsN' ? 'N' : 'I');
}

// ---- bit helpers (read-modify-write so untouched fields in shared bytes are preserved) ----
const gb = (b: Uint8Array, o: number, start: number, len: number) => (b[o] >> start) & ((1 << len) - 1);
const c19none = (raw: number) => { const v = raw & 0x7ffff; return v === 0x7ffff ? -1 : v; }; // -1 = none (so contact index 0 stays distinct)
const sb = (b: Buffer, o: number, start: number, len: number, v: number) => {
  const mask = ((1 << len) - 1) << start;
  b[o] = (b[o] & ~mask) & 0xff | ((v << start) & mask);
};

export interface Channel {
  num: number;
  name: string;
  rxMHz: number;
  txMHz: number;
  modeCode: number;      // 0 analog, 1 digital
  mode: string;
  bwCode: number;        // byte15 bits0-1
  bandwidth: string;
  pwCode: number;        // OEM level 0 Extra Low/1 Low/2 Middle/3 High = byte30 b0 ? 0 : byte15 b2-3 + 1
  power: string;
  // shared
  admit: number;         // byte29 bits6-7
  tot: number;           // byte29 bits0-5 (raw)
  scanList: number;      // byte32 bits0-6 (127 = none)
  autoScan: boolean;     // byte32 bit7
  freqStep: number;      // byte31 bits4-7
  vox: boolean;          // byte30 bit7
  voxLevel: number;      // byte31 bits0-3
  talkaround: number;    // byte30 bits3-4
  // analog
  rxTone: Tone;          // u16 @24
  txTone: Tone;          // u16 @27
  squelch: number;       // byte26
  scramble: boolean;     // byte30 bit5
  companding: boolean;   // byte30 bit6
  // digital
  colorCode: number;     // byte37 bits0-3
  slot: number;          // byte37 bit4 (0=TS1,1=TS2)
  rxGroup: number;       // byte38
  txContact: number;     // 19-bit @39 bits0-18
  txContactType: number; // @39 bit19
  txContactValid: boolean; // true = channel HAS a TX contact. Stored INVERTED: @39 bit20 = 1 means NONE (OEM HD2ReadUtil:
                           // TxContactType = IsValidTxContact ? 255 : type; HD2WriteUtil: IsValidTxContact = type == 255)
  dmrMode: number;       // byte37 bits5-7
  radioId: number;       // byte42
  rxAllColorCode: boolean; // byte47 bit2
  rxAllPrivateCall: boolean; // byte47 bit3
  // encryption
  encrypt: boolean;      // byte43 bit4
  encryptType: number;   // byte43 bits0-3
  encryptKey: number;    // u16 @44
  // gps
  gpsEnable: boolean;    // byte30 bit2
  txGps: boolean;        // byte47 bit6
  rxGps: boolean;        // byte47 bit5
  gpsInterval: number;   // byte55 (GPS TX interval)
  dtmfCallId: string;    // bytes35-36 (analog DTMF call ID)
  gpsContact: number;    // bytes52-54 (GPS report contact id, 19-bit)
  stunContact: number;   // bytes56-58 (stun-RX contact id)
  wakeContact: number;   // bytes59-61 (wake-up contact id)
  // advanced
  loneWorker: boolean;   // byte14 bit3
  powerFixed: boolean;   // byte15 bit7 (power locked)
  tailElim: number;      // byte15 bits4-5
  dtmfEnable: boolean;   // byte30 bit1
  halfPower: boolean;    // byte30 bit0
  emergencySystem: number; // byte33
  pttIdType: number;     // byte34 bits4-5
  dtmfSystem: number;    // byte34 bits0-3
  mixedMode: boolean;    // byte47 bit4
  shiftDir: number;      // byte47 bits0-1
  shiftFreq: number;     // bytes48-51 (repeater offset, MHz)
  raw: string;           // base64 of the original 64-byte record (baseline for add/dup/reorder)
}

export type ChannelEdit = Partial<Channel> & { num: number };

function recOff(num: number) { return CH_REC0 + (num - 1) * CH_REC; }

// OEM list serialisation (ByteFieldHelper.ToValidByteArrayFromList / ToListFromByteArray, HD2_Channel ByteModel
// (0,198002,0,2,6002,64,3000)): u16 count = number of PROGRAMMED channels, index[k] (u16 @2+2k) = that channel's ChNum
// (0-based slot), and the record lives at ItemStart + ChNum×64 — so a codeplug can have HOLES (the OEM's Delete blanks a
// slot in place). Channel.num = ChNum + 1.
function chIndexNums(blob: Buffer): number[] {
  const count = Math.min(blob.readUInt16LE(CH_COUNT_OFF), CH_MAX);
  const out: number[] = [];
  for (let k = 0; k < count; k++) { const v = blob.readUInt16LE(CH_COUNT_OFF + 2 + k * 2); out.push(v < CH_MAX ? v : k); }
  return out;
}

export function parseChannels(blob: Buffer): Channel[] {
  const out: Channel[] = [];
  for (const slot of chIndexNums(blob)) {
    const base = CH_REC0 + slot * CH_REC;
    const r = blob.subarray(base, base + CH_REC);
    const name = asciiTrim(r.subarray(0, 14));
    const rx = r.readUInt32LE(16);
    if (!name && rx === 0xffffffff) continue; // empty slot
    out.push(parseChannelRecord(r, slot + 1));
  }
  return out;
}

// VFOA / VFOB channel records (block type 9 @201444; HD2_Channel ByteModel (0,200,0,2,8,64,3,1)): u16 count, 3×u16 index,
// records from +8. The OEM shows them as the first two rows of the Channel List ("VFOA", "VFOB"). Empty array when the
// block wasn't read (blob fill 0xff → count 0xffff).
export const VFOCH_OFF = 201444;
export const VFOCH_TYPE = 9;
export const VFOCH_BLOCK_LEN = 200;
export function parseVfoChannels(blob: Buffer): Channel[] {
  const count = blob.readUInt16LE(VFOCH_OFF);
  if (count < 1 || count > 3) return [];
  const out: Channel[] = [];
  for (let k = 0; k < Math.min(count, 2); k++) {
    const base = VFOCH_OFF + 8 + k * CH_REC;
    out.push(parseChannelRecord(blob.subarray(base, base + CH_REC), 3001 + k));
  }
  return out;
}
export function writeVfoChannels(blob: Buffer, vfos: ChannelEdit[]): void {
  vfos.slice(0, 2).forEach((c, k) => {
    const o = VFOCH_OFF + 8 + k * CH_REC;
    if (c.raw) Buffer.from(c.raw, 'base64').subarray(0, CH_REC).copy(blob, o);
    applyChannelAt(blob, o, c);
  });
}

function parseChannelRecord(r: Buffer, num: number): Channel {
    const name = asciiTrim(r.subarray(0, 14));
    const rx = r.readUInt32LE(16);
    const tx = r.readUInt32LE(20);
    const modeCode = gb(r, 14, 4, 4);
    const bwCode = gb(r, 15, 0, 2);
    // OEM ChannelPower (HD2ReadUtil): OneHalfPower (byte30 b0) ? 0 Extra Low : ChPower (byte15 b2-3) + 1.
    // Stored ChPower 0/1/2 = Low/Middle/High; Extra Low is ONLY the 0.5W bit. pwCode = the OEM's displayed level.
    const pwCode = gb(r, 30, 0, 1) ? 0 : gb(r, 15, 2, 2) + 1;
    // OEM HD2_Channel ByteField(39|52|56|59, 3, …, false) = BIG-endian 24-bit (b0<<16|b1<<8|b2) — proven vs the OEM parser 2026-12-20.
    const be24 = (i: number) => (r[i] << 16) | (r[i + 1] << 8) | r[i + 2];
    const tc = be24(39);
    return {
      num, name,
      rxMHz: rx === 0xffffffff ? 0 : rx / 1e6,
      txMHz: tx === 0xffffffff ? 0 : tx / 1e6,
      modeCode, mode: MODE[modeCode] ?? `mode${modeCode}`,
      bwCode, bandwidth: BW[bwCode] ?? `bw${bwCode}`,
      pwCode, power: POWER[pwCode] ?? `pw${pwCode}`,
      admit: gb(r, 29, 6, 2), tot: gb(r, 29, 0, 6),
      scanList: gb(r, 32, 0, 7), autoScan: !!gb(r, 32, 7, 1),
      freqStep: gb(r, 31, 4, 4), vox: !!gb(r, 30, 7, 1), voxLevel: gb(r, 31, 0, 4),
      talkaround: gb(r, 30, 3, 2),
      // OEM HD2_Channel ByteField(24|27, 2, …, false) = BIG-endian u16 (proven vs the running OEM 2026-12-20: 54 30 = 107.2).
      rxTone: decodeTone(r.readUInt16BE(24)), txTone: decodeTone(r.readUInt16BE(27)),
      squelch: r[26], scramble: !!gb(r, 30, 5, 1), companding: !!gb(r, 30, 6, 1),
      colorCode: gb(r, 37, 0, 4), slot: gb(r, 37, 4, 1), rxGroup: r[38],
      txContact: tc & 0x7ffff, txContactType: (tc >> 19) & 1, txContactValid: !((tc >> 20) & 1), dmrMode: gb(r, 37, 5, 3),
      radioId: r[42], rxAllColorCode: !!gb(r, 47, 2, 1), rxAllPrivateCall: !!gb(r, 47, 3, 1),
      encrypt: !!gb(r, 43, 4, 1), encryptType: gb(r, 43, 0, 4), encryptKey: r.readUInt16LE(44),
      gpsEnable: !!gb(r, 30, 2, 1), txGps: !!gb(r, 47, 6, 1), rxGps: !!gb(r, 47, 5, 1),
      loneWorker: !!gb(r, 14, 3, 1), powerFixed: !!gb(r, 15, 7, 1), tailElim: gb(r, 15, 4, 2), dtmfEnable: !!gb(r, 30, 1, 1), halfPower: !!gb(r, 30, 0, 1),
      emergencySystem: r[33], pttIdType: gb(r, 34, 4, 2), dtmfSystem: gb(r, 34, 0, 4), mixedMode: !!gb(r, 47, 4, 1), shiftDir: gb(r, 47, 0, 2),
      shiftFreq: r.readUInt32LE(48) === 0xffffffff ? 0 : r.readUInt32LE(48) / 1e6,
      gpsInterval: r[55],
      dtmfCallId: asciiTrim(r.subarray(35, 37)),
      // 0x7ffff = "no contact" sentinel → show as 0/None (apply maps 0 back to 0x7ffff)
      gpsContact: c19none(be24(52)),
      stunContact: c19none(be24(56)),
      wakeContact: c19none(be24(59)),
      raw: Buffer.from(r).toString('base64'),
    };
}

/** Apply a channel edit in-place (bit-safe: only the named fields' bits change). */
export function applyChannel(blob: Buffer, e: ChannelEdit): void { applyChannelAt(blob, recOff(e.num), e); }
function applyChannelAt(blob: Buffer, o: number, e: Partial<Channel>): void {
  const set = (b: boolean | undefined, byte: number, start: number, len: number, v: number) => { if (b) sb(blob, byte, start, len, v); };
  if (e.name !== undefined) { const nb = Buffer.alloc(14, 0); Buffer.from(e.name.slice(0, 14), 'latin1').copy(nb); nb.copy(blob, o); }
  if (e.rxMHz !== undefined) blob.writeUInt32LE(Math.round(e.rxMHz * 1e6), o + 16);
  if (e.txMHz !== undefined) blob.writeUInt32LE(Math.round(e.txMHz * 1e6), o + 20);
  if (e.modeCode !== undefined) sb(blob, o + 14, 4, 4, e.modeCode);
  if (e.bwCode !== undefined) sb(blob, o + 15, 0, 2, e.bwCode);
  if (e.admit !== undefined) sb(blob, o + 29, 6, 2, e.admit);
  if (e.tot !== undefined) sb(blob, o + 29, 0, 6, e.tot);
  if (e.scanList !== undefined) sb(blob, o + 32, 0, 7, e.scanList);
  if (e.autoScan !== undefined) sb(blob, o + 32, 7, 1, e.autoScan ? 1 : 0);
  if (e.freqStep !== undefined) sb(blob, o + 31, 4, 4, e.freqStep);
  if (e.vox !== undefined) sb(blob, o + 30, 7, 1, e.vox ? 1 : 0);
  if (e.voxLevel !== undefined) sb(blob, o + 31, 0, 4, e.voxLevel);
  if (e.talkaround !== undefined) sb(blob, o + 30, 3, 2, e.talkaround);
  if (e.rxTone !== undefined) blob.writeUInt16BE(encodeTone(blob.readUInt16BE(o + 24), e.rxTone), o + 24);
  if (e.txTone !== undefined) blob.writeUInt16BE(encodeTone(blob.readUInt16BE(o + 27), e.txTone), o + 27);
  if (e.squelch !== undefined) blob[o + 26] = e.squelch & 0xff;
  if (e.scramble !== undefined) sb(blob, o + 30, 5, 1, e.scramble ? 1 : 0);
  if (e.companding !== undefined) sb(blob, o + 30, 6, 1, e.companding ? 1 : 0);
  if (e.colorCode !== undefined) sb(blob, o + 37, 0, 4, e.colorCode);
  if (e.slot !== undefined) sb(blob, o + 37, 4, 1, e.slot);
  if (e.rxGroup !== undefined) blob[o + 38] = e.rxGroup & 0xff;
  if (e.dmrMode !== undefined) sb(blob, o + 37, 5, 3, e.dmrMode);
  if (e.radioId !== undefined) blob[o + 42] = e.radioId & 0xff;
  if (e.txContact !== undefined || e.txContactType !== undefined || e.txContactValid !== undefined) {
    let tc = (blob[o + 39] << 16) | (blob[o + 40] << 8) | blob[o + 41];   // big-endian (OEM)
    if (e.txContact !== undefined) tc = (tc & ~0x7ffff) | (e.txContact & 0x7ffff);
    if (e.txContactType !== undefined) tc = (tc & ~(1 << 19)) | ((e.txContactType & 1) << 19);
    if (e.txContactValid !== undefined) tc = (tc & ~(1 << 20)) | ((e.txContactValid ? 0 : 1) << 20);   // bit set = None (OEM)
    blob[o + 39] = (tc >> 16) & 0xff; blob[o + 40] = (tc >> 8) & 0xff; blob[o + 41] = tc & 0xff;
  }
  if (e.rxAllColorCode !== undefined) sb(blob, o + 47, 2, 1, e.rxAllColorCode ? 1 : 0);
  if (e.rxAllPrivateCall !== undefined) sb(blob, o + 47, 3, 1, e.rxAllPrivateCall ? 1 : 0);
  if (e.encrypt !== undefined) sb(blob, o + 43, 4, 1, e.encrypt ? 1 : 0);
  if (e.encryptType !== undefined) sb(blob, o + 43, 0, 4, e.encryptType);
  if (e.encryptKey !== undefined) blob.writeUInt16LE(e.encryptKey & 0xffff, o + 44);
  if (e.gpsEnable !== undefined) sb(blob, o + 30, 2, 1, e.gpsEnable ? 1 : 0);
  if (e.txGps !== undefined) sb(blob, o + 47, 6, 1, e.txGps ? 1 : 0);
  if (e.rxGps !== undefined) sb(blob, o + 47, 5, 1, e.rxGps ? 1 : 0);
  if (e.loneWorker !== undefined) sb(blob, o + 14, 3, 1, e.loneWorker ? 1 : 0);
  if (e.tailElim !== undefined) sb(blob, o + 15, 4, 2, e.tailElim);
  if (e.dtmfEnable !== undefined) sb(blob, o + 30, 1, 1, e.dtmfEnable ? 1 : 0);
  if (e.halfPower !== undefined) sb(blob, o + 30, 0, 1, e.halfPower ? 1 : 0);
  // OEM HD2WriteUtil: ChPower = level==0 ? (kept) : level-1; OneHalfPower = level==0. Applied after halfPower so the level wins.
  if (e.pwCode !== undefined) {
    if (e.pwCode === 0) sb(blob, o + 30, 0, 1, 1);
    else { sb(blob, o + 15, 2, 2, Math.min(3, e.pwCode - 1)); sb(blob, o + 30, 0, 1, 0); }
  }
  if (e.emergencySystem !== undefined) blob[o + 33] = e.emergencySystem & 0xff;
  if (e.pttIdType !== undefined) sb(blob, o + 34, 4, 2, e.pttIdType);
  if (e.dtmfSystem !== undefined) sb(blob, o + 34, 0, 4, e.dtmfSystem);
  if (e.mixedMode !== undefined) sb(blob, o + 47, 4, 1, e.mixedMode ? 1 : 0);
  if (e.shiftDir !== undefined) sb(blob, o + 47, 0, 2, e.shiftDir);
  if (e.shiftFreq !== undefined) blob.writeUInt32LE(Math.round(e.shiftFreq * 1e6) >>> 0, o + 48);
  if (e.powerFixed !== undefined) sb(blob, o + 15, 7, 1, e.powerFixed ? 1 : 0);
  if (e.gpsInterval !== undefined) blob[o + 55] = e.gpsInterval & 0xff;
  if (e.dtmfCallId !== undefined) { const nb = Buffer.alloc(2, 0); Buffer.from(e.dtmfCallId.slice(0, 2), 'latin1').copy(nb); nb.copy(blob, o + 35); }
  const setC19 = (off: number, v: number) => { const id = v < 0 ? 0x7ffff : (v & 0x7ffff); const c = (blob[off] << 16) | (blob[off + 1] << 8) | blob[off + 2]; const nc = (c & ~0x7ffff) | id; blob[off] = (nc >> 16) & 0xff; blob[off + 1] = (nc >> 8) & 0xff; blob[off + 2] = nc & 0xff; };   // big-endian (OEM)
  if (e.gpsContact !== undefined) setC19(o + 52, e.gpsContact);
  if (e.stunContact !== undefined) setC19(o + 56, e.stunContact);
  if (e.wakeContact !== undefined) setC19(o + 59, e.wakeContact);
  void set;
}

/**
 * Rebuild the whole channel block from an (possibly reordered / resized) channel array.
 * Each channel's `raw` base64 is the byte baseline; its field values are then applied on top.
 * Handles add / duplicate / delete / reorder safely: count + identity index are rewritten,
 * records are packed in order, and unused slots are set to 0xff.
 */
export function writeChannelData(blob: Buffer, channels: ChannelEdit[]): void {
  // Slot-addressed like the OEM: each channel goes to slot num-1 (holes stay 0xff); index[] lists the programmed slots in
  // ascending order. If the nums aren't a valid unique 1..3000 set (legacy callers), pack densely as before.
  const list = channels.slice(0, CH_MAX);
  const nums = list.map((c) => c.num);
  const valid = nums.every((n) => Number.isInteger(n) && n >= 1 && n <= CH_MAX) && new Set(nums).size === nums.length;
  const placed = list.map((c, i) => ({ c, slot: valid ? c.num - 1 : i })).sort((a, b) => a.slot - b.slot);
  blob.writeUInt16LE(placed.length, CH_COUNT_OFF);
  for (let i = 0; i < CH_MAX; i++) blob.writeUInt16LE(i < placed.length ? placed[i].slot : 0xffff, OFF.chData + 2 + i * 2);
  for (let i = 0; i < CH_MAX; i++) blob.fill(0xff, CH_REC0 + i * CH_REC, CH_REC0 + (i + 1) * CH_REC);
  for (const { c, slot } of placed) {
    const o = CH_REC0 + slot * CH_REC;
    const raw = c.raw ? Buffer.from(c.raw, 'base64') : Buffer.alloc(CH_REC, 0);
    Buffer.from(raw.subarray(0, CH_REC)).copy(blob, o);
    applyChannel(blob, { ...c, num: slot + 1 });
  }
}

export function radioModel(blob: Buffer): string {
  return asciiTrim(blob.subarray(OFF.radioInfo, OFF.radioInfo + 60));
}

export interface RadioVersions { model: string; serial: string; firmware: string; hardware: string; }
export function radioVersions(blob: Buffer): RadioVersions {
  const v = blob.subarray(OFF.radioVer, OFF.radioVer + 10); // e.g. 01 01 03 01 09 08 …
  const info = asciiTrim(blob.subarray(OFF.radioInfo, OFF.radioInfo + 68));
  const pcb = info.match(/PCB-(\w+)/);
  return {
    model: 'Ailunce HD2',
    serial: pcb ? pcb[1].slice(-18) : info,
    firmware: `V${v[2]}.${v[3]}.${v[4]}`,   // V3.1.9
    hardware: `V${v[0]}.${v[1] - 1 < 0 ? 0 : v[1] - 1}`,
  };
}

export const SCAN_MODES = ['Carrier', 'Time', 'Search'];
export interface Settings {
  txRange: { vhf: [number, number]; uhf: [number, number] };
  rxRange: { vhf: [number, number]; uhf: [number, number] };
  squelch: number; batterySave: number;
  rogerBeep: boolean; keyBeep: boolean; voicePrompts: boolean; dmrTxBeep: boolean; fmTxBeep: boolean;
  nightMode: boolean; lowBatteryReminder: boolean; displayBatteryLevel: boolean;
  // audio & mic
  micGain: number; agc: boolean; smartVolume: boolean; voxThreshold: number; voxDelay: number;
  // display
  backlightTime: number; brightness: number; screenLight: boolean; zoneNameDisplay: boolean; timeFormat12: boolean;
  scanListEnable: number; // byte93 — OEM Scan Channel List "Enable Scan List" (index of the scan list)
  region: number;        // byte90 — OEM FreqSet IARU region (2 = Region 1, 1 = Region 2, 0 = Region 3, 255 = none)
  // power
  batteryDelay: number; autoShutdown: number; batteryReport: boolean;
  // keys & radio
  keyPressTime: number; autoKeyLock: boolean; menuTimer: number; scanMode: number; bluetooth: boolean; tailElim: boolean; tailElimValue: number;
  topKeyShort: number; topKeyLong: number; side1Short: number; side1Long: number; side2Short: number; side2Long: number;
  // advanced (only fields the HD2 CPS settings page actually exposes)
  dateFormat: number; keyboardLock: number;
  doublePtt: boolean; missCallMenu: boolean; stunTx: boolean; stunWakeUp: boolean;
  timeZone: number; txAliasFormat: number; loneWorkerReminder: number; loneWorkerResponse: number;
  rxAliasDisp: boolean; txWithAlias: boolean; isButtonLock: boolean;
  pwdRead: string; pwdWrite: string; pwdPowerOn: string; machineId: string; machineName: string;
  // dual-band VFO (Band A / Band B)
  bandSel: number;
  aType: number; aZone: number; aCh: number; aPwrOn: number; aDisp: number;
  bType: number; bZone: number; bCh: number; bPwrOn: number; bDisp: number;
}

export function parseSettings(blob: Buffer): Settings {
  const S = OFF.settingData;
  const f = (o: number) => blob.readUInt32LE(S + o) / 1e6;
  const b = (o: number) => blob[S + o];
  const bit = (o: number, n: number) => !!(blob[S + o] & (1 << n));
  const b34 = b(34), b35 = b(35);
  return {
    rxRange: { vhf: [f(97), f(101)], uhf: [f(113), f(117)] },
    txRange: { vhf: [f(105), f(109)], uhf: [f(121), f(125)] },
    squelch: b(24) & 0x0f, batterySave: b(25) & 0x0f,
    rogerBeep: !!(b35 & 0x04), keyBeep: !!(b35 & 0x40), voicePrompts: !!(b35 & 0x80),
    dmrTxBeep: !!(b34 & 0x80), fmTxBeep: !!(b35 & 0x20), nightMode: !!(b35 & 0x01),
    lowBatteryReminder: !!(b34 & 0x04), displayBatteryLevel: !!(b34 & 0x10),
    micGain: b(67), agc: bit(34, 6), smartVolume: bit(73, 7), voxThreshold: (b(72) >> 4) & 0x0f, voxDelay: b(72) & 0x0f,
    region: b(90), scanListEnable: b(93),
    backlightTime: b(85), brightness: b(94), screenLight: bit(35, 3), zoneNameDisplay: bit(96, 2), timeFormat12: bit(95, 7),
    batteryDelay: (b(25) >> 4) & 0x0f, autoShutdown: b(70), batteryReport: bit(34, 3),
    keyPressTime: b(32), autoKeyLock: bit(33, 1), menuTimer: b(71), scanMode: (b(95) >> 5) & 0x03, bluetooth: bit(96, 1), tailElim: bit(91, 0), tailElimValue: (b(91) >> 1) & 0x3f,
    topKeyShort: b(26), topKeyLong: b(27), side1Short: b(28), side1Long: b(29), side2Short: b(30), side2Long: b(31),
    dateFormat: b(129) & 0x03, keyboardLock: (b(33) >> 5) & 0x07,
    doublePtt: bit(95, 4), missCallMenu: bit(96, 3), stunTx: bit(96, 4), stunWakeUp: bit(96, 5),
    timeZone: b(135), txAliasFormat: (b(136) >> 1) & 0x03, loneWorkerReminder: b(131), loneWorkerResponse: b(132),
    rxAliasDisp: bit(136, 3), txWithAlias: bit(136, 0), isButtonLock: bit(33, 0),
    // BandSelection (FunUISetting @b73): mode = bits4-5, main-band = bit2. 0=A, 1=B, 2=A&B (A main), 3=B&A (B main)
    bandSel: (() => { const n = (b(73) >> 4) & 3, bi = (b(73) >> 2) & 1; return (n !== 1 || bi !== 0) ? ((n === 3 && bi === 0) ? 2 : ((n === 2 && bi === 1) ? 1 : 3)) : 0; })(),
    aType: bit(88, 0) ? 1 : 0, aZone: blob.readUInt16LE(S + 36) & 0x0fff, aCh: blob.readUInt16LE(S + 38),
    aPwrOn: (blob.readUInt16LE(S + 36) >> 12) & 1, aDisp: b(130) & 0x0f,
    bType: bit(88, 1) ? 1 : 0, bZone: blob.readUInt16LE(S + 74) & 0x0fff, bCh: blob.readUInt16LE(S + 76),
    bPwrOn: (blob.readUInt16LE(S + 74) >> 12) & 1, bDisp: (b(130) >> 4) & 0x0f,
    pwdRead: asciiTrim(blob.subarray(S, S + 8)), pwdWrite: asciiTrim(blob.subarray(S + 8, S + 16)),
    pwdPowerOn: asciiTrim(blob.subarray(S + 16, S + 24)),
    machineId: asciiTrim(blob.subarray(S + 41, S + 51)), machineName: asciiTrim(blob.subarray(S + 51, S + 67)),
  };
}

// ---- Radio ID list (block 30 @205346): 32 × 22-byte records: alias@0(16), id@16(u32) ----
export const RADIOID_TYPE = 30;
const RID_MAX = 32, RID_REC = 22;
export const RADIOID_BLOCK_LEN = 2 + RID_MAX * 2 + RID_MAX * RID_REC; // 770
export interface RadioIdEntry { num: number; alias: string; id: number; raw: string; }
export type RadioIdEdit = Partial<RadioIdEntry> & { alias: string; id: number; raw?: string };

export function parseRadioIds(blob: Buffer): RadioIdEntry[] {
  const count = blob.readUInt16LE(OFF.radioIdList);
  const base = listBase(OFF.radioIdList, RID_MAX);
  const out: RadioIdEntry[] = [];
  for (let i = 0; i < Math.min(count, RID_MAX); i++) {
    const r = base + i * RID_REC;
    out.push({ num: i + 1, alias: asciiTrim(blob.subarray(r, r + 16)), id: blob.readUInt32LE(r + 16), raw: Buffer.from(blob.subarray(r, r + RID_REC)).toString('base64') });
  }
  return out;
}
export function writeRadioIdData(blob: Buffer, ids: RadioIdEdit[]): void {
  writeListBlock(blob, OFF.radioIdList, RID_MAX, RID_REC, ids, (o, e: RadioIdEdit) => {
    const nb = Buffer.alloc(16, 0); Buffer.from((e.alias || '').slice(0, 16), 'latin1').copy(nb); nb.copy(blob, o);
    blob.writeUInt32LE((e.id >>> 0) || 0, o + 16);
  });
}

// ---- Quick Text (HD2_QuickText, block 36 @1058795): 50 × 128-byte ASCII messages. ----
export const QUICKTEXT_TYPE = 36;
const QT_MAX = 50, QT_REC = 128;
export const QUICKTEXT_BLOCK_LEN = 2 + QT_MAX * 2 + QT_MAX * QT_REC; // 6502
export interface QuickText { num: number; text: string; raw: string }
export type QuickTextEdit = Partial<QuickText> & { text: string; raw?: string };

export function parseQuickText(blob: Buffer): QuickText[] {
  const count = blob.readUInt16LE(OFF.quickText);
  if (count > QT_MAX) return [];
  const base = listBase(OFF.quickText, QT_MAX);
  const out: QuickText[] = [];
  for (let i = 0; i < count; i++) {
    const r = base + i * QT_REC;
    out.push({ num: i + 1, text: asciiTrim(blob.subarray(r, r + QT_REC)), raw: Buffer.from(blob.subarray(r, r + QT_REC)).toString('base64') });
  }
  return out;
}
export function writeQuickTextData(blob: Buffer, items: QuickTextEdit[]): void {
  writeListBlock(blob, OFF.quickText, QT_MAX, QT_REC, items, (o, t: QuickTextEdit) => {
    const nb = Buffer.alloc(QT_REC, 0); Buffer.from((t.text || '').slice(0, QT_REC), 'latin1').copy(nb); nb.copy(blob, o);
  });
}

// ---- DTMF systems (HD2_DTMFInfo, block 15 @635648) = OEM ByteModel(0, 842, count@0, 2, itemStart 82, itemLen 190, max 4):
// [u16 count][4 × u16 index][72-byte DTMF Setting @+10][4 × 190-byte record @+82]. (The old 208-byte records @+10
// overlapped DTMF Setting — a list edit would have overwritten it. Fixed vs the OEM parser 2026-12-20.) ----
export const DTMF_TYPE = 15;
const DTMF_MAX = 4, DTMF_REC = 190, DTMF_ITEM0 = 82;
export const DTMF_BLOCK_LEN = DTMF_ITEM0 + DTMF_MAX * DTMF_REC; // 842
export const DTMF_SIGNALING = ['None', 'DTMF', '2-Tone', '5-Tone'];
// HD2_DTMFInfo: name@0(14), codeLength@14[4:4], signaling@14[0:4], groupCode@15[4:4], intermediateCode@15[0:4],
// FastCall1-10 @16/32/48/…/160 (16 ASCII each), encodingEnable@176 bit1, decodingEnable@176 bit0.
export interface DtmfSys { num: number; name: string; codeLength: number; signaling: number; groupCode: number; intermediateCode: number; encodingEnable: boolean; decodingEnable: boolean; fastCalls: string[]; raw: string }
export type DtmfEdit = Partial<DtmfSys> & { name: string; codeLength: number; signaling: number; raw?: string };
export function parseDtmf(blob: Buffer): DtmfSys[] {
  const count = blob.readUInt16LE(OFF.dtmfData);
  const base = OFF.dtmfData + DTMF_ITEM0;
  const out: DtmfSys[] = [];
  for (let i = 0; i < Math.min(count, DTMF_MAX); i++) {
    const r = base + i * DTMF_REC;
    const fastCalls: string[] = [];
    for (let k = 0; k < 10; k++) fastCalls.push(asciiTrim(blob.subarray(r + 16 + k * 16, r + 16 + k * 16 + 16)));
    out.push({ num: i + 1, name: asciiTrim(blob.subarray(r, r + 14)), codeLength: (blob[r + 14] >> 4) & 0x0f, signaling: blob[r + 14] & 0x0f, groupCode: (blob[r + 15] >> 4) & 0x0f, intermediateCode: blob[r + 15] & 0x0f, encodingEnable: !!(blob[r + 176] & 0x02), decodingEnable: !!(blob[r + 176] & 0x01), fastCalls, raw: Buffer.from(blob.subarray(r, r + DTMF_REC)).toString('base64') });
  }
  return out;
}
export function writeDtmfData(blob: Buffer, items: DtmfEdit[]): void {
  writeListBlock(blob, OFF.dtmfData, DTMF_MAX, DTMF_REC, items, (o, t: DtmfEdit) => {
    const nb = Buffer.alloc(14, 0); Buffer.from((t.name || '').slice(0, 14), 'latin1').copy(nb); nb.copy(blob, o);
    blob[o + 14] = ((t.codeLength & 0x0f) << 4) | (t.signaling & 0x0f);
    const tt = t as Partial<DtmfSys>;
    if (tt.groupCode !== undefined || tt.intermediateCode !== undefined) blob[o + 15] = (((tt.groupCode ?? 0) & 0x0f) << 4) | ((tt.intermediateCode ?? 0) & 0x0f);
    if (tt.fastCalls) for (let k = 0; k < 10; k++) { const fb = Buffer.alloc(16, 0); Buffer.from((tt.fastCalls[k] || '').slice(0, 16), 'latin1').copy(fb); fb.copy(blob, o + 16 + k * 16); }
    if (tt.encodingEnable !== undefined || tt.decodingEnable !== undefined) blob[o + 176] = (blob[o + 176] & ~0x03) | (tt.encodingEnable ? 0x02 : 0) | (tt.decodingEnable ? 0x01 : 0);
  }, DTMF_ITEM0);
}

// ---- DMR Basic (HD2_DMRSetting, block 34 @205330, single 16-byte struct):
// radioId@0(u32), txPreamble@4(u8), groupCallHang@6(u16), privateCallHang@8(u16). ----
export const DMRBASIC_TYPE = 34;
export const DMRBASIC_BLOCK_LEN = 16;
export interface DmrBasic { defaultRadioId: number; txPreamble: number; groupCallHang: number; privateCallHang: number; }
export type DmrBasicEdit = Partial<DmrBasic>;
export function parseDmrBasic(blob: Buffer): DmrBasic {
  const D = OFF.dmrBasic;
  return { defaultRadioId: blob.readUInt32LE(D), txPreamble: blob[D + 4], groupCallHang: blob.readUInt16LE(D + 6), privateCallHang: blob.readUInt16LE(D + 8) };
}
export function applyDmrBasic(blob: Buffer, e: DmrBasicEdit): void {
  const D = OFF.dmrBasic;
  if (e.defaultRadioId !== undefined) blob.writeUInt32LE(e.defaultRadioId >>> 0, D);
  if (e.txPreamble !== undefined) blob[D + 4] = e.txPreamble & 0xff;
  if (e.groupCallHang !== undefined) blob.writeUInt16LE(e.groupCallHang & 0xffff, D + 6);
  if (e.privateCallHang !== undefined) blob.writeUInt16LE(e.privateCallHang & 0xffff, D + 8);
}

// ---- DTMF Settings / ANI (HD2_DTMFSetting, single 72-byte struct @635658).
// NOTE: these bytes overlap DTMF-list record 0 (a Retevis storage quirk); we only touch named fields.
// byte0[7:4]=AutoResetTime, byte0[3:0]=CodeDelayTime, byte1[7:6]=StunMode, byte1[5]=ShowAni,
// byte1[4]=SideTone, byte1[3:2]=PTTIdType, +2 CallId(10) +12 StunId(10) +22 ReviveId(10) +32 BOT(16) +48 EOT(16). ----
export interface DtmfSetting {
  autoReset: number; codeDelay: number; stunMode: number; pttIdType: number;
  showAni: boolean; sideTone: boolean; callId: string; stunId: string; reviveId: string; bot: string; eot: string;
}
export type DtmfSettingEdit = Partial<DtmfSetting>;
const dtmfDigits = (buf: Buffer) => { let s = ''; for (const b of buf) { if (b === 0 || b === 0xff) break; s += String.fromCharCode(b); } return s; };
const writeDtmfDigits = (blob: Buffer, off: number, len: number, val: string) => {
  const b = Buffer.alloc(len, 0); Buffer.from((val || '').slice(0, len), 'latin1').copy(b); b.copy(blob, off);
};
export function parseDtmfSetting(blob: Buffer): DtmfSetting {
  const D = OFF.dtmfSetting;
  return {
    autoReset: (blob[D] >> 4) & 0x0f, codeDelay: blob[D] & 0x0f,
    stunMode: (blob[D + 1] >> 6) & 0x03, showAni: !!(blob[D + 1] & 0x20), sideTone: !!(blob[D + 1] & 0x10),
    pttIdType: (blob[D + 1] >> 2) & 0x03,
    callId: dtmfDigits(blob.subarray(D + 2, D + 12)), stunId: dtmfDigits(blob.subarray(D + 12, D + 22)),
    reviveId: dtmfDigits(blob.subarray(D + 22, D + 32)), bot: dtmfDigits(blob.subarray(D + 32, D + 48)),
    eot: dtmfDigits(blob.subarray(D + 48, D + 64)),
  };
}
export function applyDtmfSetting(blob: Buffer, e: DtmfSettingEdit): void {
  const D = OFF.dtmfSetting;
  if (e.autoReset !== undefined) blob[D] = (blob[D] & 0x0f) | ((e.autoReset & 0x0f) << 4);
  if (e.codeDelay !== undefined) blob[D] = (blob[D] & 0xf0) | (e.codeDelay & 0x0f);
  if (e.stunMode !== undefined) blob[D + 1] = (blob[D + 1] & 0x3f) | ((e.stunMode & 0x03) << 6);
  if (e.showAni !== undefined) blob[D + 1] = (blob[D + 1] & ~0x20) | (e.showAni ? 0x20 : 0);
  if (e.sideTone !== undefined) blob[D + 1] = (blob[D + 1] & ~0x10) | (e.sideTone ? 0x10 : 0);
  if (e.pttIdType !== undefined) blob[D + 1] = (blob[D + 1] & ~0x0c) | ((e.pttIdType & 0x03) << 2);
  if (e.callId !== undefined) writeDtmfDigits(blob, D + 2, 10, e.callId);
  if (e.stunId !== undefined) writeDtmfDigits(blob, D + 12, 10, e.stunId);
  if (e.reviveId !== undefined) writeDtmfDigits(blob, D + 22, 10, e.reviveId);
  if (e.bot !== undefined) writeDtmfDigits(blob, D + 32, 16, e.bot);
  if (e.eot !== undefined) writeDtmfDigits(blob, D + 48, 16, e.eot);
}

// ---- VFO SCAN (HD2_VFOScan, block type 12 @205262). Block = count(2)+3×index(2)+record, 68B total.
// Record @205270: b0[7:4]SpecifyTxCh/[3:0]ScanConditions, b1[7:4]HangTime/[3]Talkback/[2]StartCond,
// b2 ScanMode, b3..6 VHFStart, b7..10 VHFEnd, b11..14 UHFStart, b15..18 UHFEnd (each u32 Hz). ----
export const VFOSCAN_TYPE = 12;
export const VFOSCAN_BLOCK_LEN = 68;
const VFOSCAN_REC = OFF.vfoScan + 8; // 205270
export interface VfoScan {
  specifyTxCh: number; scanConditions: number; hangTime: number; talkback: boolean; startCond: number; scanMode: number;
  vhfStart: number; vhfEnd: number; uhfStart: number; uhfEnd: number;
}
export type VfoScanEdit = Partial<VfoScan>;
export function parseVfoScan(blob: Buffer): VfoScan {
  const R = VFOSCAN_REC;
  return {
    specifyTxCh: (blob[R] >> 4) & 0x0f, scanConditions: blob[R] & 0x0f,
    hangTime: (blob[R + 1] >> 4) & 0x0f, talkback: !!(blob[R + 1] & 0x08), startCond: (blob[R + 1] >> 2) & 0x01,
    scanMode: blob[R + 2],
    vhfStart: blob.readUInt32LE(R + 3) / 1e6, vhfEnd: blob.readUInt32LE(R + 7) / 1e6,
    uhfStart: blob.readUInt32LE(R + 11) / 1e6, uhfEnd: blob.readUInt32LE(R + 15) / 1e6,
  };
}
export function applyVfoScan(blob: Buffer, e: VfoScanEdit): void {
  const R = VFOSCAN_REC;
  if (e.specifyTxCh !== undefined) blob[R] = (blob[R] & 0x0f) | ((e.specifyTxCh & 0x0f) << 4);
  if (e.scanConditions !== undefined) blob[R] = (blob[R] & 0xf0) | (e.scanConditions & 0x0f);
  if (e.hangTime !== undefined) blob[R + 1] = (blob[R + 1] & 0x0f) | ((e.hangTime & 0x0f) << 4);
  if (e.talkback !== undefined) blob[R + 1] = (blob[R + 1] & ~0x08) | (e.talkback ? 0x08 : 0);
  if (e.startCond !== undefined) blob[R + 1] = (blob[R + 1] & ~0x04) | ((e.startCond & 0x01) << 2);
  if (e.scanMode !== undefined) blob[R + 2] = e.scanMode & 0xff;
  if (e.vhfStart !== undefined) blob.writeUInt32LE(Math.round(e.vhfStart * 1e6) >>> 0, R + 3);
  if (e.vhfEnd !== undefined) blob.writeUInt32LE(Math.round(e.vhfEnd * 1e6) >>> 0, R + 7);
  if (e.uhfStart !== undefined) blob.writeUInt32LE(Math.round(e.uhfStart * 1e6) >>> 0, R + 11);
  if (e.uhfEnd !== undefined) blob.writeUInt32LE(Math.round(e.uhfEnd * 1e6) >>> 0, R + 15);
}

// ---- Alarm / Emergency systems (HD2_Alarm, block 13 @634590): 8 × 30-byte.
// name@0(14), AlarmType@14 bits4-7, AlarmMode@14 bits0-3, revertCh@15(u16). Rest preserved. ----
export const ALARM_TYPE = 13;
const ALARM_MAX = 8, ALARM_REC = 30;
export const ALARM_BLOCK_LEN = 2 + ALARM_MAX * 2 + ALARM_MAX * ALARM_REC; // 258
export const ALARM_TYPES = ['Disable', 'Regular', 'Silent', 'Silent + Voice'];
export const ALARM_MODES = ['Local', 'Send', 'Both'];
export interface AlarmSys { num: number; name: string; alarmType: number; alarmMode: number; revertCh: number; toneMode: number; localAlarm: boolean; backgroundTx: boolean; duration: number; cycle: number; micTime: number; alarmInterval: number; raw: string }
export type AlarmEdit = Partial<AlarmSys> & { name: string; alarmType: number; alarmMode: number; revertCh: number; raw?: string };
export function parseAlarms(blob: Buffer): AlarmSys[] {
  const count = blob.readUInt16LE(OFF.alarmData);
  const base = listBase(OFF.alarmData, ALARM_MAX);
  const out: AlarmSys[] = [];
  for (let i = 0; i < Math.min(count, ALARM_MAX); i++) {
    const r = base + i * ALARM_REC;
    out.push({ num: i + 1, name: asciiTrim(blob.subarray(r, r + 14)), alarmType: (blob[r + 14] >> 4) & 0x0f, alarmMode: blob[r + 14] & 0x0f, revertCh: blob.readUInt16LE(r + 15), toneMode: (blob[r + 17] >> 4) & 0x03, localAlarm: !!(blob[r + 17] & 0x80), backgroundTx: !!(blob[r + 17] & 0x40), duration: (blob[r + 18] >> 4) & 0x0f, cycle: blob[r + 18] & 0x0f, micTime: (blob[r + 19] >> 4) & 0x0f, alarmInterval: blob[r + 19] & 0x0f, raw: Buffer.from(blob.subarray(r, r + ALARM_REC)).toString('base64') });
  }
  return out;
}
export function writeAlarmData(blob: Buffer, items: AlarmEdit[]): void {
  writeListBlock(blob, OFF.alarmData, ALARM_MAX, ALARM_REC, items, (o, a: AlarmEdit) => {
    const nb = Buffer.alloc(14, 0); Buffer.from((a.name || '').slice(0, 14), 'latin1').copy(nb); nb.copy(blob, o);
    blob[o + 14] = ((a.alarmType & 0x0f) << 4) | (a.alarmMode & 0x0f);
    blob.writeUInt16LE(a.revertCh & 0xffff, o + 15);
    const aa = a as AlarmSys;
    if (aa.toneMode !== undefined) blob[o + 17] = (blob[o + 17] & ~0x30) | ((aa.toneMode & 0x03) << 4);
    if (aa.localAlarm !== undefined) blob[o + 17] = (blob[o + 17] & ~0x80) | (aa.localAlarm ? 0x80 : 0);
    if (aa.backgroundTx !== undefined) blob[o + 17] = (blob[o + 17] & ~0x40) | (aa.backgroundTx ? 0x40 : 0);
    if (aa.duration !== undefined) blob[o + 18] = (blob[o + 18] & 0x0f) | ((aa.duration & 0x0f) << 4);
    if (aa.cycle !== undefined) blob[o + 18] = (blob[o + 18] & 0xf0) | (aa.cycle & 0x0f);
    if (aa.micTime !== undefined) blob[o + 19] = (blob[o + 19] & 0x0f) | ((aa.micTime & 0x0f) << 4);
    if (aa.alarmInterval !== undefined) blob[o + 19] = (blob[o + 19] & 0xf0) | (aa.alarmInterval & 0x0f);
  });
}

// ---- Scan lists (HD2_Scan, block 11 @201644): 16 × 224-byte. name@0(14), ChannelsNum@16(1),
// channel list @24 (100 × u16, 0-based index like zones, 0xffff term). Flags @14-15 preserved. ----
export const SCAN_TYPE = 11;
const SCAN_MAX = 16, SCAN_REC = 224, SCAN_MEMBERS = 100, SCAN_CH_OFF = 24;
export const SCAN_BLOCK_LEN = 2 + SCAN_MAX * 2 + SCAN_MAX * SCAN_REC; // 3618
export interface ScanList { num: number; name: string; channels: number[]; txMode: number; scanCond: number; hangTime: number; talkback: boolean; txChannel: number; priCh1: number; priCh2: number; scanMode: number; raw: string } // channels = 1-based numbers; txChannel/priCh = 1-based channel ref, 0=none
export type ScanEdit = Partial<ScanList> & { name: string; channels: number[]; raw?: string };
const chRef = (v: number) => (v === 0xffff ? 0 : v + 1); // stored 0-based ch index, 0xffff=none → 1-based (0=none)

export function parseScans(blob: Buffer): ScanList[] {
  const count = blob.readUInt16LE(OFF.scanData);
  const base = listBase(OFF.scanData, SCAN_MAX);
  const out: ScanList[] = [];
  for (let i = 0; i < Math.min(count, SCAN_MAX); i++) {
    const r = base + i * SCAN_REC;
    const chans: number[] = [];
    for (let k = 0; k < SCAN_MEMBERS; k++) { const v = blob.readUInt16LE(r + SCAN_CH_OFF + k * 2); if (v === 0xffff) break; chans.push(v + 1); }
    out.push({ num: i + 1, name: asciiTrim(blob.subarray(r, r + 14)), channels: chans,
      txMode: (blob[r + 14] >> 4) & 0x0f, scanCond: blob[r + 14] & 0x0f, hangTime: (blob[r + 15] >> 4) & 0x0f, talkback: !!(blob[r + 15] & 0x08),
      txChannel: chRef(blob.readUInt16LE(r + 17)), priCh1: chRef(blob.readUInt16LE(r + 19)), priCh2: chRef(blob.readUInt16LE(r + 21)), scanMode: blob[r + 23],
      raw: Buffer.from(blob.subarray(r, r + SCAN_REC)).toString('base64') });
  }
  return out;
}
export function writeScanData(blob: Buffer, scans: ScanEdit[]): void {
  writeListBlock(blob, OFF.scanData, SCAN_MAX, SCAN_REC, scans, (o, s: ScanEdit) => {
    const nb = Buffer.alloc(14, 0); Buffer.from((s.name || '').slice(0, 14), 'latin1').copy(nb); nb.copy(blob, o);
    const chans = (s.channels || []).slice(0, SCAN_MEMBERS);
    blob[o + 16] = chans.length & 0xff;
    for (let k = 0; k < SCAN_MEMBERS; k++) blob.writeUInt16LE(k < chans.length ? chans[k] - 1 : 0xffff, o + SCAN_CH_OFF + k * 2);
    const ss = s as ScanList;
    if (ss.txMode !== undefined) blob[o + 14] = (blob[o + 14] & 0x0f) | ((ss.txMode & 0x0f) << 4);
    if (ss.scanCond !== undefined) blob[o + 14] = (blob[o + 14] & 0xf0) | (ss.scanCond & 0x0f);
    if (ss.hangTime !== undefined) blob[o + 15] = (blob[o + 15] & 0x0f) | ((ss.hangTime & 0x0f) << 4);
    if (ss.talkback !== undefined) blob[o + 15] = (blob[o + 15] & ~0x08) | (ss.talkback ? 0x08 : 0);
    const wref = (off: number, v?: number) => { if (v !== undefined) blob.writeUInt16LE(v === 0 ? 0xffff : (v - 1) & 0xffff, off); };
    wref(o + 17, ss.txChannel); wref(o + 19, ss.priCh1); wref(o + 21, ss.priCh2);
    if (ss.scanMode !== undefined) blob[o + 23] = ss.scanMode & 0xff;
  });
}

// ---- FM presets (HD2_FM, block 14 @634848): 6-byte FMSetting prefix, then list of 33 × 22-byte (name@0(14), freq@14 u32 Hz). ----
export const FM_TYPE = 14;
const FM_PREFIX = 6, FM_MAX = 33, FM_REC = 22;
const FM_LIST = () => OFF.fmData + FM_PREFIX;
export const FM_BLOCK_LEN = FM_PREFIX + 2 + FM_MAX * 2 + FM_MAX * FM_REC; // 800
export interface FmPreset { num: number; name: string; freqMHz: number; raw: string }
export type FmEdit = Partial<FmPreset> & { name: string; freqMHz: number; raw?: string };

// HD2_FMSetting: 6-byte prefix at OFF.fmData — VFOFreq@0(u32 Hz), byte4: [7]RadioSwitch [6]RadioDW [5]WorkMode [0:4]WorkCH
export interface FmSetting { vfoFreq: number; radioSwitch: boolean; radioDW: boolean; workMode: number; workCH: number }
export type FmSettingEdit = Partial<FmSetting>;
export function parseFmSetting(blob: Buffer): FmSetting {
  const F = OFF.fmData;
  return { vfoFreq: blob.readUInt32LE(F) / 1e6, radioSwitch: !!(blob[F + 4] & 0x80), radioDW: !!(blob[F + 4] & 0x40), workMode: (blob[F + 4] >> 5) & 1, workCH: blob[F + 4] & 0x1f };
}
export function applyFmSetting(blob: Buffer, e: FmSettingEdit): void {
  const F = OFF.fmData;
  if (e.vfoFreq !== undefined) blob.writeUInt32LE(Math.round(e.vfoFreq * 1e6) >>> 0, F);
  if (e.radioSwitch !== undefined) blob[F + 4] = (blob[F + 4] & ~0x80) | (e.radioSwitch ? 0x80 : 0);
  if (e.radioDW !== undefined) blob[F + 4] = (blob[F + 4] & ~0x40) | (e.radioDW ? 0x40 : 0);
  if (e.workMode !== undefined) blob[F + 4] = (blob[F + 4] & ~0x20) | ((e.workMode & 1) << 5);
  if (e.workCH !== undefined) blob[F + 4] = (blob[F + 4] & ~0x1f) | (e.workCH & 0x1f);
}

// OEM FM List = SLOT-addressed (HD2ReadUtil / ToValidByteArrayFromList): index[k] = row (0 = the "VFO" row, 1..32), record at
// ItemStart + row×22. num = that row. (Was dense + 1-based, so Massi showed the VFO row's frequency as preset "1".)
export function parseFm(blob: Buffer): FmPreset[] {
  const listOff = FM_LIST();
  const count = blob.readUInt16LE(listOff);
  if (count > FM_MAX) return [];
  const base = listBase(listOff, FM_MAX);
  const out: FmPreset[] = [];
  for (let k = 0; k < count; k++) {
    const row = blob.readUInt16LE(listOff + 2 + k * 2);
    if (row >= FM_MAX) continue;
    const r = base + row * FM_REC;
    out.push({ num: row, name: asciiTrim(blob.subarray(r, r + 14)), freqMHz: blob.readUInt32LE(r + 14) / 1e6, raw: Buffer.from(blob.subarray(r, r + FM_REC)).toString('base64') });
  }
  return out;
}
export function writeFmData(blob: Buffer, items: FmEdit[]): void {
  const listOff = FM_LIST(), base = listBase(listOff, FM_MAX);
  const list = items.filter((p) => Number.isInteger(p.num) && (p.num as number) >= 0 && (p.num as number) < FM_MAX).slice(0, FM_MAX);
  blob.writeUInt16LE(list.length, listOff);
  list.forEach((p, k) => {
    const row = p.num as number;
    blob.writeUInt16LE(row, listOff + 2 + k * 2);
    const o = base + row * FM_REC;
    const raw = p.raw ? Buffer.from(p.raw, 'base64') : Buffer.alloc(FM_REC, 0xff);
    Buffer.from(raw.subarray(0, FM_REC)).copy(blob, o);
    const nb = Buffer.alloc(14, 0); Buffer.from((p.name || '').slice(0, 14), 'latin1').copy(nb); nb.copy(blob, o);
    blob.writeUInt32LE(Math.round((p.freqMHz || 0) * 1e6), o + 14);
  });
}

// ---- One Touch Call (HD2_OneTouchCall, block 37 @636780): 6 × 8-byte record.
// Field map HW-verified by capture-diff on his radio (2026-12-01, captures hd2_ot2/ot3 + OEM photos):
//   b0  = Call Mode:      0x00=Digital, 0xff=None (also the empty/enable flag)
//   b1  = Call Type:      0x00=Voice Call, 0x01=Quick Text, 0xff=None    (`callType`)
//   b2  = Quick Text idx: 0xff=None, else index   (`quickText`)  [index encoding not yet HW-pinned]
//   b3-5= Call List:      contact index/id u24-LE  (`contact`)
//   b6  = Call List Type: 0x00=Priority, 0x01=Local, 0xff=None  (`contactType`)
//   b7  = unused (OEM writes 0xff).
// NOTE the field names keep their legacy identifiers but the MEANINGS are the OEM's above — NOT Call/Message/DTMF.
export const ONETOUCH_TYPE = 37;
const OT_MAX = 6, OT_REC = 8;
export const ONETOUCH_BLOCK_LEN = 2 + OT_MAX * 2 + OT_MAX * OT_REC; // 62
export interface OneTouch { num: number; enabled: boolean; callType: number; quickText: number; contact: number; contactType: number; raw: string }
export type OneTouchEdit = Partial<OneTouch> & { enabled: boolean; callType: number; quickText: number; contact: number; contactType: number; raw?: string };

export function parseOneTouch(blob: Buffer): OneTouch[] {
  const count = blob.readUInt16LE(OFF.oneTouch);
  const base = listBase(OFF.oneTouch, OT_MAX);
  const out: OneTouch[] = [];
  for (let i = 0; i < Math.min(count, OT_MAX); i++) {
    const r = base + i * OT_REC;
    // keep the raw bytes (0xff = "None") so the UI can show the None option and writes round-trip byte-identical
    out.push({ num: i + 1, enabled: blob[r] !== 0xff, callType: blob[r + 1], quickText: blob[r + 2], contact: (blob[r + 3] | (blob[r + 4] << 8) | (blob[r + 5] << 16)) & 0xffffff, contactType: blob[r + 6], raw: Buffer.from(blob.subarray(r, r + OT_REC)).toString('base64') });
  }
  return out;
}
export function writeOneTouchData(blob: Buffer, items: OneTouchEdit[]): void {
  writeListBlock(blob, OFF.oneTouch, OT_MAX, OT_REC, items, (o, t: OneTouchEdit) => {
    if (!t.enabled) { blob[o] = 0xff; return; } // Call Mode=None → keep the raw slot, just mark b0 empty

    blob[o] = 0; blob[o + 1] = t.callType & 0xff; blob[o + 2] = t.quickText & 0xff;  // 0xff values write straight back
    const c = t.contact & 0xffffff; blob[o + 3] = c & 0xff; blob[o + 4] = (c >> 8) & 0xff; blob[o + 5] = (c >> 16) & 0xff;
    blob[o + 6] = t.contactType & 0xff; blob[o + 7] = 0xff;
  });
}

// ---- Contacts (HD2_Conact, block 32 @206116): 5000 × 68-byte records.
// alias@0(16), callType=byte16 low nibble, dmrId@17(3), city@20(16), state@36(16), country@52(16).
export const CONTACT_TYPE = 32;
const CT_MAX = 5000, CT_REC = 68;
export const CONTACT_BLOCK_LEN = 2 + CT_MAX * 2 + CT_MAX * CT_REC; // 350002
export const CALL_TYPES = ['Group Call', 'Private Call', 'All Call'];
export interface Contact { num: number; alias: string; callType: number; dmrId: number; city: string; state: string; country: string; raw: string }
export type ContactEdit = Partial<Contact> & { alias: string; callType: number; dmrId: number; raw?: string };

export function parseContacts(blob: Buffer): Contact[] {
  const count = blob.readUInt16LE(OFF.favoriteContact);
  if (count === 0xffff || count > CT_MAX) return []; // block not read yet
  const base = listBase(OFF.favoriteContact, CT_MAX);
  const out: Contact[] = [];
  for (let i = 0; i < count; i++) {
    const r = base + i * CT_REC;
    out.push({ num: i + 1, alias: asciiTrim(blob.subarray(r, r + 16)), callType: blob[r + 16] & 0x0f, dmrId: blob[r + 17] | (blob[r + 18] << 8) | (blob[r + 19] << 16), city: asciiTrim(blob.subarray(r + 20, r + 36)), state: asciiTrim(blob.subarray(r + 36, r + 52)), country: asciiTrim(blob.subarray(r + 52, r + 68)), raw: Buffer.from(blob.subarray(r, r + CT_REC)).toString('base64') });
  }
  return out;
}
export function writeContactData(blob: Buffer, contacts: ContactEdit[]): void {
  writeListBlock(blob, OFF.favoriteContact, CT_MAX, CT_REC, contacts, (o, c: ContactEdit) => {
    const nb = Buffer.alloc(16, 0); Buffer.from((c.alias || '').slice(0, 16), 'latin1').copy(nb); nb.copy(blob, o);
    blob[o + 16] = (blob[o + 16] & 0xf0) | (c.callType & 0x0f); // preserve high bits
    const id = (c.dmrId >>> 0) & 0xffffff;
    blob[o + 17] = id & 0xff; blob[o + 18] = (id >> 8) & 0xff; blob[o + 19] = (id >> 16) & 0xff;
    const ws = (off: number, v?: string) => { if (v === undefined) return; const b = Buffer.alloc(16, 0); Buffer.from(v.slice(0, 16), 'latin1').copy(b); b.copy(blob, off); };
    ws(o + 20, (c as Contact).city); ws(o + 36, (c as Contact).state); ws(o + 52, (c as Contact).country);
  });
}
export function contactsLoaded(blob: Buffer): boolean {
  const count = blob.readUInt16LE(OFF.favoriteContact);
  return count !== 0xffff && count <= CT_MAX;
}

// ---- RX Group List (block 33 @556118): 250 × 276-byte records.
// alias@0(16), memberCount@16(u16), members @20 (64 × u32 = 0-based contact indices, 0xffffffff term).
export const RXGROUP_TYPE = 33;
const RG_MAX = 250, RG_REC = 276, RG_MEMBERS = 64;
export const RXGROUP_BLOCK_LEN = 2 + RG_MAX * 2 + RG_MAX * RG_REC; // 69502
export interface RxGroup { num: number; name: string; members: number[]; raw: string } // members = 0-based contact indices
export type RxGroupEdit = Partial<RxGroup> & { name: string; members: number[]; raw?: string };

export function parseRxGroups(blob: Buffer): RxGroup[] {
  const count = blob.readUInt16LE(OFF.rxGroupList);
  if (count === 0xffff || count > RG_MAX) return []; // not read yet
  const base = listBase(OFF.rxGroupList, RG_MAX);
  const out: RxGroup[] = [];
  for (let i = 0; i < count; i++) {
    const r = base + i * RG_REC;
    const n = Math.min(blob.readUInt16LE(r + 16), RG_MEMBERS);
    const members: number[] = [];
    for (let k = 0; k < n; k++) { const v = blob.readUInt32LE(r + 20 + k * 4); if (v !== 0xffffffff) members.push(v); }
    out.push({ num: i + 1, name: asciiTrim(blob.subarray(r, r + 16)), members, raw: Buffer.from(blob.subarray(r, r + RG_REC)).toString('base64') });
  }
  return out;
}
export function writeRxGroupData(blob: Buffer, groups: RxGroupEdit[]): void {
  writeListBlock(blob, OFF.rxGroupList, RG_MAX, RG_REC, groups, (o, grp: RxGroupEdit) => {
    const nb = Buffer.alloc(16, 0); Buffer.from((grp.name || '').slice(0, 16), 'latin1').copy(nb); nb.copy(blob, o);
    const mem = (grp.members || []).slice(0, RG_MEMBERS);
    blob.writeUInt16LE(mem.length, o + 16);
    for (let k = 0; k < RG_MEMBERS; k++) blob.writeUInt32LE(k < mem.length ? mem[k] : 0xffffffff, o + 20 + k * 4);
  });
}
export function rxGroupsLoaded(blob: Buffer): boolean {
  const c = blob.readUInt16LE(OFF.rxGroupList);
  return c !== 0xffff && c <= RG_MAX;
}

// ---- Zones (block 7 @240): record = name@0(14), count@14(u16), N×u16 channel index @16 (0-based, 0xffff term) ----
// Stock: 64 × 48-byte records (16 channels). MassiOS M1.0: up to 38 × 80-byte records (32 channels).
// The index table is ALWAYS 64 entries (the firmware hardcodes the record base at block+130 =
// count(2) + 64×u16 index); only the record SIZE and usable-zone count change. Block stays 3202 bytes
// (the firmware bulk-transfers the whole region), so the larger records still fit (38×80=3040 ≤ 3072).
export const ZONE_TYPE = 7;
const ZONE_IDX = 64; // index-table capacity — FIXED in both modes (keeps record base aligned to 0x2172)
export const ZONE_BLOCK_LEN = 2 + ZONE_IDX * 2 + ZONE_IDX * 48; // 3202 (bulk-transfer size; unchanged)
// Current zone layout. setZoneFormat() switches it per radio; default = stock.
let zoneFmt = { rec: 48, ch: 16, maxUse: 64 };
/** Switch the zone record layout. true = MassiOS M1.0 (80-byte/32-ch/38-zone), false = stock (48/16/64).
 *  MUST be set to match the connected radio's firmware BEFORE parsing or encoding zones, or zones corrupt. */
export function setZoneFormat(massiOS: boolean): void {
  zoneFmt = massiOS ? { rec: 80, ch: 32, maxUse: 38 } : { rec: 48, ch: 16, maxUse: 64 };
}
export function getZoneFormat(): { rec: number; ch: number; maxUse: number } { return { ...zoneFmt }; }
/** Auto-detect the zone record layout from the codeplug itself (no user toggle needed). The firmware writes
 *  either stock 48-byte/16-ch or MassiOS 80-byte/32-ch records; we score parsing both ways and pick the valid
 *  one. For a single ≤16-ch zone the two are indistinguishable (and parse identically) → default stock. */
export function detectZoneFormat(blob: Buffer): boolean /* true = MassiOS */ {
  const count = blob.readUInt16LE(OFF.zoneData);
  if (count <= 1 || count > 64) return false;   // 0/1 zone or garbage → stock (1 zone parses the same either way)
  const base = OFF.zoneData + 2 + ZONE_IDX * 2;
  const okName = (r: number): boolean => {       // 14-byte name = printable ASCII then 0x00/0xFF padding, no mid-string garbage
    let ended = false;
    for (let k = 0; k < 14; k++) { const b = blob[r + k];
      if (b === 0x00 || b === 0xff) { ended = true; continue; }
      if (ended || b < 0x20 || b >= 0x7f) return false;
    }
    return true;
  };
  const score = (rec: number, ch: number, maxUse: number): number => {
    let s = 0;
    for (let i = 0; i < Math.min(count, maxUse); i++) {
      const r = base + i * rec;
      if (r + rec > blob.length) { s -= 5; continue; }
      if (okName(r) && blob.readUInt16LE(r + 14) <= ch) s += 2; else s -= 3;
    }
    return s;
  };
  return score(80, 32, 38) > score(48, 16, 64);
}
export interface Zone { name: string; channels: number[]; raw: string } // channels are 1-based channel numbers
export type ZoneEdit = Partial<Zone> & { name: string; channels: number[]; raw?: string };

export function parseZones(blob: Buffer): Zone[] {
  const count = blob.readUInt16LE(OFF.zoneData);
  const base = OFF.zoneData + 2 + ZONE_IDX * 2; // 370 — index table is always 64 entries
  const { rec, ch, maxUse } = zoneFmt;
  const out: Zone[] = [];
  for (let i = 0; i < Math.min(count, maxUse); i++) {
    const r = base + i * rec;
    const name = asciiTrim(blob.subarray(r, r + 14));
    const chans: number[] = [];
    for (let k = 0; k < ch; k++) {
      const v = blob.readUInt16LE(r + 16 + k * 2);
      if (v === 0xffff) break;
      chans.push(v + 1); // store as 1-based channel number for display
    }
    out.push({ name, channels: chans, raw: Buffer.from(blob.subarray(r, r + rec)).toString('base64') });
  }
  return out;
}
export function writeZoneData(blob: Buffer, zones: ZoneEdit[]): void {
  const { rec, ch, maxUse } = zoneFmt;
  const base = OFF.zoneData + 2 + ZONE_IDX * 2; // 370
  const n = Math.min(zones.length, maxUse);
  blob.writeUInt16LE(n, OFF.zoneData);
  for (let i = 0; i < n; i++) blob.writeUInt16LE(i, OFF.zoneData + 2 + i * 2); // identity index (64-entry table; unused keep baseline)
  for (let i = 0; i < n; i++) {
    const o = base + i * rec;
    const z = zones[i];
    const raw = z.raw ? Buffer.from(z.raw, 'base64') : Buffer.alloc(rec, 0xff);
    Buffer.from(raw.subarray(0, rec)).copy(blob, o); // raw baseline (unchanged bytes round-trip identical)
    const nb = Buffer.alloc(14, 0); Buffer.from((z.name || '').slice(0, 14), 'latin1').copy(nb); nb.copy(blob, o);
    const chans = (z.channels || []).slice(0, ch);
    blob.writeUInt16LE(chans.length, o + 14);
    for (let k = 0; k < ch; k++) blob.writeUInt16LE(k < chans.length ? chans[k] - 1 : 0xffff, o + 16 + k * 2); // back to 0-based
  }
}

export type SettingsEdit = Partial<Omit<Settings, 'txRange' | 'rxRange'>> & {
  txVhf?: [number, number]; txUhf?: [number, number]; rxVhf?: [number, number]; rxUhf?: [number, number];
};

export function applySettings(blob: Buffer, e: SettingsEdit): void {
  const S = OFF.settingData;
  const wf = (o: number, mhz: number) => blob.writeUInt32LE(Math.round(mhz * 1e6), S + o);
  if (e.rxVhf) { wf(97, e.rxVhf[0]); wf(101, e.rxVhf[1]); }
  if (e.rxUhf) { wf(113, e.rxUhf[0]); wf(117, e.rxUhf[1]); }
  if (e.txVhf) { wf(105, e.txVhf[0]); wf(109, e.txVhf[1]); }
  if (e.txUhf) { wf(121, e.txUhf[0]); wf(125, e.txUhf[1]); }
  const nibLo = (o: number, v: number) => { const i = S + o; blob[i] = (blob[i] & 0xf0) | (v & 0x0f); };
  const nibHi = (o: number, v: number) => { const i = S + o; blob[i] = (blob[i] & 0x0f) | ((v & 0x0f) << 4); };
  const byte = (o: number, v: number) => { blob[S + o] = v & 0xff; };
  const bit = (o: number, mask: number, on: boolean) => { const i = S + o; blob[i] = on ? blob[i] | mask : blob[i] & ~mask; };
  const bits = (o: number, start: number, len: number, v: number) => { const i = S + o, m = ((1 << len) - 1) << start; blob[i] = (blob[i] & ~m) & 0xff | ((v << start) & m); };
  if (e.squelch !== undefined) nibLo(24, e.squelch); // SquelchLevel = byte24[0:3] (authoritative)
  if (e.batterySave !== undefined) nibLo(25, e.batterySave);
  if (e.rogerBeep !== undefined) bit(35, 0x04, e.rogerBeep);
  if (e.keyBeep !== undefined) bit(35, 0x40, e.keyBeep);
  if (e.voicePrompts !== undefined) bit(35, 0x80, e.voicePrompts);
  if (e.dmrTxBeep !== undefined) bit(34, 0x80, e.dmrTxBeep);
  if (e.fmTxBeep !== undefined) bit(35, 0x20, e.fmTxBeep);
  if (e.nightMode !== undefined) bit(35, 0x01, e.nightMode);
  if (e.lowBatteryReminder !== undefined) bit(34, 0x04, e.lowBatteryReminder);
  if (e.displayBatteryLevel !== undefined) bit(34, 0x10, e.displayBatteryLevel);
  // audio & mic
  if (e.micGain !== undefined) byte(67, e.micGain);
  if (e.agc !== undefined) bit(34, 0x40, e.agc);
  if (e.smartVolume !== undefined) bit(73, 0x80, e.smartVolume);
  if (e.voxThreshold !== undefined) nibHi(72, e.voxThreshold);
  if (e.voxDelay !== undefined) nibLo(72, e.voxDelay);
  // display
  if (e.backlightTime !== undefined) byte(85, e.backlightTime); // BacklightTime = full byte85
  if (e.brightness !== undefined) byte(94, e.brightness);       // BacklightBrightness = byte94
  if (e.screenLight !== undefined) bit(35, 0x08, e.screenLight);
  if (e.zoneNameDisplay !== undefined) bit(96, 0x04, e.zoneNameDisplay);
  if (e.timeFormat12 !== undefined) bit(95, 0x80, e.timeFormat12);
  if (e.region !== undefined) byte(90, e.region);
  if (e.scanListEnable !== undefined) byte(93, e.scanListEnable);   // OEM HD2_Setting ByteField 93 "ScanList"   // OEM FreqSet region checkbox (HD2_Setting ByteField 90)
  // power
  if (e.batteryDelay !== undefined) nibHi(25, e.batteryDelay);
  if (e.autoShutdown !== undefined) byte(70, e.autoShutdown);
  if (e.batteryReport !== undefined) bit(34, 0x08, e.batteryReport);
  // keys & radio
  if (e.keyPressTime !== undefined) byte(32, e.keyPressTime);
  if (e.autoKeyLock !== undefined) bit(33, 0x02, e.autoKeyLock);
  if (e.menuTimer !== undefined) byte(71, e.menuTimer);
  if (e.scanMode !== undefined) bits(95, 5, 2, e.scanMode);
  if (e.bluetooth !== undefined) bit(96, 0x02, e.bluetooth);
  if (e.tailElim !== undefined) bit(91, 0x01, e.tailElim);
  if (e.tailElimValue !== undefined) bits(91, 1, 6, e.tailElimValue);
  if (e.topKeyShort !== undefined) byte(26, e.topKeyShort);
  if (e.topKeyLong !== undefined) byte(27, e.topKeyLong);
  if (e.side1Short !== undefined) byte(28, e.side1Short);
  if (e.side1Long !== undefined) byte(29, e.side1Long);
  if (e.side2Short !== undefined) byte(30, e.side2Short);
  if (e.side2Long !== undefined) byte(31, e.side2Long);
  // advanced (only CPS-exposed fields)
  if (e.dateFormat !== undefined) bits(129, 0, 2, e.dateFormat);
  if (e.keyboardLock !== undefined) bits(33, 5, 3, e.keyboardLock);
  if (e.doublePtt !== undefined) bit(95, 0x10, e.doublePtt);
  if (e.missCallMenu !== undefined) bit(96, 0x08, e.missCallMenu);
  if (e.stunTx !== undefined) bit(96, 0x10, e.stunTx);
  if (e.stunWakeUp !== undefined) bit(96, 0x20, e.stunWakeUp);
  // talker alias + lone worker + button lock
  if (e.timeZone !== undefined) byte(135, e.timeZone);
  if (e.txAliasFormat !== undefined) bits(136, 1, 2, e.txAliasFormat);
  if (e.loneWorkerReminder !== undefined) byte(131, e.loneWorkerReminder);
  if (e.loneWorkerResponse !== undefined) byte(132, e.loneWorkerResponse);
  if (e.rxAliasDisp !== undefined) bit(136, 0x08, e.rxAliasDisp);
  if (e.txWithAlias !== undefined) bit(136, 0x01, e.txWithAlias);
  if (e.isButtonLock !== undefined) bit(33, 0x01, e.isButtonLock);
  // dual-band VFO
  const wbits = (o: number, start: number, len: number, v: number) => { const i = S + o; const m = ((1 << len) - 1) << start; blob.writeUInt16LE(((blob.readUInt16LE(i) & ~m) | ((v << start) & m)) & 0xffff, i); };
  if (e.bandSel !== undefined) {
    const bs = e.bandSel & 3;                              // 0=A, 1=B, 2=A&B, 3=B&A
    let v = blob[S + 73] & 0x8b;                           // keep bit7/3/1/0; clear mode (bits4-6) + main-band (bit2)
    v |= bs === 0 ? 0x10 : bs === 1 ? 0x20 : 0x30;         // mode: A=1, B=2, dual=3
    v |= (bs === 1 || bs === 3) ? 0x04 : 0;                // main band B sets bit2
    blob[S + 73] = v;
  }
  if (e.aType !== undefined) bits(88, 0, 1, e.aType);
  if (e.aZone !== undefined) wbits(36, 0, 12, e.aZone);
  if (e.aCh !== undefined) blob.writeUInt16LE(e.aCh & 0xffff, S + 38);
  if (e.aPwrOn !== undefined) wbits(36, 12, 1, e.aPwrOn);
  if (e.aDisp !== undefined) nibLo(130, e.aDisp);
  if (e.bType !== undefined) bits(88, 1, 1, e.bType);
  if (e.bZone !== undefined) wbits(74, 0, 12, e.bZone);
  if (e.bCh !== undefined) blob.writeUInt16LE(e.bCh & 0xffff, S + 76);
  if (e.bPwrOn !== undefined) wbits(74, 12, 1, e.bPwrOn);
  if (e.bDisp !== undefined) nibHi(130, e.bDisp);
  // passwords + device ID/name (ASCII, 0x00-padded)
  const wstr = (o: number, len: number, v: string) => { const buf = Buffer.alloc(len, 0); Buffer.from((v || '').slice(0, len), 'latin1').copy(buf); buf.copy(blob, S + o); };
  if (e.pwdRead !== undefined) wstr(0, 8, e.pwdRead);
  if (e.pwdWrite !== undefined) wstr(8, 8, e.pwdWrite);
  if (e.pwdPowerOn !== undefined) wstr(16, 8, e.pwdPowerOn);
  if (e.machineId !== undefined) wstr(41, 10, e.machineId);
  if (e.machineName !== undefined) wstr(51, 16, e.machineName);
}

export const SETTINGDATA_TYPE = 6;

// ---- Encryption key table (EncryptInfo block) ----
// 5 key types, each a group of [u16 count][32 × 56-byte key slot]. Slot: alias@0(16 ASCII),
// id@16(u16), length@18(u8), key@19(32 bytes), type@51(u8; 0xff = empty slot).
export const ENCRYPT_TYPE = 35;
export const ENC_GROUP_LEN = 1794;     // per key type; = ENC_HEADER + ENC_MAX*ENC_REC
export const ENC_HEADER = 66;          // bytes before the first slot in each group
export const ENC_REC = 54;             // bytes per key slot (measured)
export const ENC_MAX = 32;
export const ENC_BLOCK_LEN = ENC_GROUP_LEN * 5; // 8970
export const ENC_TYPES = ['Basic', 'Enhanced', 'ARC4', 'AES128', 'AES256'];

export interface EncKey {
  keyType: number;   // 0..4 (which of the 5 groups)
  index: number;     // 0..31 slot within the group
  enabled: boolean;  // slot actually holds a key (alias or non-zero key bytes)
  alias: string;     // name (<=16 chars)
  keyHex: string;    // key bytes as hex (trailing 0xff trimmed)
  keyFull?: string;  // all 32 key bytes as UPPERCASE hex — the OEM page shows keyFull.slice(0, tab width)
  length: number;    // key length in bytes
  id: number;        // slot id (u16)
  typeByte: number;  // raw type byte @51
  raw: string;       // base64 of the original 56-byte slot (baseline for safe write)
  dirty?: boolean;   // UI sets this when the user edits the slot; only dirty slots are overlaid
}

export function encSlotOff(keyType: number, index: number): number {
  return OFF.encryptInfo + keyType * ENC_GROUP_LEN + ENC_HEADER + index * ENC_REC;
}

export function parseEncryption(blob: Buffer): EncKey[] {
  const out: EncKey[] = [];
  for (let kt = 0; kt < 5; kt++) {
    for (let i = 0; i < ENC_MAX; i++) {
      const r = encSlotOff(kt, i);
      const slot = blob.subarray(r, r + ENC_REC);
      const keyBytes = slot.subarray(19, 51); // 32-byte key region (0xff = unused)
      let end = 32; while (end > 0 && keyBytes[end - 1] === 0xff) end--; // trim trailing 0xff
      const keyHex = Buffer.from(keyBytes.subarray(0, end)).toString('hex');
      out.push({
        keyType: kt, index: i, enabled: end > 0,
        alias: asciiTrim(slot.subarray(0, 16)),
        keyHex, length: end, keyFull: Buffer.from(keyBytes).toString('hex').toUpperCase(),
        id: slot.readUInt16LE(16),
        typeByte: slot[51],
        raw: Buffer.from(slot).toString('base64'),
      });
    }
  }
  return out;
}

/**
 * Write key slots back. Every slot starts from its exact raw baseline; only slots the user
 * actually edited (dirty) are overlaid, so untouched slots stay byte-identical.
 */
export function applyEncryption(blob: Buffer, keys: EncKey[]): void {
  for (const k of keys) {
    const o = encSlotOff(k.keyType, k.index);
    const raw = k.raw ? Buffer.from(k.raw, 'base64') : Buffer.alloc(ENC_REC, 0);
    Buffer.from(raw.subarray(0, ENC_REC)).copy(blob, o);
    if (!k.dirty) continue;                 // untouched slot: keep original bytes exactly
    // alias (16 ASCII, zero-padded)
    const nb = Buffer.alloc(16, 0); Buffer.from(k.alias.slice(0, 16), 'latin1').copy(nb); nb.copy(blob, o);
    // OEM HD2WriteUtil + ByteField(19, 32, HEX): key string → bytes, remainder 0x00 (HexStrTobyte into a zeroed array);
    // length byte @18 = hex-digit count for Normal/Enhanced (types 0/1), byte count for ARC4/AES128/AES256.
    const hex = (k.keyHex || '').replace(/[^0-9a-fA-F]/g, '').slice(0, 64);
    const bytes = Buffer.alloc(32, 0x00);
    Buffer.from(hex.length % 2 ? hex.slice(0, -1) : hex, 'hex').copy(bytes); bytes.copy(blob, o + 19);
    blob[o + 18] = k.keyType <= 1 ? hex.length : Math.floor(hex.length / 2);
  }
}

export interface CodeplugJson {
  radio: string; model: string; channelCount: number; versions: RadioVersions;
  settings: Settings; channels: Channel[]; zones: Zone[]; encryption: EncKey[]; radioIds: RadioIdEntry[]; contacts: Contact[]; rxGroups: RxGroup[]; quickText: QuickText[]; fm: FmPreset[]; oneTouch: OneTouch[]; vfoChannels: Channel[]; scans: ScanList[]; dmrBasic: DmrBasic; alarms: AlarmSys[]; dtmf: DtmfSys[]; dtmfSetting: DtmfSetting; vfoScan: VfoScan; fmSetting: FmSetting;
}

export function codeplugToJson(blob: Buffer): CodeplugJson {
  const channels = parseChannels(blob);
  return { radio: 'Ailunce HD2', model: radioModel(blob), channelCount: channels.length, versions: radioVersions(blob), settings: parseSettings(blob), channels, zones: parseZones(blob), encryption: parseEncryption(blob), radioIds: parseRadioIds(blob), contacts: parseContacts(blob), rxGroups: parseRxGroups(blob), quickText: parseQuickText(blob), fm: parseFm(blob), oneTouch: parseOneTouch(blob), vfoChannels: parseVfoChannels(blob), scans: parseScans(blob), dmrBasic: parseDmrBasic(blob), alarms: parseAlarms(blob), dtmf: parseDtmf(blob), dtmfSetting: parseDtmfSetting(blob), vfoScan: parseVfoScan(blob), fmSetting: parseFmSetting(blob) };
}
