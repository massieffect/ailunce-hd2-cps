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

import { FRAME_START, FRAME_END, c7000Checksum, buildCmd, buildFreqsetWrite, FREQSET_WRITE_HEAD } from '../protocol/c7000frame.js';
export { c7000Checksum };
export const C7000_BAUD = 120000;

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
  /** OEM-style resume (the OEM's Read Contacts sends no END/GetVer — it goes straight to block reads, which is what works
   *  right after a Write Contacts, when the radio does not answer GetVer). Returns false if the radio does not answer. */
  async beginQuiet(probeBlock: number): Promise<boolean> {
    await this.setSignals({ dtr: true, rts: true });
    await sleep(200); this.buf = Buffer.alloc(0);
    return (await this.read(0x31, probeBlock, 0x400)) !== null;
  }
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
  /** FreqSet table: bank 0x0D, address 0, 16 bytes (OEM V1.10 Read, captured 2026-12-20: `68 0d 00 01 00 ef 10 00 00 00 10`). */
  readFreqset(): Promise<Buffer | null> { return this.read(0x0d, 0, 0x10); }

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
    // Poll for the ack instead of sleeping a fixed settle time: the radio acks a 4 KB 0x31 chunk ~0.44 s after the frame
    // (OEM capture 2026-12-20); the old fixed ~0.75 s wait made an address-book write take ~10 min.
    const txMs = (frame.length * 10) / 119200 * 1000;
    for (let attempt = 0; attempt < 3; attempt++) {
      this.buf = Buffer.alloc(0);
      this.port.write(frame); await this.drain();
      await sleep(Math.min(txMs, 50));
      let waited = 0;
      while (this.buf.length < 11 && waited < 3000) { await sleep(20); waited += 20; }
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
   * PowerOn Logo (boot picture) — 160×128 RGB565 little-endian, rows top-down = 40960 bytes = 40 × 1024-byte blocks at
   * bank 0x31 blocks 0x1DD0–0x1DF7 (between the contacts region and quick text). CAPTURED from the OEM V1.10 frmLOGO on his
   * radio 2026-12-20: Read = 40 block reads 0x1DD0…0x1DF7; Write = 10 bulk frames `68 31 01 01 [10·k%] 31 00 10 [blk]` +
   * 4096 bytes + `10` at 0x1DD0, 0x1DD4 … 0x1DF4 — no session frames, no END. (The old region scan never looked there.)
   */
  static readonly LOGO_W = 160;
  static readonly LOGO_H = 128;
  static readonly LOGO_BLOCK = 0x1dd0;
  static readonly LOGO_BLOCKS = 40;              // 40 × 1024 = 40960 = 160·128·2
  static readonly LOGO_BYTES = 40 * 1024;

  async readLogo(progress?: (done: number, total: number) => void): Promise<Buffer> {
    const parts: Buffer[] = [];
    for (let i = 0; i < C7000Session.LOGO_BLOCKS; i++) {
      const b = await this.readBlock(C7000Session.LOGO_BLOCK + i);
      if (!b) throw new Error(`logo read failed at block 0x${(C7000Session.LOGO_BLOCK + i).toString(16)}`);
      parts.push(b); progress?.(i + 1, C7000Session.LOGO_BLOCKS);
    }
    return Buffer.concat(parts);
  }

  /** Write the 40960-byte logo exactly as the OEM does (10 × 4 KB, progress byte 10…100). */
  async writeLogo(data: Buffer, progress?: (done: number, total: number) => void): Promise<boolean> {
    if (data.length !== C7000Session.LOGO_BYTES)
      throw new Error(`logo must be ${C7000Session.LOGO_BYTES} bytes (160×128 RGB565), got ${data.length}`);
    for (let k = 0; k < C7000Session.LOGO_BLOCKS / 4; k++) {
      const ok = await this.write(0x31, C7000Session.LOGO_BLOCK + k * 4, data.subarray(k * 4096, (k + 1) * 4096), (k + 1) * 10);
      if (!ok) return false;
      progress?.(k + 1, C7000Session.LOGO_BLOCKS / 4);
    }
    return true;
  }

  /**
   * 0x0F write-enable + set-clock GATE. Must be sent once after begin() and before any config-partition
   * (0x0F) writes, or the radio ACKs the writes but drops them on the end()/reboot (this is the "RCDB"
   * write gate — matches the firmware RE and the stock CPS capture). It also sets the radio clock to
   * `when` (the CPS "Update the Radio system time" step). Frame (16 bytes), each field a u16 little-endian:
   *   68 0f 05 <year> <month> <day> <hour> <min> <sec> 10
   * The radio echoes the frame back as the ack. Returns true once the echo is seen.
   */
  /** Address-book write session (OEM V1.10 Write Contacts, captured 2026-12-20): `68 31 07 01 00 31 00 00 00 00` (echoed),
   *  then `68 31 07 02 00 31 00 00 00 00` (answered `68 31 08 02 …`). No GetVer/END around it in the OEM capture. */
  async addrBookWriteBegin(): Promise<boolean> {
    for (const [step, reply] of [[0x01, 0x07], [0x02, 0x08]] as const) {
      const frame = Buffer.from([FRAME_START, 0x31, 0x07, step, 0x00, 0x31, 0x00, 0x00, 0x00, 0x00]);
      let ok = false;
      for (let attempt = 0; attempt < 3 && !ok; attempt++) {
        this.buf = Buffer.alloc(0);
        this.port.write(frame); await this.drain();
        let waited = 0;
        while (this.buf.length < 10 && waited < 1500) { await sleep(20); waited += 20; }
        for (let i = 0; i + 4 <= this.buf.length; i++) if (this.buf[i] === FRAME_START && this.buf[i + 1] === 0x31 && this.buf[i + 2] === reply && this.buf[i + 3] === step) ok = true;
      }
      if (!ok) return false;
    }
    return true;
  }
  /** FreqSet table write — the OEM V1.10 Device ▸ Write frame, captured 2026-12-20 (last frame before END):
   *  `68 0e 01 01 64 8a 10 00 00 00` + 16 table bytes + `10`, acknowledged by the same 10-byte header + `10`. */
  async writeFreqset(table16: Buffer): Promise<boolean> {
    const head = FREQSET_WRITE_HEAD;
    const frame = buildFreqsetWrite(table16);
    for (let attempt = 0; attempt < 3; attempt++) {
      this.buf = Buffer.alloc(0);
      this.port.write(frame); await this.drain();
      let waited = 0;
      while (this.buf.length < 11 && waited < 2000) { await sleep(20); waited += 20; }
      for (let i = 0; i + 11 <= this.buf.length; i++) if (this.buf.subarray(i, i + 10).equals(head) && this.buf[i + 10] === FRAME_END) return true;
    }
    return false;
  }
  /** `68 0f 05` + date/time: the OEM sends this ONLY when "Update the Radio system time" = Yes (captured 2026-12-20 — with
   *  No the session starts without it and the write still completes). It sets the radio clock. */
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
  /** Release the port WITHOUT sending END (the OEM sends no END after Write Contacts). */
  async close(): Promise<void> {
    await this.drain();
    await new Promise<void>((r) => this.port.close(() => r()));
  }
}
