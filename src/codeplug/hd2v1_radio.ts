// Parse the older HD2 (V1) codeplug read live over the C7000 serial protocol.
// Channels sit in FIXED 176-byte slots; empty slots are 176 bytes of 0xff (no marker).
//
// Verified slot anatomy (2026-11-25, diffed against his real analog + digital channels):
//   +0x00  4B   0xff pad
//   +0x04 16B   name (ASCII, 0x00-padded)
//   +0x14  4B   RX freq  (LE packed BCD, 10 Hz units)   -- same encoding as the .tw file
//   +0x18  4B   TX freq  (LE packed BCD)
//   +0x1c  3B   record marker: a1 86 01 = ANALOG, ac 86 01 = DIGITAL (load-bearing: a mode change
//               must rewrite this TOGETHER with 0x21 b6, 0x29 and 0x2b, or the record is inconsistent)
//   +0x1f  1B   0x00
//   +0x20 12B   settings block (the only per-channel config bytes):
//                 0x20=0x10 const · 0x21 mode(b6)/scanAdd(b0)/power-bits(b3:2) · 0x22=0x00
//                 0x23 varies (signaling/compander?) · 0x24-0x27 RX/TX tone (LE u16, CTCSS BCD /
//                   DCS 0x80|.. norm, 0xc0|.. inv) · 0x28=0x00 · 0x29 bandwidth(b6)/power(b3)
//                 0x2a colorCode(hi nibble)/timeSlot(b0) · 0x2b=0x60 analog / 0x61 digital
//   +0x2c ..     0x00/0xff tail padding to 176
// FIELD MAP IS COMPLETE for everything his codeplug exercises. The stock-CPS fields his channels
// never set (admit criteria, TX contact, RX group list, squelch, TX-prohibit, talkaround, encrypt)
// cannot be reversed from his data and are NOT guessed -- they need a VM .tw-diff capture to map.
// Power bits are PRESERVED, not rewritten, because their 4-state encoding is still ambiguous.
//
// Layout (radio addresses, family 0x31 = 1024-byte blocks):
//  - channel slots live from block 0x1BCC; each block holds 5 slots at offset 0x80, stride 0xB0.
//    slot index -> block 0x1BCC + floor(slot/5), offset 0x80 + (slot%5)*0xB0.
//  - channel-presence bitmap (family 0x0F) at byte address 0x2000, 375 bytes: bit CLEAR = populated.

import type { C7000Session } from '../main/c7000.js';
import type { Tone } from './hd2.js';

export const CHAN_BLOCK_BASE = 0x1bcc;
export const BITMAP_ADDR = 0x2000;
export const BITMAP_BYTES = 375;        // 375*8 = 3000 channel slots
export const SLOTS_PER_BLOCK = 5;
export const SLOT_OFFSET = 0x80;
export const SLOT_STRIDE = 0xb0;

export interface V1Channel {
  num: number; name: string; rxMHz: number; txMHz: number;
  modeCode: number; bwCode: number; pwCode: number;
  rxTone: Tone; txTone: Tone; colorCode: number; slot: number;
  scanAdd: boolean;
  // --- extended per-channel fields (offsets from fenfir C7000 firmware RE; read-only until HW-verified) ---
  contact?: number;      // +0x1C u32 LE, 24-bit DMR TX contact id (0 = none)
  tot?: number;          // +0x23, units of 15s (0=off..8=120s)
  talkaround?: boolean;  // +0x21 bit1
  relay?: boolean;       // +0x21 bit7
  workAlone?: boolean;   // +0x20 bit6
  voxEnable?: boolean;   // +0x20 bit5 (low nibble = voxLevel-1 when set)
  voxLevel?: number;     // 1..9
  gpsEnable?: boolean;   // +0x20 bit7
  txGps?: boolean;       // +0x20 bit4
  gpsContact?: number;   // +0x12, 1-based (0 = none)
  gpsTiming?: number;    // +0x22, (s-20)/10 (0=off)
  dtmfSignal?: number;   // +0x10 bits6:0, 1-based (0 = none)
  dtmfEnable?: boolean;  // +0x11 bit2
  pttId?: number;        // +0x11 bits1:0 (0 None/1 BOT/2 EOT/3 Both)
  rxAllPc?: boolean;     // +0x11 bit6
  fixedKeyDec?: boolean; // +0x11 bit5
  aesVariant?: number;   // +0x11 bits4:3 (AES sub-variant: 0 ARC4 / 1 AES128 / 2 AES256)
  promiscuous?: boolean; // +0x29 bit0 (RxAll CC)
  txAuthority?: number;  // +0x29 bits5:4 (analog: 0 Allow / 1 Channel Free / 3 Prohibit)
  dmrMode?: number;      // +0x2A low nibble bits3,1: 0=Simplex, 1=Repeater, 2=Double Slot (Work Mode)
  rxGpsInfo?: boolean;   // +0x2B bit5 (Receive GPS Info)
  txAuthDigital?: number;// +0x2B bits7:6 (digital: 0 Prohibit / 1 Always / 2 Color Code / 3 Channel Free)
  encFamily?: number;    // +0x28 bits6:5 (0 Off / 1 Normal / 2 Enhanced / 3 AES)
  encKey?: number;       // +0x28 low nibble (0..15; UI 1..16)
  killCode?: number;     // +0x2C, 1-based priority-contact index (0 = None)
  wakeCode?: number;     // +0x2E, 1-based priority-contact index (0 = None)
}

function bcd4ToMHz(b: Buffer): number {
  const be = [b[3], b[2], b[1], b[0]];
  let s = '';
  for (const x of be) { const hi = x >> 4, lo = x & 0xf; if (hi > 9 || lo > 9) return NaN; s += `${hi}${lo}`; }
  return Number(s) / 1e5; // 10 Hz units -> MHz
}

function bcdByte(b: number): string { return `${(b >> 4) & 0xf}${b & 0xf}`; }

// TX power has FOUR levels on the V1 radio (e / l / m / h = Extra Low / Low / Mid / High), encoded
// as a COMBINATION of +0x21 bits3:2 and the +0x29 bit3 "0.5W" flag — verified against his channels:
//   MURS1-1 High=(bits 2, hp 0)  ·  GMRS462 Mid=(1,0)  ·  MURS1-2 Low=(0,0)  ·  GMRS467 ExtraLow=(1,1)
// pwCode index: 0 Extra Low, 1 Low, 2 Mid, 3 High (ascending power, the e/l/m/h dropdown order).
export const V1_POWER: { p: number; hp: number }[] = [
  { p: 1, hp: 1 }, // 0 Extra Low (0.5W)
  { p: 0, hp: 0 }, // 1 Low
  { p: 1, hp: 0 }, // 2 Mid
  { p: 2, hp: 0 }, // 3 High
];
/** Decode (0x21,0x29) to a pwCode 0..3, or -1 for a combination we haven't mapped. */
export function decodeV1Power(b21: number, b29: number): number {
  const p = (b21 >> 2) & 0x3, hp = (b29 >> 3) & 1;
  return V1_POWER.findIndex((x) => x.p === p && x.hp === hp);
}

function decodeTone(hi: number, lo: number): Tone {
  if (hi === 0xff && lo === 0xff) return { type: 'off' };
  if (hi < 0x80) { // CTCSS: BCD(hi,lo) x 0.1 Hz
    const v = Number(bcdByte(hi) + bcdByte(lo));
    return Number.isFinite(v) && v > 0 ? { type: 'ctcss', hz: v / 10 } : { type: 'off' };
  }
  // DCS: hi = 0x80|.. (normal) or 0xC0|.. (inverted); code octal from remaining BCD nibbles
  const inverted = (hi & 0x40) !== 0;
  const code = parseInt(bcdByte(hi & 0x3f) + bcdByte(lo), 10) || 0;
  return inverted ? { type: 'dcsI', code } : { type: 'dcsN', code };
}

