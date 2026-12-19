// MOTOTRBO (XPR 6550) radio-to-radio CLONE — pure, no I/O, so it is unit-tested in verify.ts.
//
// Copies the SOURCE codeplug (App_Partition 0x80 items from a live read) onto a TARGET radio, giving the
// target its OWN Radio Name + Radio ID. HW-proven 2026-12-19 on 5 spare XPR 6550s (IDs 100-104): channels,
// zones, contacts, RX groups and identity all came up correct on-air.
//
// What it deliberately does NOT copy:
//  - Partitions 0x81/0x82 (serial, bootloader, per-radio frequency/power CALIBRATION). Only 0x80 is touched.
//  - The target's CPS password (RC_CPPASSWORD @0x6C) — kept from the target.
//  - Enhanced Privacy key VALUES from the source read: the radio hides them (reads 0xFF). When Massi has the
//    keys saved (privacy key store), main.ts passes useSourceKeySlots, fills the values in and writes the slots
//    DELETE→CREATE (mototrbo_privacy.ts — the only way the radio installs a key, HW-proven). Without saved keys,
//    a target that already has the same slot set keeps its own slots byte-for-byte (never disturbs loaded keys);
//    otherwise the source's slots are copied so the channels' Privacy Alias references resolve.
import { applyDynamicSize } from './mototrbo_integrity.js';
import { channelsFromItems, zonesFromItems, MOTOTRBO_RADIO_CFG_TYPE, MOTOTRBO_ENHPRI_TYPE, type MototrboItem } from './mototrbo.js';

const NAME_OFF = 0x82, NAME_LEN = 32;   // RC_RADIOALIAS, UTF-16BE
const ID_OFF = 0xa2, ID_LEN = 4;        // RC_SUBSCRIBERID, packed BCD
const PWD_OFF = 0x6c, PWD_LEN = 16;     // RC_CPPASSWORD
export const CLONE_MAX_NAME = 16;
export const CLONE_MAX_ID = 16776415;   // CPLayout RC_RADIOID max

type Item = MototrboItem;
// Buffer copy: the integrity recompute (and the radio driver) expect Node Buffers, as a live read produces.
const clone = (it: Item): Item => ({ part: it.part, type: it.type, id: it.id, data: Buffer.from(it.data) });
const cfgOf = (items: Item[]) => items.find((x) => x.part === 0x80 && x.type === MOTOTRBO_RADIO_CFG_TYPE);
const eq = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

export function encodeRadioName(name: string): Uint8Array {
  const b = new Uint8Array(NAME_LEN);
  for (let i = 0; i < name.length && i * 2 < NAME_LEN; i++) { const c = name.charCodeAt(i); b[i * 2] = (c >> 8) & 0xff; b[i * 2 + 1] = c & 0xff; }
  return b;
}
export function encodeRadioIdBcd(id: number): Uint8Array {
  const s = String(Math.floor(id)).padStart(8, '0');
  const b = new Uint8Array(ID_LEN);
  for (let i = 0; i < ID_LEN; i++) b[i] = (parseInt(s[i * 2], 10) << 4) | parseInt(s[i * 2 + 1], 10);
  return b;
}
export function decodeRadioIdBcd(d: Uint8Array, off = ID_OFF): number {
  let n = 0; for (let i = 0; i < ID_LEN; i++) n = n * 100 + ((d[off + i] >> 4) & 0xf) * 10 + (d[off + i] & 0xf);
  return n;
}
function decodeName(d: Uint8Array): string {
  let s = ''; for (let i = 0; i < NAME_LEN; i += 2) { const c = (d[NAME_OFF + i] << 8) | d[NAME_OFF + i + 1]; if (!c) break; s += String.fromCharCode(c); }
  return s;
}
export function identityOf(items: Item[]): { name: string; id: number } | null {
  const c = cfgOf(items); return c && c.data.length >= ID_OFF + ID_LEN ? { name: decodeName(c.data), id: decodeRadioIdBcd(c.data) } : null;
}

/** Validate the user's requested identity. Returns an error string, or null when fine. */
export function validateCloneIdentity(name: string, id: number, source: Item[]): string | null {
  if (!name.trim()) return 'Enter a Radio Name for the target radio.';
  if (name.length > CLONE_MAX_NAME) return `Radio Name is at most ${CLONE_MAX_NAME} characters.`;
  if (!Number.isInteger(id) || id < 1 || id > CLONE_MAX_ID) return `Radio ID must be a whole number from 1 to ${CLONE_MAX_ID}.`;
  const src = identityOf(source);
  if (src && src.id === id) return `Radio ID ${id} is the source radio's ID. Two radios with the same ID break private calls and text messages — pick a different ID.`;
  return null;
}

