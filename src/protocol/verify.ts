// Protocol self-test — prints the HD2 handshake frame and checks invariants.
// Run:  npm run verify
import { parseCtbCodeplug } from '../codeplug/ctb.js';
import { buildClone as cloneBuild, encodeRadioIdBcd as cloneEncId, encodeRadioName as cloneEncName, diffItems as cloneDiff } from '../codeplug/mototrbo_clone.js';
import { planKeyWrites as pkPlan, keyHidden as pkHidden, fillKeySlots as pkFill } from '../codeplug/mototrbo_privacy.js';
import {
  computeDynamicSizeBytes as trboDynSizeBytes,
  fingerprint as trboFingerprint,
  detectVariant as trboDetectVariant,
  applyDynamicSize as trboApplyDynamicSize,
  type Fingerprint as TrboFingerprint,
} from '../codeplug/mototrbo_integrity.js';
import { crc16, rdtpCrc } from './crc16.js';
import { buildHandshake, HD2_RADIO_ID, buildFrame, buildHandshakePwd, handshakePwdRejected } from './rdtp.js';
import { AnytoneSession } from '../main/anytone.js';
import { encodeRT97 as rt97Enc, RT97_OEM_LEN, parseRT97Band, parseRT97 as rt97Parse, parseRT97Settings as rt97ParseSet } from '../codeplug/rt97.js';
import { rt97ImageToOemFile, rt97OemFileToImage } from '../codeplug/rt97_file.js';
import { encodeBFF8HP as bfEnc, parseBFF8HP as bfParse } from '../codeplug/bff8hp.js';
import { RT97_WRITE_RANGES } from '../main/rt97.js';
import { bfMemFromChannel, bfChannelFromMem, bfCsvExport, bfCsvImport } from '../codeplug/bff8hp_chirp.js';
import { encodeUserDb, UDB_GD } from '../codeplug/anytone_userdb.js';
import { buildAnytoneOemSchema } from '../codeplug/anytone_oem.js';
import { exportAnytoneLists, exportAnytoneChannels, exportAnytoneOptionalSetting, importAnytoneOptionalSetting } from '../codeplug/anytone_csv.js';
import { importAnytoneCsv, parseOemCsv } from '../codeplug/anytone_csv_import.js';
import { channelAddr, parseAnytoneSettings, encodeAnytoneSettings, parseAnytoneChannel, encodeAnytoneChannel, contactMapKey, OEM_NEW_CHANNEL, encodeAnytoneHotKeys, parseAnytoneHotKeys, parseAnytoneDtmfSettings, encodeAnytoneDtmfSettings, parseStatusMsgs, encodeStatusMsgRegion, encodeStatusMsgBitmap, parseAnytoneQuickCalls, encodeAnytoneQuickCalls, encodeSmsSlots, parseAnytoneAprs, encodeAnytoneAprs, parseAnytoneFiveToneSettings, encodeAnytoneFiveToneSettings, parseAnytoneFiveToneFns, encodeAnytoneFiveToneFns, encodeAnytoneFiveTone, fiveToneNewRecord, parseAnytoneTwoToneSettings, encodeAnytoneTwoTone, encodeAnytoneTwoToneDec, encodeAnytoneDtmf } from '../codeplug/anytone.js';
import {
  parseChannelRecord as parseTrboChannel,
  encodeChannelRecord as encodeTrboChannel,
  channelsFromItems as trboChannelsFromItems,
  applyChannels as trboApplyChannels,
  rebuildChannelList as trboRebuildChannelList,
  rebuildZoneAssignments as trboRebuildZoneAssignments,
  contactsFromItems as trboContactsFromItems,
  rebuildContactList as trboRebuildContactList,
  encodeContactLet as trboEncodeContactLet,
  scanListsFromItems as trboScanListsFromItems,
  rxGroupsFromItems as trboRxGroupsFromItems,
  capRxGroupsFromItems as trboCapRxGroupsFromItems,
  rebuildListMembers as trboRebuildListMembers,
  applyListEdits as trboApplyListEdits,
  applyListName as trboApplyListName,
  applyScanHeaderRefs as trboApplyScanHeaderRefs,
  MOTOTRBO_SCAN_HDR_TYPE, MOTOTRBO_SCAN_LET_TYPE, MOTOTRBO_SCAN_LET_LEN,
  MOTOTRBO_RXGROUP_HDR_TYPE, MOTOTRBO_RXGROUP_LET_TYPE, MOTOTRBO_RXGROUP_LET_LEN,
  MOTOTRBO_CAP_RXGROUP_HDR_TYPE, MOTOTRBO_CAP_RXGROUP_LET_TYPE, MOTOTRBO_CAP_RXGROUP_LET_LEN,
  roamListsFromItems as trboRoamFromItems,
  capVoiceListsFromItems as trboCapVoiceFromItems,
  capSitesListsFromItems as trboCapSitesFromItems,
  applyRoamHeader as trboApplyRoamHeader,
  applySiteListHeader as trboApplySiteListHeader,
  rebuildSiteList as trboRebuildSiteList,
  MOTOTRBO_ROAM_HDR_TYPE, MOTOTRBO_ROAM_LET_TYPE, MOTOTRBO_ROAM_LET_LEN,
  MOTOTRBO_VOICE_HDR_TYPE, MOTOTRBO_VOICE_LET_TYPE, MOTOTRBO_VOICE_LET_LEN,
  MOTOTRBO_SITES_HDR_TYPE, MOTOTRBO_SITES_LET_TYPE,
  MOTOTRBO_DIGITAL_CONTACT_TYPE,
  MOTOTRBO_ANALOG_CONTACT_TYPE,
  MOTOTRBO_QCII_CONTACT_TYPE,
  MOTOTRBO_CAPPLUS_CONTACT_TYPE,
  MOTOTRBO_PHONE_CONTACT_TYPE,
  MOTOTRBO_PHONE_UCL_HDR,
  MOTOTRBO_DIGITAL_UCL_HDR,
  MOTOTRBO_ANALOG_UCL_HDR,
  MOTOTRBO_QCII_UCL_HDR,
  MOTOTRBO_CAPPLUS_UCL_HDR,
  telemetryFromItems as trboTelemetryFromItems,
  applyTelemetry as trboApplyTelemetry,
  MOTOTRBO_TELEMETRY_TYPE,
  applyZoneEdits as trboApplyZoneEdits,
  newZoneHeader as trboNewZoneHeader,
  zoneName as trboZoneName,
  zonesFromItems as trboZonesFromItems,
  blankChannelRecord as trboBlankChannelRecord,
  mhzToUnits as trboMhzToUnits,
  privacyKeysFromItems as trboPrivacyKeysFromItems,
  applyPrivacyKeys as trboApplyPrivacyKeys,
  quickTextFromItems as trboQuickTextFromItems,
  applyQuickText as trboApplyQuickText,
  oneTouchFromItems as trboOneTouchFromItems,
  applyZoneOrder as trboZoneOrder,
  addSystem as sysAdd, deleteSystem as sysDel, applyDigEmer as trboApplyDigEmerT,
  applyBasicPrivacyIndex as trboApplyBasicPrivacy,
  applyOneTouch as trboApplyOneTouch,
  programKeysFromItems as trboProgramKeysFromItems,
  applyProgramKeys as trboApplyProgramKeys,
  MOTOTRBO_ONETOUCH_TYPE,
  MOTOTRBO_PGK_TYPE,
  MOTOTRBO_ENHPRI_TYPE,
  MOTOTRBO_ENHPRI_LEN,
  MOTOTRBO_CHANNEL_LEN,
  MOTOTRBO_CHANNEL_TYPE,
  MOTOTRBO_CHANNEL_PTR_TYPE,
  MOTOTRBO_ZONE_HDR_TYPE,
  networkFromItems as trboNetworkFromItems,
  applyNetwork as trboApplyNetwork,
  MOTOTRBO_NETSET_TYPE,
  menuFromItems as trboMenuFromItems,
  applyMenu as trboApplyMenu,
  MOTOTRBO_MENU_TYPE,
  radioSettingsFromItems as trboSettingsFromItems,
  radioConfigFromItems as trboRadioConfigFromItems,
  applyRadioSettings as trboApplySettings,
  accessoriesFromItems as trboAccessoriesFromItems,
  applyAccessories as trboApplyAccessories,
  controlButtonsFromItems as trboControlsFromItems,
  applyControlButtons as trboApplyControls,
  MOTOTRBO_CBP_TYPE,
  scanSettingsFromItems as trboScanFromItems,
  applyScanSettings as trboApplyScan,
  MOTOTRBO_SCAN_TYPE,
  digSigFromItems as trboDigSigFromItems,
  applyDigSig as trboApplyDigSig,
  MOTOTRBO_DIGSIG_TYPE,
  digEmerFromItems as trboDigEmerFromItems,
  applyDigEmer as trboApplyDigEmer,
  MOTOTRBO_DIGEMER_TYPE,
  capPlusSystemFromItems as trboCapPlusFromItems,
  applyCapPlusSystem as trboApplyCapPlus,
  MOTOTRBO_CAPPLUS_ESS_TYPE,
  CAPPLUS_ESS_CONTACT_FIELD,
  qciiSystemFromItems as trboQciiFromItems,
  applyQciiSystem as trboApplyQcii,
  MOTOTRBO_QCII_SYS_TYPE,
  mdcSystemFromItems as trboMdcSysFromItems,
  applyMdcSystem as trboApplyMdcSys,
  MOTOTRBO_MDC_SYS_TYPE,
  phoneSystemFromItems as trboPhoneFromItems,
  applyPhoneSystem as trboApplyPhone,
  MOTOTRBO_PHONE_TYPE,
  MOTOTRBO_RADIO_CFG_TYPE,
} from '../codeplug/mototrbo.js';
import { buildDeviceFeatures, CFS_FEATURE_ORDER, CFS_LABELS } from '../codeplug/mototrbo_tables.js';
import { decodeTw, encodeTw } from '../codeplug/twcodec.js';
import { encodeV1AddrBook, parseV1AddrBook, v1AddrBookWriteAreas } from '../codeplug/hd2v1_addrbook.js';
import { mergeV1Channels } from '../main/hd2v1_apply.js';
import { c7000Checksum, buildCmd as c7000BuildCmd, buildFreqsetWrite } from './c7000frame.js';
import { parseDtmf as v3ParseDtmf, writeDtmfData as v3WriteDtmf, parseDtmfSetting as v3ParseDtmfSet, parseFm as v3ParseFm, writeFmData as v3WriteFm, parseEncryption as v3ParseEnc, applyEncryption as v3ApplyEnc, encSlotOff as v3EncSlotOff, parseSettings as v3ParseSet, applySettings as v3ApplySet, parseChannels as v3ParseCh, writeChannelData as v3WriteCh, parseVfoChannels as v3ParseVfo, writeVfoChannels as v3WriteVfo, VFOCH_OFF as V3_VFOCH_OFF, OFF as V3_OFF } from '../codeplug/hd2.js';
import { encodeV1ScanBitmap, encodeV1QuickText, QT_HDR as V1_QT_HDR, QT_MAX as V1_QT_MAX, QT_STRIDE as V1_QT_STRIDE, DTMF_LEN, parseV1Slot, encodeV1Slot, parseV1RxGroupLists, encodeV1RxGroupLists, parseV1Settings, encodeV1Settings, SETTINGS_BASE, parseV1Freqset, encodeV1Freqset, V1_IARU, v1IaruRegion, parseV1Vfos, encodeV1Vfos, VFO_A_ADDR, parseV1Dtmf, encodeV1Dtmf, parseV1Fm, encodeV1Fm, parseV1Zones, encodeV1Zones, encodeV1ChannelBitmap } from '../codeplug/hd2v1_radio.js';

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
  // ---- Anytone structural/encoder anchors (D878 running-OEM audit 2026-12-21) ----
  check('Anytone contact-map key: 3221581 private = BCD<<1 (0x06442B02)', contactMapKey(3221581, 0) === 0x06442b02);
  check('Anytone contact-map key: TG 2 group = 0x05 (OEM capture)', contactMapKey(2, 1) === 0x05);
  { // Hot Key Set — OEM display + OEM write capture 2026-12-21
    const hk = Buffer.alloc(0x360, 0x00); for (let i = 0; i < 18; i++) hk.set(Buffer.from('010100ffffffffffff', 'hex'), i * 0x30);
    hk.set(Buffer.from('ffffffffffffffffff', 'hex'), 12 * 0x30);
    const k = parseAnytoneHotKeys(hk); k[12] = { ...k[12], callType: 1, callObject: 13, digiCallType: 0 };
    const e = encodeAnytoneHotKeys(k, hk);
    check('Anytone hot key: Call/Digital/contact 13 writes only those fields (= OEM capture ffff01000d000000ff)', e.subarray(12 * 0x30, 12 * 0x30 + 9).toString('hex') === 'ffff01000d000000ff' && e.subarray(0, 12 * 0x30).equals(hk.subarray(0, 12 * 0x30)));
    const reg = Buffer.alloc(0x400, 0); reg.write('AAA', 0); reg.write('CCC', 0x40); const bm = Buffer.alloc(16, 0); bm[0] = 0x05;
    const m = parseStatusMsgs(reg, bm);
    check('Anytone State Information = 32 fixed slots (slot 2 stays slot 2; OEM probe)', m.length === 32 && m[0] === 'AAA' && m[1] === '' && m[2] === 'CCC' && encodeStatusMsgRegion(m).equals(reg) && encodeStatusMsgBitmap(m).equals(bm));
    const q = Buffer.from('0100020103020000ffffffffffffffff', 'hex');
    check('Anytone Analog Quick Call: [op type][call id] ×4, no-op byte-identical', parseAnytoneQuickCalls(q)[2].opType === 3 && encodeAnytoneQuickCalls(q, parseAnytoneQuickCalls(q)).equals(q));
  }
  { // Prefabricated SMS = 100 fixed slots + next-pointer chain (OEM write capture: delete row 2 of 7)
    const bm = Buffer.alloc(0x90, 0xff); bm.fill(0, 0, 7); bm.fill(0, 0x64);
    const idx = Buffer.alloc(1600, 0xff); for (let k = 0; k < 7; k++) idx.set([0, 0, k < 6 ? k + 1 : 0xff, k, ...Array(12).fill(0)], k * 16);
    const t = ['a', '', 'c', 'd', 'e', 'f', 'g', ...Array(93).fill('')]; const e = encodeSmsSlots(bm, idx, t);
    const bmOk = e.bytemap[1] === 0xff && e.bytemap.subarray(0x64).every((b) => b === 0) && e.bytemap.filter((b, i) => i !== 1 && b !== bm[i]).length === 0;
    check('Anytone SMS delete row 2 = bytemap[1]→FF + entry0.next 1→2 only (= OEM)', bmOk && e.index[2] === 2 && e.index.filter((b, i) => i !== 2 && b !== idx[i]).length === 0);
  }
  { // APRS — OEM display + OEM UI-edit capture (Fix6 = 12.5 N / 98.25 E → +D1=0C +D8=1E +ED=62 +F4=0F only)
    const reg = Buffer.alloc(0x240, 0); reg.write('WIDE1-1,WIDE2-1', 0x24); reg[0x0e] = 33; reg[0x0f] = 30; reg[0x12] = 111; reg[0x13] = 50; reg[0x14] = 1; reg[0x15] = 1;
    reg.writeUInt16LE(0xfa2, 0x40); reg.set([0, 0, 0x31, 0x04], 0x50); reg.set([0x14, 0x43, 0x90, 0x00], 0xac); reg.write('APRSCN', 0x200);
    const a = parseAnytoneAprs(reg);
    check('Anytone APRS decode: Fix1 33°30.00 / 111°50.01 W, TG 3104 BCD, 144.39 MHz, text @+0x200', a.fixes[0].lonHund === 1 && a.fixes[0].west === 1 && a.reports[0].tg === 3104 && a.freqs[0] === 144.39 && a.text === 'APRSCN' && a.reports[0].channel === 0xfa2);
    check('Anytone APRS no-op byte-identical', encodeAnytoneAprs(reg, a).equals(reg));
    a.fixes[5] = { ...a.fixes[5], latDeg: 12, latMin: 30, lonDeg: 98, lonMin: 15 }; const e = encodeAnytoneAprs(reg, a);
    const ch: number[] = []; for (let i = 0; i < reg.length; i++) if (e[i] !== reg[i]) ch.push(i);
    check('Anytone APRS Fix6 edit = OEM capture bytes (+D1 +D8 +ED +F4)', ch.join(',') === [0xd1, 0xd8, 0xed, 0xf4].join(',') && e[0xd1] === 12 && e[0xd8] === 30 && e[0xed] === 98 && e[0xf4] === 15);
  }
  { // 2Tone / 5Tone — OEM probes + OEM write capture 2026-12-21
    const t2 = Buffer.alloc(0x10, 0); t2.set([3, 7, 12, 4, 25, 1], 9);
    const d2 = parseAnytoneTwoToneSettings(t2);
    check('Anytone 2Tone: auto reset = plain s (25), gap ×100 ms, durations ×100 ms', d2.autoResetSec === 25 && d2.gapMs === 400 && d2.secondToneMs === 700 && d2.sidetone);
    const r5 = Buffer.alloc(0x80, 0); r5[0x2e] = 7; r5[0x2f] = 9; r5[0x31] = 0x0d; r5[0x37] = 5; const d5 = parseAnytoneFiveToneSettings(r5);
    check('Anytone 5Tone: auto reset 7 s, First Tone Lenght 90 ms, Disp AnyID 0x0D = off, Dec Units mask 5', d5.autoResetSec === 7 && d5.firstToneMs === 90 && !d5.dispAnyId && d5.decUnits === 5);
    check('Anytone 5Tone settings no-op byte-identical', encodeAnytoneFiveToneSettings(r5, d5).equals(r5));
    const fr = Buffer.alloc(0x200, 0); const fns = parseAnytoneFiveToneFns(fr); fns[0] = { function: 3, response: 1, id: '1234', name: 'ZZTOP' };
    check('Anytone 5Tone function: name @+0x10 (OEM probe; qdmr 0x0F is off by one)', encodeAnytoneFiveToneFns(fr, fns).subarray(0, 0x20).toString('hex') === '030104123400000000000000000000005a5a544f500000000000000000000000');
    const e = encodeAnytoneFiveTone(fiveToneNewRecord(), { index: 1, standard: 0, id: '6789', toneMs: 70, name: '' });
    check('Anytone 5Tone new row = OEM capture (tone 70 ms, name 7 spaces)', e.toString('hex') === '0000044667890000000000000000000000000000000000002020202020202000');
  }
  { // 2Tone encode/decode rows = OEM write capture (new row from zeros)
    const e = encodeAnytoneTwoTone(Buffer.alloc(16, 0), { index: 0, toneA: 1000, toneB: 1500.5, name: 'ENC1' });
    const d = encodeAnytoneTwoToneDec(Buffer.alloc(32, 0), { index: 0, toneA: 600.5, toneB: 900, response: 1, name: 'DEC1' });
    check('Anytone 2Tone encode/decode new rows = OEM capture bytes', e.toString('hex') === '10279d3a00000000454e433100000000' && d.toString('hex') === '7517282301444543310000000000000000000000000000000000000000000000');
  }
  check('Anytone Analog Address Book record = OEM capture (nibbles @0, count @7, name @8)', encodeAnytoneDtmf(Buffer.alloc(0x18, 0), { index: 0, number: '12345', name: 'AB1' } as any).toString('hex') === '123450000000000541423100000000000000000000000000');
  { // Channel DMR MODE / Slot Suit / APRS / encryption type — OEM CSV-import write capture 2026-12-21
    const base = Buffer.alloc(64, 0); base[0x34] = 0x02;   // DMO/simplex (Through Mode on)
    const c0 = parseAnytoneChannel(base, 1, 0);
    const enc = (p: any) => encodeAnytoneChannel(base, { ...c0, ...p });
    check('Anytone channel DMR MODE: Repeater clears 0x34 b1; DCDM sets 0x21 b2; TS split sets 0x21 b3 (= OEM)', c0.dmrMode === 0 && enc({ dmrMode: 1 })[0x34] === 0 && enc({ dmrMode: 2 })[0x21] === 0x04 && enc({ dmrMode: 2 })[0x34] === 0x02 && enc({ dmrMode: 3 })[0x21] === 0x08);
    const e = enc({ slotSuit: true, encEnhanced: true, aprsReportType: 2, anaAprsPtt: 2, digAprsPtt: 1, digAprsReportCh: 4, anaAprsMute: true });
    check('Anytone channel Slot Suit 0x21 b4, Enhanced 0x21 b6, APRS 0x35–0x38, Ana Aprs Mute 0x3b b3 (= OEM)', e[0x21] === 0x50 && e[0x35] === 2 && e[0x36] === 2 && e[0x37] === 1 && e[0x38] === 4 && e[0x3b] === 0x08);
    check('Anytone channel no-op byte-identical incl. new fields', enc({}).equals(base));
  }
  { // Digital Contact List — OEM CSV-import + write capture (3 entries) reproduced block-for-block
    const db = encodeUserDb([
      { id: 1234567, callsign: 'AB1CDE', name: 'Alice Test', city: 'Phoenix', state: 'Arizona', country: 'United States', remarks: 'rem1', callType: 0, alert: 0 },
      { id: 3104, callsign: '', name: 'Statewide TG', city: '', state: '', country: '', remarks: '', callType: 1, alert: 1 },
      { id: 9876543, callsign: 'ZZ9ZZZ', name: 'Bob', city: 'Mesa', state: 'AZ', country: 'USA', remarks: '', callType: 0, alert: 2 }]);
    const h = (a: number) => db.get(a)?.toString('hex');
    check('Anytone Digital Contact List = OEM bytes (index, limits, entries)', db.size === 15 && h(0x04000000) === '096200003b000000ce8a460200000000' && h(0x04000010) === '86ca0e1353000000ffffffffffffffff'
      && h(0x04840000) === '03000000710050050000000000000000' && h(0x05500000) === '000123456700416c6963652054657374' && h(0x05500050) === '000000000987654302426f62004d6573');
  }
  { // VFO A record (channel slot 4000 @0x00FC0800): OEM CSV-import edit RX/TX 440→446 MHz, OEM write capture = these bytes
    const vfoA = Buffer.from('44000000440000000900000000000000cf09000001000000000000ffff0000000100004368616e6e656c2056464f204100000000020000000000000000000000', 'hex');
    const c = parseAnytoneChannel(vfoA, 4001, 4000);
    check('Anytone VFO A (slot 4000) edit = OEM bytes; no-op identical', encodeAnytoneChannel(vfoA, { ...c, rxMHz: 446, txMHz: 446 }).toString('hex') === '44600000446000000900000000000000cf09000001000000000000ffff0000000100004368616e6e656c2056464f204100000000020000000000000000000000'
      && encodeAnytoneChannel(vfoA, c).equals(vfoA) && channelAddr(4000) === 0xfc0800 && channelAddr(4001) === 0xfc0840);
  }
  { // OEM Tool ▸ Export CSV formats (byte-compared with OEM 3.06 Export All of real + populated codeplugs, 2026-12-21)
    const cp = { channels: [{ index: 0, name: 'C1', rxMHz: 151.82, txMHz: 151.82 }, { index: 1, name: 'C2', rxMHz: 446, txMHz: 441 }],
      zones: [{ index: 0, name: 'Z', members: [0, 1], aPos: 1, bPos: 0, hidden: false }], contacts: [{ index: 0, id: 3104, name: 'TG', type: 1, alert: 0 }],
      dtmf: [{ index: 0, number: '12*#', name: 'AB' }], offsetFreqs: [0.6, 5], statusMsgs: ['', 'S2'], twoTone: [{ index: 2, toneA: 300, toneB: 0, name: 'T' }],
      scanLists: [{ index: 0, name: 'S', members: [0], priCh1: 0, priCh2: 2, priSelect: 3, revert: 6, lookBackA: 20, lookBackB: 30, dropout: 31, dwell: 7 }], roamZone: [] };
    const x = exportAnytoneLists(cp);
    check('Anytone CSV export = OEM formats (quoting, CRLF, Zone A/B + "Zone Hide " header, * → E, KHz/MHz, slot numbers, scan labels)',
      x['Zone.CSV'].endsWith('"1","Z","C1|C2","151.82000|446.00000","151.82000|441.00000","C2","446.00000","441.00000","C1","151.82000","151.82000","0"\r\n') && x['Zone.CSV'].includes('"Zone Hide "\r\n')
      && x['TalkGroups.CSV'].endsWith('"1","3104","TG","Group Call","None"\r\n') && x['AnalogAddressBook.CSV'].endsWith('"1","12EF","AB"\r\n')
      && x['AutoRepeaterOffsetFrequencys.CSV'].endsWith('"1","600.00 KHz"\r\n"2","5.00000 MHz"\r\n') && x['HotKey_State.CSV'].endsWith('"2","S2"\r\n')
      && x['2ToneEncode.CSV'].endsWith('"3","300.0","0.0","T"\r\n') && x['RoamingZone.CSV'] === '"No.","Name","Roaming Channel Member",\r\n'
      && x['ScanList.CSV'].endsWith('"1","S","C1","151.82000","151.82000","Off","Priority Channel Select1 + Priority Channel Select2","Current Channel","","","C2","446.00000","441.00000","Priority Channel Select1 + TalkBack","2.0","3.0","3.1","0.7"\r\n'));
  }
  { // OEM Tool ▸ Import = inverse of Export: export → import → export is byte-identical (names resolved like the OEM CSV)
    const ch = (i: number, name: string, extra: any = {}) => ({ index: i, name, rxMHz: 146.52 + i / 100, txMHz: 146.52 + i / 100, mode: 1, power: 2, wide: false, rxTone: { type: 'off' }, txTone: { type: 'off' },
      contactIndex: 0, radioId: 0, admit: 1, squelchMode: 0, optSignal: 0, dtmfID: 0, twoToneID: 0, fiveToneID: 0, pttID: 0, colorCode: 3, slot2: true, scanListIndex: 0, rxGroupIndex: 0xff,
      rxOnly: false, reverse: false, slotSuit: false, encEnhanced: false, aesKeyIndex: 0, callConfirm: false, talkaround: false, workAlone: false, twoToneDecode: 0, ranging: false, rxAPRS: false,
      anaAprsPtt: 0, digAprsPtt: 0, aprsReportType: 0, digAprsReportCh: 0, freqCorrection: 0, smsConfirm: false, excludeRoaming: false, dmrMode: 1, dataAckDisable: false, r5toneBot: 0, r5toneEot: 0,
      autoScan: false, anaAprsMute: false, talkerAlias: false, arc4KeyIndex: 0, extendEncType: 0, txColorCode: 3, ...extra });
    const cp: any = { channels: [ch(0, ' Lead'), ch(7, 'Dup', { mode: 0, rxTone: { type: 'dcsI', code: 23 }, admit: 2, pttID: 3 }), ch(9, 'Dup', { rxMHz: 446.1, txMHz: 441.1 })],
      contacts: [{ index: 0, id: 3104, name: 'TG', type: 1, alert: 1 }], radioIds: [{ index: 0, id: 1234567, name: 'Me' }],
      zones: [{ index: 0, name: 'Z', members: [9, 0, 7], aPos: 2, bPos: 0, hidden: true }],
      scanLists: [{ index: 0, name: 'S', members: [7, 9], priCh1: 10, priCh2: 0, priSelect: 1, revert: 4, lookBackA: 20, lookBackB: 30, dropout: 31, dwell: 7 }] };
    const ex = (c: any): Record<string, string> => ({ ...exportAnytoneLists(c), 'Channel.CSV': exportAnytoneChannels(c) });
    const a = ex(cp); const { sections } = importAnytoneCsv(cp, a); const b = ex({ ...cp, ...sections });
    check('Anytone CSV import: export→import→export byte-identical (leading space, duplicate names by freq, DCS I, zone A/B + hide, scan priority)',
      Object.keys(a).every((f) => a[f] === b[f]) && sections.channels.length === 3 && sections.zones[0].members.join() === '9,0,7' && parseOemCsv('"a","b,c"\r\n"1",""\r\n')[0][1] === 'b,c');
  }
  { // OptionalSetting.CSV (OEM dialog-loaded export): 177 columns; export → import restores the General / ext bytes
    const g = Buffer.alloc(0x640, 0); const e = Buffer.alloc(0x80, 0); g[0x04] = 4; g[0x19] = 5; g[0x6f] = 2; g[0xbe] = 0x0b; g[0xbb] = 3; g.writeUInt32LE(43312500, 0x58); Buffer.from('HELLO', 'latin1').copy(g, 0x600); e[0x36] = 25; e[0x44] = 1;
    const csv = exportAnytoneOptionalSetting(g, e); const row = parseOemCsv(csv)[1]; const back = importAnytoneOptionalSetting(row, Buffer.alloc(0x640, 0), Buffer.alloc(0x80, 0));
    check('Anytone OptionalSetting.CSV: 177 cols, TOT raw, hold ≥1/+1 zones, Ext_Opt1 packed locks, VB-Single freq, export→import restores bytes',
      row.length === 177 && row[4] === '4' && row[20] === '5' && row[79] === '3' && row[100] === '56' && row[102] === '48' && row[72] === '433.125' && row[46] === 'HELLO'
      && back.g.equals(g) && back.e.equals(e));
  }
  { // GD-AT10G Digital Contact List — GD CPS v1.27 CSV-import + write capture (3 entries) reproduced block-for-block
    const db = encodeUserDb([
      { id: 1234567, callsign: 'TEST1', name: 'Alpha', city: 'Phoenix', state: 'Arizona', country: 'United States', remarks: 'r1', callType: 0, alert: 0 },
      { id: 2345678, callsign: 'TEST2', name: 'Bravo', city: 'Mesa', state: 'Arizona', country: 'United States', remarks: '', callType: 0, alert: 1 },
      { id: 3456789, callsign: 'TEST3', name: 'Charlie', city: 'Tempe', state: 'Arizona', country: 'United States', remarks: '', callType: 1, alert: 0 }], UDB_GD);
    const h = (a: number) => db.get(a)?.toString('hex');
    check('GD-AT10G Digital Contact List = GD CPS bytes (limits 0x044C0000, entries 0x04500000, tail fill)', db.size === 16 && h(0x04000000) === 'ce8a460200000000f0ac680433000000'
      && h(0x044c0000) === '03000000920050040000000000000000' && h(0x04500030) === '723100000234567801427261766f004d' && h(0x045000c0) === '00000000000000000000000000000000' && !db.has(0x045000d0));
  }
  { // GD-AT10G Optional Setting = the GD CPS v1.27 page (16 tabs; Prewave/Wake Head; no Satellite / Voice header / Alert Tone1)
    const gd = buildAnytoneOemSchema(true).filter((f) => f.screen === 'anyopt'); const by = (k: string) => gd.find((f) => f.key === k) as any;
    const tabs = new Set(gd.map((f) => f.group));
    check('GD-AT10G Optional Setting tabs/fields = GD CPS', tabs.size === 16 && !tabs.has('Alert Tone1') && !by('voiceHeaderRep') && !by('sateTxPower') && !by('aprsFixBeacon')
      && by('wakeHeadPeriod')?.options?.[0]?.[1] === '100ms' && by('preWaveDelay')?.label === 'Prewave Time' && by('gpsMode')?.options?.length === 3
      && by('encryptionType')?.options?.[1]?.[1] === 'AES' && by('pfKeyAShort')?.options?.some((o: any) => o[0] === 6 && o[1] === 'Call') && !by('pfKeyAShort')?.options?.some((o: any) => o[0] === 18)
      && !!by('chBNameColor') && !!by('gpsRoaming'));
  }
  { // DTMF Setting record — OEM-display-proven map (2026-12-21); his radio holds 0x0A at +0x09/+0x0C = OFF
    const r = Buffer.alloc(0x50, 0xff); r.set([14, 10, 0, 20, 20, 10, 0, 0, 0, 0x0a, 20, 10, 0x0a, 10], 0);
    const d = parseAnytoneDtmfSettings(r);
    check('Anytone DTMF: 0x0A at Side Tone/PTT ID = off; auto reset / PTT-ID pause in seconds', !d.sidetone && !d.pttIdEnabled && d.autoResetSec === 10 && d.pttIdPauseSec === 10 && d.postEncodeMs === 200);
    check('Anytone DTMF: no-op encode byte-identical (keeps 0x0A)', encodeAnytoneDtmfSettings(r, d).equals(r));
    const e = encodeAnytoneDtmfSettings(r, { ...d, sidetone: true, pttIdEnabled: true, autoResetSec: 7, postEncodeMs: 300, pttIdPauseSec: 5, dCodePauseSec: 3 });
    check('Anytone DTMF: Side Tone @+9 / PTT ID @+0x0C = 1, time-lapse @+0x0A ×10 (OEM probe)', e[9] === 1 && e[0x0c] === 1 && e[5] === 7 && e[0x0a] === 30 && e[0x0b] === 5 && e[0x0d] === 3);
    const g = Buffer.alloc(0x640, 0xff); const gs = encodeAnytoneSettings(g, { dtmfM1: '456*789' });
    check('Anytone DTMF M1 @general+0x500 = digit/byte, 0xFF-terminated (OEM Special Call capture)', gs.subarray(0x500, 0x508).equals(Buffer.from([4, 5, 6, 14, 7, 8, 9, 0xff])) && parseAnytoneSettings(gs).dtmfM1 === '456*789');
  }
  { const r = Buffer.from(OEM_NEW_CHANNEL); Buffer.from(' Kingman GMRS\0\0\0', 'latin1').copy(r, 35);
    const c = parseAnytoneChannel(r, 1, 0); check('Anytone channel name keeps a leading space', c.name === ' Kingman GMRS');
    check('Anytone channel no-op encode byte-identical (leading space, simplex TX field 0)', encodeAnytoneChannel(r, c).equals(r.subarray(0, 64))); }
  { const hk = Buffer.alloc(0x360, 0xff); hk[0] = 1; hk[1] = 3; hk.fill(0, 2, 3); hk.writeUInt32LE(0xffffffff, 4); hk[8] = 0xff;   // OEM menu entry: +3 = 0xFF
    check('Anytone hot keys: unchanged OEM menu entry keeps its 0xFF byte', encodeAnytoneHotKeys(parseAnytoneHotKeys(hk), hk).equals(hk)); }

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

  // Roam list ref (CP_STSRCHLSTIT @0x68, i32 [type][id]) — the OEM "Scan/Roam List" field is scan OR roam.
  {
    const r = new Uint8Array(MOTOTRBO_CHANNEL_LEN);
    r[0x68] = 0x0f; r[0x69] = 0xaa; r[0x6a] = 0x00; r[0x6b] = 0x03;  // roam ref 0x0FAA id 3
    const c = parseTrboChannel(r, 1, 0);
    check('MOTOTRBO roam list ref parses from @0x68 (0x0FAA id 3)', ((c.roamListRef ?? 0) >>> 0) === (((0x0faa << 16) | 3) >>> 0));
    check('MOTOTRBO roam list ref round-trips byte-identical', encodeTrboChannel(c).every((b, i) => b === r[i]));
    const e = encodeTrboChannel({ ...c, roamListRef: 0 });
    check('MOTOTRBO roam list ref edit 3→None touches only bytes 0x68..0x6b', e.every((b, i) => (i >= 0x68 && i <= 0x6b) || b === r[i]) && e[0x68] === 0 && e[0x6b] === 0);
  }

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

  // Unmute Rule (CP_UNMUTETYPE off0 bits1..0) + Compressed UDP Data Header (CP_TXCOMPUDPIPHEADEN off9 bit7)
  {
    const r = new Uint8Array(MOTOTRBO_CHANNEL_LEN);
    r[0] = 0x5a;   // ...ADMIT(3:2)=2, UNMUTE(1:0)=2 (And Unmute, Or Mute)
    r[9] = 0x83;   // bit7=1 (MSI) + low bits preserved
    const c = parseTrboChannel(r, 1, 0);
    check('MOTOTRBO Unmute Rule decodes bits1..0 (0x5a → 2)', c.unmuteRule === 2);
    check('MOTOTRBO Compressed UDP Header decodes bit7 (0x83 → 1=MSI)', c.compUdpHeader === 1);
    const e = encodeTrboChannel({ ...c, unmuteRule: 0, compUdpHeader: 0 });
    check('MOTOTRBO Unmute/UDP edit touches only bytes 0 and 9',
      e.every((b, i) => (i === 0 || i === 9) || b === r[i]));
    check('MOTOTRBO Unmute Rule 2→0 preserves admit bits3..2', ((e[0] >> 2) & 3) === 2);
    check('MOTOTRBO Compressed UDP 1→0 preserves off9 low bits', (e[9] & 0x7f) === 0x03);
  }

  // Capacity Plus channel fields (entitlement unlock): PERSTYPE=Cap+ Voice (3), Beacon off0x15 bits3..0
  // (×480 ms), Slot1 ID off0x74 whole byte, Slot2 ID off0x75 whole byte (read-only), Pref Level off0x76
  // bits3..0 (ID0..ID10). Offsets from the OEM channel matrix (matrix4091.json).
  {
    const r = new Uint8Array(MOTOTRBO_CHANNEL_LEN);
    r[0x01] = 3;        // CP_PERSTYPE = CAPPLUSVOICECONV
    r[0x08] = 0x02;     // CP_SLTASSGMNT one-hot raw 1 = Slot 1 (digital channels always carry a valid slot)
    r[0x15] = 0x06;     // Beacon raw 6 (bits3..0) → 6×480 = 2880 ms  (bits7..5/4 are inCallCrit/allowInterrupt=0)
    r[0x74] = 5;        // Slot 1 Channel ID = 5
    r[0x75] = 6;        // Slot 2 Channel ID = 6
    r[0x76] = 0x02;     // Pref Level raw 2 (bits3..0) = ID2;  squelchLevel (bits7..4) = 0
    const c = parseTrboChannel(r, 1, 0);
    check('MOTOTRBO Cap+ channel type decodes (3 = Capacity Plus Voice)', c.channelType === 3);
    check('MOTOTRBO Cap+ Beacon raw 6 → 2880 ms', c.capPlusBeacon === 2880);
    check('MOTOTRBO Cap+ Slot 1 Channel ID = 5', c.capPlusSlot1 === 5);
    check('MOTOTRBO Cap+ Slot 2 Channel ID = 6', c.capPlusSlot2 === 6);
    check('MOTOTRBO Cap+ Preference Level raw 2 = ID2', c.capPlusPrefLev === 2);
    const back = encodeTrboChannel(c);
    check('MOTOTRBO Cap+ channel round-trips byte-identical', back.every((b, i) => b === r[i]));
    // edit Beacon 2880→4800 (raw 10): only off0x15 bits3..0 change
    const e = encodeTrboChannel({ ...c, capPlusBeacon: 4800 });
    check('MOTOTRBO Cap+ Beacon edit 2880→4800 writes raw 10 at off0x15', (e[0x15] & 0x0f) === 10
      && e.every((b, i) => i === 0x15 || b === r[i]));
    // Pref Level and squelchLevel share byte 0x76 (low/high nibble) — editing Pref must not touch squelch
    const r2 = Uint8Array.from(r); r2[0x76] = 0x72;   // squelchLevel(7:4)=7, prefLev(3:0)=2
    const c2 = parseTrboChannel(r2, 1, 0);
    check('MOTOTRBO Cap+ Pref/Squelch share 0x76 (squelchLevel=7, prefLev=2)', c2.squelchLevel === 7 && c2.capPlusPrefLev === 2);
    const e2 = encodeTrboChannel({ ...c2, capPlusPrefLev: 5 });
    check('MOTOTRBO Cap+ Pref edit 2→5 preserves squelchLevel nibble', ((e2[0x76] >> 4) & 0xf) === 7 && (e2[0x76] & 0xf) === 5);
  }

  // Time Slot (CP_SLTASSGMNT @0x08) is a 2-bit ONE-HOT enum on the radio: raw 1 = Slot 1, raw 2 = Slot 2
  // (mototrbo_tables.ts SLTASSGMNT). The renderer + .ctb path use internal 0=Slot1/1=Slot2, so the ISH
  // codec must normalize raw{1,2}->internal{0,1} on read and back on write. (This bug shipped once: the
  // raw 1/2 leaked through, displaying every digital channel one slot too high — "TS3" for raw 2.)
  {
    const mkDig = (slotRaw: number) => { const d = new Uint8Array(MOTOTRBO_CHANNEL_LEN); d[0x01] = 1; d[0x08] = slotRaw << 1; return d; };
    const s1 = parseTrboChannel(mkDig(1), 1, 0);  // raw 1
    const s2 = parseTrboChannel(mkDig(2), 1, 0);  // raw 2
    check('MOTOTRBO slot raw 1 decodes Slot 1 (internal 0)', s1.timeslot === 0);
    check('MOTOTRBO slot raw 2 decodes Slot 2 (internal 1)', s2.timeslot === 1);
    check('MOTOTRBO slot Slot 1 encodes back to raw 1 (byte 0x08 == 0x02)', encodeTrboChannel(s1)[0x08] === 0x02);
    check('MOTOTRBO slot Slot 2 encodes back to raw 2 (byte 0x08 == 0x04)', encodeTrboChannel(s2)[0x08] === 0x04);
    // Analog channel (type 0) has no slot: encode must NOT write slot bits into byte 0x08.
    const an = parseTrboChannel((() => { const d = new Uint8Array(MOTOTRBO_CHANNEL_LEN); d[0x01] = 0; return d; })(), 1, 0);
    check('MOTOTRBO analog channel leaves byte 0x08 slot bits clear', (encodeTrboChannel(an)[0x08] & 0x06) === 0);
  }

  // DPL code (CP_RXDPLCD @0x62 / CP_TXTDPLCD @0x60): the radio stores the OCTAL value as binary (DPL 023 = raw 19);
  // the OEM .ctb / UI / Massi editor use the digits (23). OEM-oracle audit 2026-12-22: Spare-05 raw 19 ⇔ OEM "23".
  {
    const d = new Uint8Array(MOTOTRBO_CHANNEL_LEN); d[0x60] = 0; d[0x61] = 19; d[0x62] = 0; d[0x63] = 19;
    const c = parseTrboChannel(d, 1, 0);
    check('MOTOTRBO DPL raw 19 decodes as code 023 (OEM digits)', c.rxDpl === 23 && c.txDpl === 23);
    check('MOTOTRBO DPL no-op encode byte-identical', encodeTrboChannel(c).every((b, i) => b === d[i]));
    const e = encodeTrboChannel({ ...c, rxDpl: 754, txDpl: 25 });
    check('MOTOTRBO DPL 754 encodes raw 0o754 (492), 025 → raw 21', ((e[0x62] << 8) | e[0x63]) === 0o754 && ((e[0x60] << 8) | e[0x61]) === 0o25);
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

// ── MOTOTRBO compile-derived channel fields (OEM CompileLogic): CP_TXDEV ← bandwidth, CP_USELD ← TX==RX, digital sig ref ──
{
  const rec = new Uint8Array(MOTOTRBO_CHANNEL_LEN);
  const its = [{ part: 0x80, type: MOTOTRBO_CHANNEL_TYPE, id: 1, data: rec }];
  const c0 = trboChannelsFromItems(its)[0];
  const a = trboApplyChannels(its, [{ ...c0, channelType: 0, bandwidth: 50, rxMHz: 462.6, txMHz: 462.6 }]).find((i) => i.id === 1)!.data;
  check('MOTOTRBO edit: 12.5 kHz analog simplex → CP_TXDEV 2.5 (3) + USELD on', (a[44] & 3) === 3 && ((a[52] >> 3) & 1) === 1);
  const b2 = trboApplyChannels(its, [{ ...c0, channelType: 0, bandwidth: 100, rxMHz: 462.6, txMHz: 467.6 }]).find((i) => i.id === 1)!.data;
  check('MOTOTRBO edit: 25 kHz repeater pair → CP_TXDEV 5 (2) + USELD off', (b2[44] & 3) === 2 && ((b2[52] >> 3) & 1) === 0);
  const d = trboApplyChannels(its, [{ ...c0, channelType: 1, txSigSysRef: 0x0fcc0001, rxSigSysRef: 0 }]).find((i) => i.id === 1)!.data;
  check('MOTOTRBO edit: digital channel TX/RX signaling ref → 0x0FBD0000', d[0x18] === 0x0f && d[0x19] === 0xbd && d[0x5c] === 0x0f && d[0x5d] === 0xbd);
  const n = trboApplyChannels(its, [c0]).find((i) => i.id === 1)!.data;
  check('MOTOTRBO no-op channel apply leaves compile-derived bits alone', n.every((v, i) => v === rec[i]));
}

// ── MOTOTRBO CP_ARSEN (@0x34 bit 2, read-only) — gates the OEM GNSS Revert rule; must not disturb squelch/invert bits ──
{
  const rec = new Uint8Array(MOTOTRBO_CHANNEL_LEN); rec[0x34] = 0x04 | 0x50 | 0x03;   // ARS on + TX/RX squelch type bits + both DPL inverts
  const ch = trboChannelsFromItems([{ part: 0x80, type: MOTOTRBO_CHANNEL_TYPE, id: 1, data: rec }])[0];
  check('MOTOTRBO channel arsEn = byte 0x34 bit 2', ch.arsEn === true && ch.rxDplInvert === true && ch.txDplInvert === true);
  const off = new Uint8Array(MOTOTRBO_CHANNEL_LEN); off[0x34] = 0xfb;
  check('MOTOTRBO channel arsEn off when bit 2 clear', trboChannelsFromItems([{ part: 0x80, type: MOTOTRBO_CHANNEL_TYPE, id: 1, data: off }])[0].arsEn === false);
  const noop = trboApplyChannels([{ part: 0x80, type: MOTOTRBO_CHANNEL_TYPE, id: 1, data: rec }], [ch]).find((i) => i.id === 1)!.data;
  check('MOTOTRBO channel no-op keeps the ARS bit byte-identical', Buffer.compare(Buffer.from(noop), Buffer.from(rec)) === 0);
}

// ── MOTOTRBO channel TX Contact (@0x36 CP_UKPPERS) + RX Group List (@0x20 CP_TGLISTIT) ──
{
  const DIG_CONTACT = 0x0fbe, RX_GROUP = 0x0fb5;
  // None-channel: both refs zero (his real codeplug state). Must parse 0 and round-trip byte-exact.
  const rec = new Uint8Array(MOTOTRBO_CHANNEL_LEN);
  const items = [{ part: 0x80, type: MOTOTRBO_CHANNEL_TYPE, id: 1, data: rec }];
  let ch = trboChannelsFromItems(items)[0];
  check('MOTOTRBO channel contactRef = None (0) when unset',
    ch.contactRef === 0 && ch.groupListRef === 0);
  // Assign TX contact itemId 7 (type 0xFBE) and RX group itemId 3 (type 0xFB5).
  const contactRef = (((DIG_CONTACT << 16) | 7) >>> 0);
  const groupRef = (((RX_GROUP << 16) | 3) >>> 0);
  const applied = trboApplyChannels(items, [{ ...ch, contactRef, groupListRef: groupRef }]);
  const out = applied.find((i) => i.type === MOTOTRBO_CHANNEL_TYPE && i.id === 1)!.data;
  check('MOTOTRBO channel TX contact ref written @0x36 = [0F BE 00 07]',
    out[0x36] === 0x0f && out[0x37] === 0xbe && out[0x38] === 0x00 && out[0x39] === 0x07);
  check('MOTOTRBO channel RX group list ref written @0x20 = [0F B5 00 03]',
    out[0x20] === 0x0f && out[0x21] === 0xb5 && out[0x22] === 0x00 && out[0x23] === 0x03);
  // Re-parse the edited record — the refs read back as the same Int32 values.
  ch = trboChannelsFromItems([{ part: 0x80, type: MOTOTRBO_CHANNEL_TYPE, id: 1, data: out }])[0];
  check('MOTOTRBO channel contact/group refs read back after write',
    ch.contactRef === contactRef && ch.groupListRef === groupRef);
  // No-op (unchanged refs) stays byte-identical.
  const noop = trboApplyChannels(items, [ch]).find((i) => i.type === MOTOTRBO_CHANNEL_TYPE && i.id === 1)!.data;
  check('MOTOTRBO channel contact/group no-op byte-identical',
    noop.length === out.length && noop.every((b, i) => b === out[i]));
}

// ── MOTOTRBO entitlement-unlock channel fields (IP Site Connect + slot, Option Board Trunking,
// Enhanced Channel Access, Emergency Call/Alarm indications/ack). In the OEM CPS these are gated
// behind feature entitlements; Massi exposes them directly. Verify parse + edit byte-placement. ──
{
  const r = new Uint8Array(MOTOTRBO_CHANNEL_LEN);
  r[0x08] = 0x80;  // ipSiteConnect bit7
  r[0x11] = 0xc0;  // ipscSlot bits7:6 = 3 (Slot 1 and 2)
  r[0x0a] = 0x40;  // optionBoardTrunking bit6
  r[0x2f] = 0x01;  // enhChannelAccess bit0
  r[0x3a] = 0x0d;  // emCallInd(b3)=1, emAlarmInd(b2)=1, emAlarmAck(b0)=1, enhancedGps(b4)=0
  const c = parseTrboChannel(r, 1, 0);
  check('MOTOTRBO IP Site Connect decodes off0x08 bit7', c.ipSiteConnect === true);
  check('MOTOTRBO IP Site Connect Slot decodes off0x11 bits7:6 = 3', c.ipscSlot === 3);
  check('MOTOTRBO Option Board Trunking decodes off0x0a bit6', c.optionBoardTrunking === true);
  check('MOTOTRBO Enhanced Channel Access decodes off0x2f bit0', c.enhChannelAccess === true);
  check('MOTOTRBO Emergency Call Indication decodes off0x3a bit3', c.emCallInd === true);
  check('MOTOTRBO Emergency Alarm Indication decodes off0x3a bit2', c.emAlarmInd === true);
  check('MOTOTRBO Emergency Alarm Ack decodes off0x3a bit0', c.emAlarmAck === true);
  check('MOTOTRBO Enhanced GPS stays off (off0x3a bit4) alongside emergency bits', c.enhancedGps === false);
  const back = encodeTrboChannel(c);
  check('MOTOTRBO entitlement fields round-trip byte-identical', back.every((b, i) => b === r[i]));
  // Clear them all; only bytes 0x08/0x0a/0x11/0x2f/0x3a may change.
  const e = encodeTrboChannel({ ...c, ipSiteConnect: false, ipscSlot: 0, optionBoardTrunking: false,
    enhChannelAccess: false, emCallInd: false, emAlarmInd: false, emAlarmAck: false });
  check('MOTOTRBO entitlement clear touches only off 0x08/0x0a/0x11/0x2f/0x3a',
    e.every((b, i) => (i === 0x08 || i === 0x0a || i === 0x11 || i === 0x2f || i === 0x3a) || b === r[i]));
  check('MOTOTRBO entitlement clear zeroes the fields',
    e[0x08] === 0 && e[0x0a] === 0 && (e[0x11] & 0xc0) === 0 && (e[0x2f] & 0x01) === 0 && (e[0x3a] & 0x0d) === 0);
}

// ── MOTOTRBO Enhanced Privacy (ENHPRI 0x0FAB, 40-bit RC4 key table) + channel Privacy Alias ref ──
{
  // A key block: id=5 @0, 40-bit key AA BB CC DD EE @1..5, alias "DEPOT" UTF-16 BE @6.
  const d = new Uint8Array(40);
  d[0] = 5;
  d[1] = 0xaa; d[2] = 0xbb; d[3] = 0xcc; d[4] = 0xdd; d[5] = 0xee;
  const alias = 'DEPOT';
  for (let i = 0; i < alias.length; i++) { d[6 + i * 2] = 0; d[6 + i * 2 + 1] = alias.charCodeAt(i); }
  const keys = trboPrivacyKeysFromItems([{ part: 0x80, type: MOTOTRBO_ENHPRI_TYPE, id: 3, data: d }]);
  check('MOTOTRBO ENHPRI parses one key', keys.length === 1 && keys[0].itemId === 3);
  check('MOTOTRBO ENHPRI key-id @0 = 5', keys[0].keyId === 5);
  check('MOTOTRBO ENHPRI 40-bit key = AABBCCDDEE', keys[0].key === 'AABBCCDDEE');
  check('MOTOTRBO ENHPRI alias decodes "DEPOT"', keys[0].name === 'DEPOT');

  // Channel Privacy Alias ref (CP_ENHCPRVCYIT @0x64) — refType 0x0FAB, write + read-back + no-op.
  const rec = new Uint8Array(MOTOTRBO_CHANNEL_LEN);
  let ch = trboChannelsFromItems([{ part: 0x80, type: MOTOTRBO_CHANNEL_TYPE, id: 1, data: rec }])[0];
  check('MOTOTRBO channel privacyAliasRef = None (0) when unset', ch.privacyAliasRef === 0);
  const privRef = (((MOTOTRBO_ENHPRI_TYPE << 16) | 3) >>> 0);
  const out = encodeTrboChannel({ ...ch, privacyAliasRef: privRef });
  check('MOTOTRBO channel Privacy Alias ref written @0x64 = [0F AB 00 03]',
    out[0x64] === 0x0f && out[0x65] === 0xab && out[0x66] === 0x00 && out[0x67] === 0x03);
  ch = trboChannelsFromItems([{ part: 0x80, type: MOTOTRBO_CHANNEL_TYPE, id: 1, data: out }])[0];
  check('MOTOTRBO channel Privacy Alias ref reads back', ch.privacyAliasRef === privRef);
  const noop = encodeTrboChannel(ch);
  check('MOTOTRBO channel Privacy Alias no-op byte-identical', noop.every((b, i) => b === out[i]));
}

// ── MOTOTRBO structural rebuild: add / delete across per-zone assignment chains ──
{
  // Two zones: A = recs [0,1] (lets 0->1), B = rec [2] (let 2). Headers point to head let id.
  const rec = (id: number) => ({ part: 0x80, type: MOTOTRBO_CHANNEL_TYPE, id, data: new Uint8Array(MOTOTRBO_CHANNEL_LEN) });
  const assignLet = (letId: number, next: number | null, recId: number) => {
    const d = new Uint8Array(12);
    if (next !== null) { d[0] = (MOTOTRBO_CHANNEL_PTR_TYPE >> 8) & 0xff; d[1] = MOTOTRBO_CHANNEL_PTR_TYPE & 0xff; d[2] = (next >> 8) & 0xff; d[3] = next & 0xff; }
    d[4] = 0; d[5] = 1; d[6] = (MOTOTRBO_CHANNEL_TYPE >> 8) & 0xff; d[7] = MOTOTRBO_CHANNEL_TYPE & 0xff; d[8] = (recId >> 8) & 0xff; d[9] = recId & 0xff;
    return { part: 0x80, type: MOTOTRBO_CHANNEL_PTR_TYPE, id: letId, data: d };
  };
  const zone = (zid: number, headLet: number) => {
    const d = new Uint8Array(48);  // 12-byte header prefix + 32-byte name + type/index (>= LIST_HDR_PREFIX+36)
    d[4] = 0x00; d[5] = 0x10;      // [4:6]=0x0010 = user zone (the reliable pool/user discriminator)
    d[8] = (MOTOTRBO_CHANNEL_PTR_TYPE >> 8) & 0xff; d[9] = MOTOTRBO_CHANNEL_PTR_TYPE & 0xff; d[10] = (headLet >> 8) & 0xff; d[11] = headLet & 0xff;
    d[12 + 32] = 0x01;             // zoneType = user
    d[12 + 34] = (zid >> 8) & 0xff; d[12 + 35] = zid & 0xff;  // zoneIndex = zid (keeps read order stable)
    return { part: 0x80, type: MOTOTRBO_ZONE_HDR_TYPE, id: zid, data: d };
  };
  const items = [
    rec(0), rec(1), rec(2),
    assignLet(0, 1, 0), assignLet(1, null, 1), assignLet(2, null, 2),
    zone(0, 0), zone(1, 2),
  ];
  const chans = trboChannelsFromItems(items);
  check('MOTOTRBO rebuild reads 3 pooled channels across 2 zones', chans.length === 3);

  // Unchanged rebuild = byte-identical channel-item set.
  const r0 = trboRebuildChannelList(items, chans);
  const sig = (a: any[]) => a.filter((it) => it.part === 0x80 && (it.type === MOTOTRBO_CHANNEL_TYPE || it.type === MOTOTRBO_CHANNEL_PTR_TYPE))
    .map((it) => `${it.type}:${it.id}:${Array.from(it.data as Uint8Array).join(',')}`).sort().join('|');
  check('MOTOTRBO rebuild unchanged is byte-identical', sig(r0) === sig(items));

  // Delete rec 1 (middle of zone A's chain): let 1 gone, let 0 becomes the tail (null next).
  const del = chans.filter((c) => c.itemId !== 1);
  const rDel = trboRebuildChannelList(items, del);
  const recsLeft = rDel.filter((it) => it.type === MOTOTRBO_CHANNEL_TYPE).map((it) => it.id).sort();
  const let0 = rDel.find((it) => it.type === MOTOTRBO_CHANNEL_PTR_TYPE && it.id === 0)!.data;
  check('MOTOTRBO rebuild delete drops the record', recsLeft.length === 2 && !recsLeft.includes(1));
  check('MOTOTRBO rebuild delete re-threads the chain (let0 now tail, null next)',
    let0[0] === 0 && let0[1] === 0 && let0[2] === 0 && let0[3] === 0 && ((let0[8] << 8) | let0[9]) === 0);
  check('MOTOTRBO rebuild delete removes the orphan let', !rDel.some((it) => it.type === MOTOTRBO_CHANNEL_PTR_TYPE && it.id === 1));

  // Delete the whole of zone B (rec 2): zone-1 header head pointer must null out.
  const delB = chans.filter((c) => c.itemId !== 2);
  const rDelB = trboRebuildChannelList(items, delB);
  const zB = rDelB.find((it) => it.type === MOTOTRBO_ZONE_HDR_TYPE && it.id === 1)!.data;
  check('MOTOTRBO rebuild delete nulls an emptied zone head pointer',
    zB[8] === 0 && zB[9] === 0 && zB[10] === 0 && zB[11] === 0);

  // Add a new pooled channel (itemId < 0): fresh record id = 3, no zone let yet.
  const add = [...chans, { ...chans[0], itemId: -1, raw: trboBlankChannelRecord(chans[0].raw) }];
  const rAdd = trboRebuildChannelList(items, add);
  const addedIds = rAdd.filter((it) => it.type === MOTOTRBO_CHANNEL_TYPE).map((it) => it.id).sort((a, b) => a - b);
  check('MOTOTRBO rebuild add allocates the next record id (3)', addedIds.length === 4 && addedIds[3] === 3);
  check('MOTOTRBO rebuild add leaves zone chains untouched',
    rAdd.filter((it) => it.type === MOTOTRBO_CHANNEL_PTR_TYPE).length === 3);

  // Zone-assignment rebuild: reorder / add / remove a channel within a zone's chain.
  const zones0 = trboZonesFromItems(items);
  const zA = zones0.find((z) => !z.isPool)!;             // zone 0: recs [0,1]
  const memOf = (zid: number, recs: number[]) => { const m = new Map<number, number[]>(); for (const z of zones0) if (!z.isPool) m.set(z.itemId, z.itemId === zid ? recs : z.channelNumbers.map((n) => chans[n - 1].itemId)); return m; };
  // unchanged membership → byte-identical chain+header set
  const memSame = new Map<number, number[]>(); for (const z of zones0) if (!z.isPool) memSame.set(z.itemId, z.channelNumbers.map((n) => chans[n - 1].itemId));
  const rz0 = trboRebuildZoneAssignments(items, memSame);
  const sigZ = (a: any[]) => a.filter((it) => it.part === 0x80 && (it.type === MOTOTRBO_CHANNEL_PTR_TYPE || it.type === MOTOTRBO_ZONE_HDR_TYPE))
    .map((it) => `${it.type}:${it.id}:${Array.from(it.data as Uint8Array).join(',')}`).sort().join('|');
  check('MOTOTRBO zone-assign rebuild unchanged is byte-identical', sigZ(rz0) === sigZ(items));
  // remove rec 0 from zone A → zone A chain now [1], head let re-pointed, let for rec0 gone
  const rzDel = trboRebuildZoneAssignments(items, memOf(zA.itemId, [1]));
  const zChainLen = rzDel.filter((it) => it.type === MOTOTRBO_CHANNEL_PTR_TYPE).length;
  check('MOTOTRBO zone-assign remove shortens the total let count', zChainLen === 2);
  // add rec 2 into zone A → zone A chain [0,1,2]
  const rzAdd = trboRebuildZoneAssignments(items, memOf(zA.itemId, [0, 1, 2]));
  check('MOTOTRBO zone-assign add lengthens the total let count',
    rzAdd.filter((it) => it.type === MOTOTRBO_CHANNEL_PTR_TYPE).length === 4);

  // ── Zone add / delete / rename (applyZoneEdits) ──
  const zHdrIds = (a: any[]) => a.filter((it) => it.part === 0x80 && it.type === MOTOTRBO_ZONE_HDR_TYPE).map((it) => it.id).sort((x: number, y: number) => x - y);
  const keepAll = zones0.filter((z) => !z.isPool).map((z) => ({ itemId: z.itemId, name: z.name }));
  // unchanged zone set → byte-identical zone headers (names preserved)
  const ze0 = trboApplyZoneEdits(items, keepAll);
  check('MOTOTRBO zone add/del unchanged keeps the same header ids', JSON.stringify(zHdrIds(ze0)) === JSON.stringify(zHdrIds(items)));
  const ze0hdrs = ze0.filter((it) => it.type === MOTOTRBO_ZONE_HDR_TYPE);
  check('MOTOTRBO zone add/del unchanged is byte-identical per header',
    ze0hdrs.every((it) => { const o = items.find((x) => x.type === MOTOTRBO_ZONE_HDR_TYPE && x.id === it.id)!; return JSON.stringify(Array.from(it.data as Uint8Array)) === JSON.stringify(Array.from(o.data as Uint8Array)); }));
  // add a new zone (itemId < 0) → one extra header, fresh id = max+1, empty head pointer
  const zeAdd = trboApplyZoneEdits(items, [...keepAll, { itemId: -1, name: 'NEWZONE' }]);
  const newHdr = zeAdd.filter((it) => it.type === MOTOTRBO_ZONE_HDR_TYPE).find((it) => !zHdrIds(items).includes(it.id))!;
  check('MOTOTRBO zone add allocates a fresh header id', !!newHdr && newHdr.id === Math.max(...zHdrIds(items)) + 1);
  // An empty zone is FTLLISH None ([8:12]=0) — NOT 0x0FFD+head 0, which would alias the valid let id 0.
  check('MOTOTRBO zone add is empty (FTLLISH None [8:12]=0)',
    newHdr.data[8] === 0 && newHdr.data[9] === 0 && newHdr.data[10] === 0 && newHdr.data[11] === 0);
  check('MOTOTRBO zone add names the new zone', trboZoneName(newHdr.data) === 'NEWZONE');
  check('MOTOTRBO zone add is a user zone ([4:6]=0x0010)', ((newHdr.data[4] << 8) | newHdr.data[5]) === 0x0010);
  check('MOTOTRBO zone add parses back as an empty, non-pool zone',
    (() => { const z = trboZonesFromItems(zeAdd).find((x) => x.name === 'NEWZONE'); return !!z && !z.isPool && z.channelNumbers.length === 0; })());
  // delete zone B (id 1) → header gone; rebuildZoneAssignments then drops its let (rec 2's let)
  const zeDel = trboApplyZoneEdits(items, keepAll.filter((z) => z.itemId !== 1));
  check('MOTOTRBO zone delete removes the header', !zHdrIds(zeDel).includes(1));
  const memNoB = new Map<number, number[]>(); for (const z of zones0) if (!z.isPool && z.itemId !== 1) memNoB.set(z.itemId, z.channelNumbers.map((n) => chans[n - 1].itemId));
  const zeDelThreaded = trboRebuildZoneAssignments(zeDel, memNoB);
  check('MOTOTRBO zone delete drops the deleted zone’s assignment lets (let 2 gone)',
    !zeDelThreaded.some((it) => it.type === MOTOTRBO_CHANNEL_PTR_TYPE && it.id === 2));
  // populating a freshly-created empty zone: rebuildZoneAssignments must recognize it by [4:6] even
  // though its FTLLISH is None, assign a let, and set the head to 0x0FFD + the new let id.
  const newId = newHdr.id;
  const memNew = new Map<number, number[]>();
  for (const z of zones0) if (!z.isPool) memNew.set(z.itemId, z.channelNumbers.map((n) => chans[n - 1].itemId));
  memNew.set(newId, [2]);   // put rec 2 into the new zone
  const zeAddPop = trboRebuildZoneAssignments(zeAdd, memNew);
  const popHdr = zeAddPop.find((it) => it.type === MOTOTRBO_ZONE_HDR_TYPE && it.id === newId)!;
  check('MOTOTRBO new-zone populate sets FTLLISH 0x0FFD + a head let',
    ((popHdr.data[8] << 8) | popHdr.data[9]) === MOTOTRBO_CHANNEL_PTR_TYPE);
  check('MOTOTRBO new-zone populate parses the assigned channel back',
    (() => { const z = trboZonesFromItems(zeAddPop).find((x) => x.itemId === newId); return !!z && z.channelNumbers.length === 1; })());

  // rename a kept zone (id 0) → only its name bytes change
  const zeRen = trboApplyZoneEdits(items, keepAll.map((z) => z.itemId === 0 ? { ...z, name: 'RENAMED' } : z));
  const renHdr = zeRen.find((it) => it.type === MOTOTRBO_ZONE_HDR_TYPE && it.id === 0)!;
  check('MOTOTRBO zone rename updates the name', trboZoneName(renHdr.data) === 'RENAMED');
}

// ── MOTOTRBO contact add / delete / field edits (digital + analog UCL chains) ──
{
  // A digital let: next[0:4], marker 0x0001 @4, callType @6 (low 3 bits), DMR id u32 BE @12, name @16.
  const digLet = (id: number, nextId: number | null, callType: number, dmrId: number, name: string) => {
    const d = new Uint8Array(52);
    if (nextId !== null) { d[0] = (MOTOTRBO_DIGITAL_CONTACT_TYPE >> 8) & 0xff; d[1] = MOTOTRBO_DIGITAL_CONTACT_TYPE & 0xff; d[2] = (nextId >> 8) & 0xff; d[3] = nextId & 0xff; }
    d[4] = 0; d[5] = 1; d[6] = 0x20 | (callType & 0x07);
    // DMR Call ID is PACKED BCD on the radio (8 digits, MS nibble first), NOT binary. Match real HW.
    { let v = dmrId; for (let i = 15; i >= 12; i--) { const lo = v % 10; v = (v - lo) / 10; const hi = v % 10; v = (v - hi) / 10; d[i] = ((hi & 0xf) << 4) | (lo & 0xf); } }
    for (let i = 0; i < name.length; i++) { d[16 + i * 2] = (name.charCodeAt(i) >> 8) & 0xff; d[16 + i * 2 + 1] = name.charCodeAt(i) & 0xff; }
    return { part: 0x80, type: MOTOTRBO_DIGITAL_CONTACT_TYPE, id, data: d };
  };
  const uclHdr = (type: number, letType: number, headId: number | null, count: number) => {
    const d = new Uint8Array(16); d[0] = 0; d[1] = 1; d[4] = 0x03; d[5] = 0xe8; d[6] = 0; d[7] = 1;
    if (headId !== null) { d[8] = (letType >> 8) & 0xff; d[9] = letType & 0xff; d[10] = (headId >> 8) & 0xff; d[11] = headId & 0xff; }
    d[12] = count & 0xff;
    return { part: 0x80, type, id: 0, data: d };
  };
  const items = [
    uclHdr(MOTOTRBO_DIGITAL_UCL_HDR, MOTOTRBO_DIGITAL_CONTACT_TYPE, 0, 2),
    uclHdr(MOTOTRBO_ANALOG_UCL_HDR, MOTOTRBO_ANALOG_CONTACT_TYPE, null, 0),
    digLet(0, 1, 1, 100, 'ALPHA'), digLet(1, null, 2, 200, 'BRAVO'),
  ];
  const C = trboContactsFromItems(items);
  check('MOTOTRBO contact read: 2 digital', C.length === 2 && C[0].name === 'ALPHA' && C[1].callId === 200);

  const sig = (a: any[]) => a.filter((it) => it.part === 0x80 && [MOTOTRBO_DIGITAL_CONTACT_TYPE, MOTOTRBO_ANALOG_CONTACT_TYPE, MOTOTRBO_DIGITAL_UCL_HDR, MOTOTRBO_ANALOG_UCL_HDR].includes(it.type))
    .map((it) => `${it.type}:${it.id}:${Array.from(it.data as Uint8Array).join(',')}`).sort().join('|');
  check('MOTOTRBO contact unchanged rebuild byte-identical', sig(trboRebuildContactList(items, C).items) === sig(items));

  // edit name + DMR id of the first contact
  const rEdit = trboRebuildContactList(items, C.map((c, i) => i === 0 ? { ...c, name: 'ZULU', callId: 777 } : c));
  const cEdit = trboContactsFromItems(rEdit.items);
  check('MOTOTRBO contact edit name + DMR id', cEdit[0].name === 'ZULU' && cEdit[0].callId === 777 && rEdit.removedDigitalIds.length === 0);

  // DMR Call ID is PACKED BCD — a TG whose binary bytes contain a nibble > 9 (e.g. 31325 = 0x00007a5d)
  // made the OEM reject the codeplug with Error 1073 / HEXOUTOFRANGE. Encode must produce legal BCD nibbles
  // and round-trip the decimal value exactly. Regression guard for the BCD contact-id fix (2026-12-18).
  const rBcd = trboRebuildContactList(items, [...C, { itemId: -1, kind: 'digital', name: 'HXO', callId: 31325, callType: 1 }]);
  const letBcd = rBcd.items.find((it) => it.type === MOTOTRBO_DIGITAL_CONTACT_TYPE && it.id === 2)!;
  const idBytes = (letBcd.data as Uint8Array).slice(12, 16);
  const legalBcd = Array.from(idBytes).every((b) => ((b >> 4) & 0xf) <= 9 && (b & 0xf) <= 9);
  check('MOTOTRBO contact DMR id = legal BCD (no HEXOUTOFRANGE/1073)',
    legalBcd && Array.from(idBytes).join(',') === '0,3,19,37' && trboContactsFromItems(rBcd.items)[2].callId === 31325);

  // add a digital contact (itemId < 0) → 3 lets, header count 3, fresh id = 2, chain threads
  const rAdd = trboRebuildContactList(items, [...C, { itemId: -1, kind: 'digital', name: 'NEW', callId: 9, callType: 1 }]);
  const cAdd = trboContactsFromItems(rAdd.items);
  const hAdd = rAdd.items.find((it) => it.type === MOTOTRBO_DIGITAL_UCL_HDR)!;
  check('MOTOTRBO contact add: 3 contacts, header count 3', cAdd.length === 3 && hAdd.data[12] === 3);
  check('MOTOTRBO contact add: new let got fresh id 2 and threads in order',
    cAdd[2].name === 'NEW' && rAdd.items.some((it) => it.type === MOTOTRBO_DIGITAL_CONTACT_TYPE && it.id === 2));

  // delete the first digital contact → 1 let, header head re-points, removedDigitalIds=[0]
  const rDel = trboRebuildContactList(items, [C[1]]);
  const hDel = rDel.items.find((it) => it.type === MOTOTRBO_DIGITAL_UCL_HDR)!;
  check('MOTOTRBO contact delete: 1 left, head re-points to id 1, count 1, removed [0]',
    trboContactsFromItems(rDel.items).length === 1 && ((hDel.data[10] << 8) | hDel.data[11]) === 1 && hDel.data[12] === 1 && rDel.removedDigitalIds.join(',') === '0');

  // encodeContactLet preserves the non-call-type bits of field byte 0 (0x20 route flag kept)
  const enc = trboEncodeContactLet(items[2].data, { kind: 'digital', name: 'X', callId: 1, callType: 2 });
  check('MOTOTRBO encodeContactLet preserves field-byte-0 upper bits', (enc[6] & ~0x07) === 0x20 && (enc[6] & 0x07) === 2);

  // Analog (MDC) contact: AU_CALLLSTID is a 16-bit MDC ANI id (u16 BE @ field+6 = data[12:13]), AU_CALLTYPE
  // in field byte 0 low 3 bits, AU_MDCSYS ref (0x0FCC) i32 @ field+42 = data[48:51].
  const anLet = new Uint8Array(52); anLet[4] = 0; anLet[5] = 1; anLet[6] = 1; anLet[12] = 0xe0; anLet[13] = 0x01;
  anLet[8] = 0x0f; anLet[9] = 0xfb; anLet[10] = 0x00; anLet[11] = 0x05; // AU_RVRTPERS ref 0x0FFB id 5 (field+2 = data[8:11])
  anLet[48] = 0x0f; anLet[49] = 0xcc;  // AU_MDCSYS ref 0x0FCC id 0
  for (let i = 0; i < 4; i++) { anLet[16 + i * 2] = 0; anLet[16 + i * 2 + 1] = 'Call'.charCodeAt(i); }
  const anItems = [uclHdr(MOTOTRBO_ANALOG_UCL_HDR, MOTOTRBO_ANALOG_CONTACT_TYPE, 0, 1), { part: 0x80, type: MOTOTRBO_ANALOG_CONTACT_TYPE, id: 0, data: anLet }];
  const anParsed = trboContactsFromItems(anItems).find((c) => c.kind === 'analog')! as any;
  check('MOTOTRBO analog parse: callId u16 (E001), anType (1 MDC Group), MDC-system ref (0x0FCC)',
    anParsed.callId === 0xe001 && anParsed.anType === 1 && anParsed.mdcSysRef === (((0x0fcc << 16) | 0) >>> 0));
  check('MOTOTRBO analog parse: AU_RVRTPERS Revert Channel ref (0x0FFB id 5) @ field+2',
    anParsed.revertRef === (((0x0ffb << 16) | 5) >>> 0));
  // edit: a new analog contact with a different call id (F123) + call type (2 MDC Private) + MDC ref + Selected revert.
  const anAdd = trboRebuildContactList(anItems, [
    { itemId: 0, kind: 'analog', name: 'Call', callId: 0xe001, callType: 0, anType: 1 },
    { itemId: -1, kind: 'analog', name: 'NEW', callId: 0xf123, callType: 0, anType: 2, mdcSysRef: ((0x0fcc << 16) | 0) >>> 0, revertRef: 0x0000ffff }]);
  const anNew = anAdd.items.filter((it) => it.type === MOTOTRBO_ANALOG_CONTACT_TYPE).find((it) => it.id === 1)!;
  check('MOTOTRBO analog add: callId u16 written (F123), anType in byte0 low bits, MDC ref 0x0FCC',
    ((anNew.data[12] << 8) | anNew.data[13]) === 0xf123 && (anNew.data[6] & 0x07) === 2 && ((anNew.data[48] << 8) | anNew.data[49]) === 0x0fcc);
  check('MOTOTRBO analog add: AU_RVRTPERS Selected (0x0000ffff) written @ field+2 (data[8:11])',
    anNew.data[8] === 0 && anNew.data[9] === 0 && anNew.data[10] === 0xff && anNew.data[11] === 0xff);

  // Phone contact (UCL_GLB_PHONE_NUMBER_DLL, OEM "Contacts ▸ Phone" = Name | Number). PHNUCLELL_CALLID Bch
  // @field+2 (data[8..18], 11 bytes), PHNUCLELL_CALLALIAS UTF-16 BE @field+14 (data[20..]). Read-only parse.
  const phLet = new Uint8Array(52); phLet[4] = 0; phLet[5] = 1;
  phLet[8] = 0x55; phLet[9] = 0x51; phLet[10] = 0x23; phLet[11] = 0x4f;  // Bch "5551234" + 'F' terminator
  for (let i = 12; i < 19; i++) phLet[i] = 0xff;
  for (let i = 0; i < 5; i++) phLet[20 + i * 2 + 1] = 'Call1'.charCodeAt(i);  // name "Call1" UTF-16 BE @ field+14
  const phParsed = trboContactsFromItems([{ part: 0x80, type: MOTOTRBO_PHONE_CONTACT_TYPE, id: 0, data: phLet }]).find((c) => c.kind === 'phone')! as any;
  check('MOTOTRBO phone contact parse: Name "Call1", Number "5551234" (Bch @field+2)',
    phParsed && phParsed.name === 'Call1' && phParsed.phoneNumber === '5551234');
  // Phone WRITE path. Header = UCL_GLB_PHONE_NUMBER_DLH (type 0x004C): 12-byte DLH, head ref @[8:12], NO
  // count field (headerDataAreaSize=0). phHdr mirrors his real radio's 0x004C item byte layout.
  const phHdr = (headId: number | null) => { const d = new Uint8Array(12); d[0] = 0; d[1] = 1;
    if (headId !== null) { d[8] = (MOTOTRBO_PHONE_CONTACT_TYPE >> 8) & 0xff; d[9] = MOTOTRBO_PHONE_CONTACT_TYPE & 0xff; d[10] = (headId >> 8) & 0xff; d[11] = headId & 0xff; }
    return { part: 0x80, type: MOTOTRBO_PHONE_UCL_HDR, id: 0, data: d }; };
  const phItems = [phHdr(0), { part: 0x80, type: MOTOTRBO_PHONE_CONTACT_TYPE, id: 0, data: phLet }];
  // (1) no-op rebuild → the let AND the 12-byte header come back byte-identical (unchanged phone list).
  const phNoop = trboRebuildContactList(phItems, [{ itemId: 0, kind: 'phone', name: 'Call1', callId: 0, callType: 0, phoneNumber: '5551234' }]);
  const phLet0 = phNoop.items.find((it) => it.type === MOTOTRBO_PHONE_CONTACT_TYPE && it.id === 0)!;
  const phHdr0 = phNoop.items.find((it) => it.type === MOTOTRBO_PHONE_UCL_HDR && it.id === 0)!;
  check('MOTOTRBO phone no-op: let byte-identical (52 B)', phLet0.data.length === 52 && phLet0.data.every((b, i) => b === phLet[i]));
  check('MOTOTRBO phone no-op: 12-byte header byte-identical, no count written',
    phHdr0.data.length === 12 && phHdr0.data[8] === 0x0f && phHdr0.data[9] === 0x89 && phHdr0.data[10] === 0 && phHdr0.data[11] === 0);
  // (2) field edit: rename + renumber → re-parse matches; byte0 (PU_OTCF, unbound) preserved.
  const phEdit = trboRebuildContactList(phItems, [{ itemId: 0, kind: 'phone', name: 'DISPATCH', callId: 0, callType: 0, phoneNumber: '18005551212' }]);
  const phEditLet = phEdit.items.find((it) => it.type === MOTOTRBO_PHONE_CONTACT_TYPE && it.id === 0)!;
  const phReparsed = trboContactsFromItems([phEditLet]).find((c) => c.kind === 'phone')! as any;
  check('MOTOTRBO phone edit round-trips: Name "DISPATCH", Number "18005551212", byte0 preserved',
    phReparsed.name === 'DISPATCH' && phReparsed.phoneNumber === '18005551212' && phEditLet.data[6] === phLet[6]);
  // (3) add a 2nd phone: head stays let 0, let 0's NTLLISH now points to the new let (id 1), new let is tail.
  const phAdd = trboRebuildContactList(phItems, [
    { itemId: 0, kind: 'phone', name: 'Call1', callId: 0, callType: 0, phoneNumber: '5551234' },
    { itemId: -1, kind: 'phone', name: 'NewPh', callId: 0, callType: 0, phoneNumber: '999' }]);
  const phAddHdr = phAdd.items.find((it) => it.type === MOTOTRBO_PHONE_UCL_HDR)!;
  const phAdd0 = phAdd.items.find((it) => it.type === MOTOTRBO_PHONE_CONTACT_TYPE && it.id === 0)!;
  const phAdd1 = phAdd.items.find((it) => it.type === MOTOTRBO_PHONE_CONTACT_TYPE && it.id === 1)!;
  check('MOTOTRBO phone add: header head = let 0; let 0 → let 1; new let is tail; new number "999" parses',
    ((phAddHdr.data[10] << 8) | phAddHdr.data[11]) === 0
    && ((phAdd0.data[0] << 8) | phAdd0.data[1]) === MOTOTRBO_PHONE_CONTACT_TYPE && ((phAdd0.data[2] << 8) | phAdd0.data[3]) === 1
    && phAdd1.data[0] === 0 && phAdd1.data[1] === 0 && phAdd1.data[2] === 0 && phAdd1.data[3] === 0
    && (trboContactsFromItems([phAdd1]).find((c) => c.kind === 'phone') as any).phoneNumber === '999');
  // (4) delete the only phone → header head cleared to None (0).
  const phDel = trboRebuildContactList(phItems, []);
  const phDelHdr = phDel.items.find((it) => it.type === MOTOTRBO_PHONE_UCL_HDR)!;
  check('MOTOTRBO phone delete-all: header head ref cleared to 0 (empty list)',
    phDelHdr.data[8] === 0 && phDelHdr.data[9] === 0 && phDelHdr.data[10] === 0 && phDelHdr.data[11] === 0
    && !phDel.items.some((it) => it.type === MOTOTRBO_PHONE_CONTACT_TYPE));

  // Quik-Call II contact (QCII_UCL_DLL, let type 0x0F9D): field byte0 b0 CALLFORMAT / b1 STRIPPLDPL,
  // QU_RVRTPERS i32 @field+2, QU_TONEATXFRE/QU_TONEBTXFRE u16 @field+6/+8 (Hz×10), QU_QCIISYS i32 @field+42.
  const quLet = new Uint8Array(52); quLet[4] = 0; quLet[5] = 1;
  quLet[6] = 0x03;               // byte0: CALLFORMAT=1 (Long Tone) + STRIPPLDPL=1
  quLet[8] = 0; quLet[9] = 0; quLet[10] = 0xff; quLet[11] = 0xff;  // QU_RVRTPERS Selected
  quLet[12] = (2885 >> 8) & 0xff; quLet[13] = 2885 & 0xff;  // Tone A 288.5 Hz (×10)
  quLet[14] = (2965 >> 8) & 0xff; quLet[15] = 2965 & 0xff;  // Tone B 296.5 Hz (×10)
  quLet[48] = 0x0f; quLet[49] = 0x9e;  // QU_QCIISYS ref 0x0F9E id 0
  for (let i = 0; i < 4; i++) { quLet[16 + i * 2] = 0; quLet[16 + i * 2 + 1] = 'QCII'.charCodeAt(i); }
  const quItems = [uclHdr(MOTOTRBO_QCII_UCL_HDR, MOTOTRBO_QCII_CONTACT_TYPE, 0, 1), { part: 0x80, type: MOTOTRBO_QCII_CONTACT_TYPE, id: 0, data: quLet }];
  const quParsed = trboContactsFromItems(quItems).find((c) => c.kind === 'qcii')! as any;
  check('MOTOTRBO QCII parse: callFormat 1 (Long Tone), stripTones, revert Selected, tones 2885/2965, QCII-sys ref',
    quParsed.callFormat === 1 && quParsed.stripTones === true && quParsed.revertRef === 0x0000ffff
    && quParsed.toneA === 2885 && quParsed.toneB === 2965 && quParsed.qciiSysRef === (((0x0f9e << 16) | 0) >>> 0));
  // edit: flip to Two Tone, clear strip, change tones + revert to a channel; round-trip the bytes.
  const quAdd = trboRebuildContactList(quItems, [
    { itemId: 0, kind: 'qcii', name: 'QCII', callId: 0, callType: 0, callFormat: 0, stripTones: false,
      revertRef: ((0x0ffb << 16) | 5) >>> 0, toneA: 3047, toneB: 3130, qciiSysRef: ((0x0f9e << 16) | 0) >>> 0 }]);
  const quEd = quAdd.items.filter((it) => it.type === MOTOTRBO_QCII_CONTACT_TYPE).find((it) => it.id === 0)!;
  check('MOTOTRBO QCII edit: byte0 Two Tone+no-strip, tones 3047/3130 @field+6/+8, revert channel ref @field+2',
    (quEd.data[6] & 0x03) === 0 && ((quEd.data[12] << 8) | quEd.data[13]) === 3047 && ((quEd.data[14] << 8) | quEd.data[15]) === 3130
    && ((quEd.data[8] << 8) | quEd.data[9]) === 0x0ffb && ((quEd.data[10] << 8) | quEd.data[11]) === 5);

  // Capacity Plus Calls (CAPACITY_PLUS_UCL_DLL, let type 0x0FA2, listEntrySize 42 → let 48 B). Field byte0 (base @6)
  // matches digital: CallType b2 w3, CallRxTone b4, TxMsgAlert b5, RouteType b7 w2. Call ID = 3-byte BE @ field+2
  // (data[8:11]); Name UTF-16BE @ field+6 (data[12:]); Ring Style @ field+38 (data[44]) b3 w4.
  const cpLet = new Uint8Array(48); cpLet[4] = 0; cpLet[5] = 1;
  cpLet[6] = 0x01 | (1 << 6) | (1 << 5) | (1 << 4);  // CallType 1 (Group), RouteType 1, TxMsgAlert 1, CallRxTone 1
  cpLet[8] = 0x01; cpLet[9] = 0x86; cpLet[10] = 0xa0;  // Call ID 100000 (24-bit BE)
  cpLet[44] = 0x03;                                     // Ring Style 3
  for (let i = 0; i < 3; i++) { cpLet[12 + i * 2] = 0; cpLet[12 + i * 2 + 1] = 'CAP'.charCodeAt(i); }  // name "CAP" @field+6
  const cpItems = [uclHdr(MOTOTRBO_CAPPLUS_UCL_HDR, MOTOTRBO_CAPPLUS_CONTACT_TYPE, 0, 1), { part: 0x80, type: MOTOTRBO_CAPPLUS_CONTACT_TYPE, id: 0, data: cpLet }];
  const cpParsed = trboContactsFromItems(cpItems).find((c) => c.kind === 'capplus')! as any;
  check('MOTOTRBO Cap+ Calls parse: name CAP, callId 100000 (3-byte), callType 1, routeType 1, txMsgAlert 1, callRxTone, ring 3',
    cpParsed.name === 'CAP' && cpParsed.callId === 100000 && cpParsed.callType === 1 && cpParsed.routeType === 1
    && cpParsed.txMsgAlertTone === 1 && cpParsed.callRxTone === true && cpParsed.ringType === 3);
  // edit: new name/callId, routeType→2, ring→5; verify the shifted offsets (name @field+6, id 3-byte @field+2, ring @field+38).
  const cpEdR = trboRebuildContactList(cpItems, [
    { itemId: 0, kind: 'capplus', name: 'CP2', callId: 0x0abcde, callType: 1, routeType: 2, ringType: 5, callRxTone: false, txMsgAlertTone: 0 }]);
  const cpEd = cpEdR.items.filter((it) => it.type === MOTOTRBO_CAPPLUS_CONTACT_TYPE).find((it) => it.id === 0)!;
  check('MOTOTRBO Cap+ Calls edit: name/id @ shifted offsets, routeType b7w2, ring @field+38, callType preserved',
    cpEd.data[12] === 0 && cpEd.data[13] === 'C'.charCodeAt(0) && cpEd.data[15] === 'P'.charCodeAt(0)
    && cpEd.data[8] === 0x0a && cpEd.data[9] === 0xbc && cpEd.data[10] === 0xde
    && ((cpEd.data[6] >> 6) & 0x03) === 2 && (cpEd.data[6] & 0x07) === 1 && (cpEd.data[44] & 0x0f) === 5
    && ((cpEd.data[6] >> 4) & 1) === 0 && ((cpEd.data[6] >> 5) & 1) === 0);

  // Telemetry (TEL_CMP 0x1000, 48-byte composite). desc @0 sz32; call @32 / text @36 / channel @44 refs;
  // TGTVIO @40 bitmask; MODETYPE @41 b2 w3; IOCONFIG @42; PULWIDTH @43 (raw×200 ms).
  const telBlk = new Uint8Array(48);
  telBlk[41] = (2 << 2);  // mode = Capacity Plus (2) in b2.w3
  telBlk[42] = 4;         // ioConfig = Send Pulse Command
  telBlk[43] = 5;         // pulse raw 5 → 1000 ms
  telBlk[40] = 1 | 4;     // target VIO 1 + VIO 3
  telBlk[44] = 0x0f; telBlk[45] = 0xfb; telBlk[46] = 0x00; telBlk[47] = 0x07; // channel ref 0x0FFB id 7
  for (let i = 0; i < 2; i++) { telBlk[i * 2] = 0; telBlk[i * 2 + 1] = 'IO'.charCodeAt(i); } // desc "IO"
  const telItems = [{ part: 0x80, type: MOTOTRBO_TELEMETRY_TYPE, id: 3, data: telBlk }];
  const telP = trboTelemetryFromItems(telItems)[0] as any;
  check('MOTOTRBO Telemetry parse: feature by id (VIO 1), desc, mode 2, ioConfig 4, pulse 1000ms, VIO bitmask 5, channel ref',
    telP.feature === 'Telemetry VIO 1' && telP.desc === 'IO' && telP.mode === 2 && telP.ioConfig === 4
    && telP.pulseMs === 1000 && telP.targetVio === 5 && telP.channelRef === (((0x0ffb << 16) | 7) >>> 0));
  const telE = trboApplyTelemetry(telItems, [{ itemId: 3, desc: 'OUT', ioConfig: 1, mode: 1, pulseMs: 3000, targetVio: 2 | 16, callRef: ((0x0fbe << 16) | 2) >>> 0, channelRef: 0x0000ffff }]);
  const tb = telE.find((it) => it.type === MOTOTRBO_TELEMETRY_TYPE)!.data;
  check('MOTOTRBO Telemetry edit: ioConfig/mode/pulse(raw15)/VIO bitmask/call ref/channel Selected written at the right offsets',
    tb[42] === 1 && ((tb[41] >> 2) & 0x07) === 1 && tb[43] === 15 && tb[40] === (2 | 16)
    && ((tb[32] << 8) | tb[33]) === 0x0fbe && ((tb[34] << 8) | tb[35]) === 2
    && tb[44] === 0 && tb[45] === 0 && tb[46] === 0xff && tb[47] === 0xff);
}

// ── MOTOTRBO scan list + RX group list member editing (generic single-chain DLL) ──
{
  // Scan header: prefix [0:8], FTLLISH @[8:12], data @[12:] (pri1 @ +2, name @ +20). RX-group header:
  // name @ +0. Both start empty (FTLLISH None). Build one of each + a channel/contact to reference.
  const scanHdr = (id: number, name: string) => {
    const d = new Uint8Array(68); d[0] = 0; d[1] = 1; d[2] = 0; d[3] = 6; d[4] = 0; d[5] = 0x0f; d[6] = 0; d[7] = 1;
    for (let i = 0; i < name.length; i++) { d[12 + 20 + i * 2] = (name.charCodeAt(i) >> 8) & 0xff; d[12 + 20 + i * 2 + 1] = name.charCodeAt(i) & 0xff; }
    return { part: 0x80, type: MOTOTRBO_SCAN_HDR_TYPE, id, data: d };
  };
  const rgHdr = (id: number, name: string) => {
    const d = new Uint8Array(44); d[0] = 0; d[1] = 1; d[2] = 0; d[3] = 4; d[4] = 0; d[5] = 0x10; d[6] = 0; d[7] = 1;
    for (let i = 0; i < name.length; i++) { d[12 + i * 2] = (name.charCodeAt(i) >> 8) & 0xff; d[12 + i * 2 + 1] = name.charCodeAt(i) & 0xff; }
    return { part: 0x80, type: MOTOTRBO_RXGROUP_HDR_TYPE, id, data: d };
  };
  const chRec = (id: number) => ({ part: 0x80, type: MOTOTRBO_CHANNEL_TYPE, id, data: new Uint8Array(MOTOTRBO_CHANNEL_LEN) });
  const items = [scanHdr(0, 'SL1'), rgHdr(0, 'RG1'), chRec(5), chRec(7)];
  const sig = (a: any[], types: number[]) => a.filter((it) => it.part === 0x80 && types.includes(it.type)).map((it) => `${it.type}:${it.id}:${Array.from(it.data as Uint8Array).join(',')}`).sort().join('|');

  // SCAN: no-op (empty stays empty) byte-identical
  const SCT = [MOTOTRBO_SCAN_HDR_TYPE, MOTOTRBO_SCAN_LET_TYPE];
  check('MOTOTRBO scan empty no-op byte-identical', sig(trboRebuildListMembers(items, MOTOTRBO_SCAN_HDR_TYPE, MOTOTRBO_SCAN_LET_TYPE, MOTOTRBO_SCAN_LET_LEN, MOTOTRBO_CHANNEL_TYPE, new Map()), SCT) === sig(items, SCT));
  // add 2 channels → 2 lets of 12 bytes, header head → first let, parses back 2
  const scAdd = trboRebuildListMembers(items, MOTOTRBO_SCAN_HDR_TYPE, MOTOTRBO_SCAN_LET_TYPE, MOTOTRBO_SCAN_LET_LEN, MOTOTRBO_CHANNEL_TYPE, new Map([[0, [5, 7]]]));
  const scLets = scAdd.filter((it) => it.type === MOTOTRBO_SCAN_LET_TYPE);
  check('MOTOTRBO scan add 2: lets of 12 bytes', scLets.length === 2 && scLets.every((l) => l.data.length === 12));
  check('MOTOTRBO scan add: let ref = channel 0x0FFB record', ((scLets[0].data[6] << 8) | scLets[0].data[7]) === MOTOTRBO_CHANNEL_TYPE);
  check('MOTOTRBO scan add parses back 2 members', trboScanListsFromItems(scAdd).find((s) => s.itemId === 0)!.memberRefs.length === 2);
  // add then empty → byte-identical to the empty start
  check('MOTOTRBO scan add→remove byte-identical', sig(trboRebuildListMembers(scAdd, MOTOTRBO_SCAN_HDR_TYPE, MOTOTRBO_SCAN_LET_TYPE, MOTOTRBO_SCAN_LET_LEN, MOTOTRBO_CHANNEL_TYPE, new Map([[0, []]])), SCT) === sig(items, SCT));
  // scan priorities
  const scPri = trboApplyScanHeaderRefs(items, 0, 5, -1, -1);
  check('MOTOTRBO scan priority1 → channel ref, priority2 None', trboScanListsFromItems(scPri).find((s) => s.itemId === 0)!.priority1Ref === (((MOTOTRBO_CHANNEL_TYPE << 16) | 5) >>> 0) && trboScanListsFromItems(scPri).find((s) => s.itemId === 0)!.priority2Ref === 0);
  // scan rename
  check('MOTOTRBO scan rename', trboScanListsFromItems(trboApplyListName(items, MOTOTRBO_SCAN_HDR_TYPE, 0, 20, 'NEWSL')).find((s) => s.itemId === 0)!.name === 'NEWSL');
  // scan per-list behaviors: default header (zero bytes) decodes to the scale floors …
  const scBase = trboScanListsFromItems(items).find((s) => s.itemId === 0)!;
  check('MOTOTRBO scan behaviors default (PL 0/off/off/50ms/750ms = scale floors)',
    scBase.plType === 0 && scBase.talkback === false && scBase.channelMarker === false && scBase.signalingHoldMs === 50 && scBase.prioritySampleMs === 750);
  // … write PL Type 3 + Talkback+Marker on, 500 ms / 2000 ms → raw bytes at hdr+52/+53/+18, re-parse round-trips
  const scBeh = trboApplyScanHeaderRefs(items, 0, -1, -1, -1,
    { plType: 3, talkback: true, channelMarker: true, signalingHoldMs: 500, prioritySampleMs: 2000 });
  const scBehHdr = scBeh.find((it) => it.type === MOTOTRBO_SCAN_HDR_TYPE && it.id === 0)!.data;
  // OEM-oracle audit 2026-12-22: value = raw × step (Spare-05 raw 20 ⇔ OEM 500 ms, raw 8 ⇔ OEM 2000 ms).
  check('MOTOTRBO scan behaviors raw bytes (b7:6=3 | b5 | b4 @+52 = 0xF0, raw 20 @+53, raw 8 @+18)',
    scBehHdr[12 + 52] === 0xf0 && scBehHdr[12 + 53] === 20 && scBehHdr[12 + 18] === 8);
  const scBehParsed = trboScanListsFromItems(scBeh).find((s) => s.itemId === 0)!;
  check('MOTOTRBO scan behaviors round-trip (PL3/on/on/500ms/2000ms)',
    scBehParsed.plType === 3 && scBehParsed.talkback === true && scBehParsed.channelMarker === true
    && scBehParsed.signalingHoldMs === 500 && scBehParsed.prioritySampleMs === 2000);

  // RX GROUP: add a contact ref (0x0FBE), 12-byte let (HW-observed on XPR 6550; rebuildListMembers also
  // clones the radio's actual let length when one exists), parses back
  const RGT = [MOTOTRBO_RXGROUP_HDR_TYPE, MOTOTRBO_RXGROUP_LET_TYPE];
  const rgAdd = trboRebuildListMembers(items, MOTOTRBO_RXGROUP_HDR_TYPE, MOTOTRBO_RXGROUP_LET_TYPE, MOTOTRBO_RXGROUP_LET_LEN, MOTOTRBO_DIGITAL_CONTACT_TYPE, new Map([[0, [3]]]));
  const rgLet = rgAdd.find((it) => it.type === MOTOTRBO_RXGROUP_LET_TYPE)!;
  check('MOTOTRBO rxgroup add: 12-byte let, ref = 0x0FBE contact', rgLet.data.length === 12 && ((rgLet.data[6] << 8) | rgLet.data[7]) === MOTOTRBO_DIGITAL_CONTACT_TYPE && ((rgLet.data[8] << 8) | rgLet.data[9]) === 3);
  check('MOTOTRBO rxgroup add parses back 1 member', trboRxGroupsFromItems(rgAdd).find((g) => g.itemId === 0)!.memberRefs.length === 1);
  check('MOTOTRBO rxgroup add→remove byte-identical', sig(trboRebuildListMembers(rgAdd, MOTOTRBO_RXGROUP_HDR_TYPE, MOTOTRBO_RXGROUP_LET_TYPE, MOTOTRBO_RXGROUP_LET_LEN, MOTOTRBO_DIGITAL_CONTACT_TYPE, new Map([[0, []]])), RGT) === sig(items, RGT));

  // whole-list add/delete (applyListEdits)
  const addL = trboApplyListEdits(items, MOTOTRBO_RXGROUP_HDR_TYPE, 0, [{ itemId: 0, name: 'RG1' }, { itemId: -1, name: 'RG2' }]);
  const newH = addL.filter((it) => it.type === MOTOTRBO_RXGROUP_HDR_TYPE).find((it) => it.id === 1)!;
  check('MOTOTRBO list add: fresh header id 1, empty FTLLISH, named', newH && newH.data[8] === 0 && newH.data[9] === 0 && newH.data[10] === 0 && newH.data[11] === 0 && trboRxGroupsFromItems(addL).find((g) => g.itemId === 1)!.name === 'RG2');
  check('MOTOTRBO list delete: removing all headers leaves none', trboApplyListEdits(items, MOTOTRBO_RXGROUP_HDR_TYPE, 0, []).filter((it) => it.type === MOTOTRBO_RXGROUP_HDR_TYPE).length === 0);

  // CAPACITY PLUS RX GROUP (CAPPLUS_RX_TG_LIST 0x0FA1/0x0FA0): same machinery; member ref = Cap+ UCL contact 0x0FA2.
  const capRgHdr = (id: number, name: string) => {
    const d = new Uint8Array(44); d[0] = 0; d[1] = 1; d[2] = 0; d[3] = 4; d[4] = 0; d[5] = 0x10; d[6] = 0; d[7] = 1;
    for (let i = 0; i < name.length; i++) { d[12 + i * 2] = (name.charCodeAt(i) >> 8) & 0xff; d[12 + i * 2 + 1] = name.charCodeAt(i) & 0xff; }
    return { part: 0x80, type: MOTOTRBO_CAP_RXGROUP_HDR_TYPE, id, data: d };
  };
  const capItems = [capRgHdr(0, 'CRG1')];
  const CRGT = [MOTOTRBO_CAP_RXGROUP_HDR_TYPE, MOTOTRBO_CAP_RXGROUP_LET_TYPE];
  check('MOTOTRBO cap-rxgroup empty no-op byte-identical', sig(trboRebuildListMembers(capItems, MOTOTRBO_CAP_RXGROUP_HDR_TYPE, MOTOTRBO_CAP_RXGROUP_LET_TYPE, MOTOTRBO_CAP_RXGROUP_LET_LEN, MOTOTRBO_CAPPLUS_CONTACT_TYPE, new Map()), CRGT) === sig(capItems, CRGT));
  const crgAdd = trboRebuildListMembers(capItems, MOTOTRBO_CAP_RXGROUP_HDR_TYPE, MOTOTRBO_CAP_RXGROUP_LET_TYPE, MOTOTRBO_CAP_RXGROUP_LET_LEN, MOTOTRBO_CAPPLUS_CONTACT_TYPE, new Map([[0, [9]]]));
  const crgLet = crgAdd.find((it) => it.type === MOTOTRBO_CAP_RXGROUP_LET_TYPE)!;
  check('MOTOTRBO cap-rxgroup add: 10-byte let, ref = 0x0FA2 Cap+ contact', crgLet.data.length === 10 && ((crgLet.data[6] << 8) | crgLet.data[7]) === MOTOTRBO_CAPPLUS_CONTACT_TYPE && ((crgLet.data[8] << 8) | crgLet.data[9]) === 9);
  check('MOTOTRBO cap-rxgroup add parses back 1 member', trboCapRxGroupsFromItems(crgAdd).find((g) => g.itemId === 0)!.memberRefs.length === 1);
  check('MOTOTRBO cap-rxgroup add→remove byte-identical', sig(trboRebuildListMembers(crgAdd, MOTOTRBO_CAP_RXGROUP_HDR_TYPE, MOTOTRBO_CAP_RXGROUP_LET_TYPE, MOTOTRBO_CAP_RXGROUP_LET_LEN, MOTOTRBO_CAPPLUS_CONTACT_TYPE, new Map([[0, []]])), CRGT) === sig(capItems, CRGT));
  check('MOTOTRBO cap-rxgroup rename @+0', trboCapRxGroupsFromItems(trboApplyListName(capItems, MOTOTRBO_CAP_RXGROUP_HDR_TYPE, 0, 0, 'NEWCRG'))[0].name === 'NEWCRG');
}

// ── MOTOTRBO Roam (ST_SRCH) + Capacity Plus Voice/Data + Sites member/record editing ──
// Same list machinery as scan/RX-group lists; these guard the Roam/Cap+ editable screens (Phase 34).
{
  console.log('\nMOTOTRBO Roam (ST_SRCH 0x0FAA) + Capacity Plus Voice (0x0FA7) + Sites (0x0F81) editing:');
  // Roam header: name SSP_SCANLISTALIAS @ +20, RSSI SSP_RSSITHRFORROAM @ +54 (raw = dBm + 120). Empty FTLLISH.
  const roamHdr = (id: number, name: string) => {
    const d = new Uint8Array(80); d[0] = 0; d[1] = 1; d[2] = 0; d[3] = 6;
    for (let i = 0; i < name.length; i++) { d[12 + 20 + i * 2] = (name.charCodeAt(i) >> 8) & 0xff; d[12 + 20 + i * 2 + 1] = name.charCodeAt(i) & 0xff; }
    return { part: 0x80, type: MOTOTRBO_ROAM_HDR_TYPE, id, data: d };
  };
  // Voice header: alias TP_TRUNKPERALIAS @ +0.
  const voiceHdr = (id: number, name: string) => {
    const d = new Uint8Array(68); d[0] = 0; d[1] = 1; d[2] = 0; d[3] = 6;
    for (let i = 0; i < name.length; i++) { d[12 + i * 2] = (name.charCodeAt(i) >> 8) & 0xff; d[12 + i * 2 + 1] = name.charCodeAt(i) & 0xff; }
    return { part: 0x80, type: MOTOTRBO_VOICE_HDR_TYPE, id, data: d };
  };
  // Site-list header: alias LCPSTLST_ALIAS @ +0, RSSI LCPSTLST_GDSRRITHSHD @ +33.
  const sitesHdr = (id: number, name: string) => {
    const d = new Uint8Array(80); d[0] = 0; d[1] = 1; d[2] = 0; d[3] = 6;
    for (let i = 0; i < name.length; i++) { d[12 + i * 2] = (name.charCodeAt(i) >> 8) & 0xff; d[12 + i * 2 + 1] = name.charCodeAt(i) & 0xff; }
    return { part: 0x80, type: MOTOTRBO_SITES_HDR_TYPE, id, data: d };
  };
  const chRec = (id: number) => ({ part: 0x80, type: MOTOTRBO_CHANNEL_TYPE, id, data: new Uint8Array(MOTOTRBO_CHANNEL_LEN) });
  const items = [roamHdr(0, 'RM1'), voiceHdr(0, 'V1'), sitesHdr(0, 'S1'), chRec(5), chRec(7)];
  const sig = (a: any[], types: number[]) => a.filter((it) => it.part === 0x80 && types.includes(it.type)).map((it) => `${it.type}:${it.id}:${Array.from(it.data as Uint8Array).join(',')}`).sort().join('|');

  // ROAM member editing + RSSI + rename
  const RMT = [MOTOTRBO_ROAM_HDR_TYPE, MOTOTRBO_ROAM_LET_TYPE];
  check('MOTOTRBO roam empty no-op byte-identical', sig(trboRebuildListMembers(items, MOTOTRBO_ROAM_HDR_TYPE, MOTOTRBO_ROAM_LET_TYPE, MOTOTRBO_ROAM_LET_LEN, MOTOTRBO_CHANNEL_TYPE, new Map()), RMT) === sig(items, RMT));
  const rmAdd = trboRebuildListMembers(items, MOTOTRBO_ROAM_HDR_TYPE, MOTOTRBO_ROAM_LET_TYPE, MOTOTRBO_ROAM_LET_LEN, MOTOTRBO_CHANNEL_TYPE, new Map([[0, [5, 7]]]));
  const rmLets = rmAdd.filter((it) => it.type === MOTOTRBO_ROAM_LET_TYPE);
  check('MOTOTRBO roam add 2: lets of 12 bytes, ref = channel 0x0FFB', rmLets.length === 2 && rmLets.every((l) => l.data.length === 12) && ((rmLets[0].data[6] << 8) | rmLets[0].data[7]) === MOTOTRBO_CHANNEL_TYPE);
  check('MOTOTRBO roam add parses back 2 members', trboRoamFromItems(rmAdd).find((l) => l.itemId === 0)!.memberRefs.length === 2);
  check('MOTOTRBO roam add→remove byte-identical', sig(trboRebuildListMembers(rmAdd, MOTOTRBO_ROAM_HDR_TYPE, MOTOTRBO_ROAM_LET_TYPE, MOTOTRBO_ROAM_LET_LEN, MOTOTRBO_CHANNEL_TYPE, new Map([[0, []]])), RMT) === sig(items, RMT));
  const rmRssi = trboApplyRoamHeader(items, 0, -100);
  // OEM Minus120Converter (SSP_RSSITHRFORROAM): raw = dBm + 120 — Spare-05 raw 12 ⇔ OEM −108 (OEM-oracle audit 2026-12-22).
  check('MOTOTRBO roam RSSI −100 → raw 20 @ hdr+54 (dBm+120), parses back', rmRssi.find((it) => it.type === MOTOTRBO_ROAM_HDR_TYPE)!.data[12 + 54] === 20 && trboRoamFromItems(rmRssi)[0].rssiRaw - 120 === -100);
  check('MOTOTRBO roam rename @+20', trboRoamFromItems(trboApplyListName(items, MOTOTRBO_ROAM_HDR_TYPE, 0, 20, 'NEWRM'))[0].name === 'NEWRM');

  // VOICE member editing
  const VCT = [MOTOTRBO_VOICE_HDR_TYPE, MOTOTRBO_VOICE_LET_TYPE];
  check('MOTOTRBO cap-voice empty no-op byte-identical', sig(trboRebuildListMembers(items, MOTOTRBO_VOICE_HDR_TYPE, MOTOTRBO_VOICE_LET_TYPE, MOTOTRBO_VOICE_LET_LEN, MOTOTRBO_CHANNEL_TYPE, new Map()), VCT) === sig(items, VCT));
  const vcAdd = trboRebuildListMembers(items, MOTOTRBO_VOICE_HDR_TYPE, MOTOTRBO_VOICE_LET_TYPE, MOTOTRBO_VOICE_LET_LEN, MOTOTRBO_CHANNEL_TYPE, new Map([[0, [5]]]));
  check('MOTOTRBO cap-voice add parses back 1 member (ref = channel)', trboCapVoiceFromItems(vcAdd).find((l) => l.itemId === 0)!.memberRefs.length === 1 && ((vcAdd.find((it) => it.type === MOTOTRBO_VOICE_LET_TYPE)!.data[6] << 8) | vcAdd.find((it) => it.type === MOTOTRBO_VOICE_LET_TYPE)!.data[7]) === MOTOTRBO_CHANNEL_TYPE);
  check('MOTOTRBO cap-voice add→remove byte-identical', sig(trboRebuildListMembers(vcAdd, MOTOTRBO_VOICE_HDR_TYPE, MOTOTRBO_VOICE_LET_TYPE, MOTOTRBO_VOICE_LET_LEN, MOTOTRBO_CHANNEL_TYPE, new Map([[0, []]])), VCT) === sig(items, VCT));

  // SITES: header name + RSSI, then a full site-row let rebuild
  const SIT = [MOTOTRBO_SITES_HDR_TYPE, MOTOTRBO_SITES_LET_TYPE];
  check('MOTOTRBO sites empty no-op byte-identical', sig(trboRebuildSiteList(items, new Map()), SIT) === sig(items, SIT));
  const shHdr = trboApplySiteListHeader(items, 0, 'HUB', -108);
  check('MOTOTRBO site-list header name + RSSI −108 → raw 12 @ hdr+33 (OEM Minus120Converter)', trboCapSitesFromItems(shHdr)[0].name === 'HUB' && shHdr.find((it) => it.type === MOTOTRBO_SITES_HDR_TYPE)!.data[12 + 33] === 12);
  const siAdd = trboRebuildSiteList(items, new Map([[0, [{ letId: -1, name: 'Site1', siteId: 3, voiceRef: 0x12, dataRef: 0x34, rxGroupRef: 0x56 }]]]));
  const siLet = siAdd.find((it) => it.type === MOTOTRBO_SITES_LET_TYPE)!;
  check('MOTOTRBO site add: 52-byte let', siLet && siLet.data.length === 52);
  const siParsed = trboCapSitesFromItems(siAdd)[0].sites[0];
  check('MOTOTRBO site add parses back (alias/siteId/voice/data/rxgrp refs)', siParsed.name === 'Site1' && siParsed.siteId === 3 && (siParsed.voiceRef & 0xffff) === 0x12 && (siParsed.dataRef & 0xffff) === 0x34 && (siParsed.rxGroupRef & 0xffff) === 0x56);
  check('MOTOTRBO site add→remove byte-identical', sig(trboRebuildSiteList(siAdd, new Map([[0, []]])), SIT) === sig(items, SIT));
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
  // Messages on → the hidden Write + Quick Text submenu bits (byte 9 b0/b1) follow (OEM MENU_WRITESUB_MatrixConverter)
  const out3 = trboApplyMenu(items as any, { MENU_MSG: 1 }).find((x) => x.type === MOTOTRBO_MENU_TYPE)!.data;
  check('MOTOTRBO Menu Messages on → Write/Quick Text bits on (byte 9)', (out3[3] & 0x08) !== 0 && (out3[9] & 0x03) === 0x03);
  // Scan parent (byte 3 b1) follows Scan On/Off | Edit List; the fixture has Scan On/Off on → parent on; switching it off clears it
  const out5 = trboApplyMenu(items as any, { MENU_SCANONOFFSUB: 0 }).find((x) => x.type === MOTOTRBO_MENU_TYPE)!.data;
  const out4 = trboApplyMenu([{ ...items[0], data: out5 }] as any, { MENU_EDITLSTSUB: 1 }).find((x) => x.type === MOTOTRBO_MENU_TYPE)!.data;
  check('MOTOTRBO Menu Scan parent = Scan On/Off | Edit List (OEM MENU_SCAN value setter)', (out5[3] & 0x02) === 0 && (out4[3] & 0x02) !== 0);
  const out6 = trboApplyMenu(items as any, { MENU_OUTSUB: 1 }).find((x) => x.type === MOTOTRBO_MENU_TYPE)!.data;
  check('MOTOTRBO Menu Call Log parent follows Outgoing/Answered/Missed', (out6[3] & 0x20) !== 0 && (out6[10] & 0x04) !== 0);
}

// ── MOTOTRBO General Settings: value scaling + multi-block routing ──
{
  // Synthetic blocks mirroring his real layout (sizes from his codeplug).
  const radcfg = new Uint8Array(372);
  // RC_SIT @94 bits7..4 raw=10 → display 1000+10*500 = 6000 ms
  radcfg[94] = (10 << 4) | (radcfg[94] & 0x0f);
  // RC_ALRTONEVOLOFF @20 whole byte (bits7..0) raw=25 → display -25+25 = 0 dB
  radcfg[20] = 25;
  // RC_TXHGHPWR1 @128 u16 raw=385 → 38.5 W
  radcfg[128] = (385 >> 8) & 0xff; radcfg[129] = 385 & 0xff;
  // Analog Sel-Call block @301/302 = his REAL IMG_0387 codeplug: byte301=0x58 → Call Alert(b6)=1 /
  // Sel Call Encode(b4)=1 / Sel Call Tone(b5)=0=Always / Hang Time(b3:0)=8→4000 ms; byte302=10 → Auto Reset 10 s.
  radcfg[301] = 0x58; radcfg[302] = 10;
  const surc = new Uint8Array(20);  surc[11] = 5;            // SURC_TXTMSGALTTNDUR raw 5 → 5 min
  const txt = new Uint8Array(8);    txt[2] = 16;             // CTMSG_SCANPREAMBLEDUR raw 16 → 960 ms
  const pswd = new Uint8Array(12);                            // PSWD string "1111" UTF-16BE
  for (let i = 0; i < 4; i++) { pswd[i*2] = 0; pswd[i*2+1] = 0x31; }
  const gps = new Uint8Array(12);   gps[1] = 0x01;            // GPS_GPSEN on
  const cnv = new Uint8Array(4);    cnv[0] = 1 << 4;          // CR_MONTYPE byte0 bit4 = 1 (Silent)
  const items = [
    { part: 0x80, type: MOTOTRBO_RADIO_CFG_TYPE, id: 0, data: radcfg },
    { part: 0x80, type: 0x7d, id: 0, data: surc },
    { part: 0x80, type: 0x6b, id: 0, data: txt },
    { part: 0x80, type: 0x7c, id: 0, data: pswd },
    { part: 0x80, type: 0x6f, id: 0, data: gps },
    { part: 0x80, type: 0x26, id: 0, data: cnv },
  ];
  const s = trboSettingsFromItems(items as any);
  const val = (n: string) => s.find((f) => f.name === n)?.value;
  check('MOTOTRBO GenSet RC_SIT raw 10 → 5000 ms (raw×step, OEM oracle)', val('RC_SIT') === 5000);
  check('MOTOTRBO GenSet RC_ALRTONEVOLOFF raw 25 → +25 dB (OEM MicGainConverter signed byte)', val('RC_ALRTONEVOLOFF') === 25);
  check('MOTOTRBO GenSet RC_TXHGHPWR1 raw 385 → 385 (portable: tiered out, OEM shows raw)', val('RC_TXHGHPWR1') === 385);
  check('MOTOTRBO GenSet CTMSG_SCANPREAMBLEDUR raw 16 → 960 ms (TXT_MSG block)', val('CTMSG_SCANPREAMBLEDUR') === 960);
  check('MOTOTRBO GenSet SURC_TXTMSGALTTNDUR reads 5 (SURC block)', val('SURC_TXTMSGALTTNDUR') === 5);
  check('MOTOTRBO GenSet PSWD_PSWDDATA reads "1111" (PSWD block)', val('PSWD_PSWDDATA') === '1111');
  check('MOTOTRBO GenSet GPS_GPSEN reads on (GPS block)', val('GPS_GPSEN') === 1);
  check('MOTOTRBO GenSet CR_MONTYPE reads 1=Silent (CNV_RAD byte0 bit4)', val('CR_MONTYPE') === 1);
  // Analog Sel-Call (OEM IMG_0387) — byte-exact vs his real codeplug
  check('MOTOTRBO GenSet RC_QCIICALLALERTENCODE reads on (byte301 b6)', val('RC_QCIICALLALERTENCODE') === 1);
  check('MOTOTRBO GenSet RC_QCIISELCALLENCODE reads on (byte301 b4)', val('RC_QCIISELCALLENCODE') === 1);
  check('MOTOTRBO GenSet RC_QCIIBASICSELCALL reads 0=Always (byte301 b5, his real codeplug)', val('RC_QCIIBASICSELCALL') === 0);
  check('MOTOTRBO GenSet RC_SECAHTTIMER raw 8 → 4000 ms (byte301 b3:0)', val('RC_SECAHTTIMER') === 4000);
  check('MOTOTRBO GenSet RC_QCIIAUTORESETTIMER reads 10 sec (byte302)', val('RC_QCIIAUTORESETTIMER') === 10);
  // edit Sel Call Tone Always(0) → Pre(1): sets byte301 b5 only
  const wSct = trboApplySettings(items as any, { RC_QCIIBASICSELCALL: 1 }).find((x) => x.type === MOTOTRBO_RADIO_CFG_TYPE)!.data;
  check('MOTOTRBO GenSet RC_QCIIBASICSELCALL Pre sets byte301 b5 only',
    wSct[301] === (radcfg[301] | 0x20) && wSct.every((b, i) => i === 301 || b === radcfg[i]));
  // Radio ID (RC_RADIOID @0xA2) = PACKED BCD, HW-proven 2026-12-19 (his radio 3221581 = 03 22 15 81;
  // spares written BCD 100-104 came up on-air with those IDs). The old binary codec showed 52565377.
  {
    const rid = Uint8Array.prototype.slice.call(radcfg); rid.set([0x03, 0x22, 0x15, 0x81], 0xa2);
    const ritems = [{ part: 0x80, type: MOTOTRBO_RADIO_CFG_TYPE, id: 0, data: rid }, ...items.slice(1)] as any;
    check('MOTOTRBO Radio ID reads BCD 03 22 15 81 → 3221581 (settings)', trboSettingsFromItems(ritems).find((f) => f.name === 'RC_RADIOID')!.value === 3221581);
    check('MOTOTRBO Radio ID reads BCD → 3221581 (Radio Information)', trboRadioConfigFromItems(ritems)!.radioId === 3221581);
    const w102 = trboApplySettings(ritems, { RC_RADIOID: 102 }).find((x: any) => x.type === MOTOTRBO_RADIO_CFG_TYPE)!.data;
    check('MOTOTRBO Radio ID 102 writes BCD 00 00 01 02, nothing else changes',
      w102[0xa2] === 0 && w102[0xa3] === 0 && w102[0xa4] === 0x01 && w102[0xa5] === 0x02 && w102.every((b: number, i: number) => (i >= 0xa2 && i < 0xa6) || b === rid[i]));
    const wNo = trboApplySettings(ritems, { RC_RADIOID: 3221581 }).find((x: any) => x.type === MOTOTRBO_RADIO_CFG_TYPE)!.data;
    check('MOTOTRBO Radio ID no-op write is byte-identical', wNo.every((b: number, i: number) => b === rid[i]));
  }
  // Talk Permit Tone composite: RC_TPTEN(byte1 b5) + RC_ANLGTPTEN(byte254 b1). radcfg starts 0 → None.
  check('MOTOTRBO GenSet RC_GUITPT composite reads 0 (None) when both bits clear', val('RC_GUITPT') === 0);
  // write 3 (Analog and Digital) → sets BOTH bits, reads back 3
  const wT = trboApplySettings(items as any, { RC_GUITPT: 3 }).find((x) => x.type === MOTOTRBO_RADIO_CFG_TYPE)!.data;
  check('MOTOTRBO GenSet RC_GUITPT=3 sets TPTEN(b1 b5)+ANLGTPTEN(b254 b1)', ((wT[1] >> 5) & 1) === 1 && ((wT[254] >> 1) & 1) === 1
    && trboSettingsFromItems([{ part: 0x80, type: MOTOTRBO_RADIO_CFG_TYPE, id: 0, data: wT }, ...items.slice(1)] as any).find((f) => f.name === 'RC_GUITPT')!.value === 3);
  // write 2 (Analog only) → TPTEN clear, ANLGTPTEN set; no other RAD_CFG byte disturbed except 1 & 254
  const wA = trboApplySettings(items as any, { RC_GUITPT: 2 }).find((x) => x.type === MOTOTRBO_RADIO_CFG_TYPE)!.data;
  check('MOTOTRBO GenSet RC_GUITPT=2 (Analog) → TPTEN=0/ANLGTPTEN=1, only bytes 1 & 254 change',
    ((wA[1] >> 5) & 1) === 0 && ((wA[254] >> 1) & 1) === 1 && wA.every((b, i) => i === 1 || i === 254 || b === radcfg[i]));
  // no-op apply (every field at its read value) is byte-identical across every block
  const noop: Record<string, number | string> = {};
  for (const f of s) noop[f.name] = f.value;
  const applied = trboApplySettings(items as any, noop);
  check('MOTOTRBO GenSet no-op apply byte-identical (all blocks)',
    applied.every((it) => { const o = items.find((x) => x.type === it.type)!; return it.data.every((b, i) => b === o.data[i]); }));
  // scaled write round-trip: RC_SIT → 3000 ⇒ raw 3000/500 = 6 (OEM: value = raw × step)
  const w1 = trboApplySettings(items as any, { RC_SIT: 3000 }).find((x) => x.type === MOTOTRBO_RADIO_CFG_TYPE)!.data;
  check('MOTOTRBO GenSet RC_SIT 3000 → raw nibble 6', ((w1[94] >> 4) & 0x0f) === 6);
  check('MOTOTRBO GenSet RC_SIT edit touches only byte 94', w1.every((b, i) => i === 94 || b === radcfg[i]));
  // signed write: -25 dB ⇒ raw 0xE7 (OEM MicGainConverter: value<0 → value+256)
  const w2 = trboApplySettings(items as any, { RC_ALRTONEVOLOFF: -25 }).find((x) => x.type === MOTOTRBO_RADIO_CFG_TYPE)!.data;
  check('MOTOTRBO GenSet RC_ALRTONEVOLOFF -25 dB → raw 0xE7', w2[20] === 0xe7);
  // cross-block routing: editing a SURC field changes ONLY the SURC block, never RAD_CFG
  const out = trboApplySettings(items as any, { SURC_TXTMSGALTTNDUR: 30 });
  const surcOut = out.find((x) => x.type === 0x7d)!.data;
  const cfgOut = out.find((x) => x.type === MOTOTRBO_RADIO_CFG_TYPE)!.data;
  check('MOTOTRBO GenSet SURC edit writes the SURC block', surcOut[11] === 30);
  check('MOTOTRBO GenSet SURC edit leaves RAD_CFG untouched', cfgOut.every((b, i) => b === radcfg[i]));
  // cross-block routing: CR_MONTYPE lives in CNV_RAD (0x26); editing it touches only byte0 bit4 there
  const outM = trboApplySettings(items as any, { CR_MONTYPE: 0 });  // → Open Squelch (clear bit4)
  const cnvOut = outM.find((x) => x.type === 0x26)!.data;
  const cfgOutM = outM.find((x) => x.type === MOTOTRBO_RADIO_CFG_TYPE)!.data;
  check('MOTOTRBO GenSet CR_MONTYPE 0 clears CNV_RAD byte0 bit4', (cnvOut[0] & 0x10) === 0);
  check('MOTOTRBO GenSet CR_MONTYPE edit leaves RAD_CFG untouched', cfgOutM.every((b, i) => b === radcfg[i]));
}

// ── MOTOTRBO Accessories: ACCESSORY_CONNECTOR (0x6d) + RAD_CFG accessory mic gains ──
{
  const acc = new Uint8Array(16); acc[0] = 0x01;            // ACCY_VOLCTRLEN bit0 = Volume Control on
  acc[1] = 2;                                               // ACCY_3RDPPCBLMD = 2 (Data Accessory)
  const radcfg = new Uint8Array(372);
  radcfg[27] = 15;  // RC_EXTANLGFX raw 15 → -30+15 = -15 dB
  radcfg[29] = 16;  // RC_EXTDIGFX raw 16 → -30+16 = -14 dB
  const items = [
    { part: 0x80, type: 0x6d, id: 0, data: acc },
    { part: 0x80, type: MOTOTRBO_RADIO_CFG_TYPE, id: 0, data: radcfg },
  ];
  const s = trboAccessoriesFromItems(items as any);
  const val = (n: string) => s.find((f) => f.name === n)?.value;
  check('MOTOTRBO Accessories Volume Control on (0x6d)', val('ACCY_VOLCTRLEN') === 1);
  check('MOTOTRBO Accessories Cable Type raw 2 → Data Accessory (0x6d byte1)', val('ACCY_3RDPPCBLMD') === 2);
  check('MOTOTRBO Accessories Analog Accessory Mic Gain raw 15 → 15 dB (OEM oracle)', val('RC_EXTANLGFX') === 15);
  check('MOTOTRBO Accessories Digital Accessory Mic Gain raw 16 → 16 dB (OEM oracle)', val('RC_EXTDIGFX') === 16);
  const noop: Record<string, number | string> = {}; for (const f of s) noop[f.name] = f.value;
  const applied = trboApplyAccessories(items as any, noop);
  check('MOTOTRBO Accessories no-op apply byte-identical (both blocks)',
    applied.every((it) => { const o = items.find((x) => x.type === it.type)!; return it.data.every((b, i) => b === o.data[i]); }));
  // edit accessory mic gain → only RAD_CFG byte 27 changes, ACCESSORY_CONNECTOR untouched
  const out = trboApplyAccessories(items as any, { RC_EXTANLGFX: 0 });  // 0 dB → raw 0 (signed byte)
  const cfgOut = out.find((x) => x.type === MOTOTRBO_RADIO_CFG_TYPE)!.data;
  const accOut = out.find((x) => x.type === 0x6d)!.data;
  check('MOTOTRBO Accessories mic-gain 0 dB → raw 0 at byte 27', cfgOut[27] === 0);
  check('MOTOTRBO Accessories mic-gain edit touches only byte 27', cfgOut.every((b, i) => i === 27 || b === radcfg[i]));
  check('MOTOTRBO Accessories mic-gain edit leaves 0x6d untouched', accOut.every((b, i) => b === acc[i]));
  // Volume Control toggle → only 0x6d byte 0 changes
  const out2 = trboApplyAccessories(items as any, { ACCY_VOLCTRLEN: 0 });
  const acc2 = out2.find((x) => x.type === 0x6d)!.data;
  check('MOTOTRBO Accessories Volume Control off touches only 0x6d byte 0',
    acc2[0] === 0 && acc2.every((b, i) => i === 0 || b === acc[i]));
  // GPIO pin direction (AC_GPIOn = 0x6c byte 0 bit n-1, hidden; the OEM GPIO_ValueSetter keeps it in step with the Feature)
  {
    const gc = new Uint8Array(28); gc[0] = 0x00; gc[1] = 0x04; gc[3] = 0x10; gc[7] = 0x40;   // Spare-05's real block head
    const its = [...items, { part: 0x80, type: 0x6c, id: 0, data: gc }];
    const dir = trboAccessoriesFromItems(its as any).find((f) => f.name === 'AC_GPIO3')?.value;
    const o = trboApplyAccessories(its as any, { AC_GPIO3: 1 }).find((x) => x.type === 0x6c)!.data;
    check('MOTOTRBO GPIO Pin #9 direction Output → 0x6c byte 0 bit 2 only', dir === 0 && o[0] === 0x04 && o.every((b, i) => i === 0 || b === gc[i]));
    const tv = trboApplyAccessories(its as any, { AC_GPIO1FS: 41 }).find((x) => x.type === 0x6c)!.data;   // Telemetry VIO 1
    check('MOTOTRBO GPIO Telemetry VIO pin → direction Output (OEM GPIO_Converter, no telemetry storage)', tv[6] === 41 && (tv[0] & 1) === 1);
    const gi = trboApplyAccessories(its as any, { AC_GPIO3FS: 46 }).find((x) => x.type === 0x6c)!.data;   // Generic Input 1
    check('MOTOTRBO GPIO Generic Input pin → direction Input', gi[10] === 46 && (gi[0] & 4) === 0);
  }
  // Cable Type edit → only 0x6d byte 1 changes
  const out3 = trboApplyAccessories(items as any, { ACCY_3RDPPCBLMD: 4 });  // Generic
  const acc3 = out3.find((x) => x.type === 0x6d)!.data;
  check('MOTOTRBO Accessories Cable Type edit touches only 0x6d byte 1',
    acc3[1] === 4 && acc3.every((b, i) => i === 1 || b === acc[i]));
}

// ── MOTOTRBO Control Buttons: CBP (0x19) button assignments + RAD_CFG press-duration timers ──
{
  const cbp = new Uint8Array(32);
  cbp[4] = 132;   // CBP_S1BTNSHORT = High/Low Power
  cbp[5] = 132;   // CBP_S1BTNLONG
  cbp[1] = 135;   // CBP_TOPBTNSHORT = Unassigned
  cbp[0] = 96;    // CBP_TOPBTNBCO (read-only, must be preserved)
  cbp[3] = 96;    // CBP_S1BTNBCO (read-only)
  const radcfg = new Uint8Array(372);
  radcfg[4] = (radcfg[4] & 0xf0) | 1;  // RC_EMSHRTKEYDUR bits3:0 raw 1 → 50 ms
  radcfg[7] = 4;                        // RC_LONGKEYDUR raw 4 → 250+4*250 = 1250 ms
  const items = [
    { part: 0x80, type: MOTOTRBO_CBP_TYPE, id: 0, data: cbp },
    { part: 0x80, type: MOTOTRBO_RADIO_CFG_TYPE, id: 0, data: radcfg },
  ];
  const s = trboControlsFromItems(items as any);
  const val = (n: string) => s.find((f) => f.name === n)?.value;
  check('MOTOTRBO Controls has 22 fields (20 buttons + 2 timers)', s.length === 22);
  check('MOTOTRBO Controls Side Button 1 short = 132 (High/Low Power)', val('CBP_S1BTNSHORT') === 132);
  check('MOTOTRBO Controls Orange short = 135 (Unassigned)', val('CBP_TOPBTNSHORT') === 135);
  check('MOTOTRBO Controls Emergency Short Press raw 1 → 50 ms', val('RC_EMSHRTKEYDUR') === 50);
  check('MOTOTRBO Controls Long Press raw 4 → 1000 ms (OEM oracle)', val('RC_LONGKEYDUR') === 1000);
  const noop: Record<string, number | string> = {}; for (const f of s) noop[f.name] = f.value;
  const applied = trboApplyControls(items as any, noop);
  check('MOTOTRBO Controls no-op apply byte-identical (CBP + RAD_CFG)',
    applied.every((it) => { const o = items.find((x) => x.type === it.type)!; return it.data.every((b, i) => b === o.data[i]); }));
  // edit S1 short → Monitor (129); only CBP byte 4, BCO bytes preserved
  const out = trboApplyControls(items as any, { CBP_S1BTNSHORT: 129 });
  const cbpOut = out.find((x) => x.type === MOTOTRBO_CBP_TYPE)!.data;
  check('MOTOTRBO Controls S1 short edit → byte 4 only', cbpOut[4] === 129 && cbpOut.every((b, i) => i === 4 || b === cbp[i]));
  check('MOTOTRBO Controls S1 edit preserves read-only BCO bytes', cbpOut[0] === 96 && cbpOut[3] === 96);
  // edit long-press duration → 2000 ms (raw 7); only RAD_CFG byte 7
  const out2 = trboApplyControls(items as any, { RC_LONGKEYDUR: 2000 });
  const rcOut = out2.find((x) => x.type === MOTOTRBO_RADIO_CFG_TYPE)!.data;
  check('MOTOTRBO Controls Long Press 2000 ms → raw 8 at byte 7', rcOut[7] === 8);
  check('MOTOTRBO Controls duration edit touches only RAD_CFG byte 7', rcOut.every((b, i) => i === 7 || b === radcfg[i]));
  const cbpUntouched = out2.find((x) => x.type === MOTOTRBO_CBP_TYPE)!.data;
  check('MOTOTRBO Controls duration edit leaves CBP untouched', cbpUntouched.every((b, i) => b === cbp[i]));
}

// ── MOTOTRBO Scan (radio-wide): SCAN_RAD_CMP_TYPE (0x34) — his real 12-byte block ──
{
  // His actual codeplug SCAN_RAD block: 40 08 06 06 00 00 10 03 06 02 00 00
  //   off0 0x40 = Priority Alert(b5)=0 (SC_PSDEFSIGEN/SC_NUIDELEN/SC_NUMPRISAM are NOT CPS-exposed)
  //   off1 Digital Hang Time raw 8 → 500 + 8*500 = 4500 ms ; off9 Analog Hang Time raw 2 → 0 + 2*500 = 1000 ms
  const scan = Uint8Array.from([0x40, 0x08, 0x06, 0x06, 0x00, 0x00, 0x10, 0x03, 0x06, 0x02, 0x00, 0x00]);
  const radcfg = new Uint8Array(372); radcfg[3] = 0x5a;   // unrelated block, must stay untouched
  const items = [
    { part: 0x80, type: MOTOTRBO_SCAN_TYPE, id: 0, data: scan },
    { part: 0x80, type: MOTOTRBO_RADIO_CFG_TYPE, id: 0, data: radcfg },
  ];
  const s = trboScanFromItems(items as any);
  const val = (n: string) => s.find((f) => f.name === n)?.value;
  check('MOTOTRBO Scan exposes exactly the 3 CPS-report fields (a_MATRIX)', s.length === 3);
  check('MOTOTRBO Scan does NOT expose SC_PSDEFSIGEN/NUMPRISAM/NUIDELEN (not in CPS)',
    !s.some((f) => f.name === 'SC_PSDEFSIGEN' || f.name === 'SC_NUMPRISAM' || f.name === 'SC_NUIDELEN'));
  check('MOTOTRBO Scan Priority Alert = 0 (off0 bit5)', val('SC_PSCANALERTEN') === 0);
  check('MOTOTRBO Scan Digital Hang Time raw 8 → 4000 ms (OEM oracle: raw×step)', val('SC_HANGTIME_DIGITAL') === 4000);
  check('MOTOTRBO Scan Analog Hang Time raw 2 → 1000 ms', val('SC_ALGHANGTIME') === 1000);
  const noop: Record<string, number | string> = {}; for (const f of s) noop[f.name] = f.value;
  const applied = trboApplyScan(items as any, noop);
  const scanNoop = applied.find((x) => x.type === MOTOTRBO_SCAN_TYPE)!.data;
  check('MOTOTRBO Scan no-op apply byte-identical', scanNoop.every((b, i) => b === scan[i]));
  // Priority Alert on → only off0 bit5 set
  const out = trboApplyScan(items as any, { SC_PSCANALERTEN: 1 });
  const scanOut = out.find((x) => x.type === MOTOTRBO_SCAN_TYPE)!.data;
  check('MOTOTRBO Scan Priority Alert on sets off0 bit5 only',
    scanOut[0] === (scan[0] | 0x20) && scanOut.every((b, i) => i === 0 || b === scan[i]));
  // Digital Hang Time → 3000 ms → raw 3000/500 = 6 at off1 only
  const out2 = trboApplyScan(items as any, { SC_HANGTIME_DIGITAL: 3000 });
  const scanOut2 = out2.find((x) => x.type === MOTOTRBO_SCAN_TYPE)!.data;
  check('MOTOTRBO Scan Digital Hang Time 3000 ms → raw 6 at off1 only',
    scanOut2[1] === 6 && scanOut2.every((b, i) => i === 1 || b === scan[i]));
  check('MOTOTRBO Scan edit leaves RAD_CFG untouched',
    out2.find((x) => x.type === MOTOTRBO_RADIO_CFG_TYPE)!.data.every((b, i) => b === radcfg[i]));
}

// ── MOTOTRBO Digital Signaling: DIGITAL_SIG_SYS_CMP_TYPE (0xFBD) — his real 60-byte block ──
{
  const ds = new Uint8Array(60);
  ds[0] = 0x05;   // EMRMOT(b0)=1, RMOTDEC(b1)=0, (b2 set = unrelated, must be preserved)
  ds[1] = 2;      // RMOTTXTMR = Remote Monitor Duration (sec) @1, index encoding: display = min+raw*step = 10+2*10 = 30
  ds[3] = 0x0a;   // RDDIS(b1)=1
  ds[50] = 0x36;  // TXSYNCWAKETOT bits3..0 = 6 → 125 + 6*25 = 275 ms
  ds[52] = 0x13;  // TXWAKEMSGLMT bits5..3 = 2 → literal (step1, min1>0) = 2 (its default)
  const items = [{ part: 0x80, type: MOTOTRBO_DIGSIG_TYPE, id: 0, data: ds }];
  const s = trboDigSigFromItems(items as any);
  const val = (n: string) => s.find((f) => f.name === n)?.value;
  check('MOTOTRBO DigSig exposes 6 fields', s.length === 6);
  check('MOTOTRBO DigSig Remote Monitor = 0', val('DSS_RMOTDECEN') === 0);
  check('MOTOTRBO DigSig Emergency Remote Monitor = 1', val('DSS_EMRMOTEN') === 1);
  check('MOTOTRBO DigSig Remote Monitor Duration raw 2 → 30 sec (OEM: MUL×(raw+1)×10, MUL = byte0 b3-2 = 1)', val('DSS_RMOTTXTMR') === 30);
  check('MOTOTRBO DigSig Radio Disable = 1', val('DSS_RDDISDECEN') === 1);
  check('MOTOTRBO DigSig TX Sync Wakeup raw 6 → 150 ms (raw×step)', val('DSS_TXSYNCWAKETOT') === 150);
  check('MOTOTRBO DigSig TX Wakeup Msg Limit raw 2 → 2 (step1 literal)', val('DSS_TXWAKEMSGLMT') === 2);
  const noop: Record<string, number | string> = {}; for (const f of s) noop[f.name] = f.value;
  const applied = trboApplyDigSig(items as any, noop).find((x) => x.type === MOTOTRBO_DIGSIG_TYPE)!.data;
  check('MOTOTRBO DigSig no-op apply byte-identical (preserves off0 bit2)', applied.every((b, i) => b === ds[i]));
  // enable Remote Monitor → only off0 bit1 set
  const out = trboApplyDigSig(items as any, { DSS_RMOTDECEN: 1 }).find((x) => x.type === MOTOTRBO_DIGSIG_TYPE)!.data;
  check('MOTOTRBO DigSig Remote Monitor on sets off0 bit1 only',
    out[0] === (ds[0] | 0x02) && out.every((b, i) => i === 0 || b === ds[i]));
  // edit Remote Monitor Duration → 60 sec: raw = 60/1/10 − 1 = 5 (OEM DSS_RMOTTXTMR_Converter), touches only byte 1
  const outDur = trboApplyDigSig(items as any, { DSS_RMOTTXTMR: 60 }).find((x) => x.type === MOTOTRBO_DIGSIG_TYPE)!.data;
  check('MOTOTRBO DigSig Remote Monitor Duration 60 sec writes raw 5 to byte 1 only (OEM: 20 s → raw 1, read back 30 by the old code)',
    outDur[1] === 5 && outDur.every((b, i) => i === 1 || b === ds[i]));
}

// ── MOTOTRBO Digital Emergency: DIGITAL_ESS_CMP_TYPE (0xFB6) — his real 40-byte block ──
{
  const de = new Uint8Array(40);
  // byte0: AlarmType(b4:3)=0 Disabled, TXInterrupt(b0)=0
  // byte1: HotMic(b7:4)=0 → 10s; Mode(b2:0)=0 Emergency Alarm
  de[6] = 0xf5;   // Impolite(b7:4)=15, Polite(b3:0)=5
  // revert off2..5 = 0 (None); alias off8 UTF-16BE "Sys1"
  const nm = 'Sys1'; for (let i = 0; i < nm.length; i++) { de[8 + i * 2] = 0; de[8 + i * 2 + 1] = nm.charCodeAt(i); }
  // a channel to populate the revert dropdown (itemId 7, name "CH7")
  const chName = 'CH7'; const ch = new Uint8Array(132);
  const items = [{ part: 0x80, type: MOTOTRBO_DIGEMER_TYPE, id: 0, data: de },
                 { part: 0x80, type: MOTOTRBO_CHANNEL_TYPE, id: 7, data: ch }];
  const chans = [{ itemId: 7, name: chName }];
  const s = trboDigEmerFromItems(items as any, chans);
  const row = (n: string) => s.find((f) => f.name === n);
  const val = (n: string) => row(n)?.value;
  check('MOTOTRBO DigEmer exposes 8 fields (7 scalar + Revert Channel)', s.length === 8);
  check('MOTOTRBO DigEmer System Name = Sys1', val('DESS_ALIAS') === 'Sys1');
  check('MOTOTRBO DigEmer Alarm Type = 0 (Disabled)', val('DESS_EMGCYALRMTYPE') === 0);
  check('MOTOTRBO DigEmer Mode = 0 (Emergency Alarm)', val('DESS_EMALRTSEL') === 0);
  check('MOTOTRBO DigEmer TX Interrupt = 0', val('DESS_EMERINT') === 0);
  check('MOTOTRBO DigEmer Hot Mic raw 0 → 10 s', val('DESS_EMHOTMICDUR') === 10);
  check('MOTOTRBO DigEmer Impolite Retries = 15', val('DESS_IMPOLITERETRYNUM') === 15);
  check('MOTOTRBO DigEmer Polite Retries = 5', val('DESS_POLITERETRYNUM') === 5);
  const rev = row('DESS_DIGITEMRVRTPERSIT');
  check('MOTOTRBO DigEmer Revert Channel = None (0)', rev?.value === 0);
  check('MOTOTRBO DigEmer Revert dropdown = None + Selected + channels', !!rev?.options && rev.options.length === 3
    && rev.options[0][1] === 'None' && rev.options[1][1] === 'Selected' && rev.options[2][1] === 'CH7');
  // no-op apply byte-identical
  const noop: Record<string, number | string> = {}; for (const f of s) noop[f.name] = f.value;
  const applied = trboApplyDigEmer(items as any, noop).find((x) => x.type === MOTOTRBO_DIGEMER_TYPE)!.data;
  check('MOTOTRBO DigEmer no-op apply byte-identical', applied.every((b, i) => b === de[i]));
  // set Hot Mic 120 → raw 12 (raw×step); only byte1 top nibble changes
  const o2 = trboApplyDigEmer(items as any, { DESS_EMHOTMICDUR: 120 }).find((x) => x.type === MOTOTRBO_DIGEMER_TYPE)!.data;
  check('MOTOTRBO DigEmer set Hot Mic 120 → raw 12', ((o2[1] >> 4) & 0xf) === 12
    && trboDigEmerFromItems([{ part: 0x80, type: MOTOTRBO_DIGEMER_TYPE, id: 0, data: o2 }] as any).find((f) => f.name === 'DESS_EMHOTMICDUR')!.value === 120);
  // set Revert to CH7 → item ref (0x0FFB<<16)|7 at off2 (BE), only 4 bytes change
  const refVal = (((MOTOTRBO_CHANNEL_TYPE << 16) | 7) >>> 0);
  const o3 = trboApplyDigEmer(items as any, { DESS_DIGITEMRVRTPERSIT: refVal }).find((x) => x.type === MOTOTRBO_DIGEMER_TYPE)!.data;
  check('MOTOTRBO DigEmer Revert=CH7 writes item ref [type:2 BE][id:2 BE]',
    o3[2] === 0x0f && o3[3] === 0xfb && o3[4] === 0x00 && o3[5] === 0x07 && o3.every((b, i) => (i >= 2 && i <= 5) || b === de[i]));
  check('MOTOTRBO DigEmer Revert=CH7 reads back the ref', trboDigEmerFromItems([{ part: 0x80, type: MOTOTRBO_DIGEMER_TYPE, id: 0, data: o3 }] as any, chans).find((f) => f.name === 'DESS_DIGITEMRVRTPERSIT')!.value === refVal);
}

// ── MOTOTRBO Capacity Plus System (ESS): CAPACITY_PLUS_ESS_CMP (0xF9F) — 40-byte block ──
{
  const es = new Uint8Array(40);
  // off0: AlarmType(b4:2)=0 Disabled, TXInterrupt(b0)=0
  // off1: HotMic(b7:4)=0 → 10s; Mode(b2:0)=0 Emergency Alarm
  // off2..5: Contact ref = 0 (None)
  es[6] = 0x05;   // Number of Retries (b3:0) = 5
  const nm = 'Sys1'; for (let i = 0; i < nm.length; i++) { es[8 + i * 2] = 0; es[8 + i * 2 + 1] = nm.charCodeAt(i); }
  // a digital contact to populate the Contact dropdown (itemId 1, name "Call1")
  const items = [{ part: 0x80, type: MOTOTRBO_CAPPLUS_ESS_TYPE, id: 0, data: es }];
  const contacts = [{ itemId: 1, name: 'Call1' }];
  const s = trboCapPlusFromItems(items as any, contacts);
  const row = (n: string) => s.find((f) => f.name === n);
  const val = (n: string) => row(n)?.value;
  check('MOTOTRBO Cap+ ESS exposes 7 fields (6 scalar + Contact)', s.length === 7);
  check('MOTOTRBO Cap+ ESS System Name = Sys1', val('CAPPLUSESS_ALIAS') === 'Sys1');
  check('MOTOTRBO Cap+ ESS Alarm Type = 0 (Disabled)', val('CAPPLUSESS_EMGCYALRMTYPE') === 0);
  check('MOTOTRBO Cap+ ESS Mode = 0 (Emergency Alarm)', val('CAPPLUSESS_EMALRTSEL') === 0);
  check('MOTOTRBO Cap+ ESS TX Interrupt = 0', val('CAPPLUSESS_EMERINT') === 0);
  check('MOTOTRBO Cap+ ESS Hot Mic raw 0 → 10 s', val('CAPPLUSESS_EMHOTMICDUR') === 10);
  check('MOTOTRBO Cap+ ESS Number of Retries = 5', val('CAPPLUSESS_POLITERETRYNUM') === 5);
  const con = row(CAPPLUS_ESS_CONTACT_FIELD);
  check('MOTOTRBO Cap+ ESS Contact = None (0)', con?.value === 0);
  check('MOTOTRBO Cap+ ESS Contact dropdown = None + Call1', !!con?.options && con.options.length === 2
    && con.options[0][1] === 'None' && con.options[1][1] === 'Call1');
  // no-op apply byte-identical
  const noop: Record<string, number | string> = {}; for (const f of s) noop[f.name] = f.value;
  const applied = trboApplyCapPlus(items as any, noop).find((x) => x.type === MOTOTRBO_CAPPLUS_ESS_TYPE)!.data;
  check('MOTOTRBO Cap+ ESS no-op apply byte-identical', applied.every((b, i) => b === es[i]));
  // set Hot Mic 120 → raw 12 (raw×step); only off1 top nibble changes
  const o2 = trboApplyCapPlus(items as any, { CAPPLUSESS_EMHOTMICDUR: 120 }).find((x) => x.type === MOTOTRBO_CAPPLUS_ESS_TYPE)!.data;
  check('MOTOTRBO Cap+ ESS set Hot Mic 120 → raw 12', ((o2[1] >> 4) & 0xf) === 12
    && trboCapPlusFromItems([{ part: 0x80, type: MOTOTRBO_CAPPLUS_ESS_TYPE, id: 0, data: o2 }] as any).find((f) => f.name === 'CAPPLUSESS_EMHOTMICDUR')!.value === 120);
  // set Contact to Call1 → item ref (0x0FBE<<16)|1 at off2 (BE), only 4 bytes change
  const refVal = ((0x0fbe << 16) | 1) >>> 0;
  const o3 = trboApplyCapPlus(items as any, { [CAPPLUS_ESS_CONTACT_FIELD]: refVal }).find((x) => x.type === MOTOTRBO_CAPPLUS_ESS_TYPE)!.data;
  check('MOTOTRBO Cap+ ESS Contact=Call1 writes item ref [type:2 BE][id:2 BE]',
    o3[2] === 0x0f && o3[3] === 0xbe && o3[4] === 0x00 && o3[5] === 0x01 && o3.every((b, i) => (i >= 2 && i <= 5) || b === es[i]));
  check('MOTOTRBO Cap+ ESS Contact=Call1 reads back the ref',
    trboCapPlusFromItems([{ part: 0x80, type: MOTOTRBO_CAPPLUS_ESS_TYPE, id: 0, data: o3 }] as any, contacts).find((f) => f.name === CAPPLUS_ESS_CONTACT_FIELD)!.value === refVal);
}

// ── MOTOTRBO Quik Call II System: QUIK_CALL_II_SYS_CMP (0xF9E) — analog paging/signaling ──
{
  const q = new Uint8Array(48);
  q[0] = 9;              // Long Tone Duration (b7:0 whole byte, literal) = 9 s
  q[1] = 20;             // Pretime raw 20 → 0 + 20*25 = 500 ms
  // off2 b1:0 Sidetone (PTTSTTYPE) = 0 None; off12 b5:4 Call Type = 0 None
  q[4] = 0x0b; q[5] = 0x45;  // Tone A Freq UInt16 BE 0x0B45 = 2885 → 288.5 Hz
  q[13] = 60;            // Limited Patience Timer (literal) = 60 s
  const nm = 'Sys1'; for (let i = 0; i < nm.length; i++) { q[14 + i * 2] = 0; q[14 + i * 2 + 1] = nm.charCodeAt(i); }
  const items = [{ part: 0x80, type: MOTOTRBO_QCII_SYS_TYPE, id: 0, data: q }];
  const s = trboQciiFromItems(items as any);
  const val = (n: string) => s.find((f) => f.name === n)?.value;
  check('MOTOTRBO QCII exposes 12 fields', s.length === 12);
  check('MOTOTRBO QCII Call Format = 0 (A-B)', val('QCIISYS_FORMATTYPE') === 0);
  check('MOTOTRBO QCII Tone A UInt16 2885 → 288.5 Hz', val('QCIISYS_TONEARF') === 288.5);
  check('MOTOTRBO QCII Auto Reset Timer Type = 0 (None)', val('QCIISYS_ARTIMERTYPE') === 0);
  check('MOTOTRBO QCII System Name = Sys1', val('QCIISYS_QCIISYSALIAS') === 'Sys1');
  check('MOTOTRBO QCII Call Type = 0 (None)', val('QCIISYS_CALLTYPE') === 0);
  check('MOTOTRBO QCII Sidetone = 0 (None)', val('QCIISYS_PTTSTTYPE') === 0);
  check('MOTOTRBO QCII Pretime raw 20 → 500 ms', val('QCIISYS_SYSPRETIME') === 500);
  check('MOTOTRBO QCII Long Tone Duration = 9 s', val('QCIISYS_LTONEDURAT') === 9);
  check('MOTOTRBO QCII Limited Patience Timer = 60 s', val('QCIISYS_LTDPTCTIME') === 60);
  // no-op apply byte-identical
  const noop: Record<string, number | string> = {}; for (const f of s) noop[f.name] = f.value;
  const applied = trboApplyQcii(items as any, noop).find((x) => x.type === MOTOTRBO_QCII_SYS_TYPE)!.data;
  check('MOTOTRBO QCII no-op apply byte-identical', applied.every((b, i) => b === q[i]));
  // set Pretime 1000 → raw 40 (off1); reads back
  const o2 = trboApplyQcii(items as any, { QCIISYS_SYSPRETIME: 1000 }).find((x) => x.type === MOTOTRBO_QCII_SYS_TYPE)!.data;
  check('MOTOTRBO QCII set Pretime 1000 → raw 40 at off1', o2[1] === 40
    && trboQciiFromItems([{ part: 0x80, type: MOTOTRBO_QCII_SYS_TYPE, id: 0, data: o2 }] as any).find((f) => f.name === 'QCIISYS_SYSPRETIME')!.value === 1000);
  // set Call Type Selective Call (3) → off12 b5:4 = 3; reads back
  const o3 = trboApplyQcii(items as any, { QCIISYS_CALLTYPE: 3 }).find((x) => x.type === MOTOTRBO_QCII_SYS_TYPE)!.data;
  check('MOTOTRBO QCII Call Type=Selective writes off12 b5:4=3', ((o3[12] >> 4) & 0x3) === 3
    && trboQciiFromItems([{ part: 0x80, type: MOTOTRBO_QCII_SYS_TYPE, id: 0, data: o3 }] as any).find((f) => f.name === 'QCIISYS_CALLTYPE')!.value === 3);
  // set Tone A 2965 Hz → raw 2965 stored UInt16 BE at off4/5 (0x0B95); reads back
  const o4 = trboApplyQcii(items as any, { QCIISYS_TONEARF: 296.5 }).find((x) => x.type === MOTOTRBO_QCII_SYS_TYPE)!.data;
  check('MOTOTRBO QCII set Tone A 296.5 → UInt16 BE 2965 at off4', o4[4] === 0x0b && o4[5] === 0x95
    && trboQciiFromItems([{ part: 0x80, type: MOTOTRBO_QCII_SYS_TYPE, id: 0, data: o4 }] as any).find((f) => f.name === 'QCIISYS_TONEARF')!.value === 296.5);
  // set Call Format=9 (off12 b3:0=9) and Auto Reset=3 (off12 b7:6=3) together; neither disturbs the other or Call Type
  const o5 = trboApplyQcii(items as any, { QCIISYS_FORMATTYPE: 9, QCIISYS_ARTIMERTYPE: 3, QCIISYS_CALLTYPE: 2 }).find((x) => x.type === MOTOTRBO_QCII_SYS_TYPE)!.data;
  check('MOTOTRBO QCII byte12 packs ARTIMER(b7:6)/CALLTYPE(b5:4)/FORMATTYPE(b3:0) w/o collision',
    (o5[12] & 0x0f) === 9 && ((o5[12] >> 4) & 0x3) === 2 && ((o5[12] >> 6) & 0x3) === 3);
}

// ── MOTOTRBO MDC System: MDC_SYS_CMP (0xFCC) — MDC-1200 analog signaling, his sample "Sys1" ──
{
  const m = new Uint8Array(52);
  // off0: PTTIDTYPE(b5:4)=0 None, PTTSTTYPE(b3:2)=1 Short, DOSCRTTYPE(b0)=0 → 0x04
  m[0] = 0x04;
  m[1] = 20;             // Auto Mute Duration raw 20 → 500 ms
  m[2] = 0x00; m[3] = 0x01;   // Primary ID = 0x0001 → "0001"
  m[4] = 0x00; m[5] = 0x10;   // Group ID stored ×16 (OEM BCHSRConverter): 0x0010 → "001"
  m[6] = 4;              // Coast Duration raw 4 → 100 ms
  m[8] = 20;             // Pretime raw 20 → 500 ms
  m[9] = 0x20;           // EMGCYPTTSTEN(b5)=1, EMGCYATYPE(b3:2)=0, EMGCYTYPE(b1:0)=0
  m[11] = 0;             // Fixed Retry Wait Time raw 0 → 0.0 s
  // off12..15: Revert Channel ref = 0 (None)
  m[16] = 0xf5;          // IMPLTRET(b7:4)=15, PLTRET(b3:0)=5
  m[17] = 5;             // Preamble Bit Sync = 5
  const nm = 'Sys1'; for (let i = 0; i < nm.length; i++) { m[20 + i * 2] = 0; m[20 + i * 2 + 1] = nm.charCodeAt(i); }
  const items = [{ part: 0x80, type: MOTOTRBO_MDC_SYS_TYPE, id: 0, data: m }];
  const channels = [{ itemId: 7, name: 'CH7' }];
  const s = trboMdcSysFromItems(items as any, channels);
  const val = (n: string) => s.find((f) => f.name === n)?.value;
  check('MOTOTRBO MDC exposes 17 fields', s.length === 17);
  check('MOTOTRBO MDC System Name = Sys1', val('MDCSYS_MDCSYSALIAS') === 'Sys1');
  check('MOTOTRBO MDC Primary ID = 0001 (hex, 4)', val('MDCSYS_PRMID') === '0001');
  check('MOTOTRBO MDC Group ID = 001 (hex, 3)', val('MDCSYS_GRPID') === '001');
  check('MOTOTRBO MDC PTT ID Type = 0 (None)', val('MDCSYS_PTTIDTYPE') === 0);
  check('MOTOTRBO MDC PTT Sidetone = 1 (Short)', val('MDCSYS_PTTSTTYPE') === 1);
  check('MOTOTRBO MDC Criteria Type = 0', val('MDCSYS_DOSCRTTYPE') === 0);
  check('MOTOTRBO MDC Auto Mute raw 20 → 500 ms', val('MDCSYS_DOSAUTOMUTEDUR') === 500);
  check('MOTOTRBO MDC Coast raw 4 → 100 ms', val('MDCSYS_DOSCOASTDRT') === 100);
  check('MOTOTRBO MDC Pretime raw 20 → 500 ms', val('MDCSYS_PRETIME') === 500);
  check('MOTOTRBO MDC Alarm Type = 0 / Mode = 0', val('MDCSYS_EMGCYATYPE') === 0 && val('MDCSYS_EMGCYTYPE') === 0);
  check('MOTOTRBO MDC Fixed Retry raw 0 → 0', val('MDCSYS_DOSFIXRETRYTIME') === 0);
  check('MOTOTRBO MDC Impolite = 15 / Polite = 5', val('MDCSYS_IMPLTRET') === 15 && val('MDCSYS_PLTRET') === 5);
  check('MOTOTRBO MDC Preamble Bit Sync = 5', val('MDCSYS_PREAMBLETYPE') === 5);
  check('MOTOTRBO MDC Emergency PTT Sidetone = 1', val('MDCSYS_EMGCYPTTSTEN') === 1);
  const rev = s.find((f) => f.name === 'MDCSYS_MDCEMGCYPERS');
  check('MOTOTRBO MDC Revert = None (0) + options None/Selected/CH7', rev?.value === 0
    && !!rev?.options && rev.options.length === 3 && rev.options[0][1] === 'None' && rev.options[1][1] === 'Selected' && rev.options[2][1] === 'CH7');
  // no-op apply byte-identical
  const noop: Record<string, number | string> = {}; for (const f of s) noop[f.name] = f.value;
  const applied = trboApplyMdcSys(items as any, noop).find((x) => x.type === MOTOTRBO_MDC_SYS_TYPE)!.data;
  check('MOTOTRBO MDC no-op apply byte-identical', applied.every((b, i) => b === m[i]));
  // set Primary ID 1A2B → off2/3 = 0x1A 0x2B; reads back
  const o2 = trboApplyMdcSys(items as any, { MDCSYS_PRMID: '1A2B' }).find((x) => x.type === MOTOTRBO_MDC_SYS_TYPE)!.data;
  check('MOTOTRBO MDC set Primary ID 1A2B → 0x1A 0x2B', o2[2] === 0x1a && o2[3] === 0x2b
    && trboMdcSysFromItems([{ part: 0x80, type: MOTOTRBO_MDC_SYS_TYPE, id: 0, data: o2 }] as any).find((f) => f.name === 'MDCSYS_PRMID')!.value === '1A2B');
  // set Pretime 1000 → raw 40 at off8
  const o3 = trboApplyMdcSys(items as any, { MDCSYS_PRETIME: 1000 }).find((x) => x.type === MOTOTRBO_MDC_SYS_TYPE)!.data;
  check('MOTOTRBO MDC set Pretime 1000 → raw 40 at off8', o3[8] === 40);
  // set Revert to CH7 → item ref (0x0FFB<<16)|7 at off12 (BE), reads back
  const ref = (((MOTOTRBO_CHANNEL_TYPE << 16) | 7) >>> 0);
  const o4 = trboApplyMdcSys(items as any, { MDCSYS_MDCEMGCYPERS: ref }).find((x) => x.type === MOTOTRBO_MDC_SYS_TYPE)!.data;
  check('MOTOTRBO MDC Revert=CH7 writes item ref [type:2 BE][id:2 BE] at off12',
    o4[12] === 0x0f && o4[13] === 0xfb && o4[14] === 0x00 && o4[15] === 0x07
    && trboMdcSysFromItems([{ part: 0x80, type: MOTOTRBO_MDC_SYS_TYPE, id: 0, data: o4 }] as any, channels).find((f) => f.name === 'MDCSYS_MDCEMGCYPERS')!.value === ref);

  // Multi-instance (MaxBlockNum=4): targetId addresses the Nth system block. Two MDC systems (id 0 "Sys1",
  // id 1 "Sys2"); reading/writing id 1 must touch ONLY block 1 and leave block 0 byte-identical.
  const m0 = Uint8Array.from(m); const m1 = new Uint8Array(52);
  for (let i = 0; i < 4; i++) { m1[20 + i * 2] = 0; m1[20 + i * 2 + 1] = 'Sys2'.charCodeAt(i); }
  const multi = [{ part: 0x80, type: MOTOTRBO_MDC_SYS_TYPE, id: 0, data: m0 }, { part: 0x80, type: MOTOTRBO_MDC_SYS_TYPE, id: 1, data: m1 }];
  check('MOTOTRBO MDC multi-instance read: targetId 1 reads the 2nd system (Sys2), targetId 0 reads Sys1',
    (trboMdcSysFromItems(multi as any, channels, 1).find((f) => f.name === 'MDCSYS_MDCSYSALIAS')!.value === 'Sys2')
    && (trboMdcSysFromItems(multi as any, channels, 0).find((f) => f.name === 'MDCSYS_MDCSYSALIAS')!.value === 'Sys1'));
  const w1 = trboApplyMdcSys(multi as any, { MDCSYS_PRETIME: 1000 }, 1);
  const blk0 = w1.find((x) => x.id === 0)!.data; const blk1 = w1.find((x) => x.id === 1)!.data;
  check('MOTOTRBO MDC multi-instance write: targetId 1 writes block 1 (Pretime raw 40 @8) and leaves block 0 untouched',
    blk1[8] === 40 && blk0[8] === m0[8] && blk0.every((b, i) => b === m0[i]));
}

// ── MOTOTRBO Phone System: CNV_SYS_CMP_TYPE (0xF88) — his real 56-byte block ──
{
  const ph = new Uint8Array(56);
  ph[1] = 0x05;   // TX Tone Duration raw 5 → 40 + 5*20 = 140 ms (BE u16 off0)
  ph[3] = 0x03;   // TX Tone Interval raw 3 → 100 ms (BE u16 off2)
  for (let i = 5; i < 15; i++) ph[i] = 0xff; ph[5] = 0x0f; ph[10] = 0x0f;  // Deacc(off5)+Acc(off10) = 0F FF… = "0" (Bch)
  ph[19] = 0x01;  // Gateway ID = 1 (BE u32 off16)
  ph[20] = 25;    // Pretime raw 25 → 500 ms
  ph[21] = 8;     // Pause Duration raw 8 → 8*500 = 4000 ms (CS_DTMFPTM @21; HW-proven on Spare-01 = .ctb RC_DTMFPTM 4000)
  const nm = 'Sys1'; for (let i = 0; i < nm.length; i++) ph[22 + i * 2 + 1] = nm.charCodeAt(i);
  const items = [{ part: 0x80, type: MOTOTRBO_PHONE_TYPE, id: 0, data: ph }];
  const s = trboPhoneFromItems(items as any);
  const val = (n: string) => s.find((f) => f.name === n)?.value;
  check('MOTOTRBO Phone exposes 8 CPS fields (incl Pause Duration)', s.length === 8);
  check('MOTOTRBO Phone System Name = Sys1', val('CS_CNVSYSALIAS') === 'Sys1');
  check('MOTOTRBO Phone Gateway ID = 1', val('DTPSYS_PGID') === 1);
  // 0F FF FF FF FF = Bch "0" (a single DTMF digit), NOT empty (empty = FF FF FF FF FF)
  check('MOTOTRBO Phone Access Code Bch 0F.. decodes "0"', val('DTMFCLELL_ACCCODE') === '0'
    && s.find((f) => f.name === 'DTMFCLELL_ACCCODE')!.ftype === 'String');
  check('MOTOTRBO Phone Deaccess Code Bch 0F.. decodes "0"', val('DTMFCLELL_DEACCCODE') === '0');
  check('MOTOTRBO Phone TX Tone Duration raw 5 → 100 ms (OEM oracle: raw×20)', val('DVSLELL_DGTDUR') === 100);
  check('MOTOTRBO Phone TX Tone Interval raw 3 → 60 ms (OEM oracle: raw×20)', val('DVSLELL_ITDGTDL') === 60);
  check('MOTOTRBO Phone Pretime raw 25 → 500 ms', val('DVSLELL_INITDL') === 500);
  check('MOTOTRBO Phone Pause Duration raw 8 → 4000 ms (×500, OEM step 500)', val('CS_DTMFPTM') === 4000);
  const noop: Record<string, number | string> = {}; for (const f of s) noop[f.name] = f.value;
  const applied = trboApplyPhone(items as any, noop).find((x) => x.type === MOTOTRBO_PHONE_TYPE)!.data;
  check('MOTOTRBO Phone no-op apply byte-identical (codes re-encode exactly)', applied.every((b, i) => b === ph[i]));
  // edits round-trip, incl the Bch codes
  const o = trboApplyPhone(items as any, { CS_CNVSYSALIAS: 'PhonePatch', DTPSYS_PGID: 1234, DVSLELL_DGTDUR: 100, DVSLELL_ITDGTDL: 60, DVSLELL_INITDL: 1000, DTMFCLELL_ACCCODE: '123*#P', DTMFCLELL_DEACCCODE: '' }).find((x) => x.type === MOTOTRBO_PHONE_TYPE)!.data;
  const r2 = trboPhoneFromItems([{ part: 0x80, type: MOTOTRBO_PHONE_TYPE, id: 0, data: o }] as any);
  const v2 = (n: string) => r2.find((f) => f.name === n)?.value;
  check('MOTOTRBO Phone scalar edits round-trip', v2('CS_CNVSYSALIAS') === 'PhonePatch' && v2('DTPSYS_PGID') === 1234
    && v2('DVSLELL_DGTDUR') === 100 && v2('DVSLELL_ITDGTDL') === 60 && v2('DVSLELL_INITDL') === 1000);
  check('MOTOTRBO Phone Access Code 123*#P → Bch 12 3A BC FF FF → round-trips',
    o[10] === 0x12 && o[11] === 0x3a && o[12] === 0xbc && o[13] === 0xff && o[14] === 0xff && v2('DTMFCLELL_ACCCODE') === '123*#P');
  check('MOTOTRBO Phone empty Deaccess → FF FF FF FF FF → decodes ""',
    o[5] === 0xff && o[6] === 0xff && o[7] === 0xff && o[8] === 0xff && o[9] === 0xff && v2('DTMFCLELL_DEACCCODE') === '');
  check('MOTOTRBO Phone code-present flags follow the codes (OEM ConSetter): access set → bit4, deaccess cleared → bit5 off',
    (o[4] & 0x10) !== 0 && (o[4] & 0x20) === 0);
}

// ── MOTOTRBO .ctb file import (parseCtbCodeplug) ──
// Synthetic LTD_CODEPLUG XML (no vendor secrets: the AES decode is separate; this guards only the
// XML→payload mapping — enum token→code, ref resolution, identity, import-gap flagging).
{
  const xml = '<LTD_CODEPLUG VERSION="13.01.03">'
    + '<RC_RADIOALIAS>TestRadio</RC_RADIOALIAS><RC_SUBSCRIBERID>7</RC_SUBSCRIBERID><RC_LANGSELECT>en-us</RC_LANGSELECT><RC_CPPASSWORD></RC_CPPASSWORD>'
    + '<DIGITAL_UCL_DLL_TYPE ListID="0"><DU_CALLTYPE>GRPCALL</DU_CALLTYPE><DU_CALLLSTID>9</DU_CALLLSTID><DU_CALLALIAS>TG9</DU_CALLALIAS><DU_RINGTYPE>RINGER3</DU_RINGTYPE><DU_ROUTETYPE>OPTIONBOARD</DU_ROUTETYPE><DU_CALLPRCDTNEN>1</DU_CALLPRCDTNEN><DU_TXTMSGALTTNTP>REPETITIVE</DU_TXTMSGALTTNTP></DIGITAL_UCL_DLL_TYPE>'
    + '<MDC_SYS_CMP_TYPE ListID="0"><MDCSYS_MDCSYSALIAS>MdcSys0</MDCSYS_MDCSYSALIAS></MDC_SYS_CMP_TYPE>'
    + '<MDC_SYS_CMP_TYPE ListID="1"><MDCSYS_MDCSYSALIAS>MdcSys1</MDCSYS_MDCSYSALIAS></MDC_SYS_CMP_TYPE>'
    + '<ENHPRI_CMP_TYPE ListID="0"><ENHPRI_PKEYID>1</ENHPRI_PKEYID><ENHPRI_PKEY>AABBCCDDEE</ENHPRI_PKEY><ENHPRI_PKEYALIAS>Privacy Key1</ENHPRI_PKEYALIAS></ENHPRI_CMP_TYPE>'
    + '<ANALOG_UCL_DLL_TYPE ListID="0"><AU_CALLTYPE>MDCGPCALL</AU_CALLTYPE><AU_CALLLSTID>E001</AU_CALLLSTID><AU_CALLALIAS>AnCall</AU_CALLALIAS><AU_MDCSYS>0</AU_MDCSYS><AU_MDCSYSID>0</AU_MDCSYSID><AU_MDCSYSTYPE>MDC_SYS_CMP_TYPE</AU_MDCSYSTYPE></ANALOG_UCL_DLL_TYPE>'
    + '<QCII_SYS_CMP_TYPE ListID="0"><QCIISYS_QCIISYSALIAS>QcSys0</QCIISYS_QCIISYSALIAS></QCII_SYS_CMP_TYPE>'
    + '<QCII_SYS_CMP_TYPE ListID="1"><QCIISYS_QCIISYSALIAS>QcSys1</QCIISYS_QCIISYSALIAS></QCII_SYS_CMP_TYPE>'
    + '<QCII_UCL_DLL_TYPE ListID="0"><QU_CALLFORMAT>TWO_TONE</QU_CALLFORMAT><QU_STRIPPLDPL>0</QU_STRIPPLDPL><QU_RVRTPERS>0</QU_RVRTPERS><QU_RVRTPERSTYPE>SELECTED</QU_RVRTPERSTYPE><QU_RVRTPERSID>0</QU_RVRTPERSID><QU_TONEATXFRE>288.5</QU_TONEATXFRE><QU_TONEBTXFRE>296.5</QU_TONEBTXFRE><QU_CALLENTRYALIAS>QcCall</QU_CALLENTRYALIAS><QU_QCIISYS>0</QU_QCIISYS><QU_QCIISYSID>0</QU_QCIISYSID><QU_QCIISYSTYPE>QCII_SYS_CMP_TYPE</QU_QCIISYSTYPE></QCII_UCL_DLL_TYPE>'
    + '<CAPACITY_PLUS_UCL_DLL_TYPE ListID="0"><CAPPLUSUCL_CALLALIAS>CapCall</CAPPLUSUCL_CALLALIAS><CAPPLUSUCL_CALLLSTID>100000</CAPPLUSUCL_CALLLSTID><CAPPLUSUCL_CALLTYPE>CAPPLUSGRPCALL</CAPPLUSUCL_CALLTYPE><CAPPLUSUCL_ROUTETYPE>OPTIONBOARD</CAPPLUSUCL_ROUTETYPE><CAPPLUSUCL_CALLPRCDTNEN>1</CAPPLUSUCL_CALLPRCDTNEN><CAPPLUSUCL_RINGTYPE>RINGER3</CAPPLUSUCL_RINGTYPE><CAPPLUSUCL_TXTMSGALTTNTP>REPETITIVE</CAPPLUSUCL_TXTMSGALTTNTP></CAPACITY_PLUS_UCL_DLL_TYPE>'
    + '<TEL_CMP_TYPE ListID="0"><TEL_DESC>VIOa</TEL_DESC><TEL_DUCLITEMTYPE>DIGITAL_UCL_DLL_TYPE</TEL_DUCLITEMTYPE><TEL_DUCLITEMID>0</TEL_DUCLITEMID><TEL_QTXTMSGITEMTYPE>NONE</TEL_QTXTMSGITEMTYPE><TEL_QTXTMSGITEMID>0</TEL_QTXTMSGITEMID><TEL_TGTVIO>VIO1</TEL_TGTVIO><TEL_MODETYPE>DGTLCONV6PT25</TEL_MODETYPE><TEL_IOCONFIG>PULSE</TEL_IOCONFIG><TEL_PULWIDTH>1000</TEL_PULWIDTH><TEL_OTTRPITTYPE>SELECTED</TEL_OTTRPITTYPE><TEL_OTTRPITID>0</TEL_OTTRPITID></TEL_CMP_TYPE>'
    + '<RX_TG_LIST_DLH_TYPE ListID="0"><RXTG_RXTGLISTALIAS>Grp1</RXTG_RXTGLISTALIAS>'
    + '<RX_TG_LIST_DLH_TYPE_FTLLISHTYPE>RX_TG_LIST_DLL_TYPE</RX_TG_LIST_DLH_TYPE_FTLLISHTYPE><RX_TG_LIST_DLH_TYPE_FTLLISHID>0</RX_TG_LIST_DLH_TYPE_FTLLISHID></RX_TG_LIST_DLH_TYPE>'
    + '<RX_TG_LIST_DLL_TYPE ListID="0" ListLetID="0"><RXTG_DGUCLCOMPID>0</RXTG_DGUCLCOMPID><RX_TG_LIST_DLL_TYPE_NTLLISHTYPE>RX_TG_LIST_DLL_TYPE</RX_TG_LIST_DLL_TYPE_NTLLISHTYPE><RX_TG_LIST_DLL_TYPE_NTLLISHID>1</RX_TG_LIST_DLL_TYPE_NTLLISHID></RX_TG_LIST_DLL_TYPE>'
    + '<RX_TG_LIST_DLL_TYPE ListID="0" ListLetID="1"><RXTG_DGUCLCOMPID>0</RXTG_DGUCLCOMPID><RX_TG_LIST_DLL_TYPE_NTLLISHTYPE>NULL</RX_TG_LIST_DLL_TYPE_NTLLISHTYPE><RX_TG_LIST_DLL_TYPE_NTLLISHID>0</RX_TG_LIST_DLL_TYPE_NTLLISHID></RX_TG_LIST_DLL_TYPE>'
    + '<ZN_PER_ASGN_DLH_TYPE ListID="0"><ZP_ZONEALIAS>Zone1</ZP_ZONEALIAS><ZP_ZI>1</ZP_ZI><ZP_ZONETYPE>1</ZP_ZONETYPE>'
    + '<ZN_PER_ASGN_DLH_TYPE_FTLLISHTYPE>ZN_PER_ASGN_DLL_TYPE</ZN_PER_ASGN_DLH_TYPE_FTLLISHTYPE><ZN_PER_ASGN_DLH_TYPE_FTLLISHID>0</ZN_PER_ASGN_DLH_TYPE_FTLLISHID></ZN_PER_ASGN_DLH_TYPE>'
    + '<ZN_PER_ASGN_DLL_TYPE ListID="0" ListLetID="0"><ZP_PERSITID>0</ZP_PERSITID><ZN_PER_ASGN_DLL_TYPE_NTLLISHTYPE>ZN_PER_ASGN_DLL_TYPE</ZN_PER_ASGN_DLL_TYPE_NTLLISHTYPE><ZN_PER_ASGN_DLL_TYPE_NTLLISHID>1</ZN_PER_ASGN_DLL_TYPE_NTLLISHID></ZN_PER_ASGN_DLL_TYPE>'
    + '<ZN_PER_ASGN_DLL_TYPE ListID="0" ListLetID="1"><ZP_PERSITID>1</ZP_PERSITID><ZN_PER_ASGN_DLL_TYPE_NTLLISHTYPE>NULL</ZN_PER_ASGN_DLL_TYPE_NTLLISHTYPE><ZN_PER_ASGN_DLL_TYPE_NTLLISHID>0</ZN_PER_ASGN_DLL_TYPE_NTLLISHID></ZN_PER_ASGN_DLL_TYPE>'
    + '<SCAN_PER_DLH_TYPE ListID="0"><SP_SCANLISTALIAS>ScanA</SP_SCANLISTALIAS>'
    + '<SP_PR1MEMID>0</SP_PR1MEMID><SP_PR2MEMID>0</SP_PR2MEMID><SP_DSGTXMEMID>0</SP_DSGTXMEMID>'
    + '<SP_SCPLTYPE>PRIORNONPRIORCHAN</SP_SCPLTYPE><SP_TLKSCNEN>1</SP_TLKSCNEN><SP_PLLOCKCHMARKEN>1</SP_PLLOCKCHMARKEN><SC_SCANSIGHT>500</SC_SCANSIGHT><SCAN_RAD_TBPRIOSAMP>2000</SCAN_RAD_TBPRIOSAMP>'
    + '<SCAN_PER_DLH_TYPE_FTLLISHTYPE>NULL</SCAN_PER_DLH_TYPE_FTLLISHTYPE><SCAN_PER_DLH_TYPE_FTLLISHID>0</SCAN_PER_DLH_TYPE_FTLLISHID></SCAN_PER_DLH_TYPE>'
    + '<CNV_PER_CMP_TYPE ListID="0"><CP_CNVPERSALIAS>Ch1</CP_CNVPERSALIAS><CP_PERSTYPE>DGTLCONV6PT25</CP_PERSTYPE>'
    + '<CP_RXFREQ>403.025000</CP_RXFREQ><CP_TXFREQ>403.025000</CP_TXFREQ><CP_CHNLBWDTH>STR_12PT5KHZ</CP_CHNLBWDTH>'
    + '<CP_TXPWR>HIGHPWR</CP_TXPWR><CP_COLORCODE>3</CP_COLORCODE><CP_SLTASSGMNT>SLOT2</CP_SLTASSGMNT><CP_TOT>60</CP_TOT>'
    + '<CP_XSQCHTY>CSQ</CP_XSQCHTY><CP_TXSQCHTY>CSQ</CP_TXSQCHTY><CP_TXINHXPLEN>ONCHNNLFREE</CP_TXINHXPLEN>'
    + '<CP_UKPPERSTYPE>DIGITAL_UCL_DLL_TYPE</CP_UKPPERSTYPE><CP_UKPPERSID>0</CP_UKPPERSID>'
    + '<CP_TGLISTITTYPE>RX_TG_LIST_DLH_TYPE</CP_TGLISTITTYPE><CP_TGLISTITID>0</CP_TGLISTITID>'
    + '<CP_SCANPERSLISTITTYPE>SCAN_PER_DLH_TYPE</CP_SCANPERSLISTITTYPE><CP_SCANPERSLISTITID>0</CP_SCANPERSLISTITID>'
    + '<CP_EMSYSITTYPE>NONE</CP_EMSYSITTYPE><CP_PHONESYSITTYPE>NONE</CP_PHONESYSITTYPE><CP_SCHGPSEN>1</CP_SCHGPSEN>'
    + '<CP_ENHCPRVCYITTYPE>ENHPRI_CMP_TYPE</CP_ENHCPRVCYITTYPE><CP_ENHCPRVCYITID>0</CP_ENHCPRVCYITID></CNV_PER_CMP_TYPE>'
    + '<CNV_PER_CMP_TYPE ListID="1"><CP_CNVPERSALIAS>Ch2</CP_CNVPERSALIAS><CP_PERSTYPE>ANLGCONV</CP_PERSTYPE>'
    + '<CP_RXFREQ>146.520000</CP_RXFREQ><CP_TXFREQ>146.520000</CP_TXFREQ><CP_CHNLBWDTH>STR_99KHZ</CP_CHNLBWDTH>'
    + '<CP_TXPWR>HIGHPWR</CP_TXPWR><CP_SLTASSGMNT>SLOT1</CP_SLTASSGMNT></CNV_PER_CMP_TYPE>'
    + '<ONE_TCH_CALL_CMP_TYPE><OTC_CALLTYPE>GRPCALL</OTC_CALLTYPE><OTC_CALLMODETYPE>DGTLCONV6PT25</OTC_CALLMODETYPE><OTC_UCLITEMTYPE>DIGITAL_UCL_DLL_TYPE</OTC_UCLITEMTYPE><OTC_UCLITEMID>0</OTC_UCLITEMID><OTC_TXTMSGITEMID>0</OTC_TXTMSGITEMID></ONE_TCH_CALL_CMP_TYPE>'
    + '<QCK_TXT_MSG_DLL_TYPE ListID="0"><QTMSG_QCKTXTMSG>Hello</QTMSG_QCKTXTMSG></QCK_TXT_MSG_DLL_TYPE>'
    + '<CP_PGK_CMP_TYPE ListID="0"><PGK_KYMDTY>NONE</PGK_KYMDTY><PGK_UCLITEM TypeID="NONE">0</PGK_UCLITEM></CP_PGK_CMP_TYPE>'
    + '<CP_PGK_CMP_TYPE ListID="1"><PGK_KYMDTY>DGTLCONV6PT25</PGK_KYMDTY><PGK_UCLITEM TypeID="DIGITAL_UCL_DLL_TYPE">0</PGK_UCLITEM></CP_PGK_CMP_TYPE>'
    + '<CBP_TOPBTNSHORT>EMERGENCYON</CBP_TOPBTNSHORT><CBP_TOPBTNLONG>PERMMNTR</CBP_TOPBTNLONG><CBP_S1BTNSHORT>TGLMNTRONOFF</CBP_S1BTNSHORT>'
    + '<RC_EMSHRTKEYDUR>100</RC_EMSHRTKEYDUR><RC_LONGKEYDUR>1000</RC_LONGKEYDUR><RC_BEACONINT>60</RC_BEACONINT>'
    + '<RC_DTMFPTM>1000</RC_DTMFPTM>'   // radio-wide RC_DTMFPTM (decoy) — must NOT be taken as the phone Pause Duration
    + '<CNV_SYS_CMP_TYPE><CS_CNVSYSALIAS>Sys1</CS_CNVSYSALIAS><DTPSYS_PGID>1</DTPSYS_PGID><DTMFCLELL_ACCCODE>0</DTMFCLELL_ACCCODE><DTMFCLELL_DEACCCODE>0</DTMFCLELL_DEACCCODE><RC_DTMFPTM>4000</RC_DTMFPTM></CNV_SYS_CMP_TYPE>'
    + '<DVSLELL_DGTDUR Applicable="Enabled">100</DVSLELL_DGTDUR><DVSLELL_DGTDUR_REPEATER Applicable="NA">100</DVSLELL_DGTDUR_REPEATER><DVSLELL_ITDGTDL>60</DVSLELL_ITDGTDL><DVSLELL_INITDL>500</DVSLELL_INITDL>'
    + '<RC_OORIND>STR_DISABLED</RC_OORIND><CR_MONTYPE>OPENSQUELCH</CR_MONTYPE><DESS_EMALRTSEL>EMERALRONLY</DESS_EMALRTSEL><DESS_EMGCYALRMTYPE>STR_DISABLED</DESS_EMGCYALRMTYPE><RC_PRVCYSVCTP>BASICPRVCY</RC_PRVCYSVCTP><ACCY_3RDPPCBLMD>MOTOSTR</ACCY_3RDPPCBLMD>'
    + '</LTD_CODEPLUG>';
  const r = parseCtbCodeplug(xml);
  check('CTB identity (name/id/lang/password)', r.radioName === 'TestRadio' && r.radioId === 7 && r.language === 'en-us' && r.password === null);
  check('CTB 2 channels parsed', r.channelCount === 2 && r.channels!.length === 2);
  const c1 = r.channels![0] as any;
  check('CTB ch1 digital enums (type/bw/pwr/cc/slot/admit/tot)',
    c1.channelType === 1 && c1.bandwidth === 50 && c1.power === 1 && c1.colorCode === 3 && c1.timeslot === 1 && c1.admit === 2 && c1.tot === 60);
  check('CTB ch1 freq + TX contact + RX group resolved', Math.abs(c1.rxMHz - 403.025) < 1e-4 && c1.contactName === 'TG9' && c1.groupListName === 'Grp1');
  check('CTB ch1 scan-list ref + Enhanced GPS + em/phone None',
    c1.scanListRef === (((0x0ff1 << 16) | 0) >>> 0) && c1.enhancedGps === true
    && c1.emSysRef === 0 && c1.phoneSysRef === 0);
  check('CTB ch1 Enhanced Privacy alias ref + key table',
    c1.privacyAliasRef === (((0x0fab << 16) | 0) >>> 0)
    && r.privacyKeys!.length === 1 && (r.privacyKeys![0] as any).keyId === 1
    && (r.privacyKeys![0] as any).key === 'AABBCCDDEE' && (r.privacyKeys![0] as any).name === 'Privacy Key1');
  const c2 = r.channels![1] as any;
  check('CTB ch2 analog (type 0, no refs)', c2.channelType === 0 && c2.contactRef === 0 && c2.groupListRef === 0 && c2.privacyAliasRef === 0);
  check('CTB contacts (digital group id9 + analog + qcii + capplus)', r.contacts!.length === 4
    && (r.contacts![0] as any).kind === 'digital' && (r.contacts![0] as any).callType === 1 /* OEM DU_CALLTYPE GRPCALL */ && (r.contacts![0] as any).callId === 9
    && (r.contacts![1] as any).kind === 'analog'
    && (r.contacts![1] as any).anType === 1 && (r.contacts![1] as any).callId === 0xe001);
  const cp = r.contacts!.find((c: any) => c.kind === 'capplus') as any;
  check('CTB Cap+ Calls contact: name, callId 100000, callType Group(1), route OptionBoard(1), ring 3, rxTone on, alert Repetitive(1)',
    !!cp && cp.name === 'CapCall' && cp.callId === 100000 && cp.callType === 1 && cp.routeType === 1
    && cp.ringType === 3 && cp.callRxTone === true && cp.txMsgAlertTone === 1);
  const tel0 = (r as any).telemetry![0] as any;
  check('CTB telemetry: feature "Telemetry Button 1", desc VIOa, action PULSE(4), mode Digital(1), VIO1(1), pulse 1000ms, call ref 0x0FBE, channel Selected',
    (r as any).telemetry!.length === 1 && tel0.feature === 'Telemetry Button 1' && tel0.desc === 'VIOa'
    && tel0.ioConfig === 4 && tel0.mode === 1 && tel0.targetVio === 1 && tel0.pulseMs === 1000
    && tel0.callRef === (((0x0fbe << 16) | 0) >>> 0) && tel0.channelRef === 0 /* OEM TEL_OTTRPIT_Lov SELECTED = 0 */);
  const qc = r.contacts!.find((c: any) => c.kind === 'qcii') as any;
  check('CTB QCII contact: name, Two Tone, strip off, revert Selected, tones Hz×10 (2885/2965), QCII-sys ref + systems list',
    !!qc && qc.name === 'QcCall' && qc.callFormat === 0 && qc.stripTones === false && qc.revertRef === 0 /* OEM QU_RVRTPERS_Lov SELECTED = 0 */
    && qc.toneA === 2885 && qc.toneB === 2965 && qc.qciiSysRef === (((0x0f9e << 16) | 0) >>> 0)
    && (r as any).qciiSystems!.length === 2 && (r as any).qciiSystems![0].name === 'QcSys0');
  check('CTB digital contact per-contact fields (ring/route/tones)',
    (r.contacts![0] as any).ringType === 3 && (r.contacts![0] as any).routeType === 1
    && (r.contacts![0] as any).callRxTone === true && (r.contacts![0] as any).txMsgAlertTone === 1);
  check('CTB analog (MDC) contact: call id (hex E001), anType, MDC System ref + systems list',
    (r.contacts![1] as any).callId === 0xe001 && (r.contacts![1] as any).anType === 1
    && (r.contacts![1] as any).mdcSysRef === (((0x0fcc << 16) | 0) >>> 0)
    && r.mdcSystems!.length === 2 && (r.mdcSystems![0] as any).name === 'MdcSys0');
  // Multi-system CTB list builders: one full settings set per MDC / QCII system element, with its own name.
  check('CTB multi-system lists: mdcSystemList + qciiSystemList each hold both systems with per-system settings',
    (r as any).mdcSystemList!.length === 2 && (r as any).mdcSystemList![0].name === 'MdcSys0' && (r as any).mdcSystemList![1].name === 'MdcSys1'
    && Array.isArray((r as any).mdcSystemList![1].settings)
    && (r as any).qciiSystemList!.length === 2 && (r as any).qciiSystemList![0].name === 'QcSys0' && (r as any).qciiSystemList![1].name === 'QcSys1');
  check('CTB rxGroup members via FTLLISH/NTLLISH chain (2-let chain walked)',
    r.rxGroups!.length === 1 && (r.rxGroups![0] as any).name === 'Grp1' && (r.rxGroups![0] as any).memberCount === 2);
  check('CTB scan list per-list behaviors (plType/talkback/marker/sig-hold/prio-sample)',
    r.scanLists!.length === 1 && (r.scanLists![0] as any).name === 'ScanA' && (r.scanLists![0] as any).plType === 3
    && (r.scanLists![0] as any).talkback === true && (r.scanLists![0] as any).channelMarker === true
    && (r.scanLists![0] as any).signalingHoldMs === 500 && (r.scanLists![0] as any).prioritySampleMs === 2000);
  check('CTB program keys (key0 None, key1 Digital → contact ref 0x0FBE)',
    r.programKeys!.length === 2 && (r.programKeys![0] as any).mode === 0 && (r.programKeys![0] as any).contactRef === 0
    && (r.programKeys![1] as any).mode === 1 && (r.programKeys![1] as any).contactRef === (((0x0fbe << 16) | 0) >>> 0));
  check('CTB oneTouch(1) + quickText("Hello")', r.oneTouch!.length === 1 && r.quickText!.length === 1 && r.quickText![0] === 'Hello');
  // one-touch Call Mode from OTC_CALLMODETYPE (DGTLCONV6PT25=1=Call), NOT hardcoded 0/None
  // GRPCALL → 1 per OTC_CALLTYPE_Lov (the old expectation 2 enshrined the CONTACT call-type map — audit 2026-12-19).
  check('CTB oneTouch callMode/callType (DGTLCONV6PT25 → 1 Digital, GRPCALL → 1 Group Call)',
    (r.oneTouch![0] as any).callMode === 1 && (r.oneTouch![0] as any).callType === 1);
  check('CTB zone membership via chain (Zone1 → channels [1,2], Pool flagged)',
    r.zones!.length === 1 && (r.zones![0] as any).name === 'Zone1' && !(r.zones![0] as any).isPool
    && JSON.stringify((r.zones![0] as any).channelNumbers) === '[1,2]');
  // unmapped bandwidth token (STR_99KHZ) must fall back to default (50) AND be flagged, never silently guessed
  check('CTB unmapped enum → default + importGap (no silent guess)',
    c2.bandwidth === 50 && r.importGaps!.some((g) => g.includes('STR_99KHZ')));
  // Control Buttons: feature tokens → codes (EMERGENCYON=136, PERMMNTR=176, TGLMNTRONOFF=129) + ms timers; `_REPEATER` sibling skipped
  const cb = (n: string) => (r.controlButtons!.find((x) => (x as any).name === n) as any);
  check('CTB control buttons (token→code + timers)',
    cb('CBP_TOPBTNSHORT').value === 136 && cb('CBP_TOPBTNLONG').value === 176 && cb('CBP_S1BTNSHORT').value === 129
    && cb('RC_EMSHRTKEYDUR').value === 100 && cb('RC_LONGKEYDUR').value === 1000);
  // Phone: 7 fields, logical values direct (no Bch/scale), `_REPEATER` sibling not picked up
  const ph = (n: string) => (r.phone!.find((x) => (x as any).name === n) as any);
  check('CTB phone system (8 fields incl Pause Duration, logical values)',
    r.phone!.length === 8 && ph('CS_CNVSYSALIAS').value === 'Sys1' && ph('DTPSYS_PGID').value === 1
    && ph('DVSLELL_DGTDUR').value === 100 && ph('DVSLELL_ITDGTDL').value === 60 && ph('DVSLELL_INITDL').value === 500
    && ph('CS_DTMFPTM').value === 4000  // the .ctb carries it as RC_DTMFPTM (ms) inside the phone system
    && ph('DTMFCLELL_ACCCODE').value === '0');
  // newly-mapped settings enums must resolve (renderer-grounded codes), not land in importGaps
  const findSetting = (n: string) => [r.settings!, r.accessories!, r.scan!, r.digSig!, r.digEmer!, r.menu!]
    .flat().find((x) => (x as any).name === n) as any;
  check('CTB settings enums resolve (OORIND/MONTYPE/EMALRTSEL/EMGCYALRMTYPE/PRVCYSVCTP/3RDPPCBLMD)',
    findSetting('RC_OORIND').value === 0 && findSetting('CR_MONTYPE').value === 0 && findSetting('DESS_EMALRTSEL').value === 0
    && findSetting('DESS_EMGCYALRMTYPE').value === 0 && findSetting('RC_PRVCYSVCTP').value === 1 && findSetting('ACCY_3RDPPCBLMD').value === 0
    && findSetting('RC_BEACONINT').value === 60
    && !['RC_OORIND', 'CR_MONTYPE', 'DESS_EMALRTSEL', 'DESS_EMGCYALRMTYPE', 'RC_PRVCYSVCTP', 'ACCY_3RDPPCBLMD'].some((n) => r.importGaps!.some((g) => g.includes(n))));
}

// ── MOTOTRBO codeplug integrity (dynamic-size field) ──────────────────────────────────────────────
// Anchor: the owner's real R01.12 XPR 6550 codeplug (42 channels) stored dynamic size = 9818 bytes.
// Reproducing the OEM GetDynamicSize over that codeplug's STRUCTURAL fingerprint (per-type item counts +
// byte totals only — no frequencies/names/ids) must land on 9818 exactly, which validates the formula
// and pins 43 channels at 9948. If this ever drifts, the table/formula regressed — do NOT ship.
{
  console.log('\nMOTOTRBO codeplug integrity (dynamic-size):');
  // [ishType, itemCount, totalBytesAcrossItems] — his 42-channel codeplug.
  const FP42: Array<[number, number, number]> = [
    [10, 1, 372], [11, 1, 8], [12, 1, 48], [24, 1, 68], [25, 1, 32], [38, 1, 4], [40, 1, 12], [41, 1, 344],
    [52, 1, 12], [71, 1, 16], [76, 1, 12], [94, 1, 16], [95, 1, 16], [96, 1, 16], [98, 1, 12], [99, 1, 12],
    [100, 1, 16], [101, 1, 16], [102, 1, 16], [104, 1, 12], [105, 1, 12], [106, 1, 12], [107, 1, 8],
    [108, 1, 28], [109, 1, 16], [111, 1, 12], [114, 1, 68], [115, 1, 36], [116, 1, 44], [117, 1, 16],
    [118, 1, 12], [119, 1, 12], [121, 1, 12], [122, 1, 16], [123, 1, 16], [124, 1, 12], [125, 1, 20],
    [132, 1, 132], [3968, 1, 52], [3969, 1, 48], [3976, 1, 56], [3977, 1, 52], [3980, 10, 80],
    [3997, 1, 52], [3998, 1, 48], [3999, 1, 40], [4000, 1, 12], [4001, 1, 44], [4002, 1, 48], [4005, 1, 48],
    [4007, 1, 44], [4010, 1, 68], [4011, 1, 40], [4014, 2, 264], [4015, 1, 12], [4016, 1, 52], [4017, 6, 96],
    [4021, 1, 44], [4022, 1, 40], [4023, 1, 48], [4024, 1, 48], [4025, 1, 48], [4027, 1, 292], [4029, 1, 60],
    [4030, 1, 52], [4031, 1, 52], [4044, 1, 52], [4081, 1, 68], [4091, 42, 5544], [4092, 5, 240], [4093, 42, 504],
  ];
  const fp42: TrboFingerprint = new Map(FP42.map(([t, c, l]) => [t, { count: c, totalLen: l }]));
  check('MOTOTRBO GetDynamicSize(42ch, exclude privacy/pwd) == 9818 (matches his real radio)',
    trboDynSizeBytes(fp42, false) === 9818);
  check('MOTOTRBO GetDynamicSize(42ch, include privacy/pwd) == 9870 (literal-decompile variant)',
    trboDynSizeBytes(fp42, true) === 9870);

  // His real radio AFTER adding one channel (43 channels) — captured live. Only 4091 grew (42→43,
  // +128 bytes); its records vary in size so totalLen isn't a multiple of count. The correct dynamic
  // size for this codeplug is 9948; the radio still stored the stale 9818 (the corruption).
  const FP43: Array<[number, number, number]> = FP42.map(([t, c, l]): [number, number, number] =>
    t === 4091 ? [t, 43, 5672] : [t, c, l]);
  const fp43: TrboFingerprint = new Map(FP43.map(([t, c, l]) => [t, { count: c, totalLen: l }]));
  check('MOTOTRBO GetDynamicSize(43ch real dump, exclude) == 9948 (the value that SHOULD be stored)',
    trboDynSizeBytes(fp43, false) === 9948);

  // Synthesize items from a fingerprint; distribute any remainder onto the first item so the
  // reconstructed fingerprint is byte-exact even when totalLen isn't a multiple of count.
  const synth = (rows: Array<[number, number, number]>, dynStored: number) => {
    const items: Array<{ part: number; type: number; id: number; data: Buffer }> = [];
    for (const [t, c, total] of rows) {
      const base = Math.floor(total / c);
      for (let i = 0; i < c; i++) {
        const len = i === 0 ? total - base * (c - 1) : base;
        const data = Buffer.alloc(len);
        if (t === 10 && len >= 288) data.writeUInt32BE(dynStored, 284); // RAD_CFG header carries the field
        items.push({ part: 0x80, type: t, id: i, data });
      }
    }
    return items;
  };
  const items42 = synth(FP42, 9818);
  check('MOTOTRBO fingerprint() reproduces 9818 from synthesized items',
    trboDynSizeBytes(trboFingerprint(items42 as any), false) === 9818);
  check('MOTOTRBO detectVariant(valid 42ch) == exclude (false)', trboDetectVariant(items42 as any) === false);

  // The 43-channel codeplug with the stale 9818 still in the header, as a real add leaves it.
  const items43 = synth(FP43, 9818);
  const res = trboApplyDynamicSize(items43 as any, items42 as any); // calibrate off the valid 42ch read
  check('MOTOTRBO applyDynamicSize(43ch) recomputes stale 9818 → 9948',
    !!res && res.changed && res.oldVal === 9818 && res.newVal === 9948 && res.countPrivacyPassword === false);
  const patched = (items43.find((i) => i.type === 10)!.data as Buffer).readUInt32BE(284);
  check('MOTOTRBO applyDynamicSize writes 9948 into item 0x0a [284..287] BE', patched === 9948);

  // REGRESSION (2026-12-17): the 0x000a header is routinely SHARED by reference between the post-edit
  // item set and the cached read (rebuildChannelList passes untouched items through). applyDynamicSize
  // must NOT mutate that buffer in place — doing so moved the diff baseline with it, so the recomputed
  // value diffed as "unchanged" and was NEVER written to the radio. Assert the shared reference's data
  // is left intact and a fresh object carries the new value.
  const shared = synth(FP43, 9818);
  const cachedRef = shared.map((i) => i);                 // same item objects (reference), as the cache holds
  const sharedHdrBefore = shared.find((i) => i.type === 10)!;
  const r2 = trboApplyDynamicSize(shared as any, items42 as any);
  check('MOTOTRBO applyDynamicSize does NOT mutate the shared 0x0a buffer in place (diff-baseline safe)',
    !!r2 && r2.changed &&
    (cachedRef.find((i) => i.type === 10)!.data as Buffer).readUInt32BE(284) === 9818 &&   // cache untouched
    (shared.find((i) => i.type === 10)!.data as Buffer).readUInt32BE(284) === 9948 &&       // array has new value
    shared.find((i) => i.type === 10) !== sharedHdrBefore);                                 // object was swapped
}

// ── MOTOTRBO Enhanced-Privacy (ARC4) key table — applyPrivacyKeys round-trip ──
{
  console.log('\nMOTOTRBO Enhanced-Privacy key table (applyPrivacyKeys):');
  const mkEnh = (id: number, keyId: number, keyHex: string, name: string) => {
    const d = Buffer.alloc(MOTOTRBO_ENHPRI_LEN);
    d[0] = keyId;
    for (let i = 0; i < 5; i++) d[1 + i] = parseInt(keyHex.slice(i * 2, i * 2 + 2) || '0', 16);
    for (let i = 0; i < name.length; i++) { const c = name.charCodeAt(i); d[6 + i * 2] = (c >> 8) & 0xff; d[6 + i * 2 + 1] = c & 0xff; }
    return { part: 0x80, type: MOTOTRBO_ENHPRI_TYPE, id, data: d };
  };
  // Baseline codeplug: one other item + one existing ARC4 key with a real value.
  const base = [{ part: 0x80, type: 10, id: 0, data: Buffer.alloc(300) }, mkEnh(5, 1, '1122334455', 'Key One')];
  const readKeys = trboPrivacyKeysFromItems(base as any);
  check('ENHPRI read: 1 key, value hex 1122334455, not redacted',
    readKeys.length === 1 && readKeys[0].key === '1122334455' && readKeys[0].redacted === false && readKeys[0].name === 'Key One');

  // No-op: feed the exact read back → the 0x0FAB item must be byte-identical (no spurious write).
  const noop = trboApplyPrivacyKeys(base as any, readKeys.map((k) => ({ itemId: k.itemId, keyId: k.keyId, key: k.key, name: k.name })));
  const noopEnh = noop.find((i) => i.type === MOTOTRBO_ENHPRI_TYPE)!;
  check('ENHPRI no-op round-trips byte-identical',
    Buffer.from(noopEnh.data).equals(base[1].data as Buffer) && noop.filter((i) => i.type === MOTOTRBO_ENHPRI_TYPE).length === 1);

  // Redacted preserve: a radio read zeros the value; writing it back blank must KEEP the original bytes.
  const redactedBase = [base[0], mkEnh(5, 1, '0000000000', 'Key One')];
  const rk = trboPrivacyKeysFromItems(redactedBase as any);
  check('ENHPRI read: all-zero value flagged redacted', rk[0].redacted === true);
  const preserved = trboApplyPrivacyKeys(base as any, [{ itemId: 5, keyId: 1, key: '', name: 'Key One' }]);
  const preservedEnh = preserved.find((i) => i.type === MOTOTRBO_ENHPRI_TYPE)!;
  check('ENHPRI blank value on existing key PRESERVES the key bytes (no wipe)',
    Array.from(preservedEnh.data.slice(1, 6)).join(',') === '17,34,51,68,85');

  // Add: a new key (itemId<0) gets a fresh id above existing, +1 item of the right size.
  const added = trboApplyPrivacyKeys(base as any, [
    { itemId: 5, keyId: 1, key: '', name: 'Key One' },
    { itemId: -1, keyId: 2, key: 'AABBCCDDEE', name: 'Key Two' },
  ]);
  const enhItems = added.filter((i) => i.type === MOTOTRBO_ENHPRI_TYPE);
  const newItem = enhItems.find((i) => i.id !== 5)!;
  check('ENHPRI add: +1 key, new id > existing, 40 bytes, value written',
    enhItems.length === 2 && newItem.id === 6 && newItem.data.length === MOTOTRBO_ENHPRI_LEN &&
    Array.from(newItem.data.slice(1, 6)).join(',') === '170,187,204,221,238' && newItem.data[0] === 2);

  // Delete: empty desired set drops every ARC4 key (→ diffed as deletes downstream).
  const cleared = trboApplyPrivacyKeys(base as any, []);
  check('ENHPRI delete-all: no 0x0FAB items remain, other items kept',
    cleared.filter((i) => i.type === MOTOTRBO_ENHPRI_TYPE).length === 0 && cleared.some((i) => i.type === 10));
}

{
  // Live-read items are Node Buffers and Buffer.slice() is a VIEW: an apply that edits a slice in place also edits the
  // radio baseline, and the write diff then drops the edit (Quick Text / One Touch / Prog Buttons, found 2026-12-22).
  {
    const qtB = Buffer.alloc(40); qtB[13] = 0x41;   // "A" @12
    const otB = Buffer.alloc(14), pkB = Buffer.alloc(8);
    const live = [{ part: 0x80, type: 0x0fbb, id: 0, data: qtB }, { part: 0x80, type: 0x0fb1, id: 0, data: otB }, { part: 0x80, type: 0x0f8c, id: 0, data: pkB }];
    const snap = live.map((x) => Buffer.from(x.data));
    trboApplyQuickText(live as any, ['ZZ']);
    check('MOTOTRBO applyQuickText does not mutate Buffer-backed input', live[0].data.equals(snap[0]));
    const ot = trboApplyOneTouch(live as any, [{ slot: 1, callMode: 2, callType: 1, contactRef: 0x0fbe0001, textRef: 0 }]);
    check('MOTOTRBO applyOneTouch does not mutate Buffer-backed input (and does edit the copy)', live[1].data.equals(snap[1]) && !Buffer.from(ot.find((x: any) => x.type === 0x0fb1)!.data).equals(snap[1]));
    const pk = trboApplyProgramKeys(live as any, [{ key: 0, mode: 1, contactRef: 0x0fbe0002 } as any]);
    check('MOTOTRBO applyProgramKeys does not mutate Buffer-backed input (and does edit the copy)', live[2].data.equals(snap[2]) && !Buffer.from(pk.find((x: any) => x.type === 0x0f8c)!.data).equals(snap[2]));
  }
  console.log('\nMOTOTRBO Text Messages / Quick Text (applyQuickText, 0x0FBB):');
  const QT = 0x0fbb;
  // Build a quick-text record: 12-byte list-hdr prefix + UTF-16 BE string region @12 (real Spare-05 item: "I am Hungry" @12;
  // OEM-oracle audit 2026-12-22 — Massi used @18 and dropped the first 3 characters). Record length 218 kept for the checks below.
  const mkQt = (id: number, s: string) => {
    const d = Buffer.alloc(18 + 200);
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); d[12 + i * 2] = (c >> 8) & 0xff; d[12 + i * 2 + 1] = c & 0xff; }
    return { part: 0x80, type: QT, id, data: d };
  };
  const base = [{ part: 0x80, type: 10, id: 0, data: Buffer.alloc(300) }, mkQt(0, 'hello'), mkQt(1, 'world')];
  const read = trboQuickTextFromItems(base as any);
  { const real = Buffer.from('0fbb0001000100000000000000490020'+'0061006d002000480075006e0067007200790000', 'hex');
    check('QT reads the real Spare-05 record "I am Hungry" (string @12)', trboQuickTextFromItems([{ part: 0x80, type: QT, id: 0, data: real }] as any)[0] === 'I am Hungry'); }
  check('QT read: 2 messages in order', read.length === 2 && read[0] === 'hello' && read[1] === 'world');
  // Edit existing text in place — same id, same length, only the string region changes.
  const edited = trboApplyQuickText(base as any, ['HELLO', 'world']);
  const e0 = edited.filter((i) => i.type === QT).sort((a, b) => a.id - b.id);
  check('QT edit: text changed, ids + count + length preserved',
    trboQuickTextFromItems(edited as any).join('|') === 'HELLO|world' && e0.length === 2 && e0[0].id === 0 && e0[0].data.length === 218);
  // Add a 3rd message — clones the template record, fresh id above existing.
  const added = trboApplyQuickText(base as any, ['hello', 'world', 'third']);
  const a = added.filter((i) => i.type === QT).sort((x, y) => x.id - y.id);
  check('QT add: +1 message, new id > existing, same record length, other items kept',
    a.length === 3 && a[2].id === 2 && a[2].data.length === 218 && trboQuickTextFromItems(added as any)[2] === 'third' && added.some((i) => i.type === 10));
  // Delete the middle — blank rows are dropped, remaining re-written.
  const deleted = trboApplyQuickText(base as any, ['hello', '']);
  check('QT delete/blank: blank dropped, 1 message left',
    deleted.filter((i) => i.type === QT).length === 1 && trboQuickTextFromItems(deleted as any).join('|') === 'hello');
  // Clear all.
  const none = trboApplyQuickText(base as any, []);
  check('QT clear-all: no 0x0FBB items, other items kept',
    none.filter((i) => i.type === QT).length === 0 && none.some((i) => i.type === 10));
}

