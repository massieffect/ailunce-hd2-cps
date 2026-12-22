// Retevis RT97S GMRS repeater serial protocol. Ported from CHIRP chirp/drivers/retevis_rt97s.py (GPL).
// 9600 8N1. Enter: "PROGRAM"->0x06, 0x02->8B ident ("P3118..."), 0x06->0x06, 0x07->0x4E.
// Read block: 'R'+addr(BE u16)+0x10 -> 'W'+addr+0x10+16B+checksum. Write: 'W'+addr+0x10+16B+checksum -> 0x06.
// Exit: 'E' after a read (the OEM sends none after a write). Read/write = 0x000–0x33F only, like the OEM RetevisCps.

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

  async enter(): Promise<string> {
    this.flush();
    this.port.write(Buffer.from('PROGRAM', 'ascii')); await this.drain();
    if ((await this.readN(1, 2000))[0] !== 0x06) throw new Error('RT97 refused programming mode');
    this.port.write(Buffer.from([0x02])); await this.drain();
    const ident = await this.readN(8, 2000);
    if (!ident.subarray(0, 5).equals(Buffer.from('P3118', 'ascii'))) throw new Error(`RT97 ident failed: ${ident.toString('latin1')}`);
    this.port.write(Buffer.from([0x06])); await this.drain();
    if ((await this.readN(1, 2000))[0] !== 0x06) throw new Error('RT97 refused programming mode (ack2)');
    this.port.write(Buffer.from([0x07])); await this.drain();
    if ((await this.readN(1, 2000))[0] !== 0x4e) throw new Error('RT97 refused programming mode (0x4E)');
    return ident.toString('latin1').replace(/\0+$/, '').trim();
  }
  async exit(): Promise<void> { this.port.write(Buffer.from('E', 'ascii')); await this.drain(); }

  async readBlock(addr: number): Promise<Buffer> {
    const cmd = Buffer.from([0x52 /* R */, (addr >> 8) & 0xff, addr & 0xff, RT97_BLOCK]);
    this.flush(); this.port.write(cmd); await this.drain();
    const resp = await this.readN(4 + RT97_BLOCK + 1, 2000);
    if (resp[0] !== 0x57 /* W */ || ((resp[1] << 8) | resp[2]) !== addr || resp[3] !== RT97_BLOCK) throw new Error(`RT97 no block @0x${addr.toString(16)}`);
    const data = resp.subarray(4, 4 + RT97_BLOCK);
    if (rt97Checksum(data) !== resp[4 + RT97_BLOCK]) throw new Error(`RT97 bad checksum @0x${addr.toString(16)}`);
    return Buffer.from(data);
  }
  async writeBlock(addr: number, data: Buffer): Promise<void> {
    const cmd = Buffer.from([0x57 /* W */, (addr >> 8) & 0xff, addr & 0xff, RT97_BLOCK]);
    this.port.write(Buffer.concat([cmd, data, Buffer.from([rt97Checksum(data)])])); await this.drain();
    if ((await this.readN(1, 2000))[0] !== 0x06) throw new Error(`RT97 refused block @0x${addr.toString(16)}`);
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
    // the OEM sends no 'E' after a write (only after a read) — copy it
  }
  async close(): Promise<void> { await new Promise<void>((r) => this.port.close(() => r())); }
}
