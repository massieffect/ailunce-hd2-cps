// Retevis RT97S GMRS repeater codec. Ported from CHIRP chirp/drivers/retevis_rt97s.py (GPL).
// The RT97S is a GMRS repeater: 16 channel presets (467 MHz input / 462 MHz output, −5 MHz) plus a
// small settings block. Image = 0x03C0 bytes, read whole; the 0x0350-0x036F calibration curve is
// never written back.
import type { Tone } from './hd2.js';

export const RT97_MEM_SIZE = 0x03c0;
export const RT97_CH_BASE = 0x0010;
export const RT97_CH_LEN = 16;
export const RT97_CHANNELS = 16;
export const RT97_SETTINGS = 0x0330;
/** The OEM (RetevisCps RT97Cps) reads and writes ONLY 0x000–0x33F (DataByteLen 832, 16-byte blocks); never touch 0x340+ (calibration). */
export const RT97_OEM_LEN = 0x0340;
/** Channel presence bitmaps (OEM GetAllInfo: bit n-1 set at 0x320 and 0x322 for every programmed channel). */
export const RT97_BITMAP_A = 0x0320, RT97_BITMAP_B = 0x0322;

// RT97S fixed GMRS repeater input (RX) frequencies; TX = RX − 5 MHz.
export const RT97_RX_FREQS = [467.550, 467.575, 467.600, 467.625, 467.650, 467.675, 467.700, 467.725];
export const RT97_OFFSET = 5.0;
export const RT97_POWER: [number, string][] = [[0, 'Low'], [1, 'High']];          // OEM ChannelPowerList
export const RT97_BW: [number, string][] = [[1, '12.5KHz'], [0, '25KHz']];         // OEM BandWidthList (this order)

// ---- frequency: lbcd, value//10 (10 Hz units). 467.550 MHz = digits 46755000 stored LE. ----
function lbcdToMHz(b: Buffer, o: number): number {
  let s = ''; for (let i = 3; i >= 0; i--) { const hi = b[o + i] >> 4, lo = b[o + i] & 0xf; if (hi > 9 || lo > 9) return NaN; s += `${hi}${lo}`; }
  return Number(s) / 1e5;
}
function mhzToLbcd(mhz: number): Buffer {
  const d = String(Math.round(mhz * 1e5)).padStart(8, '0').slice(-8);
  const out = Buffer.alloc(4);
  for (let i = 0; i < 4; i++) out[3 - i] = (Number(d[2 * i]) << 4) | Number(d[2 * i + 1]);
  return out;
}

// ---- tones (Kenwood ul16 BCD): CTCSS = BCD(Hz*10); DCS = BCD(code) | 0x8000, | 0x4000 if reversed; 0xFFFF = none ----
function bcd4(v: number): number { const d = String(v).padStart(4, '0').slice(-4); return (Number(d[0]) << 12) | (Number(d[1]) << 8) | (Number(d[2]) << 4) | Number(d[3]); }
function unbcd4(v: number): number { return ((v >> 12) & 0xf) * 1000 + ((v >> 8) & 0xf) * 100 + ((v >> 4) & 0xf) * 10 + (v & 0xf); }
function decodeTone(v: number): Tone {
  if (v === 0xffff || v === 0x0000) return { type: 'off' };
  if (v & 0x8000) { const code = unbcd4(v & 0x0fff); return (v & 0x4000) ? { type: 'dcsI', code } : { type: 'dcsN', code }; }
  return { type: 'ctcss', hz: unbcd4(v & 0x3fff) / 10 };
}
function encodeTone(t: Tone): number {
  if (t.type === 'off') return 0xffff;
  if (t.type === 'ctcss') return bcd4(Math.round(t.hz * 10)) & 0x3fff;
  const base = 0x8000 | (bcd4(t.code) & 0x0fff);
  return t.type === 'dcsI' ? base | 0x4000 : base;
}

export interface RT97Channel {
  num: number; rxMHz: number; txMHz: number; rxTone: Tone; txTone: Tone; highPower: boolean; narrow: boolean;
}
export function parseRT97Channel(img: Buffer, n: number): RT97Channel | null {
  const o = RT97_CH_BASE + n * RT97_CH_LEN;
  if (img[o] === 0xff) return null;                      // all-0xff = empty
  const b14 = img[o + 14];
  return {
    num: n + 1, rxMHz: lbcdToMHz(img, o), txMHz: lbcdToMHz(img, o + 4),
    rxTone: decodeTone(img.readUInt16LE(o + 8)), txTone: decodeTone(img.readUInt16LE(o + 10)),
    highPower: ((b14 >> 4) & 1) === 1, narrow: ((b14 >> 3) & 1) === 1,
  };
}
export function parseRT97(img: Buffer): RT97Channel[] {
  const out: RT97Channel[] = [];
  for (let n = 0; n < RT97_CHANNELS; n++) { const c = parseRT97Channel(img, n); if (c) out.push(c); }
  return out;
}