{
  console.log('\nMOTOTRBO Buttons — One Touch (0x0FB1) + Number Key (0x0F8C) write-back:');
  // One Touch: 6 fixed slots, 24-byte records. d[0] = callMode<<3|callType (bits7:6 preserved); ref@2, text@6.
  const mkOt = (id: number, b0: number) => { const d = Buffer.alloc(24); d[0] = b0; return { part: 0x80, type: MOTOTRBO_ONETOUCH_TYPE, id, data: d }; };
  const otBase = [{ part: 0x80, type: 10, id: 0, data: Buffer.alloc(8) }, mkOt(0, 0xc0), mkOt(1, 0)];
  const otRead = trboOneTouchFromItems(otBase as any);
  check('OT read: 2 slots, bits7:6 ignored in decode', otRead.length === 2 && otRead[0].slot === 1 && otRead[0].callMode === 0);
  const otEd = trboApplyOneTouch(otBase as any, [{ slot: 1, callMode: 1, callType: 2, contactRef: 0x0fbe0003, textRef: 0x0fbb0001 }]);
  const o0 = otEd.find((i) => i.type === MOTOTRBO_ONETOUCH_TYPE && i.id === 0)!;
  check('OT edit: d[0] packs mode/type, preserves bits7:6, refs written',
    o0.data[0] === (0xc0 | (1 << 3) | 2) && ((o0.data[2] << 24 | o0.data[3] << 16 | o0.data[4] << 8 | o0.data[5]) >>> 0) === 0x0fbe0003);
  const otNoop = trboApplyOneTouch(otBase as any, otRead.map((s) => ({ ...s })));
  check('OT no-op round-trips byte-identical',
    Buffer.from(otNoop.find((i) => i.type === MOTOTRBO_ONETOUCH_TYPE && i.id === 1)!.data).equals(otBase[2].data as Buffer));
  // Number Key: 10 fixed keys, 12-byte records. d[0] bits1:0 = mode (other bits preserved); ref@4.
  const mkPk = (id: number, b0: number) => { const d = Buffer.alloc(12); d[0] = b0; return { part: 0x80, type: MOTOTRBO_PGK_TYPE, id, data: d }; };
  const pkBase = [{ part: 0x80, type: 10, id: 0, data: Buffer.alloc(8) }, mkPk(0, 0xf0), mkPk(5, 0)];
  const pkRead = trboProgramKeysFromItems(pkBase as any);
  check('NK read: mode = bits1:0', pkRead.length === 2 && pkRead[0].key === 0 && pkRead[0].mode === 0);
  const pkEd = trboApplyProgramKeys(pkBase as any, [{ key: 0, mode: 1, contactRef: 0x0fbe0007 }]);
  const p0 = pkEd.find((i) => i.type === MOTOTRBO_PGK_TYPE && i.id === 0)!;
  check('NK edit: mode in bits1:0 (other bits preserved), ref@4',
    p0.data[0] === (0xf0 | 1) && ((p0.data[4] << 24 | p0.data[5] << 16 | p0.data[6] << 8 | p0.data[7]) >>> 0) === 0x0fbe0007);
}

