// MOTOTRBO `.ctb` codeplug FILE importer (read-only).
//
// The MOTOTRBO CPS saves/opens codeplugs as `.ctb` files: an outer XML wrapper whose <RADIO> body is
// an AES-256-CBC + gzip blob that, once decoded, is the full `LTD_CODEPLUG` XML (the same object model
// the radio read returns as a flat ISH item container — a different *serialization* of the same data).
// This parser decodes a `.ctb` and maps it into the SAME payload shape `radio:mototrboRead` returns, so
// the existing editor/apply path populates every screen unchanged — the Motorola analogue of `rdt.ts`
// (Anytone `.rdt` import). Lets macOS open Motorola codeplugs with no Windows CPS.
//
// WRITE-from-file is intentionally gated off (same posture as `.rdt`): importing is non-destructive;
// writing a file back to a radio would need the signed-XML round-trip + the HW-unproven structural
// write. Field VALUES in the XML are named enum tokens (HIGHPWR, SLOT1, …); the token→code maps below
// are grounded on the renderer's `CP_*_Lov`-validated option lists plus every value observed in the
// decoded sample/real codeplugs. An unmapped token falls back to a sensible default and is recorded in
// `importGaps` — never silently guessed (CLAUDE.md: "never guess enum values").
//
// The AES key/IV are Motorola's and are NOT in this repo (public). They are loaded at runtime from the
// out-of-repo key store (`~/.massi/mototrbo.json`, keys `ctbKey`/`ctbIv`, base64); absent → import
// reports "not configured", like the radio link.
import * as crypto from 'crypto';
import * as zlib from 'zlib';
import { formatTrboDate, MOTOTRBO_DIGITAL_CONTACT_TYPE, MOTOTRBO_CHANNEL_TYPE, MOTOTRBO_RXGROUP_HDR_TYPE, MOTOTRBO_SCAN_HDR_TYPE, MOTOTRBO_ENHPRI_TYPE,
  MOTOTRBO_ROAM_HDR_TYPE, MOTOTRBO_VOICE_HDR_TYPE, MOTOTRBO_DATA_HDR_TYPE, MOTOTRBO_SITES_HDR_TYPE, MOTOTRBO_CAPPLUS_CONTACT_TYPE } from './mototrbo.js';
import { GENSET_FIELDS, ACCY_FIELDS, SCAN_FIELDS, DIGSIG_FIELDS, DIGEMER_FIELDS, CAPPLUS_ESS_FIELDS, QCII_SYS_FIELDS, MDC_SYS_FIELDS, MENU_FIELDS, NETSET_FIELDS, CBP_FIELDS, CFS_FEATURE_ORDER, buildDeviceFeatures } from './mototrbo_tables.js';

export interface CtbImportResult {
  ok: boolean; error?: string;
  model?: string; channelCount?: number; password?: string | null;
  radioName?: string; radioId?: number; language?: string;
  deviceInfo?: {
    model?: string; modelType?: string; radioType?: string; displayType?: string;
    fwVersion?: string; fwId?: string; serial?: string; flashcode?: string;
    maxZoneChannels?: number; maxConvChannels?: number; features?: Record<string, boolean>;
    tanapa?: string; modelNumber?: string; freqRange?: string; codeplugVersion?: string;
    lastProgrammed?: string; programSource?: string; bootloaderVersion?: string;
  };
  channels?: Array<Record<string, any>>; contacts?: Array<Record<string, any>>; zones?: Array<Record<string, any>>;
  scanLists?: Array<Record<string, any>>; rxGroups?: Array<Record<string, any>>; capRxGroups?: Array<Record<string, any>>;
  oneTouch?: Array<Record<string, any>>; quickText?: string[]; programKeys?: Array<Record<string, any>>;
  mdcSystems?: Array<Record<string, any>>;
  qciiSystems?: Array<Record<string, any>>;
  telemetry?: Array<Record<string, any>>;
  privacyKeys?: Array<Record<string, any>>;
  rasKeys?: Array<Record<string, any>>;
  settings?: Array<Record<string, any>>; accessories?: Array<Record<string, any>>; scan?: Array<Record<string, any>>;
  digSig?: Array<Record<string, any>>; digEmer?: Array<Record<string, any>>; capPlusSystem?: Array<Record<string, any>>; qciiSystem?: Array<Record<string, any>>; mdcSystem?: Array<Record<string, any>>; menu?: Array<Record<string, any>>;
  // Per-system lists (XPR6550 allows multiple MDC / Quik-Call II systems). Each entry = { itemId, name, settings }.
  // qciiSystem/mdcSystem above stay as the first system's settings for backward compatibility.
  mdcSystemList?: Array<{ itemId: number; name: string; settings: Array<Record<string, any>> }>;
  qciiSystemList?: Array<{ itemId: number; name: string; settings: Array<Record<string, any>> }>;
  network?: Array<Record<string, any>>;
  controlButtons?: Array<Record<string, any>>; phone?: Array<Record<string, any>>;
  // Capacity Plus Voice/Data channel lists, the Sites table, and the Roam view of the scan lists.
  capVoice?: Array<Record<string, any>>; capData?: Array<Record<string, any>>;
  capSites?: Array<Record<string, any>>; roam?: Array<Record<string, any>>;
  importGaps?: string[];
}

// Settings-enum token→code maps, mined from the OEM `PCR.RadioFeatures.Consts.dll` `*_Lov` classes
// (KeyValuePair<string,int?>). Derived values only (no vendor source), repo-safe — the same posture as
// the channel enums. An `.ctb` enum value is a token (e.g. "MICFOLLOWSPTT"); these resolve it to the
// numeric code the editor's dropdown uses.
const SETTINGS_ENUM_TOKENS: Record<string, Record<string, number>> = {
  AC_GPIO1: { INPUT: 0, OUTPUT: 1 }, AC_GPIO3: { INPUT: 0, OUTPUT: 1 }, AC_GPIO4: { INPUT: 0, OUTPUT: 1 },
  RC_ACTMICSRC: { ACCSSRYMIC: 0, INTRNLMIC: 2, REARACCSSRYMIC: 0, FRONTACCSSRYMIC: 1 },
  // Talk Permit Tone — on the radio ISH this is a 2-bit composite (RC_TPTEN digital + RC_ANLGTPTEN analog);
  // in the .ctb FILE it is one RC_GUITPT enum. RC_GUITPT_Lov: None/Digital/Analog/Analog-and-Digital.
  RC_GUITPT: { NONE: 0, DIGITALCHOICE: 1, ANALOGCHOICE: 2, ANALOGANDDIGITAL: 3 },
  RC_CODEPLUGPASSWORDPOLICY: { NONE: 0, BASIC_PASSWORD_POLICY: 1, ENHANCED_PASSWORD_POLICY: 2 },
  RC_MICSELRULE: { DEFAULT: 0, MICFOLLOWSPTT: 1, EXTERNALPTTONLY: 2 },
  // STR_DISABLED is the vendor's universal "disabled" token; RC_OORIND's code-0 slot is NOINDICATIONDISABLE,
  // labeled "Disabled" in the shipped renderer dropdown — so STR_DISABLED → 0 lands exactly, not guessed.
  RC_OORIND: { ALERTONLY: 1, DISPLAYONLY: 2, NOINDICATIONDISABLE: 0, STR_DISABLED: 0, ALERTDISPLAY: 3 },
  RC_VOXSENT: { VOXLEVEL1: 1, VOXLEVEL2: 2, VOXLEVEL3: 3, VOXLEVEL4: 4, VOXLEVEL5: 5, VOXLEVEL6: 6 },
  NETSET_MAXTXPDUSZ: { STR300: 0, STR500: 1, STR750: 2, STR1500: 3 },
  // Monitor Type — 1-bit field; codes are the renderer's option-list positions (OEM _Lov leaves them null).
  CR_MONTYPE: { OPENSQUELCH: 0, SILENT: 1 },
  RC_PRVCYSVCTP: { NONE: 0, BASICPRVCY: 1, ENHPRVCY: 2 },
  // Sel Call Tone (RC_QCIIBASICSELCALL_Lov): ALWAYS=0 / PRE=1 (byte-validated vs his real RAD_CFG bit5=0="Always").
  RC_QCIIBASICSELCALL: { ALWAYS: 0, PRE: 1 },
  // 3rd-party cable mode: base codes + the OEM FRONT/REAR dual-connector aliases (REARIP/REARNONIP mobile-only).
  ACCY_3RDPPCBLMD: { MOTOSTR: 0, DEFAULT: 0, IP: 1, NONIP: 2, TELEMETRY: 3, GENERIC: 4, MBPTT: 5, FRONTIP: 1, FRONTNONIP: 2, REARIP: 16, REARNONIP: 32 },
  // GPIO Physical Pins (block 0x6c). FS token→code from the Matrix AC_GPIOnFS_Lov; AL from AC_GPIOnAL_Lov.
  AC_GPIO1FS: { UNASSIGNED: 0, EXTMICPTT: 1, EXTPTT: 1, MBPTT: 38, TLMTRYVIO1: 41, TLMTRYVIO2: 42, TLMTRYVIO3: 43, GENERICINPUT1: 46, GENERICINPUT2: 47, GENERICINPUT3: 48, GENERICOUTPUT1: 52, GENERICOUTPUT2: 53, GENERICOUTPUT3: 54 },
  AC_GPIO3FS: { UNASSIGNED: 0, TLMTRYVIO1: 41, TLMTRYVIO2: 42, TLMTRYVIO3: 43, GENERICINPUT1: 46, GENERICINPUT2: 47, GENERICINPUT3: 48, GENERICOUTPUT1: 52, GENERICOUTPUT2: 53, GENERICOUTPUT3: 54 },
  AC_GPIO4FS: { UNASSIGNED: 0, EXTMICPTT: 1, EXTPTT: 1, MBPTT: 38, TLMTRYVIO1: 41, TLMTRYVIO2: 42, TLMTRYVIO3: 43, GENERICINPUT1: 46, GENERICINPUT2: 47, GENERICINPUT3: 48, GENERICOUTPUT1: 52, GENERICOUTPUT2: 53, GENERICOUTPUT3: 54 },
  AC_GPIO1AL: { LOW: 0, HIGH: 1 }, AC_GPIO3AL: { LOW: 0, HIGH: 1 }, AC_GPIO4AL: { LOW: 0, HIGH: 1 },
  DESS_EMGCYALRMTYPE: { STR_DISABLED: 0, REGULAR: 1, SILENT: 2, SILENTWTHVCE: 3 },
  DESS_EMALRTSEL: { EMERALRONLY: 0, EMERCALRANDCALL: 1, EMERCALRWITHVOICE: 2 },
  CAPPLUSESS_EMGCYALRMTYPE: { STR_DISABLED: 0, REGULAR: 1, SILENT: 2, SILENTWTHVCE: 3 },
  CAPPLUSESS_EMALRTSEL: { EMERALRONLY: 0, EMERCALRANDCALL: 1, EMERCALRWITHVOICE: 2 },
  QCIISYS_CALLTYPE: { NONE: 0, CALLALRT: 1, CALLALRT_WVOICE: 2, SELECTIVE_CALL: 3 },
  QCIISYS_PTTSTTYPE: { NONE: 0, SHORT: 1, LONG: 2 },
  // QCII Call Format (QCIISYS_FORMATTYPE_Lov) — the 10 two-tone call-sequence formats, codes 0-9.
  QCIISYS_FORMATTYPE: { CALLFMT_AB: 0, CALLFMT_AB_AC: 1, CALLFMT_AB_CB: 2, CALLFMT_AB_LONG_B: 3, CALLFMT_AB_LONG_C: 4, CALLFMT_AB_AC_LONG_C: 5, CALLFMT_AB_LONG_B_LONG_C: 6, CALLFMT_AB_AC_LONG_B_LONG_C: 7, CALLFMT_AB_AD_CD: 8, CALLFMT_AB_CD: 9 },
  // QCII Auto Reset Timer Type (QCIISYS_ARTIMERTYPE_Lov).
  QCIISYS_ARTIMERTYPE: { NONE: 0, MANUAL: 1, AUTO_RESET_CARR_OVRD: 2, AUTO_RESET_WO_CARR_OVRD: 3 },
  MDCSYS_PTTIDTYPE: { NONE: 0, PREONLY: 1, POSTONLY: 2, PREANDPOST: 3 },
  MDCSYS_PTTSTTYPE: { NONE: 0, SHORT: 1, LONG: 2 },
  MDCSYS_DOSCRTTYPE: { STR_1200HZOR1800HZ: 0, STR_1200HZAND1800HZ: 1 },
  MDCSYS_EMGCYATYPE: { STR_DISABLED: 0, REGULAR: 1, SILENT: 2, SILENTWTHVCE: 3 },
  MDCSYS_EMGCYTYPE: { EMERALRONLY: 0, EMERCALRANDCALL: 1, EMERCALRWITHVOICE: 2 },
};

