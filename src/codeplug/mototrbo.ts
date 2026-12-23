// MOTOTRBO (first-generation) codeplug codec — XPR 6550 and family.
//
// Pure parse/encode, no I/O (mirrors anytone.ts / rt97.ts). The device driver
// (src/main/mototrbo.ts) reads the radio's ISH item store and hands the raw items here.
//
// ── Authoritative layout (decrypted vendor CPLayout + byte-validated vs his real radio) ──
// The channel record is ISH item part 0x80, type 0x0FFB, 132 bytes. Its exact field layout is
// NOT guesswork: `PCR.Metadata.dll`'s compiled codeplug layout (AES-decrypted) defines the
// block `CNV_PER_CMP_TYPE` with vendor Type=4091 (= 0x0FFB), Size=132 — a FLAT record at base 0,
// every field carrying ByteOffset/BitOffset/BitSize. Enum option values come from the CPS DLL
// `PCR.RadioFeatures.Consts.dll` (the `CP_*_Lov` classes). Both were validated field-by-field
// against his real 42-channel read (bandwidth 0x2D = 100 = 25 kHz matches his CSV; CTCSS tones
// at 0x32 decode to standard Hz; PERSTYPE 0x01 = 0 = analog; etc).
//
// Channel order = the 0x0FFD pointer table (id → 0x0FFB refid). Display numbers are 1-based:
// the radio has channels 1..16 per zone and there is NO channel 0.
//
// Round-trip contract: parse keeps each record's full 132 raw bytes; encode re-emits the raw and
// overwrites ONLY the fields present in the channel object, bit-packed in place, so an unedited
// record round-trips byte-identical. Unmapped bytes are preserved verbatim, never invented.

import { GENSET_FIELDS, ACCY_FIELDS, CBP_FIELDS, SCAN_FIELDS, DIGSIG_FIELDS, DIGEMER_FIELDS, CAPPLUS_ESS_FIELDS, QCII_SYS_FIELDS, MDC_SYS_FIELDS, NETSET_FIELDS, MENU_FIELDS } from './mototrbo_tables.js';

export const MOTOTRBO_CHANNEL_TYPE = 0x0ffb;
export const MOTOTRBO_CHANNEL_LEN = 132;
export const MOTOTRBO_CHANNEL_PTR_TYPE = 0x0ffd;   // ZN_PER_ASGN_DLL (list let): channel pool order
export const MOTOTRBO_ZONE_HDR_TYPE = 0x0ffc;      // ZN_PER_ASGN_DLH (list header): zone name + index
export const MOTOTRBO_DIGITAL_CONTACT_TYPE = 0x0fbe; // DIGITAL_UCL_DLL (list let)
export const MOTOTRBO_ANALOG_CONTACT_TYPE = 0x0fbf;  // ANALOG_UCL_DLL (list let)
export const MOTOTRBO_QCII_CONTACT_TYPE = 0x0f9d;    // QCII_UCL_DLL (list let) — Quik-Call II contacts (listEntrySize 46)
export const MOTOTRBO_CAPPLUS_CONTACT_TYPE = 0x0fa2;  // CAPACITY_PLUS_UCL_DLL (list let) — Capacity Plus Calls (listEntrySize 42)
export const MOTOTRBO_PHONE_CONTACT_TYPE = 0x0f89;   // UCL_GLB_PHONE_NUMBER_DLL (list let, type 3977) — Phone contacts (Name | Number)
export const MOTOTRBO_MDC_SYS_TYPE = 0x0fcc;         // MDC_SYS_CMP (analog MDC signaling system): alias UTF-16 BE @20
export const MOTOTRBO_DIGITAL_UCL_HDR = 0x0060;      // DIGITAL_UCL_DLH (header): head ref @[8:12], count @[12] u32 LE
export const MOTOTRBO_ANALOG_UCL_HDR = 0x005f;       // ANALOG_UCL_DLH (header): head ref @[8:12], count @[12] u32 LE
export const MOTOTRBO_QCII_UCL_HDR = 0x007b;         // QCII_UCL_DLH (header): head ref @[8:12], count @[12] u32 LE
export const MOTOTRBO_CAPPLUS_UCL_HDR = 0x007a;      // CAPACITY_PLUS_UCL_DLH (header): head ref @[8:12], count @[12] u32 LE
// Phone number list: UCL_GLB_PHONE_NUMBER_DLH_TYPE (CPLayout Type=76). headerDataAreaSize=0 → the header is
// just the 12-byte DLH prefix + head ref @[8:12] (letType 0x0F89 + first let id), NO running-count field
// (unlike the digital/analog UCL headers). Single instance (Min==Max==1). allowEmptyList=true.
export const MOTOTRBO_PHONE_UCL_HDR = 0x004c;        // UCL_GLB_PHONE_NUMBER_DLH: head ref @[8:12], NO count (12-byte header)
export const MOTOTRBO_SCAN_HDR_TYPE = 0x0ff1;      // SCAN_PER_DLH (list header): scan list
export const MOTOTRBO_SCAN_LET_TYPE = 0x0ff0;      // SCAN_PER_DLL (list let): scan member channel
export const MOTOTRBO_RXGROUP_HDR_TYPE = 0x0fb5;   // RX_TG_LIST_DLH (list header): RX group list
export const MOTOTRBO_RXGROUP_LET_TYPE = 0x0fb4;   // RX_TG_LIST_DLL (list let): RX group member contact
export const MOTOTRBO_CAP_RXGROUP_HDR_TYPE = 0x0fa1; // CAPPLUS_RX_TG_LIST_DLH (4001): Capacity Plus RX group list
export const MOTOTRBO_CAP_RXGROUP_LET_TYPE = 0x0fa0; // CAPPLUS_RX_TG_LIST_DLL (4000): Cap+ RX group member contact
export const MOTOTRBO_CAP_RXGROUP_LET_LEN = 10;       // 6-byte prefix + CAPPLUS_RXTG_UCLCOMP i32 ref (same shape as digital RX let)
// Capacity Plus / Roam lists (decrypted Matrix CPLayout, 2026-12-17). Type numbers from the CPLListBlock
// defs: LCP_STLST (Sites) 3969/3968, TRUNK_PER (Cap+ Voice) 4007/4006, DATA_REVERT (Cap+ Data) 4005/4004.
// Site-row ref types: VCLSTIT→4007 (0x0FA7), DTLSTIT→4005 (0x0FA5), RXGRPLSTIT→4001 (0x0FA1). Validated
// against his real codeplug: site row decodes Site ID 1 / "Site1" / Voice "List1" / Data None / RX None.
export const MOTOTRBO_SITES_HDR_TYPE = 0x0f81;     // LCP_STLST_DLH (Capacity Plus "Sites" list header)
export const MOTOTRBO_SITES_LET_TYPE = 0x0f80;     // LCP_STLST_DLL (one site row)
export const MOTOTRBO_VOICE_HDR_TYPE = 0x0fa7;     // TRUNK_PER_LIST_DLH (Cap+ Voice channel list)
export const MOTOTRBO_VOICE_LET_TYPE = 0x0fa6;     // TRUNK_PER_LIST_DLL
export const MOTOTRBO_DATA_HDR_TYPE  = 0x0fa5;     // DATA_REVERT_PER_LIST_DLH (Cap+ Data channel list)
export const MOTOTRBO_DATA_LET_TYPE  = 0x0fa4;     // DATA_REVERT_PER_LIST_DLL
// Roam lists are their OWN ISH type ST_SRCH_LIST ("Site Search"), NOT SCAN_PER. Header ST_SRCH_DLH 4010
// (0x0FAA) + member let ST_SRCH_DLL 4009 (0x0FA9). Carries the SSP_* field family (SSP_SCANLISTALIAS@20,
// SSP_RSSITHRFORROAM@54, member SSP_CNVPERCOMP). A channel's Roam List ref (CP_SCNROAMLISTIT) → 4010; its
// Scan List ref (CP_SCANPERSLISTIT) → SCAN_PER 4081. So scan and roam are DISTINCT list objects.
export const MOTOTRBO_ROAM_HDR_TYPE  = 0x0faa;     // ST_SRCH_DLH (Roam list header)
export const MOTOTRBO_ROAM_LET_TYPE  = 0x0fa9;     // ST_SRCH_DLL (Roam member channel)

// ── ISH list serialization (decrypted vendor CPLayout CPLListBlock) ──
// Every list item's `data` = a fixed PREFIX then the block's field area. The header item (…_DLH)
// carries headerDataAreaSize bytes of fields after a 12-byte prefix; the let item (…_DLL) carries
// listEntrySize bytes after a 6-byte prefix. Validated vs his real codeplug (zone names, contact
// aliases, channel-pool refs all land exactly).
const LIST_HDR_PREFIX = 12;
const LIST_LET_PREFIX = 6;

const FREQ_HZ_PER_UNIT = 5;

/** Minimal structural shape of an ISH item (matches src/main/mototrbo.ts IshItem). */
export interface MototrboItem {
  part: number;
  type: number;
  id: number;
  data: Uint8Array;
}

// ── Enum tables (from PCR.RadioFeatures.Consts.dll CP_*_Lov; byte-validated) ──
export const BANDWIDTH_KHZ: Record<number, string> = { 50: '12.5', 80: '20', 100: '25' };
// CP_PERSTYPE (CP_PERSTYPE_Lov): conventional 0/1 + the Capacity Plus personalities (entitlement unlock).
export const CHANNEL_TYPE: Record<number, string> = {
  0: 'Analog', 1: 'Digital',
  2: 'Capacity Plus System', 3: 'Capacity Plus Voice', 4: 'Capacity Plus Data',
  6: 'Linked Capacity Plus System', 7: 'Linked Capacity Plus Voice', 8: 'Linked Capacity Plus Data',
};
/** Capacity Plus personality codes — all digital-family, and the ones that show the Cap+ channel fields. */
export const CAPPLUS_PERSTYPES = new Set([2, 3, 4, 6, 7, 8]);
export const POWER_LEVEL: Record<number, string> = { 0: 'Low', 1: 'High' };               // CP_TXPWR (1-bit)
export const SQUELCH_TYPE: Record<number, string> = { 0: 'CSQ', 1: 'TPL', 2: 'DPL' };     // CP_XSQCHTY/CP_TXSQCHTY (carrier / CTCSS / DPL)
export const ADMIT_CRITERIA: Record<number, string> = {
  0: 'Always', 1: 'Correct PL/Color Code', 2: 'Channel Free', 3: 'Matching Color Code',
};                                                                                        // CP_TXINHXPLEN
export const TOT_STEP_SEC = 15;                                                           // CP_TOT value × 15 s

/** Field descriptor: a whole-byte value, a bitfield, a multi-byte int, or a UTF-16 string. */
interface Field {
  off: number;
  kind: 'u32' | 'i32' | 'u16' | 'byte' | 'bits' | 'strBE';
  /** for 'bits': [highBit, width] (CPLayout BitOffset.BitSize convention) */
  bits?: [number, number];
  /** for 'strBE': byte length of the fixed field */
  len?: number;
}

// Offsets/bits straight from CNV_PER_CMP_TYPE (Type=4091). RX/TX confirmed: TXFREQ@0x24, RXFREQ@0x28.
const F = {
  rxOnly:       { off: 0x00, kind: 'bits', bits: [7, 1] },   // CP_RXONLYEN
  admit:        { off: 0x00, kind: 'bits', bits: [3, 2] },   // CP_TXINHXPLEN (bits 3..2 — CPLayout; validated vs his byte0=0x58 → "Channel Free")
  channelType:  { off: 0x01, kind: 'byte' },                 // CP_PERSTYPE
  talkaround:   { off: 0x08, kind: 'bits', bits: [3, 1] },   // CP_TALKAROUNDEN
  timeslot:     { off: 0x08, kind: 'bits', bits: [2, 2] },   // CP_SLTASSGMNT (0=slot1,1=slot2)
  power:        { off: 0x10, kind: 'bits', bits: [4, 1] },   // CP_TXPWR
  colorCode:    { off: 0x12, kind: 'bits', bits: [7, 4] },   // CP_COLORCODE
  tot:          { off: 0x14, kind: 'bits', bits: [6, 6] },   // CP_TOT (× 15 s)
  groupListRef: { off: 0x20, kind: 'i32' },                  // CP_TGLISTIT — RX Group List ref (IshType 4021 RX_TG_LIST)
  contactRef:   { off: 0x36, kind: 'i32' },                  // CP_UKPPERS — TX Contact ref (IshType 4030 = 0xFBE digital contact)
  txFreq:       { off: 0x24, kind: 'u32' },                  // CP_TXFREQ (× 5 Hz)
  rxFreq:       { off: 0x28, kind: 'u32' },                  // CP_RXFREQ (× 5 Hz)
  bandwidth:    { off: 0x2d, kind: 'byte' },                 // CP_CHNLBWDTH
  txTone:       { off: 0x30, kind: 'u16' },                  // CP_TXTTPLFREQ (CTCSS × 10 Hz)
  rxTone:       { off: 0x32, kind: 'u16' },                  // CP_RXTPLFREQ (CTCSS × 10 Hz)
  txSquelchTy:  { off: 0x34, kind: 'bits', bits: [7, 2] },   // CP_TXSQCHTY
  rxSquelchTy:  { off: 0x34, kind: 'bits', bits: [5, 2] },   // CP_XSQCHTY
  txDplInv:     { off: 0x34, kind: 'bits', bits: [1, 1] },   // CP_TXDPLINV
  rxDplInv:     { off: 0x34, kind: 'bits', bits: [0, 1] },   // CP_RXDPLINV
  name:         { off: 0x3c, kind: 'strBE', len: 32 },       // CP_CNVPERSALIAS (UTF-16, 16 chars)
  txDpl:        { off: 0x60, kind: 'u16' },                  // CP_TXTDPLCD (octal DPL)
  rxDpl:        { off: 0x62, kind: 'u16' },                  // CP_RXDPLCD
  // Additional conventional fields exposed by the CPS channel screen (FieldAttribute.PCR.
  // ConventionalPersonality: Visible+Editable). Offsets/bits from CNV_PER_CMP_TYPE.
  autoScan:     { off: 0x00, kind: 'bits', bits: [5, 1] },   // CP_UTOSCANEN  "Auto Scan"
  vox:          { off: 0x08, kind: 'bits', bits: [4, 1] },   // CP_VOXSTATE   "VOX"
  loneWorker:   { off: 0x08, kind: 'bits', bits: [0, 1] },   // CP_LONEWORKEN "Lone Worker"
  optionBoard:  { off: 0x0b, kind: 'bits', bits: [0, 1] },   // CP_OPBEN      "Option Board"
  emphasis:     { off: 0x09, kind: 'bits', bits: [1, 2] },   // CP_EMPHASEL   "Voice Emphasis"
  rfAgc:        { off: 0x11, kind: 'bits', bits: [4, 3] },   // CP_ADVRFAGC   "RF AGC"
  audioEnh:     { off: 0x13, kind: 'bits', bits: [6, 2] },   // CP_HCS        "Audio Enhancement"
  squelchLevel: { off: 0x76, kind: 'bits', bits: [7, 4] },   // CP_SQUELCHLEVELSETTING "Squelch Level"
  allowInterrupt:{ off: 0x15, kind: 'bits', bits: [4, 1] },  // CP_VOICECALLINT "Allow Interruption"
  inCallCrit:   { off: 0x15, kind: 'bits', bits: [7, 3] },   // CP_MYCALLADCRTR "In Call Criteria"
  // More conventional CPS channel fields (FieldAttribute.PCR.ConventionalPersonality Visible+Editable;
  // offsets/bits from CNV_PER_CMP_TYPE, bit = high bit). All bit-disjoint from the fields above.
  tocEn:        { off: 0x00, kind: 'bits', bits: [6, 1] },
  arsEn:        { off: 0x34, kind: 'bits', bits: [2, 1] },   // CP_ARSEN (Matrix CPLayout off52 b2) — internal, read-only; gates GNSS Revert   // CP_TOCEN      "DPL Turn-Off Code"
  rxRefFreq:    { off: 0x02, kind: 'bits', bits: [3, 4] },   // CP_RXREFFREQ  "Ref Frequency (MHz)"
  txRefFreq:    { off: 0x02, kind: 'bits', bits: [7, 4] },   // CP_TXREFFREQ  "Ref Frequency (MHz)"
  totRekeyDelay:{ off: 0x03, kind: 'bits', bits: [7, 8] },   // CP_TOTREKEYDELAY "TOT Rekey Delay (sec)"
  rxSigSql:     { off: 0x08, kind: 'bits', bits: [6, 1] },   // CP_RXSIGSQL   "Signaling Squelch"
  voicePrivacy: { off: 0x09, kind: 'bits', bits: [2, 1] },   // CP_VOICEPRIVACYEN "Privacy"
  intrptMsgDly: { off: 0x09, kind: 'bits', bits: [6, 4] },   // CP_INTRPTMSGDLY "Messaging Delay (ms)"
  devMedData:   { off: 0x0a, kind: 'bits', bits: [5, 1] },   // CP_DEVMEDFORINDDATACALL "Data Call Confirmed"
  opOnTich:     { off: 0x0a, kind: 'bits', bits: [4, 1] },   // CP_OPONTICH   "TX Interruptible Frequencies"
  revBurst:     { off: 0x0b, kind: 'bits', bits: [3, 2] },   // CP_REVBURST   "TPL Reverse Burst"
  plReqData:    { off: 0x10, kind: 'bits', bits: [7, 1] },   // CP_PLREQDATA  "PL for Data"
  prvtClStPop:  { off: 0x12, kind: 'bits', bits: [1, 2] },   // CP_PRVTCLSTPOP "Private Call Confirmed"
  iffilter:     { off: 0x2c, kind: 'bits', bits: [2, 1] },   // CP_IFFILTER   "IF Filter Type"
  unmuteRule:   { off: 0x00, kind: 'bits', bits: [1, 2] },   // CP_UNMUTETYPE "Unmute Rule" (0-2)
  compUdpHeader:{ off: 0x09, kind: 'bits', bits: [7, 1] },   // CP_TXCOMPUDPIPHEADEN "Compressed UDP Data Header" (1-bit on Matrix: None/MSI)
  // Per-channel list references + the Enhanced GPS toggle. Only fields the a_MORPHEUS CPS report emits are
  // exposed (CP_ARSEN / CP_ALLSYSCALLEN / CP_TOTWRN are internal on this radio — absent from the report).
  scanListRef:  { off: 0x0c, kind: 'i32' },                  // CP_SCANPERSLISTIT — Scan List ref (IshType 0x0FF1 SCAN_PER_DLH 4081), 0 = None
  roamListRef:  { off: 0x68, kind: 'i32' },                  // CP_STSRCHLSTIT — Roam list ref (IshType 0x0FAA ST_SRCH_DLH 4010), 0 = None. The OEM "Scan/Roam List" field is scan OR roam.
  capVoiceRef:  { off: 0x6c, kind: 'i32' },                  // CP_TRUNKCHANLISTIT — Capacity Plus Voice List ref (0x0FA7 TRUNK_PER 4007), 0 = None (editable in the zone grid)
  capDataRef:   { off: 0x70, kind: 'i32' },                  // CP_DATAREVCHANLISTIT — Capacity Plus Data List ref (0x0FA5 DATA_REVERT 4005), 0 = None (editable in the zone grid)
  siteListRef:  { off: 0x7c, kind: 'i32' },                  // CP_LCPSTLSTIT — Capacity Plus Site List ref (0x0F81 LCP_STLST 3969), 0 = None (editable in the zone grid)
  emSysRef:     { off: 0x1c, kind: 'i32' },                  // CP_EMSYSIT — Emergency System ref, 0 = None
  phoneSysRef:  { off: 0x78, kind: 'i32' },                  // CP_PHONESYSIT — Phone System ref, 0 = None
  privacyAliasRef: { off: 0x64, kind: 'i32' },               // CP_ENHCPRVCYIT — Enhanced Privacy key ref (0x0FAB ENHPRI), 0 = None
  enhancedGps:  { off: 0x3a, kind: 'bits', bits: [4, 1] },   // CP_SCHGPSEN "Enhanced GPS"
  // Entitlement-gated channel features — the OEM CPS hides these unless the matching license/system is
  // installed, but Massi has no entitlement server, so it exposes them all (owner's unlock, 2026-12-14).
  // Bits/offsets from CNV_PER_CMP_TYPE; all bit-disjoint from the fields above.
  ipSiteConnect:       { off: 0x08, kind: 'bits', bits: [7, 1] }, // CP_MLTSTPSNLTIND "IP Site Connect"
  ipscSlot:            { off: 0x11, kind: 'bits', bits: [7, 2] }, // CP_MLTSTSLTEN (0 None/1 Slot1/2 Slot2/3 Slot1&2)
  optionBoardTrunking: { off: 0x0a, kind: 'bits', bits: [6, 1] }, // CP_OBTRUNKMODE "Option Board Trunking"
  enhChannelAccess:    { off: 0x2f, kind: 'bits', bits: [0, 1] }, // CP_TRTEN "Enhanced Channel Access"
  emCallInd:           { off: 0x3a, kind: 'bits', bits: [3, 1] }, // CP_EMCALINDEN "Emergency Call Indication"
  emAlarmInd:          { off: 0x3a, kind: 'bits', bits: [2, 1] }, // CP_EMALRMINDEN "Emergency Alarm Indication"
  emAlarmAck:          { off: 0x3a, kind: 'bits', bits: [0, 1] }, // CP_EMACKEN "Emergency Alarm Ack"
  // Capacity Plus channel fields (shown when Channel Type = a Cap+ personality). Offsets from the OEM
  // channel matrix (matrix4091.json). Beacon raw 0-10 × 480 = ms (max 4800); slots are whole-byte
  // channel IDs (Slot 2 = Slot 1 + 1, OEM Editable=false); Pref Level raw 0-10 = ID0..ID10.
  capPlusBeacon:       { off: 0x15, kind: 'bits', bits: [3, 4] }, // CP_CAPPLUSBEACONINTERVAL (×480 ms)
  capPlusSlot1:        { off: 0x74, kind: 'byte' },              // CP_CAPPLUSCHANNUMSLOT1 "Slot 1 Channel ID"
  capPlusSlot2:        { off: 0x75, kind: 'byte' },              // CP_CAPPLUSCHANNUMSLOT2 "Slot 2 Channel ID" (read-only = Slot1+1)
  capPlusPrefLev:      { off: 0x76, kind: 'bits', bits: [3, 4] }, // CP_CAPPLUSPREFLEV "Preference Level" (ID0..ID10)
  // Channel fields added 2026-12-14 (1:1 audit vs CNV_PER_CMP_TYPE). Offsets/bits straight from the OEM
  // CPLayout; all at default in his codeplug + every sample .ctb, so untouched channels re-encode byte-identical.
  restChanAcqTot: { off: 0x13, kind: 'bits', bits: [4, 5] },  // CP_LOSTAUDTONEINTERVAL "Rest Channel Acquisition TOT (min)" 0-20 (Cap+)
  phoneGateway:   { off: 0x3b, kind: 'bits', bits: [3, 3] },  // CP_PHONEGWEN "Phone Gateway" (v14 3-bit layout @byte 59)
  scf1:           { off: 0x77, kind: 'bits', bits: [4, 1] },  // CP_S1SCF "Shared Channel Frequency · Slot 1" (digital)
  scf2:           { off: 0x77, kind: 'bits', bits: [5, 1] },  // CP_S2SCF "Shared Channel Frequency · Slot 2" (digital)
  gpsRevertRef:   { off: 0x04, kind: 'i32' },                 // CP_GPSRVRTPERSIT "GNSS Revert" (0 None / 0xffff0000 Selected / 0x0FFB<<16|id)
  txSigSysRef:    { off: 0x18, kind: 'i32' },                 // CP_TXSIGSYSIT "Signaling System" TX (0 None / 0x0FCC<<16|id MDC)
  rxSigSysRef:    { off: 0x5c, kind: 'i32' },                 // CP_RXSIGSYSIT "Signaling System" RX (0 None / 0x0FCC<<16|id MDC)
} satisfies Record<string, Field>;
export const CAPPLUS_BEACON_STEP_MS = 480;
// CP_MLTSTSLTEN_Lov (IP Site Connect slot) display labels.
export const IPSC_SLOT: Record<number, string> = { 0: 'None', 1: 'Slot 1', 2: 'Slot 2', 3: 'Slot 1 and 2' };

