// MOTOTRBO (first-generation) codeplug codec — XPR 6550 and family (Phoenix product family).
//
// Pure parse/encode, no I/O (mirrors anytone.ts / rt97.ts). The device driver
// (src/main/mototrbo.ts) reads the radio's ISH item store and hands the raw items here.
//
// ── What is byte-validated vs a real radio read (his XPR 6550, 42/42 channels) ──
//   • Channel record  = ISH item  part 0x80, type 0x0FFB, 132 bytes.
//   • Channel order   = ISH item  type 0x0FFD (12 B each): id → 0x0FFB refid pointer table.
//   • RX frequency    @ 0x24, 4-byte BIG-ENDIAN, units of 5 Hz  (raw * 5 = Hz).
//   • TX frequency    @ 0x28, 4-byte BIG-ENDIAN, units of 5 Hz  (exact on all 42 channels).
//
// ── Not yet byte-mapped (tracked in PARITY_GAPS.md — NEEDS a differential capture) ──
//   • Channel name / alias  (stored in a separate block, absent from a part-0x80-only read).
//   • Mode (analog/digital), bandwidth, color code, timeslot, contact/TG, CTCSS/DCS, power.
//   • Zone names + zone→channel membership (ISH types 0x0F8C / 0x0FB1 / 0x0FFC).
//
// Round-trip contract: parse keeps each record's full 132 raw bytes; encode re-emits the
// raw and overwrites ONLY the fields the user edited, so an unedited record round-trips
// byte-identical (same discipline as every other radio in this repo). Never guess a field
// we have not proven — an unmapped byte is preserved verbatim, not invented.
//
// ── Authoritative field map (from the decrypted vendor CPLayout, 2026-12-14) ──
// The byte layout is NOT guesswork: `PCR.Metadata.dll` ships the compiled codeplug layout
// `CompileData.CPLayout.Phoenix.App_Partition` (AES-decrypted with the Common.Metadata key).
// The channel's variable block is `CNV_PER_CHAN_OPTN_LIST_TYPE` (vendor wire type 3870,
// listEntrySize 30), embedded in the 0x0FFB record at base 0x1A — base PROVEN by the freq
// fields: block RXFREQ@10 → 0x1A+10 = 0x24, block TXFREQ@14 → 0x28 (both decode exact on all
// 42 of his channels). So RX@0x24 / TX@0x28 is doubly confirmed (empirical + vendor spec).
// The rest of this block maps to (ISH offset = 0x1A + block ByteOffset):
//   0x1C CP_CHNLBWDTH(byte)  0x1D CP_TXDEV(hi4)  0x2C CPCOLELL_DIRTXFREQ(u32)
//   0x30 CP_XSQCHTY(b7-6)/CP_TXSQCHTY(b5-4)/USELPL(b1)  0x31 CP_RXTPLFREQINDEX(b6..0)
//   0x32 CP_TXTPLFREQINDEX  0x34 CP_RXDPLINV(b7)+CP_RXDPLCDINDEX(b6..0)  0x35 TX DPL
//   0x37 CP_USELD(b7)/CP_TALKAROUNDEN(b6)/CP_PLDEV(b3-0)
// ⚠️ ONLY RX/TX are exposed below. The other offsets are recorded (CHANNEL_FIELD_OFFSETS) but
// NOT yet parsed/edited: his read is all-homogeneous GMRS (25 kHz, carrier squelch, no tone),
// so their VALUES can't be validated from it, and the ChoicesMap enum tables (e.g. which
// CP_CHNLBWDTH byte = 12.5/20/25 kHz) live in compiled CPS logic, not the decrypted metadata.
// Finishing 1:1 = resolve the enum tables + value-validate each field against a VARIED read
// (his full 209-channel codeplug, analog+digital). See PARITY_GAPS.md. Do NOT expose a field
// here until its value is validated — a mapped offset is necessary, not sufficient.

export const MOTOTRBO_CHANNEL_TYPE = 0x0ffb;
export const MOTOTRBO_CHANNEL_LEN = 132;
export const MOTOTRBO_CHANNEL_PTR_TYPE = 0x0ffd;

