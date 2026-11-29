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
  channelAddr, setBits, parseAnytoneChannel, parseAnytoneContact, parseAnytoneRadioId,
  parseAnytoneZoneList, parseAnytoneGroupList, parseAnytoneScanList,
  type AnytoneChannel, type AnytoneContact, type AnytoneRadioId, type AnytoneZone,
  type AnytoneGroupList, type AnytoneScanList,
  CH_BITMAP_ADDR, CH_BITMAP_LEN, NCHAN,
  CONTACT_BASE, CONTACT_STRIDE, CONTACT_BITMAP_ADDR, CONTACT_BITMAP_LEN, NCONTACTS,
  ZONE_NAME_BASE, ZONE_NAME_STRIDE, NZONES, zoneNameAddr, zoneListAddr,
  radioIdAddr, NRADIOID, grouplistAddr, NGLIST, scanlistAddr, NSCANL,
  ZSL_BITMAP_ADDR, ZSL_BITMAP_LEN, ZONE_BIT_OFF, SCANL_BIT_OFF,
  SETTINGS_ADDR, SETTINGS_LEN,
  parseAnytoneDtmf, parseAnytoneTwoTone, parseAnytoneFiveTone,
  type AnytoneDtmf, type AnytoneTwoTone, type AnytoneFiveTone,
  DTMF_BASE, DTMF_STRIDE, DTMF_COUNT, DTMF_BYTEMAP,
  TWOTONE_BASE, TWOTONE_STRIDE, TWOTONE_COUNT, TWOTONE_BITMAP,
  FIVETONE_BASE, FIVETONE_STRIDE, FIVETONE_COUNT, FIVETONE_BITMAP,
  parseAnytoneRoamCh, parseAnytoneRoamZone, type AnytoneRoamCh, type AnytoneRoamZone,
  ROAMCH_BASE, ROAMCH_STRIDE, ROAMCH_COUNT, ROAMCH_BITMAP,
  ROAMZONE_BASE, ROAMZONE_STRIDE, ROAMZONE_COUNT, ROAMZONE_BITMAP,
  parseAnytoneArc4, parseAnytoneAes, type AnytoneEncKey,
  ARC4_BASE, ARC4_STRIDE, ARC4_COUNT, ARC4_BITMAP, AES_BASE, AES_STRIDE, AES_COUNT, AES_BITMAP,
  parseAnytoneAprs, type AnytoneAprs, APRS_BASE, APRS_LEN,
} from '../codeplug/anytone.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const ANYTONE_BAUD = 115200;

export interface AnytoneCodeplug {
  model: string;                       // ident string, e.g. "D868UVE" / "D878UV2"
  firmware: string;                    // ident firmware string, e.g. "V101"
  channels: AnytoneChannel[];
  rawCh: Map<number, Buffer>;          // 0-based slot -> original 64B record (raw-baseline write)
  contacts: AnytoneContact[];
  rawCt: Map<number, Buffer>;
  radioIds: AnytoneRadioId[];
  rawRid: Map<number, Buffer>;
  zones: AnytoneZone[];
  rawZname: Map<number, Buffer>;
  groupLists: AnytoneGroupList[];
  rawGl: Map<number, Buffer>;
  scanLists: AnytoneScanList[];
  rawSl: Map<number, Buffer>;
  settings: Buffer;                    // raw general-settings region, preserved losslessly
  dtmf: AnytoneDtmf[];
  rawDtmf: Map<number, Buffer>;
  twoTone: AnytoneTwoTone[];
  rawTwoTone: Map<number, Buffer>;
  fiveTone: AnytoneFiveTone[];
  rawFiveTone: Map<number, Buffer>;
  roamCh: AnytoneRoamCh[];
  rawRoamCh: Map<number, Buffer>;
  roamZone: AnytoneRoamZone[];
  encKeys: AnytoneEncKey[];
  aprs: AnytoneAprs;
  rawAprs: Buffer;
}

export class AnytoneSession {
  private port: SerialPort;
  private buf: Buffer = Buffer.alloc(0);
  firmware = ''; // firmware string from ident bytes 9-15, e.g. "V101"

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
        this.firmware = id.subarray(9, 15).toString('latin1').replace(/[\0\s]+/g, '').trim();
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