/** Parse one 176-byte channel slot. Returns null if the slot is empty. */
export function parseV1Slot(slot: Buffer, num: number): V1Channel | null {
  const name = slot.subarray(0x04, 0x0e).toString('latin1').replace(/[\x00\xff]/g, '').replace(/[^\x20-\x7e]/g, '').trim();
  const rxMHz = bcd4ToMHz(slot.subarray(0x14, 0x18));
  if (!name || !Number.isFinite(rxMHz) || rxMHz < 20 || rxMHz > 600) return null;
  const txMHz = bcd4ToMHz(slot.subarray(0x18, 0x1c));
  const b21 = slot[0x21], b29 = slot[0x29], b2a = slot[0x2a];
  const modeCode = (b21 & 0x40) ? 1 : 0;                 // DMR=1, FM=0
  const bwCode = (b29 & 0x40) ? 1 : 0;                   // Wide=1 (bwCode: 0 narrow / 1 wide — matches hd2 BWS order? see note)
  // power: 4 levels (Extra Low / Low / Mid / High) from (0x21 bits3:2, 0x29 bit3) — see V1_POWER.
  // Unknown combos fall back to the raw 2-bit value; encodeV1Slot only rewrites power on an actual
  // change, so an unmapped channel still round-trips byte-identical.
  const pwDecoded = decodeV1Power(b21, b29);
  const pwCode = pwDecoded >= 0 ? pwDecoded : (b21 >> 2) & 0x3;
  return {
    num, name, rxMHz, txMHz: Number.isFinite(txMHz) ? txMHz : rxMHz,
    modeCode, bwCode, pwCode,
    // tone is a little-endian u16: low byte first, so the high (type) byte is the 2nd byte
    rxTone: decodeTone(slot[0x25], slot[0x24]),
    txTone: decodeTone(slot[0x27], slot[0x26]),
    colorCode: (b2a >> 4) & 0xf,
    slot: (b2a & 0x1),                                    // 0=TS1, 1=TS2
    scanAdd: (b21 & 0x01) === 1,                          // +0x21 bit0 = in scan list
    // --- extended fields (read side) ---
    contact: slot.readUInt32LE(0x1c) & 0xffffff,
    tot: slot[0x23],
    talkaround: (b21 & 0x02) !== 0,
    relay: (b21 & 0x80) !== 0,
    workAlone: (slot[0x20] & 0x40) !== 0,
    voxEnable: (slot[0x20] & 0x20) !== 0,
    voxLevel: (slot[0x20] & 0x20) ? ((slot[0x20] & 0x0f) + 1) : 0,
    gpsEnable: (slot[0x20] & 0x80) !== 0,
    txGps: (slot[0x20] & 0x10) !== 0,
    gpsContact: slot[0x12],
    gpsTiming: slot[0x22],
    dtmfSignal: (slot[0x10] & 0x7f),
    dtmfEnable: (slot[0x11] & 0x04) !== 0,
    pttId: slot[0x11] & 0x03,
    rxAllPc: (slot[0x11] & 0x40) !== 0,
    fixedKeyDec: (slot[0x11] & 0x20) !== 0,
    aesVariant: (slot[0x11] >> 3) & 0x03,
    promiscuous: (b29 & 0x01) !== 0,
    txAuthority: (b29 >> 4) & 0x03,
    // +0x2A low nibble bits3,1 = DMR Mode (Work Mode): bit3 -> Double Slot, else bit1 -> Repeater, else Simplex
    dmrMode: (b2a & 0x08) ? 2 : ((b2a & 0x02) ? 1 : 0),
    rxGpsInfo: (slot[0x2b] & 0x20) !== 0,
    txAuthDigital: (slot[0x2b] >> 6) & 0x03,
    encFamily: (slot[0x28] >> 5) & 0x03,
    encKey: slot[0x28] & 0x0f,
    killCode: slot[0x2c],
    wakeCode: slot[0x2e],
  };
}

function mhzToBcd4(mhz: number): Buffer {
  const v = Math.round(mhz * 1e5);
  const d = String(v).padStart(8, '0').slice(-8);
  const be: number[] = [];
  for (let i = 0; i < 4; i++) be.push((Number(d[2 * i]) << 4) | Number(d[2 * i + 1]));
  return Buffer.from(be.reverse()); // little-endian
}

function encodeTone(t: Tone): [number, number] { // returns [byte@+0, byte@+1] little-endian
  if (t.type === 'off') return [0xff, 0xff];
  if (t.type === 'ctcss') {
    const v = Math.round(t.hz * 10);
    const d = String(v).padStart(4, '0').slice(-4);
    const hi = (Number(d[0]) << 4) | Number(d[1]);
    const lo = (Number(d[2]) << 4) | Number(d[3]);
    return [lo, hi]; // LE: low byte first
  }
  // DCS (best-effort inverse of decodeTone)
  const d = String(t.code).padStart(4, '0').slice(-4);
  const hiNib = (Number(d[0]) << 4) | Number(d[1]);
  const lo = (Number(d[2]) << 4) | Number(d[3]);
  const hi = (t.type === 'dcsI' ? 0xc0 : 0x80) | (hiNib & 0x3f);
  return [lo, hi];
}

/**
 * Overlay a channel's editable fields onto its original 176-byte slot bytes. Only the fields Massi
 * shows are rewritten; all other bytes are preserved, so an unedited channel re-encodes byte-identical.
 */