{
  console.log('\nMOTOTRBO .ctb contact id = ListLetID (channel/RX-group ref resolution):');
  // In a .ctb the contact's ListID is the LIST's id (0 for the single global contact list); the id other
  // records reference it by is ListLetID. Keying contacts on ListID collides every contact at 0 → a channel's
  // CP_UKPPERSID shows "#19" instead of the talkgroup name. This guards the ListLetID fix.
  const xml = '<LTD_CODEPLUG VERSION="13.01.03">'
    + '<DIGITAL_UCL_DLL_TYPE ListID="0" ListLetID="14"><DU_CALLTYPE>GRPCALL</DU_CALLTYPE><DU_CALLLSTID>3151</DU_CALLLSTID><DU_CALLALIAS>VA STATEWIDE</DU_CALLALIAS></DIGITAL_UCL_DLL_TYPE>'
    + '<DIGITAL_UCL_DLL_TYPE ListID="0" ListLetID="19"><DU_CALLTYPE>GRPCALL</DU_CALLTYPE><DU_CALLLSTID>27502</DU_CALLLSTID><DU_CALLALIAS>TAC B</DU_CALLALIAS></DIGITAL_UCL_DLL_TYPE>'
    + '<CNV_PER_CMP_TYPE ListID="0"><CP_CNVPERSALIAS>ChA</CP_CNVPERSALIAS><CP_PERSTYPE>DGTLCONV6PT25</CP_PERSTYPE>'
    + '<CP_RXFREQ>403.025000</CP_RXFREQ><CP_TXFREQ>403.025000</CP_TXFREQ>'
    + '<CP_UKPPERSTYPE>DIGITAL_UCL_DLL_TYPE</CP_UKPPERSTYPE><CP_UKPPERSID>19</CP_UKPPERSID></CNV_PER_CMP_TYPE>'
    + '</LTD_CODEPLUG>';
  const r = parseCtbCodeplug(xml);
  const digs = ((r.contacts ?? []) as any[]).filter((c) => c.kind === 'digital');
  check('CTB contacts keyed by ListLetID (14 & 19, not colliding at 0)',
    digs.length === 2 && digs.some((c) => c.itemId === 14 && c.name === 'VA STATEWIDE')
    && digs.some((c) => c.itemId === 19 && c.name === 'TAC B'));
  const ch = ((r.channels ?? []) as any[])[0];
  check('CTB channel TX contact resolves by ListLetID (name "TAC B", not "#19")',
    !!ch && ch.contactName === 'TAC B' && ch.contactRef === (((0x0fbe << 16) | 19) >>> 0));
}

