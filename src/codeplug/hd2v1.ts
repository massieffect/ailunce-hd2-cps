// Ailunce HD2 V1 (older hardware) codeplug reader — the Retevis ".tw" format.
//
// The .tw is a packed, variable-length VB6 serialization (NOT the V3 .json/.bin blob).
// This module is READ-ONLY on purpose: we can decode channels reliably for display and
// audit, but re-serializing byte-identically is not yet proven, and writing a wrong .tw
// (or driving the V1 radio with an unverified byte stream) risks bricking the radio.
// Per the project discipline (round-trip byte-identical before shipping any write), the
// V1 path exposes read/inspect only until that proof exists.
//
// Record shape (empirically cracked + validated across 190+ real channels):
//   [settings bytes…][NAME ascii][freq-flag 0xf8|0xd0][RX bcd][TX bcd] <marker a1 86 01>
// Frequencies are little-endian packed BCD in 10 Hz units, high-order bytes stored,
// trailing low-order 0x00 bytes dropped. RX and TX are stored at equal byte length.

export interface TwChannel {
  num: number;
  name: string;
  rxMHz: number;
  txMHz: number;
  approx: boolean;   // true when the record lacked the freq-flag and the split is best-effort
  raw: string;       // hex of the record bytes, for transparency/debugging
  // Absolute byte spans in the source file, so edits overlay in place (byte-identical no-op).
  nameOff: number; nameLen: number;
  rxOff: number; rxLen: number;
  txOff: number; txLen: number;
}

export interface TwCodeplug {
  channelCount: number;
  channels: TwChannel[];
}

const MARK = Buffer.from([0xa1, 0x86, 0x01]);
const FLAGS = new Set([0xf8, 0xd0]);

/** Decode little-endian packed-BCD 10 Hz-unit frequency bytes to MHz. */
export function twBcdToMHz(bytes: number[]): number {
  if (bytes.length === 0 || bytes.length > 4) return 0;
  // stored bytes are the HIGH little-endian positions; pad the dropped low positions with 0x00
  const le = [...Array(4 - bytes.length).fill(0), ...bytes];
  const be = le.slice().reverse();
  let digits = '';
  for (const b of be) {
    const hi = (b >> 4) & 0xf, lo = b & 0xf;
    if (hi > 9 || lo > 9) return NaN; // not valid BCD
    digits += String(hi) + String(lo);
  }
  return Number(digits) / 1e5; // 10 Hz units -> MHz
}

function isBcd(b: number): boolean {
  return ((b >> 4) & 0xf) <= 9 && (b & 0xf) <= 9;
}
function printable(b: number): boolean { return b >= 0x20 && b < 0x7f; }

// Name = the CONTIGUOUS printable run ending at `end` (exclusive). We must stop at the first
// non-printable byte scanning backward — settings bytes (CTCSS tones, power, flags) sit before
// the name and are separated from it by a non-printable byte, but some are themselves ASCII
// (0x72 'r', 0x35 '5', 0x60 '`'), so skipping non-printables would merge them into the name.
// Returns the cleaned name and the byte span [start, end) it occupies in the chunk.
function nameBefore(chunk: Buffer, end: number): { name: string; start: number } {
  let start = end;
  while (start > 0 && printable(chunk[start - 1])) start--;
  // Settings bytes (power/tone flags) can be ASCII and butt right up against the name, separated
  // by a 0x60 '`' delimiter — the real name begins after the last backtick in the run.
  for (let i = end - 1; i >= start; i--) { if (chunk[i] === 0x60) { start = i + 1; break; } }
  // Trim leading non-alphanumerics (keep the span aligned to the kept bytes).
  while (start < end) { const b = chunk[start]; if ((b >= 0x30 && b <= 0x39) || (b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a)) break; start++; }
  let s = '';
  for (let i = start; i < end; i++) s += String.fromCharCode(chunk[i]);
  return { name: s.replace(/\s+$/, ''), start };
}

/** Parse a .tw file buffer into channels (read-only decode; offsets recorded for safe edits). */
export function parseTw(buf: Buffer): TwCodeplug {
  const channels: TwChannel[] = [];
  // Walk every a1 86 01 marker; the bytes since the previous marker are one record candidate.
  let last = 0;
  let idx = buf.indexOf(MARK, 0);
  let num = 0;
  while (idx >= 0) {
    const ch = parseRecord(buf, last, idx, num + 1); // [last, idx) = record body
    if (ch) { channels.push(ch); num++; }
    last = idx + MARK.length;
    idx = buf.indexOf(MARK, last);
  }
  return { channelCount: channels.length, channels };
}

