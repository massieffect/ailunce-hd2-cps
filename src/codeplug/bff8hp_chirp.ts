// BF-F8HP channels as CHIRP shows them (Memories tab). Pure ports of CHIRP code, no Buffer (the renderer imports this):
//   bfMemFromChannel = uv5r.py get_memory (duplex/offset from RX/TX, split_tone_decode, power/mode/skip, extras)
//   bfChannelFromMem = uv5r.py set_memory (TX from duplex/offset, split_tone_encode)
// Oracle-tested against CHIRP itself (~/massi-config/chirp/tools/uv5r_ops.py) — see PARITY_GAPS "BF-F8HP — CHIRP UI audit".
import type { Tone } from './hd2.js';
import type { BFChannel } from './bff8hp.js';

export const CHIRP_TONES = [67.0, 69.3, 71.9, 74.4, 77.0, 79.7, 82.5, 85.4, 88.5, 91.5, 94.8, 97.4, 100.0, 103.5, 107.2, 110.9, 114.8, 118.8, 123.0, 127.3, 131.8, 136.5, 141.3, 146.2, 151.4, 156.7, 159.8, 162.2, 165.5, 167.9, 171.3, 173.8, 177.3, 179.9, 183.5, 186.2, 189.9, 192.8, 196.6, 199.5, 203.5, 206.5, 210.7, 218.1, 225.7, 229.1, 233.6, 241.8, 250.3, 254.1];
/** uv5r.py UV5R_DTCS = sorted(DTCS_CODES + (645,)) */
export const UV5R_DTCS = [23, 25, 26, 31, 32, 36, 43, 47, 51, 53, 54, 65, 71, 72, 73, 74, 114, 115, 116, 122, 125, 131, 132, 134, 143, 145, 152, 155, 156, 162, 165, 172, 174, 205, 212, 223, 225, 226, 243, 244, 245, 246, 251, 252, 255, 261, 263, 265, 266, 271, 274, 306, 311, 315, 325, 331, 332, 343, 346, 351, 356, 364, 365, 371, 411, 412, 413, 423, 431, 432, 445, 446, 452, 454, 455, 462, 464, 465, 466, 503, 506, 516, 523, 526, 532, 546, 565, 606, 612, 624, 627, 631, 632, 645, 654, 662, 664, 703, 712, 723, 731, 732, 734, 743, 754];
/** uv5r.py UV5R_CHARSET (valid_characters; valid_name_length 7) */
export const UV5R_CHARSET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ 1234567890' + '!@#$%^&*()+-=[]:"\';<>?,./';
export const BF_TMODES = ['', 'Tone', 'TSQL', 'DTCS', 'Cross'];
export const BF_DUPLEXES = ['', '-', '+', 'split', 'off'];
export const BF_CROSS = ['Tone->Tone', 'Tone->DTCS', 'DTCS->Tone', '->Tone', '->DTCS', 'DTCS->', 'DTCS->DTCS'];
export const BF_MODES = ['FM', 'NFM'];
export const BF_POWERS = ['High', 'Med', 'Low'];          // UV5R_POWER_LEVELS3 (memories; the VFO list says "Mid")
export const BF_SKIPS = ['', 'S'];
export const BF_POLS = ['NN', 'NR', 'RN', 'RR'];
export const BF_PTTIDS = ['Off', 'BOT', 'EOT', 'Both'];
export const BF_SCODES = Array.from({ length: 15 }, (_, i) => String(i + 1));
/** valid_bands (Hz): 130–180 MHz and 400–521 MHz */
export const BF_BANDS: Array<[number, number]> = [[130000000, 180000000], [400000000, 521000000]];

