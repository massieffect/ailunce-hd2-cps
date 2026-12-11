// Anytone .rdt codeplug FILE parser (covers the Anytone D878UVII+ and its rebrand, the Radioddity
// GD-AT10G — both report model "D878S" in the header and share this .rdt file layout).
//
// This is the OEM CPS's own serialized file format — a COMPLETELY different layout from the radio's
// flash memory image that the serial protocol reads (that lives in anytone.ts). Reverse-engineered
// from real codeplugs (Maximus Radioddity.rdt), byte-validated against the published GMRS channel
// table (ch1-22 exact) and his real CTCSS/DCS tones.
//
// FILE LAYOUT
//   0x00          header: "V1294" <ver bytes> model "D878S" <…> radio-name "F123456789ABCDE"
//   ~0x1ae        CHANNEL block — variable-length records, contiguous, index-sequenced
//   after chans   CONTACT block, then ZONE block (name + member channel-indices),
//                 RADIO-ID block ("001Maximus"…), Prefab SMS, APRS, Roaming, AES keys, "V1294" footer
//
// CHANNEL RECORD (variable length): [0x30 header][name, NUL-terminated, max 16][0x19 trailer]
//   record length = 0x30 + min(nameLen,16) + (nameLen<16 ? 1 : 0) + 0x19
//   (⚠ a 16-char name has NO NUL — the one historical bug here was adding a phantom NUL for full
//    names, which drifted the walk after the first 16-char channel.)
//   +0x00  u16 LE  record index (sequential; the first channel is not 0 — lower indices belong to
//                  the contact/radio-id tables that share the index space)
//   +0x01  0x0f marks a VFO pseudo-channel ("Channel VFO A/B")
//   +0x02  u32 LE  rx freq, 10 Hz units  (462.5625 MHz = 46256250)
//   +0x06  tx mode: 0 simplex/explicit-tx, 1 +offset, 2 −offset
//   +0x07  u32 LE  tx freq (when +0x06==0) OR the offset amount (when +0x06==1/2), 10 Hz units
//   +0x0b  0 analog / 1 digital
//   +0x12  rx tone: [type: 0 off / 1 CTCSS / 2 DCS]; CTCSS index @+0x13, DCS code @+0x14
//   +0x16  tx tone: same shape (index @+0x17, DCS code @+0x18)
//   +0x1c  digital contact/talkgroup slot reference (raw)
//   +0x28  DMR color code (0-15)
//   +0x2d  encryption-key index (0 = none; set on his encrypted "EN-BU" channels)
import type { Tone } from './hd2.js';
import type { AnytoneChannel, AnytoneContact, AnytoneZone, AnytoneRadioId } from './anytone.js';

const NAME_OFF = 0x30;
const NAME_LEN = 16;
const TRAILER = 0x19;        // GD-AT10G / D878S

// Anytone CTCSS list (index→Hz). Verified: 0x0f=107.2, 0x17=141.3, 0x23=183.5 against his channels.
const CTCSS = [62.5, 67.0, 69.3, 71.9, 74.4, 77.0, 79.7, 82.5, 85.4, 88.5, 91.5, 94.8, 97.4, 100.0,
  103.5, 107.2, 110.9, 114.8, 118.8, 123.0, 127.3, 131.8, 136.5, 141.3, 146.2, 151.4, 156.7, 159.8,
  162.2, 165.5, 167.9, 171.3, 173.8, 177.3, 179.9, 183.5, 186.2, 189.9, 192.8, 196.6, 199.5, 203.5,
  206.5, 210.7, 218.1, 225.7, 229.1, 233.6, 241.8, 250.3, 254.1];

export interface RdtCodeplug {
  model: string;
  radioName: string;
  channels: AnytoneChannel[];
  contacts: AnytoneContact[];
  zones: AnytoneZone[];
  radioIds: AnytoneRadioId[];
}

