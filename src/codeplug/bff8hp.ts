// SPDX-License-Identifier: GPL-3.0-or-later
// This file is GPLv3 (NOT MIT like the rest of the project) because its memory map / option lists are
// derived from CHIRP's chirp/drivers/uv5r.py (© Dan Smith and the CHIRP contributors, GPLv3). See NOTICE.md.
//
// Baofeng BF-F8HP codeplug codec — parse/encode the UV-5R image (ident+main+aux).
// Memory map from CHIRP uv5r.py MEM_FORMAT (image offsets; ident = bytes 0-7):
//   channels @0x0008, 16B each, 128 channels     names @0x1008, 16B each (char name[7] + 9 pad)
// Channel 16B: rxfreq[4] lbcd, txfreq[4] lbcd, rxtone u16 LE, txtone u16 LE,
//   +0x0C scode/isuhf, +0x0D txtoneicon, +0x0E ...lowpower(bits1:0),
//   +0x0F unknown3:1,wide:1,unknown4:2,bcl:1,scan:1,pttid:2  (listed MSB-first).
// Freqs: little-endian packed BCD in 10 Hz units (freqHz = bcd * 10). Tones: see decode below.

import type { Tone } from './hd2.js';

export const CH_BASE = 0x0008;
export const NAME_BASE = 0x1008;
export const CH_STRIDE = 16;
export const NAME_STRIDE = 16;
export const BFF8HP_CHANNELS = 128;

// BF-F8HP tri-power: index 0 High(8W) / 1 Med(4W) / 2 Low(1W).
export const BFF8HP_POWER: [number, string][] = [[0, 'High (8W)'], [1, 'Mid (4W)'], [2, 'Low (1W)']];
export const BFF8HP_BW: [number, string][] = [[0, 'Narrow (12.5k)'], [1, 'Wide (25k)']];

// CHIRP chirp_common.DTCS_CODES + 645, sorted (uv5r.py UV5R_DTCS).
const DTCS_CODES = [
  23, 25, 26, 31, 32, 36, 43, 47, 51, 53, 54, 65, 71, 72, 73, 74, 114, 115, 116, 122, 125, 131,
  132, 134, 143, 145, 152, 155, 156, 162, 165, 172, 174, 205, 212, 223, 225, 226, 243, 244, 245,
  246, 251, 252, 255, 261, 263, 265, 266, 271, 274, 306, 311, 315, 325, 331, 332, 343, 346, 351,
  356, 364, 365, 371, 411, 412, 413, 423, 431, 432, 445, 446, 452, 454, 455, 462, 464, 465, 466,
  503, 506, 516, 523, 526, 532, 546, 565, 606, 612, 624, 627, 631, 632, 654, 662, 664, 703, 712,
  723, 731, 732, 734, 743, 754];
const UV5R_DTCS = [...DTCS_CODES, 645].sort((a, b) => a - b);

export interface BFChannel {
  num: number; name: string; rxMHz: number; txMHz: number;
  rxTone: Tone; txTone: Tone; powerCode: number; wideCode: number; scan: boolean;
  scode?: number; pttid?: number; bcl?: boolean;   // CHIRP uv5r.py: scode@byte12 low-nibble, pttid@byte15 b1-0, bcl@byte15 b3
  txNone?: boolean;   // TX freq = 0xFFFFFFFF → receive-only (e.g. NOAA weather channels); preserve on encode
}
export const BF_PTTID: [number, string][] = [[0, 'Off'], [1, 'BOT'], [2, 'EOT'], [3, 'Both']];  // uv5r.py PTTID_LIST