// Control-button feature token→code, the unified set mined from every `CBP_*BTN{SHORT,LONG}_Lov`
// class in `PCR.RadioFeatures.Consts.dll` (KeyValuePair<string,int?>). The codes are globally
// consistent across all 20 button dropdowns (no conflicts), so one map serves every button; the
// renderer's per-button BUTTON_ENUMS[lov] then supplies the label for the resolved code. A `.ctb`
// button value is a token (e.g. "PERMMNTR"); an unmapped token is flagged, never guessed.
const CBP_ENUM_TOKENS: Record<string, number> = {
  TGLBCKLGHTONOFF: 128, TGLMNTRONOFF: 129, TGLRPTRTLKARD: 130, TGLSCANONOFF: 131, TGLHILOWPWR: 132, NUISANCEDEL: 133,
  KYPDLOCK: 134, UNASSIGNED: 135, EMERGENCYON: 136, EMERGENCYOFF: 137, TGLTGHTNORMSQLCH: 138, REMOTE_VOICE_DEKEY: 140,
  TGPRVSERVONOFF: 141, MESSAGE: 143, QUCKTEXT: 143, REMTEMNTR: 144, RADIOCHCK: 145, RADIOENABLE: 146,
  RADIODISABLED: 147, UCL: 148, ZONESCROLL: 149, MANUALDIALPRVTE: 151, TOGGLEVOX: 152, PHONEMANUALDIAL: 153,
  ZONETOGGLE: 155, RADIOALIAS: 157, ONETCHCALL1: 160, ONETCHCALL2: 161, ONETCHCALL3: 162, ONETCHCALL4: 163,
  ONETCHCALL5: 164, ONETCHCALL6: 165, TGOPTBOARD1: 167, TGOPTBOARD2: 168, TGOPTBOARD3: 169, TGOPTBOARD4: 170,
  TGOPTBOARD5: 171, TGOPTBOARD6: 172, SITELOCKONOFF: 173, ROAMONOFF: 174, TGLRADIOACCSPK: 175, PERMMNTR: 176,
  BLUTTHDISCTOG: 177, BLUTTHCNN: 178, BLUTTHDCNN: 179, BLUTTHHEADAUDSWCH: 180, CHNANNCMNT: 181, TOGDAYNIGHTDISP: 182,
  TOGCALLFWDSTT: 184, TOGMIKEAGCONOFF: 185, TOGVOXANNONOFF: 186, VIOBTN1: 189, VIOBTN2: 190, VIOBTN3: 191,
  BATTINDICATOR: 192, TGALTTONEONOFF: 193, STATUSLST: 194, CALLLOGACC: 195, CALLALERT: 196, IATOG: 197,
  PHONE: 197, PHONECALL: 198, PHONEEXIT: 199, TXINHIBIT: 201, BRIGHTNESS: 202, GPSONOFF: 203,
  BTN_PRESS_FUNC_ACTION_LIST: 204, BTN_PRESS_FUNC_JOB_TICKETS: 205, TGLHOWLINGSUPRESSOR: 206, DISPSITEALIAS: 207, RINGTONESTYLE: 208, NOTIFICATIONS: 209,
  MANDOWN: 210, TGLSCRAMLING: 211, TOGSCMBLCODE: 212, TGLDYNAMICDISTORTIONCONTROL: 213, FLEXIBLERXLIST: 214, CP_BATTERY_SELECTION: 215,
  REPLAYTTSMSG: 216, CANCEL: 217, BTN_PRESS_FUNC_TOGNA_ACTION_LIST: 218, TOGEXTERNALAUDIO: 219, TOGTRILLENHANCE: 220, CONFIRM: 221,
  HOMECHANNELREMINDERSILENCED: 222, HOMECHANNELRESET: 223, TOGGLEWIFIONOFF: 224, WIFISTATUSANNOUNCEMENT: 225, TOGGLEVIBRATESTRENGTH: 226, INDOORLOCATIONONOFF: 227,
  TOGGLETRANSMITINHIBITONOFF: 228, REKEY: 229, TOGGLEMUTEONOFF: 230, TOGGLERESPONSEINHIBITONOFF: 232, WAVECHANNELLIST: 233, TOGGLECALLPRIORITYLEVEL: 237,
};

// cp1252 high-range (0x80-0x9F) codepoint → byte, to reverse the CPS's text encoding of the ciphertext.
const CP1252: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
  0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91,
  0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98,
  0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};

/**
 * Decode a `.ctb` file to its inner `LTD_CODEPLUG` XML string.
 * key = 32 bytes (AES-256), iv = 16 bytes. Throws if the file is not a recognizable `.ctb`.
 */
export function decodeCtb(data: Buffer, key: Buffer, iv: Buffer): string {
  const radioTag = data.indexOf('<RADIO');
  if (radioTag < 0) throw new Error('not a .ctb file (no <RADIO> element)');
  const bodyStart = data.indexOf('>', radioTag) + 1;
  const bodyEnd = data.indexOf('</RADIO>', bodyStart);
  if (bodyStart <= 0 || bodyEnd < 0) throw new Error('malformed .ctb (<RADIO> body not closed)');
  let txt = data.slice(bodyStart, bodyEnd).toString('utf8');
  txt = txt.replace(/&(amp|lt|gt|quot|apos|#x[0-9A-Fa-f]+|#\d+);/g, (g) => {
    const named: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
    if (named[g]) return named[g];
    const b = g.slice(1, -1);
    return b[0] === '#' ? String.fromCharCode(b[1] === 'x' || b[1] === 'X' ? parseInt(b.slice(2), 16) : parseInt(b.slice(1), 10)) : g;
  });
  const bytes = Buffer.alloc(txt.length);
  let n = 0;
  for (const ch of txt) { const v = ch.codePointAt(0)!; bytes[n++] = v <= 0xff ? v : (CP1252[v] ?? 0x3f); }
  const buf = bytes.slice(0, n);
  const dec = crypto.createDecipheriv('aes-256-cbc', key, iv);
  dec.setAutoPadding(false);
  const plain = Buffer.concat([dec.update(buf), dec.final()]);
  // gunzip; the no-padding decrypt leaves trailing bytes that Node reads as a bogus 2nd member, so on
  // failure fall back to raw-inflate after the gzip header (tolerant of the trailing padding).
  try {
    return zlib.gunzipSync(plain).toString('utf8');
  } catch {
    if (plain[0] !== 0x1f || plain[1] !== 0x8b) throw new Error('.ctb decrypt did not yield a gzip stream (wrong key?)');
    let p = 10; const flg = plain[3];
    if (flg & 4) { const xl = plain[p] | (plain[p + 1] << 8); p += 2 + xl; }
    if (flg & 8) { while (plain[p]) p++; p++; }
    if (flg & 16) { while (plain[p]) p++; p++; }
    if (flg & 2) p += 2;
    return zlib.inflateRawSync(plain.slice(p), { finishFlush: zlib.constants.Z_SYNC_FLUSH }).toString('utf8');
  }
}