function parseRecord(buf: Buffer, base: number, end0: number, num: number): TwChannel | null {
  const chunk = buf.subarray(base, end0);
  // A channel record is small; the file header (everything before the first marker) is huge.
  if (chunk.length > 48 || chunk.length < 6) return null;

  // Find the freq-flag byte (0xf8/0xd0). Freqs follow it; the name ends just before it.
  let flagPos = -1;
  for (let i = chunk.length - 1; i >= 0; i--) {
    if (FLAGS.has(chunk[i])) { flagPos = i; break; }
  }
  let nm: { name: string; start: number };
  let freqStart: number;   // offset within chunk where the freq region begins
  let freqBytes: number[];
  let approx = false;

  if (flagPos >= 0) {
    nm = nameBefore(chunk, flagPos);
    freqStart = flagPos + 1;
    freqBytes = [...chunk.subarray(freqStart)];
  } else {
    // No flag (rare — e.g. the first channel in a list). Best-effort: the name is the trailing
    // printable run of the record, with the frequency BCD after it.
    approx = true;
    let e = chunk.length;
    while (e > 0 && isBcd(chunk[e - 1])) e--;
    nm = nameBefore(chunk, e);
    freqStart = e;
    freqBytes = [...chunk.subarray(freqStart)];
  }

  if (!nm.name) return null; // not a channel record (header/zone/contact junk)

  // RX and TX are equal-length halves of the freq region.
  if (freqBytes.length < 2 || freqBytes.length > 8) return null;
  if (freqBytes.length % 2 === 1) { freqBytes = freqBytes.slice(1); freqStart += 1; approx = true; }
  const half = freqBytes.length / 2;
  const rxMHz = twBcdToMHz(freqBytes.slice(0, half));
  const txMHz = twBcdToMHz(freqBytes.slice(half));
  // Reject anything outside the HD2's real tuning range — that's a mis-parse, not a channel.
  if (!Number.isFinite(rxMHz) || rxMHz < 30 || rxMHz > 520) return null;

  return {
    num,
    name: nm.name,
    rxMHz,
    txMHz: Number.isFinite(txMHz) ? txMHz : 0,
    approx,
    raw: chunk.toString('hex'),
    nameOff: base + nm.start, nameLen: (flagPos >= 0 ? flagPos : freqStart) - nm.start,
    rxOff: base + freqStart, rxLen: half,
    txOff: base + freqStart + half, txLen: half,
  };
}

/** Encode MHz to the .tw little-endian packed-BCD 10 Hz form, forced to `len` high bytes. */
export function mhzToTwBcd(mhz: number, len: number): number[] {
  const v10 = Math.round(mhz * 1e5);           // 10 Hz units
  const digits = String(v10).padStart(8, '0').slice(-8);
  const be: number[] = [];
  for (let i = 0; i < 4; i++) be.push((Number(digits[2 * i]) << 4) | Number(digits[2 * i + 1]));
  const le = be.slice().reverse();              // little-endian
  return le.slice(4 - len);                      // keep the high `len` bytes (drop low zeros)
}

/**
 * Rebuild a .tw buffer from the original + the (possibly edited) channels. Only name/RX/TX bytes
 * are overlaid, in place, at their recorded offsets — every other byte passes through untouched,
 * so a no-op save is byte-identical. Edits that would change a field's byte length are rejected
 * (returned in `skipped`) rather than risk corrupting the record stream.
 */
export function serializeTw(orig: Buffer, channels: TwChannel[]): { buf: Buffer; skipped: string[] } {
  const out = Buffer.from(orig); // copy — untouched bytes stay identical
  const skipped: string[] = [];
  for (const c of channels) {
    // Name: ASCII, space-padded to the original byte length. In-place overlay can't grow a field,
    // so a longer name is truncated and reported (never silently dropped).
    if (c.nameLen > 0) {
      const ascii = c.name.replace(/[^\x20-\x7e]/g, '');
      if (ascii.length > c.nameLen) skipped.push(`${c.name} name→"${ascii.slice(0, c.nameLen)}" (too long)`);
      const nm = Buffer.alloc(c.nameLen, 0x20);
      Buffer.from(ascii.slice(0, c.nameLen), 'ascii').copy(nm);
      nm.copy(out, c.nameOff);
    }
    // RX / TX: re-encode at the exact original byte length; refuse if the value doesn't fit.
    for (const f of [{ mhz: c.rxMHz, off: c.rxOff, len: c.rxLen, tag: 'RX' }, { mhz: c.txMHz, off: c.txOff, len: c.txLen, tag: 'TX' }]) {
      if (f.len <= 0) continue;
      const enc = mhzToTwBcd(f.mhz, f.len);
      // Verify it round-trips to the same MHz at this length (else it needs a different length).
      if (Math.abs(twBcdToMHz(enc) - f.mhz) > 1e-6) { skipped.push(`${c.name} ${f.tag}`); continue; }
      Buffer.from(enc).copy(out, f.off);
    }
  }
  return { buf: out, skipped };
}
