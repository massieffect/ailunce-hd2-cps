// MOTOTRBO (Matrix / first-gen PCR family, e.g. XPR 6550) codeplug integrity: the dynamic-size field.
//
// WHY THIS EXISTS
// The OEM CPS flags a codeplug "corrupt" (a generic unpack failure, CORRUPTCPFILE — NOT a CRC) when a
// derived consistency field goes stale. For the Matrix family that field is produced by the OEM's
// PBAData_Fixup_AfterCompile step: it finds the PartitionID==128 (0x80) codeplug partition and, for the
// RAD_CFG header DataBlock (BlockType 10 / ISH type 0x000a), writes a 4-byte big-endian dynamic size
// = GetDynamicSize(pba) / 8 at PacketValue[284..287]. Massi reads/writes items as raw bytes, so on a
// structural edit (add/delete channel) it never recomputes this field — it goes stale and the OEM's
// unpack fails. Everything else Massi writes is byte-identical to the OEM, so this one field is the
// whole "not 1:1" gap for structural edits.
//
// WHAT THIS DOES
// Reproduces the OEM's GetDynamicSize over the live item set (reverse-engineered from the decrypted
// Matrix App-partition CPLayout + AsscTypeList tables) and rewrites item 0x000a's data[284..287] so an
// OEM-written-then-Massi-edited codeplug stays valid. The dynamic-block table below is derived codeplug
// STRUCTURE (block types + sizes/capacities) — no Motorola keys, no decrypted payloads, nothing secret.
//
// VALIDATION / the one open question
// Reproducing GetDynamicSize hits the owner's real R01.12 42-channel codeplug at EXACTLY 9818 bytes —
// the value that radio actually stored — which both validates the formula and pins the correct value for
// the current 43-channel codeplug at 9948. The one residual ambiguity is whether the privacy (0x73) and
// password (0x7c) blocks are counted toward this field: counting them gives 9870/10000 (literal reading
// of the decompiled loop), excluding them gives 9818/9948 (matches his radio exactly). We default to the
// variant that matches his real data (exclude), but this module also CALIBRATES: given a known-good
// reference codeplug it detects which variant that radio used and recomputes with THAT rule, so once a
// valid OEM-written plug is read the guess is replaced by the radio's own ground truth. Final sign-off is
// one OEM-CPS re-read of a Massi-written codeplug (see PARITY_GAPS.md) — do not call this "1:1" until then.

import type { IshItem } from '../main/mototrbo.js';

/** ISH type of the RAD_CFG header block that carries the dynamic-size field. */
export const RAD_CFG_TYPE = 0x000a; // 10
/** Byte offset of the 4-byte big-endian dynamic size (in bytes) within the 0x000a item's data. */
export const DYNSIZE_OFFSET = 284;
/** ISH types handled by the OEM's privacy/password base path (the calibration ambiguity). */
const PRIVACY_TYPE = 115; // 0x73
const PASSWORD_TYPE = 124; // 0x7c

// Dynamic-block size list (dbsl), derived from the decrypted Matrix App-partition CPLayout:
//   per CPLListBlock: if MinBlockNum!=MaxBlockNum push [headerType,[headerDataAreaSize,0]];
//                     always push [listLetType,[listEntrySize+8, floor(ListCapacity/ListletCapacity)]].
//   per CPLCompositeBlock with MinBlockNum!=MaxBlockNum: push [type,[Size,0]].
// Each entry: [ishType, [sizeValue, capacityValue]].
const DBSL: ReadonlyArray<readonly [number, readonly [number, number]]> = [
  [4027, [294, 50]], [4022, [40, 0]], [4021, [32, 0]], [4020, [14, 16]], [4001, [32, 0]],
  [4000, [14, 16]], [4030, [54, 1000]], [4031, [54, 500]], [4081, [56, 0]], [4080, [14, 15]],
  [4092, [36, 0]], [4093, [14, 16]], [4091, [132, 0]], [4091, [180, 0]], [4044, [52, 0]],
  [115, [36, 0]], [4011, [40, 0]], [4010, [56, 0]], [4009, [14, 15]], [149, [76, 0]],
  [4007, [32, 0]], [4006, [14, 8]], [4005, [36, 0]], [4004, [14, 24]], [3999, [40, 0]],
  [4002, [50, 1000]], [3997, [54, 500]], [3998, [48, 0]], [124, [12, 0]], [3976, [56, 0]],
  [3977, [54, 1000]], [3967, [4, 0]], [3966, [8, 0]], [3966, [8, 0]], [3969, [36, 0]],
  [3968, [54, 15]], [3964, [40, 0]], [3965, [12, 0]],
];

// AsscTypeList: a header type is paired with the list-let type whose (size*capacity) it reports.
const ASSC: ReadonlyArray<{ type: number; asscType: number }> = [
  { type: 4021, asscType: 4020 }, { type: 4001, asscType: 4000 }, { type: 4081, asscType: 4080 },
  { type: 4010, asscType: 4009 }, { type: 4007, asscType: 4006 }, { type: 4005, asscType: 4004 },
  { type: 3969, asscType: 3968 },
];