// ---- settings block @ 0x0330, embedded text @ 0x0300/0x0310 (confirmed vs OEM RetevisCps RT97Cps).
// OEM offsets: TailToneEliminate=816&1, TransitFunction=817&0x40, KeyLock=817&0x10, SquelchLevel=820,
// RelayTailDelay=822, EmbeddedText_1=768(16B), EmbeddedText_2=784(16B). (816=0x330, 768=0x300.) ----
export const RT97_EMBED1 = 0x0300, RT97_EMBED2 = 0x0310, RT97_EMBED_LEN = 16;
function readAscii(img: Buffer, o: number, len: number): string {
  let s = ''; for (let i = 0; i < len; i++) { const c = img[o + i]; if (c === 0x00 || c === 0xff) break; if (c >= 0x20 && c < 0x7f) s += String.fromCharCode(c); }
  return s;
}
function writeEmbed(img: Buffer, o: number, text: string): void {
  const t = (text || '').replace(/[^\x20-\x7e]/g, '').slice(0, RT97_EMBED_LEN);  // OEM GetBytesByGB2312En(16): zero-padded (oracle 2026-12-21)
  for (let i = 0; i < RT97_EMBED_LEN; i++) img[o + i] = i < t.length ? t.charCodeAt(i) : 0x00;
}
export interface RT97Settings { tail: boolean; transit: boolean; keylock: boolean; squelch: number; relayDelay: number; embed1: string; embed2: string; }
export function parseRT97Settings(img: Buffer): RT97Settings {
  const b0 = img[RT97_SETTINGS], b1 = img[RT97_SETTINGS + 1];
  return {
    tail: (b0 & 0x01) === 1,
    transit: ((b1 >> 6) & 1) === 1,
    keylock: ((b1 >> 4) & 1) === 1,
    squelch: img[RT97_SETTINGS + 4],
    relayDelay: img[RT97_SETTINGS + 6],
    embed1: readAscii(img, RT97_EMBED1, RT97_EMBED_LEN),
    embed2: readAscii(img, RT97_EMBED2, RT97_EMBED_LEN),
  };
}

// Frequency band = OEM Info page "Frequency" (RT97_Info.FreqType): header byte 5 bits 4-6 (CpsHelper RT97Cps:
// FreqType = (b5 & 0x70) >> 4; pack b5 |= FreqType << 4). OEM FreqList order + ids: 450M-520M=4, 350M-390M=5,
// 136M-174M=3, 400M-520M=1 (the band also bounds the channel RX/TX entry). The low nibble (3) is preserved.
export const RT97_BANDS: Array<{ id: number; name: string; min: number; max: number }> = [
  { id: 4, name: '450M-520M', min: 450, max: 520 }, { id: 5, name: '350M-390M', min: 350, max: 390 },
  { id: 3, name: '136M-174M', min: 136, max: 174 }, { id: 1, name: '400M-520M', min: 400, max: 520 },
];
export function parseRT97Band(img: Buffer): number { return (img[5] >> 4) & 0x07; }
/** Overlay edits onto the original image (raw-baseline: unedited bytes pass through). */
export function encodeRT97(orig: Buffer, channels: RT97Channel[], settings?: RT97Settings, band?: number): Buffer {
  const img = Buffer.from(orig);
  if (band !== undefined && band !== null) img[5] = 3 | ((band << 4) & 0x70);   // OEM RT97Cps pack: array2[5] = 3 | FreqType<<4
  const byNum = new Map(channels.map((c) => [c.num, c]));
  for (let n = 0; n < RT97_CHANNELS; n++) {
    const o = RT97_CH_BASE + n * RT97_CH_LEN;
    const c = byNum.get(n + 1);
    if (!c) {   // deleted (OEM: clearing Rx Freq empties the channel) → the OEM's empty record; untouched if it was already empty
      if (img[o] !== 0xff) { img.fill(0xff, o, o + 12); img[o + 12] = 0; img[o + 13] = 0; img[o + 14] = 0x10; img[o + 15] = 0; }
      continue;
    }
    mhzToLbcd(c.rxMHz).copy(img, o);
    mhzToLbcd(c.txMHz).copy(img, o + 4);
    img.writeUInt16LE(encodeTone(c.rxTone) & 0xffff, o + 8);
    img.writeUInt16LE(encodeTone(c.txTone) & 0xffff, o + 10);
    img[o + 14] = (img[o + 14] & ~0x18) | ((c.highPower ? 1 : 0) << 4) | ((c.narrow ? 1 : 0) << 3);
  }
  // presence bitmaps, recomputed like the OEM (bit set = channel has an Rx frequency)
  for (const base of [RT97_BITMAP_A, RT97_BITMAP_B]) { img[base] = 0; img[base + 1] = 0; }
  for (let n = 0; n < RT97_CHANNELS; n++) if (img[RT97_CH_BASE + n * RT97_CH_LEN] !== 0xff) for (const base of [RT97_BITMAP_A, RT97_BITMAP_B]) img[base + (n >> 3)] |= 1 << (n & 7);
  if (settings) {
    img[RT97_SETTINGS] = (img[RT97_SETTINGS] & ~0x01) | (settings.tail ? 1 : 0);
    img[RT97_SETTINGS + 1] = (img[RT97_SETTINGS + 1] & ~0x50) | ((settings.transit ? 1 : 0) << 6) | ((settings.keylock ? 1 : 0) << 4);
    img[RT97_SETTINGS + 4] = settings.squelch & 0xff;
    img[RT97_SETTINGS + 6] = settings.relayDelay & 0xff;
    if (settings.embed1 != null) writeEmbed(img, RT97_EMBED1, settings.embed1);
    if (settings.embed2 != null) writeEmbed(img, RT97_EMBED2, settings.embed2);
  }
  return img;
}

/** 8-bit sum checksum over a block's data bytes (CHIRP checksum_8bit). */
export function rt97Checksum(data: Buffer): number { let s = 0; for (const b of data) s = (s + b) & 0xff; return s; }