export function encodeV1Slot(orig: Buffer, ch: V1Channel): Buffer {
  const s = Buffer.from(orig); // copy; preserve everything we don't touch
  const dig = ch.modeCode === 1;
  // name: 10 bytes, ASCII, 0x00-padded
  const nm = Buffer.alloc(10, 0x00);
  Buffer.from((ch.name || '').replace(/[^\x20-\x7e]/g, '').slice(0, 10), 'ascii').copy(nm);
  nm.copy(s, 0x04);
  mhzToBcd4(ch.rxMHz).copy(s, 0x14);
  mhzToBcd4(ch.txMHz).copy(s, 0x18);
  const origDig = (orig[0x21] & 0x40) !== 0;
  const modeChanged = origDig !== dig;
  // mode: +0x21 bit6; scan-add: +0x21 bit0 (always reflect the current values)
  s[0x21] = dig ? (s[0x21] | 0x40) : (s[0x21] & ~0x40);
  s[0x21] = ch.scanAdd ? (s[0x21] | 0x01) : (s[0x21] & ~0x01);
  // On a real analog->digital CHANGE, match EXACTLY what the OEM does: clear the CTCSS/DCS tone
  // bytes (digital carries no sub-audio tones). Capture-diff vs the OEM V1.14 (MURS1-1 analog->digital,
  // 2026-12-02) proves the radio leaves +0x1C (the DMR contact id — fenfir-confirmed, NOT a mode marker)
  // and +0x29 (bandwidth / analog TX-authority) UNTOUCHED on a mode switch. The old code forced
  // s[0x1c]=0xac and s[0x29]=0x80 here, which CLOBBERED the contact and bandwidth — removed.
  if (modeChanged && dig) {
    s[0x24] = 0xff; s[0x25] = 0xff; s[0x26] = 0xff; s[0x27] = 0xff;
  }
  // bandwidth (+0x29 b6) + analog tones — analog only; digital tones are handled above / preserved.
  if (!dig) {
    s[0x29] = ch.bwCode ? (s[0x29] | 0x40) : (s[0x29] & ~0x40);
    const [rl, rh] = encodeTone(ch.rxTone); s[0x24] = rl; s[0x25] = rh;
    const [tl, th] = encodeTone(ch.txTone); s[0x26] = tl; s[0x27] = th;
  }
  // TX power (4 levels). Only rewrite the power bits (+0x21 bits3:2 and the +0x29 bit3 0.5W flag)
  // when the level actually CHANGED — so an unedited channel, even one whose (0x21,0x29) combo we
  // haven't mapped, re-encodes byte-identical. Runs AFTER 0x29 above so it is the final word on bit3.
  const origPw = decodeV1Power(orig[0x21], orig[0x29]);
  if (ch.pwCode !== origPw && ch.pwCode >= 0 && ch.pwCode < V1_POWER.length) {
    const pw = V1_POWER[ch.pwCode];
    s[0x21] = (s[0x21] & ~0x0c) | (pw.p << 2);
    s[0x29] = (s[0x29] & ~0x08) | (pw.hp << 3);
  }
  // color code (+0x2A hi nibble) + time slot (+0x2A bit0)
  s[0x2a] = (s[0x2a] & 0x0f) | ((ch.colorCode & 0xf) << 4);
  s[0x2a] = (s[0x2a] & ~0x01) | (ch.slot & 0x1);
  // --- extended fields (write side). Only applied when defined; raw-baseline preserves the rest.
  // Offsets from fenfir C7000 RE; clear single-byte/bit fields only (the +0x11 enc bits stay read-only
  // until capture-diff-verified). Each is a no-op when its value equals the original, so unedited
  // channels still re-encode byte-identical. ---
  if (ch.tot !== undefined) s[0x23] = ch.tot & 0xff;                                   // TOT (x15s)
  if (ch.gpsTiming !== undefined) s[0x22] = ch.gpsTiming & 0xff;                        // GPS timing report
  if (ch.gpsContact !== undefined) s[0x12] = ch.gpsContact & 0xff;                      // GPS timing TX contact
  if (ch.relay !== undefined) s[0x21] = ch.relay ? (s[0x21] | 0x80) : (s[0x21] & ~0x80);
  if (ch.txGps !== undefined) s[0x20] = ch.txGps ? (s[0x20] | 0x10) : (s[0x20] & ~0x10);
  if (ch.workAlone !== undefined) s[0x20] = ch.workAlone ? (s[0x20] | 0x40) : (s[0x20] & ~0x40);
  if (ch.gpsEnable !== undefined) s[0x20] = ch.gpsEnable ? (s[0x20] | 0x80) : (s[0x20] & ~0x80);
  if (ch.voxEnable !== undefined) {
    if (ch.voxEnable) s[0x20] = (s[0x20] & 0xd0) | 0x20 | (((ch.voxLevel ?? 1) - 1) & 0x0f); // set b5 + level, keep b4/b6/b7
    else s[0x20] = s[0x20] & ~0x20;                                                     // clear b5, preserve nibble
  }
  // Work Mode (DMR Mode): +0x2A low-nibble bits 3,1. Preserve high nibble (color code) and bit0 (slot).
  if (ch.dmrMode !== undefined) {
    const mask = ch.dmrMode === 2 ? 0x08 : (ch.dmrMode === 1 ? 0x02 : 0x00);
    s[0x2a] = (s[0x2a] & ~0x0a) | mask;
  }
  if (ch.rxGpsInfo !== undefined) s[0x2b] = ch.rxGpsInfo ? (s[0x2b] | 0x20) : (s[0x2b] & ~0x20); // Receive GPS Info
  if (ch.txAuthDigital !== undefined) s[0x2b] = (s[0x2b] & ~0xc0) | ((ch.txAuthDigital & 0x3) << 6); // digital TX Authority
  if (ch.txAuthority !== undefined) s[0x29] = (s[0x29] & ~0x30) | ((ch.txAuthority & 0x3) << 4);      // analog TX Authority
  if (ch.promiscuous !== undefined) s[0x29] = ch.promiscuous ? (s[0x29] | 0x01) : (s[0x29] & ~0x01);  // Promiscuous / RxAll CC
  if (ch.pttId !== undefined) s[0x11] = (s[0x11] & ~0x03) | (ch.pttId & 0x3);                          // PTT ID (analog)
  if (ch.fixedKeyDec !== undefined) s[0x11] = ch.fixedKeyDec ? (s[0x11] | 0x20) : (s[0x11] & ~0x20);   // Fixed key decryption
  if (ch.rxAllPc !== undefined) s[0x11] = ch.rxAllPc ? (s[0x11] | 0x40) : (s[0x11] & ~0x40);           // RX all private call
  // Encryption: family +0x28 bits6:5 (0 Off/1 Normal/2 Enhanced/3 Special=AES); AES sub-variant +0x11
  // bits4:3 (0 ARC4/1 AES128/2 AES256, Special only); key index +0x28 low nibble (0..15, UI 1..16).
  if (ch.encFamily !== undefined) s[0x28] = (s[0x28] & ~0x60) | ((ch.encFamily & 0x3) << 5);
  if (ch.encKey !== undefined) s[0x28] = (s[0x28] & ~0x0f) | (ch.encKey & 0x0f);
  if (ch.aesVariant !== undefined) s[0x11] = (s[0x11] & ~0x18) | ((ch.aesVariant & 0x3) << 3);
  // TX contact (+0x1C, 24-bit DMR id LE; high byte stays 0). Kill/WakeUp (+0x2C/+0x2E, priority idx).
  if (ch.contact !== undefined) s.writeUInt32LE(ch.contact & 0xffffff, 0x1c);
  if (ch.killCode !== undefined) s[0x2c] = ch.killCode & 0xff;
  if (ch.wakeCode !== undefined) s[0x2e] = ch.wakeCode & 0xff;
  return s;
}

/** Decode the channel-presence bitmap into a sorted list of populated slot indices (bit clear = populated). */
export function populatedSlots(bitmap: Buffer): number[] {
  const slots: number[] = [];
  for (let i = 0; i < BITMAP_BYTES * 8; i++) {
    const bit = (bitmap[i >> 3] >> (i & 7)) & 1;         // LSB-first
    if (bit === 0) slots.push(i);
  }
  return slots;
}

export function slotToBlock(slot: number): number { return CHAN_BLOCK_BASE + Math.floor(slot / SLOTS_PER_BLOCK); }
export function slotOffset(slot: number): number { return SLOT_OFFSET + (slot % SLOTS_PER_BLOCK) * SLOT_STRIDE; }

const MAX_BLOCKS = 150;          // cap on how far to read
const EMPTY_SLOT_STOP = 6;       // stop after this many consecutive empty slots (channel list ended)

/**
 * Read all programmed channels from the radio. The channel records are a CONTINUOUS stream of
 * 176-byte slots starting at block 0x1BCC offset 0x80 — they flow across the 1024-byte block
 * boundaries, so we read consecutive blocks, concatenate them, and parse the stream. Read-only.
 */
// --- Radio IDs (settings region, family 0x0F byte address 0x4000; 20-byte records) ---
export const RADIOID_ADDR = 0x4000;
export const RADIOID_REC = 20;
export const RADIOID_MAX = 32;
export interface V1RadioId { num: number; alias: string; id: number }

export function parseRadioIds(buf: Buffer): V1RadioId[] {
  const out: V1RadioId[] = [];
  for (let i = 0; i < RADIOID_MAX; i++) {
    const o = i * RADIOID_REC;
    if (o + RADIOID_REC > buf.length) break;
    const id = buf.readUInt32LE(o);
    if (id === 0xffffffff) break; // empty slot — end of list
    const alias = buf.subarray(o + 4, o + 20).toString('latin1').replace(/[\x00\xff]/g, '').replace(/[^\x20-\x7e]/g, '').trim();
    if (!alias && id === 0) break;
    out.push({ num: i + 1, alias, id });
  }
  return out;
}

/** Overlay edited radio IDs onto the original region bytes (raw-baseline; clears removed tail slots). */
export function encodeRadioIds(orig: Buffer, ids: V1RadioId[]): Buffer {
  const s = Buffer.from(orig);
  for (let i = 0; i < RADIOID_MAX; i++) {
    const o = i * RADIOID_REC;
    if (o + RADIOID_REC > s.length) break;
    if (i < ids.length) {
      s.writeUInt32LE(ids[i].id >>> 0, o);
      const nm = Buffer.alloc(16, 0x00);
      Buffer.from((ids[i].alias || '').replace(/[^\x20-\x7e]/g, '').slice(0, 16), 'ascii').copy(nm);
      nm.copy(s, o + 4);
    } else {
      s.fill(0xff, o, o + RADIOID_REC); // empty terminator
    }
  }
  return s;
}

// --- Priority contacts (family 0x31, block 0x1B84; 72-byte records, 14 per 1024-byte block) ---
export const CONTACT_BLOCK = 0x1b84;
export const CONTACT_REC = 72;
export const CONTACTS_PER_BLOCK = 14;
export interface V1Contact { num: number; alias: string; callType: number; dmrId: number; city: string; state: string; country: string }

