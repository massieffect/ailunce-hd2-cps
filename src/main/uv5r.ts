// SPDX-License-Identifier: GPL-3.0-or-later
// This file is GPLv3 (NOT MIT like the rest of the project) because it is derived from CHIRP's
// chirp/drivers/uv5r.py (© Dan Smith and the CHIRP contributors, GPLv3). See NOTICE.md.
//
// Baofeng UV-5R family serial protocol — covers the BF-F8HP (tri-power 8W variant).
// Ported from CHIRP's chirp/drivers/uv5r.py — exact magics/offsets/sequence.
//
// Image layout we build/return: [8-byte ident][0x1800 main]  = 0x1808 bytes total.
// The CHIRP MEM_FORMAT #seekto offsets index into THIS image (ident is bytes 0-7), so radio
// address A lives at image offset A+8; channels @0x0008, names @0x1008 are both inside the image.
// (Aux block 0x1EC0-0x2000 = squelch/limits; not needed for channels — fetched for completeness.)

import { SerialPort } from 'serialport';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// 7-byte ident magics (uv5r.py). BF-F8HP uses MODEL_291 + MODEL_A58.
const MAGIC_291 = Buffer.from([0x50, 0xbb, 0xff, 0x20, 0x12, 0x07, 0x25]);
const MAGIC_A58 = Buffer.from([0x50, 0xbb, 0xff, 0x20, 0x14, 0x04, 0x13]);
export const BFF8HP_IDENTS = [MAGIC_291, MAGIC_A58];

export const UV5R_BAUD = 9600;              // UV-5R family clones at 9600 8N1
export const UV5R_MEMSIZE = 0x1948;         // ident(8) + main(0x1800) + aux(0x140: radio 0x1EC0-0x2000 → image 0x1808-0x1948)
export const UV5R_AUX_IMG = 0x1808;         // image offset where the aux block starts
export const UV5R_AUX_RADIO = 0x1ec0;       // radio address of the aux block (image = radio - 0x6B8)

export class UV5RSession {
  private port: SerialPort;
  private buf: Buffer = Buffer.alloc(0);

  private constructor(port: SerialPort) {
    this.port = port;
    this.port.on('data', (d: Buffer) => { this.buf = Buffer.concat([this.buf, d]); });
  }

  static open(path: string): Promise<UV5RSession> {
    return new Promise((resolve, reject) => {
      const port = new SerialPort({ path, baudRate: UV5R_BAUD, dataBits: 8, parity: 'none', stopBits: 1, rtscts: false, autoOpen: false });
      port.open((err) => (err ? reject(err) : resolve(new UV5RSession(port))));
    });
  }

  private drain(): Promise<void> { return new Promise((r) => this.port.drain(() => r())); }
  private flush(): void { this.buf = Buffer.alloc(0); }

  /** Wait for exactly n bytes (or timeout); consumes them from the buffer. */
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

  /** Low-level ident handshake for one magic (uv5r.py _do_ident). Returns the 8-byte ident. */
  private async doIdent(magic: Buffer, secondack = true): Promise<Buffer> {
    this.flush();
    for (const b of magic) { this.port.write(Buffer.from([b])); await sleep(10); } // byte-by-byte, 10ms gap
    await this.drain();
    const ack = await this.readN(1, 1000);
    if (ack[0] !== 0x06) throw new Error('no ident ACK');
    this.port.write(Buffer.from([0x02])); await this.drain();
    let resp = Buffer.alloc(0);                                   // read up to 12 bytes, stop after 0xDD
    while (resp.length < 12) {
      const c = await this.readN(1, 1000);
      resp = Buffer.concat([resp, c]);
      if (c[0] === 0xdd) break;
    }
    let ident: Buffer;
    if (resp.length === 12) ident = Buffer.concat([Buffer.from([resp[0], resp[3], resp[5]]), resp.subarray(7)]);
    else if (resp.length === 8) ident = resp;
    else throw new Error(`bad ident length ${resp.length}`);
    if (secondack) {
      this.port.write(Buffer.from([0x06])); await this.drain();
      const a2 = await this.readN(1, 1000);
      if (a2[0] !== 0x06) throw new Error('radio refused clone');
    }
    return ident;
  }

  /** Try each F8HP magic; returns the 8-byte ident. */
  async ident(): Promise<Buffer> {
    // CHIRP tries each magic once (2 s apart). Right after a clone session the radio ignores the handshake for a few
    // seconds (a Write straight after a Read failed with no ACK, radio untouched — HW 2026-12-23), so keep cycling the
    // same magics for up to 20 s. The handshake itself changes nothing on the radio.
    let lastErr: unknown = null;
    const deadline = Date.now() + 20000;
    do {
      for (const m of BFF8HP_IDENTS) {
        try { return await this.doIdent(m); } catch (e) { lastErr = e; await sleep(2000); }
      }
    } while (Date.now() < deadline);
    throw new Error(`BF-F8HP not detected — is it powered on and in the cable? (${(lastErr as Error)?.message ?? ''})`);
  }

