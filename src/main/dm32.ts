// Baofeng DM-32UV (DP570UV) USB serial protocol. Ported from infamy/DM32-Protocol-Spec (real OEM-CPS
// capture) + insideTheFlux/dm32uv-tools dm32_read.py. 115200 8N1, no checksums. See tools/DM32_FORMAT.md.
//
// Reads/writes whole 4 KB pages. The main-config region is 200 pages at flash 0x001000..0x0C8FFF; each
// page's byte at +0xFFF is a LOGICAL BLOCK ID (channels = 0x12..0x41). We read every page, index it by
// its logical id, then the codec assembles records. Writes send back a whole 4 KB page to its physical
// address. SAFETY: we refuse to write the calibration page (logical id 0x02).

import { DM32CsvContact, parseDM32CsvDb, encodeDM32CsvDb, dm32CsvCount, dm32CsvPageCount, DM32_CSV_PAGE, DM32_CSV_PER_PAGE } from '../codeplug/dm32_csvdb';
import { SerialPort } from 'serialport';
import {
  parseDM32Channel, type DM32Channel, DM32_CH_LEN, DM32_CH_FIRST_BLOCK, DM32_CH_LAST_BLOCK, DM32_CH_BLOCK0_HEADER,
  parseDM32Zone, type DM32Zone, DM32_ZONE_LEN, DM32_ZONE_FIRST_BLOCK, DM32_ZONE_HEADER, DM32_ZONE_PER_PAGE,
  parseDM32ScanList, type DM32ScanList, DM32_SCAN_LEN, DM32_SCAN_BLOCK, DM32_SCAN_FIRST,
  parseDM32RadioId, type DM32RadioId, DM32_RID_LEN, DM32_RID_BLOCK, DM32_RID_HEADER,
  parseDM32Contact, type DM32Contact, DM32_TGIDX_BLOCK, dm32TgSlotFree, rebuildDM32TgIndex, DM32_TG_LEN, DM32_TG_FIRST_BLOCK, DM32_TG_FIRST, DM32_TG_PER_PAGE,
  parseDM32Settings, encodeDM32Settings, parseDM32SettingsPages, encodeDM32SettingsPages, DM32_SETTINGS_BLOCK,
  txContactLoc, decodeTxContact, encodeTxContact, isDigital, DM32_TXC_BLOCK_HI,
  parseDM32QuickText, type DM32QuickText, DM32_QT_BLOCK, DM32_QT_LEN, DM32_QT_FIRST,
  parseDM32RxGroup, type DM32RxGroup, DM32_RXG_BLOCK, DM32_RXG_LEN, DM32_RXG_FIRST,
  parseDM32Vfo, encodeDM32Vfo, defaultDM32Vfo, type DM32Vfo, DM32_VFO_BLOCK, DM32_VFO_A_OFF, DM32_VFO_B_OFF,
  parseDM32RoamChannel, encodeDM32RoamChannel, type DM32RoamChannel, DM32_ROAMCH_BLOCK, DM32_ROAMCH_LEN,
  DM32_REC_SCREENS, parseDM32Record, encodeDM32Record,
} from '../codeplug/dm32.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const DM32_BAUD = 115200;
export const DM32_PAGE = 0x1000;
export const DM32_CFG_START = 0x001000;
export const DM32_CFG_PAGES = 200;
export const DM32_CAL_BLOCK = 0x02;          // calibration — NEVER write

export interface DM32Codeplug {
  model: string;
  firmware: string;
  channels: DM32Channel[];
  zones: DM32Zone[];
  scanLists: DM32ScanList[];
  radioIds: DM32RadioId[];
  contacts: DM32Contact[];
  quickText: DM32QuickText[];
  rxGroups: DM32RxGroup[];
  zoneHeader: DM32ZoneHeader;
  radioInfo?: DM32RadioInfo;
  settings: Record<string, string | number | boolean>;
  vfoA: DM32Vfo;
  vfoB: DM32Vfo;
  roamChannels: DM32RoamChannel[];
  records: Record<string, Array<Record<string, unknown>>>;   // generic record screens (emergency, ...)
  pages: Map<number, { addr: number; data: Buffer }>;   // logical block id -> physical page + its 4 KB bytes
}

/** Roaming channels: 26-byte records from block 0x66, read until an empty name. */
export function assembleRoamChannels(pages: Map<number, { addr: number; data: Buffer }>): DM32RoamChannel[] {
  const pg = pages.get(DM32_ROAMCH_BLOCK); if (!pg) return [];
  const out: DM32RoamChannel[] = [];
  for (let i = 0; i < 250; i++) {
    const off = i * DM32_ROAMCH_LEN; if (off + DM32_ROAMCH_LEN > 0xfff) break;
    const rec = pg.data.subarray(off, off + DM32_ROAMCH_LEN);
    if (rec[0] === 0x00 || rec[0] === 0xff) break;                 // empty name = end of list
    out.push(parseDM32RoamChannel(rec, i));
  }
  return out;
}
export function roamChannelLoc(index: number): { block: number; off: number } { return { block: DM32_ROAMCH_BLOCK, off: index * DM32_ROAMCH_LEN }; }

/** Generic schema-driven record screens (Emergency, etc.): read each until an empty name. */
export function assembleRecScreens(pages: Map<number, { addr: number; data: Buffer }>): Record<string, Array<Record<string, unknown>>> {
  const out: Record<string, Array<Record<string, unknown>>> = {};
  for (const sc of DM32_REC_SCREENS) {
    const pg = pages.get(sc.block); const recs: Array<Record<string, unknown>> = [];
    const nameOff = sc.fields.find((f) => f.kind === 'ascii' || f.kind === 'utf16')?.off ?? 0;
    if (pg && (sc as any).fixedCount) {
      // Fixed-size table (e.g. Five Tone Msg Code's 8 rows): always emit exactly fixedCount rows.
      for (let i = 0; i < (sc as any).fixedCount; i++) { const off = sc.start + i * sc.recordLen; recs.push({ index: i, ...parseDM32Record(pg.data.subarray(off, off + sc.recordLen), sc.fields) }); }
    } else if (pg) for (let off = sc.start; off + sc.recordLen <= sc.endOff; off += sc.recordLen) {
      const nb = pg.data[off + nameOff];
      if (nb === 0x00 || nb === 0xff) break;
      recs.push({ index: recs.length, ...parseDM32Record(pg.data.subarray(off, off + sc.recordLen), sc.fields) });
    }
    out[sc.key] = recs;
  }
  return out;
}