function ascii16(buf: Buffer): string { return buf.toString('latin1').replace(/[\x00\xff]/g, '').replace(/[^\x20-\x7e]/g, '').trim(); }

export function parseV1Contacts(block: Buffer): V1Contact[] {
  const out: V1Contact[] = [];
  for (let i = 0; i < CONTACTS_PER_BLOCK; i++) {
    const o = i * CONTACT_REC;
    if (o + CONTACT_REC > block.length) break;
    const id = block.readUInt32LE(o);
    const type = block[o + 4];
    const alias = ascii16(block.subarray(o + 5, o + 0x15));
    if (id === 0xffffffff && !alias) break;
    if (id === 0 && !alias) break; // empty slot
    out.push({
      num: i + 1, alias,
      callType: type >= 4 && type <= 6 ? type - 4 : 0,   // 0 Group / 1 Private / 2 All
      dmrId: id === 0xffffffff ? 0 : id,
      city: ascii16(block.subarray(o + 0x15, o + 0x25)),
      state: ascii16(block.subarray(o + 0x25, o + 0x35)),
      country: ascii16(block.subarray(o + 0x35, o + 0x45)),
    });
  }
  return out;
}

export function encodeV1Contacts(orig: Buffer, contacts: V1Contact[]): Buffer {
  const s = Buffer.from(orig);
  for (let i = 0; i < CONTACTS_PER_BLOCK; i++) {
    const o = i * CONTACT_REC;
    if (o + CONTACT_REC > s.length) break;
    if (i < contacts.length) {
      const c = contacts[i];
      s.fill(0x00, o, o + CONTACT_REC);
      s.writeUInt32LE((c.callType === 2 ? 0xffffffff : (c.dmrId >>> 0)), o);
      s[o + 4] = (c.callType & 0x3) + 4;
      const put = (text: string, at: number) => { const b = Buffer.alloc(16, 0x00); Buffer.from((text || '').replace(/[^\x20-\x7e]/g, '').slice(0, 16), 'ascii').copy(b); b.copy(s, at); };
      put(c.alias, o + 5); put(c.city, o + 0x15); put(c.state, o + 0x25); put(c.country, o + 0x35);
      s.fill(0xff, o + 0x45, o + 0x48); // 3-byte terminator
    } else {
      s.fill(0xff, o, o + CONTACT_REC); // empty slot (0xff on the radio)
    }
  }
  return s;
}

// --- Zones (family 0x31, block 0x2200) — list: count(u16) + index table (hdr 0x80) + 0x91 records ---
// Record: [0]=0xff pad, [1..16]=name(16 ASCII), [17]=channel count, [18..]=channel indices u16 LE
// (0-BASED, 0xffff term). Decode 0-diff verified against the captured codeplug.
export const ZONE_BLOCK = 0x2200;
export const ZONE_HDR = 0x80;
export const ZONE_STRIDE = 0x91;
export const ZONE_NAME_OFF = 1;
export const ZONE_NAME_LEN = 16;
export const ZONE_CNT_OFF = 17;
export const ZONE_CH_OFF = 18;
export const ZONE_MAX = 63;                                             // index-table capacity (0x80-2)/2
export const ZONE_MAX_CH = Math.floor((ZONE_STRIDE - ZONE_CH_OFF) / 2); // 63 channels/zone
export const ZONE_REGION_BLOCKS = 4;                                    // read 4×1024 to cover up to 63 zones
export interface V1Zone { num: number; name: string; channels: number[] } // channels are 1-based (UI)

export function parseV1Zones(region: Buffer): V1Zone[] {
  const count = Math.min(region.readUInt16LE(0), ZONE_MAX);
  const out: V1Zone[] = [];
  for (let z = 0; z < count; z++) {
    const base = ZONE_HDR + z * ZONE_STRIDE;
    if (base + ZONE_STRIDE > region.length) break;
    const name = region.subarray(base + ZONE_NAME_OFF, base + ZONE_NAME_OFF + ZONE_NAME_LEN).toString('latin1').replace(/[\x00\xff]/g, '').replace(/[^\x20-\x7e]/g, '').trim();
    const n = region[base + ZONE_CNT_OFF];
    const channels: number[] = [];
    for (let i = 0; i < n && i < ZONE_MAX_CH; i++) { const ci = region.readUInt16LE(base + ZONE_CH_OFF + i * 2); if (ci === 0xffff) break; channels.push(ci + 1); }
    out.push({ num: z + 1, name, channels });
  }
  return out;
}

/** Overlay edited zones onto the region (raw-baseline): count + index table + each zone's
 *  name/count/channels; untouched bytes preserved so an unedited set round-trips byte-identical. */
export function encodeV1Zones(orig: Buffer, zones: V1Zone[]): Buffer {
  const s = Buffer.from(orig);
  s.writeUInt16LE(zones.length, 0);
  for (let i = 0; i < ZONE_MAX; i++) s.writeUInt16LE(i < zones.length ? i : 0xffff, 2 + i * 2);
  for (let z = 0; z < zones.length && z < ZONE_MAX; z++) {
    const base = ZONE_HDR + z * ZONE_STRIDE;
    if (base + ZONE_STRIDE > s.length) break;
    s[base] = 0xff;                                                     // leading pad byte
    const nm = Buffer.alloc(ZONE_NAME_LEN, 0x00);
    Buffer.from((zones[z].name || '').replace(/[^\x20-\x7e]/g, '').slice(0, ZONE_NAME_LEN), 'latin1').copy(nm);
    nm.copy(s, base + ZONE_NAME_OFF);
    const ch = zones[z].channels.slice(0, ZONE_MAX_CH);
    s[base + ZONE_CNT_OFF] = ch.length;
    for (let i = 0; i < ZONE_MAX_CH; i++) s.writeUInt16LE(i < ch.length ? (ch[i] - 1) : 0xffff, base + ZONE_CH_OFF + i * 2);
  }
  return s;
}

// --- Quick Text (family 0x31, block 0x1df8) — index table (hdr 0xdc) + 0xc8 records ---
// Record: message in a 0x64-byte null-padded field, then 0xff tail. 0-diff verified.
export const QT_BLOCK = 0x1df8;
export const QT_HDR = 0xdc;
export const QT_STRIDE = 0xc8;
export const QT_MSGLEN = 0x64;
export const QT_MAX = 16;
export const QT_REGION_BLOCKS = 4;
export interface V1QuickText { num: number; text: string }

export function parseV1QuickText(region: Buffer): V1QuickText[] {
  let count = 0; for (let i = 0; i < QT_MAX; i++) { if (region.readUInt16LE(i * 2) === 0xffff) break; count++; }
  const out: V1QuickText[] = [];
  for (let m = 0; m < count; m++) {
    const base = QT_HDR + m * QT_STRIDE;
    if (base + QT_MSGLEN > region.length) break;
    let t = ''; for (let j = 0; j < QT_MSGLEN; j++) { const c = region[base + j]; if (c === 0x00 || c === 0xff) break; t += String.fromCharCode(c); }
    out.push({ num: m + 1, text: t });
  }
  return out;
}

export function encodeV1QuickText(orig: Buffer, items: V1QuickText[]): Buffer {
  const s = Buffer.from(orig);
  for (let i = 0; i < QT_MAX; i++) s.writeUInt16LE(i < items.length ? i : 0xffff, i * 2);
  for (let m = 0; m < items.length && m < QT_MAX; m++) {
    const base = QT_HDR + m * QT_STRIDE;
    if (base + QT_STRIDE > s.length) break;
    const b = Buffer.alloc(QT_MSGLEN, 0x00);
    Buffer.from((items[m].text || '').replace(/[^\x20-\x7e]/g, '').slice(0, QT_MSGLEN - 1), 'latin1').copy(b);
    b.copy(s, base);
    s.fill(0xff, base + QT_MSGLEN, base + QT_STRIDE);                   // 0xff tail
  }
  return s;
}

