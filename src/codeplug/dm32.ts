// Baofeng DM-32UV (also DP570UV) codeplug codec — RADIO memory / CPS-file record layout.
//
// Ported from the open RE: infamy/DM32-Protocol-Spec (has a real OEM-CPS serial capture) +
// insideTheFlux/dm32uv-tools. See tools/DM32_FORMAT.md. VALIDATED against the user's own codeplug
// (~/Desktop/Baofeng dm32/KE7JTF.data): the 48-byte channel record + BCD-LE frequency decode read
// his real channels correctly (e.g. MURS1-1 = 151.820 MHz). Round-trips 0-diff on his data.
//
// The codeplug is 4 KB pages; each page's byte at +0xFFF is a LOGICAL BLOCK ID. Channels live in
// logical blocks 0x12..0x41 (0x12 has a uint16 count @0 + records @0x10; 0x13+ are 85 records @0).
import type { Tone } from './hd2.js';

export const DM32_CH_LEN = 48;              // 0x30
export const DM32_CH_FIRST_BLOCK = 0x12;    // logical block id of the first channel page
export const DM32_CH_LAST_BLOCK = 0x41;
export const DM32_CH_BLOCK0_HEADER = 0x10;  // block 0x12: records start here (84 fit); count u16 @0
export const DM32_CH_PER_BLOCK = 85;        // blocks 0x13+ : 85 records from offset 0

// ---- frequency: 8 BCD digits MSD-first, stored little-endian, in 10 Hz*... units (value = digits/100000 MHz) ----
function bcdLeToMHz(b: Buffer, o: number): number {
  let digits = '';
  for (let i = 3; i >= 0; i--) { const byte = b[o + i]; const hi = byte >> 4, lo = byte & 0xf; if (hi > 9 || lo > 9) return NaN; digits += `${hi}${lo}`; }
  return Number(digits) / 100000;
}
function mhzToBcdLe(mhz: number): Buffer {
  const d = String(Math.round(mhz * 100000)).padStart(8, '0').slice(-8);  // 8 digits MSD-first
  const out = Buffer.alloc(4);
  for (let i = 0; i < 4; i++) out[3 - i] = (Number(d[2 * i]) << 4) | Number(d[2 * i + 1]);  // store LE
  return out;
}

// ---- tones: 2 bytes [low, high]. CTCSS = BCD Hz*10 (127.3 -> 73 12). DCS high 0x80 normal / 0xC0 inverted | hundreds; low = tens<<4|ones. ----
function bcdByte(v: number): number { return (v >> 4) * 10 + (v & 0xf); }
function decodeDm32Tone(lo: number, hi: number): Tone {
  if ((lo === 0xff && hi === 0xff) || (lo === 0 && hi === 0)) return { type: 'off' };
  if (hi & 0x80) {                                   // DCS
    const inverted = (hi & 0xc0) === 0xc0;
    const hundreds = hi & 0x0f, tens = (lo >> 4) & 0xf, ones = lo & 0xf;
    const code = hundreds * 100 + tens * 10 + ones;
    return inverted ? { type: 'dcsI', code } : { type: 'dcsN', code };
  }
  return { type: 'ctcss', hz: (bcdByte(hi) * 100 + bcdByte(lo)) / 10 };   // hi=high digits, lo=low digits
}
function encodeDm32Tone(t: Tone): [number, number] {
  if (t.type === 'off') return [0xff, 0xff];
  if (t.type === 'ctcss') {
    const d = String(Math.round(t.hz * 10)).padStart(4, '0').slice(-4);   // 4 BCD digits
    const hi = (Number(d[0]) << 4) | Number(d[1]);
    const lo = (Number(d[2]) << 4) | Number(d[3]);
    return [lo, hi];
  }
  const d = String(t.code).padStart(3, '0');                              // DCS code digits
  const hundreds = Number(d[0]) & 0x0f, tens = Number(d[1]), ones = Number(d[2]);
  const hi = (t.type === 'dcsI' ? 0xc0 : 0x80) | hundreds;
  const lo = (tens << 4) | ones;
  return [lo, hi];
}

