// Protocol self-test — prints the HD2 handshake frame and checks invariants.
// Run:  npm run verify
import { crc16, rdtpCrc } from './crc16.js';
import { buildHandshake, HD2_RADIO_ID, buildFrame } from './rdtp.js';
import { parseAnytoneSettings, encodeAnytoneSettings, parseAnytoneChannel, encodeAnytoneChannel } from '../codeplug/anytone.js';
import {
  parseChannelRecord as parseTrboChannel,
  encodeChannelRecord as encodeTrboChannel,
  channelsFromItems as trboChannelsFromItems,
  applyChannels as trboApplyChannels,
  mhzToUnits as trboMhzToUnits,
  MOTOTRBO_CHANNEL_LEN,
  MOTOTRBO_CHANNEL_TYPE,
  MOTOTRBO_CHANNEL_PTR_TYPE,
  networkFromItems as trboNetworkFromItems,
  applyNetwork as trboApplyNetwork,
  MOTOTRBO_NETSET_TYPE,
  menuFromItems as trboMenuFromItems,
  applyMenu as trboApplyMenu,
  MOTOTRBO_MENU_TYPE,
} from '../codeplug/mototrbo.js';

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

// ── MOTOTRBO (XPR 6550 family) channel codec round-trip ──
// Byte-validated layout (vendor CPLayout CNV_PER_CMP_TYPE, Type=4091): 0x0FFB record, 132 B;
// TX @0x24 / RX @0x28 (4-byte BE, 5 Hz units); bandwidth 0x2D; name 0x3C UTF-16BE.
console.log('\nMOTOTRBO channel codec round-trip:');
{
  // Build a synthetic analog channel: TX=0x24, RX=0x28, bandwidth 25 kHz (100) @0x2D.
  const rec = new Uint8Array(MOTOTRBO_CHANNEL_LEN);
  const u = trboMhzToUnits(462.5625);            // 92512500
  const wBE = (o: number, v: number) => { rec[o] = (v>>>24)&0xff; rec[o+1]=(v>>>16)&0xff; rec[o+2]=(v>>>8)&0xff; rec[o+3]=v&0xff; };
  wBE(0x24, u); wBE(0x28, u);                    // TX @0x24, RX @0x28
  rec[0x2d] = 100;                               // CP_CHNLBWDTH = 25 kHz
  rec[0x10] = 1 << 4;                            // CP_TXPWR bit4 = High
  rec[0x3c] = 0x00; rec[0x3d] = 0x31;            // name "1" (UTF-16 big-endian)

  const ch = parseTrboChannel(rec, 1, 0);
  check('MOTOTRBO units: 462.5625 MHz == 92512500 units', u === 92512500);
  check('MOTOTRBO RX decodes 462.5625 MHz (@0x28)', Math.abs(ch.rxMHz - 462.5625) < 1e-6);
  check('MOTOTRBO TX decodes 462.5625 MHz (@0x24)', Math.abs(ch.txMHz - 462.5625) < 1e-6);
  check('MOTOTRBO bandwidth 100 == 25 kHz', ch.bandwidth === 100);
  check('MOTOTRBO power bit decodes High', ch.power === 1);
  check('MOTOTRBO name decodes "1"', ch.name === '1');
  check('MOTOTRBO channel number is 1-based (no ch 0)', ch.number === 1);

  const back = encodeTrboChannel(ch);
  check('MOTOTRBO unedited record round-trips byte-identical',
    back.length === rec.length && back.every((b, i) => b === rec[i]));

  // admit-criteria bit fix (CPLayout bits 3..2, not 4..3): byte0 = 0x58 → "Channel Free" (2),
  // and editing admit must NOT clobber the Busy LED bit (bit4).
  {
    const r2 = new Uint8Array(MOTOTRBO_CHANNEL_LEN);
    r2[0] = 0x58;                                   // RXONLY0 TOCEN1 AUTOSCAN0 BUSYLED1 ADMIT(3:2)=2 UNMUTE0
    const c2 = parseTrboChannel(r2, 1, 0);
    check('MOTOTRBO admit decodes bits 3..2 (0x58 → Channel Free=2)', c2.admit === 2);
    check('MOTOTRBO admit decode leaves Busy LED bit (bit4) set in raw', (r2[0] & 0x10) === 0x10);
    const e2 = encodeTrboChannel({ ...c2, admit: 0 });
    check('MOTOTRBO admit edit 2→0 touches only byte 0', e2.every((b, i) => i === 0 || b === r2[i]));
    check('MOTOTRBO admit edit does NOT clobber Busy LED bit4', (e2[0] & 0x10) === 0x10);
  }

  // Edit TX to 467.5625 MHz, confirm only the TX dword (0x24..0x27) changes.
  const edited = { ...ch, txMHz: 467.5625 };
  const out = encodeTrboChannel(edited);
  const diffs: number[] = [];
  for (let i = 0; i < out.length; i++) if (out[i] !== rec[i]) diffs.push(i);
  check('MOTOTRBO TX edit touches only bytes 0x24..0x27',
    diffs.length > 0 && diffs.every((i) => i >= 0x24 && i <= 0x27));

  // Off-grid preservation: a 90 Hz residue on TX (like his real ch1) must survive round-trip.
  const rec3 = Uint8Array.from(rec);
  rec3[0x24] = ((u + 18)>>>24)&0xff; rec3[0x25]=((u+18)>>>16)&0xff; rec3[0x26]=((u+18)>>>8)&0xff; rec3[0x27]=(u+18)&0xff;
  const ch3 = parseTrboChannel(rec3, 1, 0);
  const back3 = encodeTrboChannel(ch3);
  check('MOTOTRBO off-grid TX flagged', ch3.txOffGrid === true);
  check('MOTOTRBO off-grid TX preserved byte-identical',
    back3.every((b, i) => b === rec3[i]));

  // Ordering: 0x0FFD pointer table drives display order; apply() is a pass-through no-op when unchanged.
  const mkRec = (id: number, mhz: number) => {
    const r = new Uint8Array(MOTOTRBO_CHANNEL_LEN);
    const uu = trboMhzToUnits(mhz);
    r[0x24] = (uu>>>24)&0xff; r[0x25]=(uu>>>16)&0xff; r[0x26]=(uu>>>8)&0xff; r[0x27]=uu&0xff;
    r[0x28] = r[0x24]; r[0x29]=r[0x25]; r[0x2a]=r[0x26]; r[0x2b]=r[0x27];
    return { part: 0x80, type: MOTOTRBO_CHANNEL_TYPE, id, data: r };
  };
  // Real list-let layout: 6-byte prefix, then ZP_PERSIT Int32 @0 = [refType:2 BE][refId:2 BE].
  const mkPtr = (id: number, refId: number) => {
    const d = new Uint8Array(12);
    d[6] = (MOTOTRBO_CHANNEL_TYPE>>>8)&0xff; d[7] = MOTOTRBO_CHANNEL_TYPE&0xff;
    d[8] = (refId>>>8)&0xff; d[9] = refId&0xff;
    return { part: 0x80, type: MOTOTRBO_CHANNEL_PTR_TYPE, id, data: d };
  };
  // Pointer order (id1→ref5, id2→ref2) REVERSES the record ids, so a pass proves the pointer path
  // drives ordering, not the ascending-id fallback.
  const items = [ mkRec(5, 462.6), mkRec(2, 462.5), mkPtr(1, 5), mkPtr(2, 2) ];
  const chans = trboChannelsFromItems(items);
  check('MOTOTRBO order follows 0x0FFD pointer table (ref5 before ref2)',
    chans.length === 2 && chans[0].itemId === 5 && chans[1].itemId === 2);
  check('MOTOTRBO display numbers are 1..N', chans[0].number === 1 && chans[1].number === 2);
  const applied = trboApplyChannels(items, chans);
  const origRec = items.find((i) => i.type === MOTOTRBO_CHANNEL_TYPE && i.id === 2)!.data;
  const newRec = applied.find((i) => i.type === MOTOTRBO_CHANNEL_TYPE && i.id === 2)!.data;
  check('MOTOTRBO applyChannels no-op is byte-identical',
    newRec.length === origRec.length && newRec.every((b, i) => b === origRec[i]));
}

