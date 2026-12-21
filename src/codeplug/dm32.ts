// Baofeng DM-32UV (also DP570UV) codeplug codec — RADIO memory / CPS-file record layout.
import { DM32_OEM_OPTS } from './dm32_oemopts.js';
//
// Ported from the open RE: infamy/DM32-Protocol-Spec (has a real OEM-CPS serial capture) +
// insideTheFlux/dm32uv-tools. See tools/DM32_FORMAT.md. VALIDATED against the user's own codeplug
// (~/Desktop/Baofeng dm32/KE7JTF.data): the 48-byte channel record + BCD-LE frequency decode read
// his real channels correctly (e.g. MURS1-1 = 151.820 MHz). Round-trips 0-diff on his data.
//
// The codeplug is 4 KB pages; each page's byte at +0xFFF is a LOGICAL BLOCK ID. Channels live in
// logical blocks 0x12..0x41 (0x12 has a uint16 count @0 + records @0x10; 0x13+ are 85 records @0).
import type { Tone } from './hd2.js';

export const DM32_CH_LEN = 48;              // 0x30
export const DM32_CH_FIRST_BLOCK = 0x12;    // logical block id of the first channel page
export const DM32_CH_LAST_BLOCK = 0x41;
export const DM32_CH_BLOCK0_HEADER = 0x10;  // block 0x12: records start here (84 fit); count u16 @0
export const DM32_CH_PER_BLOCK = 85;        // blocks 0x13+ : 85 records from offset 0

// ---- frequency: 8 BCD digits MSD-first, stored little-endian, in 10 Hz*... units (value = digits/100000 MHz) ----
function bcdLeToMHz(b: Buffer, o: number): number {
  let digits = '';
  for (let i = 3; i >= 0; i--) { const byte = b[o + i]; const hi = byte >> 4, lo = byte & 0xf; if (hi > 9 || lo > 9) return NaN; digits += `${hi}${lo}`; }
  return Number(digits) / 100000;
}
function mhzToBcdLe(mhz: number): Buffer {
  const d = String(Math.round(mhz * 100000)).padStart(8, '0').slice(-8);  // 8 digits MSD-first
  const out = Buffer.alloc(4);
  for (let i = 0; i < 4; i++) out[3 - i] = (Number(d[2 * i]) << 4) | Number(d[2 * i + 1]);  // store LE
  return out;
}

// ---- tones: 2 bytes [low, high]. CTCSS = BCD Hz*10 (127.3 -> 73 12). DCS high 0x80 normal / 0xC0 inverted | hundreds; low = tens<<4|ones. ----
function bcdByte(v: number): number { return (v >> 4) * 10 + (v & 0xf); }
function decodeDm32Tone(lo: number, hi: number): Tone {
  if ((lo === 0xff && hi === 0xff) || (lo === 0 && hi === 0)) return { type: 'off' };
  if (hi & 0x80) {                                   // DCS
    const inverted = (hi & 0xc0) === 0xc0;
    const hundreds = hi & 0x0f, tens = (lo >> 4) & 0xf, ones = lo & 0xf;
    const code = hundreds * 100 + tens * 10 + ones;
    return inverted ? { type: 'dcsI', code } : { type: 'dcsN', code };
  }
  return { type: 'ctcss', hz: (bcdByte(hi) * 100 + bcdByte(lo)) / 10 };   // hi=high digits, lo=low digits
}
function encodeDm32Tone(t: Tone): [number, number] {
  if (t.type === 'off') return [0xff, 0xff];
  if (t.type === 'ctcss') {
    const d = String(Math.round(t.hz * 10)).padStart(4, '0').slice(-4);   // 4 BCD digits
    const hi = (Number(d[0]) << 4) | Number(d[1]);
    const lo = (Number(d[2]) << 4) | Number(d[3]);
    return [lo, hi];
  }
  const d = String(t.code).padStart(3, '0');                              // DCS code digits
  const hundreds = Number(d[0]) & 0x0f, tens = Number(d[1]), ones = Number(d[2]);
  const hi = (t.type === 'dcsI' ? 0xc0 : 0x80) | hundreds;
  const lo = (tens << 4) | ones;
  return [lo, hi];
}

export interface DM32Channel {
  num: number; name: string; rxMHz: number; txMHz: number;
  mode: number;          // bits7-4 of 0x18: 0 analog / 1 digital / 2 fixed-analog / 3 fixed-digital
  power: number;         // 0 low / 1 med / 2 high
  wide: boolean;         // 0x19 bit7 (bandwidth; polarity unverified → treat set = wide/25k)
  rxOnly: boolean;       // 0x18 bit3 forbid-TX (independent of the TX-freq field)
  txNone: boolean;       // TX-freq field = FF FF FF FF (no transmit freq stored, e.g. NOAA weather)
  scanAdd: boolean;      // 0x19 bit6
  rxTone: Tone; txTone: Tone;
  colorCode: number;     // 0x1d bits3-0 (digital)
  slot2: boolean;        // 0x1d bit4 (digital; 1 = TS2)
  rxGroupId: number;     // 0x1f bits5-0 (digital; 0 = none)
  squelch: number;       // 0x1c bits7-4
  txContact: number;     // talk-group link (blocks 0x42/0x43); 0 = none. Set by the session, not the 48B record.
  // --- full CPS channel fields ---
  loneWorker: boolean;       // 0x18 bit0
  scanListId: number;        // 0x19 bits5-2 (0 = None)
  forbidTalkaround: boolean; // 0x1a bit7
  txAdmit: number;           // 0x1a bits5-4: 0 Allow TX / 1 Channel Idle / 2 Match CTC / 3 Non Match CTC (CAPTURE-confirmed)
  aprsReceive: boolean;      // 0x1a bit2
  aprsMode: number;          // 0x1c bits3-2
  aprsReportChannel: number; // 0x20 raw byte, 0-indexed (stored 0-7 = APRS Report Channel 1-8). HW-captured 2026-12-01.
  emergencyIndicator: boolean; // 0x1b bit7
  emergencyAck: boolean;     // 0x1b bit6
  emergencySystem: number;   // 0x1b bits4-0 (0 = None)
  encryption: boolean;       // 0x1f bit6 (OEM checkbox diff 2026-12-20 — Massi had it swapped with Private Confirm)
  shortDataConfirm: boolean; // 0x1d bit6 (digital) — same bit = Scramble in analog mode
  tdmaDirect: boolean;       // 0x1d bit5 (digital) — same bit = Compander in analog mode
  // analog aliases of the same 0x1d bits (encode writes the pair that matches the channel's mode)
  vox: boolean;              // 0x1d bit7 (analog)
  scramble: boolean;         // 0x1d bit6 (analog)
  compander: boolean;        // 0x1d bit5 (analog)
  privateConfirm: boolean;   // 0x1d bit7 (digital) — same bit = VOX in analog mode
  rxSquelchMode: number;     // 0x26 bits6-4 (0 = Carrier/CTC)
  pttIdDisplay: boolean;     // 0x26 bit7
  signalingType: number;     // 0x27 bits3-0 (0 none/1 DTMF/2 two-tone/3 five-tone/4 MDC1200)
  pttIdType: number;         // 0x29 bits7-4 (0 off/1 BOT/2 EOT/3 both)
  encryptionId: number;      // 0x2a (0 = None)
  dmrId: number;             // 0x2b radio-ID index (0xff = Radio 1 default)
}

export function isDigital(mode: number): boolean { return mode === 1 || mode === 3; }

export function parseDM32Channel(rec: Buffer, num: number): DM32Channel {
  let name = '';   // read to the 0x00 terminator; do NOT trim (a trailing space is real codeplug data)
  for (let i = 0; i < 16; i++) { const c = rec[i]; if (c === 0x00) break; if (c >= 0x20 && c < 0x7f) name += String.fromCharCode(c); }
  const rxMHz = bcdLeToMHz(rec, 0x10);
  const txNone = rec.subarray(0x14, 0x18).equals(Buffer.from([0xff, 0xff, 0xff, 0xff]));
  const txMHz = txNone ? rxMHz : bcdLeToMHz(rec, 0x14);
  const b18 = rec[0x18], b19 = rec[0x19], b1d = rec[0x1d];
  return {
    num, name, rxMHz, txMHz, txNone,
    mode: (b18 >> 4) & 0x0f,
    power: (b18 >> 1) & 0x03,
    wide: ((b19 >> 7) & 1) === 1,
    rxOnly: ((b18 >> 3) & 1) === 1,
    scanAdd: ((b19 >> 6) & 1) === 1,
    rxTone: decodeDm32Tone(rec[0x21], rec[0x22]),
    txTone: decodeDm32Tone(rec[0x23], rec[0x24]),
    colorCode: b1d & 0x0f,
    slot2: ((b1d >> 4) & 1) === 1,
    rxGroupId: rec[0x1f] & 0x3f,
    squelch: (rec[0x1c] >> 4) & 0x0f,
    txContact: 0,   // filled in by the session from blocks 0x42/0x43
    loneWorker: (b18 & 1) === 1,
    scanListId: (b19 >> 2) & 0x0f,
    forbidTalkaround: ((rec[0x1a] >> 7) & 1) === 1,
    txAdmit: (rec[0x1a] >> 4) & 0x03,
    aprsReceive: ((rec[0x1a] >> 2) & 1) === 1,
    aprsMode: (rec[0x1c] >> 2) & 0x03,
    aprsReportChannel: rec[0x20],
    emergencyIndicator: ((rec[0x1b] >> 7) & 1) === 1,
    emergencyAck: ((rec[0x1b] >> 6) & 1) === 1,
    emergencySystem: rec[0x1b] & 0x1f,
    encryption: ((rec[0x1f] >> 6) & 1) === 1,
    shortDataConfirm: ((b1d >> 6) & 1) === 1,
    tdmaDirect: ((b1d >> 5) & 1) === 1,
    vox: ((b1d >> 7) & 1) === 1,        // analog aliases of the same bits
    scramble: ((b1d >> 6) & 1) === 1,
    compander: ((b1d >> 5) & 1) === 1,
    privateConfirm: ((b1d >> 7) & 1) === 1,
    rxSquelchMode: (rec[0x26] >> 4) & 0x07,
    pttIdDisplay: ((rec[0x26] >> 7) & 1) === 1,
    signalingType: (rec[0x26] >> 1) & 0x07,   // 0x26 bits3-1, stored = index<<1 (HW: Two Tone=0x04, Five Tone=0x06)
    pttIdType: (rec[0x29] >> 4) & 0x0f,
    encryptionId: rec[0x2a],
    dmrId: rec[0x2b],
  };
}

/** Overlay an edited channel onto its original 48-byte record (raw-baseline: untouched bytes pass through). */
export function encodeDM32Channel(orig: Buffer, c: DM32Channel): Buffer {
  const rec = Buffer.from(orig.subarray(0, DM32_CH_LEN));
  // name[16]: write chars + a single 0x00 terminator; leave trailing bytes as-is (the CPS does NOT
  // zero-fill past the terminator, so preserving them round-trips 0-diff).
  const nm = Buffer.from((c.name || '').replace(/[^\x20-\x7e]/g, '').slice(0, 16), 'ascii');
  nm.copy(rec, 0);
  if (nm.length < 16) rec[nm.length] = 0x00;
  mhzToBcdLe(c.rxMHz).copy(rec, 0x10);
  if (c.txNone) Buffer.from([0xff, 0xff, 0xff, 0xff]).copy(rec, 0x14);
  else mhzToBcdLe(c.txMHz).copy(rec, 0x14);
  // 0x18: mode(b7-4) | forbidTX(b3) | power(b2-1) | lone-worker(b0)
  rec[0x18] = ((c.mode & 0x0f) << 4) | ((c.rxOnly ? 1 : 0) << 3) | ((c.power & 0x03) << 1) | (c.loneWorker ? 1 : 0);
  // 0x19: bandwidth(b7) | scanAdd(b6) | scan-list id(b5-2) | keep b1-0
  rec[0x19] = ((c.wide ? 1 : 0) << 7) | ((c.scanAdd ? 1 : 0) << 6) | ((c.scanListId & 0x0f) << 2) | (rec[0x19] & 0x03);
  // 0x1a: forbid-talkaround(b7) | TX-admit(b5-4) | aprs-rx(b2) | keep b0,b1,b3,b6
  rec[0x1a] = (rec[0x1a] & 0x4b) | ((c.forbidTalkaround ? 1 : 0) << 7) | ((c.txAdmit & 0x03) << 4) | ((c.aprsReceive ? 1 : 0) << 2);
  // 0x1b: emergency indicator(b7)/ack(b6) | system id(b4-0) | keep b5
  rec[0x1b] = (rec[0x1b] & 0x20) | ((c.emergencyIndicator ? 1 : 0) << 7) | ((c.emergencyAck ? 1 : 0) << 6) | (c.emergencySystem & 0x1f);
  // 0x1c: squelch(b7-4) | aprs-mode(b3-2) | keep b1-0
  rec[0x1c] = (rec[0x1c] & 0x03) | ((c.squelch & 0x0f) << 4) | ((c.aprsMode & 0x03) << 2);
  rec[0x20] = c.aprsReportChannel & 0xff;   // APRS Report Channel (0-indexed 0-7 = 1-8)
  // 0x1d: private-confirm/vox(b7) | short-data(b6) | tdma(b5) | TS(b4) | color code(b3-0)
  // 0x1d is dual-purpose by mode. DIGITAL (mode 1/3): private-confirm b7, short-data b6, tdma b5, TS b4, CC b0-3.
  // ANALOG (mode 0/2): VOX b7, Scramble b6, Compander b5, and bits4-0 are not CC/TS → preserve the original.
  const digital1d = c.mode === 1 || c.mode === 3;
  rec[0x1d] = digital1d
    ? ((c.privateConfirm ? 1 : 0) << 7) | ((c.shortDataConfirm ? 1 : 0) << 6) | ((c.tdmaDirect ? 1 : 0) << 5) | ((c.slot2 ? 1 : 0) << 4) | (c.colorCode & 0x0f)
    : ((c.vox ? 1 : 0) << 7) | ((c.scramble ? 1 : 0) << 6) | ((c.compander ? 1 : 0) << 5) | ((c.slot2 ? 1 : 0) << 4) | ((c.colorCode ?? 0) & 0x0f);   // bits4-0 = the record's own (OEM moves them with the record)
  // 0x1f: private-confirm(b6) | rx-group id(b5-0) | keep b7
  rec[0x1f] = (rec[0x1f] & 0x80) | ((c.encryption ? 1 : 0) << 6) | (c.rxGroupId & 0x3f);   // 0x1f b6 = Encryption
  // 0x26: ptt-id display(b7) | rx squelch mode(b6-4) | signaling type(b3-1, stored = index<<1) | keep b0
  rec[0x26] = (rec[0x26] & 0x01) | ((c.pttIdDisplay ? 1 : 0) << 7) | ((c.rxSquelchMode & 0x07) << 4) | ((c.signalingType & 0x07) << 1);
  // 0x27: PRESERVE — signaling type is NOT here. HW-confirmed 2026-12-01 (0x27 b3-0 held real data our old write corrupted).
  // 0x29: ptt-id type(b7-4) | keep b3-0
  rec[0x29] = (rec[0x29] & 0x0f) | ((c.pttIdType & 0x0f) << 4);
  rec[0x2a] = c.encryptionId & 0xff;
  rec[0x2b] = c.dmrId & 0xff;
  const [rlo, rhi] = encodeDm32Tone(c.rxTone); rec[0x21] = rlo; rec[0x22] = rhi;
  const [tlo, thi] = encodeDm32Tone(c.txTone); rec[0x23] = tlo; rec[0x24] = thi;
  return rec;
}