export interface DM32Channel {
  num: number; name: string; rxMHz: number; txMHz: number;
  mode: number;          // bits7-4 of 0x18: 0 analog / 1 digital / 2 fixed-analog / 3 fixed-digital
  power: number;         // 0 low / 1 med / 2 high
  wide: boolean;         // 0x19 bit7 (bandwidth; polarity unverified → treat set = wide/25k)
  rxOnly: boolean;       // 0x18 bit3 forbid-TX (independent of the TX-freq field)
  txNone: boolean;       // TX-freq field = FF FF FF FF (no transmit freq stored, e.g. NOAA weather)
  scanAdd: boolean;      // 0x19 bit6
  rxTone: Tone; txTone: Tone;
  colorCode: number;     // 0x1d bits3-0 (digital)
  slot2: boolean;        // 0x1d bit4 (digital; 1 = TS2)
  rxGroupId: number;     // 0x1f bits5-0 (digital; 0 = none)
  squelch: number;       // 0x1c bits7-4
}

export function isDigital(mode: number): boolean { return mode === 1 || mode === 3; }

export function parseDM32Channel(rec: Buffer, num: number): DM32Channel {
  let name = '';   // read to the 0x00 terminator; do NOT trim (a trailing space is real codeplug data)
  for (let i = 0; i < 16; i++) { const c = rec[i]; if (c === 0x00) break; if (c >= 0x20 && c < 0x7f) name += String.fromCharCode(c); }
  const rxMHz = bcdLeToMHz(rec, 0x10);
  const txNone = rec.subarray(0x14, 0x18).equals(Buffer.from([0xff, 0xff, 0xff, 0xff]));
  const txMHz = txNone ? rxMHz : bcdLeToMHz(rec, 0x14);
  const b18 = rec[0x18], b19 = rec[0x19], b1d = rec[0x1d];
  return {
    num, name, rxMHz, txMHz, txNone,
    mode: (b18 >> 4) & 0x0f,
    power: (b18 >> 1) & 0x03,
    wide: ((b19 >> 7) & 1) === 1,
    rxOnly: ((b18 >> 3) & 1) === 1,
    scanAdd: ((b19 >> 6) & 1) === 1,
    rxTone: decodeDm32Tone(rec[0x21], rec[0x22]),
    txTone: decodeDm32Tone(rec[0x23], rec[0x24]),
    colorCode: b1d & 0x0f,
    slot2: ((b1d >> 4) & 1) === 1,
    rxGroupId: rec[0x1f] & 0x3f,
    squelch: (rec[0x1c] >> 4) & 0x0f,
  };
}

/** Overlay an edited channel onto its original 48-byte record (raw-baseline: untouched bytes pass through). */
export function encodeDM32Channel(orig: Buffer, c: DM32Channel): Buffer {
  const rec = Buffer.from(orig.subarray(0, DM32_CH_LEN));
  // name[16]: write chars + a single 0x00 terminator; leave trailing bytes as-is (the CPS does NOT
  // zero-fill past the terminator, so preserving them round-trips 0-diff).
  const nm = Buffer.from((c.name || '').replace(/[^\x20-\x7e]/g, '').slice(0, 16), 'ascii');
  nm.copy(rec, 0);
  if (nm.length < 16) rec[nm.length] = 0x00;
  mhzToBcdLe(c.rxMHz).copy(rec, 0x10);
  if (c.txNone) Buffer.from([0xff, 0xff, 0xff, 0xff]).copy(rec, 0x14);
  else mhzToBcdLe(c.txMHz).copy(rec, 0x14);
  // 0x18: mode(b7-4) | forbidTX(b3) | power(b2-1) | keep lone-worker(b0)
  rec[0x18] = ((c.mode & 0x0f) << 4) | ((c.rxOnly ? 1 : 0) << 3) | ((c.power & 0x03) << 1) | (rec[0x18] & 0x01);
  // 0x19: bandwidth(b7) | scanAdd(b6) | keep scan-list id(b5-2) + low bits
  rec[0x19] = ((c.wide ? 1 : 0) << 7) | ((c.scanAdd ? 1 : 0) << 6) | (rec[0x19] & 0x3f);
  // 0x1d: digital TS(b4) + color code(b3-0); keep upper flag bits (encryption/short-data/tdma)
  rec[0x1d] = (rec[0x1d] & 0xe0) | ((c.slot2 ? 1 : 0) << 4) | (c.colorCode & 0x0f);
  // 0x1f: digital rx-group id (b5-0); keep b7-6
  rec[0x1f] = (rec[0x1f] & 0xc0) | (c.rxGroupId & 0x3f);
  // 0x1c: squelch (b7-4); keep APRS bits
  rec[0x1c] = (rec[0x1c] & 0x0f) | ((c.squelch & 0x0f) << 4);
  const [rlo, rhi] = encodeDm32Tone(c.rxTone); rec[0x21] = rlo; rec[0x22] = rhi;
  const [tlo, thi] = encodeDm32Tone(c.txTone); rec[0x23] = tlo; rec[0x24] = thi;
  return rec;
}