export interface MototrboChannel {
  /** 1-based channel number for display (no channel 0). */
  number: number;
  /** ISH item id of the backing 0x0FFB record (internal, 0-based). */
  itemId: number;
  name: string;
  rxMHz: number;
  txMHz: number;
  rxOffGrid: boolean;
  txOffGrid: boolean;
  channelType: number;   // CP_PERSTYPE: 0 Analog / 1 Digital / 2-8 Capacity Plus (CHANNEL_TYPE)
  capPlusBeacon: number;   // CP_CAPPLUSBEACONINTERVAL — ms (display; raw×480)
  capPlusSlot1: number;    // CP_CAPPLUSCHANNUMSLOT1 — Slot 1 Channel ID (0-253)
  capPlusSlot2: number;    // CP_CAPPLUSCHANNUMSLOT2 — Slot 2 Channel ID (read-only = Slot1+1)
  capPlusPrefLev: number;  // CP_CAPPLUSPREFLEV — Preference Level 0-10 (ID0..ID10)
  bandwidth: number;     // raw (BANDWIDTH_KHZ); analog only
  power: number;         // 0/1 (POWER_LEVEL)
  rxOnly: boolean;
  talkaround: boolean;
  admit: number;         // ADMIT_CRITERIA
  tot: number;           // seconds (0 = off)
  // analog squelch/tones
  rxSquelchTy: number;   // SQUELCH_TYPE
  txSquelchTy: number;
  rxToneHz: number;      // CTCSS Hz (0 = none)
  txToneHz: number;
  rxDpl: number;         // DPL octal code (0 = none)
  txDpl: number;
  rxDplInvert: boolean;
  txDplInvert: boolean;
  // digital
  colorCode: number;
  timeslot: number;      // 0 = slot 1, 1 = slot 2
  contactRef: number;    // CP_UKPPERS @0x36 — TX Contact (0xFBE digital contact), 0 = None
  groupListRef: number;  // CP_TGLISTIT @0x20 — RX Group List (0xFB5), 0 = None
  scanListRef: number;   // CP_SCANPERSLISTIT @0x0C — Scan List (0xFF1 scan 4081), 0 = None
  roamListRef?: number;  // CP_STSRCHLSTIT @0x68 — Roam list (0xFAA ST_SRCH 4010), 0 = None. OEM "Scan/Roam List" = scan OR roam.
  capVoiceRef?: number;  // CP_TRUNKCHANLISTIT @0x6C — Capacity Plus Voice List (0xFA7 4007), 0 = None (read-only)
  capDataRef?: number;   // CP_DATAREVCHANLISTIT @0x70 — Capacity Plus Data List (0xFA5 4005), 0 = None (read-only)
  siteListRef?: number;  // CP_LCPSTLSTIT @0x7C — Capacity Plus Site List (0xF81 3969), 0 = None (read-only)
  emSysRef: number;      // CP_EMSYSIT @0x1C — Emergency System, 0 = None
  phoneSysRef: number;   // CP_PHONESYSIT @0x78 — Phone System, 0 = None
  privacyAliasRef: number; // CP_ENHCPRVCYIT @0x64 — Enhanced Privacy key (0x0FAB ENHPRI), 0 = None
  enhancedGps: boolean;  // CP_SCHGPSEN "Enhanced GPS"
  // Entitlement-gated features (exposed; see F-table note).
  ipSiteConnect: boolean;       // CP_MLTSTPSNLTIND
  ipscSlot: number;             // CP_MLTSTSLTEN (0-3)
  optionBoardTrunking: boolean; // CP_OBTRUNKMODE
  enhChannelAccess: boolean;    // CP_TRTEN
  emCallInd: boolean;           // CP_EMCALINDEN
  emAlarmInd: boolean;          // CP_EMALRMINDEN
  emAlarmAck: boolean;          // CP_EMACKEN
  // additional conventional CPS fields
  autoScan: boolean;
  vox: boolean;
  loneWorker: boolean;
  optionBoard: boolean;
  emphasis: number;        // EMPHASEL (analog)
  rfAgc: number;           // ADVRFAGC (analog)
  audioEnh: number;        // HCS (analog)
  squelchLevel: number;    // SQUELCHLEVELSETTING 0..9 (analog)
  allowInterrupt: boolean; // VOICECALLINT (digital)
  inCallCrit: number;      // MYCALLADCRTR (digital)
  tocEn: boolean;          // TOCEN "DPL Turn-Off Code"
  arsEn?: boolean;         // CP_ARSEN — read-only (not shown by the OEM); OEM greys GNSS Revert when ARS is DISABLED
  rxRefFreq: number;       // RXREFFREQ "Ref Frequency (MHz)"
  txRefFreq: number;       // TXREFFREQ "Ref Frequency (MHz)"
  totRekeyDelay: number;   // TOTREKEYDELAY (sec)
  rxSigSql: number;        // RXSIGSQL "Signaling Squelch"
  voicePrivacy: boolean;   // VOICEPRIVACYEN "Privacy"
  intrptMsgDly: number;    // INTRPTMSGDLY (ms, digital)
  devMedData: boolean;     // DEVMEDFORINDDATACALL "Data Call Confirmed" (digital)
  opOnTich: boolean;       // OPONTICH "TX Interruptible Frequencies"
  revBurst: number;        // REVBURST "TPL Reverse Burst"
  plReqData: boolean;      // PLREQDATA "PL for Data"
  prvtClStPop: boolean;    // PRVTCLSTPOP "Private Call Confirmed" (digital)
  iffilter: number;        // IFFILTER "IF Filter Type" (analog)
  unmuteRule: number;      // UNMUTETYPE "Unmute Rule" (0 Std / 1 And+Std / 2 And+Or)
  compUdpHeader: number;   // TXCOMPUDPIPHEADEN "Compressed UDP Data Header" (0 None / 1 MSI; Matrix 1-bit)
  restChanAcqTot: number;  // CP_LOSTAUDTONEINTERVAL "Rest Channel Acquisition TOT (min)" 0-20 (Cap+)
  phoneGateway: number;    // CP_PHONEGWEN "Phone Gateway" 0-5 (digital)
  scf1: boolean;           // CP_S1SCF "Shared Channel Frequency · Slot 1" (digital)
  scf2: boolean;           // CP_S2SCF "Shared Channel Frequency · Slot 2" (digital)
  gpsRevertRef: number;    // CP_GPSRVRTPERSIT "GNSS Revert" u32 ref (0 None / 0xffff0000 Selected / channel)
  txSigSysRef: number;     // CP_TXSIGSYSIT "Signaling System" TX u32 ref (0 None / MDC system) — analog
  rxSigSysRef: number;     // CP_RXSIGSYSIT "Signaling System" RX u32 ref (0 None / MDC system) — analog
  /** Full 132-byte record, preserved verbatim for byte-identical round-trip. */
  raw: Uint8Array;
}

// ── low-level field access ──
const rdU16 = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
const rdU32 = (b: Uint8Array, o: number) => (b[o] * 0x1000000 + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]) >>> 0;
function wrU16(b: Uint8Array, o: number, v: number) { b[o] = (v >>> 8) & 0xff; b[o + 1] = v & 0xff; }
// DPL codes: the radio stores the code's OCTAL value as a binary u16 (DPL 023 = 0o23 = 19 raw); the OEM .ctb, the
// OEM UI and Massi's editor (TRBO_DPL_CODES) use the octal DIGITS (23). Verified vs the OEM CPS's own .ctb of the same
// radio (2026-12-22 oracle audit: raw 19 ⇔ CP_RXDPLCD "23"). Before this, Massi showed D019 and would have written
// DPL 027 when 023 was picked.
export function dplFromRaw(raw: number): number { return raw ? Number(raw.toString(8)) : 0; }
export function dplToRaw(code: number): number { const s = String(code ?? 0); return /^[0-7]{1,4}$/.test(s) ? parseInt(s, 8) : NaN; }
function wrU32(b: Uint8Array, o: number, v: number) { b[o] = (v >>> 24) & 0xff; b[o + 1] = (v >>> 16) & 0xff; b[o + 2] = (v >>> 8) & 0xff; b[o + 3] = v & 0xff; }
const rdU24 = (b: Uint8Array, o: number) => ((b[o] << 16) | (b[o + 1] << 8) | b[o + 2]) >>> 0;   // 24-bit BE (Cap+ Call ID)
function wrU24(b: Uint8Array, o: number, v: number) { b[o] = (v >>> 16) & 0xff; b[o + 1] = (v >>> 8) & 0xff; b[o + 2] = v & 0xff; }