// ---- frequency (little-endian packed BCD, 10 Hz units) ----
function lbcdToMHz(b: Buffer): number {
  // bytes are little-endian; reverse to big-endian digit order, each byte = 2 BCD digits
  let s = '';
  for (let i = 3; i >= 0; i--) { const hi = b[i] >> 4, lo = b[i] & 0xf; if (hi > 9 || lo > 9) return NaN; s += `${hi}${lo}`; }
  return Number(s) / 1e5;   // 10 Hz units -> MHz
}
function mhzToLbcd(mhz: number): Buffer {
  const v = Math.round(mhz * 1e5);                 // 10 Hz units
  const d = String(v).padStart(8, '0').slice(-8);  // 8 digits
  const out = Buffer.alloc(4);
  for (let i = 0; i < 4; i++) { const be = (Number(d[2 * i]) << 4) | Number(d[2 * i + 1]); out[3 - i] = be; } // store little-endian
  return out;
}

// ---- tones (u16) ----
function decodeTone(v: number): Tone {
  if (v === 0 || v === 0xffff) return { type: 'off' };
  if (v >= 0x0258) return { type: 'ctcss', hz: v / 10 };     // CTCSS tenths-of-Hz
  let index: number, inverted = false;                        // DTCS
  if (v > 0x69) { index = v - 0x6a; inverted = true; } else { index = v - 1; }
  const code = UV5R_DTCS[index] ?? 23;
  return inverted ? { type: 'dcsI', code } : { type: 'dcsN', code };
}
function encodeTone(t: Tone): number {
  if (t.type === 'off') return 0xffff;
  if (t.type === 'ctcss') return Math.round(t.hz * 10) & 0xffff;
  const idx = UV5R_DTCS.indexOf(t.code);
  const base = (idx < 0 ? 0 : idx) + 1;
  return t.type === 'dcsI' ? base + 0x69 : base;
}

function chName(img: Buffer, n: number): string {
  const o = NAME_BASE + n * NAME_STRIDE;
  let s = ''; for (let i = 0; i < 7; i++) { const c = img[o + i]; if (c === 0x00 || c === 0xff) break; if (c >= 0x20 && c < 0x7f) s += String.fromCharCode(c); }
  return s.trim();
}

export function parseBFF8HP(img: Buffer): BFChannel[] {
  const out: BFChannel[] = [];
  for (let n = 0; n < BFF8HP_CHANNELS; n++) {
    const o = CH_BASE + n * CH_STRIDE;
    if (img[o] === 0xff) continue;                 // empty channel (rxfreq[0] = 0xff)
    const rxMHz = lbcdToMHz(img.subarray(o, o + 4));
    if (!Number.isFinite(rxMHz) || rxMHz <= 0) continue;
    const b0f = img[o + 0x0f];
    const txRaw = img.subarray(o + 4, o + 8);
    const txNone = txRaw.every((b) => b === 0xff);   // receive-only channel
    out.push({
      num: n + 1, name: chName(img, n), rxMHz, txNone,
      txMHz: txNone ? rxMHz : lbcdToMHz(txRaw),
      rxTone: decodeTone(img.readUInt16LE(o + 8)),
      txTone: decodeTone(img.readUInt16LE(o + 0x0a)),
      powerCode: img[o + 0x0e] & 0x03,             // lowpower (bits 1:0)
      wideCode: (b0f >> 6) & 1,                    // wide bit
      scan: ((b0f >> 2) & 1) === 1,                // scan (0 = skip)
      scode: img[o + 0x0c] & 0x0f,                 // PTT-ID / S-CODE (0-14 → code 1-15)
      pttid: b0f & 0x03,                           // Off/BOT/EOT/Both
      bcl: ((b0f >> 3) & 1) === 1,                 // busy channel lockout
    });
  }
  return out;
}