/** VFO A/B live in the tail of the last channel page (block 0x41). Fall back to CPS defaults if absent. */
export function assembleVfos(pages: Map<number, { addr: number; data: Buffer }>): { vfoA: DM32Vfo; vfoB: DM32Vfo } {
  const pg = pages.get(DM32_VFO_BLOCK);
  if (!pg) return { vfoA: defaultDM32Vfo(1), vfoB: defaultDM32Vfo(2) };
  return {
    vfoA: withVfoContact(parseDM32Vfo(pg.data.subarray(DM32_VFO_A_OFF, DM32_VFO_A_OFF + DM32_CH_LEN), 1), pages, 0),
    vfoB: withVfoContact(parseDM32Vfo(pg.data.subarray(DM32_VFO_B_OFF, DM32_VFO_B_OFF + DM32_CH_LEN), 2), pages, 1),
  };
}
// VFO A/B TX Contact = the talk-group link table's channel slots 4093/4094 (block 0x43 @0xFFA / @0xFFC, same 2-byte format as
// channels). Proven 2026-12-20 by OEM-saved-file diffs (VFO A: 00 01 = Arizona - 10 Min, what the OEM shows).
export const DM32_VFO_TXC_OFF = [0xffa, 0xffc];
function withVfoContact(v: DM32Vfo, pages: Map<number, { addr: number; data: Buffer }>, k: number): DM32Vfo {
  const pg = pages.get(DM32_TXC_BLOCK_HI); if (!pg) return v;
  return { ...v, txContact: decodeTxContact(pg.data[DM32_VFO_TXC_OFF[k]], pg.data[DM32_VFO_TXC_OFF[k] + 1]) };
}

export interface DM32RadioInfo { serial: string; hardware: string; firmware: string }
export function parseDM32RadioInfo(b: Buffer): DM32RadioInfo {
  const str = (o: number) => { if (b.length < o + 16 || (b[o] === 0xff && b[o + 1] === 0xff)) return ''; let t = ''; for (let i = 0; i < 16; i++) { const c = b[o + i]; if (c === 0 || c === 0xff) break; t += String.fromCharCode(c); } return t; };
  return { serial: str(0x30), hardware: str(0x40), firmware: str(0x50) };
}
export class DM32Session {
  private port: SerialPort;
  private buf: Buffer = Buffer.alloc(0);
  private constructor(port: SerialPort) { this.port = port; this.port.on('data', (d: Buffer) => { this.buf = Buffer.concat([this.buf, d]); }); }