function rdBits(b: Uint8Array, f: Field): number {
  const [hi, w] = f.bits!;
  return (b[f.off] >> (hi - w + 1)) & ((1 << w) - 1);
}
function wrBits(b: Uint8Array, f: Field, v: number) {
  const [hi, w] = f.bits!;
  const shift = hi - w + 1;
  const mask = ((1 << w) - 1) << shift;
  b[f.off] = (b[f.off] & ~mask) | ((v << shift) & mask);
}
function rdStrBE(b: Uint8Array, f: Field): string {
  // UTF-16 big-endian, NUL-terminated within the fixed field.
  let s = '';
  for (let i = 0; i < f.len!; i += 2) {
    const c = (b[f.off + i] << 8) | b[f.off + i + 1];
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}
function wrStrBE(b: Uint8Array, f: Field, s: string) {
  for (let i = 0; i < f.len!; i++) b[f.off + i] = 0;
  const n = Math.min(s.length, f.len! / 2);
  for (let i = 0; i < n; i++) { const c = s.charCodeAt(i); b[f.off + i * 2] = (c >> 8) & 0xff; b[f.off + i * 2 + 1] = c & 0xff; }
}

export function unitsToMHz(units: number): number { return (units * FREQ_HZ_PER_UNIT) / 1e6; }
export function mhzToUnits(mhz: number): number { return Math.round((mhz * 1e6) / FREQ_HZ_PER_UNIT); }
const offGrid = (units: number) => ((units * FREQ_HZ_PER_UNIT) % 2500) !== 0;

/** Parse one 132-byte 0x0FFB channel record. `number` is the 1-based display index. */
export function parseChannelRecord(raw: Uint8Array, number: number, itemId: number): MototrboChannel {
  if (raw.length !== MOTOTRBO_CHANNEL_LEN) {
    throw new Error(`MOTOTRBO channel record must be ${MOTOTRBO_CHANNEL_LEN} bytes, got ${raw.length}`);
  }
  const txU = rdU32(raw, F.txFreq.off);
  const rxU = rdU32(raw, F.rxFreq.off);
  return {
    number, itemId,
    name: rdStrBE(raw, F.name),
    txMHz: unitsToMHz(txU),
    rxMHz: unitsToMHz(rxU),
    txOffGrid: offGrid(txU),
    rxOffGrid: offGrid(rxU),
    channelType: raw[F.channelType.off],
    capPlusBeacon: rdBits(raw, F.capPlusBeacon) * CAPPLUS_BEACON_STEP_MS,
    capPlusSlot1: raw[F.capPlusSlot1.off],
    capPlusSlot2: raw[F.capPlusSlot2.off],
    capPlusPrefLev: rdBits(raw, F.capPlusPrefLev),
    bandwidth: raw[F.bandwidth.off],
    power: rdBits(raw, F.power),
    rxOnly: rdBits(raw, F.rxOnly) === 1,
    talkaround: rdBits(raw, F.talkaround) === 1,
    admit: rdBits(raw, F.admit),
    tot: rdBits(raw, F.tot) * TOT_STEP_SEC,
    rxSquelchTy: rdBits(raw, F.rxSquelchTy),
    txSquelchTy: rdBits(raw, F.txSquelchTy),
    rxToneHz: rdU16(raw, F.rxTone.off) / 10,
    txToneHz: rdU16(raw, F.txTone.off) / 10,
    rxDpl: dplFromRaw(rdU16(raw, F.rxDpl.off)),
    txDpl: dplFromRaw(rdU16(raw, F.txDpl.off)),
    rxDplInvert: rdBits(raw, F.rxDplInv) === 1,
    txDplInvert: rdBits(raw, F.txDplInv) === 1,
    colorCode: rdBits(raw, F.colorCode),
    // CP_SLTASSGMNT is a 2-bit ONE-HOT enum: raw 1 = Slot 1, raw 2 = Slot 2 (see
    // mototrbo_tables.ts SLTASSGMNT). The renderer + .ctb path (ctb.ts SLOT_MAP) use the
    // internal 0=Slot1/1=Slot2 convention, so normalize here (raw 2 -> 1, else 0).
    timeslot: rdBits(raw, F.timeslot) === 2 ? 1 : 0,
    contactRef: rdU32(raw, F.contactRef.off),      // CP_UKPPERS @0x36 — TX Contact (0xFBE digital contact)
    groupListRef: rdU32(raw, F.groupListRef.off),  // CP_TGLISTIT @0x20 — RX Group List (0xFB5)
    scanListRef: rdU32(raw, F.scanListRef.off),    // CP_SCANPERSLISTIT @0x0C — Scan List (0xFF1)
    roamListRef: rdU32(raw, F.roamListRef.off),    // CP_STSRCHLSTIT @0x68 — Roam list (0xFAA ST_SRCH)
    capVoiceRef: rdU32(raw, F.capVoiceRef.off),    // CP_TRUNKCHANLISTIT @0x6C — Cap+ Voice List (read-only)
    capDataRef: rdU32(raw, F.capDataRef.off),      // CP_DATAREVCHANLISTIT @0x70 — Cap+ Data List (read-only)
    siteListRef: rdU32(raw, F.siteListRef.off),    // CP_LCPSTLSTIT @0x7C — Cap+ Site List (read-only)
    emSysRef: rdU32(raw, F.emSysRef.off),          // CP_EMSYSIT @0x1C — Emergency System
    phoneSysRef: rdU32(raw, F.phoneSysRef.off),    // CP_PHONESYSIT @0x78 — Phone System
    privacyAliasRef: rdU32(raw, F.privacyAliasRef.off), // CP_ENHCPRVCYIT @0x64 — Enhanced Privacy key (0x0FAB)
    enhancedGps: rdBits(raw, F.enhancedGps) === 1,
    ipSiteConnect: rdBits(raw, F.ipSiteConnect) === 1,
    ipscSlot: rdBits(raw, F.ipscSlot),
    optionBoardTrunking: rdBits(raw, F.optionBoardTrunking) === 1,
    enhChannelAccess: rdBits(raw, F.enhChannelAccess) === 1,
    emCallInd: rdBits(raw, F.emCallInd) === 1,
    emAlarmInd: rdBits(raw, F.emAlarmInd) === 1,
    emAlarmAck: rdBits(raw, F.emAlarmAck) === 1,
    autoScan: rdBits(raw, F.autoScan) === 1,
    vox: rdBits(raw, F.vox) === 1,
    loneWorker: rdBits(raw, F.loneWorker) === 1,
    optionBoard: rdBits(raw, F.optionBoard) === 1,
    emphasis: rdBits(raw, F.emphasis),
    rfAgc: rdBits(raw, F.rfAgc),
    audioEnh: rdBits(raw, F.audioEnh),
    squelchLevel: rdBits(raw, F.squelchLevel),
    allowInterrupt: rdBits(raw, F.allowInterrupt) === 1,
    inCallCrit: rdBits(raw, F.inCallCrit),
    tocEn: rdBits(raw, F.tocEn) === 1,
    arsEn: rdBits(raw, F.arsEn) === 1,
    rxRefFreq: rdBits(raw, F.rxRefFreq),
    txRefFreq: rdBits(raw, F.txRefFreq),
    totRekeyDelay: rdBits(raw, F.totRekeyDelay),
    rxSigSql: rdBits(raw, F.rxSigSql),
    voicePrivacy: rdBits(raw, F.voicePrivacy) === 1,
    intrptMsgDly: rdBits(raw, F.intrptMsgDly),
    devMedData: rdBits(raw, F.devMedData) === 1,
    opOnTich: rdBits(raw, F.opOnTich) === 1,
    revBurst: rdBits(raw, F.revBurst),
    plReqData: rdBits(raw, F.plReqData) === 1,
    prvtClStPop: rdBits(raw, F.prvtClStPop) !== 0,
    iffilter: rdBits(raw, F.iffilter),
    unmuteRule: rdBits(raw, F.unmuteRule),
    compUdpHeader: rdBits(raw, F.compUdpHeader),
    restChanAcqTot: rdBits(raw, F.restChanAcqTot),
    phoneGateway: rdBits(raw, F.phoneGateway),
    scf1: rdBits(raw, F.scf1) === 1,
    scf2: rdBits(raw, F.scf2) === 1,
    gpsRevertRef: rdU32(raw, F.gpsRevertRef.off),
    txSigSysRef: rdU32(raw, F.txSigSysRef.off),
    rxSigSysRef: rdU32(raw, F.rxSigSysRef.off),
    raw: Uint8Array.from(raw),
  };
}

/**
 * Re-encode a channel: start from the preserved raw bytes and overwrite each mapped field in
 * place. An unedited channel round-trips byte-identical; a changed field touches only its own
 * bytes/bits. Unmapped bytes are untouched.
 */
export function encodeChannelRecord(ch: MototrboChannel): Uint8Array {
  const out = Uint8Array.from(ch.raw);
  wrU32(out, F.txFreq.off, mhzToUnits(ch.txMHz));
  wrU32(out, F.rxFreq.off, mhzToUnits(ch.rxMHz));
  wrStrBE(out, F.name, ch.name);
  out[F.channelType.off] = ch.channelType & 0xff;
  wrBits(out, F.capPlusBeacon, Math.round((ch.capPlusBeacon ?? 0) / CAPPLUS_BEACON_STEP_MS));
  out[F.capPlusSlot1.off] = (ch.capPlusSlot1 ?? 0) & 0xff;
  out[F.capPlusSlot2.off] = (ch.capPlusSlot2 ?? 0) & 0xff;
  wrBits(out, F.capPlusPrefLev, ch.capPlusPrefLev ?? 0);
  out[F.bandwidth.off] = ch.bandwidth & 0xff;
  wrBits(out, F.power, ch.power);
  wrBits(out, F.rxOnly, ch.rxOnly ? 1 : 0);
  wrBits(out, F.talkaround, ch.talkaround ? 1 : 0);
  wrBits(out, F.admit, ch.admit);
  wrBits(out, F.tot, Math.round(ch.tot / TOT_STEP_SEC));
  wrBits(out, F.rxSquelchTy, ch.rxSquelchTy);
  wrBits(out, F.txSquelchTy, ch.txSquelchTy);
  wrU16(out, F.rxTone.off, Math.round(ch.rxToneHz * 10));
  wrU16(out, F.txTone.off, Math.round(ch.txToneHz * 10));
  { const r = dplToRaw(ch.rxDpl), t = dplToRaw(ch.txDpl);     // invalid (non-octal) code → keep the radio's own bytes
    if (!Number.isNaN(r)) wrU16(out, F.rxDpl.off, r);
    if (!Number.isNaN(t)) wrU16(out, F.txDpl.off, t); }
  wrBits(out, F.rxDplInv, ch.rxDplInvert ? 1 : 0);
  wrBits(out, F.txDplInv, ch.txDplInvert ? 1 : 0);
  wrBits(out, F.colorCode, ch.colorCode);
  // CP_SLTASSGMNT only applies to DIGITAL channels (channelType !== 0). Map the internal 0/1 back
  // to the radio's one-hot enum: Slot 1 -> raw 1, Slot 2 -> raw 2. For analog channels there is no
  // slot, so leave byte 0x08's slot bits exactly as they were in the preserved raw (writing a value
  // would clobber an analog record that legitimately has those bits clear).
  if (ch.channelType !== 0) wrBits(out, F.timeslot, ch.timeslot === 1 ? 2 : 1);
  wrBits(out, F.autoScan, ch.autoScan ? 1 : 0);
  wrBits(out, F.vox, ch.vox ? 1 : 0);
  wrBits(out, F.loneWorker, ch.loneWorker ? 1 : 0);
  wrBits(out, F.optionBoard, ch.optionBoard ? 1 : 0);
  wrBits(out, F.emphasis, ch.emphasis);
  wrBits(out, F.rfAgc, ch.rfAgc);
  wrBits(out, F.audioEnh, ch.audioEnh);
  wrBits(out, F.squelchLevel, ch.squelchLevel);
  wrBits(out, F.allowInterrupt, ch.allowInterrupt ? 1 : 0);
  wrBits(out, F.inCallCrit, ch.inCallCrit);
  wrBits(out, F.tocEn, ch.tocEn ? 1 : 0);
  wrBits(out, F.rxRefFreq, ch.rxRefFreq);
  wrBits(out, F.txRefFreq, ch.txRefFreq);
  wrBits(out, F.totRekeyDelay, ch.totRekeyDelay);
  wrBits(out, F.rxSigSql, ch.rxSigSql);
  wrBits(out, F.voicePrivacy, ch.voicePrivacy ? 1 : 0);
  wrBits(out, F.intrptMsgDly, ch.intrptMsgDly);
  wrBits(out, F.devMedData, ch.devMedData ? 1 : 0);
  wrBits(out, F.opOnTich, ch.opOnTich ? 1 : 0);
  wrBits(out, F.revBurst, ch.revBurst);
  wrBits(out, F.plReqData, ch.plReqData ? 1 : 0);
  wrBits(out, F.prvtClStPop, ch.prvtClStPop ? 1 : 0);
  wrBits(out, F.iffilter, ch.iffilter);
  wrBits(out, F.unmuteRule, ch.unmuteRule);
  wrBits(out, F.compUdpHeader, ch.compUdpHeader);
  // Item references ([refType:2 BE][refId:2 BE], 0 = None): TX Contact (CP_UKPPERS) + RX Group
  // List (CP_TGLISTIT). Writing the parsed value is a no-op for unchanged channels (preserved in raw).
  wrU32(out, F.contactRef.off, (ch.contactRef ?? 0) >>> 0);
  wrU32(out, F.groupListRef.off, (ch.groupListRef ?? 0) >>> 0);
  wrU32(out, F.scanListRef.off, (ch.scanListRef ?? 0) >>> 0);
  wrU32(out, F.roamListRef.off, (ch.roamListRef ?? 0) >>> 0);  // CP_STSRCHLSTIT — Roam list (editable via the Scan/Roam List dropdown)
  // Capacity Plus list refs — editable in the OEM zone grid (IMG_0415). Overlay only when the field is present (parse
  // always sets them), so an untouched record stays byte-identical. Offsets per CPLayout: 108 / 112 / 124.
  if (ch.capVoiceRef !== undefined) wrU32(out, F.capVoiceRef.off, ch.capVoiceRef >>> 0);   // CP_TRUNKCHANLISTIT
  if (ch.capDataRef !== undefined) wrU32(out, F.capDataRef.off, ch.capDataRef >>> 0);      // CP_DATAREVCHANLISTIT
  if (ch.siteListRef !== undefined) wrU32(out, F.siteListRef.off, ch.siteListRef >>> 0);   // CP_LCPSTLSTIT
  // Cap+ Voice/Data/Site refs are read-only in Massi — preserved in raw (writing the parsed value would be a no-op).
  wrU32(out, F.emSysRef.off, (ch.emSysRef ?? 0) >>> 0);
  wrU32(out, F.phoneSysRef.off, (ch.phoneSysRef ?? 0) >>> 0);
  wrU32(out, F.privacyAliasRef.off, (ch.privacyAliasRef ?? 0) >>> 0);
  wrBits(out, F.enhancedGps, ch.enhancedGps ? 1 : 0);
  wrBits(out, F.ipSiteConnect, ch.ipSiteConnect ? 1 : 0);
  wrBits(out, F.ipscSlot, ch.ipscSlot);
  wrBits(out, F.optionBoardTrunking, ch.optionBoardTrunking ? 1 : 0);
  wrBits(out, F.enhChannelAccess, ch.enhChannelAccess ? 1 : 0);
  wrBits(out, F.emCallInd, ch.emCallInd ? 1 : 0);
  wrBits(out, F.emAlarmInd, ch.emAlarmInd ? 1 : 0);
  wrBits(out, F.emAlarmAck, ch.emAlarmAck ? 1 : 0);
  wrBits(out, F.restChanAcqTot, ch.restChanAcqTot ?? 5);
  wrBits(out, F.phoneGateway, ch.phoneGateway ?? 0);
  wrBits(out, F.scf1, ch.scf1 ? 1 : 0);
  wrBits(out, F.scf2, ch.scf2 ? 1 : 0);
  wrU32(out, F.gpsRevertRef.off, (ch.gpsRevertRef ?? 0) >>> 0);
  wrU32(out, F.txSigSysRef.off, (ch.txSigSysRef ?? 0) >>> 0);
  wrU32(out, F.rxSigSysRef.off, (ch.rxSigSysRef ?? 0) >>> 0);
  return out;
}

/**
 * Build the ordered channel list from a radio read. Order follows the 0x0FFD pointer table
 * (refType @ offset 4, refId @ offset 6, both big-endian); otherwise ascending item id.
 */
export function channelsFromItems(items: MototrboItem[]): MototrboChannel[] {
  const records = new Map<number, MototrboItem>();
  for (const it of items) {
    if (it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_TYPE && it.data.length === MOTOTRBO_CHANNEL_LEN) {
      records.set(it.id, it);
    }
  }
  // Channel display order = the OEM's: FOLLOW each zone's assignment chain via its next-pointers
  // (NOT let-id order). A let (0x0FFD) = [6-byte prefix][ref: type@6 BE, id@8 BE] and links to the
  // NEXT let at [0:2]=type(0x0FFD), [2:4]=id (next type 0 = end of that chain). The zone header
  // (0x0FFC) points at its chain head: FTLLISH type @8, head let id @10. HW-verified on his codeplug:
  // zone "GMRS General A" head=let1 chains let1->15 (GMRS1..GMRS 15 = ch 1..15), and a dangling let0
  // (GMRS 16) is appended AFTER the chain as ch 16 — ordering by let-id wrongly put GMRS 16 first.
  const lets = new Map<number, Uint8Array>();
  for (const it of items) {
    if (it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_PTR_TYPE && it.data.length >= LIST_LET_PREFIX + 4) lets.set(it.id, it.data);
  }
  const refOf = (d: Uint8Array): number | null => {
    const t = (d[LIST_LET_PREFIX] << 8) | d[LIST_LET_PREFIX + 1];
    return t === MOTOTRBO_CHANNEL_TYPE ? ((d[LIST_LET_PREFIX + 2] << 8) | d[LIST_LET_PREFIX + 3]) : null;
  };
  const nextLetOf = (d: Uint8Array): number | null =>
    d.length >= 4 && ((d[0] << 8) | d[1]) === MOTOTRBO_CHANNEL_PTR_TYPE ? ((d[2] << 8) | d[3]) : null;
  const order: number[] = [];
  const visited = new Set<number>();
  const pushRec = (recId: number | null) => { if (recId !== null && records.has(recId) && !order.includes(recId)) order.push(recId); };
  const walkChain = (headLet: number | null) => {
    let cur = headLet, guard = 0;
    while (cur !== null && lets.has(cur) && !visited.has(cur) && guard++ < 100000) {
      visited.add(cur);
      const d = lets.get(cur)!;
      pushRec(refOf(d));
      cur = nextLetOf(d);
    }
  };
  // 1) Walk each zone's chain, zones in id order (OEM display order for the single/typical case).
  const zones = items
    .filter((it) => it.part === 0x80 && it.type === MOTOTRBO_ZONE_HDR_TYPE && it.data.length >= 12)
    .sort((a, b) => a.id - b.id);
  for (const z of zones) {
    const headType = (z.data[8] << 8) | z.data[9];
    const headLet = (z.data[10] << 8) | z.data[11];
    if (headType === MOTOTRBO_CHANNEL_PTR_TYPE) walkChain(headLet);
  }
  // 2) Dangling lets not reached by any zone chain, in let-id order (OEM still lists these, e.g. GMRS 16).
  for (const letId of [...lets.keys()].sort((a, b) => a - b)) if (!visited.has(letId)) { visited.add(letId); pushRec(refOf(lets.get(letId)!)); }
  // 3) Records with no let at all, by record id.
  for (const id of [...records.keys()].sort((a, b) => a - b)) pushRec(id);
  return order.map((id, i) => parseChannelRecord(records.get(id)!.data, i + 1, id));
}

/** Merge edited channels back into the ISH item list (new list; only 0x0FFB records by id change). */
// Fields the OEM recomputes at compile time from other channel fields (PCR.RadioFeatures.CompileLogic converters, Matrix).
// Applied to a channel only when its record actually changed, like the OEM Pack — untouched records stay byte-identical.
// Validated 116/116 on Spare-05's real codeplug (2026-12-23).
const CP_TXDEV_OFF = 44;            // CP_TXDEV bits 1-0: CP_TXDEV_Converter (12.5 kHz → ID2PT5 3, 20 → ID4 1, 25 → ID5 2)
const CP_USELD_OFF = 52;            // CP_USELD bit 3: CP_USELD_Base_Converter
const DIGITAL_SIG_SYS_REF = 0x0fbd0000;   // CP_TXSIGSYSIT / CP_RXSIGSYSIT on digital-family channels → SignalingSystems[0]
function deriveCompiledChannel(d: Uint8Array, ch: MototrboChannel): void {
  const conv = ch.channelType === 0 || ch.channelType === 1;   // ANLGCONV / DGTLCONV6PT25 (SELECT5 = 0 too)
  if (conv) {
    const dev = ch.bandwidth === 50 ? 3 : ch.bandwidth === 80 ? 1 : ch.bandwidth === 100 ? 2 : -1;
    if (dev >= 0) d[CP_TXDEV_OFF] = (d[CP_TXDEV_OFF] & ~0x03) | dev;
  }
  const matched = Math.abs((ch.rxMHz || 0) - (ch.txMHz || 0)) < 1e-7 && (ch.rxSquelchTy || 0) === (ch.txSquelchTy || 0)
    && Math.abs((ch.rxToneHz || 0) - (ch.txToneHz || 0)) < 1e-6 && (ch.rxDpl || 0) === (ch.txDpl || 0) && !!ch.rxDplInvert === !!ch.txDplInvert;
  const useld = conv && matched && !((ch.roamListRef ?? 0) >>> 0) ? 1 : 0;
  d[CP_USELD_OFF] = (d[CP_USELD_OFF] & ~0x08) | (useld << 3);
  if (ch.channelType !== 0) { wrU32(d, F.txSigSysRef.off, DIGITAL_SIG_SYS_REF); wrU32(d, F.rxSigSysRef.off, DIGITAL_SIG_SYS_REF); }
}
export function applyChannels(items: MototrboItem[], channels: MototrboChannel[]): MototrboItem[] {
  const edited = new Map<number, Uint8Array>();
  const orig = new Map<number, Uint8Array>();
  for (const it of items) if (it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_TYPE) orig.set(it.id, it.data);
  for (const ch of channels) {
    const enc = encodeChannelRecord(ch); const o = orig.get(ch.itemId);
    if (!o || o.length !== enc.length || o.some((v, i) => v !== enc[i])) deriveCompiledChannel(enc, ch);
    edited.set(ch.itemId, enc);
  }
  return items.map((it) =>
    (it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_TYPE && edited.has(it.id))
      ? { ...it, data: edited.get(it.id)! } : it);
}

// ── Structural list rebuild: add / delete channels (zone-faithful) ──
// The channel pool = 0x0FFB records. Channel→zone membership = 0x0FFD assignment lets (ZN_PER_ASGN),
// grouped into ONE linked chain PER ZONE (the zone header 0x0FFC points to its chain's head let id).
// 12-byte let: [0:2] next.type (0x0FFD, 0 at the tail of that zone's chain)  [2:4] next.id (0 at tail)
//              [4:6] 0x0001 (marker)  [6:8] ref.type (0x0FFB)  [8:10] ref.id (record id)  [10:12] 0x0000
// A channel can appear in several zones. A faithful rebuild preserves EACH zone's chain and its head
// pointer (NOT merge them): add/delete at the pool level, re-thread every zone chain around the change.
// Validated: rebuilding his unchanged codeplug reproduces every 0x0FFB + 0x0FFD item byte-identically.
const PTR_LET_LEN = 12;
const ZONE_HDR_HEAD_OFF = 8;  // zone header FTLLISH: [8:10] = ref type (0x0FFD list / 0 = None), [10:12] = head let id
// Zone kind discriminator @ [4:6]: 0x0010 = a user zone, 0x00a0 = the master Channel Pool. This is the
// RELIABLE pool/user test — NOT the FTLLISH type, because an EMPTY user zone has FTLLISH None ([8:12]=0)
// just like the pool, and a non-empty zone's head let id may legitimately be 0 (his "GMRS General A").
const ZONE_KIND_OFF = 4;
const ZONE_KIND_USER = 0x0010;
const isUserZone = (d: Uint8Array): boolean => ((d[ZONE_KIND_OFF] << 8) | d[ZONE_KIND_OFF + 1]) === ZONE_KIND_USER;
// Set a zone header's FTLLISH head: null = None ([8:12]=0), else type 0x0FFD + the let id.
function setZoneHead(d: Uint8Array, headLetId: number | null): void {
  if (headLetId === null) { d[8] = 0; d[9] = 0; d[10] = 0; d[11] = 0; return; }
  d[8] = (MOTOTRBO_CHANNEL_PTR_TYPE >> 8) & 0xff; d[9] = MOTOTRBO_CHANNEL_PTR_TYPE & 0xff;
  d[10] = (headLetId >> 8) & 0xff; d[11] = headLetId & 0xff;
}

interface LetRef { letId: number; recId: number; }

/** Read every zone's assignment chain: ordered {letId, recId}, keyed by its head let id. */
function readAssignChains(items: MototrboItem[]): Map<number, LetRef[]> {
  const lets = new Map<number, Uint8Array>();
  for (const it of items) if (it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_PTR_TYPE && it.data.length >= PTR_LET_LEN) lets.set(it.id, it.data);
  const pointedTo = new Set<number>();
  for (const d of lets.values()) if (((d[0] << 8) | d[1]) === MOTOTRBO_CHANNEL_PTR_TYPE) pointedTo.add((d[2] << 8) | d[3]);
  const chains = new Map<number, LetRef[]>();
  for (const head of lets.keys()) {
    if (pointedTo.has(head)) continue;  // only chain heads
    const chain: LetRef[] = []; const seen = new Set<number>(); let cur: number | null = head;
    while (cur !== null && lets.has(cur) && !seen.has(cur)) {
      seen.add(cur); const d: Uint8Array = lets.get(cur)!;
      chain.push({ letId: cur, recId: (d[8] << 8) | d[9] });
      cur = ((d[0] << 8) | d[1]) === MOTOTRBO_CHANNEL_PTR_TYPE ? ((d[2] << 8) | d[3]) : null;
    }
    chains.set(head, chain);
  }
  return chains;
}

function buildAssignLet(nextLetId: number | null, recordId: number): Uint8Array {
  const d = new Uint8Array(PTR_LET_LEN);
  if (nextLetId !== null) { d[0] = (MOTOTRBO_CHANNEL_PTR_TYPE >> 8) & 0xff; d[1] = MOTOTRBO_CHANNEL_PTR_TYPE & 0xff; d[2] = (nextLetId >> 8) & 0xff; d[3] = nextLetId & 0xff; }
  d[4] = 0x00; d[5] = 0x01;
  d[6] = (MOTOTRBO_CHANNEL_TYPE >> 8) & 0xff; d[7] = MOTOTRBO_CHANNEL_TYPE & 0xff;
  d[8] = (recordId >> 8) & 0xff; d[9] = recordId & 0xff;
  return d;
}

/** A blank channel record cloned from an existing one (preserves reserved/feature-gated bytes). */
export function blankChannelRecord(template: Uint8Array): Uint8Array {
  return Uint8Array.prototype.slice.call(template);
}

// ── Zone add / delete ──
// Zones are an ISH item set (0x0FFC headers), ordered by the zoneIndex field @ hdr+34; they are NOT
// chained among themselves (every header's [0:8] prefix is the same constant). A zone header holds a
// name (@12, 32-byte UTF-16 BE), zoneType (@44), zoneIndex (@46 u16) and its own assignment-chain head
// pointer (FTLLISH: type @8 = 0x0FFD, head let id @10). Adding = a new 0x0FFC item (empty chain);
// deleting = dropping the item (its 0x0FFD lets are dropped by rebuildZoneAssignments, which only
// rebuilds chains for zones still present).
const ZONE_NAME_OFF = LIST_HDR_PREFIX;        // 12
const ZONE_TYPE_OFF = LIST_HDR_PREFIX + 32;   // 44
const ZONE_INDEX_OFF = LIST_HDR_PREFIX + 34;  // 46

/** Read a zone header's name (32-byte UTF-16 BE, null-padded). */
export function zoneName(data: Uint8Array): string {
  let s = '';
  for (let i = 0; i < 16; i++) { const c = (data[ZONE_NAME_OFF + i * 2] << 8) | data[ZONE_NAME_OFF + i * 2 + 1]; if (!c) break; s += String.fromCharCode(c); }
  return s;
}

/** Write a zone header's name into a clone (16 chars max, UTF-16 BE, null-padded). */
function setZoneName(d: Uint8Array, name: string): void {
  for (let i = 0; i < 32; i++) d[ZONE_NAME_OFF + i] = 0;
  const nm = (name || '').slice(0, 16);
  for (let i = 0; i < nm.length; i++) { const c = nm.charCodeAt(i); d[ZONE_NAME_OFF + i * 2] = (c >> 8) & 0xff; d[ZONE_NAME_OFF + i * 2 + 1] = c & 0xff; }
}

/** Build a new user-zone header cloned from a template (an existing user zone), empty chain. */
export function newZoneHeader(template: Uint8Array, name: string, zoneIndex: number): Uint8Array {
  const d = Uint8Array.prototype.slice.call(template);  // cloned from a user zone ⇒ [4:6]=0x0010 kept
  setZoneHead(d, null);     // empty: FTLLISH None ([8:12]=0) — NOT 0x0FFD+0, which would alias let id 0
  setZoneName(d, name);
  d[ZONE_TYPE_OFF] = 0x01;  // user zone
  wrU16(d, ZONE_INDEX_OFF, zoneIndex);
  return d;
}

/**
 * Apply zone add / delete to the item set. `zones` is the desired list of zone headers by itemId
 * (>= 0 = keep an existing zone; < 0 = a new zone to create, named by `name`). Existing zones not
 * listed are deleted. New zones are cloned from the first existing user zone (empty chain) and get a
 * fresh 0x0FFC id + the next zoneIndex. Returns the items with 0x0FFC replaced; the pool zone (if any)
 * is always kept. Chains are left to rebuildZoneAssignments (call it after this).
 */
export function applyZoneEdits(items: MototrboItem[], zones: Array<{ itemId: number; name: string }>): MototrboItem[] {
  const hdrs = items.filter((it) => it.part === 0x80 && it.type === MOTOTRBO_ZONE_HDR_TYPE);
  const userTemplate = hdrs.find((it) => isUserZone(it.data));
  if (!userTemplate) return items;  // nothing to clone from
  const poolHdrs = hdrs.filter((it) => !isUserZone(it.data));
  const nameById = new Map(zones.filter((z) => z.itemId >= 0).map((z) => [z.itemId, z.name] as const));
  let nextId = (hdrs.length ? Math.max(...hdrs.map((it) => it.id)) : -1) + 1;
  let nextIndex = (hdrs.length ? Math.max(...hdrs.map((it) => rdU16(it.data, ZONE_INDEX_OFF))) : 0) + 1;
  // Existing zones that survive; apply a rename in place (byte-identical when the name is unchanged).
  const kept = hdrs.filter((it) => nameById.has(it.id)).map((it) => {
    const want = nameById.get(it.id)!;
    if (want === zoneName(it.data)) return it;
    const d = Uint8Array.prototype.slice.call(it.data); setZoneName(d, want);
    return { ...it, data: d };
  });
  const created: MototrboItem[] = zones.filter((z) => z.itemId < 0)
    .map((z) => ({ part: 0x80, type: MOTOTRBO_ZONE_HDR_TYPE, id: nextId++, data: newZoneHeader(userTemplate.data, z.name, nextIndex++) }));
  const others = items.filter((it) => !(it.part === 0x80 && it.type === MOTOTRBO_ZONE_HDR_TYPE));
  return [...others, ...poolHdrs, ...kept, ...created];
}

/**
 * Zone order (OEM Channels page, "Drag zones to desired position"): rewrite each zone header's ZP_ZI (u16 @46) as
 * 1..n in the given itemId order (the Channel Pool is a zone row too). Headers whose index is unchanged stay
 * byte-identical; unknown ids are ignored; zones missing from `order` keep their relative order after the listed ones.
 */
export function applyZoneOrder(items: MototrboItem[], order: number[]): MototrboItem[] {
  const hdrs = items.filter((it) => it.part === 0x80 && it.type === MOTOTRBO_ZONE_HDR_TYPE && it.data.length >= ZONE_INDEX_OFF + 2);
  const listed = order.filter((id) => hdrs.some((h) => h.id === id));
  const rest = hdrs.filter((h) => !listed.includes(h.id)).sort((a, b) => rdU16(a.data, ZONE_INDEX_OFF) - rdU16(b.data, ZONE_INDEX_OFF)).map((h) => h.id);
  const idx = new Map([...listed, ...rest].map((id, i) => [id, i + 1] as const));
  return items.map((it) => {
    if (!(it.part === 0x80 && it.type === MOTOTRBO_ZONE_HDR_TYPE) || !idx.has(it.id)) return it;
    const want = idx.get(it.id)!;
    if (rdU16(it.data, ZONE_INDEX_OFF) === want) return it;
    const d = Uint8Array.prototype.slice.call(it.data); wrU16(d, ZONE_INDEX_OFF, want);
    return { ...it, data: d };
  });
}

/**
 * Rebuild pool + every zone assignment chain from an ordered channel array (the flat pool view).
 * Existing channels keep their record id; channels with `itemId < 0` are new and get a fresh id.
 * Deleted records are dropped from EVERY zone chain (re-threaded, head pointer fixed, tail nulled).
 * New records are added to the pool only (zone assignment is a separate action). Unchanged input
 * round-trips byte-identically; chains keep their original let ids so zone heads stay valid.
 */
export function rebuildChannelList(items: MototrboItem[], ordered: MototrboChannel[]): MototrboItem[] {
  const allCh = items.filter((it) => it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_TYPE);
  // The radio keeps a RESERVED channel record (HW-observed: a lone 128-byte 0x0FFB item at id =
  // channel-count, with no zone pointer) alongside the user channels (132-byte records). It is NOT a
  // user channel (channelsFromItems excludes it by length), so it is absent from `ordered`. Preserve
  // it verbatim — dropping it would diff as a spurious delete — and, critically, count it when
  // allocating new ids so a new user channel never collides with it (that collision wrote a 132-byte
  // record over its 128-byte slot → IshOffsetOutOfRange on the real radio).
  const reserved = allCh.filter((it) => it.data.length !== MOTOTRBO_CHANNEL_LEN);
  const existingRecIds = allCh.map((it) => it.id);
  let nextId = (existingRecIds.length ? Math.max(...existingRecIds) : -1) + 1;
  const newRecIds: number[] = [];  // brand-new records, in add order — threaded into the pool below
  const recIds = ordered.map((ch) => { if (ch.itemId >= 0) return ch.itemId; const id = nextId++; newRecIds.push(id); return id; });
  const surviving = new Set(recIds);
  const records: MototrboItem[] = ordered.map((ch, i) => ({ part: 0x80, type: MOTOTRBO_CHANNEL_TYPE, id: recIds[i], data: encodeChannelRecord(ch) }));

  // The OEM Channel Pool is a 0x0FFC header that is NOT a user zone (disc 0x00a0). A NEW channel must be
  // threaded into ITS let chain, else the OEM shows the record NOWHERE (HW-observed 2026-12-17: a bare
  // pool record with no assignment let is invisible — not in a full zone, not in the empty pool node).
  // This mirrors the OEM "add channel" UX: the channel appears in the Channel Pool, ready to drag into a
  // zone. Existing channels keep whatever chains they were in (byte-identical when nothing is added).
  const poolHdr = items.find((it) => it.part === 0x80 && it.type === MOTOTRBO_ZONE_HDR_TYPE
    && it.data.length >= ZONE_HDR_HEAD_OFF + 4 && !isUserZone(it.data));
  const poolOldHead = poolHdr && ((poolHdr.data[ZONE_HDR_HEAD_OFF] << 8) | poolHdr.data[ZONE_HDR_HEAD_OFF + 1]) === MOTOTRBO_CHANNEL_PTR_TYPE
    ? (poolHdr.data[ZONE_HDR_HEAD_OFF + 2] << 8) | poolHdr.data[ZONE_HDR_HEAD_OFF + 3] : null;
  const existingLetIds = items.filter((it) => it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_PTR_TYPE).map((it) => it.id);
  let nextLetId = (existingLetIds.length ? Math.max(...existingLetIds) : -1) + 1;

  // Re-thread every zone chain, dropping lets whose record was deleted; keep original let ids. The POOL
  // chain is handled separately (below) so brand-new records can be appended to it.
  const chains = readAssignChains(items);
  const zoneHeadRemap = new Map<number, number | null>();  // old head let id -> new head (null = empty)
  const newLets: MototrboItem[] = [];
  for (const [oldHead, chain] of chains) {
    if (poolOldHead !== null && oldHead === poolOldHead) continue;  // pool chain handled below
    const kept = chain.filter((e) => surviving.has(e.recId));
    zoneHeadRemap.set(oldHead, kept.length ? kept[0].letId : null);
    kept.forEach((e, i) => {
      const next = i < kept.length - 1 ? kept[i + 1].letId : null;
      newLets.push({ part: 0x80, type: MOTOTRBO_CHANNEL_PTR_TYPE, id: e.letId, data: buildAssignLet(next, e.recId) });
    });
  }

  // Pool chain = its surviving existing entries + one new let per brand-new record, appended in add order.
  let poolNewHead: number | null = null;
  if (poolHdr) {
    const poolEntries: Array<{ letId: number; recId: number }> = [
      ...((poolOldHead !== null && chains.has(poolOldHead)) ? chains.get(poolOldHead)!.filter((e) => surviving.has(e.recId)).map((e) => ({ letId: e.letId, recId: e.recId })) : []),
      ...newRecIds.map((recId) => ({ letId: nextLetId++, recId })),
    ];
    poolNewHead = poolEntries.length ? poolEntries[0].letId : null;
    poolEntries.forEach((e, i) => {
      const next = i < poolEntries.length - 1 ? poolEntries[i + 1].letId : null;
      newLets.push({ part: 0x80, type: MOTOTRBO_CHANNEL_PTR_TYPE, id: e.letId, data: buildAssignLet(next, e.recId) });
    });
  }

  // Fix zone header head pointers: user zones via the remap; the pool header set explicitly to its chain.
  const zonesFixed = items.map((it) => {
    if (it.part === 0x80 && it.type === MOTOTRBO_ZONE_HDR_TYPE && it.data.length >= ZONE_HDR_HEAD_OFF + 4) {
      if (poolHdr && it === poolHdr) {
        const d = Uint8Array.prototype.slice.call(it.data);
        setZoneHead(d, poolNewHead);   // None when still empty (byte-identical), else 0x0FFD + pool head let
        return { ...it, data: d };
      }
      const refType = (it.data[ZONE_HDR_HEAD_OFF] << 8) | it.data[ZONE_HDR_HEAD_OFF + 1];
      const oldHead = (it.data[ZONE_HDR_HEAD_OFF + 2] << 8) | it.data[ZONE_HDR_HEAD_OFF + 3];
      if (refType === MOTOTRBO_CHANNEL_PTR_TYPE && zoneHeadRemap.has(oldHead)) {
        const nh = zoneHeadRemap.get(oldHead)!;
        const d = Uint8Array.prototype.slice.call(it.data);
        setZoneHead(d, nh);   // None ([8:12]=0) when the chain emptied, else 0x0FFD + new head
        return { ...it, data: d };
      }
    }
    return it;
  });

  const kept = zonesFixed.filter((it) => !(it.part === 0x80 && (it.type === MOTOTRBO_CHANNEL_TYPE || it.type === MOTOTRBO_CHANNEL_PTR_TYPE)));
  return [...kept, ...reserved, ...records, ...newLets];
}

/**
 * Rebuild every zone's assignment chain from edited per-zone membership (reorder / add / remove a
 * channel within a zone). `membership` maps a zone's header itemId → the ordered record ids it should
 * contain. Lets are re-emitted with globally-sequential ids in head-let-id order (reproducing the
 * vendor layout), each zone header's head pointer is set to its first let id (0 if the zone is empty),
 * and 0x0FFB records are left untouched. Unchanged membership round-trips byte-identically.
 */
export function rebuildZoneAssignments(items: MototrboItem[], membership: Map<number, number[]>): MototrboItem[] {
  const recordIds = new Set(items.filter((it) => it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_TYPE).map((it) => it.id));
  const chains = readAssignChains(items);                       // head let id -> ordered {letId, recId}
  const allLetIds = items.filter((it) => it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_PTR_TYPE).map((it) => it.id);
  let nextFree = (allLetIds.length ? Math.max(...allLetIds) : -1) + 1;
  const freeList: number[] = [];                                // let ids freed by removals, reused for adds
  const allocId = () => (freeList.length ? freeList.sort((a, b) => a - b).shift()! : nextFree++);
  // Every user zone ([4:6]=0x0010), chained zones first in head-let-id order, then empty zones (no chain
  // yet). Keyed by [4:6], NOT the FTLLISH type, so a freshly-created empty zone (FTLLISH None) is still
  // recognized and can be populated. Empty zones own no lets, so their position does not affect output.
  const headSortKey = (d: Uint8Array) => ((d[ZONE_HDR_HEAD_OFF] << 8) | d[ZONE_HDR_HEAD_OFF + 1]) === MOTOTRBO_CHANNEL_PTR_TYPE
    ? ((d[ZONE_HDR_HEAD_OFF + 2] << 8) | d[ZONE_HDR_HEAD_OFF + 3]) : Number.MAX_SAFE_INTEGER;
  const zoneHdrs = items.filter((it) => it.part === 0x80 && it.type === MOTOTRBO_ZONE_HDR_TYPE && it.data.length >= ZONE_HDR_HEAD_OFF + 4 && isUserZone(it.data))
    .sort((a, b) => headSortKey(a.data) - headSortKey(b.data));
  const headByZone = new Map<number, number | null>();
  const perZoneLets = new Map<number, Array<{ id: number; recId: number }>>();
  // Pass 1: assign let ids per zone, reusing each zone's OWN existing let ids in place first (minimal
  // churn), freeing leftovers. New members pull from the global free pool / a fresh id.
  for (const z of zoneHdrs) {
    const headId = (z.data[ZONE_HDR_HEAD_OFF + 2] << 8) | z.data[ZONE_HDR_HEAD_OFF + 3];
    const origIds = (chains.get(headId) ?? []).map((e) => e.letId);
    const members = (membership.get(z.id) ?? []).filter((r) => recordIds.has(r));
    const reuse = Math.min(members.length, origIds.length);
    for (let i = reuse; i < origIds.length; i++) freeList.push(origIds[i]);   // surplus original ids freed
    perZoneLets.set(z.id, members.map((recId, i) => ({ id: i < origIds.length ? origIds[i] : -1, recId })));
  }
  // Pass 2: allocate ids for the still-unassigned (added) members from the free pool / fresh ids.
  for (const z of zoneHdrs) { const rows = perZoneLets.get(z.id)!; for (const r of rows) if (r.id < 0) r.id = allocId(); }
  // Emit each zone's chain, threading next-pointers in member order and recording the head.
  const newLets: MototrboItem[] = [];
  for (const z of zoneHdrs) {
    const rows = perZoneLets.get(z.id)!;
    headByZone.set(z.id, rows.length ? rows[0].id : null);
    rows.forEach((r, i) => newLets.push({ part: 0x80, type: MOTOTRBO_CHANNEL_PTR_TYPE, id: r.id, data: buildAssignLet(i < rows.length - 1 ? rows[i + 1].id : null, r.recId) }));
  }
  const zonesFixed = items.map((it) => {
    if (it.part === 0x80 && it.type === MOTOTRBO_ZONE_HDR_TYPE && headByZone.has(it.id)) {
      const nh = headByZone.get(it.id)!;
      const d = Uint8Array.prototype.slice.call(it.data);
      setZoneHead(d, nh);   // sets FTLLISH type 0x0FFD + head when non-null, None ([8:12]=0) when empty
      return { ...it, data: d };
    }
    return it;
  });
  const kept = zonesFixed.filter((it) => !(it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_PTR_TYPE));
  return [...kept, ...newLets];
}

// ── Contacts (DIGITAL_UCL / ANALOG_UCL list lets) ──
// Digital contact let fields (after the 6-byte let prefix): DU_CALLTYPE @0 b2.3, DU_CALLLSTID @6
// (u32 DMR ID), DU_CALLALIAS @10 (32-byte UTF-16 BE). Analog: AU_CALLALIAS @10. Validated vs his
// real codeplug ("BACKUP 1" = DMR ID 17; analog "Call1").
export const CONTACT_CALL_TYPE: Record<number, string> = { 1: 'Private', 2: 'Group', 0: 'All Call' };

export interface MototrboContact {
  itemId: number;
  kind: 'digital' | 'analog' | 'qcii' | 'capplus' | 'phone';
  name: string;
  phoneNumber?: string; // phone only — PHNUCLELL_CALLID (Bch-decoded dial string), shown read-only in the Phone grid
  callId: number;    // digital: DMR ID; analog: MDC ANI id (hex)
  callType: number;  // digital only (CONTACT_CALL_TYPE)
  anType?: number;   // analog only (AU_CALLTYPE: 1 MDC Group / 2 MDC Private / 3 Analog All-System)
  mdcSysRef?: number; // analog only — AU_MDCSYS (MDC System ref, type<<16|id into 0x0FCC), 0 = None
  revertRef?: number; // analog/qcii — AU_RVRTPERS / QU_RVRTPERS (Revert Channel ref @field+2; 0 = Selected (OEM Lov), else 0x0FFB<<16|id)
  // Quik-Call II contact (QCII_UCL_DLL) fields — all at the let field area (prefix+N):
  callFormat?: number;  // qcii — QU_CALLFORMAT b0 (0 Two Tone / 1 Long Tone)
  stripTones?: boolean; // qcii — QU_STRIPPLDPL b1 (strip TPL/DPL from received signal)
  toneA?: number;       // qcii — QU_TONEATXFRE u16 @field+6, Hz×10 (288.5 Hz → 2885)
  toneB?: number;       // qcii — QU_TONEBTXFRE u16 @field+8, Hz×10
  qciiSysRef?: number;  // qcii — QU_QCIISYS (Quik-Call II System ref, 0x0F9E<<16|id into QCII_SYS), 0 = None
  // digital-only per-contact behaviours (DIGITAL_UCL let, field byte 0 + field+42)
  ringType?: number;        // DU_RINGTYPE @field+42 b3 w4: 0 No Style, 1-10 Ringer1-10
  routeType?: number;       // DU_ROUTETYPE @field0 b7 w2: 0 Regular, 1 Option Board, 2 Non-IP Peripheral, 3 Broadcast
  callRxTone?: boolean;     // DU_CALLPRCDTNEN @field0 b4: Call Receive Tone (on/off)
  txMsgAlertTone?: number;  // DU_TXTMSGALTTNTP @field0 b5: Text Message Alert Tone (0 Momentary, 1 Repetitive)
}
// Analog-contact call type (AU_CALLTYPE_Lov), display labels.
export const ANALOG_CALL_TYPE: Record<number, string> = { 1: 'MDC Group Call', 2: 'MDC Private Call', 3: 'Analog All System Call' };
// Capacity Plus Calls call type (CAPPLUSUCL_CALLTYPE_Lov), display labels. CALLTYPE is Editable=false in the
// OEM (shown read-only); kept read-only here. Connection Type (CAPPLUSUCL_CONNECTTYPE) is OMITTED — it is a
// virtual field with no byte storage and an ungroundable enum in the decompiled metadata (see PARITY_GAPS).
export const CAPPLUS_CALL_TYPE: Record<number, string> = { 1: 'Group Call', 2: 'Private Call', 3: 'All System Call', 4: 'Dispatcher', 5: 'PC' };
// DU_RINGTYPE_Lov (digital contact Ring Style) + DU_ROUTETYPE_Lov (Route Type) — decompiled CPS enums.
export const CONTACT_RING_TYPE: Record<number, string> = { 0: 'No Style', 1: 'Ringer 1', 2: 'Ringer 2', 3: 'Ringer 3', 4: 'Ringer 4', 5: 'Ringer 5', 6: 'Ringer 6', 7: 'Ringer 7', 8: 'Ringer 8', 9: 'Ringer 9', 10: 'Ringer 10' };
export const CONTACT_ROUTE_TYPE: Record<number, string> = { 0: 'Regular', 1: 'Option Board', 2: 'Non-IP Peripheral', 3: 'Broadcast' };
export const CONTACT_TXT_ALERT: Record<number, string> = { 0: 'Momentary', 1: 'Repetitive' };

function rdLetStrBE(d: Uint8Array, fieldOff: number, len: number): string {
  const base = LIST_LET_PREFIX + fieldOff;
  let s = '';
  for (let i = 0; i < len; i += 2) { const c = (d[base + i] << 8) | d[base + i + 1]; if (!c) break; s += String.fromCharCode(c); }
  return s;
}

export function contactsFromItems(items: MototrboItem[]): MototrboContact[] {
  const out: MototrboContact[] = [];
  for (const it of items) {
    if (it.part !== 0x80) continue;
    if (it.type === MOTOTRBO_DIGITAL_CONTACT_TYPE && it.data.length >= LIST_LET_PREFIX + 42) {
      const d = it.data;
      out.push({
        itemId: it.id, kind: 'digital',
        name: rdLetStrBE(d, 10, 32),
        callId: bcdToNum(d, LIST_LET_PREFIX + 6, 4),  // DMR Call ID = packed BCD, 8 digits (see bcdToNum)
        callType: (d[LIST_LET_PREFIX] >> 0) & 0x07, // DU_CALLTYPE b2.3
        routeType: (d[LIST_LET_PREFIX] >> 6) & 0x03,       // DU_ROUTETYPE b7 w2
        txMsgAlertTone: (d[LIST_LET_PREFIX] >> 5) & 1,      // DU_TXTMSGALTTNTP b5 (0 Momentary / 1 Repetitive)
        callRxTone: ((d[LIST_LET_PREFIX] >> 4) & 1) === 1,     // DU_CALLPRCDTNEN b4
        ringType: d.length > LIST_LET_PREFIX + 42 ? (d[LIST_LET_PREFIX + 42] & 0x0f) : 0, // DU_RINGTYPE b3 w4
      });
    } else if (it.type === MOTOTRBO_ANALOG_CONTACT_TYPE && it.data.length >= LIST_LET_PREFIX + 42) {
      // Same let layout as digital: AU_CALLTYPE in field byte 0 low bits, AU_CALLLSTID (MDC ANI id) u32 BE @field+6.
      out.push({ itemId: it.id, kind: 'analog', name: rdLetStrBE(it.data, 10, 32), callId: rdU16(it.data, LIST_LET_PREFIX + 6), callType: 0,
        anType: it.data[LIST_LET_PREFIX] & 0x07,   // AU_CALLLSTID is a 16-bit MDC ANI id (matrix UInt16)
        // AU_RVRTPERS (Revert Channel) Int32 ItemReference @ field+2 ([refType:2 BE][refId:2 BE]; 0 None / 0x0000ffff Selected / 0x0FFB channel).
        revertRef: it.data.length >= LIST_LET_PREFIX + 6 ? rdU32(it.data, LIST_LET_PREFIX + 2) : 0,
        mdcSysRef: it.data.length >= LIST_LET_PREFIX + 46 ? rdU32(it.data, LIST_LET_PREFIX + 42) : 0 });
    } else if (it.type === MOTOTRBO_QCII_CONTACT_TYPE && it.data.length >= LIST_LET_PREFIX + 10) {
      // Quik-Call II contact (QCII_UCL_DLL). Field byte 0: QU_CALLFORMAT b0, QU_STRIPPLDPL b1. Tones = u16
      // Hz×10 @field+6/+8. QU_RVRTPERS ref @field+2, QU_QCIISYS ref @field+42. Name UTF-16 BE @field+10.
      const d = it.data;
      out.push({ itemId: it.id, kind: 'qcii', name: rdLetStrBE(d, 10, 32), callId: 0, callType: 0,
        callFormat: d[LIST_LET_PREFIX] & 0x01,
        stripTones: ((d[LIST_LET_PREFIX] >> 1) & 1) === 1,
        revertRef: d.length >= LIST_LET_PREFIX + 6 ? rdU32(d, LIST_LET_PREFIX + 2) : 0,
        toneA: d.length >= LIST_LET_PREFIX + 8 ? rdU16(d, LIST_LET_PREFIX + 6) : 0,
        toneB: d.length >= LIST_LET_PREFIX + 10 ? rdU16(d, LIST_LET_PREFIX + 8) : 0,
        qciiSysRef: d.length >= LIST_LET_PREFIX + 46 ? rdU32(d, LIST_LET_PREFIX + 42) : 0 });
    } else if (it.type === MOTOTRBO_CAPPLUS_CONTACT_TYPE && it.data.length >= LIST_LET_PREFIX + 39) {
      // Capacity Plus Calls contact (CAPACITY_PLUS_UCL_DLL). Same DLH/DLL let shape as digital, but it is the
      // digital let MINUS the Revert field, so the fields shift down: Call ID (CAPPLUSUCL_CALLLSTID) = 3-byte BE
      // (24-bit DMR ID) @ field+2, Name (CAPPLUSUCL_CALLALIAS) UTF-16 BE @ field+6, Ring Style @ field+38 b3 w4.
      // Field byte 0 bit layout matches digital: CallType b2 w3 (read-only), RouteType b7 w2, TxMsgAlert b5,
      // CallReceiveTone b4. (CAPPLUSUCL_CONNECTTYPE is a virtual field, intentionally not read.)
      const d = it.data;
      out.push({ itemId: it.id, kind: 'capplus', name: rdLetStrBE(d, 6, 32), callId: rdU24(d, LIST_LET_PREFIX + 2),
        callType: (d[LIST_LET_PREFIX] >> 0) & 0x07,           // CAPPLUSUCL_CALLTYPE b2 w3
        routeType: (d[LIST_LET_PREFIX] >> 6) & 0x03,          // CAPPLUSUCL_ROUTETYPE b7 w2
        txMsgAlertTone: (d[LIST_LET_PREFIX] >> 5) & 1,        // CAPPLUSUCL_TXTMSGALTTNTP b5
        callRxTone: ((d[LIST_LET_PREFIX] >> 4) & 1) === 1,    // CAPPLUSUCL_CALLPRCDTNEN b4
        ringType: d.length > LIST_LET_PREFIX + 38 ? (d[LIST_LET_PREFIX + 38] & 0x0f) : 0 }); // CAPPLUSUCL_RINGTYPE b3 w4
    } else if (it.type === MOTOTRBO_PHONE_CONTACT_TYPE && it.data.length >= LIST_LET_PREFIX + 14) {
      // Phone contact (UCL_GLB_PHONE_NUMBER_DLL, OEM "Contacts ▸ Phone" = Name | Number). Field layout from the
      // decrypted Matrix CPLayout: PU_OTCF @field0 b0, PHNUCLELL_CALLID Bch @field+2 (11 bytes = 22 nibbles),
      // PHNUCLELL_CALLALIAS UTF-16 BE @field+14 (32 bytes). Read-only display — the sample's phone list is empty
      // so the byte path is validated against his radio on a live read; the .ctb (XML) path is the proven one.
      const d = it.data;
      out.push({ itemId: it.id, kind: 'phone', name: rdLetStrBE(d, 14, 32), callId: 0, callType: 0,
        phoneNumber: bchDecodePhone(d, LIST_LET_PREFIX + 2, 11) });
    }
  }
  return out;
}

// ── Contact editing (field edits) + add / delete ──
// Contacts are the SAME DLH/DLL linked-list pattern as zones: a UCL header (digital 0x0060 / analog
// 0x005F) whose [8:12] is the head ref (type+id of the first let), followed by let items (digital
// 0x0FBE / analog 0x0FBF) chained via NTLLISH at the let's [0:4] (next type+id, 0 = tail), with the
// 0x0001 marker at [4:6] and the field area at [6:]. Header [12:16] = u32 LE live count; header
// [4:6] = the max count (digital 1000 / analog 500) — left untouched. Digital let fields: call type
// in the low 3 bits of field byte 0 (upper bits preserved), DMR ID = u32 BE at field+6, name =
// 32-byte UTF-16 BE at field+10. An analog let keeps a trailing ref to a 0x0FCC analog-system record;
// a new analog contact reuses its template's (no new 0x0FCC item is created).
const CONTACT_NAME_OFF = LIST_LET_PREFIX + 10;   // 16
const CONTACT_CALLID_OFF = LIST_LET_PREFIX + 6;  // 12

// MOTOTRBO stores the digital contact DMR Call ID as PACKED BCD across 4 bytes (8 decimal digits,
// most-significant nibble first), NOT as a binary integer. Ground truth: his "Massimo" contact holds
// DMR ID 3221581 as bytes 03 22 15 81 (= the digits "03221581"); binary 3221581 would be 00 31 29 0d.
// Writing a binary value whose bytes contain a nibble > 9 (e.g. TG 31325 = 00 00 7a 5d) makes the OEM
// CPS reject the codeplug with Error 1073 / HEXOUTOFRANGE (a field value outside its defined range).
function bcdToNum(d: Uint8Array, off: number, len: number): number {
  let n = 0;
  for (let i = 0; i < len; i++) {
    const hi = (d[off + i] >> 4) & 0x0f, lo = d[off + i] & 0x0f;
    n = n * 100 + hi * 10 + lo;
  }
  return n;
}
function numToBcd(d: Uint8Array, off: number, len: number, val: number): void {
  let v = Math.max(0, Math.floor(val));
  for (let i = len - 1; i >= 0; i--) {
    const lo = v % 10; v = (v - lo) / 10;
    const hi = v % 10; v = (v - hi) / 10;
    d[off + i] = ((hi & 0x0f) << 4) | (lo & 0x0f);
  }
}

/** Write a contact's editable fields into a let clone (name always; call type + DMR ID for digital). */
export function encodeContactLet(template: Uint8Array, c: { kind: string; name: string; callId: number; callType: number; ringType?: number; routeType?: number; callRxTone?: boolean; txMsgAlertTone?: number; anType?: number; mdcSysRef?: number; revertRef?: number; callFormat?: number; stripTones?: boolean; toneA?: number; toneB?: number; qciiSysRef?: number; phoneNumber?: string }): Uint8Array {
  const d = Uint8Array.prototype.slice.call(template);
  // Cap+ Calls has the name one field earlier (CALLALIAS @ field+6, since it lacks the Revert field) → base 12.
  // Phone contacts put the alias at CALLALIAS @ field+14 (PHNUCLELL_CALLALIAS) → base LIST_LET_PREFIX+14.
  const nameOff = c.kind === 'capplus' ? LIST_LET_PREFIX + 6 : c.kind === 'phone' ? LIST_LET_PREFIX + 14 : CONTACT_NAME_OFF;
  for (let i = 0; i < 32; i++) d[nameOff + i] = 0;
  const nm = (c.name || '').slice(0, 16);
  for (let i = 0; i < nm.length; i++) { const ch = nm.charCodeAt(i); d[nameOff + i * 2] = (ch >> 8) & 0xff; d[nameOff + i * 2 + 1] = ch & 0xff; }
  if (c.kind === 'digital') {
    // field byte 0: b2.0 call type, b4 call-rx tone, b5 txt-msg alert tone, b7.6 route type (preserve b3).
    let b0 = d[LIST_LET_PREFIX];
    b0 = (b0 & ~0x07) | (c.callType & 0x07);
    if (c.routeType !== undefined) b0 = (b0 & ~0xc0) | ((c.routeType & 0x03) << 6);
    if (c.callRxTone !== undefined) b0 = (b0 & ~0x10) | (c.callRxTone ? 0x10 : 0);
    if (c.txMsgAlertTone !== undefined) b0 = (b0 & ~0x20) | ((c.txMsgAlertTone & 1) << 5);
    d[LIST_LET_PREFIX] = b0;
    numToBcd(d, CONTACT_CALLID_OFF, 4, c.callId);  // DMR Call ID = packed BCD, 8 digits (NOT binary — see numToBcd)
    if (c.ringType !== undefined && d.length > LIST_LET_PREFIX + 42) {
      d[LIST_LET_PREFIX + 42] = (d[LIST_LET_PREFIX + 42] & ~0x0f) | (c.ringType & 0x0f);  // DU_RINGTYPE b3 w4
    }
  } else if (c.kind === 'analog') {
    // AU_CALLTYPE in field byte 0 low 3 bits (1 MDC Group / 2 MDC Private / 3 Analog All-System).
    d[LIST_LET_PREFIX] = (d[LIST_LET_PREFIX] & ~0x07) | ((c.anType ?? c.callType) & 0x07);
    // AU_CALLLSTID (MDC ANI id) u16 BE @ field+6 (matrix UInt16, w16).
    wrU16(d, CONTACT_CALLID_OFF, c.callId & 0xffff);
    // AU_RVRTPERS (Revert Channel) i32 BE @ field+2 ([refType:2 BE][refId:2 BE]; 0 None / 0x0000ffff Selected / 0x0FFB channel).
    if (c.revertRef !== undefined && d.length >= LIST_LET_PREFIX + 6) wrU32(d, LIST_LET_PREFIX + 2, c.revertRef >>> 0);
    // AU_MDCSYS (MDC System ref) i32 BE @ field+42 ([type][id], 0 = None).
    if (c.mdcSysRef !== undefined && d.length >= LIST_LET_PREFIX + 46) wrU32(d, LIST_LET_PREFIX + 42, c.mdcSysRef >>> 0);
  } else if (c.kind === 'qcii') {
    // QU_CALLFORMAT b0 (0 Two Tone / 1 Long Tone) + QU_STRIPPLDPL b1 in field byte 0 (preserve the rest).
    let b0 = d[LIST_LET_PREFIX];
    if (c.callFormat !== undefined) b0 = (b0 & ~0x01) | (c.callFormat & 0x01);
    if (c.stripTones !== undefined) b0 = (b0 & ~0x02) | (c.stripTones ? 0x02 : 0);
    d[LIST_LET_PREFIX] = b0;
    // QU_RVRTPERS (Revert Channel) i32 BE @ field+2; QU_TONEATXFRE/QU_TONEBTXFRE u16 BE @ field+6/+8 (Hz×10);
    // QU_QCIISYS (Quik-Call II System ref) i32 BE @ field+42.
    if (c.revertRef !== undefined && d.length >= LIST_LET_PREFIX + 6) wrU32(d, LIST_LET_PREFIX + 2, c.revertRef >>> 0);
    if (c.toneA !== undefined && d.length >= LIST_LET_PREFIX + 8) wrU16(d, LIST_LET_PREFIX + 6, c.toneA & 0xffff);
    if (c.toneB !== undefined && d.length >= LIST_LET_PREFIX + 10) wrU16(d, LIST_LET_PREFIX + 8, c.toneB & 0xffff);
    if (c.qciiSysRef !== undefined && d.length >= LIST_LET_PREFIX + 46) wrU32(d, LIST_LET_PREFIX + 42, c.qciiSysRef >>> 0);
  } else if (c.kind === 'capplus') {
    // Field byte 0 (same bit layout as digital): CallType b2 w3 (read-only but round-tripped),
    // CallReceiveTone b4, TxMsgAlertTone b5, RouteType b7 w2 (preserve b3). Call ID = 3-byte BE @ field+2.
    let b0 = d[LIST_LET_PREFIX];
    b0 = (b0 & ~0x07) | (c.callType & 0x07);
    if (c.routeType !== undefined) b0 = (b0 & ~0xc0) | ((c.routeType & 0x03) << 6);
    if (c.callRxTone !== undefined) b0 = (b0 & ~0x10) | (c.callRxTone ? 0x10 : 0);
    if (c.txMsgAlertTone !== undefined) b0 = (b0 & ~0x20) | ((c.txMsgAlertTone & 1) << 5);
    d[LIST_LET_PREFIX] = b0;
    wrU24(d, LIST_LET_PREFIX + 2, c.callId >>> 0);  // CAPPLUSUCL_CALLLSTID 24-bit BE
    if (c.ringType !== undefined && d.length > LIST_LET_PREFIX + 38) {
      d[LIST_LET_PREFIX + 38] = (d[LIST_LET_PREFIX + 38] & ~0x0f) | (c.ringType & 0x0f);  // CAPPLUSUCL_RINGTYPE b3 w4
    }
  } else if (c.kind === 'phone') {
    // Phone contact (UCL_GLB_PHONE_NUMBER_DLL). Only two OEM-bound fields: name (written above as CALLALIAS
    // @field+14) and the dial number PHNUCLELL_CALLID — Bch-packed @field+2, Size=11 bytes / StringLength=22
    // nibbles, Terminator 'F'. Byte 0 (PU_OTCF) is NOT bound by the OEM Phone screen, so it is preserved.
    const num = bchEncodePhone(c.phoneNumber ?? '', 11, 22);
    for (let i = 0; i < 11; i++) d[LIST_LET_PREFIX + 2 + i] = num[i];
  }
  return d;
}

/** Set a let's NTLLISH next pointer ([0:4]): null = tail (0), else type + id. Marker @[4:6] kept. */
function setLetNext(d: Uint8Array, nextType: number, nextId: number | null): void {
  if (nextId === null) { d[0] = 0; d[1] = 0; d[2] = 0; d[3] = 0; return; }
  d[0] = (nextType >> 8) & 0xff; d[1] = nextType & 0xff; d[2] = (nextId >> 8) & 0xff; d[3] = nextId & 0xff;
}

/** A blank UCL_GLB_PHONE_NUMBER_DLL let: 52 bytes (listEntrySize 46 + 6 prefix), tail next-pointer, 0x0001
 * marker @[4:6], empty name + number. encodeContactLet fills the two bound fields on top. */
function blankPhoneLet(): Uint8Array {
  const d = new Uint8Array(LIST_LET_PREFIX + 46);  // 52
  d[4] = 0; d[5] = 1;  // SP_LLEQ marker 0x0001 (matches every list let)
  return d;
}

/**
 * Rebuild both contact linked lists (digital + analog) from an ordered contact array. Existing lets
 * are reused by itemId (field-edited in place → byte-identical when unchanged); new contacts (itemId
 * < 0) clone a same-kind template and get a fresh id; removed contacts drop out. Each header's head
 * ref ([8:12]) + live count ([12] u32 LE) are updated. Returns the new item set AND the set of removed
 * DIGITAL contact itemIds so the caller can clear channel TX-contact refs pointing at them.
 */
export function rebuildContactList(items: MototrboItem[], contacts: Array<{ itemId: number; kind: string; name: string; callId: number; callType: number; ringType?: number; routeType?: number; callRxTone?: boolean; txMsgAlertTone?: number; anType?: number; mdcSysRef?: number; revertRef?: number; callFormat?: number; stripTones?: boolean; toneA?: number; toneB?: number; qciiSysRef?: number; phoneNumber?: string }>): { items: MototrboItem[]; removedDigitalIds: number[] } {
  // hasCount: the digital/analog/qcii/capplus UCL headers carry a u32-LE live count @[12]; the phone
  // header (UCL_GLB_PHONE_NUMBER_DLH, headerDataAreaSize=0) is a bare 12-byte DLH with head ref only.
  const kinds: Array<{ kind: 'digital' | 'analog' | 'qcii' | 'capplus' | 'phone'; letType: number; hdrType: number; hasCount: boolean }> = [
    { kind: 'digital', letType: MOTOTRBO_DIGITAL_CONTACT_TYPE, hdrType: MOTOTRBO_DIGITAL_UCL_HDR, hasCount: true },
    { kind: 'analog', letType: MOTOTRBO_ANALOG_CONTACT_TYPE, hdrType: MOTOTRBO_ANALOG_UCL_HDR, hasCount: true },
    { kind: 'qcii', letType: MOTOTRBO_QCII_CONTACT_TYPE, hdrType: MOTOTRBO_QCII_UCL_HDR, hasCount: true },
    { kind: 'capplus', letType: MOTOTRBO_CAPPLUS_CONTACT_TYPE, hdrType: MOTOTRBO_CAPPLUS_UCL_HDR, hasCount: true },
    { kind: 'phone', letType: MOTOTRBO_PHONE_CONTACT_TYPE, hdrType: MOTOTRBO_PHONE_UCL_HDR, hasCount: false },
  ];
  const letTypeByHdr = new Map<number, number>(kinds.map((k) => [k.hdrType, k.letType]));
  const hasCountByHdr = new Map<number, boolean>(kinds.map((k) => [k.hdrType, k.hasCount]));
  const newLets: MototrboItem[] = [];
  const headByHdrType = new Map<number, number | null>();
  const countByHdrType = new Map<number, number>();
  const removedDigitalIds: number[] = [];

  for (const k of kinds) {
    const existing = items.filter((it) => it.part === 0x80 && it.type === k.letType);
    const byId = new Map<number, Uint8Array>(); for (const it of existing) byId.set(it.id, it.data);
    // A new phone contact with no existing let to clone gets a blank 52-byte let (listEntrySize 46 + 6 prefix)
    // with the 0x0001 marker @[4:6]; encodeContactLet then fills name + number. Other kinds have no safe
    // synthetic layout (trailing system refs), so they still need a template of their own kind.
    const template = existing.length ? existing[0].data : (k.kind === 'phone' ? blankPhoneLet() : null);
    const desired = contacts.filter((c) => c.kind === k.kind);
    // allocate ids: keep existing ids in place; fresh ids = max+1.. for new (itemId < 0) contacts
    const usedIds = existing.map((it) => it.id);
    let nextId = (usedIds.length ? Math.max(...usedIds) : -1) + 1;
    const keptIds = new Set(desired.filter((c) => c.itemId >= 0).map((c) => c.itemId));
    for (const it of existing) if (!keptIds.has(it.id) && k.kind === 'digital') removedDigitalIds.push(it.id);
    const rows = desired.map((c) => {
      const id = c.itemId >= 0 ? c.itemId : nextId++;
      const base = c.itemId >= 0 ? byId.get(c.itemId) : template;
      return base ? { id, data: encodeContactLet(base, c) } : null;
    }).filter((r): r is { id: number; data: Uint8Array } => r !== null);
    // thread next-pointers in order
    rows.forEach((r, i) => { setLetNext(r.data, k.letType, i < rows.length - 1 ? rows[i + 1].id : null); newLets.push({ part: 0x80, type: k.letType, id: r.id, data: r.data }); });
    headByHdrType.set(k.hdrType, rows.length ? rows[0].id : null);
    countByHdrType.set(k.hdrType, rows.length);
  }

  // Rewrite each UCL header's head ref + count; drop old contact lets; keep everything else.
  const letTypes = new Set(kinds.map((k) => k.letType));
  const kept = items.filter((it) => !(it.part === 0x80 && letTypes.has(it.type)))
    .map((it) => {
      if (it.part === 0x80 && headByHdrType.has(it.type) && it.data.length >= 12) {
        const d = Uint8Array.prototype.slice.call(it.data);
        const head = headByHdrType.get(it.type)!;
        const letType = letTypeByHdr.get(it.type)!;
        if (head === null) { d[8] = 0; d[9] = 0; d[10] = 0; d[11] = 0; }
        else { d[8] = (letType >> 8) & 0xff; d[9] = letType & 0xff; d[10] = (head >> 8) & 0xff; d[11] = head & 0xff; }
        if (hasCountByHdr.get(it.type) && d.length >= 16) {  // phone header has no count field (headerDataAreaSize=0)
          const cnt = countByHdrType.get(it.type)!;
          d[12] = cnt & 0xff; d[13] = (cnt >>> 8) & 0xff; d[14] = (cnt >>> 16) & 0xff; d[15] = (cnt >>> 24) & 0xff;  // u32 LE
        }
        return { ...it, data: d };
      }
      return it;
    });
  return { items: [...kept, ...newLets], removedDigitalIds };
}

// ── Scan lists + RX group lists: generic single-chain member editing (add / remove / reorder) ──
// Both are the SAME DLH/DLL linked list. Header: [8:12] = FTLLISH head ref (letType + first let id,
// 0 = empty), header data area (name, scan priorities, …) left to field-level editors. A member let =
// [next type:2][next id:2][0x0001 marker][ref type:2][ref id:2][pad to LEDSZ+6]. Byte length is proven
// by the layout invariant letLen = 6 (LIST_LET_PREFIX) + LEDSZ (verified: DIGITAL_UCL 46→52,
// ZN_PER_ASGN 6→12). Scan let LEDSZ 6 → 12 bytes, ref = a channel record (0x0FFB). RX-group let LEDSZ
// 4 → 10 bytes, ref = a digital contact (0x0FBE). Headers carry NO running-count field (unlike the UCL
// contact headers) — the chain length is the count.
export const MOTOTRBO_SCAN_LET_LEN = 12;     // 6 prefix + LEDSZ 6
export const MOTOTRBO_RXGROUP_LET_LEN = 12;  // HW-observed on XPR 6550 (6 prefix + LEDSZ 6; RE had guessed 10). Fallback only — rebuildListMembers clones the radio's actual let length.
export const MOTOTRBO_ROAM_LET_LEN = 12;     // ST_SRCH_DLL: 6 prefix + LEDSZ 6 (channel ref member)
export const MOTOTRBO_VOICE_LET_LEN = 12;    // TRUNK_PER_DLL: 6 prefix + LEDSZ 6 (channel ref member)
export const MOTOTRBO_DATA_LET_LEN = 12;     // DATA_REVERT_PER_DLL: 6 prefix + LEDSZ 6 (channel ref member)
export const MOTOTRBO_SITES_LET_LEN = 52;    // LCP_STLST_DLL: 6 prefix + LEDSZ 46 (full site record)

/** Trace a list's member-let chain from its header FTLLISH head id, following NTLLISH @ let[0:4]. */
function traceListChain(items: MototrboItem[], letType: number, headLetId: number): number[] {
  const lets = new Map<number, Uint8Array>();
  for (const it of items) if (it.part === 0x80 && it.type === letType) lets.set(it.id, it.data);
  const order: number[] = []; const seen = new Set<number>();
  let cur: number | null = headLetId;
  while (cur !== null && lets.has(cur) && !seen.has(cur)) {
    seen.add(cur); order.push(cur);
    const d: Uint8Array = lets.get(cur)!;
    cur = ((d[0] << 8) | d[1]) === letType ? ((d[2] << 8) | d[3]) : null;
  }
  return order;
}

/** Build one member let: [next:4][0x0001][refType:2][refId:2] padded to letLen (reserved stays 0). */
// A member/ref value >= RAW_REF is a RAW [type:2][id:2] ref (value - RAW_REF), written verbatim — used for the OEM
// special refs that aren't "a channel by id": e.g. "Selected" = 0x0000FFFF (SP_PR2MEM_Lov SELECTED 65535 /
// SP_DSGTXMEM SELECTED type 0 + the OEM Special_Prepend_Value 65535). Plain values < RAW_REF stay refType<<16|id.
export const RAW_REF = 0x100000000;
export const TRBO_SELECTED_REF = 0x0000ffff;
function buildMemberLet(letLen: number, letType: number, nextLetId: number | null, refType: number, refId: number): Uint8Array {
  const d = new Uint8Array(letLen);
  if (nextLetId !== null) { d[0] = (letType >> 8) & 0xff; d[1] = letType & 0xff; d[2] = (nextLetId >> 8) & 0xff; d[3] = nextLetId & 0xff; }
  d[4] = 0; d[5] = 1;  // marker 0x0001 (SP_LLEQ / RXTG_LLEQ)
  if (refId >= RAW_REF) { const r = (refId - RAW_REF) >>> 0; d[6] = (r >>> 24) & 0xff; d[7] = (r >>> 16) & 0xff; d[8] = (r >>> 8) & 0xff; d[9] = r & 0xff; }
  else { d[6] = (refType >> 8) & 0xff; d[7] = refType & 0xff; d[8] = (refId >> 8) & 0xff; d[9] = refId & 0xff; }
  return d;
}

/**
 * Rebuild the member lets of a single-chain list family (scan or RX-group) from edited membership
 * (header itemId → ordered ref item-ids). Reuses each list's OWN existing let ids in place (minimal
 * diff → unchanged membership round-trips byte-identical), frees surplus, pulls fresh/freed ids for
 * adds, re-threads, and sets each header's FTLLISH head ([8:12], None when the list empties).
 */
export function rebuildListMembers(items: MototrboItem[], hdrType: number, letType: number, letLen: number, refType: number, membership: Map<number, number[]>): MototrboItem[] {
  // Prefer the radio's OWN let length over the hardcoded constant. HW-observed: RX-group lets are 12 B
  // on the XPR 6550 (not the RE-guessed 10) — the constants are a fallback for an empty radio with no
  // let to clone. buildMemberLet zero-pads to this length, so an unchanged member round-trips byte-identical.
  const existingLets = items.filter((it) => it.part === 0x80 && it.type === letType);
  if (existingLets.length) letLen = existingLets[0].data.length;
  const allLetIds = existingLets.map((it) => it.id);
  let nextFree = (allLetIds.length ? Math.max(...allLetIds) : -1) + 1;
  const freeList: number[] = [];
  const allocId = () => (freeList.length ? freeList.sort((a, b) => a - b).shift()! : nextFree++);
  const headers = items.filter((it) => it.part === 0x80 && it.type === hdrType && it.data.length >= ZONE_HDR_HEAD_OFF + 4);
  const headByHdr = new Map<number, number | null>();
  const perHdrLets = new Map<number, Array<{ id: number; refId: number }>>();
  // pass 1: reuse each list's own let ids in chain order, free surplus
  for (const h of headers) {
    const headId = (h.data[ZONE_HDR_HEAD_OFF + 2] << 8) | h.data[ZONE_HDR_HEAD_OFF + 3];
    const hasChain = ((h.data[ZONE_HDR_HEAD_OFF] << 8) | h.data[ZONE_HDR_HEAD_OFF + 1]) === letType;
    const origIds = hasChain ? traceListChain(items, letType, headId) : [];
    const members = membership.get(h.id) ?? origIds.map((id) => {  // default: keep existing refs if not edited
      const d: Uint8Array = items.find((it) => it.part === 0x80 && it.type === letType && it.id === id)!.data;
      // A ref of another type (e.g. "Selected" 0x0000FFFF) is KEPT verbatim as a raw ref — never silently dropped.
      return (d[6] << 8 | d[7]) === refType ? ((d[8] << 8) | d[9]) : RAW_REF + (((d[6] << 24) | (d[7] << 16) | (d[8] << 8) | d[9]) >>> 0);
    });
    const reuse = Math.min(members.length, origIds.length);
    for (let i = reuse; i < origIds.length; i++) freeList.push(origIds[i]);
    perHdrLets.set(h.id, members.map((refId, i) => ({ id: i < origIds.length ? origIds[i] : -1, refId })));
  }
  // pass 2: allocate ids for added members
  for (const h of headers) for (const r of perHdrLets.get(h.id)!) if (r.id < 0) r.id = allocId();
  // emit lets + record heads
  const newLets: MototrboItem[] = [];
  for (const h of headers) {
    const rows = perHdrLets.get(h.id)!;
    headByHdr.set(h.id, rows.length ? rows[0].id : null);
    rows.forEach((r, i) => newLets.push({ part: 0x80, type: letType, id: r.id, data: buildMemberLet(letLen, letType, i < rows.length - 1 ? rows[i + 1].id : null, refType, r.refId) }));
  }
  const kept = items.filter((it) => !(it.part === 0x80 && it.type === letType)).map((it) => {
    if (it.part === 0x80 && it.type === hdrType && headByHdr.has(it.id)) {
      const nh = headByHdr.get(it.id)!; const d = Uint8Array.prototype.slice.call(it.data);
      if (nh === null) { d[8] = 0; d[9] = 0; d[10] = 0; d[11] = 0; }
      else { d[8] = (letType >> 8) & 0xff; d[9] = letType & 0xff; d[10] = (nh >> 8) & 0xff; d[11] = nh & 0xff; }
      return { ...it, data: d };
    }
    return it;
  });
  return [...kept, ...newLets];
}

/**
 * Set a scan list header's priority-1 / priority-2 / designated-TX channel refs. Each value is a
 * channel RECORD itemId (ref encoded [0x0FFB][id]) or -1 for None (0). Offsets: SP_PR1MEM @ hdr+2,
 * SP_PR2MEM @ +6, SP_DSGTXMEM @ +10 (into the header data area after the 12-byte prefix). The optional
 * `behaviors` also writes the per-list toggles/timers at +52/+53/+18 (needs a full-length header ≥ +54):
 * Talkback (SP_TLKSCNEN b4), Channel Marker (SP_PLLOCKCHMARKEN b5), Signaling Hold Time
 * (SC_SCANSIGHT, raw = (ms−50)/25) and Priority Sample Time (SCAN_RAD_TBPRIOSAMP, raw = (ms−750)/250).
 */
export function applyScanHeaderRefs(items: MototrboItem[], itemId: number, pri1: number, pri2: number, dsgTx: number,
  behaviors?: { plType?: number; talkback?: boolean; channelMarker?: boolean; signalingHoldMs?: number; prioritySampleMs?: number }): MototrboItem[] {
  const put = (d: Uint8Array, off: number, chId: number) => {
    const base = LIST_HDR_PREFIX + off;
    if (chId < 0) { d[base] = 0; d[base + 1] = 0; d[base + 2] = 0; d[base + 3] = 0; }
    else if (chId >= RAW_REF) { const r = (chId - RAW_REF) >>> 0; d[base] = (r >>> 24) & 0xff; d[base + 1] = (r >>> 16) & 0xff; d[base + 2] = (r >>> 8) & 0xff; d[base + 3] = r & 0xff; }  // raw/special ref (e.g. Selected)
    else { d[base] = (MOTOTRBO_CHANNEL_TYPE >> 8) & 0xff; d[base + 1] = MOTOTRBO_CHANNEL_TYPE & 0xff; d[base + 2] = (chId >> 8) & 0xff; d[base + 3] = chId & 0xff; }
  };
  return items.map((it) => {
    if (it.part === 0x80 && it.type === MOTOTRBO_SCAN_HDR_TYPE && it.id === itemId && it.data.length >= LIST_HDR_PREFIX + 14) {
      const d = Uint8Array.prototype.slice.call(it.data); put(d, 2, pri1); put(d, 6, pri2); put(d, 10, dsgTx);
      if (behaviors && d.length >= LIST_HDR_PREFIX + 54) {
        const b = LIST_HDR_PREFIX;
        if (behaviors.plType != null) d[b + 52] = (d[b + 52] & ~0xc0) | ((behaviors.plType & 0x03) << 6);            // bits7:6
        if (behaviors.talkback != null) d[b + 52] = (d[b + 52] & ~0x10) | (behaviors.talkback ? 0x10 : 0);          // bit4
        if (behaviors.channelMarker != null) d[b + 52] = (d[b + 52] & ~0x20) | (behaviors.channelMarker ? 0x20 : 0); // bit5
        // raw × step (OEM-oracle audit 2026-12-22: Spare-05 raw 20 ⇔ OEM 500 ms, raw 8 ⇔ 2000 ms); unchanged value → bytes kept.
        if (behaviors.signalingHoldMs != null && scanHoldMs(d[b + 53]) !== behaviors.signalingHoldMs) d[b + 53] = Math.max(0, Math.min(255, Math.round(behaviors.signalingHoldMs / 25)));
        if (behaviors.prioritySampleMs != null && scanPrioMs(d[b + 18]) !== behaviors.prioritySampleMs) d[b + 18] = Math.max(0, Math.min(255, Math.round(behaviors.prioritySampleMs / 250)));
      }
      return { ...it, data: d };
    }
    return it;
  });
}

/**
 * Add / delete whole lists of a header family (scan or RX-group), mirroring applyZoneEdits. `lists`
 * is the desired set by header itemId (>= 0 keep an existing header; < 0 create a new one, named by
 * `name`). Existing headers not listed are deleted (their member lets fall out of rebuildListMembers,
 * which only threads surviving headers). A new header clones an existing one of the same type, gets a
 * fresh id + the given name + an EMPTY FTLLISH chain ([8:12]=0). No count field to maintain.
 */
export function applyListEdits(items: MototrboItem[], hdrType: number, nameFieldOff: number, lists: Array<{ itemId: number; name: string }>): MototrboItem[] {
  const hdrs = items.filter((it) => it.part === 0x80 && it.type === hdrType);
  const template = hdrs[0];
  if (!template) return items;  // nothing to clone from
  const keep = new Set(lists.filter((l) => l.itemId >= 0).map((l) => l.itemId));
  let nextId = (hdrs.length ? Math.max(...hdrs.map((it) => it.id)) : -1) + 1;
  const kept = hdrs.filter((it) => keep.has(it.id));
  const created: MototrboItem[] = lists.filter((l) => l.itemId < 0).map((l) => {
    const d = Uint8Array.prototype.slice.call(template.data);
    d[8] = 0; d[9] = 0; d[10] = 0; d[11] = 0;   // empty FTLLISH chain
    const base = LIST_HDR_PREFIX + nameFieldOff;
    for (let i = 0; i < 32; i++) d[base + i] = 0;
    const nm = (l.name || '').slice(0, 16);
    for (let i = 0; i < nm.length; i++) { const c = nm.charCodeAt(i); d[base + i * 2] = (c >> 8) & 0xff; d[base + i * 2 + 1] = c & 0xff; }
    return { part: 0x80, type: hdrType, id: nextId++, data: d };
  });
  const others = items.filter((it) => !(it.part === 0x80 && it.type === hdrType));
  return [...others, ...kept, ...created];
}

/** Rewrite a list header's name (32-byte UTF-16 BE) at a given offset into the header data area. */
export function applyListName(items: MototrboItem[], hdrType: number, itemId: number, nameFieldOff: number, name: string): MototrboItem[] {
  return items.map((it) => {
    if (it.part === 0x80 && it.type === hdrType && it.id === itemId) {
      const d = Uint8Array.prototype.slice.call(it.data); const base = LIST_HDR_PREFIX + nameFieldOff;
      for (let i = 0; i < 32; i++) d[base + i] = 0;
      const nm = (name || '').slice(0, 16);
      for (let i = 0; i < nm.length; i++) { const c = nm.charCodeAt(i); d[base + i * 2] = (c >> 8) & 0xff; d[base + i * 2 + 1] = c & 0xff; }
      return { ...it, data: d };
    }
    return it;
  });
}

/** Roam list header (ST_SRCH_DLH): set the RSSI Threshold (SSP_RSSITHRFORROAM @ hdr+54, signed int8 dBm). */
export function applyRoamHeader(items: MototrboItem[], itemId: number, rssi: number): MototrboItem[] {
  return items.map((it) => {
    if (it.part === 0x80 && it.type === MOTOTRBO_ROAM_HDR_TYPE && it.id === itemId && it.data.length >= LIST_HDR_PREFIX + 55) {
      const d = Uint8Array.prototype.slice.call(it.data);
      d[LIST_HDR_PREFIX + 54] = Math.max(0, Math.min(255, (rssi | 0) + 120));   // OEM Minus120Converter: raw = dBm + 120 (raw 12 ⇔ −108; audit 2026-12-22)
      return { ...it, data: d };
    }
    return it;
  });
}

// ── Capacity Plus Sites (LCP_STLST): header name + RSSI, and the full site-row let chain ──
// Site row (LCP_STLST_DLL, 52 B = 6 prefix + 46 field area): LCPSTLST_SITEALIAS @6 (32 B UTF-16 BE),
// LCPSTLST_VCLSTIT @38 (u32 ref → voice 0x0FA7), LCPSTLST_DTLSTIT @42 (u32 ref → data 0x0FA5),
// LCPSTLST_SITEID @46 (byte), LCPSTLST_RXGRPLSTIT @48 (u32 ref → RX group 0x0FB5). Refs = 0 for None.
export interface MototrboSiteRow { letId: number; name: string; siteId: number; voiceRef: number; dataRef: number; rxGroupRef: number; }
/** Site list header: LCPSTLST_ALIAS @ hdr+0 (32 B name), LCPSTLST_GDSRRITHSHD @ hdr+33 (signed int8 RSSI). */
export function applySiteListHeader(items: MototrboItem[], itemId: number, name: string, rssi: number): MototrboItem[] {
  return items.map((it) => {
    if (it.part === 0x80 && it.type === MOTOTRBO_SITES_HDR_TYPE && it.id === itemId && it.data.length >= LIST_HDR_PREFIX + 34) {
      const d = Uint8Array.prototype.slice.call(it.data); const b = LIST_HDR_PREFIX;
      for (let i = 0; i < 32; i++) d[b + i] = 0;
      const nm = (name || '').slice(0, 16);
      for (let i = 0; i < nm.length; i++) { const c = nm.charCodeAt(i); d[b + i * 2] = (c >> 8) & 0xff; d[b + i * 2 + 1] = c & 0xff; }
      d[b + 33] = Math.max(0, Math.min(255, (rssi | 0) + 120));   // OEM Minus120Converter (LCPSTLST_GDSRRITHSHD): raw = dBm + 120
      return { ...it, data: d };
    }
    return it;
  });
}
/** Build one 52-byte site let: [next:4][0x0001][alias 32][voiceRef 4][dataRef 4][siteId 1][pad 1][rxGroupRef 4]. */
function buildSiteLet(nextLetId: number | null, row: MototrboSiteRow): Uint8Array {
  const d = new Uint8Array(MOTOTRBO_SITES_LET_LEN);
  if (nextLetId !== null) { d[0] = (MOTOTRBO_SITES_LET_TYPE >> 8) & 0xff; d[1] = MOTOTRBO_SITES_LET_TYPE & 0xff; d[2] = (nextLetId >> 8) & 0xff; d[3] = nextLetId & 0xff; }
  d[4] = 0; d[5] = 1;  // LLEQ marker 0x0001
  const b = LIST_LET_PREFIX;
  const nm = (row.name || '').slice(0, 16);
  for (let i = 0; i < nm.length; i++) { const c = nm.charCodeAt(i); d[b + i * 2] = (c >> 8) & 0xff; d[b + i * 2 + 1] = c & 0xff; }
  const wr = (off: number, ref: number) => { d[b + off] = (ref >>> 24) & 0xff; d[b + off + 1] = (ref >>> 16) & 0xff; d[b + off + 2] = (ref >>> 8) & 0xff; d[b + off + 3] = ref & 0xff; };
  wr(32, row.voiceRef >>> 0); wr(36, row.dataRef >>> 0); d[b + 40] = row.siteId & 0xff; wr(42, row.rxGroupRef >>> 0);
  return d;
}
/** Rebuild each site list's 0x0F80 let chain from the desired site rows (mirrors rebuildListMembers; reuses
 *  let ids in chain order, frees surplus, allocates new ids for added rows, re-threads NTLLISH + header head). */
export function rebuildSiteList(items: MototrboItem[], membership: Map<number, MototrboSiteRow[]>): MototrboItem[] {
  const letType = MOTOTRBO_SITES_LET_TYPE, hdrType = MOTOTRBO_SITES_HDR_TYPE;
  const allLetIds = items.filter((it) => it.part === 0x80 && it.type === letType).map((it) => it.id);
  let nextFree = (allLetIds.length ? Math.max(...allLetIds) : -1) + 1;
  const freeList: number[] = [];
  const allocId = () => (freeList.length ? freeList.sort((a, b) => a - b).shift()! : nextFree++);
  const headers = items.filter((it) => it.part === 0x80 && it.type === hdrType && it.data.length >= ZONE_HDR_HEAD_OFF + 4);
  const headByHdr = new Map<number, number | null>();
  const perHdr = new Map<number, Array<{ id: number; row: MototrboSiteRow }>>();
  for (const h of headers) {
    const headId = (h.data[ZONE_HDR_HEAD_OFF + 2] << 8) | h.data[ZONE_HDR_HEAD_OFF + 3];
    const hasChain = ((h.data[ZONE_HDR_HEAD_OFF] << 8) | h.data[ZONE_HDR_HEAD_OFF + 1]) === letType;
    const origIds = hasChain ? traceListChain(items, letType, headId) : [];
    const rows = membership.get(h.id);
    if (!rows) continue;   // untouched list: leave its lets as-is
    const reuse = Math.min(rows.length, origIds.length);
    for (let i = reuse; i < origIds.length; i++) freeList.push(origIds[i]);
    perHdr.set(h.id, rows.map((row, i) => ({ id: i < origIds.length ? origIds[i] : -1, row })));
  }
  for (const [, rows] of perHdr) for (const r of rows) if (r.id < 0) r.id = allocId();
  const newLets: MototrboItem[] = [];
  const touched = new Set(perHdr.keys());
  for (const [hId, rows] of perHdr) {
    headByHdr.set(hId, rows.length ? rows[0].id : null);
    rows.forEach((r, i) => newLets.push({ part: 0x80, type: letType, id: r.id, data: buildSiteLet(i < rows.length - 1 ? rows[i + 1].id : null, r.row) }));
  }
  // keep lets of untouched lists; drop lets of touched lists (they're re-emitted)
  const touchedLetIds = new Set<number>();
  for (const h of headers) if (touched.has(h.id)) {
    const headId = (h.data[ZONE_HDR_HEAD_OFF + 2] << 8) | h.data[ZONE_HDR_HEAD_OFF + 3];
    if (((h.data[ZONE_HDR_HEAD_OFF] << 8) | h.data[ZONE_HDR_HEAD_OFF + 1]) === letType) for (const id of traceListChain(items, letType, headId)) touchedLetIds.add(id);
  }
  const kept = items.filter((it) => !(it.part === 0x80 && it.type === letType && touchedLetIds.has(it.id))).map((it) => {
    if (it.part === 0x80 && it.type === hdrType && headByHdr.has(it.id)) {
      const nh = headByHdr.get(it.id)!; const d = Uint8Array.prototype.slice.call(it.data);
      if (nh === null) { d[8] = 0; d[9] = 0; d[10] = 0; d[11] = 0; }
      else { d[8] = (letType >> 8) & 0xff; d[9] = letType & 0xff; d[10] = (nh >> 8) & 0xff; d[11] = nh & 0xff; }
      return { ...it, data: d };
    }
    return it;
  });
  return [...kept, ...newLets];
}

// ── Zones (ZN_PER_ASGN list headers) ──
// Zone header item `data` = a 12-byte list-header prefix then the 36-byte header field area
// (ZP_ZONEALIAS @0 = 32-byte UTF-16 BE name, ZP_ZONETYPE @32, ZP_ZI @34 = u16 zone index). The
// prefix is the ISH list metadata: [8..10]=ListLetType (0x0FFD for a channel zone, 0x0000 for the
// master Channel Pool) [10..12]=START OFFSET into the flat channel-pool table. Channel membership
// = the contiguous slice [startOffset, nextZoneStart). PROVEN: his zone starts 0/16/22/32 give
// member counts 16/6/10/10 and the channel freqs at each boundary match his own channel CSV
// exactly (GMRS A = ch 1-16, GMRS B = 17-22, …). The Channel Pool ([4:6]=0x00a0) holds all channels
// and is not itself a user-selectable zone; user zones are [4:6]=0x0010 (see isUserZone).
export interface MototrboZone {
  itemId: number;
  name: string;
  zoneType: number;
  zoneIndex: number;
  isPool: boolean;          // the master Channel Pool (holds all channels), not a user zone
  startOffset: number;      // first channel-pool index in this zone
  /** 1-based display channel numbers in this zone (resolved from the pool slice). */
  channelNumbers: number[];
}

// ── Radio-wide config (RAD_CFG_CMP_TYPE, ISH type 0x000A) ──
// His 372-byte item = 312-byte RAD_CFG + the 60-byte password struct. Identity fields validated
// vs his real codeplug: RC_RADIOALIAS @0x82 (32-byte UTF-16 BE = "Massimo"), RC_SUBSCRIBERID @0xA2
// (packed-BCD DMR radio ID, 4 bytes), RC_CPPASSWORD @0x6C (ASCII CPS password = "fun"), RC_LANGSELECT @0xAE.
export const MOTOTRBO_RADIO_CFG_TYPE = 0x000a;
export interface MototrboRadioConfig {
  radioName: string;
  radioId: number;
  cpsPassword: string;
  language: string;
}
function rdU16Z(d: Uint8Array, off: number, maxBytes: number): string {
  let s = ''; for (let i = 0; i < maxBytes; i += 2) { const c = (d[off + i] << 8) | d[off + i + 1]; if (!c) break; s += String.fromCharCode(c); }
  return s;
}
/** Write a UTF-16 BE, NUL-filled string into a fixed `maxBytes` region (matches rdU16Z). */
function wrU16Z(d: Uint8Array, off: number, maxBytes: number, s: string): void {
  for (let i = 0; i < maxBytes; i++) d[off + i] = 0;
  const n = Math.min(s.length, maxBytes / 2);
  for (let i = 0; i < n; i++) { const c = s.charCodeAt(i); d[off + i * 2] = (c >> 8) & 0xff; d[off + i * 2 + 1] = c & 0xff; }
}
export function radioConfigFromItems(items: MototrboItem[]): MototrboRadioConfig | null {
  const it = items.find((x) => x.part === 0x80 && x.type === MOTOTRBO_RADIO_CFG_TYPE && x.data.length >= 0xb4);
  if (!it) return null;
  const d = it.data;
  return {
    radioName: rdU16Z(d, 0x82, 32),
    radioId: bcdToNum(d, 0xa2, 4),     // RC_SUBSCRIBERID = packed BCD (see BCD_GEN_FIELDS)
    cpsPassword: rdU16Z(d, 0x6c, 16),   // RC_CPPASSWORD (UTF-16 BE)
    language: rdU16Z(d, 0xae, 10),      // RC_LANGSELECT (UTF-16 BE, e.g. "en-us")
  };
}

// ── Scan lists (SCAN_PER_DLH header @ 0x0FF1 + SCAN_PER_DLL lets @ 0x0FF0) ──
// Header (after 12-byte prefix): SP_PR1MEM @2 / SP_PR2MEM @6 / SP_DSGTXMEM @10 (i32 channel refs:
// priority-1, priority-2, designated-TX), SP_SCANLISTALIAS @20 (32-byte UTF-16 BE name),
// SP_SCPLTYPE @52. Member channels = the 0x0FF0 lets (SP_CNVPERCOMP i32 @ let+0). Validated vs
// his "List1" (empty, no priorities/members).
export interface MototrboScanList {
  itemId: number;
  name: string;
  priority1Ref: number;
  priority2Ref: number;
  designatedTxRef: number;
  memberRefs: number[];   // channel refs (type<<16 | id)
  // Per-list behaviors (SCAN_PER_DLH header, after the 12-byte prefix):
  plType: number;           // SP_SCPLTYPE      @52 bits7:6 (0 Disabled/1 Non-Priority/2 Priority/3 Priority+Non-Priority)
  talkback: boolean;        // SP_TLKSCNEN      @52 bit4
  channelMarker: boolean;   // SP_PLLOCKCHMARKEN @52 bit5
  signalingHoldMs: number;  // SC_SCANSIGHT     @53 (8-bit, logical = raw*25, shown ≥ 50)
  prioritySampleMs: number; // SCAN_RAD_TBPRIOSAMP @18 (8-bit, logical = raw*250, shown ≥ 750)
}
// SP_SCPLTYPE_Lov (scan list "PL Type") display labels.
export const SCAN_PL_TYPE: Record<number, string> = { 0: 'Disabled', 1: 'Non-Priority Channel', 2: 'Priority Channel', 3: 'Priority and Non-Priority Channel' };
export function scanListsFromItems(items: MototrboItem[]): MototrboScanList[] {
  const out: MototrboScanList[] = [];
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_SCAN_HDR_TYPE || it.data.length < LIST_HDR_PREFIX + 54) continue;
    const d = it.data; const b = LIST_HDR_PREFIX;
    let name = '';
    for (let i = 0; i < 32; i += 2) { const c = (d[b + 20 + i] << 8) | d[b + 20 + i + 1]; if (!c) break; name += String.fromCharCode(c); }
    // Members = this scan list's own FTLLISH chain; each let's SP_CNVPERCOMP channel ref @ let+6.
    const memberRefs: number[] = [];
    if (((d[8] << 8) | d[9]) === MOTOTRBO_SCAN_LET_TYPE) {
      for (const letId of traceListChain(items, MOTOTRBO_SCAN_LET_TYPE, (d[8 + 2] << 8) | d[8 + 3])) {
        const ld = items.find((x) => x.part === 0x80 && x.type === MOTOTRBO_SCAN_LET_TYPE && x.id === letId)!.data;
        if (ld.length >= LIST_LET_PREFIX + 4) memberRefs.push(rdU32(ld, LIST_LET_PREFIX));
      }
    }
    out.push({
      itemId: it.id, name,
      priority1Ref: rdU32(d, b + 2), priority2Ref: rdU32(d, b + 6), designatedTxRef: rdU32(d, b + 10),
      memberRefs,
      plType: (d[b + 52] >> 6) & 0x03,                 // SP_SCPLTYPE bits7:6
      talkback: ((d[b + 52] >> 4) & 1) === 1,          // SP_TLKSCNEN bit4
      channelMarker: ((d[b + 52] >> 5) & 1) === 1,     // SP_PLLOCKCHMARKEN bit5
      signalingHoldMs: scanHoldMs(d[b + 53]),            // SC_SCANSIGHT (step 25, min 50)
      prioritySampleMs: scanPrioMs(d[b + 18]),           // SCAN_RAD_TBPRIOSAMP (step 250, min 750)
    });
  }
  return out;
}

