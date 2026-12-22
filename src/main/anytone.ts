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

import { tmpdir } from 'os';
import { join } from 'path';
import { readFileSync, writeFileSync } from 'fs';
import { encodeUserDb, parseUserEntry, udbEntryAddr, udbVirtOf as virtOf, udbLayout, UDB_ENTRY_BANK, UDB_INDEX_BANK, UDB_STRIDE, type AnytoneUser } from '../codeplug/anytone_userdb.js';
import { SerialPort } from 'serialport';
import {
  channelAddr, CHANNEL_EXT_OFFSET, CHANNEL_EXT_TXCC, CHANNEL_EXT_R5BOT, CHANNEL_EXT_R5EOT, setBits, parseAnytoneChannel, parseAnytoneContact, parseAnytoneRadioId,
  parseAnytoneZoneList, parseAnytoneGroupList, parseAnytoneScanList,
  type AnytoneChannel, type AnytoneContact, type AnytoneRadioId, type AnytoneZone,
  type AnytoneGroupList, type AnytoneScanList,
  CH_BITMAP_ADDR, CH_BITMAP_LEN, NCHAN,
  CONTACT_BASE, CONTACT_STRIDE, CONTACT_BITMAP_ADDR, CONTACT_BITMAP_LEN, NCONTACTS, ANY_VFO_SLOT,
  ZONE_NAME_BASE, ZONE_NAME_STRIDE, NZONES, zoneNameAddr, zoneListAddr,
  radioIdAddr, NRADIOID, grouplistAddr, NGLIST, scanlistAddr, NSCANL,
  ZSL_BITMAP_ADDR, ZSL_BITMAP_LEN, ZONE_BIT_OFF, SCANL_BIT_OFF, RADIOID_BIT_OFF, GLIST_BITMAP, GLIST_BITMAP_LEN, ZONE_A_OFF, ZONE_B_OFF,
  ZONE_HIDDEN_BITMAP, ZONE_HIDDEN_LEN, isZoneHidden,
  SETTINGS_ADDR, SETTINGS_LEN,
  parseAnytoneDtmf, parseAnytoneTwoTone, parseAnytoneFiveTone,
  type AnytoneDtmf, type AnytoneTwoTone, type AnytoneFiveTone,
  DTMF_BASE, DTMF_STRIDE, DTMF_COUNT, DTMF_BYTEMAP, DTMF_INDEX, DTMFSET_BASE, DTMFSET_LEN, parseAnytoneDtmfSettings, type AnytoneDtmfSettings,
  TWOTONESET_BASE, TWOTONESET_LEN, parseAnytoneTwoToneSettings, type AnytoneTwoToneSettings,
  FIVETONESET_BASE, FIVETONESET_LEN, parseAnytoneFiveToneSettings, type AnytoneFiveToneSettings,
  TWOTONE_BASE, TWOTONE_STRIDE, TWOTONE_COUNT, TWOTONE_BITMAP, TWOTONEDEC_BASE, TWOTONEDEC_STRIDE, TWOTONEDEC_COUNT, TWOTONEDEC_BITMAP, parseAnytoneTwoToneDec, type AnytoneTwoToneDec,
  FIVETONE_BASE, FIVETONE_STRIDE, FIVETONE_COUNT, FIVETONE_BITMAP, FIVETONEFN_BASE, FIVETONEFN_STRIDE, FIVETONEFN_COUNT, parseAnytoneFiveToneFns, type AnytoneFiveToneFn,
  parseAnytoneRoamCh, parseAnytoneRoamZone, type AnytoneRoamCh, type AnytoneRoamZone,
  ROAMCH_BASE, ROAMCH_STRIDE, ROAMCH_COUNT, ROAMCH_BITMAP,
  ROAMZONE_BASE, ROAMZONE_STRIDE, ROAMZONE_COUNT, ROAMZONE_BITMAP,
  parseAnytoneArc4, parseAnytoneAes, encBitmapUninit, type AnytoneEncKey, BASICENC_BASE, BASICENC_LEN, parseBasicEncCodes,
  FM_BASE, FM_BITMAP, FM_VFO, FM_COUNT, FM_STRIDE, FM_SCAN_BITMAP, fmBcdToMHz, type AnytoneFmChannel,
  OFFSETFREQ_BASE, OFFSETFREQ_LEN, parseAnytoneOffsetFreqs,
  HOTKEY_BASE, HOTKEY_LEN, parseAnytoneHotKeys, type AnytoneHotKey, QUICKCALL_BASE, QUICKCALL_LEN, parseAnytoneQuickCalls, type AnytoneQuickCall,
  SMS_BYTEMAP, SMS_BYTEMAP_LEN, SMS_INDEX_BASE, SMS_COUNT, SMS_MSG_STRIDE, smsMsgAddr, smsPresent, parseSmsText, type AnytoneSms,
  STATUSMSG_BASE, STATUSMSG_LEN, STATUSMSG_BITMAP, STATUSMSG_BITMAP_LEN, parseStatusMsgs,
  ALARM_BASE, ALARM_LEN, ALARMEXT_BASE, ALARMEXT_LEN, parseAnytoneAlarm, type AnytoneAlarm,
  ARC4_BASE, ARC4_STRIDE, ARC4_COUNT, ARC4_BITMAP, AES_BASE, AES_STRIDE, AES_COUNT, AES_BITMAP, GD_AES_BASE,
  parseAnytoneAprs, type AnytoneAprs, APRS_BASE, APRS_LEN,
  parseAnytoneTalkAlias, encodeAnytoneTalkAlias, type AnytoneTalkAlias, TALKALIAS_BASE, TALKALIAS_LEN, EXT_SETTINGS_BASE, EXT_SETTINGS_LEN,
  MASTERID_BASE, MASTERID_LEN, parseAnytoneMasterId, type AnytoneMasterId, GPSROAM_BASE, GPSROAM_STRIDE, GPSROAM_COUNT, parseAnytoneGpsRoam, type AnytoneGpsRoam,
  LOCALINFO_BASE, LOCALINFO_LEN, parseAnytoneLocalInfo,
} from '../codeplug/anytone.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const ANYTONE_BAUD = 115200;

