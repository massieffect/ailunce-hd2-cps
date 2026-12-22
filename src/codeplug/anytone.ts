// Anytone D868/D878 (incl. D878UVII+, and the rebadged Radioddity GD-AT10G) RADIO-MEMORY codec.
//
// This is the format the RADIO stores over USB — ported from dmrconfig (OpenRTX fork)
// `anytone_ht.c` + `anytone_ht-map.h` (GPL). It is the route to 100% parity: Massi reads/writes
// the radio directly (like the CHIRP port for the BF-F8HP), rather than reverse-engineering the
// undocumented CPS `.rdt` FILE (that different, file-only layout lives in src/codeplug/rdt.ts and
// stays useful only for importing an existing .rdt).
//
// NOTE ON VALIDATION: faithful to dmrconfig, but NOT yet diffed against the user's own data — his
// ground-truth codeplugs are `.rdt` FILES (a different layout), so radio-memory bytes can only be
// confirmed against the real radio. Treat round-trip (parse→encode 0-diff) as the current proof;
// first hardware read is the real test (same posture as the BF-F8HP driver).
//
// Channel record = 64 bytes. See tools/ANYTONE_FORMAT.md for the full field map.
import type { Tone } from './hd2.js';

// ---- radio-memory addresses (left column of anytone_ht-map.h) ----
export const CH_BANK_BASE = 0x00800000;   // bank b (0..31) at CH_BANK_BASE + b*0x40000, 128 ch/bank, 64B each
export const CH_BANK_STEP = 0x00040000;
export const CH_STRIDE = 0x40;             // 64 bytes
export const NCHAN = 4000;
export const CH_BITMAP_ADDR = 0x024c1500;  // set bit = valid channel; 0x240 bytes
export const CH_BITMAP_LEN = 0x240;

export const CONTACT_BASE = 0x02680000;    // contact i at CONTACT_BASE + i*100
export const CONTACT_STRIDE = 100;
export const NCONTACTS = 10000;
export const CONTACT_BITMAP_ADDR = 0x02640000; // SET bit = INVALID (dmrconfig convention)
export const CONTACT_BITMAP_LEN = 0x500;

export const ZONE_NAME_BASE = 0x02540000;  // zone i name at +i*0x20, 16 ASCII
export const ZONE_NAME_STRIDE = 0x20;
export const NZONES = 250;

export const RADIOID_BASE = 0x02580000;    // radio-ID i at +i*0x20
export const RADIOID_STRIDE = 0x20;

export const SETTINGS_ADDR = 0x02500000;   // general settings, 0x640
export const SETTINGS_LEN = 0x640;

/** Radio-memory address of channel `i` (0-based). */
/** VFO A / VFO B live in channel slots 4000 / 4001 (0x00FC0800 / 0x00FC0840, ext +0x2000) — the OEM list's "VFO A"/"VFO B" rows. */
export const ANY_VFO_SLOT = 4000;
export function channelAddr(i: number): number {
  return CH_BANK_BASE + (i >> 7) * CH_BANK_STEP + (i & 127) * CH_STRIDE;
}

/** Read a validity bitmap: indices whose bit is SET (LSB-first within each byte). */
export function setBits(bitmap: Buffer, count: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) if ((bitmap[i >> 3] >> (i & 7)) & 1) out.push(i);
  return out;
}

// ---- CTCSS: index -> Hz (NCTCSS=51, index 51 = custom). From dmrconfig, verified vs our .rdt decode. ----
export const CTCSS_HZ = [62.5, 67.0, 69.3, 71.9, 74.4, 77.0, 79.7, 82.5, 85.4, 88.5, 91.5, 94.8,
  97.4, 100.0, 103.5, 107.2, 110.9, 114.8, 118.8, 123.0, 127.3, 131.8, 136.5, 141.3, 146.2, 151.4,
  156.7, 159.8, 162.2, 165.5, 167.9, 171.3, 173.8, 177.3, 179.9, 183.5, 186.2, 189.9, 192.8, 196.6,
  199.5, 203.5, 206.5, 210.7, 218.1, 225.7, 229.1, 233.6, 241.8, 250.3, 254.1];

const CUSTOM_CTCSS_IDX = 51;      // Anytone CTCSS byte value meaning "custom frequency" (qdmr CTCSS::customIndex)
const CUSTOM_CTCSS_OFF = 0x10;    // uint16 LE custom CTCSS freq ×10 (deci-Hz), shared by tx/rx
function ctcssIndexForHz(hz: number): number {
  let best = 0, bestErr = Infinity;
  for (let i = 0; i < CTCSS_HZ.length; i++) { const e = Math.abs(CTCSS_HZ[i] - hz); if (e < bestErr) { bestErr = e; best = i; } }
  return best;
}

// ---- DCS: u16 -> "D<octal>N/I". i=(v>>9)&1 inversion, a/b/c = octal digits. ----
function decodeDcs(v: number): Tone {
  const inv = (v >> 9) & 1, a = (v >> 6) & 7, b = (v >> 3) & 7, c = v & 7;
  const code = parseInt(`${a}${b}${c}`, 10);  // shown as the 3 octal digits, e.g. a=1,b=3,c=1 -> D131
  return inv ? { type: 'dcsI', code } : { type: 'dcsN', code };
}
function encodeDcs(code: number, inverted: boolean): number {
  const digits = String(code).padStart(3, '0');     // code is shown in octal digits (e.g. 131 -> a=1,b=3,c=1)
  const a = Number(digits[0]) & 7, b = Number(digits[1]) & 7, c = Number(digits[2]) & 7;
  return (inverted ? 1 << 9 : 0) | (a << 6) | (b << 3) | c;
}

// ---- channel ----
export interface AnytoneChannel {
  num: number;            // 1-based display number (position in valid list)
  index: number;          // 0-based radio slot
  name: string;
  rxMHz: number; txMHz: number;
  mode: number;           // 0 Analog / 1 Digital / 2 A+D / 3 D+A
  power: number;          // 0 Low / 1 Mid / 2 High / 3 Turbo
  wide: boolean;          // bandwidth: true=25k, false=12.5k
  rxOnly: boolean;        // TX prohibit
  rxTone: Tone; txTone: Tone;
  contactIndex: number;   // talkgroup (digital); 0xffff = none
  admit: number;          // 0 Always / 1 ChannelFree / 2 DiffColorCode / 3 SameColorCode
  colorCode: number;      // 0-15
  slot2: boolean;         // true = time slot 2
  scanListIndex: number;  // 0xff = none
  rxGroupIndex: number;   // RX group list, 0xff = none
  // --- OEM channel-edit fields (verified offsets) ---
  radioId: number;        // radio-ID index @0x18
  repeaterMode: number;   // DMR Mode: 0 Simplex / 1 Positive(+) / 2 Negative(−)  @0x08 bits6-7
  talkaround: boolean;    // @0x09 bit7
  callConfirm: boolean;   // Call Confirmation @0x09 bit6
  workAlone: boolean;     // @0x21 bit7
  rxAPRS: boolean;        // APRS RX @0x21 bit5
  smsConfirm: boolean;    // SMS Confirmation @0x21 bit1
  squelchMode: number;    // 0 Carrier / 1 CTCSS-DCS  @0x19 bit4
  optSignal: number;      // 0 Off / 1 DTMF / 2 2Tone / 3 5Tone  @0x1a bits4-5
  pttID: number;          // 0 Off / 1 Start / 2 End / 3 Both  @0x19 bits0-1
  dtmfID: number;         // @0x1f
  twoToneID: number;      // @0x1d (2-Tone encode / ID index)
  twoToneDecode: number;  // @0x12 (2-Tone decode index)
  fiveToneID: number;     // @0x1e
  autoScan: boolean;      // @0x34 bit4
  excludeRoaming: boolean;// @0x34 bit2 (bit set = excluded)
  dataAckDisable: boolean;// @0x34 bit3 (bit set = disabled)
  ranging: boolean;       // @0x34 bit0
  talkerAlias: boolean;   // Send Talker Alias @0x3b bit4
  // --- encryption + correction (main record) ---
  extendEncType: number;  // Extend Encryption: 0 AES / 1 ARC4  @0x3b bit5
  aesKeyIndex: number;    // AES Digital Encryption key (0 = Off)  @0x22
  arc4KeyIndex: number;   // ARC4 Encryption Code key (0 = Off)  @0x3d
  multipleKey: boolean;   // @0x3b bit0
  randomKey: boolean;     // @0x3b bit1
  smsForbid: boolean;     // SMS Forbid @0x3b bit2
  freqCorrection: number; // Correct Frequency [Hz]  @0x39 signed ×10
  reverse: boolean;       // Reverse (swap RX/TX) @0x09 bit4
  slotSuit: boolean;      // OEM "Slot Suit" @0x21 bit4 (OEM CSV-import + write capture 2026-12-21; was wrongly bit2 = DCDM)
  dmrMode?: number;       // OEM "DMR MODE": 0 DMO/simplex (0x34 b1 set) · 1 Repeater (0x34 b1 clear) · 2 DCDM/Double Slot (0x21 b2) · 3 DCDM TS split (0x21 b3)
  encEnhanced?: boolean;  // OEM "Digital Encryption" Normal/Enhanced Encryption @0x21 bit6
  aprsReportType?: number;   // APRS Report Type @0x35: Off / Analog / Digital
  anaAprsPtt?: number;       // Analog APRS PTT Mode @0x36: Off / Start Of Transmission / End Of Transmission
  digAprsPtt?: number;       // Digital APRS PTT Mode @0x37: Off / On
  digAprsReportCh?: number;  // Digital APRS Report Channel @0x38 (shown +1)
  anaAprsMute?: boolean;     // Ana Aprs Mute @0x3b bit3
  aprsReportFreq: number; // Analog APRS Report Freq index @0x3c
  txColorCode?: number;   // separate TX color code — lives in the channel EXTENSION element (ch+0x2000, @0x03)
  r5toneBot?: number;     // Custom CTCSS R5toneBot — extension @0x00
  r5toneEot?: number;     // Custom CTCSS R5ToneEot — extension @0x01
}
export const CHANNEL_EXT_OFFSET = 0x2000;   // extension element sits 0x2000 past the channel record
export const CHANNEL_EXT_TXCC = 0x03;       // TX color code within the extension
export const CHANNEL_EXT_R5BOT = 0x00, CHANNEL_EXT_R5EOT = 0x01;   // custom-CTCSS 5-tone bot/eot indices

// 8-digit big-endian BCD, 10 Hz units: 145.5 MHz -> bytes 14 55 00 00.
function bcdFreqToMHz(buf: Buffer, off: number): number {
  let digits = 0;
  for (let i = 0; i < 4; i++) { const b = buf[off + i]; const hi = b >> 4, lo = b & 0xf; if (hi > 9 || lo > 9) return 0; digits = digits * 100 + hi * 10 + lo; }
  return (digits * 10) / 1e6;  // 10 Hz units -> MHz
}
function mhzToBcdFreq(mhz: number): Buffer {
  const units = Math.round(mhz * 1e6 / 10);          // 10 Hz units
  const d = String(units).padStart(8, '0').slice(-8);
  const out = Buffer.alloc(4);
  for (let i = 0; i < 4; i++) out[i] = (Number(d[2 * i]) << 4) | Number(d[2 * i + 1]);
  return out;
}

function decodeRxTone(rec: Buffer): Tone {
  const flags = rec[9];
  if (flags & 0x01) return rec[11] === CUSTOM_CTCSS_IDX                              // rx_ctcss (index rec[11]; 51 = custom freq @0x10)
    ? { type: 'ctcss', hz: rec.readUInt16LE(CUSTOM_CTCSS_OFF) / 10, custom: true }
    : { type: 'ctcss', hz: CTCSS_HZ[rec[11]] ?? 67.0 };
  if (flags & 0x02) return decodeDcs(rec.readUInt16LE(14));                         // rx_dcs (dcs_receive @14)
  return { type: 'off' };
}
function decodeTxTone(rec: Buffer): Tone {
  const flags = rec[9];
  if (flags & 0x04) return rec[10] === CUSTOM_CTCSS_IDX                              // tx_ctcss (index rec[10]; 51 = custom freq @0x10)
    ? { type: 'ctcss', hz: rec.readUInt16LE(CUSTOM_CTCSS_OFF) / 10, custom: true }
    : { type: 'ctcss', hz: CTCSS_HZ[rec[10]] ?? 67.0 };
  if (flags & 0x08) return decodeDcs(rec.readUInt16LE(12));                         // tx_dcs (dcs_transmit @12)
  return { type: 'off' };
}

function chName(rec: Buffer): string {
  let s = '';
  for (let i = 0; i < 16; i++) { const c = rec[35 + i]; if (c === 0x00) break; if (c >= 0x20 && c < 0x7f) s += String.fromCharCode(c); }
  return s;   // keep leading/trailing spaces exactly as stored (the OEM shows them; trimming shifted " Kingman GMRS" on re-encode)
}

/** OEM DMR MODE from its three bits (OEM CSV decode of probe images, 2026-12-21). */
function dmrModeOf(rec: Buffer): number { return (rec[0x21] >> 3) & 1 ? 3 : (rec[0x21] >> 2) & 1 ? 2 : ((rec[0x34] >> 1) & 1) ? 0 : 1; }
export function parseAnytoneChannel(rec: Buffer, num: number, index: number): AnytoneChannel {
  const b8 = rec[8];
  const repMode = (b8 >> 6) & 3;   // 0 simplex / 1 TXpos / 2 TXneg
  const rxMHz = bcdFreqToMHz(rec, 0);
  const txOff = bcdFreqToMHz(rec, 4);   // stored as an OFFSET magnitude in repeater modes
  let txMHz = rxMHz;
  if (repMode === 1) txMHz = rxMHz + txOff;
  else if (repMode === 2) txMHz = rxMHz - txOff;
  else txMHz = txOff > 0 ? txOff : rxMHz;   // simplex: some images store absolute tx; fall back to rx
  return {
    num, index, name: chName(rec), rxMHz, txMHz,
    mode: b8 & 0x03,
    power: (b8 >> 2) & 0x03,
    wide: ((b8 >> 4) & 1) === 1,
    rxOnly: ((rec[9] >> 5) & 1) === 1,
    rxTone: decodeRxTone(rec),
    txTone: decodeTxTone(rec),
    contactIndex: rec.readUInt16LE(20),
    admit: rec[26] & 0x03,
    colorCode: rec[32] & 0x0f,
    slot2: (rec[33] & 0x01) === 1,
    scanListIndex: rec[27],
    rxGroupIndex: rec[28],
    radioId: rec[0x18],
    repeaterMode: repMode,
    talkaround: ((rec[9] >> 7) & 1) === 1,
    callConfirm: ((rec[9] >> 6) & 1) === 1,
    workAlone: ((rec[0x21] >> 7) & 1) === 1,
    rxAPRS: ((rec[0x21] >> 5) & 1) === 1,
    smsConfirm: ((rec[0x21] >> 1) & 1) === 1,
    squelchMode: (rec[0x19] >> 4) & 1,
    optSignal: (rec[0x1a] >> 4) & 3,
    pttID: rec[0x19] & 3,
    dtmfID: rec[0x1f],
    twoToneID: rec[0x1d],
    twoToneDecode: rec[0x12],
    fiveToneID: rec[0x1e],
    autoScan: ((rec[0x34] >> 4) & 1) === 1,
    excludeRoaming: ((rec[0x34] >> 2) & 1) === 1,
    dataAckDisable: ((rec[0x34] >> 3) & 1) === 1,
    ranging: ((rec[0x34] >> 0) & 1) === 1,
    talkerAlias: ((rec[0x3b] >> 4) & 1) === 1,
    extendEncType: (rec[0x3b] >> 5) & 1,
    aesKeyIndex: rec[0x22],
    arc4KeyIndex: rec[0x3d],
    multipleKey: ((rec[0x3b] >> 0) & 1) === 1,
    randomKey: ((rec[0x3b] >> 1) & 1) === 1,
    smsForbid: ((rec[0x3b] >> 2) & 1) === 1,
    freqCorrection: (((rec[0x39] << 24) >> 24)) * 10,
    reverse: ((rec[9] >> 4) & 1) === 1,
    slotSuit: ((rec[0x21] >> 4) & 1) === 1,
    dmrMode: dmrModeOf(rec),
    encEnhanced: ((rec[0x21] >> 6) & 1) === 1,
    aprsReportType: rec[0x35], anaAprsPtt: rec[0x36], digAprsPtt: rec[0x37], digAprsReportCh: rec[0x38],
    anaAprsMute: ((rec[0x3b] >> 3) & 1) === 1,
    aprsReportFreq: rec[0x3c],
  };
}