// ================= GENERIC RECORD SCREENS (schema-driven list editors) =================
// Each remaining CPS record screen is one schema entry: block, record size, and a field list
// (offsets relative to the record). Reuses readField/writeField; rendered by a generic grid.
const DM_EMERG_ALARMTYPE: [number, string][] = [[0, 'None'], [1, 'Only Whistle'], [2, 'Normal'], [3, 'Secret'], [4, 'Secret With Voice'], [5, 'Alarm Whistle']];
// [DigitalEmerMode] — ⚠ STORED = displayIndex+1 (HW-confirmed 2026-12-01: baseline 0x0b=3 shows "Emergency Call"). Values 1/2/3.
const DM_EMERG_ALARMMODE: [number, string][] = [[1, 'Emergency Alarm'], [2, 'Alarm Call'], [3, 'Emergency Call']];
const DM_PRIVACY_TYPE: [number, string][] = [[0, 'None'], [1, 'Custom'], [2, 'ARC4'], [3, 'AES128'], [4, 'AES256']];
export interface DM32RecField { key: string; label: string; off: number; kind: 'ascii' | 'byte' | 'freq' | 'bits' | 'bcd16' | 'flag' | 'digits' | 'chlist' | 'utf16' | 'freq10' | 'hex16' | 'hexkey' | 'chref' | 'u16'; len?: number; options?: [number, string][]; min?: number; max?: number; bit?: number; shift?: number; mask?: number; scale?: number; bias?: number; }
export interface DM32RecScreen { key: string; title: string; el: string; block: number; start: number; recordLen: number; endOff: number; countOff?: number; fixedCount?: number; fields: DM32RecField[]; }
// Five Tone Msg Code option lists (declared before the screen array that references them).
const FIVETONE_MSGFUNC: [number, string][] = [[0, 'Squelch'], [1, 'All Call'], [2, 'Emergency Alarm'], [3, 'Stun'], [4, 'Kill'], [5, 'Wake Up'], [6, 'Group Call']];
const FIVETONE_MSGRESP: [number, string][] = [[0, 'None'], [1, 'Alert Tone'], [2, 'Alert Tone and Ack']];
// One Key Operation option lists (from decompile; confirmed via new→onekey capture).
const FUNC_OPTYPE: [number, string][] = [[0, 'Call'], [1, 'Menu']];
const FUNC_CALLTYPE: [number, string][] = [[0, 'Off'], [1, 'Analog'], [2, 'Digital']];
const FUNC_DIGCALLTYPE: [number, string][] = [[0, 'Off'], [1, 'Private'], [2, 'Group'], [3, 'Message'], [4, 'Call Alert'], [5, 'Radio Check'], [6, 'Remote Monitor'], [7, 'Active'], [8, 'Kill']];
const FUNC_MENUSEL: [number, string][] = [[0, 'Off'], [1, 'SMS'], [2, 'New SMS'], [3, 'Shortcut Text'], [4, 'Inbox'], [5, 'Outbox'], [6, 'Contact List'], [7, 'Manual Dial'], [8, 'Call Log'], [9, 'Sent Call'], [10, 'Answered Call'], [11, 'Missed Call'], [12, 'Zone'], [13, 'Radio Setting']];
const ANALOG_SHORTCUT_CALLTYPE: [number, string][] = [[0, 'Off'], [1, 'DTMF Encode'], [2, 'Two Tone Encode'], [3, 'Five Tone Special Call']];
const ONETOUCH_CALLTYPE: [number, string][] = [[0, 'Off'], [1, 'Analog'], [2, 'Digital']];
// Special Call lists (from decompile). Call Type stored: 0xff=Off, else index-1 (ANI=0, Data Transmission=1). Standard shared with FIVETONE_STD.
const SPECIALCALL_TYPE: [number, string][] = [[0xff, 'Off'], [0x00, 'ANI'], [0x01, 'Data Transmission']];
const SPECIALCALL_STD: [number, string][] = [[0, 'ZVEI1'], [1, 'ZVEI2'], [2, 'ZVEI3'], [3, 'CCIR1'], [4, 'CCIR2'], [5, 'CCIR3'], [6, 'EEA'], [7, 'EIA']];
const SPECIALCALL_SIGN: [number, string][] = [[0, 'No Pause in mid'], [1, 'A'], [2, 'B'], [3, 'C'], [4, 'D'], [5, 'E'], [6, 'F']];
// Two-Tone DECODE (block 0x03 @0x41, 4 rows × 4 B [format, callType, reply, pad]). HW-captured 2026-12-01:
// row1 C-D/Select Call/Yes → bytes 0x23/0x03/0x01. Decode Format is a nibble-pair (firstTone<<4 | secondTone),
// tones A=0 B=1 C=2 D=3, None=0xFF. "Long A-D" = single long tone → (tone<<4)|0x0F (HW-confirmed: Long C = 0x2F).
const TWOTONE_DECFMT: [number, string][] = [
  [0xff, 'None'],
  [0x01, 'A-B'], [0x02, 'A-C'], [0x03, 'A-D'],
  [0x10, 'B-A'], [0x12, 'B-C'], [0x13, 'B-D'],
  [0x20, 'C-A'], [0x21, 'C-B'], [0x23, 'C-D'],
  [0x30, 'D-A'], [0x31, 'D-B'], [0x32, 'D-C'],
  [0x0f, 'Long A'], [0x1f, 'Long B'], [0x2f, 'Long C'], [0x3f, 'Long D'],   // HW-confirmed: Long X = (tone<<4)|0x0F (Long C = 0x2F)
];
const TWOTONE_DECCALL: [number, string][] = [[0, 'None'], [1, 'Call Alert'], [2, 'Voice Call Alert'], [3, 'Select Call']];
const TWOTONE_DECACK: [number, string][] = [[0, 'No'], [1, 'Yes']];
export const DM32_REC_SCREENS: DM32RecScreen[] = [
  {
    key: 'emergency', title: 'Digital Emergency Systems', el: 'dmEmergency', block: 0x10, start: 0, recordLen: 20, endOff: 0x300,
    fields: [
      { key: 'name', label: 'Name', off: 0, kind: 'ascii', len: 10 },
      { key: 'alarmType', label: 'Alarm Type', off: 0x0a, kind: 'byte', options: DM_EMERG_ALARMTYPE },
      { key: 'alarmMode', label: 'Alarm Mode', off: 0x0b, kind: 'byte', options: DM_EMERG_ALARMMODE },
      { key: 'revertChannel', label: 'Revert Channel', off: 0x0c, kind: 'chref' },  // u16 = channel NUMBER, 0 = "Select" (OEM dialog diff + OEM opening a Massi-written file, 2026-12-20)
      { key: 'retries', label: 'Retries Number', off: 0x0e, kind: 'byte', min: 1, max: 15 },
      { key: 'retransmission', label: 'Retransmission', off: 0x0f, kind: 'byte', min: 1, max: 15 },   // OEM: hidden combo (1565) on this model, default 5; it is the CSV "Retransmission" column
      { key: 'hotMic', label: 'HOT MIC Duration', off: 0x10, kind: 'byte', scale: 10, bias: 10, min: 10, max: 120 },
      { key: 'alarmCallNumber', label: 'Alarm Call Number', off: 0x12, kind: 'byte', min: 1, max: 255 },
      { key: 'rxDuration', label: 'RX Duration Time', off: 0x13, kind: 'byte', scale: 10, bias: 10, min: 10, max: 120 },
      { key: 'autoEmergencyCall', label: 'Auto Emergency Call', off: 0x11, kind: 'bits', bit: 0 },   // HW-captured 2026-12-01 (checkbox; 0x11.b0)
    ],
  },
  {
    key: 'encrypt', title: 'Digital Encrypt Systems', el: 'dmEncrypt', block: 0x10, start: 0x300, recordLen: 44, endOff: 0xb00,
    fields: [
      { key: 'name', label: 'Name', off: 0x01, kind: 'ascii', len: 10 },
      { key: 'type', label: 'Type', off: 0x0b, kind: 'byte', options: DM_PRIVACY_TYPE },
      { key: 'encKey', label: 'Encryption', off: 0x0c, kind: 'hexkey', len: 32 },
      { key: 'encId', label: 'Encryption ID', off: 0x00, kind: 'byte', min: 0, max: 255 },
    ],
  },
  {
    key: 'roamZone', title: 'Roaming Zone', el: 'dmRoamZone', block: 0x65, start: 0x10, recordLen: 33, endOff: 0xfe0, countOff: 0x00,
    fields: [
      { key: 'name', label: 'Name', off: 0, kind: 'ascii', len: 16 },
      { key: 'channels', label: 'Channel Numbers', off: 0x10, kind: 'chlist', len: 16 },
    ],
  },
  {
    key: 'twoTone', title: 'Two Tone (Encode)', el: 'dmTwoTone', block: 0x03, start: 0x220, recordLen: 40, endOff: 0xfe0,
    fields: [
      { key: 'name', label: 'Name', off: 0, kind: 'utf16', len: 16 },
      { key: 'decodeFormat', label: 'Decode Format', off: 0x20, kind: 'byte', options: [[0, 'Dual Tone'], [1, 'Single Tone']] },
      { key: 'firstFreq', label: 'First Tone Freq (Hz)', off: 0x22, kind: 'freq10', min: 0, max: 9999 },
      { key: 'secondFreq', label: 'Second Tone Freq (Hz)', off: 0x24, kind: 'freq10', min: 0, max: 9999 },
    ],
  },
  {
    // Two Tone DECODE: fixed 4-row table, 4-byte records @0x41 block 0x03. HW-captured 2026-12-01 (row1 C-D/Select Call/Yes).
    key: 'twoToneDecode', title: 'Two Tone (Decode)', el: 'dmTwoToneDecode', block: 0x03, start: 0x41, recordLen: 4, endOff: 0x51, fixedCount: 4,
    fields: [
      { key: 'decodeFormat', label: 'Decode Format', off: 0, kind: 'byte', options: TWOTONE_DECFMT },
      { key: 'callType', label: 'Call Type', off: 1, kind: 'byte', options: TWOTONE_DECCALL },
      { key: 'reply', label: 'Reply', off: 2, kind: 'byte', options: TWOTONE_DECACK },
    ],
  },
  {
    // One Key Operation → Analog Call: fixed 4-row table, 2-byte records @0x120 block 0x04. Confirmed new→onekey2.
    key: 'okAnalog', title: 'Analog Call', el: 'dmOneKeyAnalog', block: 0x04, start: 0x120, recordLen: 2, endOff: 0x128, fixedCount: 4,
    fields: [
      { key: 'callType', label: 'Call Type', off: 0, kind: 'byte', options: ANALOG_SHORTCUT_CALLTYPE },
      { key: 'callId', label: 'Call ID', off: 1, kind: 'byte', min: 0, max: 255 },
    ],
  },
  {
    // One Key Operation → One Touch Call: fixed 5-row table, 5-byte records @0x200 block 0x04. Confirmed new→onekey2.
    key: 'okTouch', title: 'One Touch Call', el: 'dmOneKeyTouch', block: 0x04, start: 0x200, recordLen: 5, endOff: 0x219, fixedCount: 5,
    fields: [
      { key: 'callType', label: 'Call Type', off: 0, kind: 'byte', options: ONETOUCH_CALLTYPE },
      { key: 'callObject', label: 'Call Object', off: 1, kind: 'u16' },   // u16: analog = Analog Call n, digital = 1-based position in the name-sorted talk-group list (OEM file diffs)
      { key: 'digitalCallType', label: 'Digital Call Type', off: 3, kind: 'byte', options: FUNC_DIGCALLTYPE },
      { key: 'sms', label: 'SMS', off: 4, kind: 'byte', min: 0, max: 255 },
    ],
  },
  {
    // One Key Operation → Fun+Number: fixed 10-row table, 7-byte records @0x230 in block 0x04. Confirmed new→onekey (Fun+0/1/2).
    key: 'okFun', title: 'Fun+Number', el: 'dmOneKeyFun', block: 0x04, start: 0x230, recordLen: 7, endOff: 0x277, fixedCount: 10,
    fields: [
      { key: 'operateMode', label: 'Operate Mode', off: 0, kind: 'byte', options: FUNC_OPTYPE },
      { key: 'menuSelect', label: 'Menu Select', off: 1, kind: 'byte', options: FUNC_MENUSEL },
      { key: 'callWay', label: 'Call Way', off: 2, kind: 'byte', options: FUNC_CALLTYPE },
      { key: 'callObject', label: 'Call Object', off: 3, kind: 'u16' },
      { key: 'digitalCallType', label: 'Digital Call Type', off: 5, kind: 'byte', options: FUNC_DIGCALLTYPE },
      { key: 'sms', label: 'SMS', off: 6, kind: 'byte', min: 0, max: 255 },
    ],
  },
  {
    // Five Tone Special Call: fixed 8-row table, 48-byte records @0x820 (stride 0x30). Confirmed new→sc.
    key: 'ftSpecialCall', title: 'Special Call', el: 'dmFiveToneSpecial', block: 0x03, start: 0x820, recordLen: 0x30, endOff: 0xe20, fixedCount: 32,   // 32 rows (OEM grid scrolls; One Key lists 1..32; rows 9-32 present in his radio's block 0x03)
    fields: [
      { key: 'callType', label: 'Call Type', off: 0x00, kind: 'byte', options: SPECIALCALL_TYPE },
      { key: 'otherSide', label: 'Other Side Code', off: 0x01, kind: 'digits', len: 5 },   // digit-per-byte, FF-terminated (01 FF FF FF FF = "1")
      { key: 'middleDelim', label: 'Middle Delimiter', off: 0x06, kind: 'byte', options: SPECIALCALL_SIGN },
      { key: 'encodeStd', label: 'Decode Stardand', off: 0x07, kind: 'byte', options: SPECIALCALL_STD },   // OEM column header spelling
      { key: 'toneLong', label: 'Tone Long', off: 0x08, kind: 'byte', scale: 10, bias: 0, min: 0, max: 2550 },
      { key: 'dataTrans', label: 'Data Transmission', off: 0x10, kind: 'digits', len: 16 },
      { key: 'name', label: 'Name', off: 0x20, kind: 'ascii', len: 16 },
    ],
  },
  {
    // Five Tone Msg Code: fixed 8-row table, 16-byte records @0x750. func@+0, resp@+1, code@+2. Confirmed ft2→ft3.
    key: 'ftMsgCode', title: 'Msg Code', el: 'dmFiveToneMsg', block: 0x03, start: 0x750, recordLen: 16, endOff: 0x7e0, fixedCount: 8,
    fields: [
      { key: 'code', label: 'Msg Code', off: 2, kind: 'digits', len: 3 },
      { key: 'func', label: 'Func Item', off: 0, kind: 'byte', options: FIVETONE_MSGFUNC },
      { key: 'resp', label: 'Decode Response', off: 1, kind: 'byte', options: FIVETONE_MSGRESP },
    ],
  },
  {
    key: 'dtmfEncode', title: 'DTMF Encode', el: 'dmDtmf', block: 0x06, start: 0x000, recordLen: 16, endOff: 0x100, fixedCount: 16,   // OEM: fixed 16-row Encode grid (blank rows allowed)
    fields: [
      { key: 'code', label: 'Encode', off: 0, kind: 'digits', len: 16 },
    ],
  },
  {
    key: 'bdc1200', title: 'BDC1200', el: 'dmBdc1200', block: 0x06, start: 0xaa0, recordLen: 20, endOff: 0xfe0, countOff: 0xa90,
    fields: [
      { key: 'name', label: 'Name', off: 0, kind: 'ascii', len: 14 },
      { key: 'type', label: 'Type', off: 0x13, kind: 'byte', options: [[0, 'Private'], [1, 'Group']] },   // OEM column order: Name | Type | ID
      { key: 'id', label: 'ID', off: 0x10, kind: 'hex16' },
    ],
  },
  {
    key: 'analogContacts', title: 'Analog Contacts', el: 'dmAnalogContacts', block: 0x06, start: 0x200, recordLen: 32, endOff: 0xa00,
    fields: [
      { key: 'name', label: 'Name', off: 0, kind: 'ascii', len: 16 },
      { key: 'number', label: 'Number', off: 0x10, kind: 'digits', len: 8 },
    ],
  },
];
export function parseDM32Record(rec: Buffer, fields: DM32RecField[]): Record<string, DMVal> {
  const out: Record<string, DMVal> = {};
  for (const f of fields) out[f.key] = readField(rec, f);
  return out;
}
export function encodeDM32Record(orig: Buffer, fields: DM32RecField[], vals: Record<string, DMVal>): Buffer {
  const rec = Buffer.from(orig);
  for (const f of fields) if (f.key in vals) writeField(rec, f, vals[f.key]);
  return rec;
}