// ── MOTOTRBO Network (NETSET 0x0072) round-trip ──
{
  // Synthetic 68-byte NETSET: CAI grp 225 @1, Radio IP 192.168.10.1 @8, ARS/TMS ports @32/34/36.
  const d = new Uint8Array(68);
  d[0] = 12; d[1] = 225; d[8] = 192; d[9] = 168; d[10] = 10; d[11] = 1;
  d[32] = 0x0f; d[33] = 0xa7; d[34] = 0x0f; d[35] = 0xa8; d[36] = 0x0f; d[37] = 0xa5;
  const items = [{ part: 0x80, type: MOTOTRBO_NETSET_TYPE, id: 0, data: d }];
  const net = trboNetworkFromItems(items as any);
  check('MOTOTRBO NETSET decodes CAI Group Network 225',
    net.find((f) => f.name === 'NETSET_CAIGRPNETID')?.value === 225);
  check('MOTOTRBO NETSET decodes Radio IP 192.168.10.1',
    net.find((f) => f.name === 'NETSET_RDIPADDR')?.value === '192.168.10.1');
  check('MOTOTRBO NETSET decodes ARS UDP Port 4005 (big-endian)',
    net.find((f) => f.name === 'NETSET_ARSEXTUDPPORT')?.value === 4005);
  // no-op apply is byte-identical
  const noop: Record<string, number | string> = {};
  for (const f of net) noop[f.name] = f.value;
  const out = trboApplyNetwork(items as any, noop).find((x) => x.type === MOTOTRBO_NETSET_TYPE)!.data;
  check('MOTOTRBO NETSET no-op apply is byte-identical',
    out.length === d.length && out.every((b, i) => b === d[i]));
  // edit ARS IP + a port; only those bytes change (bytes that happen to equal stay equal)
  const out2 = trboApplyNetwork(items as any, { NETSET_ARSSVRIPADDR: '10.1.2.3', NETSET_TMEXTUDPPORT: 5000 })
    .find((x) => x.type === MOTOTRBO_NETSET_TYPE)!.data;
  check('MOTOTRBO NETSET edits only the ARS-IP + TMS-port bytes',
    out2[28] === 10 && out2[29] === 1 && out2[30] === 2 && out2[31] === 3 &&
    out2[32] === 0x13 && out2[33] === 0x88 && out2[1] === 225 && out2[8] === 192);
}