// ---- shared name helpers (raw-baseline: write chars + 0x00 terminator, preserve trailing bytes) ----
function readName(rec: Buffer, o: number, n: number): string {
  let s = ''; for (let i = 0; i < n; i++) { const c = rec[o + i]; if (c === 0x00 || c === 0xff) break; if (c >= 0x20 && c < 0x7f) s += String.fromCharCode(c); }
  return s;
}
function writeName(rec: Buffer, o: number, n: number, name: string): void {
  const nm = Buffer.from((name || '').replace(/[^\x20-\x7e]/g, '').slice(0, n), 'ascii');
  nm.copy(rec, o);
  if (nm.length < n) rec[o + nm.length] = 0x00;   // one terminator; leave the rest (stale bytes) as-is
}

// ================= ZONES (logical blocks 0x5C..0x64, 145-byte records) =================
// Validated vs KE7JTF.data: name @+0x00 (16B, 0xff-padded after \0), channel count u8 @+0x10,
// channel-number list u16 LE @+0x11 (1-based), 0xff after. 28 records/4KB page after a 16B header.
export const DM32_ZONE_LEN = 145;
export const DM32_ZONE_FIRST_BLOCK = 0x5c;
export const DM32_ZONE_LAST_BLOCK = 0x64;
export const DM32_ZONE_HEADER = 0x10;              // records start here in block 0x5c
export const DM32_ZONE_PER_PAGE = 28;              // (0x1000 - header) / 145
export const DM32_ZONE_MAX_CH = 64;
export interface DM32Zone { index: number; name: string; members: number[]; }  // members = 1-based channel numbers
export function parseDM32Zone(rec: Buffer, index: number): DM32Zone {
  const count = rec[0x10];
  const members: number[] = [];
  for (let i = 0; i < count && i < DM32_ZONE_MAX_CH; i++) { const v = rec.readUInt16LE(0x11 + i * 2); if (v === 0xffff || v === 0) break; members.push(v); }
  return { index, name: readName(rec, 0, 16), members };
}
export function encodeDM32Zone(orig: Buffer, z: DM32Zone): Buffer {
  const rec = Buffer.from(orig.subarray(0, DM32_ZONE_LEN));
  writeName(rec, 0, 16, z.name);
  const n = Math.min(z.members.length, DM32_ZONE_MAX_CH);
  rec[0x10] = n;
  for (let i = 0; i < n; i++) rec.writeUInt16LE(z.members[i] & 0xffff, 0x11 + i * 2);
  // Do NOT clear bytes past the list: the radio reads only `count` entries, and the CPS leaves stale
  // bytes there, so preserving the baseline round-trips 0-diff (and a shortened list stays harmless).
  return rec;
}

// ================= SCAN LISTS (logical block 0x11, 57-byte records) =================
// Validated: count u8 @ block +0x00; record 0 @ +0x001. name @+0x00 (11B, stale trailing kept),
// priority ch1 u16 @+0x0F, channel-number list u16 LE @+0x1A (15 max, 0x0000-terminated).
export const DM32_SCAN_LEN = 57;
export const DM32_SCAN_BLOCK = 0x11;
export const DM32_SCAN_FIRST = 0x001;
export const DM32_SCAN_MAX_CH = 15;
export interface DM32ScanList { index: number; name: string; members: number[]; priCh1: number; }
export function parseDM32ScanList(rec: Buffer, index: number): DM32ScanList {
  const members: number[] = [];
  for (let i = 0; i < DM32_SCAN_MAX_CH; i++) { const v = rec.readUInt16LE(0x1a + i * 2); if (v === 0x0000 || v === 0xffff) break; members.push(v); }
  return { index, name: readName(rec, 0, 11), members, priCh1: rec.readUInt16LE(0x0f) };
}
export function encodeDM32ScanList(orig: Buffer, s: DM32ScanList): Buffer {
  const rec = Buffer.from(orig.subarray(0, DM32_SCAN_LEN));
  writeName(rec, 0, 11, s.name);
  rec.writeUInt16LE(s.priCh1 & 0xffff, 0x0f);
  const n = Math.min(s.members.length, DM32_SCAN_MAX_CH);
  for (let i = 0; i < n; i++) rec.writeUInt16LE(s.members[i] & 0xffff, 0x1a + i * 2);
  for (let i = n; i < DM32_SCAN_MAX_CH; i++) rec.writeUInt16LE(0x0000, 0x1a + i * 2);
  return rec;
}