/** Overlay an edited channel onto its original 64-byte record (raw-baseline: unedited bytes pass through). */
export function encodeAnytoneChannel(orig: Buffer, c: AnytoneChannel): Buffer {
  const rec = Buffer.from(orig.subarray(0, 64));
  // frequency + DMR-mode (repeater offset direction, editable).
  const repMode = (c.repeaterMode ?? ((rec[8] >> 6) & 3)) & 3;
  mhzToBcdFreq(c.rxMHz).copy(rec, 0);
  let txField = c.txMHz;                                     // simplex (repMode 0): absolute TX frequency…
  // …except a simplex TX==RX channel whose field is 0 keeps 0: the OEM's new-channel default stores offset 0 and the OEM
  // preserves either form (his radio holds absolute TX on older channels, 0 on OEM-created ones)
  if (repMode === 0 && Math.abs(c.txMHz - c.rxMHz) < 1e-6 && rec.readUInt32BE(4) === 0) txField = 0;
  if (repMode === 1) txField = Math.abs(c.txMHz - c.rxMHz);  // +offset
  else if (repMode === 2) txField = Math.abs(c.rxMHz - c.txMHz);  // -offset
  mhzToBcdFreq(txField).copy(rec, 4);
  // byte 8: mode / power / bandwidth / repeater-mode
  rec[8] = (c.mode & 0x03) | ((c.power & 0x03) << 2) | ((c.wide ? 1 : 0) << 4) | ((repMode & 3) << 6);
  // byte 9: tone-enable bits (0x0f) + reverse (0x10) + rx_only (0x20) + call_confirm (0x40) + talkaround (0x80).
  let f9 = c.reverse ? 0x10 : 0;
  if (c.rxTone.type === 'ctcss') { f9 |= 0x01; if (c.rxTone.custom) { rec[11] = CUSTOM_CTCSS_IDX; rec.writeUInt16LE(Math.round(c.rxTone.hz * 10) & 0xffff, CUSTOM_CTCSS_OFF); } else rec[11] = ctcssIndexForHz(c.rxTone.hz); }
  else if (c.rxTone.type === 'dcsN' || c.rxTone.type === 'dcsI') { f9 |= 0x02; rec.writeUInt16LE(encodeDcs(c.rxTone.code, c.rxTone.type === 'dcsI'), 14); }
  if (c.txTone.type === 'ctcss') { f9 |= 0x04; if (c.txTone.custom) { rec[10] = CUSTOM_CTCSS_IDX; rec.writeUInt16LE(Math.round(c.txTone.hz * 10) & 0xffff, CUSTOM_CTCSS_OFF); } else rec[10] = ctcssIndexForHz(c.txTone.hz); }
  else if (c.txTone.type === 'dcsN' || c.txTone.type === 'dcsI') { f9 |= 0x08; rec.writeUInt16LE(encodeDcs(c.txTone.code, c.txTone.type === 'dcsI'), 12); }
  if (c.rxOnly) f9 |= 0x20;
  if (c.callConfirm) f9 |= 0x40;
  if (c.talkaround) f9 |= 0x80;
  rec[9] = f9;
  rec.writeUInt16LE(c.contactIndex & 0xffff, 20);
  rec[0x18] = c.radioId & 0xff;                                          // radio ID index
  rec[0x19] = (rec[0x19] & ~0x13) | (c.pttID & 0x03) | (c.squelchMode ? 0x10 : 0);   // pttID bits0-1, squelch mode bit4
  rec[26] = (rec[26] & ~0x33) | (c.admit & 0x03) | ((c.optSignal & 0x03) << 4);      // 0x1a: admit bits0-1, optional-signal bits4-5
  rec[27] = c.scanListIndex & 0xff;
  rec[28] = c.rxGroupIndex & 0xff;
  rec[0x1d] = c.twoToneID & 0xff; rec[0x1e] = c.fiveToneID & 0xff; rec[0x1f] = c.dtmfID & 0xff;
  rec[0x12] = c.twoToneDecode & 0xff;   // 2-Tone decode index
  rec[32] = (rec[32] & ~0x0f) | (c.colorCode & 0x0f);
  const prevMode = dmrModeOf(rec);
  rec[33] = (rec[33] & ~0xb3) | (c.slot2 ? 0x01 : 0) | (c.smsConfirm ? 0x02 : 0) | (c.slotSuit ? 0x10 : 0) | (c.rxAPRS ? 0x20 : 0) | (c.workAlone ? 0x80 : 0);  // 0x21 (b2/b3 = DMR MODE, b6 = enc type)
  if (c.encEnhanced !== undefined) rec[33] = (rec[33] & ~0x40) | (c.encEnhanced ? 0x40 : 0);
  if (c.dmrMode !== undefined && c.dmrMode !== prevMode) {   // OEM write capture: Repeater clears 0x34 b1; DCDM sets 0x21 b2; TS split sets 0x21 b3
    rec[33] &= ~0x0c; rec[0x34] |= 0x02;
    if (c.dmrMode === 1) rec[0x34] &= ~0x02; else if (c.dmrMode === 2) rec[33] |= 0x04; else if (c.dmrMode === 3) rec[33] |= 0x08;
  }
  rec[0x34] = (rec[0x34] & ~0x1d) | (c.ranging ? 0x01 : 0) | (c.excludeRoaming ? 0x04 : 0) | (c.dataAckDisable ? 0x08 : 0) | (c.autoScan ? 0x10 : 0);
  // 0x3b: multipleKey(0) randomKey(1) sms(2) [mute@3 kept] talkerAlias(4) extendEncType(5)
  rec[0x3b] = (rec[0x3b] & ~0x37) | (c.multipleKey ? 0x01 : 0) | (c.randomKey ? 0x02 : 0) | (c.smsForbid ? 0x04 : 0) | (c.talkerAlias ? 0x10 : 0) | (c.extendEncType ? 0x20 : 0);
  rec[0x22] = c.aesKeyIndex & 0xff;                                     // AES key index
  rec[0x39] = Math.round((c.freqCorrection || 0) / 10) & 0xff;         // signed freq correction (×10 Hz)
  rec[0x3d] = c.arc4KeyIndex & 0xff;                                    // ARC4 key index
  rec[0x3c] = c.aprsReportFreq & 0xff;                                  // Analog APRS Report Freq index
  if (c.aprsReportType !== undefined) rec[0x35] = c.aprsReportType & 0xff;
  if (c.anaAprsPtt !== undefined) rec[0x36] = c.anaAprsPtt & 0xff;
  if (c.digAprsPtt !== undefined && (c.digAprsPtt !== 0) !== (rec[0x37] !== 0)) rec[0x37] = c.digAprsPtt ? 1 : 0;   // OEM shows any non-0 as On — keep the radio's byte unless toggled
  if (c.digAprsReportCh !== undefined) rec[0x38] = c.digAprsReportCh & 0xff;
  if (c.anaAprsMute !== undefined) rec[0x3b] = (rec[0x3b] & ~0x08) | (c.anaAprsMute ? 0x08 : 0);
  // name[16] @35, zero-filled
  const nm = Buffer.alloc(16, 0x00);
  Buffer.from((c.name || '').replace(/[^\x20-\x7e]/g, '').slice(0, 16), 'ascii').copy(nm);
  nm.copy(rec, 35);
  return rec;
}

/**
 * Encode the per-channel EXTENSION element (ch + 0x2000): currently only the separate TX color
 * code at 0x03. Raw-baseline — every other extension byte (5-tone bot/eot etc.) passes through
 * untouched. `orig` must be the 64-byte extension record read from the radio.
 */
export function encodeAnytoneChannelExt(orig: Buffer, c: AnytoneChannel): Buffer {
  const rec = Buffer.from(orig.subarray(0, 64));
  rec[CHANNEL_EXT_TXCC] = (c.txColorCode ?? c.colorCode) & 0x0f;   // default TX CC = RX CC when unset
  if (c.r5toneBot != null) rec[CHANNEL_EXT_R5BOT] = c.r5toneBot & 0xff;   // custom-CTCSS 5-tone bot/eot
  if (c.r5toneEot != null) rec[CHANNEL_EXT_R5EOT] = c.r5toneEot & 0xff;
  return rec;
}

// ---- shared helpers for the structured record types ----
function asciiAt(buf: Buffer, off: number, len: number): string {
  let s = '';
  for (let i = 0; i < len; i++) { const c = buf[off + i]; if (c === 0x00 || c === 0xff) break; if (c >= 0x20 && c < 0x7f) s += String.fromCharCode(c); }
  return s;   // stored spaces kept (round-trip byte-exact)
}
function writeAscii(buf: Buffer, off: number, len: number, s: string): void {
  buf.fill(0x00, off, off + len);
  Buffer.from((s || '').replace(/[^\x20-\x7e]/g, '').slice(0, len), 'ascii').copy(buf, off);
}
// id[4] BCD, 8 digits MSD-first.
function bcdId(buf: Buffer, off: number): number { let id = 0; for (let i = 0; i < 4; i++) { const b = buf[off + i]; id = id * 100 + (b >> 4) * 10 + (b & 0xf); } return id; }
function writeBcdId(buf: Buffer, off: number, id: number): void {
  const d = String(Math.max(0, Math.min(99999999, Math.floor(id)))).padStart(8, '0');
  for (let i = 0; i < 4; i++) buf[off + i] = (Number(d[2 * i]) << 4) | Number(d[2 * i + 1]);
}

// ---- contact (100 bytes) ----
export interface AnytoneContact { index: number; type: number; name: string; id: number; alert: number; }
export function parseAnytoneContact(rec: Buffer, index: number): AnytoneContact {
  return { index, type: rec[0], name: asciiAt(rec, 1, 16), id: bcdId(rec, 35), alert: rec[39] };
}
export function encodeAnytoneContact(orig: Buffer, c: AnytoneContact): Buffer {
  const rec = Buffer.from(orig.subarray(0, 100));
  rec[0] = c.type & 0xff; writeAscii(rec, 1, 16, c.name); writeBcdId(rec, 35, c.id); rec[39] = c.alert & 0xff;
  return rec;
}

// ---- radio ID (32 bytes): id[4] BCD @0, name[16] @5 ----
export const NRADIOID = 250;
export function radioIdAddr(i: number): number { return RADIOID_BASE + i * RADIOID_STRIDE; }
export interface AnytoneRadioId { index: number; id: number; name: string; }
export function parseAnytoneRadioId(rec: Buffer, index: number): AnytoneRadioId { return { index, id: bcdId(rec, 0), name: asciiAt(rec, 5, 16) }; }
export function encodeAnytoneRadioId(orig: Buffer, r: AnytoneRadioId): Buffer {
  const rec = Buffer.from(orig.subarray(0, 32)); writeBcdId(rec, 0, r.id); writeAscii(rec, 5, 16, r.name); return rec;
}

// ---- zones: name (32B @ZONE_NAME_BASE+i*32) + member list (u16[256] @ZONE_LIST_BASE+i*512, 0xffff=end) ----
export const ZONE_LIST_BASE = 0x01000000;
export const ZONE_LIST_STRIDE = 0x200;   // 512 bytes = 256 u16 channel indices
export const ZSL_BITMAP_ADDR = 0x024c1300;    // zones at region+0, scanlists at region+0x40 (SET bit = valid)
export const ZSL_BITMAP_LEN = 0x80;
export const ZONE_BIT_OFF = 0x00;
export const SCANL_BIT_OFF = 0x40;
export function zoneNameAddr(i: number): number { return ZONE_NAME_BASE + i * ZONE_NAME_STRIDE; }
export function zoneListAddr(i: number): number { return ZONE_LIST_BASE + i * ZONE_LIST_STRIDE; }
// Zone-hide bitmap (Tool > Zone Hide Operation): one bit per zone, SET = hidden on the radio's zone menu.
// Verified on HW (GD-AT10G): offset from qdmr D878 (hiddenZoneBitmap), all-zero = every zone visible.
export const ZONE_HIDDEN_BITMAP = 0x024c1360;
export const ZONE_HIDDEN_LEN = 0x20;   // 250 zones -> 32 bytes
export function isZoneHidden(bm: Buffer, i: number): boolean { return ((bm[i >> 3] ?? 0) >> (i & 7) & 1) === 1; }
/** Rebuild the 32-byte hidden-zone bitmap over the raw baseline; only flips the bit for each given zone. */
export function encodeZoneHidden(orig: Buffer, zones: Array<{ index: number; hidden?: boolean }>): Buffer {
  const bm = Buffer.from(orig.subarray(0, ZONE_HIDDEN_LEN));
  for (const z of zones) { const byte = z.index >> 3, bit = 1 << (z.index & 7); if (z.hidden) bm[byte] |= bit; else bm[byte] &= ~bit; }
  return bm;
}
export interface AnytoneZone { index: number; name: string; members: number[]; hidden?: boolean; aPos?: number; bPos?: number; }  // members = 0-based channel indices; aPos/bPos = OEM Zone "A/B Channel" (position within members)
// OEM Zone page "A Channel / B Channel": general-settings region +0x100 (A) / +0x300 (B), one u16 per zone (256 entries each),
// value = POSITION within that zone's member list (OEM-verified 2026-12-21: zone 2 A=1→MURS4-2D, B=0→MURS4-1D).
export const ZONE_A_OFF = 0x100, ZONE_B_OFF = 0x300;
/** D878 extended settings element (qdmr ExtendedSettingsElement) — Talk Alias lives in its first 0x20 bytes. */
export const EXT_SETTINGS_BASE = 0x02501400, EXT_SETTINGS_LEN = 0x80;
/** The OEM CPS 3.06 default for a NEW channel (fake-radio capture 2026-12-21: "Channel 1", 440.000 MHz, D-Digital, High, 12.5K,
 *  contact 0, radio ID 0, CC 1, slot 1, custom CTCSS 251.1) and its extension record (TX CC 1). Massi-created channels are
 *  encoded over these — never over whatever a freed slot still holds. */
export const OEM_NEW_CHANNEL = Buffer.from('44000000000000000900000011001100cf09000000000000000000ffff0000000100004368616e6e656c20310000000000000000020000000000000000000000', 'hex');
export const OEM_NEW_CHANNEL_EXT = Buffer.from('00000001' + '00'.repeat(60), 'hex');
// Structural bitmaps / tables the OEM maintains on every add/delete (fake-radio OEM write captures 2026-12-21):
export const RADIOID_BIT_OFF = 0x20;                             // radio-ID bitmap = ZSL region +0x20 (0x024C1320), SET = present
export const GLIST_BITMAP = 0x025c0b10, GLIST_BITMAP_LEN = 0x20; // talk-group (RX group call) list bitmap, SET = present
export const CONTACT_INDEX_BASE = 0x02600000;                    // u32 contact slot per present contact (dense), 0xFFFFFFFF after
export const CONTACT_IDTABLE_878 = 0x04800000;                   // D878UV2 contact ID map: 8B entries [enc u32 LE][slot u32 LE], sorted by enc
/** OEM contact-map key: packed-BCD DMR ID shifted left 1, bit0 = group call (Anytone type 1 Group / 2 All). */
export function contactMapKey(id: number, type: number): number {
  let bcd = 0, mul = 1, v = Math.max(0, Math.floor(id));
  for (let k = 0; k < 8; k++) { bcd += (v % 10) * mul; v = Math.floor(v / 10); mul *= 16; }
  return (bcd * 2 + (type === 1 || type === 2 ? 1 : 0)) >>> 0;
}
export function parseAnytoneZoneList(listRec: Buffer): number[] {
  const out: number[] = [];
  for (let i = 0; i < 256; i++) { const v = listRec.readUInt16LE(i * 2); if (v === 0xffff) break; out.push(v); }
  return out;
}
export function encodeAnytoneZoneList(members: number[]): Buffer {
  const out = Buffer.alloc(ZONE_LIST_STRIDE, 0xff);
  for (let i = 0; i < Math.min(members.length, 256); i++) out.writeUInt16LE(members[i] & 0xffff, i * 2);
  return out;
}
export function encodeAnytoneZoneName(orig: Buffer, name: string): Buffer {
  const rec = Buffer.from(orig.subarray(0, ZONE_NAME_STRIDE)); writeAscii(rec, 0, 16, name); return rec;
}

// ---- grouplist (RX group / talkgroup list, 320B): member u32[64] @0 (0-based contact idx, 0xffffffff=empty), name[35] @256 ----
export const GLIST_BASE = 0x02980000;
export const GLIST_STRIDE = 0x200;        // records are 320B but spaced 512B apart
export const NGLIST = 250;
export function grouplistAddr(i: number): number { return GLIST_BASE + i * GLIST_STRIDE; }
export interface AnytoneGroupList { index: number; name: string; members: number[]; }  // members = 0-based contact indices
export function parseAnytoneGroupList(rec: Buffer, index: number): AnytoneGroupList {
  const members: number[] = [];
  for (let i = 0; i < 64; i++) { const v = rec.readUInt32LE(i * 4); if (v === 0xffffffff) break; members.push(v); }
  return { index, name: asciiAt(rec, 256, 35), members };
}
export function encodeAnytoneGroupList(orig: Buffer, g: AnytoneGroupList): Buffer {
  const rec = Buffer.from(orig.subarray(0, 320));
  for (let i = 0; i < 64; i++) rec.writeUInt32LE(i < g.members.length ? (g.members[i] >>> 0) : 0xffffffff, i * 4);
  writeAscii(rec, 256, 35, g.name);
  return rec;
}

// ---- scanlist (192B): see struct. Addressed 16-per-0x40000-block. ----
export const SCANL_BASE = 0x01080000;
export const NSCANL = 250;
export function scanlistAddr(i: number): number { return SCANL_BASE + (i >> 4) * 0x40000 + (i & 15) * 0x200; }
// Scan-list record (192B) — offsets verified against qdmr ScanListElement AND dmrconfig scanlist_t:
//   priSelect@1 (0=Off,1=Pri1,2=Pri2,3=Pri1+2), priCh1@2 / priCh2@4 (u16: 0=Current, 0xFFFF=Off, else 1-based ch),
//   lookBackA@6, lookBackB@8, dropout@10, dwell@12 (u16, raw radio units), revert@14 (u8 0..7), name@15(16), members@32(u16×50).
export interface AnytoneScanList { index: number; name: string; members: number[]; priCh1: number; priCh2: number; priSelect?: number; lookBackA?: number; lookBackB?: number; dropout?: number; dwell?: number; revert?: number; }
export function parseAnytoneScanList(rec: Buffer, index: number): AnytoneScanList {
  const members: number[] = [];
  for (let i = 0; i < 50; i++) { const v = rec.readUInt16LE(32 + i * 2); if (v === 0xffff) break; members.push(v); }
  return { index, name: asciiAt(rec, 15, 16), members,
    priSelect: rec[1], priCh1: rec.readUInt16LE(2), priCh2: rec.readUInt16LE(4),
    lookBackA: rec.readUInt16LE(6), lookBackB: rec.readUInt16LE(8), dropout: rec.readUInt16LE(10), dwell: rec.readUInt16LE(12), revert: rec[14] };
}
export function encodeAnytoneScanList(orig: Buffer, s: AnytoneScanList): Buffer {
  const rec = Buffer.from(orig.subarray(0, 192));
  writeAscii(rec, 15, 16, s.name);
  rec.writeUInt16LE(s.priCh1 & 0xffff, 2); rec.writeUInt16LE(s.priCh2 & 0xffff, 4);
  if (s.priSelect != null) rec[1] = s.priSelect & 0xff;                       // guarded: undefined keeps the raw baseline byte
  if (s.lookBackA != null) rec.writeUInt16LE(s.lookBackA & 0xffff, 6);
  if (s.lookBackB != null) rec.writeUInt16LE(s.lookBackB & 0xffff, 8);
  if (s.dropout != null) rec.writeUInt16LE(s.dropout & 0xffff, 10);
  if (s.dwell != null) rec.writeUInt16LE(s.dwell & 0xffff, 12);
  if (s.revert != null) rec[14] = s.revert & 0xff;
  for (let i = 0; i < 50; i++) rec.writeUInt16LE(i < s.members.length ? (s.members[i] & 0xffff) : 0xffff, 32 + i * 2);
  return rec;
}

// ================= ANALOG SIGNALING (DTMF / 2-Tone / 5-Tone) =================
// Layouts + encodings HARDWARE-VALIDATED 2026-11-29 on a GD-AT10G (878S): DTMF "Maximus"=001 / "Heather"=002;
// 2-Tone 321.7/928.1 Hz; 5-Tone ZVEI1 "123456789abcde". Encodings cross-checked vs qdmr anytone_codeplug.cc.
const DTMF_TAB = '0123456789ABCD*#'; // nibble -> digit
export const DTMF_BASE = 0x02940000, DTMF_STRIDE = 0x18, DTMF_COUNT = 128, DTMF_BYTEMAP = 0x02900100;
/** Analog Address Book LIST ORDER @0x02900000: u8 record slot per list position, 0xFF = end. The OEM reads entries through it and
 *  writes it with every address-book change (OEM write capture w_ab1: one entry → 00 FF…); without it the OEM shows FFFF / blank. */
