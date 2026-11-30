// Protocol self-test — prints the HD2 handshake frame and checks invariants.
// Run:  npm run verify
import { crc16, rdtpCrc } from './crc16.js';
import { buildHandshake, HD2_RADIO_ID, buildFrame } from './rdtp.js';
import { parseAnytoneSettings, encodeAnytoneSettings, parseAnytoneChannel, encodeAnytoneChannel } from '../codeplug/anytone.js';

const hex = (b: Uint8Array) =>
  [...b].map((x) => x.toString(16).padStart(2, '0')).join(' ');

let fails = 0;
function check(name: string, cond: boolean) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`);
  if (!cond) fails++;
}

// Known CRC-16/ARC vector: CRC of ASCII "123456789" = 0xBB3D.
const t = new TextEncoder().encode('123456789');
check('CRC-16/ARC("123456789") == 0xBB3D', crc16(t) === 0xbb3d);

const hs = buildHandshake(HD2_RADIO_ID);
console.log('\nHD2 handshake frame (' + hs.length + ' bytes):');
console.log(hex(hs));

// Structure checks
check('starts with "RDTP"', hex(hs.subarray(0, 4)) === '52 44 54 50');
check('fixed header 01 00..', hex(hs.subarray(4, 12)) === '01 00 00 00 00 00 00 00');
// body = 6 + 32 + 0 = 38 bytes = 0x26 ; little-endian length field
check('length field = 26 00 (LE 38)', hex(hs.subarray(12, 14)) === '26 00');
check('body command 00 00 00 00 01 00', hex(hs.subarray(14, 20)) === '00 00 00 00 01 00');
check('radio id "HD2  "', hex(hs.subarray(20, 25)) === '48 44 32 20 20');
check('trailer FF', hs[hs.length - 1] === 0xff);

// CRC is over everything before the 2 CRC bytes + trailer
const prefix = hs.subarray(0, hs.length - 3);
const [c0, c1] = rdtpCrc(prefix);
check('frame CRC matches', hs[hs.length - 3] === c0 && hs[hs.length - 2] === c1);

// ── Anytone codec round-trip invariants (regression guards for the 2026-11-30 corruption fixes) ──
console.log('\nAnytone codec round-trip:');
{
  // Settings: a region that exercises the bool-preserve, freqle and melody paths must re-encode byte-identical.
  const reg = Buffer.alloc(0x640, 0x00);
  reg[0xe5] = 2;                                  // repCheckNotify = 2 (non-1 "on" code; bool must NOT squash to 1)
  reg.writeUInt32LE(14450000, 0xc4);             // auto-rep VHF min = 144.5 MHz (freqle)
  reg.writeUInt16LE(910, 0x72); reg.writeUInt16LE(6, 0x7c);   // call-tone step 1 (melody: freq@0x72, dur@0x7c)
  const sv = parseAnytoneSettings(reg);
  const sOut = encodeAnytoneSettings(reg, sv);
  check('settings parse→encode byte-identical', sOut.equals(reg));
  check('bool keeps non-1 "on" code (repCheckNotify 2 stays 2)', sOut[0xe5] === 2);
  check('freqle round-trips 144.5 MHz', sv.autoRepMinVHF === 144.5);
  check('melody parses "910:6"', String(sv.callToneMelody).startsWith('910:6'));

  // Channel: custom CTCSS (byte index 51 + freq @0x10) and twoToneDecode @0x12 must survive round-trip.
  const rec = Buffer.alloc(64, 0x00); Buffer.from('VERIFY').copy(rec, 35);
  const f = Buffer.from([0x00, 0x46, 0x10, 0x01]); f.copy(rec, 0); f.copy(rec, 4);  // valid simplex rx==tx
  rec[9] = 0x05; rec[11] = 51; rec[10] = 51; rec.writeUInt16LE(1234, 0x10);          // rx+tx custom CTCSS 123.4 Hz
  rec[0x12] = 7;                                                                      // 2-Tone decode index
  const cv = parseAnytoneChannel(rec, 1, 0);
  const cOut = encodeAnytoneChannel(rec, cv);
  check('channel custom-CTCSS + twoToneDecode byte-identical', cOut.equals(rec));
  check('custom CTCSS flagged + freq decoded', (cv.rxTone as any).custom === true && (cv.rxTone as any).hz === 123.4);
  check('twoToneDecode parsed', cv.twoToneDecode === 7);

  // A standard-tone channel must be unaffected by the custom-CTCSS branch.
  const rec2 = Buffer.alloc(64, 0x00); Buffer.from('STD').copy(rec2, 35);
  f.copy(rec2, 0); f.copy(rec2, 4); rec2[9] = 0x01; rec2[11] = 11;                    // standard rx CTCSS index 11
  check('standard-CTCSS channel byte-identical', encodeAnytoneChannel(rec2, parseAnytoneChannel(rec2, 2, 1)).equals(rec2));
}

console.log(fails === 0 ? '\nALL PASS' : `\n${fails} FAILED`);
process.exit(fails === 0 ? 0 : 1);
