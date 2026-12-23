// Retevis RT97S GMRS repeater serial protocol. Ported from CHIRP chirp/drivers/retevis_rt97s.py (GPL).
// 9600 8N1. Enter: "PROGRAM"->0x06, 0x02->8B ident ("P3118..."), 0x06->0x06, 0x07->0x4E.
// Read block: 'R'+addr(BE u16)+0x10 -> 'W'+addr+0x10+16B+checksum. Write: 'W'+addr+0x10+16B+checksum -> 0x06.
// Exit: 'E' after a read and after a write (OEM SendFailStr). Every step retried like the OEM (15 × 600 ms).
// Read/write = 0x000–0x33F only, like the OEM RetevisCps.

import { SerialPort } from 'serialport';
import { RT97_MEM_SIZE, RT97_OEM_LEN, rt97Checksum } from '../codeplug/rt97.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const RT97_BAUD = 9600;
export const RT97_BLOCK = 0x10;
export const RT97_WRITE_RANGES: [number, number][] = [[0x0000, RT97_OEM_LEN]];  // = the OEM write (52 blocks); calibration 0x350+ never touched

export class RT97Session {
  private port: SerialPort;
  private buf: Buffer = Buffer.alloc(0);
  private constructor(port: SerialPort) { this.port = port; this.port.on('data', (d: Buffer) => { this.buf = Buffer.concat([this.buf, d]); }); }

  static open(path: string): Promise<RT97Session> {
    return new Promise((resolve, reject) => {
      const port = new SerialPort({ path, baudRate: RT97_BAUD, dataBits: 8, parity: 'none', stopBits: 1, rtscts: false, autoOpen: false });
      port.open((err) => (err ? reject(err) : resolve(new RT97Session(port))));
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

  // = the OEM SendPageData: send, wait up to 600 ms (30 × 20 ms) for the expected reply, resend — 15 tries. The repeater
  // ignores a command while it is still leaving a previous session, so a single try failed a Write right after a Read.
  private async step(out: Buffer, n: number, ok: (r: Buffer) => boolean, what: string): Promise<Buffer> {
    for (let t = 0; t < 15; t++) {
      this.flush(); this.port.write(out); await this.drain();
      try { const r = await this.readN(n, 600); if (ok(r)) return r; } catch { /* no reply — resend */ }
      await sleep(20);
    }
    throw new Error(`RT97 did not answer (${what})`);
  }
  async enter(): Promise<string> {
    await sleep(100);   // OEM: Task.Delay(100) after opening the port
    await this.step(Buffer.from('PROGRAM', 'ascii'), 1, (r) => r[0] === 0x06, 'PROGRAM');
    const ident = await this.step(Buffer.from([0x02]), 8, (r) => r.length >= 8, 'ident');
    if (!ident.subarray(0, 5).equals(Buffer.from('P3118', 'ascii'))) throw new Error(`RT97 ident failed: ${ident.toString('latin1')}`);
    await this.step(Buffer.from([0x06]), 1, (r) => r[0] === 0x06, 'ack');
    await this.step(Buffer.from([0x07]), 1, (r) => r[0] === 0x4e, '0x07');
    return ident.toString('latin1').replace(/\0+$/, '').trim();
  }
  // OEM SendFailStr: 'E' (0x45) then 100 ms, after a read AND after a write (ChiErDa_ReadAndWrite.Write → SendFailStr on success).
  async exit(): Promise<void> { this.port.write(Buffer.from('E', 'ascii')); await this.drain(); await sleep(100); }

  async readBlock(addr: number): Promise<Buffer> {
    const cmd = Buffer.from([0x52 /* R */, (addr >> 8) & 0xff, addr & 0xff, RT97_BLOCK]);
    const resp = await this.step(cmd, 4 + RT97_BLOCK + 1, (r) => r[0] === 0x57 && ((r[1] << 8) | r[2]) === addr && r[3] === RT97_BLOCK && rt97Checksum(r.subarray(4, 4 + RT97_BLOCK)) === r[4 + RT97_BLOCK], `read @0x${addr.toString(16)}`);
    return Buffer.from(resp.subarray(4, 4 + RT97_BLOCK));
  }
  async writeBlock(addr: number, data: Buffer): Promise<void> {
    const cmd = Buffer.from([0x57 /* W */, (addr >> 8) & 0xff, addr & 0xff, RT97_BLOCK]);
    await this.step(Buffer.concat([cmd, data, Buffer.from([rt97Checksum(data)])]), 1, (r) => r[0] === 0x06, `write @0x${addr.toString(16)}`);
  }

  async download(progress?: (done: number, total: number) => void): Promise<Buffer> {
    await this.enter();
    const img = Buffer.alloc(RT97_MEM_SIZE, 0xff);
    for (let addr = 0; addr < RT97_OEM_LEN; addr += RT97_BLOCK) { (await this.readBlock(addr)).copy(img, addr); progress?.(addr + RT97_BLOCK, RT97_OEM_LEN); }   // OEM read set: 0x000–0x33F only
    await this.exit();
    return img;
  }
  async upload(img: Buffer, progress?: (done: number, total: number) => void): Promise<void> {
    await this.enter();
    const blocks: number[] = [];
    for (const [s, e] of RT97_WRITE_RANGES) for (let a = s; a < e; a += RT97_BLOCK) blocks.push(a);
    for (let i = 0; i < blocks.length; i++) { await this.writeBlock(blocks[i], img.subarray(blocks[i], blocks[i] + RT97_BLOCK)); progress?.(i + 1, blocks.length); }
    await this.exit();   // the OEM sends 'E' after a write too (SendFailStr)
  }
  async close(): Promise<void> { await new Promise<void>((r) => this.port.close(() => r())); }
}