// ── MOTOTRBO Menu (RAD_MENU 0x005E) round-trip ──
{
  // Synthetic 16-byte RAD_MENU: Hang Time 10 @0, Scan menu item on @6 bit0.
  const d = new Uint8Array(16);
  d[0] = 10; d[6] = 0x01;
  const items = [{ part: 0x80, type: MOTOTRBO_MENU_TYPE, id: 0, data: d }];
  const menu = trboMenuFromItems(items as any);
  check('MOTOTRBO Menu decodes Hang Time 10',
    menu.find((f) => f.name === 'MENU_HANGTM')?.value === 10);
  check('MOTOTRBO Menu decodes Scan item on (bit)',
    menu.find((f) => f.name === 'MENU_SCANONOFFSUB')?.value === 1);
  const noop: Record<string, number | string> = {};
  for (const f of menu) noop[f.name] = f.value;
  const out = trboApplyMenu(items as any, noop).find((x) => x.type === MOTOTRBO_MENU_TYPE)!.data;
  check('MOTOTRBO Menu no-op apply is byte-identical', out.every((b, i) => b === d[i]));
  const out2 = trboApplyMenu(items as any, { MENU_SCANONOFFSUB: 0 }).find((x) => x.type === MOTOTRBO_MENU_TYPE)!.data;
  check('MOTOTRBO Menu toggle touches only its byte', out2.every((b, i) => i === 6 || b === d[i]) && out2[6] === 0);
}

console.log(fails === 0 ? '\nALL PASS' : `\n${fails} FAILED`);
process.exit(fails === 0 ? 0 : 1);