  /** Write a 16B-aligned record whose length is a multiple of 16 (channels/zones/radioIds/grouplists/scanlists). */
  private async writeAligned(addr: number, bytes: Buffer): Promise<void> {
    for (let o = 0; o < bytes.length; o += 16) await this.writeBlock(addr + o, bytes.subarray(o, o + 16));
  }
  /** Write bytes at an arbitrary address: read-modify-write the overlapping 16B-aligned blocks (for 100B contacts). */
  private async writeBytesAt(addr: number, bytes: Buffer): Promise<void> {
    const start = addr - (addr % 16);
    const end = Math.ceil((addr + bytes.length) / 16) * 16;
    const region = await this.readRegion(start, end - start);  // current bytes (preserves neighbor fragments)
    bytes.copy(region, addr - start);
    await this.writeAligned(start, region);
  }

  /** Read every record type into Massi. contactLimit caps contacts (10000 is slow over serial). */
  async download(progress?: (label: string, done: number, total: number) => void, contactLimit = 2000): Promise<AnytoneCodeplug> {
    const model = await this.ident();

    // --- channels (bitmap: SET = valid) ---
    const validCh = setBits(await this.readRegion(CH_BITMAP_ADDR, CH_BITMAP_LEN), NCHAN);
    const channels: AnytoneChannel[] = [];
    const rawCh = new Map<number, Buffer>();
    for (let k = 0; k < validCh.length; k++) {
      const idx = validCh[k];
      const rec = await this.readBlock(channelAddr(idx));
      rawCh.set(idx, rec);
      channels.push(parseAnytoneChannel(rec, channels.length + 1, idx));
      progress?.('Channels', k + 1, validCh.length);
    }

    // --- zones (bitmap: SET = valid); name 32B + member list 512B ---
    const zslMap = await this.readRegion(ZSL_BITMAP_ADDR, ZSL_BITMAP_LEN);
    const zones: AnytoneZone[] = [];
    const rawZname = new Map<number, Buffer>();
    const validZ: number[] = [];
    for (let i = 0; i < NZONES; i++) if ((zslMap[ZONE_BIT_OFF + (i >> 3)] >> (i & 7)) & 1) validZ.push(i);
    for (let k = 0; k < validZ.length; k++) {
      const i = validZ[k];
      const nameRec = await this.readRegion(zoneNameAddr(i), ZONE_NAME_STRIDE);
      const listRec = await this.readRegion(zoneListAddr(i), 512);
      rawZname.set(i, nameRec);
      let name = ''; for (let j = 0; j < 16; j++) { const c = nameRec[j]; if (c === 0 || c === 0xff) break; if (c >= 0x20 && c < 0x7f) name += String.fromCharCode(c); }
      zones.push({ index: i, name: name.trim(), members: parseAnytoneZoneList(listRec) });
      progress?.('Zones', k + 1, validZ.length);
    }

    // --- radio IDs (fixed 250 × 32B; keep non-zero) ---
    const radioIds: AnytoneRadioId[] = [];
    const rawRid = new Map<number, Buffer>();
    for (let i = 0; i < NRADIOID; i++) {
      const rec = await this.readRegion(radioIdAddr(i), 32);
      rawRid.set(i, rec);
      const r = parseAnytoneRadioId(rec, i);
      if (r.id !== 0 || r.name) radioIds.push(r);
      if (i % 25 === 0) progress?.('Radio IDs', i + 1, NRADIOID);
    }

    // --- talkgroup / RX group lists (fixed 250 × 320B; prune empties by member[0]) ---
    const groupLists: AnytoneGroupList[] = [];
    const rawGl = new Map<number, Buffer>();
    for (let i = 0; i < NGLIST; i++) {
      const head = await this.readBlock(grouplistAddr(i));           // members 0..15
      if (head.readUInt32LE(0) === 0xffffffff) { progress?.('Talkgroup lists', i + 1, NGLIST); continue; }
      const rec = await this.readRegion(grouplistAddr(i), 320);
      rawGl.set(i, rec);
      groupLists.push(parseAnytoneGroupList(rec, i));
      progress?.('Talkgroup lists', i + 1, NGLIST);
    }

    // --- scan lists (bitmap: SET = valid; 192B) ---
    const scanLists: AnytoneScanList[] = [];
    const rawSl = new Map<number, Buffer>();
    const validSl: number[] = [];
    for (let i = 0; i < NSCANL; i++) if ((zslMap[SCANL_BIT_OFF + (i >> 3)] >> (i & 7)) & 1) validSl.push(i);
    for (let k = 0; k < validSl.length; k++) {
      const i = validSl[k];
      const rec = await this.readRegion(scanlistAddr(i), 192);
      rawSl.set(i, rec);
      scanLists.push(parseAnytoneScanList(rec, i));
      progress?.('Scan lists', k + 1, validSl.length);
    }

    // --- contacts (bitmap: SET = INVALID) ---
    const contacts: AnytoneContact[] = [];
    const rawCt = new Map<number, Buffer>();
    const cBitmap = await this.readRegion(CONTACT_BITMAP_ADDR, CONTACT_BITMAP_LEN);
    const validCt: number[] = [];
    for (let i = 0; i < NCONTACTS && validCt.length < contactLimit; i++) if (!((cBitmap[i >> 3] >> (i & 7)) & 1)) validCt.push(i);
    for (let k = 0; k < validCt.length; k++) {
      const idx = validCt[k];
      const rec = (await this.readRegion(CONTACT_BASE + idx * CONTACT_STRIDE, CONTACT_STRIDE));
      rawCt.set(idx, rec);
      contacts.push(parseAnytoneContact(rec, idx));
      progress?.('Contacts', k + 1, validCt.length);
    }

    // --- analog signaling: DTMF (bytemap: 0xff = empty) / 2-Tone, 5-Tone (bit = valid) ---
    const dtmf: AnytoneDtmf[] = []; const rawDtmf = new Map<number, Buffer>();
    const dtmfMap = await this.readRegion(DTMF_BYTEMAP, DTMF_COUNT);
    for (let i = 0; i < DTMF_COUNT; i++) { if (dtmfMap[i] === 0xff) continue; const rec = await this.readRegion(DTMF_BASE + i * DTMF_STRIDE, DTMF_STRIDE); rawDtmf.set(i, rec); dtmf.push(parseAnytoneDtmf(rec, i)); }
    const twoTone: AnytoneTwoTone[] = []; const rawTwoTone = new Map<number, Buffer>();
    const ttMap = await this.readRegion(TWOTONE_BITMAP, 8);
    for (let i = 0; i < TWOTONE_COUNT; i++) { if (!((ttMap[i >> 3] >> (i & 7)) & 1)) continue; const rec = await this.readRegion(TWOTONE_BASE + i * TWOTONE_STRIDE, TWOTONE_STRIDE); rawTwoTone.set(i, rec); twoTone.push(parseAnytoneTwoTone(rec, i)); }
    const fiveTone: AnytoneFiveTone[] = []; const rawFiveTone = new Map<number, Buffer>();
    const ftMap = await this.readRegion(FIVETONE_BITMAP, 16);
    for (let i = 0; i < FIVETONE_COUNT; i++) { if (!((ftMap[i >> 3] >> (i & 7)) & 1)) continue; const rec = await this.readRegion(FIVETONE_BASE + i * FIVETONE_STRIDE, FIVETONE_STRIDE); rawFiveTone.set(i, rec); fiveTone.push(parseAnytoneFiveTone(rec, i)); }

    // --- roaming (Digital): channels + zones (bit = valid) ---
    const roamCh: AnytoneRoamCh[] = []; const rawRoamCh = new Map<number, Buffer>();
    const rcMap = await this.readRegion(ROAMCH_BITMAP, 0x20);
    for (let i = 0; i < ROAMCH_COUNT; i++) { if (!((rcMap[i >> 3] >> (i & 7)) & 1)) continue; const rec = await this.readRegion(ROAMCH_BASE + i * ROAMCH_STRIDE, ROAMCH_STRIDE); rawRoamCh.set(i, rec); roamCh.push(parseAnytoneRoamCh(rec, i)); }
    const roamZone: AnytoneRoamZone[] = [];
    const rzMap = await this.readRegion(ROAMZONE_BITMAP, 0x10);
    for (let i = 0; i < ROAMZONE_COUNT; i++) { if (!((rzMap[i >> 3] >> (i & 7)) & 1)) continue; const rec = await this.readRegion(ROAMZONE_BASE + i * ROAMZONE_STRIDE, ROAMZONE_STRIDE); roamZone.push(parseAnytoneRoamZone(rec, i)); }

    // --- encryption keys: ARC4 ("Normal") + AES ("Enhanced"); bitmap bit SET = empty slot ---
    const encKeys: AnytoneEncKey[] = [];
    const arc4Map = await this.readRegion(ARC4_BITMAP, 0x20);
    for (let i = 0; i < ARC4_COUNT; i++) { if ((arc4Map[i >> 3] >> (i & 7)) & 1) continue; const rec = await this.readRegion(ARC4_BASE + i * ARC4_STRIDE, ARC4_STRIDE); const k = parseAnytoneArc4(rec, i); if (k) encKeys.push(k); }
    const aesMap = await this.readRegion(AES_BITMAP, 0x20);
    let aesScan = 0;
    for (let i = 0; i < AES_COUNT && aesScan < 64; i++) { if ((aesMap[i >> 3] >> (i & 7)) & 1) continue; aesScan++; const rec = await this.readRegion(AES_BASE + i * AES_STRIDE, AES_STRIDE); const k = parseAnytoneAes(rec, i); if (k) encKeys.push(k); }

    // --- APRS settings (single 0x100 element) ---
    const rawAprs = await this.readRegion(APRS_BASE, APRS_LEN);
    const aprs = parseAnytoneAprs(rawAprs);

    // --- general settings region: preserved losslessly (only a few fields are publicly mapped) ---
    const settings = await this.readRegion(SETTINGS_ADDR, SETTINGS_LEN);

    return { model, firmware: this.firmware, channels, rawCh, contacts, rawCt, radioIds, rawRid, zones, rawZname, groupLists, rawGl, scanLists, rawSl, settings, dtmf, rawDtmf, twoTone, rawTwoTone, fiveTone, rawFiveTone, roamCh, rawRoamCh, roamZone, encKeys, aprs, rawAprs };
  }