// ================= ROAMING CHANNEL (logical block 0x66, 26-byte records) =================
// Capture-confirmed (5->6): name(16)@+0, RX BCD-LE @+0x10, TX BCD-LE @+0x14, Color Code @+0x18,
// Time Slot @+0x19 (0=Slot1/1=Slot2). No count header — records run from 0x00 until an empty name.
export const DM32_ROAMCH_BLOCK = 0x66;
export const DM32_ROAMCH_LEN = 26;
export interface DM32RoamChannel { index: number; name: string; rxMHz: number; txMHz: number; colorCode: number; slot2: boolean; }
export function parseDM32RoamChannel(rec: Buffer, index: number): DM32RoamChannel {
  return { index, name: readName(rec, 0, 16), rxMHz: bcdLeToMHz(rec, 0x10), txMHz: bcdLeToMHz(rec, 0x14), colorCode: rec[0x18] & 0x0f, slot2: rec[0x19] !== 0 };
}
export function encodeDM32RoamChannel(orig: Buffer, c: DM32RoamChannel): Buffer {
  const rec = Buffer.from(orig.subarray(0, DM32_ROAMCH_LEN));
  writeName(rec, 0, 16, c.name);
  mhzToBcdLe(c.rxMHz).copy(rec, 0x10); mhzToBcdLe(c.txMHz).copy(rec, 0x14);
  rec[0x18] = c.colorCode & 0x0f; rec[0x19] = c.slot2 ? 1 : 0;
  return rec;
}

// ================= VFO A / VFO B =================
// The two VFO channels are standard 48-byte channel records stored in the tail of the last channel
// page (logical block 0x41): VFO A @ 0xf9f, VFO B @ 0xfcf. The VFO screen is the Channel Information
// editor plus 3 VFO-only fields: Step Freq (0x27 high nibble), Frequency Offset(MHz) (2-byte BCD LE
// @0x2e lo/0x2f hi, value = digits/10), and Freq Shift Direction (byte TBD — preserved, not yet editable).
export const DM32_VFO_BLOCK = 0x41;
export const DM32_VFO_A_OFF = 0xf9f;
export const DM32_VFO_B_OFF = 0xfcf;
export interface DM32Vfo extends DM32Channel { stepFreq: number; freqOffsetMHz: number; freqShiftDir: number; }
const toBcdByte = (n: number) => ((Math.floor(n / 10) % 10) << 4) | (n % 10);
export function parseDM32Vfo(rec: Buffer, num: number): DM32Vfo {
  const base = parseDM32Channel(rec, num);
  const stepFreq = (rec[0x27] >> 4) & 0x0f;
  const freqShiftDir = rec[0x1a] & 0x03;                                        // 0=None 1=+ 2=- (capture-confirmed)
  const freqOffsetMHz = (bcdByte(rec[0x2f]) * 100 + bcdByte(rec[0x2e])) / 10;   // 01 25 -> 12.5
  return { ...base, stepFreq, freqShiftDir, freqOffsetMHz };
}
export function encodeDM32Vfo(orig: Buffer, v: DM32Vfo): Buffer {
  const rec = encodeDM32Channel(orig, v);
  orig.subarray(0, 16).copy(rec, 0);   // VFO has no name field — preserve the original 16 name bytes (CPS fills 0xff)
  rec[0x27] = (rec[0x27] & 0x0f) | ((v.stepFreq & 0x0f) << 4);
  rec[0x1a] = (rec[0x1a] & ~0x03) | (v.freqShiftDir & 0x03);                    // bits 0-1 = freq shift dir
  const d = Math.max(0, Math.round((v.freqOffsetMHz || 0) * 10));               // 12.5 -> 125
  rec[0x2e] = toBcdByte(d % 100); rec[0x2f] = toBcdByte(Math.floor(d / 100) % 100);
  return rec;
}
/** A blank/default VFO record (what the CPS shows for a fresh codeplug): 400 MHz, Analog, 12.5 kHz, squelch 3, offset 12.5. */
export function defaultDM32Vfo(num: number): DM32Vfo {
  const rec = Buffer.alloc(DM32_CH_LEN);
  mhzToBcdLe(400).copy(rec, 0x10); mhzToBcdLe(400).copy(rec, 0x14);
  rec[0x1c] = 0x30;                       // squelch level 3
  rec[0x21] = rec[0x22] = rec[0x23] = rec[0x24] = 0xff;   // tones = None
  rec[0x2e] = 0x25; rec[0x2f] = 0x01;     // offset 12.5
  return parseDM32Vfo(rec, num);
}

// ---- shared name helpers (raw-baseline: write chars + 0x00 terminator, preserve trailing bytes) ----
function readName(rec: Buffer, o: number, n: number): string {
  let s = ''; for (let i = 0; i < n; i++) { const c = rec[o + i]; if (c === 0x00 || c === 0xff) break; if (c >= 0x20 && c < 0x7f) s += String.fromCharCode(c); }
  return s;
}
function writeName(rec: Buffer, o: number, n: number, name: string): void {
  const nm = Buffer.from((name || '').replace(/[^\x20-\x7e]/g, '').slice(0, n), 'ascii');
  nm.copy(rec, o);
  if (nm.length < n) rec[o + nm.length] = 0x00;   // one terminator; leave the rest (stale bytes) as-is
}

// ================= ZONES (logical blocks 0x5C..0x64, 145-byte records) =================
// Validated vs KE7JTF.data: name @+0x00 (16B, 0xff-padded after \0), channel count u8 @+0x10,
// channel-number list u16 LE @+0x11 (1-based), 0xff after. 28 records/4KB page after a 16B header.
export const DM32_ZONE_LEN = 145;
export const DM32_ZONE_FIRST_BLOCK = 0x5c;
export const DM32_ZONE_LAST_BLOCK = 0x64;
export const DM32_ZONE_HEADER = 0x10;              // records start here in block 0x5c
export const DM32_ZONE_PER_PAGE = 28;              // (0x1000 - header) / 145
export const DM32_ZONE_MAX_CH = 64;
export interface DM32Zone { index: number; name: string; members: number[]; }  // members = 1-based channel numbers
export function parseDM32Zone(rec: Buffer, index: number): DM32Zone {
  const count = rec[0x10];
  const members: number[] = [];
  for (let i = 0; i < count && i < DM32_ZONE_MAX_CH; i++) { const v = rec.readUInt16LE(0x11 + i * 2); if (v === 0xffff || v === 0) break; members.push(v); }
  return { index, name: readName(rec, 0, 16), members };
}
export function encodeDM32Zone(orig: Buffer, z: DM32Zone): Buffer {
  const rec = Buffer.from(orig.subarray(0, DM32_ZONE_LEN));
  writeName(rec, 0, 16, z.name);
  const n = Math.min(z.members.length, DM32_ZONE_MAX_CH);
  rec[0x10] = n;
  for (let i = 0; i < n; i++) rec.writeUInt16LE(z.members[i] & 0xffff, 0x11 + i * 2);
  // Do NOT clear bytes past the list: the radio reads only `count` entries, and the CPS leaves stale
  // bytes there, so preserving the baseline round-trips 0-diff (and a shortened list stays harmless).
  return rec;
}

// ================= SCAN LISTS (logical block 0x11, 57-byte records) =================
// Validated: count u8 @ block +0x00; record 0 @ +0x001. name @+0x00 (11B, stale trailing kept),
// priority ch1 u16 @+0x0F, channel-number list u16 LE @+0x1A (15 max, 0x0000-terminated).
export const DM32_SCAN_LEN = 57;
export const DM32_SCAN_BLOCK = 0x11;
export const DM32_SCAN_FIRST = 0x001;
export const DM32_SCAN_MAX_CH = 15;
// Scan record = the OEM "Scan Information" dialog, every offset from OEM edit + File▸Save diffs (2026-12-20):
//   0x00 name 11 · 0x0B member count INCLUDING the implicit first member "Current Channel" (Net = 3 channels → 4)
//   0x0C CTC Scan Mode b1-0 (Not Detection CTC / Detection CTC Non Priority / Detection CTC Priority / Detection CTC)
//        + Scan TX Mode b5-4 (Current Channel / Last Actived Channel / Designed Channel)
//   0x0D Hang Time = index+1 (0.5 … 10.0 s in 0.5 s) · 0x0E Priority Channel 1 type b3-0, 2 type b7-4 (0 None/1 Current/2 Channel)
//   0x0F Designated Tx Channel u16 (1-based channel number) · 0x11 / 0x13 Priority Channel 1 / 2 u16 (channel number)
//   0x15 Priority Sweep Time b7-2 = index (500 … 19400 ms, 300 ms steps) + Talkback b1 · 0x1A channel list u16 × 15 (0-terminated)
// (Massi used to read 0x0F as Priority 1, 0x11 as Designated, TX mode at b3-2, and never wrote the count — fixed.)
export interface DM32ScanList { index: number; name: string; members: number[]; ctcMode: number; scanTxMode: number; hangTime: number;
  priType1: number; priType2: number; priCh1: number; priCh2: number; designatedTx: number; sweep: number; talkback: boolean; }
export function parseDM32ScanList(rec: Buffer, index: number): DM32ScanList {
  const members: number[] = [];
  for (let i = 0; i < DM32_SCAN_MAX_CH; i++) { const v = rec.readUInt16LE(0x1a + i * 2); if (v === 0x0000 || v === 0xffff) break; members.push(v); }
  return {
    index, name: readName(rec, 0, 11), members,
    ctcMode: rec[0x0c] & 0x03, scanTxMode: (rec[0x0c] >> 4) & 0x03, hangTime: rec[0x0d],
    priType1: rec[0x0e] & 0x0f, priType2: (rec[0x0e] >> 4) & 0x0f,
    designatedTx: rec.readUInt16LE(0x0f), priCh1: rec.readUInt16LE(0x11), priCh2: rec.readUInt16LE(0x13),
    sweep: rec[0x15] >> 2, talkback: ((rec[0x15] >> 1) & 1) === 1,
  };
}
export function encodeDM32ScanList(orig: Buffer, s: DM32ScanList): Buffer {
  const rec = Buffer.from(orig.subarray(0, DM32_SCAN_LEN));
  writeName(rec, 0, 11, s.name);
  const n = Math.min(s.members.length, DM32_SCAN_MAX_CH);
  rec[0x0b] = n + 1;   // + the implicit "Current Channel" member
  if (s.ctcMode != null) rec[0x0c] = (rec[0x0c] & 0xcc) | (s.ctcMode & 0x03) | ((s.scanTxMode & 0x03) << 4);
  if (s.hangTime != null) rec[0x0d] = s.hangTime & 0xff;
  if (s.priType1 != null) rec[0x0e] = (s.priType1 & 0x0f) | ((s.priType2 & 0x0f) << 4);
  if (s.designatedTx != null) rec.writeUInt16LE(s.designatedTx & 0xffff, 0x0f);
  if (s.priCh1 != null) rec.writeUInt16LE(s.priCh1 & 0xffff, 0x11);
  if (s.priCh2 != null) rec.writeUInt16LE(s.priCh2 & 0xffff, 0x13);
  if (s.sweep != null) rec[0x15] = (rec[0x15] & 0x01) | ((s.sweep & 0x3f) << 2) | ((s.talkback ? 1 : 0) << 1);
  for (let i = 0; i < n; i++) rec.writeUInt16LE(s.members[i] & 0xffff, 0x1a + i * 2);
  for (let i = n; i < DM32_SCAN_MAX_CH; i++) rec.writeUInt16LE(0x0000, 0x1a + i * 2);
  return rec;
}

// ================= RADIO IDs (logical block 0x67, 16-byte records) =================
// Validated: count @ block +0x00; records @ +0x010. id u24 LE @+0x00, name @+0x03 (13B).
export const DM32_RID_LEN = 16;
export const DM32_RID_BLOCK = 0x67;
export const DM32_RID_HEADER = 0x10;
export interface DM32RadioId { index: number; id: number; name: string; }
export function parseDM32RadioId(rec: Buffer, index: number): DM32RadioId {
  return { index, id: rec[0] | (rec[1] << 8) | (rec[2] << 16), name: readName(rec, 3, 13) };
}
export function encodeDM32RadioId(orig: Buffer, r: DM32RadioId): Buffer {
  const rec = Buffer.from(orig.subarray(0, DM32_RID_LEN));
  rec[0] = r.id & 0xff; rec[1] = (r.id >> 8) & 0xff; rec[2] = (r.id >> 16) & 0xff;
  writeName(rec, 3, 13, r.name);
  return rec;
}

// ================= QUICK TEXT / MESSAGES (block 0x0A, 129-byte entries) =================
// Validated vs KE7JTF.data: count @ block +0, records @ +0x010; byte0 = slot flag, text @ +0x01.
export const DM32_QT_BLOCK = 0x0a;
export const DM32_QT_LEN = 129;
export const DM32_QT_FIRST = 0x010;
export interface DM32QuickText { index: number; text: string; }
export function parseDM32QuickText(rec: Buffer, index: number): DM32QuickText { return { index, text: readName(rec, 0x01, 100) }; }
export function encodeDM32QuickText(orig: Buffer, q: DM32QuickText): Buffer {
  const rec = Buffer.from(orig.subarray(0, DM32_QT_LEN));
  if (rec[0] === 0x00 || rec[0] === 0xff) rec[0] = 0x01;   // mark the slot used
  writeName(rec, 0x01, 100, q.text);
  rec[DM32_QT_LEN - 1] = 0x00;   // OEM always writes the record's last byte = 0 (seen on Add into a blank FF slot)
  return rec;
}