/** list3 = type→value; list2 = set of "header" types (value is asscBlock size*capacity). */
function buildLists(): { value: Map<number, number>; headers: Set<number> } {
  const consumed = new Set<number>();
  const value = new Map<number, number>();
  const headers = new Set<number>();
  for (const [t, sv] of DBSL) {
    if (value.has(t) || consumed.has(t)) continue;
    const assc = ASSC.find((a) => a.type === t);
    if (assc) {
      const kv = DBSL.find((k) => k[0] === assc.asscType);
      if (kv) {
        value.set(t, kv[1][0] * kv[1][1]);
        consumed.add(assc.asscType);
        headers.add(t);
        continue;
      }
    }
    value.set(t, sv[0]);
  }
  return { value, headers };
}

const LISTS = buildLists();

/** Per-type structural fingerprint: how many items of each type and their total byte length. */
export type Fingerprint = Map<number, { count: number; totalLen: number }>;

export function fingerprint(items: IshItem[], part = 0x80): Fingerprint {
  const fp: Fingerprint = new Map();
  for (const it of items) {
    if (it.part !== part) continue;
    const e = fp.get(it.type) ?? { count: 0, totalLen: 0 };
    e.count++;
    e.totalLen += it.data.length;
    fp.set(it.type, e);
  }
  return fp;
}

/**
 * The OEM GetDynamicSize, in BITS. `countPrivacyPassword` toggles the one calibration ambiguity
 * (whether the 0x73/0x7c blocks contribute). Works from the structural fingerprint alone — per-item
 * lengths don't matter beyond their sum, because each present item contributes (len*8 + 16) and, for a
 * header type, an extra constant value*8.
 */
export function computeDynamicSizeBits(fp: Fingerprint, countPrivacyPassword = false): number {
  let bits = 0;
  // Base path: add 36/12 bytes for privacy/password only if that type is NOT in the dynamic list.
  // (Both ARE in DBSL here, so this adds nothing — kept faithful to the OEM for other layouts.)
  for (const [t, base] of [[PRIVACY_TYPE, 36], [PASSWORD_TYPE, 12]] as const) {
    if (!LISTS.value.has(t)) bits += base * 8;
  }
  for (const [type, { count, totalLen }] of fp) {
    if (!countPrivacyPassword && (type === PRIVACY_TYPE || type === PASSWORD_TYPE)) continue;
    const v = LISTS.value.get(type);
    if (v === undefined) continue; // not a dynamic block → doesn't contribute
    bits += totalLen * 8 + count * 16;
    if (LISTS.headers.has(type)) bits += count * v * 8;
  }
  return bits;
}

/** Dynamic size in BYTES (the value stored at data[284..287]). */
export function computeDynamicSizeBytes(fp: Fingerprint, countPrivacyPassword = false): number {
  return Math.floor(computeDynamicSizeBits(fp, countPrivacyPassword) / 8);
}

/**
 * Detect which privacy/password variant a KNOWN codeplug used, by matching its stored [284] against both
 * computations for its own channel/structure. Returns the rule, or null when neither matches (e.g. the
 * codeplug is already stale/corrupt — then we don't trust it to calibrate).
 */
export function detectVariant(items: IshItem[]): boolean | null {
  const hdr = items.find((i) => i.part === 0x80 && i.type === RAD_CFG_TYPE);
  if (!hdr || hdr.data.length < DYNSIZE_OFFSET + 4) return null;
  const stored = hdr.data.readUInt32BE(DYNSIZE_OFFSET);
  const fp = fingerprint(items);
  if (computeDynamicSizeBytes(fp, false) === stored) return false; // exclude privacy/password
  if (computeDynamicSizeBytes(fp, true) === stored) return true; // include them
  return null;
}

export interface DynSizeResult {
  changed: boolean;
  oldVal: number;
  newVal: number;
  /** false = privacy/password excluded (default, validated to 9818 on his 42ch plug); true = included. */
  countPrivacyPassword: boolean;
  /** true when the rule was learned from a valid reference codeplug rather than defaulted. */
  calibrated: boolean;
}

/**
 * Recompute and patch the 0x000a dynamic-size field over `items`, IN PLACE (the 0x000a item's data
 * buffer is rewritten). `reference`, when a valid codeplug, calibrates the privacy/password rule; absent
 * or stale, we use the owner-data-validated default (exclude). No-op (changed=false) when already correct.
 */
export function applyDynamicSize(items: IshItem[], reference?: IshItem[]): DynSizeResult | null {
  const idx = items.findIndex((i) => i.part === 0x80 && i.type === RAD_CFG_TYPE);
  if (idx < 0) return null;
  const hdr = items[idx];
  if (hdr.data.length < DYNSIZE_OFFSET + 4) return null;
  const detected = reference ? detectVariant(reference) : detectVariant(items);
  const countPP = detected ?? false;
  const fp = fingerprint(items);
  const newVal = computeDynamicSizeBytes(fp, countPP);
  const oldVal = Buffer.from(hdr.data).readUInt32BE(DYNSIZE_OFFSET);
  // Patch into a CLONE and swap the item in the array — never mutate hdr.data in place. The header
  // object is routinely shared with the cached read (rebuildChannelList passes untouched items through
  // by reference), so an in-place write would (a) also change the diff baseline — making the corrected
  // size invisible so it never gets written — and (b) poison the cache for the next write. Replacing the
  // object leaves the original read intact and lets the diff see the change. (Proven via the add sim.)
  if (oldVal !== newVal) {
    const data = Buffer.from(hdr.data);
    data.writeUInt32BE(newVal, DYNSIZE_OFFSET);
    items[idx] = { ...hdr, data };
  }
  return { changed: oldVal !== newVal, oldVal, newVal, countPrivacyPassword: countPP, calibrated: detected !== null };
}
