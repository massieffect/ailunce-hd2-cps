// Parse the older HD2 (V1) codeplug read live over the C7000 serial protocol.
// Channels sit in FIXED 176-byte slots; empty slots are 176 bytes of 0xff (no marker).
//
// Verified slot anatomy (2026-11-25, diffed against his real analog + digital channels):
//   +0x00  4B   0xff pad
//   +0x04 16B   name (ASCII, 0x00-padded)
//   +0x14  4B   RX freq  (LE packed BCD, 10 Hz units)   -- same encoding as the .tw file
//   +0x18  4B   TX freq  (LE packed BCD)
//   +0x1c  4B   TX contact id (u32 LE, 24-bit; 0 = none). NOT a mode marker — the old a1/ac "marker"
//               theory was WRONG (HW capture 2026-12-02: digital leaves +0x1C untouched). The ONE true
//               mode bit is +0x21 b6. Priority contacts store positionally (CALL1=100001, CALL3=100003);
//               address-book contacts store a small 1-based entry number here.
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
  dtmfSignal?: number;   // +0x10 bits6:0 — Opt.Signal index, stored 0-based (UI shows number = this+1, 1..128)
  dtmfEnable?: boolean;  // +0x11 bit2 — Opt.Signal dropdown None(false)/DTMF(true)
  pttId?: number;        // +0x11 bits1:0 (0 None/1 BOT/2 EOT/3 Both)
  rxAllPc?: boolean;     // +0x11 bit6
  fixedKeyDec?: boolean; // +0x11 bit5
  aesVariant?: number;   // +0x11 bits4:3 (AES sub-variant: 0 ARC4 / 1 AES128 / 2 AES256)
  promiscuous?: boolean; // +0x29 bit0 (OEM "Rx all CC")
  promiscuousMode?: boolean; // +0x28 bit7 (OEM "Promiscuous" — OEM-oracle 2026-12-19; a SEPARATE bit from Rx all CC)
  txAuthority?: number;  // +0x29 bits5:4 (analog: 0 Allow / 1 Channel Free / 3 Prohibit)
  dmrMode?: number;      // +0x2A low nibble bits3,1: 0=Simplex, 1=Repeater, 2=Double Slot (Work Mode)
  rxGpsInfo?: boolean;   // +0x2B bit5 (Receive GPS Info)
  txAuthDigital?: number;// +0x2B bits7:6 (digital: 0 Prohibit / 1 Always / 2 Color Code / 3 Channel Free)
  idSetting?: number;    // +0x2B bits4:0 — 0-based index into the radio-ID table (OEM "ID Setting",
                         //   shown 1-based as No.1..32). HW-confirmed 2026-12-02 (No.1->0, No.2->1, No.3->2).
  rxGroup?: number[];    // RX Group Lists members (raw 4B LE values). Stored at (slotOffset - 0x80), 32
                         //   entries, 0xffffffff = empty/term. Priority member = 100000 + 0-based CALL idx;
                         //   address-book member = <100000 (preserved raw). HW-confirmed 2026-12-02 (ch1/ch2).
  encFamily?: number;    // +0x28 bits6:5 (0 Off / 1 Normal / 2 Enhanced / 3 AES)
  encKey?: number;       // +0x28 low nibble (0..15; UI 1..16)
  slotIndex?: number;    // 0-based channel SLOT on the radio (OEM table can have holes — Clear blanks a slot in place)
  empty?: boolean;       // editor: this slot is empty (a hole)
  src?: number;          // editor bookkeeping: original channel index (undefined = newly inserted) — drives Insert/Delete/reorder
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
    voxLevel: (slot[0x20] & 0x0f) + 1,   // OEM shows the stored level even while VOX is off (OEM default ch: +0x20=0x02 → 3)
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
    promiscuousMode: (slot[0x28] & 0x80) !== 0,
    txAuthority: (b29 >> 4) & 0x03,
    // +0x2A low nibble bits3,1 = DMR Mode (Work Mode): bit3 -> Double Slot, else bit1 -> Repeater, else Simplex
    dmrMode: (b2a & 0x08) ? 2 : ((b2a & 0x02) ? 1 : 0),
    rxGpsInfo: (slot[0x2b] & 0x20) !== 0,
    txAuthDigital: (slot[0x2b] >> 6) & 0x03,
    idSetting: slot[0x2b] & 0x1f,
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
export function encodeV1Slot(orig: Buffer, chIn: V1Channel): Buffer {
  const s = Buffer.from(orig); // copy; preserve everything we don't touch
  // Only fields whose value differs from what THIS record decodes to are written (HW no-op test 2026-12-20: his radio has
  // space-padded names that the decoder trims, and power combos the 4-level table doesn't know — a full re-encode changed
  // them on unedited channels). An empty / new slot (no decode) gets the full encode.
  const was = parseV1Slot(orig, chIn.num);
  const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const ch: V1Channel = { ...chIn };
  if (was) for (const k of Object.keys(ch) as (keyof V1Channel)[]) if (k !== 'num' && k !== 'modeCode' && eq(ch[k], (was as any)[k])) (ch as any)[k] = undefined;
  const chg = (k: keyof V1Channel) => !was || (ch as any)[k] !== undefined;
  const dig = chIn.modeCode === 1;
  // name: 10 bytes, ASCII, 0x00-padded
  if (chg('name')) {
    const nm = Buffer.alloc(10, 0x00);
    Buffer.from((chIn.name || '').replace(/[^\x20-\x7e]/g, '').slice(0, 10), 'ascii').copy(nm);
    nm.copy(s, 0x04);
  }
  if (chg('rxMHz')) mhzToBcd4(chIn.rxMHz).copy(s, 0x14);
  if (chg('txMHz')) mhzToBcd4(chIn.txMHz).copy(s, 0x18);
  const origDig = (orig[0x21] & 0x40) !== 0;
  const modeChanged = origDig !== dig;
  // mode: +0x21 bit6; scan-add: +0x21 bit0
  if (!was || modeChanged) s[0x21] = dig ? (s[0x21] | 0x40) : (s[0x21] & ~0x40);
  if (chg('scanAdd')) s[0x21] = chIn.scanAdd ? (s[0x21] | 0x01) : (s[0x21] & ~0x01);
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
    if (chg('bwCode') || modeChanged) s[0x29] = chIn.bwCode ? (s[0x29] | 0x40) : (s[0x29] & ~0x40);
    if (chg('rxTone') || modeChanged) { const [rl, rh] = encodeTone(chIn.rxTone); s[0x24] = rl; s[0x25] = rh; }
    if (chg('txTone') || modeChanged) { const [tl, th] = encodeTone(chIn.txTone); s[0x26] = tl; s[0x27] = th; }
  }
  // TX power (4 levels). Only rewrite the power bits (+0x21 bits3:2 and the +0x29 bit3 0.5W flag)
  // when the level actually CHANGED — so an unedited channel, even one whose (0x21,0x29) combo we
  // haven't mapped, re-encodes byte-identical. Runs AFTER 0x29 above so it is the final word on bit3.
  // compare with the PARSED level (parseV1Slot falls back to the raw bits for combos V1_POWER doesn't know)
  if (chg('pwCode') && chIn.pwCode >= 0 && chIn.pwCode < V1_POWER.length) {
    const pw = V1_POWER[chIn.pwCode];
    s[0x21] = (s[0x21] & ~0x0c) | (pw.p << 2);
    s[0x29] = (s[0x29] & ~0x08) | (pw.hp << 3);
  }
  // color code (+0x2A hi nibble) + time slot (+0x2A bit0)
  if (chg('colorCode')) s[0x2a] = (s[0x2a] & 0x0f) | ((chIn.colorCode & 0xf) << 4);
  if (chg('slot')) s[0x2a] = (s[0x2a] & ~0x01) | (chIn.slot & 0x1);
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
  if (ch.voxEnable !== undefined) s[0x20] = ch.voxEnable ? (s[0x20] | 0x20) : (s[0x20] & ~0x20);   // VOX on/off = b5
  if (ch.voxLevel !== undefined && ch.voxLevel >= 1 && ch.voxLevel <= 9 && ((orig[0x20] & 0x0f) + 1) !== ch.voxLevel)
    s[0x20] = (s[0x20] & 0xf0) | ((ch.voxLevel - 1) & 0x0f);                                         // VOX Level = low nibble (kept while VOX is off)
  // Work Mode (DMR Mode): +0x2A low-nibble bits 3,1. Preserve high nibble (color code) and bit0 (slot).
  if (ch.dmrMode !== undefined) {
    const mask = ch.dmrMode === 2 ? 0x08 : (ch.dmrMode === 1 ? 0x02 : 0x00);
    s[0x2a] = (s[0x2a] & ~0x0a) | mask;
  }
  if (ch.rxGpsInfo !== undefined) s[0x2b] = ch.rxGpsInfo ? (s[0x2b] | 0x20) : (s[0x2b] & ~0x20); // Receive GPS Info
  if (ch.txAuthDigital !== undefined) s[0x2b] = (s[0x2b] & ~0xc0) | ((ch.txAuthDigital & 0x3) << 6); // digital TX Authority
  if (ch.idSetting !== undefined) s[0x2b] = (s[0x2b] & ~0x1f) | (ch.idSetting & 0x1f);                // ID Setting (radio-ID table index)
  if (ch.txAuthority !== undefined) s[0x29] = (s[0x29] & ~0x30) | ((ch.txAuthority & 0x3) << 4);      // analog TX Authority
  if (ch.promiscuous !== undefined) s[0x29] = ch.promiscuous ? (s[0x29] | 0x01) : (s[0x29] & ~0x01);  // Promiscuous / RxAll CC
  if (ch.pttId !== undefined) s[0x11] = (s[0x11] & ~0x03) | (ch.pttId & 0x3);                          // PTT ID (analog)
  if (ch.fixedKeyDec !== undefined) s[0x11] = ch.fixedKeyDec ? (s[0x11] | 0x20) : (s[0x11] & ~0x20);   // Fixed key decryption
  if (ch.rxAllPc !== undefined) s[0x11] = ch.rxAllPc ? (s[0x11] | 0x40) : (s[0x11] & ~0x40);           // RX all private call
  // Opt.Signal (analog): dropdown None/DTMF = DTMF-enable +0x11 b2; number 1..128 = +0x10 b6:0 stored
  // 0-based (number-1). HW-confirmed 2026-12-02 on MURS1-4 (DTMF + number 5 -> +0x10=0x04, +0x11 b2 set).
  if (ch.dtmfEnable !== undefined) s[0x11] = ch.dtmfEnable ? (s[0x11] | 0x04) : (s[0x11] & ~0x04);      // Opt.Signal = DTMF
  if (ch.dtmfSignal !== undefined) s[0x10] = (s[0x10] & ~0x7f) | (ch.dtmfSignal & 0x7f);                // Opt.Signal index (0-based)
  // Encryption: family +0x28 bits6:5 (0 Off/1 Normal/2 Enhanced/3 Special=AES); AES sub-variant +0x11
  // bits4:3 (0 ARC4/1 AES128/2 AES256, Special only); key index +0x28 low nibble (0..15, UI 1..16).
  if (ch.promiscuousMode !== undefined) s[0x28] = ch.promiscuousMode ? (s[0x28] | 0x80) : (s[0x28] & ~0x80);   // Promiscuous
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

// OEM-ORACLE 2026-12-19: priority contacts are ONE CONTINUOUS stream of 72-byte records from block 0x1B84 (contact 15 sits at
// byte 1008, straddling into the next block — NOT 14 per block), over the 72 blocks up to the channel table at 0x1BCC
// (room for 1024). The OEM stores an All Call contact's ID as 0x00FFFFFF (16777215). Empty record = id 0/0xFFFFFFFF + no alias.
export const CONTACT_REGION_BLOCKS = 72;
export const CONTACT_MAX = Math.floor(CONTACT_REGION_BLOCKS * 0x400 / CONTACT_REC);
function contactEmptyAt(buf: Buffer, o: number): boolean {
  const id = buf.readUInt32LE(o); const alias = ascii16(buf.subarray(o + 5, o + 0x15));
  return !alias && (id === 0xffffffff || id === 0);
}
export function parseV1Contacts(region: Buffer): V1Contact[] {
  const out: V1Contact[] = [];
  for (let i = 0; i < CONTACT_MAX; i++) {
    const o = i * CONTACT_REC;
    if (o + CONTACT_REC > region.length) break;
    if (contactEmptyAt(region, o)) break;
    const id = region.readUInt32LE(o);
    const type = region[o + 4];
    out.push({
      num: i + 1, alias: ascii16(region.subarray(o + 5, o + 0x15)),
      callType: type >= 4 && type <= 6 ? type - 4 : 0,   // 0 Group / 1 Private / 2 All
      dmrId: id === 0xffffffff ? 0 : id,
      city: ascii16(region.subarray(o + 0x15, o + 0x25)),
      state: ascii16(region.subarray(o + 0x25, o + 0x35)),
      country: ascii16(region.subarray(o + 0x35, o + 0x45)),
    });
  }
  return out;
}