// ================= SETTINGS (BF-F8HP CPS Basic + Advanced) — struct @ image 0x0E28, from CHIRP uv5r.py =================
export const BF_SET = 0x0e28;   // image offset of the settings struct
// option lists (verbatim from CHIRP uv5r.py)
const L_SAVE: [number, string][] = [[0, 'Off'], [1, '1:1'], [2, '1:2'], [3, '1:3'], [4, '1:4']];
const L_VOX: [number, string][] = [[0, 'OFF'], ...Array.from({ length: 10 }, (_, i) => [i + 1, String(i + 1)] as [number, string])];
const L_TOT: [number, string][] = [...Array.from({ length: 40 }, (_, i) => [i, `${(i + 1) * 15} sec`] as [number, string]), [40, 'Off (if supported by radio)']];   // CHIRP TIMEOUT_LIST text
const L_MODE: [number, string][] = [[0, 'Channel'], [1, 'Name'], [2, 'Frequency']];
const L_COLOR: [number, string][] = [[0, 'Off'], [1, 'Blue'], [2, 'Orange'], [3, 'Purple']];
const L_ALMOD: [number, string][] = [[0, 'Site'], [1, 'Tone'], [2, 'Code']];
const L_VOICE: [number, string][] = [[0, 'Off'], [1, 'English'], [2, 'Chinese']];
const L_RESUME: [number, string][] = [[0, 'TO'], [1, 'CO'], [2, 'SE']];
const L_RPSTE: [number, string][] = [[0, 'OFF'], ...Array.from({ length: 10 }, (_, i) => [i + 1, String(i + 1)] as [number, string])];
const L_STEDELAY: [number, string][] = [[0, 'OFF'], ...Array.from({ length: 10 }, (_, i) => [i + 1, `${(i + 1) * 100} ms`] as [number, string])];
const L_PONMSG: [number, string][] = [[0, 'Full'], [1, 'Message']];
const L_DTMFST: [number, string][] = [[0, 'OFF'], [1, 'DT-ST'], [2, 'ANI-ST'], [3, 'DT+ANI']];  // uv5r.py DTMFST_LIST
const L_PTTID: [number, string][] = [[0, 'Off'], [1, 'BOT'], [2, 'EOT'], [3, 'Both']];  // uv5r.py PTTID_LIST
const L_WORKMODE: [number, string][] = [[0, 'Frequency'], [1, 'Channel']];
const L_AB: [number, string][] = [[0, 'A'], [1, 'B']];
const L_TDRAB: [number, string][] = [[0, 'Off'], [1, 'A'], [2, 'B']];
const L_DTMFSPEED: [number, string][] = Array.from({ length: 196 }, (_, i) => [i, `${50 + i * 10} ms`] as [number, string]);   // uv5r.py DTMFSPEED_LIST (raw > 0xC3 shows as index 0)