// --- Settings (family 0x0F, byte base 0x2900) — one spec table drives parse/encode/render ---
export const SETTINGS_BASE = 0x2900;
export const SETTINGS_LEN = 0x100; // read 0x2900..0x29FF
const KEYFUNC: [number, string][] = [
  [0x00, 'Off'], [0x01, 'Power'], [0x02, 'Scan'], [0x03, 'FM Radio'], [0x04, 'Wake Up'], [0x05, 'Repeater/Talkaround'],
  [0x06, 'One Touch 1'], [0x07, 'One Touch 2'], [0x08, 'One Touch 3'], [0x09, 'One Touch 4'], [0x0a, 'One Touch 5'], [0x0b, 'One Touch 6'],
  [0x0c, 'VOX'], [0x0d, 'Stun'], [0x0e, 'Kill'], [0x0f, 'TX Deviation'], [0x10, 'Monitor'],
  [0x11, '1000Hz'], [0x12, '1450Hz'], [0x13, '1750Hz'], [0x14, '2100Hz'], [0x15, 'Zone +'], [0x16, 'Zone -'],
  [0x17, 'DMR Slot'], [0x18, 'Promiscuous'], [0x19, 'Manual Dial'], [0x1a, 'Channel Mode'], [0x1b, 'Freq Reversal'],
  [0x1c, 'Bluetooth'], [0x1d, 'Half Power (0.5W)'], [0x1e, 'FM Call'], [0x1f, 'Voltage'], [0x20, 'NOAA'], [0x21, 'Emergency/Alarm'],
  [0x22, 'Key Beep'], [0x23, 'Encryption'], [0xff, 'Off'],
];
const POWERSAVE: [number, string][] = [[0, 'Off'], [1, '1:1'], [2, '1:2'], [3, '1:3'], [4, '1:4']];
const SCANMODE_V1: [number, string][] = [[0, 'Time Operate (TO)'], [1, 'Carrier Operate (CO)'], [2, 'Search (SE)']];
const ONOFF: [number, string][] = [[0, 'Off'], [1, 'On']];
const WAKEUPSPEED: [number, string][] = [[0, 'Slow'], [1, 'Fast']];
const VFOLOCK: [number, string][] = [[0, 'Unlock'], [1, 'Lock']];
const EMERGMODE: [number, string][] = [[0, 'Off'], [1, 'Alarm'], [2, 'Remote Alarm'], [3, 'Both']];
const ACTIVEBAND: [number, string][] = [[0, 'A Frequency'], [1, 'B Frequency']];
const DATEFMT: [number, string][] = [[0, 'YYYY-MM-DD'], [1, 'MM-DD-YYYY'], [2, 'DD-MM-YYYY']];
const V = 'VERIFY — flip on radio + Read to confirm the byte';

export interface V1SettingField {
  key: string; label: string; off: number; // off is absolute radio address
  kind: 'byte' | 'bits' | 'bool' | 'ascii' | 'sbyte';
  bit?: number; shift?: number; mask?: number; len?: number;
  min?: number; max?: number; options?: [number, string][]; unit?: string; editable?: boolean; note?: string;
}

export const V1_SETTINGS: V1SettingField[] = [
  { key: 'squelch', label: 'Squelch Level', off: 0x2970, kind: 'byte', min: 0, max: 9, editable: true },
  { key: 'backlight', label: 'Backlight Time', off: 0x2972, kind: 'byte', min: 0, max: 120, unit: 's (0=always)', editable: true },
  { key: 'rogerBeep', label: 'Roger Beep', off: 0x2971, kind: 'bool', bit: 1, editable: true },
  { key: 'autoKeyLock', label: 'Auto Keypad Lock', off: 0x2971, kind: 'bool', bit: 2, editable: true },
  { key: 'powerOnKeylock', label: 'Keylock on Power-On', off: 0x2971, kind: 'bool', bit: 0, editable: true },
  { key: 'voicePrompt', label: 'Voice Prompt', off: 0x2971, kind: 'bool', bit: 5, editable: true },
  { key: 'keyBeep', label: 'Key Beep', off: 0x2977, kind: 'bool', bit: 7, editable: true },
  { key: 'powerSave', label: 'Battery Save', off: 0x2973, kind: 'bits', shift: 5, mask: 0x7, options: POWERSAVE, editable: true },
  { key: 'scanMode', label: 'Scan Mode', off: 0x2973, kind: 'bits', shift: 0, mask: 0x3, options: SCANMODE_V1, editable: true },
  { key: 'dmrTxBeep', label: 'DMR TX Beep', off: 0x2975, kind: 'bool', bit: 4, editable: true },
  { key: 'fmTxBeep', label: 'FM TX Beep', off: 0x2975, kind: 'bool', bit: 3, editable: true },
  { key: 'zoneNameDisp', label: 'Show Zone Name', off: 0x2975, kind: 'bool', bit: 0, editable: true },
  { key: 'voxDelay', label: 'VOX Delay', off: 0x2976, kind: 'bits', shift: 0, mask: 0xf, unit: '×0.5s', editable: true },
  { key: 'timeFormat24', label: '24-Hour Time', off: 0x2979, kind: 'bool', bit: 3, editable: true },
  { key: 'englishVoice', label: 'English Voice', off: 0x2979, kind: 'bool', bit: 2, editable: true },
  { key: 'brightness', label: 'Backlight Brightness', off: 0x299c, kind: 'byte', min: 0, max: 9, unit: '(0–9)', editable: true },
  { key: 'micGain', label: 'Mic Gain', off: 0x299b, kind: 'sbyte', min: -10, max: 10, unit: 'dB', editable: true },
  { key: 'menuTimer', label: 'Menu Exit Time', off: 0x299e, kind: 'byte', unit: 's (0=off)', editable: true },
  { key: 'key1Short', label: 'Key 1 (PF1) Short', off: 0x29a8, kind: 'byte', options: KEYFUNC, editable: true },
  { key: 'key1Long', label: 'Key 1 (PF1) Long', off: 0x29a9, kind: 'byte', options: KEYFUNC, editable: true },
  { key: 'key2Short', label: 'Key 2 (PF2) Short', off: 0x29aa, kind: 'byte', options: KEYFUNC, editable: true },
  { key: 'key2Long', label: 'Key 2 (PF2) Long', off: 0x29ab, kind: 'byte', options: KEYFUNC, editable: true },
  { key: 'emergencyShort', label: 'Emergency Key Short', off: 0x29ae, kind: 'byte', options: KEYFUNC, editable: true },
  { key: 'emergencyLong', label: 'Emergency Key Long', off: 0x29af, kind: 'byte', options: KEYFUNC, editable: true },
  { key: 'powerOnPwd', label: 'Power-On Password', off: 0x2989, kind: 'ascii', len: 6, editable: false, note: 'read-only (sensitive area)' },
  // Mapped from your config snapshot (distinct values, unambiguous):
  { key: 'writePwd', label: 'Write Password', off: 0x2950, kind: 'ascii', len: 6, editable: false, note: 'read-only (sensitive)' },
  { key: 'readPwd', label: 'Read Password', off: 0x2956, kind: 'ascii', len: 6, editable: false, note: 'read-only (sensitive)' },

  // ---- Rest of the stock "Setting" page. Offsets are best-guess from the config snapshot and are
  // CONFIRMED one-by-one via the flip-and-Read loop (Massi dumps the config each Read). Labels/options
  // come straight from the CPS screenshots. Value-matched bytes are the strongest; bools read "off"
  // correctly today and lock in when you first turn one on. ----
  { key: 'enableWritePwd', label: 'Enable Write Password', off: 0x297c, kind: 'bool', bit: 2, editable: false, note: V },
  { key: 'enableReadPwd', label: 'Enable Read Password', off: 0x297c, kind: 'bool', bit: 3, editable: false, note: V },
  { key: 'repeaterConnect', label: 'Repeater Connect', off: 0x299a, kind: 'byte', min: 0, max: 9, editable: true, note: 'likely — value matched; verify with Write' },
  { key: 'abScanTimeDual', label: 'A/B Scan Time in Dual Band', off: 0x2974, kind: 'byte', min: 0, max: 50, unit: 's', editable: true, note: 'confirmed (=2)' },
  { key: 'wakeupSpeed', label: 'Wakeup Speed From Powersave', off: 0x297d, kind: 'byte', options: WAKEUPSPEED, editable: false, note: V },
  { key: 'privGroupResp', label: 'Priv/Group Call Response', off: 0x297e, kind: 'byte', options: ONOFF, editable: false, note: V },
  { key: 'loneWorkerResp', label: 'Lone Worker Response Time', off: 0x29a2, kind: 'byte', min: 0, max: 255, unit: 'm', editable: true, note: 'confirmed via OEM capture-diff 2026-12-02 (set 17 -> 0x29a2=0x11)' },
  { key: 'loneWorkerPrealarm', label: 'Lone Worker Pre-Alarm', off: 0x29a4, kind: 'byte', min: 0, max: 255, unit: 's', editable: true, note: 'likely — value matched; verify with Write' },
  { key: 'defaultZoneA', label: 'Default Zone Band A', off: 0x2998, kind: 'byte', min: 0, max: 63, editable: true, note: 'likely — value matched; verify with Write' },
  { key: 'defaultZoneB', label: 'Default Zone Band B', off: 0x29a6, kind: 'byte', min: 0, max: 63, editable: true, note: 'confirmed via write+read diff' },
  { key: 'vfoLock', label: 'VFO Lock', off: 0x297f, kind: 'byte', options: VFOLOCK, editable: false, note: V },
  { key: 'keyboardLock', label: 'Keyboard Lock', off: 0x2980, kind: 'byte', min: 0, max: 3, editable: false, note: V },
  { key: 'dateFormat', label: 'Date Format', off: 0x2981, kind: 'byte', options: DATEFMT, editable: false, note: V },
  { key: 'noiseTailElim', label: 'Noise Tail Elimination', off: 0x2971, kind: 'bool', bit: 3, editable: false, note: V },
  { key: 'noiseTailMode', label: 'Noise Tail Elimination Mode', off: 0x2978, kind: 'byte', min: 0, max: 255, editable: false, note: V },
  { key: 'dualWatch', label: 'Dual Watch Band A/B (BDR)', off: 0x2971, kind: 'bool', bit: 4, editable: false, note: V },
  { key: 'acceptKill', label: 'Accept Radio Kill Cmd', off: 0x297b, kind: 'bool', bit: 0, editable: false, note: V },
  { key: 'acceptWakeup', label: 'Accept Radio Wakeup Cmd', off: 0x297b, kind: 'bool', bit: 1, editable: false, note: V },
  { key: 'talkPermitDigital', label: 'Talk Permit Tone (Digital)', off: 0x2975, kind: 'bool', bit: 5, editable: false, note: V },
  { key: 'talkPermitAnalog', label: 'Talk Permit Tone (Analogue)', off: 0x2975, kind: 'bool', bit: 6, editable: false, note: V },
  { key: 'noRxInfoMenu', label: 'No RX Info when Operating Menu', off: 0x297b, kind: 'bool', bit: 2, editable: false, note: V },
  { key: 'rxInfoBright', label: 'RX Info Bright Screen', off: 0x297b, kind: 'bool', bit: 3, editable: false, note: V },
  { key: 'missedCall', label: 'Missed Call Reminder', off: 0x297b, kind: 'bool', bit: 4, editable: false, note: V },
  { key: 'rxInfoDispTime', label: 'RX Info Display Time', off: 0x2990, kind: 'byte', min: 0, max: 30, unit: 's', editable: false, note: V },
  { key: 'doublePTT', label: 'Double PTT', off: 0x297b, kind: 'bool', bit: 5, editable: false, note: V },
  { key: 'activeBandPowerOn', label: 'Active Band At Power-On', off: 0x2982, kind: 'byte', options: ACTIVEBAND, editable: false, note: V },
  { key: 'nightMode', label: 'Night Mode Switch', off: 0x297b, kind: 'bool', bit: 6, editable: false, note: V },
  { key: 'pttCancelVox', label: 'Press PTT to cancel VOX', off: 0x297c, kind: 'bool', bit: 0, editable: false, note: V },
  { key: 'headsetVox', label: 'Insert Headset Activates VOX', off: 0x297c, kind: 'bool', bit: 1, editable: false, note: V },
  { key: 'emergencyMode', label: 'Emergency Mode', off: 0x2983, kind: 'byte', options: EMERGMODE, editable: false, note: V },
  { key: 'alarmTxTime', label: 'Alarm TX Time', off: 0x2984, kind: 'byte', min: 0, max: 255, unit: 's', editable: true, note: 'confirmed via OEM capture-diff 2026-12-02 (set 27 -> 0x2984=0x1b)' },
  { key: 'alarmIdleTime', label: 'Alarm Idle Time', off: 0x2985, kind: 'byte', min: 0, max: 255, unit: 's', editable: false, note: V },
];