// ── token → code maps (grounded on the renderer's CP_*_Lov-validated option lists) ──
const BW_MAP: Record<string, number> = { STR_12PT5KHZ: 50, STR_20KHZ: 80, STR_25KHZ: 100 };
const PWR_MAP: Record<string, number> = { LOWPWR: 0, HIGHPWR: 1 };
const SLOT_MAP: Record<string, number> = { SLOT1: 0, SLOT2: 1 };
// CP_TXINHXPLEN "Admit Criteria": ALWAYS + ONCHNNLFREE observed; the two tone-based tokens inferred from
// the CP_*_Lov ordering and left to fall back+gap if a codeplug uses an unseen spelling.
// MTCHCLRCD = "Match Color Code" — the token this XPR6550 sample stores for digital "Color Code Free"
// (same admit code as ONCLRCDFREE=3; it keys off a matching color code). Mapped so the sample loads clean.
// Channel enums the importer used to hard-code to 0 — values = the OEM's own CP_*_Lov tables (PCR.RadioFeatures.Consts),
// confirmed against the binary decode of the same radio (OEM-oracle audit 2026-12-22, Spare-05 .ctb saved by the OEM CPS).
const EMPHASEL_MAP: Record<string, number> = { NONE: 0, DEEMPH: 1, PREEMPH: 2, DEEMPHPREEMPH: 3 };
const ADVRFAGC_MAP: Record<string, number> = { DISABLED: 0, STR_DISABLED: 0, STANDARD: 1, STR_STANDARD: 1, ENHANCED: 2, STR_ENHANCED: 2 };
const HCS_MAP: Record<string, number> = { NONE: 0, COMPANDING: 1, FLUTTERFIGHTER: 2, HEARCLEAR: 3 };
const MYCALLADCRTR_MAP: Record<string, number> = { ALWAYS: 0, POLITE: 0, FOLLOW_ADMIT_CRITERIA: 1, TRANSMITTER_INTERRUPT: 2 };
const REFFREQ_MAP: Record<string, number> = { DEFAULT: 0, NOMINAL: 1, STR_8PT4MHZ: 1, ALTERNATE: 2, STR_5PT6MHZ: 2, STR_4PT2MHZ: 3, STR_3PT36MHZ: 4 };
const RXSIGSQL_MAP: Record<string, number> = { AND: 0, OR: 1 };
const REVBURST_MAP: Record<string, number> = { NONE: 0, NONSTNDRD: 1, STANDARD: 2 };
const IFFILTER_MAP: Record<string, number> = { WIDE: 0, NARROW: 1 };
const ADMIT_MAP: Record<string, number> = { ALWAYS: 0, ONCRCTCC: 1, ONCRCTCCPL: 1, ONCHNNLFREE: 2, ONCLRCDFREE: 3, MTCHCLRCD: 3 };
const SQ_MAP: Record<string, number> = { CSQ: 0, TPL: 1, CTCSS: 1, DPL: 2 };
// Digital contact call type = the OEM DU_CALLTYPE values (same raw numbers the live ISH read returns). Was {ALLCALL 0, PRVCALL 1,
// GRPCALL 2}: the OEM token is PRIVCALL (never matched) and the numbering disagreed with the live path (OEM-oracle audit 2026-12-22).
const CALLTYPE_MAP: Record<string, number> = { GRPCALL: 1, PRIVCALL: 2, PRVCALL: 2, DGTLALLSYSCALL: 3, ALLCALL: 3, DISPATCHER: 4, PC: 5, SITECALL: 7, MULTISITECALL: 8 };
// One-touch "Mode" (OTC_CALLMODETYPE) token→code, from OTC_CALLMODETYPE_Lov. This is the SAME value
// the radio read packs into one-touch byte0 bits5:3 (callMode), so the file import matches that path.
// NONE=0 (slot off), DGTLCONV6PT25=1 (digital call), CapPlus=2, Home Revert=3, MDC=4, DMR3=6.
const OTC_CALLMODE_MAP: Record<string, number> = { NONE: 0, DGTLCONV6PT25: 1, DGTLCONVCAPPLUS: 2, HOME_REVERT: 3, MDCMODE: 4, DMR3MODE: 6 };
// Analog-contact call type (AU_CALLTYPE_Lov): MDC group / MDC private / analog all-system call.
const AU_CALLTYPE_MAP: Record<string, number> = { MDCGPCALL: 1, MDCPRIVCALL: 2, ANLGALLSYSCALL: 3 };
// QCII-contact call format (QU_CALLFORMAT_Lov): Two Tone / Long Tone.
const QU_CALLFORMAT_MAP: Record<string, number> = { TWO_TONE: 0, LONG_TONE: 1 };
// One-touch Call Type (OTC_CALLTYPE_Lov) — NOT the contact call-type map: GRPCALL 1, PRICALL 2, PHONE 3, CALLALRT 4, QUICKTXT 5.
const OTC_CALLTYPE_MAP: Record<string, number> = { GRPCALL: 1, PRICALL: 2, PHONE: 3, CALLALRT: 4, QUICKTXT: 5 };
// Capacity Plus Calls call type (CAPPLUSUCL_CALLTYPE_Lov) — read-only in the OEM, parsed for display.
const CAPPLUSUCL_CALLTYPE_MAP: Record<string, number> = { CAPPLUSGRPCALL: 1, CAPPLUSPRIVCALL: 2, CAPPLUSDGTLALLSYSCALL: 3, CAPPLUSDISPATCHER: 4, CAPPLUSPC: 5 };
// Telemetry (VIO) enums — from the decompiled TEL_*_Lov consts.
const TEL_IOCONFIG_MAP: Record<string, number> = { NOCONFIG: 0, PINVOLTHIGH: 1, PINVOLTLOW: 2, TGLVOLTLVL: 3, PULSE: 4, ANNCVIOSSTAT: 5, ANNCSTATTXT: 6, QUERYSTATUS: 7, CPBLESETPINVLT: 128, CPBLETGLPINVLT: 129, CPBLEMAKEPULSE: 130 };
const TEL_MODETYPE_MAP: Record<string, number> = { NONE: 0, DGTLCONV6PT25: 1, DGTLCONVCAPPLUS: 2, ID_LOCAL: 3 };
const TEL_TGTVIO_MAP: Record<string, number> = { NONE: 0, VIO1: 1, VIO2: 2, VIO3: 4, VIO4: 8, VIO5: 16 };
const TELEMETRY_FEATURES_CTB = ['Telemetry Button 1', 'Telemetry Button 2', 'Telemetry Button 3', 'Telemetry VIO 1', 'Telemetry VIO 2', 'Telemetry VIO 3'];
// Scan list "PL Type" (SP_SCPLTYPE_Lov): disabled / non-priority / priority / priority+non-priority channel.
const SP_SCPLTYPE_MAP: Record<string, number> = { STR_DISABLED: 0, NONPRIORCHAN: 1, PRIORCHAN: 2, PRIORNONPRIORCHAN: 3 };
// CP_MLTSTSLTEN_Lov (IP Site Connect slot).
const IPSC_SLOT_MAP: Record<string, number> = { NONE: 0, MULTISITESLOT1: 1, MULTISITESLOT2: 2, SLOT1AND2: 3 };
// Per-digital-contact: DU_RINGTYPE_Lov (No Style + Ringer1-10) and DU_ROUTETYPE_Lov.
const DU_RINGTYPE_MAP: Record<string, number> = { NOSTYLE: 0, RINGER1: 1, RINGER2: 2, RINGER3: 3, RINGER4: 4, RINGER5: 5, RINGER6: 6, RINGER7: 7, RINGER8: 8, RINGER9: 9, RINGER10: 10 };
const DU_ROUTETYPE_MAP: Record<string, number> = { REGULAR: 0, OPTIONBOARD: 1, NONIP_PERIPHERAL: 2, BROADCAST: 3 };
// Program Key mode (PGK_KYMDTY_Lov): None / Digital / Capacity Plus / Phone.
const PGK_KYMDTY_MAP: Record<string, number> = { NONE: 0, DGTLCONV6PT25: 1, DGTLCONVCAPPLUS: 2, PHONECALLMODE: 3 };

// read the first value of a child tag inside an element's inner XML.
function g(block: string, tag: string): string | null {
  const m = block.match(new RegExp('<' + tag + '\\b[^>]*>([^<]*)</' + tag + '>'));
  return m ? m[1] : null;
}
function gi(block: string, tag: string, dflt = 0): number { const v = g(block, tag); const n = v == null ? NaN : parseInt(v, 10); return Number.isFinite(n) ? n : dflt; }
function gf(block: string, tag: string, dflt = 0): number { const v = g(block, tag); const n = v == null ? NaN : parseFloat(v); return Number.isFinite(n) ? n : dflt; }
function listId(openAttrs: string): number { const m = openAttrs.match(/ListID="(\d+)"/); return m ? parseInt(m[1], 10) : 0; }
// A list MEMBER (a "let") is identified by ListLetID — the id that other records reference it by (e.g. a
// channel's CP_UKPPERSID → a contact's ListLetID). In a .ctb the member's ListID is the *list's* id (0 for the
// single global contact list), so contacts MUST be keyed by ListLetID or every ref collides at id 0. (The live
// ISH path already uses real let ids; this only matters for the .ctb file importer.)
function listLetId(openAttrs: string): number { const m = openAttrs.match(/ListLetID="(\d+)"/); return m ? parseInt(m[1], 10) : listId(openAttrs); }
function attrNum(openAttrs: string, name: string): number { const m = openAttrs.match(new RegExp(name + '="(\\d+)"')); return m ? parseInt(m[1], 10) : 0; }
const isTail = (t: string | null) => !t || t === 'NULL' || t === 'NONE' || t === '';
// Walk one DLH→DLL FTLLISH/NTLLISH member chain and return each let's `memberTag` value in order.
// DLLs are flat siblings carrying ListID (owner list) + ListLetID (own id); the chain threads by
// ListLetID scoped to ownerListId — the same linked list as the ISH read. headType tail/empty → [].
function walkChain(xml: string, dllType: string, memberTag: string, ownerListId: number, headLetId: number, headType: string | null): number[] {
  if (isTail(headType)) return [];
  const byLet = new Map<number, { member: number; nextId: number; nextType: string }>();
  for (const { attrs, body } of elements(xml, dllType)) {
    if (attrNum(attrs, 'ListID') !== ownerListId) continue;
    byLet.set(attrNum(attrs, 'ListLetID'), { member: gi(body, memberTag), nextId: gi(body, dllType + '_NTLLISHID'), nextType: g(body, dllType + '_NTLLISHTYPE') ?? 'NULL' });
  }
  const out: number[] = []; const seen = new Set<number>(); let id = headLetId;
  while (!seen.has(id)) {
    seen.add(id);
    const node = byLet.get(id); if (!node) break;
    out.push(node.member);
    if (isTail(node.nextType)) break;
    id = node.nextId;
  }
  return out;
}
function* elements(xml: string, tag: string): Generator<{ attrs: string; body: string }> {
  const re = new RegExp('<' + tag + '\\b([^>]*)>(.*?)</' + tag + '>', 'gs');
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) yield { attrs: m[1], body: m[2] };
}