export interface AnytoneCodeplug {
  model: string;                       // ident string, e.g. "D868UVE" / "D878UV2"
  firmware: string;                    // ident firmware string, e.g. "V101"
  channels: AnytoneChannel[];
  rawCh: Map<number, Buffer>;          // 0-based slot -> original 64B record (raw-baseline write)
  rawChExt: Map<number, Buffer>;       // 0-based slot -> original 64B channel-extension record (ch+0x2000)
  vfoChannels: AnytoneChannel[];       // VFO A / VFO B = channel slots 4000/4001 (0x00FC0800/0x00FC0840, ext +0x2000) — OEM reads+writes them
  contacts: AnytoneContact[];
  rawCt: Map<number, Buffer>;
  radioIds: AnytoneRadioId[];
  rawRid: Map<number, Buffer>;
  rawChBm: Buffer;                     // channel bitmap 0x024C1500 (SET = valid) — rewritten on add/delete
  rawZsl: Buffer;                      // 0x024C1300 0x80: zone +0x00 / radio-ID +0x20 / scan-list +0x40 bitmaps (SET = valid)
  rawGlBm: Buffer;                     // talk-group list bitmap 0x025C0B10 (SET = valid)
  rawCtBm: Buffer;                     // contact bitmap 0x02640000 (SET = INVALID)
  contactsTotal: number;               // valid contacts on the radio (may exceed what was read; structural contact edits need all)
  zones: AnytoneZone[];
  rawZname: Map<number, Buffer>;
  rawZlist: Map<number, Buffer>;       // zone member list baseline (512B) — unchanged lists are not rewritten
  rawZoneHidden: Buffer;               // 32B hidden-zone bitmap baseline (Tool > Zone Hide)
  groupLists: AnytoneGroupList[];
  rawGl: Map<number, Buffer>;
  scanLists: AnytoneScanList[];
  rawSl: Map<number, Buffer>;
  settings: Buffer;                    // raw general-settings region, preserved losslessly
  dtmf: AnytoneDtmf[];
  rawDtmf: Map<number, Buffer>;
  rawDtmfBm: Buffer;              // 128-byte presence bytemap @DTMF_BYTEMAP (0x00 = present)
  rawDtmfIdx: Buffer;             // 128-byte list-order index @DTMF_INDEX (slot per position, 0xFF = end)
  dtmfSettings: AnytoneDtmfSettings;
  rawDtmfSet: Buffer;              // 0x50 DTMF Setting element baseline
  twoToneSettings: AnytoneTwoToneSettings;
  rawTwoToneSet: Buffer;          // 0x10 2Tone Setting element baseline
  fiveToneSettings: AnytoneFiveToneSettings;
  rawFiveToneSet: Buffer;         // 0x80 5Tone Setting element baseline
  twoTone: AnytoneTwoTone[];
  rawTwoTone: Map<number, Buffer>;
  rawTwoToneBm: Buffer;           // 16 B presence bitmap @TWOTONE_BITMAP
  twoToneDec: AnytoneTwoToneDec[]; // 2Tone ▸ Decode list
  rawTwoToneDec: Map<number, Buffer>;
  rawTwoToneDecBm: Buffer;
  fiveTone: AnytoneFiveTone[];
  fiveToneFns: AnytoneFiveToneFn[];  // 5Tone ▸ Information Code Function 1–16
  rawFiveToneFns: Buffer;
  rawFiveTone: Map<number, Buffer>;
  rawFiveToneBm: Buffer;          // 16 B presence bitmap @FIVETONE_BITMAP
  roamCh: AnytoneRoamCh[];
  rawRoamCh: Map<number, Buffer>;
  roamZone: AnytoneRoamZone[];
  rawRoamZone: Map<number, Buffer>;
  encKeys: AnytoneEncKey[];
  rawArc4: Map<number, Buffer>;   // 0-based ARC4 slot -> raw 16B record baseline
  rawAes: Map<number, Buffer>;    // 0-based AES slot -> raw 64B record baseline
  basicEncCodes: string[];
  rawBasicEnc: Buffer;
  fmChannels: AnytoneFmChannel[]; // FM broadcast presets
  fmVfoMHz: number;
  rawFmRegion: Buffer;            // 0x200 FM channel region baseline
  rawFmBm: Buffer;                // 16 B FM presence bitmap baseline
  rawFmScan: Buffer;              // 16 B FM Scan-Add bitmap baseline
  rawFmVfo: Buffer;               // 4B FM VFO freq baseline
  offsetFreqs: number[];         // auto-repeater offset frequencies (MHz)
  rawOffsetFreq: Buffer;         // 0x3f0 offset-frequency table baseline
  hotKeys: AnytoneHotKey[];      // 18 one-touch entries
  rawHotKey: Buffer;             // 0x360 hot-key region baseline
  quickCalls: AnytoneQuickCall[]; // Hot Key Set ▸ Analog Quick Call (4)
  rawQuickCall: Buffer;          // 0x10 baseline @QUICKCALL_BASE
  sms: AnytoneSms[];             // prefabricated SMS (dense list in slot order)
  rawSms: Map<number, Buffer>;   // 0-based slot -> raw 0x100 text block baseline
  rawSmsBm: Buffer;              // 0x90 presence bytemap baseline
  rawSmsIndex: Buffer;           // 100 × 16 index-chain baseline
  statusMsgs: string[];          // status messages (32 fixed slots, '' = empty)
  rawStatusMsg: Buffer;          // 0x400 status-message region baseline
  rawStatusMsgBm: Buffer;        // 0x10 status-message bitmap baseline
  alarm: AnytoneAlarm;           // alarm setting (analog + digital + call target)
  rawAlarm: Buffer;              // 0x20 alarm region baseline
  rawAlarmExt: Buffer;           // 0x30 alarm extension baseline
  aprs: AnytoneAprs;
  rawAprs: Buffer;
  rawAprsFilter: Buffer;          // 0x02501800 APRS Receive Filter (read like the OEM; exported in APRS.CSV)
  talkAlias: AnytoneTalkAlias;
  rawTalkAlias: Buffer;
  rawExt: Buffer;
  masterId: AnytoneMasterId; rawMasterId: Buffer;
  gpsRoam: AnytoneGpsRoam[]; rawGpsRoam: Buffer;
  localInfo: { producedDate: string; areaCode: string; description: string; serial: string };                      // D878 extended settings element 0x02501400 (0x80) — Optional Setting fields beyond qdmr's general block
}

export class AnytoneSession {
  private port: SerialPort;
  private buf: Buffer = Buffer.alloc(0);
  firmware = ''; // firmware string from ident bytes 9-15, e.g. "V101"
  /** While set, write primitives only RECORD bytes (addr→byte) — upload() then rewrites whole 8 KB flash blocks (see flushBlocks). */
  private recorder: Map<number, number> | null = null;
  model = '';    // model string from ident bytes 1-9, e.g. "878UV2" / "878S"

  private constructor(port: SerialPort) {
    this.port = port;
    this.port.on('data', (d: Buffer) => { this.buf = Buffer.concat([this.buf, d]); });
  }