{
  console.log('\nMOTOTRBO Device Features (Codeplug Feature Set / CFS_ entitlements):');
  // The OEM Device Information ▸ Device Features table (IMG_0438): CFS_ nodes rendered applicable-only, in
  // report order, with OEM DLL labels + status strings. Models the sample XPR6550 (conventional) codeplug.
  const mk = (name: string, value: string, applicable: string) => ({ name, value, applicable });
  // A conventional XPR6550's CFS set (verbatim from the decrypted Sample_XPR6550 .ctb).
  const sample = [
    mk('CFS_DIGITAL', 'FREE', 'Enabled'), mk('CFS_IPSITECON', 'FREE', 'Enabled'),
    mk('CFS_CAPPLUS', 'FREE', 'Enabled'), mk('CFS_ENHPRIVACY', 'FREE', 'Enabled'),
    mk('CFS_TRANSINT', 'FREE', 'Enabled'), mk('CFS_DMM', 'CFS_DISABLED', 'NA'),
    mk('CFS_LCP', 'FREE', 'Enabled'), mk('CFS_NEPTUNE', 'CFS_DISABLED', 'Enabled'),
    mk('CFS_CONNECT_PLUS_MANDOWN', 'CFS_DISABLED', 'Enabled'), mk('CFS_PDT', 'CFS_DISABLED', 'NA'),
    mk('CFS_DIGITALVOTING', 'CFS_DISABLED', 'NA'),
  ];
  const df = buildDeviceFeatures(sample);
  check('DevFeat: NA rows excluded (8 applicable of 11)', df.length === 8);
  check('DevFeat: order = Digital→IPSC/CapSS/EnhPriv/TxInt/CapMS, Connect Plus→Mandown',
    df.map((x) => x.name).join(',') ===
    'CFS_DIGITAL,CFS_IPSITECON,CFS_CAPPLUS,CFS_ENHPRIVACY,CFS_TRANSINT,CFS_LCP,CFS_NEPTUNE,CFS_CONNECT_PLUS_MANDOWN');
  // OEM IMG_0430: Digital, Connect Plus and Connect Plus Mandown are top-level rows; the rest are "- " sub-rows.
  check('DevFeat: top-level rows = Digital, Connect Plus, Connect Plus Mandown (OEM IMG_0430)',
    df.filter((x) => x.header).map((x) => x.name).join(',') === 'CFS_DIGITAL,CFS_NEPTUNE,CFS_CONNECT_PLUS_MANDOWN');
  check('DevFeat: labels from OEM DLL (IP Site Connect / Capacity Plus - Multi-Site)',
    df.find((x) => x.name === 'CFS_IPSITECON')!.label === 'IP Site Connect' &&
    df.find((x) => x.name === 'CFS_LCP')!.label === 'Capacity Plus - Multi-Site');
  check('DevFeat: status FREE→"Free", CFS_DISABLED→"Available for Purchase"',
    df.find((x) => x.name === 'CFS_IPSITECON')!.status === 'Free' &&
    df.find((x) => x.name === 'CFS_CONNECT_PLUS_MANDOWN')!.status === 'Available for Purchase');
  check('DevFeat: CFS_ENABLED token → "Purchased"',
    buildDeviceFeatures([mk('CFS_IPSITECON', 'CFS_ENABLED', 'Enabled')])[0].status === 'Purchased');
  check('DevFeat: every ordered CFS node has an OEM label',
    CFS_FEATURE_ORDER.every((n) => typeof CFS_LABELS[n] === 'string' && CFS_LABELS[n].length > 0));
  check('DevFeat: empty codeplug → no rows (honest live-read posture)', buildDeviceFeatures([]).length === 0);
}