function u32le10ToMHz(buf: Buffer, off: number): number {
  if (off + 4 > buf.length) return NaN;
  return (buf.readUInt32LE(off) * 10) / 1e6;
}
function validFreq(mhz: number): boolean {
  return (mhz >= 130 && mhz <= 180) || (mhz >= 400 && mhz <= 520);
}
/** NUL-terminated (or 16-char) printable name at buf+off. '' if not a clean name. */
function nameAt(buf: Buffer, off: number): string {
  let s = '';
  for (let i = 0; i < NAME_LEN; i++) {
    const c = buf[off + i];
    if (c === 0x00) break;
    if (c < 0x20 || c >= 0x7f) return '';
    s += String.fromCharCode(c);
  }
  return s;
}
/** NUL-terminated name length at rec+0x30, or -1 if it is not a clean printable name. */
function nameLenAt(buf: Buffer, rec: number): number {
  const o = rec + NAME_OFF;
  for (let i = 0; i < NAME_LEN; i++) {
    const c = buf[o + i];
    if (c === 0x00) return i > 0 ? i : -1;
    if (c < 0x20 || c >= 0x7f) return -1;
  }
  return NAME_LEN;   // full 16 chars, no NUL
}
/** Bytes consumed by one channel record whose name is `nl` chars. */
function recLen(nl: number): number {
  return NAME_OFF + (nl >= NAME_LEN ? NAME_LEN : nl + 1) + TRAILER;
}

function decodeTone(buf: Buffer, off: number): Tone {
  const type = buf[off];
  if (type === 1) return { type: 'ctcss', hz: CTCSS[buf[off + 1]] ?? 67.0 };
  if (type === 2 || type === 3) {
    // DCS code = octal reading of the code byte (+0x02), high overflow byte at +0x01 for codes > D377.
    const raw = (buf[off + 1] << 8) | buf[off + 2];
    const code = parseInt(raw.toString(8), 10);
    return { type: type === 3 ? 'dcsI' : 'dcsN', code };
  }
  return { type: 'off' };
}

/** Count how many consecutive clean channel records walk forward from `start`. */
function walkCount(buf: Buffer, start: number): number {
  let rec = start, n = 0;
  while (rec + NAME_OFF + NAME_LEN <= buf.length) {
    const nl = nameLenAt(buf, rec);
    if (nl <= 0 || !validFreq(u32le10ToMHz(buf, rec + 0x02))) break;
    n++;
    rec += recLen(nl);
  }
  return n;
}

/** The channel block = the offset that yields the LONGEST clean walk (so a stray printable run in
 *  the header, e.g. the radio-owner name, can't be mistaken for it). */
function findChannelStart(buf: Buffer): number {
  let best = -1, bestLen = 0;
  for (let o = 0; o < Math.min(buf.length, 0x400); o++) {
    if (nameLenAt(buf, o) <= 0 || !validFreq(u32le10ToMHz(buf, o + 0x02))) continue;
    const len = walkCount(buf, o);
    if (len > bestLen) { bestLen = len; best = o; }
  }
  return bestLen >= 3 ? best : -1;
}

/** A channel record → an AnytoneChannel in the same shape `readAnytone` returns (so the editor,
 *  grid and write mapping all consume it identically). Fields the .rdt does not carry get the
 *  radio's factory defaults. */