// ================= RX GROUP LISTS (block 0x0F, 109-byte entries) =================
// Validated vs KE7JTF.data: count @ block +0, records @ +0x010; byte0 = slot flag, name @ +0x01.
export const DM32_RXG_BLOCK = 0x0f;
export const DM32_RXG_LEN = 109;
export const DM32_RXG_FIRST = 0x010;
// Record (109 B): +0x00 slot flag; +0x01 name (11 B ASCII, null-terminated); +0x0c members = up to 32 ×
// u24-LE DMR ID (zero-terminated); +0x6c trailing flag. Members reference CONTACTS by their DMR ID, in order.
// HW-captured on his DP570UV/DM-32UV 2026-12-01: a 10-member "Fuck you" group stored its members as the
// contacts' DMR IDs at +0x0c (stride 3) in list order — byte-exact (Arizona 3104 @+0x0c … Business Private
// 0xfffcdf @+0x27). Name field is only 11 B because members start at a FIXED +0x0c.
export const DM32_RXG_NAME_LEN = 11;
export const DM32_RXG_MEMBERS_OFF = 0x0c;
export const DM32_RXG_MAX_MEMBERS = 32;   // (0x6c - 0x0c) / 3
export interface DM32RxGroup { index: number; name: string; members: number[]; }   // members = DMR IDs (u24)
export function parseDM32RxGroup(rec: Buffer, index: number): DM32RxGroup {
  const members: number[] = [];
  for (let i = 0; i < DM32_RXG_MAX_MEMBERS; i++) {
    const o = DM32_RXG_MEMBERS_OFF + i * 3;
    const id = rec[o] | (rec[o + 1] << 8) | (rec[o + 2] << 16);
    if (id === 0) break;   // zero ID terminates the list
    members.push(id);
  }
  return { index, name: readName(rec, 0x01, DM32_RXG_NAME_LEN), members };
}
export function encodeDM32RxGroup(orig: Buffer, g: DM32RxGroup): Buffer {
  const rec = Buffer.from(orig.subarray(0, DM32_RXG_LEN));
  if (rec[0] === 0xff) rec[0] = 0x00;   // OEM leaves byte 0 alone (a new group keeps 00); only an erased FF slot is normalised
  writeName(rec, 0x01, DM32_RXG_NAME_LEN, g.name);
  // Rewrite the member array in place (clear then fill), preserving the +0x6c trailing flag and everything after.
  const end = DM32_RXG_MEMBERS_OFF + DM32_RXG_MAX_MEMBERS * 3;   // 0x6c
  rec.fill(0, DM32_RXG_MEMBERS_OFF, end);
  (g.members ?? []).slice(0, DM32_RXG_MAX_MEMBERS).forEach((id, i) => {
    const o = DM32_RXG_MEMBERS_OFF + i * 3;
    rec[o] = id & 0xff; rec[o + 1] = (id >> 8) & 0xff; rec[o + 2] = (id >> 16) & 0xff;
  });
  return rec;
}

// ================= CHANNEL → TALK GROUP LINK (TX-contact index, blocks 0x42/0x43) =================
// 2 bytes per channel. Validated vs KE7JTF.data (his MURS digital channels → contact 6).
// contactId = ((b0>>4)<<8)|b1 (1-based into the talk-group table, 0 = none); b0 bit0 = digital flag.
export const DM32_TXC_BLOCK_LO = 0x42;   // channels 1..2047
export const DM32_TXC_BLOCK_HI = 0x43;   // channels 2048..4000
export function txContactLoc(n: number): { block: number; off: number } {   // n = 1-based channel number
  return n <= 2047 ? { block: DM32_TXC_BLOCK_LO, off: (n - 1) * 2 } : { block: DM32_TXC_BLOCK_HI, off: (n & 0x7ff) * 2 };
}
export function decodeTxContact(b0: number, b1: number): number { return ((b0 >> 4) << 8) | b1; }   // 0 = none
/** Encode a contactId back into the 2 bytes, preserving the original's low-nibble flag bits except digital(bit0). */
export function encodeTxContact(origB0: number, contactId: number, digital: boolean): [number, number] {
  const b0 = (((contactId >> 8) & 0x0f) << 4) | (origB0 & 0x0e) | (digital ? 1 : 0);
  return [b0, contactId & 0xff];
}