/** Parse the decoded `LTD_CODEPLUG` XML into the mototrboRead payload shape. */
export function parseCtbCodeplug(xml: string): CtbImportResult {
  const gaps: string[] = [];
  const gapSeen = new Set<string>();
  const mapTok = (map: Record<string, number>, tok: string | null, dflt: number, what: string): number => {
    if (tok == null || tok === '') return dflt;
    if (tok in map) return map[tok];
    // Deduplicate by field+token so one unmapped value can't flood the UI with a per-channel warning.
    // `what` is like `channel "TAC B" admit` → strip the quoted instance name to a generic field label.
    const field = what.replace(/\s*"[^"]*"\s*/g, ' ').trim();
    const key = `${field}|${tok}`;
    if (!gapSeen.has(key)) { gapSeen.add(key); gaps.push(`${field}: "${tok}" not mapped (shown as default)`); }
    return dflt;
  };

  // ── contacts (digital 0x0FBE / analog 0x0FBF) ──
  const contacts: Array<Record<string, any>> = [];
  const digById = new Map<number, string>();
  for (const { attrs, body } of elements(xml, 'DIGITAL_UCL_DLL_TYPE')) {
    const id = listLetId(attrs);
    const name = g(body, 'DU_CALLALIAS') ?? '';
    const callType = mapTok(CALLTYPE_MAP, g(body, 'DU_CALLTYPE'), 1, `digital contact "${name}" call type`);
    contacts.push({ itemId: id, kind: 'digital', name, callId: gi(body, 'DU_CALLLSTID'), callType,
      ringType: mapTok(DU_RINGTYPE_MAP, g(body, 'DU_RINGTYPE'), 0, `digital contact "${name}" ring style`),
      routeType: mapTok(DU_ROUTETYPE_MAP, g(body, 'DU_ROUTETYPE'), 0, `digital contact "${name}" route type`),
      callRxTone: g(body, 'DU_CALLPRCDTNEN') === '1',
      txMsgAlertTone: g(body, 'DU_TXTMSGALTTNTP') === 'REPETITIVE' ? 1 : 0 });
    digById.set(id, name);
  }
  // MDC signaling systems (referenced by analog contacts' AU_MDCSYS) — alias + itemId for the dropdown.
  const mdcSystems: Array<Record<string, any>> = [];
  for (const { attrs, body } of elements(xml, 'MDC_SYS_CMP_TYPE')) {
    mdcSystems.push({ itemId: listId(attrs), name: g(body, 'MDCSYS_MDCSYSALIAS') ?? '' });
  }
  // Quik-Call II systems (referenced by QCII contacts' QU_QCIISYS) — alias + itemId for the dropdown.
  const qciiSystems: Array<Record<string, any>> = [];
  for (const { attrs, body } of elements(xml, 'QCII_SYS_CMP_TYPE')) {
    qciiSystems.push({ itemId: listId(attrs), name: g(body, 'QCIISYS_QCIISYSALIAS') ?? '' });
  }
  // Telemetry (VIO) — 6 fixed TEL_CMP entries (3 buttons + 3 VIO). Refs: Call→digital contact (0x0FBE),
  // Text Message→quick text (0x0FBB), Channel→channel (0x0FFB, None/Selected/channel). PULWIDTH is in ms.
  const telemetry: Array<Record<string, any>> = [];
  for (const { attrs, body } of elements(xml, 'TEL_CMP_TYPE')) {
    const id = listId(attrs);
    const callType = g(body, 'TEL_DUCLITEMTYPE');
    const callRef = callType && callType !== 'NONE' ? (((0x0fbe << 16) | gi(body, 'TEL_DUCLITEMID')) >>> 0) : 0;
    const textType = g(body, 'TEL_QTXTMSGITEMTYPE');
    const textRef = textType && textType !== 'NONE' ? (((0x0fbb << 16) | gi(body, 'TEL_QTXTMSGITEMID')) >>> 0) : 0;
    const chType = g(body, 'TEL_OTTRPITTYPE');
    const channelRef = chType === 'SELECTED' ? 0 /* OEM TEL_OTTRPIT_Lov */ : (chType && chType !== 'NONE' ? (((0x0ffb << 16) | gi(body, 'TEL_OTTRPITID')) >>> 0) : 0);
    telemetry.push({ itemId: id, feature: TELEMETRY_FEATURES_CTB[id] ?? `Telemetry ${id + 1}`,
      desc: g(body, 'TEL_DESC') ?? '',
      ioConfig: mapTok(TEL_IOCONFIG_MAP, g(body, 'TEL_IOCONFIG'), 0, `telemetry ${id} action`),
      mode: mapTok(TEL_MODETYPE_MAP, g(body, 'TEL_MODETYPE'), 0, `telemetry ${id} mode`),
      pulseMs: parseInt(g(body, 'TEL_PULWIDTH') ?? '0', 10) || 0,
      targetVio: mapTok(TEL_TGTVIO_MAP, g(body, 'TEL_TGTVIO'), 0, `telemetry ${id} target VIO`),
      channelRef, callRef, textRef });
  }
  // Enhanced Privacy keys (ENHPRI_CMP, 40-bit RC4 key table). Exposed in Massi (entitlement-gated in OEM CPS).
  const privacyKeys: Array<Record<string, any>> = [];
  for (const { attrs, body } of elements(xml, 'ENHPRI_CMP_TYPE')) {
    privacyKeys.push({ itemId: listId(attrs), keyId: gi(body, 'ENHPRI_PKEYID'),
      key: (g(body, 'ENHPRI_PKEY') ?? '').replace(/[^0-9a-fA-F]/g, '').toUpperCase(), name: g(body, 'ENHPRI_PKEYALIAS') ?? '' });
  }
  // Restricted Access to System key table (RASDATA_CMP, type 0x0F7C). Read-only display — RAS is an
  // Available-for-Purchase feature (Applicable="NA" on our codeplugs), so the list is normally empty.
  const rasKeys: Array<Record<string, any>> = [];
  for (const { attrs, body } of elements(xml, 'RASDATA_CMP_TYPE')) {
    rasKeys.push({ itemId: listId(attrs), keyId: gi(body, 'RASDATA_RASKEYID'),
      key: (g(body, 'RASDATA_RASKEY') ?? '').replace(/[^0-9a-fA-F]/g, '').toUpperCase(), name: g(body, 'RASDATA_RASALIAS') ?? '' });
  }
  for (const { attrs, body } of elements(xml, 'ANALOG_UCL_DLL_TYPE')) {
    const id = listLetId(attrs);
    const anName = g(body, 'AU_CALLALIAS') ?? '';
    // AU_CALLLSTID is the MDC ANI id, stored as a hex string (e.g. "E001"). AU_CALLTYPE = the MDC call type.
    // AU_MDCSYS → MDC System ref (0x0FCC<<16 | id) when the type is set (not NONE), else 0.
    const mdcType = g(body, 'AU_MDCSYSTYPE');
    // AU_RVRTPERS (Revert Channel): OEM AU_RVRTPERS_Lov SELECTED = 0 (raw 0 on the radio), else a channel ref (0x0FFB<<16 | id).
    const rvrtType = g(body, 'AU_RVRTPERSTYPE');
    const revertRef = rvrtType === 'SELECTED' ? 0
      : (rvrtType && rvrtType !== 'NONE') ? (((0x0ffb << 16) | gi(body, 'AU_RVRTPERSID')) >>> 0) : 0;
    contacts.push({ itemId: id, kind: 'analog', name: anName, callId: parseInt(g(body, 'AU_CALLLSTID') ?? '0', 16) || 0, callType: 0,
      anType: mapTok(AU_CALLTYPE_MAP, g(body, 'AU_CALLTYPE'), 1, `analog contact "${anName}" call type`),
      revertRef,
      mdcSysRef: mdcType && mdcType !== 'NONE' ? (((0x0fcc << 16) | gi(body, 'AU_MDCSYSID')) >>> 0) : 0 });
  }
  for (const { attrs, body } of elements(xml, 'QCII_UCL_DLL_TYPE')) {
    const id = listLetId(attrs);
    const quName = g(body, 'QU_CALLENTRYALIAS') ?? '';
    // QU_RVRTPERS (Revert Channel): OEM QU_RVRTPERS_Lov SELECTED = 0, else channel ref (0x0FFB<<16 | id).
    const rvType = g(body, 'QU_RVRTPERSTYPE');
    const quRevert = rvType === 'SELECTED' ? 0
      : (rvType && rvType !== 'NONE') ? (((0x0ffb << 16) | gi(body, 'QU_RVRTPERSID')) >>> 0) : 0;
    // QU_QCIISYS → Quik-Call II System ref (0x0F9E<<16 | id) when set (not NONE), else 0.
    const qsType = g(body, 'QU_QCIISYSTYPE');
    const qciiSysRef = qsType && qsType !== 'NONE' ? (((0x0f9e << 16) | gi(body, 'QU_QCIISYSID')) >>> 0) : 0;
    // Tones are stored as Hz; Massi keeps them as Hz×10 (integer) to match the binary u16 + the Code LOV.
    contacts.push({ itemId: id, kind: 'qcii', name: quName, callId: 0, callType: 0,
      callFormat: mapTok(QU_CALLFORMAT_MAP, g(body, 'QU_CALLFORMAT'), 0, `QCII contact "${quName}" call format`),
      stripTones: g(body, 'QU_STRIPPLDPL') === '1',
      toneA: Math.round(parseFloat(g(body, 'QU_TONEATXFRE') ?? '0') * 10),
      toneB: Math.round(parseFloat(g(body, 'QU_TONEBTXFRE') ?? '0') * 10),
      revertRef: quRevert, qciiSysRef });
  }
  // Capacity Plus Calls (CAPACITY_PLUS_UCL_DLL) — a Cap+ digital-contact list. Fields mirror a digital contact
  // minus Revert: Call ID (3-byte DMR id), read-only Call Type, Route Type, Call Receive Tone, Ring Style, Text
  // Message Alert Tone, Contact Name. Connection Type (CAPPLUSUCL_CONNECTTYPE) is OMITTED (virtual, ungroundable).
  for (const { attrs, body } of elements(xml, 'CAPACITY_PLUS_UCL_DLL_TYPE')) {
    const id = listLetId(attrs);
    const cpName = g(body, 'CAPPLUSUCL_CALLALIAS') ?? '';
    contacts.push({ itemId: id, kind: 'capplus', name: cpName, callId: gi(body, 'CAPPLUSUCL_CALLLSTID'),
      callType: mapTok(CAPPLUSUCL_CALLTYPE_MAP, g(body, 'CAPPLUSUCL_CALLTYPE'), 1, `Cap+ contact "${cpName}" call type`),
      routeType: mapTok(DU_ROUTETYPE_MAP, g(body, 'CAPPLUSUCL_ROUTETYPE'), 0, `Cap+ contact "${cpName}" route type`),
      ringType: mapTok(DU_RINGTYPE_MAP, g(body, 'CAPPLUSUCL_RINGTYPE'), 0, `Cap+ contact "${cpName}" ring style`),
      callRxTone: g(body, 'CAPPLUSUCL_CALLPRCDTNEN') === '1',
      txMsgAlertTone: g(body, 'CAPPLUSUCL_TXTMSGALTTNTP') === 'REPETITIVE' ? 1 : 0 });
  }
  // Phone contacts (UCL_GLB_PHONE_NUMBER_DLL) — OEM "Contacts ▸ Phone" node: Name | Number (IMG_0407). The
  // `.ctb` stores the dial string as the decoded digit string (same as the phone System access codes), so
  // read it straight — no Bch decode on this path. Read-only display (kept out of the writable contact chains).
  for (const { attrs, body } of elements(xml, 'UCL_GLB_PHONE_NUMBER_DLL_TYPE')) {
    const id = listId(attrs);
    contacts.push({ itemId: id, kind: 'phone', name: g(body, 'PHNUCLELL_CALLALIAS') ?? '', callId: 0, callType: 0,
      phoneNumber: g(body, 'PHNUCLELL_CALLID') ?? '' });
  }

  // ── RX group lists + scan lists (names + members, via the FTLLISH/NTLLISH chain walk) ──
  const rxGroups: Array<Record<string, any>> = [];
  for (const { attrs, body } of elements(xml, 'RX_TG_LIST_DLH_TYPE')) {
    const id = listId(attrs);
    const members = walkChain(xml, 'RX_TG_LIST_DLL_TYPE', 'RXTG_DGUCLCOMPID', id, gi(body, 'RX_TG_LIST_DLH_TYPE_FTLLISHID'), g(body, 'RX_TG_LIST_DLH_TYPE_FTLLISHTYPE'));
    const memberRefs = members.map((m) => (MOTOTRBO_DIGITAL_CONTACT_TYPE << 16 | m) >>> 0);
    rxGroups.push({ itemId: id, name: g(body, 'RXTG_RXTGLISTALIAS') ?? '', memberCount: memberRefs.length, memberRefs });
  }
  // Capacity Plus RX group lists (CAPPLUS_RX_TG_LIST, header type 4001) — the OEM tree's "RX Group Lists ▸
  // Capacity Plus" node. Members are Capacity Plus UCL contacts. Parsed READ-ONLY (display): separate from the
  // writable Digital RX groups so it never routes through the digital-RX write path.
  const capRxGroups: Array<Record<string, any>> = [];
  for (const { attrs, body } of elements(xml, 'CAPPLUS_RX_TG_LIST_DLH_TYPE')) {
    const id = listId(attrs);
    const members = walkChain(xml, 'CAPPLUS_RX_TG_LIST_DLL_TYPE', 'CAPPLUS_RXTG_UCLCOMPID', id, gi(body, 'CAPPLUS_RX_TG_LIST_DLH_TYPE_FTLLISHID'), g(body, 'CAPPLUS_RX_TG_LIST_DLH_TYPE_FTLLISHTYPE'));
    // Full refs (0x0FA2 Cap+ contact << 16 | id), same as the live ISH read and the digital RX lists (OEM-oracle audit 2026-12-22:
    // the importer returned the bare id 0 for Spare-05's member Call1 where the live read gives 0x0FA20000).
    const memberRefs = members.map((m) => (MOTOTRBO_CAPPLUS_CONTACT_TYPE << 16 | m) >>> 0);
    capRxGroups.push({ itemId: id, name: g(body, 'CAPPLUS_RXTG_RXTGLISTALIAS') ?? '', memberCount: memberRefs.length, memberRefs });
  }
  const scanLists: Array<Record<string, any>> = [];
  for (const { attrs, body } of elements(xml, 'SCAN_PER_DLH_TYPE')) {
    const id = listId(attrs);
    const memberRefs = walkChain(xml, 'SCAN_PER_DLL_TYPE', 'SP_CNVPERCOMPID', id, gi(body, 'SCAN_PER_DLH_TYPE_FTLLISHID'), g(body, 'SCAN_PER_DLH_TYPE_FTLLISHTYPE'));
    scanLists.push({ itemId: id, name: g(body, 'SP_SCANLISTALIAS') ?? g(body, 'SSP_SCANLISTALIAS') ?? '',
      memberCount: memberRefs.length, memberRefs,
      priority1: gi(body, 'SP_PR1MEMID'), priority2: gi(body, 'SP_PR2MEMID'), designatedTx: gi(body, 'SP_DSGTXMEMID'),
      // Per-list behaviors — the `.ctb` stores LOGICAL values (ms direct, toggles as 1/0, PL Type as a token).
      plType: mapTok(SP_SCPLTYPE_MAP, g(body, 'SP_SCPLTYPE'), 3, 'scan list PL type'),
      talkback: g(body, 'SP_TLKSCNEN') === '1', channelMarker: g(body, 'SP_PLLOCKCHMARKEN') === '1',
      signalingHoldMs: gi(body, 'SC_SCANSIGHT', 2000), prioritySampleMs: gi(body, 'SCAN_RAD_TBPRIOSAMP', 2000) });
  }
  const rxGroupById = new Map<number, string>(); for (const grp of rxGroups) rxGroupById.set(grp.itemId, grp.name);

  // ── Capacity Plus Voice / Data channel lists (TRUNK_PER / DATA_REVERT) ──
  // Each is a named channel list; members (channel refs) walk the FTLLISH/NTLLISH let chain. On a
  // conventional codeplug these are the empty default "List1" (0 members), matching the OEM.
  const capVoice: Array<Record<string, any>> = [];
  for (const { attrs, body } of elements(xml, 'TRUNK_PER_LIST_DLH_TYPE')) {
    const id = listId(attrs);
    const memberRefs = walkChain(xml, 'TRUNK_PER_LIST_DLL_TYPE', 'TP_CNVPERCOMPID', id, gi(body, 'TRUNK_PER_LIST_DLH_TYPE_FTLLISHID'), g(body, 'TRUNK_PER_LIST_DLH_TYPE_FTLLISHTYPE'));
    capVoice.push({ itemId: id, name: g(body, 'TP_TRUNKPERALIAS') ?? '', memberCount: memberRefs.length, memberRefs });
  }
  const capData: Array<Record<string, any>> = [];
  for (const { attrs, body } of elements(xml, 'DATA_REVERT_PER_LIST_DLH_TYPE')) {
    const id = listId(attrs);
    const memberRefs = walkChain(xml, 'DATA_REVERT_PER_LIST_DLL_TYPE', 'DATAREVERT_CNVPERCOMPID', id, gi(body, 'DATA_REVERT_PER_LIST_DLH_TYPE_FTLLISHID'), g(body, 'DATA_REVERT_PER_LIST_DLH_TYPE_FTLLISHTYPE'));
    capData.push({ itemId: id, name: g(body, 'DATAREVERT_TRUNKPERALIAS') ?? '', memberCount: memberRefs.length, memberRefs });
  }
  const voiceById = new Map<number, string>(); for (const v of capVoice) voiceById.set(v.itemId, v.name);
  const dataById = new Map<number, string>(); for (const v of capData) dataById.set(v.itemId, v.name);

  // ── Capacity Plus "Sites" (LCP_STLST_DLH header + LCP_STLST_DLL site rows) ──
  // Each site row's Voice/Data/RX-Group refs are resolved to list names (TYPE='NONE' → None). The site
  // list also carries the roam/site RSSI threshold (LCPSTLST_GDSRRITHSHD, signed dBm, default −108).
  const capSites: Array<Record<string, any>> = [];
  for (const { attrs, body } of elements(xml, 'LCP_STLST_DLH_TYPE')) {
    const id = listId(attrs);
    const siteRows: Array<Record<string, any>> = [];
    // Collect this list's site let records (full records, not just a member id) in chain order.
    const byLet = new Map<number, { attrs: string; body: string }>();
    for (const el of elements(xml, 'LCP_STLST_DLL_TYPE')) if (attrNum(el.attrs, 'ListID') === id) byLet.set(attrNum(el.attrs, 'ListLetID'), el);
    let cur = gi(body, 'LCP_STLST_DLH_TYPE_FTLLISHID'); let curType = g(body, 'LCP_STLST_DLH_TYPE_FTLLISHTYPE');
    const seen = new Set<number>();
    while (!isTail(curType) && !seen.has(cur)) {
      seen.add(cur); const el = byLet.get(cur); if (!el) break;
      const sb = el.body;
      const refName = (typeTag: string, idTag: string, by: Map<number, string>) =>
        (g(sb, typeTag) ?? 'NONE') === 'NONE' ? '' : (by.get(gi(sb, idTag)) ?? `#${gi(sb, idTag)}`);
      // Full [type:2][id:2] refs (matches the live ISH read + what rebuildSiteList writes). Types per CPLayout:
      // VCLSTIT→TRUNK_PER_LIST 0x0FA7, DTLSTIT→DATA_REVERT 0x0FA5, RXGRPLSTIT→CAPPLUS_RX_TG_LIST 0x0FA1.
      const refId = (typeTag: string, idTag: string, hdr: number) => (g(sb, typeTag) ?? 'NONE') === 'NONE' ? 0 : (((hdr << 16) | (gi(sb, idTag) & 0xffff)) >>> 0);
      siteRows.push({
        itemId: attrNum(el.attrs, 'ListLetID'), name: g(sb, 'LCPSTLST_SITEALIAS') ?? '', siteId: gi(sb, 'LCPSTLST_SITEID'),
        voiceRef: refId('LCPSTLST_VCLSTITTYPE', 'LCPSTLST_VCLSTITID', 0x0fa7),
        dataRef: refId('LCPSTLST_DTLSTITTYPE', 'LCPSTLST_DTLSTITID', 0x0fa5),
        rxGroupRef: refId('LCPSTLST_RXGRPLSTITTYPE', 'LCPSTLST_RXGRPLSTITID', 0x0fa1),
        voiceName: refName('LCPSTLST_VCLSTITTYPE', 'LCPSTLST_VCLSTITID', voiceById),
        dataName: refName('LCPSTLST_DTLSTITTYPE', 'LCPSTLST_DTLSTITID', dataById),
        rxGroupName: refName('LCPSTLST_RXGRPLSTITTYPE', 'LCPSTLST_RXGRPLSTITID', rxGroupById),
      });
      cur = gi(sb, 'LCP_STLST_DLL_TYPE_NTLLISHID'); curType = g(sb, 'LCP_STLST_DLL_TYPE_NTLLISHTYPE');
    }
    capSites.push({ itemId: id, name: g(body, 'LCPSTLST_ALIAS') ?? '', rssi: gi(body, 'LCPSTLST_GDSRRITHSHD', -108), sites: siteRows });
  }

  // ── Roam lists (ST_SRCH_DLH — their OWN ISH item, NOT the scan lists) ──
  // Distinct from SCAN_PER scan lists: a roam list uses the SSP_* field family + an RSSI Threshold
  // (SSP_RSSITHRFORROAM, signed dBm, default −108). Members = digital IPSC channels via the ST_SRCH_DLL chain.
  const roam: Array<Record<string, any>> = [];
  for (const { attrs, body } of elements(xml, 'ST_SRCH_DLH_TYPE')) {
    const id = listId(attrs);
    const memberRefs = walkChain(xml, 'ST_SRCH_DLL_TYPE', 'SSP_CNVPERCOMPID', id, gi(body, 'ST_SRCH_DLH_TYPE_FTLLISHID'), g(body, 'ST_SRCH_DLH_TYPE_FTLLISHTYPE'));
    roam.push({ itemId: id, name: g(body, 'SSP_SCANLISTALIAS') ?? '',
      memberCount: memberRefs.length, memberRefs, rssi: gi(body, 'SSP_RSSITHRFORROAM', -108) });
  }

  // ── channels (CNV_PER_CMP_TYPE) ──
  const channels: Array<Record<string, any>> = [];
  let num = 0;
  for (const { attrs, body } of elements(xml, 'CNV_PER_CMP_TYPE')) {
    num++;
    const id = listId(attrs);
    const sigRef = (t: string | null, id: number): number => t === 'DIGITAL_SIG_SYS_CMP_TYPE' ? (((0x0fbd << 16) | id) >>> 0) : t === 'MDC_SYS_CMP_TYPE' ? (((0x0fcc << 16) | id) >>> 0) : 0;
    const name = g(body, 'CP_CNVPERSALIAS') ?? '';
    const persType = g(body, 'CP_PERSTYPE') ?? '';
    // CP_PERSTYPE_Lov: analog 0 / digital 1 / Capacity Plus 2-4 / Linked Cap+ 6-8 (entitlement unlock).
    const PERSTYPE_MAP: Record<string, number> = {
      ANLGCONV: 0, DGTLCONV6PT25: 1, CAPPLUSSYSCONV: 2, CAPPLUSVOICECONV: 3, CAPPLUSDATACONV: 4,
      LINKEDCAPPLUSSYSCONV: 6, LINKEDCAPPLUSVOICECONV: 7, LINKEDCAPPLUSDATACONV: 8,
    };
    const channelType = persType in PERSTYPE_MAP ? PERSTYPE_MAP[persType] : (persType.startsWith('DGTL') ? 1 : 0);
    const rxSquelchTy = mapTok(SQ_MAP, g(body, 'CP_XSQCHTY'), 0, `channel "${name}" RX squelch`);
    const txSquelchTy = mapTok(SQ_MAP, g(body, 'CP_TXSQCHTY'), 0, `channel "${name}" TX squelch`);
    const ukType = g(body, 'CP_UKPPERSTYPE') ?? 'NONE';
    const ukId = gi(body, 'CP_UKPPERSID');
    const contactRef = ukType.includes('DIGITAL') ? ((MOTOTRBO_DIGITAL_CONTACT_TYPE << 16 | ukId) >>> 0) : 0;
    const contactName = contactRef ? (digById.get(ukId) ?? `#${ukId}`) : '';
    const tgType = g(body, 'CP_TGLISTITTYPE') ?? 'NONE';
    const tgId = gi(body, 'CP_TGLISTITID');
    const groupListRef = tgType.includes('RX_TG') ? ((MOTOTRBO_RXGROUP_HDR_TYPE << 16 | tgId) >>> 0) : 0;
    const groupListName = groupListRef ? (rxGroupById.get(tgId) ?? `#${tgId}`) : '';
    // Scan/Roam List (CP_SCANPERSLISTIT → 0xFF1 SCAN_PER_DLH). Emergency/Phone systems are singletons
    // with no enumerable list on this platform; carry a non-NONE ref id for display only (0 = None).
    const scanType = g(body, 'CP_SCANPERSLISTITTYPE') ?? 'NONE';
    const scanId = gi(body, 'CP_SCANPERSLISTITID');
    const scanListRef = scanType.includes('SCAN') ? ((MOTOTRBO_SCAN_HDR_TYPE << 16 | scanId) >>> 0) : 0;
    // Roam list (CP_STSRCHLSTIT → 0xFAA ST_SRCH) + Cap+ Voice/Data/Site refs (read-only in Massi; grid display).
    const roamType = g(body, 'CP_STSRCHLSTITTYPE') ?? 'NONE';
    const roamListRef = roamType.includes('SRCH') ? ((MOTOTRBO_ROAM_HDR_TYPE << 16 | gi(body, 'CP_STSRCHLSTITID')) >>> 0) : 0;
    const voiceType = g(body, 'CP_TRUNKCHANLISTITTYPE') ?? 'NONE';
    const capVoiceRef = voiceType !== 'NONE' ? ((MOTOTRBO_VOICE_HDR_TYPE << 16 | gi(body, 'CP_TRUNKCHANLISTITID')) >>> 0) : 0;
    const dataType = g(body, 'CP_DATAREVCHANLISTITTYPE') ?? 'NONE';
    const capDataRef = dataType !== 'NONE' ? ((MOTOTRBO_DATA_HDR_TYPE << 16 | gi(body, 'CP_DATAREVCHANLISTITID')) >>> 0) : 0;
    const siteType = g(body, 'CP_LCPSTLSTITTYPE') ?? 'NONE';
    const siteListRef = siteType !== 'NONE' ? ((MOTOTRBO_SITES_HDR_TYPE << 16 | gi(body, 'CP_LCPSTLSTITID')) >>> 0) : 0;
    const emType = g(body, 'CP_EMSYSITTYPE') ?? 'NONE';
    const emSysRef = emType !== 'NONE' ? (gi(body, 'CP_EMSYSITID') >>> 0) : 0;
    const phType = g(body, 'CP_PHONESYSITTYPE') ?? 'NONE';
    const phoneSysRef = phType !== 'NONE' ? (gi(body, 'CP_PHONESYSITID') >>> 0) : 0;
    const privType = g(body, 'CP_ENHCPRVCYITTYPE') ?? 'NONE';
    const privacyAliasRef = privType !== 'NONE' ? ((MOTOTRBO_ENHPRI_TYPE << 16 | gi(body, 'CP_ENHCPRVCYITID')) >>> 0) : 0;
    channels.push({
      number: num, itemId: id, name,
      rxMHz: gf(body, 'CP_RXFREQ'), txMHz: gf(body, 'CP_TXFREQ'), rxOffGrid: false, txOffGrid: false,
      channelType, bandwidth: mapTok(BW_MAP, g(body, 'CP_CHNLBWDTH'), 50, `channel "${name}" bandwidth`),
      power: mapTok(PWR_MAP, g(body, 'CP_TXPWR'), 1, `channel "${name}" power`),
      rxOnly: g(body, 'CP_RXONLYEN') === '1', talkaround: g(body, 'CP_TALKAROUNDEN') === '1',
      admit: mapTok(ADMIT_MAP, g(body, 'CP_TXINHXPLEN'), 2, `channel "${name}" admit`),
      tot: gi(body, 'CP_TOT'),
      rxSquelchTy, txSquelchTy,
      rxToneHz: gf(body, 'CP_RXTPLFREQ'), txToneHz: gf(body, 'CP_TXTTPLFREQ'),
      rxDpl: gi(body, 'CP_RXDPLCD'), txDpl: gi(body, 'CP_TXTDPLCD'),
      rxDplInvert: g(body, 'CP_RXDPLINV') === '1', txDplInvert: g(body, 'CP_TXDPLINV') === '1',
      colorCode: gi(body, 'CP_COLORCODE'), timeslot: mapTok(SLOT_MAP, g(body, 'CP_SLTASSGMNT'), 0, `channel "${name}" slot`),
      contactRef, contactName, groupListRef, groupListName,
      scanListRef, roamListRef, capVoiceRef, capDataRef, siteListRef, emSysRef, phoneSysRef, privacyAliasRef,
      enhancedGps: g(body, 'CP_SCHGPSEN') === '1',
      // Entitlement-gated features (exposed in Massi — no entitlement gating).
      ipSiteConnect: g(body, 'CP_MLTSTPSNLTIND') === '1',
      ipscSlot: mapTok(IPSC_SLOT_MAP, g(body, 'CP_MLTSTSLTEN'), 0, `channel "${name}" IPSC slot`),
      optionBoardTrunking: g(body, 'CP_OBTRUNKMODE') === '1',
      enhChannelAccess: g(body, 'CP_TRTEN') === '1',
      emCallInd: g(body, 'CP_EMCALINDEN') === '1',
      emAlarmInd: g(body, 'CP_EMALRMINDEN') === '1',
      emAlarmAck: g(body, 'CP_EMACKEN') === '1',
      // Capacity Plus channel fields (.ctb stores logical values: beacon ms, slots as channel IDs,
      // pref level as an ID0..ID10 token).
      capPlusBeacon: gi(body, 'CP_CAPPLUSBEACONINTERVAL'),
      capPlusSlot1: gi(body, 'CP_CAPPLUSCHANNUMSLOT1'),
      capPlusSlot2: gi(body, 'CP_CAPPLUSCHANNUMSLOT2'),
      capPlusPrefLev: parseInt((g(body, 'CP_CAPPLUSPREFLEV') ?? 'ID0').replace(/^ID/, ''), 10) || 0,
      autoScan: g(body, 'CP_UTOSCANEN') === '1', vox: g(body, 'CP_VOXSTATE') === '1',
      loneWorker: g(body, 'CP_LONEWORKEN') === '1', optionBoard: g(body, 'CP_OPBEN') === '1',
      emphasis: mapTok(EMPHASEL_MAP, g(body, 'CP_EMPHASEL'), 0, `channel "${name}" voice emphasis`),
      rfAgc: mapTok(ADVRFAGC_MAP, g(body, 'CP_ADVRFAGC'), 0, `channel "${name}" RF AGC`),
      audioEnh: mapTok(HCS_MAP, g(body, 'CP_HCS'), 0, `channel "${name}" audio enhancement`),
      squelchLevel: gi(body, 'CP_SQUELCHLEVELSETTING'), allowInterrupt: g(body, 'CP_VOICECALLINT') === '1',
      inCallCrit: mapTok(MYCALLADCRTR_MAP, g(body, 'CP_MYCALLADCRTR'), 0, `channel "${name}" in call criteria`),
      tocEn: g(body, 'CP_TOCEN') === '1',
      arsEn: (g(body, 'CP_ARSPLUS') ?? 'DISABLED') !== 'DISABLED',
      rxRefFreq: mapTok(REFFREQ_MAP, g(body, 'CP_RXREFFREQ'), 0, `channel "${name}" RX ref frequency`),
      txRefFreq: mapTok(REFFREQ_MAP, g(body, 'CP_TXREFFREQ'), 0, `channel "${name}" TX ref frequency`),
      totRekeyDelay: gi(body, 'CP_TOTREKEYDELAY'),
      rxSigSql: mapTok(RXSIGSQL_MAP, g(body, 'CP_RXSIGSQL'), 0, `channel "${name}" signaling squelch`),
      voicePrivacy: g(body, 'CP_VOICEPRIVACYEN') === '1',
      // OEM FieldAttribute: Messaging Delay 60–510 ms step 30; the codeplug stores the step index (raw 0 = 60 ms).
      intrptMsgDly: Math.max(0, Math.min(15, Math.round(((g(body, 'CP_INTRPTMSGDLY') !== null ? gi(body, 'CP_INTRPTMSGDLY') : 60) - 60) / 30))),
      devMedData: g(body, 'CP_DEVMEDFORINDDATACALL') === '1', opOnTich: g(body, 'CP_OPONTICH') === '1',
      revBurst: mapTok(REVBURST_MAP, g(body, 'CP_REVBURST'), 0, `channel "${name}" TPL reverse burst`),
      plReqData: g(body, 'CP_PLREQDATA') === '1',
      compUdpHeader: g(body, 'CP_TXCOMPUDPIPHEADEN') === '1' ? 1 : 0,   // Compressed UDP Data Header (0 None / 1 MSI) — was not imported
      // Previously not imported (a .ctb showed defaults): values in the same encoding the live codec reads.
      unmuteRule: ({ STDUNMUTESTDMUTE: 0, ANDUNMUTESTDMUTE: 1, ANDUNMUTEORMUTE: 2 } as Record<string, number>)[g(body, 'CP_UNMUTETYPE') ?? ''] ?? 0,
      restChanAcqTot: gi(body, 'CP_LOSTAUDTONEINTERVAL'),
      gpsRevertRef: ((t: string) => t === 'SELECTED' ? 0xffff0000 : t === 'CNV_PER_CMP_TYPE' ? (((0x0ffb << 16) | gi(body, 'CP_GPSRVRTPERSITID')) >>> 0) : 0)(g(body, 'CP_GPSRVRTPERSITTYPE') ?? 'NONE'),
      txSigSysRef: sigRef(g(body, 'CP_TXSIGSYSITTYPE'), gi(body, 'CP_TXSIGSYSITID')),
      rxSigSysRef: sigRef(g(body, 'CP_RXSIGSYSITTYPE'), gi(body, 'CP_RXSIGSYSITID')),
      prvtClStPop: g(body, 'CP_PRVTCLSTPOP') === '1',
      iffilter: mapTok(IFFILTER_MAP, g(body, 'CP_IFFILTER'), 0, `channel "${name}" IF filter`),
    });
  }

  // ── zones (ZN_PER_ASGN_DLH: name + per-zone channel membership) ──
  // ZP_ZONETYPE 1 = user zone, 0 = Channel Pool. Members (ZP_PERSITID) are channel CNV_PER_CMP_TYPE
  // ListIDs; the renderer expects 1-based positions in the channel display order, so map id→position.
  // NOTE: zone membership in the `.ctb` is NOT a linked list — every ZN_PER_ASGN_DLL_TYPE record has a
  // null NTLLISH next-pointer and the DLH FTLLISH head is 0/NULL (vestigial in this serialization). The
  // members are simply ALL DLL records whose ListID == the zone's ListID, in ListLetID order. walkChain
  // reads zero here (or, on a stray non-null FTLLISHTYPE, a wrong partial), so group by ListID instead.
  // Verified 116/116 members across 13 zones against a real XPR 6550 `.ctb`.
  const chanPosById = new Map<number, number>();
  channels.forEach((c, i) => chanPosById.set((c as any).itemId, i + 1));
  // UPDATE 2026-12-22: a .ctb SAVED BY THE OEM CPS from a radio read DOES carry the chain (NTLLISHTYPE/ID per member, DLH
  // FTLLISH head) and the OEM tree shows the zone in CHAIN order (Spare-05: "AZ DMR Repeaters" Flagstaff is 6th by chain, 4th
  // by ListLetID). So: walk the chain when the file has one, else fall back to ListLetID order (the sample .ctb).
  const zoneMembersById = new Map<number, Array<{ letId: number; chanId: number; next: number | null }>>();
  for (const { attrs, body } of elements(xml, 'ZN_PER_ASGN_DLL_TYPE')) {
    const zid = attrNum(attrs, 'ListID');
    const arr = zoneMembersById.get(zid) ?? [];
    const nt = g(body, 'ZN_PER_ASGN_DLL_TYPE_NTLLISHTYPE');
    arr.push({ letId: attrNum(attrs, 'ListLetID'), chanId: gi(body, 'ZP_PERSITID'), next: isTail(nt) ? null : gi(body, 'ZN_PER_ASGN_DLL_TYPE_NTLLISHID') });
    zoneMembersById.set(zid, arr);
  }
  const zoneOrder = (members: Array<{ letId: number; chanId: number; next: number | null }>, headType: string | null, headId: number) => {
    const byLet = new Map(members.map((m) => [m.letId, m]));
    if (!members.some((m) => m.next != null)) return [...members].sort((a, b) => a.letId - b.letId);
    let head: number | undefined = !isTail(headType) && byLet.has(headId) ? headId : undefined;
    if (head === undefined) { const pointed = new Set(members.map((m) => m.next).filter((n) => n != null)); const roots = members.filter((m) => !pointed.has(m.letId)); if (roots.length === 1) head = roots[0].letId; }
    const out: typeof members = []; const seen = new Set<number>();
    for (let cur = head; cur !== undefined && byLet.has(cur) && !seen.has(cur);) { const m = byLet.get(cur)!; seen.add(cur); out.push(m); cur = m.next ?? undefined; }
    for (const m of [...members].sort((a, b) => a.letId - b.letId)) if (!seen.has(m.letId)) out.push(m);   // anything off the chain, last
    return out;
  };
  const zoneRaw: Array<{ id: number; body: string; ztype: number; memberChanIds: number[] }> = [];
  for (const { attrs, body } of elements(xml, 'ZN_PER_ASGN_DLH_TYPE')) {
    const id = listId(attrs);
    zoneRaw.push({ id, body, ztype: gi(body, 'ZP_ZONETYPE'),
      memberChanIds: zoneOrder(zoneMembersById.get(id) ?? [], g(body, 'ZN_PER_ASGN_DLH_TYPE_FTLLISHTYPE'), gi(body, 'ZN_PER_ASGN_DLH_TYPE_FTLLISHID')).map((m) => m.chanId) });
  }
  // Channel numbering = the live read's (channelsFromItems): walk each zone's chain, zones in id order, then every channel not
  // reached, by id — so a .ctb and a live read of the same radio number channels identically (OEM-oracle audit 2026-12-22).
  { const want: number[] = []; const seen = new Set<number>();
    for (const z of [...zoneRaw].sort((a, b) => a.id - b.id)) for (const cid of z.memberChanIds) if (!seen.has(cid)) { seen.add(cid); want.push(cid); }
    const byId = new Map(channels.map((c: any) => [c.itemId, c]));
    const ordered = [...want.filter((cid) => byId.has(cid)).map((cid) => byId.get(cid)), ...[...channels].filter((c: any) => !seen.has(c.itemId)).sort((a: any, b: any) => a.itemId - b.itemId)];
    channels.length = 0; ordered.forEach((c: any, i) => { c.number = i + 1; channels.push(c); });
    chanPosById.clear(); channels.forEach((c: any, i) => chanPosById.set(c.itemId, i + 1)); }
  const zones: Array<Record<string, any>> = [];
  for (const { id, body, ztype, memberChanIds } of zoneRaw) {
    const channelNumbers = memberChanIds.map((cid) => chanPosById.get(cid)).filter((n): n is number => n != null);
    zones.push({ itemId: id, name: g(body, 'ZP_ZONEALIAS') ?? '', zoneIndex: gi(body, 'ZP_ZI'), zoneType: ztype, isPool: ztype === 0, channelNumbers });
  }

  // ── one touch (6 slots) + quick text ──
  const oneTouch: Array<Record<string, any>> = [];
  let slot = 0;
  for (const { body } of elements(xml, 'ONE_TCH_CALL_CMP_TYPE')) {
    slot++;
    oneTouch.push({
      slot, callMode: mapTok(OTC_CALLMODE_MAP, g(body, 'OTC_CALLMODETYPE'), 0, `one-touch ${slot} call mode`),
      callType: mapTok(OTC_CALLTYPE_MAP, g(body, 'OTC_CALLTYPE'), 1, `one-touch ${slot} call type`),
      contactRef: (g(body, 'OTC_UCLITEMTYPE') ?? '').includes('DIGITAL') ? ((MOTOTRBO_DIGITAL_CONTACT_TYPE << 16 | gi(body, 'OTC_UCLITEMID')) >>> 0) : 0,
      // Full refs, same as the live read: quick text 0x0FBB<<16|id, Home Revert channel 0x0FFB<<16|id (None → 0).
      textRef: (g(body, 'OTC_TXTMSGITEMTYPE') ?? 'NONE') === 'NONE' ? 0 : ((0x0fbb << 16 | gi(body, 'OTC_TXTMSGITEMID')) >>> 0),
      channelRef: (g(body, 'OTC_HMREVTITEMTYPE') ?? 'NONE') === 'NONE' ? 0 : ((0x0ffb << 16 | gi(body, 'OTC_HMREVTITEMID')) >>> 0),
    });
  }
  const quickText: string[] = [];
  for (const { body } of elements(xml, 'QCK_TXT_MSG_DLL_TYPE')) quickText.push(g(body, 'QTMSG_QCKTXTMSG') ?? '');

  // ── Program Key / Number-Key Quick Contact (CP_PGK_CMP_TYPE, keys 0-9) ──
  const programKeys: Array<Record<string, any>> = [];
  for (const { attrs, body } of elements(xml, 'CP_PGK_CMP_TYPE')) {
    const mode = mapTok(PGK_KYMDTY_MAP, g(body, 'PGK_KYMDTY'), 0, `program key ${listId(attrs)} mode`);
    // Digital / Cap+ modes reference a digital contact (0x0FBE); Phone references a phone UCL (not shown here).
    const uclId = gi(body, 'PGK_UCLITEM');
    // Digital / Cap+ reference a digital contact (0x0FBE); contact itemId 0 is valid, so gate on mode, not id.
    const contactRef = (mode === 1 || mode === 2) ? ((MOTOTRBO_DIGITAL_CONTACT_TYPE << 16 | uclId) >>> 0) : 0;
    programKeys.push({ key: listId(attrs), mode, contactRef });
  }
  programKeys.sort((a, b) => a.key - b.key);

  // ── settings screens (General Settings / Accessories / Scan-wide / Signaling / Emergency / Menu) ──
  // Each field's `name` IS its XML tag (same key the ISH decoder uses). The `.ctb` stores LOGICAL values
  // (RC_SIT=5000 ms, RC_AMICREFPL=-24 dB), so scalars/bools/strings import directly — no raw→display
  // scaling. Enum fields carry a token → code via SETTINGS_ENUM_TOKENS (unmapped token → flagged, value
  // left raw, never guessed). A field absent from this codeplug's XML is simply omitted.
  // A few General Settings fields are keyed in GENSET_FIELDS by their CPLayout offset name, which differs
  // from the `.ctb` XML tag: Radio Name = RC_RADIOALIAS, Radio ID = RC_SUBSCRIBERID. Without this the
  // lookup below misses them and they vanish from the General Settings screen on a .ctb import.
  const XML_TAG_ALIAS: Record<string, string> = { RC_RADIONAME: 'RC_RADIOALIAS', RC_RADIOID: 'RC_SUBSCRIBERID', MENU_HANGTM: 'MENU_HANGTMR' };   // MENU_HANGTMR = OEM .ctb tag (audit 2026-12-22)
  const settingsFromXmlIn = (src: string, fields: readonly Record<string, any>[]): Array<Record<string, any>> => {
    const out: Array<Record<string, any>> = [];
    for (const f of fields) {
      const raw = g(src, XML_TAG_ALIAS[f.name] ?? f.name);
      if (raw == null) continue;
      let value: number | string;
      if (f.type === 'String') value = raw;
      else if (f.ftype === 'HexU16') value = raw;   // MDC Primary/Group ID: the XML text IS the hex display
      else if (SETTINGS_ENUM_TOKENS[f.name]) {
        const m = SETTINGS_ENUM_TOKENS[f.name];
        if (raw in m) value = m[raw];
        else { gaps.push(`${f.name}: "${raw}" not mapped`); value = raw; }
      } else {
        const n = parseFloat(raw);
        if (Number.isFinite(n)) value = n;
        else { value = raw; gaps.push(`${f.name}: non-numeric "${raw}" not mapped`); }  // surprise enum/token → flag, never silently accept
      }
      out.push({ name: f.name, label: f.label, ftype: f.ftype, lov: f.lov, value, min: f.min, max: f.max, step: f.step });
    }
    return out;
  };
  const settingsFromXml = (fields: readonly Record<string, any>[]): Array<Record<string, any>> => settingsFromXmlIn(xml, fields);
  const settings = settingsFromXml(GENSET_FIELDS);
  const accessories = settingsFromXml(ACCY_FIELDS);
  const scan = settingsFromXml(SCAN_FIELDS);
  const digSig = settingsFromXml(DIGSIG_FIELDS);
  const digEmer = settingsFromXml(DIGEMER_FIELDS);
  if (digEmer.length) {
    // DESS_DIGITEMRVRTPERSIT (Revert Channel) is an item reference; settingsFromXml builds scalars only, so add the
    // dropdown exactly like the radio-read path (digEmerFromItems): None / Selected / this codeplug's channels.
    // TypeID NONE ⇒ None, SELECTED ⇒ 0x0000ffff, else 0x0FFB<<16|id. (Audit 2026-12-19: was missing on .ctb import.)
    const options: Array<[number, string]> = [[0, 'None'], [0x0000ffff, 'Selected']];
    for (const c of channels) options.push([((0x0ffb << 16) | (((c as any).itemId as number) & 0xffff)) >>> 0, ((c as any).name as string) || `#${(c as any).itemId}`]);
    const m = xml.match(/<DESS_DIGITEMRVRTPERSIT([^>]*)>([^<]*)</);
    let refVal = 0;
    if (m) {
      const typeId = (m[1].match(/TypeID="([^"]*)"/) || ['', ''])[1];
      const id = parseInt(m[2], 10) || 0;
      if (typeId === 'SELECTED') refVal = 0x0000ffff;
      else if (typeId && typeId !== 'NONE') refVal = ((0x0ffb << 16) | (id & 0xffff)) >>> 0;
    }
    const row = { name: 'DESS_DIGITEMRVRTPERSIT', label: 'Revert Channel', ftype: 'Refer', value: refVal, options };
    const at = digEmer.findIndex((r) => r.name === 'DESS_EMERINT');
    if (at >= 0) digEmer.splice(at + 1, 0, row); else digEmer.push(row);
  }
  const capPlusSystem = settingsFromXml(CAPPLUS_ESS_FIELDS);   // Capacity Plus System (ESS) — entitlement unlock
  if (capPlusSystem.length) {
    // CAPPLUSESS_CAPPLUSECALLIDITEM is a DBRefField → PCRContacts (a digital contact). settingsFromXml
    // builds only scalar fields, so add the Contact dropdown here the same way the radio-read path
    // (capPlusSystemFromItems) does: options = None + this codeplug's digital contacts; resolve the
    // stored ref from the element's TypeID attr (TypeID="NONE" ⇒ None) + id, as a [type:2][id:2] ref.
    const options: Array<[number, string]> = [[0, 'None']];
    for (const c of contacts) if (c.kind === 'capplus') options.push([((0x0fa2 << 16) | ((c.itemId as number) & 0xffff)) >>> 0, (c.name as string) || `#${c.itemId}`]);   // CPLayout → CAPACITY_PLUS_UCL (4002)
    const m = xml.match(/<CAPPLUSESS_CAPPLUSECALLIDITEM([^>]*)>([^<]*)</);
    let refVal = 0;
    if (m) {
      const typeId = (m[1].match(/TypeID="([^"]*)"/) || ['', ''])[1];
      const id = parseInt(m[2], 10) || 0;
      if (typeId && typeId !== 'NONE') refVal = ((0x0fa2 << 16) | (id & 0xffff)) >>> 0;
    }
    const at = capPlusSystem.findIndex((r) => r.name === 'CAPPLUSESS_EMALRTSEL');  // Contact sits after Mode, per OEM CPS order
    const contactRow = { name: 'CAPPLUSESS_CAPPLUSECALLIDITEM', label: 'Contact', ftype: 'Refer', value: refVal, options };
    if (at >= 0) capPlusSystem.splice(at + 1, 0, contactRow); else capPlusSystem.push(contactRow);
  }
  // Quik-Call II systems (QCII_SYS_CMP) — scalar-only, shown on the XPR6550. One entry per system element so the
  // UI can select among multiple systems; parse each element's own body (settingsFromXmlIn), not a global search.
  const qciiSystemList: Array<{ itemId: number; name: string; settings: Array<Record<string, any>> }> = [];
  for (const { attrs, body } of elements(xml, 'QCII_SYS_CMP_TYPE')) {
    qciiSystemList.push({ itemId: listId(attrs), name: g(body, 'QCIISYS_QCIISYSALIAS') ?? '', settings: settingsFromXmlIn(body, QCII_SYS_FIELDS) });
  }
  const qciiSystem = qciiSystemList[0]?.settings ?? [];   // back-compat: first system's settings
  // MDC Systems (MDC_SYS_CMP) — shown on the XPR6550, one entry per system element. The scalar/enum/string +
  // HexU16 ID fields come from settingsFromXmlIn(body); the Revert Channel (MDCSYS_MDCEMGCYPERS) is an item ref
  // resolved from its TypeID (NONE → 0, SELECTED → 0xFFFF, else a channel ref) with options = None/Selected +
  // this codeplug's channels — mirroring the radio-read path (mdcSystemFromItems), scoped per element.
  const mdcRevertOptions: Array<[number, string]> = [[0, 'None'], [0x0000ffff, 'Selected']];
  for (const c of channels) mdcRevertOptions.push([((MOTOTRBO_CHANNEL_TYPE << 16) | ((c.itemId as number) & 0xffff)) >>> 0, (c.name as string) || `#${c.itemId}`]);
  const mdcSystemList: Array<{ itemId: number; name: string; settings: Array<Record<string, any>> }> = [];
  for (const { attrs, body } of elements(xml, 'MDC_SYS_CMP_TYPE')) {
    const settings = settingsFromXmlIn(body, MDC_SYS_FIELDS);
    const revert = settings.find((r) => r.name === 'MDCSYS_MDCEMGCYPERS');
    if (revert) {
      const m = body.match(/<MDCSYS_MDCEMGCYPERS([^>]*)>([^<]*)</);
      let refVal = 0;
      if (m) {
        const typeId = (m[1].match(/TypeID="([^"]*)"/) || ['', ''])[1];
        const id = parseInt(m[2], 10) || 0;
        if (typeId === 'SELECTED') refVal = 0x0000ffff;
        else if (typeId && typeId !== 'NONE') refVal = ((MOTOTRBO_CHANNEL_TYPE << 16) | (id & 0xffff)) >>> 0;
      }
      revert.value = refVal; revert.options = mdcRevertOptions;
    }
    mdcSystemList.push({ itemId: listId(attrs), name: g(body, 'MDCSYS_MDCSYSALIAS') ?? '', settings });
  }
  const mdcSystem = mdcSystemList[0]?.settings ?? [];   // back-compat: first system's settings
  const menu = settingsFromXml(MENU_FIELDS);

  // ── Control Buttons (CBP_CMP_TYPE): the 10 portable buttons' Short/Long feature + 2 press timers.
  // The two timers (RC_EMSHRTKEYDUR/RC_LONGKEYDUR) are plain ms ints; every button Short/Long is a
  // feature token resolved via CBP_ENUM_TOKENS to the code the renderer's BUTTON_ENUMS[lov] labels.
  const controlButtons: Array<Record<string, any>> = [];
  for (const f of CBP_FIELDS) {
    const raw = g(xml, f.name);
    if (raw == null) continue;
    let value: number | string;
    if (f.ftype === 'List') {
      if (raw in CBP_ENUM_TOKENS) value = CBP_ENUM_TOKENS[raw];
      else { gaps.push(`${f.name}: button feature "${raw}" not mapped`); value = raw; }
    } else {
      const n = parseFloat(raw);
      if (Number.isFinite(n)) value = n;
      else { value = raw; gaps.push(`${f.name}: non-numeric "${raw}" not mapped`); }
    }
    controlButtons.push({ name: f.name, label: f.label, ftype: f.ftype, lov: f.lov, value, min: f.min, max: f.max, step: f.step });
  }

  // ── Phone System (CNV_SYS_CMP_TYPE): same 7 fields the CPS renders. The `.ctb` stores LOGICAL
  // values (durations in ms, Access/Deaccess as the display digit string), so each imports directly —
  // no raw scaling and no Bch decode (those apply only to the on-radio ISH serialization).
  // Scope RC_DTMFPTM to the phone system block (CNV_SYS_CMP_TYPE): a radio-wide RC_DTMFPTM (500–4000 ms) also exists.
  const phoneXml = ((): string => { const a = xml.indexOf('<CNV_SYS_CMP_TYPE'); if (a < 0) return xml; const b = xml.indexOf('</CNV_SYS_CMP_TYPE>', a); return b < 0 ? xml.slice(a) : xml.slice(a, b); })();
  const phone: Array<Record<string, any>> =
    g(xml, 'CS_CNVSYSALIAS') == null && g(xml, 'DTPSYS_PGID') == null ? [] : [
      { name: 'CS_CNVSYSALIAS', label: 'System Name', ftype: 'String', value: g(xml, 'CS_CNVSYSALIAS') ?? '' },
      { name: 'DTPSYS_PGID', label: 'Gateway ID', ftype: 'Int', value: gi(xml, 'DTPSYS_PGID', 1), min: 1, max: 65535, step: 1 },
      { name: 'DTMFCLELL_ACCCODE', label: 'Access Code', ftype: 'String', value: g(xml, 'DTMFCLELL_ACCCODE') ?? '' },
      { name: 'DTMFCLELL_DEACCCODE', label: 'Deaccess Code', ftype: 'String', value: g(xml, 'DTMFCLELL_DEACCCODE') ?? '' },
      { name: 'DVSLELL_DGTDUR', label: 'TX Tone Duration (ms)', ftype: 'Int', value: gi(xml, 'DVSLELL_DGTDUR'), min: 40, max: 6400, step: 20 },
      { name: 'DVSLELL_ITDGTDL', label: 'TX Tone Interval (ms)', ftype: 'Int', value: gi(xml, 'DVSLELL_ITDGTDL'), min: 40, max: 6400, step: 20 },
      { name: 'DVSLELL_INITDL', label: 'Pretime (ms)', ftype: 'Int', value: gi(xml, 'DVSLELL_INITDL'), min: 0, max: 5100, step: 20 },
      // The .ctb serialises the phone-system Pause Duration under the tag RC_DTMFPTM (value in ms, e.g. 4000).
      { name: 'CS_DTMFPTM', label: 'Pause Duration (ms)', ftype: 'Int', value: gi(xml, 'CS_DTMFPTM') || gi(phoneXml, 'RC_DTMFPTM'), min: 500, max: 10000, step: 500 },
    ];

  // ── Network (NETSET): IPs are a clean dotted-quad element; ports/ids are u8/u16; one enum ──
  const network: Array<Record<string, any>> = [];
  for (const f of NETSET_FIELDS) {
    let value: number | string;
    if (f.kind === 'ip') value = g(xml, f.name) ?? '0.0.0.0';
    else if (f.kind === 'enum') { const m = SETTINGS_ENUM_TOKENS[f.name] ?? {}; const tok = g(xml, f.name); value = tok && tok in m ? m[tok] : 0; if (tok && !(tok in m)) gaps.push(`${f.name}: "${tok}" not mapped`); }
    else value = gi(xml, f.name);
    network.push({ name: f.name, label: f.label, kind: f.kind, editable: f.editable, min: f.min, max: f.max, value, options: f.options });
  }

  // ── radio identity ──
  const cs = xml;
  const radioName = g(cs, 'RC_RADIOALIAS') ?? '';
  const radioId = gi(cs, 'RC_SUBSCRIBERID');
  const language = g(cs, 'RC_LANGSELECT') ?? '';
  const password = g(cs, 'RC_CPPASSWORD') || null;

  // ── Device Information + feature entitlements (FEAT_DESCR_CMP_TYPE + CS_INFO_TYPE) ──
  // This is EXACTLY what the OEM CPS reads to decide which feature screens to show vs. gray out:
  // the radio's purchased-license capability flags. We expose them so Massi can gate Capacity Plus /
  // Roam the same way (a conventional radio has no Cap+ entitlement → the OEM disables those nodes).
  const fdBool = (n: string): boolean => (g(cs, n) ?? '0') === '1';
  const deviceInfo = {
    model: 'Motorola XPR 6550',
    modelType: g(cs, 'FD_MODELTYPE') ?? '',          // MIDTIER / etc.
    radioType: g(cs, 'FD_RADTYPE') ?? '',            // PORTABLE / MOBILE
    displayType: g(cs, 'FD_DISPTYPE') ?? '',         // TWOLINEDISPLAY / …
    fwVersion: g(cs, 'CS_FWVER') ?? '',
    fwId: g(cs, 'CS_FWID') ?? '',
    serial: g(cs, 'RS_SERIALNUM') ?? g(cs, 'RS_DEVICESERIALNUM') ?? '',   // OEM Device Info "Serial Number" (NOT CS_PHYSICALSERIALNUM, a 64-hex hash)
    flashcode: g(cs, 'FD_FLSHCODECHAR') ?? '',       // the entitlement flashcode
    maxZoneChannels: gi(cs, 'FD_MAXZNCHQTY'),
    maxConvChannels: gi(cs, 'FD_MAXCONVPERQTY'),
    // OEM Device Information extras (from the RADIO_SECURITY_INFO block, RS_*).
    tanapa: g(cs, 'RS_TANAPANUM') ?? '',             // Tanapa (kit) number, e.g. PMUE2355BA
    modelNumber: g(cs, 'RS_MODELNUM') ?? '',         // model number, e.g. H55QDH9LA1AN
    freqRange: (() => { const r = g(cs, 'RS_BANDFREQRGN'); const band = g(cs, 'RS_BANDSEL');
      if (!r) return ''; const [lo, hi] = r.split('-').map((x) => parseFloat(x));
      void band; // OEM shows the bare range, 6 decimals: "403.000000-470.000000"
      return Number.isFinite(lo) && Number.isFinite(hi) ? `${lo.toFixed(6)}-${hi.toFixed(6)}` : r; })(),
    codeplugVersion: g(cs, 'RS_SECVERS') ?? '',      // codeplug/security version, e.g. 13.02.01
    // Last Programmed = RI_LPG* (RAD_APP_INFO) — NOT RS_ORGPROG* (the original factory programming). OEM format.
    lastProgrammed: formatTrboDate(gi(cs, 'RI_LPGYEAR'), gi(cs, 'RI_LPGMONTH'), gi(cs, 'RI_LPGDAY'), gi(cs, 'RI_LPGHOUR'), gi(cs, 'RI_LPGMINUTES')),
    programSource: g(cs, 'RI_LPGSOURCE') ?? '',
    bootloaderVersion: g(cs, 'CS_BLVER') ?? '',
    // Device Features table (OEM "Codeplug Feature Set") — read the CFS_ nodes (value + Applicable attr) from the
    // LTD_CFS_CMP_TYPE block and build the exact OEM rows (applicable-only, in report order, DLL labels/status).
    // This is the real entitlement list the OEM shows under Device Information ▸ Device Features (IMG_0438);
    // it replaces the earlier FD_-flag approximation. Only present on a .ctb file (CFS lives in the feature
    // partition the live App_Partition read does not fetch — the renderer shows an honest note on a live read).
    deviceFeatures: buildDeviceFeatures(
      CFS_FEATURE_ORDER.map((name) => {
        const m = cs.match(new RegExp('<' + name + '\\b([^>]*)>([^<]*)</' + name + '>'));
        if (!m) return null;
        const appl = (m[1].match(/Applicable="([^"]*)"/) || [, ''])[1] as string;
        return { name, value: m[2], applicable: appl };
      }).filter((x): x is { name: string; value: string; applicable: string } => x != null),
    ),
    // (Legacy FD_-flag approximation kept only so the unused trboFeatures global stays typed; not rendered.)
    features: {
      conventional: fdBool('FD_CONVCAPBL'),
      ltr: fdBool('FD_LTRCAPBL'),                     // LTR trunking (Cap+ family on first-gen)
      capPlus: fdBool('FD_LTRCAPBL'),                 // no separate Cap+ flag on first-gen; LTR entitlement gates trunking
      enhancedPrivacy: fdBool('FD_ENHPRVCPB'),
      privacy: fdBool('FD_PRVCPB'),
      gps: fdBool('FD_GPSCPB'),
      oneTouch: fdBool('FD_OTCAPBL'),
      dtmf: fdBool('FD_DTMFCAPBL'),
      optionBoard: fdBool('FD_OBCPB'),
      bw20kHz: fdBool('FD_20KHZBWCPB'),
      mdcConv: fdBool('FD_MDCCONV'),
    },
  };

  return {
    ok: true, model: 'Motorola XPR 6550', channelCount: channels.length, password,
    radioName, radioId, language, deviceInfo,
    channels, contacts, zones, scanLists, rxGroups, capRxGroups, oneTouch, quickText, programKeys, mdcSystems, qciiSystems, telemetry, privacyKeys, rasKeys,
    settings, accessories, scan, digSig, digEmer, capPlusSystem, qciiSystem, mdcSystem, mdcSystemList, qciiSystemList, menu, network,
    controlButtons, phone,
    capVoice, capData, capSites, roam,
    importGaps: gaps,
  };
}