// ── RX group lists (RX_TG_LIST_DLH header @ 0x0FB5 + RX_TG_LIST_DLL lets @ 0x0FB4) ──
// Header (after 12-byte prefix): RXTG_RXTGLISTALIAS @0 (32-byte UTF-16 BE name). Member talkgroups
// = the 0x0FB4 lets (RXTG_DGUCLCOMP i32 contact ref @ let+0). Validated vs his "B5" (empty).
export interface MototrboRxGroup {
  itemId: number;
  name: string;
  memberRefs: number[];
}
export function rxGroupsFromItems(items: MototrboItem[]): MototrboRxGroup[] {
  const out: MototrboRxGroup[] = [];
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_RXGROUP_HDR_TYPE || it.data.length < LIST_HDR_PREFIX + 32) continue;
    const d = it.data; const b = LIST_HDR_PREFIX;
    let name = '';
    for (let i = 0; i < 32; i += 2) { const c = (d[b + i] << 8) | d[b + i + 1]; if (!c) break; name += String.fromCharCode(c); }
    // Members = this header's own FTLLISH chain ([8:12] head → NTLLISH), each let's ref @ let+6.
    const memberRefs: number[] = [];
    if (((d[8] << 8) | d[9]) === MOTOTRBO_RXGROUP_LET_TYPE) {
      for (const letId of traceListChain(items, MOTOTRBO_RXGROUP_LET_TYPE, (d[10] << 8) | d[11])) {
        const ld = items.find((x) => x.part === 0x80 && x.type === MOTOTRBO_RXGROUP_LET_TYPE && x.id === letId)!.data;
        if (ld.length >= LIST_LET_PREFIX + 4) memberRefs.push(rdU32(ld, LIST_LET_PREFIX));
      }
    }
    out.push({ itemId: it.id, name, memberRefs });
  }
  return out;
}
// Capacity Plus RX group lists (CAPPLUS_RX_TG_LIST_DLH 0x0FA1 header + 0x0FA0 lets). Same list shape as the
// digital RX group; members are Capacity Plus UCL contacts (ref type 0x0FA2). Writable via the SAME proven list
// machinery as the digital RX / scan / Cap+ Voice-Data lists (rebuildListMembers / applyListEdits / applyListName),
// with its own CAPPLUS member contact type; integrity (0x000a dynamic size) already covers 4001/4000 (ASSC-paired).
// Same safety bar as the Cap+ Voice/Data editors — byte-validated offline + a POPULATED Cap+ write has no HW on a
// conventional radio, but the encoder is identical to the HW-proven digital-RX path.
export function capRxGroupsFromItems(items: MototrboItem[]): MototrboRxGroup[] {
  const out: MototrboRxGroup[] = [];
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_CAP_RXGROUP_HDR_TYPE || it.data.length < LIST_HDR_PREFIX + 32) continue;
    const d = it.data; const b = LIST_HDR_PREFIX;
    let name = '';
    for (let i = 0; i < 32; i += 2) { const c = (d[b + i] << 8) | d[b + i + 1]; if (!c) break; name += String.fromCharCode(c); }
    const memberRefs: number[] = [];
    if (((d[8] << 8) | d[9]) === MOTOTRBO_CAP_RXGROUP_LET_TYPE) {
      for (const letId of traceListChain(items, MOTOTRBO_CAP_RXGROUP_LET_TYPE, (d[10] << 8) | d[11])) {
        const ld = items.find((x) => x.part === 0x80 && x.type === MOTOTRBO_CAP_RXGROUP_LET_TYPE && x.id === letId)!.data;
        if (ld.length >= LIST_LET_PREFIX + 4) memberRefs.push(rdU32(ld, LIST_LET_PREFIX));
      }
    }
    out.push({ itemId: it.id, name, memberRefs });
  }
  return out;
}