const RX_OFF = 0x24;
const TX_OFF = 0x28;
const FREQ_HZ_PER_UNIT = 5;

/**
 * Authoritative channel-field offsets inside the 0x0FFB record, lifted from the decrypted
 * vendor CPLayout (CNV_PER_CHAN_OPTN_LIST_TYPE @ base 0x1A). Recorded for the 1:1 build;
 * only RX/TX (value-proven) are parsed today. `bit` = [high bit, width]; absent = whole byte.
 * Do NOT wire a field to UI until its value is validated against a varied read (PARITY_GAPS.md).
 */
export const CHANNEL_FIELD_OFFSETS = {
  rxFreq:       { off: 0x24, size: 4, kind: 'u32', units: 'hz/5' },   // CP_RXFREQ   (PROVEN)
  txFreq:       { off: 0x28, size: 4, kind: 'u32', units: 'hz/5' },   // CP_TXFREQ   (PROVEN)
  dirTxFreq:    { off: 0x2c, size: 4, kind: 'u32', units: 'hz/5' },   // CPCOLELL_DIRTXFREQ (unvalidated)
  bandwidth:    { off: 0x1c, size: 1, kind: 'enum', enumRef: 'CP_CHNLBWDTH_Lov' },
  txDeviation:  { off: 0x1d, bit: [7, 4], kind: 'enum', enumRef: 'CP_TXDEV_Lov' },
  rxSquelchTy:  { off: 0x30, bit: [7, 2], kind: 'enum', enumRef: 'CP_XSQCHTY_Lov' },
  txSquelchTy:  { off: 0x30, bit: [5, 2], kind: 'enum', enumRef: 'CP_TXSQCHTY_Lov' },
  rxTplIndex:   { off: 0x31, bit: [6, 7], kind: 'enum', enumRef: 'CP_RXTPLFREQINDEX_Lov' },  // CTCSS RX
  txTplIndex:   { off: 0x32, bit: [6, 7], kind: 'enum', enumRef: 'CP_TXTPLFREQINDEX_Lov' },  // CTCSS TX
  rxDplInvert:  { off: 0x34, bit: [7, 1], kind: 'bool' },
  rxDplIndex:   { off: 0x34, bit: [6, 7], kind: 'enum', enumRef: 'CP_RXDPLCDINDEX_Lov' },     // DPL RX
  txDplInvert:  { off: 0x35, bit: [7, 1], kind: 'bool' },
  txDplIndex:   { off: 0x35, bit: [6, 7], kind: 'enum', enumRef: 'CP_TXDPLCDINDEX_Lov' },     // DPL TX
  useLd:        { off: 0x37, bit: [7, 1], kind: 'bool' },
  talkaround:   { off: 0x37, bit: [6, 1], kind: 'bool' },   // CP_TALKAROUNDEN
  plDeviation:  { off: 0x37, bit: [3, 4], kind: 'enum', enumRef: 'CP_PLDEV' },
} as const;

/** Minimal structural shape of an ISH item (matches src/main/mototrbo.ts IshItem). */
export interface MototrboItem {
  part: number;
  type: number;
  id: number;
  data: Uint8Array;
}

export interface MototrboChannel {
  /** 1-based channel number for display (the radio has channels 1..16 per zone; there is no channel 0). */
  number: number;
  /** ISH item id of the backing 0x0FFB record (internal, 0-based). */
  itemId: number;
  rxMHz: number;
  txMHz: number;
  /** True when the stored RX/TX raw value is not on the 2.5 kHz grid (a real programmed quirk; preserved as-is). */
  rxOffGrid: boolean;
  txOffGrid: boolean;
  /** Full 132-byte record, preserved verbatim for byte-identical round-trip. */
  raw: Uint8Array;
}

function readBE32(b: Uint8Array, o: number): number {
  return (b[o] * 0x1000000 + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]) >>> 0;
}
function writeBE32(b: Uint8Array, o: number, v: number): void {
  b[o] = (v >>> 24) & 0xff;
  b[o + 1] = (v >>> 16) & 0xff;
  b[o + 2] = (v >>> 8) & 0xff;
  b[o + 3] = v & 0xff;
}