export function encodeV1Contacts(orig: Buffer, contacts: V1Contact[]): Buffer {
  const before = parseV1Contacts(orig).length;
  const need = Math.max(contacts.length, before) * CONTACT_REC;
  const s = orig.length >= need ? Buffer.from(orig) : Buffer.concat([orig, Buffer.alloc(need - orig.length, 0xff)]);
  for (let i = 0; i < Math.max(contacts.length, before) && i < CONTACT_MAX; i++) {
    const o = i * CONTACT_REC;
    if (i < contacts.length) {
      const c = contacts[i];
      s.fill(0x00, o, o + CONTACT_REC);
      s.writeUInt32LE((c.callType === 2 ? 0x00ffffff : (c.dmrId >>> 0)), o);   // OEM All Call id = 0x00FFFFFF
      s[o + 4] = (c.callType & 0x3) + 4;
      const put = (text: string, at: number) => { const b = Buffer.alloc(16, 0x00); Buffer.from((text || '').replace(/[^\x20-\x7e]/g, '').slice(0, 16), 'ascii').copy(b); b.copy(s, at); };
      put(c.alias, o + 5); put(c.city, o + 0x15); put(c.state, o + 0x25); put(c.country, o + 0x35);
      s.fill(0xff, o + 0x45, o + 0x48); // 3-byte terminator
    } else {
      s.fill(0xff, o, o + CONTACT_REC); // removed slot → empty (0xff on the radio)
    }
  }
  return s;
}

// --- Zones (family 0x31, block 0x2200) ---
// OEM-ORACLE 2026-12-19 (single edits in the OEM V1.10 CPS, its own saved image): the region is a flat array of 0x91-byte
// zone records with NO header —
//   rec z @ z*0x91:  [+0x00] member count u8 (0 / 0xFF = none) · [+0x01..+0x7E] 63 × u16 LE channel index (0-based,
//                    0xFFFF = empty) · [+0x7F] (kept) · [+0x80] 0xFF · [+0x81..+0x90] name, 16 bytes ASCII (0x00-padded;
//                    all 0xFF = unused slot).
// Evidence: moving CH1 then CH2 into Zone1 wrote `01 00 00` → `02 00 00 01 00` at region 0; adding "Zone2" wrote its name
// at 0x112 (= 0x91 + 0x81); moving CH1 into Zone2 wrote `01 00 00` at 0x91. ⚠ The earlier codec assumed a "u16 count +
// index table" header at 0 and members at record+17 — that read every zone with the NEXT zone's channels and its write
// clobbered Zone 1's member list. Replaced.
export const ZONE_BLOCK = 0x2200;
export const ZONE_STRIDE = 0x91;
export const ZONE_NAME_OFF = 0x81;
export const ZONE_NAME_LEN = 16;
export const ZONE_CNT_OFF = 0;
export const ZONE_CH_OFF = 1;
export const ZONE_MAX = 256;                                             // OEM zone list = 256 rows (oracle 2026-12-19); 256×0x91 ends at block 0x2224+0x100
export const ZONE_MAX_CH = 63;
export const ZONE_REGION_BLOCKS = 40;                                    // blocks 0x2200..0x2227 (the OEM image carries exactly these)
export interface V1Zone { num: number; name: string; channels: number[] } // channels are 1-based (UI)

export function parseV1Zones(region: Buffer): V1Zone[] {
  const out: V1Zone[] = [];
  for (let z = 0; z < ZONE_MAX; z++) {
    const base = z * ZONE_STRIDE;
    if (base + ZONE_STRIDE > region.length) break;
    const nb = region.subarray(base + ZONE_NAME_OFF, base + ZONE_NAME_OFF + ZONE_NAME_LEN);
    if (nb.every((b) => b === 0xff)) break;                              // first unused slot ends the list
    const name = nb.toString('latin1').replace(/[\x00\xff]/g, '').replace(/[^\x20-\x7e]/g, '').trim();
    const cnt = region[base + ZONE_CNT_OFF];
    const n = cnt === 0xff ? 0 : Math.min(cnt, ZONE_MAX_CH);
    const channels: number[] = [];
    for (let i = 0; i < n; i++) { const ci = region.readUInt16LE(base + ZONE_CH_OFF + i * 2); if (ci === 0xffff) break; channels.push(ci + 1); }
    out.push({ num: z + 1, name, channels });
  }
  return out;
}