export interface CloneDiff { creates: Item[]; overwrites: Item[]; deletes: Item[]; }
export interface CloneBuild extends CloneDiff {
  result: Item[];
  problems: string[];
  keptTargetKeySlots: boolean;
  before: { name: string; id: number } | null;
  after: { name: string; id: number } | null;
}

/** Diff a desired part-0x80 item set against what the target holds now. */
export function diffItems(desired: Item[], current: Item[]): CloneDiff {
  const orig = new Map<string, Uint8Array>();
  for (const it of current) if (it.part === 0x80) orig.set(`${it.type}:${it.id}`, it.data);
  const keys = new Set<string>(); const creates: Item[] = [], overwrites: Item[] = [], deletes: Item[] = [];
  for (const it of desired) {
    if (it.part !== 0x80) continue;
    const k = `${it.type}:${it.id}`; keys.add(k); const o = orig.get(k);
    if (!o) creates.push(it); else if (!eq(it.data, o)) overwrites.push(it);
  }
  for (const it of current) if (it.part === 0x80 && !keys.has(`${it.type}:${it.id}`)) deletes.push(it);
  return { creates, overwrites, deletes };
}

/**
 * Build the item set to write onto `target`: the source codeplug verbatim, with the target's new name/ID,
 * the target's CPS password, the target's own key slots when compatible, and the 0x000A dynamic size
 * recomputed. `problems` non-empty → do NOT write.
 */
export function buildClone(source: Item[], target: Item[], name: string, id: number, opts: { useSourceKeySlots?: boolean } = {}): CloneBuild {
  const problems: string[] = [];
  const before = identityOf(target);
  const src = source.filter((it) => it.part === 0x80).map(clone);
  const result = src.map(clone);
  const sCfg = cfgOf(result), tCfg = cfgOf(target);
  const empty = { creates: [], overwrites: [], deletes: [] };
  if (!sCfg || !tCfg) return { result, problems: ['radio configuration block missing from the source or target read'], keptTargetKeySlots: false, before, after: before, ...empty };
  if (sCfg.data.length !== tCfg.data.length) {
    return { result, problems: [`target radio's configuration block is ${tCfg.data.length} bytes, source is ${sCfg.data.length} — different model or firmware; cloning refused`], keptTargetKeySlots: false, before, after: before, ...empty };
  }
  const err = validateCloneIdentity(name, id, source);
  if (err) problems.push(err);
  const srcId = identityOf(source);
  if (srcId && before && srcId.name === before.name && srcId.id === before.id) {
    problems.push(`the connected radio is "${before.name}" (ID ${before.id}) — that is the source radio. Swap to the radio you want to program.`);
  }

  sCfg.data.set(encodeRadioName(name), NAME_OFF);
  sCfg.data.set(encodeRadioIdBcd(id), ID_OFF);
  sCfg.data.set(tCfg.data.subarray(PWD_OFF, PWD_OFF + PWD_LEN), PWD_OFF);

  // Key slots: keep the target's own 0x0FAB items when the slot IDs match the source's exactly.
  const isKey = (it: Item) => it.part === 0x80 && it.type === MOTOTRBO_ENHPRI_TYPE;
  const sKeyIds = result.filter(isKey).map((it) => it.id).sort((a, b) => a - b).join(',');
  const tKeys = target.filter(isKey);
  const tKeyIds = tKeys.map((it) => it.id).sort((a, b) => a - b).join(',');
  // useSourceKeySlots: the caller will load real key values into the source's slots (from the saved key store)
  // and write them delete→create, so the target's own slots are replaced rather than kept.
  const keptTargetKeySlots = !opts.useSourceKeySlots && tKeys.length > 0 && sKeyIds === tKeyIds;
  let out = result;
  if (keptTargetKeySlots) out = [...result.filter((it) => !isKey(it)), ...tKeys.map(clone)];

  applyDynamicSize(out as any, src as any);

  // Sanity: same channel + zone counts as the source, identity landed as requested.
  const after = identityOf(out);
  if (channelsFromItems(out).length !== channelsFromItems(src).length) problems.push('channel count changed during clone build');
  if (zonesFromItems(out).length !== zonesFromItems(src).length) problems.push('zone count changed during clone build');
  if (!after || after.name !== name || after.id !== id) problems.push('target identity did not encode as requested');

  return { result: out, problems, keptTargetKeySlots, before, after, ...diffItems(out, target) };
}
