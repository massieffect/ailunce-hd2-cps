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

export const MOTOTRBO_CHANNEL_TYPE = 0x0ffb;
export const MOTOTRBO_CHANNEL_LEN = 132;
export const MOTOTRBO_CHANNEL_PTR_TYPE = 0x0ffd;

const RX_OFF = 0x24;
const TX_OFF = 0x28;
const FREQ_HZ_PER_UNIT = 5;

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
