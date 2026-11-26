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
}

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
  if (flags & 0x01) return { type: 'ctcss', hz: CTCSS_HZ[rec[11]] ?? 67.0 };       // rx_ctcss (index rec[11])
  if (flags & 0x02) return decodeDcs(rec.readUInt16LE(14));                         // rx_dcs (dcs_receive @14)
  return { type: 'off' };
}
function decodeTxTone(rec: Buffer): Tone {
  const flags = rec[9];
  if (flags & 0x04) return { type: 'ctcss', hz: CTCSS_HZ[rec[10]] ?? 67.0 };        // tx_ctcss (index rec[10])
  if (flags & 0x08) return decodeDcs(rec.readUInt16LE(12));                         // tx_dcs (dcs_transmit @12)
  return { type: 'off' };
}

function chName(rec: Buffer): string {
  let s = '';
  for (let i = 0; i < 16; i++) { const c = rec[35 + i]; if (c === 0x00) break; if (c >= 0x20 && c < 0x7f) s += String.fromCharCode(c); }
  return s.trim();
}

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
  };
}

/** Overlay an edited channel onto its original 64-byte record (raw-baseline: unedited bytes pass through). */
export function encodeAnytoneChannel(orig: Buffer, c: AnytoneChannel): Buffer {
  const rec = Buffer.from(orig.subarray(0, 64));
  // frequency: keep the record's repeater-mode; write rx, and tx as abs or offset to match.
  const repMode = (rec[8] >> 6) & 3;
  mhzToBcdFreq(c.rxMHz).copy(rec, 0);
  let txField = c.txMHz;
  if (repMode === 1) txField = Math.abs(c.txMHz - c.rxMHz);
  else if (repMode === 2) txField = Math.abs(c.rxMHz - c.txMHz);
  else if (Math.abs(c.txMHz - c.rxMHz) < 1e-6) txField = 0;  // simplex stored as 0 offset
  mhzToBcdFreq(txField).copy(rec, 4);
  // byte 8: mode / power / bandwidth / (keep repeater bits)
  rec[8] = (rec[8] & 0xc0) | (c.mode & 0x03) | ((c.power & 0x03) << 2) | ((c.wide ? 1 : 0) << 4);
  // byte 9: rewrite the 4 tone-enable bits (0x0f) + rx_only (0x20); keep reverse/call_confirm/talkaround.
  let f9 = rec[9] & ~0x0f & ~0x20;
  if (c.rxTone.type === 'ctcss') { f9 |= 0x01; rec[11] = ctcssIndexForHz(c.rxTone.hz); }
  else if (c.rxTone.type === 'dcsN' || c.rxTone.type === 'dcsI') { f9 |= 0x02; rec.writeUInt16LE(encodeDcs(c.rxTone.code, c.rxTone.type === 'dcsI'), 14); }
  if (c.txTone.type === 'ctcss') { f9 |= 0x04; rec[10] = ctcssIndexForHz(c.txTone.hz); }
  else if (c.txTone.type === 'dcsN' || c.txTone.type === 'dcsI') { f9 |= 0x08; rec.writeUInt16LE(encodeDcs(c.txTone.code, c.txTone.type === 'dcsI'), 12); }
  if (c.rxOnly) f9 |= 0x20;
  rec[9] = f9;
  rec.writeUInt16LE(c.contactIndex & 0xffff, 20);
  rec[26] = (rec[26] & ~0x03) | (c.admit & 0x03);
  rec[27] = c.scanListIndex & 0xff;
  rec[28] = c.rxGroupIndex & 0xff;
  rec[32] = (rec[32] & ~0x0f) | (c.colorCode & 0x0f);
  rec[33] = (rec[33] & ~0x01) | (c.slot2 ? 1 : 0);
  // name[16] @35, zero-filled
  const nm = Buffer.alloc(16, 0x00);
  Buffer.from((c.name || '').replace(/[^\x20-\x7e]/g, '').slice(0, 16), 'ascii').copy(nm);
  nm.copy(rec, 35);
  return rec;
}

// ---- contact (100 bytes) — for talkgroup/name display ----
export interface AnytoneContact { index: number; type: number; name: string; id: number; }
export function parseAnytoneContact(rec: Buffer, index: number): AnytoneContact {
  let name = '';
  for (let i = 0; i < 16; i++) { const c = rec[1 + i]; if (c === 0x00) break; if (c >= 0x20 && c < 0x7f) name += String.fromCharCode(c); }
  // id[4] BCD 8-digit (MSD first) @35
  let id = 0;
  for (let i = 0; i < 4; i++) { const b = rec[35 + i]; id = id * 100 + (b >> 4) * 10 + (b & 0xf); }
  return { index, type: rec[0], name: name.trim(), id };
}