// ── Capacity Plus "Sites" (LCP_STLST_DLH 0x0F81 header + LCP_STLST_DLL 0x0F80 site rows) ──
// Header (after 12-byte prefix): LCPSTLST_ALIAS @0 (32-byte UTF-16 BE list name). Each site = one 0x0F80
// let; let fields (after the 6-byte let prefix): LCPSTLST_SITEALIAS @0 (32B name), LCPSTLST_VCLSTIT @32
// (i32 ref → TRUNK_PER voice list 0x0FA7), LCPSTLST_DTLSTIT @36 (i32 ref → DATA_REVERT data list 0x0FA5),
// LCPSTLST_SITEID @40 (u8), LCPSTLST_RXGRPLSTIT @42 (i32 ref → RX group list). Offsets validated against
// his real codeplug (Site ID 1 / "Site1" / Voice "List1" / Data None / RX None = OEM IMG_0428).
export interface MototrboCapSite { itemId: number; name: string; siteId: number; voiceRef: number; dataRef: number; rxGroupRef: number; }
export interface MototrboCapSiteList { itemId: number; name: string; rssiRaw: number; sites: MototrboCapSite[]; }
export function capSitesListsFromItems(items: MototrboItem[]): MototrboCapSiteList[] {
  const out: MototrboCapSiteList[] = [];
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_SITES_HDR_TYPE || it.data.length < LIST_HDR_PREFIX + 1) continue;
    const d = it.data; const b = LIST_HDR_PREFIX;
    const sites: MototrboCapSite[] = [];
    if (((d[8] << 8) | d[9]) === MOTOTRBO_SITES_LET_TYPE) {
      for (const letId of traceListChain(items, MOTOTRBO_SITES_LET_TYPE, (d[10] << 8) | d[11])) {
        const le = items.find((x) => x.part === 0x80 && x.type === MOTOTRBO_SITES_LET_TYPE && x.id === letId);
        if (!le || le.data.length < LIST_LET_PREFIX + 46) continue;
        const ld = le.data; const lb = LIST_LET_PREFIX;
        sites.push({
          itemId: letId,
          name: rdU16Z(ld, lb, 32),
          voiceRef: rdU32(ld, lb + 32),
          dataRef: rdU32(ld, lb + 36),
          siteId: ld[lb + 40],
          rxGroupRef: rdU32(ld, lb + 42),
        });
      }
    }
    out.push({ itemId: it.id, name: rdU16Z(d, b, 32), rssiRaw: d[b + 33], sites });
  }
  return out;
}