// ================= SETTINGS (logical block 0x04) =================
// Field map from the insideTheFlux qdmr patch for the DM-32UV (STEP1/STEP2), offsets within the 0x04
// settings page. Boot lines confirmed vs KE7JTF.data; Time Zone confirmed on hardware by that author;
// the rest are from one dump (mostly Strong/Moderate confidence) — verify on first hardware write.
export const DM32_SETTINGS_BLOCK = 0x04;
const COLOR8: [number, string][] = [[0, 'White'], [1, 'Black'], [2, 'Orange'], [3, 'Red'], [4, 'Yellow'], [5, 'Green'], [6, 'Cyan'], [7, 'Blue']];
const DM_APO: [number, string][] = [[0, 'Off'], [1, '30 min'], [2, '60 min'], [3, '2 h'], [4, '4 h'], [5, '8 h']];
// Five Tone standards + decode response (from decompiled CPS lists; indexes are exact).
const FIVETONE_STD: [number, string][] = [[0, 'ZVEI1'], [1, 'ZVEI2'], [2, 'ZVEI3'], [3, 'CCIR1'], [4, 'CCIR2'], [5, 'CCIR3'], [6, 'EEA'], [7, 'EIA']];
const FIVETONE_DECRESP: [number, string][] = [[0, 'None'], [1, 'Alert Tone'], [2, 'Alert Tone And ACK']];
// DTMF Group Code / Interval Sign store the tone as hex A–# = 0x0a–0x0f (Group Code adds 0xff = Off). Confirmed ft2→ft3.
const DTMF_GROUPCODE: [number, string][] = [[0xff, 'Off'], [0x0a, 'A'], [0x0b, 'B'], [0x0c, 'C'], [0x0d, 'D'], [0x0e, '*'], [0x0f, '#']];
const DTMF_INTERVALSIGN: [number, string][] = [[0x0a, 'A'], [0x0b, 'B'], [0x0c, 'C'], [0x0d, 'D'], [0x0e, '*'], [0x0f, '#']];
const DTMF_AUTOACK: [number, string][] = [[0, 'Off'], [1, 'Alert Tone'], [2, 'Alert Tone And Ack']];
const DM_BL: [number, string][] = [[0, 'Always'], [1, '5 s'], [2, '10 s'], [3, '15 s'], [4, '20 s'], [5, '25 s'], [6, '30 s'], [7, '1 min'], [8, '2 min'], [9, '3 min'], [10, '4 min'], [11, '5 min']];
const DM_DISPMODE: [number, string][] = [[0, 'Frequency'], [1, 'Channel Name']];
const DM_DUALWATCH: [number, string][] = [[0, 'Single VFO'], [1, 'Double Standby'], [2, 'Single Standby']];
const DM_PSAVE: [number, string][] = [[0, 'Off'], [1, '50%'], [2, '66%'], [3, '75%']];
const DM_TAILNOISE: [number, string][] = [[0, 'Off'], [1, '120°'], [2, '180°'], [3, '55 Hz']];
const DM_TBST: [number, string][] = [[0, '1000 Hz'], [1, '1450 Hz'], [2, '1750 Hz'], [3, '2100 Hz']];
const DM_ROGER: [number, string][] = [[0, 'Off'], [1, 'Beep'], [2, 'BDC']];
const DM_ANALOG_TX_END: [number, string][] = [[0, 'Off'], [1, 'Tone'], [2, '1200 Hz']];  // HW-captured: 0x21 bits5-4
const DM_WORKMODE: [number, string][] = [[0, 'VFO'], [1, 'MR']];  // HW-captured via CPS-write diff: 0x80 bit1
const DM_MAINCH: [number, string][] = [[0, 'A'], [1, 'B']];  // HW-captured: 0x80 bit5
const DM_DATEFMT: [number, string][] = [[0, 'YYYY/MM/DD'], [1, 'DD/MM/YYYY']];
const DM_GPSMODE: [number, string][] = [[0, 'GPS'], [1, 'Beidou'], [2, 'GPS + Beidou']];
const DM_DISTUNIT: [number, string][] = [[0, 'Metric (km)'], [1, 'British (mile)']];
const DM_SPEEDUNIT: [number, string][] = [[0, 'Kph'], [1, 'Mph'], [2, 'Kts']];
const DM_POSFMT: [number, string][] = [[0, 'Decimal Degrees'], [1, 'Deg/Min/Sec']];
const DM_RECMODE: [number, string][] = [[0, 'Receive'], [1, 'Transmit'], [2, 'Both']];
const DM_MIC: [number, string][] = [[0, '1'], [1, '2'], [2, '3'], [3, '4'], [4, '5']];
const DM_VOX: [number, string][] = [[0, '1'], [1, '2'], [2, '3']];
const DM_LANG: [number, string][] = [[0, 'Chinese'], [1, 'English']];
// Key Function screen (settings page 0x04). Capture-confirmed offsets (kb vs k diff):
//   0x85 SK1 Short, 0x86 SK1 Long, 0x87 Lock Key, 0x88 Auto Keypad Lock Delay, 0x93 Long Press Time.
// DM_KEYFUNC: exact [KeyFuncData] list from the decompiled DM-32UV CPS v1.60 (authoritative;
// verified against captures: Power Select=1, GPS Information=24, Display Mode=33, Flashlight=41,
// Man Down Alarm=42). Shared by SK1 Short/Long and other key assignments.
const DM_KEYFUNC: [number, string][] = [
  [0, 'None'], [1, 'Power Select'], [2, 'Volt'], [3, 'Talkaround'], [4, 'Digital Encrypt'],
  [5, 'Call'], [6, 'VOX'], [7, 'V/M'], [8, 'Alarm'], [9, 'One Touch Call 1'],
  [10, 'One Touch Call 2'], [11, 'One Touch Call 3'], [12, 'One Touch Call 4'], [13, 'One Touch Call 5'],
  [14, 'SMS'], [15, 'Contacts'], [16, 'Zone Up'], [17, 'Zone Down'], [18, 'Scan'],
  [19, 'Record Switch'], [20, 'Previous Record'], [21, 'Next Record'], [22, 'FM Radio'],
  [23, 'FM Search'], [24, 'GPS Information'], [25, 'Monitor'], [26, 'Switch Main Channel'],
  [27, 'Lone Work'], [28, 'Keypad Lock'], [29, 'Nuisance Channel Delete'], [30, 'TBST Send'],
  [31, 'APRS Send'], [32, 'Channel Type'], [33, 'Display Mode'], [34, 'CTC Scan'], [35, 'CTC Setting'],
  [36, 'Silent Tone'], [37, 'Roaming'], [38, 'Sub-PTT'], [39, 'Analog Scramble Switch'],
  [40, 'One Key Scan Freq'], [41, 'Flashlight'], [42, 'Man Down Alarm'],
];
const DM_LOCKKEY: [number, string][] = [[0, 'Manual'], [1, 'Auto']];
// 0x85 bit1 Knob Lock, bit2 Side Key Lock: both normal [ONOFF]. Verified vs the default codeplug
// (CPS default screenshot = Knob Off/Side Off, bit1=bit2=0) and the clean k5->k6 Side capture.
const DM_ONOFF: [number, string][] = [[0, 'Off'], [1, 'On']];
const DM_VFOSCANMODE: [number, string][] = [[0, 'Time'], [1, 'Carrier'], [2, 'Search']];   // [VfoScanMode]
const DM_LONEWORKMODE: [number, string][] = [[0, 'Warning'], [1, 'Alert Tone']];            // [LoneWorkerWorkMode]
const DM_LONEALERTTONE: [number, string][] = [[0, 'Tone 1'], [1, 'Tone 2'], [2, 'Tone 3']]; // CPS shows 3 tones
// Long Press Time: byte = seconds − 1 (capture: 3 s → 2, 5 s → 4).
const DM_LONGPRESS: [number, string][] = [[0, '1 s'], [1, '2 s'], [2, '3 s'], [3, '4 s'], [4, '5 s'], [5, '6 s'], [6, '7 s'], [7, '8 s'], [8, '9 s'], [9, '10 s']];
// kind: ascii | byte | bool(whole byte) | bit(single) | bits(shift+mask enum). off = byte within the 0x04 page.
// Organized into the stock CPS "Option Feature" tabs (group = tab name), matching the CPS 1:1.
export const DM32_SETTINGS_SCHEMA = [
  // --- Power on/off ---
  { group: 'Power on/off', key: 'autoPowerOff', label: 'Auto Power Off', off: 0x1e, kind: 'byte', options: DM_APO, editable: true },
  { group: 'Power on/off', key: 'powerOnInterface', label: 'Power On Interface', off: 0x00, kind: 'byte', options: [[0, 'Power On Picture'], [1, 'Custom Message'], [2, 'Battery Volt']], editable: true },  // OEM file-diff 2026-12-20 (0→1→2)
  { group: 'Power on/off', key: 'bootLine1', label: 'Power On Display Line 1', off: 0x001, kind: 'ascii', len: 14, editable: true },
  { group: 'Power on/off', key: 'bootLine2', label: 'Power On Display Line 2', off: 0x00f, kind: 'ascii', len: 14, editable: true },
  { group: 'Power on/off', key: 'allowReset', label: 'Allow Reset', off: 0x1d, kind: 'bits', bit: 0, editable: true },  // OEM file-diff 2026-12-20
  // --- Alert Tone ---
  { group: 'Alert Tone', key: 'fmRogerTone', label: 'Analog Roger Tone', off: 0x21, kind: 'bits', shift: 1, mask: 0x03, options: DM_ROGER, editable: true },
  { group: 'Alert Tone', key: 'groupCallTone', label: 'Group Call Tone', off: 0x20, kind: 'bits', bit: 4, editable: true },
  { group: 'Alert Tone', key: 'lowBatteryTone', label: 'Battery Low', off: 0x21, kind: 'bits', bit: 6, editable: true },
  // Alert tones HW-CAPTURED via radio-menu capture-diff on his DP570UV (2026-11-30) — corrects the old DERIVED map.
  { group: 'Alert Tone', key: 'radioSilent', label: 'Radio Silent', off: 0x20, kind: 'bits', bit: 7, editable: true },
  { group: 'Alert Tone', key: 'keyTone', label: 'Key Tone', off: 0x20, kind: 'bits', bit: 6, editable: true },
  { group: 'Alert Tone', key: 'smsAlert', label: 'SMS Alert', off: 0x20, kind: 'bits', bit: 5, editable: true },
  { group: 'Alert Tone', key: 'privateCallTone', label: 'Private Call Tone', off: 0x20, kind: 'bits', bit: 3, editable: true },
  { group: 'Alert Tone', key: 'callEndTone', label: 'Call End Tone', off: 0x20, kind: 'bits', bit: 2, editable: true },
  { group: 'Alert Tone', key: 'talkPermitTone', label: 'Talk Permit Tone', off: 0x20, kind: 'bits', bit: 1, editable: true },
  { group: 'Alert Tone', key: 'startupSound', label: 'StartUp Sound', off: 0x20, kind: 'bits', bit: 0, editable: true },
  { group: 'Alert Tone', key: 'voicePrompt', label: 'Voice Prompt', off: 0x21, kind: 'bits', bit: 7, editable: true },
  { group: 'Alert Tone', key: 'analogTxEndTone', label: 'Analog TX End Tone', off: 0x21, kind: 'bits', shift: 4, mask: 0x03, options: DM_ANALOG_TX_END, editable: true },  // 3-way: Off/Tone/1200 (bits5-4)
  // --- Display ---
  { group: 'Display', key: 'showVolumeChange', label: 'Volume Change Prompt', off: 0x33, kind: 'bits', bit: 4, editable: true },
  { group: 'Display', key: 'showClock', label: 'Time Display', off: 0x33, kind: 'bits', bit: 0, editable: true },
  { group: 'Display', key: 'dateFormat', label: 'Date Display Format', off: 0x33, kind: 'bits', bit: 3, options: DM_DATEFMT, editable: true },
  { group: 'Display', key: 'backlightBrightness', label: 'Backlight Brightness', off: 0x30, kind: 'byte', min: 0, max: 5, editable: true },
  { group: 'Display', key: 'backlightDuration', label: 'Auto Backlight Duration', off: 0x31, kind: 'byte', options: DM_BL, editable: true },
  { group: 'Display', key: 'menuExitTime', label: 'Menu Exit Time', off: 0x36, kind: 'byte', min: 0, max: 60, editable: true, unit: 's' },
  { group: 'Display', key: 'callColor', label: 'Call Display Color', off: 0x34, kind: 'byte', options: COLOR8, editable: true },
  { group: 'Display', key: 'standbyColor', label: 'Standby Character Color', off: 0x35, kind: 'byte', options: COLOR8, editable: true },
  { group: 'Display', key: 'channelNameAColor', label: 'A Channel Name Color', off: 0x38, kind: 'byte', options: COLOR8, editable: true },
  { group: 'Display', key: 'channelNameBColor', label: 'B Channel Name Color', off: 0x39, kind: 'byte', options: COLOR8, editable: true },
  { group: 'Display', key: 'zoneNameAColor', label: 'Zone A Color', off: 0x3a, kind: 'byte', options: COLOR8, editable: true },
  { group: 'Display', key: 'zoneNameBColor', label: 'Zone B Color', off: 0x3b, kind: 'byte', options: COLOR8, editable: true },
  // --- GPS ---
  { group: 'GPS', key: 'gpsMode', label: 'GPS Mode', off: 0x40, kind: 'bits', shift: 2, mask: 0x03, options: DM_GPSMODE, editable: true },
  { group: 'GPS', key: 'utcOffset', label: 'Time Zone', off: 0x41, kind: 'byte', min: 0, max: 25, editable: true, unit: 'UTC = value − 12' },
  { group: 'GPS', key: 'gpsIntervalSeconds', label: 'Measure Period Interval', off: 0x42, kind: 'byte', min: 5, max: 255, editable: true, unit: 's' },
  { group: 'GPS', key: 'positionFormat', label: 'GPS Display Format', off: 0x40, kind: 'bits', bit: 6, options: DM_POSFMT, editable: true },
  // added 2026-11-30 (infamy spec 0x040, CONFIRMED; read-verified on his DP570UV)
  { group: 'GPS', key: 'gpsSwitch', label: 'GPS Switch', off: 0x40, kind: 'bits', bit: 0, editable: true },
  { group: 'GPS', key: 'distanceUnit', label: 'Distance Unit', off: 0x40, kind: 'bits', bit: 1, options: DM_DISTUNIT, editable: true },
  { group: 'GPS', key: 'speedUnit', label: 'Speed Unit', off: 0x40, kind: 'bits', shift: 4, mask: 0x03, options: DM_SPEEDUNIT, editable: true },
  // --- Record ---
  { group: 'Record', key: 'recordingEnabled', label: 'Record Switch', off: 0x45, kind: 'bits', bit: 0, editable: true },
  { group: 'Record', key: 'recordMode', label: 'Record Type', off: 0x45, kind: 'bits', shift: 1, mask: 0x03, options: [[0, 'Receive Record'], [1, 'Transmit Record'], [2, 'Receive+Transmit']], editable: true },  // OEM file-diff 2026-12-20: 0x45 b1-2 (was 0x43 b2-3 — wrong)
  // --- Digital ---
  // added 2026-11-30 (infamy spec 0x060-0x064, CONFIRMED; read-verified on his DP570UV)
  { group: 'Digital', key: 'privateCallMatch', label: 'Private Call Match', off: 0x60, kind: 'bits', bit: 0, editable: true },
  { group: 'Digital', key: 'groupCallMatch', label: 'Group Call Match', off: 0x60, kind: 'bits', bit: 1, editable: true },
  { group: 'Digital', key: 'callHoldTime', label: 'Call Hold Time', off: 0x61, kind: 'byte', min: 0, max: 61, editable: true, unit: 's' },
  { group: 'Digital', key: 'activeWaitTime', label: 'Active Wait Time', off: 0x62, kind: 'byte', min: 0, max: 255, editable: true, note: 'ms = (raw−1)×30 + 300' },
  { group: 'Digital', key: 'preCarrierTime', label: 'Pre-Carrier Time', off: 0x64, kind: 'byte', min: 0, max: 255, editable: true, note: 'ms = (raw+1)×120' },
  { group: 'Digital', key: 'activeRetries', label: 'Active Retries Time', off: 0x63, kind: 'byte', min: 1, max: 8, editable: true },
  { group: 'Digital', key: 'radioDisableDecode', label: 'Radio Disable Decode', off: 0x65, kind: 'bits', bit: 6, editable: true },
  { group: 'Digital', key: 'remoteMonitorDecode', label: 'Remote Monitor Decode', off: 0x65, kind: 'bits', bit: 7, editable: true },
  { group: 'Digital', key: 'callAlertDecode', label: 'Call Alert Decode', off: 0x65, kind: 'bits', bit: 3, editable: true },
  { group: 'Digital', key: 'radioEnableDecode', label: 'Radio Enable Decode', off: 0x65, kind: 'bits', bit: 4, editable: true },
  { group: 'Digital', key: 'radioCheckDecode', label: 'Radio Check Decode', off: 0x65, kind: 'bits', bit: 5, editable: true },
  { group: 'Digital', key: 'missedCallAlert', label: 'Missed Call Alert', off: 0x65, kind: 'bits', bit: 0, editable: true },
  { group: 'Digital', key: 'smsFormatOem', label: 'SMS Fomat', off: 0x65, kind: 'bits', shift: 1, mask: 0x03, options: [[0, 'H-SMS'], [1, 'M-SMS'], [2, 'D-SMS']], editable: true },  // OEM label (sic); file-diff 2026-12-20: D-SMS=2 → H-SMS=0
  // Optional>Digital — offsets CONFIRMED (DM32_OFFSETS.md, block 0x04 which round-trips byte-identical on his radio).
  { group: 'Digital', key: 'smsFormat', label: 'SMS Format', off: 0x66, kind: 'byte', min: 0, max: 255, editable: true, note: 'chars = (raw+1)×10' },
  { group: 'Digital', key: 'nameDataFormat', label: 'Name Data Format (raw 0-3)', off: 0x67, kind: 'bits', shift: 6, mask: 0x03, editable: true, note: 'OEM option labels not in resource' },
  { group: 'Digital', key: 'sendTxName', label: 'Send TX Name', off: 0x67, kind: 'bits', bit: 3, editable: true },
  { group: 'Digital', key: 'nameDisplayPriority', label: 'Name Display Priority', off: 0x67, kind: 'bits', bit: 2, editable: true },
  // --- Work Mode ---
  { group: 'Work Mode', key: 'onlyChannelMode', label: 'Only Channel Mode', off: 0x80, kind: 'bits', bit: 0, editable: true },
  { group: 'Work Mode', key: 'workModeA', label: 'Work Mode A', off: 0x80, kind: 'bits', bit: 1, options: DM_WORKMODE, editable: true },  // HW-captured via CPS-write diff
  { group: 'Work Mode', key: 'workModeB', label: 'Work Mode B', off: 0x80, kind: 'bits', bit: 2, options: DM_WORKMODE, editable: true },  // HW-captured via CPS-write diff
  { group: 'Work Mode', key: 'mainChannel', label: 'Main Channel', off: 0x80, kind: 'bits', bit: 5, options: DM_MAINCH, editable: true },  // HW-captured: 0x80 bit5 (0=A/1=B)
  { group: 'Work Mode', key: 'displayModeA', label: 'A Channel Display Mode', off: 0x80, kind: 'bits', bit: 3, options: DM_DISPMODE, editable: true },
  { group: 'Work Mode', key: 'displayModeB', label: 'B Channel Display Mode', off: 0x80, kind: 'bits', bit: 4, options: DM_DISPMODE, editable: true },
  { group: 'Work Mode', key: 'dualWatchMode', label: 'Dual Watch Mode', off: 0x80, kind: 'bits', shift: 6, mask: 0x03, options: DM_DUALWATCH, editable: true },
  { group: 'Work Mode', block: 0x44, key: 'dualWatchHang', label: 'Dual Watch Hang Time', off: 0x103, kind: 'u16', min: 0, max: 65535, unit: 'ms', editable: true },  // value-matched (block 0x44, =4000 ms)
  // --- Other (all capture-confirmed) ---
  { group: 'Other', key: 'allLEDsDisabled', label: 'Disable All LEDs', off: 0xa4, kind: 'bits', bit: 0, editable: true },
  { group: 'Other', key: 'weatherAlarm', label: 'Weather Alarm', off: 0xa4, kind: 'bits', bit: 2, editable: true },
  { group: 'Other', key: 'tot', label: 'TOT (raw)', off: 0xa0, kind: 'byte', min: 0, max: 255, editable: true, note: 'time-out timer (dropdown labels pending)' },
  { group: 'Other', key: 'totPre', label: 'TOT Pre Time', off: 0xa1, kind: 'byte', min: 0, max: 60, editable: true, unit: 's' },
  { group: 'Other', key: 'voxLevel', label: 'VOX Level', off: 0xa2, kind: 'byte', options: DM_VOX, editable: true },
  { group: 'Other', key: 'voxDelay', label: 'VOX Delay Time', off: 0xa3, kind: 'byte', min: 0, max: 50, editable: true, unit: '×0.1 s' },
  { group: 'Other', key: 'language', label: 'Language', off: 0xa4, kind: 'bits', bit: 1, options: DM_LANG, editable: true },
  { group: 'Other', key: 'powerSave', label: 'Power Save', off: 0xa4, kind: 'bits', shift: 4, mask: 0x03, options: DM_PSAVE, editable: true },
  { group: 'Other', key: 'tailNoiseReduction', label: 'Tail Noise Reduction', off: 0xa5, kind: 'bits', shift: 0, mask: 0x03, options: DM_TAILNOISE, editable: true },
  { group: 'Other', key: 'tbst', label: 'TBST', off: 0xa5, kind: 'bits', shift: 4, mask: 0x03, options: DM_TBST, editable: true },
  { group: 'Other', key: 'analogMic', label: 'Analog MIC Level', off: 0xa6, kind: 'byte', options: DM_MIC, editable: true },
  { group: 'Other', key: 'digitalMic', label: 'Digital MIC Level', off: 0xa7, kind: 'byte', options: DM_MIC, editable: true },
  // --- Key Function (own CPS tree screen, not Option Feature). screen:'keyfunc' keeps it off the Option Feature page.
  // Offsets confirmed by capture: k->k2 changed ONLY 0x87 (SK1 Short) and 0x88 (SK1 Long). CPS screen order below. ---
  { group: 'Key Function', screen: 'keyfunc', key: 'lockKeyMode', label: 'Lock Key', off: 0x85, kind: 'bits', bit: 0, options: DM_LOCKKEY, editable: true },
  { group: 'Key Function', screen: 'keyfunc', key: 'knobLock', label: 'Knob Lock', off: 0x85, kind: 'bits', bit: 1, options: DM_ONOFF, editable: true },
  { group: 'Key Function', screen: 'keyfunc', key: 'sideKeyLock', label: 'Side Key Lock', off: 0x85, kind: 'bits', bit: 2, options: DM_ONOFF, editable: true },
  { group: 'Key Function', screen: 'keyfunc', key: 'lockDelayTime', label: 'Auto Keypad Lock Delay Time', off: 0x86, kind: 'byte', bias: 5, min: 5, max: 60, editable: true, unit: 's' },
  { group: 'Key Function', screen: 'keyfunc', key: 'longPressTime', label: 'Long Press Time', off: 0x93, kind: 'byte', options: DM_LONGPRESS, editable: true },
  { group: 'Key Function', screen: 'keyfunc', key: 'sk1Short', label: 'SK1 Short', off: 0x87, kind: 'byte', options: DM_KEYFUNC, editable: true },
  { group: 'Key Function', screen: 'keyfunc', key: 'sk1Long', label: 'SK1 Long', off: 0x88, kind: 'byte', options: DM_KEYFUNC, editable: true },
  { group: 'Key Function', screen: 'keyfunc', key: 'sk2Short', label: 'SK2 Short', off: 0x89, kind: 'byte', options: DM_KEYFUNC, editable: true },  // HW-captured (Zone Up=0x10)
  { group: 'Key Function', screen: 'keyfunc', key: 'sk2Long', label: 'SK2 Long', off: 0x8a, kind: 'byte', options: DM_KEYFUNC, editable: true },   // HW-captured (Call=0x05)
  { group: 'Key Function', screen: 'keyfunc', key: 'tkShort', label: 'TK Short', off: 0x8b, kind: 'byte', options: DM_KEYFUNC, editable: true },    // byte confirmed by SK2→P1 gap (radio hides TK on 048 fw)
  { group: 'Key Function', screen: 'keyfunc', key: 'tkLong', label: 'TK Long', off: 0x8c, kind: 'byte', options: DM_KEYFUNC, editable: true },
  { group: 'Key Function', screen: 'keyfunc', key: 'p1Short', label: 'P1 Short', off: 0x8d, kind: 'byte', options: DM_KEYFUNC, editable: true },    // HW-captured (Scan=0x12)
  { group: 'Key Function', screen: 'keyfunc', key: 'p1Long', label: 'P1 Long', off: 0x8e, kind: 'byte', options: DM_KEYFUNC, editable: true },      // HW-captured (VOX=0x06)
  { group: 'Key Function', screen: 'keyfunc', key: 'p2Short', label: 'P2 Short', off: 0x8f, kind: 'byte', options: DM_KEYFUNC, editable: true },    // HW-captured (FM Radio=0x16)
  { group: 'Key Function', screen: 'keyfunc', key: 'p2Long', label: 'P2 Long', off: 0x90, kind: 'byte', options: DM_KEYFUNC, editable: true },      // HW-captured (Monitor=0x19)
  { group: 'Key Function', screen: 'keyfunc', key: 'p3Short', label: 'P3 Short', off: 0x91, kind: 'byte', options: DM_KEYFUNC, editable: true },    // byte confirmed by P2→LongPressTime gap
  { group: 'Key Function', screen: 'keyfunc', key: 'p3Long', label: 'P3 Long', off: 0x92, kind: 'byte', options: DM_KEYFUNC, editable: true },
  // --- VFO Scan (block 0x11 tail; 0xe00 recovery type, then 4 LE-BCD whole-MHz freqs; capture-confirmed) ---
  { group: 'VFO Scan', block: 0x11, key: 'vfoScanRecovery', label: 'Scan Recovery Type', off: 0xe00, kind: 'byte', options: DM_VFOSCANMODE, editable: true },
  { group: 'VFO Scan', block: 0x11, key: 'vfoScanVhfUpper', label: 'Scan Freq Upper(VHF)(MHz)', off: 0xe01, kind: 'bcd16', min: 0, max: 999, editable: true },
  { group: 'VFO Scan', block: 0x11, key: 'vfoScanVhfLower', label: 'Scan Freq Lower(VHF)(MHz)', off: 0xe03, kind: 'bcd16', min: 0, max: 999, editable: true },
  { group: 'VFO Scan', block: 0x11, key: 'vfoScanUhfUpper', label: 'Scan Freq Upper(UHF)(MHz)', off: 0xe05, kind: 'bcd16', min: 0, max: 999, editable: true },
  { group: 'VFO Scan', block: 0x11, key: 'vfoScanUhfLower', label: 'Scan Freq Lower(UHF)(MHz)', off: 0xe07, kind: 'bcd16', min: 0, max: 999, editable: true },
  // --- Lone Work (block 0x10 tail; capture-confirmed 3->4) ---
  { group: 'Lone Work', block: 0x10, key: 'loneWorkEn', label: 'Lone Work', off: 0xb00, kind: 'bits', bit: 0, editable: true },
  { group: 'Lone Work', block: 0x10, key: 'loneWorkResponse', label: 'Response[min]', off: 0xb01, kind: 'byte', min: 1, max: 255, editable: true, unit: 'min' },
  { group: 'Lone Work', block: 0x10, key: 'loneWorkReminder', label: 'Reminder Time[s]', off: 0xb02, kind: 'byte', min: 1, max: 255, editable: true, unit: 's' },
  { group: 'Lone Work', block: 0x10, key: 'loneWorkMode', label: 'Work Mode', off: 0xb03, kind: 'bits', shift: 0, mask: 0x0f, options: DM_LONEWORKMODE, editable: true },
  { group: 'Lone Work', block: 0x10, key: 'loneWorkAlertTone', label: 'Select Alert Tone', off: 0xb03, kind: 'bits', shift: 4, mask: 0x0f, options: DM_LONEALERTTONE, editable: true },
  // --- Password (block 0x04; enable flag 0xa5 + 8-char ASCII, capture-confirmed 2->3) ---
  { group: 'Password', key: 'pwPowerOnEn', label: 'Power-on Password', off: 0x430, kind: 'flag', editable: true },
  { group: 'Password', key: 'pwPowerOn', label: 'Power-on Password (value)', off: 0x431, kind: 'ascii', len: 8, editable: true },
  { group: 'Password', key: 'pwReadEn', label: 'Read Data Password', off: 0x439, kind: 'flag', editable: true },
  { group: 'Password', key: 'pwRead', label: 'Read Data Password (value)', off: 0x443, kind: 'ascii', len: 8, editable: true },
  { group: 'Password', key: 'pwWriteEn', label: 'Write Data Password', off: 0x43a, kind: 'flag', editable: true },
  { group: 'Password', key: 'pwWrite', label: 'Write Data Password (value)', off: 0x43b, kind: 'ascii', len: 8, editable: true },
  // --- Menu (block 0x04 0x500-0x507; 47 visibility flags, all-ON default; byte sizes capture-confirmed 4->5, per-item labels best-effort) ---
  { group: 'Menu', key: 'm0_enuZoneList', label: 'Zone List', off: 0x500, kind: 'bits', bit: 0, editable: true },
  { group: 'Menu', key: 'm1_enuNewZone', label: 'New Zone', off: 0x500, kind: 'bits', bit: 1, editable: true },
  { group: 'Menu', key: 'm2_enuCallAlert', label: 'Call Alert', off: 0x501, kind: 'bits', bit: 0, editable: true },
  { group: 'Menu', key: 'm3_enuRadioCheck', label: 'Radio Check', off: 0x501, kind: 'bits', bit: 1, editable: true },
  { group: 'Menu', key: 'm4_enuRemoteMonitor', label: 'Remote Monitor', off: 0x501, kind: 'bits', bit: 2, editable: true },
  { group: 'Menu', key: 'm5_enuRadioEnable', label: 'Radio Enable', off: 0x501, kind: 'bits', bit: 3, editable: true },
  { group: 'Menu', key: 'm6_enuRadioDisable', label: 'Radio Disable', off: 0x501, kind: 'bits', bit: 4, editable: true },
  { group: 'Menu', key: 'm7_enuMeasurePeriod', label: 'Measure Period', off: 0x501, kind: 'bits', bit: 5, editable: true },
  { group: 'Menu', key: 'm8_enuTalkaround', label: 'Talkaround', off: 0x502, kind: 'bits', bit: 0, editable: true },
  { group: 'Menu', key: 'm9_enuTXPower', label: 'TX Power', off: 0x502, kind: 'bits', bit: 1, editable: true },
  { group: 'Menu', key: 'm10_enuLangSelect', label: 'Lang Select', off: 0x502, kind: 'bits', bit: 2, editable: true },
  { group: 'Menu', key: 'm11_enuDisplayMode', label: 'Display Mode', off: 0x502, kind: 'bits', bit: 3, editable: true },
  { group: 'Menu', key: 'm12_enuSMSFormat', label: 'SMS Format', off: 0x502, kind: 'bits', bit: 4, editable: true },
  { group: 'Menu', key: 'm13_enuSubChannelMode', label: 'Sub Channel Mode', off: 0x502, kind: 'bits', bit: 5, editable: true },
  { group: 'Menu', key: 'm14_enuGPS', label: 'GPS', off: 0x502, kind: 'bits', bit: 6, editable: true },
  { group: 'Menu', key: 'm15_enuRecord', label: 'Record', off: 0x502, kind: 'bits', bit: 7, editable: true },
  { group: 'Menu', key: 'm16_enuAlertTone', label: 'Alert Tone', off: 0x503, kind: 'bits', bit: 0, editable: true },
  { group: 'Menu', key: 'm17_enuStartDisplay', label: 'Start Display', off: 0x503, kind: 'bits', bit: 1, editable: true },
  { group: 'Menu', key: 'm18_enuMatchPrivate', label: 'Match Private', off: 0x503, kind: 'bits', bit: 2, editable: true },
  { group: 'Menu', key: 'm19_enuMatchGroup', label: 'Match Group', off: 0x503, kind: 'bits', bit: 3, editable: true },
  { group: 'Menu', key: 'm20_enuFMRadio', label: 'FM Radio', off: 0x503, kind: 'bits', bit: 4, editable: true },
  { group: 'Menu', key: 'm21_enuPowerSave', label: 'Power Save', off: 0x503, kind: 'bits', bit: 5, editable: true },
  { group: 'Menu', key: 'm22_enuAPRS', label: 'APRS', off: 0x503, kind: 'bits', bit: 6, editable: true },
  { group: 'Menu', key: 'm23_enuAddContact', label: 'Add Contact', off: 0x504, kind: 'bits', bit: 0, editable: true },
  { group: 'Menu', key: 'm24_enuDelContact', label: 'Del Contact', off: 0x504, kind: 'bits', bit: 1, editable: true },
  { group: 'Menu', key: 'm25_enuEditContact', label: 'Edit Contact', off: 0x504, kind: 'bits', bit: 2, editable: true },
  { group: 'Menu', key: 'm26_enuFunctionality', label: 'Functionality', off: 0x504, kind: 'bits', bit: 3, editable: true },
  { group: 'Menu', key: 'm27_enuSendMessage', label: 'Send Message', off: 0x504, kind: 'bits', bit: 4, editable: true },
  { group: 'Menu', key: 'm28_enuManualDial', label: 'Manual Dial', off: 0x504, kind: 'bits', bit: 5, editable: true },
  { group: 'Menu', key: 'm29_enuCSVContacts', label: 'CSV Contacts', off: 0x504, kind: 'bits', bit: 6, editable: true },
  { group: 'Menu', key: 'm30_enuMissedCall', label: 'Missed Call', off: 0x505, kind: 'bits', bit: 0, editable: true },
  { group: 'Menu', key: 'm31_enuAnsweredCall', label: 'Answered Call', off: 0x505, kind: 'bits', bit: 1, editable: true },
  { group: 'Menu', key: 'm32_enuSentCall', label: 'Sent Call', off: 0x505, kind: 'bits', bit: 2, editable: true },
  { group: 'Menu', key: 'm33_enuDelLog', label: 'Del Log', off: 0x505, kind: 'bits', bit: 3, editable: true },
  { group: 'Menu', key: 'm34_enuRXFrequency', label: 'RX Frequency', off: 0x506, kind: 'bits', bit: 0, editable: true },
  { group: 'Menu', key: 'm35_enuCTCDCS', label: 'CTC/DCS', off: 0x506, kind: 'bits', bit: 1, editable: true },
  { group: 'Menu', key: 'm36_enuColorCode', label: 'Color Code', off: 0x506, kind: 'bits', bit: 2, editable: true },
  { group: 'Menu', key: 'm37_enuRadioID', label: 'Radio ID', off: 0x506, kind: 'bits', bit: 3, editable: true },
  { group: 'Menu', key: 'm38_enuChannelType', label: 'Channel Type', off: 0x506, kind: 'bits', bit: 4, editable: true },
  { group: 'Menu', key: 'm39_enuRXGroupList', label: 'RX Group List', off: 0x506, kind: 'bits', bit: 5, editable: true },
  { group: 'Menu', key: 'm40_enuChannelName', label: 'Channel Name', off: 0x506, kind: 'bits', bit: 6, editable: true },
  { group: 'Menu', key: 'm41_enuTXFrequency', label: 'TX Frequency', off: 0x506, kind: 'bits', bit: 7, editable: true },
  { group: 'Menu', key: 'm42_enuTXContact', label: 'TX Contact', off: 0x507, kind: 'bits', bit: 0, editable: true },
  { group: 'Menu', key: 'm43_enuTimeSlot', label: 'Time Slot', off: 0x507, kind: 'bits', bit: 1, editable: true },
  { group: 'Menu', key: 'm44_enuRadioName', label: 'Radio Name', off: 0x507, kind: 'bits', bit: 2, editable: true },
  { group: 'Menu', key: 'm45_enuTDMADirectMode', label: 'TDMA Direct Mode', off: 0x507, kind: 'bits', bit: 3, editable: true },
  { group: 'Menu', key: 'm46_enuAddChannel', label: 'Add Channel', off: 0x507, kind: 'bits', bit: 4, editable: true },
  // --- DTMF config (own screen; block 0x06 @0x100). Timing fields are raw dropdown indexes mapped to ms via scale/bias (two-point confirmed from new->ft2 capture). ---
  // --- Roaming Zone page side panel (OEM CPS 1.45; offsets from OEM-saved-file diffs 2026-12-20, block 0x65 header) ---
  { screen: 'roamcfg', block: 0x65, key: 'autoRoaming', label: 'Auto Roaming', off: 0x01, kind: 'bits', bit: 0, editable: true },
  { screen: 'roamcfg', block: 0x65, key: 'roamTimer', label: 'Roaming Timer[min]', off: 0x02, kind: 'byte', options: Array.from({ length: 255 }, (_, i) => [i + 1, String(i + 1)]), editable: true },
  { screen: 'roamcfg', block: 0x65, key: 'roamZoneSel', label: 'Roaming Zone', off: 0x03, kind: 'byte', options: [[1, 'Roam Zone 1']], editable: true },   // value = zone number (1-based); names filled from the list at render
  // DTMF ▸ Special Call ▸ Other Side Code lives in block 0x02 (the CALIBRATION page) @0xFE8, digits + 0x0A terminator (OEM file
  // diff 2026-12-20). Massi never writes block 0x02 — shown read-only (encodeDM32SettingsPages skips the block).
  { screen: 'dtmfcfg', block: 0x02, key: 'dtmfSpecialOtherSide', label: 'Other Side Code', group: 'Special Call', off: 0xfe8, kind: 'digits', len: 6, editable: false },
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfPreCarrier', label: 'Pre-Carrier Time', off: 0x100, kind: 'byte', scale: 50, bias: -450, min: 0, max: 2000, unit: 'ms', editable: true },
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfFirstDigit', label: 'First Digit Time', off: 0x101, kind: 'byte', scale: 50, bias: 100, min: 100, max: 2000, unit: 'ms', editable: true },
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfSendDuration', label: 'Send DTMF Duration', off: 0x102, kind: 'byte', scale: 10, bias: 80, min: 80, max: 2000, unit: 'ms', editable: true },
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfSendInterval', label: 'Send DTMF Interval', off: 0x103, kind: 'byte', scale: 10, bias: 80, min: 80, max: 2000, unit: 'ms', editable: true },
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfAutoReset', label: 'Auto Reset Time', off: 0x104, kind: 'byte', min: 0, max: 255, unit: 's', editable: true },
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfSelfId', label: 'Self ID Code', off: 0x106, kind: 'digits', len: 3, editable: true },
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfGroupCode', label: 'Group Code', off: 0x109, kind: 'byte', options: DTMF_GROUPCODE, editable: true },
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfIntervalSign', label: 'DTMF Interval Sign', off: 0x10a, kind: 'byte', options: DTMF_INTERVALSIGN, editable: true },
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfAutoAnswer', label: 'Auto Answer', off: 0x10b, kind: 'byte', options: DTMF_AUTOACK, editable: true },
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfDialCodeMin', label: 'Dial Code Min Duration', off: 0x10e, kind: 'byte', scale: 25, bias: 25, min: 25, max: 2000, unit: 'ms', editable: true },
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfSideTone', label: 'Side Tone', off: 0x105, kind: 'bits', bit: 0, options: DM_ONOFF, editable: true },  // HW-captured (block 0x06 @0x105 bit0)
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfPttIdPause', label: 'PTT ID Pause Time', off: 0x10c, kind: 'byte', min: 0, max: 255, unit: 's', editable: true },  // HW-captured (block 0x06 @0x10c)
  // DTMF code strings — HW-captured (block 0x06, 16-byte-stride digit fields; 0xff = empty).
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfPttIdUp', label: 'PTT ID Up Encode', off: 0x110, kind: 'digits', len: 16, editable: true },
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfPttIdDown', label: 'PTT ID Down Encode', off: 0x120, kind: 'digits', len: 16, editable: true },
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfStunCode', label: 'Stun Code', off: 0x130, kind: 'digits', len: 16, editable: true },
  { screen: 'dtmfcfg', block: 0x06, key: 'dtmfKillCode', label: 'Kill Code', off: 0x140, kind: 'digits', len: 16, editable: true },
  // --- Five Tone config (own screen; block 0x03 @0x730). ---
  { screen: 'fivetone', block: 0x03, key: 'ftSelfId', label: 'Self ID Code', off: 0x730, kind: 'digits', len: 5, editable: true },
  { screen: 'fivetone', block: 0x03, key: 'ftDecodeStd', label: 'Decode Standard', off: 0x735, kind: 'byte', options: FIVETONE_STD, editable: true },
  { screen: 'fivetone', block: 0x03, key: 'ftDecodeResp', label: 'Decode Response', off: 0x736, kind: 'byte', options: FIVETONE_DECRESP, editable: true },
  { screen: 'fivetone', block: 0x03, key: 'ftPreCarrier', label: 'Pre-Carrier Time', off: 0x73a, kind: 'byte', scale: 50, bias: -450, min: 0, max: 2000, unit: 'ms', editable: true },
  { screen: 'fivetone', block: 0x03, key: 'ftAutoReset', label: 'Auto Reset Time', off: 0x73b, kind: 'byte', min: 0, max: 255, unit: 's', editable: true },
  { screen: 'fivetone', block: 0x03, key: 'ftPttIdPause', label: 'PTT ID Pause Time', off: 0x73d, kind: 'byte', min: 0, max: 255, unit: 's', editable: true },  // HW-captured (=9)
  // First Delay Time = byte 0x73e × 10 ms. HW-confirmed 2026-12-01 (clean re-read capture): FD 2550 → 0xFF,
  // baseline 0x01 = 10 ms. First Delay and Side Tone are a COUPLED pair sharing this byte: Side Tone off → byte =
  // FD/10; Side Tone on → byte = 0x02 (First Delay forced to 10). ⚠ On his 048 firmware BOTH appear LOCKED in the
  // OEM CPS (Side Tone checked by default; edits revert on reopen) — same pattern as the other 048-locked fields,
  // so there is no separate Side Tone control (it would pretend to work). The byte encoding is kept for fidelity.
  { screen: 'fivetone', block: 0x03, key: 'ftFirstDelay', label: 'First Delay Time', off: 0x73e, kind: 'byte', scale: 10, bias: 0, min: 10, max: 2550, unit: 'ms', editable: true },
  { screen: 'fivetone', block: 0x03, key: 'ftBotEncodeId', label: 'BOT Encode ID', off: 0x7d0, kind: 'digits', len: 5, editable: true },  // HW-captured (456)
  { screen: 'fivetone', block: 0x03, key: 'ftEotEncodeId', label: 'EOT Encode ID', off: 0x7f0, kind: 'digits', len: 5, editable: true },  // HW-captured (981)
  // BDC1200 Settings — HW-captured (block 0x06, 0xa20-0xa28).
  { screen: 'bdc1200cfg', block: 0x06, key: 'bdcPttBeep', label: 'PTT Beep Tone', off: 0xa25, kind: 'bits', bit: 0, editable: true },
  { screen: 'bdc1200cfg', block: 0x06, key: 'bdcPttIdDecode', label: 'PTT ID Decpde', off: 0xa25, kind: 'bits', bit: 1, editable: true },   // OEM label spelling; checkbox
  { screen: 'bdc1200cfg', block: 0x06, key: 'bdcPersonalId', label: 'Personal ID', off: 0xa20, kind: 'bcd16', min: 0, max: 9999, pad: 4, editable: true },   // OEM shows 4 digits (0001)
  { screen: 'bdc1200cfg', block: 0x06, key: 'bdcGroupId', label: 'Group ID', off: 0xa22, kind: 'bcd3', min: 0, max: 999, pad: 3, editable: true },   // OEM shows 3 digits (001)
  { screen: 'bdc1200cfg', block: 0x06, key: 'bdcPreCarrier', label: 'Pre-Carrier Time', off: 0xa24, kind: 'byte', scale: 50, bias: -450, min: 0, max: 2000, unit: 'ms', editable: true },
  { screen: 'bdc1200cfg', block: 0x06, key: 'bdcBitSync', label: 'Bit Sync Length', off: 0xa26, kind: 'byte', min: 0, max: 255, editable: true },
  { screen: 'bdc1200cfg', block: 0x06, key: 'bdcAutoReset', label: 'Auto Reset Time', off: 0xa27, kind: 'byte', min: 0, max: 255, unit: 's', editable: true },
  { screen: 'bdc1200cfg', block: 0x06, key: 'bdcPttIdPause', label: 'PTT ID Pause Time', off: 0xa28, kind: 'byte', min: 0, max: 255, note: '0 = Off', unit: 's', editable: true },
  { screen: 'fivetone', block: 0x03, key: 'ftDelayAfterSend', label: 'Delay Time After Send Code', off: 0x73c, kind: 'byte', scale: 10, bias: 0, min: 0, max: 2000, unit: 'ms', editable: true },
  // PTT ID Start (BOT) / End (EOT): Encode Standard + Tone Long (÷10). Confirmed ft2→ft3.
  { screen: 'fivetone', block: 0x03, key: 'ftBotStd', label: 'PTT ID Start (BOT) Encode Standard', off: 0x7e0, kind: 'byte', options: FIVETONE_STD, editable: true },
  { screen: 'fivetone', block: 0x03, key: 'ftBotToneLong', label: 'PTT ID Start (BOT) Tone Long', off: 0x7e1, kind: 'byte', scale: 10, bias: 0, min: 0, max: 2550, unit: 'ms', editable: true },
  { screen: 'fivetone', block: 0x03, key: 'ftEotStd', label: 'PTT ID End (EOT) Encode Standard', off: 0x800, kind: 'byte', options: FIVETONE_STD, editable: true },
  { screen: 'fivetone', block: 0x03, key: 'ftEotToneLong', label: 'PTT ID End (EOT) Tone Long', off: 0x801, kind: 'byte', scale: 10, bias: 0, min: 0, max: 2550, unit: 'ms', editable: true },
  // --- APRS (own screen; block 0x04). Lat/Lon are ASCII "dd.dddddd"; hemisphere letters stored as ASCII N/S, E/W. Confirmed new→aprs. ---
  { screen: 'aprs', key: 'aprsSendTime', label: 'Scheduled Send Time[s]', off: 0x301, kind: 'byte', options: [[0, 'Off'], ...Array.from({ length: 240 }, (_, k) => [k + 1, String(30 * (k + 1))] as [number, string])], editable: true },   // index (OEM: Off, 30 … 7200)
  { screen: 'aprs', key: 'aprsFixedBeacon', label: 'Fixed Beacon', off: 0x302, kind: 'byte', options: [[0, 'Off'], [1, 'On']], editable: true },
  { screen: 'aprs', key: 'aprsLat', label: 'Latitude', off: 0x306, kind: 'coord', len: 9, editable: true },   // OEM stores "%09.6f" text (00.000003), shows 0.000003
  { screen: 'aprs', key: 'aprsLatNS', label: 'Lines of latitude', off: 0x30f, kind: 'byte', options: [[0x4e, 'N'], [0x53, 'S']], editable: true },
  { screen: 'aprs', key: 'aprsLon', label: 'Longitude', off: 0x310, kind: 'coord', len: 9, editable: true },
  { screen: 'aprs', key: 'aprsLonEW', label: 'East West longitude', off: 0x319, kind: 'byte', options: [[0x45, 'E'], [0x57, 'W']], editable: true },
  // Digital APRS Report Channels 1-8 — HW-captured (block 0x04, 0x320-0x327; 0 = Current Channel, else channel number).
  { screen: 'aprs', key: 'aprsReportCh1', label: 'Report Channel 1', off: 0x320, kind: 'chsel', editable: true },   // channel NUMBER, 0 = Current Channel (OEM diffs)
  { screen: 'aprs', key: 'aprsReportCh2', label: 'Report Channel 2', off: 0x321, kind: 'chsel', editable: true },   // channel NUMBER, 0 = Current Channel (OEM diffs)
  { screen: 'aprs', key: 'aprsReportCh3', label: 'Report Channel 3', off: 0x322, kind: 'chsel', editable: true },   // channel NUMBER, 0 = Current Channel (OEM diffs)
  { screen: 'aprs', key: 'aprsReportCh4', label: 'Report Channel 4', off: 0x323, kind: 'chsel', editable: true },   // channel NUMBER, 0 = Current Channel (OEM diffs)
  { screen: 'aprs', key: 'aprsReportCh5', label: 'Report Channel 5', off: 0x324, kind: 'chsel', editable: true },   // channel NUMBER, 0 = Current Channel (OEM diffs)
  { screen: 'aprs', key: 'aprsReportCh6', label: 'Report Channel 6', off: 0x325, kind: 'chsel', editable: true },   // channel NUMBER, 0 = Current Channel (OEM diffs)
  { screen: 'aprs', key: 'aprsReportCh7', label: 'Report Channel 7', off: 0x326, kind: 'chsel', editable: true },   // channel NUMBER, 0 = Current Channel (OEM diffs)
  { screen: 'aprs', key: 'aprsReportCh8', label: 'Report Channel 8', off: 0x327, kind: 'chsel', editable: true },   // channel NUMBER, 0 = Current Channel (OEM diffs)
  { screen: 'aprs', key: 'aprsRepeaterDelay', label: 'Repeater Active Delay[ms]', off: 0x330, kind: 'byte', options: [[0, 'Off'], ...Array.from({ length: 10 }, (_, k) => [k + 1, String(100 * (k + 1))] as [number, string])], editable: true },   // index (OEM: Off, 100 … 1000)
  { screen: 'aprs', key: 'aprsCallType', label: 'Call Type', off: 0x331, kind: 'byte', options: [[0, 'Private'], [1, 'Group']], editable: true },
  { screen: 'aprs', key: 'aprsUploadNumber', label: 'Upload Number', off: 0x332, kind: 'byte', min: 0, max: 255, editable: true },
  // --- Two Tone config (own screen; block 0x03 global config @0x30). Confirmed twotone→t2. ---
  { screen: 'twotonecfg', block: 0x03, key: 'ttPreCarrier', label: 'Pre Carrier Time', off: 0x30, kind: 'byte', scale: 0.1, bias: 0, min: 0, max: 25, unit: 's', editable: true },
  // Two-Tone config — HW-captured (block 0x03; durations stored ×10 = 0.1 s units).
  { screen: 'twotonecfg', block: 0x03, key: 'ttFirstTone', label: 'First Tone Duration', off: 0x31, kind: 'byte', scale: 0.1, min: 0, max: 25, unit: 's', editable: true },
  { screen: 'twotonecfg', block: 0x03, key: 'ttSecondTone', label: 'Second Tone Duration', off: 0x32, kind: 'byte', scale: 0.1, min: 0, max: 25, unit: 's', editable: true },
  { screen: 'twotonecfg', block: 0x03, key: 'ttIntervalTime', label: 'Interval Time', off: 0x34, kind: 'byte', scale: 0.1, min: 0, max: 25, unit: 's', editable: true },
  { screen: 'twotonecfg', block: 0x03, key: 'ttSideTone', label: 'Side Tone', off: 0x3f, kind: 'bits', bit: 1, options: DM_ONOFF, editable: true },
  { screen: 'twotonecfg', block: 0x03, key: 'ttIdleAck', label: 'Idle Ack', off: 0x3f, kind: 'bits', bit: 0, options: DM_ONOFF, editable: true },  // HW-captured (0x3f bit0)
  { screen: 'twotonecfg', block: 0x03, key: 'ttAutoReset', label: 'Auto Reset Time', off: 0x40, kind: 'byte', min: 0, max: 255, unit: 's', editable: true },
  { screen: 'twotonecfg', block: 0x03, key: 'ttLoneTone', label: 'Lone Tone Duration', off: 0x33, kind: 'byte', scale: 0.1, min: 0, max: 25, unit: 's', editable: true },  // HW-captured
  { screen: 'twotonecfg', block: 0x03, key: 'ttPoliteWait', label: 'Polite Wait Time', off: 0x36, kind: 'byte', scale: 0.1, min: 0, max: 25, unit: 's', editable: true },   // HW-captured
  { screen: 'twotonecfg', block: 0x03, key: 'ttFreqA', label: 'A Frequency', off: 0x37, kind: 'freq10', min: 0, max: 9999, unit: 'Hz', editable: true },
  { screen: 'twotonecfg', block: 0x03, key: 'ttFreqB', label: 'B Frequency', off: 0x39, kind: 'freq10', min: 0, max: 9999, unit: 'Hz', editable: true },
  { screen: 'twotonecfg', block: 0x03, key: 'ttFreqC', label: 'C Frequency', off: 0x3b, kind: 'freq10', min: 0, max: 9999, unit: 'Hz', editable: true },
  { screen: 'twotonecfg', block: 0x03, key: 'ttFreqD', label: 'D Frequency', off: 0x3d, kind: 'freq10', min: 0, max: 9999, unit: 'Hz', editable: true },
] as const;
// OEM labels + option lists generated from the RUNNING OEM CPS dialog (dm32_oemopts.ts), and the controls the OEM hides on
// this model (WS_VISIBLE off in its Optional Features dialog) are kept in the codec (bytes preserved) but not shown.
for (const f of DM32_SETTINGS_SCHEMA as unknown as any[]) {
  const o = DM32_OEM_OPTS[f.key]; if (o) { f.label = o.label; if (o.rule === 'check') delete f.options; else f.options = o.opts; }   // 'check' = the OEM shows a checkbox
  if (['analogTxEndTone', 'distanceUnit', 'speedUnit', 'tkShort', 'tkLong', 'p3Short', 'p3Long'].includes(f.key)) f.screen = 'oem-hidden';   // OEM WS_VISIBLE off (Optional Features + Key Setting dialogs)
}
// OEM dialog order + group boxes for the DM-32 analog/APRS screens (control order + group-box rects from dumpdlg of the running OEM).
const DM32_OEM_LAYOUT: Record<string, Array<[string, string, string?]>> = {   // [key, group, label override]
  dtmfcfg: [['dtmfSideTone', 'DTMF'], ['dtmfPreCarrier', 'DTMF', 'Pre-Carrier Time[ms]'], ['dtmfFirstDigit', 'DTMF', 'First Digit Time[ms]'], ['dtmfSendDuration', 'DTMF', 'Send DTMF Duration[ms]'],
    ['dtmfSendInterval', 'DTMF', 'Send DTMF Interval[ms]'], ['dtmfAutoReset', 'DTMF', 'Auto Reset Time[s]'], ['dtmfSelfId', 'DTMF'], ['dtmfPttIdUp', 'DTMF'], ['dtmfPttIdDown', 'DTMF'],
    ['dtmfStunCode', 'DTMF'], ['dtmfKillCode', 'DTMF'], ['dtmfGroupCode', 'DTMF'], ['dtmfIntervalSign', 'DTMF'], ['dtmfAutoAnswer', 'DTMF'], ['dtmfPttIdPause', 'DTMF', 'PTT ID Pause Time[s]'],
    ['dtmfDialCodeMin', 'DTMF', 'Dial Code Min Duration Time'], ['dtmfSpecialOtherSide', 'Special Call']],
  twotonecfg: [['ttPreCarrier', 'Two Tone', 'Pre Carrier Time[s]'], ['ttFirstTone', 'Two Tone', 'First Tone Duration[s]'], ['ttSecondTone', 'Two Tone', 'Second Tone Duration[s]'],
    ['ttLoneTone', 'Two Tone', 'Lone Tone Duration[s]'], ['ttIntervalTime', 'Two Tone', 'Interval Time[s]'], ['ttPoliteWait', 'Two Tone', 'Polite Wait Time[s]'], ['ttFreqA', 'Two Tone', 'A Frequency[Hz]'],
    ['ttFreqB', 'Two Tone', 'B Frequency[Hz]'], ['ttFreqC', 'Two Tone', 'C Frequency[Hz]'], ['ttFreqD', 'Two Tone', 'D Frequency[Hz]'], ['ttAutoReset', 'Two Tone', 'Auto Reset Time[s]'],
    ['ttIdleAck', 'Two Tone'], ['ttSideTone', 'Two Tone']],
  fivetone: [['ftSelfId', 'Five Tone'], ['ftDecodeStd', 'Five Tone'], ['ftDecodeResp', 'Five Tone'], ['ftPreCarrier', 'Five Tone', 'Pre-Carrier Time[ms]'], ['ftAutoReset', 'Five Tone', 'Auto Reset Time[s]'],
    ['ftDelayAfterSend', 'Five Tone', 'Delay Time After Send Code[ms]'], ['ftPttIdPause', 'Five Tone', 'PTT ID Pause Time[s]'], ['ftFirstDelay', 'Five Tone', 'First Delay Time[s]'],
    ['ftBotEncodeId', 'PTT ID Start(BOT)', 'Encode ID'], ['ftBotStd', 'PTT ID Start(BOT)', 'Encode Standard'], ['ftBotToneLong', 'PTT ID Start(BOT)', 'Tone Long'],
    ['ftEotEncodeId', 'PTT ID End(EOT)', 'Encode ID'], ['ftEotStd', 'PTT ID End(EOT)', 'Encode Standard'], ['ftEotToneLong', 'PTT ID End(EOT)', 'Tone Long']],
  bdc1200cfg: [['bdcPttBeep', 'BDC1200'], ['bdcPttIdDecode', 'BDC1200'], ['bdcPersonalId', 'BDC1200'], ['bdcGroupId', 'BDC1200'], ['bdcPreCarrier', 'BDC1200', 'Pre-Carrier Time[ms]'],
    ['bdcBitSync', 'BDC1200'], ['bdcAutoReset', 'BDC1200', 'Auto Reset Time[s]'], ['bdcPttIdPause', 'BDC1200', 'PTT ID Pause Time[s]']],
  aprs: [['aprsSendTime', 'APRS'], ['aprsFixedBeacon', 'APRS'], ['aprsLat', 'APRS'], ['aprsLatNS', 'APRS'], ['aprsLon', 'APRS'], ['aprsLonEW', 'APRS'],
    ['aprsRepeaterDelay', 'Digital APRS'], ['aprsCallType', 'Digital APRS'], ['aprsUploadNumber', 'Digital APRS'],
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((k) => [`aprsReportCh${k}`, 'Digital APRS'] as [string, string])],
};
{
  const rank = new Map<string, number>(); let r = 0;
  for (const [scr, list] of Object.entries(DM32_OEM_LAYOUT)) for (const [key, group, label] of list) {
    rank.set(key, r++); const f: any = (DM32_SETTINGS_SCHEMA as unknown as any[]).find((x) => x.key === key && x.screen === scr);
    if (f) { f.group = group; if (label) { f.label = label; delete f.unit; } }
  }
  // Five Tone "Side Tone" is NOT exposed: in the OEM it has no storage of its own — ticking it overwrites the First Delay byte
  // (0x73E) and reloading reads that byte back as Side Tone (proved by save/reload on the running OEM, 2026-12-20).
  const arr = DM32_SETTINGS_SCHEMA as unknown as any[];
  for (const scr of Object.keys(DM32_OEM_LAYOUT)) {   // re-order each screen's fields inside the slots that screen already occupies
    const slots = arr.map((f, i) => (f.screen === scr ? i : -1)).filter((i) => i >= 0);
    const fs = slots.map((i) => arr[i]).sort((a, b) => (rank.get(a.key) ?? 1e9) - (rank.get(b.key) ?? 1e9));
    slots.forEach((i, k) => { arr[i] = fs[k]; });
  }
}
type DMVal = string | number | boolean;
const fieldBlock = (f: any): number => f.block ?? DM32_SETTINGS_BLOCK;
// A setting field may live in any logical block (default 0x04). 'bcd16' = 2-byte whole-MHz BCD (hi,lo).
function readField(page: Buffer, f: any): DMVal {
  if (f.kind === 'coord') { const t = readName(page, f.off, f.len); const n = parseFloat(t); return Number.isFinite(n) ? n.toFixed(6) : t; }   // APRS lat/lon text → OEM display
  if (f.kind === 'ascii') return readName(page, f.off, f.len);
  if (f.kind === 'freq') return bcdLeToMHz(page, f.off);                            // 4-byte BCD-LE MHz
  if (f.kind === 'digits') { let s = ''; for (let i = 0; i < (f.len ?? 8); i++) { const d = page[f.off + i]; if (d > 9) break; s += d; } return s; }  // DTMF digit-per-byte
  if (f.kind === 'chlist') { const n = page[f.off]; const arr: number[] = []; for (let i = 0; i < n && i < (f.len ?? 16); i++) arr.push(page[f.off + 1 + i]); return arr.join(','); }  // count byte + 1-byte members
  if (f.kind === 'utf16') { let s = ''; for (let i = 0; i < (f.len ?? 16); i++) { const c = page[f.off + i * 2] | (page[f.off + i * 2 + 1] << 8); if (c === 0) break; if (c >= 0x20 && c < 0x7f) s += String.fromCharCode(c); } return s; }
  if (f.kind === 'u16' || f.kind === 'chref') return page[f.off] | (page[f.off + 1] << 8);   // plain u16 LE; chref = channel NUMBER (0 = Select)
  if (f.kind === 'freq10') return (page[f.off] | (page[f.off + 1] << 8)) / 10;      // u16 LE, 0.1 Hz units
  if (f.kind === 'hex16') return ((page[f.off + 1] << 8) | page[f.off]).toString(16).toUpperCase().padStart(4, '0');  // u16 LE as hex (BDC Exxx id)
  if (f.kind === 'hexkey') { let h = ''; for (let i = 0; i < (f.len ?? 32); i++) h += page[f.off + i].toString(16).padStart(2, '0'); return h.toUpperCase(); }  // N-byte encryption key, ALL 2N hex digits (OEM Key Value shows e.g. A000…0 / 64 zeros — not trimmed)
  if (f.kind === 'flag') return page[f.off] !== 0;                                 // 0xa5 on / 0x00 off
  if (f.kind === 'bits') return 'bit' in f ? (page[f.off] >> f.bit) & 1 : (page[f.off] >> f.shift) & f.mask;
  if (f.kind === 'bcd16') return bcdByte(page[f.off]) + bcdByte(page[f.off + 1]) * 100;   // LE: lo byte, hi byte
  if (f.kind === 'bcd3') return bcdByte(page[f.off]) + (page[f.off + 1] & 0x0f) * 100;     // 3-digit BCD: 2 digits @off, 3rd in low nibble of off+1
  return Math.round((page[f.off] * (f.scale ?? 1) + (f.bias ?? 0)) * 1000) / 1000;   // byte; scale/bias map a raw dropdown index to its displayed value (rounded to kill float noise)
}
function writeField(out: Buffer, f: any, v: DMVal): void {
  if (f.kind === 'coord') { const n = Math.abs(parseFloat(String(v))) || 0; const t = n.toFixed(6).padStart(9, '0').slice(0, f.len ?? 9); for (let k = 0; k < (f.len ?? 9); k++) out[f.off + k] = t.charCodeAt(k); return; }   // OEM format %09.6f; capped at the field so it never overwrites the N/S/E/W byte
  if (f.kind === 'ascii') { writeName(out, f.off, f.len, String(v)); return; }
  if (f.kind === 'freq') { mhzToBcdLe(Number(v)).copy(out, f.off); return; }
  if (f.kind === 'digits') { const s = String(v).replace(/\D/g, '').slice(0, f.len ?? 8); for (let i = 0; i < (f.len ?? 8); i++) out[f.off + i] = i < s.length ? Number(s[i]) : 0xff; return; }
  if (f.kind === 'chlist') { const arr = String(v).split(',').map((x) => parseInt(x, 10)).filter((x) => x > 0).slice(0, f.len ?? 16); out[f.off] = arr.length; for (let i = 0; i < (f.len ?? 16); i++) out[f.off + 1 + i] = i < arr.length ? arr[i] : 0; return; }
  if (f.kind === 'utf16') { const s = String(v).replace(/[^\x20-\x7e]/g, '').slice(0, f.len ?? 16); for (let i = 0; i < s.length; i++) { out[f.off + i * 2] = s.charCodeAt(i); out[f.off + i * 2 + 1] = 0; } if (s.length < (f.len ?? 16)) { out[f.off + s.length * 2] = 0; out[f.off + s.length * 2 + 1] = 0; } return; }
  if (f.kind === 'u16' || f.kind === 'chref') { const n = Math.max(0, Math.round(Number(v))); out[f.off] = n & 0xff; out[f.off + 1] = (n >> 8) & 0xff; return; }
  if (f.kind === 'freq10') { const n = Math.max(0, Math.round(Number(v) * 10)); out[f.off] = n & 0xff; out[f.off + 1] = (n >> 8) & 0xff; return; }
  if (f.kind === 'hex16') { const n = parseInt(String(v), 16) || 0; out[f.off] = n & 0xff; out[f.off + 1] = (n >> 8) & 0xff; return; }
  if (f.kind === 'hexkey') { const L = f.len ?? 32; const clean = String(v).replace(/[^0-9a-fA-F]/g, '').slice(0, L * 2).padEnd(L * 2, '0'); for (let i = 0; i < L; i++) out[f.off + i] = parseInt(clean.substr(i * 2, 2), 16); return; }
  if (f.kind === 'flag') { out[f.off] = v ? 0xa5 : 0x00; return; }
  if (f.kind === 'bits') {
    if ('bit' in f) out[f.off] = (out[f.off] & ~(1 << f.bit)) | ((Number(v) ? 1 : 0) << f.bit);
    else out[f.off] = (out[f.off] & ~(f.mask << f.shift)) | ((Number(v) & f.mask) << f.shift);
    return;
  }
  if (f.kind === 'bcd16') { const n = Math.max(0, Math.round(Number(v))); out[f.off] = toBcdByte(n % 100); out[f.off + 1] = toBcdByte(Math.floor(n / 100) % 100); return; }   // LE
  if (f.kind === 'bcd3') { const n = Math.max(0, Math.round(Number(v))); out[f.off] = toBcdByte(n % 100); out[f.off + 1] = (out[f.off + 1] & 0xf0) | (Math.floor(n / 100) & 0x0f); return; }   // 3-digit; preserve high nibble of off+1
  out[f.off] = Math.round((Number(v) - (f.bias ?? 0)) / (f.scale ?? 1)) & 0xff;
}
/** Read every setting from its block (multi-block aware). */
export function parseDM32SettingsPages(pages: Map<number, { addr: number; data: Buffer }>): Record<string, DMVal> {
  const out: Record<string, DMVal> = {}; const zero = Buffer.alloc(0x1000);
  for (const f of DM32_SETTINGS_SCHEMA) out[f.key] = readField(pages.get(fieldBlock(f))?.data ?? zero, f);
  return out;
}
/** Encode edited settings into each field's block page (adds to the shared `working` map). */
export function encodeDM32SettingsPages(pages: Map<number, { addr: number; data: Buffer }>, vals: Record<string, DMVal>, working: Map<number, Buffer>): void {
  for (const f of DM32_SETTINGS_SCHEMA) {
    if (!(f.key in vals)) continue;
    const blk = fieldBlock(f);
    if (blk === 0x02 || (f as any).editable === false) continue;   // 0x02 = calibration block   // never touch the calibration page; read-only fields are not encoded
    if (!pages.has(blk)) continue;
    if (!working.has(blk)) working.set(blk, Buffer.from(pages.get(blk)!.data));
    writeField(working.get(blk)!, f, vals[f.key]);
  }
}
// Legacy single-page helpers (block 0x04 only) — used for the blank default codeplug.
export function parseDM32Settings(page: Buffer): Record<string, DMVal> {
  const out: Record<string, DMVal> = {}; const zero = Buffer.alloc(0x1000);
  for (const f of DM32_SETTINGS_SCHEMA) out[f.key] = readField(fieldBlock(f) === DM32_SETTINGS_BLOCK ? page : zero, f);
  return out;
}
export function encodeDM32Settings(page: Buffer, vals: Record<string, DMVal>): Buffer {
  const out = Buffer.from(page);
  for (const f of DM32_SETTINGS_SCHEMA) { if (!(f.key in vals) || fieldBlock(f) !== DM32_SETTINGS_BLOCK) continue; writeField(out, f, vals[f.key]); }
  return out;
}