export const DTMF_INDEX = 0x02900000;
// DTMF Settings (Analog > DTMF Setting dialog) — single 0x50 element @0x024C1080 (qdmr DTMFSettingsElement).
// Field byte offsets from qdmr; enum/interval encodings + defaults filled from qdmr .cc (see dtmfSettings codec below).
export const DTMFSET_BASE = 0x024c1080, DTMFSET_LEN = 0x50;
export const TWOTONE_BASE = 0x024c1100, TWOTONE_STRIDE = 0x10, TWOTONE_COUNT = 24, TWOTONE_BITMAP = 0x024c1280;
export const FIVETONE_BASE = 0x024c0000, FIVETONE_STRIDE = 0x20, FIVETONE_COUNT = 100, FIVETONE_BITMAP = 0x024c0c80;
// Signaling SETTINGS dialogs (single elements, factory-uninitialized=all-0xFF, qdmr clear()=0x00):
export const TWOTONESET_BASE = 0x024c1290, TWOTONESET_LEN = 0x10;   // qdmr TwoToneSettingsElement
export const FIVETONESET_BASE = 0x024c1000, FIVETONESET_LEN = 0x80; // qdmr FiveToneSettingsElement
// Auto Repeater Offset Frequency list (Common > Auto Repeater Offset Frequency) — qdmr RepeaterOffsetListElement.
// 250 entries × 4-byte frequency @0x024C2000; freq encoding filled from qdmr .cc. Empty entry = 0xFFFFFFFF.
export const OFFSETFREQ_BASE = 0x024c2000, OFFSETFREQ_STRIDE = 4, OFFSETFREQ_COUNT = 250, OFFSETFREQ_LEN = 0x3f0;
// qdmr RepeaterOffsetListElement (commit fb9c96a): each entry = LE uint32, value = Hz/10, so MHz = V/100000.
// Empty entry = 0x00000000 (factory region may be 0xFFFFFFFF/uninitialized); write rebuilds the table densely.
export function parseAnytoneOffsetFreqs(region: Buffer): number[] {
  const out: number[] = [];
  for (let i = 0; i < OFFSETFREQ_COUNT; i++) { const v = region.readUInt32LE(i * OFFSETFREQ_STRIDE) >>> 0; if (v === 0 || v === 0xffffffff) continue; out.push(v / 100000); }
  return out;
}
export function encodeAnytoneOffsetFreqs(freqs: number[]): Buffer {
  const region = Buffer.alloc(OFFSETFREQ_LEN, 0x00);   // qdmr clear() = 0x00; dense rebuild
  freqs.forEach((mhz, i) => { if (i < OFFSETFREQ_COUNT) region.writeUInt32LE((Math.round((mhz || 0) * 100000) >>> 0), i * OFFSETFREQ_STRIDE); });
  return region;
}

// ---- Hot Key / One-Touch (Common > Hot Key) — qdmr HotKeySettingsElement @0x025C0500.
// 18 entries × 0x30 (stride is HotKeyElement::size()=0x30; qdmr's betweenHotKeySettings is a known bug).
// Per entry: type@0 (0=Call,1=Menu, 0xFF=factory/none); menuItem@1 (1..8); callType@2 (0=Analog,1=Digital);
// digiCallType@3 (0xff=Off,0=Group,1=Private,2=All,3=HotText,4=CallTip,5=Status); contactIndex@4 u32-LE
// (0xffffffff=unset); messageIndex@8 u8 (0xff=unset). A "none" entry is left all-0xFF (factory form).
export const HOTKEY_BASE = 0x025c0500, HOTKEY_STRIDE = 0x30, HOTKEY_COUNT = 18, HOTKEY_LEN = 0x360;
// Prefabricated SMS (Digital > Prefabricated SMS) — qdmr: 100 messages, 8 per bank, text in MessageElement (0x100,
// ASCII @0). Banks @0x02140000, 0x40000 apart; presence bytemap @0x01640800. Address formula + bytemap polarity
// confirmed from qdmr .cc before building parse/encode.
export const SMS_BANKS = 0x02140000, SMS_BANK_STRIDE = 0x40000, SMS_PER_BANK = 8, SMS_MSG_STRIDE = 0x100;
export const SMS_BYTEMAP = 0x01640800, SMS_BYTEMAP_LEN = 0x90, SMS_INDEX_BASE = 0x01640000, SMS_INDEX_STRIDE = 0x10, SMS_COUNT = 100, SMS_MAX_LEN = 99;
// Verified from qdmr d868uv_codeplug.cc (commit fb9c96a): message N text @ banks+(N/8)*0x40000+(N%8)*0x100 (NO +0x800),
// 99 ASCII + 0x00 term. Presence bytemap is INVERTED: 0x00 = present, 0xff = empty. Index list = display order only.
export function smsMsgAddr(n: number): number { return SMS_BANKS + Math.floor(n / SMS_PER_BANK) * SMS_BANK_STRIDE + (n % SMS_PER_BANK) * SMS_MSG_STRIDE; }
export interface AnytoneSms { index: number; text: string; }
export function parseSmsText(block: Buffer): string { let s = ''; for (let i = 0; i < SMS_MAX_LEN; i++) { const b = block[i]; if (b === 0x00) break; if (b >= 0x20 && b < 0x7f) s += String.fromCharCode(b); } return s; }
export function encodeSmsText(text: string): Buffer { const block = Buffer.alloc(SMS_MSG_STRIDE, 0x00); Buffer.from((text || '').replace(/[^\x20-\x7e]/g, '').slice(0, SMS_MAX_LEN), 'ascii').copy(block, 0); return block; }
export function smsPresent(bytemap: Buffer, n: number): boolean { return bytemap[n] === 0x00; }   // inverted
export function encodeSmsBytemap(count: number): Buffer { const bm = Buffer.alloc(SMS_BYTEMAP_LEN, 0xff); for (let i = 0; i < Math.min(count, SMS_COUNT); i++) bm[i] = 0x00; return bm; }
// qdmr-exact message index list: each element cleared to next=0xff index=0xff, then present i gets index=i and i-1 also index=i.
export function encodeSmsIndex(count: number): Buffer {
  const idx = Buffer.alloc(SMS_COUNT * SMS_INDEX_STRIDE, 0x00);
  for (let i = 0; i < SMS_COUNT; i++) { idx[i * SMS_INDEX_STRIDE + 0x02] = 0xff; idx[i * SMS_INDEX_STRIDE + 0x03] = 0xff; }
  for (let i = 0; i < Math.min(count, SMS_COUNT); i++) { idx[i * SMS_INDEX_STRIDE + 0x03] = i & 0xff; if (i > 0) idx[(i - 1) * SMS_INDEX_STRIDE + 0x03] = i & 0xff; }
  return idx;
}

/** OEM Prefabricated SMS = 100 FIXED SLOTS (OEM write capture 2026-12-21: deleting row 2 set bytemap[1]=0xFF, kept its text,
 *  and re-pointed entry 0's next pointer 1→2). Index entry (16 B): [+2] = next present slot (0xFF = last), [+3] = own slot.
 *  `texts` = 100 strings ('' = empty slot). Bytes past slot 99 of the bytemap and entries of absent slots keep the radio's bytes. */
export function encodeSmsSlots(prevBm: Buffer, prevIdx: Buffer, texts: string[]): { bytemap: Buffer; index: Buffer } {
  const bytemap = Buffer.from(prevBm.subarray(0, SMS_BYTEMAP_LEN)), index = Buffer.from(prevIdx.subarray(0, SMS_COUNT * SMS_INDEX_STRIDE));
  const present: number[] = [];
  for (let n = 0; n < SMS_COUNT; n++) { const on = !!texts[n]; bytemap[n] = on ? 0x00 : 0xff; if (on) present.push(n); }
  present.forEach((n, j) => {
    const o = n * SMS_INDEX_STRIDE;
    if (prevBm[n] !== 0x00) index.fill(0x00, o, o + SMS_INDEX_STRIDE);   // newly present entry
    index[o + 2] = j + 1 < present.length ? present[j + 1] : 0xff; index[o + 3] = n;
  });
  return { bytemap, index };
}
// ---- Status Messages (Digital) — qdmr StatusMessagesElement @0x025C0100 (single 0x400 region), 32 msgs × 0x20,
// text @slot+0, max 32 chars ASCII. Regular bitmap @0x025C0B00 (SET=present); factory 0xFF = uninitialized. ----
export const STATUSMSG_BASE = 0x025c0100, STATUSMSG_STRIDE = 0x20, STATUSMSG_COUNT = 32, STATUSMSG_LEN = 0x400, STATUSMSG_MAXLEN = 32;
export const STATUSMSG_BITMAP = 0x025c0b00, STATUSMSG_BITMAP_LEN = 0x10;
/** OEM "Hot Key Set ▸ State Information": 32 FIXED slots (OEM probe 2026-12-21: slot 2 shows in row 3 with row 2 empty).
 *  Returns 32 strings ('' = empty slot). Empty slot = 32 × 0x00 and its bitmap bit clear (OEM write capture). */
export function parseStatusMsgs(region: Buffer, bitmap: Buffer): string[] {
  const out: string[] = Array(STATUSMSG_COUNT).fill('');
  if (bitmap.subarray(0, STATUSMSG_BITMAP_LEN).every((b) => b === 0xff)) return out;   // uninitialized
  for (let n = 0; n < STATUSMSG_COUNT; n++) {
    if (!((bitmap[n >> 3] >> (n & 7)) & 1)) continue;
    let s = ''; for (let i = 0; i < STATUSMSG_MAXLEN; i++) { const c = region[n * STATUSMSG_STRIDE + i]; if (c === 0x00 || c === 0xff) break; if (c >= 0x20 && c < 0x7f) s += String.fromCharCode(c); }
    out[n] = s;
  }
  return out;
}
export function encodeStatusMsgRegion(msgs: string[]): Buffer {
  const region = Buffer.alloc(STATUSMSG_LEN, 0x00);
  msgs.slice(0, STATUSMSG_COUNT).forEach((m, n) => { Buffer.from((m || '').replace(/[^\x20-\x7e]/g, '').slice(0, STATUSMSG_MAXLEN), 'ascii').copy(region, n * STATUSMSG_STRIDE); });
  return region;
}
export function encodeStatusMsgBitmap(msgs: string[]): Buffer {
  const bm = Buffer.alloc(STATUSMSG_BITMAP_LEN, 0x00);
  msgs.slice(0, STATUSMSG_COUNT).forEach((m, i) => { if (m) bm[i >> 3] |= 1 << (i & 7); });
  return bm;
}

// ---- Alarm Setting (Common > Alarm Setting) — qdmr AlarmSettingElement @0x024C1400 (0x20) + extension @0x024C1440.
// Container: AnalogAlarm @+0x00 (0x0a), DigitalAlarm @+0x0a (0x0c). Durations = raw seconds; digital voice/area
// broadcast = minutes stored as (minutes-1); channelIsSelected 1=current channel / 0=use u16-le channelIndex.
// qdmr clear() = sub-elements memset 0x00 then channelIsSelected=1. Factory region is all-0xFF (uninitialized).
export const ALARM_BASE = 0x024c1400, ALARM_LEN = 0x20, ALARMEXT_BASE = 0x024c1440, ALARMEXT_LEN = 0x30;
export interface AnytoneAlarm {
  anAction: number; anEncType: number; anEmergencyIndex: number; anDurationSec: number; anTxSec: number; anRxSec: number;
  anChannelSelected: boolean; anChannelIndex: number; anRepetitions: number;
  digAction: number; digDurationSec: number; digTxSec: number; digRxSec: number; digChannelSelected: boolean; digChannelIndex: number;
  digRepetitions: number; digVoiceMin: number; digAreaMin: number; digVox: boolean; digRxAlarm: boolean;
  callType: number; destination: number;
}
function alarmDefaults(): AnytoneAlarm {
  return { anAction: 0, anEncType: 0, anEmergencyIndex: 0, anDurationSec: 0, anTxSec: 0, anRxSec: 0, anChannelSelected: true, anChannelIndex: 0, anRepetitions: 0,
    digAction: 0, digDurationSec: 0, digTxSec: 0, digRxSec: 0, digChannelSelected: true, digChannelIndex: 0, digRepetitions: 0, digVoiceMin: 1, digAreaMin: 1, digVox: false, digRxAlarm: false, callType: 0, destination: 0 };
}
export function alarmUninit(rec: Buffer): boolean { return rec.length >= ALARM_LEN && rec.subarray(0, ALARM_LEN).every((b) => b === 0xff); }
function bcd8beId(buf: Buffer, off: number): number { let v = 0; for (let i = 0; i < 4; i++) { const hi = buf[off + i] >> 4, lo = buf[off + i] & 0xf; if (hi > 9 || lo > 9) return 0; v = v * 100 + hi * 10 + lo; } return v; }
function writeBcd8beId(buf: Buffer, off: number, val: number): void { const s = Math.max(0, Math.min(99999999, val | 0)).toString().padStart(8, '0'); for (let i = 0; i < 4; i++) buf[off + i] = (parseInt(s[i * 2], 10) << 4) | parseInt(s[i * 2 + 1], 10); }
export function parseAnytoneAlarm(rec: Buffer, ext: Buffer): AnytoneAlarm {
  if (alarmUninit(rec)) { const d = alarmDefaults(); if (ext.length >= 0x24 && !ext.subarray(0, ALARMEXT_LEN).every((b) => b === 0xff)) { d.callType = ext[0]; d.destination = bcd8beId(ext, 0x23); } return d; }
  const a = 0x00, g = 0x0a;
  return {
    anAction: rec[a + 0x00], anEncType: rec[a + 0x01], anEmergencyIndex: rec[a + 0x02], anDurationSec: rec[a + 0x03], anTxSec: rec[a + 0x04], anRxSec: rec[a + 0x05],
    anChannelSelected: !!rec[a + 0x08], anChannelIndex: rec.readUInt16LE(a + 0x06), anRepetitions: rec[a + 0x09],
    digAction: rec[g + 0x00], digDurationSec: rec[g + 0x01], digTxSec: rec[g + 0x02], digRxSec: rec[g + 0x03], digChannelSelected: !!rec[g + 0x06], digChannelIndex: rec.readUInt16LE(g + 0x04),
    digRepetitions: rec[g + 0x07], digVoiceMin: (rec[g + 0x08] + 1), digAreaMin: (rec[g + 0x09] + 1), digVox: !!rec[g + 0x0a], digRxAlarm: !!rec[g + 0x0b],
    callType: ext.length ? ext[0] : 0, destination: ext.length >= 0x24 ? bcd8beId(ext, 0x23) : 0,
  };
}
export function encodeAnytoneAlarm(orig: Buffer, s: AnytoneAlarm): Buffer {
  const rec = alarmUninit(orig) ? Buffer.alloc(ALARM_LEN, 0x00) : Buffer.from(orig.subarray(0, ALARM_LEN));
  const a = 0x00, g = 0x0a;
  rec[a + 0x00] = s.anAction & 0xff; rec[a + 0x01] = s.anEncType & 0xff; rec[a + 0x02] = s.anEmergencyIndex & 0xff;
  rec[a + 0x03] = s.anDurationSec & 0xff; rec[a + 0x04] = s.anTxSec & 0xff; rec[a + 0x05] = s.anRxSec & 0xff;
  rec.writeUInt16LE((s.anChannelIndex || 0) & 0xffff, a + 0x06); rec[a + 0x08] = s.anChannelSelected ? 1 : 0; rec[a + 0x09] = s.anRepetitions & 0xff;
  rec[g + 0x00] = s.digAction & 0xff; rec[g + 0x01] = s.digDurationSec & 0xff; rec[g + 0x02] = s.digTxSec & 0xff; rec[g + 0x03] = s.digRxSec & 0xff;
  rec.writeUInt16LE((s.digChannelIndex || 0) & 0xffff, g + 0x04); rec[g + 0x06] = s.digChannelSelected ? 1 : 0; rec[g + 0x07] = s.digRepetitions & 0xff;
  rec[g + 0x08] = Math.max(0, (s.digVoiceMin || 1) - 1) & 0xff; rec[g + 0x09] = Math.max(0, (s.digAreaMin || 1) - 1) & 0xff; rec[g + 0x0a] = s.digVox ? 1 : 0; rec[g + 0x0b] = s.digRxAlarm ? 1 : 0;
  return rec;
}
export function encodeAnytoneAlarmExt(orig: Buffer, s: AnytoneAlarm): Buffer {
  const ext = (orig.length >= ALARMEXT_LEN && !orig.subarray(0, ALARMEXT_LEN).every((b) => b === 0xff)) ? Buffer.from(orig.subarray(0, ALARMEXT_LEN)) : Buffer.alloc(ALARMEXT_LEN, 0x00);
  ext[0x00] = s.callType & 0xff; writeBcd8beId(ext, 0x23, s.destination || 0);
  return ext;
}
/** OEM "Hot Key Set ▸ Hot Key" row, RAW field values (OEM-display + OEM-write proven 2026-12-21):
 *  mode @0 (0 = Call, 1 = Menu; other values display as Call) · menu @1 (1..14 = SMS … Radio Set, Channel Set; else Off) ·
 *  callType @2 (0 Analog, 1 Digital, 0xFF Off) · digiCallType @3 (0xFF Off, 0 "Group Call" = call the contact, 3 Hot Text,
 *  4 Call Tip, 5 State Information; the OEM rewrites 1/2 → 0) · callObject @4 u32-LE (0xFFFFFFFF = Off; Digital = contact
 *  slot, Analog = Analog Quick Call 0..3) · content @8 (0xFF Off; Hot Text = Prefabricated SMS slot, State = status slot). */