/** The BF-F8HP settings schema (label/offset/kind/options), shared with the settings page renderer. */
export const BFF8HP_SETTINGS_SCHEMA = [
  // = CHIRP uv5r.py get_settings(): groups, labels and order exactly as CHIRP's Settings tab shows them (2026-12-23 audit).
  // Work Mode Settings also lists the VFO A/B rows and DTMF Settings the PTT ID / ANI / Alarm codes (rendered from parseBFVfos /
  // parseBFDtmf by the renderer in CHIRP's order). Range Override Parameter is a CHIRP upload switch, not radio data.
  { group: 'Basic Settings', key: 'squelch', label: 'Carrier Squelch Level', off: BF_SET + 0x00, kind: 'byte', min: 0, max: 9, editable: true },
  { group: 'Basic Settings', key: 'save', label: 'Battery Saver', off: BF_SET + 0x03, kind: 'byte', options: L_SAVE, editable: true },
  { group: 'Basic Settings', key: 'abr', label: 'Backlight Timeout', off: BF_SET + 0x06, kind: 'byte', min: 0, max: 24, editable: true },
  { group: 'Basic Settings', key: 'beep', label: 'Beep', off: BF_SET + 0x08, kind: 'bool', editable: true },
  { group: 'Basic Settings', key: 'timeout', label: 'Timeout Timer', off: BF_SET + 0x09, kind: 'byte', options: L_TOT, editable: true },
  { group: 'Basic Settings', key: 'mdfa', label: 'Display Mode (A)', off: BF_SET + 0x15, kind: 'byte', options: L_MODE, editable: true },
  { group: 'Basic Settings', key: 'mdfb', label: 'Display Mode (B)', off: BF_SET + 0x16, kind: 'byte', options: L_MODE, editable: true },
  { group: 'Basic Settings', key: 'wtled', label: 'Standby LED Color', off: BF_SET + 0x1d, kind: 'byte', options: L_COLOR, editable: true },
  { group: 'Basic Settings', key: 'rxled', label: 'RX LED Color', off: BF_SET + 0x1e, kind: 'byte', options: L_COLOR, editable: true },
  { group: 'Basic Settings', key: 'txled', label: 'TX LED Color', off: BF_SET + 0x1f, kind: 'byte', options: L_COLOR, editable: true },
  { group: 'Basic Settings', key: 'roger', label: 'Roger Beep', off: BF_SET + 0x27, kind: 'bool', editable: true },
  { group: 'Advanced Settings', key: 'vox', label: 'VOX Sensitivity', off: BF_SET + 0x04, kind: 'byte', options: L_VOX, editable: true },
  { group: 'Advanced Settings', key: 'tdr', label: 'Dual Watch', off: BF_SET + 0x07, kind: 'bool', editable: true },
  { group: 'Advanced Settings', key: 'tdrab', label: 'Dual Watch TX Priority', off: BF_SET + 0x22, kind: 'byte', options: L_TDRAB, editable: true },
  { group: 'Advanced Settings', key: 'almod', label: 'Alarm Mode', off: BF_SET + 0x20, kind: 'byte', options: L_ALMOD, editable: true },
  { group: 'Advanced Settings', key: 'voice', label: 'Voice', off: BF_SET + 0x0e, kind: 'byte', options: L_VOICE, editable: true },
  { group: 'Advanced Settings', key: 'screv', label: 'Scan Resume', off: BF_SET + 0x12, kind: 'bits', mask: 0x03, options: L_RESUME, editable: true },
  { group: 'Advanced Settings', key: 'bcl', label: 'Busy Channel Lockout', off: BF_SET + 0x17, kind: 'bool', editable: true },
  { group: 'Advanced Settings', key: 'autolk', label: 'Automatic Key Lock', off: BF_SET + 0x18, kind: 'bool', editable: true },
  { group: 'Advanced Settings', key: 'fmradio', label: 'Broadcast FM Radio', off: BF_SET + 0x2a, kind: 'bits', bit: 4, editable: true },
  { group: 'Advanced Settings', key: 'ste', label: 'Squelch Tail Eliminate (HT to HT)', off: BF_SET + 0x23, kind: 'bool', editable: true },
  { group: 'Advanced Settings', key: 'rpste', label: 'Squelch Tail Eliminate (repeater)', off: BF_SET + 0x24, kind: 'byte', options: L_RPSTE, editable: true },
  { group: 'Advanced Settings', key: 'rptrl', label: 'STE Repeater Delay', off: BF_SET + 0x25, kind: 'byte', options: L_STEDELAY, editable: true },
  { group: 'Advanced Settings', key: 'reset', label: 'RESET Menu', off: BF_SET + 0x2a, kind: 'bits', bit: 1, editable: true },
  { group: 'Advanced Settings', key: 'menu', label: 'All Menus', off: BF_SET + 0x2a, kind: 'bits', bit: 0, editable: true },
  { group: 'Other Settings', key: 'fwmsg1', label: 'Firmware Message 1', off: 0x1838, kind: 'ascii', len: 7, editable: false },
  { group: 'Other Settings', key: 'fwmsg2', label: 'Firmware Message 2', off: 0x183f, kind: 'ascii', len: 7, editable: false },
  { group: 'Other Settings', key: 'ponmsg6', label: '6+Power-On Message 1', off: 0x1818, kind: 'ascii', len: 7, editable: false },
  { group: 'Other Settings', key: 'ponmsg62', label: '6+Power-On Message 2', off: 0x181f, kind: 'ascii', len: 7, editable: false },
  { group: 'Other Settings', key: 'ponmsg1', label: 'Power-On Message 1', off: 0x1828, kind: 'ascii', len: 7, editable: true },
  { group: 'Other Settings', key: 'ponmsg2', label: 'Power-On Message 2', off: 0x182f, kind: 'ascii', len: 7, editable: true },
  { group: 'Other Settings', key: 'vhfLo', label: 'VHF Lower Limit (MHz)', off: 0x1909, kind: 'bcd2mhz', min: 1, max: 1000, editable: true },
  { group: 'Other Settings', key: 'vhfHi', label: 'VHF Upper Limit (MHz)', off: 0x190b, kind: 'bcd2mhz', min: 1, max: 1000, editable: true },
  { group: 'Other Settings', key: 'vhfTxEn', label: 'VHF TX Enabled', off: 0x1908, kind: 'bool', editable: true },
  { group: 'Other Settings', key: 'uhfLo', label: 'UHF Lower Limit (MHz)', off: 0x190e, kind: 'bcd2mhz', min: 1, max: 1000, editable: true },
  { group: 'Other Settings', key: 'uhfHi', label: 'UHF Upper Limit (MHz)', off: 0x1910, kind: 'bcd2mhz', min: 1, max: 1000, editable: true },
  { group: 'Other Settings', key: 'uhfTxEn', label: 'UHF TX Enabled', off: 0x190d, kind: 'bool', editable: true },
  { group: 'Other Settings', key: 'ponmsg', label: 'Power-On Message', off: BF_SET + 0x26, kind: 'byte', options: L_PONMSG, editable: true },
  { group: 'Work Mode Settings', key: 'displayab', label: 'Display', off: BF_SET + 0x2a, kind: 'bits', bit: 7, options: L_AB, editable: true },
  { group: 'Work Mode Settings', key: 'workmode', label: 'VFO/MR Mode', off: BF_SET + 0x2c, kind: 'byte', options: L_WORKMODE, editable: true },
  { group: 'Work Mode Settings', key: 'keylock', label: 'Keypad Lock', off: BF_SET + 0x2d, kind: 'bool', editable: true },
  { group: 'Work Mode Settings', key: 'mrcha', label: 'MR A Channel', off: BF_SET + 0x56, kind: 'bits', mask: 0x7f, min: 0, max: 127, editable: true },
  { group: 'Work Mode Settings', key: 'mrchb', label: 'MR B Channel', off: BF_SET + 0x57, kind: 'bits', mask: 0x7f, min: 0, max: 127, editable: true },
  { group: 'DTMF Settings', key: 'aniid', label: 'ANI ID', off: 0x0cb7, kind: 'bits', mask: 0x03, options: L_PTTID, editable: true },
  { group: 'DTMF Settings', key: 'dtmfst', label: 'DTMF Sidetone', off: BF_SET + 0x10, kind: 'byte', options: L_DTMFST, editable: true },
  { group: 'DTMF Settings', key: 'dtmfon', label: 'DTMF Speed (on)', off: 0x0cba, kind: 'byte', options: L_DTMFSPEED, editable: true },
  { group: 'DTMF Settings', key: 'dtmfoff', label: 'DTMF Speed (off)', off: 0x0cbb, kind: 'byte', options: L_DTMFSPEED, editable: true },
  { group: 'DTMF Settings', key: 'pttlt', label: 'PTT ID Delay', off: BF_SET + 0x14, kind: 'byte', min: 0, max: 50, editable: true },
  ...Array.from({ length: 10 }, (_, i) => ({ group: 'Service Settings', key: `vhfsql${i}`, label: `VHF Squelch ${i}`, off: 0x18a8 + i, kind: 'byte', min: 0, max: 123, editable: true })),
  ...Array.from({ length: 10 }, (_, i) => ({ group: 'Service Settings', key: `uhfsql${i}`, label: `UHF Squelch ${i}`, off: 0x18c8 + i, kind: 'byte', min: 0, max: 123, editable: true })),
];

