// Anytone D878UVII — Tool ▸ GPS Satellite Data Update (OEM 3.06), byte-exact vs OEM write captures on a fake radio (2026-12-21).
// The OEM loads a celestrak "amateur.txt" TLE file, matches each satellite against a small built-in table (frequencies + CTCSS),
// and writes 11 fixed slots of 0x200 bytes at 0x02EC0000 (0x1600 bytes, one write-only session, ascending). Rows whose name has no
// table entry are not written ("No"); only the first 11 "Yes" rows fit.
//   +0x00 name, first 8 chars (NUL-padded) · +0x08 TLE fields as text: line1[18:32] line1[32:43] line2[8:16] line2[16:25]
//   line2[25:33] line2[33:42] line2[42:51] line2[51:68] (no checksum digits) · zero-pad to +0x60
//   +0x60 RX freq u32 LE (10 Hz) · +0x64 TX freq · +0x68 TX tone type (0 Off/1 CTCSS) · +0x69 RX tone type · +0x6A TX CTCSS index
//   +0x6B RX CTCSS index (index into the Anytone CTCSS table) · +0x6C..0x6F 0 · +0x70 APRS TX freq u32 (0xFFFFFFFF = none) · rest 0.
import { CTCSS_HZ } from './anytone.js';

import { SAT_STRIDE, SAT_SLOTS, SAT_LEN, type SatRow } from './anytone_sat_tle.js';
export { SAT_BASE, SAT_STRIDE, SAT_SLOTS, SAT_LEN, SAT_DB, parseTleFile, type SatRow } from './anytone_sat_tle.js';
const toneIdx = (hz: number) => { const i = CTCSS_HZ.findIndex((h) => Math.abs(h - hz) < 0.05); return i < 0 ? 0 : i; };
export function encodeSatellites(rows: SatRow[]): Buffer {
  const out = Buffer.alloc(SAT_LEN, 0);
  rows.filter((r) => r.write).slice(0, SAT_SLOTS).forEach((r, k) => {
    const o = k * SAT_STRIDE; const l1 = r.l1.padEnd(69), l2 = r.l2.padEnd(69);
    Buffer.from(r.name.slice(0, 8), 'latin1').copy(out, o);
    Buffer.from(l1.slice(18, 32) + l1.slice(32, 43) + l2.slice(8, 16) + l2.slice(16, 25) + l2.slice(25, 33) + l2.slice(33, 42) + l2.slice(42, 51) + l2.slice(51, 68), 'latin1').copy(out, o + 8);
    out.writeUInt32LE(r.rx >>> 0, o + 0x60); out.writeUInt32LE(r.tx >>> 0, o + 0x64);
    out[o + 0x68] = r.txTone ? 1 : 0; out[o + 0x69] = r.rxTone ? 1 : 0; out[o + 0x6a] = r.txTone ? toneIdx(r.txTone) : 0; out[o + 0x6b] = r.rxTone ? toneIdx(r.rxTone) : 0;
    out.writeUInt32LE(0xffffffff, o + 0x70);
  });
  return out;
}