export interface AnytoneHotKey { mode: number; menu: number; callType: number; digiCallType: number; callObject: number; content: number; }
export function parseAnytoneHotKeys(region: Buffer): AnytoneHotKey[] {
  const out: AnytoneHotKey[] = [];
  for (let i = 0; i < HOTKEY_COUNT; i++) {
    const o = i * HOTKEY_STRIDE; const obj = region.readUInt32LE(o + 4) >>> 0;
    out.push({ mode: region[o], menu: region[o + 1], callType: region[o + 2], digiCallType: region[o + 3], callObject: obj === 0xffffffff ? -1 : obj, content: region[o + 8] });
  }
  return out;
}
/** Like the OEM: only the fields that changed are written; every other byte of the entry keeps the radio's value. */
export function encodeAnytoneHotKeys(keys: AnytoneHotKey[], orig?: Buffer): Buffer {
  const region = orig && orig.length >= HOTKEY_LEN ? Buffer.from(orig.subarray(0, HOTKEY_LEN)) : Buffer.alloc(HOTKEY_LEN, 0xff);
  const prev = parseAnytoneHotKeys(region);
  keys.slice(0, HOTKEY_COUNT).forEach((k, i) => {
    const o = i * HOTKEY_STRIDE, p = prev[i];
    if (k.mode !== p.mode) region[o] = k.mode & 0xff;
    if (k.menu !== p.menu) region[o + 1] = k.menu & 0xff;
    if (k.callType !== p.callType) region[o + 2] = k.callType & 0xff;
    if (k.digiCallType !== p.digiCallType) region[o + 3] = k.digiCallType & 0xff;
    if (k.callObject !== p.callObject) region.writeUInt32LE(k.callObject < 0 ? 0xffffffff : k.callObject >>> 0, o + 4);
    if (k.content !== p.content) region[o + 8] = k.content & 0xff;
  });
  return region;
}
/** OEM "Hot Key Set ▸ Analog Quick Call": 4 × [operation type (0 Off, 1 DTMF, 2 2Tone, 3 5Tone)][call ID = encode-list index, 0xFF Off]. */
export const QUICKCALL_BASE = 0x025c0000, QUICKCALL_COUNT = 4, QUICKCALL_LEN = 0x10;
export interface AnytoneQuickCall { opType: number; callId: number; }
export function parseAnytoneQuickCalls(r: Buffer): AnytoneQuickCall[] { return Array.from({ length: QUICKCALL_COUNT }, (_, i) => ({ opType: r[i * 2], callId: r[i * 2 + 1] })); }
export function encodeAnytoneQuickCalls(orig: Buffer, q: AnytoneQuickCall[]): Buffer {
  const r = Buffer.from(orig.subarray(0, QUICKCALL_LEN)); const p = parseAnytoneQuickCalls(r);
  q.slice(0, QUICKCALL_COUNT).forEach((x, i) => { if (x.opType !== p[i].opType) r[i * 2] = x.opType & 0xff; if (x.callId !== p[i].callId) r[i * 2 + 1] = x.callId & 0xff; });
  return r;
}
export const FIVETONE_STD = ['ZVEI1', 'ZVEI2', 'ZVEI3', 'PZVEI', 'DZVEI', 'PDZVEI', 'CCIR1', 'CCIR2', 'PCCIR', 'EEA', 'EuroSignal', 'NATEL', 'MODAT', 'CCITT', 'EIA'];

export interface AnytoneDtmf { index: number; name: string; number: string; }
export function parseAnytoneDtmf(rec: Buffer, index: number): AnytoneDtmf {
  const n = rec[0x07]; let number = '';
  for (let i = 0; i < n && i < 14; i++) { const b = rec[i >> 1]; number += DTMF_TAB[(i % 2 === 0 ? (b >> 4) : b) & 0xf]; }
  return { index, name: asciiAt(rec, 0x08, 15), number };
}
export function encodeAnytoneDtmf(orig: Buffer, d: AnytoneDtmf): Buffer {
  const rec = Buffer.from(orig.subarray(0, DTMF_STRIDE)); const p = parseAnytoneDtmf(rec, d.index);   // only changed fields (OEM capture: nibbles @0, count @7, name @8)
  const num = (d.number || '').toUpperCase();
  if (num !== p.number) { rec.fill(0, 0, 7); const n = Math.min(num.length, 14); rec[0x07] = n; for (let i = 0; i < n; i++) { const v = Math.max(0, DTMF_TAB.indexOf(num[i])); if (i % 2 === 0) rec[i >> 1] |= v << 4; else rec[i >> 1] |= v; } }
  if ((d.name ?? '') !== p.name) writeAscii(rec, 0x08, 15, d.name || ''); return rec;
}

// ---- DTMF Settings (Analog > DTMF Setting dialog) — qdmr DTMFSettingsElement @0x024C1080, size 0x50.
// Byte encodings verified from qdmr lib/anytone_codeplug.cc (commit fb9c96a): symbol fields = DTMF table
// index; ms intervals = byte×10; dCodePause = byte×1; sec intervals = byte×10; bools = 0/1; each DTMF ID
// string is ONE BYTE PER DIGIT (byte = DTMF table index 0..15), 0xFF-terminated. clear() = whole block 0x00.
export interface AnytoneDtmfSettings {
  intervalSymbol: number; groupCode: number; response: number;   // response 0=None 1=Tone 2=Tone+Respond
  preTimeMs: number; firstDigitMs: number; autoResetSec: number;
  selfId: string; postEncodeMs: number; pttIdPauseSec: number;
  pttIdEnabled: boolean; dCodePauseSec: number; sidetone: boolean;
  botId: string; eotId: string; killId: string; stunId: string;
}
function parseDtmfDigits(buf: Buffer, off: number, maxLen: number): string {
  let s = ''; for (let i = 0; i < maxLen; i++) { const b = buf[off + i]; if (b === 0xff) break; if (b <= 0x0f) s += DTMF_TAB[b]; else break; } return s;
}
function encodeDtmfDigits(rec: Buffer, off: number, maxLen: number, str: string): void {
  const s = (str || '').toUpperCase(); let i = 0;
  for (; i < Math.min(s.length, maxLen); i++) { const v = DTMF_TAB.indexOf(s[i]); rec[off + i] = v < 0 ? 0 : v; }
  for (; i < maxLen; i++) rec[off + i] = 0xff;   // 0xFF-terminate / pad (empty field => first byte 0xFF)
}
export function dtmfSettingsUninit(rec: Buffer): boolean { return rec.length >= DTMFSET_LEN && rec.subarray(0, DTMFSET_LEN).every((b) => b === 0xff); }
/** What the GD CPS v1.27 writes for a blank (all-FF) DTMF Settings record it read (fake-radio capture 2026-12-22; the real
 *  GD-AT10G holds an all-FF record). Massi starts from these bytes, not invented defaults. */
export const DTMFSET_OEM_BLANK = Buffer.concat([Buffer.from('0e0a00ff00ff000000ffffffffff0000', 'hex'), Buffer.alloc(0x40, 0xff)]);
export function parseAnytoneDtmfSettings(rec: Buffer): AnytoneDtmfSettings {
  if (dtmfSettingsUninit(rec)) rec = DTMFSET_OEM_BLANK;   // show what the OEM shows (and writes) for a blank record
  return {
    intervalSymbol: rec[0x00] & 0x0f, groupCode: rec[0x01] & 0x0f, response: rec[0x02],
    // OEM-confirmed map (fake-radio probes 2026-12-21): auto reset / PTT-ID pause / D-code pause are plain seconds; time-lapse
    // after encode @+0x0A; Side Tone @+0x09 and PTT ID @+0x0C are ON only when == 1 (his radio holds 0x0A there = off).
    preTimeMs: rec[0x03] * 10, firstDigitMs: rec[0x04] * 10, autoResetSec: rec[0x05],
    selfId: parseDtmfDigits(rec, 0x06, 3), postEncodeMs: rec[0x0a] * 10, pttIdPauseSec: rec[0x0b],
    pttIdEnabled: rec[0x0c] === 1, dCodePauseSec: rec[0x0d], sidetone: rec[0x09] === 1,
    botId: parseDtmfDigits(rec, 0x10, 16), eotId: parseDtmfDigits(rec, 0x20, 16),
    killId: parseDtmfDigits(rec, 0x30, 16), stunId: parseDtmfDigits(rec, 0x40, 16),
  };
}
export function encodeAnytoneDtmfSettings(orig: Buffer, s: AnytoneDtmfSettings): Buffer {
  // Uninitialized (all-0xFF) record: unchanged → leave it blank; edited → start from the OEM's bytes for a blank record and
  // change only the edited fields (HW test 2026-12-22: invented defaults filled 13 bytes the GD CPS would not have written).
  if (dtmfSettingsUninit(orig) && JSON.stringify(parseAnytoneDtmfSettings(orig)) === JSON.stringify({ ...parseAnytoneDtmfSettings(orig), ...s })) return Buffer.from(orig.subarray(0, DTMFSET_LEN));
  const rec = Buffer.from((dtmfSettingsUninit(orig) ? DTMFSET_OEM_BLANK : orig).subarray(0, DTMFSET_LEN));
  rec[0x00] = s.intervalSymbol & 0x0f; rec[0x01] = s.groupCode & 0x0f; rec[0x02] = s.response & 0xff;
  rec[0x03] = Math.round((s.preTimeMs || 0) / 10) & 0xff; rec[0x04] = Math.round((s.firstDigitMs || 0) / 10) & 0xff;
  rec[0x05] = Math.round(s.autoResetSec || 0) & 0xff;
  if (parseDtmfDigits(rec, 0x06, 3) !== (s.selfId || '').toUpperCase()) encodeDtmfDigits(rec, 0x06, 3, s.selfId);
  rec[0x0a] = Math.round((s.postEncodeMs || 0) / 10) & 0xff; rec[0x0b] = Math.round(s.pttIdPauseSec || 0) & 0xff;
  rec[0x0d] = Math.round(s.dCodePauseSec || 0) & 0xff;
  const flag = (o: number, on: boolean) => { if (on) rec[o] = 1; else if (rec[o] === 1) rec[o] = 0; };   // off keeps a non-1 code (0x0A = off)
  flag(0x09, !!s.sidetone); flag(0x0c, !!s.pttIdEnabled);
  for (const [o, v] of [[0x10, s.botId], [0x20, s.eotId], [0x30, s.killId], [0x40, s.stunId]] as Array<[number, string]>) if (parseDtmfDigits(rec, o, 16) !== (v || '').toUpperCase()) encodeDtmfDigits(rec, o, 16, v);
  return rec;
}

// ---- 2-Tone Settings (Analog > 2Tone Setting > Encode) — qdmr TwoToneSettingsElement @0x024C1290 size 0x10.
// Verified qdmr .cc (commit fb9c96a): tone durations = byte×100 ms; autoReset = byte×10 s; sidetone 0/1. clear()=0x00.
export interface AnytoneTwoToneSettings { firstToneMs: number; secondToneMs: number; longToneMs: number; gapMs: number; autoResetSec: number; sidetone: boolean; }
export function twoToneSettingsUninit(rec: Buffer): boolean { return rec.length >= TWOTONESET_LEN && rec.subarray(0, TWOTONESET_LEN).every((b) => b === 0xff); }
export function parseAnytoneTwoToneSettings(rec: Buffer): AnytoneTwoToneSettings {
  if (twoToneSettingsUninit(rec)) return { firstToneMs: 500, secondToneMs: 500, longToneMs: 1000, gapMs: 0, autoResetSec: 10, sidetone: false };
  return { firstToneMs: rec[0x09] * 100, secondToneMs: rec[0x0a] * 100, longToneMs: rec[0x0b] * 100, gapMs: rec[0x0c] * 100, autoResetSec: rec[0x0d], sidetone: rec[0x0e] === 1 };   // OEM probe 2026-12-21: auto reset = plain seconds (raw 25 → 25 s), gap ×100 ms
}
export function encodeAnytoneTwoToneSettings(orig: Buffer, s: AnytoneTwoToneSettings): Buffer {
  const rec = twoToneSettingsUninit(orig) ? Buffer.alloc(TWOTONESET_LEN, 0x00) : Buffer.from(orig.subarray(0, TWOTONESET_LEN));
  rec[0x09] = Math.round((s.firstToneMs || 0) / 100) & 0xff; rec[0x0a] = Math.round((s.secondToneMs || 0) / 100) & 0xff;
  rec[0x0b] = Math.round((s.longToneMs || 0) / 100) & 0xff; rec[0x0c] = Math.round((s.gapMs || 0) / 100) & 0xff;
  rec[0x0d] = Math.round(s.autoResetSec || 0) & 0xff; if (s.sidetone) rec[0x0e] = 1; else if (rec[0x0e] === 1) rec[0x0e] = 0;
  return rec;
}

// ---- 5-Tone Settings (Analog > 5Tone Setting) — qdmr FiveToneSettingsElement @0x024C1000 size 0x80.
// Verified qdmr .cc: tone durations (decoding/bot/eot) = byte×1 ms; other ms intervals = byte×10; autoReset/firstDelay
// = byte×10 s; response 0/1/2; standards index FIVETONE_STD; pttId/stopCode plain bytes; IDs nibble-hex, len=digits. clear()=0x00.
const FIVETONE_ID_RANGES: Record<string, [number, number, number]> = { // name -> [idOff, lenOff, maxDigits]
  decode: [0x25, 0x23, 14], bot: [0x44, 0x42, 24], eot: [0x64, 0x62, 24],
};
function parse5ToneId(buf: Buffer, idOff: number, lenOff: number, maxDigits: number): string {
  const len = Math.min(buf[lenOff], maxDigits); let s = '';
  for (let i = 0; i < len; i++) { const b = buf[idOff + (i >> 1)]; s += ((i % 2 === 0 ? (b >> 4) : b) & 0xf).toString(16); }
  return s.toUpperCase();
}
function encode5ToneId(rec: Buffer, idOff: number, lenOff: number, maxDigits: number, str: string): void {
  const s = (str || '').replace(/[^0-9a-fA-F]/g, ''); const len = Math.min(s.length, maxDigits);
  rec.fill(0, idOff, idOff + Math.ceil(maxDigits / 2));
  for (let i = 0; i < len; i++) { const v = parseInt(s[i], 16) & 0xf; if (i % 2 === 0) rec[idOff + (i >> 1)] |= v << 4; else rec[idOff + (i >> 1)] |= v; }
  rec[lenOff] = len;
}
export interface AnytoneFiveToneSettings {
  decodingResponse: number; decodingStandard: number; decodingToneMs: number; decodeId: string;
  postDecodeMs: number; pttId: number; autoResetSec: number; firstToneMs: number; sidetone: boolean; dispAnyId: boolean; decUnits: number;
  stopCode: number; stopTimeMs: number; decodeTimeMs: number; delayAfterStopMs: number; preTimeMs: number;
  botStandard: number; botToneMs: number; botId: string; eotStandard: number; eotToneMs: number; eotId: string;
}
export function fiveToneSettingsUninit(rec: Buffer): boolean { return rec.length >= FIVETONESET_LEN && rec.subarray(0, FIVETONESET_LEN).every((b) => b === 0xff); }
export function parseAnytoneFiveToneSettings(rec: Buffer): AnytoneFiveToneSettings {
  if (fiveToneSettingsUninit(rec)) return { decodingResponse: 0, decodingStandard: 0, decodingToneMs: 70, decodeId: '', postDecodeMs: 200, pttId: 0, autoResetSec: 10, firstToneMs: 0, sidetone: false, dispAnyId: false, decUnits: 0, stopCode: 0, stopTimeMs: 0, decodeTimeMs: 20, delayAfterStopMs: 0, preTimeMs: 200, botStandard: 0, botToneMs: 70, botId: '', eotStandard: 0, eotToneMs: 70, eotId: '' };
  return {
    decodingResponse: rec[0x21], decodingStandard: rec[0x22], decodingToneMs: rec[0x24], decodeId: parse5ToneId(rec, ...FIVETONE_ID_RANGES.decode),
    // OEM probes 2026-12-21: auto reset = plain s; +0x2F = "First Tone Lenght" ×10 ms; Side Tone / Disp AnyID (+0x31) on only when == 1
    // (his radio holds 0x0D at +0x31 = off); "5TONE Dec Units" = 7-bit mask @+0x37.
    postDecodeMs: rec[0x2c] * 10, pttId: rec[0x2d], autoResetSec: rec[0x2e], firstToneMs: rec[0x2f] * 10, sidetone: rec[0x30] === 1, dispAnyId: rec[0x31] === 1, decUnits: rec[0x37] & 0x7f,
    stopCode: rec[0x32], stopTimeMs: rec[0x33] * 10, decodeTimeMs: rec[0x34] * 10, delayAfterStopMs: rec[0x35] * 10, preTimeMs: rec[0x36] * 10,
    botStandard: rec[0x41], botToneMs: rec[0x43], botId: parse5ToneId(rec, ...FIVETONE_ID_RANGES.bot),
    eotStandard: rec[0x61], eotToneMs: rec[0x63], eotId: parse5ToneId(rec, ...FIVETONE_ID_RANGES.eot),
  };
}
export function encodeAnytoneFiveToneSettings(orig: Buffer, s: AnytoneFiveToneSettings): Buffer {
  const rec = fiveToneSettingsUninit(orig) ? Buffer.alloc(FIVETONESET_LEN, 0x00) : Buffer.from(orig.subarray(0, FIVETONESET_LEN));
  const p = parseAnytoneFiveToneSettings(rec); const ch = (k: keyof AnytoneFiveToneSettings) => s[k] !== undefined && s[k] !== p[k];   // write only changed fields (like the OEM)
  if (ch('decodingResponse')) rec[0x21] = s.decodingResponse & 0xff; if (ch('decodingStandard')) rec[0x22] = s.decodingStandard & 0xff;
  if (ch('decodingToneMs')) rec[0x24] = (s.decodingToneMs || 0) & 0xff; if (ch('decodeId')) encode5ToneId(rec, ...FIVETONE_ID_RANGES.decode, s.decodeId);
  if (ch('postDecodeMs')) rec[0x2c] = Math.round((s.postDecodeMs || 0) / 10) & 0xff; if (ch('pttId')) rec[0x2d] = s.pttId & 0xff;
  if (ch('autoResetSec')) rec[0x2e] = Math.round(s.autoResetSec || 0) & 0xff; if (ch('firstToneMs')) rec[0x2f] = Math.round((s.firstToneMs || 0) / 10) & 0xff;
  const flag = (o: number, on: boolean) => { if (on) rec[o] = 1; else if (rec[o] === 1) rec[o] = 0; };
  if (ch('sidetone')) flag(0x30, !!s.sidetone); if (ch('dispAnyId')) flag(0x31, !!s.dispAnyId); if (ch('decUnits')) rec[0x37] = (rec[0x37] & 0x80) | (s.decUnits & 0x7f);
  if (ch('stopCode')) rec[0x32] = s.stopCode & 0xff; if (ch('stopTimeMs')) rec[0x33] = Math.round((s.stopTimeMs || 0) / 10) & 0xff;
  if (ch('decodeTimeMs')) rec[0x34] = Math.round((s.decodeTimeMs || 0) / 10) & 0xff; if (ch('delayAfterStopMs')) rec[0x35] = Math.round((s.delayAfterStopMs || 0) / 10) & 0xff;
  if (ch('preTimeMs')) rec[0x36] = Math.round((s.preTimeMs || 0) / 10) & 0xff;
  if (ch('botStandard')) rec[0x41] = s.botStandard & 0xff; if (ch('botToneMs')) rec[0x43] = (s.botToneMs || 0) & 0xff; if (ch('botId')) encode5ToneId(rec, ...FIVETONE_ID_RANGES.bot, s.botId);
  if (ch('eotStandard')) rec[0x61] = s.eotStandard & 0xff; if (ch('eotToneMs')) rec[0x63] = (s.eotToneMs || 0) & 0xff; if (ch('eotId')) encode5ToneId(rec, ...FIVETONE_ID_RANGES.eot, s.eotId);
  return rec;
}
/** OEM 5Tone ▸ "Infomation Code Function" 1–16 @0x024C0D00, 0x20 each: function @0 (Squelch Off, Call All, Emergency Alarm,
 *  Remotely Kill, Remotely Stun, Remotely Wake Up, Msg Group), response @1, ID length @2, ID nibbles @3, name @0x10 (OEM probe —
 *  qdmr's 0x0F is off by one: a name at 0x0F loses its first letter). */