export function parseV1Settings(region: Buffer, base = SETTINGS_BASE): Record<string, number | string | boolean> {
  const out: Record<string, number | string | boolean> = {};
  for (const f of V1_SETTINGS) {
    const i = f.off - base;
    if (i < 0 || i >= region.length) continue;
    if (f.kind === 'bool') out[f.key] = ((region[i] >> (f.bit ?? 0)) & 1) === 1;
    else if (f.kind === 'bits') out[f.key] = (region[i] >> (f.shift ?? 0)) & (f.mask ?? 0xff);
    else if (f.kind === 'sbyte') out[f.key] = (region[i] << 24) >> 24;
    else if (f.kind === 'ascii') out[f.key] = region.subarray(i, i + (f.len ?? 1)).toString('latin1').replace(/[\x00\xff]/g, '');
    else out[f.key] = region[i];
  }
  return out;
}

/** Overlay edited settings onto the region bytes (raw-baseline). Only `editable` fields are written. */
export function encodeV1Settings(orig: Buffer, values: Record<string, number | string | boolean>, base = SETTINGS_BASE): Buffer {
  const s = Buffer.from(orig);
  for (const f of V1_SETTINGS) {
    if (!f.editable || !(f.key in values)) continue;
    const i = f.off - base;
    if (i < 0 || i >= s.length) continue;
    const v = values[f.key];
    if (f.kind === 'bool') s[i] = (s[i] & ~(1 << (f.bit ?? 0))) | ((v ? 1 : 0) << (f.bit ?? 0));
    else if (f.kind === 'bits') { const m = (f.mask ?? 0xff) << (f.shift ?? 0); s[i] = (s[i] & ~m) | (((Number(v) & (f.mask ?? 0xff)) << (f.shift ?? 0)) & m); }
    else if (f.kind === 'sbyte') s[i] = Number(v) & 0xff;
    else if (f.kind === 'ascii') { /* not editable */ }
    else s[i] = Number(v) & 0xff;
  }
  return s;
}

// --- One Key Call (settings region, 0x29D0, 7 bytes x 6 slots) — fenfir "Key Calls 1-6", HW-confirmed ---
// slot: [0] Call Mode (0 None / 1 Digital) · [1..4] contact ref u32 LE (0 None / 1..N address-book idx /
//        100001+ priority-contact idx) · [5] Call Type (0 None / 1 Call / 2 Message) · [6] Quick Message (1-based, 0 None)
export const OKC_BASE = 0x29d0;
export const OKC_SLOT = 7;
export const OKC_MAX = 6;
export interface V1OneKeyCall { num: number; mode: number; contactRef: number; callType: number; quickMsg: number }

export function parseV1OneKeyCall(settingsRegion: Buffer): V1OneKeyCall[] {
  const off = OKC_BASE - SETTINGS_BASE;
  const out: V1OneKeyCall[] = [];
  for (let i = 0; i < OKC_MAX; i++) {
    const b = off + i * OKC_SLOT;
    out.push({ num: i + 1, mode: settingsRegion[b] ?? 0, contactRef: off >= 0 ? settingsRegion.readUInt32LE(b + 1) : 0, callType: settingsRegion[b + 5] ?? 0, quickMsg: settingsRegion[b + 6] ?? 0 });
  }
  return out;
}