// ── Capacity Plus Voice / Data channel lists (TRUNK_PER 0x0FA7/0x0FA6, DATA_REVERT 0x0FA5/0x0FA4) ──
// Header (after 12-byte prefix): list alias @0 (32-byte UTF-16 BE). Members = the let chain, each let's
// channel ref @ let+LIST_LET_PREFIX (same convention proven for scan-list member lets). ⚠️ Member-ref
// decode is UNVERIFIED against populated data — his radio + the only sample are conventional, so every
// Cap+ list is the empty default "List1" (0 members), which is exactly what the OEM shows for this file.
export interface MototrboCapChList { itemId: number; name: string; memberRefs: number[]; }
function capChListsFromItems(items: MototrboItem[], hdrType: number, letType: number): MototrboCapChList[] {
  const out: MototrboCapChList[] = [];
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== hdrType || it.data.length < LIST_HDR_PREFIX + 1) continue;
    const d = it.data; const b = LIST_HDR_PREFIX;
    const memberRefs: number[] = [];
    if (((d[8] << 8) | d[9]) === letType) {
      for (const letId of traceListChain(items, letType, (d[10] << 8) | d[11])) {
        const le = items.find((x) => x.part === 0x80 && x.type === letType && x.id === letId);
        if (le && le.data.length >= LIST_LET_PREFIX + 4) memberRefs.push(rdU32(le.data, LIST_LET_PREFIX));
      }
    }
    out.push({ itemId: it.id, name: rdU16Z(d, b, 32), memberRefs });
  }
  return out;
}
export function capVoiceListsFromItems(items: MototrboItem[]): MototrboCapChList[] { return capChListsFromItems(items, MOTOTRBO_VOICE_HDR_TYPE, MOTOTRBO_VOICE_LET_TYPE); }
export function capDataListsFromItems(items: MototrboItem[]): MototrboCapChList[] { return capChListsFromItems(items, MOTOTRBO_DATA_HDR_TYPE, MOTOTRBO_DATA_LET_TYPE); }

// ── Roam lists (ST_SRCH_DLH 0x0FAA header + ST_SRCH_DLL 0x0FA9 member lets) ──
// A roam list is its OWN ISH item (NOT a scan list). Header (after 12-byte prefix): SSP_SCANLISTALIAS @20
// (32-byte UTF-16 BE name), SSP_RSSITHRFORROAM @54 (signed-dBm byte, OEM default −108). Members = the let
// chain, each let's channel ref @ let+LIST_LET_PREFIX (SSP_CNVPERCOMP → CNV_PER). Roam lists hold only
// digital IP-Site-Connect channels (per the OEM help). ⚠️ Neither his conventional radio nor the DMR sample
// carries any ST_SRCH item, so the RSSI byte scale is not yet validated against populated data; decode as a
// signed int8 and fall back to the −108 default when unset (0).
export interface MototrboRoamList { itemId: number; name: string; memberRefs: number[]; rssiRaw: number; }
export function roamListsFromItems(items: MototrboItem[]): MototrboRoamList[] {
  const out: MototrboRoamList[] = [];
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_ROAM_HDR_TYPE || it.data.length < LIST_HDR_PREFIX + 55) continue;
    const d = it.data; const b = LIST_HDR_PREFIX;
    const memberRefs: number[] = [];
    if (((d[8] << 8) | d[9]) === MOTOTRBO_ROAM_LET_TYPE) {
      for (const letId of traceListChain(items, MOTOTRBO_ROAM_LET_TYPE, (d[10] << 8) | d[11])) {
        const le = items.find((x) => x.part === 0x80 && x.type === MOTOTRBO_ROAM_LET_TYPE && x.id === letId);
        if (le && le.data.length >= LIST_LET_PREFIX + 4) memberRefs.push(rdU32(le.data, LIST_LET_PREFIX));
      }
    }
    out.push({ itemId: it.id, name: rdU16Z(d, b + 20, 32), memberRefs, rssiRaw: d[b + 54] });
  }
  return out;
}

// ── MDC signaling systems (MDC_SYS_CMP @ 0x0FCC) — referenced by analog (MDC) contacts' AU_MDCSYS ──
// Component record (no list prefix); alias is UTF-16 BE @ byte 20 (matrix MDCSYS_MDCSYSALIAS off=20,
// same component-offset convention proven for CS_CNVSYSALIAS @22). Used only to populate the analog
// contact editor's "MDC System" dropdown (value = the ref 0x0FCC<<16 | itemId).
export interface MototrboMdcSystem { itemId: number; name: string; }
export function mdcSystemsFromItems(items: MototrboItem[]): MototrboMdcSystem[] {
  const out: MototrboMdcSystem[] = [];
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_MDC_SYS_TYPE || it.data.length < 22) continue;
    out.push({ itemId: it.id, name: rdU16Z(it.data, 20, 32) });
  }
  return out;
}

/** Quik-Call II systems (QCII_SYS_CMP, type 0x0F9E) — alias UTF-16 BE @14 — for the QCII contact's System dropdown. */
export function qciiSystemsFromItems(items: MototrboItem[]): MototrboMdcSystem[] {
  const out: MototrboMdcSystem[] = [];
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_QCII_SYS_TYPE || it.data.length < 16) continue;
    out.push({ itemId: it.id, name: rdU16Z(it.data, 14, 32) });
  }
  return out;
}

// ── Enhanced Privacy keys (ENHPRI_CMP, type 0x0FAB — the 40-bit RC4 key table) ──
// In the OEM CPS this is entitlement-gated; Massi exposes it. Each key is its own component block:
// keyId @0 (byte), KEY @1..5 (5 bytes = 40 bits, raw hex), alias @6 (UTF-16 BE, component-offset
// convention proven for MDC_SYS @20). Channel Privacy Alias (CP_ENHCPRVCYIT) refs these by 0x0FAB<<16|itemId.
export const MOTOTRBO_ENHPRI_TYPE = 0x0fab;
export const MOTOTRBO_ENHPRI_LEN = 40; // ENHPRI_CMP item size (integrity DBSL totalLen for type 0x0FAB)
export interface MototrboPrivacyKey { itemId: number; keyId: number; key: string; name: string; redacted?: boolean; }
export function privacyKeysFromItems(items: MototrboItem[]): MototrboPrivacyKey[] {
  const out: MototrboPrivacyKey[] = [];
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_ENHPRI_TYPE || it.data.length < 6) continue;
    const key = Array.from(it.data.slice(1, 6)).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    // The radio redacts the Key Value on read (returns all-zero). Flag an all-zero read key as
    // redacted so the UI shows "Ø" (like the OEM) rather than a real 0000000000 key.
    // XPR 6550 R01.06.10 returns all-FF; other firmware all-00. Either = hidden.
    const redacted = it.data.slice(1, 6).every((b) => b === 0) || it.data.slice(1, 6).every((b) => b === 0xff);
    out.push({ itemId: it.id, keyId: it.data[0], key, name: rdU16Z(it.data, 6, MOTOTRBO_ENHPRI_LEN - 6), redacted });
  }
  return out;
}

export interface MototrboPrivacyEdit { itemId: number; keyId: number; key: string; name: string; }
/**
 * Rebuild the Enhanced-Privacy (ARC4) key table (0x0FAB ENHPRI items) from the editor's desired set.
 *  - itemId >= 0 → overwrite that key's record (base = the exact bytes read, so reserved bytes stay).
 *  - itemId  < 0 → create a new record with a freshly allocated id (above all existing ENHPRI ids).
 *  - existing 0x0FAB items whose id is NOT in the desired set are dropped (→ diffed as deletes).
 * SECURITY: the radio redacts key VALUES on read (returns zeros — see OEM help ENHPRI_PKEY). So `key`
 * is written ONLY when the user actually entered hex; a blank value on an EXISTING key preserves the
 * record's key bytes (a plain round-trip never wipes a key). A NEW key with a blank value writes zeros
 * (matching the OEM: the value must be set before cloning if the destination key should change).
 */
export function applyPrivacyKeys(items: MototrboItem[], keys: MototrboPrivacyEdit[]): MototrboItem[] {
  const existing = new Map<number, MototrboItem>();
  let maxId = 0;
  for (const it of items) if (it.part === 0x80 && it.type === MOTOTRBO_ENHPRI_TYPE) { existing.set(it.id, it); if (it.id > maxId) maxId = it.id; }
  let nextId = maxId + 1;
  const rebuilt: MototrboItem[] = [];
  for (const k of keys) {
    const base = k.itemId >= 0 ? existing.get(k.itemId) : undefined;
    const data = new Uint8Array(MOTOTRBO_ENHPRI_LEN);
    if (base) data.set(base.data.subarray(0, MOTOTRBO_ENHPRI_LEN));
    data[0] = k.keyId & 0xff;
    const hex = (k.key || '').replace(/[^0-9a-fA-F]/g, '');
    if (hex.length) {                                     // user entered a value → 40-bit (5-byte) ARC4 key
      for (let i = 0; i < 5; i++) data[1 + i] = parseInt(hex.slice(i * 2, i * 2 + 2).padEnd(2, '0'), 16) || 0;
    } else if (!base) {                                   // new key, no value → explicit zeros (set before clone)
      for (let i = 1; i <= 5; i++) data[i] = 0;
    }                                                     // existing + blank → key bytes preserved from base
    wrU16Z(data, 6, MOTOTRBO_ENHPRI_LEN - 6, k.name || '');
    const id = k.itemId >= 0 ? k.itemId : nextId++;
    rebuilt.push({ part: 0x80, type: MOTOTRBO_ENHPRI_TYPE, id, data });
  }
  const out = items.filter((it) => !(it.part === 0x80 && it.type === MOTOTRBO_ENHPRI_TYPE));
  out.push(...rebuilt);                                   // diff is keyed by type:id → order-independent
  return out;
}

// ── Restricted Access to System (RAS) key table (RASDATA_CMP, type 0x0F7C) ──
// OEM Security page section 2 (IMG_0456). Offsets from the decrypted Matrix CPLayout
// RASDATA_CMP_TYPE (IshType 3964): RASDATA_RASKEY UInt64 @1 size 7 (56-bit key),
// RASDATA_RASALIAS Unicode @8 StringLength 16. Byte 0 = key id (mirrors ENHPRI byte-0).
// READ-ONLY in Massi: RAS is an Available-for-Purchase feature (CFS_RAS = CFS_DISABLED,
// Applicable="NA" on this XPR6550 and every codeplug we have), so there is no populated RAS
// table anywhere to byte-validate a write against. Parsing is grounded in the CPLayout offsets
// (non-destructive); the write path is intentionally not built (same posture as Basic Privacy Key).
export const MOTOTRBO_RASDATA_TYPE = 0x0f7c;
export const MOTOTRBO_RASDATA_LEN = 40; // RASALIAS ends at 8 + 32
export interface MototrboRasKey { itemId: number; keyId: number; key: string; name: string; redacted?: boolean; }
export function rasKeysFromItems(items: MototrboItem[]): MototrboRasKey[] {
  const out: MototrboRasKey[] = [];
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_RASDATA_TYPE || it.data.length < 8) continue;
    const key = Array.from(it.data.slice(1, 8)).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const redacted = it.data.slice(1, 8).every((b) => b === 0); // radio redacts key value on read (like ENHPRI)
    out.push({ itemId: it.id, keyId: it.data[0], key, name: rdU16Z(it.data, 8, MOTOTRBO_RASDATA_LEN - 8), redacted });
  }
  return out;
}

// ── General Settings (RAD_CFG 0x000A, data-driven from GENSET_FIELDS) ──
// Generic bit/int/string read + write over the radio-config item, so every CPS General Settings
// field round-trips byte-identical and edits touch only their own bits. Labels/offsets come from
// GENSET_FIELDS (exact CPS UINames + CPLayout offsets).
export interface MototrboSetting {
  name: string; label: string; ftype: string; lov?: string;
  value: number | string; min?: number; max?: number; step?: number;
  // Dynamic dropdown (item references such as a revert channel): [rawValue, label] pairs
  // resolved at read time (the channel list is not static). Rendered as a <select>.
  options?: [number, string][];
}
function rdGenBits(d: Uint8Array, off: number, hi: number, w: number): number {
  return (d[off] >> (hi - w + 1)) & ((1 << w) - 1);
}
function wrGenBits(d: Uint8Array, off: number, hi: number, w: number, v: number): void {
  const shift = hi - w + 1; const mask = ((1 << w) - 1) << shift;
  d[off] = (d[off] & ~mask) | ((v << shift) & mask);
}
type GenField = (typeof GENSET_FIELDS)[number];
// How the stored raw maps to the CPS-displayed value — Motorola's OWN rules (PCR.RadioFeatures.CompileLogic
// BLValueConverters + FieldAttribute), proven by the OEM-oracle audit 2026-12-22: the OEM CPS (in Wine) read Spare-05 and
// saved its .ctb; all 57 scaled fields of the same radio fit these rules. (The previous "min + raw*step" rule was inferred
// without the oracle and was wrong for 12 of them, e.g. SIT 6000 vs OEM 5000, Analog Mic Gain −14 vs OEM 6.)
//   • MicGainConverter fields (mic gains, accessory mic gains, alert-tone volume offset): SIGNED byte, value = raw
//     (OEM Pack: value<0 → value+256; UnPack: >127 → −256).
//   • Radio TX power fields (Radio_TX_Power_Converter family): on a portable they are tiered out and the OEM shows the
//     raw value literally (Spare-05: raw 65535 ⇔ OEM "65535.0").
//   • everything else: value = raw × step (OEM ExpressionConverter / ×step), shown no lower than the field's Min
//     (FieldAttribute ForceValueInRange: raw 0 on a Min-10/Step-10 field displays 10).
const GEN_SIGNED_BYTE = new Set(['RC_INTANLGFX', 'RC_IXTDIGFX', 'RC_ALRTONEVOLOFF', 'RC_EXTANLGFX', 'RC_EXTDIGFX', 'RC_INTANLGFXDEF', 'RC_EXTANLGFXDEF', 'RC_INTDGTLFXDEF', 'RC_EXTDGTLFXDEF']);
const GEN_LITERAL = new Set(['RC_TXHGHPWR1', 'RC_TXHGHPWR2', 'RC_TXLOWPWR1', 'RC_TXLOWPWR2']);
function genScaleFromRaw(f: GenField, raw: number): number {
  if (GEN_SIGNED_BYTE.has(f.name)) return raw > 127 ? raw - 256 : raw;
  if (GEN_LITERAL.has(f.name) || f.step == null) return raw;
  const v = Number((raw * f.step).toFixed(3));
  return f.min != null && v < f.min ? f.min : v;
}
/** CPS-displayed value → stored raw (inverse of genScaleFromRaw; the OEM's Pack). */
function genRawFromScaled(f: GenField, disp: number): number {
  if (GEN_SIGNED_BYTE.has(f.name)) { const v = Math.round(disp); return v < 0 ? v + 256 : v; }
  if (GEN_LITERAL.has(f.name) || f.step == null) return Math.round(disp);
  return Math.round(disp / f.step);
}
// MDCSYS_GRPID uses the OEM BCHSRConverter: stored = hex value × 16 (Spare-05: raw 0x0010 ⇔ OEM "001").
const GEN_HEX_X16 = new Set(['MDCSYS_GRPID']);
// RC_RADIOID (RC_SUBSCRIBERID @0xA2) is PACKED BCD like the contact Call ID, NOT binary. HW-proven
// 2026-12-19: his "Massimo" radio stores 3221581 as 03 22 15 81 (MASSIMO.CTB says 3221581), and spare
// radios written with BCD IDs 100-104 came up on-air with those IDs. The old binary read showed 52565377.
const BCD_GEN_FIELDS = new Set(['RC_RADIOID']);
function genReadRaw(f: GenField, d: Uint8Array): number {
  if (BCD_GEN_FIELDS.has(f.name)) return bcdToNum(d, f.off, f.size || 4);
  if (f.bit >= 0 && f.width > 0 && f.width <= 8) return rdGenBits(d, f.off, f.bit, f.width);
  if (f.type === 'UInt16' || f.type === 'Int16') return rdU16(d, f.off);
  if (f.type === 'UInt32' || f.type === 'Int32') return rdU32(d, f.off);
  return d[f.off];
}
function genWriteRaw(f: GenField, d: Uint8Array, raw: number): void {
  if (BCD_GEN_FIELDS.has(f.name)) { numToBcd(d, f.off, f.size || 4, raw); return; }
  if (f.bit >= 0 && f.width > 0 && f.width <= 8) wrGenBits(d, f.off, f.bit, f.width, raw);
  else if (f.type === 'UInt16' || f.type === 'Int16') wrU16(d, f.off, raw);
  else if (f.type === 'UInt32' || f.type === 'Int32') wrU32(d, f.off, raw);
  else d[f.off] = raw & 0xff;
}
/** Generic multi-block settings read: each field names its source block (f.blk, default RAD_CFG),
 *  Int/Numeric values are scaled by min/step, strings decode UTF-16BE. Shared by General Settings
 *  and the Accessories screen. */
function settingsFromItems(items: MototrboItem[], fields: readonly GenField[], targetId?: number): MototrboSetting[] {
  const out: MototrboSetting[] = [];
  const blkData = new Map<number, Uint8Array | null>();
  for (const f of fields) {
    const btype = f.blk ?? MOTOTRBO_RADIO_CFG_TYPE;
    if (!blkData.has(btype)) {
      // targetId addresses a specific instance of a multi-instance block (e.g. the Nth MDC/QCII system).
      const it = items.find((x) => x.part === 0x80 && x.type === btype && (targetId === undefined || x.id === targetId));
      blkData.set(btype, it ? it.data : null);
    }
    const d = blkData.get(btype);
    if (!d || f.off + (f.size || 1) > d.length) continue;
    let value: number | string;
    if (f.type === 'String') value = rdU16Z(d, f.off, f.size);
    // HexU16: a 16-bit ID shown as fixed-width hex (MDC Primary/Group ID). Digit width = hex length
    // of the field's max (PRMID max 0xFFFF → 4 digits, GRPID max 0xFFF → 3).
    else if (f.ftype === 'HexU16') value = (GEN_HEX_X16.has(f.name) ? rdU16(d, f.off) >> 4 : rdU16(d, f.off)).toString(16).toUpperCase().padStart((f.max ?? 0xffff).toString(16).length, '0');
    // RC_GUITPT (Talk Permit Tone) is a UI composite of two RAD_CFG bits: RC_TPTEN (byte1 b5, digital) +
    // RC_ANLGTPTEN (byte254 b1, analog). No flat field exists on Matrix — see mototrbo_tables.ts.
    else if (f.name === 'RC_GUITPT') value = ((d[1] >> 5) & 1) | (d.length > 254 ? (((d[254] >> 1) & 1) << 1) : 0);
    else value = genScaleFromRaw(f, genReadRaw(f, d));
    out.push({ name: f.name, label: f.label, ftype: f.ftype, lov: f.lov, value, min: f.min, max: f.max, step: f.step });
  }
  return out;
}
/** Generic apply: routes each edit to the block its field names; unmapped bytes preserved. */
function applySettings(items: MototrboItem[], edits: Record<string, number | string>, fields: readonly GenField[], targetId?: number): MototrboItem[] {
  const byName = new Map(fields.map((f) => [f.name, f] as const));
  const fieldTypes = new Set(fields.map((f) => f.blk ?? MOTOTRBO_RADIO_CFG_TYPE));
  return items.map((it) => {
    if (it.part !== 0x80) return it;
    // With targetId, only the named instance of a targeted block type is written (multi-instance systems).
    if (targetId !== undefined && it.id !== targetId && fieldTypes.has(it.type)) return it;
    const rel = Object.entries(edits).filter(([name]) => {
      const f = byName.get(name); return f && (f.blk ?? MOTOTRBO_RADIO_CFG_TYPE) === it.type;
    });
    if (!rel.length) return it;
    const d = Uint8Array.from(it.data);
    for (const [name, v] of rel) {
      const f = byName.get(name)!; if (f.off + (f.size || 1) > d.length) continue;
      if (f.type === 'String') {
        const max = f.size; for (let i = 0; i < max; i++) d[f.off + i] = 0;
        const s = String(v); const n = Math.min(s.length, max / 2);
        for (let i = 0; i < n; i++) { const c = s.charCodeAt(i); d[f.off + i * 2] = (c >> 8) & 0xff; d[f.off + i * 2 + 1] = c & 0xff; }
      } else if (f.ftype === 'HexU16') {
        { const hv = parseInt(String(v), 16) || 0; wrU16(d, f.off, (GEN_HEX_X16.has(f.name) ? hv << 4 : hv) & 0xffff); }
      } else if (f.name === 'RC_GUITPT') {
        // composite → RC_TPTEN (byte1 b5, digital = bit0 of value) + RC_ANLGTPTEN (byte254 b1, analog = bit1)
        const gv = Number(v) || 0;
        d[1] = (d[1] & ~(1 << 5)) | ((gv & 1) << 5);
        if (d.length > 254) d[254] = (d[254] & ~(1 << 1)) | (((gv >> 1) & 1) << 1);
      } else {
        // Unchanged value → keep the radio's own bytes (a raw below Min displays as Min; re-encoding it would rewrite the byte).
        if (genScaleFromRaw(f, genReadRaw(f, d)) === Number(v)) continue;
        genWriteRaw(f, d, genRawFromScaled(f, Number(v)));
      }
    }
    return { ...it, data: d };
  });
}
/** General Settings — fields across RAD_CFG + GPS/PSWD/SURC/TXT_MSG singleton blocks. */
export function radioSettingsFromItems(items: MototrboItem[]): MototrboSetting[] {
  return settingsFromItems(items, GENSET_FIELDS);
}
export function applyRadioSettings(items: MototrboItem[], edits: Record<string, number | string>): MototrboItem[] {
  return applySettings(items, edits, GENSET_FIELDS);
}
/** Accessories — the accessory-connector fields a portable actually exposes (Volume Control in
 *  ACCESSORY_CONNECTOR 0x6d, accessory mic gains in RAD_CFG). Cable Type held back: its option
 *  table is not in the decrypted metadata and guessing dropdown values is forbidden. */