  /** Read one block (uv5r.py _read_block): "S"+addr(BE u16)+size(u8) → ack → "X"hdr → data → ack. */
  async readBlock(addr: number, size: number, firstCommand: boolean): Promise<Buffer> {
    const msg = Buffer.alloc(4); msg[0] = 0x53 /* 'S' */; msg.writeUInt16BE(addr, 1); msg[3] = size;
    this.port.write(msg); await this.drain();
    if (!firstCommand) { const ack = await this.readN(1, 1500); if (ack[0] !== 0x06) throw new Error(`read ACK fail @0x${addr.toString(16)}`); }
    const hdr = await this.readN(4, 2000);
    if (hdr[0] !== 0x58 /* 'X' */ || hdr.readUInt16BE(1) !== addr || hdr[3] !== size) throw new Error(`bad read header @0x${addr.toString(16)}: ${hdr.toString('hex')}`);
    const data = await this.readN(size, 2000);
    this.port.write(Buffer.from([0x06])); await this.drain();
    await sleep(50);
    return data;
  }

  /** Write one block (uv5r.py _send_block): "X"+addr(BE u16)+len(u8)+data → ack. */
  async writeBlock(addr: number, data: Buffer): Promise<void> {
    const msg = Buffer.alloc(4); msg[0] = 0x58 /* 'X' */; msg.writeUInt16BE(addr, 1); msg[3] = data.length;
    this.port.write(Buffer.concat([msg, data])); await this.drain();
    await sleep(50);
    const ack = await this.readN(1, 1500);
    if (ack[0] !== 0x06) throw new Error(`write ACK fail @0x${addr.toString(16)}`);
  }

  /**
   * Full read (uv5r.py _do_download for aux-block radios). Returns the 0x1948 image
   * (ident + main + aux). Channels and names are inside it.
   */
  async download(progress?: (done: number, total: number) => void): Promise<Buffer> {
    const ident = await this.ident();                       // 8 bytes → start of image
    // firmware-version probe (also primes the "first_command" state like CHIRP does)
    await this.readBlock(0x1e80, 0x40, true);
    await this.readBlock(0x1ec0, 0x40, false);
    await this.readBlock(0x1fc0, 0x40, false);
    const img = Buffer.alloc(UV5R_MEMSIZE, 0xff);
    ident.copy(img, 0);
    for (let a = 0; a < 0x1800; a += 0x40) {
      const blk = await this.readBlock(a, 0x40, false);
      blk.copy(img, a + 8);                                 // radio addr A → image A+8
      progress?.(a + 0x40, 0x1a00);
    }
    // aux block (squelch presets, power-on message, freq limits): radio 0x1EC0-0x2000 → image 0x1808-0x1948 (image = radio - 0x6B8)
    for (let a = UV5R_AUX_RADIO; a < 0x2000; a += 0x40) {
      const blk = await this.readBlock(a, 0x40, false);
      blk.copy(img, a - (UV5R_AUX_RADIO - UV5R_AUX_IMG));
      progress?.(0x1800 + (a - UV5R_AUX_RADIO) + 0x40, 0x1a00);
    }
    return img;
  }

  /**
   * Write the channel/name region back (uv5r.py _do_upload main ranges, 0x10 blocks).
   * Writes only the main image (channels @0x0008, names @0x1008 are covered); aux untouched.
   */
  async upload(img: Buffer, progress?: (done: number, total: number) => void): Promise<void> {
    await this.ident();
    const ranges: [number, number][] = [[0x0008, 0x0cf8], [0x0d08, 0x0df8], [0x0e08, 0x1808]]; // image offsets (main)
    // Aux USER-SETTING 0x10 blocks only (image offsets; radio = image + 0x6B8). We deliberately DO NOT write the
    // calibration/firmware blocks — only: power-on message (0x1828), VHF/UHF squelch presets (0x18a8/0x18c8),
    // freq limits + TX-enable (0x1908). Writing back the whole block preserves the non-setting tail bytes verbatim.
    const AUX_IMG = UV5R_AUX_IMG, AUX_RADIO = UV5R_AUX_RADIO;
    const auxBlocks = [0x1828, 0x18a8, 0x18c8, 0x1908];
    const total = ranges.reduce((s, [a, b]) => s + (b - a), 0) + auxBlocks.length * 0x10;
    let done = 0;
    for (const [start, end] of ranges) {
      for (let i = start; i < end; i += 0x10) {
        await this.writeBlock(i - 0x08, img.subarray(i, i + 0x10));  // radio addr = image offset - 8
        done += 0x10; progress?.(done, total);
      }
    }
    for (const i of auxBlocks) {
      await this.writeBlock(i + (AUX_RADIO - AUX_IMG), img.subarray(i, i + 0x10));  // radio addr = image + 0x6B8
      done += 0x10; progress?.(done, total);
    }
  }

  async close(): Promise<void> { await new Promise<void>((r) => this.port.close(() => r())); }
}