// ================= RADIO IDs (logical block 0x67, 16-byte records) =================
// Validated: count @ block +0x00; records @ +0x010. id u24 LE @+0x00, name @+0x03 (13B).
export const DM32_RID_LEN = 16;
export const DM32_RID_BLOCK = 0x67;
export const DM32_RID_HEADER = 0x10;
export interface DM32RadioId { index: number; id: number; name: string; }
export function parseDM32RadioId(rec: Buffer, index: number): DM32RadioId {
  return { index, id: rec[0] | (rec[1] << 8) | (rec[2] << 16), name: readName(rec, 3, 13) };
}
export function encodeDM32RadioId(orig: Buffer, r: DM32RadioId): Buffer {
  const rec = Buffer.from(orig.subarray(0, DM32_RID_LEN));
  rec[0] = r.id & 0xff; rec[1] = (r.id >> 8) & 0xff; rec[2] = (r.id >> 16) & 0xff;
  writeName(rec, 3, 13, r.name);
  return rec;
}

// ================= SETTINGS (logical block 0x04) =================
// Only the two boot lines are open-documented (confirmed vs KE7JTF.data: "123"/"456"). The rest of the
// DM-32 settings block is undocumented in every open tool; map more via a CPS-diff capture when needed.
export const DM32_SETTINGS_BLOCK = 0x04;
export const DM32_SETTINGS_SCHEMA = [
  { key: 'bootLine1', label: 'Boot Line 1', off: 0x001, kind: 'ascii', len: 14, editable: true },
  { key: 'bootLine2', label: 'Boot Line 2', off: 0x00f, kind: 'ascii', len: 14, editable: true },
] as const;
export function parseDM32Settings(page: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of DM32_SETTINGS_SCHEMA) out[f.key] = readName(page, f.off, f.len);
  return out;
}
export function encodeDM32Settings(page: Buffer, vals: Record<string, string | number | boolean>): Buffer {
  const out = Buffer.from(page);
  for (const f of DM32_SETTINGS_SCHEMA) if (f.key in vals) writeName(out, f.off, f.len, String(vals[f.key]));
  return out;
}

// ================= CONTACTS / TALK GROUPS (logical blocks 0x44..0x48, 24-byte records) =================
// Validated: record 0 (name) @ block +0x002. name @+0x00 (16B), id u24 LE @+0x11 ("Arizona - 10 Min" = 3104).
export const DM32_TG_LEN = 24;
export const DM32_TG_FIRST_BLOCK = 0x44;
export const DM32_TG_LAST_BLOCK = 0x48;
export const DM32_TG_FIRST = 0x002;
export const DM32_TG_PER_PAGE = 170;               // (0x1000 - 2) / 24
export interface DM32Contact { index: number; name: string; id: number; callType: number; }  // callType @+0x10
export function parseDM32Contact(rec: Buffer, index: number): DM32Contact {
  return { index, name: readName(rec, 0, 16), id: rec[0x11] | (rec[0x12] << 8) | (rec[0x13] << 16), callType: rec[0x10] };
}
export function encodeDM32Contact(orig: Buffer, c: DM32Contact): Buffer {
  const rec = Buffer.from(orig.subarray(0, DM32_TG_LEN));
  writeName(rec, 0, 16, c.name);
  rec[0x10] = c.callType & 0xff;
  rec[0x11] = c.id & 0xff; rec[0x12] = (c.id >> 8) & 0xff; rec[0x13] = (c.id >> 16) & 0xff;
  return rec;
}