// ── MOTOTRBO radio-to-radio clone (mototrbo_clone.ts) — synthetic fixtures, HW-proven path ──
{
  const mkCfg = (name: string, id: number, pwd = 0) => {
    const d = new Uint8Array(372); d.set(cloneEncName(name), 0x82); d.set(cloneEncId(id), 0xa2); d[0x6d] = pwd; d[5] = 0x11; return d;
  };
  const key = (id: number, fill: number) => { const d = new Uint8Array(40); d[0] = id; d.fill(fill, 1, 6); return { part: 0x80, type: 0x0fab, id, data: d }; };
  const ch = { part: 0x80, type: 0x0ffb, id: 1, data: new Uint8Array(132).fill(7) };
  const src = [{ part: 0x80, type: 0x000a, id: 0, data: mkCfg('Massimo', 3221581) }, ch, key(1, 0xff), key(2, 0xff)] as any;
  const tgt = [{ part: 0x80, type: 0x000a, id: 0, data: mkCfg('', 1, 0x31) }, key(1, 0xff), key(2, 0xff), { part: 0x80, type: 0x0ffb, id: 9, data: new Uint8Array(132) }] as any;
  check('clone: Radio ID BCD 102 → 00 00 01 02', [...cloneEncId(102)].join(',') === '0,0,1,2');
  check('clone: Radio ID BCD 3221581 → 03 22 15 81', [...cloneEncId(3221581)].join(',') === '3,34,21,129');
  const b = cloneBuild(src, tgt, 'Spare-05', 105);
  check('clone: builds clean', b.problems.length === 0);
  check('clone: target gets its OWN name + ID', b.after?.name === 'Spare-05' && b.after?.id === 105);
  check('clone: target CPS password kept', b.result.find((x: any) => x.type === 0x000a)!.data[0x6d] === 0x31);
  check('clone: settings bytes copied from source', b.result.find((x: any) => x.type === 0x000a)!.data[5] === 0x11);
  check('clone: matching key slots kept from target, not rewritten', b.keptTargetKeySlots && !b.overwrites.some((x: any) => x.type === 0x0fab) && !b.creates.some((x: any) => x.type === 0x0fab));
  check('clone: source channel created, target-only channel deleted', b.creates.some((x: any) => x.type === 0x0ffb && x.id === 1) && b.deletes.some((x: any) => x.type === 0x0ffb && x.id === 9));
  check('clone: only part 0x80 touched', [...b.creates, ...b.overwrites, ...b.deletes].every((x: any) => x.part === 0x80));
  const tgtNoKeys = tgt.filter((x: any) => x.type !== 0x0fab);
  const b2 = cloneBuild(src, tgtNoKeys, 'Spare-06', 106);
  check('clone: target without key slots gets the source slots (so channel refs resolve)', !b2.keptTargetKeySlots && b2.creates.filter((x: any) => x.type === 0x0fab).length === 2);
  check('clone: REFUSES when the connected radio is the source', cloneBuild(src, src, 'Spare-07', 107).problems.some((p: string) => p.includes('source radio')));
  check('clone: REFUSES a duplicate of the source Radio ID', cloneBuild(src, tgt, 'X', 3221581).problems.length > 0);
  const tgtOther = [{ part: 0x80, type: 0x000a, id: 0, data: new Uint8Array(300) }] as any;
  check('clone: REFUSES a different model/firmware (config size mismatch)', cloneBuild(src, tgtOther, 'X', 108).problems.some((p: string) => p.includes('different model')));
  check('clone: REFUSES empty name / out-of-range ID', cloneBuild(src, tgt, '', 109).problems.length > 0 && cloneBuild(src, tgt, 'X', 0).problems.length > 0);
}

