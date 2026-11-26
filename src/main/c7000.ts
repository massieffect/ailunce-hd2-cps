// TYT HR_C7000 serial protocol — the older Ailunce HD2 (V1, firmware V2.x, ".tw" CPS).
// Reverse-engineered from the V1.10 CPS binary + fenfir's hd2_infodump + qdmr issue #411.
// READ path only here (write is a separate, deliberate step with brick risk).
//
// Wire facts:
//  - 120000 baud 8N1, no flow control, RTS+DTR high. (115200 is TOO SLOW — radio UART runs fast.)
//  - Session: drain boot log, send ASCII "GetVer" (reply contains "HD"), read frames, ASCII "END" to close.
//  - NEVER send "SLC7000" — it drops the radio into a continuous debug console that drowns the protocol.
//  - Request (11B): 68 <b1> 00 01 <pct> <csum> <size_lo> <size_hi> <addr_lo> <addr_hi> 10
//  - Response: echo of req[0..9] (byte2=0x02 for 0x31), then payload, then 0x10. payload = resp[10..-1].
//  - Banks: 0x0F "small" size 0x80, addr = byte address.  0x31 "large" size 0x400, addr = 1024-byte block index.

import { SerialPort } from 'serialport';

const FRAME_START = 0x68;
const FRAME_END = 0x10;
export const C7000_BAUD = 120000;

export function c7000Checksum(addr: number, size: number, b1: number): number {
  if (b1 === 0x31) return (0xff - (0x15 + ((addr - 0x88) >> 8))) & 0xff;
  return (0xff - (0x10 + ((addr >> 8) & 0xff) + (((addr & 0xff) + size - 1) >> 7))) & 0xff;
}