export interface BfMem {
  freq: number; name: string; duplex: string; offset: number; tmode: string; rtone: number; ctone: number;
  dtcs: number; rx_dtcs: number; dtcs_polarity: string; cross_mode: string; mode: string; power: string; skip: string;
  bcl: boolean; pttid: number; scode: number;
}
/** chirp_common.Memory() defaults for a fresh memory (+ the uv5r "was_empty" extras = 0). */
export function bfNewMem(freq: number): BfMem {
  return { freq, name: '', duplex: '', offset: 0, tmode: '', rtone: 88.5, ctone: 88.5, dtcs: 23, rx_dtcs: 23, dtcs_polarity: 'NN', cross_mode: 'Tone->Tone', mode: 'FM', power: 'High', skip: '', bcl: false, pttid: 0, scode: 0 };
}
const hz = (mhz: number) => Math.round(mhz * 1e5) * 10;   // the radio stores 10 Hz units
type Spec = [string, number | null, string | null];
function toneSpec(t: Tone): Spec {
  if (t.type === 'ctcss') return ['Tone', t.hz, null];
  if (t.type === 'dcsN') return ['DTCS', t.code, 'N'];
  if (t.type === 'dcsI') return ['DTCS', t.code, 'R'];
  return ['', null, null];
}
/** uv5r.py get_memory over a decoded Massi channel. */
export function bfMemFromChannel(c: BFChannel): BfMem {
  const m = bfNewMem(hz(c.rxMHz));
  const rx = hz(c.rxMHz), tx = hz(c.txMHz);
  if (c.txNone) { m.duplex = 'off'; m.offset = 0; }
  else if (rx === tx) { m.duplex = ''; m.offset = 0; }
  else if (Math.abs(rx - tx) > 70000000) { m.duplex = 'split'; m.offset = tx; }
  else { m.duplex = rx > tx ? '-' : '+'; m.offset = Math.abs(rx - tx); }
  m.name = (c.name ?? '').replace(/\s+$/, '');
  const [txmode, txval, txpol] = toneSpec(c.txTone), [rxmode, rxval, rxpol] = toneSpec(c.rxTone);
  if (txmode === 'Tone') m.rtone = txval!; else if (txmode === 'DTCS') m.dtcs = txval!;
  if (rxmode === 'Tone') m.ctone = rxval!; else if (rxmode === 'DTCS') m.rx_dtcs = rxval!;
  if (txmode === 'Tone' && !rxmode) m.tmode = 'Tone';
  else if (txmode === rxmode && txmode === 'Tone' && m.rtone === m.ctone) m.tmode = 'TSQL';
  else if (txmode === rxmode && txmode === 'DTCS' && m.dtcs === m.rx_dtcs) m.tmode = 'DTCS';
  else if (rxmode || txmode) { m.tmode = 'Cross'; m.cross_mode = `${txmode}->${rxmode}`; }
  m.dtcs_polarity = (txpol ?? 'N') + (rxpol ?? 'N');
  m.skip = c.scan ? '' : 'S';
  m.power = BF_POWERS[c.powerCode] ?? BF_POWERS[0];
  m.mode = c.wideCode ? 'FM' : 'NFM';
  m.bcl = !!c.bcl; m.pttid = c.pttid ?? 0; m.scode = c.scode ?? 0;
  return m;
}
/** uv5r.py set_memory → a Massi channel (encodeBFF8HP then writes it like CHIRP does). */
export function bfChannelFromMem(m: BfMem, num: number): BFChannel {
  const rxMHz = m.freq / 1e6;
  let txMHz = rxMHz, txNone = false;
  if (m.duplex === 'off') txNone = true;
  else if (m.duplex === 'split') txMHz = m.offset / 1e6;
  else if (m.duplex === '+') txMHz = (m.freq + m.offset) / 1e6;
  else if (m.duplex === '-') txMHz = (m.freq - m.offset) / 1e6;
  // split_tone_encode
  let txmode = '', rxmode = '', txval: number | null = null, rxval: number | null = null;
  if (m.tmode === 'Tone') { txmode = 'Tone'; txval = m.rtone; }
  else if (m.tmode === 'TSQL') { txmode = rxmode = 'Tone'; txval = rxval = m.ctone; }
  else if (m.tmode === 'DTCS') { txmode = rxmode = 'DTCS'; txval = rxval = m.dtcs; }
  else if (m.tmode === 'Cross') {
    [txmode, rxmode] = m.cross_mode.split('->', 2) as [string, string];
    if (txmode === 'Tone') txval = m.rtone; else if (txmode === 'DTCS') txval = m.dtcs;
    if (rxmode === 'Tone') rxval = m.ctone; else if (rxmode === 'DTCS') rxval = m.rx_dtcs;
  }
  const mk = (mode: string, val: number | null, pol: string): Tone =>
    mode === 'Tone' ? { type: 'ctcss', hz: val! } : mode === 'DTCS' ? (pol === 'R' ? { type: 'dcsI', code: val! } : { type: 'dcsN', code: val! }) : { type: 'off' };
  return {
    num, name: m.name.slice(0, 7), rxMHz, txMHz, txNone,
    txTone: mk(txmode, txval, m.dtcs_polarity[0]), rxTone: mk(rxmode, rxval, m.dtcs_polarity[1]),
    powerCode: Math.max(0, BF_POWERS.indexOf(m.power)), wideCode: m.mode === 'FM' ? 1 : 0, scan: m.skip !== 'S',
    bcl: m.bcl, pttid: m.pttid, scode: m.scode,
  };
}
/** chirp_common.format_freq: Hz → "146.520000" */
export function chirpFreq(h: number): string { return h ? `${Math.floor(h / 1e6)}.${String(h % 1e6).padStart(6, '0')}` : '0.000000'; }
/** chirp_common.parse_freq: "146.52" (MHz) → Hz; throws on junk. */
export function chirpParseFreq(s: string): number {
  const t = s.trim(); if (!t) return 0;
  if (!/^\d+(\.\d*)?$/.test(t)) throw new Error(`Invalid frequency: ${s}`);
  const [mhz, frac = ''] = t.split('.');
  return Number(mhz) * 1e6 + Number((frac + '000000').slice(0, 6));
}
export function bfFreqValid(h: number): boolean { return BF_BANDS.some(([lo, hi]) => h >= lo && h < hi); }