// ── MOTOTRBO privacy key loading (mototrbo_privacy.ts) — HW-proven delete→create method ──
// (Synthetic dummy key values only — never real keys in this public repo.)
{
  const slot = (id: number, keyId: number, fill: number) => { const d = Buffer.alloc(40); d[0] = keyId; d.fill(fill, 1, 6); return { part: 0x80, type: 0x0fab, id, data: d }; };
  const ch = { part: 0x80, type: 0x0ffb, id: 1, data: Buffer.alloc(132, 3) };
  const saved = new Map<number, string>([[1, 'AABBCCDDEE'], [2, '0123456789']]);
  const p = pkPlan([], [slot(0, 1, 0xff), ch] as any, [], saved);
  check('keys: a key-slot overwrite becomes delete→create', p.recreate.length === 1 && !p.overwrites.some((x: any) => x.type === 0x0fab));
  check('keys: hidden value filled from saved key (Bch = raw hex nibbles)', Buffer.from(p.recreate[0].data).subarray(1, 6).toString('hex').toUpperCase() === 'AABBCCDDEE');
  check('keys: non-key overwrites pass through untouched', p.overwrites.length === 1 && p.overwrites[0].type === 0x0ffb);
  const typed = slot(1, 2, 0); typed.data.set([0x11, 0x22, 0x33, 0x44, 0x55], 1);
  check('keys: a typed value wins over the saved one', Buffer.from(pkPlan([], [typed] as any, [], saved).recreate[0].data).subarray(1, 6).toString('hex') === '1122334455');
  const pm = pkPlan([], [slot(2, 9, 0xff)] as any, [], saved);
  check('keys: unknown hidden value is REPORTED missing, never guessed', pm.missing.length === 1 && pm.missing[0] === 9);
  check('keys: all-00 also counts as hidden', pkHidden(slot(0, 1, 0).data) && pkHidden(slot(0, 1, 0xff).data) && !pkHidden(typed.data));
  const pc = pkPlan([slot(5, 2, 0xff)] as any, [], [], saved);
  check('keys: a new slot gets its saved key', Buffer.from(pc.creates[0].data).subarray(1, 6).toString('hex').toUpperCase() === '0123456789' && pc.recreate.length === 0);
  const f = pkFill([slot(0, 1, 0xff), slot(1, 2, 0xff), slot(2, 3, 0xff), ch] as any, saved);
  check('keys: fillKeySlots fills what it knows, counts slots', f.filled === 2 && f.total === 3);
  const mkCfg = (name: string, id: number) => { const d = Buffer.alloc(372); d.set(cloneEncName(name), 0x82); d.set(cloneEncId(id), 0xa2); return d; };
  const src = [{ part: 0x80, type: 0x000a, id: 0, data: mkCfg('Source', 7777) }, slot(0, 1, 0xff), slot(1, 2, 0xff)] as any;
  const tgt = [{ part: 0x80, type: 0x000a, id: 0, data: mkCfg('', 1) }, slot(0, 1, 0xff), slot(1, 2, 0xff)] as any;
  const bc = cloneBuild(src, tgt, 'Spare-05', 105, { useSourceKeySlots: true });
  check('clone: useSourceKeySlots does not keep target slots', !bc.keptTargetKeySlots);
  const filled = pkFill(bc.result as any, saved).items;
  const kp = pkPlan([], cloneDiff(filled as any, tgt).overwrites as any, [], saved);
  check('clone: saved keys → both slots recreated with real keys', kp.recreate.length === 2 && kp.recreate.every((x: any) => !pkHidden(x.data)) && kp.missing.length === 0);
}