export const FIVETONEFN_BASE = 0x024c0d00, FIVETONEFN_STRIDE = 0x20, FIVETONEFN_COUNT = 16;
export interface AnytoneFiveToneFn { function: number; response: number; id: string; name: string }
export function parseAnytoneFiveToneFns(r: Buffer): AnytoneFiveToneFn[] {
  return Array.from({ length: FIVETONEFN_COUNT }, (_, i) => { const o = i * FIVETONEFN_STRIDE; const len = Math.min(r[o + 2], 24); let id = '';
    for (let k = 0; k < len; k++) { const b = r[o + 3 + (k >> 1)]; id += ((k % 2 === 0 ? b >> 4 : b) & 0xf).toString(16).toUpperCase(); }
    let name = ''; for (let k = 0; k < 16; k++) { const c = r[o + 0x10 + k]; if (!c || c === 0xff) break; name += String.fromCharCode(c); }
    return { function: r[o], response: r[o + 1], id, name }; });
}
export function encodeAnytoneFiveToneFns(orig: Buffer, fns: AnytoneFiveToneFn[]): Buffer {
  const r = Buffer.from(orig.subarray(0, FIVETONEFN_COUNT * FIVETONEFN_STRIDE)); const p = parseAnytoneFiveToneFns(r);
  fns.slice(0, FIVETONEFN_COUNT).forEach((f, i) => { const o = i * FIVETONEFN_STRIDE, q = p[i];
    if (f.function !== q.function) r[o] = f.function & 0xff; if (f.response !== q.response) r[o + 1] = f.response & 0xff;
    if ((f.id || '').toUpperCase() !== q.id) { const id = (f.id || '').toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 24); r.fill(0, o + 3, o + 0x10); r[o + 2] = id.length;
      for (let k = 0; k < id.length; k++) { const v = parseInt(id[k], 16); r[o + 3 + (k >> 1)] |= k % 2 === 0 ? v << 4 : v; } }
    if (f.name !== q.name) { r.fill(0, o + 0x10, o + 0x20); Buffer.from((f.name || '').replace(/[^\x20-\x7e]/g, '').slice(0, 15), 'latin1').copy(r, o + 0x10); } });
  return r;
}

export interface AnytoneTwoTone { index: number; name: string; toneA: number; toneB: number; }
export function parseAnytoneTwoTone(rec: Buffer, index: number): AnytoneTwoTone {
  return { index, toneA: rec.readUInt16LE(0) / 10, toneB: rec.readUInt16LE(2) / 10, name: asciiAt(rec, 0x08, 7) };
}
export function encodeAnytoneTwoTone(orig: Buffer, t: AnytoneTwoTone): Buffer {
  const rec = Buffer.from(orig.subarray(0, TWOTONE_STRIDE)); const p = parseAnytoneTwoTone(rec, t.index);   // only changed fields (OEM capture: tones ×10 u16, name @+8)
  if (Math.round((t.toneA || 0) * 10) !== Math.round(p.toneA * 10)) rec.writeUInt16LE(Math.round((t.toneA || 0) * 10) & 0xffff, 0);
  if (Math.round((t.toneB || 0) * 10) !== Math.round(p.toneB * 10)) rec.writeUInt16LE(Math.round((t.toneB || 0) * 10) & 0xffff, 2);
  if ((t.name ?? '') !== p.name) writeAscii(rec, 0x08, 7, t.name || ''); return rec;
}
export const twoTonePresent = (t: { toneA?: number; toneB?: number; name?: string }) => (t.toneA ?? 0) > 0 || (t.toneB ?? 0) > 0 || !!(t.name ?? '').trim();
/** OEM 2Tone ▸ Decode tab: 16 × 0x20 @0x024C2400, bitmap @0x024C2600 (OEM write capture): tone1/tone2 u16 ×10 Hz, response @+4
 *  (None / Beep Tone / Beep Tone & Respond), name @+5. A row with a tone or a name is present. */
export const TWOTONEDEC_BASE = 0x024c2400, TWOTONEDEC_STRIDE = 0x20, TWOTONEDEC_COUNT = 16, TWOTONEDEC_BITMAP = 0x024c2600;
export interface AnytoneTwoToneDec { index: number; toneA: number; toneB: number; response: number; name: string }
export function parseAnytoneTwoToneDec(rec: Buffer, index: number): AnytoneTwoToneDec {
  return { index, toneA: rec.readUInt16LE(0) / 10, toneB: rec.readUInt16LE(2) / 10, response: rec[4], name: asciiAt(rec, 0x05, 7) };
}
export function encodeAnytoneTwoToneDec(orig: Buffer, t: AnytoneTwoToneDec): Buffer {
  const rec = Buffer.from(orig.subarray(0, TWOTONEDEC_STRIDE)); const p = parseAnytoneTwoToneDec(rec, t.index);
  if (Math.round((t.toneA || 0) * 10) !== Math.round(p.toneA * 10)) rec.writeUInt16LE(Math.round((t.toneA || 0) * 10) & 0xffff, 0);
  if (Math.round((t.toneB || 0) * 10) !== Math.round(p.toneB * 10)) rec.writeUInt16LE(Math.round((t.toneB || 0) * 10) & 0xffff, 2);
  if (t.response !== p.response) rec[4] = t.response & 0xff;
  if ((t.name ?? '') !== p.name) writeAscii(rec, 0x05, 7, t.name || ''); return rec;
}
/** OEM default record for a 5-tone row that gains an Encode ID (OEM write capture): std 0, tone 70 ms, name = 7 spaces. */
export function fiveToneNewRecord(): Buffer { const r = Buffer.alloc(FIVETONE_STRIDE, 0); r[0x03] = 0x46; r.fill(0x20, 0x18, 0x1f); return r; }
export interface AnytoneFiveTone { index: number; name: string; standard: number; id: string; toneMs?: number; }   // toneMs = "Time Of Encode Tone[ms]" @+0x03 (OEM probe)
export function parseAnytoneFiveTone(rec: Buffer, index: number): AnytoneFiveTone {
  const len = rec[0x02]; let id = '';
  for (let i = 0; i < len && i < 40; i++) { const b = rec[0x04 + (i >> 1)]; id += ((i % 2 === 0 ? (b >> 4) : b) & 0xf).toString(16); }
  return { index, standard: rec[0x01], id, name: asciiAt(rec, 0x18, 7), toneMs: rec[0x03] };
}
export function encodeAnytoneFiveTone(orig: Buffer, f: AnytoneFiveTone): Buffer {
  const rec = Buffer.from(orig.subarray(0, FIVETONE_STRIDE)); const p = parseAnytoneFiveTone(rec, f.index);   // only changed fields (like the OEM)
  if ((f.id || '').toLowerCase() !== p.id.toLowerCase()) { rec.fill(0, 0x04, 0x04 + 20); const id = (f.id || '').toLowerCase(); const len = Math.min(id.length, 40); rec[0x02] = len;
    for (let i = 0; i < len; i++) { const v = parseInt(id[i], 16) || 0; if (i % 2 === 0) rec[0x04 + (i >> 1)] |= v << 4; else rec[0x04 + (i >> 1)] |= v; } }
  if (f.standard !== p.standard) rec[0x01] = f.standard & 0xff;
  if (f.toneMs !== undefined && f.toneMs !== p.toneMs) rec[0x03] = f.toneMs & 0xff;
  if ((f.name ?? '') !== p.name) { rec.fill(0x20, 0x18, 0x1f); Buffer.from((f.name || '').replace(/[^\x20-\x7e]/g, '').slice(0, 7), 'latin1').copy(rec, 0x18); }   // OEM pads names with spaces
  return rec;
}