export function accessoriesFromItems(items: MototrboItem[]): MototrboSetting[] {
  return settingsFromItems(items, ACCY_FIELDS);
}
// GPIO pin direction (AC_GPIOn, hidden) as the OEM sets it: GPIO_ValueSetter for input/output functions, and GPIO_Converter at
// compile for Telemetry VIO n — direction from telemetry item n+2's TEL_IOCONFIG; this portable stores no telemetry, so it is
// NOCONFIG → OUTPUT. (Leaving a Telemetry VIO pin at INPUT made the OEM's next read prompt, HW 2026-12-22.)
const GPIO_IN_FNS = new Set([1, 2, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 25, 46, 47, 48, 49, 50, 51]);
const GPIO_OUT_FNS = new Set([33, 34, 35, 41, 42, 43, 44, 45, 52, 53, 54, 55, 56, 57]);
export function applyAccessories(items: MototrboItem[], edits: Record<string, number | string>): MototrboItem[] {
  const e: Record<string, number | string> = { ...edits };
  for (const [k, v] of Object.entries(edits)) {
    const m = /^AC_GPIO(\d)FS$/.exec(k); if (!m || `AC_GPIO${m[1]}` in edits) continue;
    const n = Number(v); if (GPIO_IN_FNS.has(n)) e[`AC_GPIO${m[1]}`] = 0; else if (GPIO_OUT_FNS.has(n)) e[`AC_GPIO${m[1]}`] = 1;
  }
  return applySettings(items, e, ACCY_FIELDS);
}

/** Control Buttons — the 10 portable buttons (CBP_CMP_TYPE 0x19: Orange/Side 1-3/P1/P2 + 4 accessory
 *  buttons, each Short + Long press) plus the two press-duration timers (RAD_CFG). Each button's
 *  feature dropdown is its own CBP_*BTN{SHORT,LONG}_Lov filtered to his a_MATRIX radio (BUTTON_ENUMS). */
export const MOTOTRBO_CBP_TYPE = 0x19;
export function controlButtonsFromItems(items: MototrboItem[]): MototrboSetting[] {
  return settingsFromItems(items, CBP_FIELDS);
}
export function applyControlButtons(items: MototrboItem[], edits: Record<string, number | string>): MototrboItem[] {
  return applySettings(items, edits, CBP_FIELDS);
}

/** Scan (radio-wide) — the global scan parameters (SCAN_RAD_CMP_TYPE 0x34): Priority Alert, PL
 *  Required, Digital/Analog Hang Time. These are the a_MATRIX-visible, cleanly-labeled editable
 *  fields; two raw-labeled fields in the same block are held (see SCAN_FIELDS comment). */
export const MOTOTRBO_SCAN_TYPE = 0x34;
export function scanSettingsFromItems(items: MototrboItem[]): MototrboSetting[] {
  return settingsFromItems(items, SCAN_FIELDS);
}
export function applyScanSettings(items: MototrboItem[], edits: Record<string, number | string>): MototrboItem[] {
  return applySettings(items, edits, SCAN_FIELDS);
}

/** Digital Signaling (DIGITAL_SIG_SYS_CMP_TYPE 0xFBD): radio-wide digital signaling features
 *  (Remote Monitor, Emergency Remote Monitor, Radio Disable, TX wakeup timers). */
export const MOTOTRBO_DIGSIG_TYPE = 0xfbd;
// Remote Monitor Duration = OEM DSS_RMOTDUR_Converter / DSS_RMOTTXTMR_Converter: seconds = MUL × (raw + 1) × 10, raw = s / MUL / 10 − 1,
// with DSS_RMOTMUL = byte 0 bits 3-2 of the same block (1 on his radios). The old raw × 10 read 10 s only by the min clamp and
// wrote 20 s as raw 2 = 30 s (OEM value check, 2026-12-23).
const DIGSIG_BLK = 0x0fbd;
const rmotMul = (d: Uint8Array): number => ((d[0] >> 2) & 3) || 1;
export function digSigFromItems(items: MototrboItem[]): MototrboSetting[] {
  const out = settingsFromItems(items, DIGSIG_FIELDS);
  const it = items.find((x) => x.part === 0x80 && x.type === DIGSIG_BLK);
  const f = out.find((x) => x.name === 'DSS_RMOTTXTMR');
  if (it && f && it.data.length > 1) f.value = rmotMul(it.data) * (it.data[1] + 1) * 10;
  return out;
}
export function applyDigSig(items: MototrboItem[], edits: Record<string, number | string>): MototrboItem[] {
  const { DSS_RMOTTXTMR: rm, ...rest } = edits;
  let out = applySettings(items, rest, DIGSIG_FIELDS);
  if (rm !== undefined) out = out.map((it) => {
    if (!(it.part === 0x80 && it.type === DIGSIG_BLK && it.data.length > 1)) return it;
    const mul = rmotMul(it.data), cur = mul * (it.data[1] + 1) * 10;
    if (Number(rm) === cur) return it;
    const d = Uint8Array.from(it.data); d[1] = Math.max(0, Math.min(255, Math.round(Number(rm) / mul / 10) - 1)); return { ...it, data: d };
  });
  return out;
}

/** Digital Emergency System (DIGITAL_ESS_CMP_TYPE 0xFB6): the radio's emergency alarm/call config —
 *  Alarm Type, Mode, TX Interrupt, Hot Mic Duration, Impolite/Polite Retries, System Name, and the
 *  Revert Channel. The 7 scalar/enum/string fields go through the generic infra; the Revert Channel
 *  is an item reference (Int32 = [refType:2 BE][refId:2 BE]) exposed as a dropdown — the caller
 *  supplies the channel options via digEmerRevertOptions (None/Selected are built-in). */
export const MOTOTRBO_DIGEMER_TYPE = 0xfb6;
export const DIGEMER_REVERT_FIELD = 'DESS_DIGITEMRVRTPERSIT';
const DIGEMER_REVERT_OFF = 2;
export function digEmerFromItems(items: MototrboItem[], channels?: { itemId: number; name: string }[], targetId?: number): MototrboSetting[] {
  const rows = settingsFromItems(items, DIGEMER_FIELDS, targetId);
  const it = items.find((x) => x.part === 0x80 && x.type === MOTOTRBO_DIGEMER_TYPE && (targetId === undefined || x.id === targetId));
  const raw = it && it.data.length >= DIGEMER_REVERT_OFF + 4 ? rdU32(it.data, DIGEMER_REVERT_OFF) : 0;
  const options: [number, string][] = [[0, 'None'], [0x0000ffff, 'Selected']];
  for (const c of channels ?? []) options.push([((MOTOTRBO_CHANNEL_TYPE << 16) | (c.itemId & 0xffff)) >>> 0, c.name || `#${c.itemId}`]);
  const revert: MototrboSetting = { name: DIGEMER_REVERT_FIELD, label: 'Revert Channel', ftype: 'Refer', value: raw, options };
  // Insert after "TX Interrupt" to match the OEM screen order (Name/Alarm/Mode/TXInt/Revert/…).
  const at = rows.findIndex((r) => r.name === 'DESS_EMERINT');
  if (at >= 0) rows.splice(at + 1, 0, revert); else rows.push(revert);
  return rows;
}
export function applyDigEmer(items: MototrboItem[], edits: Record<string, number | string>, targetId?: number): MototrboItem[] {
  // Scalar/enum/string fields via the generic path; the revert item-ref written as a raw Int32. With targetId only that
  // system is written (audit 2026-12-19: without it an edit was written into EVERY Digital Emergency system).
  const { [DIGEMER_REVERT_FIELD]: revert, ...scalar } = edits;
  let out = applySettings(items, scalar, DIGEMER_FIELDS, targetId);
  if (revert !== undefined) {
    out = out.map((it) => {
      if (!(it.part === 0x80 && it.type === MOTOTRBO_DIGEMER_TYPE && it.data.length >= DIGEMER_REVERT_OFF + 4)) return it;
      if (targetId !== undefined && it.id !== targetId) return it;
      const d = Uint8Array.from(it.data);
      wrU32(d, DIGEMER_REVERT_OFF, (Number(revert) >>> 0));
      return { ...it, data: d };
    });
  }
  return out;
}

/** Capacity Plus System — emergency config (CAPACITY_PLUS_ESS_CMP_TYPE 0x0F9F). The 6 scalar/enum/
 *  string fields go through the generic infra; the Contact (emergency-call) is an item reference
 *  (Int32 = [refType:2 BE][refId:2 BE] → 0x0FBE digital contact) exposed as a dropdown, the caller
 *  supplies the contact options via `contacts` (None is built-in). Entitlement-gated in the OEM CPS;
 *  Massi exposes it. Reads the FIRST ESS block (like Phone/DigEmer treat their multi-instance block). */
export const MOTOTRBO_CAPPLUS_ESS_TYPE = 0xf9f;
export const CAPPLUS_ESS_CONTACT_FIELD = 'CAPPLUSESS_CAPPLUSECALLIDITEM';
const CAPPLUS_ESS_CONTACT_OFF = 2;
export function capPlusSystemFromItems(items: MototrboItem[], contacts?: { itemId: number; name: string }[]): MototrboSetting[] {
  const rows = settingsFromItems(items, CAPPLUS_ESS_FIELDS);
  if (!rows.length) return rows;   // no ESS block present on this radio
  const it = items.find((x) => x.part === 0x80 && x.type === MOTOTRBO_CAPPLUS_ESS_TYPE);
  const raw = it && it.data.length >= CAPPLUS_ESS_CONTACT_OFF + 4 ? rdU32(it.data, CAPPLUS_ESS_CONTACT_OFF) : 0;
  const options: [number, string][] = [[0, 'None']];
  // CPLayout: CAPPLUSESS_CAPPLUSECALLIDITEM → CAPACITY_PLUS_UCL_DLL (4002 = 0x0FA2), NOT digital contacts (audit 2026-12-19).
  for (const c of contacts ?? []) options.push([((MOTOTRBO_CAPPLUS_CONTACT_TYPE << 16) | (c.itemId & 0xffff)) >>> 0, c.name || `#${c.itemId}`]);
  if (raw && !options.some(([v]) => v === raw)) options.push([raw, `#${raw & 0xffff}`]);   // keep whatever the radio holds
  const contact: MototrboSetting = { name: CAPPLUS_ESS_CONTACT_FIELD, label: 'Contact', ftype: 'Refer', value: raw, options };
  const at = rows.findIndex((r) => r.name === 'CAPPLUSESS_EMALRTSEL');  // Contact sits after Mode, per OEM CPS order
  if (at >= 0) rows.splice(at + 1, 0, contact); else rows.push(contact);
  return rows;
}
export function applyCapPlusSystem(items: MototrboItem[], edits: Record<string, number | string>): MototrboItem[] {
  const { [CAPPLUS_ESS_CONTACT_FIELD]: contact, ...scalar } = edits;
  let out = applySettings(items, scalar, CAPPLUS_ESS_FIELDS);
  if (contact !== undefined) {
    out = out.map((it) => {
      if (!(it.part === 0x80 && it.type === MOTOTRBO_CAPPLUS_ESS_TYPE && it.data.length >= CAPPLUS_ESS_CONTACT_OFF + 4)) return it;
      const d = Uint8Array.from(it.data);
      wrU32(d, CAPPLUS_ESS_CONTACT_OFF, (Number(contact) >>> 0));
      return { ...it, data: d };
    });
  }
  return out;
}

/** Quik Call II (QCII) analog paging/signaling System (QUIK_CALL_II_SYS_CMP 3998 / 0xF9E). SHOWN on the
 *  XPR6550 — 16 ProductFamily="Matrix" FieldAttribute OriginalVersions (same validated gate as Cap+ ESS +
 *  EnhancedPrivacy, both driven on his radio). Scalar-only settings screen (no Refer field). Exposes the 6
 *  always-shown fields; the tone/code/format fields are call-type-dependent (NA on the sample) and deferred
 *  pending a configured codeplug — see QCII_SYS_FIELDS + PARITY_GAPS. */
export const MOTOTRBO_QCII_SYS_TYPE = 0xf9e;
export function qciiSystemFromItems(items: MototrboItem[], targetId?: number): MototrboSetting[] {
  return settingsFromItems(items, QCII_SYS_FIELDS, targetId);
}
export function applyQciiSystem(items: MototrboItem[], edits: Record<string, number | string>, targetId?: number): MototrboItem[] {
  return applySettings(items, edits, QCII_SYS_FIELDS, targetId);
}

/** MDC (MDC-1200) analog signaling System (MDC_SYS_CMP 4044 / 0xFCC). SHOWN on the XPR6550 (25 Matrix
 *  FieldAttribute fields; 17 shown) — the §2 "false gap" was wrong (bad ExistInModels gate). Drives the
 *  FIRST MDC system block (up to 4 exist; multi-system is a follow-up). The scalar/enum/string + the two
 *  HexU16 ID fields go through the generic infra; MDCSYS_MDCEMGCYPERS (Revert Channel, Int32 item ref,
 *  None 0 / Selected 0xFFFF / channel ref) is a dropdown — caller supplies the channel options. */
export const MDC_SYS_REVERT_FIELD = 'MDCSYS_MDCEMGCYPERS';
export function mdcSystemFromItems(items: MototrboItem[], channels?: { itemId: number; name: string }[], targetId?: number): MototrboSetting[] {
  const rows = settingsFromItems(items, MDC_SYS_FIELDS, targetId);
  const revert = rows.find((r) => r.name === MDC_SYS_REVERT_FIELD);
  if (revert) {
    const options: [number, string][] = [[0, 'None'], [0x0000ffff, 'Selected']];
    for (const c of channels ?? []) options.push([((MOTOTRBO_CHANNEL_TYPE << 16) | (c.itemId & 0xffff)) >>> 0, c.name || `#${c.itemId}`]);
    revert.options = options;
  }
  return rows;
}
export function applyMdcSystem(items: MototrboItem[], edits: Record<string, number | string>, targetId?: number): MototrboItem[] {
  return applySettings(items, edits, MDC_SYS_FIELDS, targetId);
}

/** Phone System (CNV_SYS_CMP_TYPE 3976 / 0xF88, 56 B, ExistInModels=All). The DTMF phone-patch
 *  system. ModelTiering: every field gated `CFS_DIGITAL $$ a_MATRIX` (both true for his XPR 6550),
 *  so the screen IS shown on his model. The CPS renders exactly the 7 fields that appear in its
 *  report XSL + help (System Name, Gateway ID, Access/Deaccess Code, TX Tone Duration, TX Tone
 *  Interval, Pretime) PLUS Pause Duration (CS_DTMFPTM @21) — the OEM DTMF section renders Pause
 *  Duration too (IMG_0397), so the earlier "excluded" note was WRONG and it is now shown/editable.
 *  The 3 internal DTPSYS_* fields (token-only ui_names, not on the CPS screen) stay excluded.
 *  Access/Deaccess Code use the CPS's `Bch` (packed DTMF-digit) encoding — his are EMPTY
 *  (0x0F 0xFF…) and the Bch codec is IL-compiled (PhoneDigitStringConverter), so the non-empty
 *  digit map can't be validated here. Those two are exposed READ-ONLY ("(not set)" when empty)
 *  pending one OEM capture of a radio with a real code; the other 5 are fully editable + validated. */
export const MOTOTRBO_PHONE_TYPE = 0x0f88;
// TX tone duration/interval: OEM value = raw × 20 ms, shown ≥ 40 (OEM-oracle audit 2026-12-22: Spare-05 raw 5 ⇔ 100 ms,
// raw 3 ⇔ 60 ms; Massi's old 40 + raw×20 showed 140 / 100).
function phoneScale(raw: number): number { return Math.max(40, raw * 20); }
function phoneUnscale(v: number): number { return Math.max(0, Math.round(v / 20)) & 0xffff; }
// ── Bch (packed-DTMF-digit) codec for the phone Access/Deaccess codes ──
// AUTHORITATIVE, decompiled from the OEM CPS (BL.Compile.Engine BinaryCodedChar{Encoder,Decoder}
// + BL.Compile.Interface PhoneDigitStringConverter + the CPLayout field attrs). The field is
// Encoding="Bch", Justification="Left", StringLength=10 chars (= 5 bytes, 2 nibbles/byte,
// StartNibble=Upper so high nibble first), Terminator=0x70 ('F'). The display↔stored chain:
//   display "123*#P" → Pack: *→A #→B P→C, truncate at first non-[0-9A-C] → CPValue "123AB C"
//     → PadRight(10,'F') → Bch-encode (chars 0-9/A-F → nibbles 0x0-0xF, high-first) → 5 bytes.
//   bytes → Bch-decode (high-first) over "0123456789ABCDEF" → UnPack: leading 'F' = empty, else
//     A→* B→# C→P, truncate at first non-[0-9*#P].
// Validated: his stored `0F FF FF FF FF` = "0F FF…" = CPValue "0FFF…" → decode "0" (a single '0'
// digit — NOT empty; empty would be FF FF FF FF FF). "0" re-encodes to `0F FF FF FF FF` byte-identical.
const BCH_CHARS = '0123456789ABCDEF';
function bchDecodePhone(d: Uint8Array, off: number, sizeBytes: number): string {
  let raw = '';
  for (let i = 0; i < sizeBytes; i++) { raw += BCH_CHARS[(d[off + i] >> 4) & 0xf]; raw += BCH_CHARS[d[off + i] & 0xf]; }
  if (raw.startsWith('F')) return '';                        // Terminator 'F' at the start = empty
  raw = raw.replace(/A/g, '*').replace(/B/g, '#').replace(/C/g, 'P');
  let out = ''; for (const c of raw) { if ('0123456789*#P'.includes(c)) out += c; else break; }
  return out;
}
function bchEncodePhone(display: string, sizeBytes: number, stringLen = 10): Uint8Array {
  let t = String(display).toUpperCase().replace(/\*/g, 'A').replace(/#/g, 'B').replace(/P/g, 'C');
  let cp = ''; for (const c of t) { if ('0123456789ABC'.includes(c)) cp += c; else break; }
  // Pack leaves CPValue = the (possibly empty) digit string; PackStringField PadRight's with 'F'.
  const padded = (cp + 'FFFFFFFFFF').slice(0, stringLen);
  const out = new Uint8Array(sizeBytes);
  for (let i = 0; i < sizeBytes; i++) {
    const hi = BCH_CHARS.indexOf(padded[i * 2]); const lo = BCH_CHARS.indexOf(padded[i * 2 + 1]);
    out[i] = ((hi & 0xf) << 4) | (lo & 0xf);
  }
  return out;
}
export function phoneSystemFromItems(items: MototrboItem[]): MototrboSetting[] {
  const it = items.find((x) => x.part === 0x80 && x.type === MOTOTRBO_PHONE_TYPE);
  if (!it || it.data.length < 54) return [];
  const d = it.data;
  return [
    { name: 'CS_CNVSYSALIAS', label: 'System Name', ftype: 'String', value: rdU16Z(d, 22, 32) },
    { name: 'DTPSYS_PGID', label: 'Gateway ID', ftype: 'Int', value: rdU32(d, 16), min: 1, max: 65535, step: 1 },
    { name: 'DTMFCLELL_ACCCODE', label: 'Access Code', ftype: 'String', value: bchDecodePhone(d, 10, 5) },
    { name: 'DTMFCLELL_DEACCCODE', label: 'Deaccess Code', ftype: 'String', value: bchDecodePhone(d, 5, 5) },
    { name: 'DVSLELL_DGTDUR', label: 'TX Tone Duration (ms)', ftype: 'Int', value: phoneScale(rdU16(d, 0)), min: 40, max: 6400, step: 20 },
    { name: 'DVSLELL_ITDGTDL', label: 'TX Tone Interval (ms)', ftype: 'Int', value: phoneScale(rdU16(d, 2)), min: 40, max: 6400, step: 20 },
    { name: 'DVSLELL_INITDL', label: 'Pretime (ms)', ftype: 'Int', value: d[20] * 20, min: 0, max: 5100, step: 20 },
    // CS_DTMFPTM "Pause Duration (ms)" — Byte @21 (CPLayout), raw byte × 500 ms. OEM FieldAttribute: Min 500 /
    // Max 10000 / Step 500 / Default 4000. Proven: Spare-01 byte 8 = 4000 ms = the OEM .ctb's RC_DTMFPTM 4000.
    // (Was ×20, which showed 160 ms for the real 4000 and would have written the wrong byte on edit.)
    { name: 'CS_DTMFPTM', label: 'Pause Duration (ms)', ftype: 'Int', value: d[21] * 500, min: 500, max: 10000, step: 500 },
  ];
}
export function applyPhoneSystem(items: MototrboItem[], edits: Record<string, number | string>): MototrboItem[] {
  return items.map((it) => {
    if (!(it.part === 0x80 && it.type === MOTOTRBO_PHONE_TYPE && it.data.length >= 54)) return it;
    const d = Uint8Array.from(it.data);
    for (const [name, v] of Object.entries(edits)) {
      if (name === 'CS_CNVSYSALIAS') {
        for (let i = 0; i < 32; i++) d[22 + i] = 0;
        const s = String(v); const n = Math.min(s.length, 16);
        for (let i = 0; i < n; i++) { const c = s.charCodeAt(i); d[22 + i * 2] = (c >> 8) & 0xff; d[22 + i * 2 + 1] = c & 0xff; }
      } else if (name === 'DTPSYS_PGID') wrU32(d, 16, Number(v) >>> 0);
      else if (name === 'DVSLELL_DGTDUR') wrU16(d, 0, phoneUnscale(Number(v)));
      else if (name === 'DVSLELL_ITDGTDL') wrU16(d, 2, phoneUnscale(Number(v)));
      else if (name === 'DVSLELL_INITDL') d[20] = (Math.max(0, Math.round(Number(v) / 20))) & 0xff;
      else if (name === 'CS_DTMFPTM') d[21] = (Math.max(1, Math.min(20, Math.round(Number(v) / 500)))) & 0xff;   // 500–10000 ms
      // DTPSYS_PACODECON / DTPSYS_PDACODECON (byte 4 bits 4 / 5) = "code present", packed by the OEM from the code itself
      // (PhoneSystems_ConverterBase.ConSetter, Matrix display radio). Spare-05: codes "0" → byte 4 = 0x32 (both set).
      else if (name === 'DTMFCLELL_ACCCODE') { const b = bchEncodePhone(String(v), 5); for (let i = 0; i < 5; i++) d[10 + i] = b[i];
        if (bchDecodePhone(it.data, 10, 5) !== bchDecodePhone(d, 10, 5)) d[4] = (d[4] & ~0x10) | (bchDecodePhone(d, 10, 5) ? 0x10 : 0); }   // only when the code changes
      else if (name === 'DTMFCLELL_DEACCCODE') { const b = bchEncodePhone(String(v), 5); for (let i = 0; i < 5; i++) d[5 + i] = b[i];
        if (bchDecodePhone(it.data, 5, 5) !== bchDecodePhone(d, 5, 5)) d[4] = (d[4] & ~0x20) | (bchDecodePhone(d, 5, 5) ? 0x20 : 0); }
    }
    return { ...it, data: d };
  });
}

// ── Network (NETSET_CMP_TYPE 0x0072, singleton, 68 bytes) ──
// Radio data-system config: IDs, IP addresses, UDP ports. Field map = NETSET_FIELDS (CPS ground
// truth). IP = 4 big-endian bytes rendered as a dotted quad; ports = big-endian u16. Validated vs
// his real block (Radio IP 192.168.10.1, standard ARS/TMS/Telemetry ports).
export const MOTOTRBO_NETSET_TYPE = 0x0072;
export interface MototrboNetField { name: string; label: string; kind: 'u8' | 'u16' | 'ip' | 'enum'; editable: boolean; min?: number; max?: number; value: number | string; options?: [number, string][]; }
export function networkFromItems(items: MototrboItem[]): MototrboNetField[] {
  const it = items.find((x) => x.part === 0x80 && x.type === MOTOTRBO_NETSET_TYPE);
  if (!it) return [];
  const d = it.data; const out: MototrboNetField[] = [];
  for (const f of NETSET_FIELDS) {
    const need = f.kind === 'ip' ? 4 : f.kind === 'u16' ? 2 : 1;
    if (f.off + need > d.length) continue;
    let value: number | string;
    if (f.kind === 'ip') value = `${d[f.off]}.${d[f.off + 1]}.${d[f.off + 2]}.${d[f.off + 3]}`;
    else if (f.kind === 'u16') value = rdU16(d, f.off);
    else if (f.kind === 'enum') value = rdGenBits(d, f.off, f.bit ?? 7, f.width ?? 8);
    else value = d[f.off];
    out.push({ name: f.name, label: f.label, kind: f.kind, editable: f.editable, min: f.min, max: f.max, value, options: f.options });
  }
  return out;
}
/** Apply edited Network fields (by name) onto the NETSET item; preserves every unmapped byte. */
export function applyNetwork(items: MototrboItem[], edits: Record<string, number | string>): MototrboItem[] {
  const byName = new Map(NETSET_FIELDS.map((f) => [f.name, f] as const));
  return items.map((it) => {
    if (!(it.part === 0x80 && it.type === MOTOTRBO_NETSET_TYPE)) return it;
    const d = Uint8Array.from(it.data);
    for (const [name, v] of Object.entries(edits)) {
      const f = byName.get(name); if (!f) continue;
      if (f.kind === 'ip') {
        // Strict dotted quad only — a typo must never become 0.0.0.0 (Radio IP is the USB link address).
        const m = String(v).trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
        const parts = m ? m.slice(1).map(Number) : [];
        if (parts.length !== 4 || parts.some((n) => n > 255)) throw new Error(`${f.label}: "${v}" is not a valid IP address`);
        if (f.off + 4 <= d.length) for (let i = 0; i < 4; i++) d[f.off + i] = parts[i];
      } else if (f.kind === 'u16') { if (f.off + 2 <= d.length) wrU16(d, f.off, Number(v) & 0xffff); }
      else if (f.kind === 'enum') { if (f.off < d.length) wrGenBits(d, f.off, f.bit ?? 7, f.width ?? 8, Number(v)); }
      else { if (f.off < d.length) d[f.off] = Number(v) & 0xff; }
    }
    return { ...it, data: d };
  });
}

// ── Menu (RAD_MENU_CMP_TYPE 0x005E, singleton, 16 bytes) ──
// Which radio-menu items are enabled + Menu Hang Time. Data-driven over MENU_FIELDS, same generic
// bit/int engine as General Settings. Round-trips byte-identical; edits touch only their own bits.
export const MOTOTRBO_MENU_TYPE = 0x005e;
export function menuFromItems(items: MototrboItem[]): MototrboSetting[] {
  const it = items.find((x) => x.part === 0x80 && x.type === MOTOTRBO_MENU_TYPE);
  if (!it) return [];
  const d = it.data; const out: MototrboSetting[] = [];
  for (const f of MENU_FIELDS) {
    if (f.off >= d.length) continue;
    const value = f.width >= 8 ? d[f.off] : rdGenBits(d, f.off, f.bit, f.width);
    out.push({ name: f.name, label: f.label, ftype: f.ftype, value });
  }
  return out;
}
export function applyMenu(items: MototrboItem[], edits: Record<string, number | string>): MototrboItem[] {
  const byName = new Map(MENU_FIELDS.map((f) => [f.name, f] as const));
  return items.map((it) => {
    if (!(it.part === 0x80 && it.type === MOTOTRBO_MENU_TYPE)) return it;
    const d = Uint8Array.from(it.data);
    for (const [name, v] of Object.entries(edits)) {
      const f = byName.get(name); if (!f || f.off >= d.length) continue;
      if (f.width >= 8) d[f.off] = Number(v) & 0xff;
      else wrGenBits(d, f.off, f.bit, f.width, Number(v));
    }
    // OEM MENU_WRITESUB_MatrixConverter: the hidden Write + Quick Text submenu bits (byte 9 bits 0/1) are packed from Messages
    // (MENU_MSG). Leaving them stale after a Messages change makes the OEM demand a device conversion (HW 2026-12-23).
    // OEM Menu_Internal MENU_SCAN_MatPho / MENU_CALLLOG_ParMat value setters: the top-level Scan entry (byte 3 b1) = Scan On/Off
    // (byte 6 b0) OR Edit List (b1); Call Log (byte 3 b5) = Missed (byte 10 b0) OR Answered (b1) OR Outgoing (b2). Massi does not
    // show the parents, so it keeps them in step when a sub-item changes (stale parents → OEM conversion prompt, HW 2026-12-23).
    if (d.length > 10) {
      if ((it.data[6] & 0x03) !== (d[6] & 0x03)) d[3] = (d[3] & ~0x02) | ((d[6] & 0x03) ? 0x02 : 0);     // a Scan sub-item changed
      if ((it.data[10] & 0x07) !== (d[10] & 0x07)) d[3] = (d[3] & ~0x20) | ((d[10] & 0x07) ? 0x20 : 0);  // a Call Log sub-item changed
    }
    const mf = byName.get('MENU_MSG');
    if (mf && 'MENU_MSG' in edits && d.length > 9) {
      const was = (it.data[mf.off] >> (mf.bit - mf.width + 1)) & 1, on = Number(edits.MENU_MSG) ? 1 : 0;
      if (was !== on) d[9] = (d[9] & ~0x03) | (on ? 0x03 : 0);
    }
    return { ...it, data: d };
  });
}

// ── One Touch Calls (ONE_TCH_CALL_CMP_TYPE 0x0FB1, 6 slots) ──
// OTC_CALLMODETYPE @0 b5.3, OTC_CALLTYPE @0 b2.3, OTC_UCLITEM @2 i32 (contact ref), OTC_TXTMSGITEM
// @6 i32 (quick-text ref), OTC_HMREVTITEM @10 i32 (Home Revert channel ref, CNV_PER_CMP_TYPE) — CPLayout.
// Values (OTC_CALLMODETYPE_Lov): 0 None, 1 Digital, 2 Capacity Plus, 3 Home Revert, 4 MDC; (OTC_CALLTYPE_Lov):
// 1 Group Call, 2 Private Call, 3 Phone Call, 4 Call Alert, 5 Text Message. His defaults = mode 1 / type 1.
export const MOTOTRBO_ONETOUCH_TYPE = 0x0fb1;
export interface MototrboOneTouch { slot: number; callMode: number; callType: number; contactRef: number; textRef: number; channelRef?: number; }
export function oneTouchFromItems(items: MototrboItem[]): MototrboOneTouch[] {
  const out: MototrboOneTouch[] = [];
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_ONETOUCH_TYPE || it.data.length < 10) continue;
    const d = it.data;
    out.push({ slot: it.id + 1, callMode: (d[0] >> 3) & 0x07, callType: d[0] & 0x07, contactRef: rdU32(d, 2), textRef: rdU32(d, 6), channelRef: d.length >= 14 ? rdU32(d, 10) : 0 });
  }
  return out.sort((a, b) => a.slot - b.slot);
}
// One Touch Access write-back: 6 FIXED slots (ids 0..5), overwrite in place (byte-identical when unchanged).
// d[0] packs callMode@bits5:3 + callType@bits2:0 (bits 7:6 preserved); contactRef@2 i32; textRef@6 i32.
export function applyOneTouch(items: MototrboItem[], slots: MototrboOneTouch[]): MototrboItem[] {
  const by = new Map(slots.map((s) => [s.slot - 1, s] as const));
  return items.map((it) => {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_ONETOUCH_TYPE || !by.has(it.id) || it.data.length < 10) return it;
    const s = by.get(it.id)!; const d = Uint8Array.from(it.data);   // COPY — Buffer.slice() is a view (edits leaked into the diff baseline)
    d[0] = (d[0] & 0xc0) | (((s.callMode & 0x07) << 3) | (s.callType & 0x07));
    wrU32(d, 2, s.contactRef >>> 0); wrU32(d, 6, s.textRef >>> 0);
    if (s.channelRef !== undefined && d.length >= 14) wrU32(d, 10, s.channelRef >>> 0);   // OTC_HMREVTITEM
    return { ...it, data: d };
  });
}