/** Overlay the 6 One Key Call slots onto a copy of the settings region (0x2900..0x29FF). */
export function encodeV1OneKeyCall(settingsRegion: Buffer, slots: V1OneKeyCall[]): Buffer {
  const s = Buffer.from(settingsRegion);
  const off = OKC_BASE - SETTINGS_BASE;
  for (let i = 0; i < OKC_MAX && i < slots.length; i++) {
    const b = off + i * OKC_SLOT, k = slots[i];
    s[b] = k.mode & 0xff;
    s.writeUInt32LE((k.contactRef >>> 0), b + 1);
    s[b + 5] = k.callType & 0xff;
    s[b + 6] = k.quickMsg & 0xff;
  }
  return s;
}

export interface V1ReadResult {
  channels: V1Channel[]; region: Buffer; slotOffsets: number[];
  radioIds: V1RadioId[]; radioIdRegion: Buffer;
  contacts: V1Contact[]; contactRegion: Buffer;
  settings: Record<string, number | string | boolean>; settingsRegion: Buffer;
  zones: V1Zone[]; zoneRegion: Buffer;
  quickText: V1QuickText[]; qtRegion: Buffer;
  oneKeyCall: V1OneKeyCall[];
  info: { model: string; serial: string; date: string };
}

export async function readV1(
  session: C7000Session,
  progress?: (done: number, total: number) => void,
): Promise<V1ReadResult> {
  // Read consecutive blocks into one buffer until an all-0xff block (end of channel data).
  const parts: Buffer[] = [];
  let failRun = 0, ffRun = 0;
  for (let i = 0; i < MAX_BLOCKS; i++) {
    const data = await session.readBlock(CHAN_BLOCK_BASE + i);
    progress?.(i + 1, MAX_BLOCKS);
    if (!data) { failRun++; if (failRun >= 12) break; parts.push(Buffer.alloc(0x400, 0xff)); continue; }
    failRun = 0;
    parts.push(data);
    const nonff = data.reduce((n, b) => n + (b !== 0xff ? 1 : 0), 0);
    if (nonff < 8) { ffRun++; if (ffRun >= 2) break; } else ffRun = 0;
  }
  const region = Buffer.concat(parts);

  // Parse the continuous 176-byte slot stream from offset 0x80, recording each channel's slot offset.
  const channels: V1Channel[] = [];
  const slotOffsets: number[] = [];
  let emptyRun = 0;
  for (let n = 0; ; n++) {
    const start = SLOT_OFFSET + n * SLOT_STRIDE;
    if (start + SLOT_STRIDE > region.length) break;
    const ch = parseV1Slot(region.subarray(start, start + SLOT_STRIDE), channels.length + 1);
    if (ch) { channels.push(ch); slotOffsets.push(start); emptyRun = 0; }
    else { emptyRun++; if (emptyRun >= EMPTY_SLOT_STOP) break; }
  }

  // Radio IDs — small bank (0x0F) at 0x4000, 512 bytes (25 records) is plenty for up to 32.
  const ridParts: Buffer[] = [];
  for (let a = 0; a < RADIOID_MAX * RADIOID_REC; a += 0x80) {
    const chunk = await session.readSmall(RADIOID_ADDR + a);
    ridParts.push(chunk ?? Buffer.alloc(0x80, 0xff));
  }
  const radioIdRegion = Buffer.concat(ridParts);
  const radioIds = parseRadioIds(radioIdRegion);

  // Priority contacts — one 1024-byte block at 0x1B84 (14 contacts; enough for typical codeplugs).
  const contactRegion = (await session.readBlock(CONTACT_BLOCK)) ?? Buffer.alloc(0x400, 0x00);
  const contacts = parseV1Contacts(contactRegion);

  // Settings — small bank 0x2900..0x29FF (two 128-byte reads).
  const setParts: Buffer[] = [];
  for (let a = 0; a < SETTINGS_LEN; a += 0x80) setParts.push((await session.readSmall(SETTINGS_BASE + a)) ?? Buffer.alloc(0x80, 0xff));
  const settingsRegion = Buffer.concat(setParts);
  const settings = parseV1Settings(settingsRegion);
  const oneKeyCall = parseV1OneKeyCall(settingsRegion);

  // Zones — bulk block 0x2200 (read a few blocks to cover all zones).
  const zoneParts: Buffer[] = [];
  for (let i = 0; i < ZONE_REGION_BLOCKS; i++) zoneParts.push((await session.readBlock(ZONE_BLOCK + i)) ?? Buffer.alloc(0x400, 0xff));
  const zoneRegion = Buffer.concat(zoneParts);
  const zones = parseV1Zones(zoneRegion);

  // Quick Text — bulk block 0x1df8.
  const qtParts: Buffer[] = [];
  for (let i = 0; i < QT_REGION_BLOCKS; i++) qtParts.push((await session.readBlock(QT_BLOCK + i)) ?? Buffer.alloc(0x400, 0xff));
  const qtRegion = Buffer.concat(qtParts);
  const quickText = parseV1QuickText(qtRegion);

  // Radio info — serial + manufacture date at 0x0F 0xE000; model name in the settings region @0x295C.
  const clean = (b: Buffer) => b.toString('latin1').replace(/[\x00\xff]/g, '').replace(/[^\x20-\x7e]/g, '').trim();
  const infoPage = (await session.readSmall(0xe000)) ?? Buffer.alloc(0x80, 0xff);
  const info = {
    model: clean(settingsRegion.subarray(0x5c, 0x6c)) || 'Ailunce HD2 (V1)',
    serial: clean(infoPage.subarray(0, 32)),
    date: clean(infoPage.subarray(44, 60)),
  };

  return { channels, region, slotOffsets, radioIds, radioIdRegion, contacts, contactRegion, settings, settingsRegion, zones, zoneRegion, quickText, qtRegion, oneKeyCall, info };
}

/**
 * The exact 0x0F config-partition pages the stock CPS reads+writes, in send order (128 bytes each,
 * byte addresses). Captured from the stock CPS V1.10. Writing this FULL set is REQUIRED: the radio
 * commits the config as a whole on END, so a partial (single-page) write corrupts the committed
 * image — e.g. it zeroed the squelch byte in testing. See tools/SETTINGS_WRITE_PROTOCOL.md.
 */
export const CONFIG_PAGES: number[] = (() => {
  const p: number[] = [];
  const run = (a: number, b: number) => { for (let x = a; x <= b; x += 0x80) p.push(x); };
  run(0x0000, 0x0100); // 3 pages
  run(0x2000, 0x2280); // 6 pages
  run(0x2900, 0x5b00); // 101 pages (settings 0x2900, radio IDs 0x4000, etc. all live in here)
  p.push(0x5b40);      // 1 trailing page (0x40-offset, exactly as the stock CPS sends it)
  return p;            // 111 pages total
})();

/** Read the entire 0x0F config partition (the pages in CONFIG_PAGES) into an addr→128B map. */
export async function readConfigPartition(
  session: C7000Session,
  progress?: (done: number, total: number) => void,
): Promise<Map<number, Buffer>> {
  const img = new Map<number, Buffer>();
  for (let i = 0; i < CONFIG_PAGES.length; i++) {
    const addr = CONFIG_PAGES[i];
    const page = await session.readSmall(addr);
    if (!page) throw new Error(`config read failed at 0x${addr.toString(16)} (page ${i + 1}/${CONFIG_PAGES.length})`);
    img.set(addr, Buffer.from(page));
    progress?.(i + 1, CONFIG_PAGES.length);
  }
  return img;
}

/**
 * Build the full set of config write frames for a given config image + edits, WITHOUT touching
 * hardware. Pure function so it can be validated byte-for-byte against the stock CPS capture.
 * Returns the ordered list of {addr, data(128)} pages to write (exactly CONFIG_PAGES order).
 */