  static open(path: string): Promise<DM32Session> {
    return new Promise((resolve, reject) => {
      const port = new SerialPort({ path, baudRate: DM32_BAUD, dataBits: 8, parity: 'none', stopBits: 1, rtscts: false, autoOpen: false });
      port.open((err) => (err ? reject(err) : resolve(new DM32Session(port))));
    });
  }
  private drain(): Promise<void> { return new Promise((r) => this.port.drain(() => r())); }
  private flush(): void { this.buf = Buffer.alloc(0); }
  private readN(n: number, timeoutMs: number): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const start = Date.now();
      const tick = () => {
        if (this.buf.length >= n) { const out = Buffer.from(this.buf.subarray(0, n)); this.buf = this.buf.subarray(n); resolve(out); return; }
        if (Date.now() - start > timeoutMs) { reject(new Error(`serial timeout (wanted ${n}B, got ${this.buf.length})`)); return; }
        setTimeout(tick, 5);
      };
      tick();
    });
  }
  private write(b: Buffer | number[]): void { this.port.write(Buffer.from(b)); }

  /** Handshake + enter PROGRAM mode. Returns {model, firmware}. */
  csvBase = 0; csvMax = 0; radioInfo: DM32RadioInfo = { serial: '', hardware: '', firmware: '' };
  async connect(opts?: { csvInfo?: boolean }): Promise<{ model: string; firmware: string }> {
    await sleep(400); this.flush(); await sleep(200); this.flush(); await sleep(200);
    // PSEARCH -> 06 + 7-char model
    this.write(Buffer.from('PSEARCH', 'ascii')); await this.drain(); await sleep(150);
    const ps = await this.readN(8, 1000);
    if (ps[0] !== 0x06) throw new Error(`no PSEARCH ack: ${ps.toString('hex')}`);
    const model = ps.subarray(1, 8).toString('latin1').replace(/\0+$/, '').trim();
    if (!/DP570|DM-?32/i.test(model)) throw new Error(`unexpected model "${model}" — not a DM-32/DP570`);
    // PASSSTA -> 3B, byte0 = 0x50
    this.write(Buffer.from('PASSSTA', 'ascii')); await this.drain();
    const pa = await this.readN(3, 1000);
    if (pa[0] !== 0x50) throw new Error(`PASSSTA fail: ${pa.toString('hex')}`);
    // SYSINFO -> 06
    this.write(Buffer.from('SYSINFO', 'ascii')); await this.drain();
    const si = await this.readN(1, 1000);
    if (si[0] !== 0x06) throw new Error(`SYSINFO fail: ${si.toString('hex')}`);
    const firmware = await this.vframe(0x01).then((b) => b.toString('latin1').replace(/\0+$/, '').trim()).catch(() => '');
    if (opts?.csvInfo) {   // CSV Contacts DB location + capacity (the OEM queries these before PROGRAM, same order)
      const f = await this.vframe(0x0f); const m = await this.vframe(0x10);
      if (f.length < 4 || m.length < 3) throw new Error('radio did not report the CSV Contacts database location');
      this.csvBase = f.readUInt32LE(0); this.csvMax = m[0] | m[1] << 8 | m[2] << 16;
      if (this.csvBase & 0xfff || this.csvBase < 0x100000 || !this.csvMax) throw new Error(`unexpected CSV DB info base=0x${this.csvBase.toString(16)} max=${this.csvMax}`);
    }
    // Radio Information block ('G' → 'S' + 5 + 256 bytes): Serial @0x30, Hardware Version @0x40, Firmware @0x50 (16-byte strings,
    // FF/00-terminated) — the OEM CPS sends the same read-only query before PROGRAM; its Radio Information page shows it.
    try {
      this.flush(); this.write([0x47, 0x00, 0x00, 0x00, 0x00, 0x01]); await this.drain();
      const hdr = await this.readN(6, 1500);
      if (hdr[0] === 0x53) this.radioInfo = parseDM32RadioInfo(await this.readN(256, 2000));
    } catch { /* older firmware: no info block */ }
    // enter PROGRAM mode (10 ms apart)
    this.write([0xff, 0xff, 0xff, 0xff, 0x0c, ...Buffer.from('PROGRAM', 'ascii')]); await this.drain(); await sleep(10);
    const a1 = await this.readN(1, 1000); if (a1[0] !== 0x06) throw new Error('PROGRAM not acked');
    this.write([0x02]); await this.drain(); await sleep(10);
    const ff = await this.readN(8, 1000); if (!ff.every((x) => x === 0xff)) throw new Error('PROGRAM step2 fail');
    this.write([0x06]); await this.drain(); await sleep(10);
    const a3 = await this.readN(1, 1000); if (a3[0] !== 0x06) throw new Error('PROGRAM step3 fail');
    return { model, firmware };
  }

  /** Embedded Information (read-only): handshake + version V-frames, no PROGRAM mode. Safe to run any time. */
  async readInfo(): Promise<Record<string, string>> {
    await sleep(400); this.flush(); await sleep(200); this.flush(); await sleep(200);
    this.write(Buffer.from('PSEARCH', 'ascii')); await this.drain(); await sleep(150);
    const ps = await this.readN(8, 1000);
    if (ps[0] !== 0x06) throw new Error(`no PSEARCH ack: ${ps.toString('hex')}`);
    const model = ps.subarray(1, 8).toString('latin1').replace(/\0+$/, '').trim();
    this.write(Buffer.from('PASSSTA', 'ascii')); await this.drain(); await this.readN(3, 1000).catch(() => {});
    this.write(Buffer.from('SYSINFO', 'ascii')); await this.drain(); await this.readN(1, 1000).catch(() => {});
    const str = async (id: number) => { try { return (await this.vframe(id)).toString('latin1').replace(/[\x00-\x1f]+/g, '').trim(); } catch { return ''; } };
    return {
      model,
      firmware: await str(0x01),   // "DM32.01.L01.048"
      buildDate: await str(0x03),  // "2022-06-27"
      version04: await str(0x04),  // "D1.01.01.004" (baseband/DSP)
      version05: await str(0x05),  // "R1.00.01.001" (RF)
      version0b: await str(0x0b),  // "C1.00.01.001"
    };
  }

  /** V-frame query: 56 00 00 00 <id> -> 56 <id> <len> + len bytes. */
  private async vframe(id: number): Promise<Buffer> {
    this.flush();
    this.write([0x56, 0x00, 0x00, 0x00, id]); await this.drain(); await sleep(50);
    const hdr = await this.readN(3, 1000);
    if (hdr[0] !== 0x56) throw new Error(`vframe ${id} bad hdr`);
    return this.readN(hdr[2], 2000);
  }

  /** Read one 4 KB page at a 4 KB-aligned flash address. Retries on transient serial drops (the CH340 cable
   *  occasionally loses a few bytes mid-page, which would otherwise fail the whole download). */
  async readPage(addr: number): Promise<Buffer> {
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        this.flush();
        this.write([0x52, addr & 0xff, (addr >> 8) & 0xff, (addr >> 16) & 0xff, DM32_PAGE & 0xff, (DM32_PAGE >> 8) & 0xff]);
        await this.drain();
        const hdr = await this.readN(6, 3000);
        if (hdr[0] !== 0x57) throw new Error(`read bad hdr @0x${addr.toString(16)}: ${hdr.toString('hex')}`);
        const got = hdr[4] | (hdr[5] << 8);
        const data = await this.readN(got, 5000);
        await sleep(30);
        return data;
      } catch (e) { lastErr = e; await sleep(120); this.flush(); }
    }
    throw lastErr instanceof Error ? lastErr : new Error(`readPage failed @0x${addr.toString(16)}`);
  }

  /** Write one 4 KB page back to its physical address. Refuses the calibration block. */
  async writePage(addr: number, data: Buffer): Promise<void> {
    if (data.length !== DM32_PAGE) throw new Error(`page must be ${DM32_PAGE} bytes`);
    if (data[0xfff] === DM32_CAL_BLOCK) throw new Error('refusing to write the calibration page (logical id 0x02)');
    this.flush();
    this.write(Buffer.concat([Buffer.from([0x57, addr & 0xff, (addr >> 8) & 0xff, (addr >> 16) & 0xff, 0x00, 0x10]), data]));
    await this.drain();
    const ack = await this.readN(1, 3000);
    if (ack[0] !== 0x06) throw new Error(`write not acked @0x${addr.toString(16)}: 0x${ack[0].toString(16)}`);
    await sleep(150);
  }

  /** CSV Contacts DB (OEM ▸ CSV Contacts ▸ Read): page 0 → count → the remaining ceil(count/44)-1 pages. */
  async readCsvDb(progress?: (done: number, total: number) => void): Promise<DM32CsvContact[]> {
    await this.connect({ csvInfo: true });
    const p0 = await this.readPage(this.csvBase);
    const total = dm32CsvPageCount(dm32CsvCount(p0, this.csvMax)); const pages = [p0];
    for (let k = 1; k < total; k++) { pages.push(await this.readPage(this.csvBase + k * DM32_CSV_PAGE)); progress?.(k + 1, total); }
    return parseDM32CsvDb(pages, this.csvMax);
  }
  /** CSV Contacts DB write (OEM ▸ CSV Contacts ▸ Write): exactly the pages the OEM writes, nothing else. */
  async writeCsvDb(list: DM32CsvContact[], progress?: (done: number, total: number) => void): Promise<number> {
    await this.connect({ csvInfo: true });
    if (list.length > this.csvMax) throw new Error(`too many contacts (${list.length}); this radio holds ${this.csvMax}`);
    const pages = encodeDM32CsvDb(list);
    for (let k = 0; k < pages.length; k++) { await this.writeRawPage(this.csvBase + k * DM32_CSV_PAGE, Buffer.from(pages[k])); progress?.(k + 1, pages.length); }
    return pages.length;
  }
  /** Raw page write for the CSV DB region only (outside the config area; no logical-id byte there). */
  private async writeRawPage(addr: number, data: Buffer): Promise<void> {
    if (addr < this.csvBase || !this.csvBase || addr >= this.csvBase + Math.ceil(this.csvMax / DM32_CSV_PER_PAGE) * DM32_CSV_PAGE) throw new Error(`refusing raw write outside the CSV DB @0x${addr.toString(16)}`);
    this.flush();
    this.write(Buffer.concat([Buffer.from([0x57, addr & 0xff, (addr >> 8) & 0xff, (addr >> 16) & 0xff, 0x00, 0x10]), data]));
    await this.drain();
    const ack = await this.readN(1, 3000);
    if (ack[0] !== 0x06) throw new Error(`write not acked @0x${addr.toString(16)}: 0x${ack[0].toString(16)}`);
    await sleep(150);
  }

  async disconnect(): Promise<void> { await new Promise<void>((r) => this.port.close(() => r())); }

  /** Read the whole main-config region, index pages by logical id, assemble every record type. */
  async download(progress?: (label: string, done: number, total: number) => void): Promise<DM32Codeplug> {
    const { model, firmware } = await this.connect();
    const pages = new Map<number, { addr: number; data: Buffer }>();
    for (let i = 0; i < DM32_CFG_PAGES; i++) {
      const addr = DM32_CFG_START + i * DM32_PAGE;
      const data = await this.readPage(addr);
      const lid = data[0xfff];
      if (lid !== 0x00 && lid !== 0xff && !pages.has(lid)) pages.set(lid, { addr, data });
      progress?.('Reading', i + 1, DM32_CFG_PAGES);
    }
    return {
      model, firmware, pages, radioInfo: this.radioInfo,
      channels: assembleChannels(pages),
      zones: assembleZones(pages),
      scanLists: assembleScanLists(pages),
      radioIds: assembleRadioIds(pages),
      contacts: assembleContacts(pages),
      quickText: assembleQuickText(pages),
      rxGroups: assembleRxGroups(pages),
      settings: parseDM32SettingsPages(pages),
      ...assembleVfos(pages),
      roamChannels: assembleRoamChannels(pages), zoneHeader: parseDM32ZoneHeader(pages),
      records: assembleRecScreens(pages),
    };
  }

  /**
   * Write edited records back. Each edited record is re-encoded into its 4 KB page (raw-baseline),
   * then every touched page is written once. Only pages that actually changed are sent.
   */
  async upload(edits: DM32Edits, pages: Map<number, { addr: number; data: Buffer }>, enc: DM32Encoders, progress?: (done: number, total: number) => void): Promise<number> {
    const working = buildDM32EditedPages(edits, pages, enc);
    // write only pages whose bytes actually changed
    const changed = [...working].filter(([lid, data]) => Buffer.compare(data, pages.get(lid)!.data) !== 0);
    for (let i = 0; i < changed.length; i++) {
      const [lid, data] = changed[i]; const pg = pages.get(lid)!;
      await this.writePage(pg.addr, data);
      pages.set(lid, { addr: pg.addr, data: Buffer.from(data) });   // refresh baseline
      progress?.(i + 1, changed.length);
    }
    return changed.length;
  }
}

