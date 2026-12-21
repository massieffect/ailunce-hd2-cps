// Anytone D878UV2 "Digital Contact List" (DMR-ID user database) — format proven 2026-12-21 against the OEM CPS's own writes
// (OEM Tool ▸ Import of a CSV, then Program ▸ Write with "Digital Contact List" ticked, captured on a fake radio; a 3-entry and a
// 17,000-entry database, both reproduced block-for-block — see PARITY_GAPS).
//
//  index   0x04000000, banks of 16,000 × 8 B at a 0x40000 stride: [u32 LE key = BCD(id) << 1 | group][u32 LE virtual entry offset],
//          sorted by key; the last 16-byte block is padded with 0xFF.
//  limits  0x04840000 (16 B): [u32 LE count][u32 LE physical end-of-DB address][8 × 0x00].
//  entries 0x05500000, banks of 100,000 B at a 0x40000 stride, VIRTUAL offsets (an entry may straddle two banks), in list order:
//          [call type 0 Private / 1 Group / 2 All][4-byte BCD id][alert: low nibble 0 None / 1 Ring / 2 Online Alert, bit4 = friend]
//          then NUL-terminated name, city, callsign, state, country, remarks. Every full bank is written whole; the last bank is
//          zero-filled to (start of the last entry + 0x63) rounded up to 16.
//
// Radioddity GD-AT10G (CPS v1.27, captured the same way 2026-12-21: a 3-entry and a 20,000-entry database): identical index,
// entry and limits formats and bank sizes, but limits at 0x044C0000 and entries at 0x04500000; its CPS lists up to 200,000.
export const UDB_INDEX = 0x04000000, UDB_INDEX_BANK = 16000, UDB_LIMITS = 0x04840000, UDB_ENTRIES = 0x05500000, UDB_ENTRY_BANK = 100000, UDB_STRIDE = 0x40000, UDB_MAX = 500000;
export interface UdbLayout { limits: number; entries: number; max: number }
export const UDB_D878: UdbLayout = { limits: UDB_LIMITS, entries: UDB_ENTRIES, max: UDB_MAX };
export const UDB_GD: UdbLayout = { limits: 0x044C0000, entries: 0x04500000, max: 200000 };
export const udbLayout = (model: string): UdbLayout => (model.includes('878S') ? UDB_GD : UDB_D878);
export interface AnytoneUser { id: number; callType: number; name: string; city: string; callsign: string; state: string; country: string; remarks: string; alert: number; friend?: boolean }

const bcd4 = (id: number) => { const s = String(Math.max(0, Math.min(99999999, Math.floor(id)))).padStart(8, '0'); return Buffer.from([0, 2, 4, 6].map((i) => (Number(s[i]) << 4) | Number(s[i + 1]))); };
const unbcd4 = (b: Buffer, o: number) => { let v = 0; for (let i = 0; i < 4; i++) v = v * 100 + ((b[o + i] >> 4) & 0xf) * 10 + (b[o + i] & 0xf); return v; };
export const udbKey = (id: number, callType: number) => ((bcd4(id).readUInt32BE(0) << 1) | (callType === 1 ? 1 : 0)) >>> 0;
export const udbIndexAddr = (n: number) => UDB_INDEX + Math.floor(n / UDB_INDEX_BANK) * UDB_STRIDE + (n % UDB_INDEX_BANK) * 8;
/** Physical entry address → virtual offset. */
export const udbVirtOf = (a: number, L: UdbLayout = UDB_D878) => Math.floor((a - L.entries) / UDB_STRIDE) * UDB_ENTRY_BANK + ((a - L.entries) % UDB_STRIDE);
export const udbEntryAddr = (v: number, L: UdbLayout = UDB_D878) => L.entries + Math.floor(v / UDB_ENTRY_BANK) * UDB_STRIDE + (v % UDB_ENTRY_BANK);
const LIM = [16, 15, 8, 16, 16, 16];   // name, city, callsign, state, country, remarks (qdmr max lengths)
const UDB_ENTRY_MAX = 6 + LIM.reduce((n, l) => n + l + 1, 0);   // 0x63
const clean = (s: string, n: number) => Buffer.from((s ?? '').replace(/[^\x20-\x7e]/g, '').slice(0, n), 'latin1');

export function encodeUserEntry(u: AnytoneUser): Buffer {
  const parts = [u.name, u.city, u.callsign, u.state, u.country, u.remarks].map((s, i) => Buffer.concat([clean(s, LIM[i]), Buffer.from([0])]));
  return Buffer.concat([Buffer.from([u.callType & 0xff]), bcd4(u.id), Buffer.from([((u.alert & 0x0f) | (u.friend ? 0x10 : 0)) & 0xff]), ...parts]);
}