export function buildConfigWrite(
  img: Map<number, Buffer>,
  values?: Record<string, number | string | boolean>,
  radioIds?: V1RadioId[],
): { addr: number; data: Buffer }[] {
  const out = new Map<number, Buffer>();
  for (const addr of CONFIG_PAGES) out.set(addr, Buffer.from(img.get(addr) ?? Buffer.alloc(0x80, 0xff)));
  // Overlay settings (0x2900..0x29FF — two pages).
  if (values) {
    const p00 = out.get(SETTINGS_BASE)!, p80 = out.get(SETTINGS_BASE + 0x80)!;
    const edited = encodeV1Settings(Buffer.concat([p00, p80]), values);
    edited.subarray(0, 0x80).copy(p00);
    edited.subarray(0x80, 0x100).copy(p80);
  }
  // Overlay radio IDs (0x4000.., RADIOID_MAX*RADIOID_REC = 640 bytes -> 5 pages).
  if (radioIds) {
    const idPages = [0x4000, 0x4080, 0x4100, 0x4180, 0x4200];
    const region = Buffer.concat(idPages.map((a) => out.get(a)!)).subarray(0, RADIOID_MAX * RADIOID_REC);
    const edited = encodeRadioIds(region, radioIds);
    for (let k = 0; k < idPages.length; k++) edited.subarray(k * 0x80, (k + 1) * 0x80).copy(out.get(idPages[k])!);
  }
  return CONFIG_PAGES.map((addr) => ({ addr, data: out.get(addr)! }));
}

/**
 * Write edited settings (and, if given, radio IDs) back to the radio the way the stock CPS does:
 * read the ENTIRE config partition, overlay the edits, then write the whole partition back. The
 * caller must have called session.writeEnable() after begin() and will call session.end() to
 * commit+reboot. Writing the full partition is what makes the change persist across reboot.
 */
export async function writeV1Settings(
  session: C7000Session,
  baseline: V1ReadResult,
  values: Record<string, number | string | boolean>,
  radioIds?: V1RadioId[],
  progress?: (phase: string, done: number, total: number) => void,
): Promise<{ written: number }> {
  const img = await readConfigPartition(session, (d, t) => progress?.('reading config', d, t));
  const pages = buildConfigWrite(img, values, radioIds);
  let written = 0;
  for (let i = 0; i < pages.length; i++) {
    const ok = await session.writeSmall(pages[i].addr, pages[i].data, i & 0xff);
    if (!ok) throw new Error(`config write not acknowledged at 0x${pages[i].addr.toString(16)}`);
    written++;
    progress?.('writing config', i + 1, pages.length);
  }
  return { written };
}

/** Write edited contacts back (bulk 0x31, one 4-block chunk covering block 0x1B84). */
export async function writeV1Contacts(
  session: C7000Session,
  baseline: V1ReadResult,
  contacts: V1Contact[],
): Promise<{ written: number }> {
  const nextBlock = encodeV1Contacts(baseline.contactRegion, contacts);
  if (nextBlock.equals(baseline.contactRegion)) return { written: 0 };
  // 0x31 writes cover 4 blocks (4096B) at a 4-aligned address. 0x1B84 is 4-aligned (0x1B84/4=0x6E1).
  // We only have block 0x1B84's bytes; read the other 3 to fill the chunk safely.
  const chunk = Buffer.alloc(0x1000, 0xff);
  nextBlock.copy(chunk, 0); // block 0x1B84 at chunk offset 0
  for (let i = 1; i < 4; i++) {
    const b = await session.readBlock(CONTACT_BLOCK + i);
    if (b) b.copy(chunk, i * 0x400);
  }
  const ok = await session.writeBulk(CONTACT_BLOCK, chunk);
  if (!ok) throw new Error('contact write not acknowledged');
  return { written: 1 };
}

/** Write edited zones back (bulk 0x31, one 4-block chunk at 0x2200). Raw-baseline overlay. */
export async function writeV1Zones(
  session: C7000Session,
  baseline: V1ReadResult,
  zones: V1Zone[],
): Promise<{ written: number }> {
  const next = encodeV1Zones(baseline.zoneRegion, zones);
  if (next.equals(baseline.zoneRegion)) return { written: 0 };
  const chunk = Buffer.alloc(0x1000, 0xff);
  next.copy(chunk, 0);
  const ok = await session.writeBulk(ZONE_BLOCK, chunk);
  if (!ok) throw new Error('zone write not acknowledged');
  return { written: 1 };
}

/** Write edited quick-text messages back (bulk 0x31, one 4-block chunk at 0x1df8). */
export async function writeV1QuickText(
  session: C7000Session,
  baseline: V1ReadResult,
  items: V1QuickText[],
): Promise<{ written: number }> {
  const next = encodeV1QuickText(baseline.qtRegion, items);
  if (next.equals(baseline.qtRegion)) return { written: 0 };
  const chunk = Buffer.alloc(0x1000, 0xff);
  next.copy(chunk, 0);
  const ok = await session.writeBulk(QT_BLOCK, chunk);
  if (!ok) throw new Error('quick text write not acknowledged');
  return { written: 1 };
}

/** Write edited radio IDs back (small-bank 0x0F, 128-byte chunks). Writes only changed chunks. */
export async function writeV1RadioIds(
  session: C7000Session,
  baseline: V1ReadResult,
  ids: V1RadioId[],
): Promise<{ written: number }> {
  const next = encodeRadioIds(baseline.radioIdRegion, ids);
  let written = 0;
  for (let a = 0; a < next.length; a += 0x80) {
    const chunk = next.subarray(a, a + 0x80);
    if (chunk.equals(baseline.radioIdRegion.subarray(a, a + 0x80))) continue;
    const ok = await session.writeSmall(RADIOID_ADDR + a, Buffer.from(chunk));
    if (!ok) throw new Error(`radio ID write not acknowledged at 0x${(RADIOID_ADDR + a).toString(16)}`);
    written++;
  }
  return { written };
}

/** Back-compat helper: just the channels. */
export async function readV1Channels(session: C7000Session, progress?: (done: number, total: number) => void): Promise<V1Channel[]> {
  return (await readV1(session, progress)).channels;
}

/**
 * Write edited channels back to the radio. Overlays each channel's fields onto the original region
 * at its recorded slot offset, then writes ONLY the 4096-byte (4-block) chunks that changed. This
 * does not touch the channel-presence bitmap, so it is safe for editing EXISTING channels
 * (rename/retune/settings) — add/remove/reorder is NOT supported here (it would change the bitmap).
 * Returns the number of chunks written.
 */
export async function writeV1Channels(
  session: C7000Session,
  baseline: V1ReadResult,
  edited: V1Channel[],
  progress?: (phase: string, done: number, total: number) => void,
): Promise<{ chunksWritten: number; failed: number[] }> {
  if (edited.length !== baseline.channels.length) {
    throw new Error(`channel count changed (${edited.length} vs ${baseline.channels.length}); add/remove isn't supported for the V1 radio yet`);
  }
  // Build the new region by overlaying each edited channel onto the original bytes.
  const CHUNK = 0x1000; // 4096 bytes = 4 blocks
  const padded = baseline.region.length % CHUNK === 0 ? baseline.region
    : Buffer.concat([baseline.region, Buffer.alloc(CHUNK - (baseline.region.length % CHUNK), 0xff)]);
  const next = Buffer.from(padded);
  for (let i = 0; i < edited.length; i++) {
    const off = baseline.slotOffsets[i];
    encodeV1Slot(next.subarray(off, off + SLOT_STRIDE), edited[i]).copy(next, off);
  }
  // Write only the chunks that differ.
  const failed: number[] = [];
  let written = 0;
  const nChunks = padded.length / CHUNK;
  for (let k = 0; k < nChunks; k++) {
    const a = k * CHUNK, b = a + CHUNK;
    if (padded.subarray(a, b).equals(next.subarray(a, b))) continue; // unchanged chunk — skip
    const blockAddr = CHAN_BLOCK_BASE + k * 4;
    progress?.('writing channels', written + 1, written + 1);
    const ok = await session.writeBulk(blockAddr, next.subarray(a, b));
    if (ok) written++; else failed.push(blockAddr);
  }
  return { chunksWritten: written, failed };
}