  /**
   * Write edited records back (raw-baseline: untouched bytes pass through). Each `edits.*` array,
   * when present, replaces those records on the radio. Encoders are passed in from the codec module.
   */
  async upload(
    edits: {
      channels?: Array<{ rec: Buffer; addr: number }>;
      radioIds?: Array<{ rec: Buffer; addr: number }>;
      zoneNames?: Array<{ rec: Buffer; addr: number }>;
      zoneLists?: Array<{ rec: Buffer; addr: number }>;
      groupLists?: Array<{ rec: Buffer; addr: number }>;
      scanLists?: Array<{ rec: Buffer; addr: number }>;
      contacts?: Array<{ rec: Buffer; addr: number }>;   // 100B — alignment-safe write
      roamCh?: Array<{ rec: Buffer; addr: number }>;      // 0x20 — 16-aligned
      dtmf?: Array<{ rec: Buffer; addr: number }>;        // 0x18 — alignment-safe write
      twoTone?: Array<{ rec: Buffer; addr: number }>;
      fiveTone?: Array<{ rec: Buffer; addr: number }>;
      aprsRegion?: Buffer;                                // whole APRS element (written at APRS_BASE)
      settingsRegion?: Buffer;                            // whole general-settings region (written at SETTINGS_ADDR)
    },
    progress?: (label: string, done: number, total: number) => void,
  ): Promise<void> {
    await this.ident();
    if (edits.settingsRegion) { const r = edits.settingsRegion; for (let o = 0; o < r.length; o += 16) { await this.writeBlock(SETTINGS_ADDR + o, r.subarray(o, o + 16)); progress?.('Settings', o + 16, r.length); } }
    const aligned: Array<[string, Array<{ rec: Buffer; addr: number }>]> = [
      ['Channels', edits.channels ?? []], ['Radio IDs', edits.radioIds ?? []],
      ['Zone names', edits.zoneNames ?? []], ['Zone lists', edits.zoneLists ?? []],
      ['Talkgroup lists', edits.groupLists ?? []], ['Scan lists', edits.scanLists ?? []],
      ['Roaming channels', edits.roamCh ?? []],
    ];
    for (const [label, list] of aligned) {
      for (let k = 0; k < list.length; k++) { await this.writeAligned(list[k].addr, list[k].rec); progress?.(label, k + 1, list.length); }
    }
    const cts = edits.contacts ?? [];
    for (let k = 0; k < cts.length; k++) { await this.writeBytesAt(cts[k].addr, cts[k].rec); progress?.('Contacts', k + 1, cts.length); }
    const analog: Array<[string, Array<{ rec: Buffer; addr: number }>]> = [
      ['DTMF', edits.dtmf ?? []], ['2-Tone', edits.twoTone ?? []], ['5-Tone', edits.fiveTone ?? []],
    ];
    for (const [label, list] of analog) {
      for (let k = 0; k < list.length; k++) { await this.writeBytesAt(list[k].addr, list[k].rec); progress?.(label, k + 1, list.length); }
    }
    if (edits.aprsRegion) { const r = edits.aprsRegion; for (let o = 0; o < r.length; o += 16) { await this.writeBlock(APRS_BASE + o, r.subarray(o, o + 16)); progress?.('APRS', o + 16, r.length); } }
    await this.end();
  }
}