type Src = { src?: number };   // original slot (as read) — present on every item of a structurally-edited list
export type DM32Edits = {
  channels?: (DM32Channel & Src)[]; zones?: (DM32Zone & Src)[]; scanLists?: (DM32ScanList & Src)[]; radioIds?: (DM32RadioId & Src)[]; contacts?: DM32Contact[];
  quickText?: (DM32QuickText & Src)[]; rxGroups?: (DM32RxGroup & Src)[];
  settings?: Record<string, string | number | boolean>; vfoA?: DM32Vfo; vfoB?: DM32Vfo;
  roamChannels?: (DM32RoamChannel & Src)[];
  records?: Record<string, Array<Record<string, unknown>>>;
  zoneHeader?: DM32ZoneHeader;
};
// Zone page side panel (OEM "Current Zone A / Current Channel A / Current Zone B / Current Channel B") = block 0x5C header:
// [1] channel A = 1-based position inside zone A, [3] channel B, [5] zone A (1-based), [7] zone B — OEM file diffs 2026-12-20.
// (The OEM resets both channel bytes to 0 when a channel is deleted.)
export interface DM32ZoneHeader { chA: number; chB: number; zoneA: number; zoneB: number }
export function parseDM32ZoneHeader(pages: Map<number, { addr: number; data: Buffer }>): DM32ZoneHeader {
  const d = pages.get(DM32_ZONE_FIRST_BLOCK)?.data; if (!d) return { chA: 1, chB: 1, zoneA: 1, zoneB: 1 };
  return { chA: d[1], chB: d[3], zoneA: d[5], zoneB: d[7] };
}
// ── Structural list writes = the OEM's (captured 2026-12-20 by doing Add/Delete in the running OEM V1.45 and diffing its saved
//    files; byte-checked by ~/massi-config/tools/dm32_struct_harness.mts). The OEM keeps each list as packed records + a count:
//    Add patches the new record's fields onto whatever the tail slot holds; Delete moves every later record up (whole record)
//    and turns the vacated last slot into the list's blank record. Items carry `src` = their ORIGINAL slot (as read), so a moved
//    record keeps its own undecoded bytes; an item without `src` is new. ──
interface DM32ListSpec {
  count: { block: number; off: number; size: 1 | 2 | 'bitmap' | 'names'; nameOff?: number; maxSlots?: number };
  loc: (i: number) => { block: number; off: number };
  len: number;
  blank: (rec: Buffer) => void;          // vacated tail slot (OEM blank record)
  template?: (rec: Buffer) => void;      // baseline for an item inserted inside the old list (no tail slot to reuse)
  move?: 'fields' | 'record';           // how the OEM moves a record on Delete/Up/Down: re-write its fields into the slot, or copy it whole
  onMoved?: (rec: Buffer) => void;      // bits the OEM re-serialises differently when it moves a record
  onNew?: (rec: Buffer) => void;        // undecoded bytes the OEM's Add sets on a new record
}
const ffRange = (rec: Buffer, a: number, b: number) => rec.fill(0xff, a, b);
export const DM32_LIST_SPECS = {
  channels: { count: { block: DM32_CH_FIRST_BLOCK, off: 0, size: 2 }, loc: (i: number) => channelLoc(i + 1), len: DM32_CH_LEN,
    blank: (r: Buffer) => ffRange(r, 0, 16),   // OEM: only the name is blanked; the rest of the slot is left as it was
    template: (r: Buffer) => Buffer.from('4368616e6e656c2031000000000000000000004000000040000000003000000000ffffffff0000000000000000000000', 'hex').copy(r),
    onMoved: (r: Buffer) => { r[0x19] &= ~0x03; } },   // the OEM model has no 0x19 b1-0: a re-written (moved) channel gets 0 there
  zones: { count: { block: DM32_ZONE_FIRST_BLOCK, off: 0, size: 1 }, loc: (i: number) => zoneLoc(i), len: DM32_ZONE_LEN,
    blank: (r: Buffer) => { r.fill(0); ffRange(r, 0, 16); } },   // (the OEM leaves whatever its memory held in unused member slots — the radio reads only `count`)
  scanLists: { count: { block: DM32_SCAN_BLOCK, off: 0, size: 1 }, loc: (i: number) => scanlistLoc(i), len: DM32_SCAN_LEN,
    blank: (r: Buffer) => { r.fill(0); ffRange(r, 0, 11); r[0x0d] = 1; } },
  radioIds: { count: { block: DM32_RID_BLOCK, off: 0, size: 1 }, loc: (i: number) => radioIdLoc(i), len: DM32_RID_LEN,
    blank: (r: Buffer) => { r.fill(0); ffRange(r, 3, 15); } },
  quickText: { count: { block: DM32_QT_BLOCK, off: 0, size: 1 }, loc: (i: number) => quickTextLoc(i), len: DM32_QT_LEN,
    blank: (r: Buffer) => r.fill(0xff), move: 'record' as const },
  rxGroups: { count: { block: DM32_RXG_BLOCK, off: 0, size: 'bitmap' }, loc: (i: number) => rxGroupLoc(i), len: DM32_RXG_LEN,
    blank: (r: Buffer) => { r.fill(0); ffRange(r, 1, 12); } },
  roamChannels: { count: { block: DM32_ROAMCH_BLOCK, off: 0xff0, size: 1 }, loc: (i: number) => roamChannelLoc(i), len: DM32_ROAMCH_LEN,
    blank: (r: Buffer) => r.fill(0xff) },
} satisfies Record<string, DM32ListSpec>;
// Generic record screens that are OEM lists (Add/Delete/Insert/Up/Down) — blank records + count rules from OEM file diffs.
export const DM32_REC_LIST_SPECS: Record<string, { countOff?: number; blank: (r: Buffer) => void; idPlusOne?: boolean; onNew?: (r: Buffer) => void }> = {
  roamZone: { countOff: 0x00, blank: (r) => { r.fill(0); ffRange(r, 0, 16); } },
  emergency: { blank: (r) => r.fill(0xff), onNew: (r) => { r[0x0f] = 5; } },   // OEM Add: +0x0F = 5 (not on the dialog)
  encrypt: { blank: (r) => { r.fill(0xff); r[0] = 0; }, idPlusOne: true },   // Encryption ID (byte 0) = row number, it stays with the row
  analogContacts: { countOff: 0x1ff, blank: (r) => r.fill(0xff) },
};
function dm32ListCount(pages: Map<number, { addr: number; data: Buffer }>, spec: DM32ListSpec): number {
  const pg = pages.get(spec.count.block)?.data; if (!pg) return 0;
  if (spec.count.size === 2) return pg[spec.count.off] | (pg[spec.count.off + 1] << 8);
  if (spec.count.size === 1) return pg[spec.count.off];
  if (spec.count.size === 'names') {   // no count byte: the list ends at the first empty name
    let n = 0; for (; n < (spec.count.maxSlots ?? 64); n++) { const { block, off } = spec.loc(n); const d = pages.get(block)?.data; if (!d || off + spec.len > 0x1000) break; const b = d[off + (spec.count.nameOff ?? 0)]; if (b === 0x00 || b === 0xff) break; }
    return n;
  }
  let n = 0; while (n < 32 && (pg[spec.count.off + (n >> 3)] >> (n & 7)) & 1) n++; return n;   // packed used-slot bitmap, 4 bytes = 32 groups (OEM max; byte 4 is separate)
}
function writeDM32List<T extends { src?: number }>(list: T[], spec: DM32ListSpec, pages: Map<number, { addr: number; data: Buffer }>,
  working: Map<number, Buffer>, encode: (orig: Buffer, item: T, i: number) => Buffer): void {
  const page = (b: number) => { if (!working.has(b)) { const p = pages.get(b); if (!p) return null; working.set(b, Buffer.from(p.data)); } return working.get(b)!; };
  const orig = (i: number) => { const { block, off } = spec.loc(i); const p = pages.get(block)?.data; return p && off + spec.len <= 0x1000 ? Buffer.from(p.subarray(off, off + spec.len)) : null; };
  const was = dm32ListCount(pages, spec);
  list.forEach((item, i) => {
    const { block, off } = spec.loc(i); const pg = page(block); if (!pg || off + spec.len > 0x1000) return;
    // The OEM re-writes each record's FIELDS into the slot's existing bytes (undecoded residue stays with the slot, it does
    // not move with the record) — so the baseline is always the destination slot; `src` matters only for the decoded fields
    // (the renderer builds each item from its own source record). A new item inside the old list gets the OEM template.
    const move = process.env.DM32_MOVE ?? spec.move ?? 'fields';
    let base: Buffer | null = typeof item.src === 'number' && item.src < 0 && i < was && spec.template ? (() => { const b = orig(i)!; spec.blank(b); spec.template!(b); return b; })()
      : move === 'record' && typeof item.src === 'number' && item.src >= 0 && item.src < was ? orig(item.src) : orig(i);
    if (!base) return;
    if (spec.onNew && typeof item.src === 'number' && item.src < 0) spec.onNew(base);
    const rec = encode(base, item, i);
    if (spec.onMoved && typeof item.src === 'number' && item.src >= 0 && item.src !== i) spec.onMoved(rec);
    rec.copy(pg, off, 0, spec.len);
  });
  for (let i = list.length; i < was; i++) {   // vacated tail slots → blank record (whole record, except channels: name only)
    const { block, off } = spec.loc(i); const pg = page(block); if (!pg || off + spec.len > 0x1000) continue;
    const r = Buffer.from(pg.subarray(off, off + spec.len)); spec.blank(r); r.copy(pg, off);
  }
  const cp = page(spec.count.block); if (!cp) return; const n = list.length;
  if (spec.count.size === 2) { cp[spec.count.off] = n & 0xff; cp[spec.count.off + 1] = (n >> 8) & 0xff; }
  else if (spec.count.size === 1) cp[spec.count.off] = n;
  else if (spec.count.size === 'names') { /* no count byte */ }
  else for (let k = 0; k < Math.max(n, was); k++) { const o = spec.count.off + (k >> 3); if (k < n) cp[o] |= 1 << (k & 7); else cp[o] &= ~(1 << (k & 7)); }
}