// ── Program Key / Number-Key Quick Contact (CP_PGK_CMP_TYPE 0x0F8C, 10 keys 0-9, 8 bytes) ──
// PGK_KYMDTY @0 b1.2 (0 None / 1 Digital / 2 Capacity Plus / 3 Phone); PGK_UCLITEM @4 i32 (contact ref).
export const MOTOTRBO_PGK_TYPE = 0x0f8c;
export const PROGRAM_KEY_MODE: Record<number, string> = { 0: 'None', 1: 'Digital', 2: 'Capacity Plus', 3: 'Phone' };
export interface MototrboProgramKey { key: number; mode: number; contactRef: number; }
export function programKeysFromItems(items: MototrboItem[]): MototrboProgramKey[] {
  const out: MototrboProgramKey[] = [];
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_PGK_TYPE || it.data.length < 8) continue;
    out.push({ key: it.id, mode: it.data[0] & 0x03, contactRef: rdU32(it.data, 4) });
  }
  return out.sort((a, b) => a.key - b.key);
}
// Number Key Quick Contact write-back: 10 FIXED keys (ids 0..9), overwrite in place (byte-identical when
// unchanged). d[0] bits1:0 = mode (0 None/1 Digital/2 Capacity Plus/3 Phone), other bits preserved; contactRef@4 i32.
export function applyProgramKeys(items: MototrboItem[], keys: MototrboProgramKey[]): MototrboItem[] {
  const by = new Map(keys.map((k) => [k.key, k] as const));
  return items.map((it) => {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_PGK_TYPE || !by.has(it.id) || it.data.length < 8) return it;
    const k = by.get(it.id)!; const d = Uint8Array.from(it.data);   // COPY — Buffer.slice() is a view
    d[0] = (d[0] & ~0x03) | (k.mode & 0x03);
    wrU32(d, 4, k.contactRef >>> 0);
    return { ...it, data: d };
  });
}

// ── Quick Text messages (QCK_TXT_MSG list @ 0x0FBB) ──
// QTMSG_QCKTXTMSG @6 String(280) UTF-16 BE (after the 12-byte list header prefix). His one slot is empty.
// Scan-list timings: OEM value = raw × step, shown no lower than Min (same rule as the settings fields).
function scanHoldMs(raw: number): number { return Math.max(50, raw * 25); }
function scanPrioMs(raw: number): number { return Math.max(750, raw * 250); }
export const MOTOTRBO_QUICKTEXT_TYPE = 0x0fbb;
// QTMSG_QCKTXTMSG UTF-16 BE starts RIGHT AFTER the 12-byte list-header prefix. OEM-oracle audit 2026-12-22: Spare-05's
// item bytes 12.. = "I am Hungry" (OEM .ctb), Massi read @18 and showed "m Hungry" (and wrote 6 bytes late).
const QUICKTEXT_STR_BASE = LIST_HDR_PREFIX;
export function quickTextFromItems(items: MototrboItem[]): string[] {
  const out: string[] = [];
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_QUICKTEXT_TYPE || it.data.length < LIST_HDR_PREFIX + 8) continue;
    const d = it.data; const base = QUICKTEXT_STR_BASE; let s = '';
    for (let i = 0; i + 1 < 280 && base + i + 1 < d.length; i += 2) { const c = (d[base + i] << 8) | d[base + i + 1]; if (!c) break; s += String.fromCharCode(c); }
    out.push(s);
  }
  return out;
}
// Write-back: each Quick Text message is its OWN independent 0x0FBB item (string @12 UTF-16 BE); they are
// NOT a chained list, so the parser just iterates them — we can overwrite / add / drop by id with no pointer
// fixups. Existing items keep their exact bytes (only the string region is rewritten); new messages clone an
// existing item as the record template (header + length) and take a fresh id. The item-diff write path
// (radio:mototrboWrite) turns this into create/overwrite/delete, and applyTrboDynamicSize fixes the size field.
export function applyQuickText(items: MototrboItem[], messages: string[]): MototrboItem[] {
  const QT = MOTOTRBO_QUICKTEXT_TYPE;
  const existing = items.filter((it) => it.part === 0x80 && it.type === QT && it.data.length >= LIST_HDR_PREFIX + 8).sort((a, b) => a.id - b.id);
  const out = items.filter((it) => !(it.part === 0x80 && it.type === QT));
  const msgs = messages.map((m) => m ?? '').filter((m) => m.length > 0); // blank rows are dropped (OEM shows a trailing blank, it is not stored)
  if (!msgs.length) return out;                 // all cleared
  const template = existing[0]?.data;
  if (!template) { for (const it of existing) out.push(it); return out; } // no record template → can't build new; keep originals untouched
  let nextId = Math.max(-1, ...existing.map((e) => e.id)) + 1;
  msgs.forEach((msg, i) => {
    const base = existing[i] ? existing[i].data : template;
    const data = Uint8Array.from(base);   // COPY — live items are Buffers and Buffer.slice() is a VIEW: the edit leaked into
    // lastTrboItems, so the write diff saw no change and quick-text edits were never written (found 2026-12-22, OEM-oracle write test)
    const id = existing[i] ? existing[i].id : nextId++;
    wrU16Z(data, QUICKTEXT_STR_BASE, data.length - QUICKTEXT_STR_BASE, msg);
    out.push({ part: 0x80, type: QT, id, data });
  });
  return out;
}

// ── Telemetry / VIO (TEL_CMP, type 0x1000) — 6 FIXED composite entries (3 buttons + 3 VIO), 48 bytes each.
//   TEL_DESC String @0 sz32 (Description); TEL_DUCLITEM Int32 @32 (digital-contact ref 0x0FBE "Call");
//   TEL_QTXTMSGITEM Int32 @36 (quick-text ref 0x0FBB "Text Message"); TEL_TGTVIO Byte @40 (VIO target bitmask
//   VIO1..5 = 1/2/4/8/16); TEL_MODETYPE @41 b2 w3 (Mode); TEL_IOCONFIG Byte @42 (Action enum); TEL_PULWIDTH
//   Byte @43 (Pulse Time, raw×200 → ms, 200..50000); TEL_OTTRPIT Int32 @44 (channel ref 0x0FFB "Channel").
//   "Feature" (TEL_HEADER) is a fixed label by row index, not stored. Offsets from the CPLayout TEL_CMP block,
//   enums from the decompiled TEL_*_Lov consts, ranges from the PCR.TelemetryListItems FieldAttribute.
export const MOTOTRBO_TELEMETRY_TYPE = 0x1000;
export const TELEMETRY_FEATURES = ['Telemetry Button 1', 'Telemetry Button 2', 'Telemetry Button 3', 'Telemetry VIO 1', 'Telemetry VIO 2', 'Telemetry VIO 3'];
export interface MototrboTelemetry { itemId: number; feature: string; desc: string; ioConfig: number; mode: number; pulseMs: number; targetVio: number; channelRef: number; callRef: number; textRef: number; }
export function telemetryFromItems(items: MototrboItem[]): MototrboTelemetry[] {
  const out: MototrboTelemetry[] = [];
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_TELEMETRY_TYPE || it.data.length < 48) continue;
    const d = it.data;
    out.push({ itemId: it.id, feature: TELEMETRY_FEATURES[it.id] ?? `Telemetry ${it.id + 1}`,
      desc: rdU16Z(d, 0, 32), callRef: rdU32(d, 32), textRef: rdU32(d, 36),
      targetVio: d[40], mode: (d[41] >> 2) & 0x07, ioConfig: d[42], pulseMs: d[43] * 200, channelRef: rdU32(d, 44) });
  }
  out.sort((a, b) => a.itemId - b.itemId);
  return out;
}
export function applyTelemetry(items: MototrboItem[], edits: Array<{ itemId: number; desc?: string; ioConfig?: number; mode?: number; pulseMs?: number; targetVio?: number; channelRef?: number; callRef?: number; textRef?: number }>): MototrboItem[] {
  const byId = new Map(edits.map((e) => [e.itemId, e]));
  return items.map((it) => {
    if (!(it.part === 0x80 && it.type === MOTOTRBO_TELEMETRY_TYPE && byId.has(it.id) && it.data.length >= 48)) return it;
    const e = byId.get(it.id)!; const d = Uint8Array.from(it.data);
    if (e.desc !== undefined) wrU16Z(d, 0, 32, e.desc);
    if (e.callRef !== undefined) wrU32(d, 32, e.callRef >>> 0);
    if (e.textRef !== undefined) wrU32(d, 36, e.textRef >>> 0);
    if (e.targetVio !== undefined) d[40] = e.targetVio & 0xff;
    if (e.mode !== undefined) d[41] = (d[41] & ~0x1c) | ((e.mode & 0x07) << 2);
    if (e.ioConfig !== undefined) d[42] = e.ioConfig & 0xff;
    if (e.pulseMs !== undefined) d[43] = Math.max(0, Math.min(255, Math.round(e.pulseMs / 200)));
    if (e.channelRef !== undefined) wrU32(d, 44, e.channelRef >>> 0);
    return { ...it, data: d };
  });
}

export function zonesFromItems(items: MototrboItem[]): MototrboZone[] {
  const raw: Array<{ itemId: number; name: string; zoneType: number; zoneIndex: number; letType: number; startOffset: number; kind: number }> = [];
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_ZONE_HDR_TYPE) continue;
    if (it.data.length < LIST_HDR_PREFIX + 36) continue;
    const d = it.data; const base = LIST_HDR_PREFIX;
    let name = '';
    for (let i = 0; i < 32; i += 2) { const c = (d[base + i] << 8) | d[base + i + 1]; if (!c) break; name += String.fromCharCode(c); }
    raw.push({
      itemId: it.id, name, zoneType: d[base + 32], zoneIndex: rdU16(d, base + 34),
      letType: rdU16(d, 8), startOffset: rdU16(d, 10), kind: rdU16(d, ZONE_KIND_OFF),
    });
  }
  // Zone membership is the per-zone assignment chain (ZN_PER_ASGN lets), traced from the zone
  // header's head let id ([10:12]). This is the GENERAL truth (a zone can hold any channels, in any
  // order) — not a contiguous pool slice. Map each chain's record ids to 1-based display numbers via
  // the pool order. (The old start-offset slice model only worked when zones were pool-ordered slices,
  // and broke after a structural edit changed a zone's head let.)
  const chains = readAssignChains(items);
  const order = channelsFromItems(items);
  const recToNum = new Map<number, number>();
  order.forEach((c, i) => recToNum.set(c.itemId, i + 1));
  const out: MototrboZone[] = raw.map((z) => {
    const isPool = z.kind !== ZONE_KIND_USER;   // [4:6]=0x0010 user / 0x00a0 pool (reliable; not letType)
    const channelNumbers: number[] = [];
    // The Channel Pool is a list like any zone: only the channels on ITS assignment chain (the OEM's Channel Pool shows exactly
    // those — channels in no zone). Spare-05 (every channel zoned) has an EMPTY pool in the OEM CPS; Massi used to list all
    // channels there (OEM-oracle audit 2026-12-22). A channel Massi adds is threaded onto this chain (rebuildChannelList).
    if (z.letType === MOTOTRBO_CHANNEL_PTR_TYPE) {
      // Non-empty user zone: trace its chain from the head let id. (An empty zone has FTLLISH None ⇒
      // letType 0 ⇒ no chain; head id 0 there must NOT be read as a pointer to the valid let id 0.)
      const chain = chains.get(z.startOffset) ?? [];  // startOffset field = head let id
      for (const e of chain) { const n = recToNum.get(e.recId); if (n) channelNumbers.push(n); }
    }
    return { itemId: z.itemId, name: z.name, zoneType: z.zoneType, zoneIndex: z.zoneIndex, isPool, startOffset: z.startOffset, channelNumbers };
  });
  return out.sort((a, b) => a.zoneIndex - b.zoneIndex);
}

// ── Device Information: Last Programmed (RAD_APP_INFO_CMP_TYPE, ISH type 71 = 0x47, part 0x80) ──
// CPLayout: RI_LPGYEAR/MONTH/DAY/HOUR/MINUTES = BCD @0..4, RI_LPGSOURCE byte @5 (RI_LPGSOURCE_Lov: 0 FACTORY,
// 1 DEPOTTOOL, 2 CPS, 3 FIELDTOOL). OEM shows it as "MM/DD/YYYY h:mm AM". (Audit 2026-12-19: Massi showed the
// factory RS_ORGPROG* date instead.)
export const MOTOTRBO_RAD_APP_INFO_TYPE = 0x47;
const LPG_SOURCES = ['FACTORY', 'DEPOTTOOL', 'CPS', 'FIELDTOOL'];
export function formatTrboDate(yy: number, mo: number, dd: number, hh: number, mi: number): string {
  if (!mo || !dd) return '';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${mo}/${dd}/${2000 + yy} ${h12}:${String(mi).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
}
export function lastProgrammedFromItems(items: MototrboItem[]): { lastProgrammed: string; programSource: string } | null {
  const it = items.find((x) => x.part === 0x80 && x.type === MOTOTRBO_RAD_APP_INFO_TYPE && x.data.length >= 6);
  if (!it) return null;
  const b = (i: number) => ((it.data[i] >> 4) & 0xf) * 10 + (it.data[i] & 0xf);
  return { lastProgrammed: formatTrboDate(b(0), b(1), b(2), b(3), b(4)), programSource: LPG_SOURCES[it.data[5]] ?? '' };
}
/** Serial number from the Security partition item RADIO_SECURITY_INFO (ISH type 4112): RS_SERIALNUM ASCII @0, 10 chars. */
export function serialFromItems(items: MototrboItem[]): string {
  const it = items.find((x) => x.type === 4112 && x.data.length >= 10);
  if (!it) return '';
  let s = ''; for (let i = 0; i < 10; i++) { const c = it.data[i]; if (!c) break; s += String.fromCharCode(c); }
  return s.replace(/[^\x20-\x7e]/g, '').trim();
}

// ── Basic Privacy Key (PRIVACY_SERVICE_CMP_TYPE, ISH type 115 = 0x73, singleton, 36 B) ──
// CPLayout: PRISVC_PKEYID u16 @0, PRISVC_PKEY u16 @2, PRISVC_PKEYALIAS UTF-16 @4. The CPS shows an INDEX 1..255
// (PRISVC_PKEYIND) and stores table[index] in PRISVC_PKEY (OEM PRISVC_PKEYIND_Converter). The radio returns 0xFFFF on
// read (OEM: "shown as blank"). The table is key material → passed in from the out-of-repo key file.
export const MOTOTRBO_PRISVC_TYPE = 0x73;
export function applyBasicPrivacyIndex(items: MototrboItem[], index: number, table: number[]): MototrboItem[] {
  if (!Number.isInteger(index) || index < 1 || index > 255 || table.length !== 256) throw new Error('Basic Privacy Key must be 1-255');
  const v = table[index];
  return items.map((it) => {
    if (it.part !== 0x80 || it.type !== MOTOTRBO_PRISVC_TYPE || it.data.length < 4) return it;
    const d = Uint8Array.prototype.slice.call(it.data); d[2] = (v >> 8) & 0xff; d[3] = v & 0xff;
    return { ...it, data: d };
  });
}

// ── Signaling systems: list / add / delete (MDC 4044 max 4, Quik-Call II 3998 max 32, Digital Emergency 4022 max 4) ──
// CPLayout composite blocks (StartID 0, MinBlockNum 1). Add = clone an existing instance (so every reserved byte is a
// valid OEM-written value), lowest free id, new System Name. Delete = remove the item AND zero every reference to it
// (CPLayout ItemReference fields): MDC ← channel CP_TXSIGSYSIT/CP_RXSIGSYSIT + analog contact AU_MDCSYS (@let+42);
// Quik-Call II ← QCII contact QU_QCIISYS (@let+42); Digital Emergency ← channel CP_EMSYSIT. Never deletes the last one.
export type TrboSysKind = 'mdc' | 'qcii' | 'digemer';
const SYS_SPEC: Record<TrboSysKind, { type: number; aliasOff: number; max: number }> = {
  mdc: { type: MOTOTRBO_MDC_SYS_TYPE, aliasOff: 20, max: 4 },
  qcii: { type: MOTOTRBO_QCII_SYS_TYPE, aliasOff: 14, max: 32 },
  digemer: { type: MOTOTRBO_DIGEMER_TYPE, aliasOff: 8, max: 4 },
};
export function digEmerSystemsFromItems(items: MototrboItem[]): Array<{ itemId: number; name: string }> {
  return items.filter((it) => it.part === 0x80 && it.type === MOTOTRBO_DIGEMER_TYPE && it.data.length >= 40)
    .map((it) => ({ itemId: it.id, name: rdU16Z(it.data, 8, 32) })).sort((a, b) => a.itemId - b.itemId);
}
export function addSystem(items: MototrboItem[], kind: TrboSysKind, name: string): { items: MototrboItem[]; itemId: number } {
  const sp = SYS_SPEC[kind];
  const ex = items.filter((it) => it.part === 0x80 && it.type === sp.type).sort((a, b) => a.id - b.id);
  if (!ex.length) throw new Error(`no ${kind} system to copy from`);
  if (ex.length >= sp.max) throw new Error(`the radio allows at most ${sp.max} ${kind === 'mdc' ? 'MDC' : kind === 'qcii' ? 'Quik-Call II' : 'Digital Emergency'} systems`);
  const used = new Set(ex.map((it) => it.id)); let id = 0; while (used.has(id)) id++;
  const d = Uint8Array.prototype.slice.call(ex[0].data);
  wrU16Z(d, sp.aliasOff, 32, String(name).slice(0, 16));
  return { items: [...items, { part: 0x80, type: sp.type, id, data: d }], itemId: id };
}
export function deleteSystem(items: MototrboItem[], kind: TrboSysKind, itemId: number): MototrboItem[] {
  const sp = SYS_SPEC[kind];
  const count = items.filter((it) => it.part === 0x80 && it.type === sp.type).length;
  if (count <= 1) throw new Error('the radio needs at least one system of each kind — the last one cannot be deleted');
  const ref = ((sp.type << 16) | (itemId & 0xffff)) >>> 0;
  const clr = (it: MototrboItem, offs: number[]): MototrboItem => {
    let d: Uint8Array | null = null;
    for (const o of offs) if (o + 4 <= it.data.length && rdU32(it.data, o) === ref) { d ??= Uint8Array.prototype.slice.call(it.data); wrU32(d!, o, 0); }
    return d ? { ...it, data: d } : it;
  };
  return items.filter((it) => !(it.part === 0x80 && it.type === sp.type && it.id === itemId)).map((it) => {
    if (it.part !== 0x80) return it;
    if (it.type === MOTOTRBO_CHANNEL_TYPE) return clr(it, kind === 'mdc' ? [F.txSigSysRef.off, F.rxSigSysRef.off] : kind === 'digemer' ? [F.emSysRef.off] : []);
    if (kind === 'mdc' && it.type === MOTOTRBO_ANALOG_CONTACT_TYPE) return clr(it, [LIST_LET_PREFIX + 42]);
    if (kind === 'qcii' && it.type === MOTOTRBO_QCII_CONTACT_TYPE) return clr(it, [LIST_LET_PREFIX + 42]);
    return it;
  });
}