type SettingVal = number | boolean | string;
const bcd2 = (hi: number, lo: number) => (hi >> 4) * 1000 + (hi & 0xf) * 100 + (lo >> 4) * 10 + (lo & 0xf); // 2 bytes BCD → int (e.g. 01 36 → 136)
const toBcd2 = (v: number): [number, number] => { const d = Math.max(0, Math.min(9999, Math.round(v))); return [((Math.floor(d / 1000) % 10) << 4) | (Math.floor(d / 100) % 10), ((Math.floor(d / 10) % 10) << 4) | (d % 10)]; };
export function parseBFF8HPSettings(img: Buffer): Record<string, SettingVal> {
  const out: Record<string, SettingVal> = {};
  for (const f of BFF8HP_SETTINGS_SCHEMA as any[]) {
    if (f.kind === 'bool') out[f.key] = img[f.off] !== 0;
    else if (f.kind === 'bits') out[f.key] = 'bit' in f ? (img[f.off] >> f.bit) & 1 : img[f.off] & f.mask;
    else if (f.kind === 'bcd2mhz') out[f.key] = bcd2(img[f.off], img[f.off + 1]);
    else if (f.kind === 'ascii') { let s = ''; for (let i = 0; i < f.len; i++) { const c = img[f.off + i]; if (c === 0x00 || c === 0xff) break; if (c >= 0x20 && c < 0x7f) s += String.fromCharCode(c); } out[f.key] = s.replace(/\s+$/, ''); }
    else out[f.key] = img[f.off];
  }
  return out;
}
export function encodeBFF8HPSettings(img: Buffer, vals: Record<string, SettingVal>): void {
  for (const f of BFF8HP_SETTINGS_SCHEMA as any[]) {
    if (!(f.key in vals)) continue;
    const v = vals[f.key];
    if (f.kind === 'bool') img[f.off] = v ? 1 : 0;
    else if (f.kind === 'bits') {
      if ('bit' in f) img[f.off] = (img[f.off] & ~(1 << f.bit)) | ((v ? 1 : 0) << f.bit);
      else img[f.off] = (img[f.off] & ~f.mask) | (Number(v) & f.mask);
    } else if (f.kind === 'bcd2mhz') { const [hi, lo] = toBcd2(Number(v)); img[f.off] = hi; img[f.off + 1] = lo; }
    else if (f.kind === 'ascii') { const nm = Buffer.alloc(f.len, 0x20); Buffer.from(String(v).replace(/[^\x20-\x7e]/g, '').slice(0, f.len), 'ascii').copy(nm); nm.copy(img, f.off); }  // space-padded, like the radio
    else img[f.off] = Number(v) & 0xff;
  }
}