  /** D878 hangs (2026-12-21, battery pull needed) when a session opens while it is still restarting after END — enforce a 35 s gap,
   *  across processes (the app and the tools share this timestamp file). */
  static readonly END_GAP_MS = 35000;
  static readonly END_STAMP = join(tmpdir(), 'massi-anytone-last-end');
  /** ms still to wait before a new session may open (0 = now). */
  static gapLeft(): number { try { const t = Number(readFileSync(AnytoneSession.END_STAMP, 'utf8')); return Math.max(0, t + AnytoneSession.END_GAP_MS - Date.now()); } catch { return 0; } }
  static async open(path: string): Promise<AnytoneSession> {
    const wait = AnytoneSession.gapLeft(); if (wait > 0) await sleep(wait);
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
        this.model = id.subarray(1, 9).toString('latin1').replace(/\0+$/, '').trim();
        return this.model;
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

  /** Read ONE 16-byte block (the OEM's request size — used for the Digital Contact List, where a 64-byte read runs past the 16-byte
   *  limits element into flash the OEM never touches; that read preceded a hard hang on 2026-12-21). */
  async readBlock16(addr: number): Promise<Buffer> {
    const msg = Buffer.alloc(6); msg[0] = 0x52; msg.writeUInt32BE(addr >>> 0, 1); msg[5] = 0x10;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        this.flush(); this.port.write(msg); await this.drain();
        const r = await this.readN(24, 2000);
        if (r[0] !== 0x57) throw new Error(`bad read reply @0x${addr.toString(16)}`);
        let sum = 0; for (let i = 1; i <= 21; i++) sum = (sum + r[i]) & 0xff;
        if (r[22] !== sum || r[23] !== 0x06) throw new Error(`read checksum @0x${addr.toString(16)}`);
        return Buffer.from(r.subarray(6, 22));
      } catch (e) { if (attempt === 2) throw e; await sleep(100); }
    }
    throw new Error('unreachable');
  }
  /** Read `len` bytes at `addr` the way both OEM CPSes read everything (fake-radio traces 2026-12-21: D878 3.06 = 4540 requests,
   *  GD 1.27 = 4242, ALL 16 bytes, 16-aligned): aligned 16-byte requests covering exactly [addr, addr+len) — no 64-byte
   *  over-read into neighbouring flash. */
  async readRegion(addr: number, len: number): Promise<Buffer> {
    const out = Buffer.alloc(len); const start = addr - (addr % 16), end = addr + len;
    for (let a = start; a < end; a += 16) {
      const blk = await this.readBlock16(a);
      const from = Math.max(a, addr), to = Math.min(a + 16, end);
      blk.copy(out, from - addr, from - a, to - a);
    }
    return out;
  }

  /** readRegion over [addr, addr+len) but skipping the 16-byte units in `holes` (offsets) — those stay 0xFF. Used where the OEM
   *  reads around a unit it never touches (fake-radio traces 2026-12-21). */
  async readRegionHoles(addr: number, len: number, holes: number[]): Promise<Buffer> {
    const out = Buffer.alloc(len, 0xff); let o = 0;
    while (o < len) { if (holes.includes(o)) { o += 16; continue; } let e = o; while (e < len && !holes.includes(e)) e += 16; (await this.readRegion(addr + o, Math.min(e, len) - o)).copy(out, o); o = e; }
    return out;
  }

  /** Write one 16-byte block at a radio address. */
  async writeBlock(addr: number, data: Buffer): Promise<void> {
    if (data.length !== 16) throw new Error(`writeBlock needs 16B, got ${data.length}`);
    if (this.recorder) { for (let i = 0; i < 16; i++) this.recorder.set(addr + i, data[i]); return; }
    return this.rawWriteBlock(addr, data);
  }
  /** The serial write of one 16-byte block (no recording). Only flushBlocks and explicit restore tools should call it. */
  async rawWriteBlock(addr: number, data: Buffer): Promise<void> {
    const msg = Buffer.alloc(22);
    msg[0] = 0x57 /* 'W' */; msg.writeUInt32BE(addr >>> 0, 1); msg[5] = 0x10; data.copy(msg, 6);
    let sum = 0; for (let i = 1; i <= 21; i++) sum = (sum + msg[i]) & 0xff;
    const frame = Buffer.concat([msg, Buffer.from([sum, 0x06])]);  // 24B
    this.port.write(frame); await this.drain();
    const ack = await this.readN(1, 1500);
    if (ack[0] !== 0x06) throw new Error(`write ACK fail @0x${addr.toString(16)}`);
  }

  async end(): Promise<void> { this.port.write(Buffer.from('END', 'ascii')); await this.drain(); try { writeFileSync(AnytoneSession.END_STAMP, String(Date.now())); } catch { /* ignore */ } try { await this.readN(1, 500); } catch { /* some fw stay quiet */ } }
  async close(): Promise<void> { await new Promise<void>((r) => this.port.close(() => r())); }

  /** Write a 16B-aligned record whose length is a multiple of 16 (channels/zones/radioIds/grouplists/scanlists). */
  private async writeAligned(addr: number, bytes: Buffer): Promise<void> {
    for (let o = 0; o < bytes.length; o += 16) await this.writeBlock(addr + o, bytes.subarray(o, o + 16));
  }
  /** Write bytes at an arbitrary address: read-modify-write the overlapping 16B-aligned blocks (for 100B contacts). */
  private async writeBytesAt(addr: number, bytes: Buffer): Promise<void> {
    if (this.recorder) { for (let i = 0; i < bytes.length; i++) this.recorder.set(addr + i, bytes[i]); return; }   // no read between writes (it re-arms the radio's block erase)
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
    const rawChBm = await this.readRegion(CH_BITMAP_ADDR, CH_BITMAP_LEN);
    const validCh = setBits(rawChBm, NCHAN);
    const channels: AnytoneChannel[] = [];
    const rawCh = new Map<number, Buffer>();
    const rawChExt = new Map<number, Buffer>();
    for (let k = 0; k < validCh.length; k++) {
      const idx = validCh[k];
      const rec = await this.readRegion(channelAddr(idx), 0x40);
      rawCh.set(idx, rec);
      const ext = await this.readRegion(channelAddr(idx) + CHANNEL_EXT_OFFSET, 0x40);  // extension: TX color code, 5-tone bot/eot
      rawChExt.set(idx, ext);
      const ch = parseAnytoneChannel(rec, channels.length + 1, idx);
      ch.txColorCode = ext[CHANNEL_EXT_TXCC];
      ch.r5toneBot = ext[CHANNEL_EXT_R5BOT];
      ch.r5toneEot = ext[CHANNEL_EXT_R5EOT];
      channels.push(ch);
      progress?.('Channels', k + 1, validCh.length);
    }
    // VFO A / VFO B: the OEM channel list's last two rows (always read + written by both OEM CPSes; not in the bitmap)
    const vfoChannels: AnytoneChannel[] = [];
    for (const idx of [ANY_VFO_SLOT, ANY_VFO_SLOT + 1]) {
      const rec = await this.readRegion(channelAddr(idx), 0x40); rawCh.set(idx, rec);
      const ext = await this.readRegion(channelAddr(idx) + CHANNEL_EXT_OFFSET, 0x40); rawChExt.set(idx, ext);
      const ch = parseAnytoneChannel(rec, idx + 1, idx); ch.txColorCode = ext[CHANNEL_EXT_TXCC]; ch.r5toneBot = ext[CHANNEL_EXT_R5BOT]; ch.r5toneEot = ext[CHANNEL_EXT_R5EOT];
      vfoChannels.push(ch);
    }

    // --- zones (bitmap: SET = valid); name 32B + member list 512B ---
    const zslMap = await this.readRegion(ZSL_BITMAP_ADDR, ZSL_BITMAP_LEN);
    const zoneHiddenBm = await this.readRegion(ZONE_HIDDEN_BITMAP, ZONE_HIDDEN_LEN);  // Tool>Zone Hide (SET bit = hidden)
    const zones: AnytoneZone[] = [];
    const rawZname = new Map<number, Buffer>();
    const rawZlist = new Map<number, Buffer>();
    const validZ: number[] = [];
    for (let i = 0; i < NZONES; i++) if ((zslMap[ZONE_BIT_OFF + (i >> 3)] >> (i & 7)) & 1) validZ.push(i);
    for (let k = 0; k < validZ.length; k++) {
      const i = validZ[k];
      const nameRec = await this.readRegion(zoneNameAddr(i), ZONE_NAME_STRIDE);
      const listRec = await this.readRegion(zoneListAddr(i), 512);
      rawZlist.set(i, listRec);
      rawZname.set(i, nameRec);
      let name = ''; for (let j = 0; j < 16; j++) { const c = nameRec[j]; if (c === 0 || c === 0xff) break; if (c >= 0x20 && c < 0x7f) name += String.fromCharCode(c); }
      zones.push({ index: i, name, members: parseAnytoneZoneList(listRec), hidden: isZoneHidden(zoneHiddenBm, i) });
      progress?.('Zones', k + 1, validZ.length);
    }

    // --- radio IDs (250 × 32B): like both OEMs, read only the slots the radio-ID bitmap marks present ---
    const radioIds: AnytoneRadioId[] = [];
    const rawRid = new Map<number, Buffer>();
    for (let i = 0; i < NRADIOID; i++) {
      if (!((zslMap[RADIOID_BIT_OFF + (i >> 3)] >> (i & 7)) & 1)) continue;
      const rec = await this.readRegion(radioIdAddr(i), 32);
      rawRid.set(i, rec); radioIds.push(parseAnytoneRadioId(rec, i));
      if (i % 25 === 0) progress?.('Radio IDs', i + 1, NRADIOID);
    }

    // --- talkgroup / RX group lists (fixed 250 × 320B; presence = bitmap 0x025C0B10; legacy fallback prunes by member[0]) ---
    const rawGlBm = await this.readRegion(GLIST_BITMAP, GLIST_BITMAP_LEN);
    const glBmValid = !rawGlBm.every((b) => b === 0xff);
    const groupLists: AnytoneGroupList[] = [];
    const rawGl = new Map<number, Buffer>();
    for (let i = 0; i < NGLIST; i++) {
      if (glBmValid) { if (!((rawGlBm[i >> 3] >> (i & 7)) & 1)) continue; }   // talk-group list bitmap (SET = present)
      else { const head = await this.readRegion(grouplistAddr(i), 0x40); if (head.readUInt32LE(0) === 0xffffffff) { progress?.('Talkgroup lists', i + 1, NGLIST); continue; } }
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
    const cBitmap = await this.readRegionHoles(CONTACT_BITMAP_ADDR, CONTACT_BITMAP_LEN, [0x4f0]);   // OEM reads 0x000–0x4EF only
    const validCt: number[] = [];
    let contactsTotal = 0;
    for (let i = 0; i < NCONTACTS; i++) if (!((cBitmap[i >> 3] >> (i & 7)) & 1)) { contactsTotal++; if (validCt.length < contactLimit) validCt.push(i); }
    for (let k = 0; k < validCt.length; k++) {
      const idx = validCt[k];
      const rec = (await this.readRegion(CONTACT_BASE + idx * CONTACT_STRIDE, CONTACT_STRIDE));
      rawCt.set(idx, rec);
      contacts.push(parseAnytoneContact(rec, idx));
      progress?.('Contacts', k + 1, validCt.length);
    }

    // --- analog signaling: DTMF (bytemap: 0xff = empty) / 2-Tone, 5-Tone (bit = valid) ---
    const dtmf: AnytoneDtmf[] = []; const rawDtmf = new Map<number, Buffer>();
    const rawDtmfIdx = await this.readRegion(DTMF_INDEX, DTMF_COUNT);   // list order (OEM reads + writes it)
    const dtmfMap = await this.readRegion(DTMF_BYTEMAP, DTMF_COUNT);
    for (let i = 0; i < DTMF_COUNT; i++) { if (dtmfMap[i] === 0xff) continue; const rec = await this.readRegion(DTMF_BASE + i * DTMF_STRIDE, DTMF_STRIDE); rawDtmf.set(i, rec); dtmf.push(parseAnytoneDtmf(rec, i)); }
    { const order: number[] = []; for (let p = 0; p < DTMF_COUNT && rawDtmfIdx[p] !== 0xff; p++) order.push(rawDtmfIdx[p]);   // list order = the index, like the OEM
      if (order.length === dtmf.length && order.every((sl) => rawDtmf.has(sl))) dtmf.sort((x, y) => order.indexOf(x.index) - order.indexOf(y.index)); }
    const rawDtmfSet = await this.readRegion(DTMFSET_BASE, DTMFSET_LEN);   // DTMF Setting dialog (single 0x50 element)
    const dtmfSettings = parseAnytoneDtmfSettings(rawDtmfSet);
    const twoTone: AnytoneTwoTone[] = []; const rawTwoTone = new Map<number, Buffer>();
    const ttMap = await this.readRegion(TWOTONE_BITMAP, 16);
    for (let i = 0; i < TWOTONE_COUNT; i++) { if (!((ttMap[i >> 3] >> (i & 7)) & 1)) continue; const rec = await this.readRegion(TWOTONE_BASE + i * TWOTONE_STRIDE, TWOTONE_STRIDE); rawTwoTone.set(i, rec); twoTone.push(parseAnytoneTwoTone(rec, i)); }
    const twoToneDec: AnytoneTwoToneDec[] = []; const rawTwoToneDec = new Map<number, Buffer>(); const tdMap = await this.readRegion(TWOTONEDEC_BITMAP, 16);
    for (let i = 0; i < TWOTONEDEC_COUNT; i++) { if (!((tdMap[i >> 3] >> (i & 7)) & 1)) continue; const rec = await this.readRegion(TWOTONEDEC_BASE + i * TWOTONEDEC_STRIDE, TWOTONEDEC_STRIDE); rawTwoToneDec.set(i, rec); twoToneDec.push(parseAnytoneTwoToneDec(rec, i)); }
    const fiveTone: AnytoneFiveTone[] = []; const rawFiveTone = new Map<number, Buffer>();
    const ftMap = await this.readRegion(FIVETONE_BITMAP, 16);
    for (let i = 0; i < FIVETONE_COUNT; i++) { if (!((ftMap[i >> 3] >> (i & 7)) & 1)) continue; const rec = await this.readRegion(FIVETONE_BASE + i * FIVETONE_STRIDE, FIVETONE_STRIDE); rawFiveTone.set(i, rec); fiveTone.push(parseAnytoneFiveTone(rec, i)); }
    const rawFiveToneFns = await this.readRegion(FIVETONEFN_BASE, FIVETONEFN_COUNT * FIVETONEFN_STRIDE); const fiveToneFns = parseAnytoneFiveToneFns(rawFiveToneFns);
    const rawTwoToneSet = await this.readRegion(TWOTONESET_BASE, TWOTONESET_LEN);    // 2Tone Setting dialog (0x10)
    const twoToneSettings = parseAnytoneTwoToneSettings(rawTwoToneSet);
    const rawFiveToneSet = await this.readRegion(FIVETONESET_BASE, FIVETONESET_LEN); // 5Tone Setting dialog (0x80)
    const fiveToneSettings = parseAnytoneFiveToneSettings(rawFiveToneSet);

    // --- roaming (Digital): channels + zones (bit = valid) ---
    const roamCh: AnytoneRoamCh[] = []; const rawRoamCh = new Map<number, Buffer>();
    const rcMap = await this.readRegion(ROAMCH_BITMAP, 0x20);
    for (let i = 0; i < ROAMCH_COUNT; i++) { if (!((rcMap[i >> 3] >> (i & 7)) & 1)) continue; const rec = await this.readRegion(ROAMCH_BASE + i * ROAMCH_STRIDE, ROAMCH_STRIDE); rawRoamCh.set(i, rec); roamCh.push(parseAnytoneRoamCh(rec, i)); }
    const roamZone: AnytoneRoamZone[] = [];
    const rawRoamZone = new Map<number, Buffer>();
    const rzMap = await this.readRegion(ROAMZONE_BITMAP, 0x10);
    for (let i = 0; i < ROAMZONE_COUNT; i++) { if (!((rzMap[i >> 3] >> (i & 7)) & 1)) continue; const rec = await this.readRegion(ROAMZONE_BASE + i * ROAMZONE_STRIDE, ROAMZONE_STRIDE); rawRoamZone.set(i, rec); roamZone.push(parseAnytoneRoamZone(rec, i)); }

    // --- encryption keys: ARC4 ("Normal") + AES ("Enhanced"); bitmap bit SET = slot in use (qdmr).
    //     A factory-fresh bitmap is all-0xFF (uninitialized) = zero keys; any CPS write normalizes it. ---
    const encKeys: AnytoneEncKey[] = [];
    const rawArc4 = new Map<number, Buffer>();
    const rawAes = new Map<number, Buffer>();
    // like the D878 OEM: read every ARC4 record (it never reads the bitmap, it writes it); presence = id byte (0 = empty)
    const arc4All = model.includes('878S') ? Buffer.alloc(0) : await this.readRegion(ARC4_BASE, ARC4_COUNT * ARC4_STRIDE);   // GD CPS has no ARC4 page and never reads it
    for (let i = 0; i < (arc4All.length ? ARC4_COUNT : 0); i++) { const rec = Buffer.from(arc4All.subarray(i * ARC4_STRIDE, (i + 1) * ARC4_STRIDE)); if (rec[0] === 0x00 || rec.every((b) => b === 0xff)) continue; rawArc4.set(i, rec); const k = parseAnytoneArc4(rec, i); if (k) encKeys.push(k); }
    if (model.includes('878S')) {   // GD-AT10G idents "D878S" (bytes 1-9)
      // GD-AT10G: AES bank at 0x024c8000, NO bitmap — presence = id byte (i+1). Keys are contiguous from slot 0;
      // read until a run of empty slots (cap at 64 — the vendor CPS exposes 32).
      let gaps = 0;
      for (let i = 0; i < 64 && gaps < 4; i++) { const rec = await this.readRegion(GD_AES_BASE + i * AES_STRIDE, AES_STRIDE);
        if (rec[0] === 0x00 || rec[0] === 0xff) { gaps++; continue; } gaps = 0; rawAes.set(i, rec); const k = parseAnytoneAes(rec, i, true); if (k) encKeys.push(k); }
    } else {
      // like the D878 OEM: read the whole AES bank (256 records incl. the last) — it never reads the bitmap (it writes all-present)
      const aesAll = await this.readRegion(AES_BASE, 0x4000);
      for (let i = 0; i < AES_COUNT; i++) { const rec = Buffer.from(aesAll.subarray(i * AES_STRIDE, (i + 1) * AES_STRIDE)); if (rec.every((b) => b === 0xff)) continue; rawAes.set(i, rec); const k = parseAnytoneAes(rec, i); if (k) encKeys.push(k); }
    }
    const rawBasicEnc = await this.readRegion(BASICENC_BASE, BASICENC_LEN);
    const basicEncCodes = parseBasicEncCodes(rawBasicEnc);

    // --- FM broadcast channels (Common > FM): 4B BCD freq per slot, bitmap SET=valid, + VFO freq ---
    // like the OEM: VFO + bitmap + scan bitmap first, then only the 16-byte units holding present channels
    const rawFmVfo = await this.readRegion(FM_VFO, FM_STRIDE);
    const fmBitmap = await this.readRegion(FM_BITMAP, 0x10); const rawFmScan = await this.readRegion(FM_SCAN_BITMAP, 0x10);
    const rawFmRegion = Buffer.alloc(FM_COUNT * FM_STRIDE, 0xff);
    if (!fmBitmap.every((b) => b === 0xff)) { const units = new Set<number>(); for (let i = 0; i < FM_COUNT; i++) if ((fmBitmap[i >> 3] >> (i & 7)) & 1) units.add((i * FM_STRIDE) & ~15);
      for (const u of units) (await this.readRegion(FM_BASE + u, 16)).copy(rawFmRegion, u); }
    const fmChannels: AnytoneFmChannel[] = [];
    if (!fmBitmap.every((b) => b === 0xff)) for (let i = 0; i < FM_COUNT; i++) { if (!((fmBitmap[i >> 3] >> (i & 7)) & 1)) continue; fmChannels.push({ index: i, freqMHz: fmBcdToMHz(rawFmRegion, i * FM_STRIDE), scan: ((rawFmScan[i >> 3] >> (i & 7)) & 1) === 1 }); }
    const fmVfoMHz = fmBcdToMHz(rawFmVfo, 0);
    // --- Auto Repeater Offset Frequency list (Common > Auto Repeater Offset Frequency) ---
    const rawOffsetFreq = await this.readRegion(OFFSETFREQ_BASE, OFFSETFREQ_LEN);
    const offsetFreqs = parseAnytoneOffsetFreqs(rawOffsetFreq);
    const rawHotKey = await this.readRegion(HOTKEY_BASE, HOTKEY_LEN);   // Hot Key / One-Touch (18 × 0x30)
    const hotKeys = parseAnytoneHotKeys(rawHotKey);
    const rawQuickCall = await this.readRegion(QUICKCALL_BASE, QUICKCALL_LEN); const quickCalls = parseAnytoneQuickCalls(rawQuickCall);
    // --- Prefabricated SMS: inverted bytemap (0x00=present), text in scattered banks ---
    const smsBytemap = await this.readRegionHoles(SMS_BYTEMAP, SMS_BYTEMAP_LEN, [0x70]);   // OEM skips +0x70 (it writes it as zeros)
    const sms: AnytoneSms[] = [];
    const rawSms = new Map<number, Buffer>();
    for (let n = 0; n < SMS_COUNT; n++) {
      if (!smsPresent(smsBytemap, n)) continue;
      const block = await this.readRegion(smsMsgAddr(n), SMS_MSG_STRIDE);
      rawSms.set(n, block);
      sms.push({ index: n, text: parseSmsText(block) });
    }
    const rawSmsIndex = await this.readRegion(SMS_INDEX_BASE, SMS_COUNT * 16);
    // --- Status Messages (single 0x400 region + regular bitmap) ---
    const rawStatusMsg = await this.readRegion(STATUSMSG_BASE, STATUSMSG_LEN);
    const rawStatusMsgBm = await this.readRegion(STATUSMSG_BITMAP, STATUSMSG_BITMAP_LEN);
    const statusMsgs = parseStatusMsgs(rawStatusMsg, rawStatusMsgBm);
    // --- Alarm Setting (container @0x024C1400 + call-target extension @0x024C1440) ---
    const rawAlarm = await this.readRegion(ALARM_BASE, ALARM_LEN);
    const rawAlarmExt = await this.readRegion(ALARMEXT_BASE, ALARMEXT_LEN);
    const alarm = parseAnytoneAlarm(rawAlarm, rawAlarmExt);

    // --- APRS settings (single 0x100 element) ---
    const isGdModel = model.includes('878S');
    // GD CPS reads APRS +0x000–0x0FF and +0x200.. but never +0x100–0x1FF (Fix2–8 / text — no APRS page on the GD)
    const rawAprs = isGdModel ? await this.readRegionHoles(APRS_BASE, APRS_LEN, Array.from({ length: 16 }, (_, k) => 0x100 + k * 16)) : await this.readRegion(APRS_BASE, APRS_LEN);
    const rawAprsFilter = await this.readRegion(0x02501800, 0x100);   // APRS Receive Filter (32 × [flag][call 6][SSID]) — OEM reads it (CSV-only, no dialog)
    const aprs = parseAnytoneAprs(rawAprs);
    const rawExt = await this.readRegion(EXT_SETTINGS_BASE, EXT_SETTINGS_LEN);
    const rawMasterId = isGdModel ? Buffer.alloc(MASTERID_LEN, 0xff) : await this.readRegion(MASTERID_BASE, MASTERID_LEN);   // GD CPS has no Master Id and never reads it
    const rawGpsRoam = await this.readRegion(GPSROAM_BASE, GPSROAM_COUNT * GPSROAM_STRIDE);
    // GD CPS reads Local Info +0x20–0x5F only (when its page opens); the D878 range stays as audited.
    const localInfo = parseAnytoneLocalInfo(model.includes('878S')
      ? Buffer.concat([Buffer.alloc(0x20, 0xff), await this.readRegion(LOCALINFO_BASE + 0x20, 0x40), Buffer.alloc(LOCALINFO_LEN - 0x60, 0xff)])
      : await this.readRegion(LOCALINFO_BASE, LOCALINFO_LEN));
    const rawTalkAlias = Buffer.from(rawExt.subarray(0, TALKALIAS_LEN));
    const talkAlias = parseAnytoneTalkAlias(rawTalkAlias);

    // --- general settings region: preserved losslessly (only a few fields are publicly mapped) ---
    const settings = await this.readRegionHoles(SETTINGS_ADDR, SETTINGS_LEN, [0xf0, 0x630]);   // both OEMs skip +0xF0 and +0x630 (no field there)
    for (const z of zones) { z.aPos = settings.readUInt16LE(ZONE_A_OFF + z.index * 2); z.bPos = settings.readUInt16LE(ZONE_B_OFF + z.index * 2); }

    return { model, firmware: this.firmware, channels, vfoChannels, rawCh, rawChExt, contacts, rawCt, radioIds, rawRid, rawChBm, rawZsl: zslMap, rawGlBm, rawCtBm: cBitmap, contactsTotal, zones, rawZname, rawZlist, rawZoneHidden: zoneHiddenBm, groupLists, rawGl, scanLists, rawSl, settings, dtmf, rawDtmf, rawDtmfBm: dtmfMap, rawDtmfIdx, dtmfSettings, rawDtmfSet, twoTone, rawTwoTone, rawTwoToneBm: ttMap, twoToneDec, rawTwoToneDec, rawTwoToneDecBm: tdMap, twoToneSettings, rawTwoToneSet, fiveToneSettings, rawFiveToneSet, fiveTone, rawFiveTone, rawFiveToneBm: ftMap, fiveToneFns, rawFiveToneFns, roamCh, rawRoamCh, roamZone, rawRoamZone, encKeys, rawArc4, rawAes, basicEncCodes, rawBasicEnc, fmChannels, fmVfoMHz, rawFmRegion, rawFmBm: fmBitmap, rawFmScan, rawFmVfo, offsetFreqs, rawOffsetFreq, hotKeys, rawHotKey, quickCalls, rawQuickCall, sms, rawSms, rawSmsBm: smsBytemap, rawSmsIndex, statusMsgs, rawStatusMsg, rawStatusMsgBm, alarm, rawAlarm, rawAlarmExt, aprs, rawAprs, rawAprsFilter, talkAlias, rawTalkAlias, rawExt, masterId: parseAnytoneMasterId(rawMasterId), rawMasterId, gpsRoam: parseAnytoneGpsRoam(rawGpsRoam), rawGpsRoam, localInfo };
  }

  /**
   * Write edited records back (raw-baseline: untouched bytes pass through). Each `edits.*` array,
   * when present, replaces those records on the radio. Encoders are passed in from the codec module.
   */
  async upload(
    edits: {
      channels?: Array<{ rec: Buffer; addr: number }>;
      chExt?: Array<{ rec: Buffer; addr: number }>;       // per-channel extension (ch+0x2000): TX color code etc.
      radioIds?: Array<{ rec: Buffer; addr: number }>;
      zoneNames?: Array<{ rec: Buffer; addr: number }>;
      zoneLists?: Array<{ rec: Buffer; addr: number }>;
      groupLists?: Array<{ rec: Buffer; addr: number }>;
      scanLists?: Array<{ rec: Buffer; addr: number }>;
      contacts?: Array<{ rec: Buffer; addr: number }>;   // 100B — alignment-safe write
      roamCh?: Array<{ rec: Buffer; addr: number }>;      // 0x20 — 16-aligned
      roamZone?: Array<{ rec: Buffer; addr: number }>;    // 0x80 — 16-aligned
      dtmf?: Array<{ rec: Buffer; addr: number }>;        // 0x18 — alignment-safe write
      twoTone?: Array<{ rec: Buffer; addr: number }>;
      fiveTone?: Array<{ rec: Buffer; addr: number }>;
      arc4?: Array<{ rec: Buffer; addr: number }>;        // 0x10 — 16-aligned ARC4 key records
      aes?: Array<{ rec: Buffer; addr: number }>;         // 0x40 — 16-aligned AES key records
      basicEncRegion?: Buffer;
      arc4Bitmap?: { addr: number; bm: Buffer };          // whole ARC4 key bitmap (normalized on any key edit)
      aesBitmap?: { addr: number; bm: Buffer };           // whole AES key bitmap
      dtmfSetRegion?: Buffer;                             // whole 0x50 DTMF Setting element (written at DTMFSET_BASE)
      twoToneSetRegion?: Buffer;                          // whole 0x10 2Tone Setting element (at TWOTONESET_BASE)
      fiveToneSetRegion?: Buffer;                         // whole 0x80 5Tone Setting element (at FIVETONESET_BASE)
      fmRegion?: Buffer;                                  // whole 0x200 FM channel region (written at FM_BASE)
      fmBitmap?: Buffer;                                  // 16B FM presence bitmap (written at FM_BITMAP)
      fmVfo?: Buffer;                                     // 4B FM VFO freq (written at FM_VFO)
      offsetFreqRegion?: Buffer;                          // whole 0x3f0 offset-frequency table (at OFFSETFREQ_BASE)
      hotKeyRegion?: Buffer;                              // whole 0x360 hot-key region (at HOTKEY_BASE)
      quickCallRegion?: Buffer;
      fiveToneFnRegion?: Buffer;                          // 16 × 0x20 at FIVETONEFN_BASE                           // 0x10 Analog Quick Call (at QUICKCALL_BASE)
      smsText?: Array<{ rec: Buffer; addr: number }>;     // per-message 0x100 text blocks (scattered bank addrs)
      smsBytemap?: Buffer;                                // 0x90 presence bytemap (at SMS_BYTEMAP)
      smsIndex?: Buffer;                                  // 100 × 16 index chain (at SMS_INDEX_BASE)
      statusMsgRegion?: Buffer;                           // whole 0x400 status-message region (at STATUSMSG_BASE)
      statusMsgBitmap?: Buffer;                           // 0x10 status-message bitmap (at STATUSMSG_BITMAP)
      alarmRegion?: Buffer;                               // whole 0x20 alarm container (at ALARM_BASE)
      alarmExtRegion?: Buffer;                            // whole 0x30 alarm extension (at ALARMEXT_BASE)
      aprsRegion?: Buffer;                                // whole APRS element (written at APRS_BASE)
      talkAliasRegion?: Buffer;                           // Talk Alias settings (written at TALKALIAS_BASE)
      zoneHidden?: Buffer;                                // 32B hidden-zone bitmap (written at ZONE_HIDDEN_BITMAP)
      settingsRegion?: Buffer;                            // whole general-settings region (written at SETTINGS_ADDR)
      extra?: Array<{ addr: number; data: Buffer }>;       // 16B structural writes (presence bitmaps, contact index list / ID map) — written LAST
    },
    progress?: (label: string, done: number, total: number) => void,
  ): Promise<void> {
    await this.ident();
    const patch = await this.recordEdits(edits, progress);
    await this.flushBlocks(patch, progress);
    await this.end();
  }

  /** Phase 1 of a write: RECORD every byte the edits change (addr → byte). No radio I/O. */
  async recordEdits(edits: Parameters<AnytoneSession['upload']>[0], progress?: (label: string, done: number, total: number) => void): Promise<Map<number, number>> {
    this.recorder = new Map<number, number>();
    try {
    if (edits.settingsRegion) { const r = edits.settingsRegion; for (let o = 0; o < r.length; o += 16) { await this.writeBlock(SETTINGS_ADDR + o, r.subarray(o, o + 16)); progress?.('Settings', o + 16, r.length); } }
    const aligned: Array<[string, Array<{ rec: Buffer; addr: number }>]> = [
      ['Channels', edits.channels ?? []], ['Channel ext', edits.chExt ?? []], ['Radio IDs', edits.radioIds ?? []],
      ['Zone names', edits.zoneNames ?? []], ['Zone lists', edits.zoneLists ?? []],
      ['Talkgroup lists', edits.groupLists ?? []], ['Scan lists', edits.scanLists ?? []],
      ['Roaming channels', edits.roamCh ?? []], ['Roaming zones', edits.roamZone ?? []],
      ['ARC4 keys', edits.arc4 ?? []], ['AES keys', edits.aes ?? []],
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
    if (edits.talkAliasRegion) { const r = edits.talkAliasRegion; for (let o = 0; o < r.length; o += 16) { await this.writeBlock(TALKALIAS_BASE + o, r.subarray(o, o + 16)); progress?.('Talk Alias', o + 16, r.length); } }
    if (edits.zoneHidden) { await this.writeAligned(ZONE_HIDDEN_BITMAP, edits.zoneHidden); progress?.('Zone hide', 1, 1); }
    const extra = edits.extra ?? [];
    for (let k = 0; k < extra.length; k++) { await this.writeBlock(extra[k].addr, extra[k].data); progress?.('Bitmaps & index', k + 1, extra.length); }
    if (edits.basicEncRegion) { await this.writeAligned(BASICENC_BASE, edits.basicEncRegion); progress?.('Basic encryption codes', 1, 1); }
    if (edits.arc4Bitmap) { await this.writeAligned(edits.arc4Bitmap.addr, edits.arc4Bitmap.bm); progress?.('ARC4 bitmap', 1, 1); }
    if (edits.aesBitmap) { await this.writeAligned(edits.aesBitmap.addr, edits.aesBitmap.bm); progress?.('AES bitmap', 1, 1); }
    if (edits.dtmfSetRegion) { await this.writeAligned(DTMFSET_BASE, edits.dtmfSetRegion); progress?.('DTMF settings', 1, 1); }
    if (edits.twoToneSetRegion) { await this.writeAligned(TWOTONESET_BASE, edits.twoToneSetRegion); progress?.('2Tone settings', 1, 1); }
    if (edits.fiveToneSetRegion) { await this.writeAligned(FIVETONESET_BASE, edits.fiveToneSetRegion); progress?.('5Tone settings', 1, 1); }
    if (edits.fmRegion) { await this.writeAligned(FM_BASE, edits.fmRegion); progress?.('FM channels', 1, 1); }
    if (edits.fmBitmap) { await this.writeAligned(FM_BITMAP, edits.fmBitmap); progress?.('FM bitmap', 1, 1); }
    if (edits.fmVfo) { await this.writeBytesAt(FM_VFO, edits.fmVfo); progress?.('FM VFO', 1, 1); }
    if (edits.offsetFreqRegion) { await this.writeAligned(OFFSETFREQ_BASE, edits.offsetFreqRegion); progress?.('Offset freqs', 1, 1); }
    if (edits.hotKeyRegion) { await this.writeAligned(HOTKEY_BASE, edits.hotKeyRegion); progress?.('Hot keys', 1, 1); }
    if (edits.quickCallRegion) await this.writeAligned(QUICKCALL_BASE, edits.quickCallRegion);
    if (edits.fiveToneFnRegion) await this.writeAligned(FIVETONEFN_BASE, edits.fiveToneFnRegion);
    const smsT = edits.smsText ?? [];
    for (let k = 0; k < smsT.length; k++) { await this.writeAligned(smsT[k].addr, smsT[k].rec); progress?.('SMS text', k + 1, smsT.length); }
    if (edits.smsBytemap) { await this.writeAligned(SMS_BYTEMAP, edits.smsBytemap); progress?.('SMS bytemap', 1, 1); }
    if (edits.smsIndex) { await this.writeAligned(SMS_INDEX_BASE, edits.smsIndex); progress?.('SMS index', 1, 1); }
    if (edits.statusMsgRegion) { await this.writeAligned(STATUSMSG_BASE, edits.statusMsgRegion); progress?.('Status msgs', 1, 1); }
    if (edits.statusMsgBitmap) { await this.writeAligned(STATUSMSG_BITMAP, edits.statusMsgBitmap); progress?.('Status msg bitmap', 1, 1); }
    if (edits.alarmRegion) { await this.writeAligned(ALARM_BASE, edits.alarmRegion); progress?.('Alarm', 1, 1); }
    if (edits.alarmExtRegion) { await this.writeAligned(ALARMEXT_BASE, edits.alarmExtRegion); progress?.('Alarm ext', 1, 1); }
    } finally { var patch = this.recorder; this.recorder = null; }
    return patch!;
  }

  /** D878 flash erase unit: channel banks were proven to erase 16 KB at a time (2026-12-21 HW test #2) — use 16 KB everywhere. */
  static readonly ERASE_UNIT = 0x4000;
  /** Digital Contact List (DMR-ID database), read EXACTLY like the OEM (fake-radio trace 2026-12-21): 16-byte requests only — the
   *  limits block, then the entry banks up to the end address; the index is never read. Entries are parsed in order.
   *  Addresses by model (ident): D878 limits 0x04840000 / entries 0x05500000; GD-AT10G ("878S") 0x044C0000 / 0x04500000 — the GD
   *  CPS reads exactly that (fake-radio trace 2026-12-21) and never touches the D878 addresses. */
  async readUserDb(progress?: (label: string, done: number, total: number) => void): Promise<AnytoneUser[]> {
    const L = udbLayout(await this.ident());
    const lim = await this.readBlock16(L.limits); const count = lim.readUInt32LE(0); const endPhys = lim.readUInt32LE(4);
    if (count === 0 || count > L.max || endPhys < L.entries || endPhys === 0xffffffff) return [];
    const bank = Math.floor((endPhys - L.entries) / UDB_STRIDE); const total = bank * UDB_ENTRY_BANK + ((endPhys - L.entries) % UDB_STRIDE);
    if (total <= 0 || total > L.max * 100) return [];
    const virt = Buffer.alloc(Math.ceil(total / 16) * 16); const nblk = virt.length / 16;
    for (let k = 0; k < nblk; k++) { (await this.readBlock16(udbEntryAddr(k * 16, L))).copy(virt, k * 16); if (k % 64 === 0) progress?.('Digital Contact List', k, nblk); }
    const out: AnytoneUser[] = []; let v = 0;
    for (let n = 0; n < count && v < total; n++) { const { user, len } = parseUserEntry((addr, len2) => { const vv = virtOf(addr, L); return virt.subarray(vv, vv + len2); }, v, L); out.push(user); v += len; }
    return out;
  }
  /** Write a Digital Contact List exactly as the OEM does: every block of encodeUserDb, ascending, ONE write-only session (no reads). */
  async writeUserDb(users: AnytoneUser[], model: string, progress?: (label: string, done: number, total: number) => void): Promise<number> {
    const L = udbLayout(model);   // encode BEFORE ident (no idle gap inside the session); the ident must match the model read earlier
    const blocks = encodeUserDb(users, L); const addrs = Array.from(blocks.keys()).sort((a, b) => a - b); let n = 0;
    const id = await this.ident(); if (udbLayout(id) !== L) { await this.end(); throw new Error(`radio model changed (${id} vs ${model}) — read it again`); }
    for (const a of addrs) { await this.rawWriteBlock(a, blocks.get(a)!); if (++n % 64 === 0) progress?.('Digital Contact List', n, addrs.length); }
    await this.end(); return addrs.length;
  }
  /** Boot image / Standby BK Picture 1 / 2 (160×128 RGB565, 0xA000 bytes) — read and written exactly like the OEM 3.06 Tool dialogs
   *  (fake-radio traces 2026-12-21): 2560 sixteen-byte reads; write = one write-only session, 2560 blocks ascending, no reads. */
  static readonly PICTURE_ADDR: Record<string, number> = { boot: 0x02ac0000, bk1: 0x02b00000, bk2: 0x02b80000 };
  static readonly PICTURE_LEN = 0xa000;
  async readPicture(which: string, progress?: (label: string, done: number, total: number) => void, alreadyIdent = false): Promise<Buffer> {
    const base = AnytoneSession.PICTURE_ADDR[which]; if (base === undefined) throw new Error('unknown picture');
    if (!alreadyIdent) await this.ident(); const out = Buffer.alloc(AnytoneSession.PICTURE_LEN); const n = out.length / 16;
    for (let k = 0; k < n; k++) { (await this.readBlock16(base + k * 16)).copy(out, k * 16); if (k % 64 === 0) progress?.('Picture', k, n); }
    return out;
  }
  async writePicture(which: string, data: Buffer, progress?: (label: string, done: number, total: number) => void): Promise<void> {
    const base = AnytoneSession.PICTURE_ADDR[which]; if (base === undefined || data.length !== AnytoneSession.PICTURE_LEN) throw new Error('bad picture');
    await this.ident(); const n = data.length / 16;
    for (let k = 0; k < n; k++) { await this.rawWriteBlock(base + k * 16, data.subarray(k * 16, k * 16 + 16)); if (k % 64 === 0) progress?.('Picture', k, n); }
    await this.end();
  }
  /** GPS Satellite Data (11 × 0x200 @0x02EC0000) — written exactly like the OEM 3.06 dialog: one write-only session, ascending, no reads. */
  async writeSatellites(data: Buffer, progress?: (label: string, done: number, total: number) => void): Promise<void> {
    if (data.length !== 0x1600) throw new Error('bad satellite data');
    await this.ident(); const n = data.length / 16;
    for (let k = 0; k < n; k++) { await this.rawWriteBlock(0x02ec0000 + k * 16, data.subarray(k * 16, k * 16 + 16)); if (k % 32 === 0) progress?.('Satellite data', k, n); }
    await this.end();
  }
  static unitsOf(patch: Map<number, number>): number[] { const U = AnytoneSession.ERASE_UNIT; return Array.from(new Set(Array.from(patch.keys()).map((a) => a - (a % U)))).sort((x, y) => x - y); }
  /** Read whole erase units (do this in its OWN session — HW test #2 lost data when reads preceded writes in one session). */
  async readUnits(units: number[], progress?: (label: string, done: number, total: number) => void): Promise<Map<number, Buffer>> {
    const img = new Map<number, Buffer>(); await this.ident();
    for (let k = 0; k < units.length; k++) { img.set(units[k], await this.readRegion(units[k], AnytoneSession.ERASE_UNIT)); progress?.('Reading flash blocks', k + 1, units.length); }
    return img;
  }
  /** Write patched erase units: a fresh session, NO reads, each unit completely, ascending, once (the OEM's proven pattern). */
  async writeUnits(img: Map<number, Buffer>, patch: Map<number, number>, progress?: (label: string, done: number, total: number) => void, alreadyIdent = false, extra: Array<[number, Buffer]> = []): Promise<void> {
    const U = AnytoneSession.ERASE_UNIT; if (!alreadyIdent) await this.ident();
    for (const [a, v] of patch) { const b = img.get(a - (a % U)); if (!b) throw new Error('unit not read: 0x' + (a - (a % U)).toString(16)); b[a % U] = v; }
    // whole units + the OEM's companion blocks (AES bitmap, GPS Roaming) merged into ONE ascending run
    const blocks: Array<[number, Buffer]> = [];
    for (const [base, b] of img) for (let o = 0; o < U; o += 16) blocks.push([base + o, b.subarray(o, o + 16)]);
    for (const [a, d] of extra) if (!img.has(a - (a % U))) blocks.push([a, d]);
    blocks.sort((x, y) => x[0] - y[0]); let done = 0;
    for (const [a, d] of blocks) { await this.rawWriteBlock(a, d); if (++done % 64 === 0) progress?.('Writing flash blocks', done, blocks.length); }
    await this.end();
  }
  /** GD-AT10G only (HW test #6, 2026-12-22): writing units 0x024C0000/0x024C4000 also clears the GD's AES keys at 0x024C8000, and
   *  key blocks written later in that SAME session do not stick — a separate write-only session after it does (that is how the
   *  keys were restored). Call BEFORE readUnits: the key unit is taken out of the read/write units (the GD CPS never reads it
   *  whole), its patch bytes are applied to the key records read from the radio, and the 16-byte blocks of every present record
   *  (id byte ≠ 00/FF) are returned for the third session. blocks = [] → no key pass (no AES-area unit is written). */
  static gdKeyPass(units: number[], patch: Map<number, number>, rawAes: Map<number, Buffer>): { units: number[]; blocks: Array<[number, Buffer]> } {
    const K = 0x024c8000, SPAN = 64 * 0x40;
    if (![0x024c0000, 0x024c4000, K].some((u) => units.includes(u))) return { units, blocks: [] };
    const area = Buffer.alloc(SPAN, 0x00);
    for (const [i, r] of rawAes) if (i < 64) r.copy(area, i * 0x40, 0, 0x40);
    for (const [a, v] of [...patch]) if (a >= K && a < K + AnytoneSession.ERASE_UNIT) { if (a - K >= SPAN) throw new Error('GD AES edit outside the key records'); area[a - K] = v; patch.delete(a); }
    const blocks: Array<[number, Buffer]> = [];
    for (let i = 0; i < 64; i++) { if (area[i * 0x40] === 0x00 || area[i * 0x40] === 0xff) continue;
      for (let o = 0; o < 0x40; o += 16) blocks.push([K + i * 0x40 + o, Buffer.from(area.subarray(i * 0x40 + o, i * 0x40 + o + 16))]); }
    return { units: units.filter((u) => u !== K), blocks };
  }
  /** Write-only session of loose 16-byte blocks (ascending, once, then END) — the GD key pass. */
  async writeBlocks(blocks: Array<[number, Buffer]>, alreadyIdent = false): Promise<void> {
    if (!alreadyIdent) await this.ident();
    for (const [a, d] of blocks) await this.rawWriteBlock(a, d);   // in the given order (the GD pass: keys, then gdTail)
    await this.end();
  }
  /** GD HW test #7 (2026-12-22): after the key pass the GD read 0x024C1000–1FFF (5-Tone/DTMF/2-Tone settings) back all FF although
   *  session 2 wrote it (test #6, no key pass, kept it). So the 3rd session rewrites that range after the keys: every non-FF block
   *  of the written image there (call AFTER writeUnits, which applies the patch to img). */
  static gdTail(img: Map<number, Buffer>): Array<[number, Buffer]> {
    const u = img.get(0x024c0000); if (!u) return [];
    const out: Array<[number, Buffer]> = [];
    for (let o = 0x1000; o < 0x2000; o += 16) { const b = u.subarray(o, o + 16); if (!b.every((x) => x === 0xff)) out.push([0x024c0000 + o, Buffer.from(b)]); }
    return out;
  }
  /** The radio clears the AES key bank (+ its bitmap) when unit 0x024C0000 is written, and GPS Roaming when unit 0x02500000 is
   *  (D878UV2, 2026-12-21: AES keys lost after HW test #4, restored from backup). The OEM therefore rewrites them right after those
   *  units in every write. Returns the extra units to read and the companion blocks to write, OEM-style. */
  static companions(units: number[], gpsRoam: Buffer | undefined, gd = false): { readUnits: number[]; extra: (img: Map<number, Buffer>) => Array<[number, Buffer]> } {
    const has = (u: number) => units.includes(u); const read: number[] = [];
    const aes = has(0x024c0000) || has(0x024c4000) || has(0x024c8000);
    if (aes && !has(0x024c4000)) read.push(0x024c4000);
    return { readUnits: read, extra: (img) => {
      const out: Array<[number, Buffer]> = [];
      // GD CPS v1.27 capture (fake radio, 2026-12-21): rewrites the 0x024C4000 bank + GPS like the D878 OEM but NEVER writes
      // 0x024C8000 (= Massi's GD AES bank) — so no bitmap on the GD.
      if (aes && !gd && !img.has(0x024c8000)) { const bank = img.get(0x024c4000); if (bank) { const bm = Buffer.alloc(0x20, 0xff); let any = false;
        for (let i = 0; i < 255; i++) { const rec = bank.subarray(i * 0x40, i * 0x40 + 0x40); const present = !rec.every((b) => b === 0xff); any ||= present; if (!present) bm[i >> 3] &= ~(1 << (i & 7)); }
        bm[31] &= 0x7f; void any; out.push([0x024c8000, bm.subarray(0, 16)], [0x024c8010, bm.subarray(16, 32)]); } }   // OEM: all 255 present → FF…FF7F
      if (has(0x02500000) && !gpsRoam) throw new Error('GPS Roaming not read — read the radio first (writing unit 0x02500000 clears it)');
      if (has(0x02500000) && gpsRoam && !units.includes(0x02504000)) for (let o = 0; o < gpsRoam.length; o += 16) out.push([0x02504000 + o, gpsRoam.subarray(o, o + 16)]);
      return out; } };
  }

  /**
   * Write recorded bytes the only way this radio's flash tolerates (D878 incident 2026-12-21): it erases an 8 KB block when a write
   * enters / re-enters it, so a partial or interleaved write blanks the rest of the block. Like the OEM, each touched block is
   * rewritten completely, ascending, exactly once: READ every touched block first (no reads once writing starts), apply the
   * edits, then write all 512 16-byte chunks of each block in address order.
   */
  private async flushBlocks(patch: Map<number, number>, progress?: (label: string, done: number, total: number) => void): Promise<void> {
    const BLK = AnytoneSession.ERASE_UNIT;
    const blocks = Array.from(new Set(Array.from(patch.keys()).map((a) => a - (a % BLK)))).sort((x, y) => x - y);
    const img = new Map<number, Buffer>();
    for (let k = 0; k < blocks.length; k++) { img.set(blocks[k], await this.readRegion(blocks[k], BLK)); progress?.('Reading flash blocks', k + 1, blocks.length); }
    for (const [a, v] of patch) img.get(a - (a % BLK))![a % BLK] = v;
    const total = blocks.length * (BLK / 16); let done = 0;
    for (const base of blocks) { const b = img.get(base)!; for (let o = 0; o < BLK; o += 16) { await this.rawWriteBlock(base + o, b.subarray(o, o + 16)); if (++done % 64 === 0) progress?.('Writing flash blocks', done, total); } }
  }
}
