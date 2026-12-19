// MOTOTRBO Enhanced Privacy key loading — pure planning helpers (no I/O; unit-tested in verify.ts).
//
// HW-PROVEN 2026-12-19 (XPR 6550 Spare-04 ↔ Massimo, encrypted radio-to-radio = clear audio):
//  - The 40-bit key value DOES live in the codeplug: ENHPRI_CMP_TYPE (ISH 0x0FAB), ENHPRI_PKEY = Bch @1, 5 bytes
//    (Motorola CPLayout; the OEM's SpecialLogic copies each key into this field right before compile).
//  - The radio only INSTALLS a key when the 0x0FAB item is CREATED. An in-place OVERWRITE is stored and even
//    reads back correctly in that session, but does NOT take effect on-air (the Spare-02 clone failed this way).
//  - Working method: session 1 DELETE the slots (no reset), session 2 CREATE them fresh with the key bytes (commit).
//  - The radio hides key values on read (0xFF… on this firmware, 0x00… on others). So rewriting a slot needs the
//    real value from the user — like the Motorola CPS, which re-injects keys from its own key store on every write.
//    A slot rewrite with a hidden (unknown) value would install a junk key, so it is refused, never guessed.
import { MOTOTRBO_ENHPRI_TYPE, type MototrboItem } from './mototrbo.js';

type Item = MototrboItem;
const KEY_OFF = 1, KEY_LEN = 5;

export const isKeySlot = (it: Item) => it.part === 0x80 && it.type === MOTOTRBO_ENHPRI_TYPE;
/** True when the slot's key bytes are what the radio returns for a hidden key (all 0xFF or all 0x00). */
export function keyHidden(d: Uint8Array): boolean {
  const k = d.subarray(KEY_OFF, KEY_OFF + KEY_LEN);
  return k.every((b) => b === 0xff) || k.every((b) => b === 0x00);
}
export function normKeyHex(s: string): string | null {
  const h = String(s ?? '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
  return h.length === 10 ? h : null;
}
/** Copy of `it` with the 10-hex-digit key written into bytes 1..5 (Bch of hex digits = raw nibbles). */
export function withKey(it: Item, hex: string): Item {
  const d = Buffer.from(it.data);
  for (let i = 0; i < KEY_LEN; i++) d[KEY_OFF + i] = parseInt(hex.substr(i * 2, 2), 16);
  return { part: it.part, type: it.type, id: it.id, data: d };
}

export interface KeyWritePlan {
  /** Slots to delete in session 1 then create in session 2 (data = desired bytes, key filled in). */
  recreate: Item[];
  creates: Item[]; overwrites: Item[]; deletes: Item[];
  /** Key IDs whose slot must be rewritten but whose value is unknown (hidden by the radio, not saved). */
  missing: number[];
}

/**
 * Turn an ordinary create/overwrite/delete diff into one the radio will honour for key slots:
 *  - every 0x0FAB OVERWRITE becomes a RECREATE (delete → create);
 *  - a hidden key value in a slot being written is filled from `saved` (keyId → hex), else reported `missing`;
 *  - a 0x0FAB CREATE with a hidden value is filled from `saved` when known.
 * Non-key items pass through untouched.
 */
export function planKeyWrites(creates: Item[], overwrites: Item[], deletes: Item[], saved: Map<number, string>): KeyWritePlan {
  const missing: number[] = [];
  const fill = (it: Item): Item => {
    if (!keyHidden(it.data)) return it;
    const hex = saved.get(it.data[0]);
    if (hex) return withKey(it, hex);
    missing.push(it.data[0]);
    return it;
  };
  const recreate = overwrites.filter(isKeySlot).map(fill);
  const outCreates = creates.map((it) => {
    if (!isKeySlot(it) || !keyHidden(it.data)) return it;
    const hex = saved.get(it.data[0]);
    return hex ? withKey(it, hex) : it;   // a brand-new empty slot is allowed (the OEM allows it too)
  });
  return { recreate, creates: outCreates, overwrites: overwrites.filter((it) => !isKeySlot(it)), deletes, missing: [...new Set(missing)].sort((a, b) => a - b) };
}

/** Fill every hidden key slot in an item set from `saved`; returns how many slots got a real key. */
export function fillKeySlots(items: Item[], saved: Map<number, string>): { items: Item[]; filled: number; total: number } {
  let filled = 0, total = 0;
  const out = items.map((it) => {
    if (!isKeySlot(it)) return it;
    total++;
    if (!keyHidden(it.data)) { filled++; return it; }
    const hex = saved.get(it.data[0]);
    if (!hex) return it;
    filled++;
    return withKey(it, hex);
  });
  return { items: out, filled, total };
}