// ================= CONTACTS / TALK GROUPS (logical blocks 0x44..0x48, 24-byte records) =================
// Validated: record 0 (name) @ block +0x002. name @+0x00 (16B), id u24 LE @+0x11 ("Arizona - 10 Min" = 3104).
export const DM32_TG_LEN = 24;
export const DM32_TG_FIRST_BLOCK = 0x44;
export const DM32_TG_LAST_BLOCK = 0x48;
export const DM32_TG_FIRST = 0x002;
export const DM32_TG_PER_PAGE = 170;               // (0x1000 - 2) / 24
export interface DM32Contact { index: number; name: string; id: number; callType: number; deleted?: boolean; }  // callType = byte 0x14 − 3; deleted → slot blanked like the OEM
// Call type = byte 0x14 − 3 (3 Private / 4 Group / 5 All = OEM [ContactType] 0/1/2) — proven 2026-12-20 against the running OEM
// CPS 1.45 (its Talk Groups grid + an OEM-saved .data with one contact set to All Call). Byte 0x10 is NOT the call type (always 0).
export function parseDM32Contact(rec: Buffer, index: number): DM32Contact {
  const t = rec[0x14];
  return { index, name: readName(rec, 0, 16), id: rec[0x11] | (rec[0x12] << 8) | (rec[0x13] << 16), callType: t >= 3 && t <= 5 ? t - 3 : 0 };
}
export function encodeDM32Contact(orig: Buffer, c: DM32Contact): Buffer {
  const rec = Buffer.from(orig.subarray(0, DM32_TG_LEN));
  if (c.deleted) { rec.fill(0xff, 0, 16); rec[0x11] = 0; rec[0x12] = 0; rec[0x13] = 0; return rec; }   // OEM Delete: name → FF, ID → 0, slot freed in block 0x0B
  writeName(rec, 0, 16, c.name);
  rec[0x14] = 3 + Math.max(0, Math.min(2, c.callType | 0));   // OEM: 3/4/5 = Private/Group/All
  rec[0x11] = c.id & 0xff; rec[0x12] = (c.id >> 8) & 0xff; rec[0x13] = (c.id >> 16) & 0xff;
  return rec;
}