// ---- DTMF code table (CHIRP uv5r.py): 15 PTT-ID/S-CODE codes @0x0B08 (5 digits + 11 pad, 16B stride),
// ANI code @0x0CB2 (5 digits), alarm code @0x0C92 (3 digits). Digits = index into DTMF_CHARS; 0xFF = empty.
const DTMF_CHARS = '0123456789 *#ABCD';   // normal (non-HN5RV01) firmware mapping
export const DTMF_CODE_BASE = 0x0b08, DTMF_CODE_STRIDE = 0x10, DTMF_CODE_COUNT = 15, DTMF_ANI_OFF = 0x0cb2, DTMF_ALARM_OFF = 0x0c92;
function decodeDtmf(img: Buffer, o: number, len: number): string {
  let s = ''; for (let i = 0; i < len; i++) { const b = img[o + i]; if (b >= 0x1f) break; s += DTMF_CHARS[b] ?? ''; } return s;
}
function encodeDtmfStr(img: Buffer, o: number, len: number, str: string): void {
  const clean = (str || '').toUpperCase().split('').filter((c) => DTMF_CHARS.indexOf(c) >= 0).slice(0, len);
  for (let i = 0; i < len; i++) img[o + i] = i < clean.length ? DTMF_CHARS.indexOf(clean[i]) : 0xff;
}
export interface BFDtmf { codes: string[]; ani: string; alarm: string; }
export function parseBFDtmf(img: Buffer): BFDtmf {
  const codes: string[] = [];
  for (let i = 0; i < DTMF_CODE_COUNT; i++) codes.push(decodeDtmf(img, DTMF_CODE_BASE + i * DTMF_CODE_STRIDE, 5));
  return { codes, ani: decodeDtmf(img, DTMF_ANI_OFF, 5), alarm: decodeDtmf(img, DTMF_ALARM_OFF, 3) };
}
export function encodeBFDtmf(img: Buffer, d: BFDtmf): void {
  for (let i = 0; i < DTMF_CODE_COUNT; i++) if (d.codes?.[i] != null) encodeDtmfStr(img, DTMF_CODE_BASE + i * DTMF_CODE_STRIDE, 5, d.codes[i]);
  if (d.ani != null) encodeDtmfStr(img, DTMF_ANI_OFF, 5, d.ani);
  if (d.alarm != null) encodeDtmfStr(img, DTMF_ALARM_OFF, 3, d.alarm);
}

