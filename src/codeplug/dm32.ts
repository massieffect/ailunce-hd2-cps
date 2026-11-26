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
