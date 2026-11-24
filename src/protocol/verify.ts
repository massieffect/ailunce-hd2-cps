// Protocol self-test — prints the HD2 handshake frame and checks invariants.
// Run:  npm run verify
import { crc16, rdtpCrc } from './crc16.js';
import { buildHandshake, HD2_RADIO_ID, buildFrame } from './rdtp.js';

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

console.log(fails === 0 ? '\nALL PASS' : `\n${fails} FAILED`);
process.exit(fails === 0 ? 0 : 1);