/** Re-encode every edited record into its 4 KB page (raw-baseline). Returns logical id -> new page bytes. */
export function buildDM32EditedPages(edits: DM32Edits, pages: Map<number, { addr: number; data: Buffer }>, enc: DM32Encoders): Map<number, Buffer> {
  const working = new Map<number, Buffer>();
  if (edits.settings) encodeDM32SettingsPages(pages, edits.settings, working);
  const put = <T>(list: T[] | undefined, loc: (r: T) => { block: number; off: number }, len: number, encode: (orig: Buffer, r: T) => Buffer) => {
    for (const r of list ?? []) {
      const { block, off } = loc(r);
      if (!pages.has(block)) continue;
      if (!working.has(block)) working.set(block, Buffer.from(pages.get(block)!.data));
      const pg = working.get(block)!;
      encode(pg.subarray(off, off + len), r).copy(pg, off, 0, len);
    }
  };
  const structural = (l?: Array<{ src?: number }>) => !!l && l.some((x) => 'src' in x);   // renderer sends the whole list with src
  if (structural(edits.channels)) writeDM32List(edits.channels!, DM32_LIST_SPECS.channels, pages, working, (o, c, i) => enc.channel(o, { ...c, num: i + 1 }));
  else put(edits.channels, (c) => channelLoc(c.num), DM32_CH_LEN, enc.channel);
  (edits.channels ?? []).forEach((c, i) => {   // talk-group link lives in block 0x42/0x43 (2 bytes/channel); flags come from the record's own link
    const num = structural(edits.channels) ? i + 1 : c.num;
    const tl = txContactLoc(num); const sl = typeof c.src === 'number' ? txContactLoc(c.src + 1) : tl;
    if (!pages.has(tl.block)) return;
    if (!working.has(tl.block)) working.set(tl.block, Buffer.from(pages.get(tl.block)!.data));
    const pg = working.get(tl.block)!; const srcB0 = pages.get(sl.block)?.data[sl.off] ?? pg[tl.off];
    const [b0, b1] = encodeTxContact(srcB0, c.txContact, isDigital(c.mode));
    pg[tl.off] = b0; pg[tl.off + 1] = b1;
  });
  if (structural(edits.zones)) writeDM32List(edits.zones!, DM32_LIST_SPECS.zones, pages, working, (o, z, i) => enc.zone(o, { ...z, index: i }));
  else put(edits.zones, (z) => zoneLoc(z.index), DM32_ZONE_LEN, enc.zone);
  if (structural(edits.scanLists)) writeDM32List(edits.scanLists!, DM32_LIST_SPECS.scanLists, pages, working, (o, x, i) => enc.scan(o, { ...x, index: i }));
  else put(edits.scanLists, (s) => scanlistLoc(s.index), DM32_SCAN_LEN, enc.scan);
  if (structural(edits.radioIds)) writeDM32List(edits.radioIds!, DM32_LIST_SPECS.radioIds, pages, working, (o, x, i) => enc.radioId(o, { ...x, index: i }));
  else put(edits.radioIds, (r) => radioIdLoc(r.index), DM32_RID_LEN, enc.radioId);
  put(edits.contacts, (c) => contactLoc(c.index), DM32_TG_LEN, enc.contact);
  if (edits.contacts?.length && pages.has(DM32_TGIDX_BLOCK)) {   // rebuild the radio's talk-group lookup index from the final table
    if (!working.has(DM32_TGIDX_BLOCK)) working.set(DM32_TGIDX_BLOCK, Buffer.from(pages.get(DM32_TGIDX_BLOCK)!.data));
    const idx = working.get(DM32_TGIDX_BLOCK)!; const used: { slot: number; name: string; id: number; typeByte: number }[] = [];
    const total = DM32_TG_PER_PAGE * 5;
    for (let sl = 0; sl < total; sl++) {
      const { block, off } = contactLoc(sl); const pg = working.get(block) ?? pages.get(block)?.data; if (!pg || off + DM32_TG_LEN > 0x1000) continue;
      const deleted = edits.contacts.some((c) => c.index === sl && c.deleted);
      const edited = edits.contacts.some((c) => c.index === sl && !c.deleted);
      if (deleted || nameEmpty(pg, off) || (!edited && dm32TgSlotFree(pages.get(DM32_TGIDX_BLOCK)!.data, sl))) continue;
      const r = parseDM32Contact(pg.subarray(off, off + DM32_TG_LEN), sl);
      used.push({ slot: sl, name: r.name, id: r.id, typeByte: pg[off + 0x14] });
    }
    rebuildDM32TgIndex(idx, used, total);
  }
  if (structural(edits.quickText)) writeDM32List(edits.quickText!, DM32_LIST_SPECS.quickText, pages, working, (o, x, i) => enc.quickText(o, { ...x, index: i }));
  else put(edits.quickText, (q) => quickTextLoc(q.index), DM32_QT_LEN, enc.quickText);
  if (structural(edits.rxGroups)) writeDM32List(edits.rxGroups!, DM32_LIST_SPECS.rxGroups, pages, working, (o, x, i) => enc.rxGroup(o, { ...x, index: i }));
  else put(edits.rxGroups, (g) => rxGroupLoc(g.index), DM32_RXG_LEN, enc.rxGroup);
  if (structural(edits.roamChannels)) writeDM32List(edits.roamChannels!, DM32_LIST_SPECS.roamChannels, pages, working, (o, c, i) => encodeDM32RoamChannel(o, { ...c, index: i }));
  else put(edits.roamChannels, (c) => roamChannelLoc(c.index), DM32_ROAMCH_LEN, encodeDM32RoamChannel);
  for (const sc of DM32_REC_SCREENS) {   // generic record screens
    const recs = edits.records?.[sc.key]; if (!recs || !pages.has(sc.block)) continue;
    const ls = DM32_REC_LIST_SPECS[sc.key];
    if (ls && structural(recs as Array<{ src?: number }>)) {   // OEM list semantics (count / shift / blank tail)
      const nameOff = sc.fields.find((f) => f.kind === 'ascii' || f.kind === 'utf16')?.off ?? 0;
      writeDM32List(recs as Array<Record<string, unknown> & { src?: number }>, {
        count: ls.countOff != null ? { block: sc.block, off: ls.countOff, size: 1 } : { block: sc.block, off: 0, size: 'names', nameOff, maxSlots: Math.floor((sc.endOff - sc.start) / sc.recordLen) },
        loc: (i) => ({ block: sc.block, off: sc.start + i * sc.recordLen }), len: sc.recordLen, blank: ls.blank, onNew: ls.onNew,
      }, pages, working, (o, r, i) => encodeDM32Record(o, sc.fields, (ls.idPlusOne ? { ...r, encId: i + 1 } : r) as any));
      continue;
    }
    if (!working.has(sc.block)) working.set(sc.block, Buffer.from(pages.get(sc.block)!.data));
    const pg = working.get(sc.block)!;
    const nameOff = sc.fields.find((f) => f.kind === 'ascii' || f.kind === 'utf16')?.off ?? 0;
    recs.forEach((r, i) => { const off = sc.start + i * sc.recordLen; if (off + sc.recordLen <= sc.endOff) encodeDM32Record(pg.subarray(off, off + sc.recordLen), sc.fields, r as any).copy(pg, off, 0, sc.recordLen); });
    if (sc.countOff != null) pg[sc.countOff] = recs.length;   // update the list's count header
    if ((sc as any).fixedCount) continue;   // fixed tables have no count header or terminator
    const endOff = sc.start + recs.length * sc.recordLen;   // terminate the list (empty name) if it shrank
    if (endOff + sc.recordLen <= sc.endOff && (pg[endOff + nameOff] !== 0x00 && pg[endOff + nameOff] !== 0xff)) pg[endOff + nameOff] = 0x00;
  }
  if (edits.zoneHeader && pages.has(DM32_ZONE_FIRST_BLOCK)) {
    if (!working.has(DM32_ZONE_FIRST_BLOCK)) working.set(DM32_ZONE_FIRST_BLOCK, Buffer.from(pages.get(DM32_ZONE_FIRST_BLOCK)!.data));
    const z = working.get(DM32_ZONE_FIRST_BLOCK)!, h = edits.zoneHeader;
    z[1] = h.chA & 0xff; z[3] = h.chB & 0xff; z[5] = h.zoneA & 0xff; z[7] = h.zoneB & 0xff;
  }
  if ((edits.vfoA || edits.vfoB) && pages.has(DM32_VFO_BLOCK)) {   // VFO A/B = tail of block 0x41
    if (!working.has(DM32_VFO_BLOCK)) working.set(DM32_VFO_BLOCK, Buffer.from(pages.get(DM32_VFO_BLOCK)!.data));
    const pg = working.get(DM32_VFO_BLOCK)!;
    if (edits.vfoA) encodeDM32Vfo(pg.subarray(DM32_VFO_A_OFF, DM32_VFO_A_OFF + DM32_CH_LEN), edits.vfoA).copy(pg, DM32_VFO_A_OFF, 0, DM32_CH_LEN);
    if (edits.vfoB) encodeDM32Vfo(pg.subarray(DM32_VFO_B_OFF, DM32_VFO_B_OFF + DM32_CH_LEN), edits.vfoB).copy(pg, DM32_VFO_B_OFF, 0, DM32_CH_LEN);
    [edits.vfoA, edits.vfoB].forEach((v, k) => {   // VFO TX Contact link (block 0x43 @0xFFA/0xFFC)
      if (!v || v.txContact === undefined || !pages.has(DM32_TXC_BLOCK_HI)) return;
      if (!working.has(DM32_TXC_BLOCK_HI)) working.set(DM32_TXC_BLOCK_HI, Buffer.from(pages.get(DM32_TXC_BLOCK_HI)!.data));
      const t = working.get(DM32_TXC_BLOCK_HI)!; const o = DM32_VFO_TXC_OFF[k];
      const [b0, b1] = encodeTxContact(t[o], v.txContact, isDigital(v.mode)); t[o] = b0; t[o + 1] = b1;
    });
  }
  return working;
}