/** Radio units (5 Hz) → MHz. */
export function unitsToMHz(units: number): number {
  return (units * FREQ_HZ_PER_UNIT) / 1e6;
}
/** MHz → radio units (5 Hz), rounded to the nearest unit. */
export function mhzToUnits(mhz: number): number {
  return Math.round((mhz * 1e6) / FREQ_HZ_PER_UNIT);
}
function offGrid(units: number): boolean {
  // 2.5 kHz grid = 500 units.
  return ((units * FREQ_HZ_PER_UNIT) % 2500) !== 0;
}

/** Parse one 132-byte 0x0FFB channel record. `number` is the 1-based display index. */
export function parseChannelRecord(raw: Uint8Array, number: number, itemId: number): MototrboChannel {
  if (raw.length !== MOTOTRBO_CHANNEL_LEN) {
    throw new Error(`MOTOTRBO channel record must be ${MOTOTRBO_CHANNEL_LEN} bytes, got ${raw.length}`);
  }
  const rxU = readBE32(raw, RX_OFF);
  const txU = readBE32(raw, TX_OFF);
  return {
    number,
    itemId,
    rxMHz: unitsToMHz(rxU),
    txMHz: unitsToMHz(txU),
    rxOffGrid: offGrid(rxU),
    txOffGrid: offGrid(txU),
    raw: Uint8Array.from(raw),
  };
}

/**
 * Re-encode a channel record: start from the preserved raw bytes and overwrite only RX/TX.
 * An unedited channel (rxMHz/txMHz unchanged) therefore round-trips byte-identical.
 */
export function encodeChannelRecord(ch: MototrboChannel): Uint8Array {
  const out = Uint8Array.from(ch.raw);
  writeBE32(out, RX_OFF, mhzToUnits(ch.rxMHz));
  writeBE32(out, TX_OFF, mhzToUnits(ch.txMHz));
  return out;
}

/**
 * Build the ordered channel list from a radio read.
 * Order follows the 0x0FFD pointer table when present (id → 0x0FFB refid, with the refid
 * stored big-endian at byte offset 6); otherwise falls back to ascending item id.
 * Display numbers are 1-based (no channel 0).
 */
export function channelsFromItems(items: MototrboItem[]): MototrboChannel[] {
  const records = new Map<number, MototrboItem>();
  for (const it of items) {
    if (it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_TYPE && it.data.length === MOTOTRBO_CHANNEL_LEN) {
      records.set(it.id, it);
    }
  }

  // Pointer/order table: each 0x0FFD item references a 0x0FFB record id (BE @ offset 6).
  const order: number[] = [];
  const ptrs = items
    .filter((it) => it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_PTR_TYPE && it.data.length >= 8)
    .sort((a, b) => a.id - b.id);
  for (const p of ptrs) {
    const refType = (p.data[4] << 8) | p.data[5];
    const refId = (p.data[6] << 8) | p.data[7];
    if (refType === MOTOTRBO_CHANNEL_TYPE && records.has(refId) && !order.includes(refId)) {
      order.push(refId);
    }
  }
  // Any records not referenced by a pointer: append in id order so none are lost.
  for (const id of [...records.keys()].sort((a, b) => a - b)) {
    if (!order.includes(id)) order.push(id);
  }

  return order.map((id, i) => parseChannelRecord(records.get(id)!.data, i + 1, id));
}

/**
 * Merge edited channels back into the ISH item list, returning a NEW item list.
 * Only the 0x0FFB records are touched (by item id); every other item is passed through
 * unchanged, so writing an unedited codeplug is a no-op at the byte level.
 */
export function applyChannels(items: MototrboItem[], channels: MototrboChannel[]): MototrboItem[] {
  const edited = new Map<number, Uint8Array>();
  for (const ch of channels) edited.set(ch.itemId, encodeChannelRecord(ch));
  return items.map((it) => {
    if (it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_TYPE && edited.has(it.id)) {
      return { ...it, data: edited.get(it.id)! };
    }
    return it;
  });
}
