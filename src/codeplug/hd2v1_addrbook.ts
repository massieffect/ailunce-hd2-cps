// HD2 V1 Address Book (OEM "Address Book Contacts" ▸ Read Contacts / Write Contacts) — bank 0x31 layout, captured from the
// OEM V1.10 CPS on his radio 2026-12-20 (3-contact and 1100-contact writes + reads; captures in ~/massi-config/cap/).
//
//   records  block 0x0000…  72-byte records, one contiguous stream in list order (≈100,000 fit before block 0x1B74):
//            [0..2] DMR ID u24 LE · [3] 0x00 · [4] call type (0x05 Private, 0x04 Group) · [5..20] alias · [21..36] city ·
//            [37..52] province · [53..68] country (16-byte ASCII, zero padded) · [69..71] 0xFF
//   bitmap   block 0x1B77 + 0x100: one bit per record, LSB first, 0 = used
//   index    block 0x2050…  u32 LE record numbers sorted by DMR ID. The OEM writes the LAST entry as (record number + 1)
//            — an off-by-one in its sort, reproduced here byte-for-byte so a Massi write equals an OEM write.
//   The OEM erases (writes 0xFF over) the same fixed set of areas on every write; AB_WRITE_AREAS lists them (4-block units).
//   Read Contacts reads AB_READ_AREAS (1024-byte blocks).
// Pure module — no serialport / Node-only imports (the renderer and `npm run verify` use it).

export const AB_REC = 72;
export const AB_BITMAP_BLOCK = 0x1b77;
export const AB_BITMAP_OFF = 0x100;
export const AB_INDEX_BLOCK = 0x2050;
export const AB_MAX = Math.floor((0x1b74 * 1024) / AB_REC);   // records must stay below the bitmap area

/** [firstBlock, lastBlock] inclusive, in the order the OEM writes them (each a multiple of 4 blocks). The first (records)
 *  area is the minimum — see v1AddrBookWriteAreas(n). */
export const AB_WRITE_AREAS: Array<[number, number]> = [
  [0x0000, 0x0003], [0x1b74, 0x1b83], [0x2050, 0x21d7], [0x22c0, 0x22c3], [0x3e34, 0x3fcb], [0xe8cc, 0xe8f3], [0x4400, 0x4403], [0xe918, 0xedab],
];
/** The areas the OEM writes for `n` records: the record area grows to ceil(n×72/1024) blocks rounded up to 4 (min 4). */
export function v1AddrBookWriteAreas(n: number): Array<[number, number]> {
  const recBlocks = Math.max(4, Math.ceil(Math.ceil((n * AB_REC) / 1024) / 4) * 4);
  return AB_WRITE_AREAS.map(([a, b], i): [number, number] => (i === 0 ? [0, recBlocks - 1] : [a, b]));
}
/** Blocks the OEM's Read Contacts requests (empty book), in its order. */
export const AB_READ_AREAS: Array<[number, number]> = [
  [0x0000, 0x0001], [0x1b75, 0x1b83], [0x2050, 0x21d7], [0x22c0, 0x22c0], [0x3e35, 0x3fcb], [0xe8cc, 0xe8f3], [0x4400, 0x4400], [0xe918, 0xeb16],
];

export interface V1AbContact { callType: 'Private Call' | 'Group Call'; alias: string; city: string; province: string; country: string; id: number }
const CT_CODE: Record<V1AbContact['callType'], number> = { 'Private Call': 0x05, 'Group Call': 0x04 };

function putStr(b: Uint8Array, o: number, s: string) { for (let i = 0; i < 16; i++) b[o + i] = i < s.length ? (s.charCodeAt(i) & 0x7f) : 0; }
function getStr(b: Uint8Array, o: number): string { let s = ''; for (let i = 0; i < 16 && b[o + i] && b[o + i] !== 0xff; i++) s += String.fromCharCode(b[o + i]); return s; }