export interface DM32Encoders {
  channel: (orig: Buffer, c: DM32Channel) => Buffer;
  zone: (orig: Buffer, z: DM32Zone) => Buffer;
  scan: (orig: Buffer, s: DM32ScanList) => Buffer;
  radioId: (orig: Buffer, r: DM32RadioId) => Buffer;
  contact: (orig: Buffer, c: DM32Contact) => Buffer;
  quickText: (orig: Buffer, q: DM32QuickText) => Buffer;
  rxGroup: (orig: Buffer, g: DM32RxGroup) => Buffer;
}

/**
 * Parse a saved DM-32 `.data` codeplug file (offline, no radio) into the same DM32Codeplug the radio
 * read produces. A radio read tags each page with its logical block id at +0xFFF, but a file SAVED from
 * the CPS (no radio) leaves those 0 — so we fall back to a fixed file-page→block layout (derived from a
 * tagged codeplug) when a page is untagged. Then we reuse every assembler.
 */
// Fixed file-page index -> logical block id (the .data layout is constant; derived from a tagged read).
const DM32_FILE_LAYOUT: Record<number, number> = {
  2: 0x2, 5: 0x4, 6: 0x67, 7: 0xa, 8: 0x11, 9: 0x65, 10: 0x66, 11: 0xf, 12: 0x3, 13: 0x10, 14: 0x6, 15: 0x42, 16: 0x43,
  17: 0x5c, 18: 0x5d, 19: 0x5e, 20: 0x5f, 21: 0x60, 22: 0x61, 23: 0x62, 24: 0x63, 25: 0x64,
  27: 0x0b,   // talk-group lookup index (file page 27 == radio block 0x0B, proven 2026-12-20)
  28: 0x44, 29: 0x45, 30: 0x46, 31: 0x47, 32: 0x48,
  33: 0x12, 34: 0x13, 35: 0x14, 36: 0x15, 37: 0x16, 38: 0x17, 39: 0x18, 40: 0x19, 41: 0x1a, 42: 0x1b, 43: 0x1c, 44: 0x1d,
  45: 0x1e, 46: 0x1f, 47: 0x20, 48: 0x21, 49: 0x22, 50: 0x23, 51: 0x24, 52: 0x25, 53: 0x26, 54: 0x27, 55: 0x28, 56: 0x29,
  57: 0x2a, 58: 0x2b, 59: 0x2c, 60: 0x2d, 61: 0x2e, 62: 0x2f, 63: 0x30, 64: 0x31, 65: 0x32, 66: 0x33, 67: 0x34, 68: 0x35,
  69: 0x36, 70: 0x37, 71: 0x38, 72: 0x39, 73: 0x3a, 74: 0x3b, 75: 0x3c, 76: 0x3d, 77: 0x3e, 78: 0x3f, 79: 0x40, 80: 0x41,
};
export function parseDM32Buffer(buf: Buffer): DM32Codeplug {
  const pages = new Map<number, { addr: number; data: Buffer }>();
  const npages = Math.floor(buf.length / DM32_PAGE);
  for (let i = 0; i < npages; i++) {
    const off = i * DM32_PAGE;
    const data = Buffer.from(buf.subarray(off, off + DM32_PAGE));
    const tag = data[0xfff];
    const lid = (tag !== 0x00 && tag !== 0xff) ? tag : DM32_FILE_LAYOUT[i];   // fall back to fixed layout for untagged (CPS-saved) files
    if (lid != null && lid !== 0x00 && lid !== 0xff && !pages.has(lid)) pages.set(lid, { addr: DM32_CFG_START + i * DM32_PAGE, data });
  }
  // file page 4 = the radio-info block the CPS read ('G'): Serial/Hardware/Firmware at +0x30/+0x40/+0x50
  return {
    model: 'Baofeng DM-32UV', firmware: '(file)', pages, radioInfo: buf.length >= 5 * DM32_PAGE ? parseDM32RadioInfo(buf.subarray(4 * DM32_PAGE, 4 * DM32_PAGE + 256)) : undefined,
    channels: assembleChannels(pages),
    zones: assembleZones(pages),
    scanLists: assembleScanLists(pages),
    radioIds: assembleRadioIds(pages),
    contacts: assembleContacts(pages),
    quickText: assembleQuickText(pages),
    rxGroups: assembleRxGroups(pages),
    settings: parseDM32SettingsPages(pages),
    ...assembleVfos(pages),
      roamChannels: assembleRoamChannels(pages), zoneHeader: parseDM32ZoneHeader(pages),
      records: assembleRecScreens(pages),
  };
}