// ---- VFO A/B (CHIRP uv5r.py @0x0F10 / 0x0F30): freq[8] & offset[6] = one decimal digit per byte,
// 10-Hz units (MHz = digits/1e5); band bit derived from freq; sftd/scode @+0x14, step @+0x16, power(txpower3)/wide @+0x17.
export const VFO_A_OFF = 0x0f10, VFO_B_OFF = 0x0f30;
function decodeDigits(img: Buffer, o: number, len: number): number { let v = 0; for (let i = 0; i < len; i++) v = v * 10 + (img[o + i] % 10); return v; }
function encodeDigits(img: Buffer, o: number, len: number, v: number): void { let n = Math.round(v); for (let i = len - 1; i >= 0; i--) { img[o + i] = n % 10; n = Math.floor(n / 10); } }
export interface BFVfo { freqMHz: number; offsetMHz: number; rxTone: Tone; txTone: Tone; sftd: number; scode: number; step: number; power: number; wide: number; }
function parseVfo(img: Buffer, base: number): BFVfo {
  const b24 = img[base + 0x14], b27 = img[base + 0x17];
  return {
    freqMHz: decodeDigits(img, base, 8) / 1e5,
    offsetMHz: decodeDigits(img, base + 8, 6) / 1e5,
    rxTone: decodeTone(img.readUInt16LE(base + 0x0e)), txTone: decodeTone(img.readUInt16LE(base + 0x10)),
    sftd: (b24 >> 4) & 0x03, scode: b24 & 0x0f, step: (img[base + 0x16] >> 4) & 0x07,
    power: b27 & 0x03, wide: (b27 >> 6) & 1,
  };
}
function encodeVfo(img: Buffer, base: number, v: BFVfo): void {
  const val = Math.round(v.freqMHz * 1e5);
  encodeDigits(img, base, 8, val);
  encodeDigits(img, base + 8, 6, Math.round(v.offsetMHz * 1e5));
  img[base + 0x12] = (img[base + 0x12] & ~0x01) | (val >= 40000000 ? 1 : 0);   // band bit (derived)
  const isOffTone = (x: number) => x === 0x0000 || x === 0xffff;   // preserve original "off" encoding (0x0000 vs 0xFFFF)
  if (!(v.rxTone.type === 'off' && isOffTone(img.readUInt16LE(base + 0x0e)))) img.writeUInt16LE(encodeTone(v.rxTone) & 0xffff, base + 0x0e);
  if (!(v.txTone.type === 'off' && isOffTone(img.readUInt16LE(base + 0x10)))) img.writeUInt16LE(encodeTone(v.txTone) & 0xffff, base + 0x10);
  img[base + 0x14] = (img[base + 0x14] & ~0x3f) | ((v.sftd & 0x03) << 4) | (v.scode & 0x0f);
  img[base + 0x16] = (img[base + 0x16] & ~0x70) | ((v.step & 0x07) << 4);
  img[base + 0x17] = (img[base + 0x17] & ~0x43) | ((v.wide & 1) << 6) | (v.power & 0x03);
}
export interface BFVfos { a: BFVfo; b: BFVfo; }
export function parseBFVfos(img: Buffer): BFVfos { return { a: parseVfo(img, VFO_A_OFF), b: parseVfo(img, VFO_B_OFF) }; }
export function encodeBFVfos(img: Buffer, v: BFVfos): void { if (v.a) encodeVfo(img, VFO_A_OFF, v.a); if (v.b) encodeVfo(img, VFO_B_OFF, v.b); }