function parseChannel(buf: Buffer, rec: number, num: number): AnytoneChannel {
  const index = buf.readUInt16LE(rec);
  const name = nameAt(buf, rec + NAME_OFF);
  const rxMHz = u32le10ToMHz(buf, rec + 0x02);
  const txMode = buf[rec + 0x06];
  const txField = u32le10ToMHz(buf, rec + 0x07);
  const txMHz = txMode === 1 ? rxMHz + txField : txMode === 2 ? rxMHz - txField : (txField > 0 ? txField : rxMHz);
  const digital = buf[rec + 0x0b] === 1;
  const contactRef = buf.readUInt16LE(rec + 0x1c);
  return {
    num, index, name, rxMHz, txMHz,
    mode: digital ? 1 : 0,
    power: 2,            // High — .rdt power byte not yet isolated; radio default
    wide: true,          // 25 kHz default — bandwidth byte not yet isolated
    rxOnly: false,
    rxTone: decodeTone(buf, rec + 0x12),
    txTone: decodeTone(buf, rec + 0x16),
    contactIndex: digital ? contactRef : 0xffff,
    admit: 0,
    colorCode: digital ? (buf[rec + 0x28] & 0x0f) : 0,
    slot2: false,
    scanListIndex: 0xff,
    rxGroupIndex: 0xff,
    radioId: 0,
    repeaterMode: txMode,          // 0 Simplex / 1 + / 2 −
    talkaround: false, callConfirm: false, workAlone: false, rxAPRS: false, smsConfirm: false,
    squelchMode: 0, optSignal: 0, pttID: 0, dtmfID: 0, twoToneID: 0, twoToneDecode: 0, fiveToneID: 0,
    autoScan: false, excludeRoaming: false, dataAckDisable: false, ranging: false, talkerAlias: false,
    extendEncType: 0,
    aesKeyIndex: digital ? buf[rec + 0x2d] : 0,
    arc4KeyIndex: 0,
    multipleKey: false, randomKey: false, smsForbid: false,
    freqCorrection: 0, reverse: false, slotSuit: false, aprsReportFreq: 0,
  };
}

/** Walk the contiguous channel block. */
function parseChannels(buf: Buffer, start: number): { channels: AnytoneChannel[]; end: number } {
  const channels: AnytoneChannel[] = [];
  let rec = start;
  while (rec + NAME_OFF + NAME_LEN <= buf.length) {
    const nl = nameLenAt(buf, rec);
    if (nl < 0) break;
    if (nl === 0) break;
    if (!validFreq(u32le10ToMHz(buf, rec + 0x02))) break;
    channels.push(parseChannel(buf, rec, channels.length + 1));
    rec += recLen(nl);
  }
  return { channels, end: rec };
}

/** Zones live after the channel block as: [name NUL][u8 zone#][u8 count][count × u16 member index].
 *  Members are channel record-indices, mapped back to channels via their `index` field. We require
 *  every member to be a real channel index — that alone rejects the SMS / APRS / key text that also
 *  lives in this part of the file, so we can scan the whole tail safely. */
function parseZones(buf: Buffer, from: number, to: number, validIndices: Set<number>): AnytoneZone[] {
  const zones: AnytoneZone[] = [];
  let o = from;
  while (o < to - 4) {
    const nm = nameAt(buf, o);
    if (nm.length >= 2) {
      const after = o + nm.length + 1;          // past NUL
      const count = buf[after + 1];             // [after]=zone#, [after+1]=member count
      const memStart = after + 2;
      if (count > 0 && count <= 250 && memStart + count * 2 <= buf.length) {
        const members: number[] = [];
        let ok = true;
        for (let i = 0; i < count; i++) {
          const v = buf.readUInt16LE(memStart + i * 2);
          if (!validIndices.has(v)) { ok = false; break; }
          members.push(v);
        }
        if (ok) {
          zones.push({ index: zones.length, name: nm, members, hidden: false });
          o = memStart + count * 2;
          continue;
        }
      }
    }
    o++;
  }
  return zones;
}

export function parseRdt(buf: Buffer): RdtCodeplug {
  const header = buf.subarray(0, 0x40).toString('latin1');
  const model = (header.match(/D878\w?|GD-?AT10G|D578\w?/)?.[0]) ?? 'D878S';
  const radioName = (buf.subarray(0x30, 0x90).toString('latin1').match(/[A-Za-z0-9 _-]{3,16}/)?.[0] ?? '').trim();

  const start = findChannelStart(buf);
  if (start < 0) return { model, radioName, channels: [], contacts: [], zones: [], radioIds: [] };
  const { channels, end } = parseChannels(buf, start);
  const validIndices = new Set(channels.map((c) => c.index));
  const zones = parseZones(buf, end, buf.length, validIndices);

  return { model, radioName, channels, contacts: [], zones, radioIds: [] };
}