// ================= ENCRYPTION (Digital) — qdmr d878uv_codeplug =================
// ARC4 ("Normal", 40-bit) HW-confirmed empty-region @0x025C0C00. AES ("Enhanced") base is qdmr-SUMMARY
// (unverified) — validate with a real AES key before trusting. Both: index byte @0 stored as idx+1 (0/0xff = unset).
// Basic DMR "Encryption Code" list (OEM Digital > Encryption Code) — qdmr DMREncryptionKeyListElement @0x024C1700.
// 32 slots × 2 bytes, each a 16-bit BIG-ENDIAN code (4 hex). No bitmap; factory default = FFFF per slot.
// Channel reference: byte @0x22 = key index+1 (0=off) with type bit @0x21.6 (0=Basic→this list).
export const BASICENC_BASE = 0x024c1700, BASICENC_COUNT = 32, BASICENC_LEN = 0x40;
/** Return all 32 slots as 4-hex strings (for the fixed grid). */
export function parseBasicEncCodes(region: Buffer): string[] {
  const out: string[] = [];
  for (let n = 0; n < BASICENC_COUNT; n++) out.push(region.readUInt16BE(n * 2).toString(16).padStart(4, '0').toUpperCase());
  return out;
}
/** Rebuild the 64-byte region from the 32 codes (blank → 0x0000). */
export function encodeBasicEncCodes(codes: string[]): Buffer {
  const region = Buffer.alloc(BASICENC_LEN, 0x00);
  for (let n = 0; n < BASICENC_COUNT; n++) { const v = parseInt((codes[n] || '').replace(/[^0-9a-fA-F]/g, ''), 16); region.writeUInt16BE(isNaN(v) ? 0 : (v & 0xffff), n * 2); }
  return region;
}
export const ARC4_BASE = 0x025c0c00, ARC4_STRIDE = 0x10, ARC4_COUNT = 255, ARC4_BITMAP = 0x025c1c00;
export const AES_BASE = 0x024c4000, AES_STRIDE = 0x40, AES_COUNT = 255, AES_BITMAP = 0x024c8000;
// Radioddity GD-AT10G ("878S") keeps its AES key bank at 0x024c8000 (where the Anytone keeps the AES BITMAP),
// with the SAME record layout [id+1 @0][key @1][len-nibbles @0x22] and NO separate bitmap (presence = id byte).
// HW-proven 2026-11-29 (write→read-back). ⚠ Writing this region PAGE-ERASES the whole 0x1000 page, so a write
// MUST include every present key in one session or the others are wiped (like the Prefab SMS bank).
export const GD_AES_BASE = 0x024c8000;
export const ARC4_KEY_OFF = 0x01, ARC4_KEY_LEN = 5;         // 40-bit key, whole 5-byte field @0x01
export const AES_KEY_OFF = 0x01, AES_KEY_FIELD = 32, AES_LEN_OFF = 0x22;  // key right-aligned in 32B field; len@0x22 in NIBBLES
export interface AnytoneEncKey { slot: number; id: number; key: string; type: 'ARC4' | 'AES'; }
function hexOf(b: Buffer): string { return [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); }
// hex string -> bytes (ignores non-hex, pads an odd trailing nibble on the right)
export function hexToBytes(hex: string): Buffer {
  const clean = (hex || '').replace(/[^0-9a-fA-F]/g, '');
  const even = clean.length % 2 ? clean + '0' : clean;
  const out = Buffer.alloc(even.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(even.substr(i * 2, 2), 16);
  return out;
}
export function parseAnytoneArc4(rec: Buffer, slot: number): AnytoneEncKey | null {
  const idx = rec[0]; if (idx === 0x00) return null;   // byte 0=empty; byte 255(0xff)=id 254 is a VALID key (the bitmap gates presence)
  return { slot, id: idx - 1, key: hexOf(rec.subarray(ARC4_KEY_OFF, ARC4_KEY_OFF + ARC4_KEY_LEN)), type: 'ARC4' };
}
export function parseAnytoneAes(rec: Buffer, slot: number, leftAlign = false): AnytoneEncKey | null {
  const idx = rec[0]; if (idx === 0x00) return null;   // byte 0=empty; byte 255(0xff)=id 254 is a VALID key (the bitmap gates presence)
  const nbytes = Math.max(1, Math.min(AES_KEY_FIELD, Math.ceil((rec[AES_LEN_OFF] || 0) / 2)));
  // qdmr Anytone: key RIGHT-aligned in the 32-byte field. GD-AT10G ("878S"): LEFT-aligned (HW-proven). For a
  // full 32-byte key the two coincide; alignment only matters for shorter (e.g. AES-128) keys.
  const o = leftAlign ? AES_KEY_OFF : AES_KEY_OFF + (AES_KEY_FIELD - nbytes);
  return { slot, id: idx - 1, key: hexOf(rec.subarray(o, o + nbytes)), type: 'AES' };
}
/** Encode an ARC4 ("Normal", 40-bit) key record over its raw baseline. */
export function encodeAnytoneArc4(orig: Buffer, k: { id: number; key: string }): Buffer {
  const rec = Buffer.from(orig.subarray(0, ARC4_STRIDE));
  rec[0] = (k.id + 1) & 0xff;                                   // index = id+1 (0 = empty)
  const kb = hexToBytes(k.key); rec.fill(0, ARC4_KEY_OFF, ARC4_KEY_OFF + ARC4_KEY_LEN);
  kb.subarray(0, ARC4_KEY_LEN).copy(rec, ARC4_KEY_OFF);         // 5-byte field = whole key, left in field
  return rec;
}
/** Encode an AES ("Enhanced", 128/256-bit) key record over its raw baseline — len@0x22 in nibbles.
 *  leftAlign=true (GD-AT10G "878S", HW-proven) stores the key at offset 1 padded right; the default
 *  RIGHT-aligns (qdmr Anytone). For a full 32-byte key the two are identical, so this only affects
 *  shorter keys (e.g. AES-128) — where it makes Massi byte-identical to the vendor CPS. */
export function encodeAnytoneAes(orig: Buffer, k: { id: number; key: string }, leftAlign = false): Buffer {
  const rec = Buffer.from(orig.subarray(0, AES_STRIDE));
  rec[0] = (k.id + 1) & 0xff;
  const kb = hexToBytes(k.key).subarray(0, AES_KEY_FIELD);
  rec.fill(0, AES_KEY_OFF, AES_KEY_OFF + AES_KEY_FIELD);
  kb.copy(rec, leftAlign ? AES_KEY_OFF : AES_KEY_OFF + (AES_KEY_FIELD - kb.length));
  rec[AES_LEN_OFF] = (kb.length * 2) & 0xff;                    // length in nibbles
  return rec;
}
/** Build a key-store bitmap (SET bit = slot in use) for the given present slot indices. `len` bytes. */
export function encodeEncBitmap(presentSlots: number[], len: number): Buffer {
  const bm = Buffer.alloc(len, 0x00);
  for (const s of presentSlots) if (s >= 0 && (s >> 3) < len) bm[s >> 3] |= 1 << (s & 7);
  return bm;
}
/** True when a key-store bitmap is uninitialized factory flash (all 0xFF) — treat as zero keys. */
export function encBitmapUninit(bm: Buffer): boolean { return bm.length > 0 && bm.every((b) => b === 0xff); }

// ================= ROAMING (Digital) — qdmr d878uv_codeplug =================
export const ROAMCH_BASE = 0x01040000, ROAMCH_STRIDE = 0x20, ROAMCH_COUNT = 250, ROAMCH_BITMAP = 0x01042000;
export const ROAMZONE_BASE = 0x01043000, ROAMZONE_STRIDE = 0x80, ROAMZONE_COUNT = 64, ROAMZONE_BITMAP = 0x01042080;
function bcd8be(b: Buffer, off: number): number { let v = 0; for (let i = 0; i < 4; i++) v = v * 100 + (b[off + i] >> 4) * 10 + (b[off + i] & 0xf); return v; }
function toBcd8be(b: Buffer, off: number, n: number): void { for (let i = 3; i >= 0; i--) { const d = n % 100; b[off + i] = ((Math.floor(d / 10)) << 4) | (d % 10); n = Math.floor(n / 100); } }
export interface AnytoneRoamCh { index: number; name: string; rxMHz: number; txMHz: number; colorCode: number; slot: number; }
export function parseAnytoneRoamCh(rec: Buffer, index: number): AnytoneRoamCh {
  return { index, rxMHz: bcd8be(rec, 0) * 10 / 1e6, txMHz: bcd8be(rec, 4) * 10 / 1e6, colorCode: Math.min(15, rec[8]), slot: rec[9], name: asciiAt(rec, 0x0a, 16) };
}
export function encodeAnytoneRoamCh(orig: Buffer, c: AnytoneRoamCh): Buffer {
  const rec = Buffer.from(orig.subarray(0, ROAMCH_STRIDE));
  toBcd8be(rec, 0, Math.round((c.rxMHz || 0) * 1e6 / 10)); toBcd8be(rec, 4, Math.round((c.txMHz || 0) * 1e6 / 10));
  rec[8] = c.colorCode & 0xff; rec[9] = c.slot & 0xff; writeAscii(rec, 0x0a, 16, c.name || ''); return rec;
}
export interface AnytoneRoamZone { index: number; name: string; members: number[]; }
export function parseAnytoneRoamZone(rec: Buffer, index: number): AnytoneRoamZone {
  const members: number[] = []; for (let i = 0; i < 64; i++) if (rec[i] !== 0xff) members.push(rec[i]);
  return { index, members, name: asciiAt(rec, 0x40, 16) };
}
/** Raw-baseline encode of a roaming zone: member roam-channel indices (0..63, 0xff-padded) + name @0x40.
 * Every other byte of the 0x80 record passes through untouched. */
export function encodeAnytoneRoamZone(orig: Buffer, z: { members: number[]; name: string }): Buffer {
  const rec = Buffer.from(orig.subarray(0, ROAMZONE_STRIDE));
  for (let i = 0; i < 64; i++) rec[i] = i < z.members.length ? (z.members[i] & 0xff) : 0xff;
  writeAscii(rec, 0x40, 16, z.name || '');
  return rec;
}

// ================= FM broadcast channels (Common > FM) — qdmr wfmChannels =================
// 4-byte BCD frequency per slot (freq MHz = 8-digit BCD / 10000, e.g. 01 08 00 00 = 108.0000 MHz);
// 128 slots, presence bitmap @0x02480210 (SET = valid). The VFO's FM frequency sits at 0x02480200.
export const FM_BASE = 0x02480000, FM_STRIDE = 4, FM_COUNT = 128, FM_BITMAP = 0x02480210, FM_VFO = 0x02480200;
/** OEM FM "Scan" column (Add/Del) = bitmap @0x02480220, SET = Add (OEM probe 2026-12-21). */
export const FM_SCAN_BITMAP = 0x02480220;
export function fmBcdToMHz(buf: Buffer, off: number): number { return bcd8be(buf, off) / 10000; }
export function mhzToFmBcd(mhz: number): Buffer {
  const s = Math.max(0, Math.round((mhz || 0) * 10000)).toString().padStart(8, '0').slice(-8);
  const out = Buffer.alloc(4);
  for (let i = 0; i < 4; i++) out[i] = (parseInt(s[i * 2], 10) << 4) | parseInt(s[i * 2 + 1], 10);
  return out;
}
export interface AnytoneFmChannel { index: number; freqMHz: number; scan?: boolean; }
/** Build the 16-byte FM presence bitmap (SET = valid) for the given 0-based slot indices. */
export function encodeFmBitmap(slots: number[]): Buffer {
  const bm = Buffer.alloc(16, 0x00);
  for (const s of slots) if (s >= 0 && s < FM_COUNT) bm[s >> 3] |= 1 << (s & 7);
  return bm;
}

// ================= APRS (region @ radio 0x02501000, 0x100) — qdmr d878uv_codeplug; labels from OEM CPS =================
export const APRS_BASE = 0x02501000, APRS_LEN = 0x240;   // 0x100 element + Fix5–8 E/W flags @+0x101..0x104 + sending text @+0x200
/** OEM APRS dialog, RAW values — every offset proven by OEM display of Massi/raw-patched images + an OEM UI-edit write capture
 *  (2026-12-21). Fix1 = +0x0E..0x15; Fix2–8 = parallel 7-entry arrays (lat deg 0xCD, lat min 0xD4, lat 1/100 min 0xDB, South
 *  0xE2, lon deg 0xE9, lon min 0xF0, lon 1/100 min 0xF7, West 0xFE…0x104). Report channel 0xFA0 VFO A / 0xFA1 VFO B /
 *  0xFA2 Current Channel / else channel slot. TG = 4-byte BCD BE. Analog freqs = 4-byte BCD BE, 10 Hz units. */
export interface AnytoneAprsFix { latDeg: number; latMin: number; latHund: number; south: number; lonDeg: number; lonMin: number; lonHund: number; west: number }
export interface AnytoneAprsReport { channel: number; slot: number; tg: number; callType: number }
export interface AnytoneAprs {
  manualTx: number; autoTx: number; roaming: number; altFeet: number; disTime: number; repDelay: number; passAll: number;
  fixes: AnytoneAprsFix[]; reports: AnytoneAprsReport[]; freqs: number[];
  txTone: number; destCall: string; destSSID: number; srcCall: string; srcSSID: number; symbolTable: string; symbol: string; path: string; text: string;
  txDelay: number; subTone: number; ctcss: number; dcs: number; prewave: number; power: number; width: number;
}
const APRS_FIX_ARR = { latDeg: 0xcd, latMin: 0xd4, latHund: 0xdb, south: 0xe2, lonDeg: 0xe9, lonMin: 0xf0, lonHund: 0xf7, west: 0xfe } as const;
const APRS_FIX1 = { latDeg: 0x0e, latMin: 0x0f, latHund: 0x10, south: 0x11, lonDeg: 0x12, lonMin: 0x13, lonHund: 0x14, west: 0x15 } as const;
const fixOff = (i: number, k: keyof AnytoneAprsFix) => (i === 0 ? APRS_FIX1[k] : APRS_FIX_ARR[k] + i - 1);
const bcdBE = (r: Buffer, o: number, n: number) => { let v = 0; for (let i = 0; i < n; i++) v = v * 100 + ((r[o + i] >> 4) & 0xf) * 10 + (r[o + i] & 0xf); return v; };
const putBcdBE = (r: Buffer, o: number, n: number, v: number) => { let x = Math.max(0, Math.floor(v)); for (let i = n - 1; i >= 0; i--) { const lo = x % 10; x = Math.floor(x / 10); const hi = x % 10; x = Math.floor(x / 10); r[o + i] = (hi << 4) | lo; } };
const zstr = (r: Buffer, o: number, n: number) => { let s = ''; for (let i = 0; i < n; i++) { const c = r[o + i]; if (c === 0 || c === 0xff) break; s += String.fromCharCode(c); } return s; };
export function parseAnytoneAprs(reg: Buffer): AnytoneAprs {
  const fixes = Array.from({ length: 8 }, (_, i) => Object.fromEntries((Object.keys(APRS_FIX1) as Array<keyof AnytoneAprsFix>).map((k) => [k, reg[fixOff(i, k)] ?? 0])) as unknown as AnytoneAprsFix);
  const reports = Array.from({ length: 8 }, (_, i) => ({ channel: reg.readUInt16LE(0x40 + i * 2), slot: reg[0x79 + i], tg: bcdBE(reg, 0x50 + i * 4, 4), callType: reg[0x70 + i] }));
  return {
    manualTx: reg[0x0a], autoTx: reg[0x0b], roaming: reg[0x78], altFeet: reg.readUInt16LE(0xa6), disTime: reg[0x82], repDelay: reg[0x81], passAll: reg[0xab],
    fixes, reports, freqs: Array.from({ length: 8 }, (_, i) => bcdBE(reg, 0xac + i * 4, 4) / 1e5),
    txTone: reg[0x0c], destCall: zstr(reg, 0x16, 6), destSSID: reg[0x1c], srcCall: zstr(reg, 0x1d, 6), srcSSID: reg[0x23],
    symbolTable: String.fromCharCode(reg[0x39] || 0x20), symbol: String.fromCharCode(reg[0x3a] || 0x20), path: zstr(reg, 0x24, 0x15), text: reg.length > 0x200 ? zstr(reg, 0x200, 0x3d) : '',
    txDelay: reg[0x05], subTone: reg[0x06], ctcss: reg[0x07], dcs: reg.readUInt16LE(0x08), prewave: reg[0x3c], power: reg[0x3b], width: reg[0xaa],
  };
}
/** Like the OEM: only fields whose value changed are written; every other byte keeps the radio's value. */
export function encodeAnytoneAprs(orig: Buffer, a: AnytoneAprs): Buffer {
  const reg = Buffer.from(orig.subarray(0, APRS_LEN)); const p = parseAnytoneAprs(reg);
  const b8 = (o: number, k: keyof AnytoneAprs) => { if ((a as any)[k] !== (p as any)[k] && (a as any)[k] != null) reg[o] = Number((a as any)[k]) & 0xff; };
  b8(0x0a, 'manualTx'); b8(0x0b, 'autoTx'); b8(0x78, 'roaming'); b8(0x82, 'disTime'); b8(0x81, 'repDelay'); b8(0xab, 'passAll');
  b8(0x0c, 'txTone'); b8(0x1c, 'destSSID'); b8(0x23, 'srcSSID'); b8(0x05, 'txDelay'); b8(0x06, 'subTone'); b8(0x07, 'ctcss'); b8(0x3c, 'prewave'); b8(0x3b, 'power'); b8(0xaa, 'width');
  if (a.altFeet !== p.altFeet) reg.writeUInt16LE(Math.max(0, Math.min(0xffff, Math.round(a.altFeet))), 0xa6);
  if (a.dcs !== p.dcs) reg.writeUInt16LE(a.dcs & 0xffff, 0x08);
  const str = (o: number, n: number, v: string, old: string) => { if (v === old) return; reg.fill(0x00, o, o + n); Buffer.from((v || '').replace(/[^\x20-\x7e]/g, '').slice(0, n), 'latin1').copy(reg, o); };
  str(0x16, 6, (a.destCall || '').toUpperCase(), p.destCall); str(0x1d, 6, (a.srcCall || '').toUpperCase(), p.srcCall); str(0x24, 0x15, a.path, p.path);
  if (reg.length > 0x200) str(0x200, 0x3d, a.text, p.text);
  if (a.symbolTable !== p.symbolTable) reg[0x39] = (a.symbolTable || ' ').charCodeAt(0) & 0x7f;
  if (a.symbol !== p.symbol) reg[0x3a] = (a.symbol || ' ').charCodeAt(0) & 0x7f;
  (a.fixes ?? []).slice(0, 8).forEach((f, i) => (Object.keys(APRS_FIX1) as Array<keyof AnytoneAprsFix>).forEach((k) => { if (f[k] !== p.fixes[i][k]) reg[fixOff(i, k)] = f[k] & 0xff; }));
  (a.reports ?? []).slice(0, 8).forEach((r, i) => { const q = p.reports[i];
    if (r.channel !== q.channel) reg.writeUInt16LE(r.channel & 0xffff, 0x40 + i * 2); if (r.slot !== q.slot) reg[0x79 + i] = r.slot & 0xff;
    if (r.tg !== q.tg) putBcdBE(reg, 0x50 + i * 4, 4, r.tg); if (r.callType !== q.callType) reg[0x70 + i] = r.callType & 0xff; });
  (a.freqs ?? []).slice(0, 8).forEach((f, i) => { if (Math.round(f * 1e5) !== Math.round(p.freqs[i] * 1e5)) putBcdBE(reg, 0xac + i * 4, 4, Math.round(f * 1e5)); });
  return reg;
}

// ========= Talk Alias Settings (Digital > Talk Alias Settings) — qdmr D878 ExtendedSettingsElement @0x02501400 =========
// send @0x00 bit0; display-priority @0x1e (TalkerAliasSource: Off/UserDB/Air); data-format @0x1f (ISO8/ISO7/Unicode).
export const TALKALIAS_BASE = 0x02501400, TALKALIAS_LEN = 0x20;
export interface AnytoneTalkAlias { send: boolean; display: number; encoding: number; }
export function parseAnytoneTalkAlias(reg: Buffer): AnytoneTalkAlias {
  return { send: (reg[0x00] & 0x01) === 0x01, display: reg[0x1e], encoding: reg[0x1f] };
}
export function encodeAnytoneTalkAlias(orig: Buffer, t: AnytoneTalkAlias): Buffer {
  const reg = Buffer.from(orig.subarray(0, TALKALIAS_LEN));   // raw-baseline: only the 3 fields change
  reg[0x00] = (reg[0x00] & ~0x01) | (t.send ? 0x01 : 0);
  reg[0x1e] = t.display & 0xff;
  reg[0x1f] = t.encoding & 0xff;
  return reg;
}

// ================= GENERAL SETTINGS (region @ radio 0x02500000) — from qdmr d878uv_codeplug =================
// Offsets are relative to the settings region base (the Buffer the session reads at SETTINGS_ADDR).
// Offsets merge the qdmr D868UV base GeneralSettingsElement (0xD0) with the D878UV override struct
// (element 0xF0). HARDWARE-VALIDATED 2026-11-29: read a real AT-D878UVII (ident "878UV2", fw V101) — the
// 0xF0 element bound is confirmed (0xff padding after), and every pre-existing field's offset matched the
// map. Upper-region fields (>=0xb0) use D878 offsets (they differ from D868). ⚠️ Enum LABELS and the exact
// vendor-exposed field SET still need an OEM Anytone CPS cross-check (change a setting in the OEM CPS, re-read,
// confirm the byte) before calling this strict 1:1. ascii intro lines are from dmrconfig (region +0x600/+0x610).
const BL_DUR: [number, string][] = [[0, 'Always On'], [1, '5 s'], [2, '10 s'], [3, '15 s'], [4, '20 s'], [5, '25 s'], [6, '30 s'], [7, '1 min'], [8, '2 min'], [9, '3 min'], [10, '4 min'], [11, '5 min'], [12, '15 min'], [13, '30 min'], [14, '45 min'], [15, '1 h']];
const NAME_COLOR: [number, string][] = [[0, 'Orange'], [1, 'Red'], [2, 'Yellow'], [3, 'Green'], [4, 'Turquoise'], [5, 'Blue'], [6, 'White']];
const FREQ_STEP: [number, string][] = [[0, '2.5 kHz'], [1, '5 kHz'], [2, '6.25 kHz'], [3, '8.33 kHz'], [4, '10 kHz'], [5, '12.5 kHz'], [6, '20 kHz'], [7, '25 kHz'], [8, '50 kHz']];
const DTMF_DUR: [number, string][] = [[0, '50Millisecond'], [1, '100Millisecond'], [2, '200Millisecond'], [3, '300Millisecond'], [4, '500Millisecond']];   // OEM labels
const TBST: [number, string][] = [[0, '1000 Hz'], [1, '1450 Hz'], [2, '1750 Hz'], [3, '2100 Hz']];
const LANGUAGE: [number, string][] = [[0, 'English'], [1, 'Chinese']];
const TEXT_COLOR: [number, string][] = [[0, 'White'], [1, 'Black'], [2, 'Orange'], [3, 'Red'], [4, 'Yellow'], [5, 'Green'], [6, 'Turquoise'], [7, 'Blue']];
const BG_IMG: [number, string][] = [[0, 'Default'], [1, 'Custom 1'], [2, 'Custom 2']];
const SMS_FMT: [number, string][] = [[0, 'Motorola'], [1, 'Hytera'], [2, 'DMR Standard']];
const REP_DIR: [number, string][] = [[0, 'Off'], [1, 'Positive (+)'], [2, 'Negative (−)']];
const STE_FREQ: [number, string][] = [[0, 'Off'], [1, '55.2 Hz'], [2, '259.2 Hz']];
const AUTO_SHUTDOWN: [number, string][] = [[0, 'Off'], [1, '10 min'], [2, '30 min'], [3, '60 min'], [4, '120 min']];
const BOOT_DISPLAY: [number, string][] = [[0, 'Default'], [1, 'Custom Text'], [2, 'Custom Image']];
const VOX_SOURCE: [number, string][] = [[0, 'Internal'], [1, 'External'], [2, 'Both']];
const DISP_MODE: [number, string][] = [[0, 'Channel'], [1, 'Frequency']];
const CALL_DISP_MODE: [number, string][] = [[0, 'Name'], [1, 'Call Sign']];
// KeyFunction codes — D878UV variant (qdmr d878uv_codeplug); values for the programmable PF keys.
const KEYFUNC: [number, string][] = [
  [0x00, 'Off'], [0x01, 'Voltage'], [0x02, 'Power'], [0x03, 'Repeater'], [0x04, 'Reverse'], [0x05, 'Encryption'],
  [0x06, 'Call'], [0x07, 'VOX'], [0x08, 'Toggle VFO'], [0x09, 'Sub PTT'], [0x0a, 'Scan'], [0x0b, 'WFM Radio'],
  [0x0c, 'Alarm'], [0x0d, 'Record Switch'], [0x0e, 'Record'], [0x0f, 'SMS'], [0x10, 'Dial'], [0x12, 'Monitor'],
  [0x13, 'Toggle Main Channel'], [0x14, 'Hot Key 1'], [0x15, 'Hot Key 2'], [0x16, 'Hot Key 3'], [0x17, 'Hot Key 4'],
  [0x18, 'Hot Key 5'], [0x19, 'Hot Key 6'], [0x1a, 'Work Alone'], [0x1b, 'Skip Channel'], [0x1c, 'DMR Monitor'],
  [0x1d, 'Sub Channel'], [0x1e, 'Priority Zone'], [0x1f, 'VFO Scan'], [0x20, 'Mic Sound Quality'], [0x21, 'Last Call Reply'],
  [0x22, 'Channel Type'], [0x24, 'Roaming'], [0x25, 'Channel Ranging'], [0x26, 'Max Volume'], [0x27, 'Slot'],
  [0x28, 'APRS Type'], [0x29, 'Zone Select'], [0x2a, 'Roaming Set'], [0x2b, 'APRS Set'], [0x2c, 'Mute'],
  [0x2d, 'CTCSS/DCS Set'], [0x2e, 'TBST Send'], [0x2f, 'Bluetooth'], [0x30, 'GPS'], [0x31, 'Channel Name'],
  [0x32, 'CDT Scan'], [0x33, 'APRS Send'], [0x34, 'APRS Info'],
];
export const ANYTONE_SETTINGS_SCHEMA = [
  { group: 'Audio & Tones', key: 'keyTone', label: 'Key Tone', off: 0x0000, kind: 'bool', editable: true },
  { group: 'Common', key: 'tot', label: 'Time Out Timer', off: 0x0004, kind: 'byte', min: 0, max: 39, editable: true, unit: '×30 s (0 = off)' },
  { group: 'Audio & Tones', key: 'vfoStep', label: 'VFO Frequency Step', off: 0x0008, kind: 'byte', options: FREQ_STEP, editable: true },
  { group: 'Common', key: 'powerSave', label: 'Power Save', off: 0x000b, kind: 'byte', min: 0, max: 2, editable: true },
  { group: 'Audio & Tones', key: 'vox', label: 'VOX Level', off: 0x000c, kind: 'byte', min: 0, max: 3, editable: true },
  { group: 'Audio & Tones', key: 'voxDelay', label: 'VOX Delay', off: 0x000d, kind: 'byte', min: 0, max: 50, editable: true },
  { group: 'Audio & Tones', key: 'micGain', label: 'DMR Mic Gain', off: 0x000f, kind: 'byte', min: 0, max: 4, editable: true },
  { group: 'DMR', key: 'groupHang', label: 'Group Call Hang Time', off: 0x0019, kind: 'byte', min: 0, max: 60, editable: true, unit: 's' },
  { group: 'DMR', key: 'privHang', label: 'Private Call Hang Time', off: 0x001a, kind: 'byte', min: 0, max: 60, editable: true, unit: 's' },
  { group: 'Audio & Tones', key: 'dtmfDur', label: 'DTMF Transmitting Time', off: 0x0023, kind: 'byte', options: DTMF_DUR, editable: true },
  { group: 'Display', key: 'brightness', label: 'Backlight Brightness', off: 0x0026, kind: 'byte', min: 0, max: 10, editable: true },
  { group: 'Display', key: 'backlight', label: 'Backlight Duration', off: 0x0027, kind: 'byte', options: BL_DUR, editable: true },
  { group: 'GPS', key: 'gps', label: 'GPS', off: 0x0028, kind: 'bool', editable: true },
  { group: 'Audio & Tones', key: 'tbst', label: 'Tone Burst (TBST)', off: 0x002e, kind: 'byte', options: TBST, editable: true },
  { group: 'DMR', key: 'talkPermit', label: 'Talk Permit', off: 0x0031, kind: 'byte', min: 0, max: 3, editable: true },
  { group: 'Audio & Tones', key: 'idleChannelTone', label: 'Idle Channel Tone', off: 0x0036, kind: 'bool', editable: true },
  { group: 'Common', key: 'menuExitTime', label: 'Menu Exit Time', off: 0x0037, kind: 'byte', min: 0, max: 60, editable: true, unit: 's' },
  { group: 'Audio & Tones', key: 'startupTone', label: 'Startup Tone', off: 0x0039, kind: 'bool', editable: true },
  { group: 'Common', key: 'maxVolume', label: 'Volume', off: 0x003b, kind: 'byte', min: 0, max: 8, editable: true },
  { group: 'Audio & Tones', key: 'volChangePrompt', label: 'Volume Bar', off: 0x0047, kind: 'bool', editable: true },
  { group: 'Common', key: 'showClock', label: 'Show Clock', off: 0x0051, kind: 'bool', editable: true },
  { group: 'Common', key: 'maxHpVolume', label: 'Max Headphone Volume', off: 0x0052, kind: 'byte', min: 0, max: 8, editable: true },
  { group: 'Display', key: 'showChNumber', label: 'Display Channel Number', off: 0x00b8, kind: 'bool', editable: true },
  { group: 'Display', key: 'showContact', label: 'Show Current Contact', off: 0x00b9, kind: 'bool', editable: true },
  { group: 'Common', key: 'keyToneLevel', label: 'Key Tone Level', off: 0x00bb, kind: 'byte', min: 0, max: 15, editable: true, unit: '0 = adjustable' },
  { group: 'Display', key: 'callColor', label: 'Call Display Color', off: 0x00bc, kind: 'byte', options: NAME_COLOR, editable: true },
  { group: 'GPS', key: 'gpsImperial', label: 'GPS Units Imperial', off: 0x00bd, kind: 'bool', editable: true },
  { group: 'Common', key: 'knobLock', label: 'Knob Lock', off: 0x00be, kind: 'bits', bit: 0, editable: true },
  { group: 'Common', key: 'keypadLock', label: 'Keypad Lock', off: 0x00be, kind: 'bits', bit: 1, editable: true },
  { group: 'Common', key: 'sidekeyLock', label: 'Side-key Lock', off: 0x00be, kind: 'bits', bit: 3, editable: true },
  { group: 'Display', key: 'separateDisplay', label: 'Separate Display', off: 0x00e2, kind: 'bool', editable: true },
  { group: 'Display', key: 'keepLastCaller', label: 'Keep Last Caller', off: 0x00e3, kind: 'bool', editable: true },
  { group: 'Common', key: 'roaming', label: 'Roaming', off: 0x00e7, kind: 'bool', editable: true },
  { group: 'Common', key: 'bootReset', label: 'Power-on Reset', off: 0x00ec, kind: 'bool', editable: true },
  { group: 'Common', key: 'forceKeyLock', label: 'Force Key Lock', off: 0x00be, kind: 'bits', bit: 2, editable: true },
  { group: 'Common', key: 'language', label: 'Language', off: 0x0005, kind: 'byte', options: LANGUAGE, editable: true },
  { group: 'Common', key: 'maintainCallCh', label: 'Maintain Call Channel', off: 0x006e, kind: 'bool', editable: true },
  { group: 'Common', key: 'priorityZoneA', label: 'Priority Zone A', off: 0x006f, kind: 'byte', min: 0, max: 250, editable: true, unit: 'zone #' },
  { group: 'Common', key: 'priorityZoneB', label: 'Priority Zone B', off: 0x0070, kind: 'byte', min: 0, max: 250, editable: true, unit: 'zone #' },
  { group: 'Common', key: 'poZoneA', label: 'Power-on Zone A', off: 0x00d8, kind: 'byte', min: 0, max: 249, editable: true, unit: 'zone #' },
  { group: 'Common', key: 'poZoneB', label: 'Power-on Zone B', off: 0x00d9, kind: 'byte', min: 0, max: 249, editable: true, unit: 'zone #' },
  { group: 'DMR', key: 'callEndPrompt', label: 'Call End Prompt', off: 0x003a, kind: 'bool', editable: true },
  { group: 'Messaging', key: 'smsFormat', label: 'SMS Format', off: 0x00c3, kind: 'byte', options: SMS_FMT, editable: true },
  { group: 'Display', key: 'standbyTextColor', label: 'Standby Text Color', off: 0x00c0, kind: 'byte', options: TEXT_COLOR, editable: true },
  { group: 'Display', key: 'standbyBackground', label: 'Standby Background', off: 0x00c1, kind: 'byte', options: BG_IMG, editable: true },
  { group: 'Display', key: 'showLastHeard', label: 'Show Last Heard', off: 0x00c2, kind: 'bool', editable: true },
  { group: 'Display', key: 'channelNameColor', label: 'Channel Name Color', off: 0x00e4, kind: 'byte', options: NAME_COLOR, editable: true },
  { group: 'Display', key: 'txBacklight', label: 'TX Backlight Duration', off: 0x00e1, kind: 'byte', options: BL_DUR, editable: true },
  { group: 'Display', key: 'rxBacklight', label: 'RX Backlight Duration', off: 0x00e6, kind: 'byte', options: BL_DUR, editable: true },
  { group: 'GPS', key: 'bootGpsCheck', label: 'Boot GPS Check', off: 0x00eb, kind: 'bool', editable: true },
  { group: 'Auto-Repeater', key: 'autoRepDirA', label: 'Auto-Repeater A Offset', off: 0x0048, kind: 'byte', options: REP_DIR, editable: true },
  { group: 'Auto-Repeater', key: 'autoRepDirB', label: 'Auto-Repeater B Offset', off: 0x00d4, kind: 'byte', options: REP_DIR, editable: true },
  { group: 'Bluetooth', key: 'bluetooth', label: 'Bluetooth', off: 0x00b1, kind: 'bool', editable: true },
  { group: 'Bluetooth', key: 'btMicGain', label: 'BT Mic Gain', off: 0x00b6, kind: 'byte', min: 0, max: 4, editable: true },
  { group: 'Bluetooth', key: 'btSpeakerGain', label: 'BT Speaker Gain', off: 0x00b7, kind: 'byte', min: 0, max: 4, editable: true },
  { group: 'Key Functions', screen: 'anyKeyFunc', key: 'pfKeyAShort', label: 'PF1 · Short press', off: 0x0010, kind: 'byte', options: KEYFUNC, editable: true },
  { group: 'Key Functions', screen: 'anyKeyFunc', key: 'pfKeyALong', label: 'PF1 · Long press', off: 0x0041, kind: 'byte', options: KEYFUNC, editable: true },
  { group: 'Key Functions', screen: 'anyKeyFunc', key: 'pfKeyBShort', label: 'PF2 · Short press', off: 0x0011, kind: 'byte', options: KEYFUNC, editable: true },
  { group: 'Key Functions', screen: 'anyKeyFunc', key: 'pfKeyBLong', label: 'PF2 · Long press', off: 0x0042, kind: 'byte', options: KEYFUNC, editable: true },
  { group: 'Key Functions', screen: 'anyKeyFunc', key: 'pfKeyCShort', label: 'PF3 · Short press', off: 0x0012, kind: 'byte', options: KEYFUNC, editable: true },
  { group: 'Key Functions', screen: 'anyKeyFunc', key: 'pfKeyCLong', label: 'PF3 · Long press', off: 0x0043, kind: 'byte', options: KEYFUNC, editable: true },
  { group: 'Key Functions', screen: 'anyKeyFunc', key: 'pfKey1Short', label: 'P1 · Short press', off: 0x0013, kind: 'byte', options: KEYFUNC, editable: true },
  { group: 'Key Functions', screen: 'anyKeyFunc', key: 'pfKey1Long', label: 'P1 · Long press', off: 0x0044, kind: 'byte', options: KEYFUNC, editable: true },
  { group: 'Key Functions', screen: 'anyKeyFunc', key: 'pfKey2Short', label: 'P2 · Short press', off: 0x0014, kind: 'byte', options: KEYFUNC, editable: true },
  { group: 'Key Functions', screen: 'anyKeyFunc', key: 'pfKey2Long', label: 'P2 · Long press', off: 0x0045, kind: 'byte', options: KEYFUNC, editable: true },
  // --- Work mode ---
  { group: 'Work Mode', key: 'vfoModeA', label: 'Channel Mode A (VFO)', off: 0x0015, kind: 'bool', editable: true },
  { group: 'Work Mode', key: 'vfoModeB', label: 'Channel Mode B (VFO)', off: 0x0016, kind: 'bool', editable: true },
  { group: 'Work Mode', key: 'memZoneA', label: 'Memory Zone A', off: 0x001f, kind: 'byte', min: 0, max: 249, editable: true, unit: 'zone #' },
  { group: 'Work Mode', key: 'memZoneB', label: 'Memory Zone B', off: 0x0020, kind: 'byte', min: 0, max: 249, editable: true, unit: 'zone #' },
  { group: 'Work Mode', key: 'channelBActive', label: 'Channel B Active', off: 0x002c, kind: 'bool', editable: true },
  { group: 'Work Mode', key: 'subChannel', label: 'Sub Channel (Dual Watch)', off: 0x002d, kind: 'bool', editable: true },
  { group: 'Work Mode', key: 'poChannelsOn', label: 'Enable Power-on Channel', off: 0x00d7, kind: 'bool', editable: true },
  { group: 'Work Mode', key: 'poChannelA', label: 'Power-on Channel A', off: 0x00da, kind: 'byte', min: 0, max: 255, editable: true, unit: 'ch #' },
  { group: 'Work Mode', key: 'poChannelB', label: 'Power-on Channel B', off: 0x00db, kind: 'byte', min: 0, max: 255, editable: true, unit: 'ch #' },
  // --- Common ---
  { group: 'Common', key: 'proMode', label: 'Professional Mode', off: 0x0034, kind: 'bool', editable: true },
  { group: 'Common', key: 'recording', label: 'Recording', off: 0x0022, kind: 'bool', editable: true },
  { group: 'Common', key: 'manDown', label: 'Man Down', off: 0x0024, kind: 'bool', editable: true },
  { group: 'Common', key: 'manDownDelay', label: 'Man Down Delay', off: 0x004f, kind: 'byte', min: 0, max: 255, editable: true, unit: 's' },
  { group: 'Common', key: 'longPressDur', label: 'Long-press Duration', off: 0x0046, kind: 'byte', min: 0, max: 50, editable: true, unit: '×100 ms' },
  { group: 'Common', key: 'muteDelay', label: 'Mute Delay', off: 0x00e9, kind: 'byte', min: 0, max: 255, editable: true, unit: 'min' },
  // --- DMR services ---
  { group: 'DMR', key: 'dmrResetTone', label: 'DMR Reset Tone', off: 0x0032, kind: 'bool', editable: true },
  { group: 'DMR', key: 'filterOwnID', label: 'Filter Own ID', off: 0x0038, kind: 'bool', editable: true },
  { group: 'DMR', key: 'remoteStunKill', label: 'Remote Stun / Kill', off: 0x003c, kind: 'bool', editable: true },
  { group: 'DMR', key: 'remoteMonitor', label: 'Remote Monitor', off: 0x003e, kind: 'bool', editable: true },
  // --- Digital monitor ---
  { group: 'Digital Monitor', key: 'monCCMatch', label: 'Monitor · Color Code Match', off: 0x004a, kind: 'bool', editable: true },
  { group: 'Digital Monitor', key: 'monIDMatch', label: 'Monitor · ID Match', off: 0x004b, kind: 'bool', editable: true },
  { group: 'Digital Monitor', key: 'monTSHold', label: 'Monitor · Time-Slot Hold', off: 0x004c, kind: 'bool', editable: true },
  { group: 'Digital Monitor', key: 'monSlotMatch', label: 'Monitor · Slot Match', off: 0x0049, kind: 'byte', min: 0, max: 2, editable: true },
  // --- Audio & Tones (more) ---
  { group: 'Audio & Tones', key: 'smsAlert', label: 'SMS Alert Tone', off: 0x0029, kind: 'bool', editable: true },
  { group: 'Audio & Tones', key: 'callAlert', label: 'Call Alert Tone', off: 0x002f, kind: 'bool', editable: true },
  { group: 'Audio & Tones', key: 'enhanceAudio', label: 'Enhanced Audio', off: 0x0057, kind: 'bool', editable: true },
  { group: 'Audio & Tones', key: 'steType', label: 'STE Type', off: 0x0017, kind: 'byte', min: 0, max: 4, editable: true },
  { group: 'Audio & Tones', key: 'steFreq', label: 'STE Frequency', off: 0x0018, kind: 'byte', options: STE_FREQ, editable: true },
  { group: 'Audio & Tones', key: 'vfoScanType', label: 'VFO Scan Type', off: 0x000e, kind: 'byte', min: 0, max: 2, editable: true },
  { group: 'Audio & Tones', key: 'lastCallerDisplay', label: 'Last Caller Display', off: 0x004d, kind: 'byte', min: 0, max: 3, editable: true },
  // --- FM broadcast radio ---
  { group: 'FM Radio', key: 'wfmVFO', label: 'FM Radio VFO', off: 0x001e, kind: 'bool', editable: true },
  { group: 'FM Radio', key: 'wfmMonitor', label: 'FM Radio Monitor', off: 0x002b, kind: 'bool', editable: true },
  { group: 'FM Radio', key: 'wfmChannel', label: 'FM Radio Channel', off: 0x001d, kind: 'byte', min: 0, max: 99, editable: true },
  // --- GPS (more) ---
  { group: 'GPS', key: 'gpsTimeZone', label: 'GPS Time Zone', off: 0x0030, kind: 'byte', min: 0, max: 31, editable: true },
  { group: 'GPS', key: 'getGpsPosition', label: 'Get GPS Position', off: 0x003f, kind: 'bool', editable: true },
  { group: 'GPS', key: 'gpsMessage', label: 'Send GPS Message', off: 0x0053, kind: 'bool', editable: true },
  { group: 'GPS', key: 'gpsRangingIntvl', label: 'GPS Ranging Interval', off: 0x00b5, kind: 'byte', min: 0, max: 255, editable: true, unit: 's' },
  // --- Bluetooth (more) ---
  { group: 'Bluetooth', key: 'btAndIntMic', label: 'BT + Internal Mic', off: 0x00b2, kind: 'bool', editable: true },
  { group: 'Bluetooth', key: 'btAndIntSpk', label: 'BT + Internal Speaker', off: 0x00b3, kind: 'bool', editable: true },
  { group: 'Bluetooth', key: 'pluginRecTone', label: 'Plugin Record Tone', off: 0x00b4, kind: 'bool', editable: true },
  { group: 'Bluetooth', key: 'btHoldTime', label: 'BT Hold Time', off: 0x00ed, kind: 'byte', min: 0, max: 255, editable: true, unit: 's' },
  { group: 'Bluetooth', key: 'btRxDelay', label: 'BT RX Delay', off: 0x00ee, kind: 'byte', min: 0, max: 50, editable: true, unit: '×10 ms' },
  // --- Roaming ---
  { group: 'Roaming', key: 'roamStartCond', label: 'Roaming Start Condition', off: 0x00e0, kind: 'byte', min: 0, max: 2, editable: true },
  { group: 'Roaming', key: 'defaultRoamZone', label: 'Default Roaming Zone', off: 0x00dc, kind: 'byte', min: 0, max: 249, editable: true, unit: 'zone #' },
  { group: 'Roaming', key: 'autoRoamPeriod', label: 'Auto-Roam Period', off: 0x00ba, kind: 'byte', min: 0, max: 255, editable: true, unit: 'min' },
  { group: 'Roaming', key: 'autoRoamDelay', label: 'Auto-Roam Delay', off: 0x00bf, kind: 'byte', min: 0, max: 255, editable: true, unit: 's' },
  // --- Repeater check ---
  { group: 'Repeater Check', key: 'repRangeCheck', label: 'Repeater Range Check', off: 0x00dd, kind: 'bool', editable: true },
  { group: 'Repeater Check', key: 'rangeCheckIntvl', label: 'Range Check Interval', off: 0x00de, kind: 'byte', min: 0, max: 255, editable: true, unit: 's' },
  { group: 'Repeater Check', key: 'rangeCheckCount', label: 'Range Check Count', off: 0x00df, kind: 'byte', min: 1, max: 10, editable: true },
  { group: 'Repeater Check', key: 'repCheckNotify', label: 'Range Check Notify', off: 0x00e5, kind: 'bool', editable: true },
  { group: 'Repeater Check', key: 'repCheckNumNotify', label: 'Range Check Notify Count', off: 0x00ea, kind: 'byte', min: 1, max: 10, editable: true },
  { group: 'Boot Display', key: 'introLine1', label: 'Intro Line 1', off: 0x0600, kind: 'ascii', len: 16, editable: true },
  { group: 'Boot Display', key: 'introLine2', label: 'Intro Line 2', off: 0x0610, kind: 'ascii', len: 16, editable: true },
  // Boot password value (qdmr BootSettingsElement @0x02500600, password @+0x20 = region 0x620; ASCII digits, max 8). GD-safe general region. Pairs with the bootPassword enable @0x07.
  { group: 'Common', key: 'bootPasswordChars', label: 'Power-on Password', off: 0x0620, kind: 'ascii', len: 8, editable: true, note: 'digits only, up to 8' },
  // --- General-settings additions (qdmr D878/D868 GeneralSettingsElement @0x02500000; HW-verified encodings 2026-11-30) ---
  { group: 'Work Mode', key: 'displayMode', label: 'Channel / Frequency Display', off: 0x0001, kind: 'byte', options: DISP_MODE, editable: true },
  { group: 'Common', key: 'autoKeyLock', label: 'Auto Key Lock', off: 0x0002, kind: 'bool', editable: true },
  { group: 'Common', key: 'autoShutdown', label: 'Auto Shutdown', off: 0x0003, kind: 'byte', options: AUTO_SHUTDOWN, editable: true },
  { group: 'Boot Display', key: 'bootDisplay', label: 'Power-on Interface', off: 0x0006, kind: 'byte', options: BOOT_DISPLAY, editable: true },
  { group: 'Common', key: 'bootPassword', label: 'Boot Password', off: 0x0007, kind: 'bool', editable: true },
  { group: 'Common', key: 'sqlLevelA', label: 'Squelch Level A', off: 0x0009, kind: 'byte', min: 0, max: 5, editable: true },
  { group: 'Common', key: 'sqlLevelB', label: 'Squelch Level B', off: 0x000a, kind: 'byte', min: 0, max: 5, editable: true },
  { group: 'DMR', key: 'preWaveDelay', label: 'TX Pre-wave Delay', off: 0x001b, kind: 'byte', min: 0, max: 50, editable: true, unit: '×20 ms' },
  { group: 'DMR', key: 'wakeHeadPeriod', label: 'Wake Head Period', off: 0x001c, kind: 'byte', min: 0, max: 50, editable: true, unit: '×20 ms' },
  { group: 'Audio & Tones', key: 'voxSource', label: 'VOX Source', off: 0x0033, kind: 'byte', options: VOX_SOURCE, editable: true },
  { group: 'DMR', key: 'analogCallHold', label: 'Analog Call Hold', off: 0x0050, kind: 'byte', min: 0, max: 60, editable: true, unit: 's' },
  { group: 'Common', key: 'recordDelay', label: 'Record Delay', off: 0x00ae, kind: 'byte', min: 0, max: 50, editable: true, unit: '×200 ms' },
  { group: 'Display', key: 'callDisplayMode', label: 'Call Display Mode', off: 0x00af, kind: 'byte', options: CALL_DISP_MODE, editable: true },
  { group: 'DMR', key: 'fmSendIDAndContact', label: 'Send FM ID with Contact', off: 0x00d5, kind: 'bool', editable: true },
  { group: 'Auto-Repeater', key: 'autoRepOffsetIdxUHF', label: 'Auto-Repeater Offset Index (UHF)', off: 0x0068, kind: 'byte', min: 0, max: 250, editable: true },
  { group: 'Auto-Repeater', key: 'autoRepOffsetIdxVHF', label: 'Auto-Repeater Offset Index (VHF)', off: 0x0069, kind: 'byte', min: 0, max: 250, editable: true },
  { group: 'Auto-Repeater', key: 'autoRepMinVHF', label: 'Auto-Repeater VHF Lower Limit', off: 0x00c4, kind: 'freqle', min: 100, max: 300, editable: true },
  { group: 'Auto-Repeater', key: 'autoRepMaxVHF', label: 'Auto-Repeater VHF Upper Limit', off: 0x00c8, kind: 'freqle', min: 100, max: 300, editable: true },
  { group: 'Auto-Repeater', key: 'autoRepMinUHF', label: 'Auto-Repeater UHF Lower Limit', off: 0x00cc, kind: 'freqle', min: 300, max: 600, editable: true },
  { group: 'Auto-Repeater', key: 'autoRepMaxUHF', label: 'Auto-Repeater UHF Upper Limit', off: 0x00d0, kind: 'freqle', min: 300, max: 600, editable: true },
  { group: 'VFO Scan', key: 'vfoScanMinUHF', label: 'VFO Scan UHF Lower', off: 0x0058, kind: 'freqle', min: 300, max: 600, editable: true },
  { group: 'VFO Scan', key: 'vfoScanMaxUHF', label: 'VFO Scan UHF Upper', off: 0x005c, kind: 'freqle', min: 300, max: 600, editable: true },
  { group: 'VFO Scan', key: 'vfoScanMinVHF', label: 'VFO Scan VHF Lower', off: 0x0060, kind: 'freqle', min: 100, max: 300, editable: true },
  { group: 'VFO Scan', key: 'vfoScanMaxVHF', label: 'VFO Scan VHF Upper', off: 0x0064, kind: 'freqle', min: 100, max: 300, editable: true },
  // --- Alert-tone melody tables (qdmr D868 Tones+Durations; 5 steps, uint16 LE freq@off+2i / dur@off+0x0a+2i).
  //     Not exposed by the Anytone OEM CPS (factory-fixed) — power-user extra. "freq:dur, …" melody string. ---
  { group: 'Alert Tones', key: 'callToneMelody', label: 'Call Tone', off: 0x0072, kind: 'melody', editable: true, note: 'freq:dur pairs, e.g. 910:6, 0:2, 910:3 (Hz:ms, up to 5 steps, 0 Hz = rest)' },
  { group: 'Alert Tones', key: 'idleToneMelody', label: 'Idle Tone', off: 0x0086, kind: 'melody', editable: true, note: 'freq:dur pairs (Hz:ms, up to 5 steps)' },
  { group: 'Alert Tones', key: 'resetToneMelody', label: 'Call Reset Tone', off: 0x009a, kind: 'melody', editable: true, note: 'freq:dur pairs (Hz:ms, up to 5 steps)' },
  // DTMF Setting ▸ DTMF Encode M1–M16 = general region +0x500, 16 × 16 B, one DTMF digit per byte (0-9, A-D = 10-13, * 14, # 15), 0xFF-terminated (OEM probe)
  { group: 'DTMF Encode', key: 'dtmfM1', label: 'M1', off: 0x500, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'DTMF Encode', key: 'dtmfM2', label: 'M2', off: 0x510, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'DTMF Encode', key: 'dtmfM3', label: 'M3', off: 0x520, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'DTMF Encode', key: 'dtmfM4', label: 'M4', off: 0x530, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'DTMF Encode', key: 'dtmfM5', label: 'M5', off: 0x540, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'DTMF Encode', key: 'dtmfM6', label: 'M6', off: 0x550, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'DTMF Encode', key: 'dtmfM7', label: 'M7', off: 0x560, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'DTMF Encode', key: 'dtmfM8', label: 'M8', off: 0x570, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'DTMF Encode', key: 'dtmfM9', label: 'M9', off: 0x580, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'DTMF Encode', key: 'dtmfM10', label: 'M10', off: 0x590, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'DTMF Encode', key: 'dtmfM11', label: 'M11', off: 0x5a0, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'DTMF Encode', key: 'dtmfM12', label: 'M12', off: 0x5b0, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'DTMF Encode', key: 'dtmfM13', label: 'M13', off: 0x5c0, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'DTMF Encode', key: 'dtmfM14', label: 'M14', off: 0x5d0, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'DTMF Encode', key: 'dtmfM15', label: 'M15', off: 0x5e0, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'DTMF Encode', key: 'dtmfM16', label: 'M16', off: 0x5f0, kind: 'dtmfdigits', len: 16, editable: true },
  { group: 'APRS', screen: 'aprs', region: 'ext', key: 'aprsFixBeacon', label: 'Satellite Location', off: 0x6f, kind: 'byte', min: 0, max: 8, editable: true },   // GPS 0 / FIX-1..8 (OEM Optional Setting ▸ GPS/Ranging capture); APRS ▸ Fixed Location Beacon writes the same byte (its read-back always shows "1")
  // ---- D878 extended element @0x02501400 (region 'ext'; NOT written on the GD-AT10G — sector hazard). Offsets = qdmr
  //      ExtendedSettingsElement, each decoded from his radio = the OEM 3.06 display (2026-12-21); 0x6e/0x70/0x72 from OEM writes.
  { group: 'Auto Repeater', region: 'ext', key: 'ar2OffsetIdxUHF', label: 'Auto Repeater2(UHF)', off: 0x22, kind: 'byte', min: 0, max: 255, editable: true },
  { group: 'Auto Repeater', region: 'ext', key: 'ar2OffsetIdxVHF', label: 'Auto Repeater2(VHF)', off: 0x23, kind: 'byte', min: 0, max: 255, editable: true },
  { group: 'Auto Repeater', region: 'ext', key: 'ar2MinVHF', label: 'Min Freq Of Auto Repeater2(VHF)', off: 0x24, kind: 'freqle', min: 100, max: 300, editable: true },
  { group: 'Auto Repeater', region: 'ext', key: 'ar2MaxVHF', label: 'Max Freq Of Auto Repeater2(VHF)', off: 0x28, kind: 'freqle', min: 100, max: 300, editable: true },
  { group: 'Auto Repeater', region: 'ext', key: 'ar2MinUHF', label: 'Min Freq Of Auto Repeater2(UHF)', off: 0x2c, kind: 'freqle', min: 300, max: 600, editable: true },
  { group: 'Auto Repeater', region: 'ext', key: 'ar2MaxUHF', label: 'Max Freq Of Auto Repeater2(UHF)', off: 0x30, kind: 'freqle', min: 300, max: 600, editable: true },
  { group: 'GPS', region: 'ext', key: 'gpsMode', label: 'Gps Mode', off: 0x35, kind: 'byte', min: 0, max: 6, editable: true },
  { group: 'STE', region: 'ext', key: 'steTime', label: 'Ste Time', off: 0x36, kind: 'byte', min: 0, max: 255, editable: true },
  { group: 'DMR', region: 'ext', key: 'manGrpHang', label: 'Manual Dial - Group TG Hold Time', off: 0x37, kind: 'byte', min: 0, max: 60, editable: true },
  { group: 'DMR', region: 'ext', key: 'manPrivHang', label: 'Manual Dial - Private TG Hold Time', off: 0x38, kind: 'byte', min: 0, max: 60, editable: true },
  { group: 'Display', region: 'ext', key: 'chBNameColor', label: 'B Channel Name Color', off: 0x39, kind: 'byte', options: NAME_COLOR, editable: true },
  { group: 'Common', region: 'ext', key: 'encryptionType', label: 'Encryption Type', off: 0x3a, kind: 'byte', min: 0, max: 1, editable: true },
  { group: 'Common', region: 'ext', key: 'totPredict', label: 'TOT Predict', off: 0x3b, kind: 'byte', min: 0, max: 1, editable: true },
  { group: 'Common', region: 'ext', key: 'txPowAgc', label: 'TxPow Agc', off: 0x3c, kind: 'byte', min: 0, max: 1, editable: true },
  { group: 'Display', region: 'ext', key: 'zoneANameColor', label: 'Zone Name Colour A', off: 0x3d, kind: 'byte', options: NAME_COLOR, editable: true },
  { group: 'Display', region: 'ext', key: 'zoneBNameColor', label: 'Zone Name Colour B', off: 0x3e, kind: 'byte', options: NAME_COLOR, editable: true },
  { group: 'Common', region: 'ext', key: 'autoShutdownType', label: 'Auto Shutdown Type', off: 0x3f, kind: 'byte', min: 0, max: 1, editable: true },
  { group: 'Display', region: 'ext', key: 'dispChannelType', label: 'Display Channel Type', off: 0x40, kind: 'bits', bit: 0, editable: true },
  { group: 'Display', region: 'ext', key: 'dispTimeSlot', label: 'Display Time Slot', off: 0x40, kind: 'bits', bit: 1, editable: true },
  { group: 'Display', region: 'ext', key: 'dispColorCode', label: 'Display Color Code', off: 0x40, kind: 'bits', bit: 2, editable: true },
  { group: 'Audio & Tones', region: 'ext', key: 'anaIdleTone', label: 'Ana Idle Channel Tone', off: 0x41, kind: 'byte', min: 0, max: 1, editable: true },
  { group: 'Display', region: 'ext', key: 'dateFormat', label: 'Date Display Format', off: 0x42, kind: 'byte', min: 0, max: 1, editable: true },
  { group: 'Audio & Tones', region: 'ext', key: 'anaMicGain', label: 'Ana Mic Gain', off: 0x43, kind: 'byte', min: 0, max: 5, editable: true },
  { group: 'GPS', region: 'ext', key: 'gpsRoaming', label: 'GPS Roaming', off: 0x44, kind: 'byte', min: 0, max: 1, editable: true },
  { group: 'Alert Tones', region: 'ext', key: 'callEndToneMelody', label: 'Call End Tone', off: 0x46, kind: 'melody', editable: true },
  { group: 'Alert Tones', region: 'ext', key: 'allCallToneMelody', label: 'Call All Tone', off: 0x5a, kind: 'melody', editable: true },
  { group: 'DMR', region: 'ext', key: 'voiceHeaderRep', label: 'Voice header repetitions', off: 0x6e, kind: 'byte', min: 0, max: 255, editable: true },
  { group: 'GPS', region: 'ext', key: 'sateTxPower', label: 'Sate TX Power', off: 0x70, kind: 'byte', min: 0, max: 3, editable: true },
  { group: 'GPS', region: 'ext', key: 'sateAnaSql', label: 'Sate ANA Sql', off: 0x71, kind: 'byte', min: 0, max: 255, editable: true },
  { group: 'GPS', region: 'ext', key: 'sateAosLimit', label: 'Sate Aos Limit', off: 0x72, kind: 'byte', min: 0, max: 255, editable: true },
] as const;
type AnyVal = number | boolean | string;
export function parseAnytoneSettings(general: Buffer, ext?: Buffer): Record<string, AnyVal> {
  const out: Record<string, AnyVal> = {};
  for (const f of ANYTONE_SETTINGS_SCHEMA) {
    const region = (f as any).region === 'ext' ? ext : general;   // ext = D878 extended element @0x02501400 (EXT_SETTINGS_BASE)
    if (!region || f.off >= region.length) continue;
    if (f.kind === 'bool') out[f.key] = region[f.off] !== 0;
    else if (f.kind === 'bits') out[f.key] = (region[f.off] >> (f as any).bit) & 1;
    else if (f.kind === 'ascii') out[f.key] = asciiAt(region, f.off, (f as any).len);
    else if ((f.kind as string) === 'dtmfdigits') out[f.key] = parseDtmfDigits(region, f.off, (f as any).len);
    else if ((f.kind as string) === 'freqle') out[(f as any).key] = region.readUInt32LE((f as any).off) / 1e5;   // uint32 LE, 10 Hz units -> MHz
    else if ((f.kind as string) === 'melody') {   // 5 steps: freq@off+2i, dur@off+0x0a+2i (uint16 LE); dur 0 ends
      const o = (f as any).off; const pairs: string[] = [];
      for (let i = 0; i < 5; i++) pairs.push(`${region.readUInt16LE(o + 2 * i)}:${region.readUInt16LE(o + 0x0a + 2 * i)}`);   // all 5 (a 0-period step mid-table must not drop the rest)
      out[(f as any).key] = pairs.join(', ');
    }
    else out[f.key] = region[f.off];
  }
  return out;
}
export function encodeAnytoneSettings(region: Buffer, vals: Record<string, AnyVal>, which: 'general' | 'ext' = 'general'): Buffer {
  const out = Buffer.from(region);
  for (const f of ANYTONE_SETTINGS_SCHEMA) {
    if (((f as any).region === 'ext') !== (which === 'ext')) continue;
    if (!(f.key in vals) || f.off >= out.length) continue;
    const v = vals[f.key];
    if (f.kind === 'bool') out[f.off] = v ? (out[f.off] || 1) : 0;   // "on" keeps the radio's existing non-zero code (e.g. repCheckNotify=2), so a no-op write doesn't squash it to 1
    else if (f.kind === 'bits') out[f.off] = (out[f.off] & ~(1 << (f as any).bit)) | ((v ? 1 : 0) << (f as any).bit);
    else if (f.kind === 'ascii') writeAscii(out, f.off, (f as any).len, String(v));
    else if ((f.kind as string) === 'dtmfdigits') { if (parseDtmfDigits(out, f.off, (f as any).len) !== String(v ?? '').toUpperCase()) encodeDtmfDigits(out, f.off, (f as any).len, String(v ?? '')); }
    else if ((f.kind as string) === 'freqle') out.writeUInt32LE(Math.round(Number(v) * 1e5) >>> 0, (f as any).off);   // MHz -> 10 Hz units, uint32 LE
    else if ((f.kind as string) === 'melody') {   // "freq:dur, …" -> 5 steps freq@off+2i / dur@off+0x0a+2i; pad unused with 0,0
      const o = (f as any).off;
      const steps = String(v).split(',').map((s) => s.trim()).filter(Boolean).slice(0, 5)
        .map((s) => { const [fr, du] = s.split(':').map((x) => parseInt(x.trim(), 10) || 0); return [fr & 0xffff, du & 0xffff] as [number, number]; });
      for (let i = 0; i < 5; i++) { const [fr, du] = steps[i] ?? [0, 0]; out.writeUInt16LE(fr, o + 2 * i); out.writeUInt16LE(du, o + 0x0a + 2 * i); }
    }
    else out[f.off] = Number(v) & 0xff;
  }
  return out;
}

// ========= D878 pages mapped 2026-12-21 (OEM display of Massi-patched images on the fake radio + OEM write capture) =========
/** Digital ▸ Master Id: one 32-byte record — DMR ID 4-byte BCD (big-endian digits) @+0, Used flag @+4, name ASCII @+5. */
export const MASTERID_BASE = 0x02582000, MASTERID_LEN = 0x20;
export interface AnytoneMasterId { id: number; used: boolean; name: string }
export function parseAnytoneMasterId(r: Buffer): AnytoneMasterId {
  let id = 0; for (let i = 0; i < 4; i++) id = id * 100 + ((r[i] >> 4) & 0x0f) * 10 + (r[i] & 0x0f);
  return { id, used: r[4] === 1, name: asciiAt(r, 5, 16) };
}
export function encodeAnytoneMasterId(orig: Buffer, m: AnytoneMasterId): Buffer {
  const r = Buffer.from(orig.subarray(0, MASTERID_LEN));
  let v = Math.max(0, Math.min(99999999, Math.floor(m.id))); for (let i = 3; i >= 0; i--) { const lo = v % 10; v = Math.floor(v / 10); const hi = v % 10; v = Math.floor(v / 10); r[i] = (hi << 4) | lo; }
  r[4] = m.used ? 1 : 0; writeAscii(r, 5, 16, m.name ?? '');
  return r;
}
/** Common Setting ▸ GPS Roaming: 32 entries × 0x20 — OnOff @+0, Zone @+1 (zone slot, 0xFF Off), Lat deg/min/min-mark @+2..4,
 *  N/S @+5 (0 N, 1 S), Lon deg/min/min-mark @+6..8, E/W @+9 (0 E, 1 W), Radius (m) u32 LE @+0x0C. */
export const GPSROAM_BASE = 0x02504000, GPSROAM_STRIDE = 0x20, GPSROAM_COUNT = 32;
export interface AnytoneGpsRoam { on: boolean; zone: number; latDeg: number; latMin: number; latMark: number; south: boolean; lonDeg: number; lonMin: number; lonMark: number; west: boolean; radius: number }
export function parseAnytoneGpsRoam(region: Buffer): AnytoneGpsRoam[] {
  return Array.from({ length: GPSROAM_COUNT }, (_, i) => { const o = i * GPSROAM_STRIDE; const r = region;
    return { on: r[o] === 1, zone: r[o + 1], latDeg: r[o + 2], latMin: r[o + 3], latMark: r[o + 4], south: r[o + 5] === 1, lonDeg: r[o + 6], lonMin: r[o + 7], lonMark: r[o + 8], west: r[o + 9] === 1, radius: r.readUInt32LE(o + 0x0c) }; });
}
export function encodeAnytoneGpsRoam(orig: Buffer, list: AnytoneGpsRoam[]): Buffer {
  const r = Buffer.from(orig.subarray(0, GPSROAM_COUNT * GPSROAM_STRIDE)); const prev = parseAnytoneGpsRoam(r);
  list.slice(0, GPSROAM_COUNT).forEach((g, i) => { if (JSON.stringify(prev[i]) === JSON.stringify(g)) return;   // raw-baseline: untouched rows keep their bytes
    const o = i * GPSROAM_STRIDE; r[o] = g.on ? 1 : 0; r[o + 1] = g.zone & 0xff; r[o + 2] = g.latDeg & 0xff; r[o + 3] = g.latMin & 0xff; r[o + 4] = g.latMark & 0xff; r[o + 5] = g.south ? 1 : 0;
    r[o + 6] = g.lonDeg & 0xff; r[o + 7] = g.lonMin & 0xff; r[o + 8] = g.lonMark & 0xff; r[o + 9] = g.west ? 1 : 0; r.writeUInt32LE(Math.max(0, Math.floor(g.radius)) >>> 0, o + 0x0c); });
  return r;
}
/** Common Setting ▸ Local Information ("Embedded Message", read-only in the OEM): Producted Date @+0x40, Maintained Description @+0xB0. */
export const LOCALINFO_BASE = 0x02fa0000, LOCALINFO_LEN = 0x100;
/** OEM "Embedded Message" (read-only). +0x20 = Program Password (0xFF = none — the OEM prompts for it on Read; NEVER write),
 *  +0x40 Producted Date, +0x50 Area Code (OEM marker probe 2026-12-21), +0xB0 Maintained Description. */
export function parseAnytoneLocalInfo(r: Buffer): { producedDate: string; areaCode: string; description: string; serial: string } {
  const txt = (o: number, n: number) => { let s = ''; for (let i = 0; i < n; i++) { const c = r[o + i]; if (c === 0 || c === 0xff) break; s += String.fromCharCode(c); } return s; };
  // +0x30 Serial Number (16 ASCII) — shown by the GD CPS v1.27 (fake-radio display, 2026-12-21)
  return { producedDate: txt(0x40, 16), areaCode: txt(0x50, 16), description: txt(0xb0, 0x50), serial: txt(0x30, 16) };
}