/** Overlay edited channels onto the original image (raw-baseline: unedited bytes pass through). */
export function encodeBFF8HP(orig: Buffer, channels: BFChannel[]): Buffer {
  const img = Buffer.from(orig);
  const byNum = new Map(channels.map((c) => [c.num, c]));
  const before = new Map(parseBFF8HP(orig).map((c) => [c.num, c]));
  const same = (a: BFChannel, b: BFChannel | undefined) => !!b && JSON.stringify([a.name, a.rxMHz, a.txNone ? null : a.txMHz, !!a.txNone, a.rxTone, a.txTone, a.powerCode, a.wideCode, !!a.scan, a.scode ?? b.scode, a.pttid ?? b.pttid, a.bcl ?? b.bcl])
    === JSON.stringify([b.name, b.rxMHz, b.txNone ? null : b.txMHz, !!b.txNone, b.rxTone, b.txTone, b.powerCode, b.wideCode, !!b.scan, b.scode, b.pttid, b.bcl]);
  for (let n = 0; n < BFF8HP_CHANNELS; n++) {
    const o = CH_BASE + n * CH_STRIDE;
    let c = byNum.get(n + 1);
    if (!c) {   // deleted (absent from the full list) → CHIRP erase_memory: record + name = FF; an empty slot stays as-is
      if (img[o] !== 0xff) { img.fill(0xff, o, o + CH_STRIDE); img.fill(0xff, NAME_BASE + n * NAME_STRIDE, NAME_BASE + (n + 1) * NAME_STRIDE); }
      continue;
    }
    if (same(c, before.get(n + 1))) continue;   // unchanged → untouched (CHIRP only rewrites memories that were edited)
    const wasEmpty = orig[o] === 0xff;
    const prev = before.get(n + 1);
    img.fill(0x00, o, o + CH_STRIDE);   // CHIRP set_memory rebuilds the record from zero ("off" tones become 0x0000)
    if (!wasEmpty && prev) c = { ...c, scode: c.scode ?? prev.scode, pttid: c.pttid ?? prev.pttid, bcl: c.bcl ?? prev.bcl };   // CHIRP keeps the old extras unless edited
    mhzToLbcd(c.rxMHz).copy(img, o);
    if (c.txNone) img.fill(0xff, o + 4, o + 8); else mhzToLbcd(c.txMHz).copy(img, o + 4);   // receive-only → TX = 0xFFFFFFFF
    img.writeUInt16LE(c.rxTone.type === 'off' ? 0 : encodeTone(c.rxTone) & 0xffff, o + 8);
    img.writeUInt16LE(c.txTone.type === 'off' ? 0 : encodeTone(c.txTone) & 0xffff, o + 0x0a);
    img[o + 0x0e] = (img[o + 0x0e] & ~0x03) | (c.powerCode & 0x03);
    img[o + 0x0f] = (img[o + 0x0f] & ~0x40) | ((c.wideCode & 1) << 6);
    img[o + 0x0f] = (img[o + 0x0f] & ~0x04) | ((c.scan ? 1 : 0) << 2);
    if (c.scode != null) img[o + 0x0c] = (img[o + 0x0c] & ~0x0f) | (c.scode & 0x0f);
    if (c.pttid != null) img[o + 0x0f] = (img[o + 0x0f] & ~0x03) | (c.pttid & 0x03);
    if (c.bcl != null) img[o + 0x0f] = (img[o + 0x0f] & ~0x08) | ((c.bcl ? 1 : 0) << 3);
    // name (7 chars, 0xFF-padded — UV-5R pads short names with 0xFF, e.g. "GMRS 1" = 47 4d 52 53 20 31 ff)
    const nm = Buffer.alloc(7, 0xff);
    Buffer.from((c.name || '').replace(/[^\x20-\x7e]/g, '').slice(0, 7), 'ascii').copy(nm);
    nm.copy(img, NAME_BASE + n * NAME_STRIDE);
  }
  return img;
}