// ================= TALK-GROUP LOOKUP INDEX (logical block 0x0B) =================
// Decoded 2026-12-20 from OEM CPS 1.45 saves (delete / Delete All + Import) vs his radio: [0..1] u16 N = contacts in use;
// [2..3] u16 = how many of them are Group Call; [0x10..] free-slot bitmap (bit = 1 → slot free, LSB first); [0x100..]
// N entries sorted by NAME (byte order); [0x740..] N entries sorted by DMR ID. Entry = (slot+1) | (call-type byte << 12)
// (call-type byte 3/4/5). Unused entries 0xFFFF. The radio's contact menus / ID→name lookup use these lists, so any
// talk-group write must rebuild them (Massi didn't, before this).
export const DM32_TGIDX_BLOCK = 0x0b;
export const DM32_TG_MAX_SLOTS = 800;   // (0x740 − 0x100) / 2 index entries
export function dm32TgSlotFree(idx: Buffer | undefined, slot: number): boolean {
  if (!idx) return false; const b = idx[0x10 + (slot >> 3)]; return b !== undefined && ((b >> (slot & 7)) & 1) === 1;
}
export function rebuildDM32TgIndex(idx: Buffer, used: { slot: number; name: string; id: number; typeByte: number }[], totalSlots: number): void {
  const nameKey = (s: string) => Buffer.from(s, 'latin1');
  const byName = [...used].sort((a, b) => Buffer.compare(nameKey(a.name), nameKey(b.name)) || a.slot - b.slot);
  const byId = [...used].sort((a, b) => a.id - b.id || a.slot - b.slot);
  const ent = (u: { slot: number; typeByte: number }) => ((u.slot + 1) & 0xfff) | ((u.typeByte & 0x0f) << 12);
  const oldN = idx[0] | (idx[1] << 8);
  idx.writeUInt16LE(used.length, 0);
  idx.writeUInt16LE(used.filter((u) => u.typeByte === 4).length, 2);
  for (let sl = 0; sl < Math.min(totalSlots, DM32_TG_MAX_SLOTS); sl++) {
    const o = 0x10 + (sl >> 3), bit = 1 << (sl & 7);
    idx[o] = used.some((u) => u.slot === sl) ? idx[o] & ~bit & 0xff : idx[o] | bit;
  }
  const span = Math.max(oldN, used.length) + 1;
  for (let k = 0; k < span && k < DM32_TG_MAX_SLOTS; k++) {
    idx.writeUInt16LE(k < byName.length ? ent(byName[k]) : 0xffff, 0x100 + 2 * k);
    idx.writeUInt16LE(k < byId.length ? ent(byId[k]) : 0xffff, 0x740 + 2 * k);
  }
}