/** Channel N (1-based) -> its logical block id + byte offset within that 4 KB page. */
export function channelLoc(n: number): { block: number; off: number } {
  if (n <= 84) return { block: DM32_CH_FIRST_BLOCK, off: DM32_CH_BLOCK0_HEADER + (n - 1) * DM32_CH_LEN };
  const block = DM32_CH_FIRST_BLOCK + 1 + Math.floor((n - 85) / 85);
  return { block, off: ((n - 85) % 85) * DM32_CH_LEN };
}

/** Assemble the channel list from the logical-block pages (block 0x12 carries a uint16 count @0). */
export function assembleChannels(pages: Map<number, { addr: number; data: Buffer }>): DM32Channel[] {
  const b0 = pages.get(DM32_CH_FIRST_BLOCK);
  if (!b0) return [];
  const count = b0.data[0] | (b0.data[1] << 8);
  const out: DM32Channel[] = [];
  for (let n = 1; n <= count; n++) {
    const loc = channelLoc(n);
    const pg = pages.get(loc.block);
    if (!pg) break;
    const rec = pg.data.subarray(loc.off, loc.off + DM32_CH_LEN);
    if (rec.length < DM32_CH_LEN) break;
    const ch = parseDM32Channel(rec, n);
    const tl = txContactLoc(n); const tpg = pages.get(tl.block);           // talk-group link (blocks 0x42/0x43)
    if (tpg) ch.txContact = decodeTxContact(tpg.data[tl.off], tpg.data[tl.off + 1]);
    out.push(ch);
  }
  return out;
}

