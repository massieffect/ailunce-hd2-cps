// DM-32 "CSV Contacts" = the radio's DMR address book (OEM CPS ▸ Digital ▸ CSV Contacts, own Read/Write buttons).
// Format captured from the running OEM CPS V1.45 (2026-12-20): one real OEM write to the radio + an OEM write of 60
// contacts into a fake radio (pty replaying the real handshake) — see PARITY_GAPS.md "DM-32 CSV Contacts".
//   base   = V-frame 0x0F bytes 0..3 LE (0x278000 on his radio); capacity = V-frame 0x10 (3-byte LE, 150000)
//   page 0 = [u32 LE count][12 × 0x00] then 44 records; pages 1.. = 44 records from offset 0; records never span pages
//   record = 92 B: name 16 (NUL-padded with 0x00) · id u32 LE · repeater 8 · city 16 · province 16 · country 16 ·
//            remark 16 (these five: text + NUL then 0xFF fill; empty = all 0xFF) · page buffers start zeroed.
// Pure (no Buffer at module level, no serial) so the renderer and verify can import it.

export const DM32_CSV_BASE_DEFAULT = 0x278000;
export const DM32_CSV_MAX_DEFAULT = 150000;
export const DM32_CSV_REC = 92;
export const DM32_CSV_PER_PAGE = 44;
export const DM32_CSV_PAGE = 0x1000;

export interface DM32CsvContact { name: string; id: number; repeater: string; city: string; province: string; country: string; remark: string }

export const DM32_CSV_FIELDS: ReadonlyArray<[keyof DM32CsvContact, number, number]> = [
  // key, offset, length
  ['repeater', 0x14, 8], ['city', 0x1c, 16], ['province', 0x2c, 16], ['country', 0x3c, 16], ['remark', 0x4c, 16],
];

export function dm32CsvPageCount(count: number): number { return Math.max(1, Math.ceil(count / DM32_CSV_PER_PAGE)); }
export function dm32CsvRecOff(i: number): { page: number; off: number } {
  const page = Math.floor(i / DM32_CSV_PER_PAGE);
  return { page, off: (page === 0 ? 0x10 : 0) + (i % DM32_CSV_PER_PAGE) * DM32_CSV_REC };
}

const latin = (u: Uint8Array) => { let s = ''; for (const b of u) { if (b === 0 || b === 0xff) break; s += String.fromCharCode(b); } return s; };
const putStr = (dst: Uint8Array, off: number, len: number, s: string, fill: number) => {
  const t = s.slice(0, len - (fill === 0xff ? 1 : 0));   // FF-filled fields always keep their NUL (OEM: 7/15 chars max)
  if (fill === 0xff && !t) { dst.fill(0xff, off, off + len); return; }
  dst.fill(fill, off, off + len);
  for (let k = 0; k < t.length; k++) dst[off + k] = t.charCodeAt(k) & 0xff;
  if (t.length < len) dst[off + t.length] = 0;
};

/** Count from page 0 (0xFFFFFFFF = erased flash → 0). */
export function dm32CsvCount(page0: Uint8Array, max = DM32_CSV_MAX_DEFAULT): number {
  const n = (page0[0] | page0[1] << 8 | page0[2] << 16 | page0[3] << 24) >>> 0;
  return n > max ? 0 : n;
}

export function parseDM32CsvDb(pages: Uint8Array[], max = DM32_CSV_MAX_DEFAULT): DM32CsvContact[] {
  const n = pages.length ? dm32CsvCount(pages[0], max) : 0;
  const out: DM32CsvContact[] = [];
  for (let i = 0; i < n; i++) {
    const { page, off } = dm32CsvRecOff(i); const p = pages[page]; if (!p) break;
    const r = p.subarray(off, off + DM32_CSV_REC);
    const c: DM32CsvContact = { name: latin(r.subarray(0, 16)), id: (r[16] | r[17] << 8 | r[18] << 16 | r[19] << 24) >>> 0, repeater: '', city: '', province: '', country: '', remark: '' };
    for (const [k, o, l] of DM32_CSV_FIELDS) (c as any)[k] = latin(r.subarray(o, o + l));
    out.push(c);
  }
  return out;
}

/** Encode the whole DB into ceil(count/44) pages (page 0 always), exactly as the OEM writes them. */
export function encodeDM32CsvDb(list: DM32CsvContact[]): Uint8Array[] {
  const pages = Array.from({ length: dm32CsvPageCount(list.length) }, () => new Uint8Array(DM32_CSV_PAGE));
  const n = list.length; pages[0][0] = n & 0xff; pages[0][1] = (n >> 8) & 0xff; pages[0][2] = (n >> 16) & 0xff; pages[0][3] = (n >>> 24) & 0xff;
  list.forEach((c, i) => {
    const { page, off } = dm32CsvRecOff(i); const p = pages[page];
    putStr(p, off, 16, c.name, 0x00);
    const id = Math.max(0, Math.min(0xffffffff, Math.floor(c.id) || 0));
    p[off + 16] = id & 0xff; p[off + 17] = (id >> 8) & 0xff; p[off + 18] = (id >> 16) & 0xff; p[off + 19] = (id >>> 24) & 0xff;
    for (const [k, o, l] of DM32_CSV_FIELDS) putStr(p, off + o, l, String((c as any)[k] ?? ''), 0xff);
  });
  return pages;
}

// ---- OEM CSV file (Export/Import): "No.,ID,Repeater,Name,City,Province,Country,Remark,Type,Alert Call" CRLF ----
export const DM32_CSV_HEADER = 'No.,ID,Repeater,Name,City,Province,Country,Remark,Type,Alert Call';
export function dm32CsvToText(list: DM32CsvContact[]): string {
  return [DM32_CSV_HEADER, ...list.map((c, i) => [i + 1, c.id, c.repeater, c.name, c.city, c.province, c.country, c.remark, 'Private Call', 0].join(','))].join('\r\n') + '\r\n';
}
export function dm32CsvFromText(text: string): DM32CsvContact[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const hdr = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const col = (n: string) => hdr.indexOf(n.toLowerCase());
  const ix = { id: col('ID'), rep: col('Repeater'), name: col('Name'), city: col('City'), prov: col('Province'), ctry: col('Country'), rem: col('Remark') };
  if (ix.id < 0 || ix.name < 0) throw new Error('not a DM-32 CSV Contacts file (needs ID and Name columns)');
  const g = (f: string[], k: number) => (k >= 0 ? (f[k] ?? '').trim() : '');
  return lines.slice(1).map((l) => { const f = l.split(',');
    return { name: g(f, ix.name), id: parseInt(g(f, ix.id), 10) || 0, repeater: g(f, ix.rep), city: g(f, ix.city), province: g(f, ix.prov), country: g(f, ix.ctry), remark: g(f, ix.rem) }; });
}
