// Anytone D868/D878 (incl. D878UVII+ fw 4.0, GD-AT10G) USB serial protocol.
// Ported from dmrconfig (OpenRTX fork) serial.c (GPL). 115200 8N1.
//
//   Ident : send "PROGRAM" (7B) -> expect "QX\x06". Send 0x02 -> 16B reply, [0]=='I', [15]==0x06
//           (e.g. "ID868UVE\0V102\0\0\x06"). The reply string identifies the exact model/firmware.
//   Read  : "R" + addr(4B BE) + 0x40          -> 72B: [0]=='W', data[6..69], [70]=checksum, [71]==0x06
//   Write : "W" + addr(4B BE) + 0x10 + data16 + checksum + 0x06  -> expect 0x06
//   Close : "END"                             -> 1B
// checksum = sum(bytes[1..len-2]) & 0xff over the framed message.
//
// Addresses are RADIO addresses (left column of anytone_ht-map.h). A channel is 64B = one R read,
// or four 16B W writes. Reads are driven by validity bitmaps so only used entries are fetched.

import { SerialPort } from 'serialport';
import {
  channelAddr, setBits, parseAnytoneChannel, parseAnytoneContact, type AnytoneChannel, type AnytoneContact,
  CH_BITMAP_ADDR, CH_BITMAP_LEN, NCHAN,
  CONTACT_BASE, CONTACT_STRIDE, CONTACT_BITMAP_ADDR, CONTACT_BITMAP_LEN, NCONTACTS,
  ZONE_NAME_BASE, ZONE_NAME_STRIDE, NZONES,
} from '../codeplug/anytone.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const ANYTONE_BAUD = 115200;

export interface AnytoneCodeplug {
  model: string;                       // ident string, e.g. "D868UVE" / "D878UV2"
  channels: AnytoneChannel[];
  rawByIndex: Map<number, Buffer>;     // 0-based slot -> its original 64B record (for raw-baseline write)
  contacts: AnytoneContact[];
  zones: string[];
}

export class AnytoneSession {
  private port: SerialPort;
  private buf: Buffer = Buffer.alloc(0);

  private constructor(port: SerialPort) {
    this.port = port;
    this.port.on('data', (d: Buffer) => { this.buf = Buffer.concat([this.buf, d]); });
  }

  static open(path: string): Promise<AnytoneSession> {
    return new Promise((resolve, reject) => {
      const port = new SerialPort({ path, baudRate: ANYTONE_BAUD, dataBits: 8, parity: 'none', stopBits: 1, rtscts: false, autoOpen: false });
      port.open((err) => (err ? reject(err) : resolve(new AnytoneSession(port))));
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

  /** PROGRAM handshake. Returns the ident model string. */
  async ident(): Promise<string> {
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 10; attempt++) {
      try {
        this.flush();
        this.port.write(Buffer.from('PROGRAM', 'ascii')); await this.drain();
        const r = await this.readN(3, 1000);
        if (!(r[0] === 0x51 && r[1] === 0x58 && r[2] === 0x06)) throw new Error(`no QX ack: ${r.toString('hex')}`);
        this.port.write(Buffer.from([0x02])); await this.drain();
        const id = await this.readN(16, 1000);
        if (id[0] !== 0x49 /* 'I' */ || id[15] !== 0x06) throw new Error(`bad ident: ${id.toString('hex')}`);
        return id.subarray(1, 9).toString('latin1').replace(/\0+$/, '').trim();
      } catch (e) { lastErr = e; await sleep(500); }
    }
    throw new Error(`Anytone not detected — powered on, in PROGRAM mode, cable seated? (${(lastErr as Error)?.message ?? ''})`);
  }

  /** Read one 64-byte block at a radio address. */
  async readBlock(addr: number): Promise<Buffer> {
    const msg = Buffer.alloc(6); msg[0] = 0x52 /* 'R' */; msg.writeUInt32BE(addr >>> 0, 1); msg[5] = 0x40;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        this.flush();
        this.port.write(msg); await this.drain();
        const r = await this.readN(72, 2000);
        if (r[0] !== 0x57 /* 'W' */) throw new Error(`bad read reply @0x${addr.toString(16)}: ${r.subarray(0, 8).toString('hex')}`);
        let sum = 0; for (let i = 1; i <= 69; i++) sum = (sum + r[i]) & 0xff;
        if (r[70] !== sum || r[71] !== 0x06) throw new Error(`read checksum @0x${addr.toString(16)}`);
        return Buffer.from(r.subarray(6, 70));
      } catch (e) { if (attempt === 2) throw e; await sleep(100); }
    }
    throw new Error('unreachable');
  }