// ---- location helpers (slot index -> logical block + byte offset within its 4 KB page) ----
export function zoneLoc(s: number): { block: number; off: number } { return { block: DM32_ZONE_FIRST_BLOCK + Math.floor(s / DM32_ZONE_PER_PAGE), off: DM32_ZONE_HEADER + (s % DM32_ZONE_PER_PAGE) * DM32_ZONE_LEN }; }
export function scanlistLoc(s: number): { block: number; off: number } { return { block: DM32_SCAN_BLOCK, off: DM32_SCAN_FIRST + s * DM32_SCAN_LEN }; }
export function radioIdLoc(s: number): { block: number; off: number } { return { block: DM32_RID_BLOCK, off: DM32_RID_HEADER + s * DM32_RID_LEN }; }
export function contactLoc(s: number): { block: number; off: number } { return { block: DM32_TG_FIRST_BLOCK + Math.floor(s / DM32_TG_PER_PAGE), off: DM32_TG_FIRST + (s % DM32_TG_PER_PAGE) * DM32_TG_LEN }; }
export function quickTextLoc(s: number): { block: number; off: number } { return { block: DM32_QT_BLOCK, off: DM32_QT_FIRST + s * DM32_QT_LEN }; }
export function rxGroupLoc(s: number): { block: number; off: number } { return { block: DM32_RXG_BLOCK, off: DM32_RXG_FIRST + s * DM32_RXG_LEN }; }

const nameEmpty = (b: Buffer, o: number) => b[o] === 0x00 || b[o] === 0xff;

export function assembleZones(pages: Map<number, { addr: number; data: Buffer }>): DM32Zone[] {
  const out: DM32Zone[] = [];
  for (let s = 0; s < DM32_ZONE_PER_PAGE * 9; s++) {
    const { block, off } = zoneLoc(s); const pg = pages.get(block); if (!pg) break;
    if (off + DM32_ZONE_LEN > 0x1000 || nameEmpty(pg.data, off)) { if (s % DM32_ZONE_PER_PAGE === 0) continue; break; }
    out.push(parseDM32Zone(pg.data.subarray(off, off + DM32_ZONE_LEN), s));
  }
  return out;
}
export function assembleScanLists(pages: Map<number, { addr: number; data: Buffer }>): DM32ScanList[] {
  const pg = pages.get(DM32_SCAN_BLOCK); if (!pg) return [];
  const count = pg.data[0]; const out: DM32ScanList[] = [];
  for (let s = 0; s < count && s < 50; s++) { const { off } = scanlistLoc(s); out.push(parseDM32ScanList(pg.data.subarray(off, off + DM32_SCAN_LEN), s)); }
  return out;
}
export function assembleRadioIds(pages: Map<number, { addr: number; data: Buffer }>): DM32RadioId[] {
  const pg = pages.get(DM32_RID_BLOCK); if (!pg) return [];
  const count = pg.data[0]; const out: DM32RadioId[] = [];
  for (let s = 0; s < count && s < 64; s++) { const { off } = radioIdLoc(s); out.push(parseDM32RadioId(pg.data.subarray(off, off + DM32_RID_LEN), s)); }
  return out;
}
export function assembleQuickText(pages: Map<number, { addr: number; data: Buffer }>): DM32QuickText[] {
  const pg = pages.get(DM32_QT_BLOCK); if (!pg) return [];
  const count = pg.data[0]; const out: DM32QuickText[] = [];
  for (let s = 0; s < count && s < 50; s++) { const { off } = quickTextLoc(s); if (off + DM32_QT_LEN > 0x1000) break; out.push(parseDM32QuickText(pg.data.subarray(off, off + DM32_QT_LEN), s)); }
  return out;
}
export function assembleRxGroups(pages: Map<number, { addr: number; data: Buffer }>): DM32RxGroup[] {
  const pg = pages.get(DM32_RXG_BLOCK); if (!pg) return [];
  const count = dm32ListCount(pages, DM32_LIST_SPECS.rxGroups); const out: DM32RxGroup[] = [];   // [0..] = packed used-slot BITMAP (OEM), not a count
  for (let s = 0; s < count && s < 76; s++) { const { off } = rxGroupLoc(s); if (off + DM32_RXG_LEN > 0x1000) break; out.push(parseDM32RxGroup(pg.data.subarray(off, off + DM32_RXG_LEN), s)); }
  return out;
}
export function assembleContacts(pages: Map<number, { addr: number; data: Buffer }>): DM32Contact[] {
  const out: DM32Contact[] = [];
  for (let s = 0; s < DM32_TG_PER_PAGE * 5; s++) {
    const { block, off } = contactLoc(s); const pg = pages.get(block); if (!pg) break;
    if (off + DM32_TG_LEN > 0x1000) { continue; }
    if (nameEmpty(pg.data, off)) continue;      // skip empty slots (collect all real contacts)
    if (dm32TgSlotFree(pages.get(DM32_TGIDX_BLOCK)?.data, s)) continue;   // OEM marks freed slots in block 0x0B (its Import leaves stale names behind)
    out.push(parseDM32Contact(pg.data.subarray(off, off + DM32_TG_LEN), s));
  }
  return out;
}
