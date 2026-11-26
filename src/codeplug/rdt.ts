// Anytone .rdt codeplug parser (covers the Anytone D878UVII+ and its rebrand, the Radioddity
// GD-AT10G — both report model "D878S" in the header and share the .rdt format).
//
// Reverse-engineered from real codeplugs (Maximus Radioddity.rdt / Maximus Plus.rdt):
//   Header starts "V1294" then model string ("D878S"). CHANNEL records = 80 (0x50) bytes:
//     +0x02  rxFreq  u32 LE, 10 Hz units (462.5625 MHz = 46256250)
//     +0x07  txFreq  u32 LE, 10 Hz units
//     +0x30  name    16 bytes, ASCII, 0x00-terminated
//   DMR/analog flag fields (color code / slot / contact / power / bandwidth / tone) live in
//   +0x0c..+0x2f and are still being mapped — TODO before write-back.
// READ-ONLY for now (channel list). Write-back + other record types (contacts, zones, talkgroups)
// are the next phase; do not ship a write until the full record round-trips 0-diff.

// Records are VARIABLE length: [0x30 fixed header][null-terminated name][fixed trailer].
// So record length = 0x30 + nameLen + 1 + TRAILER. TRAILER is per-model (GD-AT10G=0x19,
// D878UVII+=0x1c) and auto-detected by whichever value yields the longest clean channel walk.
import type { Tone } from './hd2.js';

export const RDT_RX_OFF = 0x02;
export const RDT_TX_OFF = 0x07;
export const RDT_NAME_OFF = 0x30;
export const RDT_NAME_LEN = 16;
export const RDT_MODE_OFF = 0x0b;        // 0 = analog, 1 = digital
export const RDT_RXTONE_OFF = 0x12;      // [type u8][index/code u8]  (type: 0 off, 1 CTCSS, 2 DCS)
export const RDT_TXTONE_OFF = 0x16;

// Anytone CTCSS list (index→Hz), verified: index 0x0f=107.2, 0x23=183.5 against his channels.
const CTCSS = [62.5, 67.0, 69.3, 71.9, 74.4, 77.0, 79.7, 82.5, 85.4, 88.5, 91.5, 94.8, 97.4, 100.0,
  103.5, 107.2, 110.9, 114.8, 118.8, 123.0, 127.3, 131.8, 136.5, 141.3, 146.2, 151.4, 156.7, 159.8,
  162.2, 165.5, 167.9, 171.3, 173.8, 177.3, 179.9, 183.5, 186.2, 189.9, 192.8, 196.6, 199.5, 203.5,
  206.5, 210.7, 218.1, 225.7, 229.1, 233.6, 241.8, 250.3, 254.1];
function decodeRdtTone(buf: Buffer, off: number): Tone {
  const type = buf[off], val = buf[off + 1];
  if (type === 1) return { type: 'ctcss', hz: CTCSS[val] ?? 67.0 };
  if (type === 2) return { type: 'dcsN', code: parseInt(buf[off + 2].toString(8), 10) };   // stored decimal → octal code (89→D131); inversion/high-code TODO
  return { type: 'off' };
}

export interface RdtChannel { num: number; name: string; rxMHz: number; txMHz: number; off: number; digital: boolean; rxTone: Tone; txTone: Tone; }
export interface RdtCodeplug { model: string; radioName: string; channels: RdtChannel[]; }

function u32le10ToMHz(buf: Buffer, off: number): number {
  if (off + 4 > buf.length) return NaN;
  return (buf.readUInt32LE(off) * 10) / 1e6;
}
function validFreq(mhz: number): boolean {
  return (mhz >= 130 && mhz <= 180) || (mhz >= 400 && mhz <= 520);
}
function nameAt(buf: Buffer, off: number): string {
  let s = '';
  for (let i = 0; i < RDT_NAME_LEN; i++) { const c = buf[off + i]; if (c === 0x00) break; if (c >= 0x20 && c < 0x7f) s += String.fromCharCode(c); else return ''; }
  return s;
}

/** Length of the null-terminated name at rec+0x30, or -1 if not a clean printable name. */
function nameLenAt(buf: Buffer, rec: number): number {
  const o = rec + RDT_NAME_OFF;
  for (let i = 0; i < RDT_NAME_LEN; i++) { const c = buf[o + i]; if (c === 0x00) return i > 0 ? i : -1; if (c < 0x20 || c >= 0x7f) return -1; }
  return RDT_NAME_LEN;
}

/** Walk variable-length records from `start` with a given trailer size; count valid channels. */
function walkCount(buf: Buffer, start: number, trailer: number): number {
  let rec = start, n = 0;
  while (rec + RDT_NAME_OFF + RDT_NAME_LEN <= buf.length) {
    const nl = nameLenAt(buf, rec);
    if (nl < 0 || !validFreq(u32le10ToMHz(buf, rec + RDT_RX_OFF))) break;
    n++;
    rec += RDT_NAME_OFF + nl + 1 + trailer;   // next record
  }
  return n;
}

/** Find the channel table start + per-model trailer that give the longest clean walk. */
function findChannelTable(buf: Buffer): { start: number; trailer: number } | null {
  let best: { start: number; trailer: number; len: number } | null = null;
  for (let start = 0; start < Math.min(buf.length, 0x1000); start++) {
    if (nameLenAt(buf, start) < 0 || !validFreq(u32le10ToMHz(buf, start + RDT_RX_OFF))) continue;
    for (let trailer = 0x14; trailer <= 0x28; trailer++) {
      const len = walkCount(buf, start, trailer);
      if (len >= 3 && (!best || len > best.len)) best = { start, trailer, len };
    }
  }
  return best ? { start: best.start, trailer: best.trailer } : null;
}

export function parseRdt(buf: Buffer): RdtCodeplug {
  const model = (() => { const m = buf.subarray(0, 0x40).toString('latin1'); const hit = m.match(/D878\w?|GD-?AT10G|D578\w?/); return hit ? hit[0] : 'Anytone'; })();
  const radioName = (() => { // the DMR radio name — first printable run after the fixed header region
    const area = buf.subarray(0x30, 0x90).toString('latin1'); const m = area.match(/[A-Za-z0-9 _-]{3,16}/); return m ? m[0].trim() : '';
  })();
  const channels: RdtChannel[] = [];
  const tbl = findChannelTable(buf);
  if (tbl) {
    let rec = tbl.start;
    while (rec + RDT_NAME_OFF + RDT_NAME_LEN <= buf.length) {
      const nl = nameLenAt(buf, rec);
      const rxMHz = u32le10ToMHz(buf, rec + RDT_RX_OFF);
      if (nl < 0 || !validFreq(rxMHz)) break;
      const name = nameAt(buf, rec + RDT_NAME_OFF);
      const txRaw = u32le10ToMHz(buf, rec + RDT_TX_OFF);   // some models store 0 = simplex (= rx)
      channels.push({
        num: channels.length + 1, name, rxMHz, txMHz: txRaw > 0 ? txRaw : rxMHz, off: rec,
        digital: buf[rec + RDT_MODE_OFF] === 1,
        rxTone: decodeRdtTone(buf, rec + RDT_RXTONE_OFF),
        txTone: decodeRdtTone(buf, rec + RDT_TXTONE_OFF),
      });
      rec += RDT_NAME_OFF + nl + 1 + tbl.trailer;
    }
  }
  return { model, radioName, channels };
}