  /** Read `len` bytes across consecutive 64B blocks starting at `addr`. */
  async readRegion(addr: number, len: number): Promise<Buffer> {
    const out = Buffer.alloc(len);
    for (let o = 0; o < len; o += 0x40) {
      const blk = await this.readBlock(addr + o);
      blk.copy(out, o, 0, Math.min(0x40, len - o));
    }
    return out;
  }

  /** Write one 16-byte block at a radio address. */
  async writeBlock(addr: number, data: Buffer): Promise<void> {
    if (data.length !== 16) throw new Error(`writeBlock needs 16B, got ${data.length}`);
    const msg = Buffer.alloc(22);
    msg[0] = 0x57 /* 'W' */; msg.writeUInt32BE(addr >>> 0, 1); msg[5] = 0x10; data.copy(msg, 6);
    let sum = 0; for (let i = 1; i <= 21; i++) sum = (sum + msg[i]) & 0xff;
    const frame = Buffer.concat([msg, Buffer.from([sum, 0x06])]);  // 24B
    this.port.write(frame); await this.drain();
    const ack = await this.readN(1, 1500);
    if (ack[0] !== 0x06) throw new Error(`write ACK fail @0x${addr.toString(16)}`);
  }

  async end(): Promise<void> { this.port.write(Buffer.from('END', 'ascii')); await this.drain(); try { await this.readN(1, 500); } catch { /* some fw stay quiet */ } }
  async close(): Promise<void> { await new Promise<void>((r) => this.port.close(() => r())); }

  /**
   * Read channels (always), plus zone names and contacts for display context.
   * `contactLimit` caps how many valid contacts to fetch (10000 is slow over serial).
   */
  async download(progress?: (label: string, done: number, total: number) => void, contactLimit = 1000): Promise<AnytoneCodeplug> {
    const model = await this.ident();

    // --- channels ---
    const chBitmap = await this.readRegion(CH_BITMAP_ADDR, CH_BITMAP_LEN);
    const validCh = setBits(chBitmap, NCHAN);
    const channels: AnytoneChannel[] = [];
    const rawByIndex = new Map<number, Buffer>();
    for (let k = 0; k < validCh.length; k++) {
      const idx = validCh[k];
      const rec = await this.readBlock(channelAddr(idx));
      rawByIndex.set(idx, rec);
      channels.push(parseAnytoneChannel(rec, channels.length + 1, idx));
      progress?.('Channels', k + 1, validCh.length);
    }

    // --- zone names (fixed table, 250 × 32B) ---
    const zones: string[] = [];
    const zoneRegion = await this.readRegion(ZONE_NAME_BASE, NZONES * ZONE_NAME_STRIDE);
    for (let i = 0; i < NZONES; i++) {
      let s = ''; const o = i * ZONE_NAME_STRIDE;
      for (let j = 0; j < 16; j++) { const c = zoneRegion[o + j]; if (c === 0x00 || c === 0xff) break; if (c >= 0x20 && c < 0x7f) s += String.fromCharCode(c); }
      if (s.trim()) zones.push(s.trim());
    }

    // --- contacts (bitmap: SET bit = INVALID) ---
    const contacts: AnytoneContact[] = [];
    const cBitmap = await this.readRegion(CONTACT_BITMAP_ADDR, CONTACT_BITMAP_LEN);
    const valid: number[] = [];
    for (let i = 0; i < NCONTACTS && valid.length < contactLimit; i++) if (!((cBitmap[i >> 3] >> (i & 7)) & 1)) valid.push(i);
    for (let k = 0; k < valid.length; k++) {
      const idx = valid[k];
      const rec = await this.readBlock(CONTACT_BASE + idx * CONTACT_STRIDE);  // 64B read covers the 100B? no — needs 2
      const rec2 = await this.readBlock(CONTACT_BASE + idx * CONTACT_STRIDE + 0x40);
      const full = Buffer.concat([rec, rec2]).subarray(0, CONTACT_STRIDE);
      contacts.push(parseAnytoneContact(full, idx));
      progress?.('Contacts', k + 1, valid.length);
    }

    return { model, channels, rawByIndex, contacts, zones };
  }

  /** Write edited channels back (4 × 16B per channel), using the raw baseline for untouched bytes. */
  async upload(channels: AnytoneChannel[], rawByIndex: Map<number, Buffer>, encode: (orig: Buffer, c: AnytoneChannel) => Buffer, progress?: (done: number, total: number) => void): Promise<void> {
    await this.ident();
    for (let k = 0; k < channels.length; k++) {
      const c = channels[k];
      const orig = rawByIndex.get(c.index) ?? Buffer.alloc(64, 0xff);
      const rec = encode(orig, c);
      const addr = channelAddr(c.index);
      for (let b = 0; b < 64; b += 16) await this.writeBlock(addr + b, rec.subarray(b, b + 16));
      progress?.(k + 1, channels.length);
    }
    await this.end();
  }
}