/** Overlay edited zones onto the region (raw-baseline): each record's count/members/name; removed tail slots → 0xFF. */
export function encodeV1Zones(orig: Buffer, zones: V1Zone[]): Buffer {
  const s = Buffer.from(orig);
  const before = parseV1Zones(orig);
  for (let z = 0; z < ZONE_MAX; z++) {
    const base = z * ZONE_STRIDE;
    if (base + ZONE_STRIDE > s.length) break;
    const zz = zones[z];
    if (!zz) { if (z < before.length) s.fill(0xff, base, base + ZONE_STRIDE); continue; }
    const old = before[z];
    if (old && old.name === zz.name && JSON.stringify(old.channels) === JSON.stringify(zz.channels)) continue;   // untouched → byte-identical
    const ch = zz.channels.slice(0, ZONE_MAX_CH);
    s[base + ZONE_CNT_OFF] = ch.length;
    for (let i = 0; i < ZONE_MAX_CH; i++) s.writeUInt16LE(i < ch.length ? (ch[i] - 1) & 0xffff : 0xffff, base + ZONE_CH_OFF + i * 2);
    s[base + 0x80] = 0xff;
    const nm = Buffer.alloc(ZONE_NAME_LEN, 0x00);
    Buffer.from((zz.name || '').replace(/[^\x20-\x7e]/g, '').slice(0, ZONE_NAME_LEN), 'latin1').copy(nm);
    nm.copy(s, base + ZONE_NAME_OFF);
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
  // A message slot freed by a deletion gets its message area zeroed (what a freed slot looks like on his radio — HW
  // add→delete test 2026-12-20 left the old text behind otherwise). Slots that were never in use are not touched.
  let prev = 0; for (let i = 0; i < QT_MAX; i++) if (orig.readUInt16LE(i * 2) !== 0xffff) prev = i + 1;
  for (let m = items.length; m < Math.min(prev, QT_MAX); m++) { const base = QT_HDR + m * QT_STRIDE; if (base + QT_MSGLEN <= s.length) s.fill(0x00, base, base + QT_MSGLEN); }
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
// V1 Key-Function codes — OEM-ORACLE 2026-12-19: every item of all six OEM V1.10 Key Setting combos was selected in
// the running OEM CPS (CB_SETCURSEL + CBN_SELCHANGE) and the stored byte read back from the OEM's own saved image
// (0x29a8 SK1-short, 0x29a9 SK1-long, 0x29aa SK2-short, 0x29ab SK2-long, 0x29ae Emerg-short, 0x29af Emerg-long).
// ⚠ The 2026-12-03 table was only anchored at a few codes and interpolated the rest — codes 27..33 were WRONG
// (Bluetooth/0.5W/Analog Call/Current Voltage/NOAA/Freq Reversal/Key Beep were each off), and TX Digital Deviation
// (15) and Emergency (33) were missing. Code 13 is unused. The dropdown ORDER differs per list (see renderer
// V1_KEY_LONG / V1_KEY_SHORT); the codes below are the same for every list.
const KEYFUNC: [number, string][] = [
  [0, 'No set'], [1, 'High/Mid/Low Power Switch'], [2, 'Scan'], [3, 'Radio'], [4, 'Wake Up'], [5, 'Repeater/Talkaround'],
  [6, 'One Key1'], [7, 'One Key2'], [8, 'One Key3'], [9, 'One Key4'], [10, 'One Key5'], [11, 'One Key6'], [12, 'VOX'],
  [14, 'Transceive Inhibit'], [15, 'TX Digital Deviation'], [16, 'Analog Monitor'],
  [17, '1000Hz'], [18, '1450Hz'], [19, '1750Hz'], [20, '2100Hz'], [21, 'Zone Plus'], [22, 'Zone Minus'], [23, 'DMR Slot'],
  [24, 'Promiscuous'], [25, 'Manu Dial'], [26, 'CH-Mode'], [27, 'Freq Reversal'], [28, 'Bluetooth Switch'],
  [29, '0.5W Low Power Switch'], [30, 'Analog Call'], [31, 'Current Voltage'], [32, 'NOAA CH Switch'], [33, 'Emergency'],
  [34, 'Key Beep'], [35, 'Encryption'],
];
const VFOSCANMODE: [number, string][] = [[0, 'TO'], [1, 'CO'], [2, 'SE']];  // OEM V1.10 item text
const POWERSAVE: [number, string][] = [[0, 'OFF'], [1, '1:1'], [2, '1:2'], [3, '1:3'], [4, '1:4']];
// ---- OEM V1.10 option lists, verbatim from the running OEM CPS (windump of frm Setting, 2026-12-19) ----
const rng = (a: number, b: number, step = 1, fmt: (n: number) => string = String): [number, string][] => { const o: [number, string][] = []; for (let n = a; n <= b; n += step) o.push([n, fmt(n)]); return o; };
const OFFON: [number, string][] = [[0, 'OFF'], [1, 'ON']];
const VOICELANG: [number, string][] = [[0, 'CHINESE'], [1, 'ENGLISH']];
// Wakeup Speed: OEM-oracle 2026-12-19 = 0x2976 high nibble (Fast=0/Medium=1/Slow=2).
const WAKEUP3: [number, string][] = [[0, 'Fast'], [1, 'Medium'], [2, 'Slow']];
// VOX Delay Time: OEM-oracle 2026-12-19 = 0x2976 low nibble, value = seconds×2 (0.5s=1 … 5.0s=10).
const VOXDELAY: [number, string][] = rng(1, 10, 1, (n) => (n / 2).toFixed(1) + 's');
const MENUEXIT: [number, string][] = [[0, 'Permanent'], [5, '5'], [10, '10'], [15, '15'], [30, '30'], [60, '60']];
const BACKLIGHT: [number, string][] = [[0, 'Cont'], ...rng(1, 20), ...rng(25, 120, 5)];
const MICGAIN: [number, string][] = rng(-10, 10, 1, (n) => (n > 0 ? '+' + n : String(n)));
const VFOLOCK: [number, string][] = [[1, 'Lock'], [0, 'Unlock']];
const EMERGMODE: [number, string][] = [[0, 'Remote Alarm'], [1, 'Local Alarm']];
const ACTIVEBAND: [number, string][] = [[0, 'A Frequency'], [1, 'B Frequency']];
// Date Format: OEM V1.14 full list, in dropdown order (HW-confirmed index via 0x299f bits1-3 capture 2026-12-02).
const DATEFMT: [number, string][] = [[0, 'YYYY/MM/DD,'], [1, 'DD.MM.YYYY,'], [2, 'DD/MM/YYYY,'], [3, 'MM/DD/YYYY,'], [4, 'YYYY-MM-DD']];  // OEM text incl. its trailing commas
const TIMEFMT: [number, string][] = [[0, '12 Hours'], [1, '24 Hours']];
// Priv/Group Call Response: Off + levels 1..10 (OEM V1.14 dropdown). HW-confirmed offset 0x297a (set 7 -> byte 7).
const PRIVGROUP: [number, string][] = [[0, 'OFF'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6'], [7, '7'], [8, '8'], [9, '9'], [10, '10']];
// Noise Tail Elimination Mode: 2 options, stored in 0x2978 bit6 (HW-confirmed: 54.7Hz->bit6=0, reverse Code->bit6=1).
const NOISETAILMODE: [number, string][] = [[0, 'Reverse Code'], [1, '54.7Hz']];  // OEM order + OEM-oracle values
const V = 'VERIFY — flip on radio + Read to confirm the byte';

export interface V1SettingField {
  key: string; label: string; off: number; // off is absolute radio address
  kind: 'byte' | 'bits' | 'bool' | 'ascii' | 'sbyte' | 'bcd' | 'bcdfreq2';
  bit?: number; shift?: number; mask?: number; len?: number; bias?: number; // bias: value shown = stored + bias
  min?: number; max?: number; options?: [number, string][]; unit?: string; editable?: boolean; note?: string;
  screen?: string;  // when set, the field renders on its own CPS-tree screen (not the General Settings page)
  group?: string;   // fieldset grouping within a screen
  scale?: number;   // UI number step
}

export const V1_SETTINGS: V1SettingField[] = [
  { key: 'squelch', label: 'Squelch Level', off: 0x2970, kind: 'byte', options: rng(0, 9), editable: true },
  { key: 'backlight', label: 'BackLight Time(s)', off: 0x2972, kind: 'byte', options: BACKLIGHT, editable: true, note: 'OEM-oracle 2026-12-19: raw seconds (10→11 moved 0x2972 0x0a→0x0b); Cont=0' },
  { key: 'rogerBeep', label: 'Roger Beep', off: 0x2971, kind: 'bool', bit: 1, editable: true },
  { key: 'autoKeyLock', label: 'Auto Keypad Lock', off: 0x2971, kind: 'bool', bit: 2, editable: true },
  { key: 'powerOnKeylock', label: 'Keylock on Power-On', off: 0x2971, kind: 'bool', bit: 0, editable: true },
  { key: 'voicePrompt', label: 'KeyPress Voice-assist', off: 0x2971, kind: 'bits', shift: 5, mask: 0x1, options: OFFON, editable: true, note: 'OEM-oracle 2026-12-19: 0x2971 bit5 (ON=1)' },
  { key: 'keyBeep', label: 'Key Beep', off: 0x2977, kind: 'bool', bit: 7, editable: true },
  { key: 'powerSave', label: 'Battery Save', off: 0x2973, kind: 'bits', shift: 5, mask: 0x7, options: POWERSAVE, editable: true },
  // (removed speculative DMR TX Beep / FM TX Beep / Show Zone Name — not on the OEM Setting screen.
  //  0x2975 bit1 is No RX Info when Operating Menu; bits 0,3 are other settings, TBD.)
  // (removed speculative 'voxDelay' @0x2976 — was an UNVERIFIED V3 copy; 0x2976 is OEM-confirmed to be FM Work CH, see fmWorkCh below.)
  { key: 'timeFormat24', label: 'Time Format Selection', off: 0x299f, kind: 'bits', shift: 0, mask: 0x1, options: TIMEFMT, editable: true, note: 'HW-confirmed 2026-12-02: 0x299f bit0 (12 Hours=0/24 Hours=1)' },
  { key: 'englishVoice', label: 'Keypress Voice Language', off: 0x2979, kind: 'bits', shift: 2, mask: 0x1, options: VOICELANG, editable: true, note: 'OEM-oracle 2026-12-19: 0x2979 bit2 (CHINESE=0/ENGLISH=1)' },
  { key: 'brightness', label: 'Backlight Brightness Level', off: 0x299c, kind: 'byte', bias: 1, options: rng(1, 10), editable: true, note: 'HW-confirmed 2026-12-02: 0x299c, stored value-1 (byte7 -> OEM 8)' },
  { key: 'micGain', label: 'Mic Gain', off: 0x299b, kind: 'sbyte', options: MICGAIN, editable: true },
  { key: 'menuTimer', label: 'Menu Exit Time(s)', off: 0x299e, kind: 'byte', options: MENUEXIT, editable: true, note: 'OEM-oracle 2026-12-19: raw seconds (10→15 moved 0x299e 0x0a→0x0f)' },
  { key: 'voxDelay', label: 'VOX Delay Time', off: 0x2976, kind: 'bits', shift: 0, mask: 0xf, options: VOXDELAY, editable: true, note: 'OEM-oracle 2026-12-19: 0x2976 low nibble = seconds×2' },
  // Key Setting — its own OEM screen. Byte order HW-confirmed 2026-12-03: 0x29a8 SK1-short, 0x29a9 SK1-long,
  // 0x29aa SK2-short, 0x29ab SK2-long, 0x29ae Emerg-short, 0x29af Emerg-long (0x29ac/0x29ad are VFO-Scan bytes).
  { key: 'key1Short', label: 'Side Key 1 — Short Press', off: 0x29a8, kind: 'byte', options: KEYFUNC, editable: true, screen: 'keysetting' },
  { key: 'key1Long', label: 'Side Key 1 — Long Press', off: 0x29a9, kind: 'byte', options: KEYFUNC, editable: true, screen: 'keysetting' },
  { key: 'key2Short', label: 'Side Key 2 — Short Press', off: 0x29aa, kind: 'byte', options: KEYFUNC, editable: true, screen: 'keysetting' },
  { key: 'key2Long', label: 'Side Key 2 — Long Press', off: 0x29ab, kind: 'byte', options: KEYFUNC, editable: true, screen: 'keysetting' },
  { key: 'emergencyShort', label: 'Emergency Key — Short Press', off: 0x29ae, kind: 'byte', options: KEYFUNC, editable: true, screen: 'keysetting' },
  { key: 'emergencyLong', label: 'Emergency Key — Long Press', off: 0x29af, kind: 'byte', options: KEYFUNC, editable: true, screen: 'keysetting' },
  // VFO Scan — its own OEM screen (Scanning Mode + VHF/UHF scan bounds + Priority Scan + Priority CH).
  // All HW-confirmed by capture-diff 2026-12-03; all live in the settings partition so they write safely.
  { key: 'scanModeV1', label: 'Scanning Mode:', off: 0x2973, kind: 'bits', shift: 0, mask: 0x3, options: VFOSCANMODE, editable: true, screen: 'vfoscan', group: 'VFO Scan', note: 'HW-confirmed 2026-12-03: 0x2973 bits0-1 (TO=0/CO=1/SE=2)' },
  { key: 'vfoVhfStart', label: 'VFO scan start freq(VHF):', off: 0x29c0, kind: 'bcdfreq2', min: 0, max: 600, unit: 'MHz', editable: true, screen: 'vfoscan', group: 'VFO Scan', note: 'HW-confirmed 2026-12-03: 0x29c0, 2-byte byte-swapped BCD ×10' },
  { key: 'vfoVhfEnd', label: 'VFO scan end freq(VHF):', off: 0x29c2, kind: 'bcdfreq2', min: 0, max: 600, unit: 'MHz', editable: true, screen: 'vfoscan', group: 'VFO Scan', note: 'HW-confirmed 2026-12-03: 0x29c2' },
  { key: 'vfoUhfStart', label: 'VFO scan start freq(UHF):', off: 0x29c8, kind: 'bcdfreq2', min: 0, max: 600, unit: 'MHz', editable: true, screen: 'vfoscan', group: 'VFO Scan', note: 'HW-confirmed 2026-12-03: 0x29c8' },
  { key: 'vfoUhfEnd', label: 'VFO scan end freq(UHF):', off: 0x29ca, kind: 'bcdfreq2', min: 0, max: 600, unit: 'MHz', editable: true, screen: 'vfoscan', group: 'VFO Scan', note: 'HW-confirmed 2026-12-03: 0x29ca' },
  { key: 'priorityScan', label: 'Priority Scan:', off: 0x299d, kind: 'bool', bit: 3, editable: true, screen: 'vfoscan', group: 'VFO Scan', note: 'HW-confirmed 2026-12-03: 0x299d bit3' },
  { key: 'priorityScanCh', label: 'Priority Scan CH:', off: 0x29ac, kind: 'byte', bias: 1, min: 1, max: 250, editable: true, screen: 'vfoscan', group: 'VFO Scan', note: 'HW-confirmed 2026-12-03: 0x29ac, stored value-1 (CH number)' },

  // ---- FM broadcast "Radio Setup" (own FM screen). Offsets pinned by single-field OEM .tw diffs
  // 2026-12-05 (fm_func/fm_mode/fm_dw each toggled ONE control; clean single-bit deltas in the settings
  // scalar region, whose .tw-offset == partition-offset identity is established — same numbering as the
  // HW-captured 0x2971/0x2975/0x2977 bytes). Supersedes the old ~0x2973 guesses in PARITY_GAPS row 11.
  //   Radio Functions (onOffStatus) = 0x2975 bit0  (baseline 0x0d→0x0c)
  //   Work Mode       (iFmMode)      = 0x296f bit2  (baseline 0x94→0x90; bit2=1 → VFO, 0 → CH)
  //   Radio DW        (Allow_Radio_Rx)= 0x296f bit4 (baseline 0x94→0x84)
  //   Work CH (iFmChnlIndex)        = 0x2976 whole byte (active FM preset number, 1-based 1..16).
  // Work CH OEM-CONFIRMED 2026-12-06 at flat partition 0x2976 (the byte right after Radio Functions 0x2975, on
  // the same settings line as its FM siblings — exactly as Maximus called it). Proof: the OEM CPS screenshot of
  // THIS radio shows VFO=87.50 + Work CH=1; the live 0x0F partition reads VFO 0x3084=00 00 75 08 (=87.50, same
  // codeplug) and 0x2976=0x01 — the OEM's displayed "Work CH 1" == the flat byte, 1-based. Baseline.tw 0x2976=6
  // (=CH6), fm_ch.tw changes anchor exactly here. (0x2977=7 would be CH7 ≠ OEM's "1", so the earlier 0x2977
  // bits0-6 guess was WRONG; and 'voxDelay' @0x2976 was an unverified V3 copy — both removed.) The OEM .tw
  // represents the change as a header-blob reflow + a 1-byte seam artifact, which is why func/mode/dw diffed
  // clean but this didn't; the FLAT partition stores it as a plain byte at 0x2976. ----
  { key: 'fmRadioFunctions', label: 'Radio Functions', off: 0x2975, kind: 'bool', bit: 0, editable: true, screen: 'v1fm', group: 'Radio Setup', note: '.tw-diff confirmed 2026-12-05: 0x2975 bit0 (On/Off)' },
  { key: 'fmRadioDw', label: 'Radio DW:', off: 0x296f, kind: 'bits', shift: 4, mask: 0x1, options: [[0, 'OFF'], [1, 'ON']], editable: true, screen: 'v1fm', group: 'Radio Setup', note: '.tw-diff confirmed 2026-12-05: 0x296f bit4 (Dual Watch On/Off)' },
  { key: 'fmWorkMode', label: 'Work Mode:', off: 0x296f, kind: 'bits', shift: 2, mask: 0x1, options: [[0, 'CH'], [1, 'VFO']], editable: true, screen: 'v1fm', group: 'Radio Setup', note: '.tw-diff confirmed 2026-12-05: 0x296f bit2 (VFO=1/CH=0)' },
  { key: 'fmWorkCh', label: 'Work CH:', off: 0x297d, kind: 'byte', bias: 1, options: rng(1, 32), editable: true, screen: 'v1fm', group: 'Radio Setup', note: 'OEM-oracle 2026-12-19: 0x297d, stored 0-based (Work CH 21 → 0x14). The 2026-12-06 0x2976 claim was wrong (0x2976 = VOX Delay + Wakeup Speed).' },
  // One Key Call screen — SMS Lead Time. Stored as seconds×10 (20.0s -> 200). Rendered on the v1onekey screen.
  { key: 'smsLeadTime', label: 'SMS Lead Time', off: 0x2997, kind: 'byte', min: 0, max: 200, editable: true, screen: 'v1onekey', note: 'HW-confirmed 2026-12-03: 0x2997, seconds×10 (raw byte 0..200)' },
  { key: 'powerOnPwd', label: 'Power-On Password', off: 0x2989, kind: 'ascii', len: 6, editable: true, note: 'OEM-oracle 2026-12-19: 6 ASCII digits at 0x2989 ("112233" → 31 31 32 32 33 33)' },
  // Mapped from your config snapshot. Passwords are BCD: 3 bytes = 6 digits (OEM shows 0x31 0x32 0x33 as "313233").
  { key: 'writePwd', label: 'Write Password', off: 0x2950, kind: 'bcd', len: 3, editable: true, note: 'OEM-oracle 2026-12-19: 3-byte packed BCD, 6 digits ("123456" → 12 34 56)' },
  { key: 'readPwd', label: 'Read Password', off: 0x2956, kind: 'bcd', len: 3, editable: true, note: 'OEM-oracle 2026-12-19: 3-byte packed BCD, 6 digits ("123456" → 12 34 56)' },

  // ---- Rest of the stock "Setting" page. Offsets are best-guess from the config snapshot and are
  // CONFIRMED one-by-one via the flip-and-Read loop (Massi dumps the config each Read). Labels/options
  // come straight from the CPS screenshots. Value-matched bytes are the strongest; bools read "off"
  // correctly today and lock in when you first turn one on. ----
  { key: 'enableWritePwd', label: 'Enable Write Password', off: 0x2971, kind: 'bool', bit: 7, editable: true, note: 'HW-confirmed 2026-12-02: 0x2971 bit7' },
  { key: 'enableReadPwd', label: 'Enable Read Password', off: 0x2971, kind: 'bool', bit: 6, editable: true, note: 'HW-confirmed 2026-12-02: 0x2971 bit6' },
  { key: 'repeaterConnect', label: 'Repeater Connect', off: 0x2988, kind: 'byte', options: rng(0, 10), editable: true, note: 'OEM-oracle 2026-12-19: 0x2988 raw (2→3)' },
  // 0x2974 is a SHARED byte: bits0-4 = A/B scan time, bits6-5 = Channel Dis A (Display). Both use masked
  // read-modify-write so neither clobbers the other. (Old 'byte' kind read the whole byte — looked like 42
  // when Channel Dis bits were set; real scan value is the low 5 bits.)
  { key: 'abScanTimeDual', label: 'A/B Scan Time in Dual Band(s)', off: 0x2974, kind: 'bits', shift: 0, mask: 0x1f, options: rng(1, 10), editable: true, note: 'HW-confirmed: 0x2974 bits0-4 (shares byte with channelDisA bits6-5)' },
  { key: 'channelDisA', label: 'Channel Dis (A)', off: 0x2974, kind: 'bits', shift: 5, mask: 0x3, options: [[0, 'CH'], [1, 'CH Alias'], [2, 'CH+Freq']], editable: true, note: 'HW-confirmed via OEM .tw diff 2026-12-05: 0x2974 bits6-5 (CH Alias=1, CH+Freq=2; CH=0 inferred). VFO-A display mode.' },
  // Channel Dis (B) = VFO-B display mode. HW-PROVEN 2026-12-05 by a committed raw-partition read-pair (change
  // B on the radio, re-read the 0x0F partition, diff): every B change moved ONLY 0x2978 bits1:0, stepping
  // 2->1->0 (the 1->0 step was a byte-isolated diff). Parallel to channelDisA; CH=0 HW-confirmed, CH Alias=1 /
  // CH+Freq=2 mirror A. 0x2978 is SHARED (bit2=nightMode, bit6=noiseTailMode) so this uses masked bits0-1 only.
  // This is the field the OEM .tw never serialized (why bA/bB were identical) — it lives outside the packed region.
  { key: 'channelDisB', label: 'Channel Dis (B)', off: 0x2978, kind: 'bits', shift: 0, mask: 0x3, options: [[0, 'CH'], [1, 'CH Alias'], [2, 'CH+Freq']], editable: true, note: 'HW-PROVEN 2026-12-05 via committed raw-partition read-pair: 0x2978 bits1:0 (CH=0; B changes moved only these bits 2->1->0). VFO-B display mode.' },
  { key: 'wakeupSpeed', label: 'Wakeup Speed From Powersave', off: 0x2976, kind: 'bits', shift: 4, mask: 0xf, options: WAKEUP3, editable: true, note: 'OEM-oracle 2026-12-19: 0x2976 high nibble (Fast=0/Medium=1/Slow=2; Medium→Slow moved 0x12→0x22). The old 0x2979 bit3 claim could not hold 3 values.' },
  { key: 'privGroupResp', label: 'Priv/Group Call Response', off: 0x297a, kind: 'byte', min: 0, max: 10, options: PRIVGROUP, editable: true, note: 'HW-confirmed 2026-12-02: 0x297a (Off=0, 1..10)' },
  { key: 'loneWorkerResp', label: 'Lone Worker Response Time(m)', options: rng(1, 255), off: 0x2998, kind: 'byte', bias: 1, min: 1, max: 255, unit: 'm', editable: true, note: 'HW-confirmed 2026-12-02: 0x2998, stored value-1 (OEM 1->byte0, OEM 9->byte8)' },
  { key: 'loneWorkerPrealarm', label: 'Lone Worker Pre-Alarm(s)', options: rng(1, 255), off: 0x2999, kind: 'byte', bias: 1, min: 1, max: 255, unit: 's', editable: true, note: 'HW-confirmed 2026-12-02: 0x2999, stored value-1' },
  { key: 'defaultZoneA', label: 'Default Zone Band A', off: 0x29a4, kind: 'byte', min: 1, max: 63, editable: true, note: 'HW-confirmed 2026-12-02: 0x29a4 = 1-based zone row (MURS Analog=1, GMRS Analog=4)' },
  { key: 'defaultZoneB', label: 'Default Zone Band B', off: 0x29a6, kind: 'byte', min: 1, max: 63, editable: true, note: 'HW-confirmed 2026-12-02: 0x29a6 = 1-based zone row (MURS Digital=2, Net=16)' },
  { key: 'vfoLock', label: 'VFO Lock', off: 0x299f, kind: 'bits', shift: 4, mask: 0x1, options: VFOLOCK, editable: true, note: 'OEM-oracle 2026-12-19: 0x299f bit4 (Lock=1/Unlock=0)' },
  { key: 'keyboardLock', label: 'Keyboard Lock', off: 0x299f, kind: 'bits', shift: 5, mask: 0x3, options: [[0, 'Keyboard'], [1, 'Keyboard + CH'], [2, 'Keyboard + CH + PTT']], editable: true, note: 'HW-confirmed 2026-12-02: 0x299f bits5-6' },
  { key: 'dateFormat', label: '', off: 0x299f, kind: 'bits', shift: 1, mask: 0x7, options: DATEFMT, editable: true, note: 'HW-confirmed 2026-12-02: 0x299f bits1-3 = dropdown index' },
  { key: 'noiseTailElim', label: 'Noise Tail Elimination', off: 0x2977, kind: 'bool', bit: 2, editable: true, note: 'HW-confirmed 2026-12-02: 0x2977 bit2' },
  { key: 'noiseTailMode', label: 'Noise Tail Elimination Mode', off: 0x2979, kind: 'bits', shift: 3, mask: 0x1, options: NOISETAILMODE, editable: true, note: 'OEM-oracle 2026-12-19: 0x2979 bit3 (Reverse Code=0 / 54.7Hz=1). The 2026-12-02 "0x2978 bit6" claim was wrong.' },
  { key: 'dualWatch', label: 'Dual Watch Band A/B (BDR)', off: 0x2977, kind: 'bool', bit: 1, editable: true, note: 'HW-confirmed 2026-12-02: 0x2977 bit1' },
  { key: 'acceptKill', label: 'Accept Radio Kill Cmd', off: 0x2975, kind: 'bool', bit: 6, editable: true, note: 'HW-confirmed 2026-12-02: 0x2975 bit6' },
  { key: 'acceptWakeup', label: 'Accept Radio Wakeup Cmd', off: 0x2975, kind: 'bool', bit: 7, editable: true, note: 'HW-confirmed 2026-12-02: 0x2975 bit7' },
  { key: 'talkPermitDigital', label: 'Talk Permit Tone (Digital)', off: 0x2975, kind: 'bool', bit: 4, editable: true, note: 'HW-confirmed 2026-12-02: 0x2975 bit4' },
  { key: 'talkPermitAnalog', label: 'Talk Permit Tone (Analogue)', off: 0x2975, kind: 'bool', bit: 5, editable: true, note: 'HW-confirmed 2026-12-02: 0x2975 bit5' },
  { key: 'noRxInfoMenu', label: 'No RX Info when Operating Menu', off: 0x2975, kind: 'bool', bit: 1, editable: true, note: 'HW-confirmed 2026-12-02: 0x2975 bit1' },
  { key: 'rxInfoBright', label: 'RX Info Bright Screen', off: 0x299f, kind: 'bool', bit: 7, editable: true, note: 'HW-confirmed 2026-12-02: 0x299f bit7' },
  { key: 'missedCall', label: 'Missed Call Reminder', off: 0x299d, kind: 'bool', bit: 0, editable: true, note: 'HW-confirmed 2026-12-02: 0x299d bit0' },
  { key: 'rxInfoDispTime', label: 'RX Info Display Time(s)', off: 0x299a, kind: 'byte', bias: 1, options: rng(1, 10), editable: true, note: 'OEM-oracle 2026-12-19: 0x299a stored value-1 (5→6 moved 0x04→0x05)' },
  { key: 'doublePTT', label: 'Double PTT', off: 0x2973, kind: 'bool', bit: 3, editable: true, note: 'HW-confirmed 2026-12-02: 0x2973 bit3' },
  { key: 'activeBandPowerOn', label: 'Active Band At', off: 0x2977, kind: 'bits', shift: 0, mask: 0x1, options: ACTIVEBAND, editable: true, note: 'HW-confirmed 2026-12-02: 0x2977 bit0 (A=0/B=1)' },
  { key: 'powerOnPwdEnable', label: 'Enable Power-on Password', off: 0x2977, kind: 'bool', bit: 3, editable: true, note: 'HW-confirmed 2026-12-02: 0x2977 bit3' },
  { key: 'nightMode', label: 'Night Mode Switch', off: 0x2978, kind: 'bool', bit: 2, editable: true, note: 'HW-confirmed 2026-12-02: 0x2978 bit2' },
  { key: 'pttCancelVox', label: 'Press PTT to cancel VOX', off: 0x2977, kind: 'bool', bit: 5, editable: true, note: 'HW-confirmed 2026-12-02: 0x2977 bit5' },
  { key: 'headsetVox', label: 'Insert Headset Activates VOX', off: 0x2977, kind: 'bool', bit: 4, editable: true, note: 'HW-confirmed 2026-12-02: 0x2977 bit4' },
  { key: 'emergencyMode', label: 'Emergency Mode', off: 0x299d, kind: 'bits', shift: 1, mask: 0x1, options: EMERGMODE, editable: true, note: 'HW-confirmed 2026-12-02: 0x299d bit1 (Remote Alarm=0 / Local Alarm=1)' },
  { key: 'alarmTxTime', label: 'Alarm TX Time(s)', off: 0x2990, kind: 'byte', bias: 5, options: rng(5, 30), editable: true, note: 'OEM-oracle 2026-12-19: 0x2990 stored value-5 (sibling of Alarm Idle 0x2991). The old 0x2984 claim was wrong.' },
  { key: 'alarmIdleTime', label: 'Alarm Idle Time(s)', off: 0x2991, kind: 'byte', bias: 5, options: rng(5, 30), editable: true, note: 'HW-confirmed 2026-12-02 + OEM-oracle 2026-12-19: 0x2991, stored value-5' },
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
    else if (f.kind === 'bcd') {
      // Password-style BCD: each byte = two decimal digits (OEM shows bytes 0x31 0x32 0x33 as "313233").
      let t = '';
      for (let j = 0; j < (f.len ?? 1); j++) { const c = region[i + j]; if (c === 0xff) break; t += c.toString(16).padStart(2, '0'); }
      out[f.key] = t;
    }
    else if (f.kind === 'bcdfreq2') {
      // VFO-scan freq: 2 bytes, BYTE-SWAPPED packed BCD, value = freq×10 (145.0 -> 50 14 -> "14"+"50" -> 1450/10).
      const b0 = region[i], b1 = region[i + 1];
      const validBcd = (b: number) => (b >> 4) <= 9 && (b & 0x0f) <= 9;
      if ((b0 === 0xff && b1 === 0xff)) { out[f.key] = 0; }
      else if (!validBcd(b0) || !validBcd(b1)) out[f.key] = NaN;   // not a BCD frequency (e.g. his radio's `ff 00`) — never invent one
      else out[f.key] = Number(bcdByte(b1) + bcdByte(b0)) / 10;
    }
    else out[f.key] = region[i] + (f.bias ?? 0);
  }
  return out;
}

/** Overlay edited settings onto the region bytes (raw-baseline). Only `editable` fields are written. */
export function encodeV1Settings(orig: Buffer, values: Record<string, number | string | boolean>, base = SETTINGS_BASE): Buffer {
  const s = Buffer.from(orig);
  // ONLY re-encode fields whose value differs from what the radio's own bytes decode to. A field left alone keeps its exact
  // bytes even when the codec can't represent them (2026-12-20: VFO-scan range bytes `ff 00` decoded to "151.5" and every
  // settings write re-encoded them as `15 15` — the radio then reset VFO-A, the channel-presence mirror and the zones).
  const was = parseV1Settings(orig, base);
  for (const f of V1_SETTINGS) {
    if (!f.editable || !(f.key in values)) continue;
    const i = f.off - base;
    if (i < 0 || i >= s.length) continue;
    const v = values[f.key];
    if (String(v ?? '') === String(was[f.key] ?? '')) continue;   // unchanged → keep the radio's bytes
    if (v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))) continue;   // no value (e.g. an undecodable field) → never write
    if (f.kind === 'bool') s[i] = (s[i] & ~(1 << (f.bit ?? 0))) | ((v ? 1 : 0) << (f.bit ?? 0));
    else if (f.kind === 'bits') { const m = (f.mask ?? 0xff) << (f.shift ?? 0); s[i] = (s[i] & ~m) | (((Number(v) & (f.mask ?? 0xff)) << (f.shift ?? 0)) & m); }
    else if (f.kind === 'sbyte') s[i] = Number(v) & 0xff;
    else if ((f.kind === 'bcd' || f.kind === 'ascii') && String(v ?? '') === String(parseV1Settings(orig, base)[f.key] ?? '')) { /* unchanged → keep the radio's bytes */ }
    else if (f.kind === 'bcd') {        // 6-digit password → packed BCD (OEM-oracle: "123456" → 12 34 56)
      const d = String(v ?? '').replace(/\D/g, '').padEnd((f.len ?? 3) * 2, '0').slice(0, (f.len ?? 3) * 2);
      for (let k = 0; k < (f.len ?? 3); k++) s[i + k] = (Number(d[2 * k]) << 4) | Number(d[2 * k + 1]);
    }
    else if (f.kind === 'ascii') {      // power-on password: ASCII digits (OEM-oracle: "112233" → 31 31 32 32 33 33)
      const t = String(v ?? '').replace(/[^\x20-\x7e]/g, '').padEnd(f.len ?? 1, '0').slice(0, f.len ?? 1);
      for (let k = 0; k < (f.len ?? 1); k++) s[i + k] = t.charCodeAt(k);
    }
    else if (f.kind === 'bcdfreq2') {
      // inverse of parse: v MHz -> v*10 -> 4-digit BCD -> store byte-swapped [lo2, hi2].
      const n = Math.max(0, Math.min(9999, Math.round(Number(v) * 10)));
      const d = String(n).padStart(4, '0');
      s[i] = (Number(d[2]) << 4) | Number(d[3]);       // low 2 digits first (byte-swapped)
      s[i + 1] = (Number(d[0]) << 4) | Number(d[1]);   // high 2 digits second
    }
    else s[i] = (Number(v) - (f.bias ?? 0)) & 0xff;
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

// ===== Encryption: the 5 OEM tabs (Normal / Enhanced / ARC4 / AES128 / AES256) =====
// All five key tables live in the 0x0F config partition, inside CONFIG_PAGES (0x2900..0x5B00), so every
// edit round-trips through the whole-partition write. Bases/strides/formats HW-confirmed byte-exact
// against his radio 2026-12-03 (cap_enc2 = full 0x10000 config dump):
//   Normal   0x3D00 stride 0x02  — 4-digit BCD value (0xFFFF = empty)
//   Enhanced 0x3E00 stride 0x10  — 16-byte BCD → 32 decimal digits (0x00-padded right; all-0xFF = empty)
//   ARC4     0x5010 stride 0x31  — lead byte 0x00 @+0, 7-byte key @+1 → 14 hex chars (key all-0xFF = empty)
//   AES128   0x5320 stride 0x31  — id 0x01 @+0, 16-byte key @+1 → 32 hex chars (id 0xFF = empty)
//   AES256   0x5630 stride 0x31  — id 0x02 @+0, 32-byte key @+1 → 64 hex chars (id 0xFF = empty)
// Proofs: AES128 key2 "F302C74A27C23C4A8206A2219B6DA968" & AES256 key2 "000000F20000EB41.." match the OEM
// Encryption screen exactly; ARC4 key1 "000AABBBCCDDEE" packs to 00 0a ab bb cc dd ee @0x5011; AES256 k5
// shows a short key 0xFF-padded (so present = id byte, not key content). ENC_PAGES lists the config pages
// these 5 tables touch (for the targeted read).
export const ENC_NORMAL_BASE = 0x3d00;   // kept for callers that reference the Normal base
export const ENC_LAYOUT = {
  normal:   { base: 0x3d00, stride: 0x02, count: 16 },
  enhanced: { base: 0x3e00, stride: 0x10, count: 16, bytes: 16 },
  arc4:     { base: 0x5010, stride: 0x31, count: 16, keyOff: 1, bytes: 7,  id: 0x00 },
  aes128:   { base: 0x5320, stride: 0x31, count: 16, keyOff: 1, bytes: 16, id: 0x01 },
  aes256:   { base: 0x5630, stride: 0x31, count: 16, keyOff: 1, bytes: 32, id: 0x02 },
} as const;
const ENC_PM_PAGE = 0x80;
export const ENC_PAGES: number[] = (() => {
  const s = new Set<number>();
  const add = (base: number, span: number) => { for (let a = base - (base % ENC_PM_PAGE); a < base + span; a += ENC_PM_PAGE) s.add(a); };
  add(ENC_LAYOUT.normal.base, ENC_LAYOUT.normal.count * ENC_LAYOUT.normal.stride);
  add(ENC_LAYOUT.enhanced.base, ENC_LAYOUT.enhanced.count * ENC_LAYOUT.enhanced.stride);
  add(ENC_LAYOUT.arc4.base, ENC_LAYOUT.arc4.count * ENC_LAYOUT.arc4.stride);
  add(ENC_LAYOUT.aes128.base, ENC_LAYOUT.aes128.count * ENC_LAYOUT.aes128.stride);
  add(ENC_LAYOUT.aes256.base, ENC_LAYOUT.aes256.count * ENC_LAYOUT.aes256.stride);
  return [...s].sort((a, b) => a - b);
})();

export interface V1Encryption {
  normal: Array<number | null>;    // 0..9999 (4-digit BCD) or null
  enhanced: Array<string | null>;  // up to 32 decimal digits or null
  arc4: Array<string | null>;      // up to 14 hex chars or null
  aes128: Array<string | null>;    // up to 32 hex chars or null
  aes256: Array<string | null>;    // up to 64 hex chars or null
}
type EncGet = (addr: number) => number;
type EncSet = (addr: number, v: number) => void;

const bcd2 = (b: number) => String((b >> 4) & 0xf) + String(b & 0xf);
function parseBcd(get: EncGet, base: number, nBytes: number): string | null {
  let allFf = true, s = '';
  for (let i = 0; i < nBytes; i++) { const b = get(base + i); if (b !== 0xff) allFf = false; s += bcd2(b); }
  return allFf ? null : s;
}
function encodeBcd(set: EncSet, base: number, nBytes: number, val: string | null | undefined): void {
  if (val == null || val === '') { for (let i = 0; i < nBytes; i++) set(base + i, 0xff); return; }
  const d = val.replace(/\D/g, '').slice(0, nBytes * 2).padEnd(nBytes * 2, '0');
  for (let i = 0; i < nBytes; i++) set(base + i, ((Number(d[i * 2]) << 4) | Number(d[i * 2 + 1])) & 0xff);
}
function parseHex(get: EncGet, base: number, nBytes: number): string {
  let s = ''; for (let i = 0; i < nBytes; i++) s += get(base + i).toString(16).padStart(2, '0'); return s.toUpperCase();
}
function encodeHex(set: EncSet, base: number, nBytes: number, val: string | null | undefined, pad: number): void {
  if (val == null || val === '') { for (let i = 0; i < nBytes; i++) set(base + i, pad); return; }
  const h = val.replace(/[^0-9a-fA-F]/g, '').slice(0, nBytes * 2);
  for (let i = 0; i < nBytes; i++) set(base + i, i * 2 < h.length ? parseInt(h.substr(i * 2, 2).padEnd(2, 'f'), 16) : pad);
}

/** Parse all 5 encryption tables from a byte accessor over the config partition. */
export function parseV1Encryption(get: EncGet): V1Encryption {
  const L = ENC_LAYOUT;
  const normal: Array<number | null> = [];
  for (let k = 0; k < L.normal.count; k++) {
    const o = L.normal.base + k * L.normal.stride; const b0 = get(o), b1 = get(o + 1);
    normal.push((b0 === 0xff && b1 === 0xff) ? null : (b0 >> 4) * 1000 + (b0 & 0xf) * 100 + (b1 >> 4) * 10 + (b1 & 0xf));
  }
  const enhanced: Array<string | null> = [];
  for (let k = 0; k < L.enhanced.count; k++) enhanced.push(parseBcd(get, L.enhanced.base + k * L.enhanced.stride, L.enhanced.bytes));
  const arc4: Array<string | null> = [];
  for (let k = 0; k < L.arc4.count; k++) {
    const kb = L.arc4.base + k * L.arc4.stride + L.arc4.keyOff;
    let ff = true; for (let i = 0; i < L.arc4.bytes; i++) if (get(kb + i) !== 0xff) ff = false;
    arc4.push(ff ? null : parseHex(get, kb, L.arc4.bytes));
  }
  const aesTab = (cfg: { base: number; stride: number; count: number; keyOff: number; bytes: number; id: number }): Array<string | null> => {
    const out: Array<string | null> = [];
    for (let k = 0; k < cfg.count; k++) { const o = cfg.base + k * cfg.stride; out.push(get(o) === cfg.id ? parseHex(get, o + cfg.keyOff, cfg.bytes) : null); }
    return out;
  };
  return { normal, enhanced, arc4, aes128: aesTab(L.aes128), aes256: aesTab(L.aes256) };
}

/** Overlay edited encryption tables via a byte accessor. Only the given tabs are written (raw-baseline). */
export function encodeV1Encryption(set: EncSet, enc: Partial<V1Encryption>): void {
  const L = ENC_LAYOUT;
  if (enc.normal) for (let k = 0; k < L.normal.count; k++) {
    const o = L.normal.base + k * L.normal.stride; const v = enc.normal[k];
    if (v == null || v < 0) { set(o, 0xff); set(o + 1, 0xff); }
    else { const d = Math.max(0, Math.min(9999, Math.round(v))); set(o, (((Math.floor(d / 1000) % 10) << 4) | (Math.floor(d / 100) % 10)) & 0xff); set(o + 1, (((Math.floor(d / 10) % 10) << 4) | (d % 10)) & 0xff); }
  }
  if (enc.enhanced) for (let k = 0; k < L.enhanced.count; k++) encodeBcd(set, L.enhanced.base + k * L.enhanced.stride, L.enhanced.bytes, enc.enhanced[k]);
  if (enc.arc4) for (let k = 0; k < L.arc4.count; k++) {
    const o = L.arc4.base + k * L.arc4.stride; const v = enc.arc4[k];
    // Lead byte is 0x00 on a present key (HW); for an empty slot, preserve the existing byte (raw-baseline:
    // it's 0x00 on an initialized region, 0xFF on a virgin one — don't rewrite it).
    if (v != null && v !== '') set(o, 0x00);
    encodeHex(set, o + L.arc4.keyOff, L.arc4.bytes, v, 0xff);
  }
  const putAes = (cfg: { base: number; stride: number; count: number; keyOff: number; bytes: number; id: number }, keys?: Array<string | null>) => {
    if (!keys) return;
    for (let k = 0; k < cfg.count; k++) {
      const o = cfg.base + k * cfg.stride; const v = keys[k];
      if (v == null || v === '') { set(o, 0xff); encodeHex(set, o + cfg.keyOff, cfg.bytes, null, 0xff); }
      else { set(o, cfg.id); encodeHex(set, o + cfg.keyOff, cfg.bytes, v, 0xff); }
    }
  };
  putAes(L.aes128, enc.aes128); putAes(L.aes256, enc.aes256);
}

// --- DTMF (config region 0x4400, inside CONFIG_PAGES so it writes through the whole-partition path) ---
// Layout HW-captured 2026-12-03 (cap_dtmf): one OEM "DTMF" screen = config bytes + Self ID + 5 special
// codes + a 16-row Encode table. DTMF digits are stored one byte per digit (0-9 = 0x00-0x09, A-D = 0x0a-0x0d,
// * = 0x0e, # = 0x0f). Config scalings verified against his capture: First Digit Time = byte×10 ms,
// Auto Reset = byte÷10 s; TX Time = 0x4405 ×10 ms; Time-Lapse = 0x4406 ×10 ms (OEM-oracle 2026-12-19).
export const DTMF_BASE = 0x4400;
export const DTMF_LEN = 0x180;                         // 0x4400..0x457f (config + codes + 16-row table)
const DTMF_DIGITS = '0123456789ABCD*#';                // index = stored byte value 0..15
function dtmfDecode(region: Buffer, off: number, len: number): string {
  let s = ''; for (let i = 0; i < len; i++) { const c = region[off + i]; if (c > 0x0f) break; s += DTMF_DIGITS[c]; } return s;
}
function dtmfEncodeInto(region: Buffer, off: number, maxLen: number, str: string): number {
  const clean = (str || '').toUpperCase().split('').map((c) => DTMF_DIGITS.indexOf(c)).filter((v) => v >= 0).slice(0, maxLen);
  for (let i = 0; i < maxLen; i++) region[off + i] = i < clean.length ? clean[i] : 0x00;
  return clean.length;
}
export interface V1Dtmf {
  intervalChar: number; groupCode: number;             // single DTMF-digit codes (0x4400 / 0x4401)
  firstDigitTime: number; autoResetTime: number; timeLapse: number; txTime: number; // shown units (ms / s)
  selfId: string; bot: string; eot: string; kill: string; stun: string; wake: string;
  encode: string[];                                    // 16 encode rows
}
// Special-code slots: digits at +0x00, length at +0x0e, stride 0x10.
const DTMF_SPECIAL: Record<string, number> = { kill: 0x4410, stun: 0x4420, wake: 0x4430, bot: 0x4440, eot: 0x4450 };
const DTMF_ENCODE_BASE = 0x4470, DTMF_ENCODE_ROWS = 16, DTMF_ENCODE_STRIDE = 0x10;
const DTMF_SELFID = 0x440a, DTMF_SELFID_MAX = 4;   // 0x440a..0x440d; 0x440e is a 0xff boundary byte (preserve)

export function parseV1Dtmf(region: Buffer, base = DTMF_BASE): V1Dtmf {
  const at = (addr: number) => addr - base;
  const specials = (k: string) => dtmfDecode(region, at(DTMF_SPECIAL[k]), Math.min(14, region[at(DTMF_SPECIAL[k]) + 0x0e] ?? 0));
  return {
    intervalChar: region[at(0x4400)] ?? 0, groupCode: region[at(0x4401)] ?? 0,
    firstDigitTime: (region[at(0x4403)] ?? 0) * 10,
    autoResetTime: (region[at(0x4404)] ?? 0) / 10,
    // OEM-oracle 2026-12-19 (TX 50 / Lapse 2500 set in the OEM → 0x4405=5, 0x4406=0xfa): both are ms/10.
    // The 2026-12-03 map had these two swapped (and TX ×100) — wrong.
    txTime: (region[at(0x4405)] ?? 0) * 10,
    timeLapse: (region[at(0x4406)] ?? 0) * 10,
    selfId: dtmfDecode(region, at(DTMF_SELFID), Math.min(DTMF_SELFID_MAX, region[at(0x4402)] ?? 0)),
    kill: specials('kill'), stun: specials('stun'), wake: specials('wake'), bot: specials('bot'), eot: specials('eot'),
    encode: Array.from({ length: DTMF_ENCODE_ROWS }, (_, r) => {
      const o = at(DTMF_ENCODE_BASE + r * DTMF_ENCODE_STRIDE);
      return dtmfDecode(region, o + 1, Math.min(14, region[o + 0x0f] ?? 0));  // digits at +0x01, len at +0x0f
    }),
  };
}
/** Overlay edited DTMF onto a copy of the region (raw-baseline: untouched bytes preserved). */
export function encodeV1Dtmf(region: Buffer, d: V1Dtmf, base = DTMF_BASE): Buffer {
  const s = Buffer.from(region); const at = (addr: number) => addr - base;
  // Only re-encode fields whose value changed: the radio keeps stale digits past a code's length (his Self ID "1" is
  // followed by 2 3 4), which a full re-encode zero-pads away even when nothing changed (HW no-op test 2026-12-20).
  const was = parseV1Dtmf(region, base);
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  if (!same(d.intervalChar, was.intervalChar)) s[at(0x4400)] = d.intervalChar & 0xff;
  if (!same(d.groupCode, was.groupCode)) s[at(0x4401)] = d.groupCode & 0xff;
  if (!same(d.firstDigitTime, was.firstDigitTime)) s[at(0x4403)] = Math.max(0, Math.min(255, Math.round(d.firstDigitTime / 10)));
  if (!same(d.autoResetTime, was.autoResetTime)) s[at(0x4404)] = Math.max(0, Math.min(255, Math.round(d.autoResetTime * 10)));
  if (!same(d.txTime, was.txTime)) s[at(0x4405)] = Math.max(0, Math.min(255, Math.round(d.txTime / 10)));      // DTMF Transmitting Time, ms/10
  if (!same(d.timeLapse, was.timeLapse)) s[at(0x4406)] = Math.max(0, Math.min(255, Math.round(d.timeLapse / 10)));   // Time-Lapse After En., ms/10
  // Self ID: digits at 0x440a, length byte at 0x4402.
  if (!same(d.selfId, was.selfId)) s[at(0x4402)] = dtmfEncodeInto(s, at(DTMF_SELFID), DTMF_SELFID_MAX, d.selfId);
  // Special codes: digits at +0x00, length at +0x0e.
  for (const [k, addr] of Object.entries(DTMF_SPECIAL)) {
    if (same((d as any)[k], (was as any)[k])) continue;
    const o = at(addr); const n = dtmfEncodeInto(s, o, 14, (d as any)[k] as string); s[o + 0x0e] = n;
  }
  // Encode table: digits at +0x01 (preserve the +0x00 leading/flag byte), length at +0x0f.
  for (let r = 0; r < DTMF_ENCODE_ROWS; r++) {
    if (same(d.encode[r] ?? '', was.encode[r] ?? '')) continue;
    const o = at(DTMF_ENCODE_BASE + r * DTMF_ENCODE_STRIDE);
    const n = dtmfEncodeInto(s, o + 1, 14, d.encode[r] ?? ''); s[o + 0x0f] = n;
  }
  return s;
}

// --- FM broadcast "Radio" screen (config 0x3000 region, inside CONFIG_PAGES) ---
// Radio CH table = VFO + 16 presets, each a 4-byte LE packed-BCD frequency in 10 Hz units (same codec as
// channels). HW-confirmed 2026-12-03: presets 1-4 @0x3004+n*4 decode 88.1/88.2/88.3/88.4 MHz (stable across
// 2 captures); VFO @0x3084 observed at 87.50 (default) / 99.9 / 90.5 MHz. Empty slot = 0xFFFFFFFF (so preset
// presence needs no separate bitmap). ⚠ The Radio Setup controls (Radio Functions / Radio DW / Work Mode /
// Work CH) are NOT included here — their offsets are not cleanly capture-diff-confirmed and a wrong write is
// unsafe; they need a single-field OEM capture before being made editable. See PARITY_GAPS row 11.
// OEM-ORACLE 2026-12-19: the OEM Radio CH grid has 32 presets (0x3004 + 32×4 = 0x3084 = VFO), and 0x3000..0x3003 is a
// 32-bit PRESENCE BITMAP, LSB-first, bit CLEAR = preset present (typing 88.10 into CH1 in the OEM wrote 0x3004 = 00 00 81 08
// AND 0x3000 FF→FE). A preset written without clearing its bit would not show on the radio.
export const FM_PRESET_BASE = 0x3004, FM_PRESET_COUNT = 32, FM_VFO_OFF = 0x3084, FM_BITMAP = 0x3000;
export const FM_PAGES = [0x3000, 0x3080];   // the 2 config pages the Radio CH table touches
export interface V1Fm { vfo: number | null; presets: Array<number | null>; }
function fmDec(get: EncGet, a: number): number | null {
  const b = Buffer.from([get(a), get(a + 1), get(a + 2), get(a + 3)]);
  if (b[0] === 0xff && b[1] === 0xff && b[2] === 0xff && b[3] === 0xff) return null;
  const m = bcd4ToMHz(b); return Number.isNaN(m) ? null : m;
}
function fmPut(set: EncSet, a: number, mhz: number | null): void {
  if (mhz == null) { for (let i = 0; i < 4; i++) set(a + i, 0xff); return; }
  const b = mhzToBcd4(mhz); for (let i = 0; i < 4; i++) set(a + i, b[i]);
}
export function parseV1Fm(get: EncGet): V1Fm {
  const presets: Array<number | null> = [];
  for (let k = 0; k < FM_PRESET_COUNT; k++) presets.push(fmDec(get, FM_PRESET_BASE + k * 4));
  return { vfo: fmDec(get, FM_VFO_OFF), presets };
}
export function encodeV1Fm(set: EncSet, fm: V1Fm, get?: EncGet): void {
  fmPut(set, FM_VFO_OFF, fm.vfo);
  for (let k = 0; k < FM_PRESET_COUNT; k++) fmPut(set, FM_PRESET_BASE + k * 4, fm.presets[k] ?? null);
  // presence bitmap: bit clear = present (LSB-first). Bits of untouched slots keep the radio's value.
  for (let byte = 0; byte < 4; byte++) {
    let v = get ? get(FM_BITMAP + byte) : 0xff;
    for (let bit = 0; bit < 8; bit++) { const k = byte * 8 + bit; if (fm.presets[k] != null) v &= ~(1 << bit); else v |= 1 << bit; }
    set(FM_BITMAP + byte, v & 0xff);
  }
}

// --- VFO-A / VFO-B channel records (config 0x0F partition, 0x0000 region) ---
// OEM-ORACLE 2026-12-19 (the OEM V1.10 CPS's own image, radio address = image offset - 0x10): the two 176-byte
// records at 0x0080 and 0x0130 (ids 100000 / 100002 in the `a0 86 01 00 a2 86 01 00` header at 0x0000) are the
// VFO-A and VFO-B CHANNEL records shown as the first two rows of the OEM Channel grid — same slot format as the
// channel table (RX @+0x14, TX @+0x18, settings @+0x20.., no name). The OEM's VFO-A 145.32500 / VFO-B 435.32500
// sit exactly at 0x0094/0x0098 and 0x0144/0x0148. ⚠ The 2026-12-03 "FreqSet band-edge table" reading of these
// bytes was WRONG (his VFO-B happened to hold 400/480); that codec would have overwritten the VFOs. The FreqSet
// IARU region lives elsewhere (see PARITY_GAPS.md).
export const VFO_A_ADDR = 0x0080, VFO_B_ADDR = 0x0130;
export interface V1Vfos { a: V1Channel | null; b: V1Channel | null }
function vfoRecord(get: EncGet, base: number): Buffer { const b = Buffer.alloc(SLOT_STRIDE); for (let k = 0; k < SLOT_STRIDE; k++) b[k] = get(base + k); return b; }
/** Parse one VFO record (a channel slot without a name). */
export function parseV1VfoRecord(rec: Buffer, num: number): V1Channel | null {
  const tmp = Buffer.from(rec); Buffer.from('VFO\0\0\0\0\0\0\0', 'latin1').copy(tmp, 0x04);   // satisfy the slot parser's name check
  const ch = parseV1Slot(tmp, num); if (!ch) return null;
  ch.name = ''; return ch;
}
export function parseV1Vfos(get: EncGet): V1Vfos {
  return { a: parseV1VfoRecord(vfoRecord(get, VFO_A_ADDR), -1), b: parseV1VfoRecord(vfoRecord(get, VFO_B_ADDR), -2) };
}
/** Overlay edited VFO-A/B onto their records (raw-baseline; the name bytes are kept as the radio has them). */
export function encodeV1Vfos(get: EncGet, set: EncSet, v: Partial<V1Vfos>): void {
  for (const [base, ch] of [[VFO_A_ADDR, v.a], [VFO_B_ADDR, v.b]] as Array<[number, V1Channel | null | undefined]>) {
    if (!ch) continue;
    const orig = vfoRecord(get, base);
    const out = encodeV1Slot(orig, { ...ch, name: '' });
    orig.subarray(0x04, 0x0e).copy(out, 0x04);                       // VFO records carry no name — preserve those bytes
    for (let k = 0; k < SLOT_STRIDE; k++) if (out[k] !== orig[k]) set(base + k, out[k]);
  }
}

// --- FreqSet (OEM "Freqset": 3 IARU Region checkboxes over a read-only Min/Max grid) ---
// OEM-ORACLE 2026-12-19: ticking Region 2 / Region 3 in the OEM V1.10 CPS changes ONLY 8 little-endian u16 BCD values
// (MHz×10) at OEM-image offset 0xB7050. The OEM's own pack routine (HD2 v1.10.exe 0x620260, disassembled) copies that
// 16-byte table from a separate buffer that the CPS sends with a `68 0e 01 01 .. .. 10 00 00 00` frame — i.e. radio
// write bank 0x0E, address 0 (NOT bank 0x31; an earlier same-day "block 0x1E20" guess from a linear image map was wrong
// and was never written to a radio). Order: RX(A) min,max · TX(A) min,max · RX(B) min,max · TX(B) min,max. No separate
// "region" byte. ✅ LIVE READ = bank 0x0D @0, 16 bytes — captured from the OEM V1.10 Read on his radio 2026-12-20
// (`68 0d 00 01 00 ef 10 00 00 00 10` → 60 13 40 17 60 13 40 17 00 40 00 48 00 40 00 48 = 136-174/136-174/400-480/400-480);
// `C7000Session.readFreqset()`. ⚠ Live WRITE (bank 0x0E) is still not implemented — needs one OEM write capture.
export const FREQSET_TW_OFFSET = 0xb7050;
export type V1FreqRange = [number, number];
export interface V1Freqset { rxA: V1FreqRange; txA: V1FreqRange; rxB: V1FreqRange; txB: V1FreqRange }
export const V1_IARU: Record<1 | 2 | 3, V1Freqset> = {
  1: { rxA: [136, 174], txA: [144, 146], rxB: [400, 480], txB: [430, 440] },
  2: { rxA: [136, 225], txA: [144, 148], rxB: [400, 480], txB: [420, 450] },
  3: { rxA: [136, 174], txA: [144, 148], rxB: [400, 480], txB: [430, 440] },
};
const bcd16 = (b: Buffer, o: number): number => { const v = b.readUInt16LE(o); const t = v.toString(16).padStart(4, '0'); return /^\d{4}$/.test(t) ? Number(t) / 10 : NaN; };
const putBcd16 = (b: Buffer, o: number, mhz: number): void => { b.writeUInt16LE(parseInt(String(Math.round(mhz * 10)).padStart(4, '0').slice(-4), 16), o); };
export function parseV1Freqset(block: Buffer): V1Freqset {
  const r = (o: number): V1FreqRange => [bcd16(block, o), bcd16(block, o + 2)];
  return { rxA: r(0), txA: r(4), rxB: r(8), txB: r(12) };
}
export function encodeV1Freqset(block: Buffer, fs: V1Freqset): Buffer {
  const b = Buffer.from(block);
  [fs.rxA, fs.txA, fs.rxB, fs.txB].forEach((rg, k) => { putBcd16(b, k * 4, rg[0]); putBcd16(b, k * 4 + 2, rg[1]); });
  return b;
}
/** Which IARU region a stored table equals (0 = none of the three). */
export function v1IaruRegion(fs: V1Freqset): 0 | 1 | 2 | 3 {
  for (const k of [1, 2, 3] as const) if (JSON.stringify(V1_IARU[k]) === JSON.stringify(fs)) return k;
  return 0;
}
export interface V1ReadResult {
  channels: V1Channel[]; region: Buffer; slotOffsets: number[];
  radioIds: V1RadioId[]; radioIdRegion: Buffer;
  contacts: V1Contact[]; contactRegion: Buffer;
  settings: Record<string, number | string | boolean>; settingsRegion: Buffer;
  zones: V1Zone[]; zoneRegion: Buffer;
  rxGroupLists: V1RxGroupList[]; rxGroupListRegion: Buffer;
  quickText: V1QuickText[]; qtRegion: Buffer;
  oneKeyCall: V1OneKeyCall[];
  encryption: V1Encryption;
  dtmf: V1Dtmf;
  fm: V1Fm;
  vfos: V1Vfos;
  freqset: V1Freqset | null;
  config?: Map<number, Buffer>;   // the whole 0x0F config partition (CONFIG_PAGES) — lets Save compose an OEM .tw after a live Read
  infoPage?: Buffer;              // 0x0F 0xE000 page (serial / date)
  info: { model: string; serial: string; date: string };
}

// RX Group Lists live in the 0x80 bytes BEFORE each channel's slot (= the previous slot's +0x30..0xAF,
// or the block header for the first channel in a block). 32 entries of 4B LE, 0xffffffff = empty.
export const RXGROUP_OFFSET = 0x80;   // bytes before the slot start
export const RXGROUP_MAX = 32;
export function parseV1RxGroup(region: Buffer, slotStart: number): number[] {
  const base = slotStart - RXGROUP_OFFSET;
  if (base < 0) return [];
  const out: number[] = [];
  for (let i = 0; i < RXGROUP_MAX; i++) {
    const o = base + i * 4;
    if (o + 4 > region.length) break;
    const v = region.readUInt32LE(o);
    if (v === 0xffffffff) break;   // terminator / empty
    out.push(v);
  }
  return out;
}
// Overlay a channel's RX group members into the region (in place). Writes RXGROUP_MAX entries: the members
// packed from the start, then 0xffffffff for the rest. Only the 0x80-byte RX region is touched.
export function encodeV1RxGroup(region: Buffer, slotStart: number, members: number[]): void {
  const base = slotStart - RXGROUP_OFFSET;
  if (base < 0) return;
  for (let i = 0; i < RXGROUP_MAX; i++) {
    const o = base + i * 4;
    if (o + 4 > region.length) break;
    region.writeUInt32LE(i < members.length ? (members[i] >>> 0) : 0xffffffff, o);
  }
}

// --- Global RX Group Lists (family 0x31, block 0x21D8) — the OEM "RX Group Lists" screen (25 named lists).
// CRACKED 2026-12-06 from a named-list capture (RXTest1/RXTEST2). Flat array of RXGL_COUNT records, NO
// count/index header (unused slot = name all-0xFF + id 0xFFFFFFFF). Record (RXGL_STRIDE = 142 bytes):
//   +0x00  name[10]  ASCII (used: NUL-padded; unused: 0xFF)
//   +0x0A  id        u32 LE  RCDB record id (preserved on edit; 0xFFFFFFFF = unused slot)
//   +0x0E  members   32 × 4-byte LE refs, 0xFFFFFFFF = empty/terminator (same raw-ref scheme as
//                    the per-channel parseV1RxGroup). 10 + 4 + 128 = 142 ✓, 32 matches the editor's RG_MAX.
// ⚠ member-ref VALUE encoding (DMR-id vs 100000+priority-idx vs 1-based addr-book idx) not yet HW-confirmed
//   (captured lists were empty); reuse the per-channel raw refs and confirm with one list-with-member.
export const RXGL_BLOCK = 0x21d8;
export const RXGL_STRIDE = 0x8e;        // 142 bytes
export const RXGL_COUNT = 256;          // OEM directory = 256 slots (delete-compaction touched slot 255, oracle 2026-12-19)
export const RXGL_REGION_BLOCKS = 36;   // 142*256 = 36352 bytes -> blocks 0x21D8..0x21FB
export const RXGL_NAME_OFF = 0x00;
export const RXGL_NAME_LEN = 10;
export const RXGL_ID_OFF = 0x0a;
export const RXGL_MEM_OFF = 0x0e;
export const RXGL_MEM_MAX = 32;
export interface V1RxGroupList { num: number; name: string; id: number; members: number[] }

/** Parse the 0x21D8 region into the USED lists (a slot is used when name≠all-0xFF and id≠0xFFFFFFFF). */
export function parseV1RxGroupLists(region: Buffer): V1RxGroupList[] {
  const out: V1RxGroupList[] = [];
  for (let s = 0; s < RXGL_COUNT; s++) {
    const base = s * RXGL_STRIDE;
    if (base + RXGL_STRIDE > region.length) break;
    const id = region.readUInt32LE(base + RXGL_ID_OFF);
    const nameRaw = region.subarray(base + RXGL_NAME_OFF, base + RXGL_NAME_OFF + RXGL_NAME_LEN);
    const name = nameRaw.toString('latin1').replace(/[\x00\xff]/g, '').replace(/[^\x20-\x7e]/g, '').trim();
    if (name === '') continue;   // no name = not a list (OEM shows only named lists; his radio's slot 256 is all zeros)
    const members: number[] = [];
    for (let i = 0; i < RXGL_MEM_MAX; i++) {
      const v = region.readUInt32LE(base + RXGL_MEM_OFF + i * 4);
      if (v === 0xffffffff) break;
      members.push(v);
    }
    out.push({ num: s + 1, name, id, members });
  }
  return out;
}

/** Overlay edited RX group lists back (raw-baseline): rebuild the 25 fixed slots in place, preserving each
 *  present list's RCDB id and the bytes beyond the 25-record array. An unedited set round-trips byte-identical. */
export function encodeV1RxGroupLists(orig: Buffer, lists: V1RxGroupList[]): Buffer {
  const s = Buffer.from(orig);
  const bySlot = new Map<number, V1RxGroupList>();
  lists.forEach((g, i) => bySlot.set(g.num ? g.num - 1 : i, g));
  const was = new Map<number, V1RxGroupList>(parseV1RxGroupLists(orig).map((g) => [g.num - 1, g]));
  for (let slot = 0; slot < RXGL_COUNT; slot++) {
    const base = slot * RXGL_STRIDE;
    if (base + RXGL_STRIDE > s.length) break;
    const g = bySlot.get(slot); const w = was.get(slot);
    if (!g || (g.name === '' && g.members.length === 0 && (g.id === 0xffffffff || g.id === undefined))) {
      if (w) s.fill(0xff, base, base + RXGL_STRIDE);   // a list that was here is gone → blank its slot
      continue;                                        // never touch a slot that wasn't a list (keep its exact bytes)
    }
    if (w && w.name === g.name && (w.id >>> 0) === ((g.id ?? 0xffffffff) >>> 0) && JSON.stringify(w.members) === JSON.stringify(g.members)) continue;   // unchanged → keep bytes
    // name (NUL-padded to 10)
    const nm = Buffer.alloc(RXGL_NAME_LEN, 0x00);
    Buffer.from((g.name || '').replace(/[^\x20-\x7e]/g, '').slice(0, RXGL_NAME_LEN), 'latin1').copy(nm);
    nm.copy(s, base + RXGL_NAME_OFF);
    s.writeUInt32LE((g.id ?? 0xffffffff) >>> 0, base + RXGL_ID_OFF);    // preserve RCDB id
    for (let i = 0; i < RXGL_MEM_MAX; i++) {
      s.writeUInt32LE(i < g.members.length ? (g.members[i] >>> 0) : 0xffffffff, base + RXGL_MEM_OFF + i * 4);
    }
  }
  return s;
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
  // Presence = the channel bitmap at 0x0F 0x2000 (bit CLEAR = populated, LSB-first; OEM-oracle 2026-12-19: adding CH3 in
  // the OEM cleared bit 2 here AND in its mirror at 0x2177). The OEM allows UNNAMED channels (alias bytes all 0x00), so a
  // name check alone would drop them — use the bitmap when it reads, else fall back to the old name-based scan.
  const bmParts: Buffer[] = [];
  for (let a = 0; a < BITMAP_BYTES; a += 0x80) { const p = await session.readSmall(BITMAP_ADDR + a); if (!p) { bmParts.length = 0; break; } bmParts.push(p); }
  const bitmap = bmParts.length ? Buffer.concat(bmParts).subarray(0, BITMAP_BYTES) : null;
  const present = bitmap ? populatedSlots(bitmap) : null;
  if (present && present.length) {
    for (const n of present) {
      const start = SLOT_OFFSET + n * SLOT_STRIDE;
      if (start + SLOT_STRIDE > region.length) break;
      const ch = parseV1Slot(region.subarray(start, start + SLOT_STRIDE), channels.length + 1) ?? parseV1VfoRecord(region.subarray(start, start + SLOT_STRIDE), channels.length + 1);
      if (!ch) continue;
      ch.slotIndex = n; ch.rxGroup = parseV1RxGroup(region, start); channels.push(ch); slotOffsets.push(start);
    }
  } else {
    let emptyRun = 0;
    for (let n = 0; ; n++) {
      const start = SLOT_OFFSET + n * SLOT_STRIDE;
      if (start + SLOT_STRIDE > region.length) break;
      const ch = parseV1Slot(region.subarray(start, start + SLOT_STRIDE), channels.length + 1);
      if (ch) { ch.rxGroup = parseV1RxGroup(region, start); channels.push(ch); slotOffsets.push(start); emptyRun = 0; }
      else { emptyRun++; if (emptyRun >= EMPTY_SLOT_STOP) break; }
    }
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
  // Priority contacts: read the continuous stream block by block until a block holds the end-of-list record, rounded up to a
  // whole 4-block chunk (writes go in 4-block chunks, so every byte a write covers must have been read).
  const cParts: Buffer[] = [];
  for (let k = 0; k < CONTACT_REGION_BLOCKS; k++) {
    const b = await session.readBlock(CONTACT_BLOCK + k);
    cParts.push(b ?? Buffer.alloc(0x400, 0x00));
    if (!b) break;
    const buf = Buffer.concat(cParts); const n = parseV1Contacts(buf).length;
    if ((n + 1) * CONTACT_REC <= buf.length && cParts.length % 4 === 0) break;   // terminator read + chunk-aligned
  }
  const contactRegion = Buffer.concat(cParts);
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

  // Global RX Group Lists — bulk block 0x21D8 (4 blocks cover all 25 × 142-byte records).
  const rglParts: Buffer[] = [];
  for (let i = 0; i < RXGL_REGION_BLOCKS; i++) rglParts.push((await session.readBlock(RXGL_BLOCK + i)) ?? Buffer.alloc(0x400, 0xff));
  const rxGroupListRegion = Buffer.concat(rglParts);
  const rxGroupLists = parseV1RxGroupLists(rxGroupListRegion);

  // Quick Text — bulk block 0x1df8.
  const qtParts: Buffer[] = [];
  for (let i = 0; i < QT_REGION_BLOCKS; i++) qtParts.push((await session.readBlock(QT_BLOCK + i)) ?? Buffer.alloc(0x400, 0xff));
  const qtRegion = Buffer.concat(qtParts);
  const quickText = parseV1QuickText(qtRegion);

  // Encryption — all 5 tabs (Normal/Enhanced/ARC4/AES128/AES256). Read exactly the config pages the
  // tables touch (ENC_PAGES) into a page map, then parse via an absolute-address byte accessor.
  const encPageMap = new Map<number, Buffer>();
  for (const a of ENC_PAGES) encPageMap.set(a, (await session.readSmall(a)) ?? Buffer.alloc(0x80, 0xff));
  const encGet = (addr: number): number => { const p = encPageMap.get(addr - (addr % ENC_PM_PAGE)); return p ? p[addr % ENC_PM_PAGE] : 0xff; };
  const encryption = parseV1Encryption(encGet);

  // DTMF — config region 0x4400..0x457F (3 pages: 0x4400/0x4480/0x4500), all on CONFIG_PAGES.
  const dtmfParts: Buffer[] = [];
  for (let a = 0; a < DTMF_LEN; a += 0x80) dtmfParts.push((await session.readSmall(DTMF_BASE + a)) ?? Buffer.alloc(0x80, 0xff));
  const dtmf = parseV1Dtmf(Buffer.concat(dtmfParts));

  // FM broadcast "Radio" — VFO + 16 presets in the 0x3000 region (pages 0x3000/0x3080).
  const fmPageMap = new Map<number, Buffer>();
  for (const a of FM_PAGES) fmPageMap.set(a, (await session.readSmall(a)) ?? Buffer.alloc(0x80, 0xff));
  const fmGet = (addr: number): number => { const p = fmPageMap.get(addr - (addr % ENC_PM_PAGE)); return p ? p[addr % ENC_PM_PAGE] : 0xff; };
  const fm = parseV1Fm(fmGet);

  // FreqSet "Frequency Range" — VHF/UHF band edges in the 0x0000 region (pages 0x0000/0x0080/0x0100).
  const fsPageMap = new Map<number, Buffer>();
  for (const a of [0x0000, 0x0080, 0x0100, 0x0180]) fsPageMap.set(a, (await session.readSmall(a)) ?? Buffer.alloc(0x80, 0xff));
  const fsGet = (addr: number): number => { const p = fsPageMap.get(addr - (addr % ENC_PM_PAGE)); return p ? p[addr % ENC_PM_PAGE] : 0xff; };
  const vfos = parseV1Vfos(fsGet);
  // FreqSet table = bank 0x0D @0, 16 bytes (OEM capture 2026-12-20). Sessions without it (old callers) → null.
  const fsRaw: Buffer | null = typeof (session as any).readFreqset === 'function' ? await (session as any).readFreqset() : null;
  const fsParsed = fsRaw && fsRaw.length >= 16 ? parseV1Freqset(fsRaw) : null;
  const freqset: V1Freqset | null = fsParsed && (Object.values(fsParsed) as V1FreqRange[]).every((r) => r.every((x: number) => Number.isFinite(x))) ? fsParsed : null;

  // Radio info — serial + manufacture date at 0x0F 0xE000; model name in the settings region @0x295C.
  const clean = (b: Buffer) => b.toString('latin1').replace(/[\x00\xff]/g, '').replace(/[^\x20-\x7e]/g, '').trim();
  const infoPage = (await session.readSmall(0xe000)) ?? Buffer.alloc(0x80, 0xff);
  const info = {
    model: clean(settingsRegion.subarray(0x5c, 0x6c)) || 'Ailunce HD2 (V1)',
    serial: clean(infoPage.subarray(0, 32)),
    date: clean(infoPage.subarray(44, 60)),
  };

  const config = await readConfigPartition(session).catch(() => undefined);
  return { channels, region, slotOffsets, radioIds, radioIdRegion, contacts, contactRegion, settings, settingsRegion, zones, zoneRegion, rxGroupLists, rxGroupListRegion, quickText, qtRegion, oneKeyCall, encryption, dtmf, fm, vfos, freqset, info, config, infoPage };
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
  oneKeyCall?: V1OneKeyCall[],
  enc?: Partial<V1Encryption>,
  dtmf?: V1Dtmf,
  fm?: V1Fm,
  vfos?: Partial<V1Vfos>,
  channelCount?: number | boolean[],
  scanBits?: boolean[],
): { addr: number; data: Buffer }[] {
  const out = new Map<number, Buffer>();
  for (const addr of CONFIG_PAGES) out.set(addr, Buffer.from(img.get(addr) ?? Buffer.alloc(0x80, 0xff)));
  // Overlay encryption tabs (Normal/Enhanced/ARC4/AES128/AES256). All tables sit on CONFIG_PAGES, so
  // write via an absolute-address accessor over the out-map (raw-baseline: untouched bytes preserved).
  if (enc) {
    const set = (addr: number, v: number): void => { const p = out.get(addr - (addr % ENC_PM_PAGE)); if (p) p[addr % ENC_PM_PAGE] = v & 0xff; };
    encodeV1Encryption(set, enc);
  }
  // Overlay DTMF (0x4400..0x457F, 3 pages). Reassemble the region, encode, copy pages back.
  if (dtmf) {
    const dpages = [DTMF_BASE, DTMF_BASE + 0x80, DTMF_BASE + 0x100];
    const region = encodeV1Dtmf(Buffer.concat(dpages.map((a) => out.get(a)!)).subarray(0, DTMF_LEN), dtmf);
    for (let k = 0; k < dpages.length; k++) region.subarray(k * 0x80, (k + 1) * 0x80).copy(out.get(dpages[k])!);
  }
  // Overlay FM "Radio" (VFO + 16 presets, pages 0x3000/0x3080) via absolute-address accessor.
  if (fm) {
    const set = (addr: number, v: number): void => { const p = out.get(addr - (addr % ENC_PM_PAGE)); if (p) p[addr % ENC_PM_PAGE] = v & 0xff; };
    const get = (addr: number): number => { const p = out.get(addr - (addr % ENC_PM_PAGE)); return p ? p[addr % ENC_PM_PAGE] : 0xff; };
    encodeV1Fm(set, fm, get);
  }
  // Overlay VFO-A / VFO-B channel records (0x0080 / 0x0130). Bytes outside CONFIG_PAGES (VFO-B tail past 0x017F)
  // are never edited by the codec (all editable fields are at record +0x00..+0x2F), and set() drops them anyway.
  if (channelCount !== undefined) {   // Insert/Delete changed the table's shape → the presence bitmap (0x2000)
    const set = (addr: number, v: number): void => { const p = out.get(addr - (addr % ENC_PM_PAGE)); if (p) p[addr % ENC_PM_PAGE] = v & 0xff; };
    encodeV1ChannelBitmap(set, channelCount);
  }
  if (scanBits) {   // per-slot Scan Add bitmap (0x2177) — the OEM keeps it in step with each channel's +0x21 bit0
    const set = (addr: number, v: number): void => { const p = out.get(addr - (addr % ENC_PM_PAGE)); if (p) p[addr % ENC_PM_PAGE] = v & 0xff; };
    const get = (addr: number): number => { const p = out.get(addr - (addr % ENC_PM_PAGE)); return p ? p[addr % ENC_PM_PAGE] : 0xff; };
    encodeV1ScanBitmap(get, set, scanBits);
  }
  if (vfos) {
    const get = (addr: number): number => { const p = out.get(addr - (addr % ENC_PM_PAGE)); return p ? p[addr % ENC_PM_PAGE] : 0xff; };
    const set = (addr: number, v: number): void => { const p = out.get(addr - (addr % ENC_PM_PAGE)); if (p) p[addr % ENC_PM_PAGE] = v & 0xff; };
    encodeV1Vfos(get, set, vfos);
  }
  // Overlay settings + One Key Call — both live in the 0x2900..0x29FF region (two pages). Apply as a
  // raw-baseline overlay so untouched bytes round-trip byte-identical.
  if (values || oneKeyCall) {
    const p00 = out.get(SETTINGS_BASE)!, p80 = out.get(SETTINGS_BASE + 0x80)!;
    let region: Buffer = Buffer.concat([p00, p80]);
    if (values) region = encodeV1Settings(region, values);
    if (oneKeyCall) region = encodeV1OneKeyCall(region, oneKeyCall);
    region.subarray(0, 0x80).copy(p00);
    region.subarray(0x80, 0x100).copy(p80);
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
  oneKeyCall?: V1OneKeyCall[],
  enc?: Partial<V1Encryption>,
  dtmf?: V1Dtmf,
  fm?: V1Fm,
  vfos?: Partial<V1Vfos>,
  channelCount?: number | boolean[],
  scanBits?: boolean[],
): Promise<{ written: number }> {
  const img = await readConfigPartition(session, (d, t) => progress?.('reading config', d, t));
  const pages = buildConfigWrite(img, values, radioIds, oneKeyCall, enc, dtmf, fm, vfos, channelCount, scanBits);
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
  const next = encodeV1Contacts(baseline.contactRegion, contacts);
  if (next.length > baseline.contactRegion.length) {   // grew past what was read → read the extra blocks first (never pad unread data)
    const have = baseline.contactRegion.length / 0x400, want = Math.ceil(next.length / 0x1000) * 4;
    const extra: Buffer[] = [];
    for (let k = have; k < want; k++) { const b = await session.readBlock(CONTACT_BLOCK + k); if (!b) throw new Error('contact region read failed — nothing written'); extra.push(b); }
    const before = Buffer.concat([baseline.contactRegion, ...extra]);
    const after = Buffer.from(before); next.copy(after, 0);
    return writeChangedChunks(session, CONTACT_BLOCK, before, after, 'contact');
  }
  return writeChangedChunks(session, CONTACT_BLOCK, baseline.contactRegion, next, 'contact');
}

/** Write edited zones back (bulk 0x31, one 4-block chunk at 0x2200). Raw-baseline overlay. */
export async function writeV1Zones(
  session: C7000Session,
  baseline: V1ReadResult,
  zones: V1Zone[],
): Promise<{ written: number }> {
  const next = encodeV1Zones(baseline.zoneRegion, zones);
  return writeChangedChunks(session, ZONE_BLOCK, baseline.zoneRegion, next, 'zone');
}

/** Write edited global RX Group Lists back (bulk 0x31, one 4-block/4096B chunk at 0x21D8, which is 4-aligned).
 *  Raw-baseline overlay — an unedited set round-trips byte-identical (HW-verified 2026-12-06). */
export async function writeV1RxGroupLists(
  session: C7000Session,
  baseline: V1ReadResult,
  lists: V1RxGroupList[],
): Promise<{ written: number }> {
  const next = encodeV1RxGroupLists(baseline.rxGroupListRegion, lists);
  return writeChangedChunks(session, RXGL_BLOCK, baseline.rxGroupListRegion, next, 'RX group list');   // 0x21D8 % 4 === 0
}

/** Write only the 4-block (4096 B) 0x31 chunks of a region that changed. `base` must be 4-aligned. */
async function writeChangedChunks(session: C7000Session, base: number, before: Buffer, after: Buffer, what: string): Promise<{ written: number }> {
  let written = 0;
  for (let a = 0; a < after.length; a += 0x1000) {
    const nb = Buffer.alloc(0x1000, 0xff); after.copy(nb, 0, a, Math.min(a + 0x1000, after.length));
    const ob = Buffer.alloc(0x1000, 0xff); before.copy(ob, 0, a, Math.min(a + 0x1000, before.length));
    if (nb.equals(ob)) continue;
    if (!(await session.writeBulk(base + a / 0x400, nb))) throw new Error(`${what} write not acknowledged at block 0x${(base + a / 0x400).toString(16)}`);
    written++;
  }
  return { written };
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

// OEM V1.10 "new channel" record (oracle 2026-12-19: the 0x30 bytes the OEM wrote when a channel was created by typing a
// frequency into an empty row) — used as the starting bytes of a channel Massi inserts; the editor then sets its fields.
// (a function, not a module-level Buffer: the renderer imports this module and has no Buffer global)
export const v1NewChannelRec = (): Buffer => Buffer.from('ffffffff' + '00'.repeat(13) + 'f80000' + '00000000' + 'ffffffff' + 'a1860100' + '00690005' + 'ffffffff' + '00801060' + '00000000', 'hex');
/**
 * Re-lay the channel table after Insert / Delete / reorder, the way the OEM does: channels are CONTIGUOUS from slot 0
 * (delete compacts, insert shifts), and slot n's per-channel RX-group area is the 0x80 bytes BEFORE its record, so each
 * channel moves as one 0xB0-byte unit [start-0x80, start+0x30). `ch.src` = the channel's original index (undefined =
 * new). Freed tail slots become 0xFF (as the OEM leaves them). The presence bitmaps are written separately
 * (encodeV1ChannelBitmap, config partition).
 */
export function layoutV1Channels(region: Buffer, baseline: V1ReadResult, edited: V1Channel[]): Buffer {
  const next = Buffer.from(region);
  const unitOf = (start: number) => Buffer.from(region.subarray(start - 0x80, start + 0x30));
  const units = edited.map((c) => (c.src !== undefined && baseline.slotOffsets[c.src] !== undefined) ? unitOf(baseline.slotOffsets[c.src]) : null);
  // Cover every slot the radio had in use — with holes the highest used slot is past channels.length (a freed tail slot
  // left un-blanked kept a stale channel record: HW insert→delete test 2026-12-20).
  const usedSlots = baseline.channels.reduce((m, c, i) => Math.max(m, (c.slotIndex ?? i) + 1), 0);
  for (let i = 0; i < Math.max(edited.length, baseline.channels.length, usedSlots); i++) {
    const start = SLOT_OFFSET + i * SLOT_STRIDE;
    next.fill(0xff, start - 0x80, start + 0x30);
    if (i >= edited.length || edited[i].empty) continue;   // freed tail slot or a hole (OEM Clear) → stays 0xFF
    const u = units[i];
    if (u) u.copy(next, start - 0x80); else v1NewChannelRec().copy(next, start);
    encodeV1Slot(next.subarray(start, start + SLOT_STRIDE), edited[i]).copy(next, start, 0, 0x30);
    if (edited[i].rxGroup !== undefined) encodeV1RxGroup(next, start, edited[i].rxGroup!);
  }
  return next;
}
/** Channel presence bitmaps (0x0F 0x2000 and its mirror 0x2177, 375 bytes each): bit CLEAR = slot populated (OEM-oracle). */
// 0x2177 is NOT a copy of the presence bitmap: it is the per-slot SCAN ADD bitmap (LSB first, 0 = in the scan list).
// Proven 2026-12-20: matches every channel's record +0x21 bit0 on his radio (200/200), and the OEM changes BOTH when Scan Add
// is toggled, and shifts it with the channels on Insert. (In the OEM's 2-3-channel default files it equals presence, which
// is what fooled the 2026-12-19 reading — writing a presence copy here clobbered every channel's Scan Add.)
export const SCAN_BITMAP_ADDR = 0x2177;
/** @deprecated name kept for older call sites — this is the Scan Add bitmap, not a mirror. */
export const BITMAP_MIRROR_ADDR = SCAN_BITMAP_ADDR;
export function encodeV1ChannelBitmap(set: EncSet, present: number | boolean[]): void {
  const has = (k: number) => typeof present === 'number' ? k < present : !!present[k];
  for (let byte = 0; byte < BITMAP_BYTES; byte++) {
    let v = 0xff; for (let bit = 0; bit < 8; bit++) if (has(byte * 8 + bit)) v &= ~(1 << bit);
    set(BITMAP_ADDR + byte, v);
  }
}
/** Scan Add bitmap: bit k = 0 when slot k holds a channel with Scan Add on. Only bits that differ are written. */
export function encodeV1ScanBitmap(get: (addr: number) => number, set: EncSet, inScan: boolean[]): void {
  for (let k = 0; k < inScan.length && k < BITMAP_BYTES * 8; k++) {
    const a = SCAN_BITMAP_ADDR + (k >> 3), m = 1 << (k & 7);
    const cur = get(a), want = inScan[k] ? (cur & ~m) : (cur | m);
    if (want !== cur) set(a, want);
  }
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
  const CHUNK = 0x1000; // 4096 bytes = 4 blocks
  const relayout = edited.length !== baseline.channels.length || edited.some((c, i) => c.empty || (c.src !== undefined && c.src !== i)) || baseline.channels.some((c, i) => c.slotIndex !== undefined && c.slotIndex !== i);
  // Room for every slot the new list needs (+ the freed tail), rounded to whole 4-block chunks.
  const need = SLOT_OFFSET + Math.max(edited.length, baseline.channels.length) * SLOT_STRIDE + SLOT_STRIDE;
  let padded = baseline.region;
  if (padded.length < need) padded = Buffer.concat([padded, Buffer.alloc(need - padded.length, 0xff)]);
  if (padded.length % CHUNK) padded = Buffer.concat([padded, Buffer.alloc(CHUNK - (padded.length % CHUNK), 0xff)]);
  const next = relayout ? layoutV1Channels(padded, baseline, edited) : Buffer.from(padded);
  for (let i = 0; i < edited.length && !relayout; i++) {
    const off = baseline.slotOffsets[i];
    encodeV1Slot(next.subarray(off, off + SLOT_STRIDE), edited[i]).copy(next, off);
    // RX Group Lists live in the 0x80 bytes before the slot (untouched by encodeV1Slot); overlay only
    // when the channel carries an explicit list (undefined = leave the radio's bytes as-is).
    if (edited[i].rxGroup !== undefined) encodeV1RxGroup(next, off, edited[i].rxGroup!);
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
