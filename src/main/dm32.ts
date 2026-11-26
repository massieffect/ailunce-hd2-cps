// Baofeng DM-32UV (DP570UV) USB serial protocol. Ported from infamy/DM32-Protocol-Spec (real OEM-CPS
// capture) + insideTheFlux/dm32uv-tools dm32_read.py. 115200 8N1, no checksums. See tools/DM32_FORMAT.md.
//
// Reads/writes whole 4 KB pages. The main-config region is 200 pages at flash 0x001000..0x0C8FFF; each
// page's byte at +0xFFF is a LOGICAL BLOCK ID (channels = 0x12..0x41). We read every page, index it by
// its logical id, then the codec assembles records. Writes send back a whole 4 KB page to its physical
// address. SAFETY: we refuse to write the calibration page (logical id 0x02).

import { SerialPort } from 'serialport';
import { parseDM32Channel, type DM32Channel, DM32_CH_LEN, DM32_CH_FIRST_BLOCK, DM32_CH_LAST_BLOCK, DM32_CH_BLOCK0_HEADER } from '../codeplug/dm32.js';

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
  pages: Map<number, { addr: number; data: Buffer }>;   // logical block id -> physical page + its 4 KB bytes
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
  async connect(): Promise<{ model: string; firmware: string }> {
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
    // enter PROGRAM mode (10 ms apart)
    this.write([0xff, 0xff, 0xff, 0xff, 0x0c, ...Buffer.from('PROGRAM', 'ascii')]); await this.drain(); await sleep(10);
    const a1 = await this.readN(1, 1000); if (a1[0] !== 0x06) throw new Error('PROGRAM not acked');
    this.write([0x02]); await this.drain(); await sleep(10);
    const ff = await this.readN(8, 1000); if (!ff.every((x) => x === 0xff)) throw new Error('PROGRAM step2 fail');
    this.write([0x06]); await this.drain(); await sleep(10);
    const a3 = await this.readN(1, 1000); if (a3[0] !== 0x06) throw new Error('PROGRAM step3 fail');
    return { model, firmware };
  }

  /** V-frame query: 56 00 00 00 <id> -> 56 <id> <len> + len bytes. */
  private async vframe(id: number): Promise<Buffer> {
    this.flush();
    this.write([0x56, 0x00, 0x00, 0x00, id]); await this.drain(); await sleep(50);
    const hdr = await this.readN(3, 1000);
    if (hdr[0] !== 0x56) throw new Error(`vframe ${id} bad hdr`);
    return this.readN(hdr[2], 2000);
  }

  /** Read one 4 KB page at a 4 KB-aligned flash address. */
  async readPage(addr: number): Promise<Buffer> {
    this.flush();
    this.write([0x52, addr & 0xff, (addr >> 8) & 0xff, (addr >> 16) & 0xff, DM32_PAGE & 0xff, (DM32_PAGE >> 8) & 0xff]);
    await this.drain();
    const hdr = await this.readN(6, 3000);
    if (hdr[0] !== 0x57) throw new Error(`read bad hdr @0x${addr.toString(16)}: ${hdr.toString('hex')}`);
    const got = hdr[4] | (hdr[5] << 8);
    const data = await this.readN(got, 5000);
    await sleep(30);
    return data;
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

  async disconnect(): Promise<void> { await new Promise<void>((r) => this.port.close(() => r())); }

  /** Read the whole main-config region, index pages by logical id, assemble channels. */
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
    const channels = assembleChannels(pages);
    return { model, firmware, channels, pages };
  }

  /** Write edited channels: rebuild each affected 4 KB channel page from its baseline + edits, write it back. */
  async upload(edited: DM32Channel[], pages: Map<number, { addr: number; data: Buffer }>, encode: (orig: Buffer, c: DM32Channel) => Buffer, progress?: (done: number, total: number) => void): Promise<number> {
    // group edits by their channel page (logical block) so each 4 KB page is written once
    const dirtyPages = new Set<number>();
    const byNum = new Map(edited.map((c) => [c.num, c]));
    const working = new Map<number, Buffer>();   // logical id -> mutable page copy
    for (const [lid, pg] of pages) if (lid >= DM32_CH_FIRST_BLOCK && lid <= DM32_CH_LAST_BLOCK) working.set(lid, Buffer.from(pg.data));
    for (const c of edited) {
      const loc = channelLoc(c.num);
      const pg = working.get(loc.block);
      if (!pg) continue;
      encode(pg.subarray(loc.off, loc.off + DM32_CH_LEN), byNum.get(c.num)!).copy(pg, loc.off);
      dirtyPages.add(loc.block);
    }
    let wrote = 0;
    const list = [...dirtyPages];
    for (let i = 0; i < list.length; i++) {
      const lid = list[i]; const pg = pages.get(lid)!; const data = working.get(lid)!;
      await this.writePage(pg.addr, data);
      pages.set(lid, { addr: pg.addr, data: Buffer.from(data) });   // refresh baseline
      wrote++; progress?.(i + 1, list.length);
    }
    return wrote;
  }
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
    out.push(parseDM32Channel(rec, n));
  }
  return out;
}