// ── MOTOTRBO "Selected" / special refs survive list writes (audit 2026-12-19) ──
{
  const RAW = 0x100000000, SEL = 0x0000ffff;
  const hdr = (id: number, head: number | null) => { const d = new Uint8Array(12 + 56); if (head !== null) { d[8] = 0x0f; d[9] = 0xf0; d[10] = (head >> 8) & 0xff; d[11] = head & 0xff; } return { part: 0x80, type: MOTOTRBO_SCAN_HDR_TYPE, id, data: d }; };
  const let_ = (id: number, next: number | null, ref: number) => { const d = new Uint8Array(12); if (next !== null) { d[0] = 0x0f; d[1] = 0xf0; d[2] = 0; d[3] = next; } d[5] = 1; d[6] = (ref >>> 24) & 0xff; d[7] = (ref >>> 16) & 0xff; d[8] = (ref >>> 8) & 0xff; d[9] = ref & 0xff; return { part: 0x80, type: MOTOTRBO_SCAN_LET_TYPE, id, data: d }; };
  const items = [hdr(0, 0), let_(0, 1, SEL), let_(1, null, (0x0ffb << 16) | 5)] as any;
  const keep = trboRebuildListMembers(items, MOTOTRBO_SCAN_HDR_TYPE, MOTOTRBO_SCAN_LET_TYPE, MOTOTRBO_SCAN_LET_LEN, 0x0ffb, new Map());
  const l0 = keep.find((x: any) => x.type === MOTOTRBO_SCAN_LET_TYPE && x.id === 0)!;
  check('scan: untouched "Selected" member kept verbatim (was silently dropped)', l0 && Buffer.from(l0.data).equals(Buffer.from(items[1].data)));
  const ed = trboRebuildListMembers(items, MOTOTRBO_SCAN_HDR_TYPE, MOTOTRBO_SCAN_LET_TYPE, MOTOTRBO_SCAN_LET_LEN, 0x0ffb, new Map([[0, [RAW + SEL, 5, 7]]]));
  const refs = ed.filter((x: any) => x.type === MOTOTRBO_SCAN_LET_TYPE).map((x: any) => ((x.data[6] << 24 | x.data[7] << 16 | x.data[8] << 8 | x.data[9]) >>> 0));
  check('scan: edited list writes Selected as 0x0000FFFF, channels as 0x0FFB<<16|id', refs.includes(SEL) && refs.includes(((0x0ffb << 16) | 7) >>> 0) && !refs.includes(((0x0ffb << 16) | 0xffff) >>> 0));
  const hw = trboApplyScanHeaderRefs(items, 0, 5, RAW + SEL, RAW + SEL).find((x: any) => x.type === MOTOTRBO_SCAN_HDR_TYPE)!.data;
  const rd = (o: number) => ((hw[12 + o] << 24 | hw[13 + o] << 16 | hw[14 + o] << 8 | hw[15 + o]) >>> 0);
  check('scan: Priority 2 / TX Designated "Selected" = 0x0000FFFF, Priority 1 channel = 0x0FFB0005', rd(6) === SEL && rd(10) === SEL && rd(2) === ((0x0ffb << 16) | 5) >>> 0);
}

// ── One Touch Access: OEM Mode/Call Type values + Home Revert Channel (OTC_HMREVTITEM @10) ──
{
  const d = new Uint8Array(14); d[0] = (1 << 3) | 1;   // his default: mode 1 (Digital) / type 1 (Group Call)
  const items = [{ part: 0x80, type: 0x0fb1, id: 0, data: d }] as any;
  const ot = trboOneTouchFromItems(items)[0];
  check('one-touch: default reads mode 1 (Digital) / call type 1 (Group Call), channel None', ot.callMode === 1 && ot.callType === 1 && ot.channelRef === 0);
  const noop = trboApplyOneTouch(items, [ot]).find((x: any) => x.type === 0x0fb1)!.data;
  check('one-touch: no-op write byte-identical', Buffer.from(noop).equals(Buffer.from(d)));
  const hr = trboApplyOneTouch(items, [{ ...ot, callMode: 3, channelRef: ((0x0ffb << 16) | 7) >>> 0 }]).find((x: any) => x.type === 0x0fb1)!.data;
  check('one-touch: Home Revert writes mode 3 + channel ref @10', ((hr[0] >> 3) & 7) === 3 && ((hr[10] << 24 | hr[11] << 16 | hr[12] << 8 | hr[13]) >>> 0) === (((0x0ffb << 16) | 7) >>> 0));
}

// ── Basic Privacy Key: index → table value into PRISVC_PKEY @2 (dummy table — real one is local key material) ──
{
  const table = Array.from({ length: 256 }, (_, i) => (i === 0 ? 0xffff : (i * 257) & 0xffff));
  const d = new Uint8Array(36); d[2] = 0xff; d[3] = 0xff; d[4] = 0; d[5] = 0x50;
  const items = [{ part: 0x80, type: 0x73, id: 0, data: d }] as any;
  const w = trboApplyBasicPrivacy(items, 7, table)[0].data;
  check('basic privacy: index 7 → table[7] at bytes 2-3, rest untouched', ((w[2] << 8) | w[3]) === table[7] && w.every((b: number, i: number) => i === 2 || i === 3 || b === d[i]));
  let threw = false; try { trboApplyBasicPrivacy(items, 0, table); } catch { threw = true; }
  check('basic privacy: index outside 1-255 refused (never writes the "blank" value)', threw);
}

// ── Signaling systems add/delete (MDC 4044 / QCII 3998 / Digital Emergency 4022) + per-system Digital Emergency edits ──
{
  const mdc = (id: number, name: string) => { const d = new Uint8Array(52); d[0] = 0x11; for (let i = 0; i < name.length; i++) d[21 + i * 2] = name.charCodeAt(i); return { part: 0x80, type: 0x0fcc, id, data: d }; };
  const de = (id: number) => ({ part: 0x80, type: 0x0fb6, id, data: new Uint8Array(40) });
  const ch = (id: number, tx: number, rx: number, em: number) => { const d = new Uint8Array(132); const w = (o: number, v: number) => { d[o] = (v >>> 24) & 255; d[o + 1] = (v >>> 16) & 255; d[o + 2] = (v >>> 8) & 255; d[o + 3] = v & 255; }; w(0x18, tx); w(0x5c, rx); w(0x1c, em); return { part: 0x80, type: 0x0ffb, id, data: d }; };
  const an = (id: number, sys: number) => { const d = new Uint8Array(60); const o = 6 + 42; d[o] = (sys >>> 24) & 255; d[o + 1] = (sys >>> 16) & 255; d[o + 2] = (sys >>> 8) & 255; d[o + 3] = sys & 255; return { part: 0x80, type: 0x0fbf, id, data: d }; };
  const R1 = ((0x0fcc << 16) | 1) >>> 0, E1 = ((0x0fb6 << 16) | 1) >>> 0;
  const items = [mdc(0, 'Sys1'), mdc(1, 'Sys2'), de(0), de(1), ch(5, R1, R1, E1), an(0, R1), an(1, ((0x0fcc << 16) | 0) >>> 0)] as any;
  const a = sysAdd(items, 'mdc', 'NewSys');
  check('systems: add MDC → lowest free id 2, cloned bytes, new name', a.itemId === 2 && a.items.find((x: any) => x.type === 0x0fcc && x.id === 2)!.data[0] === 0x11);
  let threw = false; try { let x = items; for (let i = 0; i < 3; i++) x = sysAdd(x, 'mdc', 'S' + i).items; } catch { threw = true; }
  check('systems: MDC capped at OEM max 4', threw);
  const d = sysDel(items, 'mdc', 1);
  const c = d.find((x: any) => x.type === 0x0ffb)!.data; const rd = (b: Uint8Array, o: number) => ((b[o] << 24 | b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]) >>> 0);
  check('systems: delete MDC 1 removes it and zeroes channel TX/RX refs (keeps Emergency)', !d.some((x: any) => x.type === 0x0fcc && x.id === 1) && rd(c, 0x18) === 0 && rd(c, 0x5c) === 0 && rd(c, 0x1c) === E1);
  check('systems: delete MDC clears only contacts that pointed at it', rd(d.find((x: any) => x.type === 0x0fbf && x.id === 0)!.data, 48) === 0 && rd(d.find((x: any) => x.type === 0x0fbf && x.id === 1)!.data, 48) === ((0x0fcc << 16) >>> 0));
  const d2 = sysDel(items, 'digemer', 1);
  check('systems: delete Digital Emergency 1 zeroes channel Emergency System only', rd(d2.find((x: any) => x.type === 0x0ffb)!.data, 0x1c) === 0 && rd(d2.find((x: any) => x.type === 0x0ffb)!.data, 0x18) === R1);
  threw = false; try { sysDel([mdc(0, 'Only')] as any, 'mdc', 0); } catch { threw = true; }
  check('systems: refuses to delete the last system', threw);
  const ed = trboApplyDigEmerT(items, { DESS_ALIAS: 'Changed' }, 1);
  const nm = (it: any) => String.fromCharCode(...Array.from(it.data.slice(8, 40) as Uint8Array).filter((_, i) => i % 2 === 1).filter((x) => x));
  check('digital emergency: edit targets ONE system (was written into every system)', nm(ed.find((x: any) => x.type === 0x0fb6 && x.id === 1)) === 'Changed' && nm(ed.find((x: any) => x.type === 0x0fb6 && x.id === 0)) === '');
}

// ── Zone order (OEM Channels page drag): ZP_ZI u16 @46 rewritten 1..n, unchanged headers byte-identical ──
{
  const z = (id: number, zi: number) => { const d = new Uint8Array(48); d[46] = (zi >> 8) & 255; d[47] = zi & 255; d[12] = 65 + id; return { part: 0x80, type: 0x0ffc, id, data: d }; };
  const items = [z(1, 1), z(5, 2), z(0, 3)] as any;
  const same = trboZoneOrder(items, [1, 5, 0]);
  check('zones: same order → byte-identical', same.every((it: any, i: number) => it === items[i]));
  const moved = trboZoneOrder(items, [5, 0, 1]);
  const zi = (id: number) => { const it = moved.find((x: any) => x.id === id)!; return (it.data[46] << 8) | it.data[47]; };
  check('zones: drag reorders ZP_ZI 1..n (pool is a row too)', zi(5) === 1 && zi(0) === 2 && zi(1) === 3);
  check('zones: only the index bytes change', moved.find((x: any) => x.id === 5)!.data[12] === 70);
}

// ── HD2 V1 settings offsets — OEM-ORACLE 2026-12-19 (the OEM V1.10 CPS's own saved image) ──
{
  const r = Buffer.alloc(0x100, 0);
  const at = (a: number) => a - SETTINGS_BASE;
  r[at(0x2976)] = 0x12; r[at(0x2990)] = 1; r[at(0x2991)] = 1; r[at(0x299a)] = 4; r[at(0x2988)] = 3; r[at(0x299f)] = 0x10; r[at(0x299e)] = 15;
  const v = parseV1Settings(r);
  check('V1 settings: 0x2976 hi nibble = Wakeup Speed (0x12 → Medium)', v.wakeupSpeed === 1);
  check('V1 settings: 0x2976 lo nibble = VOX Delay (2 → 1.0s)', v.voxDelay === 2);
  check('V1 settings: Alarm TX Time = 0x2990 + 5', v.alarmTxTime === 6 && v.alarmIdleTime === 6);
  check('V1 settings: RX Info Display Time = 0x299a + 1', v.rxInfoDispTime === 5);
  check('V1 settings: Repeater Connect = 0x2988 raw', v.repeaterConnect === 3);
  check('V1 settings: VFO Lock = 0x299f bit4', v.vfoLock === 1);
  check('V1 settings: Menu Exit Time = raw seconds', v.menuTimer === 15);
  const e = encodeV1Settings(r, { ...v, wakeupSpeed: 2 });
  check('V1 settings: Wakeup Slow → 0x22, VOX nibble kept', e[at(0x2976)] === 0x22);
  const e2 = encodeV1Settings(r, { ...v, voxDelay: 10 });
  check('V1 settings: VOX 5.0s → 0x1a, Wakeup nibble kept', e2[at(0x2976)] === 0x1a);
  check('V1 settings: no-op encode byte-identical', encodeV1Settings(r, v).equals(r));
  const pw = encodeV1Settings(r, { ...v, writePwd: '123456', readPwd: '654321', powerOnPwd: '112233' });
  check('V1 settings: write/read password = packed BCD (OEM 12 34 56 / 65 43 21)', pw.subarray(at(0x2950), at(0x2953)).toString('hex') === '123456' && pw.subarray(at(0x2956), at(0x2959)).toString('hex') === '654321');
  check('V1 settings: power-on password = ASCII digits', pw.subarray(at(0x2989), at(0x298f)).toString('latin1') === '112233');
  r[at(0x2979)] = 0x08; check('V1 settings: Noise Tail Mode = 0x2979 bit3 (1 = 54.7Hz)', parseV1Settings(r).noiseTailMode === 1);
}
// ── HD2 V1 DTMF timings — the bytes the OEM wrote for First 70 / Reset 2.5 / TX 50 / Lapse 2500 ──
{
  const reg = Buffer.alloc(0x180, 0); reg[3] = 7; reg[4] = 0x19; reg[5] = 5; reg[6] = 0xfa;
  const d = parseV1Dtmf(reg);
  check('V1 DTMF: First Digit 70 / Auto Reset 2.5 / TX 50 / Lapse 2500', d.firstDigitTime === 70 && d.autoResetTime === 2.5 && d.txTime === 50 && d.timeLapse === 2500);
  const e = encodeV1Dtmf(reg, { ...d, txTime: 2500, timeLapse: 10 });
  check('V1 DTMF: TX 2500 → 0x4405=250, Lapse 10 → 0x4406=1', e[5] === 250 && e[6] === 1);
}
// ── HD2 V1 FM: 32 presets + presence bitmap @0x3000 (OEM: CH1 = 88.10 → 0x3004 = 00 00 81 08, 0x3000 FF→FE) ──
{
  const mem = new Map<number, number>(); const get = (a: number) => mem.get(a) ?? 0xff; const set = (a: number, v: number) => { mem.set(a, v); };
  const pres = Array.from({ length: 32 }, () => null as number | null); pres[0] = 88.1;
  encodeV1Fm(set, { vfo: 87.5, presets: pres }, get);
  check('V1 FM: preset 1 bytes + bitmap bit0 cleared', get(0x3004) === 0 && get(0x3005) === 0 && get(0x3006) === 0x81 && get(0x3007) === 0x08 && get(0x3000) === 0xfe && get(0x3003) === 0xff);
  pres[31] = 107.9; encodeV1Fm(set, { vfo: 87.5, presets: pres }, get);
  check('V1 FM: preset 32 at 0x3080 + bitmap bit31', parseV1Fm(get).presets[31] === 107.9 && get(0x3003) === 0x7f);
}
// ── HD2 V1 zones — OEM layout (count u8 + 63×u16 members at rec+0, name at rec+0x81, stride 0x91) ──
{
  const reg = Buffer.alloc(0x1000, 0xff);
  Buffer.from('020000010' + '0', 'hex').copy(reg, 0); Buffer.from('Zone1\0\0\0\0\0\0\0\0\0\0\0', 'latin1').copy(reg, 0x81);
  Buffer.from('010000', 'hex').copy(reg, 0x91); Buffer.from('Zone2\0\0\0\0\0\0\0\0\0\0\0', 'latin1').copy(reg, 0x112);
  const z = parseV1Zones(reg);
  check('V1 zones: OEM bytes → Zone1 [1,2], Zone2 [1]', z.length === 2 && z[0].name === 'Zone1' && JSON.stringify(z[0].channels) === '[1,2]' && z[1].name === 'Zone2' && JSON.stringify(z[1].channels) === '[1]');
  check('V1 zones: no-op encode byte-identical', encodeV1Zones(reg, z).equals(reg));
  const e = encodeV1Zones(reg, [z[0], { ...z[1], channels: [2] }]);
  check('V1 zones: edit Zone2 members only touches rec 1', e.readUInt16LE(0x92) === 1 && e.subarray(0, 0x91).equals(reg.subarray(0, 0x91)));
}
// ── HD2 V1 channel presence bitmap (0x2000): OEM 3 channels → f8 ff, 2 → fc ff. 0x2177 is the Scan Add bitmap
//    (2026-12-20) — the presence encoder must NOT touch it ──
{
  const m = new Map<number, number>(); const set = (a: number, v: number) => { m.set(a, v); };
  encodeV1ChannelBitmap(set, 3);
  check('V1 bitmap: 3 channels → 0x2000 = f8, rest ff, 0x2177 (Scan Add) untouched', m.get(0x2000) === 0xf8 && m.get(0x2001) === 0xff && !m.has(0x2177));
  encodeV1ChannelBitmap(set, 2); check('V1 bitmap: 2 channels → fc', m.get(0x2000) === 0xfc && !m.has(0x2177));
}
// ── HD2 V1 FreqSet (0x31 block 0x1E20) — the exact bytes the OEM wrote for IARU Region 2 ──
{
  const blk = Buffer.alloc(0x400, 0xff);
  const r2 = encodeV1Freqset(blk, V1_IARU[2]);
  check('V1 FreqSet: Region 2 table == OEM bytes', r2.subarray(0, 16).toString('hex') === '6013502240148014004000480042004' + '5');
  check('V1 FreqSet: rest of block untouched', r2.subarray(16).every((b) => b === 0xff));
  check('V1 FreqSet: parse → Region 2', v1IaruRegion(parseV1Freqset(r2)) === 2);
  check('V1 FreqSet: Region 1 table parses as Region 1', v1IaruRegion(parseV1Freqset(encodeV1Freqset(blk, V1_IARU[1]))) === 1);
}
// ── HD2 V1 VFO-A/B records at 0x0080 / 0x0130 (NOT FreqSet band edges) ──
{
  const pages = new Map<number, Buffer>([[0x0000, Buffer.alloc(0x80, 0xff)], [0x0080, Buffer.alloc(0x80, 0xff)], [0x0100, Buffer.alloc(0x80, 0xff)], [0x0180, Buffer.alloc(0x80, 0xff)]]);
  const get = (a: number) => pages.get(a - (a % 0x80))![a % 0x80];
  const set = (a: number, v: number) => { pages.get(a - (a % 0x80))![a % 0x80] = v; };
  const rec = Buffer.from('ffffffff00000000000000000000000000000000002553140025531' + '4a1860100014800' + '0cffffffff00000040', 'hex');
  rec.forEach((b, k) => set(VFO_A_ADDR + k, b));
  const vf = parseV1Vfos(get);
  check('V1 VFO-A: RX/TX 145.325 parsed from 0x0094/0x0098', !!vf.a && vf.a.rxMHz === 145.325 && vf.a.txMHz === 145.325);
  const before = [0x0080, 0x0100].map((a) => Buffer.from(pages.get(a)!));
  encodeV1Vfos(get, set, { a: { ...vf.a!, rxMHz: 146.52 } });
  const changed: number[] = []; [0x0080, 0x0100].forEach((a, k) => pages.get(a)!.forEach((b, i) => { if (b !== before[k][i]) changed.push(a + i); }));
  check('V1 VFO-A: editing RX only touches 0x0094..0x0097', changed.length > 0 && changed.every((a) => a >= 0x94 && a <= 0x97));
}

// ── HD2 V1 .tw codec (OEM "Comp_Eliminator" loop) — synthetic image round-trip ──
{
  const img = new Uint8Array(1055489).fill(0xff);
  let x = 12345; const rnd = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x; };
  for (let i = 0; i < 6000; i++) img[0x10 + (rnd() % 0x10000)] = rnd() & 0xff;
  img.set([0x53, 0x4c, 0x51, 0x46, 0x45, 0x4f], 0);
  const tw = encodeTw(img);
  check('V1 .tw: encode shrinks a mostly-0xFF image', tw.length < img.length / 10);
  check('V1 .tw: decode(encode(img)) == img', Buffer.from(decodeTw(tw)).equals(Buffer.from(img)));
}

// ── renderer bundle must not touch Node's Buffer at init (it runs in the browser — a top-level Buffer aborted renderer
//    init on 2026-12-19 and broke radio selection). Evaluate dist/renderer.js's module scope in a VM with no Buffer. ──
{
  const fs = await import('node:fs'); const vm = await import('node:vm');
  const code = fs.existsSync('dist/renderer.js') ? fs.readFileSync('dist/renderer.js', 'utf8') : '';
  let bufErr = '';
  if (code) {
    const stub: any = new Proxy(function () { return stub; }, { get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : stub), apply: () => stub, construct: () => stub });
    try { vm.runInNewContext(code, { window: stub, document: stub, localStorage: stub, navigator: stub, setTimeout: () => 0, setInterval: () => 0, console: { log() {}, warn() {}, error() {} } }, { timeout: 5000 }); }
    catch (e: any) { bufErr = String(e?.message ?? e); }
  }
  check('renderer bundle: no top-level Buffer use (browser context)', code !== '' && !/Buffer is not defined/.test(bufErr));
  // Any other init-time throw (e.g. a `const f = () =>` called by an init render before its line ran → "f is not a
  // function", 2026-12-19 isV3) aborts the rest of renderer init = dead UI. The DOM is a permissive stub, so a throw here
  // is a real ordering bug.
  check(`renderer bundle: module init runs to the end${bufErr ? ' — ' + bufErr : ''}`, code !== '' && bufErr === '');
}

// ── HD2 V3 password handshake = OEM PasswordUtil.GetPwd ("01"+hex(ascii pwd) padded) after the 32-byte radio-id field ──
{
  const plain = buildHandshake(HD2_RADIO_ID); const pw = buildHandshakePwd(HD2_RADIO_ID, '1234', true);
  const tail = Buffer.from(pw).subarray(plain.length - 3, plain.length - 3 + 9).toString('hex');   // frame = … body … CRC(2) FF
  check('V3 pwd handshake: op 01 + "1234" ASCII + zero pad after the radio-id field', tail === '013132333400000000');
  check('V3 pwd handshake: reply byte 20 == 1 → password rejected', handshakePwdRejected(Object.assign(new Uint8Array(30), { 20: 1 })) && !handshakePwdRejected(new Uint8Array(30)));
}

// ── HD2 V3 channel block = OEM slot-addressed list (count = programmed, index[k] = ChNum, record @ 6002 + ChNum×64) ──
{
  const fs = await import('node:fs');
  const blob = Buffer.alloc(1065300, 0xff);
  const mk = (num: number, name: string, rx: number) => ({ num, name, rxMHz: rx, txMHz: rx, modeCode: 0, bwCode: 1, pwCode: 3, raw: '' } as any);
  v3WriteCh(blob, [mk(1, 'A', 145.5), mk(2, 'B', 146.5), mk(5, 'E', 147.5)]);   // hole at slots 3-4 (OEM Delete blanks in place)
  const C = V3_OFF.chData;
  check('V3 channels: count = 3 programmed, index = 0,1,4 (ChNum), rest 0xffff', blob.readUInt16LE(C) === 3 && blob.readUInt16LE(C + 2) === 0 && blob.readUInt16LE(C + 4) === 1 && blob.readUInt16LE(C + 6) === 4 && blob.readUInt16LE(C + 8) === 0xffff);
  check('V3 channels: slot-5 record at ItemStart + 4×64, slot 3 left 0xff', blob.subarray(C + 6002 + 4 * 64, C + 6002 + 4 * 64 + 1).toString() === 'E' && blob[C + 6002 + 2 * 64] === 0xff);
  const back = v3ParseCh(blob);
  check('V3 channels: parse follows the index → nums 1,2,5 (old parser lost ch5)', back.map((c) => c.num).join(',') === '1,2,5' && back[2].name === 'E');
  const b2 = Buffer.from(blob); v3WriteCh(b2, back);
  check('V3 channels: sparse no-op rewrite byte-identical', b2.subarray(C, C + 198002).equals(blob.subarray(C, C + 198002)));
  if (fs.existsSync('hd2-default.bin')) {   // real radio read (local only, gitignored)
    const real = fs.readFileSync('hd2-default.bin'); const r2 = Buffer.from(real);
    v3WriteCh(r2, v3ParseCh(real));
    check('V3 channels: real codeplug channel block no-op byte-identical', r2.subarray(C, C + 198002).equals(real.subarray(C, C + 198002)));
    const vf = v3ParseVfo(real); const r3 = Buffer.from(real); v3WriteVfo(r3, vf);
    check('V3 VFOA/VFOB: block 9 parses 2 records (VFO-1/VFO-2) and re-encodes byte-identical', vf.length === 2 && vf[0].name === 'VFO-1' && vf[1].name === 'VFO-2' && r3.subarray(V3_VFOCH_OFF, V3_VFOCH_OFF + 200).equals(real.subarray(V3_VFOCH_OFF, V3_VFOCH_OFF + 200)));
  }
  { // Settings byte 90 (FreqSet Region) + byte 93 (Scan "Enable Scan List") — only those bytes move
    const sb = fs.existsSync('hd2-default.bin') ? fs.readFileSync('hd2-default.bin') : Buffer.alloc(1065300, 0x11);
    const S = V3_OFF.settingData; const e2 = Buffer.from(sb);
    v3ApplySet(e2, { region: 1, scanListEnable: 3 } as any);
    const diff: number[] = []; for (let i = 0; i < e2.length; i++) if (e2[i] !== sb[i]) diff.push(i - S);
    const ps = v3ParseSet(e2) as any;
    check('V3 settings: Region → byte 90, Enable Scan List → byte 93, nothing else changes', ps.region === 1 && ps.scanListEnable === 3 && diff.every((d) => d === 90 || d === 93));
    const e3 = Buffer.from(sb); v3ApplySet(e3, v3ParseSet(sb) as any);
    check('V3 settings: no-op parse→apply byte-identical (incl. 90/93)', e3.equals(sb));
  }
  check('V3 VFOA/VFOB: unread block (0xff) → no VFO rows (never written)', v3ParseVfo(Buffer.alloc(1065300, 0xff)).length === 0);
}

// ── HD2 V3 TX Power = OEM rule (HD2ReadUtil/HD2WriteUtil): level = OneHalfPower(byte30 b0) ? 0 : ChPower(byte15 b2-3)+1.
//    Proven vs the RUNNING OEM RetevisCps on his V3 2026-12-20: all 201 rows (VFO A/B + 199 ch) match. Old code showed one level low. ──
{
  const C = V3_OFF.chData, R = C + 6002;
  const blob = Buffer.alloc(1065300, 0xff);
  v3WriteCh(blob, [{ num: 1, name: 'P', rxMHz: 146.5, txMHz: 146.5, modeCode: 0, bwCode: 3, pwCode: 3, raw: '' } as any]);
  check('V3 power: High (3) → ChPower 2, 0.5W bit 0', ((blob[R + 15] >> 2) & 3) === 2 && (blob[R + 30] & 1) === 0);
  const rec = (ch: number, half: number) => { const b = Buffer.from(blob); b[R + 15] = (b[R + 15] & ~0x0c) | (ch << 2); b[R + 30] = (b[R + 30] & ~1) | half; return b; };
  check('V3 power: ChPower 0/1/2 → Low/Middle/High (1/2/3), 0.5W bit → Extra Low (0)',
    [0, 1, 2].map((ch) => v3ParseCh(rec(ch, 0))[0].pwCode).join(',') === '1,2,3' && v3ParseCh(rec(1, 1))[0].pwCode === 0);
  const ex = rec(1, 0); const ch = v3ParseCh(ex); ch[0].pwCode = 0; v3WriteCh(ex, ch);
  check('V3 power: set Extra Low → 0.5W bit 1, ChPower kept (OEM)', (ex[R + 30] & 1) === 1 && ((ex[R + 15] >> 2) & 3) === 1);
  const up = Buffer.from(ex); const c2 = v3ParseCh(up); c2[0].pwCode = 2; v3WriteCh(up, c2);
  check('V3 power: Extra Low → Middle clears 0.5W bit, ChPower 1', (up[R + 30] & 1) === 0 && ((up[R + 15] >> 2) & 3) === 1);
  for (const b of [rec(0, 0), rec(2, 0), rec(1, 1), rec(3, 0)]) { const n = Buffer.from(b); v3WriteCh(n, v3ParseCh(b)); if (!n.subarray(C, C + 198002).equals(b.subarray(C, C + 198002))) { check('V3 power: no-op byte-identical for every stored combo', false); } }
  check('V3 power: no-op byte-identical for every stored combo', true);
}