function buildCmd(b1: number, addr: number, size: number): Buffer {
  return Buffer.from([
    FRAME_START, b1, 0x00, 0x01, 0x00, c7000Checksum(addr, size, b1),
    size & 0xff, (size >> 8) & 0xff, addr & 0xff, (addr >> 8) & 0xff, FRAME_END,
  ]);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class C7000Session {
  private port: SerialPort;
  private buf: Buffer = Buffer.alloc(0);

  private constructor(port: SerialPort) {
    this.port = port;
    this.port.on('data', (d: Buffer) => { this.buf = Buffer.concat([this.buf, d]); });
  }

  static open(path: string): Promise<C7000Session> {
    return new Promise((resolve, reject) => {
      const port = new SerialPort({ path, baudRate: C7000_BAUD, dataBits: 8, parity: 'none', stopBits: 1, rtscts: false, autoOpen: false });
      port.open((err) => err ? reject(err) : resolve(new C7000Session(port)));
    });
  }

  private setSignals(o: { dtr: boolean; rts: boolean }): Promise<void> {
    return new Promise((r) => this.port.set(o, () => r()));
  }
  private drain(): Promise<void> { return new Promise((r) => this.port.drain(() => r())); }

  /** Open the session: raise RTS/DTR, drain the boot log, confirm the radio with GetVer. */
  async begin(): Promise<string> {
    await this.setSignals({ dtr: true, rts: true });
    await sleep(200);
    // Clear any leftover debug mode, reboot clean, then drain the boot log until quiet.
    this.port.write(Buffer.from('END', 'ascii')); await this.drain();
    let lastLen = -1, lastChange = Date.now();
    const start = Date.now();
    while (Date.now() - lastChange < 1000 && Date.now() - start < 10000) {
      if (this.buf.length !== lastLen) { lastLen = this.buf.length; lastChange = Date.now(); }
      await sleep(100);
    }
    // GetVer, retried — the radio may still be finishing a reboot (END reboots it).
    let ver = '';
    for (let attempt = 0; attempt < 6; attempt++) {
      this.buf = Buffer.alloc(0);
      this.port.write(Buffer.from('GetVer', 'ascii')); await this.drain();
      await sleep(350);
      ver = this.buf.toString('latin1').replace(/[^\x20-\x7e]/g, '');
      if (/HD/.test(ver)) { this.buf = Buffer.alloc(0); return ver; }
      await sleep(700); // let the boot finish, then try again
    }
    throw new Error(`no HD2 (V1) radio on this port — GetVer said "${ver.slice(0, 40)}". Is it the older HD2, powered on?`);
  }

  /** Read one frame of `size` bytes from bank `b1` at `addr`, with retries. Returns the payload. */
  async read(b1: number, addr: number, size: number): Promise<Buffer | null> {
    const expected = 10 + size + 1;
    const cmd = buildCmd(b1, addr, size);
    for (let attempt = 0; attempt < 6; attempt++) {
      this.buf = Buffer.alloc(0);
      this.port.write(cmd); await this.drain();
      await sleep((expected * 10) / 119200 * 1000 + 100); // wait out the transmission before reading (macOS)
      let waited = 0;
      while (this.buf.length < expected && waited < 1000) { await sleep(40); waited += 40; }
      // locate the response frame (echoes size + addr, ends in 0x10)
      for (let i = 0; i + expected <= this.buf.length; i++) {
        if (this.buf[i] === FRAME_START && this.buf[i + 1] === b1 && this.buf[i + expected - 1] === FRAME_END
          && this.buf[i + 6] === (size & 0xff) && this.buf[i + 7] === ((size >> 8) & 0xff)
          && this.buf[i + 8] === (addr & 0xff) && this.buf[i + 9] === ((addr >> 8) & 0xff)) {
          return this.buf.subarray(i + 10, i + 10 + size);
        }
      }
    }
    return null;
  }

  /** small bank (0x0F), 128-byte reads at a byte address. */
  readSmall(addr: number): Promise<Buffer | null> { return this.read(0x0f, addr, 0x80); }
  /** large bank (0x31), one 1024-byte block by block index. */
  readBlock(blockIdx: number): Promise<Buffer | null> { return this.read(0x31, blockIdx, 0x400); }

  /**
   * Write one frame to bank `b1` at `addr`. 0x0F small writes carry 128 bytes at a byte address;
   * 0x31 bulk writes carry 4096 bytes (four 1024-byte blocks) at a 4-aligned block index.
   * Returns true if the radio acknowledged. Does NOT commit — call end() to reboot/commit.
   */
  async write(b1: number, addr: number, data: Buffer, progress = 0x00): Promise<boolean> {
    const size = data.length;
    const b5 = b1 === 0x31 ? 0x31 : 0x00;
    const header = Buffer.from([
      FRAME_START, b1, 0x01, 0x01, progress & 0xff, b5,
      size & 0xff, (size >> 8) & 0xff, addr & 0xff, (addr >> 8) & 0xff,
    ]);
    const frame = Buffer.concat([header, data, Buffer.from([FRAME_END])]);
    const settle = b1 === 0x31 ? 300 : 50;
    const waitMs = (frame.length * 10) / 119200 * 1000 + settle + 100;
    for (let attempt = 0; attempt < 3; attempt++) {
      this.buf = Buffer.alloc(0);
      this.port.write(frame); await this.drain();
      await sleep(waitMs);
      let waited = 0;
      while (this.buf.length < 11 && waited < 2000) { await sleep(40); waited += 40; }
      // ack: 0x68 .. 0x10, echoing the address at bytes 8/9 (lenient, per the reference tool)
      for (let i = 0; i + 11 <= this.buf.length; i++) {
        if (this.buf[i] === FRAME_START && this.buf[i + 10] === FRAME_END
          && this.buf[i + 8] === (addr & 0xff) && this.buf[i + 9] === ((addr >> 8) & 0xff)) return true;
      }
    }
    return false;
  }

  /** small bank (0x0F): write 128 bytes at a byte address. `progress` is the cosmetic byte[4] the radio echoes. */
  writeSmall(addr: number, data128: Buffer, progress = 0): Promise<boolean> { return this.write(0x0f, addr, data128, progress); }
  /** large bank (0x31): write 4096 bytes (4 blocks) at a 4-aligned block index. */
  writeBulk(blockAddr: number, data4096: Buffer): Promise<boolean> { return this.write(0x31, blockAddr, data4096); }

  /**
   * 0x0F write-enable + set-clock GATE. Must be sent once after begin() and before any config-partition
   * (0x0F) writes, or the radio ACKs the writes but drops them on the end()/reboot (this is the "RCDB"
   * write gate — matches the firmware RE and the stock CPS capture). It also sets the radio clock to
   * `when` (the CPS "Update the Radio system time" step). Frame (16 bytes), each field a u16 little-endian:
   *   68 0f 05 <year> <month> <day> <hour> <min> <sec> 10
   * The radio echoes the frame back as the ack. Returns true once the echo is seen.
   */
  async writeEnable(when = new Date()): Promise<boolean> {
    const u16 = (n: number) => [n & 0xff, (n >> 8) & 0xff];
    const frame = Buffer.from([
      FRAME_START, 0x0f, 0x05,
      ...u16(when.getFullYear()), ...u16(when.getMonth() + 1), ...u16(when.getDate()),
      ...u16(when.getHours()), ...u16(when.getMinutes()), ...u16(when.getSeconds()),
      FRAME_END,
    ]);
    for (let attempt = 0; attempt < 3; attempt++) {
      this.buf = Buffer.alloc(0);
      this.port.write(frame); await this.drain();
      await sleep(200);
      let waited = 0;
      while (this.buf.length < frame.length && waited < 1500) { await sleep(40); waited += 40; }
      for (let i = 0; i + 3 <= this.buf.length; i++) {
        if (this.buf[i] === FRAME_START && this.buf[i + 1] === 0x0f && this.buf[i + 2] === 0x05) { this.buf = Buffer.alloc(0); return true; }
      }
    }
    return false;
  }

  async end(): Promise<void> {
    this.port.write(Buffer.from('END', 'ascii')); await this.drain();
    await new Promise<void>((r) => this.port.close(() => r()));
  }
}