// CHIRP memedit column visibility (hidden_for) — a hidden cell renders blank.
export const BF_COLS = ['freq', 'name', 'tmode', 'rtone', 'ctone', 'dtcs', 'rx_dtcs', 'dtcs_polarity', 'duplex', 'offset', 'cross_mode', 'mode', 'skip', 'power', 'bcl', 'pttid', 'scode'] as const;
export type BfCol = typeof BF_COLS[number];
export const BF_COL_LABELS: Record<BfCol, string> = { freq: 'Frequency', name: 'Name', tmode: 'Tone Mode', rtone: 'Tone', ctone: 'Tone Squelch', dtcs: 'DTCS', rx_dtcs: 'RX DTCS', dtcs_polarity: 'DTCS Polarity', duplex: 'Duplex', offset: 'Offset/TX Freq', cross_mode: 'Cross Mode', mode: 'Mode', skip: 'Skip', power: 'Power', bcl: 'BCL', pttid: 'PTT ID', scode: 'PTT ID Code' };
export function bfHidden(col: BfCol, m: BfMem): boolean {
  switch (col) {
    case 'rtone': return !(m.tmode === 'Cross' ? m.cross_mode.includes('Tone->') : m.tmode === 'Tone');
    case 'ctone': return !(m.tmode === 'TSQL' || (m.tmode === 'Cross' && m.cross_mode.includes('->Tone')));
    case 'dtcs': return !(m.tmode === 'DTCS' || (m.tmode === 'Cross' && m.cross_mode.includes('DTCS->')));
    case 'rx_dtcs': return !(m.tmode === 'Cross' && m.cross_mode.includes('>DTCS'));
    case 'dtcs_polarity': return !(m.tmode === 'DTCS' || m.cross_mode.includes('DTCS'));
    case 'offset': return m.duplex === '' || m.duplex === 'off';
    case 'cross_mode': return m.tmode !== 'Cross';
    default: return false;
  }
}
export function bfCell(col: BfCol, m: BfMem): string { return bfHidden(col, m) ? '' : bfCellRaw(col, m); }
/** The cell's value regardless of visibility (CHIRP's Properties dialog shows every field). */
export function bfCellRaw(col: BfCol, m: BfMem): string {
  switch (col) {
    case 'freq': return chirpFreq(m.freq);
    case 'offset': return chirpFreq(m.offset);
    case 'rtone': return m.rtone.toFixed(1);
    case 'ctone': return m.ctone.toFixed(1);
    case 'dtcs': return String(m.dtcs).padStart(3, '0');
    case 'rx_dtcs': return String(m.rx_dtcs).padStart(3, '0');
    case 'bcl': return m.bcl ? 'Enabled' : 'Disabled';
    case 'pttid': return BF_PTTIDS[m.pttid] ?? String(m.pttid);
    case 'scode': return BF_SCODES[m.scode] ?? String(m.scode + 1);
    default: return String((m as any)[col] ?? '');
  }
}
/** Choice list for a choice column (null = free-text column). */
export function bfChoices(col: BfCol): string[] | null {
  switch (col) {
    case 'tmode': return BF_TMODES; case 'rtone': case 'ctone': return CHIRP_TONES.map((t) => t.toFixed(1));
    case 'dtcs': case 'rx_dtcs': return UV5R_DTCS.map((d) => String(d).padStart(3, '0'));
    case 'dtcs_polarity': return BF_POLS; case 'duplex': return BF_DUPLEXES; case 'cross_mode': return BF_CROSS;
    case 'mode': return BF_MODES; case 'skip': return BF_SKIPS; case 'power': return BF_POWERS;
    case 'bcl': return ['Disabled', 'Enabled']; case 'pttid': return BF_PTTIDS; case 'scode': return BF_SCODES;
    default: return null;
  }
}
/** Apply an edited cell (CHIRP _digest_value). Returns the new memory; throws on invalid input. */
export function bfSetCell(m: BfMem, col: BfCol, v: string): BfMem {
  const n = { ...m };
  switch (col) {
    case 'freq': n.freq = chirpParseFreq(v); break;
    case 'offset': n.offset = chirpParseFreq(v); break;
    case 'name': n.name = [...v.toUpperCase().slice(0, 7)].filter((ch) => UV5R_CHARSET.includes(ch)).join(''); break;   // Radio.filter_name
    case 'duplex': n.duplex = v; if (v === 'split') n.offset = n.freq; break;   // ChirpDuplexColumn: split asks for the TX freq (starts at RX)
    case 'rtone': n.rtone = parseFloat(v); break;
    case 'ctone': n.ctone = parseFloat(v); break;
    case 'dtcs': n.dtcs = parseInt(v, 10); break;
    case 'rx_dtcs': n.rx_dtcs = parseInt(v, 10); break;
    case 'bcl': n.bcl = v === 'Enabled'; break;
    case 'pttid': n.pttid = BF_PTTIDS.indexOf(v); break;
    case 'scode': n.scode = BF_SCODES.indexOf(v); break;
    default: (n as any)[col] = v;
  }
  return n;
}

/** chirp_common.RadioFeatures.validate_memory (the band checks CHIRP runs before storing an edit). [] = OK. */
export function bfValidate(m: BfMem): string[] {
  const errs: string[] = [];
  const inBand = (f: number) => BF_BANDS.some(([lo, hi]) => lo <= f && f < hi);
  if (!inBand(m.freq)) errs.push(`Frequency ${chirpFreq(m.freq)} is out of supported ranges 130-180MHz, 400-521MHz`);
  if (m.duplex === 'split' || m.duplex === '-' || m.duplex === '+') {
    const tx = m.duplex === 'split' ? m.offset : m.duplex === '-' ? m.freq - m.offset : m.freq + m.offset;
    if (!inBand(tx)) errs.push(`Tx freq ${chirpFreq(tx)} is out of supported range`);
  }
  return errs;
}