/** Every 16-byte block the OEM writes for this database, keyed by address (ascending order = the OEM's write order per region). */
export function encodeUserDb(users: AnytoneUser[], L: UdbLayout = UDB_D878): Map<number, Buffer> {
  const list = users.slice(0, L.max); const out = new Map<number, Buffer>();
  // entries (virtual, list order)
  const ent = Buffer.concat(list.map(encodeUserEntry)); const offs: number[] = []; { let v = 0; for (const u of list) { offs.push(v); v += encodeUserEntry(u).length; } }
  const total = ent.length; const lastBank = Math.floor(Math.max(0, total - 1) / UDB_ENTRY_BANK);
  // zero-fill tail of the last bank: up to (start of the LAST entry + 0x63 = the largest possible entry) rounded up to 16 — fits every
  // capture (D878 3 entries; GD 1/3/20,000 entries); "end + 0x40" fitted three of them but not the GD 3-entry write.
  const lastStart = offs.length ? offs[offs.length - 1] : 0;
  const fillEnd = Math.ceil((Math.max(total, lastStart + UDB_ENTRY_MAX) - lastBank * UDB_ENTRY_BANK) / 16) * 16;
  for (let b = 0; b <= lastBank; b++) { const len = b < lastBank ? UDB_ENTRY_BANK : fillEnd; const bank = Buffer.alloc(len, 0); ent.copy(bank, 0, b * UDB_ENTRY_BANK, Math.min(total, b * UDB_ENTRY_BANK + len));
    for (let o = 0; o < len; o += 16) out.set(L.entries + b * UDB_STRIDE + o, Buffer.from(bank.subarray(o, o + 16))); }
  // index (sorted by key)
  const idx = list.map((u, i) => [udbKey(u.id, u.callType), offs[i]] as [number, number]).sort((a, b) => a[0] - b[0]);
  const nb = Math.max(1, Math.ceil(idx.length / UDB_INDEX_BANK));
  for (let b = 0; b < nb; b++) { const part = idx.slice(b * UDB_INDEX_BANK, (b + 1) * UDB_INDEX_BANK); const len = Math.ceil(part.length * 8 / 16) * 16 || 16; const buf = Buffer.alloc(len, 0xff);
    part.forEach(([k, v], i) => { buf.writeUInt32LE(k, i * 8); buf.writeUInt32LE(v, i * 8 + 4); });
    for (let o = 0; o < len; o += 16) out.set(UDB_INDEX + b * UDB_STRIDE + o, Buffer.from(buf.subarray(o, o + 16))); }
  // limits
  const lim = Buffer.alloc(16, 0); lim.writeUInt32LE(list.length, 0); lim.writeUInt32LE(udbEntryAddr(total, L), 4); out.set(L.limits, lim);
  return out;
}

export function parseUserEntry(read: (addr: number, n: number) => Buffer, v: number, L: UdbLayout = UDB_D878): { user: AnytoneUser; len: number } {
  const head = Buffer.alloc(6); for (let i = 0; i < 6; i++) head[i] = read(udbEntryAddr(v + i, L), 1)[0];
  const strs: string[] = []; let p = v + 6;
  for (let f = 0; f < 6; f++) { let s = ''; for (let k = 0; k < 64; k++) { const c = read(udbEntryAddr(p++, L), 1)[0]; if (c === 0) break; s += String.fromCharCode(c); } strs.push(s); }
  return { user: { callType: head[0], id: unbcd4(head, 1), alert: head[5] & 0x0f, friend: !!(head[5] & 0x10), name: strs[0], city: strs[1], callsign: strs[2], state: strs[3], country: strs[4], remarks: strs[5] }, len: p - v };
}
/** Decode a database from byte-level reads (index order = sorted by ID, like the OEM's list). */
export function parseUserDb(read: (addr: number, n: number) => Buffer, L: UdbLayout = UDB_D878): AnytoneUser[] {
  const lim = read(L.limits, 16); const count = lim.readUInt32LE(0);
  if (lim.every((b) => b === 0xff) || count === 0 || count > L.max) return [];
  const out: AnytoneUser[] = [];
  for (let n = 0; n < count; n++) { const e = read(udbIndexAddr(n), 8); out.push(parseUserEntry(read, e.readUInt32LE(4), L).user); }
  return out;
}