// ── HD2 V3 byte layouts = the OEM RetevisCps parser (HD2ReadUtil run on his radio image 2026-12-20: 301 fields, 0 mismatches
//    outside MassiOS zones). Tones + 24-bit contacts are BIG-endian; DTMF list items start at +82 (190 B); FM list is slot-addressed. ──
{
  const C = V3_OFF.chData, R = C + 6002;
  const blob = Buffer.alloc(1065300, 0xff);
  v3WriteCh(blob, [{ num: 1, name: 'T', rxMHz: 151.82, txMHz: 151.82, modeCode: 0, bwCode: 3, pwCode: 3, raw: Buffer.alloc(64, 0).toString('base64') } as any]);
  blob[R + 24] = 0x54; blob[R + 25] = 0x30; blob[R + 27] = 0x90; blob[R + 28] = 0x59;   // his MURS1-1 / MURS3-1 bytes
  const t = v3ParseCh(blob)[0] as any;
  check('V3 tones: 54 30 = CTCSS 107.2, 90 59 = D131N (OEM big-endian)', t.rxTone.type === 'ctcss' && Math.abs(t.rxTone.hz - 107.2) < 1e-9 && t.txTone.type === 'dcsN' && t.txTone.code === 131);
  blob[R + 39] = 0xc0; blob[R + 40] = 0x00; blob[R + 41] = 0x0b;
  const c = v3ParseCh(blob)[0] as any;
  check('V3 TX contact: c0 00 0b = Priority contact 11 (bit20 clear = HAS a contact — OEM, proven by OEM read-back 2026-12-20)', c.txContact === 11 && c.txContactType === 0 && c.txContactValid === true);
  { const bn = Buffer.from(blob); const cn = v3ParseCh(bn); (cn[0] as any).txContactValid = false; v3WriteCh(bn, cn);
    check('V3 TX contact None → bit20 set (d0 00 0b), OEM shows TX Contact Name Type None', bn[R + 39] === 0xd0 && bn[R + 41] === 0x0b && (v3ParseCh(bn)[0] as any).txContactValid === false); }
  const b2 = Buffer.from(blob); const cc = v3ParseCh(b2); (cc[0] as any).txContact = 12; v3WriteCh(b2, cc);
  check('V3 TX contact write: 12 → c0 00 0c (flags byte kept)', b2[R + 39] === 0xc0 && b2[R + 40] === 0 && b2[R + 41] === 0x0c);
  const b3 = Buffer.from(blob); const ct = v3ParseCh(b3); (ct[0] as any).rxTone = { type: 'ctcss', hz: 100.0 }; v3WriteCh(b3, ct);
  check('V3 tone write: 100.0 → 53 E8 big-endian (type 1, value 1000, unused bit 12 kept)', b3[R + 24] === 0x53 && b3[R + 25] === 0xe8);
}
{ // DTMF: [count][4 idx][72-byte DTMF Setting @+10][4 × 190 @+82]
  const D = V3_OFF.dtmfData; const blob = Buffer.alloc(1065300, 0xff);
  blob.writeUInt16LE(1, D); blob.writeUInt16LE(0, D + 2); Buffer.from('PD').copy(blob, D + 10);
  Buffer.alloc(190, 0).copy(blob, D + 82); Buffer.from('SYS1').copy(blob, D + 82); blob[D + 82 + 176] = 0x03;
  const d = v3ParseDtmf(blob)[0];
  check('V3 DTMF list: record 1 at +82 (not on top of DTMF Setting @+10)', d.name === 'SYS1' && d.encodingEnable && d.decodingEnable);
  const before = Buffer.from(blob.subarray(D + 10, D + 82)); const b2 = Buffer.from(blob); v3WriteDtmf(b2, [{ ...d, name: 'NEW' }]);
  check('V3 DTMF write: DTMF Setting bytes untouched, name lands at +82', b2.subarray(D + 10, D + 82).equals(before) && b2.subarray(D + 82, D + 85).toString() === 'NEW');
  void v3ParseDtmfSet;
}
{ // FM list slot-addressed: index value = row (0 = "VFO" row)
  const F = V3_OFF.fmData + 6, base = F + 2 + 33 * 2; const blob = Buffer.alloc(1065300, 0xff);
  blob.writeUInt16LE(2, F); blob.writeUInt16LE(0, F + 2); blob.writeUInt16LE(5, F + 4);
  blob.fill(0, base, base + 14); blob.fill(0, base + 5 * 22, base + 5 * 22 + 14);   // names zero-filled like his radio
  blob.writeUInt32LE(76000000, base + 0 * 22 + 14); blob.writeUInt32LE(99500000, base + 5 * 22 + 14);
  const fm = v3ParseFm(blob);
  check('V3 FM: rows by index (VFO row = 76.0, row 5 = 99.5)', fm.length === 2 && fm[0].num === 0 && fm[0].freqMHz === 76 && fm[1].num === 5 && fm[1].freqMHz === 99.5);
  const b2 = Buffer.from(blob); v3WriteFm(b2, fm);
  check('V3 FM: no-op slot rewrite byte-identical', b2.subarray(V3_OFF.fmData, V3_OFF.fmData + 800).equals(blob.subarray(V3_OFF.fmData, V3_OFF.fmData + 800)));
}
{ // Encryption write = OEM: key bytes then 0x00, length byte = digits (Normal) / bytes (ARC4/AES)
  const blob = Buffer.alloc(1065300, 0xff); const keys = v3ParseEnc(blob);
  const n = keys.find((k) => k.keyType === 0 && k.index === 0)!; n.keyHex = '0123'; n.dirty = true;
  const a = keys.find((k) => k.keyType === 2 && k.index === 0)!; a.keyHex = '0102030405060A'; a.dirty = true;
  v3ApplyEnc(blob, keys);
  const on = v3EncSlotOff(0, 0), oa = v3EncSlotOff(2, 0);
  check('V3 encryption: Normal "0123" → 01 23 00…, length 4 digits', blob[on + 19] === 0x01 && blob[on + 20] === 0x23 && blob[on + 21] === 0 && blob[on + 50] === 0 && blob[on + 18] === 4);
  check('V3 encryption: ARC4 14 digits → 7 bytes + 0x00 fill, length 7', blob[oa + 25] === 0x0a && blob[oa + 26] === 0 && blob[oa + 18] === 7);
  check('V3 encryption: keyFull = all 32 bytes as hex (OEM display source)', (v3ParseEnc(blob).find((k) => k.keyType === 0 && k.index === 0) as any).keyFull.startsWith('0123000000'));
}

// ── DM-32 contacts: call type = byte 0x14 − 3 (OEM CPS 1.45 Talk Groups + an OEM-saved .data with an All Call contact) ──
{
  const { parseDM32Contact, encodeDM32Contact } = await import('../codeplug/dm32.js');
  const rec = (t: number) => { const r = Buffer.alloc(24, 0); Buffer.from('Parrot').copy(r); r[0x11] = 0x06; r[0x12] = 0x27; r[0x14] = t; return r; };
  check('DM-32 contact: byte 0x14 3/4/5 → Private/Group/All (0/1/2), byte 0x10 ignored', [3, 4, 5].map((t) => parseDM32Contact(rec(t), 0).callType).join(',') === '0,1,2');
  const g = encodeDM32Contact(rec(3), { ...parseDM32Contact(rec(3), 0), callType: 1 });
  check('DM-32 contact: set Group → byte 0x14 = 4, byte 0x10 untouched, id kept', g[0x14] === 4 && g[0x10] === 0 && g[0x11] === 0x06 && g[0x12] === 0x27);
  const n = encodeDM32Contact(rec(4), parseDM32Contact(rec(4), 0));
  check('DM-32 contact: no-op re-encode byte-identical', n.equals(rec(4)));
}

// ── DM-32 talk-group lookup index (block 0x0B) = the OEM's: N, #Group, free bitmap, name-sorted @0x100, ID-sorted @0x740 ──
//    (reproduced byte-for-byte vs his radio AND vs an OEM Delete-All+Import rebuild, 2026-12-20; this anchor is synthetic.)
{
  const { rebuildDM32TgIndex, dm32TgSlotFree } = await import('../codeplug/dm32.js');
  const idx = Buffer.alloc(0x1000, 0xff);
  rebuildDM32TgIndex(idx, [{ slot: 0, name: 'Zulu', id: 50, typeByte: 4 }, { slot: 2, name: ' Alpha', id: 7, typeByte: 3 }, { slot: 3, name: 'Bravo', id: 900, typeByte: 4 }], 16);
  const e = (o: number, k: number) => idx.readUInt16LE(o + 2 * k);
  check('DM-32 TG index: N=3, groups=2, slot 1 + 4.. free, slots 0/2/3 used', idx.readUInt16LE(0) === 3 && idx.readUInt16LE(2) === 2 && dm32TgSlotFree(idx, 1) && dm32TgSlotFree(idx, 4) && !dm32TgSlotFree(idx, 0) && !dm32TgSlotFree(idx, 2));
  check('DM-32 TG index: by name " Alpha", Bravo, Zulu = (slot+1)|(type<<12)', e(0x100, 0) === 0x3003 && e(0x100, 1) === 0x4004 && e(0x100, 2) === 0x4001 && e(0x100, 3) === 0xffff);
  check('DM-32 TG index: by ID 7, 50, 900', e(0x740, 0) === 0x3003 && e(0x740, 1) === 0x4001 && e(0x740, 2) === 0x4004 && e(0x740, 3) === 0xffff);
}

// ── DM-32 CSV Contacts DB = the OEM V1.45 bytes (one real OEM write to his radio + a 60-contact OEM write into a fake
//    radio, 2026-12-20; full 2-page encode was 0 byte diffs). Expected hex below = OEM-written records (synthetic text). ──
{
  const { encodeDM32CsvDb, parseDM32CsvDb, dm32CsvToText, dm32CsvFromText, DM32_CSV_HEADER } = await import('../codeplug/dm32_csvdb.js');
  const blank = { repeater: '', city: '', province: '', country: '', remark: '' };
  const list = Array.from({ length: 60 }, (_, i) => ({ name: `Contacts ${i + 1}`, id: i + 1, ...blank }));
  list[1] = { name: 'SECONDNAMEXXXXX', id: 7654321, repeater: 'RPT2', city: 'CITY2ABCDEFGHIJ', province: '', country: '', remark: 'REM2' };
  const pg = encodeDM32CsvDb(list); const hex = (u: Uint8Array) => Buffer.from(u).toString('hex');
  check('DM-32 CSV DB: 60 contacts → 2 pages, page 0 = [u32 count 60][12×00]', pg.length === 2 && hex(pg[0].subarray(0, 16)) === '3c000000000000000000000000000000');
  check('DM-32 CSV DB: record 2 (page 0 @0x6c) == OEM bytes', hex(pg[0].subarray(0x6c, 0x6c + 92)) === '5345434f4e444e414d45585858585800b1cb74005250543200ffffff43495459324142434445464748494a00ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff52454d3200ffffffffffffffffffffff');
  check('DM-32 CSV DB: record 45 starts page 1 @0 == OEM bytes; 44 per page, tail zero', hex(pg[1].subarray(0, 92)) === '436f6e746163747320343500000000002d000000' + 'ff'.repeat(72) && pg[0].subarray(0xfe0).every((b) => b === 0) && pg[1].subarray(16 * 92).every((b) => b === 0));
  check('DM-32 CSV DB: parse(encode) round-trips', JSON.stringify(parseDM32CsvDb(pg)) === JSON.stringify(list));
  check('DM-32 CSV DB: erased page 0 (count FFFFFFFF) = 0 contacts', parseDM32CsvDb([new Uint8Array(0x1000).fill(0xff)]).length === 0);
  const txt = dm32CsvToText(list.slice(0, 2));
  check('DM-32 CSV file = OEM Export columns (No.,ID,Repeater,Name,…,Type,Alert Call) CRLF, round-trips', txt.startsWith(DM32_CSV_HEADER + '\r\n1,1,,Contacts 1,,,,,Private Call,0\r\n') && JSON.stringify(dm32CsvFromText(txt)) === JSON.stringify(list.slice(0, 2)));
}

// ── DM-32 structural list writes = the OEM's Add/Delete (31 OEM before/after file pairs byte-identical in
//    ~/massi-config/tools/dm32_struct_harness.mts; anchors below are synthetic) + scan record = the OEM dialog's offsets ──
{
  const { buildDM32EditedPages } = await import('../main/dm32.js');
  const C = await import('../codeplug/dm32.js');
  const ENC = { channel: C.encodeDM32Channel, zone: C.encodeDM32Zone, scan: C.encodeDM32ScanList, radioId: C.encodeDM32RadioId, contact: C.encodeDM32Contact, quickText: C.encodeDM32QuickText, rxGroup: C.encodeDM32RxGroup } as any;
  const pg = (lid: number, fill = 0) => { const d = Buffer.alloc(0x1000, fill); d[0xfff] = lid; return { addr: 0x1000 * lid, data: d }; };
  // Quick Text (block 0x0A): count @0, 129-B records @0x10, Delete shifts whole records, vacated slot = all FF
  const qt = pg(0x0a); qt.data[0] = 3; ['A', 'B', 'C'].forEach((t, i) => { const o = 0x10 + 129 * i; qt.data[o] = 1; qt.data.write(t + '\0', o + 1, 'latin1'); });
  let W = buildDM32EditedPages({ quickText: [{ index: 0, text: 'A', src: 0 }, { index: 1, text: 'C', src: 2 }] as any }, new Map([[0x0a, qt]]), ENC).get(0x0a)!;
  check('DM-32 Quick Text delete: count 3→2, C moved up, vacated record = FF×129', W[0] === 2 && W[0x10 + 129 + 1] === 0x43 && W.subarray(0x10 + 258, 0x10 + 387).every((b) => b === 0xff));
  // Radio IDs (block 0x67): Add patches the tail slot + count
  const ri = pg(0x67); ri.data[0] = 1; ri.data.writeUIntLE(3221581, 0x10, 3); ri.data.write('A\0', 0x13, 'latin1');
  W = buildDM32EditedPages({ radioIds: [{ index: 0, id: 3221581, name: 'A', src: 0 }, { index: 1, id: 2, name: 'Radio 2', src: -1 }] as any }, new Map([[0x67, ri]]), ENC).get(0x67)!;
  check('DM-32 Radio ID add: count 1→2, record 2 = id 2 + "Radio 2"', W[0] === 2 && W.readUIntLE(0x20, 3) === 2 && W.toString('latin1', 0x23, 0x2a) === 'Radio 2');
  // RX groups (block 0x0F): [0..3] = packed used-slot BITMAP (1→3→7), not a count
  const rx = pg(0x0f); rx.data[0] = 0x07; rx.data[4] = 1; ['G1', 'G2', 'G3'].forEach((t, i) => rx.data.write(t + '\0', 0x10 + 109 * i + 1, 'latin1'));
  W = buildDM32EditedPages({ rxGroups: [{ index: 0, name: 'G1', members: [], src: 0 }, { index: 1, name: 'G3', members: [], src: 2 }] as any }, new Map([[0x0f, rx]]), ENC).get(0x0f)!;
  check('DM-32 RX group delete: bitmap 07→03, byte 4 untouched, vacated = 00+FF×11+00…', W[0] === 0x03 && W[4] === 1 && W[0x10 + 218] === 0 && W.subarray(0x10 + 219, 0x10 + 230).every((b) => b === 0xff) && W[0x10 + 230] === 0);
  // Scan record (block 0x11): OEM dialog offsets; count byte includes the implicit Current Channel
  const sc = pg(0x11); sc.data[0] = 1;
  W = buildDM32EditedPages({ scanLists: [{ index: 0, src: -1, name: 'Net', members: [191, 192, 193], ctcMode: 3, scanTxMode: 2, hangTime: 20, priType1: 2, priType2: 1, priCh1: 192, priCh2: 0, designatedTx: 17, sweep: 63, talkback: true }] as any }, new Map([[0x11, sc]]), ENC).get(0x11)!;
  const r0 = W.subarray(1, 58);
  check('DM-32 scan: 0x0B = members+1, 0x0C ctc b1-0 / TX mode b5-4, 0x0D hang, 0x0E types, 0x0F designated, 0x11 pri1, 0x15 sweep<<2|talkback<<1',
    r0[0x0b] === 4 && r0[0x0c] === 0x23 && r0[0x0d] === 20 && r0[0x0e] === 0x12 && r0.readUInt16LE(0x0f) === 17 && r0.readUInt16LE(0x11) === 192 && r0[0x15] === 0xfe && r0.readUInt16LE(0x1a) === 191);
  const back = C.parseDM32ScanList(Buffer.from(r0), 0);
  check('DM-32 scan: parse(encode) round-trips every OEM field', back.designatedTx === 17 && back.priCh1 === 192 && back.priType2 === 1 && back.hangTime === 20 && back.sweep === 63 && back.talkback && back.scanTxMode === 2 && back.members.length === 3);
}

// ── DM-32 OEM screen facts (2026-12-20 running-OEM audit): APRS coords text, Special Call = 32 rows, calibration page never encoded ──
{
  const C = await import('../codeplug/dm32.js');
  const pages = new Map<number, { addr: number; data: Buffer }>(); const b4 = Buffer.alloc(0x1000); b4.write('00.000000N90.000000E', 0x306, 'latin1'); pages.set(0x04, { addr: 0x5000, data: b4 });
  const b2 = Buffer.alloc(0x1000, 0xff); b2[0xfff] = 0x02; pages.set(0x02, { addr: 0x3000, data: b2 });
  const st = C.parseDM32SettingsPages(pages);
  check('DM-32 APRS latitude: radio "00.000000" shows 0.000000 (OEM display)', st.aprsLat === '0.000000' && st.aprsLon === '90.000000');
  const W = new Map<number, Buffer>(); C.encodeDM32SettingsPages(pages, { ...st, aprsLat: '33.5', dtmfSpecialOtherSide: '123' }, W);
  check('DM-32 APRS latitude encodes "%09.6f" (OEM) and the calibration block 0x02 is never put in the write set', W.get(0x04)!.toString('latin1', 0x306, 0x30f) === '33.500000' && !W.has(0x02));
  const sc = C.DM32_REC_SCREENS.find((x: any) => x.key === 'ftSpecialCall')!;
  check('DM-32 Five Tone Special Call = 32 rows (0x820…0xE20), DTMF Encode = fixed 16', sc.fixedCount === 32 && sc.endOff === 0xe20 && C.DM32_REC_SCREENS.find((x: any) => x.key === 'dtmfEncode')!.fixedCount === 16);
}

// ── HD2 V1 FreqSet live read = bank 0x0D @0, 16 bytes (OEM V1.10 Read captured on his radio 2026-12-20) ──
{
  const oemFrame = '680d000100ef1000000010';
  const built = c7000BuildCmd(0x0d, 0, 0x10).toString('hex'); void c7000Checksum;
  check('V1 FreqSet read frame = the OEM\'s (bank 0x0D, addr 0, size 0x10, checksum 0xEF)', built === oemFrame);
  const fs = parseV1Freqset(Buffer.from('60134017601340170040004800400048', 'hex'));
  check('V1 FreqSet write frame == the OEM Device ▸ Write bytes (68 0e 01 01 64 8a … + table + 10)', buildFreqsetWrite(Buffer.from('60134017601340170040004800400048', 'hex')).toString('hex') === '680e0101648a100000006013401760134017004000480040004810');
  check('V1 FreqSet: captured payload parses 136-174 / 136-174 / 400-480 / 400-480', JSON.stringify(fs) === JSON.stringify({ rxA: [136, 174], txA: [136, 174], rxB: [400, 480], txB: [400, 480] }));
}

// ── HD2 V1 Address Book = the OEM V1.10 Write Contacts bytes (3-contact capture on his radio, 2026-12-20; the full
//    510/510 + 529/529 chunk comparison against both captures is in scratchpad abcheck.mts) ──
{
  const ab = [
    { callType: 'Private Call' as const, alias: 'MASSI TEST1', city: 'Phoenix', province: 'Arizona', country: 'United States', id: 3100001 },
    { callType: 'Group Call' as const, alias: 'MASSI TEST2', city: 'Mesa', province: 'Arizona', country: 'United States', id: 3100002 },
    { callType: 'Private Call' as const, alias: 'MASSI TEST3', city: 'Tempe', province: 'Arizona', country: 'United States', id: 3100003 },
  ];
  const ch = encodeV1AddrBook(ab);
  const recs = Buffer.from(ch.get(0)!.subarray(0, 216));
  check('V1 address book: 72-byte records == OEM bytes', recs.subarray(0, 213).toString('hex') === '614d2f00054d41535349205445535431000000000050686f656e69780000000000000000004172697a6f6e61000000000000000000556e6974656420537461746573000000ffffff624d2f00044d4153534920544553543200000000004d6573610000000000000000000000004172697a6f6e61000000000000000000556e6974656420537461746573000000ffffff634d2f00054d41535349205445535433000000000054656d706500000000000000000000004172697a6f6e61000000000000000000556e6974656420537461746573000000' && recs[213] === 0xff);
  check('V1 address book: presence bitmap 0xF8 at block 0x1B77 + 0x100 (LSB first, 0 = used)', ch.get(0x1b74)![3 * 1024 + 0x100] === 0xf8);
  check('V1 address book: ID index = 0,1,3 (OEM writes last entry +1)', Buffer.from(ch.get(0x2050)!.subarray(0, 12)).toString('hex') === '000000000100000003000000');
  check('V1 address book: OEM write area list (510 chunks for 3 contacts, record area 80 blocks for 1100)', ch.size === 510 && v1AddrBookWriteAreas(1100)[0][1] === 0x4f);
  const blocks = new Map<number, Uint8Array>(); for (const [a0, c] of ch) for (let k = 0; k < 4; k++) blocks.set(a0 + k, c.subarray(k * 1024, (k + 1) * 1024));
  check('V1 address book: parse(encode(list)) == list', JSON.stringify(parseV1AddrBook(blocks)) === JSON.stringify(ab));
}

// ── HD2 V1 settings write must be a byte-identical no-op for untouched fields (2026-12-20 HW incident: VFO-scan bytes
//    `ff 00` decoded to "151.5" and were re-encoded `15 15` on every settings write → the radio reset VFO-A, the
//    channel-presence mirror and the zones) ──
{
  const reg = Buffer.alloc(0x200, 0x00); reg[0x2970 - SETTINGS_BASE] = 4;
  reg[0x29c0 - SETTINGS_BASE] = 0xff; reg[0x29c1 - SETTINGS_BASE] = 0x00;   // his radio's invalid VFO-scan bytes
  const vals = parseV1Settings(reg);
  check('V1 settings: invalid BCD VFO-scan bytes decode to NaN, not a fake frequency', Number.isNaN(vals.vfoVhfStart as number));
  check('V1 settings: no-op encode is byte-identical (incl. invalid BCD)', encodeV1Settings(reg, { ...vals }).equals(reg));
  const e = encodeV1Settings(reg, { ...vals, squelch: 6 }); const d: number[] = []; for (let k = 0; k < reg.length; k++) if (e[k] !== reg[k]) d.push(k + SETTINGS_BASE);
  check('V1 settings: a squelch edit changes only 0x2970', d.length === 1 && d[0] === 0x2970);
}

// ── HD2 V1 write no-ops (all-sections HW no-op test on his radio, 2026-12-20): unedited data must keep its exact bytes ──
{
  // channel record with a space-padded name and a power combo the 4-level table doesn't know (his FRS 8 / Mesa records)
  const rec = Buffer.alloc(0xb0, 0x00); Buffer.from('Mesa      ', 'ascii').copy(rec, 0x04);
  Buffer.from([0x00, 0x50, 0x46, 0x44]).copy(rec, 0x14); Buffer.from([0x00, 0x50, 0x46, 0x44]).copy(rec, 0x18);
  rec[0x21] = 0x01; rec[0x24] = rec[0x25] = rec[0x26] = rec[0x27] = 0xff;
  const ch = parseV1Slot(rec, 1)!;
  check('V1 channel: no-op encode keeps a space-padded name + unknown power bits', encodeV1Slot(rec, { ...ch }).equals(rec));
  const ren = encodeV1Slot(rec, { ...ch, name: 'MURS1-T' });
  check('V1 channel: a rename changes only the 10 name bytes', [...ren].every((x, k) => x === rec[k] || (k >= 0x04 && k < 0x0e)));
  // RX-group directory: an all-zero slot is NOT a list (OEM shows only named lists) and must be left exactly as it is
  const dir = Buffer.alloc(256 * 142, 0xff); Buffer.from('RXTest1', 'latin1').copy(dir, 0); dir.writeUInt32LE(100002, 10); dir.fill(0x00, 255 * 142, 256 * 142);
  const lists = parseV1RxGroupLists(dir);
  check('V1 RX groups: unnamed all-zero slot is not a list', lists.length === 1 && lists[0].name === 'RXTest1');
  check('V1 RX groups: no-op encode byte-identical (zero slot preserved)', encodeV1RxGroupLists(dir, lists.map((g) => ({ ...g }))).equals(dir));
  // DTMF: stale digits past Self ID's length survive a no-op
  const dt = Buffer.alloc(DTMF_LEN, 0xff); dt[0x4402 - 0x4400] = 1; Buffer.from([1, 2, 3, 4]).copy(dt, 0x440a - 0x4400);
  check('V1 DTMF: no-op encode keeps stale digits past the Self ID length', encodeV1Dtmf(dt, parseV1Dtmf(dt)).equals(dt));
}

// ── HD2 V1 structural writes (HW insert→delete / add→remove round trips on his radio, 2026-12-20) ──
{
  // 0x2177 = per-slot Scan Add bitmap; toggling one channel flips exactly its bit (OEM Scan Add oracle: ff→fe)
  const page = new Map<number, number>(); const get = (a: number) => page.get(a) ?? 0xff; const set = (a: number, v: number) => { page.set(a, v); };
  const scan = Array.from({ length: 200 }, () => false); scan[0] = true; encodeV1ScanBitmap(get, set, scan);
  check('V1 Scan Add bitmap: channel 1 Scan Add on → 0x2177 ff→fe, nothing else', page.size === 1 && page.get(0x2177) === 0xfe);
  // the renderer's src is a SLOT index; lv.channels skips holes — channel after a hole must keep its own record
  const mk = (name: string, slotIndex: number) => ({ num: 0, name, rxMHz: 146, txMHz: 146, modeCode: 0, bwCode: 1, pwCode: 1, rxTone: { type: 'off' as const }, txTone: { type: 'off' as const }, colorCode: 1, slot: 0, scanAdd: false, slotIndex, tot: slotIndex });
  const lv: any = { channels: [mk('A', 1), mk('B', 2)] };   // hole at slot 0
  const ed = mergeV1Channels(lv, { channels: [{ empty: true, src: 0 } as any, { name: 'A', src: 1 } as any, { name: 'B', src: 2 } as any] } as any);
  check('V1 channels: src (slot) maps to the right record after a hole', (ed[1] as any).tot === 1 && (ed[2] as any).tot === 2 && (ed[1] as any).src === 0 && (ed[2] as any).src === 1);
  // quick text: a slot freed by a deletion gets its message zeroed
  const qt = Buffer.alloc(4096, 0xff); for (let i = 0; i < V1_QT_MAX; i++) qt.writeUInt16LE(i < 2 ? i : 0xffff, i * 2);
  const qtAfter = encodeV1QuickText(qt, [{ num: 1, text: 'Hi' }]);
  check('V1 quick text: deleting the 2nd message zeroes its slot and frees its index', qtAfter.readUInt16LE(2) === 0xffff && qtAfter[V1_QT_HDR + V1_QT_STRIDE] === 0x00);
}

// ── Anytone companion blocks: writing unit 0x024C0000 clears the AES bank, 0x02500000 clears GPS Roaming (D878UV2 HW, 2026-12-21) ──
{
  const gps = Buffer.alloc(0x400, 0x11); const c = AnytoneSession.companions([0x024c0000, 0x02500000], gps);
  const bank = Buffer.alloc(0x4000, 0xff); bank[0] = 1; bank[0x40 * 9] = 10;   // keys in slots 0 and 9
  const ex = c.extra(new Map([[0x024c0000, Buffer.alloc(0x4000)], [0x024c4000, bank], [0x02500000, Buffer.alloc(0x4000)]]));
  const bm = Buffer.concat(ex.filter(([a]) => a >= 0x024c8000 && a < 0x024c8020).map(([, d]) => d));
  const g = ex.filter(([a]) => a >= 0x02504000 && a < 0x02504400);
  check('Anytone write companions: AES unit read + bitmap (present bits, bit 255 clear) + 64 GPS blocks rewritten',
    c.readUnits.join() === String(0x024c4000) && bm.length === 32 && bm[0] === 0x01 && bm[1] === 0x02 && bm[2] === 0 && bm[31] === 0 && g.length === 64 && g.every(([, d]) => d.equals(Buffer.alloc(16, 0x11))));
  const gd = AnytoneSession.companions([0x024c0000, 0x02500000], gps, true).extra(new Map([[0x024c0000, Buffer.alloc(0x4000)], [0x024c4000, bank], [0x02500000, Buffer.alloc(0x4000)]]));
  check('Anytone write companions (GD = GD CPS capture): AES bank unit + GPS, never 0x024C8000 (Massi GD AES bank)', gd.length === 64 && !gd.some(([a]) => a >= 0x024c8000 && a < 0x024cc000));
  let threw = false; try { AnytoneSession.companions([0x02500000], undefined).extra(new Map()); } catch { threw = true; }
  check('Anytone write companions: refuses a General write without GPS Roaming read', threw && AnytoneSession.companions([0x00800000], undefined).extra(new Map()).length === 0);
}

// ── RT97S vs the OEM RetevisCps RT97Cps (headless oracle 2026-12-21: decode 0 mismatches; delete + bitmaps byte-identical) ──
{
  const base = Buffer.alloc(0x3c0, 0xff); Buffer.from('P3118').copy(base, 0);
  const ch = (num: number) => ({ num, rxMHz: 467.55, txMHz: 462.55, rxTone: { type: 'off' as const }, txTone: { type: 'off' as const }, highPower: true, narrow: true });
  const a = rt97Enc(base, [1, 2, 3, 9].map(ch));
  check('RT97 presence bitmaps 0x320/0x322 recomputed like the OEM (bit n-1 per programmed channel)', a.subarray(0x320, 0x324).toString('hex') === '07010701');
  const b = rt97Enc(a, [1, 3, 9].map(ch));
  check('RT97 delete = the OEM empty record (FF×12 00 00 10 00) + bit cleared', b.subarray(0x20, 0x30).toString('hex') === 'ff'.repeat(12) + '00001000' && b[0x320] === 0x05 && b[0x322] === 0x05);
  const c = rt97Enc(a, [1, 2, 3, 9].map(ch), { tail: false, transit: false, keylock: false, squelch: 5, relayDelay: 0, embed1: 'ABC', embed2: '' });
  check('RT97 Embedded Text zero-padded like the OEM; read/write = OEM range 0x000–0x33F only', c.subarray(0x300, 0x310).toString('hex') === '414243' + '00'.repeat(13) && RT97_OEM_LEN === 0x340 && JSON.stringify(RT97_WRITE_RANGES) === JSON.stringify([[0, 0x340]]));
  const d = rt97Enc(a, [], undefined, 3);
  check('RT97 Info Frequency band = OEM b5 = 3 | FreqType<<4; band change empties every channel', d[5] === 0x33 && parseRT97Band(d) === 3 && d[0x320] === 0 && d[0x322] === 0 && parseRT97Band(rt97Enc(a, [1, 2, 3, 9].map(ch))) === parseRT97Band(a));
  { const f = rt97ImageToOemFile(c); const back = rt97OemFileToImage(f); const j = JSON.parse(f);
    check('RT97 .json file (OEM Save/Open format) round-trips channels+settings+band; empty slot = OEM record', JSON.stringify(rt97Parse(back)) === JSON.stringify(rt97Parse(c)) && JSON.stringify(rt97ParseSet(back)) === JSON.stringify(rt97ParseSet(c))
      && parseRT97Band(back) === parseRT97Band(c) && j.ChannelData.length === 16 && j.ChannelData[3].Status === false && back.subarray(0x40, 0x50).toString('hex') === 'ff'.repeat(12) + '00001000' && j.RadioType === 'RT97'); }
}

// ── BF-F8HP vs CHIRP uv5r.py run headless on his radio image (2026-12-21: 128/128 channels identical; edits + delete byte-identical) ──
{
  const img = Buffer.alloc(0x1948, 0xff);
  const mk = (num: number) => ({ num, name: 'CH' + num, rxMHz: 146.52, txMHz: 146.52, rxTone: { type: 'off' as const }, txTone: { type: 'off' as const }, powerCode: 0, wideCode: 1, scan: true });
  const a = bfEnc(img, [1, 2, 3].map(mk)); const b = bfEnc(a, [1, 3].map(mk));
  check('BF-F8HP delete = CHIRP erase_memory (record + name all FF), neighbours untouched',
    b.subarray(0x18, 0x28).every((x) => x === 0xff) && b.subarray(0x1018, 0x1028).every((x) => x === 0xff) && bfParse(b).map((c) => c.num).join() === '1,3' && b.subarray(0x28, 0x38).equals(a.subarray(0x28, 0x38)));
  // 2026-12-23 CHIRP UI audit: an edited/added memory = CHIRP set_memory (record rebuilt from zero, "off" tone = 0x0000);
  // an unchanged memory is left untouched; the CHIRP-model conversions round-trip (oracle: ~/massi-config/chirp/tools/uv5r_ops.py).
  const c0 = Buffer.from(a); c0.writeUInt16LE(0xffff, 0x10); c0[0x16] = 0xf0;   // CH1 stored with off = FFFF + stray high bits
  check('BF-F8HP unchanged memory untouched (no-op write byte-identical)', bfEnc(c0, bfParse(c0)).equals(c0));
  const e = bfEnc(c0, bfParse(c0).map((c) => (c.num === 1 ? { ...c, name: 'EDIT' } : c)));
  check('BF-F8HP edited memory rebuilt like CHIRP set_memory (off tone 0000, stray bits cleared)', e.readUInt16LE(0x10) === 0 && (e[0x16] & 0xf0) === 0 && bfParse(e)[0].name === 'EDIT');
  const m = bfMemFromChannel({ num: 9, name: 'X', rxMHz: 446, txMHz: 147, rxTone: { type: 'ctcss', hz: 123 }, txTone: { type: 'dcsI', code: 754 }, powerCode: 1, wideCode: 1, scan: true });
  check('BF-F8HP CHIRP model: split + Cross DTCS->Tone + polarity RN; set_memory inverse', m.duplex === 'split' && m.offset === 147000000 && m.tmode === 'Cross' && m.cross_mode === 'DTCS->Tone' && m.dtcs_polarity === 'RN' && m.power === 'Med'
    && JSON.stringify(bfChannelFromMem(m, 9).txTone) === JSON.stringify({ type: 'dcsI', code: 754 }) && bfChannelFromMem(m, 9).txMHz === 147);
  // CHIRP File ▸ Export / Import CSV (generic_csv + import_logic; oracle: chirp/tools/uv5r_export_csv.py = text-identical on his radio)
  const csv = bfCsvExport([[9, m]]);
  check('BF-F8HP CHIRP CSV export row format (watts power, TStep 5.00, CRLF)', csv.split('\r\n')[1] === '9,X,446.000000,split,147.000000,Cross,88.5,123.0,754,RN,023,DTCS->Tone,FM,5.00,,4.0W,,,,,' && csv.endsWith('\r\n'));
  const imp = bfCsvImport(csv.replace('4.0W', '1.0W').replace('446.000000', '300.000000') + '11,"A,B",146.520000,,0.000000,,88.5,88.5,023,NN,023,Tone->Tone,AM,5.00,,50W,,,,,\r\n12,lo,146.520000,,0.000000,,88.5,88.5,023,NN,023,Tone->Tone,NFM,5.00,S,50W,,,,,\r\n');
  check('BF-F8HP CHIRP CSV import: out-of-band/AM rows kept + reported, 50W → High, names filtered, range 9..12 with gap erase',
    imp.mems.length === 4 && imp.mems[0][1] === 'keep' && imp.mems[1][1] === null && imp.mems[2][1] === 'keep' && (imp.mems[3][1] as any).power === 'High' && (imp.mems[3][1] as any).name === 'LO' && imp.errors.length === 2);
}

console.log(fails === 0 ? '\nALL PASS' : `\n${fails} FAILED`);
process.exit(fails === 0 ? 0 : 1);