/** Encode a whole address book → every 4096-byte chunk the OEM writes, keyed by its 4-aligned block address. */
export function encodeV1AddrBook(list: V1AbContact[]): Map<number, Uint8Array> {
  if (list.length > AB_MAX) throw new Error(`address book holds at most ${AB_MAX} contacts`);
  const chunks = new Map<number, Uint8Array>();
  for (const [a, b] of v1AddrBookWriteAreas(list.length)) for (let blk = a; blk <= b; blk += 4) chunks.set(blk, new Uint8Array(4096).fill(0xff));
  const put = (blk: number, off: number, byte: number) => { const base = blk - (blk % 4); const c = chunks.get(base); if (!c) throw new Error(`block 0x${blk.toString(16)} not in a write area`); c[(blk - base) * 1024 + off] = byte; };
  const putAt = (byteAddr: number, byte: number, firstBlk: number) => put(firstBlk + Math.floor(byteAddr / 1024), byteAddr % 1024, byte);
  // records
  const rec = new Uint8Array(AB_REC);
  list.forEach((c, i) => {
    rec.fill(0); rec[0] = c.id & 0xff; rec[1] = (c.id >> 8) & 0xff; rec[2] = (c.id >> 16) & 0xff; rec[3] = 0; rec[4] = CT_CODE[c.callType] ?? 0x05;
    putStr(rec, 5, c.alias); putStr(rec, 21, c.city); putStr(rec, 37, c.province); putStr(rec, 53, c.country); rec[69] = rec[70] = rec[71] = 0xff;
    for (let k = 0; k < AB_REC; k++) putAt(i * AB_REC + k, rec[k], 0);
  });
  // presence bitmap: clear one bit per record (LSB first)
  for (let i = 0; i < list.length; i++) {
    const byteAddr = AB_BITMAP_OFF + (i >> 3); const blk = AB_BITMAP_BLOCK + Math.floor(byteAddr / 1024);
    const base = blk - (blk % 4); const c = chunks.get(base)!; const o = (blk - base) * 1024 + (byteAddr % 1024);
    c[o] &= ~(1 << (i & 7));
  }
  // ID index: record numbers sorted by DMR ID (stable), last entry +1 (OEM quirk)
  const order = list.map((c, i) => i).sort((x, y) => (list[x].id - list[y].id) || (x - y));
  order.forEach((recNo, k) => {
    const v = k === order.length - 1 ? recNo + 1 : recNo;
    for (let j = 0; j < 4; j++) putAt(k * 4 + j, (v >>> (8 * j)) & 0xff, AB_INDEX_BLOCK);
  });
  return chunks;
}

/** Parse from 1024-byte blocks read off the radio (blockNo → data). Count = used bits in the presence bitmap. */
export function parseV1AddrBook(blocks: Map<number, Uint8Array>): V1AbContact[] {
  const byteAt = (firstBlk: number, addr: number): number => blocks.get(firstBlk + Math.floor(addr / 1024))?.[addr % 1024] ?? 0xff;
  let n = 0;
  for (;; n++) { if (n >= AB_MAX) break; const b = byteAt(AB_BITMAP_BLOCK, AB_BITMAP_OFF + (n >> 3)); if (b & (1 << (n & 7))) break; }
  const out: V1AbContact[] = [];
  const r = new Uint8Array(AB_REC);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < AB_REC; k++) r[k] = byteAt(0, i * AB_REC + k);
    out.push({ callType: r[4] === 0x04 ? 'Group Call' : 'Private Call', alias: getStr(r, 5), city: getStr(r, 21), province: getStr(r, 37), country: getStr(r, 53), id: r[0] | (r[1] << 8) | (r[2] << 16) });
  }
  return out;
}

/** Blocks a full parse needs (records up to `maxRecords`, the bitmap, nothing else). */
export function v1AddrBookReadBlocks(maxRecords = AB_MAX): number[] {
  const recBlocks = Math.ceil((maxRecords * AB_REC) / 1024);
  const bmBlocks = Math.ceil((AB_BITMAP_OFF + Math.ceil(maxRecords / 8)) / 1024);
  const out: number[] = [];
  for (let b = 0; b < bmBlocks; b++) out.push(AB_BITMAP_BLOCK + b);
  for (let b = 0; b < recBlocks; b++) out.push(b);
  return out;
}

/** OEM CSV (Export/Import Contacts): `Call Type,Contacts Alias,City,Province,Country,Call ID,` */
export function v1AddrBookToCsv(list: V1AbContact[]): string {
  return ['Call Type,Contacts Alias,City,Province,Country,Call ID,', ...list.map((c) => `${c.callType},${c.alias},${c.city},${c.province},${c.country},${c.id},`)].join('\r\n') + '\r\n';
}
export function v1AddrBookFromCsv(text: string): V1AbContact[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length && /^call type/i.test(lines[0])) lines.shift();
  return lines.map((l) => { const f = l.split(','); return { callType: /group/i.test(f[0]) ? 'Group Call' : 'Private Call', alias: (f[1] ?? '').slice(0, 16), city: (f[2] ?? '').slice(0, 16), province: (f[3] ?? '').slice(0, 16), country: (f[4] ?? '').slice(0, 16), id: parseInt(f[5] ?? '0', 10) || 0 } as V1AbContact; });
}
