// Pure UI — talks to the main process via the preload `radio` bridge.
export {};
import { BFF8HP_SETTINGS_SCHEMA } from '../codeplug/bff8hp.js';
import { DM32CsvContact, DM32_CSV_MAX_DEFAULT, dm32CsvToText, dm32CsvFromText } from '../codeplug/dm32_csvdb';
import { parseTleFile, type SatRow } from '../codeplug/anytone_sat_tle';
import { v1AddrBookToCsv, v1AddrBookFromCsv, AB_MAX as V1_AB_MAX, type V1AbContact } from '../codeplug/hd2v1_addrbook.js';
import { BUTTON_ENUMS } from '../codeplug/mototrbo_tables.js';
import { V1_SETTINGS } from '../codeplug/hd2v1_radio.js';  // V1 settings schema: render the OEM screens up front, before any Read  // per-button feature value lists (MOTOTRBO Control Buttons)

type Tone =
  | { type: 'off' }
  | { type: 'ctcss'; hz: number }
  | { type: 'dcsN'; code: number }
  | { type: 'dcsI'; code: number };

interface Channel {
  num: number; name: string; rxMHz: number; txMHz: number;
  modeCode: number; bwCode: number; pwCode: number;
  admit: number; tot: number; scanList: number; autoScan: boolean;
  freqStep: number; vox: boolean; voxLevel: number; talkaround: number;
  rxTone: Tone; txTone: Tone; squelch: number; scramble: boolean; companding: boolean;
  colorCode: number; slot: number; rxGroup: number; txContact: number; txContactType: number; txContactValid: boolean;
  dmrMode: number; radioId: number; rxAllColorCode: boolean; rxAllPrivateCall: boolean;
  encrypt: boolean; encryptType: number; encryptKey: number;
  gpsEnable: boolean; txGps: boolean; rxGps: boolean; gpsInterval: number;
  dtmfCallId: string; gpsContact: number; stunContact: number; wakeContact: number;
  loneWorker: boolean; powerFixed: boolean; tailElim: number; dtmfEnable: boolean; halfPower: boolean;
  emergencySystem: number; pttIdType: number; dtmfSystem: number; mixedMode: boolean; shiftDir: number; shiftFreq: number;
  idSetting?: number; dtmfSignal?: number; rxGroupMembers?: number[];   // HD2 V1-specific channel fields
  raw: string;
}
const PTTID_TYPES: [number, string][] = [[0, 'Off'], [1, 'Start (BOT)'], [2, 'End (EOT)'], [3, 'Both']];
const SHIFT_DIRS: [number, string][] = [[0, 'Off'], [1, '+ (up)'], [2, '− (down)']];
const TAILELIM: [number, string][] = [[0, '55°'], [1, '120°'], [2, '180°'], [3, '240°']]; // HD2 TailEliminationList (0=55, not Off)
const GPS_INTERVAL: [number, string][] = [[0, 'OFF'], ...Array.from({ length: 98 }, (_, i): [number, string] => [i + 1, `${(i + 1) * 10 + 20}s`])]; // OEM GpsInfoTxIntervalList (1 = 30s)
interface Zone { name: string; channels: number[]; raw?: string; hidden?: boolean }
interface RadioIdEntry { num: number; alias: string; id: number; raw?: string }
interface V1SettingField { key: string; label: string; off: number; kind: 'byte' | 'bits' | 'bool' | 'ascii' | 'sbyte' | 'bcd' | 'bcd16' | 'flag' | 'digits' | 'freq10' | 'freqle' | 'bcdfreq2' | 'melody'; bit?: number; shift?: number; mask?: number; len?: number; min?: number; max?: number; options?: [number, string][]; unit?: string; editable?: boolean; note?: string; group?: string; screen?: string; bias?: number; block?: number; scale?: number }
interface Contact { num: number; alias: string; callType: number; dmrId: number; city: string; state: string; country: string; raw?: string }
interface RxGroup { num: number; name: string; members: number[]; raw?: string } // members = 0-based contact indices
interface QuickText { num: number; text: string; raw?: string }
interface ScanList { num: number; name: string; channels: number[]; txMode: number; scanCond: number; hangTime: number; talkback: boolean; txChannel: number; priCh1: number; priCh2: number; priType1?: number; priType2?: number; scanMode: number; raw?: string;
  priSelect?: number; lookBackA?: number; lookBackB?: number; dropout?: number; dwell?: number; revert?: number }  // Anytone scan-list record fields
interface DmrBasic { defaultRadioId: number; txPreamble: number; groupCallHang: number; privateCallHang: number }
interface AlarmSys { num: number; name: string; alarmType: number; alarmMode: number; revertCh: number; toneMode: number; localAlarm: boolean; backgroundTx: boolean; duration: number; cycle: number; micTime: number; alarmInterval: number; raw?: string }
interface DtmfSys { num: number; name: string; codeLength: number; signaling: number; groupCode?: number; intermediateCode?: number; encodingEnable?: boolean; decodingEnable?: boolean; fastCalls?: string[]; raw?: string }
interface DtmfSetting { autoReset: number; codeDelay: number; stunMode: number; pttIdType: number; showAni: boolean; sideTone: boolean; callId: string; stunId: string; reviveId: string; bot: string; eot: string }
interface VfoScan { specifyTxCh: number; scanConditions: number; hangTime: number; talkback: boolean; startCond: number; scanMode: number; vhfStart: number; vhfEnd: number; uhfStart: number; uhfEnd: number }
interface FmSetting { vfoFreq: number; radioSwitch: boolean; radioDW: boolean; workMode: number; workCH: number }
// Vendor HD2 DTMFList option lists (from decompiled Retevis CPS, RetevisCps.Pages.HD2.DTMFList).
const DTMF_SIGNALING: [number, string][] = [[0, 'Code Squelch'], [1, 'Selective Call']];
const DTMF_INTERCODE: [number, string][] = [[0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6'], [7, '7'], [8, '8'], [9, '9'], [10, 'A'], [11, 'B'], [12, 'C'], [13, 'D'], [14, '*'], [15, '#']];
const DTMF_GROUPCODE: [number, string][] = [[0, 'None'], [1, 'A'], [2, 'B'], [3, 'C'], [4, 'D'], [5, '*'], [6, '#']];
// Code length: stored id 0..15 → 50..200 ms (vendor: for i=5..20, label=i*10, id=i-5).
const DTMF_CODELEN: [number, string][] = Array.from({ length: 16 }, (_, i): [number, string] => [i, String((i + 5) * 10)]);
// One Touch contact source (vendor ContactType): 0 优先联系人, 1 本地导入联系人.
// One Touch Call option lists — the REAL Retevis HD2 CPS values (HW-verified via capture, 2026-12-01).
const OT_CALLMODE: [number, string][] = [[255, 'None'], [0, 'Digital']];              // b0
const OT_CALLLISTTYPE: [number, string][] = [[255, 'None'], [0, 'Priority'], [1, 'Local']]; // b6
const OT_CALLTYPE: [number, string][] = [[255, 'None'], [0, 'Voice Call'], [1, 'Quick Text']]; // b1
// Region / sale area (vendor HD2 Info SaleAreaList: Region_US=0, Region_EU=1).
const REGION_LABELS: Record<number, string> = { 0: 'US', 1: 'EU' };
const ALARM_TYPES: [number, string][] = [[0, 'Siren'], [1, 'Regular'], [2, 'Silent'], [3, 'Silent & w/Voice']]; // AlarmTypeList
const ALARM_MODES: [number, string][] = [[0, 'Emergency Alarm'], [1, 'Emergency w/Call'], [2, 'Emergency Alarm & w/Call']]; // AlarmModeList
const ALARM_TONE: [number, string][] = [[0, 'Carrier Wave'], [1, 'CTCSS / DCS']]; // AlarmToneModeList
const ALARM_DURATION: [number, string][] = Array.from({ length: 6 }, (_, i): [number, string] => [i, `${(i + 1) * 5}`]); // AlarmDurationList: (i+1)*5
const ALARM_MIC: [number, string][] = Array.from({ length: 6 }, (_, i): [number, string] => [i, `${(i + 1) * 5}`]);       // AlarmMICTimeList
const ALARM_CYCLE: [number, string][] = [[0, 'Infinite'] as [number, string], ...Array.from({ length: 13 }, (_, i): [number, string] => [i + 1, `${(i + 1) * 5}`])]; // AlarmCycleList
const ALARM_INTERVAL: [number, string][] = Array.from({ length: 6 }, (_, i): [number, string] => [i, `${(i + 1) * 5}`]);     // AlarmIntervalList: (i+1)*5
const SCAN_HANG: [number, string][] = Array.from({ length: 16 }, (_, i): [number, string] => [i, `${i + 1}`]); // ScanHangTimeList: (i+1)
interface FmPreset { num: number; name: string; freqMHz: number; raw?: string }
interface OneTouch { num: number; enabled: boolean; callType: number; quickText: number; contact: number; contactType: number; raw?: string }
const CALL_TYPES: [number, string][] = [[0, 'Group Call'], [1, 'Private Call'], [2, 'All Call']];
interface EncKey { keyType: number; index: number; enabled: boolean; alias: string; keyHex: string; length: number; id: number; typeByte: number; raw: string; dirty?: boolean; }
const ENC_TYPE_NAMES = ['Basic', 'Enhanced', 'ARC4', 'AES128', 'AES256'];
const SETTING_NUMS = ['region', 'scanListEnable', 'squelch', 'batterySave', 'micGain', 'voxThreshold', 'voxDelay', 'backlightTime', 'brightness', 'batteryDelay', 'autoShutdown', 'keyPressTime', 'menuTimer', 'tailElimValue', 'topKeyShort', 'topKeyLong', 'side1Short', 'side1Long', 'side2Short', 'side2Long',
  'dateFormat', 'keyboardLock', 'timeZone', 'txAliasFormat', 'loneWorkerReminder', 'loneWorkerResponse',
  'aType', 'aZone', 'aCh', 'aPwrOn', 'aDisp', 'bType', 'bZone', 'bCh', 'bPwrOn', 'bDisp'] as const;
const SETTING_BOOLS = ['rogerBeep', 'keyBeep', 'voicePrompts', 'dmrTxBeep', 'fmTxBeep', 'nightMode', 'lowBatteryReminder', 'displayBatteryLevel', 'agc', 'smartVolume', 'screenLight', 'zoneNameDisplay', 'timeFormat12', 'batteryReport', 'autoKeyLock', 'bluetooth', 'tailElim',
  'doublePtt', 'missCallMenu', 'stunTx', 'stunWakeUp', 'rxAliasDisp', 'txWithAlias', 'isButtonLock'] as const;
const SETTING_STRS = ['pwdRead', 'pwdWrite', 'pwdPowerOn', 'machineId', 'machineName'] as const;
const SCAN_MODES = ['Carrier', 'Time', 'Search'];
const numRange = (a: number, b: number): [number, string][] => { const o: [number, string][] = []; for (let i = a; i <= b; i++) o.push([i, String(i)]); return o; };
// Authoritative HD2 programmable-key functions (decompiled RetevisCps.Pages.HD2.KeySetting: SkList1=long, SkList2=short)
// HD2 V3 key functions = OEM RetevisCps KeySetting SkList1 (long) / SkList2 (short), in OEM order with the OEM's English
// labels (captured from the real UI). Top Key lists = the same + "Alarm" (29); side keys never offer Alarm.
const KEYFUNC_LONG: [number, string][] = [
  [0, 'No Set'], [1, 'TX Power'], [2, 'Scan'], [3, 'FM Radio'], [4, 'Wake Up'], [5, 'Repeater/Talkaround'],
  [6, 'One Key1'], [7, 'One Key2'], [8, 'One Key3'], [9, 'One Key4'], [10, 'One Key5'], [11, 'One Key6'],
  [12, 'VOX'], [13, 'Radio Kill'], [14, 'TX Digital Deviation'], [15, 'Analog Monitor'],
  [16, '1000Hz'], [17, '1450Hz'], [18, '1750Hz'], [19, '2100Hz'],
  [20, 'Zone Plus'], [21, 'Zone Minus'], [22, 'DMR Slot'], [23, 'Promiscuous'], [24, 'Manu Dial'], [25, 'CH-Mode'],
  [37, 'BlueTooth'], [38, '0.5W Power'], [39, 'Alog Call'], [40, 'Voltage'], [34, 'NOAA'], [43, 'Freq Reversal'],
  [41, 'Key Beep'], [42, 'Encryption'],
];
const KEYFUNC_SHORT: [number, string][] = KEYFUNC_LONG.filter(([id]) => id < 14 || id >= 20); // SkList2 omits 14–19
const TKFUNC_LONG: [number, string][] = [...KEYFUNC_LONG, [29, 'Alarm']];
const TKFUNC_SHORT: [number, string][] = [...KEYFUNC_SHORT, [29, 'Alarm']];
// real option lists from the CPS where known, sensible ranges otherwise
const SETTING_OPTIONS: Record<string, [number, string][]> = {
  topKeyShort: TKFUNC_SHORT, side1Short: KEYFUNC_SHORT, side2Short: KEYFUNC_SHORT,
  topKeyLong: TKFUNC_LONG, side1Long: KEYFUNC_LONG, side2Long: KEYFUNC_LONG,
  // OEM RetevisCps HD2 Settings option lists (text + stored values; captured from the real UI + decompiled lists, 2026-12-19)
  squelch: numRange(0, 9),
  batterySave: [[0, '0(Off)'], [1, '1:1'], [2, '1:2'], [3, '1:3'], [4, '1:4']],
  scanMode: [[0, 'Carrier'], [1, 'Time'], [2, 'Search']],
  tailElimValue: [[0, '55HZ'], [1, '120°'], [2, '180°'], [3, '240°']],
  dateFormat: [[0, 'yyyy/mm/dd'], [1, 'dd/mm/yyyy'], [2, 'mm/dd/yyyy']],
  keyboardLock: [[1, 'Keyboard'], [5, 'KeyBoard+CH Lock'], [7, 'KeyBoard+Ch+PTT']],
  txAliasFormat: [[0, 'ISO 7Bit'], [1, 'ISO 8Bit'], [2, 'UTF-8'], [3, 'UTF-16']],
  timeZone: Array.from({ length: 25 }, (_, j): [number, string] => [j, `UTC ${j < 12 ? '' : '+'}${j - 12}:00`]),
  aType: [[0, 'Channel'], [1, 'VFO Frequency']], bType: [[0, 'Channel'], [1, 'VFO Frequency']],
  aPwrOn: [[0, 'Last Active Channel'], [1, 'Designated Channel']], bPwrOn: [[0, 'Last Active Channel'], [1, 'Designated Channel']],
  aDisp: [[0, 'Channel Frequency'], [2, 'Channel Name'], [1, 'Channel Number']], bDisp: [[0, 'Channel Frequency'], [2, 'Channel Name'], [1, 'Channel Number']],
  backlightTime: [[0, 'Always'], ...Array.from({ length: 40 }, (_, k): [number, string] => { const j = k + 1; return [j, `${j <= 20 ? j : 20 + (j - 20) * 5}s`]; })],
  brightness: numRange(1, 10),
  voxThreshold: numRange(0, 15),
  voxDelay: Array.from({ length: 10 }, (_, v): [number, string] => [v, `${(v + 1) * 0.5}s`.replace('.0s', 's')]),
  batteryDelay: Array.from({ length: 16 }, (_, v): [number, string] => [v, `${(v + 1) * 5}s`]),
  micGain: Array.from({ length: 21 }, (_, v): [number, string] => [v, `${v - 10}db`]),
  keyPressTime: numRange(0, 20),
  menuTimer: [[0, 'OFF'] as [number, string], ...Array.from({ length: 12 }, (_, i): [number, string] => [i + 1, `${(i + 1) * 5}s`])],
  loneWorkerReminder: numRange(1, 255), loneWorkerResponse: numRange(1, 255),
  region: numRange(0, 15),
};
// fill a <select> with options, guaranteeing the current value is present (so no-op preserves it)
function fillSelect(id: string, value: number, opts: [number, string][]) {
  const el = document.getElementById(id) as HTMLSelectElement | null; if (!el) return;
  const has = opts.some(([v]) => v === value);
  el.innerHTML = opts.map(([v, l]) => `<option value="${v}"${v === value ? ' selected' : ''}>${esc(l)}</option>`).join('') + (has ? '' : `<option value="${value}" selected>(${value})</option>`);
}
interface Settings {
  txRange: { vhf: [number, number]; uhf: [number, number] };
  rxRange: { vhf: [number, number]; uhf: [number, number] };
  scanMode: number;
  [k: string]: number | boolean | string | { vhf: [number, number]; uhf: [number, number] };
}
type SettingsEdit = Partial<Record<string, number | boolean | string | [number, number]>>;
declare global {
  interface Window {
    radio: {
      listPorts(): Promise<{ path: string; manufacturer: string; isRadio?: boolean }[]>;
      connect(path: string): Promise<{ ok: boolean; error?: string }>;
      disconnect(): Promise<{ ok: boolean }>;
      handshake(): Promise<{ ok: boolean; error?: string; sent?: string; received?: string; bytes?: number }>;
      read(): Promise<{ ok: boolean; error?: string; zoneFormat?: 'massios' | 'stock'; model?: string; versions?: { model: string; serial: string; firmware: string; hardware: string }; channelCount?: number; settings?: Settings; channels?: Channel[]; zones?: Zone[]; encryption?: EncKey[]; radioIds?: RadioIdEntry[]; contacts?: Contact[]; rxGroups?: RxGroup[]; quickText?: QuickText[]; fm?: FmPreset[]; oneTouch?: OneTouch[]; scans?: ScanList[]; dmrBasic?: DmrBasic; alarms?: AlarmSys[]; dtmf?: DtmfSys[] }>;
      applyEncryption(keys: EncKey[]): Promise<{ ok: boolean; error?: string; encryption?: EncKey[] }>;
      writeRadioIds(ids: RadioIdEntry[]): Promise<{ ok: boolean; error?: string; radioIds?: RadioIdEntry[]; contacts?: Contact[]; rxGroups?: RxGroup[]; quickText?: QuickText[]; fm?: FmPreset[]; oneTouch?: OneTouch[]; scans?: ScanList[]; dmrBasic?: DmrBasic; alarms?: AlarmSys[]; dtmf?: DtmfSys[] }>;
      writeZones(zones: Zone[]): Promise<{ ok: boolean; error?: string; zones?: Zone[] }>;
      readContacts(): Promise<{ ok: boolean; error?: string; contacts?: Contact[]; rxGroups?: RxGroup[]; quickText?: QuickText[]; fm?: FmPreset[]; oneTouch?: OneTouch[]; scans?: ScanList[]; dmrBasic?: DmrBasic; alarms?: AlarmSys[]; dtmf?: DtmfSys[] }>;
      writeContacts(contacts: Contact[]): Promise<{ ok: boolean; error?: string; contacts?: Contact[]; rxGroups?: RxGroup[]; quickText?: QuickText[]; fm?: FmPreset[]; oneTouch?: OneTouch[]; scans?: ScanList[]; dmrBasic?: DmrBasic; alarms?: AlarmSys[]; dtmf?: DtmfSys[] }>;
      readRxGroups(): Promise<{ ok: boolean; error?: string; rxGroups?: RxGroup[]; quickText?: QuickText[]; fm?: FmPreset[]; oneTouch?: OneTouch[]; scans?: ScanList[]; dmrBasic?: DmrBasic; alarms?: AlarmSys[]; dtmf?: DtmfSys[] }>;
      writeRxGroups(groups: RxGroup[]): Promise<{ ok: boolean; error?: string; rxGroups?: RxGroup[]; quickText?: QuickText[]; fm?: FmPreset[]; oneTouch?: OneTouch[]; scans?: ScanList[]; dmrBasic?: DmrBasic; alarms?: AlarmSys[]; dtmf?: DtmfSys[] }>;
      writeQuickText(items: QuickText[]): Promise<{ ok: boolean; error?: string; quickText?: QuickText[]; fm?: FmPreset[]; oneTouch?: OneTouch[]; scans?: ScanList[]; dmrBasic?: DmrBasic; alarms?: AlarmSys[]; dtmf?: DtmfSys[] }>;
      writeScans(items: ScanList[]): Promise<{ ok: boolean; error?: string; scans?: ScanList[]; dmrBasic?: DmrBasic; alarms?: AlarmSys[]; dtmf?: DtmfSys[] }>;
      writeDmrBasic(edit: DmrBasic): Promise<{ ok: boolean; error?: string; dmrBasic?: DmrBasic }>;
      writeDtmfSetting(edit: DtmfSetting): Promise<{ ok: boolean; error?: string; dtmfSetting?: DtmfSetting }>;
      writeVfoScan(edit: VfoScan): Promise<{ ok: boolean; error?: string; vfoScan?: VfoScan }>;
      writeFmSetting(edit: FmSetting): Promise<{ ok: boolean; error?: string; fmSetting?: FmSetting }>;
      readAddrBook(limit?: number, pwd?: string): Promise<{ ok: boolean; error?: string; total?: number; addrBook?: AddrBookEntry[] }>;
      writeAddrBook(contacts: AddrBookEntry[], pwd?: string): Promise<{ ok: boolean; error?: string; written?: number }>;
      writeAlarms(items: AlarmSys[]): Promise<{ ok: boolean; error?: string; alarms?: AlarmSys[] }>;
      writeDtmf(items: DtmfSys[]): Promise<{ ok: boolean; error?: string; dtmf?: DtmfSys[] }>;
      writeFm(items: FmPreset[]): Promise<{ ok: boolean; error?: string; fm?: FmPreset[] }>;
      writeOneTouch(items: OneTouch[]): Promise<{ ok: boolean; error?: string; oneTouch?: OneTouch[] }>;
      applySettings(edit: SettingsEdit): Promise<{ ok: boolean; error?: string; settings?: Settings }>;
      testMode?: boolean;
      readV1AddrBook(): Promise<{ ok: boolean; error?: string; contacts?: V1AbContact[] }>;
      writeV1AddrBook(contacts: V1AbContact[]): Promise<{ ok: boolean; error?: string; count?: number }>;
      writeChannels(edits: Channel[], vfos?: Channel[]): Promise<{ ok: boolean; error?: string; channels?: Channel[]; vfoChannels?: Channel[] }>;
      open(): Promise<{ ok: boolean; error?: string; zoneFormat?: 'massios' | 'stock'; model?: string; versions?: { model: string; serial: string; firmware: string; hardware: string }; channelCount?: number; settings?: Settings; channels?: Channel[]; zones?: Zone[]; encryption?: EncKey[]; radioIds?: RadioIdEntry[]; contacts?: Contact[]; rxGroups?: RxGroup[]; quickText?: QuickText[]; fm?: FmPreset[]; oneTouch?: OneTouch[]; scans?: ScanList[]; dmrBasic?: DmrBasic; alarms?: AlarmSys[]; dtmf?: DtmfSys[] }>;
      hd2Blank(): Promise<{ ok: boolean; error?: string; blank?: boolean; model?: string; versions?: { model: string; serial: string; firmware: string; hardware: string }; channelCount?: number; settings?: Settings; channels?: Channel[]; zones?: Zone[]; encryption?: EncKey[]; radioIds?: RadioIdEntry[]; contacts?: Contact[]; rxGroups?: RxGroup[]; quickText?: QuickText[]; fm?: FmPreset[]; oneTouch?: OneTouch[]; scans?: ScanList[]; dmrBasic?: DmrBasic; alarms?: AlarmSys[]; dtmf?: DtmfSys[] }>;
      openV1(): Promise<{ ok: boolean; error?: string; readOnly?: boolean; model?: string; channelCount?: number; channels?: Channel[] }>;
      saveV1Image(payload: Record<string, unknown>, saveAs: boolean): Promise<{ ok: boolean; error?: string; path?: string }>;
      writeV1Image(payload: Record<string, unknown>): Promise<{ ok: boolean; error?: string; chunksWritten?: number }>;
      saveV1(edits: Array<{ name: string; rxMHz: number; txMHz: number }>): Promise<{ ok: boolean; error?: string; path?: string; skipped?: string[] }>;
      readV1(): Promise<{ ok: boolean; error?: string; version?: string; channelCount?: number; channels?: Channel[]; radioIds?: RadioIdEntry[]; contacts?: Contact[]; zones?: Zone[]; quickText?: QuickText[]; oneKeyCall?: Array<{ num: number; mode: number; contactRef: number; callType: number; quickMsg: number }>; encryption?: { normal: Array<number | null>; enhanced: Array<string | null>; arc4: Array<string | null>; aes128: Array<string | null>; aes256: Array<string | null> }; dtmf?: V1DtmfData; fm?: V1FmData; vfos?: { a: Channel | null; b: Channel | null }; freqset?: { rxA: [number, number]; txA: [number, number]; rxB: [number, number]; txB: [number, number] } | null; radioInfo?: { model: string; serial: string; firmware: string; date: string }; v1Settings?: Record<string, number | string | boolean>; v1SettingsSchema?: V1SettingField[]; rxGroupLists?: Array<{ num: number; name: string; id: number; members: number[] }> }>;
      readBFF8HP(): Promise<{ ok: boolean; error?: string; model?: string; channelCount?: number; channels?: Array<Record<string, unknown>>; settings?: Record<string, number | boolean>; settingsSchema?: V1SettingField[]; dtmf?: { codes: string[]; ani: string; alarm: string }; vfos?: { a: any; b: any } }>;
      writeBFF8HP(payload: { channels?: Array<Record<string, unknown>>; settings?: Record<string, number | boolean>; dtmf?: { codes: string[]; ani: string; alarm: string }; vfos?: { a: any; b: any } }): Promise<{ ok: boolean; error?: string }>;
      readRT97(): Promise<{ ok: boolean; error?: string; model?: string; channelCount?: number; channels?: Array<Record<string, unknown>>; settings?: Record<string, number | boolean | string> }>;
      mototrboRead(): Promise<{ ok: boolean; error?: string; model?: string; channelCount?: number; password?: string | null;
        radioName?: string; radioId?: number; language?: string;
        channels?: Array<Record<string, unknown>>;
        contacts?: Array<{ itemId: number; kind: string; name: string; callId: number; callType: number }>;
        zones?: Array<{ name: string; zoneIndex: number; zoneType: number; isPool?: boolean; channelNumbers?: number[] }>;
        scanLists?: Array<{ name: string; memberCount: number; priority1: number; priority2: number }>;
        rxGroups?: Array<{ name: string; memberCount: number }>;
        settings?: Array<{ name: string; label: string; ftype: string; lov?: string; value: number | string }>;
        oneTouch?: Array<{ slot: number; callMode: number; callType: number; contactRef: number; textRef: number; channelRef?: number }>;
        quickText?: string[];
        network?: Array<{ name: string; label: string; kind: 'u8' | 'u16' | 'ip' | 'enum'; editable: boolean; min?: number; max?: number; value: number | string; options?: [number, string][] }>;
        menu?: Array<{ name: string; label: string; ftype: string; value: number | string }>;
        accessories?: Array<{ name: string; label: string; ftype: string; lov?: string; value: number | string; min?: number; max?: number; step?: number }>;
        controlButtons?: Array<{ name: string; label: string; ftype: string; lov?: string; value: number | string; min?: number; max?: number; step?: number }>;
        scan?: Array<{ name: string; label: string; ftype: string; lov?: string; value: number | string; min?: number; max?: number; step?: number }>;
        digSig?: Array<{ name: string; label: string; ftype: string; lov?: string; value: number | string; min?: number; max?: number; step?: number }>;
        digEmer?: Array<{ name: string; label: string; ftype: string; lov?: string; value: number | string; min?: number; max?: number; step?: number; options?: [number, string][] }>;
        phone?: Array<{ name: string; label: string; ftype: string; lov?: string; value: number | string; min?: number; max?: number; step?: number }> }>;
      openMototrboCtb(ctbPath?: string): Promise<{ ok: boolean; error?: string; source?: string; path?: string; model?: string; channelCount?: number; password?: string | null;
        radioName?: string; radioId?: number; language?: string;
        channels?: Array<Record<string, unknown>>;
        contacts?: Array<{ itemId: number; kind: string; name: string; callId: number; callType: number }>;
        zones?: Array<{ itemId: number; name: string; zoneIndex: number; zoneType: number; isPool?: boolean; channelNumbers?: number[] }>;
        scanLists?: Array<Record<string, unknown>>; rxGroups?: Array<Record<string, unknown>>;
        oneTouch?: Array<{ slot: number; callMode: number; callType: number; contactRef: number; textRef: number; channelRef?: number }>;
        quickText?: string[]; importGaps?: string[] }>;
      autoloadCtb(): Promise<{ path: string; view?: string }>;
      mototrboWrite(edited: any[], commit: boolean, settingsEdits?: Record<string, number | string>, networkEdits?: Record<string, number | string>, menuEdits?: Record<string, number | string>, accessoryEdits?: Record<string, number | string>, controlButtonEdits?: Record<string, number | string>, scanEdits?: Record<string, number | string>, digSigEdits?: Record<string, number | string>, digEmerEdits?: Record<string, number | string>, capPlusEdits?: Record<string, number | string>, qciiEdits?: Array<{ itemId: number; edits: Record<string, number | string> }>, mdcSysEdits?: Array<{ itemId: number; edits: Record<string, number | string> }>, phoneEdits?: Record<string, number | string>, telemetryEdits?: Array<{ itemId: number; desc?: string; ioConfig?: number; mode?: number; pulseMs?: number; targetVio?: number; channelRef?: number; callRef?: number; textRef?: number }>, zoneAssignEdits?: Array<{ zoneItemId: number; recordIds: number[] }>, zoneEdits?: Array<{ itemId: number; name: string }>, contactEdits?: Array<{ itemId: number; kind: string; name: string; callId: number; callType: number; anType?: number; mdcSysRef?: number; revertRef?: number; callFormat?: number; stripTones?: boolean; toneA?: number; toneB?: number; qciiSysRef?: number; ringType?: number; routeType?: number; callRxTone?: boolean; txMsgAlertTone?: number; phoneNumber?: string }>, listEdits?: { rxGroups?: Array<{ itemId: number; name: string; memberContactIds: number[] }>; capRxGroups?: Array<{ itemId: number; name: string; memberContactIds: number[] }>; scanLists?: Array<{ itemId: number; name: string; memberChannelIds: number[]; priority1: number; priority2: number; designatedTx: number; plType?: number; talkback?: boolean; channelMarker?: boolean; signalingHoldMs?: number; prioritySampleMs?: number }>; roam?: Array<{ itemId: number; name: string; memberChannelIds: number[]; rssi?: number }>; capVoice?: Array<{ itemId: number; name: string; memberChannelIds: number[] }>; capData?: Array<{ itemId: number; name: string; memberChannelIds: number[] }>; capSites?: Array<{ itemId: number; name: string; rssi?: number; sites: Array<{ letId: number; name: string; siteId: number; voiceRef: number; dataRef: number; rxGroupRef: number }> }> }, allowStructural?: boolean, privacyEdits?: Array<{ itemId: number; keyId: number; key: string; name: string }>, quickTextEdits?: string[], oneTouchEdits?: Array<{ slot: number; callMode: number; callType: number; contactRef: number; textRef: number; channelRef?: number }>, programKeyEdits?: Array<{ key: number; mode: number; contactRef: number }>, basicPrivacyIndex?: number, digEmerSysEdits?: Array<{ itemId: number; edits: Record<string, number | string> }>, systemOps?: { adds?: Array<{ kind: 'mdc' | 'qcii' | 'digemer'; name: string }>; dels?: Array<{ kind: 'mdc' | 'qcii' | 'digemer'; itemId: number }> }, zoneOrder?: number[]): Promise<{ ok: boolean; error?: string; written?: number; message?: string; needsStructuralConfirm?: boolean; creates?: number; deletes?: number; created?: number; deleted?: number }>;
      mototrboCloneSource(): Promise<{ ok: boolean; error?: string; source?: { name: string; id: number } | null; channels?: number; zones?: number; contacts?: number }>;
      mototrboClonePreview(name: string, id: number): Promise<{ ok: boolean; error?: string; before?: { name: string; id: number } | null; after?: { name: string; id: number } | null; creates?: number; overwrites?: number; deletes?: number; keptTargetKeySlots?: boolean }>;
      mototrboCloneWrite(): Promise<{ ok: boolean; error?: string; written?: number; created?: number; deleted?: number; message?: string; name?: string; id?: number }>;
      mototrboKeystoreGet(): Promise<{ ok: boolean; keys: Record<string, string> }>;
      mototrboKeystoreSave(entries: Array<{ keyId: number; key: string }>): Promise<{ ok: boolean; error?: string; keys?: Record<string, string> }>;
      mototrboLinkGet(): Promise<{ connectIp: string; known: string[] }>;
      mototrboLinkSet(ip: string): Promise<{ ok: boolean; error?: string; connectIp?: string; known?: string[] }>;
      mototrboHelp(): Promise<{ found: boolean; path: string | null; help: Record<string, { title: string; description: string; options?: Array<{ label: string; description: string }>; notes?: string[] }>; error?: string }>;
      writeRT97(payload: { channels?: Array<Record<string, unknown>>; settings?: Record<string, number | boolean | string> }): Promise<{ ok: boolean; error?: string }>;
      readDM32(): Promise<{ ok: boolean; error?: string; model?: string; firmware?: string; channelCount?: number; channels?: Array<Record<string, unknown>>; zones?: Array<Record<string, unknown>>; scanLists?: Array<Record<string, unknown>>; radioIds?: Array<Record<string, unknown>>; contacts?: Array<Record<string, unknown>>; quickText?: Array<Record<string, unknown>>; rxGroups?: Array<Record<string, unknown>>; settings?: Record<string, string | number | boolean>; settingsSchema?: V1SettingField[]; vfoA?: Record<string, unknown>; vfoB?: Record<string, unknown>; roamChannels?: Array<Record<string, unknown>>; records?: Record<string, Array<Record<string, unknown>>>; recScreens?: any[]; blank?: boolean; extras?: Record<string, string[]> }>;
      openDM32(): Promise<{ ok: boolean; error?: string; path?: string; model?: string; firmware?: string; channelCount?: number; channels?: Array<Record<string, unknown>>; zones?: Array<Record<string, unknown>>; scanLists?: Array<Record<string, unknown>>; radioIds?: Array<Record<string, unknown>>; contacts?: Array<Record<string, unknown>>; quickText?: Array<Record<string, unknown>>; rxGroups?: Array<Record<string, unknown>>; settings?: Record<string, string | number | boolean>; settingsSchema?: V1SettingField[]; vfoA?: Record<string, unknown>; vfoB?: Record<string, unknown>; roamChannels?: Array<Record<string, unknown>>; records?: Record<string, Array<Record<string, unknown>>>; recScreens?: any[]; blank?: boolean; extras?: Record<string, string[]> }>;
      dm32Blank(): Promise<{ ok: boolean; error?: string; model?: string; firmware?: string; channelCount?: number; channels?: Array<Record<string, unknown>>; zones?: Array<Record<string, unknown>>; scanLists?: Array<Record<string, unknown>>; radioIds?: Array<Record<string, unknown>>; contacts?: Array<Record<string, unknown>>; quickText?: Array<Record<string, unknown>>; rxGroups?: Array<Record<string, unknown>>; settings?: Record<string, string | number | boolean>; settingsSchema?: V1SettingField[]; vfoA?: Record<string, unknown>; vfoB?: Record<string, unknown>; roamChannels?: Array<Record<string, unknown>>; records?: Record<string, Array<Record<string, unknown>>>; recScreens?: any[]; blank?: boolean; extras?: Record<string, string[]> }>;
      saveDM32(payload: { channels?: Array<Record<string, unknown>>; zones?: Array<Record<string, unknown>>; scanLists?: Array<Record<string, unknown>>; radioIds?: Array<Record<string, unknown>>; contacts?: Array<Record<string, unknown>>; quickText?: Array<Record<string, unknown>>; rxGroups?: Array<Record<string, unknown>>; settings?: Record<string, string | number | boolean>; vfoA?: Record<string, unknown>; vfoB?: Record<string, unknown> }): Promise<{ ok: boolean; error?: string; path?: string; changed?: number }>;
      reopenDM32(path: string): Promise<{ ok: boolean; error?: string; path?: string; [k: string]: unknown }>;
      writeDM32(payload: { channels?: Array<Record<string, unknown>>; zones?: Array<Record<string, unknown>>; scanLists?: Array<Record<string, unknown>>; radioIds?: Array<Record<string, unknown>>; contacts?: Array<Record<string, unknown>>; quickText?: Array<Record<string, unknown>>; rxGroups?: Array<Record<string, unknown>>; settings?: Record<string, string | number | boolean>; vfoA?: Record<string, unknown>; vfoB?: Record<string, unknown> }): Promise<{ ok: boolean; error?: string; wrote?: number }>;
      readAnytoneUserDb(): Promise<{ ok: boolean; error?: string; users?: any[] }>;
      exportAnytoneCsv(files: string[], users?: any[]): Promise<{ ok: boolean; error?: string; dir?: string; wrote?: number }>;
      importAnytoneCsv(): Promise<any>;
      anytonePicture(op: 'read' | 'write', which: string, data?: number[]): Promise<{ ok: boolean; error?: string; data?: number[] }>;
      anytoneSatellites(rows: any[]): Promise<{ ok: boolean; error?: string; written?: number }>;
      writeAnytoneUserDb(users: any[]): Promise<{ ok: boolean; error?: string; blocks?: number; count?: number }>;
      readAnytone(): Promise<{ ok: boolean; error?: string; model?: string; firmware?: string; fwTested?: boolean; fwNote?: string; channelCount?: number; channels?: Array<Record<string, unknown>>; contacts?: Array<Record<string, unknown>>; radioIds?: Array<Record<string, unknown>>; zones?: Array<Record<string, unknown>>; groupLists?: Array<Record<string, unknown>>; scanLists?: Array<Record<string, unknown>>; settings?: Record<string, number | boolean | string>; settingsSchema?: V1SettingField[]; dtmf?: Array<Record<string, unknown>>; twoTone?: Array<Record<string, unknown>>; fiveTone?: Array<Record<string, unknown>>; roamCh?: Array<Record<string, unknown>>; roamZone?: Array<Record<string, unknown>>; encKeys?: Array<Record<string, unknown>>; basicEncCodes?: string[]; aprs?: Record<string, unknown>; fmChannels?: Array<Record<string, unknown>>; fmVfoMHz?: number; dtmfSettings?: Record<string, unknown>; twoToneSettings?: Record<string, unknown>; fiveToneSettings?: Record<string, unknown>; offsetFreqs?: number[]; hotKeys?: Array<Record<string, unknown>>; sms?: Array<Record<string, unknown>>; statusMsgs?: string[]; alarm?: Record<string, unknown> }>;
      openAnytoneRdt(): Promise<{ ok: boolean; error?: string; source?: string; path?: string; model?: string; firmware?: string; channelCount?: number; channels?: Array<Record<string, unknown>>; contacts?: Array<Record<string, unknown>>; radioIds?: Array<Record<string, unknown>>; zones?: Array<Record<string, unknown>>; groupLists?: Array<Record<string, unknown>>; scanLists?: Array<Record<string, unknown>>; settings?: Record<string, number | boolean | string>; settingsSchema?: V1SettingField[] }>;
      writeAnytone(payload: { channels?: Array<Record<string, unknown>>; contacts?: Array<Record<string, unknown>>; radioIds?: Array<Record<string, unknown>>; zones?: Array<Record<string, unknown>>; groupLists?: Array<Record<string, unknown>>; scanLists?: Array<Record<string, unknown>>; settings?: Record<string, number | boolean | string>; dtmf?: Array<Record<string, unknown>>; twoTone?: Array<Record<string, unknown>>; fiveTone?: Array<Record<string, unknown>>; aprs?: Record<string, unknown>; roamCh?: Array<Record<string, unknown>> }): Promise<{ ok: boolean; error?: string; wrote?: number; warnings?: string[] }>;
      writeV1(payload: { channels?: Array<Record<string, unknown>>; radioIds?: Array<Record<string, unknown>>; contacts?: Array<Record<string, unknown>>; settings?: Record<string, number | string | boolean>; zones?: Array<Record<string, unknown>>; rxGroupLists?: Array<Record<string, unknown>>; quickText?: Array<Record<string, unknown>>; oneKeyCall?: Array<Record<string, unknown>>; enc?: Record<string, Array<number | string | null>>; dtmf?: V1DtmfData; fm?: V1FmData; vfos?: { a?: Channel | null; b?: Channel | null }; freqset?: typeof v1Fs }): Promise<{ ok: boolean; error?: string; chunksWritten?: number }>;
      save(): Promise<{ ok: boolean; error?: string; path?: string }>;
      fwPickBase(): Promise<{ ok: boolean; error?: string; path?: string; name?: string; powerOnTone?: boolean }>;
      fwSavePatched(patch: { bootImage?: string; powerOnTone?: boolean; zone32?: boolean }): Promise<{ ok: boolean; error?: string; path?: string }>;
      zoneSetFormat(massiOS: boolean): Promise<{ ok: boolean }>;
      checkUpdate(): Promise<{ current: string; latest?: string; newer: boolean; url: string; error?: string }>;
      about(): Promise<{ ok: boolean }>;
      fwDfuProbe(): Promise<{ ok: boolean; error?: string; responded?: boolean; knock?: string; link?: string; info?: string; infoAscii?: string; menu?: string }>;
      fwFlash(patch: { bootImage?: string; powerOnTone?: boolean; zone32?: boolean }): Promise<{ ok: boolean; error?: string; log?: string[] }>;
      dm32CsvRead(): Promise<{ ok: boolean; error?: string; contacts?: DM32CsvContact[]; max?: number }>;
      dm32CsvWrite(list: DM32CsvContact[]): Promise<{ ok: boolean; error?: string; pages?: number; max?: number }>;
      dm32Schema(): Promise<{ ok: boolean; settingsSchema?: any[]; recScreens?: any[] }>;
      anytoneSchema(gd: boolean): Promise<{ ok: boolean; settingsSchema?: any[] }>;
      dm32Info(): Promise<{ ok: boolean; error?: string; info?: Record<string, string> }>;
      picOpenBin(): Promise<{ ok: boolean; error?: string; path?: string; bytes?: number; data?: string }>;
      picSaveBin(b64: string): Promise<{ ok: boolean; error?: string; path?: string }>;
      readV1Logo(): Promise<{ ok: boolean; error?: string; data?: string; bytes?: number; blockOffset?: number; candidates?: Array<{ block: number; ff: number; zero: number; distinct: number; ok: boolean }> }>;
      writeV1Logo(b64: string): Promise<{ ok: boolean; error?: string }>;
      onProgress(cb: (p: { phase: string; done: number; total: number }) => void): void;
    };
  }
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const setCount = (id: string, val: string | number) => { const e = document.getElementById(id); if (e) e.textContent = String(val); };
const g = (id: string) => $<HTMLInputElement>(id);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
// Global read/write BUSY-LOCK: a transparent full-screen overlay blocks ALL clicks (nav, buttons,
// inputs, radio selector) during any serial transfer, for every radio. Cleared automatically whenever a
// transfer resolves to a terminal status (ok/bad) — covers success AND every error/early-return path.
let _busy = false;
function setBusy(on: boolean): void {
  _busy = on;
  const el = document.getElementById('busyLock'); if (el) el.hidden = !on;
  const rs = document.getElementById('radioModel') as HTMLSelectElement | null; if (rs) rs.disabled = on;
  if (on) {  // reset the overlay message/bar at the start of each transfer
    const bm = document.getElementById('busyMsg'); if (bm) bm.textContent = '⏳ Transferring to/from the radio…';
    const bar = document.getElementById('busyBar'); if (bar) bar.hidden = true;
    const fill = document.getElementById('busyBarFill'); if (fill) (fill as HTMLElement).style.width = '0%';
  }
}
function isBusy(): boolean { return _busy; }
const setStatus = (k: 'ok' | 'bad' | 'idle', t: string) => { const e = $('status'); e.className = k; e.textContent = t; if (k !== 'idle') setBusy(false); };

// ---- enum tables (match the Retevis CPS) ----
const ANALOG_CTYPES: Record<number, string> = { 1: 'MDC Group Call', 2: 'MDC Private Call', 3: 'Analog All System Call' };
// Capacity Plus Calls call type (CAPPLUSUCL_CALLTYPE_Lov) — read-only in the OEM, shown for reference.
const CAPPLUS_CTYPES: Record<number, string> = { 1: 'Group Call', 2: 'Private Call', 3: 'All System Call', 4: 'Dispatcher', 5: 'PC' };
const SCAN_PL_TYPES: Record<number, string> = { 0: 'Disabled', 1: 'Non-Priority Channel', 2: 'Priority Channel', 3: 'Priority and Non-Priority Channel' };
// Per-digital-contact enums (DU_RINGTYPE_Lov / DU_ROUTETYPE_Lov / DU_TXTMSGALTTNTP_Lov).
const CT_RING: Record<number, string> = { 0: 'No Style', 1: 'Ringer 1', 2: 'Ringer 2', 3: 'Ringer 3', 4: 'Ringer 4', 5: 'Ringer 5', 6: 'Ringer 6', 7: 'Ringer 7', 8: 'Ringer 8', 9: 'Ringer 9', 10: 'Ringer 10' };
const CT_ROUTE: Record<number, string> = { 0: 'Regular', 1: 'Option Board', 2: 'Non-IP Peripheral', 3: 'Broadcast' };
const CT_TXTALERT: Record<number, string> = { 0: 'Momentary', 1: 'Repetitive' };
const MODES: [number, string][] = [[0, 'Analog'], [1, 'Digital']];
// HD2 V3 value→label tables = the decompiled OEM RetevisCps (ChannelItems / HD2 pages), byte fields per HD2_Channel ByteField.
// (2026-12-19 audit: several old labels named the wrong stored value — e.g. bwCode 3 shown as "12.5 kHz", OEM = 25KHz.)
const BWS: [number, string][] = [[1, '12.5KHz'], [3, '25KHz']];   // byte15 b0-1 (OEM BandWidthList)
const PWS: [number, string][] = [[0, 'Extra Low'], [1, 'Low'], [2, 'Middle'], [3, 'High']];   // byte15 b2-3 (OEM PowerELLMHList)
// V1 (C7000) radio has four TX power levels (Extra Low / Low / Mid / High) with its own encoding.
const V1_PWS: [number, string][] = [[0, 'Extra Low'], [1, 'Low'], [2, 'Mid'], [3, 'High']];
// HD2 V1 Time-Out Timer: byte 0 = Endless, byte N = N*15 s (15..600). Verified on HW (byte 2 = 30 s).
const V1_TOT_OPTS: [number, string][] = [[0, 'Endless'], ...Array.from({ length: 40 }, (_, i) => [i + 1, `${(i + 1) * 15} s`] as [number, string])];
// BF-F8HP (UV-5R) tri-power + simple analog bandwidth.
const BF_PWS: [number, string][] = [[0, 'High'], [1, 'Mid'], [2, 'Low']];
const BF_BWS: [number, string][] = [[0, 'Narrow'], [1, 'Wide']];
const BF_PTTID: [number, string][] = [[0, 'Off'], [1, 'BOT'], [2, 'EOT'], [3, 'Both']];  // uv5r.py PTTID_LIST
const BF_SCODE: [number, string][] = Array.from({ length: 15 }, (_, i) => [i, String(i + 1)]);  // S-CODE 1-15 (field 0→code 1)
// Baofeng DM-32UV: power 0 Low/1 Mid/2 High; bandwidth narrow/wide.
const DM32_PWS: [number, string][] = [[0, 'Low'], [1, 'Middle'], [2, 'High']];   // OEM CPS 1.45 channel dialog
const DM32_BWS: [number, string][] = [[0, '12.5KHz'], [1, '25KHz']];   // OEM CPS 1.45 channel dialog
// Retevis RT97S repeater: power Low(5W)/High(10W); bandwidth wide/narrow.
const RT97_PWS: [number, string][] = [[0, 'Low'], [1, 'High']];          // OEM RetevisCps RT97 ChannelPowerList
const RT97_BWS: [number, string][] = [[1, '12.5KHz'], [0, '25KHz']];         // OEM BandWidthList (this order)
// RT97S settings schema (schema-driven settings page, shared renderer). This is the ENTIRE OEM
// RetevisCps RT97 Setting page — 7 fields, nothing else (a GMRS repeater has no mic/VOX/DMR/battery/
// display/Bluetooth). Dropdown option lists mirror the OEM exactly:
//   RelayTailDelay = OFF + 1..9,  SquelchLevel = 0..9,  KeyLock = Manual/Auto (手动/自动).
const RT97_SQUELCH_OPTS: [number, string][] = Array.from({ length: 10 }, (_, i) => [i, String(i)]);
const RT97_RELAY_OPTS: [number, string][] = [[0, 'OFF'], ...Array.from({ length: 9 }, (_, i) => [i + 1, String(i + 1)] as [number, string])];
const RT97_KEYLOCK_OPTS: [number, string][] = [[0, 'Manual'], [1, 'Auto']];
// RT97S GMRS repeater fixed channel frequencies: the repeater RECEIVES on the 467 MHz inputs and
// TRANSMITS on the 462 MHz outputs (−5 MHz). These are the only valid GMRS repeater pairs, so the
// channel editor restricts RX/TX to them (dropdowns) and the factory reset builds from them.
const GMRS_RPT_RX: number[] = [467.5500, 467.5750, 467.6000, 467.6250, 467.6500, 467.6750, 467.7000, 467.7250];
const GMRS_RPT_TX: number[] = GMRS_RPT_RX.map((f) => +(f - 5).toFixed(4));
const RT97_SETTINGS_SCHEMA: V1SettingField[] = [
  { group: 'Repeater', key: 'transit', label: 'Transit (Repeat) Function', off: 0, kind: 'bool', editable: true, note: 'Off disables repeating' },
  { group: 'Repeater', key: 'relayDelay', label: 'Relay Delay', off: 0, kind: 'byte', options: RT97_RELAY_OPTS, editable: true },
  { group: 'Repeater', key: 'tail', label: 'Tail Tone Eliminate', off: 0, kind: 'bool', editable: true },
  { group: 'Options', key: 'squelch', label: 'Squelch Level', off: 0, kind: 'byte', options: RT97_SQUELCH_OPTS, editable: true },
  { group: 'Options', key: 'keylock', label: 'Key Lock', off: 0, kind: 'byte', options: RT97_KEYLOCK_OPTS, editable: true },
  { group: 'Embedded Message', key: 'embed1', label: 'Embedded Text 1', off: 0, kind: 'ascii', len: 16, editable: true },
  { group: 'Embedded Message', key: 'embed2', label: 'Embedded Text 2', off: 0, kind: 'ascii', len: 16, editable: true },
];
// Anytone D878/GD-AT10G: power 0 Low/1 Mid/2 High/3 Turbo; bandwidth 0=12.5k/1=25k.
const ANY_PWS: [number, string][] = [[0, 'Low'], [1, 'Mid'], [2, 'High'], [3, 'Turbo']];
const ANY_BWS: [number, string][] = [[0, '12.5 kHz'], [1, '25 kHz']];
const ANY_MODES: [number, string][] = [[0, 'A-Analog'], [1, 'D-Digital'], [2, 'A+D TX A'], [3, 'D+A TX D']];
const ADMITS: [number, string][] = [[0, 'Always'], [1, 'Channel Free'], [2, 'Color Code'], [3, 'Prohibit TX']];        // digital (OEM LaunchPermissions)
const ADMITS_ANA: [number, string][] = [[0, 'Always'], [1, 'Channel Free'], [2, 'Code Match'], [3, 'Prohibit TX']];   // analog — same byte29 b6-7
const SLOTS: [number, string][] = [[0, 'Slot 1'], [1, 'Slot 2']];
const ENCTYPES: [number, string][] = [[1, 'Normal'], [2, 'ARC4'], [3, 'AES128'], [4, 'AES256']];   // byte43 b0-3 (OEM EncryptType)
const STEPS: [number, string][] = [[0, '2.5'], [1, '5'], [2, '6.25'], [3, '10'], [4, '12.5'], [5, '20'], [6, '25'], [7, '50']];
const HD2_STEP: [number, string][] = [[0, '2.5K'], [1, '5K'], [2, '6.25K'], [3, '10K'], [4, '12.5K'], [5, '20K'], [6, '25K'], [7, '30K'], [8, '50K']];   // byte31 b4-7 (OEM VFOFreStepList) // HD2 channel VFO step (byte31 b4-7; CPS "VFO Step Fre", default 2.5K)
const CONTACT_TYPES: [number, string][] = [[0, 'Group Call'], [1, 'Private Call']];
// HD2 channel "TX Contact Name Type" (TxContactType bit19): 0=Priority Contacts, 1=Normal/Address-Book Contacts (per decompiled CPS).
const TXCONTACT_NAMETYPE: [number, string][] = [[0, 'Priority Contacts'], [1, 'Normal Contacts']];
const DMR_MODES: [number, string][] = [[0, 'Simplex'], [1, 'Repeater'], [2, 'Double Slot']];
const TALKAROUND: [number, string][] = [[0, 'OFF'], [1, 'Freq Reversal'], [2, 'Talk Around']];   // byte30 b3-4 (OEM IsOffline_ReversalEnable)
const CTCSS_HZ = [67.0, 69.3, 71.9, 74.4, 77.0, 79.7, 82.5, 85.4, 88.5, 91.5, 94.8, 97.4, 100.0, 103.5, 107.2, 110.9, 114.8, 118.8, 123.0, 127.3, 131.8, 136.5, 141.3, 146.2, 151.4, 156.7, 159.8, 162.2, 165.5, 167.9, 171.3, 173.8, 177.3, 179.9, 183.5, 186.2, 189.9, 192.8, 196.6, 199.5, 203.5, 206.5, 210.7, 218.1, 225.7, 229.1, 233.6, 241.8, 250.3, 254.1];
const DCS_CODES = [23, 25, 26, 31, 32, 36, 43, 47, 51, 53, 54, 65, 71, 72, 73, 74, 114, 115, 116, 122, 125, 131, 132, 134, 143, 145, 152, 155, 156, 162, 165, 172, 174, 205, 212, 223, 225, 226, 243, 244, 245, 246, 251, 252, 255, 261, 263, 265, 266, 271, 274, 306, 311, 315, 325, 331, 332, 343, 346, 351, 356, 364, 365, 371, 411, 412, 413, 423, 431, 432, 445, 446, 452, 454, 455, 462, 464, 465, 466, 503, 506, 516, 523, 526, 532, 546, 565, 606, 612, 624, 627, 631, 632, 654, 662, 664, 703, 712, 723, 731, 732, 734, 743, 754];

const label = (list: [number, string][], v: number) => (list.find(([n]) => n === v)?.[1]) ?? String(v);
const opts = (list: [number, string][], v: number) => list.map(([val, lab]) => `<option value="${val}"${val === v ? ' selected' : ''}>${esc(lab)}</option>`).join('');
const toneValue = (t: Tone): string => t.type === 'off' ? 'off' : t.type === 'ctcss' ? 'c' + t.hz : (t.type === 'dcsN' ? 'n' : 'i') + t.code;
const toneLabel = (t: Tone): string => t.type === 'off' ? 'Off' : t.type === 'ctcss' ? t.hz.toFixed(1) : 'D' + String(t.code).padStart(3, '0') + (t.type === 'dcsN' ? 'N' : 'I');
function parseTone(v: string): Tone {
  if (v === 'off' || !v) return { type: 'off' };
  const k = v[0], n = parseFloat(v.slice(1));
  if (k === 'c') return { type: 'ctcss', hz: n };
  if (k === 'n') return { type: 'dcsN', code: n };
  return { type: 'dcsI', code: n };
}
function toneOptions(sel: Tone, offLabel = 'Off'): string {
  const selV = toneValue(sel);
  let h = `<option value="off"${selV === 'off' ? ' selected' : ''}>${offLabel}</option>`;
  h += '<optgroup label="CTCSS">' + CTCSS_HZ.map((hz) => `<option value="c${hz}"${selV === 'c' + hz ? ' selected' : ''}>${hz.toFixed(1)}</option>`).join('') + '</optgroup>';
  const d3 = (c: number) => 'D' + String(c).padStart(3, '0');
  h += '<optgroup label="DCS-N">' + DCS_CODES.map((c) => `<option value="n${c}"${selV === 'n' + c ? ' selected' : ''}>${d3(c)}N</option>`).join('') + '</optgroup>';
  h += '<optgroup label="DCS-I">' + DCS_CODES.map((c) => `<option value="i${c}"${selV === 'i' + c ? ' selected' : ''}>${d3(c)}I</option>`).join('') + '</optgroup>';
  return h;
}

// ---- collapsible cards ----
document.querySelectorAll<HTMLElement>('fieldset.collapsible > legend').forEach((lg) =>
  lg.addEventListener('click', () => lg.parentElement!.classList.toggle('collapsed')));

// ---- sidebar navigation ----
function selectView(view: string) {
  document.querySelectorAll('.navitem').forEach((n) => n.classList.remove('active'));
  // the same data-view exists in BOTH nav trees (V1 + V3); mark every match active so the visible one lights up
  document.querySelectorAll<HTMLElement>(`.navitem[data-view="${view}"]`).forEach((item) => {
    item.classList.add('active');
    const sub = item.closest<HTMLElement>('.navsub'); // open its group if collapsed
    if (sub) sub.classList.remove('collapsed');
  });
  document.querySelectorAll<HTMLElement>('main.content section').forEach((s) => (s.hidden = s.id !== 'view-' + view));
  // OEM DM-32 CPS: clicking VFO A / VFO B opens the VFO dialog straight away (no intermediate table).
  if (!dm32Mode) { dmOwnOff('view-info'); dmOwnOff('view-dm-onekey'); }
  if (view === 'dm-csv' && dm32Mode) renderDM32Csv();   // settings-style page: controls up front, before any Read
  if (dm32Mode) { const pg: Record<string, () => void> = { info: renderDM32Info, 'dm-onekey': renderDM32OneKey, 'dm-emergency': renderDM32Emergency, 'dm-encrypt': renderDM32Encrypt, 'dm-analogcontacts': renderDM32AnalogContacts, 'dm-roamzone': renderDM32RoamZones, 'dm-roamchan': renderDM32RoamChannels }; pg[view]?.(); }
  if ((view === 'dm-vfoa' || view === 'dm-vfob') && dm32Mode) setTimeout(() => openVfoModal(view === 'dm-vfoa' ? 'A' : 'B'), 0);
  if (view === 'chanpool') {
    // OEM Channels ▸ Channel Pool: the pool is Massi's isPool zone — show the Zone List and auto-select it.
    document.querySelectorAll<HTMLElement>('main.content section').forEach((s) => (s.hidden = s.id !== 'view-zones'));
    const poolIdx = trboZones.findIndex((z) => z.isPool);
    if (poolIdx >= 0) { const row = document.querySelector(`#znlist [data-trbo-zone="${poolIdx}"]`) as HTMLElement | null; row?.click(); }
  }
  if (view === 'rxgroups') { if (trboIsMode()) renderTrboRxGroups(trboRxGroups); else renderRxGroups(); }   // refresh grid for this radio
  if (view === 'contacts' && trboIsMode()) renderTrboContacts(trboContacts);   // MOTOTRBO: re-render with the active typed filter
  if (view === 'trbo-security') renderTrboSecurity();
  if (view === 'channels') {   // leaving/re-entering while the inline MOTOTRBO channel page was open: restore the grid
    const cp = document.getElementById('trboChPage');
    if (cp && !cp.hidden) { cp.hidden = true; cp.innerHTML = ''; trboDraftIdx = -1; }
    document.getElementById('view-channels')?.classList.remove('trbo-chopen');
    const gw = document.getElementById('chGrid')?.closest('.gridwrap') as HTMLElement | null;
    if (gw) gw.hidden = false;
    const tb = document.querySelector('#view-channels .toolbar') as HTMLElement | null;
    if (tb) tb.style.display = '';
  }
}
// Codeplug file extension per radio: the DM-32 reads/writes .data; the HD2/others use .json.
function codeplugExt(): string { return currentRadioModel() === 'dm32' ? '.data' : '.json'; }
document.querySelectorAll<HTMLElement>('.navitem').forEach((item) =>
  item.addEventListener('click', () => {
    if (item.dataset.view) selectView(item.dataset.view);
    // OEM pages that combine a list with its settings (5Tone / 2Tone Setting): show the companion section too
    if (item.dataset.also) { const sec = document.getElementById('view-' + item.dataset.also); if (sec) sec.hidden = false; }
    // OEM Encryption Code / AES / ARC4 are three tree nodes → one editor with the matching view
    if (item.dataset.anyenc) { anyEncView = item.dataset.anyenc as EncView; const sel = document.getElementById('anyEncType') as HTMLSelectElement | null; if (sel) sel.value = anyEncView; renderAnytoneEnc();
      document.querySelectorAll('.navitem').forEach((n) => n.classList.remove('active')); item.classList.add('active'); }
    if (item.dataset.view && /^any(LocalInfo|GpsRoam|MasterId|DigContacts|Friends)$/.test(item.dataset.view)) renderAnyNewPage(item.dataset.view);
  }));

// MOTOTRBO typed Contacts / RX-Group sub-nodes (mirror the OEM tree: Contacts → MDC/Quik-Call II/Digital/
// Capacity Plus/Phone; RX Group Lists → Digital/Capacity Plus). Each node shows the same view filtered to its
// kind. The generic handler above already ran selectView (lighting up every same-view node); this corrects the
// active mark to the clicked node only, sets the kind filter, and re-renders the filtered grid.
let trboCtFilter: 'analog' | 'qcii' | 'digital' | 'capplus' | 'phone' | null = null;
let trboRxFilter: 'digital' | 'capplus' | null = null;
function wireTrboTypedNav(): void {
  document.querySelectorAll<HTMLElement>('.navitem[data-ctkind]').forEach((it) => it.addEventListener('click', () => {
    trboCtFilter = it.dataset.ctkind as typeof trboCtFilter;
    document.querySelectorAll('.navitem[data-ctkind]').forEach((x) => x.classList.toggle('active', x === it));
    renderTrboContacts(trboContacts);
  }));
  document.querySelectorAll<HTMLElement>('.navitem[data-rxkind]').forEach((it) => it.addEventListener('click', () => {
    trboRxFilter = it.dataset.rxkind as typeof trboRxFilter;
    document.querySelectorAll('.navitem[data-rxkind]').forEach((x) => x.classList.toggle('active', x === it));
    renderTrboRxGroups(trboRxGroups);
  }));
}


// ── MOTOTRBO navigation tree — 1:1 with the Motorola CPS tree (audit of IMG_0384/0415/0429, 2026-12-19) ──
// XPR 6550 ▸ General Settings … Network ▸ Signaling Systems{MDC▸Sys…, Quik-Call II▸Sys…, Digital Emergency▸Sys,
// Capacity Plus Emergency▸Sys, Phone▸Sys} ▸ Contacts{MDC/Quik-Call II/Digital/Capacity Plus/Phone ▸ each contact}
// ▸ RX Group Lists{Digital/Capacity Plus ▸ each list} ▸ Channels{each zone ▸ its channels, Channel Pool (codeplug
// order), Scan ▸ lists, Roam ▸ lists, Capacity Plus{Voice/Data/Sites ▸ lists}}. Built from the loaded codeplug;
// every node opens the existing screen with that item selected.
interface TrboTreeNode { key: string; label: string; act?: () => void; kids?: TrboTreeNode[]; }
const trboTreeCollapsed = new Set<string>();
let trboTreeActive = 'root';
function trboSettingName(rows: TrboSettingRow[], name: string, dflt: string): string {
  const v = rows.find((r) => r.name === name)?.value; return (typeof v === 'string' && v) ? v : dflt;
}
function trboOpenContact(kind: string, idx: number): void {
  trboCtFilter = kind as typeof trboCtFilter; renderTrboContactPage(idx);
}
function trboScrollBlock(bodyId: string, i: number): void {
  const blk = document.querySelectorAll<HTMLElement>(`#${bodyId} .trbo-listblock`)[i];
  if (blk) blk.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
// Tree leaf → show ONE list (OEM "List1" page): mark the section, title it, and reveal only that list's block.
let trboLeafBlock: { view: string; idx: number } | null = null;
function trboReapplyLeaf(): void {
  if (!trboLeafBlock) return; const sec = document.getElementById('view-' + trboLeafBlock.view);
  if (sec?.classList.contains('trbo-leaf')) sec.querySelectorAll<HTMLElement>('.trbo-listblock').forEach((b, i) => b.classList.toggle('leaf-show', i === trboLeafBlock!.idx));
}
function trboLeafView(view: string, title: string, blockIdx?: number): void {
  document.querySelectorAll('section.trbo-leaf').forEach((x) => x.classList.remove('trbo-leaf'));
  trboLeafBlock = blockIdx !== undefined ? { view, idx: blockIdx } : null;
  selectView(view);
  const sec = document.getElementById('view-' + view); if (!sec) return;
  sec.classList.add('trbo-leaf');
  let t = sec.querySelector<HTMLElement>(':scope > .trbo-leaftitle');
  if (!t) { t = document.createElement('div'); t.className = 'trbo-title trbo-leaftitle'; sec.prepend(t); }
  t.textContent = title;
  if (blockIdx !== undefined) sec.querySelectorAll<HTMLElement>('.trbo-listblock').forEach((b, i) => b.classList.toggle('leaf-show', i === blockIdx));
}
function trboTreeModel(): TrboTreeNode {
  const leaf = (key: string, label: string, act: () => void): TrboTreeNode => ({ key, label, act });
  const view = (v: string) => () => selectView(v);
  const sys = (list: TrboSystem[], kind: 'mdc' | 'qcii') => list.map((x, i) => leaf(`${kind}-sys-${i}`, x.name || `Sys${i + 1}`, () => {
    if (kind === 'mdc') { trboMdcSysSel = i; renderTrboSysForm('mdc', i); } else { trboQciiSel = i; renderTrboSysForm('qcii', i); }
  }));
  const ctKinds: Array<[string, string]> = [['analog', 'MDC'], ['qcii', 'Quik-Call II'], ['digital', 'Digital'], ['capplus', 'Capacity Plus'], ['phone', 'Phone']];
  const contacts = ctKinds.map(([k, lbl]) => ({
    key: `ct-${k}`, label: lbl, act: () => { trboCtFilter = k as typeof trboCtFilter; selectView('contacts'); renderTrboContacts(trboContacts); },
    kids: trboContacts.map((c, i) => [c, i] as const).filter(([c]) => c.kind === k).map(([c, i]) => leaf(`ct-${k}-${i}`, c.name || '(unnamed)', () => trboOpenContact(k, i))),
  }));
  const rx = (k: 'digital' | 'capplus', lbl: string, lists: Array<{ itemId: number; name: string }>) => ({
    key: `rx-${k}`, label: lbl, act: () => renderTrboFolderTitle(lbl),
    kids: lists.map((g, i) => leaf(`rx-${k}-${i}`, g.name || '(unnamed)', () => {
      trboRxFilter = k; if (k === 'digital') trboRxSel = i; else trboCapRxSel = i; renderTrboRxGroups(trboRxGroups); trboLeafView('rxgroups', g.name || '(unnamed)');
    })),
  });
  const openCh = (recId: number) => { const i = trboChannels.findIndex((c) => c.itemId === recId); if (i >= 0) { selectView('channels'); openTrboModal(i); } };
  const zoneNodes: TrboTreeNode[] = trboZones.map((z, zi) => z.isPool
    ? leaf('chanpool', 'Channel Pool', () => { trboZoneSelIdx = zi; trboLeafView('zones', 'Channel Pool'); renderTrboZones(trboZones); })
    : {
      key: `zone-${z.itemId}`, label: z.name || '(unnamed)', act: () => { trboZoneSelIdx = zi; trboLeafView('zones', z.name || '(unnamed)'); renderTrboZones(trboZones); },
      kids: (trboZoneMembers[z.itemId] ?? []).map((rec, n) => leaf(`zch-${z.itemId}-${n}`, trboChByRec(rec)?.name || '(unnamed)', () => openCh(rec))),
    });
  const listLeaves = (key: string, lists: Array<{ name: string }>, act: (i: number) => void) => lists.map((l, i) => leaf(`${key}-${i}`, l.name || '(unnamed)', () => act(i)));
  return {
    key: 'root', label: 'XPR 6550', act: view('info'), kids: [
      leaf('settings', 'General Settings', view('settings')), leaf('accessories', 'Accessories', view('accessories')),
      leaf('controls', 'Buttons', view('controls')), leaf('quicktext', 'Text Messages', view('quicktext')),
      leaf('telemetry', 'Telemetry', view('telemetry')), leaf('menu', 'Menu', view('menu')),
      leaf('security', 'Security', view('trbo-security')), leaf('network', 'Network', view('network')),
      { key: 'sig', label: 'Signaling Systems', act: view('digsig'), kids: [
        { key: 'sig-mdc', label: 'MDC', act: () => renderTrboSysFolder('mdc'), kids: sys(trboMdcSystemList, 'mdc') },
        { key: 'sig-qcii', label: 'Quik-Call II', act: () => renderTrboSysFolder('qcii'), kids: sys(trboQciiSystemList, 'qcii') },
        { key: 'sig-de', label: 'Digital Emergency', act: () => renderTrboSysFolder('digemer'), kids: trboSysList('digemer').map((x, i) => leaf(`sig-de-${i}`, x.name || `Sys${i + 1}`, () => { trboDigEmerSel = i; renderTrboSysForm('digemer', i); })) },
        { key: 'sig-cpe', label: 'Capacity Plus Emergency', act: () => renderTrboSysFolder('capplus'), kids: trboSysList('capplus').map((x, i) => leaf(`sig-cpe-${i}`, x.name || 'Sys1', () => renderTrboSysForm('capplus', i))) },
        { key: 'sig-ph', label: 'Phone', act: () => renderTrboSysFolder('phone'), kids: trboSysList('phone').map((x, i) => leaf(`sig-ph-${i}`, x.name || 'Sys1', () => renderTrboSysForm('phone', i))) },
      ] },
      { key: 'ct', label: 'Contacts', act: () => renderTrboFolderTitle('Contacts'), kids: contacts },
      { key: 'rx', label: 'RX Group Lists', act: () => renderTrboFolderTitle('RX Group Lists'), kids: [
        rx('digital', 'Digital', trboRxGroups), rx('capplus', 'Capacity Plus', trboCapRxGroups),
      ] },
      { key: 'chan', label: 'Channels', act: () => renderTrboChannelsPage(), kids: zoneNodes },
      // OEM IMG_0417: Scan / Roam / Capacity Plus are top-level folders (siblings of Channels), not inside it.
      { key: 'scan', label: 'Scan', act: () => { renderTrboScan(trboScan); selectView('scanwide'); }, kids: listLeaves('scan', trboScanLists, (i) => { trboScSel = i; renderTrboScans(trboScanLists); trboLeafView('scans', trboScanLists[i]?.name || '(unnamed)'); }) },
      { key: 'roam', label: 'Roam', act: () => renderTrboFolderTitle('Roam'), kids: listLeaves('roam', trboRoam, (i) => trboLeafView('trbo-roam', trboRoam[i]?.name || '(unnamed)', i)) },
      { key: 'capp', label: 'Capacity Plus', act: () => renderTrboFolderTitle('Capacity Plus'), kids: [
        { key: 'capp-v', label: 'Voice', act: () => renderTrboFolderTitle('Voice'), kids: listLeaves('capv', trboCapVoice, (i) => trboLeafView('trbo-cap-voice', trboCapVoice[i]?.name || '(unnamed)', i)) },
        { key: 'capp-d', label: 'Data', act: () => renderTrboFolderTitle('Data'), kids: listLeaves('capd', trboCapData, (i) => trboLeafView('trbo-cap-data', trboCapData[i]?.name || '(unnamed)', i)) },
        { key: 'capp-s', label: 'Sites', act: () => renderTrboFolderTitle('Sites'), kids: listLeaves('caps', trboCapSites, (i) => trboLeafView('trbo-cap-sites', trboCapSites[i]?.name || '(unnamed)', i)) },
      ] },
    ],
  };
}
// OEM tree icons: blue folders for folders; per-kind glyphs for leaves (channel type, contact, list, system).
const TT_FOLDER_SVG = '<svg width="14" height="11" viewBox="0 0 14 11"><path d="M0 1.5C0 .7.6 0 1.4 0h3.8l1.4 1.6h6c.8 0 1.4.6 1.4 1.4v6.6c0 .8-.6 1.4-1.4 1.4H1.4C.6 11 0 10.4 0 9.6z" fill="#2f7ed8"/></svg>';
function trboTreeIcon(n: TrboTreeNode, isFolder: boolean): string {
  if (n.key === 'root') return '<span class="tt-ic">▤</span>';
  if (isFolder) return `<span class="tt-ic">${TT_FOLDER_SVG}</span>`;
  const m = /^zch-(\d+)-(\d+)$/.exec(n.key);
  if (m) { const rec = (trboZoneMembers[Number(m[1])] ?? [])[Number(m[2])]; const c = rec != null ? trboChByRec(rec) : undefined;
    const g = !c ? '∿' : TRBO_CAPPLUS_TYPES.has(c.channelType) ? '◎' : trboIsDigitalCh(c.channelType) ? '▣' : '∿'; return `<span class="tt-ic">${g}</span>`; }
  if (n.key === 'chanpool') return '<span class="tt-ic">⬢</span>';
  if (n.key.startsWith('ct-')) return n.key.startsWith('ct-phone-') ? '<span class="tt-ic">☎</span>' : '<span class="tt-ic">☺</span>';
  if (/^(rx-|scan-|roam-|capv-|capd-|caps-)/.test(n.key)) return '<span class="tt-ic">☰</span>';
  if (/sys-|^sig-(de|cpe|ph)-/.test(n.key)) return '<span class="tt-ic">⚙</span>';
  const PAGE_IC: Record<string, string> = { settings: '⚙', accessories: '🎧', controls: '⌨', quicktext: '✉', telemetry: '⇄', menu: '☰', security: '🔑', network: '🖧' };
  return `<span class="tt-ic">${PAGE_IC[n.key] ?? '▫'}</span>`;
}
function renderTrboTree(): void {
  const host = document.getElementById('trboTree'); if (!host) return;
  const html = (n: TrboTreeNode, depth: number): string => {
    const isFolder = n.kids !== undefined;
    const open = !trboTreeCollapsed.has(n.key);
    const tw = isFolder ? `<span class="tt-tw" data-tt-tog="${n.key}">${open ? '⊟' : '⊞'}</span>` : '<span class="tt-tw"></span>';   // OEM [-]/[+] boxes
    const row = `<div class="tt-row${n.key === trboTreeActive ? ' active' : ''}" data-tt="${n.key}" style="padding-left:${6 + depth * 14}px">${tw}${trboTreeIcon(n, isFolder)}<span class="tt-lbl">${esc(n.label)}</span></div>`;
    return isFolder ? `<div class="tt-folder">${row}<div class="tt-kids${open ? '' : ' collapsed'}" style="--tt-line:${12 + depth * 14}px">${n.kids!.map((k) => html(k, depth + 1)).join('')}</div></div>` : row;
  };
  const model = trboTreeModel();
  const acts = new Map<string, () => void>();
  const walk = (n: TrboTreeNode) => { if (n.act) acts.set(n.key, n.act); (n.kids ?? []).forEach(walk); };
  walk(model);
  host.innerHTML = html(model, 0);
  host.oncontextmenu = (e) => { const row = (e.target as HTMLElement).closest<HTMLElement>('[data-tt]'); if (!row) return; e.preventDefault(); trboTreeMenu(row.dataset.tt!, e.clientX, e.clientY); };
  host.onclick = (e) => {
    const t = e.target as HTMLElement;
    const tog = t.closest<HTMLElement>('[data-tt-tog]');
    if (tog) { const k = tog.dataset.ttTog!; if (trboTreeCollapsed.has(k)) trboTreeCollapsed.delete(k); else trboTreeCollapsed.add(k); renderTrboTree(); return; }
    const row = t.closest<HTMLElement>('[data-tt]'); if (!row) return;
    const k = row.dataset.tt!; trboTreeActive = k;
    document.querySelectorAll('section.trbo-leaf').forEach((x) => x.classList.remove('trbo-leaf'));
    host.querySelectorAll('.tt-row.active').forEach((x) => x.classList.remove('active')); row.classList.add('active');
    const act = acts.get(k);
    if (act) act(); else if (trboTreeCollapsed.has(k)) { trboTreeCollapsed.delete(k); renderTrboTree(); } else { trboTreeCollapsed.add(k); renderTrboTree(); }
  };
}

// Per-radio pages: the V1 radio has its own page set. In V1 mode we show only the pages V1 actually
// supports and hide the V3-only ones, so there are never empty pages. This set grows as each V1
// section is built out. (V3 shows everything.)
// The views reachable from the V1 nav tree (mirrors the stock V1.10 CPS sidebar).
const V1_VIEWS = new Set(['freqset', 'info', 'settings', 'v1keysetting', 'v1onekey', 'radioids', 'channels', 'zones', 'v1vfoscan', 'v1dtmf', 'v1fm', 'contacts', 'addrbook', 'rxgroups', 'v1enc']);
const BFF8HP_VIEWS = new Set(['info', 'channels', 'settings']);
const DM32_VIEWS = new Set(['info', 'channels', 'contacts', 'rxgroups', 'zones', 'scans', 'radioids', 'quicktext', 'settings',
  'dm-vfoa', 'dm-vfob', 'dm-roamzone', 'dm-roamchan', 'dm-keyfunc', 'dm-onekey', 'dm-aprs',
  'dm-csv', 'dm-emergency', 'dm-encrypt', 'dm-dtmf', 'dm-twotone', 'dm-fivetone', 'dm-bdc1200', 'dm-analogcontacts']);
const RT97_VIEWS = new Set(['info', 'channels', 'settings']);
const TRBO_VIEWS = new Set(['info', 'settings', 'network', 'menu', 'accessories', 'controls', 'scanwide', 'digsig', 'digemer', 'capplus', 'qcii', 'mdcsys', 'phone', 'telemetry', 'quicktext', 'trbo-security', 'channels', 'zones', 'chanpool', 'contacts', 'scans', 'rxgroups', 'trbo-roam', 'trbo-cap-voice', 'trbo-cap-data', 'trbo-cap-sites', 'trbo-ctpage', 'trbo-folder']);
const ANYTONE_VIEWS = new Set(['info', 'channels', 'contacts', 'zones', 'radioids', 'rxgroups', 'scans', 'settings', 'anyKeyFunc', 'anyDtmf', 'anyDtmfSet', 'any2tone', 'any2toneSet', 'any5tone', 'any5toneSet', 'anyFm', 'anyOffset', 'anyHotKey', 'anySms', 'anyStatus', 'anyAlarm', 'anyRoamCh', 'anyRoamZone', 'anyEnc', 'anyAprs', 'anyTalkAlias']);
// OEM APRS dialog. Raw codes proven by OEM display of Massi/raw-patched images + an OEM UI-edit write capture (2026-12-21).
let anyAprs: any = {}; let anyAprsDirty = false; let anyAprsFix = 0; let anyAprsMeter = false;   // Feet/Meter = OEM display preference only (not in the radio)
const APRS_CH_SPECIAL: [number, string][] = [[0xfa2, 'Current Channel'], [0xfa0, 'Channel VFO A'], [0xfa1, 'Channel VFO B']];
const ANY_CTCSS_HZ = [62.5, ...CTCSS_HZ];   // Anytone tone index 0 = 62.5 (codec CTCSS_HZ); OEM probe: index 5 = 77.0
function aprsDefaults(): any {
  const fix = () => ({ latDeg: 0, latMin: 0, latHund: 0, south: 0, lonDeg: 0, lonMin: 0, lonHund: 0, west: 0 });
  return { manualTx: 0, autoTx: 0, roaming: 0, altFeet: 0, disTime: 0, repDelay: 0, passAll: 0, fixes: Array.from({ length: 8 }, fix),
    reports: Array.from({ length: 8 }, () => ({ channel: 0xfa2, slot: 0, tg: 0, callType: 0 })), freqs: Array(8).fill(0),
    txTone: 0, destCall: '', destSSID: 0, srcCall: '', srcSSID: 0, symbolTable: '/', symbol: '[', path: '', text: '', txDelay: 0, subTone: 0, ctcss: 0, dcs: 0, prewave: 0, power: 0, width: 0 };
}
function renderAnytoneAprs(): void {
  const el = document.getElementById('anyAprsBox'); if (!el) return;
  if (!anyAprs || !anyAprs.fixes) anyAprs = aprsDefaults();   // settings screen renders up front (rule)
  const a = anyAprs;
  const opt = (o: [number, string][], v: number) => (o.some(([c]) => c === v) ? o : [...o, [v, String(v)] as [number, string]]).map(([c, l]) => `<option value="${c}"${c === v ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const sel = (k: string, o: [number, string][], v: number) => `<select data-ap="${k}">${opt(o, Number(v))}</select>`;
  const rng = (lo: number, hi: number, f: (n: number) => string = String) => Array.from({ length: hi - lo + 1 }, (_, i) => [lo + i, f(lo + i)] as [number, string]);
  const txt = (k: string, v: string, n: number, w = 140) => `<input data-ap="${k}" value="${esc(v ?? '')}" maxlength="${n}" spellcheck="false" style="width:${w}px">`;
  const ssid = rng(0, 15, (n) => (n ? `-${n}` : '0'));
  const offOn: [number, string][] = [[0, 'Off'], [1, 'On']];
  const dig = (channels as any[]).filter((c) => c._k != null && c._k < 100000 && Number(c.modeCode ?? 0) !== 0).map((c) => [c._k, String(c.name)] as [number, string]);
  const chOpts: [number, string][] = [...APRS_CH_SPECIAL, ...dig];
  const f = a.fixes[anyAprsFix];
  const dec = (deg: number, min: number, hund: number) => (deg + (min + hund / 100) / 60).toFixed(5);
  const alt = anyAprsMeter ? Math.round(a.altFeet * 0.3048) : a.altFeet;
  el.innerHTML = `<div style="display:grid;grid-template-columns:minmax(340px,420px) 1fr;gap:16px;align-items:start">
    <div>
      <div class="form4" style="grid-template-columns:auto auto">
        ${fieldRow('Manual TX Interval[s]', sel('manualTx', rng(0, 255), a.manualTx))}
        ${fieldRow('APRS Auto TX Interval[s]', sel('autoTx', [[0, 'Off'], ...rng(1, 255, (n) => String(n * 30))], a.autoTx))}
        ${fieldRow('Support For Roaming', sel('roaming', offOn, a.roaming))}
        ${fieldRow('Fixed Location Beacon', `<select data-gs="aprsFixBeacon">${opt(rng(1, 8), Number(v1Settings.aprsFixBeacon ?? 1) || 1)}</select>`)}
        ${fieldRow('AprsAlt Data', `<span style="display:flex;gap:6px"><select data-apunit><option value="0"${anyAprsMeter ? '' : ' selected'}>Feet</option><option value="1"${anyAprsMeter ? ' selected' : ''}>Meter</option></select><input data-ap="altFeet" type="number" min="0" value="${alt}" style="width:90px"></span>`)}
        ${fieldRow('AprsDisTime', sel('disTime', rng(0, 252, (n) => `${n + 3}S`), a.disTime))}
      </div>
      <fieldset class="v1-oem-grp" style="margin-top:10px"><legend>Fixed location</legend>
        <div style="display:flex;flex-wrap:wrap;gap:2px;margin-bottom:8px">${Array.from({ length: 8 }, (_, i) => `<button class="${i === anyAprsFix ? 'primary' : ''}" data-apfix="${i}" style="padding:2px 10px">Fix${i + 1}</button>`).join('')}</div>
        <div class="form4" style="grid-template-columns:auto auto">
          ${fieldRow('Latitude', `<input data-apll="lat" value="${dec(f.latDeg, f.latMin, f.latHund)}" style="width:120px">`)}
          ${fieldRow('North or South', `<select data-apfx="south">${opt([[0, 'N'], [1, 'S']], f.south)}</select>`)}
          ${fieldRow('Longitude', `<input data-apll="lon" value="${dec(f.lonDeg, f.lonMin, f.lonHund)}" style="width:120px">`)}
          ${fieldRow('East or West Hemisphere', `<select data-apfx="west">${opt([[0, 'E'], [1, 'W']], f.west)}</select>`)}
        </div></fieldset>
    </div>
    <div>
      <fieldset class="v1-oem-grp"><legend>Digital</legend>
        <table class="grid" style="width:auto"><thead><tr><th>No.</th><th>Report Channel</th><th>Report Slot</th><th>APRS TG</th><th>Call Type</th></tr></thead><tbody>
        ${a.reports.map((r: any, i: number) => `<tr><td>${i + 1}</td><td><select class="cell-in" data-aprep="${i}" data-apk="channel">${opt(chOpts, r.channel)}</select></td>
          <td><select class="cell-in" data-aprep="${i}" data-apk="slot">${opt([[0, 'Channel Slot'], [1, 'Slot1'], [2, 'Slot2']], r.slot)}</select></td>
          <td><input class="cell-in" type="number" min="0" max="99999999" data-aprep="${i}" data-apk="tg" value="${r.tg}" style="width:100px"></td>
          <td><select class="cell-in" data-aprep="${i}" data-apk="callType">${opt([[0, 'Private Call'], [1, 'Group Call'], [2, 'All Call']], r.callType)}</select></td></tr>`).join('')}
        </tbody></table>
        <div class="form4" style="grid-template-columns:auto auto;margin-top:8px">${fieldRow('Repeater Activation Delay[ms]', sel('repDelay', [[0, 'Off'], ...rng(1, 255, (n) => String(n * 100))], a.repDelay))}</div>
      </fieldset>
      <fieldset class="v1-oem-grp" style="margin-top:10px"><legend>Analog</legend>
        <div style="display:grid;grid-template-columns:repeat(3,auto auto);gap:6px 10px;align-items:center">
          ${a.freqs.map((mhz: number, i: number) => `<label>Transmission Frequency${i + 1}</label><input data-apfreq="${i}" type="number" step="0.00001" min="0" value="${Number(mhz).toFixed(5)}" style="width:110px">`).join('')}
          <label>PASS ALL</label>${sel('passAll', offOn, a.passAll)}
        </div></fieldset>
    </div>
  </div>
  <fieldset class="v1-oem-grp" style="margin-top:12px"><legend>Analog</legend>
    <div style="display:grid;grid-template-columns:auto auto auto auto;gap:6px 14px;align-items:center;max-width:900px">
      <label>APRS TX Tone</label>${sel('txTone', offOn, a.txTone)}<label>Transmit Delay[ms]</label>${sel('txDelay', rng(0, 255, (n) => String(n * 20)), a.txDelay)}
      <label>TOCALL</label>${txt('destCall', a.destCall, 6)}<label>Send Sub Tone</label>${sel('subTone', [[0, 'Off'], [1, 'CTC'], [2, 'DCS']], a.subTone)}
      <label>TOCALL SSID</label>${sel('destSSID', ssid, a.destSSID)}<label>CTCSS</label>${sel('ctcss', ANY_CTCSS_HZ.map((hz, i) => [i, hz.toFixed(1)] as [number, string]), a.ctcss)}
      <label>Your Call Sign</label>${txt('srcCall', a.srcCall, 6)}<label>DCS</label>${sel('dcs', Array.from({ length: 512 }, (_, c) => [c, `D${c.toString(8).padStart(3, '0')}N`] as [number, string]), a.dcs)}
      <label>Your SSID</label>${sel('srcSSID', ssid, a.srcSSID)}<label>Prewave Time[ms]</label>${sel('prewave', rng(0, 255, (n) => String(n * 10)), a.prewave)}
      <label>APRS Symbol Table</label>${txt('symbolTable', a.symbolTable, 1, 50)}<label>Transmit Power</label>${sel('power', [[0, 'Low'], [1, 'Mid'], [2, 'High'], [3, 'Turbo']], a.power)}
      <label>APRS Map Icon</label>${txt('symbol', a.symbol, 1, 50)}<label>Ana Aprs Tx</label>${sel('width', [[0, 'Narrow'], [1, 'Wide']], a.width)}
      <label>Digipeater Path</label><span style="grid-column:2/5">${txt('path', a.path, 20, 320)}</span>
      <label>Enter Your Sending Text</label><span style="grid-column:2/5">${txt('text', a.text, 60, 420)}</span>
    </div></fieldset>`;
  const toDMH = (v: string): [number, number, number] => { const x = Math.max(0, Math.abs(parseFloat(v) || 0)); const d = Math.floor(x); const mTot = Math.round((x - d) * 60 * 100); return [d, Math.floor(mTot / 100), mTot % 100]; };
  el.querySelectorAll<HTMLButtonElement>('[data-apfix]').forEach((b) => b.onclick = () => { anyAprsFix = Number(b.dataset.apfix); renderAnytoneAprs(); });
  el.onchange = el.oninput = (e) => {
    const t = e.target as HTMLInputElement; const d = (t as any).dataset; const num = Number(t.value);
    if ('apunit' in d) { anyAprsMeter = t.value === '1'; if (e.type === 'change') renderAnytoneAprs(); return; }
    if (d.gs) { v1Settings[d.gs] = num; settingsDirty = true; return; }
    if (d.apfix_ == null && d.apfx) a.fixes[anyAprsFix][d.apfx] = num;
    else if (d.apll) { if (e.type !== 'change') return; const [dg, mn, hu] = toDMH(t.value); const fx = a.fixes[anyAprsFix];
      if (d.apll === 'lat') { fx.latDeg = dg; fx.latMin = mn; fx.latHund = hu; } else { fx.lonDeg = dg; fx.lonMin = mn; fx.lonHund = hu; } }
    else if (d.aprep != null) a.reports[+d.aprep][d.apk] = num || 0;
    else if (d.apfreq != null) a.freqs[+d.apfreq] = num || 0;
    else if (d.ap === 'altFeet') a.altFeet = anyAprsMeter ? Math.round((num || 0) / 0.3048) : (num || 0);
    else if (d.ap) a[d.ap] = t.tagName === 'SELECT' ? num : t.value;
    anyAprsDirty = true;
  };
}
// Talk Alias Settings (Digital > Talk Alias Settings) — qdmr D878 ExtendedSettingsElement @0x02501400.
const talkAliasDefaults = () => ({ send: false, display: 0, encoding: 0 });
let anyTalkAlias: any = talkAliasDefaults(); let anyTalkAliasDirty = false;   // controls visible before a read (rule)
const TALKALIAS_DISPLAY = ['Off', 'Contact Alias', 'Air Alias'];   // OEM english.ini 30752–30754 (ext +0x1E, OEM probe 2 = Air Alias)
const TALKALIAS_FORMAT = ['ISO 8', 'ISO 7', 'Unicode'];   // OEM 30755–30757 (ext +0x1F, OEM probe 1 = ISO 7)
function renderAnytoneTalkAlias(): void {
  const el = document.getElementById('anyTalkAliasBox'); if (!el) return;
  const t = anyTalkAlias ?? talkAliasDefaults();
  const row = (k: string, ctrl: string) => `<div class="frow"><b style="display:inline-block;width:200px">${k}</b>${ctrl}</div>`;
  const dd = (f: string, opts: string[], v: number) => `<select class="cell-in" data-ta="${f}">${opts.map((o, i) => `<option value="${i}" ${i === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
  el.innerHTML = [
    // D878 OEM 3.06 dialog = the two fields below (Send bit ext +0x00 b0 preserved untouched, as that OEM does); the GD-AT10G CPS
    // v1.27 adds "Send Talker Alias" (Off/On) first — = ext +0x00 (GD CPS write capture 2026-12-21)
    ...(currentRadioModel() === 'gdat10g' ? [row('Send Talker Alias', dd('send', ['Off', 'On'], t.send ? 1 : 0))] : []),
    row('Alias Display Priority', dd('display', TALKALIAS_DISPLAY, t.display)),
    row('Alias Data Format', dd('encoding', TALKALIAS_FORMAT, t.encoding)),
  ].join('');
  el.oninput = el.onchange = (e) => {
    const x = e.target as HTMLInputElement | HTMLSelectElement; const f = (x as any).dataset.ta; if (!f) return;
    if (f === 'send') anyTalkAlias.send = (x as HTMLSelectElement).value === '1';
    else anyTalkAlias[f] = parseInt((x as HTMLInputElement).value) || 0;
    anyTalkAliasDirty = true;
  };
}
renderAnytoneTalkAlias();   // render its controls up front (visible before any read — per the app-wide rule)
// Encryption, OEM-style: three screens (Encryption Code / AES / ARC4), each a FIXED numbered grid where
// line No. = the Encryption ID a channel references. AES+ARC4 keys are sparse {type,id,key}; the basic
// "Encryption Code" is 32 slots of a 16-bit (4-hex) value. No.(shown) = slot/id + 1 (matches the OEM).
let anyEncKeys: any[] = [];            // AES + ARC4 keys
let anyBasicCodes: string[] = [];      // basic "Encryption Code" — 32 slots, 4-hex each (factory FFFF)
let anyBasicEncDirty = false;
type EncView = 'BASIC' | 'AES' | 'ARC4';
let anyEncView: EncView = 'AES';
const ENC_MAX = 255, BASIC_COUNT = 32;
const encHexMax = (v: EncView) => v === 'AES' ? 64 : v === 'ARC4' ? 10 : 4;
const encKeyOk = (v: EncView, s: string) => { const n = (s || '').length; return v === 'AES' ? (n === 32 || n === 64) : v === 'ARC4' ? n === 10 : n === 4; };
// The Anytone/Radioddity OEM CPS "AES Encryption Code" shows keys as a base64-looking string, but it's NOT
// encryption — HW-cracked 2026-11-30: the OEM parses the typed string 2 chars at a time as hex, stopping at
// the first non-hex char (e.g. "s43Lej…" → bytes 00 03 0e …; "CF"→0xCF, "3L"→0x03, "s4"→0x00). So pasting the
// OEM string here yields the byte-identical radio key. For a pure-hex key it's the identity (round-trips).
function oemAesToHex(s: string): string {
  const isHex = (c: string) => c !== undefined && /[0-9a-fA-F]/.test(c);
  let out = ''; const pairs = Math.floor(s.length / 2);
  for (let i = 0; i < pairs; i++) { const c1 = s[2 * i], c2 = s[2 * i + 1]; let h = '';
    if (isHex(c1)) { h += c1; if (isHex(c2)) h += c2; }
    out += (h ? parseInt(h, 16) : 0).toString(16).padStart(2, '0'); }
  return out;
}
const encKeyAt = (v: EncView, id: number) => anyEncKeys.find((k) => k.type === v && k.id === id);
const encIsOn = (v: EncView, id: number) => !!encKeyAt(v, id);
function setEncKeyVal(v: EncView, id: number, key: string) {   // update/create; keep the row even if key empty (= On, key pending)
  const i = anyEncKeys.findIndex((k) => k.type === v && k.id === id);
  if (i >= 0) anyEncKeys[i].key = key; else anyEncKeys.push({ type: v, id, key });
}
function toggleEncOn(v: EncView, id: number, on: boolean) {
  const i = anyEncKeys.findIndex((k) => k.type === v && k.id === id);
  if (on && i < 0) anyEncKeys.push({ type: v, id, key: '' });
  else if (!on && i >= 0) anyEncKeys.splice(i, 1);
}
function renderAnytoneEnc(): void {
  const el = document.getElementById('anyEncRows'); if (!el) return;
  const v = anyEncView;
  const seg = document.getElementById('anyEncType') as HTMLSelectElement | null; if (seg && seg.value !== v) seg.value = v;
  const hint = document.getElementById('anyEncHint');
  if (hint) hint.textContent = v === 'AES' ? 'AES — set a line On, then type a hex key OR paste the OEM CPS key string (e.g. "s43Lej…"); Massi converts it to the real radio key automatically. A channel references the line number.'
    : v === 'ARC4' ? 'ARC4 — set a line On, then enter 10 hex digits. A channel references the line number.' : 'Basic Encryption Code — a 4-hex (16-bit) code per slot, 32 slots (factory FFFF).';
  const bulk = document.getElementById('anyEncBulkWrap'); if (bulk) bulk.hidden = v === 'BASIC';
  // Full fixed grid like the OEM: EVERY slot is a numbered line (32 basic / 255 AES-ARC4).
  const rows = v === 'BASIC' ? BASIC_COUNT : ENC_MAX;
  let html = '', set = 0;
  for (let s = 0; s < rows; s++) {
    if (v === 'BASIC') {
      const code = (anyBasicCodes[s] ?? 'FFFF').toUpperCase(); const on = !!code && code !== 'FFFF' && code !== '0000'; if (on) set++;
      html += `<tr><td style="text-align:center;color:var(--muted)">${s + 1}</td>
        <td style="text-align:center">${on ? `<b>${s + 1}</b>` : '<span style="color:var(--muted)">Off</span>'}</td>
        <td><input class="cell-in" data-bid="${s}" value="${esc(code)}" maxlength="4" spellcheck="false" style="font-family:monospace;width:140px;text-transform:uppercase"></td></tr>`;
    } else {
      const k = encKeyAt(v, s); const on = !!k; const key = k ? k.key : ''; const bad = !!key && !encKeyOk(v, key); if (on) set++;
      html += `<tr><td style="text-align:center;color:var(--muted)">${s + 1}</td>
        <td><select class="cell-in" data-etoggle="${s}" style="width:70px"><option value="off" ${on ? '' : 'selected'}>Off</option><option value="on" ${on ? 'selected' : ''}>${s + 1}</option></select></td>
        <td><input class="cell-in" data-eid="${s}" value="${esc(key)}" maxlength="${encHexMax(v)}" spellcheck="false" ${on ? '' : 'disabled'} placeholder="${on ? (v === 'AES' ? '64 hex' : '10 hex') : ''}" style="font-family:monospace;width:100%;${on ? '' : 'background:#f3f3f3;'}${bad ? 'outline:2px solid #e06666' : ''}"></td></tr>`;
    }
  }
  el.innerHTML = html;
  el.onchange = el.oninput = (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement; const tog = (t as any).dataset.etoggle, bid = (t as any).dataset.bid, eid = (t as any).dataset.eid;
    if (tog != null) { toggleEncOn(v, +tog, (t as HTMLSelectElement).value === 'on'); encDirty = true; renderAnytoneEnc(); const fin = document.querySelector(`#anyEncRows input[data-eid="${tog}"]`) as HTMLInputElement | null; fin?.focus(); return; }
    if (bid != null) { const val = (t as HTMLInputElement).value.replace(/[^0-9a-fA-F]/g, '').toUpperCase(); anyBasicCodes[+bid] = val; anyBasicEncDirty = true; const td = (t as HTMLElement).closest('tr')?.children[1] as HTMLElement | undefined; if (td) { const on = !!val && val !== 'FFFF' && val !== '0000'; td.innerHTML = on ? `<b>${+bid + 1}</b>` : '<span style="color:var(--muted)">Off</span>'; } }
    else if (eid != null) {
      const raw = (t as HTMLInputElement).value;
      let hex: string;
      if (v === 'AES' && /[^0-9a-fA-F]/.test(raw)) { hex = oemAesToHex(raw); (t as HTMLInputElement).value = hex; } // pasted OEM base64 key → real hex key
      else hex = raw.replace(/[^0-9a-fA-F]/g, '').toLowerCase();
      setEncKeyVal(v, +eid, hex); encDirty = true; (t as HTMLElement).style.outline = hex && !encKeyOk(v, hex) ? '2px solid #e06666' : '';
    }
  };
  const cnt = document.getElementById('anyEncCount');
  if (cnt) cnt.textContent = v === 'BASIC' ? `${set}/32 codes set` : `${set}/${ENC_MAX} ${v} key(s) set`;
}
// Bulk paste (AES/ARC4): one key per line → fills the LOWEST EMPTY lines in order (paste N => lines 1..N).
function bulkAddEncKeys(text: string, v: EncView) {
  if (v === 'BASIC') return;
  const lines = text.split(/[\r\n,;\s]+/).map((s) => s.trim()).filter((s) => s.length > 0)
    .map((s) => (v === 'AES' && /[^0-9a-fA-F]/.test(s)) ? oemAesToHex(s) : s.replace(/[^0-9a-fA-F]/g, '').toLowerCase());  // OEM base64 keys → real hex
  let added = 0, skipped = 0, id = 0;
  for (const key of lines) {
    if (!encKeyOk(v, key)) { skipped++; continue; }
    while (id < ENC_MAX && encKeyAt(v, id)) id++;
    if (id >= ENC_MAX) break;
    setEncKeyVal(v, id, key); id++; added++;
  }
  encDirty = added > 0; renderAnytoneEnc();
  setStatus(skipped ? 'idle' : 'ok', `filled ${added} ${v} line(s)${skipped ? `, skipped ${skipped} wrong length` : ''}`);
}
(document.getElementById('anyEncType') as HTMLSelectElement | null)?.addEventListener('change', (e) => { anyEncView = (e.target as HTMLSelectElement).value as EncView; renderAnytoneEnc(); });
document.getElementById('anyEnc-bulk-btn')?.addEventListener('click', () => {
  const ta = document.getElementById('anyEnc-bulk') as HTMLTextAreaElement | null; if (!ta) return;
  bulkAddEncKeys(ta.value, anyEncView); ta.value = '';
});
// ---- FM broadcast presets ----
let anyFmChannels: number[] = []; let anyFmScan: boolean[] = []; let anyFmVfo = 0; let anyFmDirty = false;   // VFO: not on the OEM page — kept, never shown
// OEM FM page: No. · Frequency[MHz] · Scan (Add/Del), fixed rows; written dense (rows with a frequency) + Scan bitmap @0x02480220.
function renderAnytoneFm(): void {
  const el = document.getElementById('anyFmRows'); if (!el) return;
  const n = 128; while (anyFmChannels.length < n) anyFmChannels.push(0); while (anyFmScan.length < n) anyFmScan.push(true);
  el.innerHTML = anyFmChannels.slice(0, n).map((f, i) => `<tr><td>${i + 1}</td>
    <td><input class="cell-in" data-fi="${i}" type="number" step="0.01" min="64" max="108" value="${f ? f.toFixed(2) : ''}" style="width:110px"></td>
    <td>${f ? `<select class="cell-in" data-fs="${i}"><option value="1"${anyFmScan[i] ? ' selected' : ''}>Add</option><option value="0"${anyFmScan[i] ? '' : ' selected'}>Del</option></select>` : ''}</td></tr>`).join('');
  el.oninput = el.onchange = (e) => { const t = e.target as HTMLInputElement;
    if (t.dataset.fi != null) { const was = anyFmChannels[+t.dataset.fi]; anyFmChannels[+t.dataset.fi] = parseFloat(t.value) || 0; anyFmDirty = true; if (e.type === 'change' && !was !== !anyFmChannels[+t.dataset.fi]) renderAnytoneFm(); }
    else if (t.dataset.fs != null) { anyFmScan[+t.dataset.fs] = t.value === '1'; anyFmDirty = true; } };
}
// ---- Auto Repeater Offset Frequencies ----
let anyOffsetFreqs: number[] = []; let anyOffsetDirty = false;
function renderAnyOffset(): void {
  const el = document.getElementById('anyOffsetRows'); if (!el) return;
  el.innerHTML = anyOffsetFreqs.length ? anyOffsetFreqs.map((f, i) => `<tr><td>${i + 1}</td>
    <td><input class="cell-in" data-oi="${i}" type="number" step="0.00001" min="0" max="100" value="${f ? f.toFixed(5) : ''}" style="width:120px"></td>
    <td><button class="mini" data-odel="${i}" title="Delete">✕</button></td></tr>`).join('') : '<tr><td colspan="3" class="placeholder">No offsets — click “Add offset”.</td></tr>';
  el.oninput = (e) => { const t = e.target as HTMLInputElement; if (t.dataset.oi == null) return; anyOffsetFreqs[+t.dataset.oi] = parseFloat(t.value) || 0; anyOffsetDirty = true; };
  el.querySelectorAll<HTMLElement>('[data-odel]').forEach((b) => b.onclick = () => { anyOffsetFreqs.splice(+b.dataset.odel!, 1); anyOffsetDirty = true; renderAnyOffset(); });
}
document.getElementById('anyOffset-add')?.addEventListener('click', () => { anyOffsetFreqs.push(5.0); anyOffsetDirty = true; renderAnyOffset(); });
// ---- Prefabricated SMS ----
let anySms: string[] = []; let anySmsDirty = false;   // 100 FIXED slots ('' = empty) — OEM Prefabricated SMS (No. · Text)
function renderAnySms(): void {
  const el = document.getElementById('anySmsRows'); if (!el) return;
  while (anySms.length < 100) anySms.push('');
  el.innerHTML = anySms.slice(0, 100).map((m, i) => `<tr><td>${i + 1}</td><td><input class="cell-in" data-si="${i}" value="${esc(m)}" maxlength="99" style="width:100%"></td></tr>`).join('');
  el.oninput = (e) => { const t = e.target as HTMLInputElement; if (t.dataset.si == null) return; t.value = t.value.replace(/[^\x20-\x7e]/g, ''); anySms[+t.dataset.si] = t.value; anySmsDirty = true; };
}
// ---- Status Messages ----
let anyStatus: string[] = []; let anyStatusDirty = false;   // 32 fixed slots — rendered on Hot Key ▸ State Information (OEM)
function renderAnyStatus(): void { renderAnyHotKey(); }
// ---- Alarm Setting ----
let anyAlarm: any = {}; let anyAlarmDirty = false;
// OEM "Emergency Information" dialog (Alarm Setting). Labels/option lists = english.ini 2600–2636 / 30230–30250 / 330220–2;
// every index below was proven by OEM display of Massi-encoded fake-radio images (3 rounds, 2026-12-21).
const AL_ANACTION: [number, string][] = [[0, 'Alarm'], [1, 'Transpond+Backgound'], [2, 'Transpond+Alarm'], [3, 'Both']];
const AL_ENC: [number, string][] = [[0, 'None'], [1, 'DTMF'], [2, '5Tone']];
const AL_DIGACTION: [number, string][] = [[0, 'Alarm'], [1, 'Transpond+Backgound'], [2, 'Transpond+NoLocalAlarm'], [3, 'Transpond+LocalAlarm']];
const AL_CALLTYPE: [number, string][] = [[0, 'Private Call'], [1, 'Group Call'], [2, 'All Call']];
const AL_SENDSEL: [number, string][] = [[0, 'Assigned Channel'], [1, 'Selected Channel']];
const AL_MIC: [number, string][] = [[0, 'Key'], [1, 'Voice Transmit']];
function renderAnyAlarm(): void {
  const an = document.getElementById('anyAlarmAnalog'), dg = document.getElementById('anyAlarmDigital'), wa = document.getElementById('anyAlarmWork'), md = document.getElementById('anyAlarmManDown');
  if (!an || !dg) return;
  const s = Object.assign({ anAction: 0, anEncType: 0, anEmergencyIndex: 0, anDurationSec: 0, anTxSec: 0, anRxSec: 0, anChannelSelected: false, anChannelIndex: 0, anRepetitions: 0,
    digAction: 0, digDurationSec: 0, digTxSec: 0, digRxSec: 0, digChannelSelected: false, digChannelIndex: 0, digRepetitions: 0, digVoiceMin: 1, digAreaMin: 1, digVox: false, digRxAlarm: false, callType: 0, destination: 0 }, anyAlarm ?? {});
  anyAlarm = s;   // settings screen renders up front (rule) with OEM defaults; filled on Read
  const opts = (o: [number, string][], v: any) => (o.some(([c]) => c === Number(v)) ? o : [...o, [Number(v), String(v)] as [number, string]]);
  const sel = (f: string, o: [number, string][], v: any, dis = false) => `<select data-af="${f}"${dis ? ' disabled' : ''}>${opts(o, v).map(([val, lab]) => `<option value="${val}" ${val === Number(v) ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`;
  const range = (a: number, b: number, unit = '') => Array.from({ length: b - a + 1 }, (_, i) => [a + i, `${a + i}${unit}`] as [number, string]);
  const cyc: [number, string][] = [[0, 'Continuous'], ...range(1, 255)];
  const chOpts = (channels as any[]).filter((c) => c._k != null && c._k < 100000).map((c) => [c._k, String(c.name ?? c._k + 1)] as [number, string]);
  const idOpts: [number, string][] = range(0, Number(s.anEncType) === 2 ? 99 : 15).map(([i]) => [i, String(i + 1)]);
  const chk = (f: string, v: boolean, lab: string) => `<label style="grid-column:1/-1;display:flex;gap:6px;align-items:center"><input type="checkbox" data-af="${f}"${v ? ' checked' : ''}>${lab}</label>`;
  const eniOff = Number(s.anEncType) === 0;
  an.innerHTML = [
    fieldRow('Emergency Alarm', sel('anAction', AL_ANACTION, s.anAction)),
    fieldRow('ENI Type Select', sel('anEncType', AL_ENC, s.anEncType)),
    fieldRow('Emergency ID', sel('anEmergencyIndex', idOpts, s.anEmergencyIndex, eniOff)),
    fieldRow('Alarm Time[s]', sel('anDurationSec', range(0, 255), s.anDurationSec, Number(s.anAction) !== 0)),
    fieldRow('Duration of TX[s]', sel('anTxSec', range(0, 255), s.anTxSec, eniOff)),
    fieldRow('Duration of RX[s]', sel('anRxSec', range(0, 255), s.anRxSec, eniOff)),
    fieldRow('Emergency ENI Send Select', sel('anChannelSelected', AL_SENDSEL, s.anChannelSelected ? 1 : 0)),
    fieldRow('Emergency Channel', sel('anChannelIndex', chOpts, s.anChannelIndex, !!s.anChannelSelected)),
    fieldRow('Emergency Cycle', sel('anRepetitions', cyc, s.anRepetitions)),
  ].join('');
  dg.innerHTML = [
    fieldRow('Emergency Alarm', sel('digAction', AL_DIGACTION, s.digAction)),
    fieldRow('Alarm Time[s]', sel('digDurationSec', range(0, 255), s.digDurationSec)),
    fieldRow('Duration of TX[s]', sel('digTxSec', range(0, 255), s.digTxSec)),
    fieldRow('Duration of RX[s]', sel('digRxSec', range(0, 255), s.digRxSec)),
    fieldRow('Emergency ENI Send Select', sel('digChannelSelected', AL_SENDSEL, s.digChannelSelected ? 1 : 0)),
    fieldRow('Emergency Channel', sel('digChannelIndex', chOpts, s.digChannelIndex, !!s.digChannelSelected)),
    fieldRow('Emergency Cycle', sel('digRepetitions', cyc, s.digRepetitions)),
    fieldRow('TG/DMR ID', `<input type="number" min="0" max="16777215" data-af="destination" value="${Number(s.destination) || 0}" style="width:120px">`),
    fieldRow('Call Type', sel('callType', AL_CALLTYPE, s.callType)),
    chk('digRxAlarm', !!s.digRxAlarm, 'Receive Alarm'),
  ].join('');
  const gdAl = currentRadioModel() === 'gdat10g';   // GD CPS v1.27 labels this frame Response Time / Warning Time / Response
  if (wa) wa.innerHTML = [
    fieldRow(gdAl ? 'Response Time' : 'voice switch broadcast', sel('digVoiceMin', range(1, 255, 'm'), s.digVoiceMin)),
    fieldRow(gdAl ? 'Warning Time' : 'area switch broadcast', sel('digAreaMin', range(1, 255, 's'), s.digAreaMin)),   // OEM shows seconds (raw+1)
    fieldRow(gdAl ? 'Response' : 'mic switch broadcast', sel('digVox', AL_MIC, s.digVox ? 1 : 0)),
  ].join('');
  // Man Down / Man Down Delay live in General settings (0x24 / 0x4F) but sit on this OEM dialog.
  if (md) md.innerHTML = `<label style="grid-column:1/-1;display:flex;gap:6px;align-items:center"><input type="checkbox" data-gs="manDown"${v1Settings.manDown ? ' checked' : ''}>Man Down</label>`
    + fieldRow('Man Down Delay[s]', `<select data-gs="manDownDelay">${opts(range(0, 255), v1Settings.manDownDelay ?? 0).map(([val, lab]) => `<option value="${val}" ${val === Number(v1Settings.manDownDelay ?? 0) ? 'selected' : ''}>${lab}</option>`).join('')}</select>`);
  const BOOLS = new Set(['anChannelSelected', 'digChannelSelected', 'digVox', 'digRxAlarm']);
  const wire = (host: HTMLElement | null) => { if (host) host.oninput = host.onchange = (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    const g = (t as any).dataset.gs; if (g) { v1Settings[g] = (t as HTMLInputElement).type === 'checkbox' ? (t as HTMLInputElement).checked : Number(t.value); settingsDirty = true; return; }
    const f = (t as any).dataset.af; if (!f) return;
    s[f] = (t as HTMLInputElement).type === 'checkbox' ? (t as HTMLInputElement).checked : BOOLS.has(f) ? Number(t.value) === 1 : (Number(t.value) || 0);
    anyAlarmDirty = true; if (e.type === 'change' && ['anAction', 'anEncType', 'anChannelSelected', 'digChannelSelected'].includes(f)) renderAnyAlarm();   // OEM greying
  }; };
  wire(an); wire(dg); wire(wa); wire(md);
}
// ---- Hot Key / One-Touch ----
let anyHotKeys: any[] = []; let anyHotKeyDirty = false;
let anyQuickCalls: any[] = []; let anyQuickCallDirty = false;
let anyHkTab: 'quick' | 'state' | 'hot' = 'hot';
// OEM "Hot Key Set" (english.ini 30300–30384). Raw codes proven by OEM display + OEM write capture 2026-12-21.
const HK_KEYS = ['Hot Key 1', 'Hot Key 2', 'Hot Key 3', 'Hot Key 4', 'Hot Key 5', 'Hot Key 6', ...'0123456789*#'.split('').map((c) => `Fun Key+${c}`)];
const HK_MODE: [number, string][] = [[0, 'Call'], [1, 'Menu']];
const HK_MENU: [number, string][] = ['SMS', 'New SMS', 'Hot Text', 'Received SMS', 'Send SMS', 'Contact List', 'Manual Dial', 'Call Log', 'Dialed Call', 'Received Call', 'Missed Call', 'Zone', 'Radio Set', 'Channel Set'].map((n, i) => [i + 1, n]);
const HK_CALLTYPE: [number, string][] = [[0xff, 'Off'], [0, 'Analog'], [1, 'Digital']];
const HK_DIGI: [number, string][] = [[0xff, 'Off'], [0, 'Group Call'], [3, 'Hot Text'], [4, 'Call Tip'], [5, 'State Information']];
const QC_OP: [number, string][] = [[0, 'Off'], [1, 'DTMF'], [2, '2Tone'], [3, '5Tone']];
function renderAnyHotKey(): void {
  const host = document.getElementById('anyHotKeyHost'); if (!host) return;
  const opt = (o: [number, string][], v: number) => (o.some(([c]) => c === v) ? o : [...o, [v, v === 0xff || v === -1 ? 'Off' : String(v)] as [number, string]]).map(([c, l]) => `<option value="${c}"${c === v ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const sel = (attrs: string, o: [number, string][], v: number, dis = false) => `<select class="cell-in" ${attrs}${dis ? ' disabled' : ''}>${opt(o, v)}</select>`;
  const tabs = ([['quick', 'Analog Quick Call'], ['state', 'State Information'], ['hot', 'Hot Key']] as const).map(([k, l]) => `<button class="${anyHkTab === k ? 'primary' : ''}" data-hktab="${k}" style="padding:3px 14px">${l}</button>`).join('');
  let body = '';
  if (anyHkTab === 'quick') {
    while (anyQuickCalls.length < 4) anyQuickCalls.push({ opType: 0, callId: 0xff });
    body = `<table class="grid" style="width:auto"><thead><tr><th style="width:50px">No.</th><th style="width:140px">Operation Type</th><th style="width:110px">Call ID</th></tr></thead><tbody>${anyQuickCalls.slice(0, 4).map((q, i) => {
      const n = q.opType === 1 ? 16 : q.opType === 2 ? 24 : q.opType === 3 ? 100 : 0;   // DTMF M1–16 · 2Tone · 5Tone encode lists
      const ids: [number, string][] = [[0xff, 'Off'], ...Array.from({ length: n }, (_, j) => [j, String(j + 1)] as [number, string])];
      return `<tr><td>${i + 1}</td><td>${sel(`data-qi="${i}" data-qf="opType"`, QC_OP, q.opType)}</td><td>${sel(`data-qi="${i}" data-qf="callId"`, ids, q.callId, q.opType === 0)}</td></tr>`; }).join('')}</tbody></table>`;
  } else if (anyHkTab === 'state') {
    while (anyStatus.length < 32) anyStatus.push('');
    body = `<table class="grid" style="max-width:520px"><thead><tr><th style="width:50px">No.</th><th>State Content</th></tr></thead><tbody>${anyStatus.slice(0, 32).map((m, i) => `<tr><td>${i + 1}</td><td><input class="cell-in" data-xi="${i}" value="${esc(m)}" maxlength="32" style="width:100%"></td></tr>`).join('')}</tbody></table>`;
  } else {
    while (anyHotKeys.length < 18) anyHotKeys.push({ mode: 0xff, menu: 0xff, callType: 0xff, digiCallType: 0xff, callObject: -1, content: 0xff });   // factory form, before a Read
    const cts: [number, string][] = [[-1, 'Off'], ...(contacts as any[]).filter((c) => c._k != null && c._k < 100000).map((c) => [c._k, String(c.alias || `Contact ${c._k + 1}`)] as [number, string])];
    const qcs: [number, string][] = [[-1, 'Off'], [0, 'QuickCall 1'], [1, 'QuickCall 2'], [2, 'QuickCall 3'], [3, 'QuickCall 4']];
    const smsO: [number, string][] = [[0xff, 'Off'], ...anySms.map((m, j) => [j, m] as [number, string]).filter(([, m]) => !!m)];
    const stO: [number, string][] = [[0xff, 'Off'], ...anyStatus.map((m, j) => [j, m] as [number, string]).filter(([, m]) => !!m)];
    body = `<table class="grid"><thead><tr><th style="width:90px">Key</th><th style="width:90px">Mode</th><th style="width:130px">Menu</th><th style="width:100px">Call Type</th><th style="width:160px">Call Object</th><th style="width:150px">Digi Call Type</th><th>Content</th></tr></thead><tbody>${anyHotKeys.slice(0, 18).map((k, i) => {
      const menu = k.mode === 1, dig = !menu && k.callType === 1, ana = !menu && k.callType === 0;
      const content = dig && k.digiCallType === 3 ? smsO : dig && k.digiCallType === 5 ? stO : [[0xff, 'Off']] as [number, string][];
      return `<tr><td>${HK_KEYS[i]}</td><td>${sel(`data-hi="${i}" data-hf="mode"`, HK_MODE, k.mode)}</td>
        <td>${sel(`data-hi="${i}" data-hf="menu"`, [[0, 'Off'], ...HK_MENU], k.menu, !menu)}</td>
        <td>${sel(`data-hi="${i}" data-hf="callType"`, HK_CALLTYPE, k.callType, menu)}</td>
        <td>${sel(`data-hi="${i}" data-hf="callObject"`, dig ? cts : ana ? qcs : [[-1, 'Off']], k.callObject, !(dig || ana))}</td>
        <td>${sel(`data-hi="${i}" data-hf="digiCallType"`, HK_DIGI, k.digiCallType, !dig)}</td>
        <td>${sel(`data-hi="${i}" data-hf="content"`, content, k.content, !(dig && (k.digiCallType === 3 || k.digiCallType === 5)))}</td></tr>`; }).join('')}</tbody></table>`;
  }
  host.innerHTML = `<div style="display:flex;gap:2px;margin-bottom:8px">${tabs}</div>${body}`;
  host.querySelectorAll<HTMLButtonElement>('[data-hktab]').forEach((b) => b.onclick = () => { anyHkTab = b.dataset.hktab as any; renderAnyHotKey(); });
  host.oninput = host.onchange = (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement; const d = (t as any).dataset;
    if (d.xi != null) { anyStatus[+d.xi] = (t as HTMLInputElement).value.replace(/[^\x20-\x7e]/g, ''); anyStatusDirty = true; return; }
    if (d.qi != null) { anyQuickCalls[+d.qi][d.qf] = Number(t.value); anyQuickCallDirty = true; if (e.type === 'change') renderAnyHotKey(); return; }
    if (d.hi != null) { anyHotKeys[+d.hi][d.hf] = Number(t.value); anyHotKeyDirty = true; if (e.type === 'change') renderAnyHotKey(); }   // OEM greying follows mode / call type
  };
}
// ---- DTMF Setting (signaling) ----
let anyDtmfSet: any = {}; let anyDtmfSetDirty = false;
const DTMF_SYMS: [number, string][] = '0123456789ABCD*#'.split('').map((c, i) => [i, c]);
const DTMF_RESP: [number, string][] = [[0, 'None'], [1, 'Tone'], [2, 'Tone + Respond']];
function renderAnytoneDtmfSet(): void {
  const el = document.getElementById('anyDtmfSetBody'); if (!el) return;
  const s = anyDtmfSet ?? {} as any;
  const sel = (f: string, opts: [number, string][], v: any) => `<select data-ds="${f}">${opts.map(([val, lab]) => `<option value="${val}" ${val === v ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`;
  const num = (f: string, v: any, step = 10, max = 2550) => `<input type="number" min="0" max="${max}" step="${step}" data-ds="${f}" value="${v ?? 0}" style="width:90px">`;
  const txt = (f: string, v: any, ml: number) => `<input type="text" data-ds="${f}" value="${esc(v ?? '')}" maxlength="${ml}" spellcheck="false" style="font-family:monospace;width:150px" placeholder="0-9 A-D * #">`;
  const chk = (f: string, v: boolean) => `<span><input type="checkbox" data-ds="${f}"${v ? ' checked' : ''}></span>`;
  // OEM DTMF Setting dialog order (left column) + the "DTMF Encode" M1–M16 frame (right column). Transmitting Time + M1–M16
  // live in General settings (0x23 / +0x500), so they edit v1Settings like the Optional Setting page.
  const dur = v1SettingsSchema.find((f) => f.key === 'dtmfDur') as any;
  const gsel = (k: string, opts: [number, string][]) => `<select data-gs="${k}" style="min-width:170px">${opts.map(([val, lab]) => `<option value="${val}" ${val === Number(v1Settings[k] ?? 0) ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`;
  const mrow = (n: number) => `<div style="display:flex;gap:8px;align-items:center;margin:2px 0"><span style="width:34px;text-align:right">M${n}</span><input type="text" data-gs="dtmfM${n}" value="${esc(String(v1Settings['dtmfM' + n] ?? ''))}" maxlength="16" spellcheck="false" style="font-family:monospace;width:200px"></div>`;
  el.classList.remove('form4'); el.style.maxWidth = 'none';
  el.innerHTML = `<div style="display:flex;gap:32px;align-items:flex-start;flex-wrap:wrap"><div class="form4" style="grid-template-columns:auto auto;max-width:520px">` + [
    fieldRow('DTMF Transmitting Time', gsel('dtmfDur', dur?.options ?? [50, 100, 200, 300, 500].map((m, i) => [i, m + 'Millisecond'] as [number, string]))),
    fieldRow('DTMF Self ID', txt('selfId', s.selfId, 3)),
    fieldRow('DTMF Interval Character', sel('intervalSymbol', DTMF_SYMS, s.intervalSymbol)),
    fieldRow('Group Code', sel('groupCode', DTMF_SYMS, s.groupCode)),
    fieldRow('Decoding Response', sel('response', DTMF_RESP, s.response)),
    fieldRow('First Digit Time[ms]', num('firstDigitMs', s.firstDigitMs)),
    fieldRow('Pretime[ms]', num('preTimeMs', s.preTimeMs)),
    fieldRow('Auto Reset Time[s]', num('autoResetSec', s.autoResetSec, 1, 255)),
    fieldRow('Time-Lapse After Encode[ms]', num('postEncodeMs', s.postEncodeMs)),
    fieldRow('PTT ID Pause Time[s]', num('pttIdPauseSec', s.pttIdPauseSec, 1, 255)),
    fieldRow('D Code Pause[s]', num('dCodePauseSec', s.dCodePauseSec, 1, 255)),
    fieldRow('Side Tone', chk('sidetone', s.sidetone)),
    fieldRow('PTT ID', chk('pttIdEnabled', s.pttIdEnabled)),
    fieldRow('PTT ID Starting(BOT)', txt('botId', s.botId, 16)),
    fieldRow('PTT ID Ending(EOT)', txt('eotId', s.eotId, 16)),
    fieldRow('Remotely Kill', txt('killId', s.killId, 16)),
    fieldRow('Remotely Stun', txt('stunId', s.stunId, 16)),
  ].join('') + `</div><fieldset style="border:1px solid var(--border,#ccc);border-radius:6px;padding:8px 12px"><legend>DTMF Encode</legend>${Array.from({ length: 16 }, (_, i) => mrow(i + 1)).join('')}<div class="muted" style="margin-top:6px">Please Input 0~9,A,B,C,D,*,#</div><button type="button" id="anySpecialCall" style="margin-top:8px">Special Call</button>
    <div id="anySpcPanel" style="display:none;margin-top:8px;padding:8px;border:1px solid var(--border,#ccc);border-radius:6px"><div style="font-weight:600;margin-bottom:6px">DTMF Special Call</div>
      ${fieldRow('Choose Calling Type', '<select id="anySpcType"><option>ANI</option></select>')}${fieldRow('The Other Side ID', '<input id="anySpcId" type="text" value="000" maxlength="16" spellcheck="false" style="font-family:monospace;width:90px">')}
      <div style="display:flex;gap:8px;margin-top:6px"><button type="button" id="anySpcOk">OK</button><button type="button" id="anySpcCancel">Cancel</button></div></div></fieldset></div>`;
  el.querySelectorAll<HTMLElement>('[data-gs]').forEach((g) => { g.oninput = g.onchange = (e) => {
    e.stopPropagation(); const t = e.target as HTMLInputElement; const k = t.dataset.gs!;
    if (t.tagName === 'SELECT') v1Settings[k] = Number(t.value); else { t.value = t.value.toUpperCase().replace(/[^0-9A-D*#]/g, ''); v1Settings[k] = t.value; }
    settingsDirty = true;
  }; });
  // OEM "DTMF Special Call" (Calling Type = ANI only): it has NO storage of its own — OK composes
  // Other Side ID + DTMF Interval Character + DTMF Self ID into M1 (OEM write capture 2026-12-21: 456 / * / 789 → M1 "456*789").
  const spc = document.getElementById('anySpecialCall'), pnl = document.getElementById('anySpcPanel');
  if (spc && pnl) {
    spc.onclick = () => { pnl.style.display = 'block'; };
    ($('anySpcCancel') as HTMLButtonElement).onclick = () => { pnl.style.display = 'none'; };
    const idIn = $('anySpcId') as HTMLInputElement; idIn.oninput = (e) => { e.stopPropagation(); idIn.value = idIn.value.toUpperCase().replace(/[^0-9A-D*#]/g, ''); };
    ($('anySpcOk') as HTMLButtonElement).onclick = () => {
      const sym = '0123456789ABCD*#'[Number(s.intervalSymbol) & 0x0f] ?? '';
      v1Settings.dtmfM1 = (idIn.value + sym + String(s.selfId ?? '')).slice(0, 16); settingsDirty = true; renderAnytoneDtmfSet();
    };
  }

  el.oninput = el.onchange = (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement; const f = (t as any).dataset.ds; if (!f) return;
    if ((t as HTMLInputElement).type === 'checkbox') s[f] = (t as HTMLInputElement).checked;
    else if ((t as HTMLInputElement).type === 'text') s[f] = (t as HTMLInputElement).value.toUpperCase().replace(/[^0-9A-D*#]/g, '');
    else s[f] = Number((t as HTMLInputElement).value) || 0;
    anyDtmfSetDirty = true;
  };
}
// ---- 2-Tone Setting ----
let any2toneSet: any = {}; let any2toneSetDirty = false;
let anyTwoToneDec: any[] = []; let anyTwoToneDecDirty = false; let any2Tab: 'enc' | 'dec' = 'enc';
function renderAny2toneSet(): void {
  const host = document.getElementById('any2toneSetBody'); if (!host) return;
  // OEM 2Tone dialog: Encode tab = settings + 24-row encode list (side by side); Decode tab = 16-row decode list. Rows are fixed:
  // a row with a tone or a name is present (OEM write capture 2026-12-21).
  host.classList.remove('form4'); host.style.maxWidth = 'none';
  const tabs = `<div style="display:flex;gap:2px;margin-bottom:8px"><button class="${any2Tab === 'enc' ? 'primary' : ''}" data-2tab="enc" style="padding:3px 14px">Encode</button><button class="${any2Tab === 'dec' ? 'primary' : ''}" data-2tab="dec" style="padding:3px 14px">Decode</button></div>`;
  const tone = (v: number) => (v > 0 ? Number(v).toFixed(1) : '');
  const RESP: [number, string][] = [[0, 'None'], [1, 'Beep Tone'], [2, 'Beep Tone & Respond']];
  if (any2Tab === 'dec') {
    const rows = Array.from({ length: 16 }, (_, i) => anyTwoToneDec.find((t) => t.index === i) ?? { index: i, toneA: 0, toneB: 0, response: 0, name: '' });
    host.innerHTML = tabs + `<table class="grid" style="width:auto"><thead><tr><th>NO.</th><th>1st Tone Frequency[Hz]</th><th>2nd Tone Frequency[Hz]</th><th>Decoding Response</th><th>Name</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${r.index + 1}</td>
      <td><input class="cell-in" type="number" step="0.1" min="0" data-2d="${r.index}" data-2k="toneA" value="${tone(r.toneA)}" style="width:110px"></td><td><input class="cell-in" type="number" step="0.1" min="0" data-2d="${r.index}" data-2k="toneB" value="${tone(r.toneB)}" style="width:110px"></td>
      <td><select class="cell-in" data-2d="${r.index}" data-2k="response">${RESP.map(([c, l]) => `<option value="${c}"${c === r.response ? ' selected' : ''}>${l}</option>`).join('')}</select></td>
      <td><input class="cell-in" data-2d="${r.index}" data-2k="name" value="${esc(r.name ?? '')}" maxlength="7" style="width:100px"></td></tr>`).join('')}</tbody></table>`;
    host.querySelectorAll<HTMLButtonElement>('[data-2tab]').forEach((b) => b.onclick = () => { any2Tab = b.dataset['2tab'] as any; renderAny2toneSet(); });
    host.oninput = host.onchange = (e) => { const t = e.target as HTMLInputElement; const d = t.dataset; if (d['2d'] == null) return; const i = Number(d['2d']);
      let row = anyTwoToneDec.find((x) => x.index === i); if (!row) { row = { index: i, toneA: 0, toneB: 0, response: 0, name: '' }; anyTwoToneDec.push(row); }
      row[d['2k']!] = d['2k'] === 'name' ? t.value : (Number(t.value) || 0); anyTwoToneDecDirty = true; };
    return;
  }
  const encRows = Array.from({ length: 24 }, (_, i) => (anyTwoTone as any[]).find((t) => t.index === i) ?? { index: i, toneA: 0, toneB: 0, name: '' });
  host.innerHTML = tabs + `<div style="display:flex;gap:24px;align-items:flex-start;flex-wrap:wrap"><div id="any2toneSetInner" class="form4" style="grid-template-columns:auto auto"></div>
    <table class="grid" style="width:auto"><thead><tr><th>NO.</th><th>1st Tone Frequency[Hz]</th><th>2nd Tone Frequency[Hz]</th><th>Name</th></tr></thead><tbody>${encRows.map((r) => `<tr><td>${r.index + 1}</td>
      <td><input class="cell-in" type="number" step="0.1" min="0" data-2e="${r.index}" data-2k="toneA" value="${tone(r.toneA)}" style="width:110px"></td><td><input class="cell-in" type="number" step="0.1" min="0" data-2e="${r.index}" data-2k="toneB" value="${tone(r.toneB)}" style="width:110px"></td>
      <td><input class="cell-in" data-2e="${r.index}" data-2k="name" value="${esc(r.name ?? '')}" maxlength="7" style="width:100px"></td></tr>`).join('')}</tbody></table></div>`;
  host.querySelectorAll<HTMLButtonElement>('[data-2tab]').forEach((b) => b.onclick = () => { any2Tab = b.dataset['2tab'] as any; renderAny2toneSet(); });
  host.querySelectorAll<HTMLInputElement>('[data-2e]').forEach((inp) => inp.oninput = (e) => { e.stopPropagation(); const i = Number(inp.dataset['2e']);
    let row = (anyTwoTone as any[]).find((x) => x.index === i); if (!row) { row = { index: i, toneA: 0, toneB: 0, name: '' }; (anyTwoTone as any[]).push(row); }
    row[inp.dataset['2k']!] = inp.dataset['2k'] === 'name' ? inp.value : (Number(inp.value) || 0); anyTwoToneDirty = true; });
  const el = document.getElementById('any2toneSetInner')!;
  const s = any2toneSet ?? {} as any;
  const chk = (f: string, v: boolean) => `<span><input type="checkbox" data-ts="${f}"${v ? ' checked' : ''}></span>`;
  // OEM 2Tone ▸ Encode settings (OEM probe 2026-12-21): durations raw ×0.1 s (OEM list starts at 0.5 s), gap ×100 ms, auto reset s.
  const dsel = (f: string, v: number, lo: number, hi: number, lab: (n: number) => string, mul: number) => { const raw = Math.round((v || 0) / mul);
    const o = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i); if (!o.includes(raw)) o.unshift(raw);
    return `<select data-ts="${f}" data-mul="${mul}">${o.map((n) => `<option value="${n}"${n === raw ? ' selected' : ''}>${lab(n)}</option>`).join('')}</select>`; };
  const sec = (n: number) => (n / 10).toFixed(1);
  el.innerHTML = [
    fieldRow('1st Tone Duration[s]', dsel('firstToneMs', s.firstToneMs, 5, 255, sec, 100)),
    fieldRow('2nd Tone Duration[s]', dsel('secondToneMs', s.secondToneMs, 5, 255, sec, 100)),
    fieldRow('Long Tone Duration[s]', dsel('longToneMs', s.longToneMs, 5, 255, sec, 100)),
    fieldRow('Gap Time[ms]', dsel('gapMs', s.gapMs, 0, 255, (n) => String(n * 100), 100)),
    fieldRow('Auto Reset Time[s]', dsel('autoResetSec', s.autoResetSec, 0, 255, String, 1)),
    fieldRow('Side Tone', chk('sidetone', s.sidetone)),
  ].join('');
  el.oninput = el.onchange = (e) => { const t = e.target as HTMLInputElement; const f = t.dataset.ts; if (!f) return; s[f] = t.type === 'checkbox' ? t.checked : (Number(t.value) || 0) * Number(t.dataset.mul ?? 1); any2toneSetDirty = true; };
}
// ---- 5-Tone Setting ----
let any5toneSet: any = {}; let any5toneSetDirty = false;
const FT_STD: [number, string][] = ['ZVEI1', 'ZVEI2', 'ZVEI3', 'PZVEI', 'DZVEI', 'PDZVEI', 'CCIR1', 'CCIR2', 'PCCIR', 'EEA', 'EuroSignal', 'NATEL', 'MODAT', 'CCITT', 'EIA'].map((n, i) => [i, n]);
const FT_RESP: [number, string][] = [[0, 'None'], [1, 'Beep Tone'], [2, 'Beep Tone & Respond']];   // OEM 60057–60059
let anyFiveToneFns: any[] = []; let anyFiveToneFnDirty = false; let anyFtFn = 0;
const FT_FUNC: [number, string][] = ['Squelch Off', 'Call All', 'Emergency Alarm', 'Remotely Kill', 'Remotely Stun', 'Remotely Wake Up', 'Msg Group'].map((n, i) => [i, n]);
const FT_STOP: [number, string][] = [[0, 'Off'], [11, 'B'], [12, 'C'], [13, 'D'], [15, 'F']];
// OEM 5Tone dialog, one page (labels = english.ini 60043–60319; units/bytes proven by OEM probes 2026-12-21). The 100-row
// encode list is FIXED like the OEM: a row with an Encode ID is present; clearing the ID removes it.
function renderAny5toneSet(): void {
  const el = document.getElementById('any5toneSetBody'); if (!el) return;
  const s = any5toneSet ?? {} as any;
  el.classList.remove('form4'); el.style.maxWidth = 'none';
  const opt = (o: [number, string][], v: number) => (o.some(([c]) => c === v) ? o : [...o, [v, String(v)] as [number, string]]).map(([c, l]) => `<option value="${c}"${c === v ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const sel = (f: string, o: [number, string][], v: any, attr = 'data-fs') => `<select ${attr}="${f}">${opt(o, Number(v ?? 0))}</select>`;
  const ms10 = (f: string, v: any) => sel(f, Array.from({ length: 256 }, (_, n) => [n * 10, String(n * 10)] as [number, string]), v);
  const rng = (lo: number, hi: number) => Array.from({ length: hi - lo + 1 }, (_, i) => [lo + i, String(lo + i)] as [number, string]);
  const txt = (f: string, v: any, ml: number, w = 150) => `<input type="text" data-fs="${f}" value="${esc(v ?? '')}" maxlength="${ml}" spellcheck="false" style="font-family:monospace;width:${w}px">`;
  const chk = (f: string, v: boolean, lab: string) => `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-fs="${f}"${v ? ' checked' : ''}>${lab}</label>`;
  const std = FIVETONE_STD_NAMES.map((n, i) => [i, n] as [number, string]);
  while (anyFiveToneFns.length < 16) anyFiveToneFns.push({ function: 0, response: 0, id: '', name: '' });
  const fn = anyFiveToneFns[anyFtFn];
  const units = Number(s.decUnits ?? 0);
  const rows = Array.from({ length: 100 }, (_, i) => (anyFiveTone as any[]).find((f) => f.index === i) ?? { index: i, standard: 0, id: '', toneMs: 70, name: '' });
  el.innerHTML = `<div style="display:grid;grid-template-columns:repeat(2,minmax(340px,460px));gap:12px 20px;align-items:start">
    <fieldset class="v1-oem-grp"><legend>Decode</legend><div class="form4" style="grid-template-columns:auto auto">
      ${fieldRow('Self ID', txt('decodeId', s.decodeId, 14))}${fieldRow('Decode Standard', sel('decodingStandard', std, s.decodingStandard))}
      ${fieldRow('Decoding Response', sel('decodingResponse', FT_RESP, s.decodingResponse))}${fieldRow('Time Of Decode Tone[ms]', sel('decodingToneMs', rng(0, 255), s.decodingToneMs))}
      ${fieldRow('Decode Time[ms]', ms10('decodeTimeMs', s.decodeTimeMs))}
      ${fieldRow('5TONE Dec Units', `<span style="display:flex;gap:4px">${Array.from({ length: 7 }, (_, b) => `<input type="checkbox" data-ftunit="${b}"${(units >> b) & 1 ? ' checked' : ''}>`).join('')}</span>`)}
      <span></span>${chk('dispAnyId', !!s.dispAnyId, 'Disp AnyID')}</div></fieldset>
    <fieldset class="v1-oem-grp"><legend>Infomation Code Function${anyFtFn + 1}</legend><div class="form4" style="grid-template-columns:auto auto">
      ${fieldRow('Infomation ID NO.', `<select data-ftfnno>${opt(rng(1, 16), anyFtFn + 1)}</select>`)}
      ${fieldRow('Function Option', sel('function', FT_FUNC, fn.function, 'data-ftfn'))}${fieldRow('Decoding Response', sel('response', FT_RESP, fn.response, 'data-ftfn'))}
      ${fieldRow('Infomation ID', `<input data-ftfn="id" value="${esc(fn.id ?? '')}" maxlength="24" spellcheck="false" style="font-family:monospace;width:150px">`)}
      ${fieldRow('Function Name', `<input data-ftfn="name" value="${esc(fn.name ?? '')}" maxlength="15" spellcheck="false" style="width:150px">`)}</div></fieldset>
    <fieldset class="v1-oem-grp" style="grid-column:1/-1"><legend>Encode</legend><div class="form4" style="grid-template-columns:auto auto auto auto">
      ${fieldRow('Pretime[ms]', ms10('preTimeMs', s.preTimeMs))}${fieldRow('First Tone Lenght[ms]', ms10('firstToneMs', s.firstToneMs))}
      ${fieldRow('Auto Reset Time[s]', sel('autoResetSec', rng(0, 255), s.autoResetSec))}${fieldRow('Stop Code', sel('stopCode', FT_STOP, s.stopCode))}
      ${fieldRow('Time-Lapse After Encode[ms]', ms10('postDecodeMs', s.postDecodeMs))}${fieldRow('Stop Time Lenght[ms]', ms10('stopTimeMs', s.stopTimeMs))}
      ${fieldRow('PTT ID Pause Time[s]', sel('pttId', rng(0, 255), s.pttId))}${fieldRow('First Tone Lenght After Stop[ms]', ms10('delayAfterStopMs', s.delayAfterStopMs))}
      <span></span>${chk('sidetone', !!s.sidetone, 'Side Tone')}</div></fieldset>
    <fieldset class="v1-oem-grp"><legend>PTT ID Starting(BOT)</legend><div class="form4" style="grid-template-columns:auto auto">
      ${fieldRow('Encode ID', txt('botId', s.botId, 24))}${fieldRow('Standard', sel('botStandard', std, s.botStandard))}${fieldRow('Time Of Encode Tone[ms]', sel('botToneMs', rng(0, 255), s.botToneMs))}</div></fieldset>
    <fieldset class="v1-oem-grp"><legend>PTT ID Ending(EOT)</legend><div class="form4" style="grid-template-columns:auto auto">
      ${fieldRow('Encode ID', txt('eotId', s.eotId, 24))}${fieldRow('Standard', sel('eotStandard', std, s.eotStandard))}${fieldRow('Time Of Encode Tone[ms]', sel('eotToneMs', rng(0, 255), s.eotToneMs))}</div></fieldset>
  </div>
  <div class="gridwrap" style="margin-top:12px;max-height:420px"><table class="grid"><thead><tr><th style="width:50px">NO.</th><th>Encode ID</th><th>Encode/Decode Standard</th><th>Time Of Encode Tone[ms]</th><th>Name</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${r.index + 1}</td><td><input class="cell-in" data-ftr="${r.index}" data-ftk="id" value="${esc(r.id ?? '')}" maxlength="40" spellcheck="false" style="font-family:monospace;width:220px"></td>
      <td><select class="cell-in" data-ftr="${r.index}" data-ftk="standard">${opt(std, r.standard ?? 0)}</select></td>
      <td><select class="cell-in" data-ftr="${r.index}" data-ftk="toneMs">${opt(rng(0, 255), r.toneMs ?? 70)}</select></td>
      <td><input class="cell-in" data-ftr="${r.index}" data-ftk="name" value="${esc((r.name ?? '').trimEnd())}" maxlength="7" style="width:90px"></td></tr>`).join('')}
  </tbody></table></div>`;
  el.oninput = el.onchange = (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement; const d = (t as any).dataset;
    if ('ftfnno' in d) { if (e.type === 'change') { anyFtFn = Number(t.value) - 1; renderAny5toneSet(); } return; }
    if (d.ftfn) { anyFiveToneFns[anyFtFn][d.ftfn] = t.tagName === 'SELECT' ? Number(t.value) : (d.ftfn === 'id' ? t.value.toUpperCase().replace(/[^0-9A-F]/g, '') : t.value); anyFiveToneFnDirty = true; return; }
    if (d.ftunit != null) { const b = Number(d.ftunit); s.decUnits = ((Number(s.decUnits) || 0) & ~(1 << b)) | ((t as HTMLInputElement).checked ? 1 << b : 0); any5toneSetDirty = true; return; }
    if (d.ftr != null) { const i = Number(d.ftr); let row = (anyFiveTone as any[]).find((f) => f.index === i); if (!row) { row = { index: i, standard: 0, id: '', toneMs: 70, name: '' }; (anyFiveTone as any[]).push(row); }
      row[d.ftk] = t.tagName === 'SELECT' ? Number(t.value) : (d.ftk === 'id' ? (t.value = t.value.toUpperCase().replace(/[^0-9A-F]/g, '')) : t.value); anyFiveToneDirty = true; return; }
    const f = d.fs; if (!f) return;
    if ((t as HTMLInputElement).type === 'checkbox') s[f] = (t as HTMLInputElement).checked;
    else if ((t as HTMLInputElement).type === 'text') s[f] = (t as HTMLInputElement).value.toUpperCase().replace(/[^0-9A-F]/g, '');
    else s[f] = Number(t.value) || 0;
    any5toneSetDirty = true;
  };
}
let anyRoamCh: any[] = []; let anyRoamZone: any[] = []; let anyRoamChDirty = false; let anyRoamZoneDirty = false;
function renderAnytoneRoaming(): void {
  const rc = document.getElementById('anyRoamChRows');
  if (rc) {
    const inp = (i: number, f: string, v: any, extra = '') => `<input class="cell-in" data-i="${i}" data-rf="${f}" value="${esc(String(v ?? ''))}" ${extra}>`;
    rc.innerHTML = anyRoamCh.length ? anyRoamCh.map((c, i) => `<tr><td>${i + 1}</td><td>${inp(i, 'name', c.name, 'maxlength="16"')}</td><td>${inp(i, 'rxMHz', (c.rxMHz ?? 0).toFixed(5), 'type="number" step="0.00001" style="width:110px"')}</td><td>${inp(i, 'txMHz', (c.txMHz ?? 0).toFixed(5), 'type="number" step="0.00001" style="width:110px"')}</td><td>${inp(i, 'colorCode', c.colorCode, 'type="number" min="0" max="15" style="width:55px"')}</td><td><select class="cell-in" data-i="${i}" data-rf="slot"><option value="0" ${!c.slot ? 'selected' : ''}>TS1</option><option value="1" ${c.slot ? 'selected' : ''}>TS2</option></select></td></tr>`).join('') : '<tr><td colspan="6" class="placeholder">No roaming channels</td></tr>';
    rc.oninput = (e) => { const t = e.target as HTMLInputElement | HTMLSelectElement; const f = (t as any).dataset.rf; if (!f) return; const row = anyRoamCh[+(t as any).dataset.i]; const num = ['rxMHz', 'txMHz', 'colorCode', 'slot'].includes(f); row[f] = num ? (parseFloat((t as HTMLInputElement).value) || 0) : (t as HTMLInputElement).value; anyRoamChDirty = true; };
  }
  const rz = document.getElementById('anyRoamZoneRows');
  if (rz) {
    // Each roaming zone holds roaming-CHANNEL slot indices. Build options from the roam-channel list (slot index -> name).
    const rcOpt = (sel: number[]) => anyRoamCh.map((c: any) => `<option value="${c.index}" ${sel.includes(c.index) ? 'selected' : ''}>${esc(c.name || ('RoamCh ' + (c.index + 1)))}</option>`).join('');
    rz.innerHTML = anyRoamZone.length ? anyRoamZone.map((z, i) => {
      const mem = (z.members as number[]) ?? [];
      return `<tr><td>${i + 1}</td>
        <td><input class="cell-in" data-zi="${i}" data-zf="name" value="${esc(z.name ?? '')}" maxlength="16"></td>
        <td><select class="cell-in" data-zi="${i}" data-zf="members" multiple size="4" style="min-width:160px">${rcOpt(mem)}</select>
          <span class="muted" style="font-size:11px">${mem.length} ch · ⌘-click to multi-select</span></td></tr>`;
    }).join('') : '<tr><td colspan="3" class="placeholder">No roaming zones — read the radio</td></tr>';
    rz.onchange = rz.oninput = (e) => {
      const t = e.target as HTMLInputElement | HTMLSelectElement; const zi = (t as any).dataset.zi; const zf = (t as any).dataset.zf; if (zi == null || !zf) return;
      const row = anyRoamZone[+zi];
      if (zf === 'members') row.members = Array.from((t as HTMLSelectElement).selectedOptions).map((o) => parseInt(o.value, 10));
      else row.name = (t as HTMLInputElement).value;
      anyRoamZoneDirty = true;
    };
  }
}
const FIVETONE_STD_NAMES = ['ZVEI1', 'ZVEI2', 'ZVEI3', 'PZVEI', 'DZVEI', 'PDZVEI', 'CCIR1', 'CCIR2', 'PCCIR', 'EEA', 'EuroSignal', 'NATEL', 'MODAT', 'CCITT', 'EIA'];
const tin = (v: any, i: number, f: string, extra = '') => `<input class="cell-in" data-i="${i}" data-f="${f}" value="${esc(String(v ?? ''))}" ${extra}>`;
function renderAnytoneAnalog(): void {
  const dt = document.getElementById('anyDtmfRows');
  if (dt) {   // OEM Analog Address Book: No. · Number · Name, fixed rows; the OEM compacts entries on write (planner does too)
    while (anyDtmf.length < 128) anyDtmf.push({ index: anyDtmf.length, number: '', name: '' } as any);
    dt.innerHTML = anyDtmf.slice(0, 128).map((d: any, i) => `<tr><td>${i + 1}</td><td>${tin(d.number, i, 'number', 'maxlength="14"')}</td><td>${tin(d.name, i, 'name', 'maxlength="15"')}</td></tr>`).join('');
    dt.oninput = (e) => { const t = e.target as HTMLInputElement; if (!t.dataset.i) return; if (t.dataset.f === 'number') t.value = t.value.toUpperCase().replace(/[^0-9A-D*#]/g, ''); (anyDtmf[+t.dataset.i] as any)[t.dataset.f!] = t.value; anyDtmfDirty = true; }; }
  const tt = document.getElementById('any2toneRows');
  if (tt) { tt.innerHTML = anyTwoTone.length ? anyTwoTone.map((t: any, i) => `<tr><td>${i + 1}</td><td>${tin(t.name, i, 'name', 'maxlength="7"')}</td><td>${tin((t.toneA ?? 0).toFixed(1), i, 'toneA', 'type="number" step="0.1"')}</td><td>${tin((t.toneB ?? 0).toFixed(1), i, 'toneB', 'type="number" step="0.1"')}</td></tr>`).join('') : '<tr><td colspan="4" class="placeholder">No 2-Tone entries — read the radio</td></tr>';
    tt.oninput = (e) => { const t = e.target as HTMLInputElement; if (!t.dataset.i) return; const row = anyTwoTone[+t.dataset.i] as any; row[t.dataset.f!] = t.dataset.f === 'name' ? t.value : parseFloat(t.value) || 0; anyTwoToneDirty = true; }; }
  const ft = document.getElementById('any5toneRows');
  if (ft) { ft.innerHTML = anyFiveTone.length ? anyFiveTone.map((f: any, i) => `<tr><td>${i + 1}</td><td>${tin(f.name, i, 'name', 'maxlength="7"')}</td><td><select class="cell-in" data-i="${i}" data-f="standard">${FIVETONE_STD_NAMES.map((s, k) => `<option value="${k}" ${k === f.standard ? 'selected' : ''}>${s}</option>`).join('')}</select></td><td>${tin(f.id, i, 'id', 'maxlength="40"')}</td></tr>`).join('') : '<tr><td colspan="4" class="placeholder">No 5-Tone entries — read the radio</td></tr>';
    ft.oninput = (e) => { const t = e.target as HTMLInputElement | HTMLSelectElement; if (!(t as any).dataset.i) return; const row = anyFiveTone[+(t as any).dataset.i] as any; const f2 = (t as any).dataset.f; row[f2] = f2 === 'standard' ? +(t as HTMLSelectElement).value : (t as HTMLInputElement).value; anyFiveToneDirty = true; }; }
}
const ANYTONE_MODELS = new Set(['d878', 'gdat10g']);
function applyPageVisibility(model: string) {
  // Each radio has its own nav tree; show only the active one.
  const v1 = model === 'v1', bf = model === 'bff8hp', any = ANYTONE_MODELS.has(model), dm = model === 'dm32', rt = model === 'rt97', trbo = model === 'mototrbo';
  const nv1 = document.getElementById('navV1');
  const nv3 = document.getElementById('navV3');
  const nbf = document.getElementById('navBF');
  const nany = document.getElementById('navAny');
  const ndm = document.getElementById('navDM32');
  const nrt = document.getElementById('navRT97');
  const ntrbo = document.getElementById('navTrbo');
  if (nv1) nv1.hidden = !v1;
  if (nbf) nbf.hidden = !bf;
  if (nany) nany.hidden = !any;
  if (ndm) ndm.hidden = !dm;
  if (nrt) nrt.hidden = !rt;
  if (ntrbo) ntrbo.hidden = !trbo;
  if (nv3) nv3.hidden = v1 || bf || any || dm || rt || trbo;
  // Tool-menu items are radio-specific too: show each only for the radio it belongs to (the DM-32's
  // Record/Firmware/Picture/etc. tools mirror its CPS; the HD2 uses its own left-nav Firmware page).
  // data-tool-radio may list several models (space-separated), e.g. the Anytone pair "d878 gdat10g".
  document.querySelectorAll<HTMLElement>('[data-tool-radio]').forEach((el) => { el.hidden = !(el.dataset.toolRadio ?? '').split(/\s+/).includes(model); });
  document.querySelectorAll<HTMLElement>('[data-hide-radio]').forEach((el) => { el.hidden = (el.dataset.hideRadio ?? '').split(/\s+/).includes(model); });
  if (any) orderAnytoneNav(model === 'gdat10g');
  const views = bf ? BFF8HP_VIEWS : dm ? DM32_VIEWS : rt ? RT97_VIEWS : any ? ANYTONE_VIEWS : v1 ? V1_VIEWS : trbo ? TRBO_VIEWS : null;
  const active = document.querySelector<HTMLElement>('.navitem.active[data-view]');
  if (views && active && !views.has(active.dataset.view!)) selectView('channels');
}

// The D878UVII and the GD-AT10G share one nav block, but their vendor trees order the nodes differently
// (GD CPS v1.27 tree, read 2026-12-21: Common = Channel, Zone, Scan List, Roaming Zone, FM, Auto Repeater
// Offset, Roaming Channel, Device Information, Optional Setting, Alarm, Local Information, Hot Key;
// Digital = Radio ID List, Contact/Talk Group, Prefabricated SMS, Receive Group Call List, AES Encryption
// Code, Digital Contact List, Friends List, Talk Alias Settings, Encryption Code). The GD's own CPS has no
// APRS, GPS Roaming, Master Id or ARC4 node; those carry data-hide-radio="gdat10g" in index.html.
function anyNavKey(el: HTMLElement): string { return el.dataset.view + (el.dataset.anyenc ? ':' + el.dataset.anyenc : ''); }
const ANY_NAV_D878_ORDER: Record<string, string[]> = {};
const ANY_NAV_GD_ORDER: Record<string, string[]> = {
  anyCommon: ['channels', 'zones', 'scans', 'anyRoamZone', 'anyFm', 'anyOffset', 'anyRoamCh', 'info', 'settings', 'anyAlarm', 'anyLocalInfo', 'anyHotKey'],
  anyDigital: ['radioids', 'contacts', 'anySms', 'rxgroups', 'anyEnc:AES', 'anyDigContacts', 'anyFriends', 'anyTalkAlias', 'anyEnc:BASIC'],
};
function orderAnytoneNav(gd: boolean) {
  for (const grp of ['anyCommon', 'anyDigital']) {
    const sub = document.querySelector<HTMLElement>(`.navsub[data-sub="${grp}"]`); if (!sub) continue;
    const items = Array.from(sub.querySelectorAll<HTMLElement>(':scope > .navitem'));
    if (!ANY_NAV_D878_ORDER[grp]) ANY_NAV_D878_ORDER[grp] = items.map(anyNavKey);   // the HTML order = the D878 OEM tree
    const order = gd ? ANY_NAV_GD_ORDER[grp] : ANY_NAV_D878_ORDER[grp];
    const rank = (el: HTMLElement) => { const i = order.indexOf(anyNavKey(el)); return i < 0 ? 999 : i; };
    items.sort((a, b) => rank(a) - rank(b)).forEach((el) => sub.appendChild(el));
  }
}

// collapsible sidebar groups (Retevis-style)
document.querySelectorAll<HTMLElement>('.navgrp').forEach((grp) => grp.addEventListener('click', () => {
  const sub = document.querySelector<HTMLElement>(`.navsub[data-sub="${grp.dataset.grp}"]`);
  if (!sub) return;
  grp.classList.toggle('collapsed');
  sub.classList.toggle('collapsed');
}));

// default view on load
selectView('channels');

// ---- ports ----
let refreshing = false;
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  const ports = $<HTMLSelectElement>('ports');
  const rb = $<HTMLButtonElement>('refresh');
  rb.disabled = true; rb.innerHTML = '<span class="spin">↻</span> Scanning…';
  try {
    // never let a hung listPorts freeze the button — cap it at 4s
    const list = await Promise.race([
      window.radio.listPorts(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000)),
    ]);
    list.sort((a, b) => (b.isRadio ? 1 : 0) - (a.isRadio ? 1 : 0));
    ports.innerHTML = list.length
      ? list.map((p) => `<option value="${esc(p.path)}">${p.isRadio ? '📻 ' : ''}${esc(p.path)}${p.isRadio ? ' (radio)' : ''}</option>`).join('')
      : '<option value="">— no radio — plug in &amp; power on —</option>';
    const radio = list.find((p) => p.isRadio);
    if (radio) ports.value = radio.path;
  } catch {
    ports.innerHTML = '<option value="">— scan failed, click Refresh —</option>';
  } finally {
    rb.disabled = false; rb.textContent = 'Refresh'; refreshing = false;
  }
}
$('refresh').onclick = refresh;
let progressTarget: { btn: HTMLButtonElement; label: string } | null = null; // shows % on a button during a transfer
let codeplugLoaded = false; // true once a codeplug has been read or opened (so Write can re-flash it)
let v1Mode = false;
let v1TwImage = false;       // the open V1 document is a full OEM .tw image (Save re-encodes the whole codeplug)         // true when a V1 (.tw) codeplug is loaded — Save writes a .tw, not .json
let bffMode = false;        // true when the Baofeng BF-F8HP (UV-5R protocol) is the active radio
let bfDtmf: { codes: string[]; ani: string; alarm: string } = { codes: [], ani: '', alarm: '' };  // BF DTMF code table
let bfDtmfDirty = false;
function renderBFDtmf() {   // appended to #view-settings after renderV1Settings() on a BF read
  const host = document.getElementById('view-settings');
  if (!host || !bffMode) return;
  const codeRows = (bfDtmf.codes ?? []).map((c, i) => `<label>PTT-ID Code ${i + 1}</label><input data-bfd="code" data-i="${i}" type="text" maxlength="5" value="${esc(c)}">`).join('');
  const fs = document.createElement('fieldset');
  fs.innerHTML = `<legend>DTMF Codes <span class="muted" style="font-weight:400;font-size:12px">— digits 0-9 A-D * #</span></legend><div class="form4">
    <label>ANI Code</label><input data-bfd="ani" type="text" maxlength="5" value="${esc(bfDtmf.ani ?? '')}">
    <label>Alarm Code</label><input data-bfd="alarm" type="text" maxlength="3" value="${esc(bfDtmf.alarm ?? '')}">
    ${codeRows}</div>`;
  host.appendChild(fs);
  fs.querySelectorAll<HTMLInputElement>('[data-bfd]').forEach((el) => el.addEventListener('input', () => {
    const k = el.dataset.bfd!;
    if (k === 'ani') bfDtmf.ani = el.value; else if (k === 'alarm') bfDtmf.alarm = el.value; else bfDtmf.codes[+el.dataset.i!] = el.value;
    bfDtmfDirty = true;
  }));
}
// BF-F8HP VFO A/B editor (CHIRP uv5r.py option lists).
const BF_SHIFTD: [number, string][] = [[0, 'Off'], [1, '+'], [2, '-']];
// CHIRP uv5r.py STEP291_LIST (non-"orig" firmware, = the BF-F8HP): index 5 = 20.0 — the old 6-entry list showed 20.0 as "25.0"
const BF_STEP: [number, string][] = ['2.5', '5.0', '6.25', '10.0', '12.5', '20.0', '25.0', '50.0'].map((v, i) => [i, v] as [number, string]);
const BF_VFO_BWS: [number, string][] = [[0, 'Wide'], [1, 'Narrow']];   // CHIRP BANDWIDTH_LIST for vfo.widenarr (0 = Wide — NOT the channel wide bit)
let bfVfos: { a: any; b: any } = { a: null, b: null };
let bfVfoDirty = false;
function renderBFVfo() {
  const host = document.getElementById('view-settings');
  if (!host || !bffMode || !bfVfos.a) return;
  const col = (which: 'a' | 'b', v: any) => `
    <div class="vfocol"><div class="dualhdr">VFO ${which.toUpperCase()}</div><div class="form4">
      <label>Frequency (MHz)</label><input data-bfv="${which}" data-k="freqMHz" type="number" step="0.00001" value="${v.freqMHz || ''}">
      <label>Offset (MHz)</label><input data-bfv="${which}" data-k="offsetMHz" type="number" step="0.00001" value="${v.offsetMHz || ''}">
      <label>Shift</label><select data-bfv="${which}" data-k="sftd">${opts(BF_SHIFTD, v.sftd)}</select>
      <label>RX CTCSS/DCS</label><select data-bfv="${which}" data-k="rxTone">${toneOptions(v.rxTone)}</select>
      <label>TX CTCSS/DCS</label><select data-bfv="${which}" data-k="txTone">${toneOptions(v.txTone)}</select>
      <label>TX Power</label><select data-bfv="${which}" data-k="power">${opts(BF_PWS, v.power)}</select>
      <label>Band Width</label><select data-bfv="${which}" data-k="wide">${opts(BF_VFO_BWS, v.wide)}</select>
      <label>Step (kHz)</label><select data-bfv="${which}" data-k="step">${opts(BF_STEP, v.step)}</select>
      <label>PTT-ID (S-CODE)</label><select data-bfv="${which}" data-k="scode">${opts(BF_SCODE, v.scode)}</select>
    </div></div>`;
  const fs = document.createElement('fieldset');
  fs.innerHTML = `<legend>VFO A / B</legend><div style="display:flex;gap:18px;flex-wrap:wrap">${col('a', bfVfos.a)}${col('b', bfVfos.b)}</div>`;
  host.appendChild(fs);
  fs.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-bfv]').forEach((el) => el.addEventListener('input', () => {
    const v = bfVfos[el.dataset.bfv as 'a' | 'b']; const k = el.dataset.k!;
    if (k === 'rxTone' || k === 'txTone') v[k] = parseTone((el as HTMLInputElement).value);
    else if (k === 'freqMHz' || k === 'offsetMHz') v[k] = parseFloat((el as HTMLInputElement).value) || 0;
    else v[k] = parseInt((el as HTMLInputElement).value, 10) || 0;
    bfVfoDirty = true;
  }));
}
let rt97Mode = false;       // true when the Retevis RT97S GMRS repeater is the active radio
let rt97Base: Array<Record<string, unknown>> = []; // last-read RT97 channels (for write-back)
let rt97Settings: Record<string, number | boolean | string> = {}; // RT97 settings values (embed1/2 are strings)
let dm32Mode = false;       // true when the Baofeng DM-32UV is the active radio
let dm32Base: Array<Record<string, unknown>> = []; // last-read DM32Channel[] — preserves per-field data for write-back
let dm32Zones: Array<Record<string, unknown>> = [];     // as-read DM32 records (carry slot `index`) for write-back
let dm32ScanLists: Array<Record<string, unknown>> = [];
let dm32RadioIds: Array<Record<string, unknown>> = [];
let dm32Contacts: Array<Record<string, unknown>> = [];
// DM-32 talk groups: channels/VFOs link to the STORAGE SLOT (id = slot+1, 0 = none), not to the position in the list (the
// list skips empty/freed slots). These map a link id ⇄ an index into `contacts` (each DM-32 contact carries `slot`).
let dm32DeletedSlots = new Set<number>();
function dm32ContactIdxOfLink(id: number): number { if (!id) return -1; return dm32Contacts.findIndex((c: any) => c.index === id - 1); }
function dm32LinkOfContactIdx(ix: number, valid: boolean): number { if (!valid || ix < 0) return 0; const c: any = contacts[ix]; return c ? (typeof c.slot === 'number' ? c.slot + 1 : 0) : 0; }

let dm32QuickText: Array<Record<string, unknown>> = [];
let dm32RxGroups: Array<Record<string, unknown>> = [];
let dm32EmergNames: string[] = [];
let dm32EncryptNames: string[] = [];
let anytoneMode = false;    // true when an Anytone (D878UVII+ / GD-AT10G, dmrconfig protocol) is active
let anyVfoBase: any[] = []; let anyVfos: Channel[] = []; let anyVfoDirty = false; let anyVfoModal = -1;   // Anytone/GD VFO A/B = channel slots 4000/4001 (0x00FC0800)
let anytoneBase: Array<Record<string, unknown>> = []; // last-read AnytoneChannel[] — preserves index + non-grid fields for write-back
// Full as-read Anytone record arrays (carry `index` + every field) — the source of truth for safe write-back.
let anyContacts: Array<Record<string, unknown>> = [];
let anyZones: Array<Record<string, unknown>> = [];
let anyRadioIds: Array<Record<string, unknown>> = [];
let anyGroupLists: Array<Record<string, unknown>> = [];
let anyScanLists: Array<Record<string, unknown>> = [];
let anyDtmf: Array<Record<string, unknown>> = [];
let anyTwoTone: Array<Record<string, unknown>> = [];
let anyFiveTone: Array<Record<string, unknown>> = [];
let anyDtmfDirty = false, anyTwoToneDirty = false, anyFiveToneDirty = false;
let v1FromRadio = false;    // true when the V1 channels came from a live radio read — Write goes to the radio
let v1Settings: Record<string, number | string | boolean> = {};
let v1SettingsSchema: V1SettingField[] = [];
// Settings renderer is shared across radios (schema-driven). These set the page's heading + hint.
let settingsRadioLabel = 'Ailunce HD2 V1';
let settingsRadioHint = 'Edit a value, then click ⬆ Write. Writing commits the full config partition and the radio reboots to apply it.';

// Render the V1 radio's settings into the Basic Settings view (its own schema; V1 encodings differ from V3).
// Shared settings control + wiring (used by the Option Feature page and the per-screen renderers
// like DM-32 Key Function). Editable changes commit via the radio's full config-partition write.
function settingIsBool(f: V1SettingField) { return f.kind === 'bool' || f.kind === 'flag' || (f.kind === 'bits' && f.bit != null && !f.options); }
function settingControl(f: V1SettingField): string {
  const v = v1Settings[f.key];
  if (!f.editable) { const d = settingIsBool(f) ? (v ? 'On' : 'Off') : (f.options ? (f.options.find((o) => o[0] === v)?.[1] ?? String(v)) : String(v)); return `<span style="font-weight:600;justify-self:start">${esc(d)}</span>`; }
  if (f.kind === 'ascii') return `<input type="text" data-skey="${f.key}" value="${esc(String(v ?? ''))}" maxlength="${f.len ?? 16}">`;
  if ((f as any).kind === 'chsel') {   // DM-32 channel picker: 0 = Current Channel, else channel NUMBER (digital channels, like the OEM list)
    const opts = [[0, 'Current Channel'] as [number, string], ...channels.map((c: any, j) => [j + 1, c.name, c] as any).filter((x: any) => x[2].dmMode === 1 || x[2].dmMode === 3).map((x: any) => [x[0], x[1]] as [number, string])];
    if (v && !opts.some((o) => o[0] === Number(v))) opts.push([Number(v), `CH ${v}`]);
    return `<select data-skey="${f.key}">${opts.map((o) => `<option value="${o[0]}"${o[0] === Number(v ?? 0) ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
  }
  if ((f as any).kind === 'coord') return `<input type="text" inputmode="decimal" data-skey="${f.key}" value="${esc(String(v ?? ''))}" maxlength="10">`;
  if ((f as any).pad) return `<input type="text" inputmode="numeric" data-skey="${f.key}" value="${String(Number(v) || 0).padStart((f as any).pad, '0')}" maxlength="${(f as any).pad}">`;   // OEM shows zero-padded digits (0001 / 001)
  if (f.kind === 'melody') return `<input type="text" data-skey="${f.key}" value="${esc(String(v ?? ''))}" style="min-width:220px;font-family:monospace" placeholder="910:6, 0:2, 910:3">`;
  if (f.kind === 'digits') return `<input type="text" inputmode="numeric" data-skey="${f.key}" value="${esc(String(v ?? ''))}" maxlength="${f.len ?? 8}">`;
  if (f.kind === 'freq10') return `<input type="number" step="0.1" data-skey="${f.key}" value="${v === undefined ? '' : Number(v).toFixed(1)}" min="${f.min ?? 0}" max="${f.max ?? 9999}">`;   // OEM shows one decimal (609.0)
  if (f.kind === 'bcdfreq2') return `<input type="number" step="0.1" data-skey="${f.key}" value="${Number(v) || ''}" min="${f.min ?? 0}" max="${f.max ?? 600}" placeholder="0 = off"> <span style="opacity:.6">MHz</span>`;
  if (f.kind === 'freqle') return `<input type="number" step="0.00001" data-skey="${f.key}" value="${Number(v) || ''}" min="${f.min ?? 0}" max="${f.max ?? 9999}"> <span style="opacity:.6">MHz</span>`;
  if (settingIsBool(f)) return `<span style="justify-self:start"><input type="checkbox" data-skey="${f.key}"${v ? ' checked' : ''}></span>`;
  if (f.options) {
    // Show the live value even if its code isn't labelled yet (e.g. an un-mapped key-function code).
    // Before any Read (v undefined) just show the list — never a bogus "(code NaN)" entry.
    const opts = v === undefined || f.options.some((o) => o[0] === v) ? f.options : [...f.options, [Number(v), `(code ${Number(v)})`] as [number, string]];
    return `<select data-skey="${f.key}">${opts.map((o) => `<option value="${o[0]}"${o[0] === v ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
  }
  return `<input type="number" data-skey="${f.key}" value="${Number(v)}" min="${f.min ?? 0}" max="${f.max ?? 255}"${f.scale ? ` step="${f.scale}"` : ''}>`;
}
function wireSettingInputs(host: HTMLElement) {
  host.querySelectorAll<HTMLElement>('[data-skey]').forEach((el) => {
    el.addEventListener('change', () => {
      const key = el.getAttribute('data-skey')!;
      const f = v1SettingsSchema.find((x) => x.key === key);
      if (!f) return;
      const input = el as HTMLInputElement;
      let val: number | boolean | string;
      if (input.type === 'checkbox') val = input.checked;
      else if (f.kind === 'ascii' || f.kind === 'digits' || f.kind === 'melody' || f.kind === 'bcd' || (f as any).kind === 'coord') val = input.value;
      else val = Number(input.value);
      if (typeof val === 'number' && Number.isFinite(val)) {
        if (f.min != null && val < f.min) val = f.min;
        if (f.max != null && val > f.max) val = f.max;
        input.value = String(val);
      }
      v1Settings[key] = val;
      settingsDirty = true;
    });
  });
}
// ── HD2 V1 "Setting" screen = 1:1 the RETEVIS Ailunce HD2 V1.10 CPS (captured from the real CPS under Wine,
// 2026-12-19: screenshot + every control's exact item list via the Win32 control dump). Five group boxes, two label |
// control columns, labels VERBATIM (incl. the OEM's colon/no-colon and unit spelling), option lists in OEM order.
// Row = [left key, right key]; null = empty cell. '#date' / '#ponpwd' render without a label (as in the OEM).
const V1_SETTING_LAYOUT: Array<{ legend: string; rows: Array<[string | null, string | null]> }> = [
  { legend: 'Password Setting', rows: [['enableWritePwd', 'enableReadPwd'], ['writePwd', 'readPwd']] },
  { legend: 'Basic Attributes', rows: [
    ['voicePrompt', 'noiseTailMode'], ['englishVoice', 'noiseTailElim'], ['squelch', 'powerOnKeylock'], ['repeaterConnect', 'autoKeyLock'],
    ['abScanTimeDual', 'keyBeep'], ['powerSave', 'rogerBeep'], ['wakeupSpeed', 'dualWatch'], ['privGroupResp', 'acceptKill'],
    ['loneWorkerResp', 'acceptWakeup'], ['loneWorkerPrealarm', 'talkPermitDigital'], ['defaultZoneA', 'talkPermitAnalog'],
    ['defaultZoneB', 'noRxInfoMenu'], ['vfoLock', 'rxInfoBright'], ['keyboardLock', 'missedCall'], ['timeFormat24', 'rxInfoDispTime'],
    ['dateFormat', 'menuTimer'], [null, 'doublePTT']] },
  { legend: 'Display', rows: [['activeBandPowerOn', 'powerOnPwdEnable'], ['backlight', 'powerOnPwd'], ['brightness', 'nightMode']] },
  { legend: 'Mic Setting', rows: [['voxDelay', 'pttCancelVox'], ['micGain', 'headsetVox']] },
  { legend: 'Emergency', rows: [['emergencyMode', 'alarmTxTime'], [null, 'alarmIdleTime']] },
];
// OEM label text per key (verbatim from the OEM screen). '' = the OEM shows no label for that control.
const V1_SETTING_LABELS: Record<string, string> = {
  enableWritePwd: 'Enable Write Password', enableReadPwd: 'Enable Read Password', writePwd: 'Write Password', readPwd: 'Read Password',
  voicePrompt: 'KeyPress Voice-assist', noiseTailMode: 'Noise Tail Elimination Mode:', englishVoice: 'Keypress Voice Language:',
  noiseTailElim: 'Noise Tail Elimination', squelch: 'Squelch Level:', powerOnKeylock: 'Keylock at Power-on:', repeaterConnect: 'Repeater Connect',
  autoKeyLock: 'Auto Keylock After 15sec:', abScanTimeDual: 'A/B Scan Time in Dual Band(s):', keyBeep: 'Key Beep Tones:',
  powerSave: 'Battery Powersave Mode:', rogerBeep: 'Roger Beep:', wakeupSpeed: 'Wakeup Speed From Powersave:', dualWatch: 'Dual Watch Band A/B(BDR):',
  privGroupResp: 'Priv/Group Call Response', acceptKill: 'Accept Radio Kill Cmd:', loneWorkerResp: 'Lone Worker Response Time(m)',
  acceptWakeup: 'Accept Radio Wakeup Cmd:', loneWorkerPrealarm: 'Lone Worker Pre-Alarm(s):', talkPermitDigital: 'Talk Permit Tone(Digital):',
  defaultZoneA: 'Default Zone Band A:', talkPermitAnalog: 'Talk Permit Tone(Analogue):', defaultZoneB: 'Default Zone Band B:',
  noRxInfoMenu: 'No RX Info when Operating Menu:', vfoLock: 'VFO Lock:', rxInfoBright: 'RX Info Bright Screen:', keyboardLock: 'Keyboard Lock:',
  missedCall: 'Missed Call Reminder', timeFormat24: 'Time Format Selection', rxInfoDispTime: 'RX Info Display Time(s):', dateFormat: '',
  menuTimer: 'Menu Exit Time(s):', doublePTT: 'Double PTT:', activeBandPowerOn: 'Active Band At', powerOnPwdEnable: 'Power-on Password',
  backlight: 'BackLight Time(s)', powerOnPwd: '', brightness: 'Backlight Brightness Level:', nightMode: 'Night Mode Switch:',
  voxDelay: 'VOX Delay Time:', pttCancelVox: 'Press PTT to cancel VOX:', micGain: 'Mic Gain:', headsetVox: 'Insert Headset Activates VOX:',
  emergencyMode: 'Emergency Mode:', alarmTxTime: 'Alarm TX Time(s):', alarmIdleTime: 'Alarm Idle Time(s):',
};
// OEM greying (from the dump's enabled flags): each password box is enabled only while its checkbox is ticked.
const V1_SETTING_ENABLE: Record<string, string> = { writePwd: 'enableWritePwd', readPwd: 'enableReadPwd', powerOnPwd: 'powerOnPwdEnable' };
function renderV1SettingOem(): void {
  const host = document.getElementById('view-settings'); if (!host) return;
  const byKey = new Map(v1SettingsSchema.map((f) => [f.key, f] as const));
  const cell = (k: string | null): string => {
    if (!k) return '<span></span><span></span>';
    const f = byKey.get(k); if (!f) return '<span></span><span></span>';
    const lab = V1_SETTING_LABELS[k] ?? f.label;
    // Default Zone Band A/B: OEM list = "No Zone" + the codeplug's zones (0 = No Zone, n = zone row n).
    const ff = (k === 'defaultZoneA' || k === 'defaultZoneB') ? { ...f, options: [[0, 'No Zone'], ...zones.map((z, i) => [i + 1, z.name] as [number, string])] as [number, string][] } : f;
    let ctl = settingControl(ff);
    // Password boxes: the OEM shows a 6-character text box (default "000000").
    if (k === 'writePwd' || k === 'readPwd' || k === 'powerOnPwd') {
      const pv = String(v1Settings[k] ?? '') || '000000';
      ctl = `<input type="text" data-skey="${k}" maxlength="6" value="${esc(pv)}"${f.editable ? '' : ' readonly title="Password encoding not yet verified against the OEM — read-only"'}>`;
    }
    const en = V1_SETTING_ENABLE[k];
    if (en && !v1Settings[en]) ctl = ctl.replace(/^<(input|select)/, '<$1 disabled');
    return `<label>${esc(lab)}</label>${ctl}`;
  };
  host.innerHTML = `<div class="v1-oem-title">Setting</div>` + V1_SETTING_LAYOUT.map((g) =>
    `<fieldset class="v1-oem-grp"><legend>${esc(g.legend)}</legend><div class="v1-oem-form">${g.rows.map(([l, r]) => cell(l) + cell(r)).join('')}</div></fieldset>`).join('');
  wireSettingInputs(host);
  // live greying: toggling an Enable checkbox enables/disables its password box
  for (const [box, chk] of Object.entries(V1_SETTING_ENABLE)) {
    const c = host.querySelector<HTMLInputElement>(`[data-skey="${chk}"]`), t = host.querySelector<HTMLInputElement>(`[data-skey="${box}"]`);
    if (c && t) c.addEventListener('change', () => { t.disabled = !c.checked; });
  }
}
// ── HD2 V1 "Basic Information" = 1:1 the OEM V1.10 form: three DISABLED text boxes, in OEM order, shown up front
// (empty) and filled by a Read. No Model/Channels/Zones rows (not on the OEM screen).
let v1Info: { serial: string; date: string; firmware: string } = { serial: '', date: '', firmware: '' };
function renderV1BasicInfo(): void {
  const box = document.getElementById('infoBox'); if (!box) return;
  const t = document.getElementById('infoTitle'); if (t) { t.textContent = 'Basic Information'; t.className = 'v1-oem-title'; }
  box.className = '';
  const row = (lab: string, v: string) => `<label>${esc(lab)}</label><input type="text" disabled value="${esc(v)}">`;
  box.innerHTML = `<div class="v1-oem-info">${row('Serial No:', v1Info.serial)}${row('Version Date:', v1Info.date)}${row('Firmware Version:', v1Info.firmware)}</div>`;
}
function renderV1Settings() {
  if (v1Mode) { renderV1SettingOem(); return; }
  if ((anytoneMode || ANYTONE_MODELS.has(currentRadioModel())) && v1SettingsSchema.some((f) => f.screen === 'anyopt')) { renderAnyOptional(); return; }
  const host = document.getElementById('view-settings');
  if (!host) return;
  // Group fields into CPS-style categories (fieldsets), like the HD2 V3 settings page.
  // Fields with a `screen` belong to their own CPS tree screen (e.g. Key Function) — skip them here.
  const fields = v1SettingsSchema.filter((f) => !f.screen);
  const groups: string[] = [];
  const byGroup = new Map<string, V1SettingField[]>();
  for (const f of fields) { const g = f.group ?? 'Settings'; if (!byGroup.has(g)) { byGroup.set(g, []); groups.push(g); } byGroup.get(g)!.push(f); }
  const sections = groups.map((g) => `<fieldset><legend>${esc(g)}</legend><div class="form4">${byGroup.get(g)!.map((f) => `<label title="${esc(f.unit ?? f.note ?? '')}">${esc(f.label)}</label>${settingControl(f)}`).join('')}</div></fieldset>`).join('');
  host.innerHTML = `<h2 style="margin-top:0">${dm32Mode ? 'Optional Features' : 'Basic Settings'} <span class="muted" style="font-weight:400;font-size:13px">— ${esc(settingsRadioLabel)}</span></h2>
    ${sections}<p class="muted" style="font-size:12px;margin-top:2px">${esc(settingsRadioHint)}</p>`;
  wireSettingInputs(host);
}
// Generic V1 "own-screen" renderer: fills a dedicated view section with the schema fields tagged for that
// screen (e.g. Key Setting, VFO Scan), grouped into fieldsets. Only used for V1 (schema = V1_SETTINGS), so
// it never clobbers the HD2 V3 views that share the generic 'keysetting'/'vfoscan' DOM. Fields write through
// the normal settings path (settingsDirty + encodeV1Settings), so no extra plumbing is needed.
function renderV1ScreenFields(viewId: string, screen: string, title: string, intro?: string) {
  const host = document.getElementById(viewId);
  if (!host) return;
  const fields = v1SettingsSchema.filter((f) => f.screen === screen);
  if (!fields.length) { host.innerHTML = `<h2 style="margin-top:0">${esc(title)}</h2><p class="muted">Read or open an HD2 V1 codeplug to edit ${esc(title)}.</p>`; return; }
  const groups: string[] = [];
  const byGroup = new Map<string, V1SettingField[]>();
  for (const f of fields) { const g = f.group ?? title; if (!byGroup.has(g)) { byGroup.set(g, []); groups.push(g); } byGroup.get(g)!.push(f); }
  const sections = groups.map((g) => `<fieldset><legend>${esc(g)}</legend><div class="form4">${byGroup.get(g)!.map((f) => `<label title="${esc(f.note ?? f.unit ?? '')}">${esc(f.label)}${f.unit && f.kind !== 'bcdfreq2' && f.kind !== 'freqle' && !/\[/.test(f.label) ? ` <span class="muted">[${esc(f.unit)}]</span>` : ''}</label>${settingControl(f)}`).join('')}</div></fieldset>`).join('');
  host.innerHTML = `<h2 style="margin-top:0">${esc(title)} <span class="muted" style="font-weight:400;font-size:13px">— ${esc(settingsRadioLabel)}</span></h2>
    ${sections}${intro ? `<p class="muted" style="font-size:12px;max-width:640px">${esc(intro)}</p>` : ''}
    <div class="frow"><span class="muted" style="font-size:12px">Edit, then click <b>⬆ Write</b> at the top.</span></div>`;
  wireSettingInputs(host);
}
// ── HD2 V1 "Key Setting" = 1:1 the OEM screen: a 3×2 grid (rows Side Key 1 / Side Key 2 / Emergency Key; columns
// Long Press (left) | Short Press (right)). Option lists VERBATIM from the OEM control dump, in OEM order — the Long list
// carries Analog Monitor + the 4 tone keys, the Short list doesn't; the Emergency Key lists add "Emergency". Each name
// maps to the radio's stored byte via V1 KEYFUNC (codes HW-/oracle-confirmed).
const V1_KEY_LONG = ['No set', 'High/Mid/Low Power Switch', 'Scan', 'Radio', 'Wake Up', 'Repeater/Talkaround', 'One Key1', 'One Key2', 'One Key3', 'One Key4', 'One Key5', 'One Key6', 'VOX', 'Transceive Inhibit', 'TX Digital Deviation', 'Analog Monitor', '1000Hz', '1450Hz', '1750Hz', '2100Hz', 'Zone Plus', 'Zone Minus', 'DMR Slot', 'Promiscuous', 'Manu Dial', 'CH-Mode', 'Bluetooth Switch', '0.5W Low Power Switch', 'Analog Call', 'Current Voltage', 'NOAA CH Switch', 'Freq Reversal', 'Key Beep', 'Encryption'];
const V1_KEY_SHORT = ['No set', 'High/Mid/Low Power Switch', 'Scan', 'Radio', 'Wake Up', 'Repeater/Talkaround', 'One Key1', 'One Key2', 'One Key3', 'One Key4', 'One Key5', 'One Key6', 'VOX', 'Transceive Inhibit', 'Zone Plus', 'Zone Minus', 'DMR Slot', 'Promiscuous', 'Manu Dial', 'CH-Mode', 'Bluetooth Switch', '0.5W Low Power Switch', 'Analog Call', 'Current Voltage', 'NOAA CH Switch', 'TX Digital Deviation', 'Freq Reversal', 'Key Beep', 'Encryption'];
function renderV1KeySettingOem(): void {
  const host = document.getElementById('view-v1keysetting'); if (!host) return;
  const byKey = new Map(v1SettingsSchema.map((f) => [f.key, f] as const));
  const codeOf = new Map<string, number>(); for (const f of v1SettingsSchema) if (f.screen === 'keysetting') for (const [c, n] of f.options ?? []) codeOf.set(n, c);
  const sel = (key: string, names: string[]) => {
    const f = byKey.get(key); const v = Number(v1Settings[key] ?? 0);
    const opts = names.filter((n) => codeOf.has(n)).map((n) => [codeOf.get(n)!, n] as [number, string]);
    if (!opts.some(([c]) => c === v)) opts.push([v, `(code ${v})`]);
    return `<select data-skey="${key}"${f ? '' : ' disabled'}>${opts.map(([c, n]) => `<option value="${c}"${c === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  };
  const row = (lab: string, longKey: string, shortKey: string, emer: boolean) =>
    `<label>${lab}</label>${sel(longKey, emer ? [...V1_KEY_LONG, 'Emergency'] : V1_KEY_LONG)}${sel(shortKey, emer ? [...V1_KEY_SHORT, 'Emergency'] : V1_KEY_SHORT)}`;
  host.innerHTML = `<div class="v1-oem-title">Key Setting</div>
    <div class="v1-oem-keygrid"><span></span><b>Long Press</b><b>Short Press</b>
      ${row('Side Key 1:', 'key1Long', 'key1Short', false)}${row('Side Key 2:', 'key2Long', 'key2Short', false)}${row('Emergency Key:', 'emergencyLong', 'emergencyShort', true)}</div>`;
  wireSettingInputs(host);
}
function renderV1KeySetting() {
  if (v1Mode) { renderV1KeySettingOem(); return; } renderV1ScreenFields('view-v1keysetting', 'keysetting', 'Key Setting', 'Side Key 1, Side Key 2 and the Emergency key, each with a Short-press and Long-press function. Function list + byte codes are 1:1 with the OEM HD2 V1 CPS.'); }
// HD2 V1 "VFO Scan / Priority CH" = 1:1 the OEM V1.10 form: one plain label|control column, OEM labels and order,
// rendered up front (OEM defaults 136/174/400/470, TO) and filled by a Read.
const V1_VFOSCAN_DEFAULTS: Record<string, number | boolean> = { scanModeV1: 0, vfoVhfStart: 136, vfoVhfEnd: 174, vfoUhfStart: 400, vfoUhfEnd: 470, priorityScan: false };
function renderV1VfoScan() {
  const host = document.getElementById('view-v1vfoscan'); if (!host) return;
  for (const [k, v] of Object.entries(V1_VFOSCAN_DEFAULTS)) if (v1Settings[k] === undefined) v1Settings[k] = v;
  const fields = v1SettingsSchema.filter((f) => f.screen === 'vfoscan');
  const ctl = (f: V1SettingField) => f.kind === 'bcdfreq2'
    ? `<input type="text" data-skey="${f.key}" value="${Number(v1Settings[f.key]) || ''}" style="width:160px">`
    : f.key === 'priorityScanCh' ? `<input type="text" data-skey="${f.key}" value="${v1Settings[f.key] ?? ''}" style="width:160px">` : settingControl(f);
  host.innerHTML = `<div class="v1-oem-title">VFO Scan / Priority CH</div><div class="v1-oem-info">${fields.map((f) => `<label>${esc(f.label)}</label>${ctl(f)}`).join('')}</div>`;
  wireSettingInputs(host);
}
// HD2 V1 One Key Call screen (6-slot call table + SMS lead time + 16 one-key messages). Matches the
// OEM "One Key Call" screen 1:1. Codec = parse/encodeV1OneKeyCall (config 0x29D0, 7 bytes/slot).
// Call Mode = 0 None / 1 Digital. contactRef (u32 LE) encodes Call List: 0=None, 1..N=Address Book idx,
// 100001+ = Priority idx (idx = ref-100000). Call Type byte values + SMS Lead Time offset are NOT yet
// HW-confirmed, so those two controls are display-only (disabled) until a capture-diff pins them.
const V1OKC_MODE: [number, string][] = [[0, 'None'], [1, 'Digital']];
const V1OKC_CALLLIST: [number, string][] = [[0, 'None'], [1, 'Priority'], [2, 'Address Book']];
const V1OKC_CALLTYPE: [number, string][] = [[0, 'None'], [1, 'Call'], [2, 'Message']]; // byte values HW-confirmed 2026-12-03; labels = OEM in-cell list (oracle 2026-12-19)
function okcDeriveList(ref: number): number { return ref === 0 ? 0 : ref >= 100001 ? 1 : 2; }
function okcRef(callList: number, pri: number, addr: number): number {
  if (callList === 1) return pri > 0 ? 100000 + pri : 0;   // Priority
  if (callList === 2) return addr > 0 ? addr : 0;          // Address Book
  return 0;                                                 // None
}
function renderV1OneKey() {
  const host = document.getElementById('okcRows'); if (!host) return;
  // OEM shows all 6 slots up front, every cell "None" (= an all-zero slot) until a Read fills them.
  while (v1OneKey.length < 6) v1OneKey.push({ num: v1OneKey.length + 1, mode: 0, contactRef: 0, callType: 0, quickMsg: 0 });
  const sel = (opts: [number, string][], v: number) => opts.map(([val, l]) => `<option value="${val}"${val === v ? ' selected' : ''}>${esc(l)}</option>`).join('');
  // OEM (oracle 2026-12-19): Priority lists the non-All-Call priority contacts by alias (no None); cells are gated — Call Mode
  // None ⇒ Call List / Call Type / Quick Message offer only None; Call List None ⇒ Call Type only None.
  const priOpts: [number, string][] = contacts.map((c, i): [number, string] => [i + 1, c.alias || `CALL${i + 1}`]).filter(([i]) => contacts[i - 1].callType !== 2);
  const addrOpts: [number, string][] = [[0, '']];  // address book entries are typed by number in the OEM
  host.innerHTML = v1OneKey.map((o, i) => {
    const list = okcDeriveList(o.contactRef);
    const pri = o.contactRef >= 100001 ? o.contactRef - 100000 : 0;
    const addr = o.contactRef >= 1 && o.contactRef < 100000 ? o.contactRef : 0;
    return `<tr data-i="${i}">
    <td class="num">${o.num}</td>
    <td><select class="okc-mode">${sel(V1OKC_MODE, o.mode)}</select></td>
    <td><select class="okc-list">${sel(o.mode ? V1OKC_CALLLIST : [[0, 'None']], list)}</select></td>
    <td><select class="okc-pri"${list === 1 ? '' : ' disabled'}>${sel(priOpts, pri)}</select></td>
    <td>${list === 2 ? `<input class="okc-addr" type="text" value="${addr || ''}" style="width:80px">` : `<select class="okc-addr" disabled>${sel(addrOpts, 0)}</select>`}</td>
    <td><select class="okc-ctype">${sel(o.mode && list ? V1OKC_CALLTYPE : [[0, 'None']], o.callType)}</select></td>
    <td><select class="okc-qmsg"${o.callType === 2 ? '' : ' disabled'}>${sel([[0, 'None'], ...(o.mode && o.callType === 2 ? quickText.map((q, k): [number, string] => [k + 1, q.text || String(k + 1)]).filter(([, t]) => t) : [])], o.quickMsg)}</select></td></tr>`;
  }).join('');
  host.querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) => {
    const o = v1OneKey[parseInt(tr.dataset.i!, 10)];
    const recompute = () => {
      const list = parseInt(tr.querySelector<HTMLSelectElement>('.okc-list')!.value, 10);
      let pri = parseInt(tr.querySelector<HTMLSelectElement>('.okc-pri')!.value, 10) || 0;
      let addr = parseInt(tr.querySelector<HTMLSelectElement>('.okc-addr')!.value, 10) || 0;
      if (list === 1 && !pri) pri = priOpts[0]?.[0] ?? 1;   // OEM: the Priority cell always holds a contact
      if (list === 2 && !addr) addr = 1;
      o.contactRef = okcRef(list, pri, addr);
      if (list === 0) { o.callType = 0; o.quickMsg = 0; }   // OEM cascade
      v1OneKeyDirty = true;
      renderV1OneKey();  // re-render to enable/disable the Priority/Address Book cells
    };
    tr.querySelector<HTMLSelectElement>('.okc-mode')!.addEventListener('input', (e) => { o.mode = parseInt((e.target as HTMLSelectElement).value, 10); if (!o.mode) { o.contactRef = 0; o.callType = 0; o.quickMsg = 0; } v1OneKeyDirty = true; renderV1OneKey(); });   // OEM cascade
    tr.querySelector<HTMLSelectElement>('.okc-list')!.addEventListener('input', recompute);
    tr.querySelector<HTMLSelectElement>('.okc-pri')!.addEventListener('input', recompute);
    tr.querySelector<HTMLSelectElement>('.okc-addr')!.addEventListener('input', recompute);
    tr.querySelector<HTMLSelectElement>('.okc-ctype')!.addEventListener('input', (e) => {
      o.callType = parseInt((e.target as HTMLSelectElement).value, 10);
      if (o.callType !== 2) o.quickMsg = 0;   // Quick Message only applies to a Quick-Text call
      v1OneKeyDirty = true;
      renderV1OneKey();                         // re-render to enable/disable the Quick Message cell
    });
    tr.querySelector<HTMLSelectElement>('.okc-qmsg')!.addEventListener('input', (e) => { o.quickMsg = parseInt((e.target as HTMLSelectElement).value, 10); v1OneKeyDirty = true; });
  });
  // 16 one-key messages (shared with the quickText store) — editable inline, matching the OEM screen.
  const mhost = document.getElementById('okcMsgRows');
  if (mhost) {
    // OEM: 16 fixed rows, blank until filled. Typing into a row past the stored list extends the list to it.
    mhost.innerHTML = Array.from({ length: 16 }, (_, i) => `<tr><td class="num">${i + 1}</td><td><input class="okc-msg" data-i="${i}" value="${esc(quickText[i]?.text ?? '')}" maxlength="32" style="width:100%"></td></tr>`).join('');
    mhost.querySelectorAll<HTMLInputElement>('input.okc-msg').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const t = e.target as HTMLInputElement; const i = parseInt(t.dataset.i!, 10);
        while (quickText.length <= i) quickText.push({ num: quickText.length + 1, text: '' });
        quickText[i].text = t.value; quickTextDirty = true;
      });
    });
  }
  // SMS Lead Time — stored at 0x2997 as seconds×10 (HW-confirmed 2026-12-03). v1Settings.smsLeadTime is the
  // raw byte; show byte/10, write back round(value×10). Flows through the normal settings write (settingsDirty).
  // OEM = a dropdown 0.0 … 20.0 (201 items).
  const lead = document.getElementById('okcSmsLead') as HTMLSelectElement | null;
  if (lead) {
    const raw = Math.max(0, Math.min(200, Number(v1Settings['smsLeadTime'] ?? 0) || 0));
    lead.innerHTML = Array.from({ length: 201 }, (_, n) => `<option value="${n}"${n === raw ? ' selected' : ''}>${(n / 10).toFixed(1)}</option>`).join('');
    lead.onchange = () => { v1Settings['smsLeadTime'] = parseInt(lead.value, 10); settingsDirty = true; };
  }
}
// HD2 V1 Encryption screen — all 5 OEM tabs, each a 16-key table (HW-validated byte-exact 2026-12-03).
// Normal = 4-digit decimal; Enhanced = up to 32 decimal digits; ARC4/AES128/AES256 = hex (14/32/64 chars).
const V1ENC_TABS: [string, string][] = [['normal', 'Normal Encryption'], ['enhanced', 'Enhanced Encryption'], ['arc4', 'ARC4 Algorithm'], ['aes128', 'AES128 Algorithm'], ['aes256', 'AES256 Algorithm']];  // OEM tab captions
// per-tab: field key, input filter (number|hex), max chars, column hint
const V1ENC_SPEC: Record<string, { kind: 'num' | 'hex'; max: number; hint: string }> = {
  normal:   { kind: 'num', max: 4,  hint: '4 digits (0000–9999)' },
  enhanced: { kind: 'num', max: 32, hint: 'up to 32 digits' },
  arc4:     { kind: 'hex', max: 14, hint: 'up to 14 hex (0–9 A–F)' },
  aes128:   { kind: 'hex', max: 32, hint: '32 hex (0–9 A–F)' },
  aes256:   { kind: 'hex', max: 64, hint: '64 hex (0–9 A–F)' },
};
function v1EncRows(tab: string): Array<number | string | null> {
  const a = (v1Enc as any)[tab] as Array<number | string | null>;
  return (a && a.length) ? a : Array.from({ length: 16 }, () => null);
}
function renderV1Enc() {
  const tabs = document.getElementById('v1encTabs'); const body = document.getElementById('v1encBody');
  if (!tabs || !body) return;
  tabs.innerHTML = V1ENC_TABS.map(([id, label]) =>
    `<button class="v1enc-tab oem-tab${id === v1EncTab ? ' active' : ''}" data-tab="${id}">${esc(label)}</button>`).join('');
  tabs.querySelectorAll<HTMLButtonElement>('.v1enc-tab').forEach((btn) => {
    btn.addEventListener('click', () => { v1EncTab = btn.dataset.tab!; renderV1Enc(); });
  });
  const spec = V1ENC_SPEC[v1EncTab]; const rows = v1EncRows(v1EncTab);
  const width = spec.kind === 'hex' ? Math.min(560, 70 + spec.max * 11) : Math.min(420, 90 + spec.max * 10);
  const disp = (v: number | string | null): string => v == null ? '' : (v1EncTab === 'normal' ? String(v).padStart(4, '0') : String(v));
  const font = spec.kind === 'hex' ? 'font-family:ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.5px;' : '';
  body.innerHTML = `<div class="gridwrap" style="max-height:calc(100vh - 240px)">
    <table class="grid"><thead><tr><th class="num">Key No.</th><th>Key Value</th></tr></thead>
    <tbody id="v1encRows">${rows.map((v, i) =>
      `<tr><td class="num">${i + 1}</td><td><input class="v1enc-key" data-i="${i}" inputmode="${spec.kind === 'num' ? 'numeric' : 'text'}" maxlength="${spec.max}" value="${esc(disp(v))}" style="width:${width}px;${font}"></td></tr>`).join('')}
    </tbody></table></div>`;
  body.querySelectorAll<HTMLInputElement>('input.v1enc-key').forEach((inp) => {
    inp.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement; const i = parseInt(t.dataset.i!, 10);
      if (spec.kind === 'num') { t.value = t.value.replace(/\D/g, '').slice(0, spec.max); }
      else { t.value = t.value.replace(/[^0-9a-fA-F]/g, '').toUpperCase().slice(0, spec.max); }
      const arr = (v1Enc as any)[v1EncTab] as Array<number | string | null>;
      if (v1EncTab === 'normal') arr[i] = t.value === '' ? null : parseInt(t.value, 10);
      else arr[i] = t.value === '' ? null : t.value;
      v1EncDirty = true;
    });
  });
}
// HD2 V1 DTMF screen (own OEM tree node). Layout 1:1 with the OEM "DTMF" page (Self ID, Interval/Group,
// 4 timing fields, PTT-ID BOT/EOT, Kill/Stun/Wake, 16-row Encode table). Codec HW-validated byte-exact.
// DTMF alphabet = 0-9,A-D,*,# (stored one byte per digit). Interval/Group store a single DTMF digit;
// Group "OFF" = byte > 0x0F (written 0xFF). The 4 timing fields are byte×scale (see hd2v1_radio DTMF notes).
const DTMF_CHARSET = '0123456789ABCD*#';
const DTMF_SEP = ['A', 'B', 'C', 'D', '*', '#'];   // Interval/Group selectable DTMF separators (hardware convention)
function renderV1Dtmf() {
  const host = document.getElementById('view-v1dtmf');
  if (!host) return;
  const d = v1Dtmf;
  const charVal = (b: number) => (b >= 0 && b < 16) ? DTMF_CHARSET[b] : '';
  const sepOpts = (sel: string, withOff: boolean) =>
    (withOff ? ['OFF', ...DTMF_SEP] : DTMF_SEP).map((c) => `<option value="${esc(c)}"${c === sel ? ' selected' : ''}>${esc(c)}</option>`).join('');
  const intervalSel = charVal(d.intervalChar) || 'A';
  const groupSel = (d.groupCode >= 0 && d.groupCode < 16) ? DTMF_CHARSET[d.groupCode] : 'OFF';
  // OEM V1.10: the four timing fields are dropdowns (item lists verbatim from the OEM control dump).
  const pick = (id: string, list: number[], val: number, fmt: (n: number) => string = String) => {
    const has = list.some((n) => Math.abs(n - val) < 1e-6);
    const opts = has ? list : [val, ...list];
    return `<select id="${id}" style="width:113px">${opts.map((n) => `<option value="${n}"${Math.abs(n - val) < 1e-6 ? ' selected' : ''}>${fmt(n)}</option>`).join('')}</select>`;
  };
  const r10 = (a: number, b: number) => { const o: number[] = []; for (let n = a; n <= b; n += 10) o.push(n); return o; };
  const resetList = Array.from({ length: 251 }, (_, k) => k / 10);
  const txt = (id: string, val: string, max: number) =>
    `<input id="${id}" maxlength="${max}" value="${esc(val)}" spellcheck="false" style="width:200px">`;
  host.innerHTML = `<div class="v1-oem-title">DTMF</div>
    <div class="frow" style="align-items:flex-start;gap:28px;flex-wrap:wrap">
      <div>
        <div class="v1-oem-info" style="margin:6px 0 10px 0">
          <label>Self ID:</label>${txt('v1dtmfSelfId', d.selfId, 4)}
          <label>DTMF Interval Character:</label><select id="v1dtmfInterval" style="width:113px">${sepOpts(intervalSel, false)}</select>
          <label>Group Code:</label><select id="v1dtmfGroup" style="width:113px">${sepOpts(groupSel, true)}</select>
          <label>DTMF Transmitting Time(ms)</label>${pick('v1dtmfTx', r10(0, 2500), d.txTime)}
          <label>First Digit Time(ms)</label>${pick('v1dtmfFirst', r10(0, 2500), d.firstDigitTime)}
          <label>Auto Reset Time(s)</label>${pick('v1dtmfReset', resetList, d.autoResetTime, (n) => n.toFixed(1))}
          <label>Time-Lapse After En.(ms)</label>${pick('v1dtmfLapse', r10(10, 2500), d.timeLapse)}
        </div>
        <div class="v1-dtmf-codes">
          <div><label>PTT ID Starting(BOT)</label>${txt('v1dtmfBot', d.bot, 14)}</div>
          <div><label>PTT ID Ending(EOT)</label>${txt('v1dtmfEot', d.eot, 14)}</div>
          <div><label>Remotely Kill</label>${txt('v1dtmfKill', d.kill, 14)}</div>
          <div><label>Remotely Stun</label>${txt('v1dtmfStun', d.stun, 14)}</div>
          <div><label>Remotely Wake Up</label>${txt('v1dtmfWake', d.wake, 14)}</div>
        </div>
      </div>
      <fieldset class="v1-oem-grp" style="min-width:300px"><legend>DTMF Encode</legend>
        <div class="gridwrap" style="max-height:calc(100vh - 260px)">
          <table class="grid"><thead><tr><th class="num">No.</th><th>DTMF Encode</th></tr></thead>
          <tbody>${d.encode.map((v, i) =>
            `<tr><td class="num">${i + 1}</td><td><input class="v1dtmf-enc" data-i="${i}" maxlength="14" value="${esc(v)}" spellcheck="false" style="width:220px"></td></tr>`).join('')}
          </tbody></table>
        </div>
        <div style="margin-top:6px">Please Input 0~9,A,B,C,D,*,#</div>
      </fieldset>
    </div>`;
  // wiring
  const cleanDtmf = (s: string) => s.toUpperCase().split('').filter((c) => DTMF_CHARSET.includes(c)).join('');
  const bindTxt = (id: string, set: (v: string) => void) => {
    const el = document.getElementById(id) as HTMLInputElement | null; if (!el) return;
    el.addEventListener('input', () => { el.value = cleanDtmf(el.value); set(el.value); v1DtmfDirty = true; });
  };
  bindTxt('v1dtmfSelfId', (v) => d.selfId = v); bindTxt('v1dtmfBot', (v) => d.bot = v); bindTxt('v1dtmfEot', (v) => d.eot = v);
  bindTxt('v1dtmfKill', (v) => d.kill = v); bindTxt('v1dtmfStun', (v) => d.stun = v); bindTxt('v1dtmfWake', (v) => d.wake = v);
  const interval = document.getElementById('v1dtmfInterval') as HTMLSelectElement | null;
  if (interval) interval.addEventListener('change', () => { d.intervalChar = DTMF_CHARSET.indexOf(interval.value); v1DtmfDirty = true; });
  const group = document.getElementById('v1dtmfGroup') as HTMLSelectElement | null;
  if (group) group.addEventListener('change', () => { d.groupCode = group.value === 'OFF' ? 0xff : DTMF_CHARSET.indexOf(group.value); v1DtmfDirty = true; });
  const bindNum = (id: string, set: (n: number) => void) => {
    const el = document.getElementById(id) as HTMLInputElement | null; if (!el) return;
    el.addEventListener('input', () => { const n = parseFloat(el.value); set(Number.isFinite(n) ? n : 0); v1DtmfDirty = true; });
  };
  bindNum('v1dtmfTx', (n) => d.txTime = n); bindNum('v1dtmfFirst', (n) => d.firstDigitTime = n);
  bindNum('v1dtmfReset', (n) => d.autoResetTime = n); bindNum('v1dtmfLapse', (n) => d.timeLapse = n);
  host.querySelectorAll<HTMLInputElement>('input.v1dtmf-enc').forEach((inp) => {
    inp.addEventListener('input', () => { const i = parseInt(inp.dataset.i!, 10); inp.value = cleanDtmf(inp.value); d.encode[i] = inp.value; v1DtmfDirty = true; });
  });
}
// HD2 V1 FM broadcast "Radio" screen (own OEM tree node). 1:1 with the OEM "Radio" page's "Radio CH" table
// (VFO + 16 presets, MHz). Frequency storage HW-confirmed. "Radio Setup" controls: Radio Functions / Radio DW
// / Work Mode / Work CH are all editable (func/mode/dw pinned by single-field OEM .tw diffs 2026-12-05;
// Work CH OEM-confirmed 2026-12-06 at flat 0x2976, 1-based CH1..16 — the OEM screenshot's "Work CH 1" matched
// the live partition byte; all screen:'v1fm' in V1_SETTINGS). See PARITY_GAPS row 11.
function renderV1Fm() {
  // HD2 V1 "Radio" = 1:1 the OEM V1.10 form: [Radio CH] grid (CH No. | Frequency(MHz), 2 decimals) + [Radio Setup]
  // (Radio Functions ▸ Radio DW ▸ Work Mode ▸ Work CH, OEM order). Rendered up front; a Read fills it.
  const host = document.getElementById('view-v1fm');
  if (!host) return;
  const fm = v1Fm;
  const fv = (v: number | null) => v == null ? '' : v.toFixed(2);
  const row = (label: string, id: string, v: number | null) =>
    `<tr><td class="num">${esc(label)}</td><td><input class="v1fm-freq" data-id="${id}" type="text" value="${fv(v)}" style="width:120px"></td></tr>`;
  host.innerHTML = `<div class="v1-oem-title">Radio</div>
    <div class="frow" style="align-items:flex-start;gap:28px;flex-wrap:wrap">
      <fieldset class="v1-oem-grp" style="min-width:300px"><legend>Radio CH</legend>
        <div class="gridwrap" style="max-height:calc(100vh - 220px)">
          <table class="grid"><thead><tr><th class="num">CH No.</th><th>Frequency(MHz)</th></tr></thead>
          <tbody>${row('VFO', 'vfo', fm.vfo)}${fm.presets.map((p, i) => row(String(i + 1), 'p' + i, p)).join('')}</tbody></table>
        </div>
      </fieldset>
      <fieldset class="v1-oem-grp" style="min-width:300px"><legend>Radio Setup</legend>
        <div class="v1-oem-info" style="margin:8px 0 0 8px">${v1SettingsSchema.filter((f) => f.screen === 'v1fm').map((f) => `<label>${esc(f.label)}</label>${settingControl(f)}`).join('')}</div>
      </fieldset>
    </div>`;
  wireSettingInputs(host);
  host.querySelectorAll<HTMLInputElement>('input.v1fm-freq').forEach((inp) => {
    inp.addEventListener('change', () => {
      const id = inp.dataset.id!;
      const n = inp.value.trim() === '' ? null : parseFloat(inp.value);
      const val = (n != null && Number.isFinite(n) && n >= 64 && n <= 108) ? n : null;
      if (val == null) inp.value = '';
      if (id === 'vfo') fm.vfo = val; else fm.presets[parseInt(id.slice(1), 10)] = val;
      v1FmDirty = true;
    });
  });
}
// FreqSet "Frequency Range" (HD2 V1). The 0x0F config partition stores ONE band edge per band (VHF/UHF),
// shared by the OEM screen's RX and TX columns — so the four RX/TX cell-pairs are linked to four underlying
// values (vhfLo/vhfHi/uhfLo/uhfHi @0x0094/0x0098/0x0144/0x0148). The scaffold inputs live in index.html;
// this just fills + wires them (controls render up front). IARU/Full buttons prefill standard ranges.
const FREQSET_CELLS: Array<{ id: string; key: keyof V1FreqsetData }> = [
  { id: 'rxVhfLo', key: 'vhfLo' }, { id: 'txVhfLo', key: 'vhfLo' },
  { id: 'rxVhfHi', key: 'vhfHi' }, { id: 'txVhfHi', key: 'vhfHi' },
  { id: 'rxUhfLo', key: 'uhfLo' }, { id: 'txUhfLo', key: 'uhfLo' },
  { id: 'rxUhfHi', key: 'uhfHi' }, { id: 'txUhfHi', key: 'uhfHi' },
];
function freqsetFmt(v: number | null): string {
  if (v == null) return '';
  return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(5)));
}
// HD2 V1 "Freqset" = 1:1 the OEM V1.10 form: three mutually-exclusive IARU Region checkboxes (text verbatim) over a
// READ-ONLY Min/Max grid (RX/TX × A/B-Freq). The radio stores exactly that 8-value table (0x31 block 0x1E20, see
// hd2v1_radio.ts FreqSet) — ticking a region writes its table, as the OEM does. Before a Read the OEM default
// (Region 1) is shown.
const V1_IARU_TABLE: Record<1 | 2 | 3, { rxA: [number, number]; txA: [number, number]; rxB: [number, number]; txB: [number, number] }> = {
  1: { rxA: [136, 174], txA: [144, 146], rxB: [400, 480], txB: [430, 440] },
  2: { rxA: [136, 225], txA: [144, 148], rxB: [400, 480], txB: [420, 450] },
  3: { rxA: [136, 174], txA: [144, 148], rxB: [400, 480], txB: [430, 440] },
};
const V1_IARU_TEXT: Record<1 | 2 | 3, string> = {
  1: 'IARU Region 1: TX:144-146Mhz 430-440Mhz;  RX:136-174Mhz,400-480Mhz',
  2: 'IARU Region 2:TX:144-148Mhz,222-225MHz,420-450Mhz; RX:136-225Mhz,400-480Mhz',
  3: 'IARU Region 3 :TX:144-148Mhz,430-440Mhz; RX:136-174Mhz,400-480Mhz',
};
let v1Fs: { rxA: [number, number]; txA: [number, number]; rxB: [number, number]; txB: [number, number] } = JSON.parse(JSON.stringify(V1_IARU_TABLE[1]));
let v1FsDirty = false;
function renderV1Freqset() {
  const host = document.getElementById('fsV1'); if (!host) return;
  host.hidden = false; for (const id of ['fsGenTitle', 'fsGenSet', 'fsGenNote']) { const e = document.getElementById(id); if (e) e.hidden = true; }
  const region = ([1, 2, 3] as const).find((k) => JSON.stringify(V1_IARU_TABLE[k]) === JSON.stringify(v1Fs)) ?? 0;
  const fmt = (n: number) => Number.isFinite(n) ? String(n) : '';
  const row = (lab: string, r: [number, number]) => `<tr><td style="color:#1a3cff">${lab}</td><td>${fmt(r[0])}</td><td>${fmt(r[1])}</td></tr>`;
  host.innerHTML = `<div class="v1-oem-title">Freqset</div>
    <div style="margin:18px 0 0 24px">
      ${([1, 2, 3] as const).map((k) => `<label style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><input type="checkbox" data-iaru="${k}"${k === region ? ' checked' : ''}>${esc(V1_IARU_TEXT[k])}</label>`).join('')}
      <table class="grid" style="width:320px;margin-top:14px;text-align:center"><thead><tr><th></th><th>Min</th><th>Max</th></tr></thead>
        <tbody>${row('RX (A-Freq)', v1Fs.rxA)}${row('TX (A-Freq)', v1Fs.txA)}${row('RX (B-Freq)', v1Fs.rxB)}${row('TX (B-Freq)', v1Fs.txB)}</tbody></table>
    </div>`;
  host.querySelectorAll<HTMLInputElement>('input[data-iaru]').forEach((cb) => cb.addEventListener('change', () => {
    const k = parseInt(cb.dataset.iaru!, 10) as 1 | 2 | 3;
    if (!cb.checked) { cb.checked = true; return; }               // exactly one region is always ticked (OEM)
    v1Fs = JSON.parse(JSON.stringify(V1_IARU_TABLE[k])); v1FsDirty = true; renderV1Freqset();
  }));
}
function renderFreqset() {
  if (v1Mode) { renderV1Freqset(); return; }
  { const v = document.getElementById('fsV1'); if (v && !v.hidden) { v.hidden = true; v.innerHTML = ''; for (const id of ['fsGenTitle', 'fsGenSet', 'fsGenNote']) { const e = document.getElementById(id); if (e) e.hidden = false; } } }
  const host = document.getElementById('view-freqset');
  if (!host) return;
  // Fill every cell from the single underlying band edge it maps to (RX and TX share the edge).
  for (const { id, key } of FREQSET_CELLS) {
    const inp = document.getElementById(id) as HTMLInputElement | null;
    if (inp) inp.value = freqsetFmt(v1Freqset[key]);
  }
  const apply = (key: keyof V1FreqsetData, val: number | null) => {
    v1Freqset[key] = val;
    for (const c of FREQSET_CELLS) if (c.key === key) { const el = document.getElementById(c.id) as HTMLInputElement | null; if (el) el.value = freqsetFmt(val); }
    v1FreqsetDirty = true;
  };
  for (const { id, key } of FREQSET_CELLS) {
    const inp = document.getElementById(id) as HTMLInputElement | null;
    if (!inp || inp.dataset.wired) continue;
    inp.dataset.wired = '1';
    inp.addEventListener('input', () => {
      const n = inp.value.trim() === '' ? null : parseFloat(inp.value);
      apply(key, (n != null && Number.isFinite(n)) ? n : null);
    });
  }
  // IARU / Full-range preset buttons prefill the inputs (client-side); the user then clicks Write.
  const presets: Record<string, V1FreqsetData> = {
    iaru1: { vhfLo: 136, vhfHi: 174, uhfLo: 400, uhfHi: 480 },
    iaru2: { vhfLo: 136, vhfHi: 174, uhfLo: 400, uhfHi: 480 },
    iaru3: { vhfLo: 136, vhfHi: 174, uhfLo: 400, uhfHi: 480 },
    full: { vhfLo: 136, vhfHi: 174, uhfLo: 400, uhfHi: 520 },
  };
  host.querySelectorAll<HTMLButtonElement>('button[data-p]').forEach((btn) => {
    if (btn.dataset.wired) return;
    btn.dataset.wired = '1';
    btn.addEventListener('click', () => {
      const p = presets[btn.dataset.p ?? ''];
      if (!p) return;
      apply('vhfLo', p.vhfLo); apply('vhfHi', p.vhfHi); apply('uhfLo', p.uhfLo); apply('uhfHi', p.uhfHi);
    });
  });
}
// DM-32 Key Function screen (its own CPS tree node). Renders the schema fields tagged screen:'keyfunc'.
function renderDM32KeyFunc() {
  const host = document.getElementById('dmKeyFunc');
  if (!host) return;
  const fields = v1SettingsSchema.filter((f) => f.screen === 'keyfunc');
  if (!fields.length) { host.innerHTML = '<p class="muted">Load a DM-32 codeplug to edit Key Function.</p>'; return; }
  host.innerHTML = `<fieldset><legend>Key Function</legend><div class="form4">${fields.map((f) => `<label title="${esc(f.unit ?? f.note ?? '')}">${esc(f.label)}</label>${settingControl(f)}`).join('')}</div></fieldset>`;
  wireSettingInputs(host);
}
// DM-32 DTMF config + Five Tone config screens (own CPS tree nodes). Same mechanism as Key Function.
// OEM Roaming Zone page right panel: Auto Roaming · Roaming Timer[min] · Roaming Zone (its list = the roam zones by name).
function renderDM32RoamCfg() {
  renderDM32ScreenFields('dmRoamCfg', 'roamcfg', 'Roaming');
  const sel = document.querySelector<HTMLSelectElement>('#dmRoamCfg select[data-skey="roamZoneSel"]'); if (!sel) return;
  const names = ((dm32Records as any)?.roamZone ?? []).map((z: any, i: number) => String(z?.name || `Roam Zone ${i + 1}`));
  const cur = Number(v1Settings['roamZoneSel'] ?? 1);
  sel.innerHTML = (names.length ? names : ['Roam Zone 1']).map((n: string, i: number) => `<option value="${i + 1}"${i + 1 === cur ? ' selected' : ''}>${esc(n)}</option>`).join('');
}
function renderDM32ScreenFields(hostId: string, screen: string, legend: string) {
  const host = document.getElementById(hostId);
  if (!host) return;
  const fields = v1SettingsSchema.filter((f) => f.screen === screen);
  if (!fields.length) { host.innerHTML = ''; return; }
  const groups: string[] = []; const by = new Map<string, V1SettingField[]>();   // OEM group boxes (e.g. APRS / Digital APRS, PTT ID Start(BOT))
  for (const f of fields) { const g = (f as any).group ?? legend; if (!by.has(g)) { by.set(g, []); groups.push(g); } by.get(g)!.push(f); }
  host.innerHTML = groups.map((g) => `<fieldset><legend>${esc(g)}</legend><div class="form4">${by.get(g)!.map((f) => `<label title="${esc(f.unit ?? f.note ?? '')}">${esc(f.label)}${f.unit && !/\[/.test(f.label) ? ` <span class="muted">[${esc(f.unit)}]</span>` : ''}</label>${settingControl(f)}`).join('')}</div></fieldset>`).join('');
  wireSettingInputs(host);
}
function renderDM32SettingScreens() {
  renderDM32ScreenFields('dmDtmfCfg', 'dtmfcfg', 'DTMF'); renderDM32ScreenFields('dmFiveTone', 'fivetone', 'Five Tone');
  renderDM32ScreenFields('dmAprs', 'aprs', 'APRS'); renderDM32ScreenFields('dmTwoToneCfg', 'twotonecfg', 'Two Tone');
  renderDM32ScreenFields('dmBdc1200Cfg', 'bdc1200cfg', 'BDC1200');
}
// RULE (settings up front): on selecting the DM-32 every settings screen shows its controls before any Read — the static schema +
// fixed-table shapes come from main; lists stay empty (no template is loaded on select).
async function loadDM32SchemaOnly() {
  try {
    const r = await window.radio.dm32Schema(); if (!r?.ok || !dm32Mode || channels.length) return;
    v1SettingsSchema = r.settingsSchema as V1SettingField[]; v1Settings = {}; dm32RecScreens = r.recScreens ?? [];
    dm32Records = {}; for (const sc of dm32RecScreens) if (sc.fixedCount) dm32Records[sc.key] = Array.from({ length: sc.fixedCount }, (_, i) => { const o: any = { index: i }; for (const f of sc.fields) o[f.key] = f.kind === 'ascii' || f.kind === 'digits' ? '' : f.options ? f.options[0][0] : 0; return o; });
    renderV1Settings(); renderDM32SettingScreens(); renderDM32RecScreens();
  } catch { /* main too old */ }
}
window.radio.onProgress((p) => {
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  if (progressTarget) progressTarget.btn.textContent = `${progressTarget.label} ${pct}%`;
  // GLOBAL: any progress event (any radio, any read/write) shows the overlay with live progress.
  if (!_busy) setBusy(true);
  const lock = document.getElementById('busyLock'); if (lock) lock.hidden = false;
  // live phase + progress in the transfer overlay
  const bm = document.getElementById('busyMsg');
  if (bm) bm.textContent = `⏳ ${p.phase}${p.total ? ` — ${pct}% (${p.done}/${p.total})` : '…'}`;
  const bar = document.getElementById('busyBar'), fill = document.getElementById('busyBarFill');
  if (bar && fill) { bar.hidden = !p.total; (fill as HTMLElement).style.width = `${pct}%`; }
});
function markAllDirty() {
  channelsDirty = settingsDirty = encDirty = zonesDirty = radioIdsDirty = contactsDirty = rxGroupsDirty =
    quickTextDirty = fmDirty = oneTouchDirty = scansDirty = dmrBasicDirty = alarmsDirty = dtmfDirty =
    dtmfSettingDirty = vfoScanDirty = fmSettingDirty = true;
  v3VfoDirty = v3Vfos.length > 0;   // a whole-codeplug re-flash also sends the VFOA/VFOB records (block 9)
}

// ---- Radio model selector: never run one radio's protocol/format against another ----
// V3 = current HD2 (RDTP protocol, .json codeplug). V1 = older HD2 (.tw codeplug) — read/write still in development.
function currentRadioModel(): string { return $<HTMLSelectElement>('radioModel').value; }
const RADIO_NAMES: Record<string, string> = {
  v3: 'Ailunce HD2 (V3)', v1: 'Ailunce HD2 (V1)', bff8hp: 'Baofeng BF-F8HP',
  d878: 'Anytone D878UVII+', gdat10g: 'Radioddity GD-AT10G', dm32: 'Baofeng DM-32UV', rt97: 'Retevis RT97S',
  mototrbo: 'Motorola XPR 6550',
};
function applyRadioModel() {
  const model = currentRadioModel();
  const v1 = model === 'v1', bf = model === 'bff8hp', any = ANYTONE_MODELS.has(model), dm = model === 'dm32', rt = model === 'rt97', trbo = model === 'mototrbo';
  v1Mode = v1; bffMode = bf; anytoneMode = any; dm32Mode = dm; rt97Mode = rt;
  document.body.classList.toggle('is-trbo', trbo);   // MOTOTRBO-only OEM styling (title-case headers, single-column forms…)
  // the d878 nav group is shared by the Anytone D878UVII+ and the Radioddity GD-AT10G — label it with the
  // actual selected radio instead of a hardcoded brand.
  if (any) { const h = document.getElementById('navhdrD878'); if (h) h.textContent = RADIO_NAMES[model] ?? 'D878'; }
  applyPageVisibility(model);                                        // show only this radio's pages
  // ALL radios (MOTOTRBO included) use the ONE shared menubar — the canonical-chrome rule, no exceptions.
  // (A former MOTOTRBO-only fake "OEM ribbon" with dead placeholder buttons was removed 2026-12-17; it
  // looked nothing like the real Motorola CPS and violated the no-speculative-UI rule.)
  { const sm = document.getElementById('sharedMenubar'), tm = document.getElementById('trboMenubar'), tt = document.getElementById('trboToolbar');
    if (sm) sm.style.display = '';
    if (tm) tm.style.display = 'none';
    if (tt) tt.style.display = 'none'; }
  // RULE: settings screens show their controls BEFORE any Read. #view-settings holds the HD2 V3's
  // static form; for the RT97 we must replace it with the RT97 schema up front, or a GMRS repeater
  // shows the HD2's mic/VOX/DMR/battery page (wrong radio entirely). Defaults fill on Read.
  if (rt) {
    rt97Settings = { tail: false, transit: false, keylock: false, squelch: 0, relayDelay: 0, embed1: '', embed2: '' };
    v1SettingsSchema = RT97_SETTINGS_SCHEMA;
    v1Settings = { ...rt97Settings, keylock: 0 };                     // keylock number for the Manual/Auto dropdown
    settingsRadioLabel = 'Retevis RT97S';
    settingsRadioHint = 'Read the repeater to load its values, then edit and ⬆ Write.';
    renderV1Settings();
  }
  // BF-F8HP: same rule — its settings schema renders at radio-select (defaults), values fill on Read.
  if (bf) {
    v1SettingsSchema = BFF8HP_SETTINGS_SCHEMA as unknown as V1SettingField[];
    v1Settings = Object.fromEntries((BFF8HP_SETTINGS_SCHEMA as any[]).map((f) => [f.key, f.kind === 'bool' ? false : f.kind === 'ascii' ? '' : f.options ? f.options[0][0] : (f.min ?? 0)]));
    settingsRadioLabel = 'Baofeng BF-F8HP';
    settingsRadioHint = 'Read the radio to load its values, then edit and ⬆ Write.';
    renderV1Settings();
  }
  // RULE: V1 standalone screens render their controls up front (empty) before any Read.
  if (!v1 && !bf && !any && !dm && !rt && !trbo) renderV3UpFront();
  if (v1) { v1Info = { serial: '', date: '', firmware: '' }; v1Fs = JSON.parse(JSON.stringify(V1_IARU_TABLE[1])); v1Vfos = { a: null, b: null }; renderRadioIds(); renderContacts(); renderAddrBook(); renderZones(); renderRxGroups(); v1SettingsSchema = V1_SETTINGS as V1SettingField[]; v1Settings = {}; renderV1Settings(); renderV1OneKey(); renderV1Enc(); renderV1KeySetting(); renderV1VfoScan(); renderV1Dtmf(); renderV1Fm(); renderFreqset(); }
  // HD2 V1: these buttons speak the V3 RDTP protocol — never offer them on the V1 (audit 2026-12-19).
  for (const id of ['ct-load', 'rg-load', 'ab-read', 'ab-write']) { const b = document.getElementById(id); if (b) b.hidden = v1; }
  // Motorola XPR 6550 (MOTOTRBO): render its channel screen up front (empty) + info; Read pulls live.
  if (dm) void loadDM32SchemaOnly();
  if (any) { void loadAnytoneSchemaOnly(model === 'gdat10g'); renderAnytoneTalkAlias(); }
  if (trbo) { trboSelIdx = -1; trboZoneMembers = {}; trboZonesDirty = false; trboZoneSelIdx = -1; trboNewZoneSeq = -1; trboContactSel = -1; trboContactsDirty = false; trboNewContactSeq = -1; trboRxMembers = {}; trboCapRxMembers = {}; trboCapRxSel = -1; trboNewCapRxSeq = -1; trboScMembers = {}; trboScPri = {}; trboListsDirty = false; trboRxSel = -1; trboScSel = -1; trboNewRxSeq = -1; trboNewScSeq = -1; trboChannels = []; trboContacts = []; trboMdcSystems = []; trboQciiSystems = []; trboTelemetry = []; trboTelemetryDirty = false; trboPrivacyKeys = []; trboZones = []; trboScanLists = []; trboRxGroups = []; trboCapRxGroups = []; trboSettings = []; trboOneTouch = []; trboProgramKeys = []; trboOneTouchEdit = []; trboProgramKeyEdit = []; trboBtnListsDirty = false; trboQuickText = []; trboQuickTextEdit = []; trboQuickTextDirty = false; trboNetwork = []; trboMenu = []; trboAccessories = []; trboControls = []; trboScan = []; trboDigSig = []; trboDigEmer = []; trboCapPlus = []; trboQcii = []; trboMdcSys = []; trboQciiSystemList = []; trboMdcSystemList = []; trboQciiSel = 0; trboMdcSysSel = 0; trboPhone = []; trboCapVoice = []; trboCapData = []; trboCapSites = []; trboRoam = []; trboCvMembers = {}; trboCdMembers = {}; trboRmMembers = {}; trboRmRssi = {}; trboNewCapSeq = -1; trboPrivacyKeys = []; trboPrivacyEdit = []; trboPrivacyDirty = false; trboPrivacySel = -1; trboRasKeys = []; trboFeatures = null; applyTrboNavGating(); renderTrboInfo(null); renderTrboRows([]); renderTrboZones([]); renderTrboContacts([]); renderTrboScans([]); renderTrboRxGroups([]); renderTrboSettings([]); renderTrboOneTouch([]); renderTrboProgramKeys([]); renderTrboQuickText(); renderTrboNetwork([]); renderTrboMenu([]); renderTrboAccessories([]); renderTrboControls([]); renderTrboScan([]); renderTrboDigSig([]); renderTrboDigEmer([]); renderTrboCapPlus([]); renderTrboQcii(); renderTrboMdcSys(); renderTrboPhone([]); renderTrboCapVoice(); renderTrboCapData(); renderTrboCapSites(); renderTrboRoam(); renderTrboTelemetry([]); renderTrboSecurity(); }
  { const it = document.getElementById('infoTitle'); if (it) { it.textContent = (trbo || ANYTONE_MODELS.has(currentRadioModel())) ? 'Device Information' : 'Radio Information'; it.className = trbo ? 'trbo-title' : ''; } }   // OEM blue title bar
  if (v1) renderV1BasicInfo();
  else if (!bf && !any && !dm && !rt && !trbo) renderV3Info();
  else { const ib = document.getElementById('infoBox'); if (ib && ib.querySelector('.v1-oem-info')) { ib.className = 'muted'; ib.textContent = 'Read the radio to see model / codeplug info.'; } }
  setTrboHelpVisible(trbo);                                            // OEM-style context-help dock, MOTOTRBO only
  try { localStorage.setItem('massi.radioModel', model); } catch { /* ignore */ }
  $<HTMLButtonElement>('read').disabled = false;
  $<HTMLButtonElement>('write').disabled = (v1 || bf || any || dm || rt || trbo) ? true : !codeplugLoaded;  // enabled after a read
  setStatus('idle', '');
  // Every radio now behaves the same: start empty on Channel List; Read the radio or Open a file to
  // populate, or File > New for an editable blank (HD2/DM-32). No radio auto-loads a template on select.
  selectView('channels');
}
async function loadHd2Blank() {
  try {
    const r = await window.radio.hd2Blank();
    if (!r.ok) return;
    populate(r as any);
    // Blank editable start (File → New): clear the channel-related lists so NOTHING is pre-loaded.
    // Keeps the valid blob baseline + default settings/radio-IDs so you can build and Write, or Read for your data.
    channels = []; zones = []; scans = []; selIdx = -1;
    renderGrid(); renderZones(); renderScans();
    codeplugLoaded = true;
    ($('save') as HTMLButtonElement).disabled = false; ($('write') as HTMLButtonElement).disabled = false;
    setStatus('idle', 'New codeplug — edit and ⬆ Write, or 📻 Read to pull from the radio');
  } catch { /* ignore — falls back to needing a read */ }
}
async function loadDM32Blank() {
  // Open a fresh default codeplug (populated with the CPS template defaults), like the CPS at launch.
  try { const r = await window.radio.dm32Blank(); if (r.ok) populateDM32(r, 'New'); } catch { /* ignore */ }
}
// Each radio owns its own pages. Switching the Radio selector discards the current radio's loaded
// data and re-renders a clean page set for the newly-selected one — so you never see V1 data under
// V3 (or vice versa). The selection is persisted, so the reload lands on the radio you picked.
let prevRadioModel = currentRadioModel();
$('radioModel').addEventListener('change', () => {
  const anyDirty = settingsDirty || channelsDirty || zonesDirty || radioIdsDirty || contactsDirty ||
    rxGroupsDirty || scansDirty || dmrBasicDirty || alarmsDirty || dtmfDirty || encDirty || anyBasicEncDirty || fmDirty ||
    quickTextDirty || oneTouchDirty || vfoScanDirty || dtmfSettingDirty || fmSettingDirty || anyDtmfDirty || anyTwoToneDirty || anyFiveToneDirty || anyAprsDirty || anyTalkAliasDirty || anyRoamChDirty || anyRoamZoneDirty || anyFmDirty || anyDtmfSetDirty || any2toneSetDirty || any5toneSetDirty || anyOffsetDirty || anyHotKeyDirty || anyQuickCallDirty || anyTwoToneDecDirty || anyFiveToneFnDirty || anySmsDirty || anyStatusDirty || anyAlarmDirty || anyVfoDirty;
  if (anyDirty && !confirm('Switch radios?\n\nUnsaved edits to the current radio will be discarded — they can’t be written to a different radio.')) {
    $<HTMLSelectElement>('radioModel').value = prevRadioModel; // revert; keep the current radio
    return;
  }
  prevRadioModel = currentRadioModel();
  try { localStorage.setItem('massi.radioModel', prevRadioModel); } catch { /* ignore */ }
  location.reload(); // clean page set for the selected radio
});
try { const sm = localStorage.getItem('massi.radioModel'); if (sm) { $<HTMLSelectElement>('radioModel').value = sm; prevRadioModel = sm; } } catch { /* ignore */ }
// NOTE: the boot call to applyRadioModel() (and the up-front Anytone renders) lives at the END of this
// module — see "---- boot ----" below. It MUST run after the v1* state vars (v1Dtmf/v1Fm/v1Freqset/
// v1Enc/v1OneKey …) are initialized: esbuild hoists their `let`→`var` DECLARATIONS but not their
// initializers, so calling applyRadioModel() here (before those lines) made its init-time render calls
// (renderV1Dtmf/renderV1Fm/renderFreqset) dereference `undefined` → a TypeError that aborted the rest of
// renderer init, so NONE of the click handlers below (radio-select, menus) ever attached. ("Can't select
// radio, does nothing.") Deferring the call to EOF guarantees all state is live first.

// ---- Radio select screen: a card grid so it's obvious which of the 6 radios you're on ----
function updateCurRadio() { const s = document.getElementById('curRadio'); if (s) s.textContent = RADIO_NAMES[currentRadioModel()] ?? 'Radio'; }
function showRadioSelect() {
  const el = document.getElementById('radioSelect'); if (!el) return;
  el.querySelectorAll<HTMLElement>('.radio-card').forEach((c) => c.classList.toggle('current', c.dataset.model === currentRadioModel()));
  el.hidden = false;
}
function hideRadioSelect() { const el = document.getElementById('radioSelect'); if (el) el.hidden = true; }
document.querySelectorAll<HTMLElement>('.radio-card.ready').forEach((card) => card.addEventListener('click', () => {
  const m = card.dataset.model!;
  if (m === currentRadioModel()) { hideRadioSelect(); return; }   // same radio — just enter
  const anyDirty = settingsDirty || channelsDirty || zonesDirty || radioIdsDirty || contactsDirty ||
    rxGroupsDirty || scansDirty || dmrBasicDirty || alarmsDirty || dtmfDirty || encDirty || anyBasicEncDirty || fmDirty ||
    quickTextDirty || oneTouchDirty || vfoScanDirty || dtmfSettingDirty || fmSettingDirty || anyDtmfDirty || anyTwoToneDirty || anyFiveToneDirty || anyAprsDirty || anyTalkAliasDirty || anyRoamChDirty || anyRoamZoneDirty || anyFmDirty || anyDtmfSetDirty || any2toneSetDirty || any5toneSetDirty || anyOffsetDirty || anyHotKeyDirty || anyQuickCallDirty || anyTwoToneDecDirty || anyFiveToneFnDirty || anySmsDirty || anyStatusDirty || anyAlarmDirty || anyVfoDirty;
  if (anyDirty && !confirm('Switch radios?\n\nUnsaved edits to the current radio will be discarded.')) return;
  try { localStorage.setItem('massi.radioModel', m); sessionStorage.setItem('massi.skipSelect', '1'); } catch { /* ignore */ }
  location.reload();                                              // clean page set for the chosen radio
}));
document.getElementById('openRadios')?.addEventListener('click', showRadioSelect);

// ---- application menu bar (File / Model / Setting / Program / Tool / View / Help) ----
const clickBtn = (id: string) => document.getElementById(id)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
function runMenuAction(act: string) {
  document.querySelectorAll('.menu.open').forEach((m) => m.classList.remove('open'));
  switch (act) {
    case 'new': if (currentRadioModel() === 'dm32') { void loadDM32Blank(); } else if (currentRadioModel() === 'v3') { void loadHd2Blank(); } else { setStatus('idle', 'New isn’t available for this radio — Read the radio or Open a file.'); } break;
    case 'open': if (currentRadioModel() === 'dm32') { void openDM32File(); } else if (ANYTONE_MODELS.has(currentRadioModel())) { void openAnytoneFile(); } else if (currentRadioModel() === 'mototrbo') { void openMototrboFile(); } else { clickBtn('open'); } break;
    case 'save': if (currentRadioModel() === 'dm32') { void saveDM32File(); } else { clickBtn('save'); } break;
    case 'read': clickBtn('read'); break;
    case 'saveas': if (v1Mode && (v1TwImage || v1FromRadio)) void saveV1Image(true); else clickBtn('save'); break;
    case 'write': clickBtn('write'); break;
    case 'radios': showRadioSelect(); break;
    case 'rt97Factory': rt97FactoryReset(); break;
    case 'anyDefaultCh': openDefaultChannelModal(); break;
    case 'anyTalkerAliasOp': $('anyTaOpModal').classList.add('show'); break;
    case 'anyExportCsv': openAnyExport(); break;
    case 'anySat': openAnySat(); break;
    case 'anyPicBoot': openAnyPicture('boot'); break; case 'anyPicBk1': openAnyPicture('bk1'); break; case 'anyPicBk2': openAnyPicture('bk2'); break;
    case 'anyImportCsv': void doAnyImport(); break;
    case 'anyZoneHide': selectView('zones'); setStatus('idle', 'Zone Hide: tick “Hide this zone on the radio” on any zone, then ⬆ Write'); break;
    case 'powerpic': openPowerPic(); break;
    case 'v1PowerPic': openV1PowerPic(); break;
    case 'fwupgrade': $('fwupModal').classList.add('show'); break;
    case 'record': $('recModal').classList.add('show'); break;
    case 'embinfo': $('embModal').classList.add('show'); break;
    case 'exportmodel': void saveDM32File(); break;   // Export Model = export the current codeplug to a .data file
    case 'adjustmode': toolInfo('Adjust Mode', 'Adjust Mode is the radio\'s RF/audio calibration (frequency alignment, AF bias, TDMA sync). Writing it can mis-align the radio\'s RF, so it is intentionally not exposed. The calibration block (logical id 0x02) is also write-protected in the codeplug path.'); break;
    case 'voicefont': toolInfo('Download Voice and Font', 'This downloads voice-prompt and font resource files to the radio over serial. It needs the voice/font resource files and the DM-32 resource-download protocol, which has not been captured yet. Capture it the same way as the codeplug protocol (CPS↔radio USB-serial) to enable it.'); break;
    case 'comsetting': { const el = document.getElementById('comPanel'); if (el) { el.classList.add('show'); void refresh(); } break; }
    // HD2 firmware tools live in the Tool menu (like the DM-32); each opens the Firmware page at its section.
    case 'fwPowerPic': selectView('firmware'); setFwMode('image'); break;
    case 'fwChime': selectView('firmware'); setFwMode('chime'); break;
    case 'fwview': case 'fwUpgrade': selectView('firmware'); setFwMode('flash'); break;
    case 'exit': window.close(); break;
    case 'about': window.radio.about?.(); break;
    case 'checkUpdate': setStatus('idle', 'checking for updates…'); window.radio.checkUpdate().then((r) => setStatus('idle', r.error ? "couldn't check for updates" : r.newer ? `update available: ${r.latest} (you have ${r.current})` : `up to date (${r.current})`)); break;
    case 'trboToggleToolbar': { trboToolbarVisible = !trboToolbarVisible; const tt = document.getElementById('trboToolbar'); if (tt) tt.style.display = trboToolbarVisible ? '' : 'none'; const ck = document.getElementById('trboTbCheck'); if (ck) ck.textContent = trboToolbarVisible ? '✓' : ' '; break; }
    case 'trboViewBasic': setTrboView('basic'); break;
    case 'trboViewExpert': setTrboView('expert'); break;
    case 'trboToggleHelp': toggleTrboHelp(); break;
    case 'trboReports': openTrboReports(); break;
    case 'trboClone': openTrboClone(); break;
    case 'trboConnectIp': void openTrboConnectIp(); break;
    case 'expandall': document.querySelectorAll('.navgrp.collapsed, .navsub.collapsed').forEach((el) => el.classList.remove('collapsed')); trboTreeCollapsed.clear(); renderTrboTree(); break;
    case 'collapseall': document.querySelectorAll('.navgrp:not(.collapsed)').forEach((el) => el.classList.add('collapsed')); document.querySelectorAll('.navsub').forEach((el) => el.classList.add('collapsed')); document.querySelectorAll<HTMLElement>('#trboTree [data-tt-tog]').forEach((x) => { if (x.dataset.ttTog !== 'root') trboTreeCollapsed.add(x.dataset.ttTog!); }); renderTrboTree(); break;
  }
}

// ──────────────────────────────────────────────────────────────────────────────────────────────────────
// MOTOTRBO chrome: View ▸ Basic/Expert, File ▸ Reports…, Device ▸ Clone. Faithful to the OEM CPS menu bar.
// ──────────────────────────────────────────────────────────────────────────────────────────────────────

// View ▸ Basic/Expert — the OEM's global view filter. Basic hides the Expert-tier fields; Expert (default)
// shows everything. The OEM field tiering is not in the decrypted CPLayout (pure byte-layout) nor the
// ModelTiering file (model/feature visibility only) — it lives in the OEM UI DLLs — so Massi ships the full
// superset (Expert) and tags its own "Advanced (Expert View)" sections `.trbo-expert`; Basic hides exactly those.
// OEM opens in Basic View; Massi does too, but remembers the user's last choice (localStorage).
let trboView: 'basic' | 'expert' = 'basic';
function setTrboView(v: 'basic' | 'expert'): void {
  trboView = v;
  try { localStorage.setItem('massi.trboView', v); } catch { /* ignore */ }
  document.body.classList.toggle('trbo-basic', v === 'basic');
  const b = document.getElementById('trboBasicCheck'); if (b) b.textContent = v === 'basic' ? '✓' : ' ';
  const e = document.getElementById('trboExpertCheck'); if (e) e.textContent = v === 'expert' ? '✓' : ' ';
  setStatus('idle', `View: ${v === 'basic' ? 'Basic — Advanced (Expert) fields hidden' : 'Expert — all fields shown'}`);
}

// A lightweight full-screen overlay built in JS (MOTOTRBO-only chrome; avoids static markup). Returns the
// body element to fill; wires the ✕/backdrop/Esc to close. Extra footer buttons are appended before Close.
function trboOverlay(title: string, width = 900): { body: HTMLElement; footer: HTMLElement; close: () => void } {
  const ov = document.createElement('div');
  ov.className = 'overlay show';
  ov.innerHTML = `<div class="modal" style="max-width:${width}px">
      <header><b>${esc(title)}</b><button class="x" title="Close">✕</button></header>
      <div class="mbody"></div>
      <footer></footer>
    </div>`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  ov.querySelector('.x')!.addEventListener('click', close);
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  const footer = ov.querySelector('footer') as HTMLElement;
  const closeBtn = document.createElement('button');
  closeBtn.textContent = 'Close'; closeBtn.addEventListener('click', close);
  footer.appendChild(closeBtn);
  return { body: ov.querySelector('.mbody') as HTMLElement, footer, close };
}

// File ▸ Reports… — the OEM's read-only codeplug report. Builds a printable summary of the loaded codeplug
// (device info + memory usage + every programmed list) from current editor state, shows it in a modal, and
// prints the report ALONE via a hidden iframe (so the surrounding app chrome isn't printed).
function buildTrboReportHtml(): string {
  const now = new Date().toLocaleString();
  const sec = (t: string) => `<h2>${esc(t)}</h2>`;
  const esc2 = (s: unknown) => esc(String(s ?? ''));
  const f5 = (n: number) => (n ? n.toFixed(5) : '');
  let h = `<h1>Codeplug Report — Motorola XPR 6550</h1><p class="meta">Generated by Massi CPS · ${esc2(now)}</p>`;

  // Device information
  const di = trboLastInfo?.deviceInfo;
  h += sec('Device Information');
  h += '<table class="kv">';
  const kv = (k: string, v: unknown) => { if (v != null && v !== '') h += `<tr><th>${esc2(k)}</th><td>${esc2(v)}</td></tr>`; };
  kv('Model', trboLastInfo?.model ?? 'Motorola XPR 6550');
  kv('Radio Name', trboLastInfo?.radioName);
  kv('Radio ID', trboLastInfo?.radioId);
  kv('Serial', di?.serial); kv('Model Number', di?.modelNumber); kv('Tanapa', di?.tanapa);
  kv('Firmware Version', di?.fwVersion); kv('Codeplug Version', di?.codeplugVersion);
  kv('Frequency Range', di?.freqRange); kv('Last Programmed', di?.lastProgrammed);
  kv('Channels', trboChannels.length); kv('Zones', trboZones.length); kv('Contacts', trboContacts.length);
  h += '</table>';

  // Codeplug memory usage
  const mu = di?.memoryUsage;
  if (mu && mu.total > 0) {
    h += sec('Codeplug Memory Usage');
    h += '<table class="grid"><thead><tr><th>Description</th><th>Percentage</th><th>Size (bytes)</th></tr></thead><tbody>';
    for (const c of mu.categories) h += `<tr><td>${esc2(c.desc)}</td><td class="num">${((c.bytes / mu.total) * 100).toFixed(2)}%</td><td class="num">${c.bytes.toLocaleString()}</td></tr>`;
    h += `<tr><td><b>Total</b></td><td></td><td class="num"><b>${mu.total.toLocaleString()}</b></td></tr></tbody></table>`;
  }

  // Channels
  h += sec(`Channels (${trboChannels.length})`);
  if (trboChannels.length) {
    h += '<table class="grid"><thead><tr><th>#</th><th>Name</th><th>Type</th><th>RX (MHz)</th><th>TX (MHz)</th><th>CC/TS</th><th>Contact</th></tr></thead><tbody>';
    for (const c of trboChannels) {
      const dig = trboIsDigitalCh(c.channelType);
      h += `<tr><td class="num">${esc2(c.number)}</td><td>${esc2(c.name)}</td>`
        + `<td>${TRBO_CAPPLUS_TYPES.has(c.channelType) ? 'Cap+' : (dig ? 'Digital' : 'Analog')}</td>`
        + `<td class="num">${f5(c.rxMHz)}</td><td class="num">${f5(c.txMHz)}</td>`
        + `<td>${dig ? `CC${esc2(c.colorCode)}/TS${esc2((c.timeslot ?? 0) + 1)}` : ''}</td>`
        + `<td>${dig ? esc2(trboContactName(c)) : ''}</td></tr>`;
    }
    h += '</tbody></table>';
  } else h += '<p class="empty">No channels.</p>';

  // Zones
  h += sec(`Zones (${trboZones.length})`);
  if (trboZones.length) {
    h += '<table class="grid"><thead><tr><th>Zone</th><th>Channels</th></tr></thead><tbody>';
    for (const z of trboZones) h += `<tr><td>${esc2(z.name)}${z.isPool ? ' (pool)' : ''}</td><td class="num">${z.channelNumbers?.length ?? 0}</td></tr>`;
    h += '</tbody></table>';
  } else h += '<p class="empty">No zones.</p>';

  // Scan / RX group / Roam / Cap+ lists
  const listReport = (label: string, lists: Array<{ name?: string; memberCount?: number }>, countFn?: (l: any) => number) => {
    h += sec(`${label} (${lists.length})`);
    if (lists.length) {
      h += '<table class="grid"><thead><tr><th>Name</th><th>Members</th></tr></thead><tbody>';
      for (const l of lists) h += `<tr><td>${esc2((l as any).name)}</td><td class="num">${countFn ? countFn(l) : (l.memberCount ?? '')}</td></tr>`;
      h += '</tbody></table>';
    } else h += '<p class="empty">None.</p>';
  };
  listReport('Scan Lists', trboScanLists as any, (l) => trboScMembers[l.itemId]?.length ?? l.memberCount ?? 0);
  listReport('RX Group Lists · Digital', trboRxGroups as any, (l) => trboRxMembers[l.itemId]?.length ?? l.memberCount ?? 0);
  if (trboCapRxGroups.length) listReport('RX Group Lists · Capacity Plus', trboCapRxGroups as any, (l) => l.memberCount ?? (l.memberRefs?.length ?? 0));
  listReport('Roam Lists', trboRoam as any, (l) => trboRmMembers[l.itemId]?.length ?? l.memberCount ?? 0);
  if (trboCapVoice.length || trboCapData.length || trboCapSites.length) {
    listReport('Capacity Plus · Voice', trboCapVoice as any, (l) => trboCvMembers[l.itemId]?.length ?? l.memberCount ?? 0);
    listReport('Capacity Plus · Data', trboCapData as any, (l) => trboCdMembers[l.itemId]?.length ?? l.memberCount ?? 0);
    h += sec(`Capacity Plus · Sites (${trboCapSites.length})`);
    if (trboCapSites.length) {
      h += '<table class="grid"><thead><tr><th>List</th><th>Sites</th></tr></thead><tbody>';
      for (const l of trboCapSites as any[]) h += `<tr><td>${esc2(l.name)}</td><td class="num">${l.sites?.length ?? 0}</td></tr>`;
      h += '</tbody></table>';
    } else h += '<p class="empty">None.</p>';
  }

  return `<!doctype html><html><head><meta charset="utf-8"><title>XPR 6550 Codeplug Report</title><style>
    body{font:13px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;color:#111;margin:28px;}
    h1{font-size:19px;margin:0 0 2px;} h2{font-size:15px;margin:22px 0 6px;border-bottom:2px solid #2f6fb0;padding-bottom:3px;color:#2f6fb0;}
    .meta{color:#666;margin:0 0 10px;} .empty{color:#888;}
    table{border-collapse:collapse;width:100%;margin:4px 0 8px;} th,td{border:1px solid #ccc;padding:3px 7px;text-align:left;font-size:12px;}
    table.kv th{width:160px;background:#f4f6f8;} .grid thead th{background:#f4f6f8;} .num{text-align:right;}
    @media print{body{margin:0;}}
  </style></head><body>${h}</body></html>`;
}
function openTrboReports(): void {
  if (!trboChannels.length && !trboZones.length) { setStatus('idle', 'Read the radio (or open a .ctb) first — Reports summarizes the loaded codeplug.'); return; }
  const html = buildTrboReportHtml();
  const { body, footer } = trboOverlay('Reports — Codeplug Report', 940);
  const frame = document.createElement('iframe');
  frame.style.cssText = 'width:100%;height:68vh;border:1px solid var(--line,#ccc);border-radius:6px;background:#fff';
  body.appendChild(frame);
  const doc = frame.contentDocument!; doc.open(); doc.write(html); doc.close();
  const printBtn = document.createElement('button');
  printBtn.className = 'primary'; printBtn.textContent = '🖨 Print / Save PDF';
  printBtn.addEventListener('click', () => { try { frame.contentWindow!.focus(); frame.contentWindow!.print(); } catch { /* ignore */ } });
  footer.insertBefore(printBtn, footer.firstChild);
}

// Setting ▸ Radio IP to connect — Massi's equivalent of the OEM toolbar "IP to connect" box. The radio's USB address is its
// editable Radio IP (Network screen). Massi tries this IP first, then every Radio IP it has used, then 192.168.10.1.
async function openTrboConnectIp(): Promise<void> {
  const cfg = await window.radio.mototrboLinkGet();
  const { body, footer, close } = trboOverlay('Radio IP to connect', 460);
  body.innerHTML = `<div class="trbo-form" style="max-width:380px">
      <label>Radio IP</label><input type="text" id="tciIp" value="${esc(cfg.connectIp)}" spellcheck="false" style="width:160px">
    </div>
    <p class="muted" style="font-size:12px;margin-top:10px">The radio's programming address is its <b>Radio IP</b> (Network screen; stock 192.168.10.1). Massi connects here first, then tries ${esc([...cfg.known.filter((k) => k !== cfg.connectIp), '192.168.10.1'].filter((v, i, a) => a.indexOf(v) === i).join(', ') || '192.168.10.1')}. When you change a radio's Radio IP in Massi, this updates automatically.</p>
    <p id="tciErr" style="color:var(--bad,#b00020);font-size:12px"></p>`;
  const save = document.createElement('button'); save.className = 'primary'; save.textContent = 'Save';
  footer.insertBefore(save, footer.firstChild);
  save.onclick = async () => {
    const v = (document.getElementById('tciIp') as HTMLInputElement).value.trim();
    const r = await window.radio.mototrboLinkSet(v);
    if (!r.ok) { (document.getElementById('tciErr') as HTMLElement).textContent = r.error ?? 'invalid'; return; }
    setStatus('ok', `Massi will connect to the radio at ${v}`); close();
  };
}
// Device ▸ Clone — radio-to-radio clone (XPR 6550 → XPR 6550). Copies the LAST RADIO READ (the source)
// onto the connected target, giving the target its own Radio Name + Radio ID. Two explicit steps:
// Preview (reads the target, writes nothing, shows what will change) → Write clone (re-reads, refuses if
// the radio was swapped/changed, writes, radio resets). HW-proven on 5 spare XPR 6550s 2026-12-19.
// Copies channels/zones/contacts/lists/settings (part 0x80). Never touches serial/calibration (0x81/0x82),
// or the target's CPS password. Enhanced Privacy keys are loaded from Massi's saved keys (delete→create,
// see mototrbo_privacy.ts) when every source key has a saved value.
async function openTrboClone(): Promise<void> {
  if (currentRadioModel() !== 'mototrbo') { setStatus('idle', 'Select the Motorola XPR 6550 radio first.'); return; }
  const { body, footer, close } = trboOverlay('Clone — Motorola XPR 6550', 620);
  const src = await window.radio.mototrboCloneSource();
  if (!src.ok) {
    body.innerHTML = `<p>${esc(src.error ?? 'Read the source radio first.')}</p><p class="muted">Connect the radio you want to copy <b>from</b>, click <b>⬇ Read</b>, then open Clone again.</p>`;
    return;
  }
  const unwritten = trboDirty || trboZonesDirty || trboContactsDirty || trboListsDirty || trboQuickTextDirty || trboBtnListsDirty;
  body.innerHTML = `
    <p><b>Source</b> (last radio read): <b>${esc(src.source?.name || '(no name)')}</b> · ID ${src.source?.id ?? '?'} · ${src.channels} channels · ${src.zones} zones · ${src.contacts} contacts</p>
    ${unwritten ? `<p style="color:var(--bad,#b00020)"><b>You have edits that aren't written to the source radio.</b> The clone copies what was last read from the source, not unsaved edits. Write them to the source and Read it again first if you want them included.</p>` : ''}
    <ol style="padding-left:20px;line-height:1.7;margin:8px 0">
      <li>Unplug the source. Plug in the radio to program and turn it on.</li>
      <li>Give it its own name and Radio ID, then click <b>Preview</b>. Nothing is written yet.</li>
      <li>Check what it says, then click <b>Write clone</b>. The radio restarts when done.</li>
    </ol>
    <div class="trbo-form" style="max-width:420px">
      <label>New Radio Name</label><input type="text" id="cloneName" maxlength="16" spellcheck="false" placeholder="e.g. Spare-05">
      <label>New Radio ID</label><input type="number" id="cloneId" min="1" max="16776415" step="1" placeholder="e.g. 105">
    </div>
    <div id="cloneOut" style="margin-top:12px;font-size:13px"></div>
    <p class="muted" style="font-size:12px;margin-top:12px">Copies channels, zones, contacts, lists and settings, and loads your saved privacy keys (Security screen) onto the radio. It keeps the target's serial number, factory tuning and CPS password.</p>`;
  const out = body.querySelector('#cloneOut') as HTMLElement;
  const nameEl = body.querySelector('#cloneName') as HTMLInputElement;
  const idEl = body.querySelector('#cloneId') as HTMLInputElement;
  const previewBtn = document.createElement('button'); previewBtn.textContent = 'Preview';
  const writeBtn = document.createElement('button'); writeBtn.className = 'primary'; writeBtn.textContent = 'Write clone'; writeBtn.disabled = true;
  footer.insertBefore(writeBtn, footer.firstChild); footer.insertBefore(previewBtn, writeBtn);
  // Any edit after a preview invalidates it — the write must match what was shown.
  const invalidate = () => { writeBtn.disabled = true; };
  nameEl.addEventListener('input', invalidate); idEl.addEventListener('input', invalidate);
  let planned: { name: string; id: number; from: string } | null = null;
  previewBtn.addEventListener('click', async () => {
    const name = nameEl.value.trim(); const id = Number(idEl.value);
    writeBtn.disabled = true; previewBtn.disabled = true; planned = null;
    out.textContent = 'Reading the connected radio… (nothing is written)'; setBusy(true);
    try {
      const r = await window.radio.mototrboClonePreview(name, id);
      if (!r.ok) { out.innerHTML = `<span style="color:var(--bad,#b00020)">${esc(r.error ?? 'preview failed')}</span>`; return; }
      const from = `${r.before?.name || '(no name)'} · ID ${r.before?.id ?? '?'}`;
      planned = { name, id, from };
      out.innerHTML = `<div style="background:var(--surface-2,#f4f6f8);border:1px solid var(--line,#ccc);border-radius:8px;padding:10px 12px">
          Connected radio: <b>${esc(from)}</b><br>
          After the clone: <b>${esc(r.after?.name ?? name)} · ID ${r.after?.id ?? id}</b> with the source's codeplug<br>
          Changes: ${r.creates} added · ${r.overwrites} changed · ${r.deletes} removed<br>
          Privacy keys: ${(r as any).keysLoaded ? `your ${(r as any).keysLoaded} saved keys will be loaded onto this radio` : r.keptTargetKeySlots ? "no saved keys in Massi, so this radio's own key slots are kept as they are" : 'no saved keys in Massi, so key slots are copied without values. Enter the keys on the Security screen (or open your .ctb) and Write'}
        </div>`;
      writeBtn.disabled = false;
    } finally { previewBtn.disabled = false; setBusy(false); }
  });
  writeBtn.addEventListener('click', async () => {
    if (!planned) return;
    if (!confirm(`Overwrite the codeplug on "${planned.from}"?\n\nIt becomes "${planned.name}" (ID ${planned.id}) with the source's channels, zones and contacts. Its old codeplug is replaced. The radio restarts when done.`)) return;
    writeBtn.disabled = true; previewBtn.disabled = true;
    out.textContent = 'Writing… keep the radio connected and on.'; setBusy(true);
    try {
      const r = await window.radio.mototrboCloneWrite();
      if (!r.ok) { out.innerHTML = `<span style="color:var(--bad,#b00020)">${esc(r.error ?? 'clone failed')}</span>`; return; }
      // The editor now mirrors the radio just programmed (main swapped its cache), so show its identity.
      for (const st of trboSettings) {
        if (st.name === 'RC_RADIONAME') st.value = planned.name;
        if (st.name === 'RC_RADIOID') st.value = planned.id;
      }
      renderTrboSettings(trboSettings as any);
      out.innerHTML = `<span style="color:var(--ok,#0a7d32)"><b>✓ Cloned.</b></span> "${esc(planned.name)}" (ID ${planned.id}) was written${r.message ? ' (' + esc(r.message) + ')' : ` (${r.written ?? 0} changed, ${r.created ?? 0} added, ${r.deleted ?? 0} removed)`}. It's restarting. To program another radio, plug it in, enter its name and ID, and Preview again.`;
      setStatus('ok', `cloned to ${planned.name} (ID ${planned.id}) ✓`);
      nameEl.value = ''; idEl.value = ''; planned = null;
    } finally { previewBtn.disabled = false; setBusy(false); }
  });
  void close;
}
// ONE complete Firmware screen (base + boot image + startup chime + MassiOS 32-ch + flash). The three
// Tool items (Power On Picture / Startup Chime / Firmware Upgrade) all open it — a single flash bakes in
// the boot image AND the chime setting together, so they must be set side by side. The menu item just
// scrolls you to the section it names.
function setFwMode(mode: 'image' | 'chime' | 'flash') {
  const v = document.getElementById('view-firmware'); if (!v) return;
  v.classList.remove('fwmode-image', 'fwmode-chime', 'fwmode-flash');
  v.classList.add('fwmode-' + mode);
  const t = document.getElementById('fwTitle');
  if (t) t.textContent = 'Firmware & MassiOS';
  const sec = mode === 'image' ? 'fw-sec-image' : mode === 'chime' ? 'fw-sec-chime' : 'fw-sec-base';
  try { document.getElementById(sec)?.scrollIntoView({ block: 'nearest' }); } catch { /* ignore */ }
}
document.querySelectorAll<HTMLElement>('.menu-drop .mitem[data-act]').forEach((it) =>
  it.addEventListener('click', () => runMenuAction(it.dataset.act!)));
// click a menu title to toggle it open (hover also opens via CSS); click elsewhere closes
document.querySelectorAll<HTMLElement>('.menubar .menu').forEach((m) => {
  m.querySelector('.mtitle')?.addEventListener('click', (e) => { e.stopPropagation(); const wasOpen = m.classList.contains('open'); document.querySelectorAll('.menu.open').forEach((x) => x.classList.remove('open')); if (!wasOpen) m.classList.add('open'); });
});
document.addEventListener('click', () => document.querySelectorAll('.menu.open').forEach((m) => m.classList.remove('open')));
// MOTOTRBO icon-toolbar buttons (not .menu-drop items) dispatch through the same runMenuAction.
// HD2 V1 Window menu: the OEM lists its open MDI windows here; Massi lists the V1 screens (one is shown at a time) — picking one
// switches to it, like activating that window in the OEM.
{ const wm = document.getElementById('v1WindowMenu');
  if (wm) for (const it of Array.from(document.querySelectorAll<HTMLElement>('#navV1 .navitem[data-view]'))) {
    const d = document.createElement('div'); d.className = 'mitem'; d.textContent = it.textContent ?? '';
    d.addEventListener('click', () => { document.querySelectorAll('#navV1 .collapsed').forEach((e) => e.classList.remove('collapsed')); it.click(); });
    wm.appendChild(d);
  } }
document.querySelectorAll<HTMLButtonElement>('.v1-tbar .tbtn[data-act]').forEach((b) => b.addEventListener('click', () => runMenuAction(b.dataset.act!)));
document.querySelectorAll<HTMLButtonElement>('#trboToolbar .tbtn[data-act]').forEach((b) =>
  b.addEventListener('click', () => { if (b.disabled) return; runMenuAction(b.dataset.act!); }));
// keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey)) return;
  const k = e.key.toLowerCase();
  if (k === 'o') { e.preventDefault(); runMenuAction('open'); }
  else if (k === 's') { e.preventDefault(); runMenuAction('save'); }
  else if (k === 'r') { e.preventDefault(); runMenuAction('read'); }
  else if (k === 'w') { e.preventDefault(); runMenuAction('write'); }
});

document.getElementById('comClose')?.addEventListener('click', () => { const el = document.getElementById('comPanel'); if (el) el.classList.remove('show'); });
document.getElementById('comPanel')?.addEventListener('click', (e) => { if (e.target === document.getElementById('comPanel')) document.getElementById('comPanel')!.classList.remove('show'); });
// Test Connection: open the chosen port and do an HD2 handshake so the user sees it actually responds.
document.getElementById('comTest')?.addEventListener('click', async () => {
  const path = $<HTMLSelectElement>('ports').value;
  const st = document.getElementById('comStatus')!;
  if (!path || path.startsWith('—')) { st.innerHTML = '⚠ No serial port selected. Plug in the programming cable, power on the radio, then click <b>Refresh</b>.'; return; }
  const btn = document.getElementById('comTest') as HTMLButtonElement; btn.disabled = true;
  st.textContent = `Opening ${path}…`;
  const c = await window.radio.connect(path);
  if (!c.ok) { st.innerHTML = `❌ Could not open <b>${esc(path)}</b>: ${esc(c.error ?? '')}`; btn.disabled = false; return; }
  st.textContent = 'Port open — handshaking with the radio…';
  try {
    const h = await window.radio.handshake();
    if (h.ok && (h.bytes ?? 0) > 0) st.innerHTML = `✅ <b>Connected</b> on ${esc(path)} — radio responded (${h.bytes} bytes). You can close this and click <b>📻 Read</b>.`;
    else st.innerHTML = `⚠ Port opened but the radio did not answer the handshake${h.error ? ': ' + esc(h.error) : ''}. Check the cable, that the radio is ON, and that it's the HD2 (not in DFU).`;
  } catch (e: any) { st.innerHTML = `⚠ Port opened but handshake failed: ${esc(String(e?.message ?? e))}`; }
  btn.disabled = false;
});
document.getElementById('comDisconnect')?.addEventListener('click', async () => {
  try { await window.radio.disconnect?.(); } catch { /* ignore */ }
  document.getElementById('comStatus')!.textContent = 'Disconnected.';
});
updateCurRadio();
(() => { // show the picker on launch, except on the reload right after a pick
  let skip = false; try { skip = sessionStorage.getItem('massi.skipSelect') === '1'; sessionStorage.removeItem('massi.skipSelect'); } catch { /* ignore */ }
  if (skip) hideRadioSelect(); else showRadioSelect();
})();

// ---- channel state ----
let channels: Channel[] = [];
let selIdx = -1;
// HD2 V3 Channel List = the OEM fixed-slot grid: v3Slot = selected row (1..3000 = slot, -1 = VFOA, -2 = VFOB, 0 = none);
// v3Vfos = the VFOA/VFOB records (block 9); v3Copy = Ctrl+C / Insert Copy source.
let v3Slot = 0; let v3Vfos: Channel[] = []; let v3VfoDirty = false; let v3Copy: Channel | null = null;
let zones: Zone[] = [];
let radioIds: RadioIdEntry[] = [];
let contacts: Contact[] = [];
let rxGroups: RxGroup[] = [];
let quickText: QuickText[] = [];
let fm: FmPreset[] = [];
let oneTouch: OneTouch[] = [];
// HD2 V1 One Key Call — 6 slots at config 0x29D0 (codec in hd2v1_radio.ts). Structure HW-confirmed;
// Call Type byte values + SMS Lead Time offset NOT yet HW-confirmed (gated read-only below).
interface V1OneKey { num: number; mode: number; contactRef: number; callType: number; quickMsg: number }
let v1OneKey: V1OneKey[] = [];
let v1OneKeyDirty = false;
// HD2 V1 Encryption — all 5 OEM tabs, HW-validated byte-exact 2026-12-03 (config partition, see hd2v1_radio.ts
// ENC_LAYOUT): Normal (4-digit BCD), Enhanced (32 decimal digits), ARC4 (14 hex), AES128 (32 hex), AES256 (64 hex).
interface V1EncState { normal: Array<number | null>; enhanced: Array<string | null>; arc4: Array<string | null>; aes128: Array<string | null>; aes256: Array<string | null>; }
let v1Enc: V1EncState = { normal: [], enhanced: [], arc4: [], aes128: [], aes256: [] };
let v1EncDirty = false;
let v1EncTab = 'normal';
// HD2 V1 DTMF (config 0x4400, HW-validated byte-exact 2026-12-03; codec parseV1Dtmf/encodeV1Dtmf round-trips 0-diff).
interface V1DtmfData { intervalChar: number; groupCode: number; firstDigitTime: number; autoResetTime: number; timeLapse: number; txTime: number; selfId: string; bot: string; eot: string; kill: string; stun: string; wake: string; encode: string[]; }
function emptyDtmf(): V1DtmfData { return { intervalChar: 10, groupCode: 0xff, firstDigitTime: 0, autoResetTime: 0, timeLapse: 10, txTime: 0, selfId: '', bot: '', eot: '', kill: '', stun: '', wake: '', encode: Array.from({ length: 16 }, () => '') }; }
let v1Dtmf: V1DtmfData = emptyDtmf();
let v1DtmfDirty = false;
// HD2 V1 FM broadcast "Radio" (config 0x3000: VFO @0x3084 + 16 presets @0x3004, HW-confirmed freq codec).
interface V1FmData { vfo: number | null; presets: Array<number | null>; }
let v1Fm: V1FmData = { vfo: null, presets: Array.from({ length: 32 }, () => null) };
let v1FmDirty = false;
interface V1FreqsetData { vhfLo: number | null; vhfHi: number | null; uhfLo: number | null; uhfHi: number | null; }
let v1Freqset: V1FreqsetData = { vhfLo: null, vhfHi: null, uhfLo: null, uhfHi: null };
let v1Vfos: { a: Channel | null; b: Channel | null } = { a: null, b: null };   // VFO-A/B channel records (0x0080/0x0130)
let v1VfoDirty = false;
let v1FreqsetDirty = false;
let scans: ScanList[] = [];
let dmrBasic: DmrBasic | null = null;
let alarms: AlarmSys[] = [];
let dtmf: DtmfSys[] = [];
// Firmware version last read from the radio (for the flash version guard). '' = unknown (no Read yet).
let radioFirmware = '';
const MASSIOS_BASE = 'V3.1.9';  // the stock version MassiOS firmware patches target
let dtmfSetting: DtmfSetting | null = null;
let vfoScan: VfoScan | null = null;
let fmSetting: FmSetting | null = null;
let fmSettingDirty = false;
let channelsDirty = false, settingsDirty = false, encDirty = false, zonesDirty = false, radioIdsDirty = false, contactsDirty = false, rxGroupsDirty = false, quickTextDirty = false, fmDirty = false, oneTouchDirty = false, scansDirty = false, dmrBasicDirty = false, alarmsDirty = false, dtmfDirty = false, dtmfSettingDirty = false, vfoScanDirty = false;

function blankChannel(): Channel {
  return {
    num: 0, name: '', rxMHz: 146.52, txMHz: 146.52, modeCode: 0, bwCode: 0, pwCode: 0,
    admit: 0, tot: 0, scanList: 127, autoScan: false, freqStep: 2, vox: false, voxLevel: 2, talkaround: 0,
    rxTone: { type: 'off' }, txTone: { type: 'off' }, squelch: 4, scramble: false, companding: false,
    colorCode: 1, slot: 0, rxGroup: 0, txContact: 0, txContactType: 0, txContactValid: false,
    dmrMode: 0, radioId: 1, rxAllColorCode: false, rxAllPrivateCall: false,
    encrypt: false, encryptType: 0, encryptKey: 0, gpsEnable: false, txGps: false, rxGps: false, gpsInterval: 0,
    dtmfCallId: '', gpsContact: -1, stunContact: -1, wakeContact: -1,
    loneWorker: false, powerFixed: false, tailElim: 0, dtmfEnable: false, halfPower: false, emergencySystem: 0, pttIdType: 0, dtmfSystem: 0, mixedMode: false, shiftDir: 0, shiftFreq: 0, raw: '',
  };
}

// ---- Default Channel Information (Tool menu): a per-radio template applied to each newly-added
// channel, exactly like the Anytone CPS. App-local (not radio data) — stored in localStorage. ----
const DEFAULT_CH_KEY = 'massi.anytone.defaultChannel';
let templateMode = false;   // true while the channel modal is editing the template, not a real channel
function loadDefaultChannel(): Channel {
  const base = blankChannel();
  try { const j = localStorage.getItem(DEFAULT_CH_KEY); if (j) return { ...base, ...JSON.parse(j) }; } catch { /* ignore */ }
  return base;
}
function saveDefaultChannel(c: Channel) {
  try { localStorage.setItem(DEFAULT_CH_KEY, JSON.stringify(c)); } catch { /* ignore */ }
}
// A fresh channel pre-filled from the saved template (name/num left for the caller to set).
function newChannelFromTemplate(): Channel {
  const t = loadDefaultChannel();
  const c: any = { ...t, num: 0, name: '', raw: '' }; delete c._k; return c;   // never inherit another channel's radio slot
}

// Fill the DM-32's extra CPS screens. The ones with a parsed block show their entries (read-only
// for now, written back byte-perfect); the rest show a consistent "read + preserved" note.
function renderDM32Extras(extras: Record<string, string[]>) {
  const list = (names: string[], label: string) => names.length
    ? `<div class="card"><table style="border-collapse:collapse">${names.map((n, i) => `<tr><td class="num" style="padding:3px 12px 3px 0">${i + 1}</td><td style="padding:3px 0">${esc(n)}</td></tr>`).join('')}</table></div>
       <p class="muted" style="font-size:12px">Read from your radio and preserved byte-for-byte on Write. Full editing of ${esc(label)} is being added.</p>`
    : `<p class="muted">No ${esc(label)} entries in this codeplug. The block is read and preserved on Write.</p>`;
  // All DM-32 screens are now full editors (APRS, One Key Analog/One Touch/Fun+Number, etc.) — nothing left to stub.
}
// CSV Contacts = the DM-32's digital contact list (same records as Talk Groups, shown as the CSV import grid).
// ---- CSV Contacts = the radio's DMR address book (OEM ▸ Digital ▸ CSV Contacts). Separate from Talk Groups and from
// the main Read/Write: like the OEM page it has its own Read/Write buttons that touch ONLY the CSV DB region.
// Format + OEM behaviour (always ≥1 row "Contacts 1", Private Call only, CSV file columns) captured from OEM V1.45.
let dm32Csv: DM32CsvContact[] = [{ name: 'Contacts 1', id: 1, repeater: '', city: '', province: '', country: '', remark: '' }];
let dm32CsvSel = -1; let dm32CsvShown = 500; let dm32CsvMax = DM32_CSV_MAX_DEFAULT;
function renderDM32Csv() {
  const host = document.getElementById('dmCsv'); if (!host) return;
  host.classList.remove('dm-wip');
  const h2 = document.querySelector('#view-dm-csv h2'); if (h2) h2.textContent = 'CSV Contacts';
  const shown = dm32Csv.slice(0, dm32CsvShown);
  const inp = (i: number, k: string, v: string, max: number, w: number) => `<td><input type="text" data-ci="${i}" data-cf="${k}" maxlength="${max}" value="${esc(v)}" style="width:${w}px"></td>`;
  const rows = shown.map((c, i) => `<tr data-ci="${i}"${i === dm32CsvSel ? ' class="sel"' : ''}><td class="num">${i + 1}</td>${inp(i, 'name', c.name, 16, 130)}
    <td><input type="number" data-ci="${i}" data-cf="id" min="1" max="16777215" value="${c.id}" style="width:95px"></td><td>Private Call</td>
    ${inp(i, 'repeater', c.repeater, 7, 80)}${inp(i, 'city', c.city, 15, 110)}${inp(i, 'province', c.province, 15, 110)}${inp(i, 'country', c.country, 15, 110)}${inp(i, 'remark', c.remark, 15, 110)}</tr>`).join('');
  host.innerHTML = `<div class="toolbar" style="margin:0 0 8px"><button id="csvAdd">Add</button><button id="csvDel"${dm32CsvSel < 0 || dm32Csv.length <= 1 ? ' disabled' : ''}>Delete</button><button id="csvDelAll">Delete All</button>
      <button id="csvRead">Read</button><button id="csvWrite">Write</button><button id="csvImport">Import</button><button id="csvExport">Export</button>
      <span class="muted" id="csvStatus" style="margin-left:8px">${dm32Csv.length} contact(s) · radio holds up to ${dm32CsvMax.toLocaleString()}</span></div>
    <table class="grid"><thead><tr><th class="num">No.</th><th>Name</th><th>TG/DMR ID</th><th>Call Type</th><th>Repeater</th><th>City</th><th>Province</th><th>Country</th><th>Remark</th></tr></thead>
    <tbody>${rows}</tbody></table>
    ${dm32Csv.length > dm32CsvShown ? `<p><button id="csvMore">Show ${Math.min(500, dm32Csv.length - dm32CsvShown)} more (${dm32Csv.length - dm32CsvShown} not shown)</button></p>` : ''}
<input type="file" id="csvFile" accept=".csv" hidden>`;
  host.querySelectorAll<HTMLTableRowElement>('tr[data-ci]').forEach((tr) => tr.addEventListener('click', (ev) => { if ((ev.target as HTMLElement).tagName !== 'INPUT') { dm32CsvSel = parseInt(tr.dataset.ci!, 10); renderDM32Csv(); } }));
  host.querySelectorAll<HTMLInputElement>('input[data-cf]').forEach((el) => el.addEventListener('change', () => {
    const c = dm32Csv[parseInt(el.dataset.ci!, 10)] as any; const k = el.dataset.cf!;
    c[k] = k === 'id' ? Math.max(1, Math.min(16777215, parseInt(el.value, 10) || 1)) : el.value; if (k === 'id') el.value = String(c.id); }));
  const st = (t: string) => { const e = document.getElementById('csvStatus'); if (e) e.textContent = t; };
  document.getElementById('csvMore')?.addEventListener('click', () => { dm32CsvShown += 500; renderDM32Csv(); });
  $('csvAdd').onclick = () => { if (dm32Csv.length >= dm32CsvMax) { alert(`The radio holds at most ${dm32CsvMax} CSV contacts.`); return; }
    const n = dm32Csv.length + 1; dm32Csv.push({ name: `Contacts ${n}`, id: n, repeater: '', city: '', province: '', country: '', remark: '' }); dm32CsvSel = n - 1;
    if (dm32CsvSel >= dm32CsvShown) dm32CsvShown = dm32CsvSel + 1; renderDM32Csv(); };
  $('csvDel').onclick = () => { if (dm32CsvSel < 0 || dm32Csv.length <= 1) return; dm32Csv.splice(dm32CsvSel, 1); dm32CsvSel = Math.min(dm32CsvSel, dm32Csv.length - 1); renderDM32Csv(); };
  $('csvDelAll').onclick = () => { if (!confirm('Delete all CSV contacts?')) return; dm32Csv = [{ name: 'Contacts 1', id: 1, repeater: '', city: '', province: '', country: '', remark: '' }]; dm32CsvSel = -1; renderDM32Csv(); };
  $('csvExport').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([dm32CsvToText(dm32Csv)], { type: 'text/csv' })); a.download = 'CSV Contacts.csv'; a.click(); URL.revokeObjectURL(a.href); };
  $('csvImport').onclick = () => ($<HTMLInputElement>('csvFile')).click();
  $<HTMLInputElement>('csvFile').onchange = async (e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
    try { const l = dm32CsvFromText(await f.text()); if (!l.length) throw new Error('no contacts in file'); if (l.length > dm32CsvMax) throw new Error(`file has ${l.length} contacts; the radio holds ${dm32CsvMax}`);
      dm32Csv = l; dm32CsvSel = -1; dm32CsvShown = 500; renderDM32Csv(); st(`Import successful! (${l.length})`); } catch (err: any) { alert('Import failed: ' + (err?.message ?? err)); } };
  $('csvRead').onclick = async () => { setBusy(true);
    try { const r = await window.radio.dm32CsvRead(); if (!r.ok) throw new Error(r.error);
      if (r.max) dm32CsvMax = r.max;
      dm32Csv = r.contacts?.length ? r.contacts : [{ name: 'Contacts 1', id: 1, repeater: '', city: '', province: '', country: '', remark: '' }];
      dm32CsvSel = -1; dm32CsvShown = 500; renderDM32Csv(); st(`Read successful! (${r.contacts?.length ?? 0} on the radio)`); }
    catch (err: any) { alert('CSV Contacts read failed: ' + (err?.message ?? err)); } finally { setBusy(false); } };
  $('csvWrite').onclick = async () => { if (!confirm(`Write ${dm32Csv.length} CSV contact(s) to the radio? This replaces the radio's whole CSV Contacts list (nothing else is changed).`)) return;
    setBusy(true);
    try { const r = await window.radio.dm32CsvWrite(dm32Csv); if (!r.ok) throw new Error(r.error); st(`Write successful! (${dm32Csv.length} contacts, ${r.pages} page(s))`); }
    catch (err: any) { alert('CSV Contacts write failed: ' + (err?.message ?? err)); } finally { setBusy(false); } };
}

// ---- Roaming Channel: editable grid (block 0x66, mini-channel records) ----
let dm32RoamChannels: any[] = [];
let roamChannelsDirty = false;
function renderDM32RoamChan() {
  const host = document.getElementById('dmRoamChan');
  if (!host) return;
  const rows = dm32RoamChannels.map((c, i) => `<tr>
    <td class="num">${i + 1}</td>
    <td><input type="text" maxlength="16" data-ri="${i}" data-rf="name" value="${esc(c.name)}" style="width:120px"></td>
    <td><input type="number" step="0.00001" data-ri="${i}" data-rf="rxMHz" value="${c.rxMHz || ''}" style="width:100px"></td>
    <td><input type="number" step="0.00001" data-ri="${i}" data-rf="txMHz" value="${c.txMHz || ''}" style="width:100px"></td>
    <td><input type="number" min="0" max="15" data-ri="${i}" data-rf="colorCode" value="${c.colorCode}" style="width:55px"></td>
    <td><select data-ri="${i}" data-rf="slot2"><option value="0"${c.slot2 ? '' : ' selected'}>Slot 1</option><option value="1"${c.slot2 ? ' selected' : ''}>Slot 2</option></select></td>
    <td><button class="mini" data-del="${i}">✕</button></td></tr>`).join('');
  host.innerHTML = `<table class="grid"><thead><tr><th>No.</th><th>Name</th><th>RX Frequency</th><th>TX Frequency</th><th>Color Code</th><th>Time Slot</th><th></th></tr></thead>
    <tbody>${rows || '<tr><td colspan="7" class="placeholder">No roaming channels. Click + Add.</td></tr>'}</tbody></table>
    <button id="roamch-add" class="mini" style="margin-top:8px">+ Add</button>`;
  host.querySelectorAll<HTMLElement>('[data-ri]').forEach((el) => el.addEventListener('change', () => {
    const i = Number(el.getAttribute('data-ri')), f = el.getAttribute('data-rf')!; const inp = el as HTMLInputElement;
    if (f === 'name') dm32RoamChannels[i].name = inp.value;
    else if (f === 'rxMHz' || f === 'txMHz') dm32RoamChannels[i][f] = parseFloat(inp.value) || 0;
    else if (f === 'slot2') dm32RoamChannels[i].slot2 = inp.value === '1';
    else dm32RoamChannels[i][f] = Number(inp.value) || 0;
    roamChannelsDirty = true;
  }));
  host.querySelectorAll<HTMLElement>('[data-del]').forEach((el) => el.addEventListener('click', () => {
    dm32RoamChannels.splice(Number(el.getAttribute('data-del')), 1); dm32RoamChannels.forEach((c, i) => c.index = i); roamChannelsDirty = true; renderDM32RoamChan();
  }));
  const add = document.getElementById('roamch-add');
  if (add) add.addEventListener('click', () => { dm32RoamChannels.push({ index: dm32RoamChannels.length, name: `Roam CH ${dm32RoamChannels.length + 1}`, rxMHz: 400, txMHz: 400, colorCode: 0, slot2: false }); roamChannelsDirty = true; renderDM32RoamChan(); });
}

// ---- Generic schema-driven record screens (Emergency, etc.) ----
let dm32RecScreens: any[] = [];
let dm32Records: Record<string, any[]> = {};
const recDirty: Record<string, boolean> = {};
function recFieldControl(f: any, v: any, ri: number): string {
  const a = `data-ri="${ri}" data-rf="${f.key}"`;
  if (f.kind === 'hexkey') return `<input type="text" ${a} maxlength="${(f.len || 32) * 2}" value="${esc(String(v ?? ''))}" placeholder="hex, or paste the OEM key string" style="width:220px;font-family:monospace">`;
  if (f.kind === 'ascii' || f.kind === 'digits' || f.kind === 'utf16' || f.kind === 'hex16') return `<input type="text" ${a} maxlength="${f.len || 16}" value="${esc(String(v ?? ''))}" style="width:${Math.max(70, (f.len || 8) * 9 + 24)}px">`;
  if (f.kind === 'chlist') return `<input type="text" ${a} value="${esc(String(v ?? ''))}" placeholder="e.g. 1,2,3" style="width:140px">`;
  if (f.kind === 'freq10') return `<input type="number" step="0.1" ${a} value="${v ?? 0}" style="width:80px">`;
  if (f.kind === 'flag' || (f.kind === 'bits' && f.bit != null && !f.options)) return `<span><input type="checkbox" ${a}${v ? ' checked' : ''}></span>`;
  if (f.kind === 'chref') {   // channel reference: 0 = "Selected" (current channel), else a channel number
    const opts = [`<option value="0"${Number(v) === 0 ? ' selected' : ''}>Selected</option>`]
      .concat(channels.map((c: any, i: number) => `<option value="${i + 1}"${Number(v) === i + 1 ? ' selected' : ''}>${i + 1}  ${esc(c.name || '')}</option>`));
    return `<select ${a} style="max-width:200px">${opts.join('')}</select>`;
  }
  if (f.options) return `<select ${a}>${f.options.map((o: any) => `<option value="${o[0]}"${o[0] === Number(v) ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
  if (f.kind === 'freq') return `<input type="number" step="0.00001" ${a} value="${v || ''}" style="width:95px">`;
  return `<input type="number" ${a} min="${f.min ?? 0}" max="${f.max ?? 255}" value="${Number(v) || 0}" style="width:60px">`;
}
function renderDM32RecScreens() {
  for (const sc of dm32RecScreens) {
    const host = document.getElementById(sc.el); if (!host) continue;
    if (!dm32Records[sc.key]) dm32Records[sc.key] = [];   // always an editable array, even on a fresh codeplug
    const recs = dm32Records[sc.key];
    const fixed = !!sc.fixedCount;   // fixed tables (Msg Code) have no add/delete
    const head = `<tr><th>No.</th>${sc.fields.map((f: any) => `<th>${esc(f.label)}</th>`).join('')}${fixed ? '' : '<th></th>'}</tr>`;
    const rows = recs.map((r: any, i: number) => `<tr><td class="num">${i + 1}</td>${sc.fields.map((f: any) => `<td>${recFieldControl(f, r[f.key], i)}</td>`).join('')}${fixed ? '' : `<td><button class="mini" data-recdel="${i}">✕</button></td>`}</tr>`).join('');
    host.innerHTML = `<table class="grid"><thead>${head}</thead><tbody>${rows || `<tr><td colspan="${sc.fields.length + 2}" class="placeholder">No records. Click + Add.</td></tr>`}</tbody></table>${fixed ? '' : '<button class="mini" data-recadd="1" style="margin-top:8px">+ Add</button>'}`;
    host.querySelectorAll<HTMLElement>('[data-ri]').forEach((el) => el.addEventListener('change', () => {
      const i = Number(el.getAttribute('data-ri')), k = el.getAttribute('data-rf')!; const f = sc.fields.find((x: any) => x.key === k); const inp = el as HTMLInputElement;
      let val: any;
      if (inp.type === 'checkbox') val = inp.checked;
      else if (f.kind === 'hexkey') { const raw = inp.value; val = /[^0-9a-fA-F]/.test(raw) ? oemAesToHex(raw).toUpperCase() : raw; if (val !== raw) inp.value = val; }  // paste OEM key string → real hex
      else if (f.kind === 'ascii' || f.kind === 'digits' || f.kind === 'chlist' || f.kind === 'utf16' || f.kind === 'hex16') val = inp.value;
      else val = parseFloat(inp.value) || 0;
      dm32Records[sc.key][i][k] = val; recDirty[sc.key] = true;
    }));
    host.querySelectorAll<HTMLElement>('[data-recdel]').forEach((el) => el.addEventListener('click', () => { dm32Records[sc.key].splice(Number(el.getAttribute('data-recdel')), 1); recDirty[sc.key] = true; renderDM32RecScreens(); }));
    const add = host.querySelector<HTMLElement>('[data-recadd]');
    if (add) add.addEventListener('click', () => { const nr: any = { index: recs.length }; for (const f of sc.fields) nr[f.key] = f.kind === 'ascii' ? `New ${recs.length + 1}` : (f.kind === 'flag' ? false : 0); dm32Records[sc.key].push(nr); recDirty[sc.key] = true; renderDM32RecScreens(); });
  }
}

// Populate every DM-32 screen from a read/open result. Shared by the radio read and the offline
// .data file open, so the whole tree is viewable/editable without a radio connected (like the CPS).
function populateDM32(r: any, verb: string) {
  dm32Base = (r.channels ?? []) as Array<Record<string, unknown>>;
  dm32Zones = (r.zones ?? []) as Array<Record<string, unknown>>;
  dm32ScanLists = (r.scanLists ?? []) as Array<Record<string, unknown>>;
  dm32RadioIds = (r.radioIds ?? []) as Array<Record<string, unknown>>;
  dm32Contacts = (r.contacts ?? []) as Array<Record<string, unknown>>;
  dm32QuickText = (r.quickText ?? []) as Array<Record<string, unknown>>;
  dm32RxGroups = (r.rxGroups ?? []) as Array<Record<string, unknown>>;
  channels = dm32Base.map((c: any) => ({
    num: c.num, name: c.name, rxMHz: c.rxMHz, txMHz: c.txMHz,
    modeCode: (c.mode === 1 || c.mode === 3) ? 1 : 0, mode: '', bwCode: c.wide ? 1 : 0, bandwidth: '', pwCode: c.power, power: '',
    rxTone: c.rxTone, txTone: c.txTone, colorCode: c.colorCode, slot: c.slot2 ? 1 : 0,
    txContact: Math.max(0, dm32ContactIdxOfLink(c.txContact ?? 0)), txContactValid: dm32ContactIdxOfLink(c.txContact ?? 0) >= 0,   // link id = storage slot+1 → index in the list
    encrypt: false, encryptType: 0, scanAdd: c.scanAdd, autoScan: false,
    // full CPS channel fields (edited in the DM-32 channel modal; written back from here)
    dmLoneWorker: c.loneWorker, dmForbidTX: c.rxOnly, dmForbidTalkaround: c.forbidTalkaround, dmAprsReceive: c.aprsReceive,
    dmAprsMode: c.aprsMode, dmAprsReportCh: c.aprsReportChannel, dmEmergInd: c.emergencyIndicator, dmEmergAck: c.emergencyAck, dmEmergSys: c.emergencySystem,
    dmEncryption: c.encryption, dmShortData: c.shortDataConfirm, dmTdmaDirect: c.tdmaDirect, dmPrivateConfirm: c.privateConfirm,
    dmScramble: c.scramble, dmCompander: c.compander, dmVox: c.vox,   // analog 0x1d aliases (mode-aware)
    dmRxGroupId: c.rxGroupId, dmSquelch: c.squelch, dmRxSqMode: c.rxSquelchMode, dmPttIdDisplay: c.pttIdDisplay,
    dmSignaling: c.signalingType, dmPttIdType: c.pttIdType, dmEncId: c.encryptionId, dmDmrId: c.dmrId, dmScanListId: c.scanListId,
    dmMode: c.mode, dmTxAdmit: c.txAdmit, _src: c.num - 1,
  })) as unknown as Channel[];
  // DM-32 channel numbers are sequential 1..N, so zone/scan member channel-numbers map directly (no slot conversion).
  // DM-32 byte 0=Private/1=Group/2=All → canonical callType (CALL_TYPES: 0=Group/1=Private/2=All, matches HD2).
  contacts = dm32Contacts.map((c: any) => ({ num: 0, alias: c.name, callType: c.callType === 1 ? 0 : c.callType === 0 ? 1 : 2, dmrId: c.id, slot: c.index })).map((c, i) => ({ ...c, num: i + 1 })) as unknown as typeof contacts;
  dm32DeletedSlots = new Set();
  zones = dm32Zones.map((z: any, i: number) => ({ num: i + 1, name: z.name, channels: (z.members as number[]) ?? [], _src: i })) as unknown as typeof zones;
  dm32ZoneHeader = { ...(r.zoneHeader ?? { chA: 1, chB: 1, zoneA: 1, zoneB: 1 }) }; zoneHeaderDirty = false;
  // DM-32 scan record fields → shared ScanList slots: scanMode=ctcMode, txMode=scanTxMode, txChannel=designatedTx (infamy spec 0x0C/0x11).
  scans = dm32ScanLists.map((s: any, i: number) => ({ num: i + 1, name: s.name, channels: (s.members as number[]) ?? [], scanMode: s.ctcMode ?? 0, scanCond: 0, txMode: s.scanTxMode ?? 0, hangTime: s.hangTime || 6, txChannel: s.designatedTx ?? 0, priCh1: s.priCh1 ?? 0, priCh2: s.priCh2 ?? 0, priType1: s.priType1 ?? 0, priType2: s.priType2 ?? 0, sweep: s.sweep ?? 0, talkback: !!s.talkback, _src: i })) as unknown as typeof scans;
  radioIds = dm32RadioIds.map((r2: any, i: number) => ({ num: i + 1, alias: r2.name, id: r2.id, _src: i })) as unknown as typeof radioIds;
  quickText = dm32QuickText.map((q: any, i: number) => ({ num: i + 1, text: q.text, _src: i })) as unknown as typeof quickText;
  // DM-32 RX groups store members as contact DMR IDs; map each back to its 0-based index in `contacts` for the UI.
  rxGroups = dm32RxGroups.map((g: any, i: number) => ({ num: i + 1, name: g.name, _src: i,
    members: ((g.members as number[]) ?? []).map((id) => contacts.findIndex((c: any) => c.dmrId === id)).filter((ix) => ix >= 0) })) as unknown as typeof rxGroups;
  selIdx = channels.length ? 0 : -1;
  v1SettingsSchema = (r.settingsSchema ?? []) as V1SettingField[]; v1Settings = { ...(r.settings ?? {}) };
  settingsRadioLabel = 'Baofeng DM-32UV'; settingsRadioHint = 'Edit a value, then ⬆ Write to send it to the radio.';
  channelsDirty = false; contactsDirty = false; zonesDirty = false; scansDirty = false; radioIdsDirty = false; quickTextDirty = false; rxGroupsDirty = false; settingsDirty = false; dm32Mode = true;
  { const ri = r.radioInfo ?? { serial: '', hardware: '', firmware: '' };   // OEM "Radio Information" = the radio's info block ('G' query / file page 4)
    dm32RadioInfoHtml = ['Serial Number', 'Hardware Version', 'Firmware Version'].map((l, k) => `<div class="frow"><label style="display:inline-block;width:150px">${l}</label><input type="text" readonly value="${esc([ri.serial, ri.hardware, ri.firmware][k] ?? '')}" style="width:160px"></div>`).join(''); }
  $('infoBox').innerHTML = `<div class="frow"><b style="display:inline-block;width:150px">Model</b>${esc(r.model ?? 'Baofeng DM-32UV')}</div>
     <div class="frow"><b style="display:inline-block;width:150px">Firmware</b>${esc(r.firmware ?? '')}</div>
     ${r.path ? `<div class="frow"><b style="display:inline-block;width:150px">File</b>${esc(String(r.path).split('/').pop() ?? '')}</div>` : ''}
     <div class="frow"><b style="display:inline-block;width:150px">Channels</b>${channels.length}</div>
     <div class="frow"><b style="display:inline-block;width:150px">Contacts</b>${contacts.length}</div>
     <div class="frow"><b style="display:inline-block;width:150px">Scan lists</b>${scans.length}</div>
     <div class="frow"><b style="display:inline-block;width:150px">Zones</b>${zones.length}</div>
     <div class="frow"><b style="display:inline-block;width:150px">Radio IDs</b>${radioIds.length}</div>`;
  dm32EmergNames = (r.extras?.emergency ?? []).filter((n: string) => /emer/i.test(n));
  dm32EncryptNames = (r.extras?.encrypt ?? []).filter((n: string) => /encrypt/i.test(n));
  dm32VfoDraftA = r.vfoA ? vfoToDraft(r.vfoA) : null;
  dm32VfoDraftB = r.vfoB ? vfoToDraft(r.vfoB) : null;
  vfoDirty = false;
  dm32RoamChannels = ((r.roamChannels ?? []) as any[]).map((c, i) => ({ ...c, _src: i }));
  roamChannelsDirty = false;
  renderGrid(); renderContacts(); renderZones(); renderScans(); renderRadioIds(); renderRxGroups(); renderQuickText(); renderV1Settings(); renderDM32KeyFunc(); renderDM32Extras(r.extras ?? {});
  dm32RecScreens = (r.recScreens ?? []) as any[];
  dm32Records = JSON.parse(JSON.stringify(r.records ?? {}));
  for (const k of ['roamZone', 'emergency', 'encrypt', 'analogContacts']) (dm32Records[k] ?? []).forEach((x: any, i: number) => { x._src = i; });
  { const srt = dm32SortedContactIdx();   // One Key digital Call Object = position in the name-sorted talk-group list → keep the contact itself
    for (const r of dm32Records.okTouch ?? []) if (Number(r.callType) === 2 && r.callObject > 0) r._tg = contacts[srt[r.callObject - 1]];
    for (const r of dm32Records.okFun ?? []) if (Number(r.callWay) === 2 && r.callObject > 0) r._tg = contacts[srt[r.callObject - 1]]; }
  for (const k of Object.keys(recDirty)) delete recDirty[k];
  renderDM32Vfo('A'); renderDM32Vfo('B'); renderDM32RoamChan(); renderDM32RecScreens(); renderDM32Csv();
  renderDM32SettingScreens();
  renderDM32RoamCfg();
  setCount('c-channels', String(channels.length)); setCount('c-contacts', String(contacts.length)); setCount('c-zones', String(zones.length)); setCount('c-sc', String(scans.length)); setCount('c-rid', String(radioIds.length));
  selectView(r.blank ? 'settings' : 'channels');
  setStatus('ok', r.blank ? 'DM-32 ready — open a codeplug or read the radio' : `${verb} ${channels.length} channels`);
  $('progress').textContent = '';
  ($('save') as HTMLButtonElement).disabled = true;
  ($('write') as HTMLButtonElement).disabled = false;
  (['tb-add', 'zn-add', 'sc-add', 'rid-add'] as const).forEach((id) => { const b = document.getElementById(id) as HTMLButtonElement | null; if (b) b.disabled = false; });
}

// Open a saved DM-32 .data codeplug from disk and show every screen — no radio needed (like the CPS).
async function openDM32File() {
  setStatus('idle', 'opening DM-32 codeplug…');
  const r = await window.radio.openDM32();
  if (!r.ok) { if (r.error && r.error !== 'canceled') setStatus('bad', 'open failed: ' + r.error); else setStatus('idle', ''); return; }
  try { if (r.path) localStorage.setItem('massi.dm32File', r.path); } catch { /* ignore */ }
  populateDM32(r, 'Opened');
}
// Build the write/save payload from the current (dirty) DM-32 edits.
function buildDM32Payload() {
  { // assign storage slots to new talk groups FIRST (channel/VFO links below reference slot+1)
    const taken = new Set<number>((contacts as any[]).map((c) => c.slot).filter((x) => typeof x === 'number'));
    let next = 0; for (const c of contacts as any[]) if (typeof c.slot !== 'number') { while (taken.has(next)) next++; c.slot = next; taken.add(next); }   // OEM reuses the lowest free slot
  }
  const payload: { zoneHeader?: any; channels?: any[]; zones?: any[]; scanLists?: any[]; radioIds?: any[]; contacts?: any[]; quickText?: any[]; rxGroups?: any[]; settings?: Record<string, string | number | boolean>; vfoA?: any; vfoB?: any; roamChannels?: any[]; records?: Record<string, any[]> } = {};
  if (vfoDirty) { if (dm32VfoDraftA) payload.vfoA = draftToVfo(dm32VfoDraftA, 1); if (dm32VfoDraftB) payload.vfoB = draftToVfo(dm32VfoDraftB, 2); }
  if (roamChannelsDirty) payload.roamChannels = dm32RoamChannels.map((c: any, i) => ({ ...c, index: i, src: c._src ?? -1 }));
  if (contactsDirty && ((dm32Records.okTouch ?? []).some((r: any) => r._tg) || (dm32Records.okFun ?? []).some((r: any) => r._tg))) recDirty.okTouch = recDirty.okFun = true;   // sorted positions may have moved
  { const srt = dm32SortedContactIdx(); const pos = (r: any) => (r._tg ? srt.findIndex((ix) => contacts[ix] === r._tg) + 1 : r.callObject);
    for (const k of ['okTouch', 'okFun']) for (const r of dm32Records[k] ?? []) if (r._tg) r.callObject = Math.max(0, pos(r)); }
  { const rec: Record<string, any[]> = {}; let any = false; for (const k of Object.keys(recDirty)) if (recDirty[k]) { rec[k] = dm32Records[k].map((r: any, i) => ({ ...r, _tg: undefined, index: i, ...(['roamZone', 'emergency', 'encrypt', 'analogContacts'].includes(k) ? { src: r._src ?? -1 } : {}) })); any = true; } if (any) payload.records = rec; }
  if (settingsDirty) payload.settings = v1Settings as Record<string, string | number | boolean>;
  if (quickTextDirty) payload.quickText = quickText.map((q: any, i: number) => ({ ...(dm32QuickText[q._src] ?? {}), index: i, text: q.text, src: q._src ?? -1 }));
  if (rxGroupsDirty) payload.rxGroups = rxGroups.map((g: any, i: number) => ({ ...(dm32RxGroups[g._src] ?? {}), index: i, src: g._src ?? -1, name: g.name,
    members: (g.members as number[]).map((ix) => (contacts[ix] as any)?.dmrId).filter((id) => id != null && id !== 0) }));   // contact index → DMR ID
  if (channelsDirty) payload.channels = channels.map((c, i) => { const x = c as any; return {
    ...(dm32Base[x._src] ?? {}), num: i + 1, src: x._src ?? -1,
    name: c.name, rxMHz: c.rxMHz, txMHz: c.txMHz, mode: x.dmMode ?? (dm32Base[x._src] as any)?.mode ?? (c.modeCode === 1 ? 1 : 0),
    power: c.pwCode, wide: c.bwCode === 1, rxTone: c.rxTone, txTone: c.txTone,
    colorCode: c.colorCode, slot2: c.slot === 1, scanAdd: !!x.scanAdd,
    txContact: dm32LinkOfContactIdx(x.txContact, !!x.txContactValid),   // index → storage slot+1
    loneWorker: !!x.dmLoneWorker, rxOnly: !!x.dmForbidTX, forbidTalkaround: !!x.dmForbidTalkaround, txAdmit: x.dmTxAdmit ?? 0, aprsReceive: !!x.dmAprsReceive,
    aprsMode: x.dmAprsMode ?? 0, aprsReportChannel: x.dmAprsReportCh ?? 0, emergencyIndicator: !!x.dmEmergInd, emergencyAck: !!x.dmEmergAck, emergencySystem: x.dmEmergSys ?? 0,
    encryption: !!x.dmEncryption, shortDataConfirm: !!x.dmShortData, tdmaDirect: !!x.dmTdmaDirect, privateConfirm: !!x.dmPrivateConfirm,
    scramble: !!x.dmScramble, compander: !!x.dmCompander, vox: !!x.dmVox,
    rxGroupId: x.dmRxGroupId ?? 0, squelch: x.dmSquelch ?? 0, rxSquelchMode: x.dmRxSqMode ?? 0, pttIdDisplay: !!x.dmPttIdDisplay,
    signalingType: x.dmSignaling ?? 0, pttIdType: x.dmPttIdType ?? 0, encryptionId: x.dmEncId ?? 0, dmrId: x.dmDmrId ?? 0, scanListId: x.dmScanListId ?? 0,
  }; });
  if (contactsDirty) {   // each contact keeps its storage slot; new ones take the lowest free slot; deleted ones are blanked (OEM)
    const taken = new Set<number>(contacts.map((c: any) => c.slot).filter((x: any) => typeof x === 'number'));
    payload.contacts = [
      ...contacts.map((c: any) => ({ ...(dm32Contacts.find((d: any) => d.index === c.slot) ?? {}), index: c.slot, name: c.alias, id: c.dmrId, callType: c.callType === 0 ? 1 : c.callType === 1 ? 0 : 2 })),   // canonical → DM-32 call type
      ...[...dm32DeletedSlots].filter((sl) => !taken.has(sl)).map((sl) => ({ index: sl, name: '', id: 0, callType: 0, deleted: true })),
    ];
  }
  if (zonesDirty) payload.zones = zones.map((z: any, i: number) => ({ ...(dm32Zones[z._src] ?? {}), index: i, src: z._src ?? -1, name: z.name, members: z.channels }));
  if (zoneHeaderDirty || zonesDirty) payload.zoneHeader = { ...dm32ZoneHeader };
  if (scansDirty) payload.scanLists = scans.map((s: any, i: number) => ({ ...(dm32ScanLists[s._src] ?? {}), index: i, src: s._src ?? -1, name: s.name, members: s.channels, priCh1: s.priCh1, priCh2: s.priCh2, priType1: s.priType1, priType2: s.priType2, ctcMode: s.scanMode, scanTxMode: s.txMode, designatedTx: s.txChannel || 1, hangTime: s.hangTime || 6, sweep: s.sweep ?? 0, talkback: !!s.talkback }));
  if (radioIdsDirty) payload.radioIds = radioIds.map((r2: any, i: number) => ({ ...(dm32RadioIds[r2._src] ?? {}), index: i, src: r2._src ?? -1, name: r2.alias, id: r2.id }));
  return payload;
}
// File > Save for the DM-32: write every edit back into the opened .data file (offline persistence).
async function saveDM32File() {
  setStatus('idle', 'saving DM-32 codeplug…');
  const r = await window.radio.saveDM32(buildDM32Payload());
  if (!r.ok) { if (r.error && r.error !== 'canceled') setStatus('bad', 'save failed: ' + r.error); else setStatus('idle', ''); return; }
  channelsDirty = contactsDirty = zonesDirty = scansDirty = radioIdsDirty = quickTextDirty = rxGroupsDirty = settingsDirty = vfoDirty = roamChannelsDirty = zoneHeaderDirty = false; for (const k of Object.keys(recDirty)) delete recDirty[k];
  try { if (r.path) localStorage.setItem('massi.dm32File', r.path); } catch { /* ignore */ }
  setStatus('ok', `saved ${r.changed ?? 0} page(s) → ${(r.path ?? '').split('/').pop()} ✓`);
}

// ---- read ----
// Populate the whole editor from an Anytone/GD-AT10G payload — used by BOTH a radio Read
// (source 'read') and an OEM .rdt file Open (source 'file'). Same shape in, same UI out.
function applyAnytonePayload(r: any, rn: string, source: 'read' | 'file'): void {
    anytoneBase = (r.channels ?? []) as Array<Record<string, unknown>>;
    anyContacts = (r.contacts ?? []) as Array<Record<string, unknown>>;
    anyZones = (r.zones ?? []) as Array<Record<string, unknown>>;
    anyRadioIds = (r.radioIds ?? []) as Array<Record<string, unknown>>;
    anyGroupLists = (r.groupLists ?? []) as Array<Record<string, unknown>>;
    anyScanLists = (r.scanLists ?? []) as Array<Record<string, unknown>>;
    anyDtmf = (r.dtmf ?? []) as Array<Record<string, unknown>>;
    anyTwoTone = (r.twoTone ?? []) as Array<Record<string, unknown>>; anyTwoToneDec = ((r.twoToneDec ?? []) as any[]).map((t) => ({ ...t })); anyTwoToneDecDirty = false; renderAny2toneSet();
    anyFiveTone = (r.fiveTone ?? []) as Array<Record<string, unknown>>; anyFiveToneFns = ((r.fiveToneFns ?? []) as any[]).map((f) => ({ ...f })); anyFiveToneFnDirty = false; renderAny5toneSet();
    anyDtmfDirty = anyTwoToneDirty = anyFiveToneDirty = anyAprsDirty = anyTalkAliasDirty = anyRoamChDirty = anyRoamZoneDirty = false;
    renderAnytoneAnalog();
    anyRoamCh = (r.roamCh ?? []) as any[]; anyRoamZone = (r.roamZone ?? []) as any[]; anyRoamChDirty = false; renderAnytoneRoaming();
    anyEncKeys = ((r.encKeys ?? []) as any[]).map((k) => ({ type: k.type, id: k.id, key: k.key })); anyBasicCodes = ((r.basicEncCodes ?? []) as string[]).slice(); encDirty = anyBasicEncDirty = false; renderAnytoneEnc();
    anyFmChannels = ((r.fmChannels ?? []) as any[]).map((c: any) => c.freqMHz); anyFmScan = ((r.fmChannels ?? []) as any[]).map((c: any) => c.scan !== false); anyFmVfo = (r.fmVfoMHz as number) ?? 0; anyFmDirty = false; renderAnytoneFm();
    anyDtmfSet = r.dtmfSettings ? { ...(r.dtmfSettings as any) } : {}; anyDtmfSetDirty = false; renderAnytoneDtmfSet();
    any2toneSet = r.twoToneSettings ? { ...(r.twoToneSettings as any) } : {}; any2toneSetDirty = false; renderAny2toneSet();
    any5toneSet = r.fiveToneSettings ? { ...(r.fiveToneSettings as any) } : {}; any5toneSetDirty = false; renderAny5toneSet();
    anyOffsetFreqs = ((r.offsetFreqs ?? []) as number[]).slice(); anyOffsetDirty = false; renderAnyOffset();
    anyHotKeys = ((r.hotKeys ?? []) as any[]).map((k) => ({ ...k })); anyHotKeyDirty = false; renderAnyHotKey();
    anySms = Array(100).fill(''); ((r.sms ?? []) as any[]).forEach((m: any, j: number) => { anySms[m.index ?? j] = m.text ?? ''; }); anySmsDirty = false; renderAnySms();
    anyStatus = ((r.statusMsgs ?? []) as string[]).slice(); anyStatusDirty = false;
    anyQuickCalls = ((r.quickCalls ?? []) as any[]).map((q) => ({ ...q })); anyQuickCallDirty = false; renderAnyHotKey();
    anyAlarm = r.alarm ? { ...(r.alarm as any) } : {}; anyAlarmDirty = false; renderAnyAlarm();
    if (r.masterId) anyMasterId = { ...(r.masterId as any) }; if (r.gpsRoam) anyGpsRoam = (r.gpsRoam as any[]).map((g) => ({ ...g })); if (r.localInfo) anyLocalInfo = { ...(r.localInfo as any) }; anyMasterIdDirty = anyGpsRoamDirty = false;
    anyAprs = r.aprs ? JSON.parse(JSON.stringify(r.aprs)) : aprsDefaults(); anyAprsDirty = false; renderAnytoneAprs();
    anyTalkAlias = (r as any).talkAlias ?? talkAliasDefaults(); anyTalkAliasDirty = false; renderAnytoneTalkAlias();
    channels = anytoneBase.map(anyChToEditor);
    anyVfoBase = ((r as any).vfoChannels ?? []) as any[]; anyVfos = anyVfoBase.map(anyChToEditor); anyVfoDirty = false;
    // Anytone stores raw record-slot indices; the editors use 1-based list positions. Convert both ways.
    const chSlotToNum = new Map<number, number>(); anytoneBase.forEach((c: any, p) => chSlotToNum.set(c.index, p + 1));
    const ctSlotToPos = new Map<number, number>(); anyContacts.forEach((c: any, p) => ctSlotToPos.set(c.index, p));
    const slotsToNums = (slots: number[]) => slots.map((s) => chSlotToNum.get(s)).filter((n): n is number => n !== undefined);
    // display mappings (edits flow back onto the any* arrays by position on Write)
    // Anytone byte 0=Private/1=Group/2=All → canonical callType (0=Group/1=Private/2=All).
    contacts = anyContacts.map((c: any, i: number) => ({ _k: c.index, num: i + 1, alias: c.name, callType: c.type === 1 ? 0 : c.type === 2 ? 2 : 1, dmrId: c.id, alert: c.alert ?? 0 })) as unknown as typeof contacts;
    zoneMaxCh = 250; { const st = document.getElementById('zoneStatus'); if (st) st.textContent = 'up to 250 channels per zone'; }   // D878 OEM zone capacity (was left at the HD2's 16)
    zones = anyZones.map((z: any, i: number) => { const m = (z.members as number[]) ?? []; return { _k: z.index, _aKey: m[z.aPos ?? 0], _bKey: m[z.bPos ?? 0], num: i + 1, name: z.name, channels: slotsToNums(m), hidden: !!z.hidden }; }) as unknown as typeof zones;
    radioIds = anyRadioIds.map((r2: any, i: number) => ({ _k: r2.index, num: i + 1, alias: r2.name, id: r2.id })) as unknown as typeof radioIds;
    rxGroups = anyGroupLists.map((g: any, i: number) => ({ _k: g.index, num: i + 1, name: g.name, members: ((g.members as number[]) ?? []).map((cs) => ctSlotToPos.get(cs)).filter((n): n is number => n !== undefined) })) as unknown as typeof rxGroups;
    scans = anyScanLists.map((s: any, i: number) => ({ _k: s.index, num: i + 1, name: s.name, channels: slotsToNums((s.members as number[]) ?? []), scanMode: 0, scanCond: 0, txMode: 0, hangTime: 0, txChannel: 0,
      priCh1: s.priCh1 ?? 0xffff, priCh2: s.priCh2 ?? 0xffff, priSelect: s.priSelect ?? 0, lookBackA: s.lookBackA, lookBackB: s.lookBackB, dropout: s.dropout, dwell: s.dwell, revert: s.revert ?? 0, talkback: false })) as unknown as typeof scans;
    selIdx = channels.length ? 0 : -1;
    v1SettingsSchema = (r.settingsSchema ?? []) as V1SettingField[]; v1Settings = { ...(r.settings ?? {}) }; renderAnytoneDtmfSet(); renderAnyAlarm();   // DTMF Transmitting Time/M1–M16 + Man Down live in General settings
    renderV1Settings(); renderDM32ScreenFields('anyKeyFuncHost', 'anyKeyFunc', 'Key Function');
    settingsRadioLabel = rn; settingsRadioHint = 'Edit a value, then click ⬆ Write. (Settings field map is from qdmr — verify on your radio after the first write.)';
    const fileOpen = source === 'file';
    channelsDirty = false; contactsDirty = false; zonesDirty = false; radioIdsDirty = false; rxGroupsDirty = false; scansDirty = false; settingsDirty = false; anytoneMode = true;
    if (r.fwTested === false && r.fwNote) setStatus('idle', 'read OK — ⚠ untested firmware (see Radio Information)');
    const fwBanner = r.fwTested === false && r.fwNote
      ? `<div style="margin-bottom:10px;padding:10px 12px;border-radius:8px;background:rgba(217,119,6,.12);border:1px solid rgba(217,119,6,.4);color:#b45309;font-size:12px">⚠️ <b>Untested firmware.</b> ${esc(r.fwNote)}</div>` : '';
    const fileBanner = fileOpen
      ? `<div style="margin-bottom:10px;padding:10px 12px;border-radius:8px;background:rgba(37,99,235,.12);border:1px solid rgba(37,99,235,.4);color:#1d4ed8;font-size:12px">📂 <b>Opened from an OEM .rdt file</b> (view / edit). Imported: channel names, RX/TX, repeater offsets, CTCSS/DCS tones, FM/DMR mode, color code, encryption-key index and zones. <b>Writing an imported file to the radio is not enabled</b> — the .rdt carries no radio-slot baseline, so push changes to the radio by editing after a radio <b>Read</b> instead.</div>` : '';
    const srcNote = fileOpen ? '(from .rdt file)' : '(reported by radio)';
    // OEM "Device Information" dialog: Model · Band · Version (fw "V101" shows as "V1.01").
    const isGdModel = String(r.model ?? '').includes('878S');
    const ver = String(r.firmware || '').replace(/^V(\d)(\d\d)$/, 'V$1.$2') || '—';
    { const h = document.querySelector('#view-info h2'); if (h) h.textContent = 'Device Information'; }
    $('infoBox').innerHTML = `${fwBanner}${fileBanner}<div class="form4" style="grid-template-columns:max-content auto;max-width:420px">
       <label>Model</label><input readonly value="${esc(isGdModel ? 'AT10_G-UHF' : 'D878UVII')}" style="width:220px">
       <label>Band</label><textarea readonly rows="3" style="width:220px">${isGdModel ? 'UHF(400 - 480 MHz)' : 'UHF(400 - 480 MHz)\nVHF(136 - 174 MHz)'}</textarea>
       <label>Version</label><input readonly value="${esc(ver)}" style="width:220px"></div>
       <p class="muted" style="font-size:12px">${srcNote}</p>`;
    renderGrid(); renderContacts(); renderZones(); renderRadioIds(); renderRxGroups(); renderScans(); renderV1Settings();
    setCount('c-channels', String(channels.length)); setCount('c-contacts', String(contacts.length)); setCount('c-zones', String(zones.length)); setCount('c-rid', String(radioIds.length));
    selectView('channels');
    setStatus('ok', fileOpen
      ? `Opened ${esc(r.model ?? rn)} codeplug: ${channels.length} ch · ${zones.length} zones — edit, then Read the radio + ⬆ Write to send it`
      : `Read the full ${rn} codeplug: ${channels.length} ch · ${contacts.length} contacts · ${anyGroupLists.length} TG lists · ${anyScanLists.length} scan · ${zones.length} zones · ${radioIds.length} IDs — edit, then ⬆ Write`);
    $('progress').textContent = '';
    ($('save') as HTMLButtonElement).disabled = true;
    ($('write') as HTMLButtonElement).disabled = fileOpen;   // a bare file import has no radio baseline to write back onto
    (['tb-add', 'rid-add', 'zn-add'] as const).forEach((id) => { const b = document.getElementById(id) as HTMLButtonElement | null; if (b) b.disabled = false; });
}

// Open an OEM .rdt codeplug file into the Anytone/GD-AT10G editor.
async function openAnytoneFile(): Promise<void> {
  const rn = RADIO_NAMES[currentRadioModel()] ?? 'Anytone';
  setStatus('idle', `opening ${rn} .rdt…`);
  const r = await window.radio.openAnytoneRdt();
  if (!r.ok) { if (r.error !== 'canceled') setStatus('bad', `open failed: ${r.error ?? ''}`); return; }
  applyAnytonePayload(r, rn, 'file');
}

// Populate every MOTOTRBO editor screen from a read/import payload (same shape from radio read and
// `.ctb` file open). `source:'file'` keeps Write/Save disabled — a file import carries no live ISH base
// to merge a radio write against (matching the Anytone `.rdt` posture).
function applyTrboPayload(r: any, source: 'read' | 'file', srcLabel: string): void {
  trboFileMode = source === 'file';   // set before any render so add/delete gating (Cap+/Roam) is correct
  trboChannels = (r.channels ?? []) as Array<Record<string, any>>;
  trboContacts = (r.contacts ?? []) as any[];
  trboMdcSystems = ((r as any).mdcSystems ?? []) as Array<{ itemId: number; name: string }>;
  trboQciiSystems = ((r as any).qciiSystems ?? []) as Array<{ itemId: number; name: string }>;
  trboTelemetry = ((r as any).telemetry ?? []) as typeof trboTelemetry;
  trboTelemetryDirty = false;
  renderTrboTelemetry(trboTelemetry);
  trboPrivacyKeys = ((r as any).privacyKeys ?? []) as Array<{ itemId: number; keyId: number; key: string; name: string; redacted?: boolean }>;
  trboRasKeys = ((r as any).rasKeys ?? []) as Array<{ itemId: number; keyId: number; key: string; name: string; redacted?: boolean }>;
  trboPrivacyEdit = trboPrivacyKeys.map((k) => ({ ...k }));  // working copy for the Security screen
  void refreshTrboSavedKeys().then(() => renderTrboSecurity());  // show saved values for keys the radio hides
  setTimeout(() => renderTrboTree(), 0);   // rebuild the 1:1 Motorola tree from this codeplug
  trboBasicPrivacyIndex = 0; trboBasicPrivacyAvailable = !!(r as any).basicPrivacyAvailable && source === 'read';
  trboPrivacyDirty = false; trboPrivacySel = -1;
  trboContactSel = -1; trboContactsDirty = false; trboNewContactSeq = -1;
  trboZones = (r.zones ?? []) as any[];
  trboZoneMembers = {}; trboZonesDirty = false; trboZoneSelIdx = -1; trboNewZoneSeq = -1;
  for (const z of trboZones) if (!z.isPool) trboZoneMembers[z.itemId] = (z.channelNumbers ?? []).map((n: number) => trboChannels[n - 1]?.itemId).filter((v: any) => v != null) as number[];
  trboScanLists = (r.scanLists ?? []) as any[];
  trboRxGroups = (r.rxGroups ?? []) as any[];
  trboCapRxGroups = (r.capRxGroups ?? []) as any[];
  trboRxMembers = {}; trboCapRxMembers = {}; trboScMembers = {}; trboScPri = {}; trboListsDirty = false;
  trboRxSel = -1; trboCapRxSel = -1; trboNewCapRxSeq = -1; trboScSel = -1; trboNewRxSeq = -1; trboNewScSeq = -1;
  // Member/priority refs: a ref of the list's own target type → plain item id; anything else (e.g. "Selected"
  // 0x0000FFFF) → TRBO_RAW_REF + raw ref, carried verbatim to the write (rebuildListMembers / applyScanHeaderRefs).
  // Stripping the type (old `ref & 0xffff`) turned Selected into "channel #65535". Audit 2026-12-19.
  // .ctb imports hand over BARE ids (0, 1, …) while a live read gives full refs — a bare id stays an id; only the OEM
  // "Selected" (0x0000FFFF) and refs of another type are carried raw. (Audit 2026-12-19: bare id 0 showed "#4294967296".)
  const asMember = (ref: number, type: number) => {
    const r = ref >>> 0;
    if (r === 0x0000ffff) return TRBO_RAW_REF + r;
    if (r <= 0xffff) return r;
    return (r >>> 16) === type ? (r & 0xffff) : TRBO_RAW_REF + r;
  };
  for (const g of trboRxGroups) trboRxMembers[g.itemId] = (g.memberRefs ?? []).map((ref: number) => asMember(ref, 0x0fbe));
  for (const g of trboCapRxGroups) trboCapRxMembers[g.itemId] = (g.memberRefs ?? []).map((ref: number) => asMember(ref, 0x0fa2));
  for (const s of trboScanLists) {
    trboScMembers[s.itemId] = (s.memberRefs ?? []).map((ref: number) => asMember(ref, 0x0ffb));
    const idOrNone = (ref: number | undefined) => ref ? asMember(ref, 0x0ffb) : -1;
    trboScPri[s.itemId] = { p1: idOrNone(s.priority1), p2: idOrNone(s.priority2), dtx: idOrNone(s.designatedTx) };
  }
  trboSettings = trboApplicable(r.settings);
  trboOneTouch = (r.oneTouch ?? []) as any[];
  trboProgramKeys = (r.programKeys ?? []) as any[];
  trboOneTouchEdit = trboOneTouch.map((s) => ({ ...s }));
  trboProgramKeyEdit = trboProgramKeys.map((k) => ({ ...k }));
  trboBtnListsDirty = false;
  trboQuickText = (r.quickText ?? []) as string[];
  renderTrboTelemetry(trboTelemetry);   // re-render: its Text Message column needs the messages (rendered earlier, before they loaded)
  trboNetwork = (r.network ?? []) as any[];
  trboMenu = trboApplicable(r.menu);
  trboAccessories = (r.accessories ?? []) as any[];
  trboControls = (r.controlButtons ?? []) as any[];
  trboScan = (r.scan ?? []) as any[];
  trboDigSig = (r.digSig ?? []) as any[];
  trboDigEmer = (r.digEmer ?? []) as any[];
  trboPhoneSystemList = ((r as any).phoneSystemList ?? []) as Array<{ itemId: number; name: string }>;
  trboDigEmerSystemList = ((r as any).digEmerSystemList ?? []) as TrboSystem[]; trboDigEmerSel = 0; for (const k of Object.keys(trboDigEmerEditsBy)) delete trboDigEmerEditsBy[+k];
  trboSysOps = { adds: [], dels: [] }; trboZoneOrderDirty = false;
  trboCapPlus = ((r as any).capPlusSystem ?? []) as any[];
  // Multi-system lists. Prefer the per-system lists; fall back to a single-entry list from the legacy
  // qciiSystem/mdcSystem + the systems-alias list (keeps older payloads working).
  trboQciiSystemList = (((r as any).qciiSystemList ?? null) as TrboSystem[] | null)
    ?? (((r as any).qciiSystem ?? []).length ? [{ itemId: trboQciiSystems[0]?.itemId ?? 0, name: trboQciiSystems[0]?.name ?? '', settings: (r as any).qciiSystem }] : []);
  trboMdcSystemList = (((r as any).mdcSystemList ?? null) as TrboSystem[] | null)
    ?? (((r as any).mdcSystem ?? []).length ? [{ itemId: trboMdcSystems[0]?.itemId ?? 0, name: trboMdcSystems[0]?.name ?? '', settings: (r as any).mdcSystem }] : []);
  trboQciiSel = 0; trboMdcSysSel = 0;
  trboQcii = trboQciiSystemList[0]?.settings ?? [];
  trboMdcSys = trboMdcSystemList[0]?.settings ?? [];
  trboPhone = (r.phone ?? []) as any[];
  trboCapVoice = ((r as any).capVoice ?? []) as any[];
  trboCapData = ((r as any).capData ?? []) as any[];
  trboCapSites = ((r as any).capSites ?? []) as any[];
  trboRoam = ((r as any).roam ?? []) as any[];
  // Seed the editable member/RSSI stores from the parsed refs (channel refs → channel itemIds, like scan lists).
  trboCvMembers = {}; trboCdMembers = {}; trboRmMembers = {}; trboRmRssi = {}; trboNewCapSeq = -1;
  // Channel refs → item id; any other ref (e.g. roam "Selected" 0x0000FFFF) kept verbatim as TRBO_RAW_REF + ref.
  const chMember = (ref: number) => { const r = ref >>> 0; if (r === 0x0000ffff) return TRBO_RAW_REF + r; if (r <= 0xffff) return r; return (r >>> 16) === 0x0ffb ? (r & 0xffff) : TRBO_RAW_REF + r; };
  for (const l of trboCapVoice) trboCvMembers[l.itemId] = (l.memberRefs ?? []).map(chMember);
  for (const l of trboCapData) trboCdMembers[l.itemId] = (l.memberRefs ?? []).map(chMember);
  for (const l of trboRoam) { trboRmMembers[l.itemId] = (l.memberRefs ?? []).map(chMember); trboRmRssi[l.itemId] = l.rssi != null ? l.rssi : (l.rssiRaw != null ? l.rssiRaw - 120 : -108); }   // OEM Minus120Converter
  for (const l of trboCapSites) trboRmRssi[l.itemId] = l.rssi != null ? l.rssi : -108;
  for (const d of [trboSettingsEdits, trboNetworkEdits, trboMenuEdits, trboAccessoryEdits, trboControlEdits, trboScanEdits, trboDigSigEdits, trboDigEmerEdits, trboCapPlusEdits, trboQciiEdits, trboMdcSysEdits, trboPhoneEdits])
    for (const k of Object.keys(d)) delete d[k];
  for (const by of [trboQciiEditsBy, trboMdcSysEditsBy]) for (const k of Object.keys(by)) delete by[+k];
  renderTrboRows(trboChannels);
  renderTrboZones(trboZones);
  renderTrboContacts(trboContacts);
  renderTrboScans(trboScanLists);
  renderTrboRxGroups(trboRxGroups);
  renderTrboSettings(trboSettings);
  renderTrboOneTouch(trboOneTouch);
  renderTrboProgramKeys(trboProgramKeys);
  trboQuickTextEdit = [...trboQuickText]; trboQuickTextDirty = false;
  renderTrboQuickText();
  renderTrboNetwork(trboNetwork);
  renderTrboMenu(trboMenu);
  renderTrboAccessories(trboAccessories);
  renderTrboControls(trboControls);
  renderTrboScan(trboScan);
  renderTrboDigSig(trboDigSig);
  renderTrboDigEmer(trboDigEmer);
  renderTrboCapPlus(trboCapPlus);
  renderTrboQcii();
  renderTrboMdcSys();
  renderTrboPhone(trboPhone);
  renderTrboCapVoice(); renderTrboCapData(); renderTrboCapSites(); renderTrboRoam();
  renderTrboSecurity();
  trboFeatures = (r.deviceInfo?.features as Record<string, boolean>) ?? null;
  renderTrboInfo({ model: r.model, channelCount: r.channelCount, password: r.password ?? null, radioName: r.radioName, radioId: r.radioId, language: r.language, deviceInfo: r.deviceInfo });
  applyTrboNavGating();
  trboSelIdx = -1;
  // On file import, list-member editing can't thread a chain without the live ISH base, so adding whole
  // lists/zones/contacts (which need a radio write to persist) stays off; channel/contact field edits
  // display but Write is gated. On a radio read, all add buttons are enabled.
  const addOn = source === 'read';
  (['tb-add', 'tb-dup', 'tb-del', 'zn-add', 'ct-add', 'rg-add', 'sc-add'] as const).forEach((id) => { const b = document.getElementById(id) as HTMLButtonElement | null; if (b) b.disabled = !addOn; });
  { const kp = document.getElementById('ct-kind') as HTMLSelectElement | null; if (kp) kp.hidden = !(addOn && trboContacts.some((x) => x.kind === 'analog' || x.kind === 'capplus')); }
  setCount('c-channels', String(trboChannels.length));
  setCount('c-zones', String(trboZones.length));
  setCount('c-contacts', String(trboContacts.length));
  selectView('channels');
  ($('save') as HTMLButtonElement).disabled = true;
  ($('write') as HTMLButtonElement).disabled = true;
  if (source === 'read') {
    setStatus('ok', `Read ${trboChannels.length} channels · ${trboZones.length} zones · ${trboContacts.length} contacts from ${srcLabel}${r.password ? ` · codeplug password: ${r.password}` : ''}`);
  } else {
    const gaps: string[] = r.importGaps ?? [];
    // Cap the note so a long gap list can never flood/cover the UI (full list stays in the console).
    if (gaps.length) console.warn('[mototrbo import] unmapped tokens:', gaps.join(' · '));
    const gapNote = gaps.length ? ` · note: ${gaps.slice(0, 3).join('; ')}${gaps.length > 3 ? ` (+${gaps.length - 3} more)` : ''}` : '';
    setStatus('ok', `Opened ${srcLabel} · ${trboChannels.length} channels · ${trboContacts.length} contacts · read-only import (writing a file back to a radio isn't supported)${gapNote}`);
  }
}

// Open a Motorola `.ctb` codeplug FILE into the editor (read-only import).
async function openMototrboFile(ctbPath?: string): Promise<void> {
  const r = await window.radio.openMototrboCtb(ctbPath);
  if (!r.ok) { if (r.error !== 'canceled') setStatus('bad', `Open failed: ${r.error ?? ''}`); return; }
  const label = r.path ? r.path.replace(/^.*[/\\]/, '') : 'codeplug.ctb';
  applyTrboPayload(r, 'file', label);
}


// The HD2 V1 edit payload — shared by radio Write and .tw Save (forFile adds FreqSet, which has no radio write yet).
function buildV1Payload(forFile: boolean) {
  const payload: { channels?: any[]; radioIds?: any[]; contacts?: any[]; settings?: Record<string, number | string | boolean>; zones?: any[]; rxGroupLists?: any[]; quickText?: any[]; oneKeyCall?: any[]; enc?: Record<string, Array<number | string | null>>; dtmf?: V1DtmfData; fm?: V1FmData; vfos?: { a?: Channel | null; b?: Channel | null }; freqset?: typeof v1Fs } = {};
  // Send every channel field (the main process picks the ones it writes) + src for Insert/Delete/reorder. The old
  // hand-picked list silently dropped TX Power, ID Setting, GPS TX Contacts, Opt.Signal and the RX-group members.
  if (channelsDirty) payload.channels = channels.map((c) => ({ ...(c as any) }));
  if (radioIdsDirty) payload.radioIds = radioIds.map((r) => ({ num: r.num, alias: r.alias, id: r.id }));
  if (contactsDirty) payload.contacts = contacts.map((c) => ({ num: c.num, alias: c.alias, callType: c.callType, dmrId: c.dmrId, city: c.city, state: c.state, country: c.country }));
  if (settingsDirty) payload.settings = v1Settings;
  if (zonesDirty) payload.zones = zones.map((z) => ({ name: z.name, channels: z.channels }));
  if (rxGroupsDirty) payload.rxGroupLists = rxGroups
    .map((g) => {
      let raw: { id?: number; abook?: number[] } = {};
      try { raw = JSON.parse(g.raw || '{}'); } catch { /* keep empty */ }
      // Encode members with the HW-confirmed per-channel RX-group scheme: priority member =
      // 100000 + 0-based contact index. Preserved address-book refs (<100000) are re-appended untouched.
      const refs = [...g.members.map((idx) => 100000 + idx), ...(raw.abook ?? [])];
      return { num: 0, name: g.name, id: raw.id ?? 0xffffffff, members: refs };
    })
    // OEM-oracle 2026-12-19: the OEM adds a list by writing only its name into the next directory slot (id stays
    // 0xFFFFFFFF) and deletes by compacting the directory — so lists go back in order, slot = position.
    .map((g: any, i: number) => ({ ...g, num: i + 1 }));
  if (quickTextDirty) payload.quickText = quickText.map((q) => ({ num: q.num, text: q.text }));
  if (v1OneKeyDirty) payload.oneKeyCall = v1OneKey.map((o) => ({ num: o.num, mode: o.mode, contactRef: o.contactRef, callType: o.callType, quickMsg: o.quickMsg }));
  if (v1EncDirty) payload.enc = { normal: v1Enc.normal, enhanced: v1Enc.enhanced, arc4: v1Enc.arc4, aes128: v1Enc.aes128, aes256: v1Enc.aes256 };
  if (v1DtmfDirty) payload.dtmf = v1Dtmf;
  if (v1FmDirty) payload.fm = v1Fm;
  if (v1VfoDirty) payload.vfos = v1Vfos;
  if (v1FsDirty) payload.freqset = v1Fs;   // radio write: bank 0x0E frame (OEM capture 2026-12-20); file: image 0xB7050
  if (!forFile) (payload as any).updateTime = (document.getElementById('v1UpdTime') as HTMLSelectElement | null)?.value !== '0';
  return payload;
}
function clearV1Dirty() { channelsDirty = false; radioIdsDirty = false; contactsDirty = false; settingsDirty = false; zonesDirty = false; rxGroupsDirty = false; quickTextDirty = false; v1OneKeyDirty = false; v1EncDirty = false; v1DtmfDirty = false; v1FmDirty = false; v1FreqsetDirty = false; v1VfoDirty = false; v1FsDirty = false; }
async function saveV1Image(saveAs: boolean) {
  const r = await window.radio.saveV1Image(buildV1Payload(true) as Record<string, unknown>, saveAs);
  if (!r.ok) { setStatus(r.error === 'canceled' ? 'idle' : 'bad', r.error === 'canceled' ? 'ready' : 'save failed: ' + (r.error ?? '')); return; }
  clearV1Dirty();
  setStatus('ok', `saved ✓ ${String(r.path ?? '').split('/').pop()}`);
}
// Populate every HD2 V1 screen from a V1 read payload — shared by the live radio Read and the OEM .tw Open.
function applyV1Payload(r: any, fromRadio: boolean) {
  channels = (r.channels ?? []) as Channel[];
  channels.forEach((c, i) => { (c as any).src = i; });   // original position — lets Insert/Delete/reorder re-lay slots on Write/Save
  radioIds = r.radioIds ?? [];
  contacts = r.contacts ?? [];
  zones = r.zones ?? [];
  quickText = r.quickText ?? [];
  v1Settings = r.v1Settings ?? {}; v1SettingsSchema = r.v1SettingsSchema ?? [];
  selIdx = channels.length ? 0 : -1;
  v1OneKey = (r.oneKeyCall ?? []).map((o: any) => ({ num: o.num, mode: o.mode, contactRef: o.contactRef, callType: o.callType, quickMsg: o.quickMsg }));
  v1Enc = r.encryption ? { normal: r.encryption.normal.slice(), enhanced: r.encryption.enhanced.slice(), arc4: r.encryption.arc4.slice(), aes128: r.encryption.aes128.slice(), aes256: r.encryption.aes256.slice() } : { normal: [], enhanced: [], arc4: [], aes128: [], aes256: [] };
  v1Dtmf = r.dtmf ? { ...r.dtmf, encode: r.dtmf.encode.slice() } : emptyDtmf();
  v1Fm = r.fm ? { vfo: r.fm.vfo, presets: r.fm.presets.slice() } : { vfo: null, presets: Array.from({ length: 32 }, () => null) };
  v1Vfos = { a: (r.vfos?.a ?? null) as Channel | null, b: (r.vfos?.b ?? null) as Channel | null }; v1VfoDirty = false;
  if (r.freqset) v1Fs = r.freqset; v1FsDirty = false;
  // Global RX Group Lists (V1 0x21D8). Names + list structure are HW-verified; members are kept as raw refs
  // in `raw` (id + 4B member refs) and passed back untouched on Write, until the member-ref value encoding
  // is HW-confirmed with a list that has members. So renaming/add/delete is safe; member edits are deferred.
  // Decode the raw member refs into contact-pool indices using the HW-confirmed per-channel RX-group
  // encoding: priority member = 100000 + 0-based contact index; address-book member = ref < 100000
  // (preserved untouched since his address book is empty / out of this pool).
  rxGroups = (r.rxGroupLists ?? []).map((g: any) => {
    const members: number[] = [];
    const abook: number[] = [];
    for (const ref of g.members ?? []) {
      if (ref >= 100000) members.push(ref - 100000);   // priority contact index
      else abook.push(ref);                             // address-book member — preserve raw
    }
    return { num: g.num, name: g.name, members, raw: JSON.stringify({ id: g.id, abook }) };
  });
  rgSel = -1;
  channelsDirty = false; radioIdsDirty = false; contactsDirty = false; settingsDirty = false; zonesDirty = false; rxGroupsDirty = false; quickTextDirty = false; v1OneKeyDirty = false; v1EncDirty = false; v1DtmfDirty = false; v1FmDirty = false; v1FreqsetDirty = false; v1Mode = true; v1FromRadio = fromRadio;
  const ri = r.radioInfo;
  if (ri) v1Info = { serial: ri.serial ?? '', date: ri.date ?? '', firmware: ri.firmware ?? '' };
  renderV1BasicInfo();
  renderGrid(); renderRadioIds(); renderContacts(); renderV1Settings(); renderZones(); renderRxGroups(); renderQuickText(); renderV1OneKey(); renderV1Enc(); renderV1KeySetting(); renderV1VfoScan(); renderV1Dtmf(); renderV1Fm(); renderFreqset(); setCount('c-channels', String(channels.length)); setCount('c-radioIds', String(radioIds.length));
}
$('read').onclick = async () => {
  if (isBusy()) return; setBusy(true);                               // global busy-lock during the transfer
  // Motorola XPR 6550 (MOTOTRBO): native RNDIS/XNL read + 1:1 channel decode (read-only).
  if (currentRadioModel() === 'mototrbo') {
    const readBtn = $<HTMLButtonElement>('read'); readBtn.disabled = true;
    setStatus('idle', 'reading XPR 6550…');
    $('rows').innerHTML = '<tr><td colspan="14" class="placeholder">Reading the XPR 6550 over the native MOTOTRBO link — power it on…</td></tr>';
    try {
      const r = await window.radio.mototrboRead();
      if (!r.ok) {
        setStatus('bad', 'read failed');
        $('rows').innerHTML = `<tr><td colspan="14" class="placeholder">Read failed: ${esc(r.error ?? '')}</td></tr>`;
        return;
      }
      applyTrboPayload(r, 'read', 'the XPR 6550');
    } finally {
      readBtn.disabled = false; setBusy(false); $('progress').textContent = '';
    }
    return;
  }
  // Retevis RT97S GMRS repeater: 16 channel presets + settings.
  if (currentRadioModel() === 'rt97') {
    const readBtn = $<HTMLButtonElement>('read'); readBtn.disabled = true;
    setStatus('idle', 'reading RT97…');
    $('rows').innerHTML = '<tr><td colspan="14" class="placeholder">Reading the RT97 repeater — power it on…</td></tr>';
    const r = await window.radio.readRT97();
    readBtn.disabled = false;
    if (!r.ok) { setStatus('bad', 'read failed'); $('rows').innerHTML = `<tr><td colspan="14" class="placeholder">Read failed: ${esc(r.error ?? '')}</td></tr>`; return; }
    rt97Base = (r.channels ?? []) as Array<Record<string, unknown>>;
    channels = rt97Base.map((c: any) => ({
      num: c.num, name: '', rxMHz: c.rxMHz, txMHz: c.txMHz,
      modeCode: 0, mode: '', bwCode: c.narrow ? 1 : 0, bandwidth: '', pwCode: c.highPower ? 1 : 0, power: '',
      rxTone: c.rxTone, txTone: c.txTone, colorCode: 0, slot: 0, txContact: 0, encrypt: false, encryptType: 0, scanAdd: true, autoScan: false,
    })) as unknown as Channel[];
    rt97Settings = (r.settings ?? {}) as Record<string, number | boolean | string>;
    // keylock is a single bit in the codec (boolean) but the OEM shows it as a Manual(0)/Auto(1)
    // dropdown — convert to a number here so the <select> matches, back to a bool at write.
    v1SettingsSchema = RT97_SETTINGS_SCHEMA; v1Settings = { ...rt97Settings, keylock: rt97Settings.keylock ? 1 : 0 };
    settingsRadioLabel = 'Retevis RT97S'; settingsRadioHint = 'Edit a value, then click ⬆ Write to send it to the repeater.';
    selIdx = channels.length ? 0 : -1;
    channelsDirty = false; settingsDirty = false; rt97Mode = true;
    $('infoBox').innerHTML = `<div class="frow"><b style="display:inline-block;width:150px">Model</b>${esc(r.model ?? 'Retevis RT97S')}</div>
       <div class="frow"><b style="display:inline-block;width:150px">Type</b>GMRS repeater</div>
       <div class="frow"><b style="display:inline-block;width:150px">Channels</b>${channels.length}</div>`;
    (['tb-add', 'tb-del'] as const).forEach((id) => { const b = document.getElementById(id) as HTMLButtonElement | null; if (b) b.disabled = false; });   // OEM: fill an empty row / clear Rx Freq
    renderGrid(); renderV1Settings(); setCount('c-channels', String(channels.length));
    selectView('channels');
    setStatus('ok', `Read ${channels.length} repeater channels + settings from the RT97 — edit, then ⬆ Write`);
    $('progress').textContent = '';
    ($('save') as HTMLButtonElement).disabled = true;
    ($('write') as HTMLButtonElement).disabled = false;
    return;
  }
  // Baofeng DM-32UV: read channels over the DM-32 page protocol.
  if (currentRadioModel() === 'dm32') {
    const readBtn = $<HTMLButtonElement>('read'); readBtn.disabled = true;
    setStatus('idle', 'reading DM-32…');
    $('rows').innerHTML = '<tr><td colspan="14" class="placeholder">Reading the DM-32 — power the radio on…</td></tr>';
    const r = await window.radio.readDM32();
    readBtn.disabled = false;
    if (!r.ok) { setStatus('bad', 'read failed'); $('rows').innerHTML = `<tr><td colspan="14" class="placeholder">Read failed: ${esc(r.error ?? '')}</td></tr>`; return; }
    populateDM32(r, 'Read');
    return;
  }
  // Anytone D878UVII+ / GD-AT10G: read channels (and contacts/zones) over the dmrconfig protocol.
  if (ANYTONE_MODELS.has(currentRadioModel())) {
    const readBtn = $<HTMLButtonElement>('read'); readBtn.disabled = true;
    const rn = RADIO_NAMES[currentRadioModel()] ?? 'Anytone';
    setStatus('idle', `reading ${rn}…`);
    $('rows').innerHTML = `<tr><td colspan="14" class="placeholder">Reading the ${esc(rn)} — set it to PROGRAM mode…</td></tr>`;
    const r = await window.radio.readAnytone();
    readBtn.disabled = false;
    if (!r.ok) { setStatus('bad', 'read failed'); $('rows').innerHTML = `<tr><td colspan="14" class="placeholder">Read failed: ${esc(r.error ?? '')}</td></tr>`; return; }
    applyAnytonePayload(r, rn, 'read');
    return;
  }
  // BF-F8HP: read the 128-channel image over the UV-5R protocol.
  if (currentRadioModel() === 'bff8hp') {
    const readBtn = $<HTMLButtonElement>('read'); readBtn.disabled = true;
    setStatus('idle', 'reading BF-F8HP…');
    $('rows').innerHTML = '<tr><td colspan="14" class="placeholder">Reading the BF-F8HP…</td></tr>';
    const r = await window.radio.readBFF8HP();
    readBtn.disabled = false;
    if (!r.ok) { setStatus('bad', 'read failed'); $('rows').innerHTML = `<tr><td colspan="14" class="placeholder">Read failed: ${esc(r.error ?? '')}</td></tr>`; return; }
    channels = (r.channels ?? []).map((c: any) => ({
      num: c.num, name: c.name, rxMHz: c.rxMHz, txMHz: c.txMHz,
      modeCode: 0, mode: 'Analog', bwCode: c.wideCode, bandwidth: '', pwCode: c.powerCode, power: '',
      rxTone: c.rxTone, txTone: c.txTone, colorCode: 0, slot: 0, txContact: 0, encrypt: false, encryptType: 0,
      scanAdd: c.scan, autoScan: c.scan, scode: c.scode, pttid: c.pttid, bcl: c.bcl, txNone: c.txNone,
    })) as unknown as Channel[];
    selIdx = channels.length ? 0 : -1;
    channelsDirty = false; settingsDirty = false; bffMode = true;
    v1SettingsSchema = (r.settingsSchema ?? []) as V1SettingField[]; v1Settings = { ...(r.settings ?? {}) };
    settingsRadioLabel = 'Baofeng BF-F8HP'; settingsRadioHint = 'Edit a value, then click ⬆ Write to send it to the radio.';
    $('infoBox').innerHTML = `<div class="frow"><b style="display:inline-block;width:150px">Model</b>${esc(r.model ?? 'Baofeng BF-F8HP')}</div>
       <div class="frow"><b style="display:inline-block;width:150px">Channels</b>${channels.length} / 128</div>`;
    bfDtmf = r.dtmf ?? { codes: [], ani: '', alarm: '' }; bfDtmfDirty = false;
    bfVfos = r.vfos ?? { a: null, b: null }; bfVfoDirty = false;
    renderGrid(); renderV1Settings(); renderBFDtmf(); renderBFVfo(); setCount('c-channels', String(channels.length));
    selectView('channels');
    setStatus('ok', `Read ${channels.length} channels + settings from the BF-F8HP — edit, then ⬆ Write`);
    $('progress').textContent = '';
    ($('save') as HTMLButtonElement).disabled = true;
    ($('write') as HTMLButtonElement).disabled = false;
    (['tb-add'] as const).forEach((id) => { const b = document.getElementById(id) as HTMLButtonElement | null; if (b) b.disabled = false; });
    return;
  }
  // V1 radio: read live over the C7000 protocol (auto-detects the port; no V3 connect).
  if (currentRadioModel() === 'v1') {
    const readBtn = $<HTMLButtonElement>('read'); readBtn.disabled = true;
    setStatus('idle', 'reading V1 radio…');
    $('rows').innerHTML = '<tr><td colspan="14" class="placeholder">Reading from the older HD2…</td></tr>';
    const r = await window.radio.readV1();
    readBtn.disabled = false;
    if (!r.ok) { setStatus('bad', 'read failed'); $('rows').innerHTML = `<tr><td colspan="14" class="placeholder">Read failed: ${esc(r.error ?? '')}</td></tr>`; return; }
    applyV1Payload(r, true);
    selectView('channels');
    setStatus('ok', `Read ${r.channelCount} channels from ${r.version ?? 'the V1 radio'} — edit, then ⬆ Write`);
    $('progress').textContent = '';
    ($('save') as HTMLButtonElement).disabled = false;             // Save composes an OEM .tw from the live read (as the OEM does)
    ($('write') as HTMLButtonElement).disabled = false;           // Write edits back to the V1 radio
    // Enable Add/Delete for the simple list sections (radio IDs, zones, quick text). Channel
    // add/remove stays guarded (it rewrites the presence bitmap) — handled in v1Blocked().
    (['rid-add', 'zn-add', 'qt-add', 'tb-add'] as const).forEach((id) => { const b = document.getElementById(id) as HTMLButtonElement | null; if (b) b.disabled = false; });
    return;
  }
  const path = $<HTMLSelectElement>('ports').value;
  if (!path || path.startsWith('—')) { setStatus('bad', 'no radio — plug in the cable'); return; }
  const readBtn = $<HTMLButtonElement>('read'); readBtn.disabled = true;
  setStatus('idle', 'connecting…');
  $('rows').innerHTML = '<tr><td colspan="14" class="placeholder">Reading from radio…</td></tr>';
  const c = await window.radio.connect(path);
  if (!c.ok) { setStatus('bad', 'connect failed'); readBtn.disabled = false; return; }
  setStatus('ok', 'reading');
  const r = await window.radio.read();
  readBtn.disabled = false;
  if (!r.ok) { setStatus('bad', 'read failed'); $('rows').innerHTML = `<tr><td colspan="14" class="placeholder">Read failed: ${esc(r.error ?? '')}</td></tr>`; return; }
  setStatus('ok', 'done'); $('progress').textContent = '';
  populate(r);
  codeplugLoaded = true;
  ($('save') as HTMLButtonElement).disabled = false;
};

interface Versions { model: string; serial: string; firmware: string; hardware: string; }
function populate(r: { zoneFormat?: 'massios' | 'stock'; model?: string; versions?: Versions; channelCount?: number; settings?: Settings; channels?: Channel[]; zones?: Zone[]; encryption?: EncKey[]; radioIds?: RadioIdEntry[]; contacts?: Contact[]; rxGroups?: RxGroup[]; quickText?: QuickText[]; fm?: FmPreset[]; oneTouch?: OneTouch[]; scans?: ScanList[]; dmrBasic?: DmrBasic; alarms?: AlarmSys[]; dtmf?: DtmfSys[]; dtmfSetting?: DtmfSetting; vfoScan?: VfoScan }) {
  channels = r.channels ?? [];
  v3Vfos = ((r as any).vfoChannels ?? []) as Channel[]; v3VfoDirty = false; v3Slot = 0;
  encryption = r.encryption ?? [];
  zones = r.zones ?? [];
  radioIds = r.radioIds ?? [];
  contacts = r.contacts ?? [];
  rxGroups = r.rxGroups ?? [];
  quickText = r.quickText ?? [];
  fm = r.fm ?? [];
  oneTouch = r.oneTouch ?? [];
  scans = r.scans ?? [];
  dmrBasic = r.dmrBasic ?? null;
  alarms = r.alarms ?? [];
  dtmf = r.dtmf ?? [];
  dtmfSetting = r.dtmfSetting ?? null;
  vfoScan = r.vfoScan ?? null;
  fmSetting = (r as any).fmSetting ?? null; fmSettingDirty = false;
  channelsDirty = settingsDirty = encDirty = zonesDirty = radioIdsDirty = contactsDirty = rxGroupsDirty = quickTextDirty = fmDirty = oneTouchDirty = scansDirty = dmrBasicDirty = alarmsDirty = dtmfDirty = dtmfSettingDirty = vfoScanDirty = false;
  // Zone layout is auto-detected from the data (stock 48-byte/16-ch vs MassiOS 80-byte/32-ch) — no manual toggle.
  const znMassios = (r as any).zoneFormat === 'massios';
  zoneMaxCh = znMassios ? 32 : 16;
  $('zoneStatus').textContent = `max ${zoneMaxCh} channels per zone${znMassios ? ' · MassiOS 32-ch (auto-detected, ≤38 zones)' : ''}`;
  setCount('c-channels', String(channels.length));
  setCount('c-zones', String(zones.length));
  setCount('c-rid', String(radioIds.length));
  renderGrid();
  (['tb-add', 'write', 'zn-add', 'rid-add'] as const).forEach((id) => ($<HTMLButtonElement>(id)).disabled = false);
  renderZones();
  renderRadioIds();
  renderContacts();
  renderRxGroups();
  renderQuickText();
  renderFm();
  renderOneTouch();
  renderScans();
  renderDmrBasic();
  renderAlarms();
  renderDtmf();
  renderDtmfSetting();
  renderVfoScan();
  renderFmSetting();
  populateEnc();
  const v = r.versions;
  if (v) radioFirmware = v.firmware ?? '';
  const row = (k: string, val: string) => `<div class="frow"><b style="display:inline-block;width:150px">${k}</b>${val}</div>`;
  const s = r.settings;
  // Region (sale area) + frequency-range readout — read-only, mirrors the vendor Info page.
  const regionLbl = s ? (REGION_LABELS[Number(s.region ?? 0)] ?? `Region ${Number(s.region ?? 0)}`) : '';
  const rng = (a?: [number, number]) => a ? `${a[0]}–${a[1]} MHz` : '—';
  const freqRows = s
    ? row('Region', esc(regionLbl)) +
      row('VHF RX / TX', `${rng(s.rxRange?.vhf)} &nbsp;/&nbsp; ${rng(s.txRange?.vhf)}`) +
      row('UHF RX / TX', `${rng(s.rxRange?.uhf)} &nbsp;/&nbsp; ${rng(s.txRange?.uhf)}`)
    : '';
  if (currentRadioModel() === 'v3') renderV3Info(v ?? { model: r.model });   // OEM Model Information: 4 boxes only
  else $('infoBox').innerHTML = v
    ? row('Model', esc(v.model)) + row('Serial Number', esc(v.serial)) +
      row('Firmware Version', esc(v.firmware)) + row('Hardware Version', esc(v.hardware)) +
      row('Channels', String(channels.length)) + row('Zones', String(zones.length)) + freqRows
    : `<div class="frow"><b>Model</b> &nbsp;${esc(r.model ?? '')}</div>`;
  if (r.settings) populateSettings(r.settings);
}

// HD2 V1 "Channel Information" = 1:1 the OEM V1.10 grid: a button column (Import, Export, Up, Down, Insert, Insert copy
// [greyed, as in the OEM], Delete, Clear) beside a grid CH No. | RX Frequency | TX Frequency | Channel Type | Dec QT/DQT |
// Enc QT/DQT | TX Power | Scan Add | Bandwidth | CH Alias | More.. with VFO-A / VFO-B as the first two rows and every
// channel number shown (empty slots blank). ">>" (or a double-click) opens "Channel Information - N".
const V1_CH_SLOTS = 250;
function v1ToneCell(c: Channel, t: Tone) { return c.modeCode === 1 || t.type === 'off' ? '' : toneLabel(t); }
function v1GridRow(key: string, numLabel: string, c: Channel | null, sel: boolean): string {
  if (!c) return `<tr data-k="${key}"${sel ? ' class="sel"' : ''}><td class="chno">${numLabel}</td>${'<td></td>'.repeat(9)}<td class="more">&gt;&gt;</td></tr>`;
  return `<tr data-k="${key}"${sel ? ' class="sel"' : ''}><td class="chno">${numLabel}</td>
    <td class="num">${c.rxMHz ? c.rxMHz.toFixed(5) : ''}</td><td class="num">${c.txMHz ? c.txMHz.toFixed(5) : ''}</td>
    <td>${c.modeCode === 1 ? 'Digital CH' : 'Analog CH'}</td><td>${esc(v1ToneCell(c, c.rxTone))}</td><td>${esc(v1ToneCell(c, c.txTone))}</td>
    <td>${esc(label(V1_PWS_OEM, c.pwCode))}</td><td>${(c as any).scanAdd ? 'Yes' : ''}</td><td>${c.modeCode === 1 ? '' : esc(label(V1_BWS, c.bwCode))}</td>
    <td>${esc(c.name)}</td><td class="more">&gt;&gt;</td></tr>`;
}
function renderV1Grid() {
  const host = document.getElementById('chV1'); if (!host) return;
  host.hidden = false; for (const id of ['chGenHead', 'chGenBar', 'chGenGrid']) { const e = document.getElementById(id); if (e) e.hidden = true; }
  const rows = [v1GridRow('A', 'VFO-A', v1Vfos.a, selIdx === -2), v1GridRow('B', 'VFO-B', v1Vfos.b, selIdx === -3)];
  for (let i = 0; i < Math.max(V1_CH_SLOTS, channels.length); i++) { const c = channels[i]; rows.push(v1GridRow(String(i), String(i + 1), c && !(c as any).empty ? c : null, i === selIdx)); }
  host.innerHTML = `<div class="v1-oem-title">Channel Information</div>
    <div class="v1chgrid">
      <div class="v1chbtns"><button id="v1ch-import">Import</button><button id="v1ch-export">Export</button><div class="gap"></div>
        <button id="v1ch-up">Up</button><button id="v1ch-down">Down</button><button id="v1ch-ins">Insert</button><button id="v1ch-inscopy" disabled>Insert copy</button>
        <button id="v1ch-del">Delete</button><button id="v1ch-clear">Clear</button></div>
      <div class="gridwrap"><table class="grid" id="v1chTable"><thead><tr><th>CH No.</th><th>RX Frequency</th><th>TX Frequency</th><th>Channel Type</th><th>Dec QT/DQT</th><th>Enc QT/DQT</th><th>TX Power</th><th>Scan Add</th><th>Bandwidth</th><th>CH Alias</th><th>More..</th></tr></thead>
        <tbody>${rows.join('')}</tbody></table></div>
    </div>`;
  const open = (k: string) => {
    if (k === 'A' || k === 'B') { openV1VfoModal(k); return; }
    const i = parseInt(k, 10);
    if (i < channels.length && !(channels[i] as any).empty) { openModal(i); return; }
    // empty row → a new channel IN THAT SLOT (the OEM creates the channel on the row you fill; earlier holes stay empty)
    const near = channels.slice(0, i).reverse().find((c) => !(c as any).empty);
    v1ChannelOp(() => { while (channels.length <= i) channels.push(v1EmptySlot()); channels[i] = v1NewChannel(near); }); selIdx = i; openModal(i);
  };
  host.querySelectorAll<HTMLTableRowElement>('#v1chTable tbody tr').forEach((tr) => {
    const k = tr.dataset.k!;
    tr.addEventListener('click', () => { selIdx = k === 'A' ? -2 : k === 'B' ? -3 : parseInt(k, 10); host.querySelectorAll('#v1chTable tbody tr').forEach((t) => t.classList.toggle('sel', t === tr)); });
    tr.addEventListener('dblclick', () => open(k));
    tr.querySelector('.more')!.addEventListener('click', (e) => { e.stopPropagation(); open(k); });
  });
  ($('v1ch-import') as HTMLButtonElement).onclick = (e) => ($('tb-import') as HTMLButtonElement).onclick?.call($('tb-import') as HTMLButtonElement, e);
  ($('v1ch-export') as HTMLButtonElement).onclick = (e) => ($('tb-export') as HTMLButtonElement).onclick?.call($('tb-export') as HTMLButtonElement, e);
  ($('v1ch-up') as HTMLButtonElement).onclick = (e) => ($('tb-up') as HTMLButtonElement).onclick?.call($('tb-up') as HTMLButtonElement, e);
  ($('v1ch-down') as HTMLButtonElement).onclick = (e) => ($('tb-down') as HTMLButtonElement).onclick?.call($('tb-down') as HTMLButtonElement, e);
  ($('v1ch-ins') as HTMLButtonElement).onclick = (e) => ($('tb-add') as HTMLButtonElement).onclick?.call($('tb-add') as HTMLButtonElement, e);   // the generic toolbar buttons may be disabled — call the handler, don't .click()
  ($('v1ch-del') as HTMLButtonElement).onclick = (e) => ($('tb-del') as HTMLButtonElement).onclick?.call($('tb-del') as HTMLButtonElement, e);
  // OEM Clear (oracle 2026-12-19): blanks the selected slot IN PLACE (no shift; bitmap bit set) — refused while a zone uses it.
  ($('v1ch-clear') as HTMLButtonElement).onclick = () => {
    if (selIdx < 0 || selIdx >= channels.length || (channels[selIdx] as any).empty) return;
    if (v1ZoneBlocks(selIdx)) return;
    const at = selIdx; v1ChannelOp(() => { channels[at] = v1EmptySlot(); while (channels.length && (channels[channels.length - 1] as any).empty) channels.pop(); });
    selIdx = at; renderGrid();
  };
}
// VFO-A / VFO-B rows open the same Channel Information dialog on their record; closing applies (as the OEM).
function openV1VfoModal(which: 'A' | 'B') {
  const src = which === 'A' ? v1Vfos.a : v1Vfos.b;
  if (!src) { setStatus('idle', 'Read the radio first — the VFO records come from the radio.'); return; }
  vfoModalWhich = which; draftIdx = -1; pendingNewIdx = -1;
  draft = JSON.parse(JSON.stringify(src));
  const chk = (f: string, v: boolean) => `<span><input type="checkbox" data-f="${f}"${v ? ' checked' : ''}></span>`;
  $('mTitle').textContent = `Channel Information - VFO-${which}`;
  v1ModalChrome(0); $('mV1Cap').textContent = `Channel Information - VFO-${which}`;
  $('mBody').innerHTML = v1ModalBody(draft!, chk);
  $('mBody').querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-f]').forEach((el) => el.addEventListener('input', () => onModalField(el)));
  dimModal(); wireV1RxPanel();
  $('chModal').classList.add('show');
}
// Anytone/GD channel record (main's AnytoneChannel) → the editor's Channel. Used for channels 1–4000 and the VFO A/B records.
function anyChToEditor(c: any): Channel {
  return ({
      num: c.num, name: c.name, rxMHz: c.rxMHz, txMHz: c.txMHz,
      modeCode: c.mode === 1 ? 1 : c.mode, mode: '', bwCode: c.wide ? 1 : 0, bandwidth: '', pwCode: c.power, power: '',
      _k: c.index,   // radio slot = stable key (structural writes: planAnytoneWrite)
      rxTone: c.rxTone, txTone: c.txTone, colorCode: c.colorCode, slot: c.slot2 ? 1 : 0, txContact: c.contactIndex,   // raw contact key (0xFFFF = none)
      encrypt: false, encryptType: 0, scanAdd: c.scanListIndex !== 0xff, scanListIndex: c.scanListIndex, autoScan: c.autoScan,
      // OEM channel-edit fields (flow through the write mapping below)
      radioId: c.radioId, repeaterMode: c.repeaterMode, admit: c.admit, rxGroupIndex: c.rxGroupIndex, rxOnly: c.rxOnly,
      talkaround: c.talkaround, callConfirm: c.callConfirm, workAlone: c.workAlone, rxAPRS: c.rxAPRS, smsConfirm: c.smsConfirm,
      squelchMode: c.squelchMode, optSignal: c.optSignal, pttID: c.pttID, dtmfID: c.dtmfID, twoToneID: c.twoToneID, twoToneDecode: c.twoToneDecode,
      fiveToneID: c.fiveToneID, excludeRoaming: c.excludeRoaming, dataAckDisable: c.dataAckDisable, ranging: c.ranging, talkerAlias: c.talkerAlias,
      extendEncType: c.extendEncType, aesKeyIndex: c.aesKeyIndex, arc4KeyIndex: c.arc4KeyIndex, multipleKey: c.multipleKey,
      randomKey: c.randomKey, smsForbid: c.smsForbid, freqCorrection: c.freqCorrection,
      txColorCode: c.txColorCode ?? c.colorCode, reverse: c.reverse, slotSuit: c.slotSuit, dmrMode: c.dmrMode, encEnhanced: c.encEnhanced, aprsReportType: c.aprsReportType, anaAprsPtt: c.anaAprsPtt, digAprsPtt: c.digAprsPtt, digAprsReportCh: c.digAprsReportCh, anaAprsMute: c.anaAprsMute, aprsReportFreq: c.aprsReportFreq, r5toneBot: c.r5toneBot, r5toneEot: c.r5toneEot,
  }) as unknown as Channel;
}
// Editor Channel → the planner's AnytoneChannel, merged over the record read from the radio (`base`).
function anyEditorToPayload(c: Channel, base: any, k: number): any {
  const x = c as any;
  return {
        ...(base ?? {}), index: k,
    name: c.name, rxMHz: c.rxMHz, txMHz: c.txMHz, mode: c.modeCode, power: c.pwCode, wide: c.bwCode === 1,
    rxTone: c.rxTone, txTone: c.txTone, colorCode: c.colorCode, slot2: c.slot === 1,
    contactIndex: x.txContact ?? 0xffff,
    radioId: x.radioId, repeaterMode: x.repeaterMode, admit: x.admit, scanListIndex: x.scanListIndex != null ? x.scanListIndex : (x.scanAdd ? ((base as any)?.scanListIndex ?? 0) : 0xff),
    rxGroupIndex: x.rxGroupIndex, rxOnly: x.rxOnly, talkaround: x.talkaround, callConfirm: x.callConfirm, workAlone: x.workAlone,
    rxAPRS: x.rxAPRS, smsConfirm: x.smsConfirm, squelchMode: x.squelchMode, optSignal: x.optSignal, pttID: x.pttID,
    dtmfID: x.dtmfID, twoToneID: x.twoToneID, twoToneDecode: x.twoToneDecode, fiveToneID: x.fiveToneID, autoScan: x.autoScan, excludeRoaming: x.excludeRoaming,
    dataAckDisable: x.dataAckDisable, ranging: x.ranging, talkerAlias: x.talkerAlias,
    extendEncType: x.extendEncType, aesKeyIndex: x.aesKeyIndex, arc4KeyIndex: x.arc4KeyIndex, multipleKey: x.multipleKey,
    randomKey: x.randomKey, smsForbid: x.smsForbid, freqCorrection: x.freqCorrection,
    txColorCode: x.txColorCode, reverse: x.reverse, slotSuit: x.slotSuit, dmrMode: x.dmrMode, encEnhanced: x.encEnhanced, aprsReportType: x.aprsReportType, anaAprsPtt: x.anaAprsPtt, digAprsPtt: x.digAprsPtt, digAprsReportCh: x.digAprsReportCh, anaAprsMute: x.anaAprsMute, aprsReportFreq: x.aprsReportFreq, r5toneBot: x.r5toneBot, r5toneEot: x.r5toneEot,
  };
}
function renderGrid() {
  if (v1Mode) { renderV1Grid(); return; }
  if (currentRadioModel() === 'v3' && !rt97Mode && !bffMode && !anytoneMode && !dm32Mode) { renderV3Grid(); return; }
  { const b = document.getElementById('chV3Bar'); if (b) b.hidden = true; const gb = document.getElementById('chGenBar'); if (gb) gb.hidden = false; }
  { const v = document.getElementById('chV1'); if (v && !v.hidden) { v.hidden = true; v.innerHTML = ''; for (const id of ['chGenHead', 'chGenBar', 'chGenGrid']) { const e = document.getElementById(id); if (e) e.hidden = false; } } }
  document.getElementById('chGrid')?.classList.toggle('rt97', rt97Mode);
  const isV3 = !rt97Mode && !bffMode && !anytoneMode && !dm32Mode && !v1Mode && currentRadioModel() === 'v3';
  document.getElementById('chGrid')?.classList.toggle('v3', isV3);   // OEM V3 grid: no CC/Slot/Contact/Enc columns, OEM header names
  { const th = document.querySelector('#chGrid thead tr'); if (th) th.innerHTML = isV3
      ? '<th class="num">No.</th><th>Rx Freq[MHz]</th><th>Tx Freq[MHz]</th><th class="col-dmr">Channel Name</th><th class="col-dmr">Channel Type</th><th>Band Width</th><th>TX Power</th><th>RX CTCSS/DCS</th><th>TX CTCSS/DCS</th><th class="col-dmr col-x3">CC</th><th class="col-dmr col-x3">Slot</th><th class="col-dmr col-x3">Contact</th><th class="col-dmr col-x3">Enc</th><th>Operation</th>'
      : '<th class="num">#</th><th>RX (MHz)</th><th>TX (MHz)</th><th class="col-dmr">Name</th><th class="col-dmr">Type</th><th>Bandwidth</th><th>Power</th><th>RX CTCSS/DCS</th><th>TX CTCSS/DCS</th><th class="col-dmr">CC</th><th class="col-dmr">Slot</th><th class="col-dmr">Contact</th><th class="col-dmr">Enc</th><th></th>'; }  // hide DMR columns for the GMRS repeater
  { const L: Record<string, [string, string]> = { 'tb-add': ['Add', '+ Add'], 'tb-dup': ['Insert', 'Duplicate'], 'tb-del': ['Delete', 'Delete'], 'tb-up': ['Up', '↑ Up'], 'tb-down': ['Down', '↓ Down'], 'tb-import': ['Import', 'Import CSV…'], 'tb-export': ['Export', 'Export CSV'] };
    for (const [id, [oem, gen]] of Object.entries(L)) { const b = document.getElementById(id); if (b) b.textContent = dm32Mode ? oem : gen; }
    const order = dm32Mode ? ['tb-add', 'tb-del', 'tb-dup', 'tb-up', 'tb-down', 'tb-import', 'tb-export'] : ['tb-add', 'tb-dup', 'tb-del', 'tb-up', 'tb-down', 'tb-import', 'tb-export'];
    const bar = document.getElementById('chGenBar'); if (bar) { for (const id of order) { const b = document.getElementById(id); if (b && b.parentElement === bar) bar.appendChild(b); } const hint = bar.querySelector<HTMLElement>('span.muted'); if (hint) { bar.appendChild(hint); hint.hidden = dm32Mode; } } }
  if (dm32Mode) {   // 1:1 the OEM CPS 1.45 Channel grid (columns, order, labels; N/A cells greyed like the OEM)
    const th = document.querySelector('#chGrid thead tr');
    if (th) th.innerHTML = '<th class="num">No.</th><th>Name</th><th>Type</th><th>RX Frequency</th><th>TX Frequency</th><th>Power</th><th>Width</th><th>CTC/DCS Dec</th><th>CTC/DCS Enc</th><th>Color Code</th><th>Tx Contact</th><th>RX Group List</th><th>Time Slot</th>';
    const g = (txt: string, grey: boolean) => `<td${grey ? ' class="muted"' : ''}>${esc(txt)}</td>`;
    const tone = (t: Tone) => (t.type === 'off' ? 'None' : toneLabel(t));
    $('rows').innerHTML = channels.map((c, i) => {
      const x = c as any; const dig = x.dmMode === 1 || x.dmMode === 3;
      const ct = x.txContactValid && contacts[c.txContact] ? contacts[c.txContact].alias : 'None';
      const rg = x.dmRxGroupId ? String((rxGroups as any)[x.dmRxGroupId - 1]?.name ?? x.dmRxGroupId) : 'None';
      return `<tr data-i="${i}"${i === selIdx ? ' class="sel"' : ''}><td class="num">${i + 1}</td><td>${esc(c.name)}</td><td>${esc(label(DM32_CH_MODES, x.dmMode ?? c.modeCode))}</td>
        <td class="num">${c.rxMHz.toFixed(5)}</td><td class="num">${c.txMHz.toFixed(5)}</td><td>${esc(label(DM32_PWS, c.pwCode))}</td>
        ${g(label(DM32_BWS, c.bwCode), dig)}${g(dig ? 'None' : tone(c.rxTone), dig)}${g(dig ? 'None' : tone(c.txTone), dig)}
        ${g(String(c.colorCode ?? 0), !dig)}${g(ct, !dig)}${g(rg, !dig)}${g('Slot ' + ((c.slot ?? 0) + 1), !dig)}</tr>`;
    }).join('') || '<tr><td colspan="13" class="placeholder">No channels.</td></tr>';
    $('rows').querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) => { const i = parseInt(tr.dataset.i!, 10); tr.addEventListener('click', () => select(i)); tr.addEventListener('dblclick', () => openModal(i)); });
    updateToolbar(); return;
  }
  const f5 = (n: number) => n ? n.toFixed(5) : '';
  $('rows').innerHTML = channels.map((c, i) => {
    const dig = c.modeCode === 1;
    return `<tr data-i="${i}"${i === selIdx ? ' class="sel"' : ''}>
      <td class="num">${i + 1}</td>
      <td class="num">${f5(c.rxMHz)}</td>
      <td class="num">${f5(c.txMHz)}</td>
      <td class="col-dmr">${esc(c.name) || '—'}</td>
      <td class="col-dmr"><span class="badge ${dig ? 'dmr' : 'fm'}">${dig ? 'Digital' : 'Analog'}</span></td>
      <td>${esc(label(bffMode ? BF_BWS : dm32Mode ? DM32_BWS : rt97Mode ? RT97_BWS : anytoneMode ? ANY_BWS : BWS, c.bwCode))}</td>
      <td>${esc(label(bffMode ? BF_PWS : dm32Mode ? DM32_PWS : rt97Mode ? RT97_PWS : anytoneMode ? ANY_PWS : v1Mode ? V1_PWS : PWS, c.pwCode))}</td>
      <td>${dig ? '<span class="muted">—</span>' : esc(toneLabel(c.rxTone))}</td>
      <td>${dig ? '<span class="muted">—</span>' : esc(toneLabel(c.txTone))}</td>
      <td class="num col-dmr col-x3">${dig ? c.colorCode : ''}</td>
      <td class="col-dmr col-x3">${dig ? 'TS' + (c.slot + 1) : ''}</td>
      <td class="col-dmr col-x3">${dig ? esc(anytoneMode ? ((contacts as any[]).find((x) => x._k === c.txContact)?.alias ?? (c.txContact === 0xffff ? '—' : String(c.txContact))) : (c as any).txContactValid && contacts[c.txContact] ? contacts[c.txContact].alias : (c as any).txContactValid ? String(c.txContact) : '—') : ''}</td>
      <td class="col-dmr col-x3">${dig && c.encrypt ? esc(label(ENCTYPES, c.encryptType)) : ''}</td>
      <td class="pencil" title="Edit">✎</td>
    </tr>`;
  }).join('') || '<tr><td colspan="14" class="placeholder">No channels.</td></tr>';
  // Anytone/GD: the OEM channel list ends with the VFO A / VFO B rows (channel slots 4000/4001); edited in the same dialog.
  if (anytoneMode && anyVfos.length) $('rows').insertAdjacentHTML('beforeend', anyVfos.map((c, k) => { const dig = c.modeCode === 1;
    return `<tr data-vfo="${k}" title="Double-click to edit"><td class="num">VFO ${k ? 'B' : 'A'}</td><td class="num">${f5(c.rxMHz)}</td><td class="num">${f5(c.txMHz)}</td>
      <td class="col-dmr">Channel VFO ${k ? 'B' : 'A'}</td><td class="col-dmr"><span class="badge ${dig ? 'dmr' : 'fm'}">${dig ? 'Digital' : 'Analog'}</span></td>
      <td>${esc(label(ANY_BWS, c.bwCode))}</td><td>${esc(label(ANY_PWS, c.pwCode))}</td><td>${dig ? '<span class="muted">—</span>' : esc(toneLabel(c.rxTone))}</td>
      <td>${dig ? '<span class="muted">—</span>' : esc(toneLabel(c.txTone))}</td><td class="num col-dmr col-x3">${dig ? c.colorCode : ''}</td><td class="col-dmr col-x3">${dig ? 'TS' + (c.slot + 1) : ''}</td>
      <td class="col-dmr col-x3"></td><td class="col-dmr col-x3"></td><td class="pencil" title="Edit">✎</td></tr>`; }).join(''));
  $('rows').querySelectorAll<HTMLTableRowElement>('tr[data-vfo]').forEach((tr) => { const k = Number(tr.dataset.vfo);
    tr.addEventListener('dblclick', () => openAnyVfoModal(k)); tr.querySelector('.pencil')!.addEventListener('click', (e) => { e.stopPropagation(); openAnyVfoModal(k); }); });

  $('rows').querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) => {
    const i = parseInt(tr.dataset.i!, 10);
    tr.addEventListener('click', () => select(i));
    tr.addEventListener('dblclick', () => openModal(i));
    tr.querySelector('.pencil')!.addEventListener('click', (e) => { e.stopPropagation(); openModal(i); });
  });
  updateToolbar();
}

// ── HD2 V3 Channel List = the OEM grid (RetevisCps Channel.cs + HD2_ChannelComm.cs) ──
// Rows: VFOA, VFOB, then fixed slots 1..3000 (a slot is empty until it has an Rx Freq). Click a row → inline editors
// (Rx/Tx Freq, Channel Name, Channel Type, Band Width + tones disabled for Digital, TX Power). Typing an Rx Freq into an
// empty slot creates the channel with the OEM defaults. `channels` stays the list of PROGRAMMED channels with num = slot;
// every op re-points zone / scan / Band A-B / alarm channel references exactly like HD2_ChannelComm.
const V3_CH_SLOTS = 3000;
const v3At = (slot: number) => channels.findIndex((c) => c.num === slot);
function v3RowCh(slot: number): Channel | null { if (slot === -1) return v3Vfos[0] ?? null; if (slot === -2) return v3Vfos[1] ?? null; const i = v3At(slot); return i >= 0 ? channels[i] : null; }
function v3Fallback(skip?: number): number { const c = channels.filter((x) => x.num !== skip).sort((a, b) => a.num - b.num)[0]; return c ? c.num : 1; }
// Settings Band A/B Specify Channel live in the Basic Settings form (#aCh/#bCh, value = ChNum = slot-1).
function v3BandRefs(fn: (chNum: number) => number) {
  for (const k of ['aCh', 'bCh']) {
    const el = document.getElementById(k) as HTMLSelectElement | null; if (!el || el.value === '') continue;
    const old = parseInt(el.value, 10); const nv = fn(old); if (nv === old) continue;
    if (!Array.from(el.options).some((o) => o.value === String(nv))) el.add(new Option(String(nv + 1), String(nv)));
    el.value = String(nv); settingsDirty = true;
  }
}
const v3ChOpts = () => channels.slice().sort((a, b) => a.num - b.num).map((c): [number, string] => [c.num - 1, c.name || String(c.num)]);
function v3RefreshBandOpts() { for (const k of ['aCh', 'bCh']) { const el = document.getElementById(k) as HTMLSelectElement | null; if (el && el.options.length) fillSelect(k, parseInt(el.value || '0', 10), v3ChOpts()); } }
// Move references for a pure renumbering (insert shift / swap / delete-up shift): map(oldSlot) → newSlot.
function v3Renumber(map: (slot: number) => number) {
  zones.forEach((z) => { z.channels = z.channels.map(map); });
  scans.forEach((sc) => { sc.channels = sc.channels.map(map); if (sc.txChannel > 0) sc.txChannel = map(sc.txChannel); if (sc.priCh1 > 0 && sc.priCh1 !== 65535) sc.priCh1 = map(sc.priCh1); if (sc.priCh2 > 0 && sc.priCh2 !== 65535) sc.priCh2 = map(sc.priCh2); });
  alarms.forEach((a) => { if (a.revertCh !== 65535) a.revertCh = map(a.revertCh + 1) - 1; });
  v3BandRefs((n) => map(n + 1) - 1);
  zonesDirty = true; scansDirty = true; alarmsDirty = true; channelsDirty = true;
}
// ClearChannelReferences: drop a deleted slot from zones/scans (an emptied list falls back to the first channel),
// priority/revert → none, scan TX channel + Band A/B → the first remaining channel.
function v3ClearRefs(slot: number) {
  const fb = v3Fallback(slot);
  zones.forEach((z) => { if (!z.channels.includes(slot)) return; const left = z.channels.filter((n) => n !== slot); z.channels = left.length ? left : [fb]; });
  scans.forEach((sc) => {
    if (sc.txChannel === slot) sc.txChannel = fb;
    if (sc.priCh1 === slot) sc.priCh1 = 0;
    if (sc.priCh2 === slot) sc.priCh2 = 0;
    if (sc.channels.includes(slot)) { const left = sc.channels.filter((n) => n !== slot); sc.channels = left.length ? left : [fb]; }
  });
  alarms.forEach((a) => { if (a.revertCh === slot - 1) a.revertCh = 65535; });
  v3BandRefs((n) => (n === slot - 1 ? fb - 1 : n));
  zonesDirty = true; scansDirty = true; alarmsDirty = true; channelsDirty = true;
}
function v3NewChannel(slot: number, rx: number): Channel {   // OEM empty-slot defaults: Digital, High, 12.5KHz, tones OFF, "CH-N"
  return { ...blankChannel(), num: slot, name: `CH-${slot}`, rxMHz: rx, txMHz: rx, modeCode: 1, pwCode: 3, bwCode: 1, rxTone: { type: 'off' }, txTone: { type: 'off' }, raw: '' };
}
function v3Done() { channels.sort((a, b) => a.num - b.num); channelsDirty = true; selIdx = v3At(v3Slot); renderGrid(); renderZones(); if (typeof renderScans === 'function') renderScans(); v3RefreshBandOpts(); }
function v3Delete(up: boolean) {
  const slot = v3Slot; if (slot < 0) { alert('VFO channels cannot be deleted'); return; }
  const i = v3At(slot); if (slot === 0 || (i < 0 && !up)) return;
  if (i >= 0 && channels.length <= 1) { alert('Keep at least one channel'); return; }
  if (i >= 0) { if (v3Copy === channels[i]) v3Copy = null; v3ClearRefs(slot); channels.splice(i, 1); }
  if (up) { channels.forEach((c) => { if (c.num > slot) c.num--; }); v3Renumber((n) => (n > slot ? n - 1 : n)); }
  v3Done();
}
function v3Insert(copy: boolean) {
  const slot = v3Slot; if (slot <= 0 || (copy && !v3Copy)) return;
  // OEM: the spare = the LAST empty slot above the current one; everything from current up to it shifts down by one.
  let spare = -1; for (let n = V3_CH_SLOTS; n > slot; n--) if (v3At(n) < 0) { spare = n; break; }
  if (spare < 0) { alert('There are currently no free channels.'); return; }
  channels.forEach((c) => { if (c.num >= slot && c.num < spare) c.num++; });
  v3Renumber((n) => (n >= slot && n < spare ? n + 1 : n));
  if (copy && v3Copy) channels.push({ ...JSON.parse(JSON.stringify(v3Copy)), num: slot });
  v3Done();
}
function v3Move(dir: number) {
  const a = v3Slot, b = a + dir; if (a <= 0 || b < 1 || b > V3_CH_SLOTS) return;
  const ia = v3At(a), ib = v3At(b); if (ia >= 0) channels[ia].num = b; if (ib >= 0) channels[ib].num = a;
  v3Renumber((n) => (n === a ? b : n === b ? a : n)); v3Slot = b; v3Done();
}
function v3Paste() {   // Ctrl+V: copy the Ctrl+C channel's values into the current slot (keeps the slot number)
  if (!v3Copy || v3Slot === 0) return;
  const val = JSON.parse(JSON.stringify(v3Copy)) as Channel;
  if (v3Slot < 0) { const k = v3Slot === -1 ? 0 : 1; if (!v3Vfos[k]) return; v3Vfos[k] = { ...val, num: v3Vfos[k].num, name: v3Vfos[k].name, raw: v3Vfos[k].raw }; v3VfoDirty = true; channelsDirty = true; renderGrid(); return; }
  const i = v3At(v3Slot); val.num = v3Slot; if (i >= 0) channels[i] = val; else channels.push(val); v3Done();
}
function renderV3Grid() {
  const bar = document.getElementById('chV3Bar'); const gb = document.getElementById('chGenBar'); if (bar) bar.hidden = false; if (gb) gb.hidden = true;
  const grid = document.getElementById('chGrid'); grid?.classList.add('v3'); grid?.classList.remove('rt97');
  const th = document.querySelector('#chGrid thead tr');
  if (th) th.innerHTML = '<th class="num">No.</th><th>Rx Freq[MHz]</th><th>Tx Freq[MHz]</th><th>Channel Name</th><th>Channel Type</th><th>Band Width</th><th>TX Power</th><th>RX CTCSS/DCS</th><th>TX CTCSS/DCS</th><th>Operation</th>';
  const f5 = (n: number) => (n ? n.toFixed(5) : '');
  const so = (list: [number, string][], v: number, dis: boolean, cls: string) => `<select class="${cls}"${dis ? ' disabled' : ''}>${list.map(([x, l]) => `<option value="${x}"${x === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const row = (slot: number, label: string) => {
    const c = v3RowCh(slot); const sel = slot === v3Slot; const vfo = slot < 0;
    if (sel) {   // inline editors (OEM OnClickRow)
      const dig = c ? c.modeCode === 1 : true; const dis = !c;
      return `<tr data-s="${slot}" class="sel v3edit"><td class="num">${label}</td>
        <td><input class="ie-rx" value="${c ? f5(c.rxMHz) : ''}" style="width:92px"></td>
        <td><input class="ie-tx" value="${c ? f5(c.txMHz) : ''}" style="width:92px"${dis ? ' disabled' : ''}></td>
        <td><input class="ie-name" maxlength="12" value="${esc(c?.name ?? '')}" style="width:100px"${dis || vfo ? ' disabled' : ''}></td>
        <td>${so([[0, 'Analog'], [1, 'Digital']], c?.modeCode ?? 1, dis, 'ie-mode')}</td>
        <td>${so(BWS, c?.bwCode ?? 1, dis || dig, 'ie-bw')}</td>
        <td>${so(PWS, c?.pwCode ?? 3, dis || !!c?.powerFixed, 'ie-pw')}</td>
        <td><select class="ie-rxt"${dis || dig ? ' disabled' : ''}>${v3ToneOptions(c?.rxTone ?? { type: 'off' })}</select></td>
        <td><select class="ie-txt"${dis || dig ? ' disabled' : ''}>${v3ToneOptions(c?.txTone ?? { type: 'off' })}</select></td>
        <td class="pencil" title="Edit">✎</td></tr>`;
    }
    if (!c) return `<tr data-s="${slot}"><td class="num">${label}</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td class="pencil" title="Edit">✎</td></tr>`;
    const dig = c.modeCode === 1;
    return `<tr data-s="${slot}"><td class="num">${label}</td><td class="num">${f5(c.rxMHz)}</td><td class="num">${f5(c.txMHz)}</td><td>${esc(c.name)}</td>
      <td>${dig ? 'Digital' : 'Analog'}</td><td>${esc(label2(BWS, c.bwCode))}</td><td>${esc(label2(PWS, c.pwCode))}</td>
      <td${dig ? ' class="muted"' : ''}>${esc(toneLabel(c.rxTone).replace(/^Off$/i, 'OFF'))}</td><td${dig ? ' class="muted"' : ''}>${esc(toneLabel(c.txTone).replace(/^Off$/i, 'OFF'))}</td><td class="pencil" title="Edit">✎</td></tr>`;   // OEM: digital rows show the tone greyed
  };
  const label2 = (l: [number, string][], v: number) => l.find(([x]) => x === v)?.[1] ?? String(v);
  const rows = [row(-1, 'VFOA'), row(-2, 'VFOB')];
  for (let n = 1; n <= V3_CH_SLOTS; n++) rows.push(row(n, String(n)));
  $('rows').innerHTML = rows.join('');
  const openSlot = (slot: number) => {
    if (slot < 0) { openV3VfoModal(slot === -1 ? 0 : 1); return; }
    const i = v3At(slot); if (i >= 0) openModal(i);
  };
  $('rows').querySelectorAll<HTMLTableRowElement>('tr[data-s]').forEach((tr) => {
    const slot = parseInt(tr.dataset.s!, 10);
    tr.addEventListener('click', (e) => { if (slot === v3Slot) return; if ((e.target as HTMLElement).classList.contains('pencil')) return; v3Slot = slot; selIdx = v3At(slot); renderGrid(); (document.querySelector('#rows tr.sel .ie-rx') as HTMLInputElement | null)?.focus(); });
    tr.addEventListener('dblclick', () => openSlot(slot));
    tr.querySelector('.pencil')!.addEventListener('click', (e) => { e.stopPropagation(); v3Slot = slot; selIdx = v3At(slot); openSlot(slot); });
  });
  const tr = document.querySelector<HTMLTableRowElement>('#rows tr.v3edit');
  if (tr) {
    const slot = v3Slot;
    const cur = () => v3RowCh(slot);
    const commit = (fn: (c: Channel) => void) => { const c = cur(); if (!c) return; fn(c); if (slot < 0) v3VfoDirty = true; channelsDirty = true; };
    tr.querySelector<HTMLInputElement>('.ie-rx')!.addEventListener('change', (e) => {
      const v = (e.target as HTMLInputElement).value.trim(); const f = parseFloat(v);
      const c = cur();
      if (!v) { if (c && slot > 0) v3Delete(false); else renderGrid(); return; }   // clearing Rx Freq = Delete (OEM)
      if (!Number.isFinite(f) || f <= 0) { renderGrid(); return; }
      if (c) { const tx = c.txMHz === c.rxMHz; commit((x) => { x.rxMHz = f; if (tx) x.txMHz = f; }); renderGrid(); }
      else if (slot > 0) { channels.push(v3NewChannel(slot, f)); v3Done(); }
    });
    tr.querySelector<HTMLInputElement>('.ie-tx')!.addEventListener('change', (e) => { const f = parseFloat((e.target as HTMLInputElement).value); if (Number.isFinite(f) && f > 0) commit((x) => { x.txMHz = f; }); renderGrid(); });
    tr.querySelector<HTMLInputElement>('.ie-name')!.addEventListener('change', (e) => commit((x) => { x.name = (e.target as HTMLInputElement).value.replace(/[^\x20-\x7e]/g, '').slice(0, 12); }));
    tr.querySelector<HTMLSelectElement>('.ie-mode')!.addEventListener('change', (e) => { commit((x) => { x.modeCode = parseInt((e.target as HTMLSelectElement).value, 10); }); renderGrid(); });
    tr.querySelector<HTMLSelectElement>('.ie-bw')!.addEventListener('change', (e) => commit((x) => { x.bwCode = parseInt((e.target as HTMLSelectElement).value, 10); }));
    tr.querySelector<HTMLSelectElement>('.ie-pw')!.addEventListener('change', (e) => commit((x) => { x.pwCode = parseInt((e.target as HTMLSelectElement).value, 10); }));
    tr.querySelector<HTMLSelectElement>('.ie-rxt')!.addEventListener('change', (e) => commit((x) => { x.rxTone = parseTone((e.target as HTMLSelectElement).value); }));
    tr.querySelector<HTMLSelectElement>('.ie-txt')!.addEventListener('change', (e) => commit((x) => { x.txTone = parseTone((e.target as HTMLSelectElement).value); }));
  }
  ($('v3ch-inscopy') as HTMLButtonElement).disabled = !v3Copy;
  updateToolbar();
}
// VFOA / VFOB open the same Channel Edit dialog on their record (Channel Name disabled, VFO Step Freq shown).
function openV3VfoModal(k: number) {
  const src = v3Vfos[k]; if (!src) { setStatus('idle', 'Read the radio first — the VFO channels come from the radio.'); return; }
  v3VfoModal = k; draftIdx = -1; pendingNewIdx = -1; draft = JSON.parse(JSON.stringify(src));
  $('mTitle').textContent = 'Channel Edit'; $('mBody').classList.add('v3m'); v1ModalChrome(0);
  const chk = (f: string, v: boolean) => `<span><input type="checkbox" data-f="${f}"${v ? ' checked' : ''}></span>`;
  $('mBody').innerHTML = v3ModalBody(draft!, chk);
  $('mBody').querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-f]').forEach((el) => el.addEventListener('input', () => onModalField(el)));
  dimModal(); $('mPrev').hidden = true; $('mNext').hidden = true;
  $('chModal').classList.add('show');
}
let v3VfoModal = -1;
$('v3ch-up').onclick = () => v3Move(-1);
$('v3ch-down').onclick = () => v3Move(1);
$('v3ch-ins').onclick = () => v3Insert(false);
$('v3ch-inscopy').onclick = () => v3Insert(true);
$('v3ch-del').onclick = () => v3Delete(false);
$('v3ch-delup').onclick = () => v3Delete(true);
$('v3ch-export').onclick = () => ($('tb-export') as HTMLButtonElement).onclick?.call($('tb-export') as HTMLButtonElement, new PointerEvent('click'));
$('v3ch-import').onclick = () => ($('tb-import') as HTMLButtonElement).onclick?.call($('tb-import') as HTMLButtonElement, new PointerEvent('click'));
document.addEventListener('keydown', (e) => {   // OEM hotkeys on the Channel List: Ctrl+C copies the current channel, Ctrl+V pastes
  if (!(e.ctrlKey || e.metaKey) || currentRadioModel() !== 'v3' || v1Mode) return;
  const view = document.getElementById('view-channels'); if (!view || view.hidden || !view.offsetParent) return;
  const t = e.target as HTMLElement; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && (t as HTMLInputElement).selectionStart !== (t as HTMLInputElement).selectionEnd) return;
  const k = e.key.toLowerCase();
  if (k === 'c') { const c = v3RowCh(v3Slot); if (c) { v3Copy = JSON.parse(JSON.stringify(c)); ($('v3ch-inscopy') as HTMLButtonElement).disabled = false; e.preventDefault(); } }
  else if (k === 'v') { if (v3Copy) { v3Paste(); e.preventDefault(); } }
});

function select(i: number) {
  selIdx = i;
  $('rows').querySelectorAll<HTMLElement>('tr[data-i]').forEach((tr) => tr.classList.toggle('sel', tr.dataset.i === String(i)));
  updateToolbar();
}

// ── Motorola XPR 6550 (MOTOTRBO) — editable channel editor + zones + contacts ──
// Decoded/encoded by src/codeplug/mototrbo.ts (byte-validated vs his real 42-channel radio read).
// Channels are fully editable; ⬆ Write sends them back over the ISH link (HW-proven, backed up + verified).
const TRBO_BW: Record<number, string> = { 50: '12.5', 80: '20', 100: '25' };
// Resolve a channel list ref ([type][id], 0 = None) to the target list's name via its array (keyed by itemId).
function trboRefName(ref: any, arr: Array<{ itemId: number; name?: string }>): string {
  const r = (ref ?? 0) >>> 0; if (!r) return 'None';
  const id = r & 0xffff; const x = arr.find((a) => a.itemId === id);
  return x ? (x.name || '#' + id) : '#' + id;
}
// OEM Channel Pool / zone member wide grid (IMG_0415 / IMG_0417) — the data columns after Channel Name.
const TRBO_ZONE_COLS = ['Channel', 'Channel Bandwidth (kHz)', 'Scan List', 'Scan/Roam List', 'Auto Scan', 'Color Code', 'Repeater/Time Slot', 'Allow Talkaround', 'Site List', 'Capacity Plus Voice List', 'Capacity Plus Data List'];
// OEM zone / Channel Pool grid (IMG_0415/0417) = EDITABLE in place: Position | Channel Name | Bandwidth | Scan List |
// Scan/Roam List | Auto Scan | Color Code | Repeater/Time Slot | Allow Talkaround | Site List | Cap+ Voice | Cap+ Data.
// Columns that don't apply to a channel's type show "N/A" (as the OEM does). Every control carries data-tf + data-zrec
// and goes through trboApplyField → the SAME coercion + write path as the Channel editor.
const TRBO_ZONE_EDIT_COLS = ['Position', 'Channel Name', 'Channel Bandwidth (kHz)', 'Scan List', 'Scan/Roam List', 'Auto Scan', 'Color Code', 'Repeater/Time Slot', 'Allow Talkaround', 'Site List', 'Capacity Plus Voice List', 'Capacity Plus Data List'];
// OEM grid row-header column: ▶ marks the current row; the first row is current when the screen opens.
// Adds the column if the grid doesn't have one; clicking/focusing any cell moves the marker.
function trboRowSelect(table: HTMLTableElement | null | undefined, icon = ''): void {
  if (!table) return;
  // Ensure the header AND every body row carry the row-header cell (re-renders replace the body but keep the header).
  const headRow = table.querySelector('thead tr');
  if (headRow && !headRow.firstElementChild?.classList.contains('trbo-rowsel')) { const th = document.createElement('th'); th.className = 'trbo-rowsel'; headRow.prepend(th); }
  table.querySelectorAll('tbody tr').forEach((tr) => {
    if (tr.firstElementChild?.classList.contains('trbo-rowsel')) return;
    const first = tr.firstElementChild as HTMLTableCellElement | null;
    if (first && first.colSpan > 1 && tr.children.length === 1) { first.colSpan += 1; return; }
    const td = document.createElement('td'); td.className = 'trbo-rowsel'; tr.prepend(td);
  });
  const rows = Array.from(table.querySelectorAll<HTMLTableRowElement>('tbody tr')).filter((tr) => tr.firstElementChild?.classList.contains('trbo-rowsel'));
  // OEM row header = ▶ on the current row + the row's type icon.
  const cell = (on: boolean, tr?: HTMLTableRowElement) => { const ic = tr?.dataset.ic ?? icon; return `<span class="rs-mk">${on ? '▶' : ''}</span>${ic ? `<span class="rs-ic">${ic}</span>` : ''}`; };
  const isOn = (tr: HTMLTableRowElement) => tr.classList.contains('sel') || (tr.firstElementChild?.textContent ?? '').startsWith('▶');
  let cur = rows.find(isOn) ?? rows[0];
  const mark = (c: HTMLTableRowElement) => { cur = c; rows.forEach((tr) => { (tr.firstElementChild as HTMLElement).innerHTML = cell(tr === c, tr); tr.classList.toggle('sel', tr === c); }); };
  if (cur) mark(cur);
  rows.forEach((tr) => { tr.addEventListener('click', () => mark(tr)); tr.addEventListener('focusin', () => mark(tr)); });
}
// OEM leading grid column = the channel-type icon (analog / digital / Capacity Plus), no header text.
function trboChGlyph(c: any): string { return !c ? '' : TRBO_CAPPLUS_TYPES.has(c.channelType) ? '◎' : trboIsDigitalCh(c.channelType) ? '▣' : '∿'; }
function trboChIconCell(c: any): string {
  if (!c) return '<td></td>';
  const cap = TRBO_CAPPLUS_TYPES.has(c.channelType), dig = trboIsDigitalCh(c.channelType);
  const [g, t] = cap ? ['◎', 'Capacity Plus channel'] : dig ? ['▣', 'Digital channel'] : ['∿', 'Analog channel'];
  return `<td class="trbo-chicon" title="${t}">${g}</td>`;
}
function trboZoneEditCells(c: any): string {
  const na = '<td class="muted">N/A</td>';
  if (!c) return TRBO_ZONE_EDIT_COLS.slice(1).map(() => na).join('');
  const r = c.itemId; const dig = trboIsDigitalCh(c.channelType); const cap = TRBO_CAPPLUS_TYPES.has(c.channelType);
  const sel = (tf: string, o: [number, string][], v: number) => `<td><select data-tf="${tf}" data-zrec="${r}">${opts(o, v)}</select></td>`;
  const chk = (tf: string, v: boolean) => `<td style="text-align:center"><input type="checkbox" data-tf="${tf}" data-zrec="${r}"${v ? ' checked' : ''}></td>`;
  const listOpts = (src: Array<{ itemId: number; name: string }>, hdr: number): [number, string][] =>
    ([[0, 'None']] as [number, string][]).concat(src.filter((x) => x.itemId >= 0).map((x) => [(((hdr << 16) | (x.itemId & 0xffff)) >>> 0), x.name || '(unnamed)'] as [number, string]));
  return `<td><input type="text" maxlength="16" data-tf="name" data-zrec="${r}" value="${esc(c.name || '')}" style="width:120px"></td>`
    + (dig ? '<td class="num muted">12.5</td>' : sel('bandwidth', TRBO_BW_OPTS, c.bandwidth))
    + (dig ? na : sel('scanListRef', trboScanListRefOpts(c), (c.scanListRef ?? 0) >>> 0))
    + (dig ? sel('scanRoamRef', trboScanRoamRefOpts(c), trboScanRoamCur(c)) : na)
    + chk('autoScan', !!c.autoScan)
    + `<td><input type="number" min="0" max="15" step="1" data-tf="colorCode" data-zrec="${r}" value="${c.colorCode ?? 0}" style="width:56px"></td>`
    + (dig ? sel('timeslot', [[0, '1'], [1, '2']], c.timeslot ?? 0) : na)
    + chk('talkaround', !!c.talkaround)
    + (cap ? sel('siteListRef', listOpts(trboCapSites, 0x0f81), (c.siteListRef ?? 0) >>> 0) : na)
    + (cap ? sel('capVoiceRef', listOpts(trboCapVoice, 0x0fa7), (c.capVoiceRef ?? 0) >>> 0) : na)
    + (cap ? sel('capDataRef', listOpts(trboCapData, 0x0fa5), (c.capDataRef ?? 0) >>> 0) : na);
}
// OEM channel "Editable" rules (decompiled PCR.RadioFeatures.Constraints, Matrix family):
//   Auto Scan (CP_UTOSCANEN)    — off when the Scan/Roam List is None or a Roam list (AutoScan_O_Editable)
//   Allow Talkaround            — off when RX Only, or on a simplex channel (TX = RX) (AllowTalkaround_MatPar_edit/_edit)
//   Private Call Confirmed      — off when RX Only (AllowInterruption_Editable)
// Full OEM channel rule set (ConventionalPersonality_Internal/_External, Matrix family; added 2026-12-22 after the OEM-oracle
// write test showed the OEM "converting" values left in fields it greys). true = DISABLED. Rules that hinge on fields this radio
// doesn't have (CB channel, repeater voting, Capacity Max, satellite receiver, 6.25e DCDM) are not applicable to the XPR 6550.
function trboGenSetting(name: string): number {
  if (name in trboSettingsEdits) return Number(trboSettingsEdits[name]) || 0;
  const f = trboSettings.find((x) => x.name === name); return f ? Number(f.value) || 0 : 0;
}
function trboChRuleState(c: Record<string, any>): Record<string, boolean> {
  const rx = !!c.rxOnly, dig = trboIsDigitalCh(c.channelType);
  const scanOn = ((c.scanListRef ?? 0) >>> 0) !== 0;
  // FieldValueRelatedUtil.IsTxRxFieldsMatched_ParMat: TX side identical to RX side — frequency AND squelch type, TPL
  // frequency, DPL code and DPL invert (OEM .ctb: simplex GMRS 17-2 with RX 159.8 / TX 255.0 keeps Talkaround editable).
  const simplex = Math.abs((Number(c.rxMHz) || 0) - (Number(c.txMHz) || 0)) < 1e-7
    && (Number(c.rxSquelchTy) || 0) === (Number(c.txSquelchTy) || 0) && Math.abs((Number(c.rxToneHz) || 0) - (Number(c.txToneHz) || 0)) < 1e-6
    && (Number(c.rxDpl) || 0) === (Number(c.txDpl) || 0) && !!c.rxDplInvert === !!c.txDplInvert;
  const rxSig = ((c.rxSigSysRef ?? 0) >>> 0), rxSigQcii = (rxSig >>> 16) === 0x0f9e;   // MOTOTRBO_QCII_SYS_TYPE
  const txSq = Number(c.txSquelchTy) || 0, rxSq = Number(c.rxSquelchTy) || 0;      // 0 CSQ / 1 TPL / 2 DPL
  const gps = !!c.enhancedGps, obTrunk = dig && !!c.optionBoard && !!c.optionBoardTrunking;
  const gpsOn = trboGenSetting('GPS_GPSEN') !== 0, privType = trboPrivacyTypeCur();
  return {
    autoScan: !scanOn || obTrunk,                                     // AutoScan_O_Editable / AutoScan_Editable
    talkaround: rx || simplex || (dig && gps),                        // AllowTalkaround_edit / _MatPar_edit / _Mat_edit
    prvtClStPop: rx, allowInterrupt: rx, inCallCrit: rx,              // AllowInterruption_Editable
    txMHz: rx, txRefFreq: rx, tot: rx, power: rx, admit: rx,          // RefFrequency…MatPhoPar / TOT_sec / AdmitCriteria
    txSquelchTy: rx,                                                  // SquelchType_MatParPho_Editable
    totRekeyDelay: rx || (Number(c.tot) || 0) === 0,                  // TOTRekeyDelay_sec_Editable (TOT Infinite)
    tocEn: rx || txSq !== 2,                                          // DPLTurn_OffCode (TX squelch must be DPL)
    revBurst: rx || txSq !== 1,                                       // TPLReverseBurst (TX squelch must be TPL)
    vox: rx || (dig && !!c.allowInterrupt) || obTrunk,                // VOX_Editable / VOX_Edit
    loneWorker: true,                                                 // OEM: Applicable="Disabled" on every channel of this XPR 6550 (model-tiered)
    devMedData: rx || (dig && gps),                                   // DataCallConfirmed_Editable
    opOnTich: rx,                                                     // TXInterruptibleFrequencies_Editable
    contactRef: rx,                                                   // SignalingSystem_Editable (CP_UKPPERS)
    txSigSysRef: rx,                                                  // SignalingSystem_Editable (CP_TXSIGSYSIT: not on an RX-only channel)
    emSysRef: rx || obTrunk,                                          // EmergencySystem_Editable
    groupListRef: obTrunk, scanRoamRef: obTrunk,                      // GroupList_Editable / Scan_RoamList_edit
    emAlarmInd: obTrunk, emCallInd: obTrunk,                          // EmergencyAlarmIndication_Editable
    emAlarmAck: !c.emAlarmInd,                                        // EmergencyAlarmAck_Editable
    optionBoardTrunking: !c.optionBoard,                              // OptionBoardTrunking_Editable
    enhChannelAccess: rx || (Number(c.admit) || 0) === 0 || gps || obTrunk,   // EnhancedChannelAccess_Editable (Admit Always)
    enhancedGps: !gpsOn || obTrunk,                                   // EnhancedGPS_Editable (General ▸ GNSS off)
    gpsRevertRef: !gpsOn || obTrunk || c.arsEn === false,             // GPSRevert_Editable (GNSS on) ∧ Internal GPSRevert_Editable (CP_ARSPLUS ≠ DISABLED)
    rxSigSql: !rxSigQcii,                                             // SignalingSquelch_Mat_Editable (RX Signaling System must be Quik-Call II)
    plReqData: !dig && (rxSq === 0 || rxSig === 0),                   // PLforData_Utility (analog: RX squelch CSQ, or RX Signaling System = None (a prepend value) → off)
    voicePrivacy: privType === 0,                                     // Privacy_Editable (Privacy Type None)
    privacyAliasRef: !c.voicePrivacy || privType !== 2,               // PrivacyAlias_Editable (Enhanced only)
    intrptMsgDly: dig && !c.ipSiteConnect,                            // MessagingDelay_ms_Editable (IP Site Connect)
    unmuteRule: rxSq === 0,                                           // UnmuteRule_Editable (RX squelch CSQ)
  };
}
const TRBO_CH_NA_ANALOG = ['enhancedGps', 'opOnTich'];
const TRBO_CH_NA_DIGITAL = ['plReqData', 'rxSigSql'];
function trboApplyChRules(root: ParentNode, c: Record<string, any>, recSel = ''): void {
  const st = trboChRuleState(c);
  for (const [f, off] of Object.entries(st)) root.querySelectorAll<HTMLInputElement>(`[data-tf="${f}"]${recSel}`).forEach((el) => { el.disabled = off; });
  // Per-type Applicable="NA" in the OEM's own .ctb of this radio: these rows are not shown for that channel type.
  const na = trboIsDigitalCh(c.channelType) ? TRBO_CH_NA_DIGITAL : TRBO_CH_NA_ANALOG;
  for (const f of [...TRBO_CH_NA_ANALOG, ...TRBO_CH_NA_DIGITAL]) root.querySelectorAll<HTMLElement>(`[data-tf="${f}"]${recSel}`).forEach((el) => {
    const hide = na.includes(f); el.style.display = hide ? 'none' : '';
    const lab = el.previousElementSibling as HTMLElement | null; if (lab && lab.tagName === 'LABEL') lab.style.display = hide ? 'none' : '';
  });
  // TX tone / DPL controls: greyed by TX squelch type (existing data-sq logic) AND by RX Only (TPLFrequency_Hz_MatPar /
  // DPLCode_Octal…: transmit-side fields are not editable on an RX-only channel).
  const txSq = Number(c.txSquelchTy) || 0, rxSq = Number(c.rxSquelchTy) || 0;
  root.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-sq="tx-dpl"]${recSel}`).forEach((x) => { x.disabled = !!c.rxOnly || txSq !== 2; });
  root.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-sq="tx-tpl"]${recSel}`).forEach((x) => { x.disabled = !!c.rxOnly || txSq !== 1; });
  root.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-sq="rx-dpl"]${recSel}`).forEach((x) => { x.disabled = rxSq !== 2; });
  root.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-sq="rx-tpl"]${recSel}`).forEach((x) => { x.disabled = rxSq !== 1; });
}
// Wire in-place edits in a zone / pool grid: each control updates its channel exactly like the Channel editor does.
function wireTrboZoneEdits(root: HTMLElement): void {
  new Set(Array.from(root.querySelectorAll<HTMLElement>('[data-zrec]')).map((e) => e.dataset.zrec!)).forEach((r) => { const c = trboChByRec(Number(r)); if (c) trboApplyChRules(root, c, `[data-zrec="${r}"]`); });
  root.querySelectorAll<HTMLElement>('[data-zrec]').forEach((el) => {
    const evt = el instanceof HTMLInputElement && (el.type === 'text' || el.type === 'number') ? 'input' : 'change';
    el.addEventListener(evt, () => {
      const c = trboChByRec(Number(el.dataset.zrec)); if (!c) return;
      trboApplyField(c, el);
      trboMarkChEdited(c);
      trboApplyChRules(root, c, `[data-zrec="${el.dataset.zrec}"]`);
    });
    // Show the stored (clamped) value when the field is left, e.g. Color Code 99 → 15.
    if (el.dataset.tf === 'colorCode') el.addEventListener('change', () => { const c = trboChByRec(Number(el.dataset.zrec)); if (c) (el as HTMLInputElement).value = String(c.colorCode); });
  });
}
// Read-only cells for columns 2..11 of the OEM wide grid (every one a channel field, edited in the Channel editor).
function trboChWideCells(c: any): string {
  if (!c) return TRBO_ZONE_COLS.slice(1).map(() => '<td class="muted">—</td>').join('');
  const dig = trboIsDigitalCh(c.channelType);
  const bw = dig ? '12.5' : (TRBO_BW[c.bandwidth] ?? '—');
  // "Scan List" is the analog column; "Scan/Roam List" is the digital column (scan OR roam). One populated per type.
  const scanCol = dig ? '' : ((c.scanListRef >>> 0) ? trboRefName(c.scanListRef, trboScanLists) : 'None');
  const scanRoamCol = dig ? ((c.roamListRef >>> 0) ? trboRefName(c.roamListRef, trboRoam) : ((c.scanListRef >>> 0) ? trboRefName(c.scanListRef, trboScanLists) : 'None')) : '';
  const cc = dig ? String(c.colorCode ?? 0) : '—';
  const ts = dig ? String((c.timeslot ?? 0) + 1) : '—';
  return `<td class="num muted">${bw}</td>`
    + `<td class="muted">${esc(scanCol)}</td>`
    + `<td class="muted">${esc(scanRoamCol)}</td>`
    + `<td class="muted" style="text-align:center">${c.autoScan ? '✓' : '—'}</td>`
    + `<td class="num muted">${cc}</td>`
    + `<td class="num muted">${ts}</td>`
    + `<td class="muted" style="text-align:center">${c.talkaround ? '✓' : '—'}</td>`
    + `<td class="muted">${esc(trboRefName(c.siteListRef, trboCapSites))}</td>`
    + `<td class="muted">${esc(trboRefName(c.capVoiceRef, trboCapVoice))}</td>`
    + `<td class="muted">${esc(trboRefName(c.capDataRef, trboCapData))}</td>`;
}
let trboChannels: Array<Record<string, any>> = [];
let trboContacts: Array<{ itemId: number; kind: string; name: string; callId: number; callType: number; anType?: number; mdcSysRef?: number; revertRef?: number; callFormat?: number; stripTones?: boolean; toneA?: number; toneB?: number; qciiSysRef?: number; ringType?: number; routeType?: number; callRxTone?: boolean; txMsgAlertTone?: number; phoneNumber?: string }> = [];
let trboMdcSystems: Array<{ itemId: number; name: string }> = [];
let trboQciiSystems: Array<{ itemId: number; name: string }> = [];
let trboTelemetry: Array<{ itemId: number; feature: string; desc: string; ioConfig: number; mode: number; pulseMs: number; targetVio: number; channelRef: number; callRef: number; textRef: number }> = [];
let trboTelemetryDirty = false;
let trboPrivacyKeys: Array<{ itemId: number; keyId: number; key: string; name: string; redacted?: boolean }> = [];
// Restricted Access to System (RAS) key table — READ-ONLY display (RAS is Available-for-Purchase; see renderTrboSecurity).
let trboRasKeys: Array<{ itemId: number; keyId: number; key: string; name: string; redacted?: boolean }> = [];
// Security screen: working copy of the Enhanced-Privacy (ARC4) key table + its dirty flag + selected row.
let trboPrivacyEdit: Array<{ itemId: number; keyId: number; key: string; name: string; redacted?: boolean }> = [];
let trboPrivacyDirty = false;
let trboPrivacySel = -1;
// MOTOTRBO context help parsed from the user's installed OEM CPS (loaded once; empty if not installed).
let trboHelp: Record<string, { title: string; description: string; options?: Array<{ label: string; description: string }>; notes?: string[] }> = {};
let trboHelpFound = false;
let trboHelpLoaded = false;
let trboContactSel = -1;        // selected contact row index
let trboContactsDirty = false;
let trboNewContactSeq = -1;     // temp itemId for not-yet-written contacts
let trboZones: Array<{ itemId: number; name: string; zoneIndex: number; zoneType: number; isPool?: boolean; channelNumbers?: number[] }> = [];
// The radio's feature entitlements (from FEAT_DESCR) — used to gate Cap+/Roam nodes like the OEM CPS does.
let trboFeatures: Record<string, boolean> | null = null;
// Last device-info payload (for the Reports modal). Set by renderTrboInfo, cleared on radio reset.
let trboLastInfo: { model?: string; channelCount?: number; radioName?: string; radioId?: number; language?: string; deviceInfo?: TrboDeviceInfo } | null = null;
// Editable per-zone membership by stable record id (zone itemId -> record ids). Built on read.
let trboZoneMembers: Record<number, number[]> = {};
let trboZonesDirty = false;
let trboZoneSelIdx = -1;      // selected zone row index (into trboZones)
let trboNewZoneSeq = -1;      // temp itemId for not-yet-written zones (decrements per add)
let trboScanLists: Array<{ itemId: number; name: string; memberCount: number; priority1: number; priority2: number; designatedTx?: number; memberRefs?: number[]; plType?: number; talkback?: boolean; channelMarker?: boolean; signalingHoldMs?: number; prioritySampleMs?: number }> = [];
let trboRxGroups: Array<{ itemId: number; name: string; memberCount: number; memberRefs?: number[] }> = [];
// Capacity Plus RX group lists (CAPPLUS_RX_TG_LIST) — READ-ONLY display for the OEM "RX Group Lists ▸ Capacity
// Plus" node. Members are Capacity Plus contacts. Not routed through the digital-RX write path.
let trboCapRxGroups: Array<{ itemId: number; name: string; memberCount: number; memberRefs?: number[] }> = [];
// Editable list state (RX groups + scan lists). members held as RECORD ITEM-IDS (not display #).
let trboRxMembers: Record<number, number[]> = {};   // rxgroup itemId -> contact itemIds
let trboCapRxMembers: Record<number, number[]> = {}; // Cap+ rxgroup itemId -> Cap+ contact itemIds
let trboCapRxSel = -1, trboNewCapRxSeq = -1;
let trboScMembers: Record<number, number[]> = {};   // scan itemId -> channel record itemIds
let trboScPri: Record<number, { p1: number; p2: number; dtx: number }> = {};  // scan itemId -> priority channel itemIds (-1=None)
let trboListsDirty = false;
let trboRxSel = -1, trboScSel = -1;
let trboNewRxSeq = -1, trboNewScSeq = -1;
let trboSettings: Array<{ name: string; label: string; ftype: string; lov?: string; value: number | string; min?: number; max?: number; step?: number }> = [];
let trboOneTouch: Array<{ slot: number; callMode: number; callType: number; contactRef: number; textRef: number; channelRef?: number }> = [];
let trboProgramKeys: Array<{ key: number; mode: number; contactRef: number }> = [];
let trboOneTouchEdit: Array<{ slot: number; callMode: number; callType: number; contactRef: number; textRef: number; channelRef?: number }> = [];
let trboProgramKeyEdit: Array<{ key: number; mode: number; contactRef: number }> = [];
let trboBtnListsDirty = false;   // One Touch Access + Number Key Quick Contact (Buttons page) edits
let trboQuickText: string[] = [];
let trboQuickTextEdit: string[] = [];   // editable buffer for the Text Messages screen
let trboQuickTextDirty = false;
let trboNetwork: Array<{ name: string; label: string; kind: 'u8' | 'u16' | 'ip' | 'enum'; editable: boolean; min?: number; max?: number; value: number | string; options?: [number, string][] }> = [];
const trboNetworkEdits: Record<string, number | string> = {};
let trboMenu: Array<{ name: string; label: string; ftype: string; value: number | string }> = [];
const trboMenuEdits: Record<string, number | string> = {};
let trboAccessories: TrboSettingRow[] = [];
const trboAccessoryEdits: Record<string, number | string> = {};
let trboControls: TrboSettingRow[] = [];
const trboControlEdits: Record<string, number | string> = {};
let trboScan: TrboSettingRow[] = [];
const trboScanEdits: Record<string, number | string> = {};
let trboDigSig: TrboSettingRow[] = [];
const trboDigSigEdits: Record<string, number | string> = {};
let trboDigEmer: TrboSettingRow[] = [];
let trboCapPlus: TrboSettingRow[] = [];
const trboDigEmerEdits: Record<string, number | string> = {};
// Multi-system Digital Emergency (like MDC/QCII) + pending signaling-system add/delete ops (sent with the next Write).
let trboDigEmerSystemList: TrboSystem[] = [];
let trboPhoneSystemList: Array<{ itemId: number; name: string }> = [];
let trboDigEmerSel = 0;
const trboDigEmerEditsBy: Record<number, Record<string, number | string>> = {};
type TrboSysKind = 'mdc' | 'qcii' | 'digemer';
let trboSysOps: { adds: Array<{ kind: TrboSysKind; name: string; tmp: number }>; dels: Array<{ kind: TrboSysKind; itemId: number }> } = { adds: [], dels: [] };
let trboSysTmp = -1;
const trboCapPlusEdits: Record<string, number | string> = {};
let trboQcii: TrboSettingRow[] = [];
const trboQciiEdits: Record<string, number | string> = {};
let trboMdcSys: TrboSettingRow[] = [];
const trboMdcSysEdits: Record<string, number | string> = {};
// Multi-system (XPR6550 allows multiple MDC / Quik-Call II systems). Each entry = { itemId, name, settings }.
// trboQcii / trboMdcSys above remain = the SELECTED system's settings (so the shared render + write-summary
// stay unchanged). Edits are tracked per-system in …EditsBy, keyed by the system's itemId.
type TrboSystem = { itemId: number; name: string; settings: TrboSettingRow[] };
let trboQciiSystemList: TrboSystem[] = [];
let trboMdcSystemList: TrboSystem[] = [];
let trboQciiSel = 0;
let trboMdcSysSel = 0;
const trboQciiEditsBy: Record<number, Record<string, number | string>> = {};
const trboMdcSysEditsBy: Record<number, Record<string, number | string>> = {};
let trboPhone: TrboSettingRow[] = [];
const trboPhoneEdits: Record<string, number | string> = {};
// Capacity Plus Voice/Data channel lists + Sites table + Roam lists — fully editable. Write path reuses the
// same HW-proven list machinery as scan/RX-group lists (applyListEdits/applyListName/rebuildListMembers +
// rebuildSiteList), byte-validated against his real codeplug. Member arrays are keyed by list itemId (a new,
// unwritten list uses a negative placeholder id, like scan/RX groups) and hold channel/list itemIds.
let trboCapVoice: Array<{ itemId: number; name: string; memberCount?: number; memberRefs?: number[] }> = [];
let trboCapData: Array<{ itemId: number; name: string; memberCount?: number; memberRefs?: number[] }> = [];
let trboCapSites: Array<{ itemId: number; name: string; rssi?: number; sites: Array<{ itemId: number; name: string; siteId: number; voiceRef?: number; dataRef?: number; rxGroupRef?: number; voiceName?: string; dataName?: string; rxGroupName?: string }> }> = [];
let trboRoam: Array<{ itemId: number; name: string; memberCount?: number; memberRefs?: number[]; rssi?: number; rssiRaw?: number }> = [];
let trboCvMembers: Record<number, number[]> = {};   // capVoice list itemId -> channel itemIds
let trboCdMembers: Record<number, number[]> = {};   // capData list itemId -> channel itemIds
let trboRmMembers: Record<number, number[]> = {};   // roam list itemId -> channel itemIds
let trboRmRssi: Record<number, number> = {};        // roam/site list itemId -> RSSI threshold (dBm)
let trboNewCapSeq = -1;                              // negative placeholder ids for newly added lists/sites
let trboFileMode = false;                            // true when the current codeplug came from a .ctb file (no live ISH base → add/delete gated, like .rdt)
const trboSettingsEdits: Record<string, number | string> = {};
let trboDirty = false;
let trboSelIdx = -1;   // selected MOTOTRBO channel row (for add/dup/delete)
let trboToolbarVisible = true;   // MOTOTRBO View ▸ Tool Bar toggle (icon toolbar shown by default)
// Enum option lists for General Settings dropdowns (from RC_*_Lov via GENSET_ENUMS at build).
// GPIO Physical Pins — per-pin Feature (FS) visible option lists + codes (from the decrypted Matrix _Lov enums
// + OEM help _PORT subset) and Active Level. Pins #4/#12 expose Multi-Button PTT; Pin #9 does not.
const TRBO_SETTING_ENUMS: Record<string, [number, string][]> = {
  // GPIO Feature lists = the OEM's own per-pin choices for THIS radio: ModelTiering GPIO ValueList/ValueListIsVisible +
  // MinimalOptions evaluated with the radio's real tokens (model number → ae_NEOD Neo Display, codeplug 13.02, CFS features).
  // On Neo Display the OEM offers only Unassigned / Telemetry VIO 1-3 / Generic Input 1-3 / Generic Output 1-3 (no Multi-Button PTT).
  AC_GPIO1FS: [[0, 'Unassigned'], [41, 'Telemetry VIO 1'], [42, 'Telemetry VIO 2'], [43, 'Telemetry VIO 3'], [46, 'Generic Input 1'], [47, 'Generic Input 2'], [48, 'Generic Input 3'], [52, 'Generic Output 1'], [53, 'Generic Output 2'], [54, 'Generic Output 3']],
  AC_GPIO3FS: [[0, 'Unassigned'], [41, 'Telemetry VIO 1'], [42, 'Telemetry VIO 2'], [43, 'Telemetry VIO 3'], [46, 'Generic Input 1'], [47, 'Generic Input 2'], [48, 'Generic Input 3'], [52, 'Generic Output 1'], [53, 'Generic Output 2'], [54, 'Generic Output 3']],
  AC_GPIO4FS: [[0, 'Unassigned'], [41, 'Telemetry VIO 1'], [42, 'Telemetry VIO 2'], [43, 'Telemetry VIO 3'], [46, 'Generic Input 1'], [47, 'Generic Input 2'], [48, 'Generic Input 3'], [52, 'Generic Output 1'], [53, 'Generic Output 2'], [54, 'Generic Output 3']],
  AC_GPIO_AL: [[0, 'Low'], [1, 'High']],
  RC_MICSELRULE: [[0, 'Default'], [1, 'Mic Follows PTT'], [2, 'External PTT Only']],
  RC_VOXSENT: [[1, 'Level 1 - High'], [2, 'Level 2'], [3, 'Level 3'], [4, 'Level 4'], [5, 'Level 5'], [6, 'Level 6 - Low']],   // OEM RC_VOXSENT_Lov (6 levels; 1 = most sensitive)
  RC_ACTMICSRC: [[0, 'Accessory Mic'], [2, 'Internal Mic']],   // OEM tiering hides Front Accessory Mic on Neo Display (ae_NEOD)
  RC_OORIND: [[0, 'Disabled'], [1, 'Alert Only'], [2, 'Display Only'], [3, 'Alert + Display']],
  RC_CODEPLUGPASSWORDPOLICY: [[0, 'None'], [1, 'Basic'], [2, 'Enhanced']],
  CR_MONTYPE: [[0, 'Open Squelch'], [1, 'Silent']],
  DESS_EMGCYALRMTYPE_Lov: [[0, 'Disabled'], [1, 'Regular'], [2, 'Silent'], [3, 'Silent w/ Voice']],
  DESS_EMALRTSEL_Lov: [[0, 'Emergency Alarm'], [1, 'Emergency Alarm w/ Call'], [2, 'Emergency Alarm w/ Voice To Follow']],
  RC_PRVCYSVCTP_Lov: [[0, 'None'], [1, 'Basic'], [2, 'Enhanced']],
  RC_QCIIBASICSELCALL_Lov: [[0, 'Always'], [1, 'Pre']],
  // Talk Permit Tone (RC_GUITPT) — composite of RC_TPTEN (digital) + RC_ANLGTPTEN (analog); values from the
  // decompiled RC_GUITPT_Lov (NONE=0/DIGITALCHOICE=1/ANALOGCHOICE=2/ANALOGANDDIGITAL=3). Labels: tokens + OEM help.
  RC_GUITPT_Lov: [[0, 'None'], [1, 'Digital'], [2, 'Analog'], [3, 'Analog and Digital']],
  // Quik-Call II (QCII) System — call/sidetone type lists (from QCIISYS_*_Lov decompiled consts).
  QCIISYS_CALLTYPE_Lov: [[0, 'None'], [1, 'Call Alert'], [2, 'Call Alert with Voice'], [3, 'Selective Call']],
  QCIISYS_PTTSTTYPE_Lov: [[0, 'None'], [1, 'Short'], [2, 'Long']],
  // Call Format — values from QCIISYS_FORMATTYPE_Lov consts (0-9); labels verbatim from the OEM
  // help_en-us.xml <option> tags (the slash notation the CPS dropdown shows). Never guessed.
  QCIISYS_FORMATTYPE_Lov: [[0, 'A-B'], [1, 'A-B/A-C'], [2, 'A-B/C-B'], [3, 'A-B/Long B'], [4, 'A-B/Long C'], [5, 'A-B/A-C/Long C'], [6, 'A-B/Long B/Long C'], [7, 'A-B/A-C/Long B/Long C'], [8, 'A-B/A-D/C-D'], [9, 'A-B/C-D']],
  // Auto Reset Timer Type — values from QCIISYS_ARTIMERTYPE_Lov consts; labels verbatim from the OEM
  // "Auto Reset Timer Type (Quik-Call II System)" help topic (keeping Motorola's own "Overide" spelling).
  QCIISYS_ARTIMERTYPE_Lov: [[0, 'None'], [1, 'Manual'], [2, 'Auto-Reset w/ Carrier Overide'], [3, 'Auto-Reset w/o Carrier Overide']],
  // MDC (MDC-1200) System — from MDCSYS_*_Lov decompiled consts. EMGCYATYPE/EMGCYTYPE share the DESS codes.
  MDCSYS_PTTIDTYPE_Lov: [[0, 'None'], [1, 'Pre Only'], [2, 'Post Only'], [3, 'Pre and Post']],
  MDCSYS_PTTSTTYPE_Lov: [[0, 'None'], [1, 'Short'], [2, 'Long']],
  MDCSYS_DOSCRTTYPE_Lov: [[0, '1200 Hz or 1800 Hz'], [1, '1200 Hz and 1800 Hz']],
  MDCSYS_EMGCYATYPE_Lov: [[0, 'Disabled'], [1, 'Regular'], [2, 'Silent'], [3, 'Silent w/ Voice']],
  MDCSYS_EMGCYTYPE_Lov: [[0, 'Emergency Alarm'], [1, 'Emergency Alarm w/ Call']],   // OEM tiering hides "w/ Voice To Follow" on a_MATRIX
  // Cable Type — single-connector portable subset (MBPTT a_MATRIX-hidden; DEFAULT subscriber-hidden;
  // FRONT/REAR = mobile dual-connector). Values + labels from ACCY_3RDPPCBLMD_Lov + RFResources.
  ACCY_3RDPPCBLMD: [[0, 'Motorola Solutions'], [1, 'PC & Audio'], [2, 'Data Accessory'], [3, 'Telemetry'], [4, 'Generic']],
  // Control-Buttons per-button feature lists (CBP_*BTN{SHORT,LONG}, filtered to his a_MATRIX radio).
  ...BUTTON_ENUMS,
};

// Enum option lists for the editor (values byte-validated vs CP_*_Lov; see mototrbo_tables.ts).
const TRBO_TYPE_OPTS: [number, string][] = [
  // OEM CP_PERSTYPE choices on this portable (ModelTiering: Linked Cap+ Voice/Data are hidden on ae_SUBSCRIBER; labels = OEM RFResources).
  [0, 'Analog'], [1, 'Digital'],
  [2, 'Capacity Plus Personality'], [3, 'Capacity Plus Voice'], [4, 'Capacity Plus Data'],
  [6, 'Capacity Plus Personality (Linked)'],
];
// Capacity Plus personality codes (CP_PERSTYPE) — digital-family; these show the Cap+ channel fields.
const TRBO_CAPPLUS_TYPES = new Set([2, 3, 4, 6, 7, 8]);
// A channel is "digital" (shows the DMR fields/columns) when Digital or any Capacity Plus personality.
const trboIsDigitalCh = (ct: number): boolean => ct === 1 || TRBO_CAPPLUS_TYPES.has(ct);
const trboTypeLabel = (ct: number): string => (TRBO_TYPE_OPTS.find((o) => o[0] === ct)?.[1]) ?? (ct === 0 ? 'Analog' : 'Digital');
// CP_CAPPLUSBEACONINTERVAL: raw 0-10 × 480 = ms (max 4800). Value = the ms (display).
const TRBO_CAPPLUS_BEACON_OPTS: [number, string][] = Array.from({ length: 11 }, (_, i) => [i * 480, String(i * 480)]);
// CP_CAPPLUSPREFLEV_Lov: ID0..ID10 = 0..10.
const TRBO_CAPPLUS_PREFLEV_OPTS: [number, string][] = Array.from({ length: 11 }, (_, i) => [i, `ID${i}`]);
const TRBO_BW_OPTS: [number, string][] = [[50, '12.5'], [80, '20'], [100, '25']];   // OEM labels (the field label carries "(kHz)")
const TRBO_PWR_OPTS: [number, string][] = [[0, 'Low'], [1, 'High']];
const TRBO_ADMIT_OPTS: [number, string][] = [[0, 'Always'], [1, 'Correct PL / Color Code'], [2, 'Channel Free'], [3, 'Color Code Free']];
const TRBO_SQ_OPTS: [number, string][] = [[0, 'CSQ'], [1, 'TPL'], [2, 'DPL']];   // CP_XSQCHTY/CP_TXSQCHTY — exact OEM labels
const TRBO_RAW_REF = 0x100000000;                 // must equal RAW_REF in codeplug/mototrbo.ts
const TRBO_SELECTED_RAW = TRBO_RAW_REF + 0x0000ffff; // OEM "Selected" (SP_PR2MEM SELECTED 65535 / SP_DSGTXMEM SELECTED)
const trboRawRefLabel = (v: number) => (v === TRBO_SELECTED_RAW ? 'Selected' : `(special ref 0x${(v - TRBO_RAW_REF).toString(16).padStart(8, '0')} — kept as-is)`);
// TPL Code list = EXACTLY the OEM CP_RXTPLCODE_Lov / CP_TXTPLCODE_Lov (PCR.RadioFeatures.Consts): ID_BLANK + 42
// codes, stored value = tone in 0.1 Hz. Tones with NO code (159.8, 165.5, 171.3, 177.3, 183.5, 189.9, 196.6, 199.5)
// are not in the OEM code list — when one is selected the OEM shows the code box BLANK. Both dropdowns edit the
// same stored tone field. (Was an industry table missing 8Z/9Z/0Z and padded with raw frequencies — audit 2026-12-19.)
const TRBO_PL_CODE: Record<string, string> = {
  '67.0': 'XZ', '69.3': 'WZ', '71.9': 'XA', '74.4': 'WA', '77.0': 'XB', '79.7': 'WB', '82.5': 'YZ',
  '85.4': 'YA', '88.5': 'YB', '91.5': 'ZZ', '94.8': 'ZA', '97.4': 'ZB', '100.0': '1Z', '103.5': '1A',
  '107.2': '1B', '110.9': '2Z', '114.8': '2A', '118.8': '2B', '123.0': '3Z', '127.3': '3A', '131.8': '3B',
  '136.5': '4Z', '141.3': '4A', '146.2': '4B', '151.4': '5Z', '156.7': '5A', '162.2': '5B', '167.9': '6Z',
  '173.8': '6A', '179.9': '6B', '186.2': '7Z', '192.8': '7A', '203.5': 'M1', '206.5': '8Z', '210.7': 'M2',
  '218.1': 'M3', '225.7': 'M4', '229.1': '9Z', '233.6': 'M5', '241.8': 'M6', '250.3': 'M7', '254.1': '0Z',
};
// DPL Code list = EXACTLY the OEM CP_RXDPLCDINDEX_Lov / CP_TXDPLCDINDEX_Lov (83 codes), shown 3-digit like the OEM
// ("023"). Stored as the octal digits read as a number (23 = 023). A code on the radio outside the list is kept + shown.
const TRBO_DPL_CODES = [23, 25, 26, 31, 32, 43, 47, 51, 54, 65, 71, 72, 73, 74, 114, 115, 116, 125, 131, 132, 134, 143, 152, 155, 156, 162, 165, 172, 174, 205, 223, 226, 243, 244, 245, 251, 261, 263, 265, 271, 306, 311, 315, 331, 343, 346, 351, 364, 365, 371, 411, 412, 413, 423, 431, 432, 445, 464, 465, 466, 503, 506, 516, 532, 546, 565, 606, 612, 624, 627, 631, 632, 654, 662, 664, 703, 712, 723, 731, 732, 734, 743, 754];
function trboDplOpts(sel: number): string {
  const pad = (n: number) => String(n).padStart(3, '0');
  const extra = sel && !TRBO_DPL_CODES.includes(sel) ? `<option value="${sel}" selected>${pad(sel)}</option>` : '';
  return extra + TRBO_DPL_CODES.map((n) => `<option value="${n}"${n === sel ? ' selected' : ''}>${pad(n)}</option>`).join('');
}
function trboTplCodeOpts(selHz: number): string {
  const selKey = selHz ? selHz.toFixed(1) : '';
  let h = '';
  // A selected tone with no OEM code → the code box shows blank (keeps the tone; picking a code changes it).
  if (selHz && !TRBO_PL_CODE[selKey]) h += `<option value="${selHz}" selected></option>`;
  h += `<option value="0"${!selHz ? ' selected' : ''}>None</option>`;
  for (const [key, code] of Object.entries(TRBO_PL_CODE)) {
    const hz = Number(key);
    h += `<option value="${hz}"${selKey === key ? ' selected' : ''}>${code}</option>`;
  }
  return h;
}
const TRBO_SLOT_OPTS: [number, string][] = [[0, 'Slot 1'], [1, 'Slot 2']];
const TRBO_CC_OPTS: [number, string][] = Array.from({ length: 16 }, (_, i) => [i, String(i)] as [number, string]);
// Messaging Delay (CP_INTRPTMSGDLY): OEM FieldAttribute Min 60 / Max 510 / Step 30 ms; the radio stores the 4-bit step index
// (raw 0 = 60 ms … 15 = 510 ms). OEM-oracle audit 2026-12-22: Spare-05 raw 0 ⇔ OEM .ctb "60". Was shown as raw 0–15 "ms".
const TRBO_MSGDLY_OPTS: [number, string][] = Array.from({ length: 16 }, (_, i) => [i, String(60 + i * 30)]);
const TRBO_TOT_OPTS: [number, string][] = [[0, 'Infinite (off)'], ...Array.from({ length: 33 }, (_, i) => [(i + 1) * 15, `${(i + 1) * 15} s`] as [number, string])];
// TPL Frequency list = EXACTLY the OEM CP_RXTPLFREQINDEX_Lov / CP_TXTPLFREQINDEX_Lov: the 42 coded tones (same set as
// the TPL Code list). The 8 uncoded EIA tones (159.8 …199.5) are NOT offered by the OEM for this radio.
const TRBO_CTCSS: number[] = Object.keys(TRBO_PL_CODE).map(Number);
// Enum option lists (values from CP_*_Lov; labels/field set from FieldAttribute.PCR.ConventionalPersonality — the real CPS screen).
const TRBO_EMPHASIS_OPTS: [number, string][] = [[0, 'None'], [3, 'De & Pre']];   // OEM tiering hides De-/Pre-emphasis alone on a_MATRIX
const TRBO_AGC_OPTS: [number, string][] = [[0, 'Disabled'], [1, 'Standard'], [2, 'Enhanced']];
const TRBO_HCS_OPTS: [number, string][] = [[0, 'None'], [1, 'Companding']];   // OEM tiering: Flutter Fighter / HearClear hidden on Matrix UHF/VHF/350
const TRBO_INCALL_OPTS: [number, string][] = [[0, 'Always'], [1, 'Follow Admit Criteria'], [2, 'Transmitter Interrupt']];
const TRBO_SQLVL_OPTS: [number, string][] = Array.from({ length: 10 }, (_, i) => [i, String(i)] as [number, string]);
// Reference frequency (CP_RXREFFREQ/TXREFFREQ _Lov), Signaling Squelch, TPL Reverse Burst, IF Filter.
const TRBO_REFFREQ_OPTS: [number, string][] = [[0, 'Default'], [1, '8.4 MHz'], [2, '5.6 MHz']];   // OEM tiering: 4.2 / 3.36 MHz hidden on Matrix UHF B1/B2/800/900/350
const TRBO_SIGSQL_OPTS: [number, string][] = [[0, 'And'], [1, 'Or']];
const TRBO_REVBURST_OPTS: [number, string][] = [[0, 'None'], [1, 'Non-Standard'], [2, 'Standard']];
const TRBO_IFFILTER_OPTS: [number, string][] = [[0, 'Wide'], [1, 'Narrow']];
// CP_UNMUTETYPE "Unmute Rule" (0-2) + CP_TXCOMPUDPIPHEADEN "Compressed UDP Data Header" (Matrix
// 1-bit field → only None/MSI reachable; DMR Standard=2 needs a 2-bit field on newer families).
const TRBO_UNMUTE_OPTS: [number, string][] = [[0, 'Std Unmute, Mute'], [1, 'And Unmute, Mute'], [2, 'And Unmute, Or Mute']];
const TRBO_COMPUDP_OPTS: [number, string][] = [[0, 'None'], [1, 'MSI']];
// CP_MLTSTSLTEN "IP Site Connect Slot" (CP_MLTSTSLTEN_Lov).
const TRBO_IPSC_SLOT_OPTS: [number, string][] = [[0, 'None'], [1, 'Slot 1'], [2, 'Slot 2'], [3, 'Slot 1 and 2']];
const trboCtcssOpts = (cur: number): string =>
  // A tone already on the radio that isn't in the OEM list is shown (selected) so it's never silently changed.
  (cur && !TRBO_CTCSS.some((h) => Math.abs(h - cur) < 0.05) ? `<option value="${cur}" selected>${cur.toFixed(1)}</option>` : '') +
  `<option value="0"${!cur ? ' selected' : ''}>—</option>` +
  TRBO_CTCSS.map((h) => `<option value="${h}"${Math.abs(h - cur) < 0.05 ? ' selected' : ''}>${h.toFixed(1)}</option>`).join('');

function trboToneLabel(sqTy: number, toneHz: number, dpl: number, inv: boolean): string {
  if (sqTy === 1) return toneHz ? toneHz.toFixed(1) : '—';                       // TPL = CTCSS
  if (sqTy === 2) return dpl ? 'D' + String(dpl).padStart(3, '0') + (inv ? 'I' : 'N') : '—';  // DPL
  return '—';                                                                    // CSQ = carrier
}
function trboContactName(c: Record<string, any>): string {
  if (!trboIsDigitalCh(c.channelType)) return '';
  if (c.contactName) return String(c.contactName);
  return c.contactRef ? '#' + String(c.contactRef & 0xffff) : 'None';
}
// Channel TX Contact ref = Int32 [refType:2 BE][refId:2 BE]; 0xFBE = digital contact. 0 = None.
function trboContactRefOpts(c: Record<string, any>): [number, string][] {
  const list: [number, string][] = [[0, 'None']];
  for (const ct of trboContacts) if (ct.kind === 'digital') list.push([(((0x0fbe << 16) | ct.itemId) >>> 0), ct.name || '#' + ct.itemId]);
  const cur = (c.contactRef ?? 0) >>> 0;
  if (cur && !list.some(([v]) => v === cur)) list.push([cur, c.contactName || '#' + (cur & 0xffff)]);
  return list;
}
// Channel RX Group List ref = Int32 [refType:2 BE][refId:2 BE]; 0xFB5 = RX group list header. 0 = None.
function trboGroupListRefOpts(c: Record<string, any>): [number, string][] {
  const list: [number, string][] = [[0, 'None']];
  for (const g of trboRxGroups) list.push([(((0x0fb5 << 16) | g.itemId) >>> 0), g.name || '#' + g.itemId]);
  const cur = (c.groupListRef ?? 0) >>> 0;
  if (cur && !list.some(([v]) => v === cur)) list.push([cur, c.groupListName || '#' + (cur & 0xffff)]);
  return list;
}
// Channel Scan/Roam List ref = Int32 [refType:2 BE][refId:2 BE]; 0xFF1 = scan-list header. 0 = None.
function trboScanListRefOpts(c: Record<string, any>): [number, string][] {
  const list: [number, string][] = [[0, 'None']];
  for (const s of trboScanLists) list.push([(((0x0ff1 << 16) | s.itemId) >>> 0), s.name || '#' + s.itemId]);
  const cur = (c.scanListRef ?? 0) >>> 0;
  if (cur && !list.some(([v]) => v === cur)) list.push([cur, '#' + (cur & 0xffff)]);
  return list;
}
// Digital channel "Scan/Roam List" (OEM IMG_0429) = scan OR roam. A conventional channel stores TWO refs —
// CP_SCANPERSLISTIT (scan 0xFF1) and CP_STSRCHLSTIT (roam 0xFAA) — mutually exclusive; the single OEM dropdown
// lists both. Value = the full [type][id] ref; trboApplyField('scanRoamRef') routes it to scanListRef/roamListRef.
function trboScanRoamRefOpts(c: Record<string, any>): [number, string][] {
  const list: [number, string][] = [[0, 'None']];
  for (const s of trboScanLists) list.push([(((0x0ff1 << 16) | s.itemId) >>> 0), `${s.name || '#' + s.itemId} (Scan)`]);
  for (const r of trboRoam) list.push([(((0x0faa << 16) | r.itemId) >>> 0), `${r.name || '#' + r.itemId} (Roam)`]);
  const cur = (((c.roamListRef ? c.roamListRef : c.scanListRef) ?? 0) >>> 0);
  if (cur && !list.some(([v]) => v === cur)) list.push([cur, '#' + (cur & 0xffff)]);
  return list;
}
function trboScanRoamCur(c: Record<string, any>): number { return (((c.roamListRef ? c.roamListRef : c.scanListRef) ?? 0) >>> 0); }
// Emergency / Phone systems are singletons with no enumerable list on a_MATRIX — show None, plus the
// current ref if one is assigned (preserved on write; the sample has none, so it reads "None").
// CP_EMSYSIT → DIGITAL_ESS (4022 = 0x0FB6) systems; CP_PHONESYSIT → CNV_SYS (3976 = 0x0F88) systems (CPLayout). Lists the
// codeplug's real systems (audit 2026-12-19: both were hard-coded to "None" + the current value only).
function trboSysRefOpts(cur: number, type: number, list: Array<{ itemId: number; name: string }>, fallbackName: string): [number, string][] {
  const out: [number, string][] = [[0, 'None']];
  for (const x of list.filter((y) => y.itemId >= 0)) out.push([(((type << 16) | (x.itemId & 0xffff)) >>> 0), x.name || `${fallbackName} ${x.itemId + 1}`]);
  if (cur && !out.some(([v]) => v === cur)) out.push([cur, `${fallbackName} #${cur & 0xffff}`]);
  return out;
}
function trboEmSysRefOpts(c: Record<string, any>): [number, string][] {
  const list = trboDigEmerSystemList.length ? trboDigEmerSystemList : (trboDigEmer.length ? [{ itemId: 0, name: trboSettingName(trboDigEmer, 'DESS_ALIAS', 'Sys1') }] : []);
  return trboSysRefOpts((c.emSysRef ?? 0) >>> 0, 0x0fb6, list, 'Sys');
}
function trboPhoneSysRefOpts(c: Record<string, any>): [number, string][] {
  const list = trboPhoneSystemList.length ? trboPhoneSystemList : (trboPhone.length ? [{ itemId: 0, name: trboSettingName(trboPhone, 'CS_CNVSYSALIAS', 'Sys1') }] : []);
  return trboSysRefOpts((c.phoneSysRef ?? 0) >>> 0, 0x0f88, list, 'Sys');
}
// Enhanced Privacy / Privacy Alias (CP_ENHCPRVCYIT → 0x0FAB ENHPRI). Dropdown fed by the key table.
const privRefOf = (itemId: number): number => (((0x0fab << 16) | itemId) >>> 0);
function trboPrivacyRefOpts(c: Record<string, any>): [number, string][] {
  const out: [number, string][] = [[0, 'None']];
  for (const k of trboPrivacyKeys) out.push([privRefOf(k.itemId), k.name || ('Key ' + k.keyId)]);
  const cur = (c.privacyAliasRef ?? 0) >>> 0;
  if (cur && !out.some(([v]) => v === cur)) out.push([cur, 'Privacy Key']);  // ref with no list entry (display only)
  return out;
}
// CP_GPSRVRTPERSIT "GNSS Revert": None / Selected (Home) / any applicable digital channel (ref 0x0FFB<<16|itemId).
function trboGpsRevertRefOpts(c: Record<string, any>): [number, string][] {
  const out: [number, string][] = [[0, 'None'], [0xffff0000, 'Selected']];
  for (const ch of trboChannels) {
    if (ch.channelType === 0) continue;  // digital channels only (OEM: "applicable transmit digital channels")
    out.push([(((0x0ffb << 16) | ch.itemId) >>> 0), 'CH ' + ch.number + ': ' + (ch.name || '(unnamed)')]);
  }
  const cur = (c.gpsRevertRef ?? 0) >>> 0;
  if (cur && !out.some(([v]) => v === cur)) out.push([cur, 'CH #' + (cur & 0xffff)]);
  return out;
}
// CP_TXSIGSYSIT / CP_RXSIGSYSIT "Signaling System" (analog): None / any MDC system (ref 0x0FCC<<16|itemId).
function trboSigSysRefOpts(cur: number): [number, string][] {
  const out: [number, string][] = [[0, 'None']];
  for (const m of trboMdcSystems) out.push([(((0x0fcc << 16) | m.itemId) >>> 0), m.name || ('MDC ' + m.itemId)]);
  const v = (cur ?? 0) >>> 0;
  if (v && !out.some(([val]) => val === v)) out.push([v, 'MDC #' + (v & 0xffff)]);
  return out;
}
// CP_PHONEGWEN "Phone Gateway" — OEM CP_PHONEGWEN_Lov display strings (resx).
const TRBO_PHONEGW_OPTS: [number, string][] = [
  [0, 'None'], [1, 'Slot 1'], [2, 'Slot 2'], [3, 'Slot 1 & Slot 2'],
  [4, 'Slot 1 (Preconfigured) & Slot 2'], [5, 'Slot 1 & Slot 2 (Preconfigured)'],
];
interface TrboMemoryUsage { total: number; used: number; free: number; categories: Array<{ desc: string; bytes: number }>; }
interface TrboDeviceInfo { model?: string; modelType?: string; radioType?: string; displayType?: string; fwVersion?: string; fwId?: string; serial?: string; flashcode?: string; maxZoneChannels?: number; maxConvChannels?: number; features?: Record<string, boolean>; tanapa?: string; modelNumber?: string; freqRange?: string; codeplugVersion?: string; lastProgrammed?: string; programSource?: string; bootloaderVersion?: string; memoryUsage?: TrboMemoryUsage; deviceFeatures?: Array<{ name: string; label: string; status: string; header: boolean }>; langPacks?: Array<{ name: string; id: string | number; version: string; sizeBytes: number }>; langPackUsage?: TrboMemoryUsage; }
function renderTrboInfo(info: { model?: string; channelCount?: number; password?: string | null; radioName?: string; radioId?: number; language?: string; deviceInfo?: TrboDeviceInfo } | null): void {
  const box = document.getElementById('infoBox'); if (!box) return;
  box.classList.remove('muted');   // the shared placeholder class greyed the whole OEM page (audit round 4)
  trboLastInfo = info ? { model: info.model, channelCount: info.channelCount, radioName: info.radioName, radioId: info.radioId, language: info.language, deviceInfo: info.deviceInfo } : null;
  const d = info?.deviceInfo;
  const w = 'display:inline-block;width:170px';
  // OEM IMG_0430 layout: centered two-column form, right-aligned normal-weight labels.
  const row = (k: string, v: string | number | undefined | null, show = true) =>
    show && v != null && v !== '' ? `<label>${k}</label><span>${esc(String(v))}</span>` : '';
  const kv = (k: string, html: string) => `<label>${k}</label><span>${html}</span>`;
  // Device Features table — the OEM "Device Information ▸ Device Features" Codeplug Feature Set (IMG_0438): the
  // radio's licensed entitlements, read from the CFS_ nodes in the codeplug. Row order, labels and status
  // strings are OEM ground truth (DetailedReport.xsl order + RFResourceRepository.dll resource strings);
  // CFS_DIGITAL / CFS_NEPTUNE are group headers with their features indented beneath (see mototrbo_tables.ts).
  // CFS lives in the feature partition, which is present in a .ctb file but NOT in the live App_Partition read,
  // so on a live read we show an honest note instead of an approximation.
  const df = d?.deviceFeatures;
  let featTable = '';
  if (df && df.length) {
    const rows = df.map((x) => x.header
      // OEM IMG_0430: group rows plain, sub-features prefixed "- ", "Available for Purchase" in italics.
      // "Available for Purchase" rows are greyed in both columns, status in italics (IMG_0430).
      ? `<tr class="trbo-feat-hdr${/purchase/i.test(x.status) ? ' trbo-feat-na' : ''}"><td>${esc(x.label)}</td><td class="${/purchase/i.test(x.status) ? 'trbo-feat-ital' : ''}">${esc(x.status)}</td></tr>`
      : `<tr${/purchase/i.test(x.status) ? ' class="trbo-feat-na"' : ''}><td style="padding-left:18px">- ${esc(x.label)}</td><td class="${/purchase/i.test(x.status) ? 'trbo-feat-ital' : ''}">${esc(x.status)}</td></tr>`).join('');
    featTable = `
      <div id="di-devfeat" class="trbo-secbar" style="margin-top:16px">Device Features</div>
      <div class="gridwrap" style="max-width:460px;margin:0 auto"><table class="grid"><thead><tr><th>Feature</th><th>Status</th></tr></thead><tbody>
        ${rows}
      </tbody></table></div>`;
  } else if (d) {
    featTable = `
      <div id="di-devfeat" class="trbo-secbar" style="margin-top:16px">Device Features</div>
      <div class="muted" style="max-width:460px;font-size:12px;padding:4px 2px">The Codeplug Feature Set (licensed entitlements) is stored in the radio's feature partition, which is included when you open a <b>.ctb</b> codeplug file. It is not part of the live codeplug read, so it is shown only on file import.</div>`;
  }
  // Codeplug Memory Usage — mirrors the OEM "Device Information ▸ Codeplug Memory Usage" (IMG_0430): a pie
  // plus a Description | Percentage | Size (bytes) table. Computed live from the real items read off the radio
  // (main.ts). On a .ctb import there are no raw ISH item byte sizes (the .ctb is XML), so the panel is omitted.
  const mu = d?.memoryUsage;
  const MU_COLORS = ['#2f9e6b', '#3b82f6', '#9ca3af']; // Free, Channels and Zones, Other
  let memPanel = '';
  if (mu && mu.total > 0) {
    const pct = (n: number) => ((n / mu.total) * 100);
    let acc = 0;
    const stops = mu.categories.map((c, i) => {
      const from = acc; acc += pct(c.bytes);
      return `${MU_COLORS[i % MU_COLORS.length]} ${from.toFixed(3)}% ${acc.toFixed(3)}%`;
    }).join(', ');
    const rows = mu.categories.map((c, i) =>
      `<tr><td><span class="mu-swatch" style="background:${MU_COLORS[i % MU_COLORS.length]}"></span>${esc(c.desc)}</td>` +
      `<td class="num">${pct(c.bytes).toFixed(2)}%</td><td class="num">${c.bytes.toLocaleString()}</td></tr>`).join('');
    memPanel = `
      <div id="di-codeplug-mem" class="trbo-secbar" style="margin-top:16px">Codeplug Memory Usage</div>
      <div class="mu-wrap">
        <div class="mu-pie" style="background:conic-gradient(${stops})" title="${mu.used.toLocaleString()} of ${mu.total.toLocaleString()} bytes used"></div>
        <div class="gridwrap" style="max-width:420px;margin:0"><table class="grid"><thead><tr><th>Description</th><th>Percentage</th><th>Size (bytes)</th></tr></thead><tbody>
          ${rows}
          <tr class="mu-total"><td><b>Total</b></td><td class="num"></td><td class="num"><b>${mu.total.toLocaleString()}</b></td></tr>
        </tbody></table></div>
      </div>`;
  }
  // Language Pack Memory Usage — mirrors the OEM "Device Information ▸ Language Pack Memory Usage" chart
  // (CS_LANGPACK_CHART; applicable to MOTOTRBO Conventional Display models, which the XPR 6550 is). The OEM
  // report lists the loaded TTS language packs with Name | ID | Version | Size (DetailedReport.xsl
  // CS_LANGPACK_TYPE) and a pie of their flash occupancy. That data lives in the radio's TTS language-pack
  // partition (CS_TTSLANGPACK_PARTITION) — which is NOT part of the live App_Partition read AND is not present
  // in a .ctb codeplug export (verified: the sample XPR6550 .ctb has zero CS_LANGPACK_* nodes). So we render
  // real data if a future source ever provides it, and otherwise show an honest note rather than invent sizes.
  const lp = d?.langPacks; const lpu = d?.langPackUsage;
  let langPanel = '';
  if (d) {
    let body = '';
    if (lpu && lpu.total > 0) {
      const pct = (n: number) => (n / lpu.total) * 100;
      let acc = 0;
      const stops = lpu.categories.map((c, i) => {
        const from = acc; acc += pct(c.bytes);
        return `${MU_COLORS[i % MU_COLORS.length]} ${from.toFixed(3)}% ${acc.toFixed(3)}%`;
      }).join(', ');
      const prows = lpu.categories.map((c, i) =>
        `<tr><td><span class="mu-swatch" style="background:${MU_COLORS[i % MU_COLORS.length]}"></span>${esc(c.desc)}</td>` +
        `<td class="num">${pct(c.bytes).toFixed(2)}%</td><td class="num">${c.bytes.toLocaleString()}</td></tr>`).join('');
      body = `
        <div class="mu-wrap">
          <div class="mu-pie" style="background:conic-gradient(${stops})" title="${lpu.used.toLocaleString()} of ${lpu.total.toLocaleString()} bytes used"></div>
          <div class="gridwrap" style="max-width:420px;margin:0"><table class="grid"><thead><tr><th>Description</th><th>Percentage</th><th>Size (bytes)</th></tr></thead><tbody>
            ${prows}
            <tr class="mu-total"><td><b>Total</b></td><td class="num"></td><td class="num"><b>${lpu.total.toLocaleString()}</b></td></tr>
          </tbody></table></div>
        </div>`;
    } else if (lp && lp.length) {
      const lrows = lp.map((p) =>
        `<tr><td>${esc(p.name)}</td><td class="num">${esc(String(p.id))}</td><td class="num">${esc(p.version)}</td><td class="num">${p.sizeBytes.toLocaleString()}</td></tr>`).join('');
      body = `<div class="gridwrap" style="max-width:460px"><table class="grid"><thead><tr><th>Name</th><th>ID</th><th>Version</th><th>Size (bytes)</th></tr></thead><tbody>${lrows}</tbody></table></div>`;
    } else {
      body = `<div class="muted" style="max-width:460px;font-size:12px;padding:4px 2px">No language packs are reported for this radio. Language-pack (voice-prompt) data lives in a separate TTS partition that is not part of the codeplug read and is not carried in a <b>.ctb</b> file, so its memory usage can't be shown here.</div>`;
    }
    langPanel = `<div id="di-langpack-mem" class="trbo-secbar" style="margin-top:16px">Language Pack Memory Usage</div>${body}`;
  }
  // OEM Device Information anchor row (Top | Device Features | Codeplug Memory Usage | Language Pack Memory
  // Usage) — only shown once a codeplug is loaded (the sections exist).
  const anchorRow = d
    ? `<div class="trbo-anchors"><a href="#di-top">Top</a>${featTable ? '<a href="#di-devfeat">Device Features</a>' : ''}${memPanel ? '<a href="#di-codeplug-mem">Codeplug Memory Usage</a>' : ''}<a href="#di-langpack-mem">Language Pack Memory Usage</a></div>`
    : '';
  // OEM Basic View (IMG_0430) = exactly these 8 fields in this order with these labels; everything else Massi
  // knows about the radio goes under "Advanced (Expert View)".
  const lastProg = d?.lastProgrammed || '';   // OEM shows the bare date/time (no source suffix)
  box.innerHTML = anchorRow +
    `<div id="di-top"></div><div class="trbo-form">` +
    kv('Model Number', esc(d?.modelNumber || info?.model || d?.model || 'Motorola XPR 6550')) +
    row('Tanapa Number', d?.tanapa) +
    row('Serial Number', d?.serial) +
    row('Firmware ID', d?.fwId) +
    row('Frequency Range (MHz)', d?.freqRange) +
    row('Firmware Version', d?.fwVersion) +
    row('Codeplug Version', d?.codeplugVersion) +
    row('Last Programmed Date and Time', lastProg) +
    `</div><div class="trbo-expert"><div class="trbo-secbar">Advanced (Expert View)</div><div class="trbo-form">` +
    kv('Model', esc(info?.model ?? d?.model ?? 'Motorola XPR 6550')) +
    row('Model Type', d?.modelType) +
    row('Radio Type', d?.radioType) +
    row('Display', d?.displayType) +
    kv('Protocol', 'MOTOTRBO · native RNDIS/XNL (no Windows CPS)') +
    row('Radio Name', info?.radioName) +
    row('Radio ID', info?.radioId) +
    row('Language', info?.language) +
    row('Flashcode', d?.flashcode) +
    row('Bootloader Version', d?.bootloaderVersion) +
    kv('Channels', `${info?.channelCount ?? '—'}${d?.maxConvChannels ? ` <span class="muted">/ max ${d.maxConvChannels}</span>` : ''}`) +
    kv('Zones', String(trboZones.length || '—')) + kv('Contacts', String(trboContacts.length || '—')) +
    (info && 'password' in info
      ? kv('Codeplug password', info.password ? esc(info.password) : '<span class="muted">none / not recovered</span>') : '') +
    `</div></div>` +
    featTable + memPanel + langPanel;
}
// The OEM MOTOTRBO CPS shows the Capacity Plus + Roam nav nodes as normal, selectable nodes (verified against
// the real CPS 2026-12-17: this radio's Device Features list Cap+ Single-Site AND Multi-Site as "Free"/entitled).
// FD_LTRCAPBL is NOT the Cap+ entitlement flag, so do NOT gray these out. Kept as a no-op that clears any stale
// `navdisabled` class (in case an older build left one) so the nav always matches the OEM.
function applyTrboNavGating(): void {
  document.querySelectorAll('#navTrbo .navdisabled').forEach((el) => {
    (el as HTMLElement).classList.remove('navdisabled');
    (el as HTMLElement).title = '';
  });
}
function renderTrboRows(chans: Array<Record<string, any>>): void {
  const rows = document.getElementById('rows'); if (!rows) return;
  // The inline channel editor page hides the grid; make sure the list is visible when we re-render rows
  // (covers Read/Open, navigating back to the list, and switching radios).
  const chPage = document.getElementById('trboChPage');
  if (chPage && !chPage.hidden) { chPage.hidden = true; chPage.innerHTML = ''; }
  document.getElementById('view-channels')?.classList.remove('trbo-chopen');
  const gw = document.getElementById('chGrid')?.closest('.gridwrap') as HTMLElement | null;
  if (gw) gw.hidden = false;
  const tbar = document.querySelector('#view-channels .toolbar') as HTMLElement | null;
  if (tbar) tbar.style.display = '';
  document.getElementById('chGrid')?.classList.remove('rt97');
  const f5 = (n: number) => (n ? n.toFixed(5) : '');
  if (!chans.length) {
    rows.innerHTML = '<tr><td colspan="14" class="placeholder">Plug the XPR 6550 into this Mac, power it on, and click “Read Radio”.</td></tr>';
    return;
  }
  rows.innerHTML = chans.map((c, i) => {
    const dig = trboIsDigitalCh(c.channelType);
    return `<tr data-trbo="${i}" title="Double-click to edit">
      <td class="num">${c.number}</td>
      <td class="num">${f5(c.rxMHz)}${c.rxOffGrid ? ' <span class="muted" title="off 2.5 kHz grid (preserved as stored)">*</span>' : ''}</td>
      <td class="num">${f5(c.txMHz)}${c.txOffGrid ? ' <span class="muted" title="off 2.5 kHz grid (preserved as stored)">*</span>' : ''}</td>
      <td class="col-dmr">${esc(c.name) || '—'}</td>
      <td class="col-dmr"><span class="badge ${dig ? 'dmr' : 'fm'}" title="${esc(trboTypeLabel(c.channelType))}">${TRBO_CAPPLUS_TYPES.has(c.channelType) ? 'Cap+' : (dig ? 'Digital' : 'Analog')}</span></td>
      <td>${dig ? '12.5' : (TRBO_BW[c.bandwidth] ?? String(c.bandwidth))}</td>
      <td>${c.power === 1 ? 'High' : 'Low'}</td>
      <td>${dig ? '<span class="muted">—</span>' : esc(trboToneLabel(c.rxSquelchTy, c.rxToneHz, c.rxDpl, c.rxDplInvert))}</td>
      <td>${dig ? '<span class="muted">—</span>' : esc(trboToneLabel(c.txSquelchTy, c.txToneHz, c.txDpl, c.txDplInvert))}</td>
      <td class="num col-dmr">${dig ? c.colorCode : ''}</td>
      <td class="col-dmr">${dig ? 'TS' + (c.timeslot + 1) : ''}</td>
      <td class="col-dmr">${dig ? esc(trboContactName(c)) : ''}</td>
      <td class="col-dmr"></td>
      <td><button class="pencil" data-trbo-edit="${i}" title="Edit channel">✎</button></td>
    </tr>`;
  }).join('');
  rows.querySelectorAll('tr[data-trbo]').forEach((tr) => {
    const i = Number((tr as HTMLElement).dataset.trbo);
    if (i === trboSelIdx) tr.classList.add('sel');
    tr.addEventListener('click', () => {
      rows.querySelectorAll('tr[data-trbo]').forEach((r) => r.classList.remove('sel'));
      tr.classList.add('sel'); trboSelIdx = i;
    });
    tr.addEventListener('dblclick', () => openTrboModal(i));
  });
  rows.querySelectorAll('[data-trbo-edit]').forEach((btn) => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); openTrboModal(Number((btn as HTMLElement).dataset.trboEdit)); });
  });
}

function renderTrboZones(zones: Array<{ itemId: number; name: string; zoneIndex: number; zoneType: number; isPool?: boolean; channelNumbers?: number[] }>): void {
  const list = document.getElementById('znlist'); const detail = document.getElementById('zndetail');
  const st = document.getElementById('zoneStatus'); if (st) st.textContent = 'XPR 6550 zones — up to 16 channels per zone';
  if (list) {
    list.innerHTML = zones.length
      // Codeplug (OEM) order — the OEM tree lists the Channel Pool among the zones in its stored position (IMG_0429).
      ? zones.map((z, i) => ({ z, i }))
          .map(({ z, i }) => `<div class="row" data-trbo-zone="${i}"><span>${esc(z.name) || '(unnamed)'}${z.isPool ? ' <span class="muted">(pool)</span>' : ''}</span><span class="c">${(z.channelNumbers?.length ?? 0)} ch</span></div>`).join('')
      : '<div class="placeholder">Read the radio to list zones.</div>';
    list.querySelectorAll<HTMLElement>('.row[data-trbo-zone]').forEach((row) => {
      row.addEventListener('click', () => {
        list.querySelectorAll('.row').forEach((r) => r.classList.remove('sel'));
        row.classList.add('sel');
        const i = Number(row.dataset.trboZone); trboZoneSelIdx = i;
        const b = document.getElementById('zn-del') as HTMLButtonElement | null; if (b) b.disabled = !!zones[i]?.isPool;
        renderTrboZoneDetail(zones[i]);
      });
    });
  }
  if (detail) {
    if (!zones.length) { detail.classList.add('empty'); detail.textContent = 'Read the radio to list zones.'; trboZoneSelIdx = -1; }
    else {
      // Default to the first USER zone (the Channel Pool has its own nav node), like the OEM Zone List.
      const firstZone = Math.max(0, zones.findIndex((z) => !z.isPool));
      const i = trboZoneSelIdx >= 0 && trboZoneSelIdx < zones.length ? trboZoneSelIdx : firstZone;
      trboZoneSelIdx = i;
      const row = list?.querySelector(`.row[data-trbo-zone="${i}"]`) as HTMLElement | null;
      renderTrboZoneDetail(zones[i], row);
      const b = document.getElementById('zn-del') as HTMLButtonElement | null; if (b) b.disabled = !!zones[i]?.isPool;
    }
  }
}
function trboChByRec(recId: number): Record<string, any> | undefined { return trboChannels.find((c) => c.itemId === recId); }
function trboRecDisplayNum(recId: number): number { const i = trboChannels.findIndex((c) => c.itemId === recId); return i < 0 ? 0 : i + 1; }
function renderTrboZoneDetail(z: { itemId: number; name: string; zoneIndex: number; isPool?: boolean; channelNumbers?: number[] }, firstRow?: HTMLElement | null): void {
  const detail = document.getElementById('zndetail'); if (!detail) return;
  if (firstRow) firstRow.classList.add('sel');
  detail.classList.remove('empty');
  const wideHead = `<th class="num">#</th>` + TRBO_ZONE_COLS.map((x) => `<th>${esc(x)}</th>`).join('');
  if (z.isPool) {
    // Channel Pool = the OEM wide grid (IMG_0417), editable in place like the OEM.
    // OEM IMG_0417: icon column + Channel Name … (NO Position column on the pool).
    const poolHead = TRBO_ZONE_EDIT_COLS.slice(1).map((x) => `<th>${esc(x)}</th>`).join('');   // row header (▶ + type icon) added by trboRowSelect
    const rows = (z.channelNumbers ?? []).map((n) => { const c = trboChannels[n - 1]; return `<tr data-ic="${trboChGlyph(c)}">${trboZoneEditCells(c)}</tr>`; }).join('');
    detail.innerHTML = `<div style="overflow-x:auto"><table class="grid"><thead><tr>${poolHead}</tr></thead><tbody>${rows}</tbody></table></div>`;
    trboRowSelect(detail.querySelector('table'));
    wireTrboZoneEdits(detail);
    return;
  }
  const isNew = z.itemId < 0;  // added this session, not yet written to the radio
  const nameField =
    `<div class="frow trbo-expert" style="margin-bottom:6px;gap:6px"><b>Zone name</b>
       <input id="znName" type="text" maxlength="16" value="${esc(z.name)}" style="width:220px">
       ${isNew ? '<span class="muted">new (unsaved)</span>' : ''}</div>`;
  if (isNew) {
    // A brand-new zone has no id yet; assigning channels needs the radio to allocate its id. Save first,
    // then Read to populate it. (Keeps the temp-id ↔ real-id mapping out of the write path.)
    detail.innerHTML = nameField +
      `<div class="placeholder" style="margin-top:8px">New zone. Write it to the radio and Read again, then you can add channels to it.</div>`;
    const nm = document.getElementById('znName') as HTMLInputElement | null;
    if (nm) nm.oninput = () => {
      z.name = nm.value; trboZonesDirty = true; ($('write') as HTMLButtonElement).disabled = false;
      const selRow = document.querySelector('#znlist .row.sel span'); if (selRow) selRow.textContent = z.name || '(unnamed)';
    };
    return;
  }
  const members = trboZoneMembers[z.itemId] ?? [];
  // Mirror the OEM zone grid (IMG_0415): per-position channel params shown inline. Channel params are READ-ONLY
  // here (muted) — they are edited in the Channel editor, same as the OEM (double-click a row → channel); the
  // editable controls in this grid are membership + order, matching the OEM "Drag channels to desired position".
  // OEM zone grid (IMG_0415): Position + editable channel params in place; "Drag channels to desired position".
  const rows = members.map((recId, i) => {
    const c = trboChByRec(recId);
    return `<tr draggable="true" data-zdrag="${i}" data-ic="${trboChGlyph(c)}"><td style="cursor:grab;text-align:left" title="Drag to reorder">${i + 1}</td>${trboZoneEditCells(c)}
      <td class="trbo-expert" style="white-space:nowrap">
        <button class="mini" data-zmove="up" data-zi="${i}" ${i === 0 ? 'disabled' : ''} title="Move up">↑</button>
        <button class="mini" data-zmove="down" data-zi="${i}" ${i === members.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
        <button class="mini" data-zdel="${i}" title="Remove from zone">✕</button>
      </td></tr>`;
  }).join('');
  // Pool channels not already in this zone → "add" dropdown.
  const inZone = new Set(members);
  const addOpts = trboChannels.filter((c) => !inZone.has(c.itemId))
    .map((c, idx) => `<option value="${c.itemId}">${esc(c.name || '(unnamed)')}</option>`).join('');
  detail.innerHTML = nameField +
    `<div style="text-align:center;margin-bottom:6px;font-size:12px">Drag channels to desired position</div>
     <div style="overflow-x:auto"><table class="grid"><thead><tr>${TRBO_ZONE_EDIT_COLS.map((x) => `<th>${esc(x)}</th>`).join('')}<th class="trbo-expert"></th></tr></thead><tbody>${rows || `<tr><td colspan="${TRBO_ZONE_EDIT_COLS.length + 1}" class="placeholder">No channels in this zone.</td></tr>`}</tbody></table></div>
     <div class="frow trbo-expert" style="margin-top:8px;gap:6px">
       <select id="znAddSel" ${addOpts ? '' : 'disabled'}>${addOpts || '<option>All channels already in zone</option>'}</select>
       <button id="znAddBtn" class="mini" ${addOpts ? '' : 'disabled'}>＋ Add to zone</button>
     </div>`;
  const rerender = () => {
    trboZonesDirty = true; ($('write') as HTMLButtonElement).disabled = false;
    const selRow = document.querySelector('#znlist .row.sel'); const cnt = selRow?.querySelector('.c');
    if (cnt) cnt.textContent = `${members.length} ch`;
    renderTrboZoneDetail(z, selRow as HTMLElement | null);
  };
  detail.querySelectorAll<HTMLElement>('[data-zdel]').forEach((b) => b.onclick = () => { const i = Number(b.dataset.zdel); members.splice(i, 1); rerender(); });
  wireTrboZoneEdits(detail);
  trboRowSelect(detail.querySelector('table'));
  // Drag-to-reorder (OEM "Drag channels to desired position"). Same member array + dirty flag as the ↑↓ buttons.
  let dragFrom = -1;
  detail.querySelectorAll<HTMLTableRowElement>('tr[data-zdrag]').forEach((tr) => {
    tr.addEventListener('dragstart', (e) => { dragFrom = Number(tr.dataset.zdrag); e.dataTransfer?.setData('text/plain', String(dragFrom)); tr.style.opacity = '0.5'; });
    tr.addEventListener('dragend', () => { tr.style.opacity = ''; });
    tr.addEventListener('dragover', (e) => { e.preventDefault(); });
    tr.addEventListener('drop', (e) => {
      e.preventDefault(); const to = Number(tr.dataset.zdrag);
      if (dragFrom < 0 || dragFrom === to) return;
      const [m] = members.splice(dragFrom, 1); members.splice(to, 0, m); dragFrom = -1; rerender();
    });
  });
  detail.querySelectorAll<HTMLElement>('[data-zmove]').forEach((b) => b.onclick = () => {
    const i = Number(b.dataset.zi); const dir = b.dataset.zmove === 'up' ? -1 : 1; const j = i + dir;
    if (j < 0 || j >= members.length) return; [members[i], members[j]] = [members[j], members[i]]; rerender();
  });
  const addBtn = document.getElementById('znAddBtn'); const addSel = document.getElementById('znAddSel') as HTMLSelectElement | null;
  if (addBtn && addSel) addBtn.onclick = () => { const rec = Number(addSel.value); if (!Number.isNaN(rec)) { members.push(rec); rerender(); } };
  const nm = document.getElementById('znName') as HTMLInputElement | null;
  if (nm) nm.oninput = () => {
    z.name = nm.value; trboZonesDirty = true; ($('write') as HTMLButtonElement).disabled = false;
    const selRow = document.querySelector('#znlist .row.sel span'); if (selRow) selRow.textContent = z.name || '(unnamed)';
  };
}

function renderTrboContacts(contacts: Array<{ itemId: number; kind: string; name: string; callId: number; callType: number; anType?: number; mdcSysRef?: number; toneA?: number; toneB?: number; phoneNumber?: string; ringType?: number; routeType?: number; callRxTone?: boolean; txMsgAlertTone?: number }>): void {
  const rows = document.getElementById('ctRows'); if (!rows) return;
  // MOTOTRBO native call type: 0 = All Call, 1 = Private Call, 2 = Group Call (CONTACT_CALL_TYPE).
  // The OEM tree splits Contacts into typed sub-nodes (MDC/Quik-Call II/Digital/Capacity Plus/Phone); the
  // nav sub-node sets trboCtFilter. Show that kind only (null = legacy, show all). Rows keep their ORIGINAL
  // trboContacts index in data-ci so the edit/delete handlers address the right record.
  const flt = trboIsMode() ? trboCtFilter : null;
  const KIND_LABEL: Record<string, string> = { analog: 'MDC', qcii: 'Quik-Call II', digital: 'Digital', capplus: 'Capacity Plus', phone: 'Phone' };
  const shown = flt ? contacts.map((c, i) => [c, i] as const).filter(([c]) => c.kind === flt) : contacts.map((c, i) => [c, i] as const);
  // Per-kind grid header — EXACTLY the columns the OEM typed grids show (audited vs IMG_0399/0403/0405/0407):
  //   MDC = Contact Name | Call ID (Hex) | MDC System        Digital = Contact Name | Call ID | Route Type
  //   Cap+ = Contact Name | Call ID | Route Type | Call Receive Tone    Phone = Name | Number
  // Call Type (Group/Private/All) is NOT an OEM grid column for digital/Cap+ (it's edited in the detail modal).
  const HEADS: Record<string, string[]> = {
    analog: ['Contact Name', 'Call ID (Hex)', 'MDC System'], qcii: ['Contact Name', 'Quik-Call II System', 'Revert Channel', 'Call Format', 'Tone A Freq (Hz)', 'Code A', 'Tone B Freq (Hz)', 'Code B'],
    digital: ['Contact Name', 'Call ID', 'Route Type'], capplus: ['Contact Name', 'Call ID', 'Route Type', 'Call Receive Tone'],
    phone: ['Name', 'Number'], _all: ['Contact Name', 'Type', 'ID'],
  };
  const h = HEADS[flt ?? '_all'];
  const thead = rows.closest('table')?.querySelector('thead tr');
  // OEM IMG_0399/0401/0403/0405/0407: blue title = the kind ("MDC", "Digital"…), no toolbar, a row-selector column.
  if (thead) thead.innerHTML = `<th class="trbo-rowsel"></th>` + h.map((x) => `<th>${esc(x)}</th>`).join('');
  const csec = rows.closest('section') as HTMLElement | null;
  const title = csec?.querySelector('h2');
  if (title && trboIsMode()) title.textContent = flt ? `Contacts ▸ ${KIND_LABEL[flt]}` : 'Contacts';
  if (csec && trboIsMode() && flt) {
    csec.classList.add('trbo-oemgrid');
    let t = csec.querySelector<HTMLElement>(':scope > .trbo-leaftitle');
    if (!t) { t = document.createElement('div'); t.className = 'trbo-title trbo-leaftitle'; csec.prepend(t); }
    t.textContent = KIND_LABEL[flt];
  } else csec?.classList.remove('trbo-oemgrid');
  const idHex = (v: number) => (v & 0xffff).toString(16).toUpperCase().padStart(4, '0');
  const routeSel = (cur: number, max3: boolean) => `<td><select class="tc-route">${Object.entries(CT_ROUTE).filter(([v]) => !max3 || Number(v) <= 2).map(([v, l]) => `<option value="${v}"${Number(v) === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></td>`;
  const dataCells = (c: typeof contacts[number]) => {
    // Legacy unfiltered (_all) view: generic Type | ID so mixed kinds stay column-aligned (2 data cols).
    if (!flt) return `<td><span class="muted">${esc(KIND_LABEL[c.kind] ?? c.kind)}</span></td><td class="num"><span class="muted">${c.callId || '—'}</span></td>`;
    if (c.kind === 'digital') return `<td class="num"><input type="number" class="tc-id" min="0" max="16777215" value="${c.callId}" style="width:120px"></td>` + routeSel(c.routeType ?? 0, false);
    if (c.kind === 'capplus') return `<td class="num"><input type="number" class="tc-id" min="0" max="16777215" value="${c.callId}" style="width:120px"></td>` + routeSel(c.routeType ?? 0, true) + `<td><input type="checkbox" class="tc-rxtone"${c.callRxTone ? ' checked' : ''}></td>`;
    if (c.kind === 'qcii') {
      // All 7 OEM grid columns (IMG_0401), editable in place like the OEM grid (dropdowns + tone spinners; Code A/B
      // are the standard-tone presets linked to the Tone freq cell on the same row).
      const cc = c as any;
      return `<td><select data-cf="qciiSysRef">${opts(ctQciiSysOpts(), (cc.qciiSysRef ?? 0) >>> 0)}</select></td>`
        + `<td><select data-cf="revertRef">${opts(ctRevertOpts(), (cc.revertRef ?? 0) >>> 0)}</select></td>`
        + `<td><select data-cf="callFormat">${opts([[0, 'Two Tone'], [1, 'Long Tone']], cc.callFormat ?? 0)}</select></td>`
        + `<td class="num"><input type="number" min="288.5" max="3086.0" step="0.1" data-cf="toneAhz" data-qpair="A" value="${((c.toneA ?? 0) / 10).toFixed(1)}" style="width:90px"></td>`
        + `<td><select data-qcode="A">${qciiCodeOptions(c.toneA ?? 0)}</select></td>`
        + `<td class="num"><input type="number" min="288.5" max="3086.0" step="0.1" data-cf="toneBhz" data-qpair="B" value="${((c.toneB ?? 0) / 10).toFixed(1)}" style="width:90px"></td>`
        + `<td><select data-qcode="B">${qciiCodeOptions(c.toneB ?? 0)}</select></td>`;
    }
    if (c.kind === 'phone') return `<td><input type="text" class="tc-phone" maxlength="21" value="${esc(c.phoneNumber ?? '')}" placeholder="dial #" style="width:150px"></td>`;
    // MDC (analog) grid = OEM IMG_0399 columns: Call ID (Hex) | MDC System — both editable in place (OEM cells).
    return `<td class="num">${hexSpin('data-cf="callIdHex"', idHex(c.callId), 60)}</td>`
      + `<td><select data-cf="mdcSysRef">${opts(ctMdcSysOpts(), (c.mdcSysRef ?? 0) >>> 0)}</select></td>`;
  };
  if (flt && shown.length && !shown.some(([, i]) => i === trboContactSel)) trboContactSel = shown[0][1];   // OEM: first row current on entry
  { const del = document.getElementById('ct-del') as HTMLButtonElement | null; if (del && flt && shown.length) del.disabled = false; }
  rows.innerHTML = shown.length
    ? shown.map(([c, i]) => `<tr data-ci="${i}"${i === trboContactSel ? ' class="sel"' : ''}>
        <td class="trbo-rowsel">${i === trboContactSel ? '▶' : ''}</td>
        <td><input type="text" class="tc-name" maxlength="16" value="${esc(c.name)}" style="width:170px"></td>
        ${dataCells(c)}</tr>`).join('')
    : `<tr><td colspan="${h.length + 1}" class="placeholder">${flt === 'phone' ? 'No Phone contacts in this codeplug.' : flt ? `No ${KIND_LABEL[flt]} contacts — click + Add.` : 'Read the radio to list contacts.'}</td></tr>`;
  rows.querySelectorAll<HTMLTableRowElement>('tr[data-ci]').forEach((tr) => {
    const c = contacts[parseInt(tr.dataset.ci!, 10)];
    const mark = () => { trboContactsDirty = true; ($('write') as HTMLButtonElement).disabled = false; };
    tr.addEventListener('click', (ev) => {
      if (['INPUT', 'SELECT', 'OPTION'].includes((ev.target as HTMLElement).tagName)) return;
      trboContactSel = parseInt(tr.dataset.ci!, 10);
      rows.querySelectorAll('tr[data-ci]').forEach((x) => x.classList.toggle('sel', x === tr));   // ▶ marker: trboRowSelect
      ($<HTMLButtonElement>('ct-del')).disabled = false;
    });
    tr.querySelector<HTMLInputElement>('.tc-name')?.addEventListener('input', (e) => { c.name = (e.target as HTMLInputElement).value; mark(); });
    tr.querySelector<HTMLSelectElement>('.tc-ctype')?.addEventListener('change', (e) => { c.callType = parseInt((e.target as HTMLSelectElement).value, 10); mark(); });
    tr.querySelector<HTMLInputElement>('.tc-id')?.addEventListener('input', (e) => { c.callId = parseInt((e.target as HTMLInputElement).value, 10) || 0; mark(); });
    tr.querySelector<HTMLSelectElement>('.tc-route')?.addEventListener('change', (e) => { c.routeType = parseInt((e.target as HTMLSelectElement).value, 10); mark(); });
    tr.querySelector<HTMLInputElement>('.tc-rxtone')?.addEventListener('change', (e) => { c.callRxTone = (e.target as HTMLInputElement).checked; mark(); });
    // Generic [data-cf] grid cells (MDC / Quik-Call II) — same field parser as the contact page.
    tr.querySelectorAll<HTMLElement>('[data-cf]').forEach((el) => el.addEventListener('change', () => { applyCtField(c as any, el); mark(); }));
    tr.querySelectorAll<HTMLSelectElement>('[data-qcode]').forEach((code) => {
      const hz = tr.querySelector<HTMLInputElement>(`[data-qpair="${code.dataset.qcode}"]`); if (!hz) return;
      code.addEventListener('change', () => { hz.value = (parseInt(code.value, 10) / 10).toFixed(1); applyCtField(c as any, hz); mark(); });
      hz.addEventListener('input', () => { code.innerHTML = qciiCodeOptions(Math.round((parseFloat(hz.value) || 0) * 10)); });
    });
    tr.querySelector<HTMLInputElement>('.tc-phone')?.addEventListener('input', (e) => { const el = e.target as HTMLInputElement; c.phoneNumber = el.value.replace(/[^0-9*#Pp]/g, '').toUpperCase(); if (el.value !== c.phoneNumber) el.value = c.phoneNumber; mark(); });
    // Double-click a contact row → detail modal. Digital: Ring Style / Route Type / Call Receive Tone /
    // Text Message Alert Tone. Analog (MDC): Call Type / Call ID (Hex) / MDC System.
    tr.addEventListener('dblclick', (ev) => { if (['INPUT', 'SELECT', 'OPTION'].includes((ev.target as HTMLElement).tagName)) return; openCtModal(parseInt(tr.dataset.ci!, 10)); });
  });
  if (flt) trboRowSelect(rows.closest('table') as HTMLTableElement | null, flt === 'phone' ? '☎' : '☺');
  const st = document.getElementById('ctStatus');
  if (st) st.textContent = shown.length ? `${shown.length} contact(s)${flt ? ` · ${contacts.length} total` : ''}` : '';
}

// Quik-Call II standard tone-code table (QU_CODEA_Lov / QU_CODEB_Lov, decompiled from PCR.Consts):
// "<label>:<freq Hz ×10>" — the stored tone u16 is Hz×10, and each code's LOV value IS that same ×10 freq,
// so Code and Tone Freq are two views of one value. 138 standard Motorola Reed codes; unmatched freq = custom.
const QCII_CODES: Array<[string, number]> = ('138:2885,108:2965,139:3047,109:3130,140:3217,110:3305,141:3396,CZ:3467,111:3490,142:3586,CA:3589,112:3685,CB:3715,143:3786,DZ:3846,113:3890,DA:3981,144:3998,114:4108,DB:4121,145:4221,EZ:4266,115:4337,EA:4416,146:4457,EB:4571,116:4579,147:4705,FZ:4732,117:4835,FA:4898,148:4968,FB:5070,118:5105,B7:5175,149:5246,GZ:5248,C7:5325,119:5390,GA:5433,A7:5475,150:5539,GB:5623,B8:5625,120:5691,C8:5775,HZ:5821,151:5848,A1:5925,121:6009,HA:6026,B1:6075,152:6174,C9:6225,HB:6237,122:6345,A9:6375,JZ:6457,153:6519,B0:6525,C0:6675,JA:6683,123:6699,A0:6825,154:6883,JB:6918,B9:6975,124:7073,C1:7125,KZ:7167,155:7268,A8:7275,KA:7413,125:7468,A2:7575,156:7674,C2:7725,B2:7875,126:7885,LZ:7943,A3:8025,157:8102,C3:8175,LA:8222,127:8325,A4:8475,LB:8511,158:8555,C4:8625,B4:8775,128:8790,MZ:8810,A5:8925,159:9032,C5:9075,MA:9120,B5:9225,129:9281,A6:9375,MB:9441,C6:9525,160:9537,B6:9675,130:9799,161:10069,131:10347,162:10632,189:10924,190:11225,191:11534,192:11852,193:12178,194:12514,195:12858,196:13212,197:13576,198:13950,199:14334,170:14729,171:15135,172:15552,173:15980,174:16420,175:16872,176:17337,177:17815,178:18305,179:18810,200:19302,201:19891,202:20438,203:20945,204:21556,205:22122,206:22717,207:23346,208:24010,209:24682')
  .split(',').map((p) => { const [l, f] = p.split(':'); return [l, parseInt(f, 10)] as [string, number]; });
function qciiCodeOptions(curFx: number): string {
  const match = QCII_CODES.some(([, f]) => f === curFx);
  const custom = match ? '' : `<option value="${curFx}" selected>Custom (${(curFx / 10).toFixed(1)} Hz)</option>`;
  return custom + QCII_CODES.map(([l, f]) => `<option value="${f}"${f === curFx ? ' selected' : ''}>${l}</option>`).join('');
}

// OEM hex spinner (MDC Call ID): 4-hex text box + ▲▼ that step the value by 1 (0000–FFFF) and fire 'change'.
function hexSpin(attr: string, val: string, w: number): string {
  return `<span class="hexspin" style="display:inline-flex;align-items:stretch"><input type="text" maxlength="4" ${attr} value="${esc(val)}" style="width:${w}px;text-transform:uppercase"><span style="display:inline-flex;flex-direction:column"><button type="button" class="hs-b" data-hs="1" tabindex="-1">▲</button><button type="button" class="hs-b" data-hs="-1" tabindex="-1">▼</button></span></span>`;
}
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-hs]'); if (!b) return;
  const inp = b.closest('.hexspin')?.querySelector<HTMLInputElement>('input'); if (!inp || inp.disabled) return;
  const v = ((parseInt(inp.value, 16) || 0) + Number(b.dataset.hs) + 0x10000) & 0xffff;
  inp.value = v.toString(16).toUpperCase().padStart(4, '0'); inp.dispatchEvent(new Event('change', { bubbles: true }));
});
// Shared contact option lists (grid cells + contact page).
function ctRevertOpts(): [number, string][] {
  // OEM AU_RVRTPERS_Lov / QU_RVRTPERS_Lov = { SELECTED: 0 } — no "None"; raw 0 IS "Selected" (OEM-oracle audit 2026-12-22).
  return ([[0, 'Selected']] as [number, string][]).concat(trboChannels.map((ch) => [(((0x0ffb << 16) | ((ch.itemId as number) & 0xffff)) >>> 0), ch.name || '(unnamed)'] as [number, string]));   // OEM: plain names
}
function ctQciiSysOpts(): [number, string][] { return ([[0, 'None']] as [number, string][]).concat(trboQciiSystems.map((x) => [(((0x0f9e << 16) | x.itemId) >>> 0), x.name || '#' + x.itemId] as [number, string])); }
function ctMdcSysOpts(): [number, string][] { return ([[0, 'None']] as [number, string][]).concat(trboMdcSystems.map((x) => [(((0x0fcc << 16) | x.itemId) >>> 0), x.name || '#' + x.itemId] as [number, string])); }
// ── MOTOTRBO contact editor (OEM per-contact form page, IMG_0400/0402/0404/0406/0408) ──
// ONE form builder feeds both the inline tree page (OEM layout) and the grid double-click modal. Fields the OEM
// shows in Basic View come first in OEM order; every other field sits under "Advanced (Expert View)".
const expertBlock = (rows: string) => rows ? `<div class="trbo-expert"><div class="trbo-secbar">Advanced (Expert View)</div><div class="form4">${rows}</div></div>` : '';
function trboContactFormHtml(i: number): string {
  const c = trboContacts[i]; if (!c) return '';
  const nameRow = fieldRow('Contact Name', `<input type="text" maxlength="16" data-cf="name" value="${esc(c.name)}">`);
  const chRefOf = (ch: Record<string, any>) => ((0x0ffb << 16) | ((ch.itemId as number) & 0xffff)) >>> 0;
  const revertOpts = ([[0, 'Selected']] as [number, string][]).concat(trboChannels.map((ch, n) => [chRefOf(ch), `${ch.name || '(unnamed)'}`] as [number, string]));   // OEM: SELECTED = 0, no None
  const ring = fieldRow('Ring Style', `<select data-cf="ringType">${opts(Object.entries(CT_RING).map(([v, l]) => [Number(v), l]), c.ringType ?? 0)}</select>`);
  const txt = fieldRow('Text Message Alert Tone', `<select data-cf="txMsgAlertTone">${opts(Object.entries(CT_TXTALERT).map(([v, l]) => [Number(v), l]), c.txMsgAlertTone ?? 0)}</select>`);
  const rxTone = fieldRow('Call Receive Tone', `<span><input type="checkbox" data-cf="callRxTone"${c.callRxTone ? ' checked' : ''}></span>`);
  const callId = fieldRow('Call ID', `<input type="number" min="0" max="16777215" data-cf="callId" value="${c.callId}">`);
  if (c.kind === 'phone') {
    return `<div class="form4">${fieldRow('Number', `<input type="text" maxlength="21" data-cf="phoneNumber" value="${esc(c.phoneNumber ?? '')}">`)}</div>${expertBlock(nameRow)}`;
  }
  if (c.kind === 'capplus') {
    // Call Type is Editable=false in the OEM → displayed disabled, round-tripped.
    const route = fieldRow('Route Type', `<select data-cf="routeType">${opts(Object.entries(CT_ROUTE).filter(([v]) => Number(v) <= 2).map(([v, l]) => [Number(v), l]), c.routeType ?? 0)}</select>`);
    const ctype = fieldRow('Call Type', `<input type="text" value="${esc(CAPPLUS_CTYPES[c.callType ?? 1] ?? '')}" disabled title="Read-only in the Motorola CPS">`);
    return `<div class="form4">${callId}${route}${rxTone}</div>${expertBlock(nameRow + ctype + ring + txt)}`;
  }
  if (c.kind === 'analog') {
    const anOpts = Object.entries(ANALOG_CTYPES).map(([v, l]) => [Number(v), l]) as [number, string][];
    const mdcRefOf = (x: { itemId: number }) => ((0x0fcc << 16) | x.itemId) >>> 0;
    const mdcOpts = ([[0, 'None']] as [number, string][]).concat(trboMdcSystems.map((x) => [mdcRefOf(x), x.name || '#' + x.itemId] as [number, string]));
    const callIdHex = (c.callId >>> 0).toString(16).toUpperCase().padStart(4, '0');
    return `<div class="form4">
        ${fieldRow('Call ID (Hex)', hexSpin('data-cf="callIdHex"', callIdHex, 80))}
        ${fieldRow('MDC System', `<select data-cf="mdcSysRef">${opts(mdcOpts, (c.mdcSysRef ?? 0) >>> 0)}</select>`)}
      </div>${expertBlock(nameRow + fieldRow('Call Type', `<select data-cf="anType">${opts(anOpts, c.anType ?? 1)}</select>`))}`;   // Revert Channel (AU_RVRTPERS): OEM Applicable="NA" on every MDC call of this XPR 6550 → not shown; bytes kept
  }
  if (c.kind === 'qcii') {
    const cfOpts = [[0, 'Two Tone'], [1, 'Long Tone']] as [number, string][];
    const qsRefOf = (x: { itemId: number }) => ((0x0f9e << 16) | x.itemId) >>> 0;
    const qsOpts = ([[0, 'None']] as [number, string][]).concat(trboQciiSystems.map((x) => [qsRefOf(x), x.name || '#' + x.itemId] as [number, string]));
    const toneAfx = c.toneA ?? 0, toneBfx = c.toneB ?? 0;
    // OEM row: "Tone A Freq (Hz) [spinner]  Code [dropdown]" — one row per tone.
    const tone = (lab: string, f: string, fx: number) => fieldRow(lab, `<span style="display:inline-flex;align-items:center;gap:8px;white-space:nowrap"><input type="number" min="288.5" max="3086.0" step="0.1" data-cf="${f}" class="qu-hz" value="${(fx / 10).toFixed(1)}" style="width:100px"><label style="margin:0">Code</label><select class="qu-code" style="min-width:70px">${qciiCodeOptions(fx)}</select></span>`);
    return `<div class="form4">
        ${fieldRow('Quik-Call II System', `<select data-cf="qciiSysRef">${opts(qsOpts, (c.qciiSysRef ?? 0) >>> 0)}</select>`)}
        ${fieldRow('Revert Channel', `<select data-cf="revertRef">${opts(revertOpts, (c.revertRef ?? 0) >>> 0)}</select>`)}
        ${fieldRow('Call Format', `<select data-cf="callFormat">${opts(cfOpts, c.callFormat ?? 0)}</select>`)}
        ${tone('Tone A Freq (Hz)', 'toneAhz', toneAfx)}
        ${tone('Tone B Freq (Hz)', 'toneBhz', toneBfx)}
      </div>${expertBlock(nameRow + fieldRow('Strip TPL/DPL', `<span><input type="checkbox" data-cf="stripTones"${c.stripTones ? ' checked' : ''}></span>`))}`;
  }
  // Digital
  // OEM DU_CALLTYPE values (PCR.RadioFeatures.Consts): GRPCALL 1 / PRIVCALL 2 / DGTLALLSYSCALL 3 — the live read delivers these raw.
  // (Was [1 Private, 2 Group, 0 All]: every live-read group contact showed as "Private Call" — OEM-oracle audit 2026-12-22.)
  const ctOpts = [[1, 'Group Call'], [2, 'Private Call'], [3, 'All Call']] as [number, string][];
  const route = fieldRow('Route Type', `<select data-cf="routeType">${opts(Object.entries(CT_ROUTE).map(([v, l]) => [Number(v), l]), c.routeType ?? 0)}</select>`);
  return `<div class="form4">${callId}${route}</div>${expertBlock(nameRow + fieldRow('Call Type', `<select data-cf="callType">${opts(ctOpts, c.callType)}</select>`) + ring + txt + rxTone)}`;
}
// QCII Code dropdown picks a standard tone → sets the matching freq; editing the freq re-selects the code.
function wireQuCodes(root: HTMLElement, onSet?: (hz: HTMLInputElement) => void): void {
  root.querySelectorAll<HTMLInputElement>('.qu-hz').forEach((hz) => {
    const code = hz.parentElement?.querySelector<HTMLSelectElement>('.qu-code'); if (!code) return;
    code.addEventListener('change', () => { hz.value = (parseInt(code.value, 10) / 10).toFixed(1); onSet?.(hz); });
    hz.addEventListener('input', () => { code.innerHTML = qciiCodeOptions(Math.round((parseFloat(hz.value) || 0) * 10)); });
  });
}
// Read one [data-cf] control into the contact.
function applyCtField(c: typeof trboContacts[number], el: HTMLElement): void {
  const f = el.dataset.cf!;
  if (el instanceof HTMLInputElement && el.type === 'checkbox') { (c as any)[f] = el.checked; return; }
  const v = (el as HTMLInputElement | HTMLSelectElement).value;
  if (f === 'name') c.name = v;
  else if (f === 'phoneNumber') { c.phoneNumber = v.replace(/[^0-9*#Pp]/g, '').toUpperCase(); (el as HTMLInputElement).value = c.phoneNumber; }
  else if (f === 'callIdHex') c.callId = (parseInt(v, 16) || 0) & 0xffff;   // AU_CALLLSTID (MDC ANI id, hex)
  else if (f === 'toneAhz') c.toneA = Math.round((parseFloat(v) || 0) * 10); // QU_TONEATXFRE Hz → Hz×10
  else if (f === 'toneBhz') c.toneB = Math.round((parseFloat(v) || 0) * 10); // QU_TONEBTXFRE Hz → Hz×10
  else (c as any)[f] = parseInt(v, 10) || 0;
}
// OEM contact rules (DigitalCalls_* / CapacityPlusCalls_*, Matrix): Call ID is greyed for an All Call; Ring Style / Text Message
// Alert Tone / Call Receive Tone need Route Type Regular (digital: or Broadcast); Call Receive Tone is also greyed by General ▸
// Disable All Tones. Raw route: 0 Regular / 1 Option Board / 2 Non-IP Peripheral / 3 Broadcast.
function trboApplyContactRules(scope: ParentNode, c: Record<string, any>): void {
  const dig = c.kind === 'digital', cap = c.kind === 'capplus';
  if (c.kind === 'analog') {   // MDCCalls CallID_Hex: Call ID not editable for Analog All System Call (OEM .ctb: Disabled on Call3)
    const off = Number(c.anType) === 3;
    scope.querySelectorAll<HTMLElement>('[data-cf="callIdHex"]').forEach((el) => { (el as HTMLInputElement).disabled = off; el.parentElement?.querySelectorAll('button').forEach((b) => { (b as HTMLButtonElement).disabled = off; }); });
    return;
  }
  if (!dig && !cap) return;
  const route = Number(c.routeType) || 0, allCall = Number(c.callType) === 3;
  const routeOk = route === 0 || (dig && route === 3);
  const st: Record<string, boolean> = { callId: allCall, ringType: !routeOk, txMsgAlertTone: !routeOk, callRxTone: !routeOk || trboGenSetting('RC_DISABLEALLT') !== 0 };
  for (const [f, off] of Object.entries(st)) scope.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-cf="${f}"]`).forEach((el) => { el.disabled = off; });
}
// Tree contact node → inline OEM form page titled with the contact name; edits apply immediately (like the OEM).
function renderTrboContactPage(i: number): void {
  const c = trboContacts[i]; if (!c) return;
  selectView('trbo-ctpage');
  const sec = document.getElementById('view-trbo-ctpage'); if (!sec) return;
  sec.innerHTML = `<div class="trbo-title">${esc(c.name || '(unnamed)')}</div><div style="max-width:620px;margin:10px auto">${trboContactFormHtml(i)}</div>`;
  const touched = () => { trboContactsDirty = true; ($('write') as HTMLButtonElement).disabled = false; setStatus('idle', `Edited contact "${c.name}" — ⬆ Write to send edits to the radio (backed up + verified)`); };
  trboApplyContactRules(sec, c);
  sec.querySelectorAll<HTMLElement>('[data-cf]').forEach((el) => el.addEventListener('change', () => {
    applyCtField(c, el); touched(); trboApplyContactRules(sec, c);
    if (el.dataset.cf === 'name') { const t = sec.querySelector('.trbo-title'); if (t) t.textContent = c.name || '(unnamed)'; renderTrboTree(); }
  }));
  wireQuCodes(sec, (hz) => { applyCtField(c, hz); touched(); });
}
let ctDraftIdx = -1;
function openCtModal(i: number): void {
  const c = trboContacts[i]; if (!c) return;
  ctDraftIdx = i;
  $('ctmTitle').textContent = `${c.kind === 'qcii' ? 'Quik-Call II ' : ''}Contact ${i + 1} — ${c.name || '(unnamed)'}`;
  $('ctmBody').innerHTML = trboContactFormHtml(i);
  wireQuCodes($('ctmBody'));
  ($('ctModal')).classList.add('show');
}
function closeCtModal(): void { ($('ctModal')).classList.remove('show'); ctDraftIdx = -1; }
function saveCtModal(): void {
  if (ctDraftIdx < 0) return;
  const c = trboContacts[ctDraftIdx];
  $('ctmBody').querySelectorAll<HTMLElement>('[data-cf]').forEach((el) => applyCtField(c, el));
  trboContactsDirty = true;
  ($('write') as HTMLButtonElement).disabled = false;
  renderTrboContacts(trboContacts);
  setStatus('idle', `Edited contact ${ctDraftIdx + 1} — ⬆ Write to send edits to the radio (backed up + verified)`);
  closeCtModal();
}

// ── MOTOTRBO Telemetry (VIO) table + per-entry detail modal ──
// Enum labels from the decompiled TEL_*_Lov consts (RFResources display strings).
const TEL_ACTIONS: [number, string][] = [[0, 'None'], [1, 'Send Voltage High Command'], [2, 'Send Voltage Low Command'], [3, 'Send Toggle Voltage Command'], [4, 'Send Pulse Command'], [5, 'Send Status'], [6, 'Send Status w/ Text'], [7, 'Send Query Status Command'], [128, 'On Voltage High/Low Command'], [129, 'On Toggle Voltage Command'], [130, 'On Pulse Command']];
const TEL_MODES: [number, string][] = [[0, 'None'], [1, 'Digital'], [2, 'Capacity Plus'], [3, 'Local']];
const TEL_VIOS: [number, string][] = [[1, 'Telemetry VIO 1'], [2, 'Telemetry VIO 2'], [4, 'Telemetry VIO 3'], [8, 'Telemetry VIO 4'], [16, 'Telemetry VIO 5']]; // TEL_TGTVIO is a bitmask
function telLabel(list: [number, string][], v: number): string { return list.find(([x]) => x === v)?.[1] ?? String(v); }
function telChLabel(ref: number): string {
  if (ref === 0) return 'None'; if (ref === 0x0000ffff) return 'Selected';
  const id = ref & 0xffff; const i = trboChannels.findIndex((c) => c.itemId === id);
  return i >= 0 ? `${trboChannels[i].name || '(unnamed)'}` : `#${id}`;
}
function telOptLists() {
  const chOpts = ([[0, 'Selected']] as [number, string][])   /* OEM TEL_OTTRPIT_Lov: SELECTED = 0, no None (audit 2026-12-22) */.concat(trboChannels.map((ch, idx) => [(((0x0ffb << 16) | ((ch.itemId as number) & 0xffff)) >>> 0), `${ch.name || '(unnamed)'}`] as [number, string]));
  const callOpts = ([[0, 'None']] as [number, string][]).concat(trboContacts.filter((c) => c.kind === 'digital').map((c) => [(((0x0fbe << 16) | (c.itemId & 0xffff)) >>> 0), c.name || '#' + c.itemId] as [number, string]));
  const textOpts = ([[0, 'None']] as [number, string][]).concat(trboQuickText.map((s, idx) => [(((0x0fbb << 16) | (idx & 0xffff)) >>> 0), s || `Message ${idx + 1}`] as [number, string]));
  return { chOpts, callOpts, textOpts };
}
// OEM TelemetryListItems_Internal rules (rows 0-2 = Telemetry Button 1-3, rows 3-5 = VIO 1-3). TEL_IOCONFIG values:
// 0 None, 1 Voltage High, 2 Voltage Low, 3 Toggle, 4 Pulse, 5 Status, 6 Status w/ Text, 7 Query, 128/129/130 capable set/toggle/pulse.
// Action_ValidItemValue: buttons allow {0,4,7,1,2,3}; VIOs allow {0,130,129,128,5,6,4,1,2,3}. "Passive value setters" reset a
// greyed field to its default, which Massi mirrors so a greyed field never keeps a stale value (audit 2026-12-22).
function telActionsFor(row: number, cur: number): [number, string][] {
  const ok = row < 3 ? [0, 4, 7, 1, 2, 3] : [0, 130, 129, 128, 5, 6, 4, 1, 2, 3];
  return TEL_ACTIONS.filter(([v]) => ok.includes(v) || v === cur);
}
function trboTelRuleState(t: { ioConfig: number; mode: number }, row: number): Record<string, boolean> {
  const io = Number(t.ioConfig) || 0, mode = Number(t.mode) || 0, btn = row < 3, dig = mode === 1 || mode === 2;
  const vioOk = io !== 0 && !(btn && io === 7) && !(!btn && [5, 6, 128, 129, 130].includes(io));
  return {   // true = editable
    pulseMs: io === 130 && !btn,                       // PulseTime_ms_Editable
    mode: [1, 2, 3, 4, 5, 6, 7].includes(io),          // Mode_Editable
    channelRef: btn && dig,                            // Channel_Editable
    callRef: dig,                                      // Call_Editable
    targetVio: vioOk,                                  // TargetVIO_Editable
    textRef: io === 6,                                 // TextMessage_Editable
  };
}
function trboApplyTelRules(scope: ParentNode, t: any, row: number): void {
  const st = trboTelRuleState(t, row);
  if (!st.mode && t.mode) t.mode = 0;                  // Mode_ValueSetter
  if (!st.channelRef && t.channelRef) t.channelRef = 0;   // Channel_ValueSetter (→ Selected)
  if (Number(t.mode) === 0 && t.callRef) t.callRef = 0;   // Call_ValueSetter
  if (!st.targetVio && t.targetVio) t.targetVio = 0;   // TargetVIO_ValueSetter
  if (!st.textRef && t.textRef) t.textRef = 0;         // TextMessage_ValueSetter
  const st2 = trboTelRuleState(t, row);
  for (const [f, on] of Object.entries(st2)) scope.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-tf="${f}"]`).forEach((el) => {
    el.disabled = !on || (el as any).dataset.locked === '1';
    if (f !== 'pulseMs' && 'value' in el) { const v = String((t as any)[f] >>> 0); if ((el as HTMLSelectElement).value !== v && Array.from((el as HTMLSelectElement).options ?? []).some((o) => o.value === v)) (el as HTMLSelectElement).value = v; }
    if (f === 'pulseMs') (el as HTMLInputElement).style.visibility = on ? '' : 'hidden';   // OEM leaves the cell blank when not applicable
  });
}
function renderTrboTelemetry(entries: typeof trboTelemetry): void {
  const rows = document.getElementById('telRows'); if (!rows) return;
  // OEM IMG_0383: blue title bar, grid only (no intro text).
  const sec = document.getElementById('view-telemetry');
  const h2 = sec?.querySelector('h2'); if (h2) h2.className = 'trbo-title';
  const intro = sec?.querySelector(':scope > p'); if (intro) (intro as HTMLElement).hidden = true;
  const { chOpts, callOpts, textOpts } = telOptLists();
  // The XPR 6550 portable (Matrix) has NO telemetry block in its codeplug — the CPLayout defines TEL_* only for the
  // Matrix REPEATER (type 0x95) and other families (0x1000). The Motorola CPS still draws the 6 rows, so Massi does
  // too, greyed: edits can only be written when the read radio actually holds telemetry items.
  const writable = !trboFileMode && entries.length > 0;
  if (!entries.length) entries = ['Telemetry Button 1', 'Telemetry Button 2', 'Telemetry Button 3', 'Telemetry VIO 1', 'Telemetry VIO 2', 'Telemetry VIO 3']
    .map((feature, i) => ({ itemId: i, feature, desc: '', ioConfig: 0, mode: 0, pulseMs: 200, targetVio: 0, channelRef: 0, callRef: 0, textRef: 0 }));
  const note = sec?.querySelector<HTMLElement>(':scope > .trbo-telnote') ?? (() => { const n = document.createElement('p'); n.className = 'muted trbo-telnote'; n.style.cssText = 'text-align:center;font-size:12px;margin:4px 0 8px'; sec?.querySelector('h2')?.after(n); return n; })();
  note.textContent = writable ? '' : 'The XPR 6550 portable has no telemetry storage in its codeplug, so these entries are shown but not written to the radio.';
  note.hidden = writable;
  // OEM IMG_0383 column order: Feature | Description | Action | Pulse Time (ms) | Mode | Channel | Call | Target VIO |
  // Text Message — every cell but Feature is editable in place, like the OEM grid.
  const vioOpts = (v: number): [number, string][] => { const base = ([[0, 'None']] as [number, string][]).concat(TEL_VIOS); return base.some(([x]) => x === v) ? base : base.concat([[v, TEL_VIOS.filter(([bit]) => v & bit).map(([, l]) => l.replace('Telemetry ', '')).join(', ')]]); };
  rows.innerHTML = entries.length
    ? entries.map((t, i) => `<tr data-ti="${i}"><td>${esc(t.feature)}</td>
        <td><input type="text" maxlength="16" data-tf="desc" value="${esc(t.desc || '')}" style="width:120px"></td>
        <td><select data-tf="ioConfig">${opts(telActionsFor(i, t.ioConfig), t.ioConfig)}</select></td>
        <td class="num"><input type="number" min="200" max="50000" step="200" data-tf="pulseMs" value="${t.pulseMs ?? 0}" style="width:80px"></td>
        <td><select data-tf="mode">${opts(TEL_MODES, t.mode)}</select></td>
        <td><select data-tf="channelRef">${opts(chOpts, t.channelRef >>> 0)}</select></td>
        <td><select data-tf="callRef">${opts(callOpts, t.callRef >>> 0)}</select></td>
        <td><select data-tf="targetVio">${opts(vioOpts(t.targetVio), t.targetVio)}</select></td>
        <td><select data-tf="textRef">${opts(textOpts, t.textRef >>> 0)}</select></td></tr>`).join('')
    : '<tr><td colspan="9" class="placeholder">Read the radio to list telemetry entries.</td></tr>';
  rows.querySelectorAll<HTMLTableRowElement>('tr[data-ti]').forEach((tr) => {
    const t = entries[parseInt(tr.dataset.ti!, 10)];
    const ti = parseInt(tr.dataset.ti!, 10);
    trboApplyTelRules(tr, t, ti);
    if (!writable) { tr.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-tf]').forEach((el) => { el.disabled = true; }); return; }
    tr.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-tf]').forEach((el) => el.addEventListener('change', () => {
      const f = el.dataset.tf!; if (f === 'desc') t.desc = el.value; else (t as any)[f] = parseInt(el.value, 10) >>> 0;
      trboApplyTelRules(tr, t, ti);
      trboTelemetryDirty = true; ($('write') as HTMLButtonElement).disabled = false;
      setStatus('idle', `Edited ${t.feature} — ⬆ Write to send edits to the radio (backed up + verified)`);
    }));
    tr.addEventListener('dblclick', (ev) => { if (['INPUT', 'SELECT', 'OPTION'].includes((ev.target as HTMLElement).tagName)) return; openTelModal(parseInt(tr.dataset.ti!, 10)); });
  });
  trboRowSelect(document.getElementById('telTable') as HTMLTableElement | null);
}
let telDraftIdx = -1;
function openTelModal(i: number): void {
  const t = trboTelemetry[i]; if (!t) return;
  telDraftIdx = i;
  $('telmTitle').textContent = `${t.feature}`;
  const chRefOf = (ch: Record<string, any>) => ((0x0ffb << 16) | ((ch.itemId as number) & 0xffff)) >>> 0;
  const chOpts = ([[0, 'Selected']] as [number, string][])   /* OEM TEL_OTTRPIT_Lov: SELECTED = 0, no None (audit 2026-12-22) */.concat(trboChannels.map((ch, idx) => [chRefOf(ch), `${ch.name || '(unnamed)'}`] as [number, string]));
  const dcRefOf = (c: { itemId: number }) => ((0x0fbe << 16) | (c.itemId & 0xffff)) >>> 0;
  const callOpts = ([[0, 'None']] as [number, string][]).concat(trboContacts.filter((c) => c.kind === 'digital').map((c) => [dcRefOf(c), c.name || '#' + c.itemId] as [number, string]));
  const qtRefOf = (idx: number) => ((0x0fbb << 16) | (idx & 0xffff)) >>> 0;
  const textOpts = ([[0, 'None']] as [number, string][]).concat(trboQuickText.map((s, idx) => [qtRefOf(idx), s || `Message ${idx + 1}`] as [number, string]));
  const vioBoxes = TEL_VIOS.map(([bit, lbl]) => `<label style="display:inline-flex;align-items:center;gap:4px;margin-right:10px"><input type="checkbox" class="tel-vio" value="${bit}"${(t.targetVio & bit) ? ' checked' : ''}>${lbl}</label>`).join('');
  $('telmBody').innerHTML = `
    <div class="form4">
      ${fieldRow('Feature', `<input type="text" value="${esc(t.feature)}" disabled>`)}
      ${fieldRow('Description', `<input type="text" maxlength="16" data-tf="desc" value="${esc(t.desc)}">`)}
      ${fieldRow('Action', `<select data-tf="ioConfig">${opts(TEL_ACTIONS, t.ioConfig)}</select>`)}
      ${fieldRow('Mode', `<select data-tf="mode">${opts(TEL_MODES, t.mode)}</select>`)}
      ${fieldRow('Pulse Time (ms)', `<input type="number" min="200" max="50000" step="200" data-tf="pulseMs" value="${t.pulseMs}" style="width:120px">`)}
      ${fieldRow('Target VIO', `<span>${vioBoxes}</span>`)}
      ${fieldRow('Channel', `<select data-tf="channelRef">${opts(chOpts, t.channelRef >>> 0)}</select>`)}
      ${fieldRow('Call', `<select data-tf="callRef">${opts(callOpts, t.callRef >>> 0)}</select>`)}
      ${fieldRow('Text Message', `<select data-tf="textRef">${opts(textOpts, t.textRef >>> 0)}</select>`)}
    </div>`;
  ($('telModal')).classList.add('show');
}
function closeTelModal(): void { ($('telModal')).classList.remove('show'); telDraftIdx = -1; }
function saveTelModal(): void {
  if (telDraftIdx < 0) return;
  const t = trboTelemetry[telDraftIdx];
  $('telmBody').querySelectorAll<HTMLElement>('[data-tf]').forEach((el) => {
    const f = el.dataset.tf!; const v = (el as HTMLInputElement | HTMLSelectElement).value;
    if (f === 'desc') t.desc = v; else (t as any)[f] = parseInt(v, 10) || 0;
  });
  // Target VIO bitmask = OR of the checked VIO boxes.
  let vio = 0; $('telmBody').querySelectorAll<HTMLInputElement>('.tel-vio').forEach((el) => { if (el.checked) vio |= parseInt(el.value, 10); });
  t.targetVio = vio;
  trboTelemetryDirty = true;
  ($('write') as HTMLButtonElement).disabled = false;
  renderTrboTelemetry(trboTelemetry);
  setStatus('idle', `Edited ${t.feature} — ⬆ Write to send edits to the radio (backed up + verified)`);
  closeTelModal();
}

// ── Helpers: resolve a channel / contact by its stable itemId, for list-member display ──
function trboChByItemId(id: number): Record<string, any> | undefined { return trboChannels.find((c) => c.itemId === id); }
function trboChDisplay(id: number): string { const i = trboChannels.findIndex((c) => c.itemId === id); const c = trboChannels[i]; return c ? `${c.name || '(unnamed)'}` : `#${id}`; }
function trboCtByItemId(id: number): Record<string, any> | undefined { return trboContacts.find((c) => c.itemId === id); }
const trboDirtyLists = () => { trboListsDirty = true; ($('write') as HTMLButtonElement).disabled = false; };

// Generic OEM dual list (Available | Add >> / << Remove | Members). Click selects (multi), double-click moves,
// the buttons move the selection. `extra` renders under the Members column (e.g. Set/Clear Priority buttons).
function trboDualHtml(key: string, avail: Array<[number, string]>, members: Array<[number, string]>, extra = ''): string {
  const a = avail.map(([v, l]) => `<div class="dl-row dl-click" data-dv="${v}">${esc(l)}</div>`).join('') || '<div class="dl-empty">None available</div>';
  const m = members.map(([v, l], i) => `<div class="dl-row dl-click" data-dm="${i}" data-dmv="${v}">${l}</div>`).join('') || '<div class="dl-empty">No members</div>';
  return `<div class="trbo-dual" data-dual="${key}">
    <div class="dl-col"><div class="dl-head">Available</div><div class="dl-body">${a}</div></div>
    <div class="dl-mid"><button class="mini" data-dadd>Add &gt;&gt;</button><button class="mini" data-drem>&lt;&lt; Remove</button></div>
    <div class="dl-col"><div class="dl-head">Members</div><div class="dl-body">${m}</div>${extra}</div>
  </div>`;
}
function trboDualWire(root: HTMLElement, key: string, onAdd: (vals: number[]) => void, onRemove: (idxs: number[]) => void): void {
  const box = root.querySelector<HTMLElement>(`[data-dual="${key}"]`); if (!box) return;
  const sync = () => {
    const add = box.querySelector<HTMLButtonElement>('[data-dadd]'), rem = box.querySelector<HTMLButtonElement>('[data-drem]');
    if (add) add.disabled = !box.querySelector('[data-dv].sel'); if (rem) rem.disabled = !box.querySelector('[data-dm].sel');
    box.querySelectorAll<HTMLButtonElement>('[data-dpri]').forEach((b) => { b.disabled = box.querySelectorAll('[data-dm].sel').length !== 1; });
  };
  // Windows list-box behaviour: click selects just that row (on its side); Ctrl/Cmd/Shift-click adds or removes it.
  box.querySelectorAll<HTMLElement>('[data-dv],[data-dm]').forEach((el) => { el.onclick = (ev) => {
    const multi = ev.ctrlKey || ev.metaKey || ev.shiftKey; const side = el.hasAttribute('data-dv') ? '[data-dv]' : '[data-dm]';
    if (multi) el.classList.toggle('sel'); else { box.querySelectorAll(side).forEach((x) => x.classList.toggle('sel', x === el)); }
    sync(); }; });
  // OEM: the screen opens with the first Available item selected (else the first member), so its button is live.
  (box.querySelector<HTMLElement>('[data-dv]') ?? box.querySelector<HTMLElement>('[data-dm]'))?.classList.add('sel');
  sync();
  box.querySelectorAll<HTMLElement>('[data-dv]').forEach((el) => { el.ondblclick = () => onAdd([Number(el.dataset.dv)]); });
  box.querySelectorAll<HTMLElement>('[data-dm]').forEach((el) => { el.ondblclick = () => onRemove([Number(el.dataset.dm)]); });
  const add = box.querySelector<HTMLButtonElement>('[data-dadd]'), rem = box.querySelector<HTMLButtonElement>('[data-drem]');
  if (add) add.onclick = () => { const v = Array.from(box.querySelectorAll<HTMLElement>('[data-dv].sel')).map((e) => Number(e.dataset.dv)); if (!v.length) { setStatus('idle', 'Select items in Available first, then Add >>'); return; } onAdd(v); };
  if (rem) rem.onclick = () => { const v = Array.from(box.querySelectorAll<HTMLElement>('[data-dm].sel')).map((e) => Number(e.dataset.dm)).sort((x, y) => y - x); if (!v.length) { setStatus('idle', 'Select members first, then << Remove'); return; } onRemove(v); };
}

// OEM write order for scan members (decompiled PCR.RadioFeatures.CompileLogic SortScanMembers, run on every Packing):
// sort by channel RX frequency, Slot 1 before Slot 2. Its comparer never ranks a member with no channel ("Selected")
// below anything, and .NET sorts these short lists with a stable insertion sort — so "Selected" never moves and nothing
// crosses it: each run of members between "Selected" entries is sorted on its own, stably.
function trboOemScanOrder(members: number[]): number[] {
  const key = (id: number) => { const c = id >= TRBO_RAW_REF ? undefined : trboChByItemId(id); return c ? [Number(c.rxMHz) || 0, c.timeslot ?? 0] as [number, number] : null; };
  const out: number[] = []; let run: number[] = [];
  const flush = () => { run.map((id, i) => ({ id, i, k: key(id)! })).sort((a, b) => (a.k[0] - b.k[0]) || (a.k[1] - b.k[1]) || (a.i - b.i)).forEach((x) => out.push(x.id)); run = []; };
  for (const id of members) { if (key(id)) run.push(id); else { flush(); out.push(id); } }
  flush();
  return out;
}
function renderTrboScans(lists: typeof trboScanLists): void {
  const list = document.getElementById('sclist'); const detail = document.getElementById('scdetail');
  const st = document.getElementById('scStatus'); if (st) st.textContent = 'up to 15 channels per scan list';
  if (!list) return;
  list.innerHTML = lists.length
    ? lists.map((s, i) => `<div class="row" data-trbo-scan="${i}"${i === trboScSel ? ' class="sel"' : ''}><span>${esc(s.name) || '(unnamed)'}</span><span class="c">${(trboScMembers[s.itemId] ?? []).length} ch</span></div>`).join('')
    : '<div class="placeholder">Read the radio to list scan lists.</div>';
  list.querySelectorAll<HTMLElement>('.row[data-trbo-scan]').forEach((row) => {
    row.addEventListener('click', () => {
      trboScSel = Number(row.dataset.trboScan);
      list.querySelectorAll('.row').forEach((r) => r.classList.remove('sel')); row.classList.add('sel');
      ($<HTMLButtonElement>('sc-del')).disabled = false;
      renderTrboScanDetail(lists[trboScSel]);
    });
  });
  if (detail) {
    if (!lists.length) { detail.classList.add('empty'); detail.textContent = 'Read the radio to list scan lists.'; trboScSel = -1; }
    else { const i = trboScSel >= 0 && trboScSel < lists.length ? trboScSel : 0; trboScSel = i; (list.querySelector(`.row[data-trbo-scan="${i}"]`) as HTMLElement | null)?.classList.add('sel'); renderTrboScanDetail(lists[i]); ($<HTMLButtonElement>('sc-del')).disabled = false; }
  }
}
function renderTrboScanDetail(s: typeof trboScanLists[number]): void {
  const detail = document.getElementById('scdetail'); if (!detail || !s) return;
  detail.classList.remove('empty');
  if (s.itemId < 0) {  // new, unwritten: the radio assigns its id on write; add channels after re-read
    detail.innerHTML = `<div class="frow" style="margin-bottom:6px;gap:6px"><b>Scan list name</b><input id="scName" type="text" maxlength="16" value="${esc(s.name)}" style="width:200px"><span class="muted">new (unsaved)</span></div>
      <div class="placeholder" style="margin-top:8px">New scan list. Write it to the radio and Read again, then add channels and priorities.</div>`;
    (document.getElementById('scName') as HTMLInputElement).oninput = (e) => { s.name = (e.target as HTMLInputElement).value; trboDirtyLists(); const sp = document.querySelector('#sclist .row.sel span'); if (sp) sp.textContent = s.name || '(unnamed)'; };
    return;
  }
  const members = trboScMembers[s.itemId] ?? (trboScMembers[s.itemId] = []);
  const pri = trboScPri[s.itemId] ?? (trboScPri[s.itemId] = { p1: -1, p2: -1, dtx: -1 });
  const inList = new Set(members);
  // OEM option sets: Priority 1 = None + list members; Priority 2 = None + Selected + members; TX Designated
  // Channel = None + Selected + channels. Any other value already on the radio is shown and kept verbatim.
  const chanOpt = (sel: number, opt: { selected: boolean; membersOnly: boolean }) => {
    const pool = opt.membersOnly ? trboChannels.filter((c) => inList.has(c.itemId)) : trboChannels;
    let h = `<option value="-1"${sel < 0 ? ' selected' : ''}>None</option>`;
    if (opt.selected || sel === TRBO_SELECTED_RAW) h += `<option value="${TRBO_SELECTED_RAW}"${sel === TRBO_SELECTED_RAW ? ' selected' : ''}>Selected</option>`;
    h += pool.map((c) => `<option value="${c.itemId}"${c.itemId === sel ? ' selected' : ''}>${esc(c.name || '(unnamed)')}</option>`).join('');
    if (sel >= 0 && sel !== TRBO_SELECTED_RAW && !pool.some((c) => c.itemId === sel)) h += `<option value="${sel}" selected>${sel >= TRBO_RAW_REF ? esc(trboRawRefLabel(sel)) : esc((trboChByItemId(sel)?.name || trboChDisplay(sel)) + ' (not in list)')}</option>`;
    return h;
  };
  // OEM IMG_0419: Available | Add >> / << Remove | Members (+ Set/Clear Priority 1/2 under Members), then Talkback,
  // PL Type, TX Designated Channel. Channel Marker / Signaling Hold / Priority Sample are Expert-only.
  const nm = (id: number) => esc(id >= TRBO_RAW_REF ? trboRawRefLabel(id) : (trboChByItemId(id)?.name || trboChDisplay(id)));
  const avail: Array<[number, string]> = (inList.has(TRBO_SELECTED_RAW) ? [] : [[TRBO_SELECTED_RAW, 'Selected'] as [number, string]])
    .concat(trboChannels.filter((c) => !inList.has(c.itemId)).map((c) => [c.itemId as number, c.name || '(unnamed)'] as [number, string]));
  const badge = (id: number) => id === pri.p1 ? ' <span class="pill" title="Priority 1">P1</span>' : id === pri.p2 ? ' <span class="pill" title="Priority 2">P2</span>' : '';
  const mem: Array<[number, string]> = members.map((id) => [id, nm(id) + badge(id)]);
  const priBtns = `<div style="display:flex;flex-direction:column;gap:6px;align-items:center;margin-top:10px">
      <button class="mini" id="scSetP1" data-dpri>Set/Clear Priority 1</button><button class="mini" id="scSetP2" data-dpri>Set/Clear Priority 2</button></div>`;
  detail.innerHTML =
    `${trboDualHtml('scan', avail, mem, priBtns)}
     <div class="form4" style="max-width:520px;margin:14px auto 0">
       <label>Talkback</label><span><input type="checkbox" id="scTalkback"${s.talkback ? ' checked' : ''}></span>
       <label>PL Type</label><select id="scPlType">${opts(Object.entries(SCAN_PL_TYPES).map(([v, l]) => [Number(v), l]), s.plType ?? 3)}</select>
       <label>TX Designated Channel</label><select id="scDtx">${chanOpt(pri.dtx, { selected: true, membersOnly: false })}</select>
     </div>
     <div class="trbo-expert"><div class="trbo-secbar">Advanced (Expert View)</div><div class="form4" style="max-width:520px;margin:0 auto">
       <label>Scan List Name</label><input id="scName" type="text" maxlength="16" value="${esc(s.name)}">
       <label>Channel Marker</label><span><input type="checkbox" id="scChanMarker"${s.channelMarker ? ' checked' : ''}></span>
       <label>Signaling Hold Time (ms)</label><input type="number" id="scSigHold" min="50" max="6375" step="25" value="${s.signalingHoldMs ?? 2000}">
       <label>Priority Sample Time (ms)</label><input type="number" id="scPrioSamp" min="750" max="7750" step="250" value="${s.prioritySampleMs ?? 2000}"${(pri.p1 ?? -1) < 0 ? ' disabled title="OEM: needs a Priority 1 member (PrioritySampleTime_ms_Editable)"' : ''}>
     </div></div>`;
  const re = () => { trboDirtyLists(); const row = document.querySelector('#sclist .row.sel .c'); if (row) row.textContent = `${members.length} ch`; renderTrboScanDetail(s); (document.querySelector('#sclist .row.sel') as HTMLElement | null)?.classList.add('sel'); };
  (document.getElementById('scName') as HTMLInputElement).oninput = (e) => { s.name = (e.target as HTMLInputElement).value; trboDirtyLists(); const sp = document.querySelector('#sclist .row.sel span'); if (sp) sp.textContent = s.name || '(unnamed)'; };
  (document.getElementById('scDtx') as HTMLSelectElement).onchange = (e) => { pri.dtx = parseInt((e.target as HTMLSelectElement).value, 10); trboDirtyLists(); };
  (document.getElementById('scPlType') as HTMLSelectElement).onchange = (e) => { s.plType = parseInt((e.target as HTMLSelectElement).value, 10) || 0; trboDirtyLists(); };
  (document.getElementById('scTalkback') as HTMLInputElement).onchange = (e) => { s.talkback = (e.target as HTMLInputElement).checked; trboDirtyLists(); };
  (document.getElementById('scChanMarker') as HTMLInputElement).onchange = (e) => { s.channelMarker = (e.target as HTMLInputElement).checked; trboDirtyLists(); };
  (document.getElementById('scSigHold') as HTMLInputElement).onchange = (e) => { s.signalingHoldMs = parseInt((e.target as HTMLInputElement).value, 10) || 0; trboDirtyLists(); };
  (document.getElementById('scPrioSamp') as HTMLInputElement).onchange = (e) => { s.prioritySampleMs = parseInt((e.target as HTMLInputElement).value, 10) || 0; trboDirtyLists(); };
  trboDualWire(detail, 'scan', (vals) => { members.push(...vals); re(); }, (idxs) => {
    for (const i of idxs) { const id = members[i]; if (id === pri.p1) pri.p1 = -1; if (id === pri.p2) pri.p2 = -1; members.splice(i, 1); }
    re();
  });
  // Set/Clear Priority: toggles the ONE selected member. Priority 1 can't be "Selected" (OEM option set).
  const setPri = (which: 'p1' | 'p2') => {
    const sel = Array.from(detail.querySelectorAll<HTMLElement>('[data-dual="scan"] [data-dm].sel'));
    if (sel.length !== 1) { setStatus('idle', 'Select one member, then Set/Clear Priority'); return; }
    const id = Number(sel[0].dataset.dmv);
    if (which === 'p1' && id === TRBO_SELECTED_RAW) { setStatus('idle', 'Priority 1 can\'t be "Selected"'); return; }
    // OEM: Priority 2 is greyed while Priority 1 is None (its .ctb of the radio: SP_PR2MEM Applicable="Disabled" with P1 None).
    if (which === 'p2' && (pri.p1 ?? -1) < 0 && pri.p2 !== id) { setStatus('idle', 'Set Priority 1 first — the Motorola CPS greys Priority 2 until Priority 1 is set'); return; }
    if (pri[which] === id) pri[which] = -1;
    else { pri[which] = id; const other = which === 'p1' ? 'p2' : 'p1'; if (pri[other] === id) pri[other] = -1; }
    re();
  };
  (document.getElementById('scSetP1') as HTMLButtonElement).onclick = () => setPri('p1');
  (document.getElementById('scSetP2') as HTMLButtonElement).onclick = () => setPri('p2');
}

function renderTrboRxGroups(groups: typeof trboRxGroups): void {
  const rows = document.getElementById('rgRows'); const detail = document.getElementById('rgdetail'); if (!rows) return;
  // OEM tree splits RX Group Lists into Digital / Capacity Plus. Both are the same editable dual-list screen
  // (= OEM IMG_0411/0413); Digital members are digital talkgroups (RX_TG_LIST 0x0FB5), Capacity Plus members
  // are Capacity Plus contacts (CAPPLUS_RX_TG_LIST 0x0FA1). Both write via the same proven list machinery.
  const flt = trboIsMode() ? trboRxFilter : null;
  const title = rows.closest('section')?.querySelector('h2');
  if (title && trboIsMode()) title.textContent = flt === 'capplus' ? 'RX Group Lists ▸ Capacity Plus' : flt === 'digital' ? 'RX Group Lists ▸ Digital' : 'RX Group Lists';
  if (flt === 'capplus') {
    // Capacity Plus RX group lists — fully editable (name + member dual-list + add/delete), same machinery as the
    // Digital RX node and the Cap+ Voice/Data editors. His radio is conventional so a populated Cap+ write is not
    // HW-exercised, but the encoder is identical to the HW-proven digital-RX path (integrity covers 4001/4000).
    rows.innerHTML = trboCapRxGroups.length
      ? trboCapRxGroups.map((g, i) => `<tr data-crg="${i}"${i === trboCapRxSel ? ' class="sel"' : ''}><td class="num">${i + 1}</td><td>${esc(g.name) || '(unnamed)'}</td><td class="num">${(trboCapRxMembers[g.itemId] ?? []).length}</td><td>${esc((trboCapRxMembers[g.itemId] ?? []).map((id) => trboContacts.find((c) => c.kind === 'capplus' && c.itemId === id)?.name || '#' + id).join(', '))}</td></tr>`).join('')
      : '<tr><td colspan="4" class="placeholder">No Capacity Plus RX group lists in this codeplug.</td></tr>';
    rows.querySelectorAll<HTMLTableRowElement>('tr[data-crg]').forEach((tr) => tr.addEventListener('click', () => {
      trboCapRxSel = Number(tr.dataset.crg); rows.querySelectorAll('tr[data-crg]').forEach((x) => x.classList.toggle('sel', x === tr));
      ($<HTMLButtonElement>('rg-del')).disabled = false; renderTrboCapRxDetail(trboCapRxGroups[trboCapRxSel] as any);
    }));
    const st0 = document.getElementById('rgStatus'); if (st0) st0.textContent = trboCapRxGroups.length ? `${trboCapRxGroups.length} Capacity Plus group(s)` : '';
    if (detail) {
      if (!trboCapRxGroups.length) { detail.classList.add('empty'); detail.textContent = 'Read the radio to list Capacity Plus RX group lists.'; trboCapRxSel = -1; }
      else { const i = trboCapRxSel >= 0 && trboCapRxSel < trboCapRxGroups.length ? trboCapRxSel : 0; trboCapRxSel = i; (rows.querySelector(`tr[data-crg="${i}"]`) as HTMLElement | null)?.classList.add('sel'); renderTrboCapRxDetail(trboCapRxGroups[i] as any); ($<HTMLButtonElement>('rg-del')).disabled = false; }
    }
    return;
  }
  rows.innerHTML = groups.length
    ? groups.map((g, i) => `<tr data-rg="${i}"${i === trboRxSel ? ' class="sel"' : ''}><td class="num">${i + 1}</td><td>${esc(g.name) || '(unnamed)'}</td><td class="num">${(trboRxMembers[g.itemId] ?? []).length}</td><td>${esc((trboRxMembers[g.itemId] ?? []).map((id) => trboContacts.find((c) => c.kind === 'digital' && c.itemId === id)?.name || '#' + id).join(', '))}</td></tr>`).join('')
    : '<tr><td colspan="4" class="placeholder">Read the radio to list RX group lists.</td></tr>';
  rows.querySelectorAll<HTMLTableRowElement>('tr[data-rg]').forEach((tr) => tr.addEventListener('click', () => {
    trboRxSel = Number(tr.dataset.rg); rows.querySelectorAll('tr[data-rg]').forEach((x) => x.classList.toggle('sel', x === tr));
    ($<HTMLButtonElement>('rg-del')).disabled = false; renderTrboRxDetail(groups[trboRxSel]);
  }));
  const st = document.getElementById('rgStatus'); if (st) st.textContent = groups.length ? `${groups.length} group(s)` : '';
  if (detail) {
    if (!groups.length) { detail.classList.add('empty'); detail.textContent = 'Read the radio to list RX group lists.'; trboRxSel = -1; }
    else { const i = trboRxSel >= 0 && trboRxSel < groups.length ? trboRxSel : 0; trboRxSel = i; (rows.querySelector(`tr[data-rg="${i}"]`) as HTMLElement | null)?.classList.add('sel'); renderTrboRxDetail(groups[i]); ($<HTMLButtonElement>('rg-del')).disabled = false; }
  }
}
function renderTrboRxDetail(g: typeof trboRxGroups[number]): void {
  const detail = document.getElementById('rgdetail'); if (!detail || !g) return;
  detail.classList.remove('empty');
  if (g.itemId < 0) {  // new, unwritten: add contacts after write + re-read
    detail.innerHTML = `<div class="frow" style="margin-bottom:6px;gap:6px"><b>Group list name</b><input id="rgName" type="text" maxlength="16" value="${esc(g.name)}" style="width:200px"><span class="muted">new (unsaved)</span></div>
      <div class="placeholder" style="margin-top:8px">New RX group list. Write it to the radio and Read again, then add contacts.</div>`;
    (document.getElementById('rgName') as HTMLInputElement).oninput = (e) => { g.name = (e.target as HTMLInputElement).value; trboDirtyLists(); const nc = document.querySelector('#rgRows tr.sel td:nth-child(2)'); if (nc) nc.textContent = g.name || '(unnamed)'; };
    return;
  }
  const members = trboRxMembers[g.itemId] ?? (trboRxMembers[g.itemId] = []);
  const inList = new Set(members);
  // RX group members are GROUP-type digital contacts (talkgroups), per the OEM rule. OEM IMG_0411 = dual list only;
  // the list name is edited in Expert View.
  const pool = trboContacts.filter((c) => c.kind === 'digital' && c.callType === 1);   // DU_CALLTYPE GRPCALL = 1
  const byId = (id: number) => trboContacts.find((x) => x.kind === 'digital' && x.itemId === id);
  detail.innerHTML = trboDualHtml('rx', pool.filter((c) => !inList.has(c.itemId)).map((c) => [c.itemId, c.name || '(unnamed)']),
      members.map((id) => [id, esc(byId(id)?.name || '#' + id)])) +
    `<div class="trbo-expert"><div class="trbo-secbar">Advanced (Expert View)</div><div class="form4" style="max-width:520px;margin:0 auto"><label>Group List Name</label><input id="rgName" type="text" maxlength="16" value="${esc(g.name)}"></div></div>`;
  const re = () => { trboDirtyLists(); const c = document.querySelector('#rgRows tr.sel td:nth-child(3)'); if (c) c.textContent = String(members.length); renderTrboRxDetail(g); };
  (document.getElementById('rgName') as HTMLInputElement).oninput = (e) => { g.name = (e.target as HTMLInputElement).value; trboDirtyLists(); const nc = document.querySelector('#rgRows tr.sel td:nth-child(2)'); if (nc) nc.textContent = g.name || '(unnamed)'; };
  trboDualWire(detail, 'rx', (vals) => { members.push(...vals); re(); }, (idxs) => { for (const i of idxs) members.splice(i, 1); re(); });
}
// Capacity Plus RX group detail — mirrors renderTrboRxDetail, but members are Capacity Plus GROUP contacts
// (= OEM "Capacity Plus - Single Site Groups"), tracked in trboCapRxMembers and written via the Cap+ RX path.
function renderTrboCapRxDetail(g: typeof trboRxGroups[number]): void {
  const detail = document.getElementById('rgdetail'); if (!detail || !g) return;
  detail.classList.remove('empty');
  if (g.itemId < 0) {  // new, unwritten: add contacts after write + re-read
    detail.innerHTML = `<div class="frow" style="margin-bottom:6px;gap:6px"><b>Group list name</b><input id="crgName" type="text" maxlength="16" value="${esc(g.name)}" style="width:200px"><span class="muted">new (unsaved)</span></div>
      <div class="placeholder" style="margin-top:8px">New Capacity Plus RX group list. Write it to the radio and Read again, then add contacts.</div>`;
    (document.getElementById('crgName') as HTMLInputElement).oninput = (e) => { g.name = (e.target as HTMLInputElement).value; trboDirtyLists(); const nc = document.querySelector('#rgRows tr.sel td:nth-child(2)'); if (nc) nc.textContent = g.name || '(unnamed)'; };
    return;
  }
  const members = trboCapRxMembers[g.itemId] ?? (trboCapRxMembers[g.itemId] = []);
  const inList = new Set(members);
  // Cap+ RX group members are GROUP-type Capacity Plus contacts (Single Site Groups). Cap+ contacts use the
  // CAPPLUS_CTYPES encoding where Group Call = 1 (NOT 2 — that is the digital-contact CALL_TYPES value).
  const pool = trboContacts.filter((c) => c.kind === 'capplus' && c.callType === 1);
  // Members reference CAPACITY_PLUS_UCL contacts by THEIR id — look up only Capacity Plus contacts (ids overlap
  // with digital contacts: Cap+ #0 is not digital #0; audit 2026-12-19 caught it showing the digital 'Massimo').
  const capById = (id: number) => trboContacts.find((c) => c.kind === 'capplus' && c.itemId === id);
  detail.innerHTML = trboDualHtml('crx', pool.filter((c) => !inList.has(c.itemId)).map((c) => [c.itemId, c.name || '(unnamed)']),
      members.map((id) => [id, esc(capById(id)?.name || '#' + id)])) +
    `<div class="trbo-expert"><div class="trbo-secbar">Advanced (Expert View)</div><div class="form4" style="max-width:520px;margin:0 auto"><label>Group List Name</label><input id="crgName" type="text" maxlength="16" value="${esc(g.name)}"></div></div>`;
  const re = () => { trboDirtyLists(); const c = document.querySelector('#rgRows tr.sel td:nth-child(3)'); if (c) c.textContent = String(members.length); renderTrboCapRxDetail(g); };
  (document.getElementById('crgName') as HTMLInputElement).oninput = (e) => { g.name = (e.target as HTMLInputElement).value; trboDirtyLists(); const nc = document.querySelector('#rgRows tr.sel td:nth-child(2)'); if (nc) nc.textContent = g.name || '(unnamed)'; };
  trboDualWire(detail, 'crx', (vals) => { members.push(...vals); re(); }, (idxs) => { for (const i of idxs) members.splice(i, 1); re(); });
}

function renderTrboOneTouch(slots: Array<{ slot: number; callMode: number; callType: number; contactRef: number; textRef: number; channelRef?: number }>): void {
  const rows = document.getElementById('otRows'); if (!rows) return;
  const MODE: Record<number, string> = { 0: 'None', 1: 'Call', 2: 'Text', 3: 'Alert' };
  const TYPE: Record<number, string> = { 0: 'All Call', 1: 'Private', 2: 'Group' };
  const data = slots.length ? slots : Array.from({ length: 6 }, (_, i) => ({ slot: i + 1, callMode: 0, callType: 0, contactRef: 0, textRef: 0 }));
  rows.innerHTML = data.map((s) => `<tr>
    <td class="num">${s.slot}</td>
    <td>${esc(MODE[s.callMode] ?? String(s.callMode))}</td>
    <td>${s.contactRef ? 'Contact' : '<span class="muted">—</span>'}</td>
    <td>${s.contactRef ? esc((trboContacts.find((c) => c.kind === 'digital' && c.itemId === (s.contactRef & 0xffff)) ?? trboCtByItemId(s.contactRef & 0xffff))?.name || '#' + (s.contactRef & 0xffff)) : '<span class="muted">—</span>'}</td>
    <td>${esc(TYPE[s.callType] ?? String(s.callType))}</td>
    <td>${s.textRef ? '#' + (s.textRef & 0xffff) : '<span class="muted">—</span>'}</td></tr>`).join('');
}
function renderTrboProgramKeys(keys: Array<{ key: number; mode: number; contactRef: number }>): void {
  const rows = document.getElementById('pgkRows'); if (!rows) return;
  const MODE: Record<number, string> = { 0: 'None', 1: 'Digital', 2: 'Capacity Plus', 3: 'Phone' };
  const data = keys.length ? keys : Array.from({ length: 10 }, (_, i) => ({ key: i, mode: 0, contactRef: 0 }));
  rows.innerHTML = data.map((k) => `<tr>
    <td class="num">${k.key}</td>
    <td>${esc(MODE[k.mode] ?? String(k.mode))}</td>
    <td>${k.contactRef ? esc((trboContacts.find((c) => c.kind === 'digital' && c.itemId === (k.contactRef & 0xffff)) ?? trboCtByItemId(k.contactRef & 0xffff))?.name || '#' + (k.contactRef & 0xffff)) : '<span class="muted">—</span>'}</td></tr>`).join('');
}
// Text Messages (Quick Text) — EDITABLE for MOTOTRBO. Renders inline text inputs from the editable
// buffer `trboQuickTextEdit`; +Add appends a row, the ✕ on a row deletes it, typing edits in place.
// On Write the whole list is sent as `quickTextEdits` → applyQuickText rebuilds the 0x0FBB item set.
// (The #qt-add/#qt-del header buttons are shared with the HD2; this re-binds qt-add for MOTOTRBO and
// uses a per-row ✕ for delete, so it does not collide with the HD2's select-row model.)
// OEM Text Messages (IMG_0382): title bar, [Add] [Delete], then a grid = row-selector column + "Message".
// Rendered into its own box (the shared HD2 Quick Text toolbar/grid is hidden for MOTOTRBO).
let trboQtSel = -1;
function renderTrboQuickText(): void {
  const sec = document.getElementById('view-quicktext'); if (!sec) return;
  sec.classList.add('trbo-own');
  let box = sec.querySelector<HTMLElement>(':scope > .trbo-ownbox');
  if (!box) { box = document.createElement('div'); box.className = 'trbo-ownbox'; sec.prepend(box); }
  const buf = trboQuickTextEdit;
  if (trboQtSel >= buf.length) trboQtSel = buf.length - 1;
  if (trboQtSel < 0 && buf.length) trboQtSel = 0;   // OEM: first row current on entry (Delete enabled)
  box.innerHTML = `<div class="trbo-title">Text Messages</div>
    <div style="text-align:center;margin:8px 0"><button id="trboQtAdd">Add</button> <button id="trboQtDel"${trboQtSel < 0 ? ' disabled' : ''}>Delete</button></div>
    <table class="grid" style="max-width:520px;margin:0 auto"><thead><tr><th class="trbo-rowsel"></th><th>Message</th></tr></thead><tbody>${buf.map((m, i) => `<tr data-qi="${i}"${i === trboQtSel ? ' class="sel"' : ''}><td class="trbo-rowsel">${i === trboQtSel ? '▶' : ''}</td><td><input type="text" class="qt-in" data-i="${i}" data-sf="QTMSG_QCKTXTMSG" value="${esc(m)}" maxlength="200" style="width:100%"></td></tr>`).join('')}</tbody></table>`;
  const dirty = () => { trboQuickTextDirty = true; ($('write') as HTMLButtonElement).disabled = false; };
  box.querySelectorAll<HTMLInputElement>('.qt-in').forEach((el) => {
    el.addEventListener('input', () => { trboQuickTextEdit[parseInt(el.dataset.i!, 10)] = el.value; dirty(); });
    el.addEventListener('focus', () => { const i = parseInt(el.dataset.i!, 10); if (i !== trboQtSel) { trboQtSel = i; box!.querySelectorAll('tr[data-qi]').forEach((tr) => { const on = Number((tr as HTMLElement).dataset.qi) === i; tr.classList.toggle('sel', on); (tr.firstElementChild as HTMLElement).textContent = on ? '▶' : ''; }); (document.getElementById('trboQtDel') as HTMLButtonElement).disabled = false; } });
  });
  box.querySelectorAll<HTMLElement>('tr[data-qi] td.trbo-rowsel').forEach((td) => td.addEventListener('click', () => { trboQtSel = Number((td.parentElement as HTMLElement).dataset.qi); renderTrboQuickText(); }));
  (document.getElementById('trboQtAdd') as HTMLButtonElement).onclick = () => { trboQuickTextEdit.push(''); trboQtSel = trboQuickTextEdit.length - 1; dirty(); renderTrboQuickText(); box!.querySelector<HTMLInputElement>(`.qt-in[data-i="${trboQtSel}"]`)?.focus(); };
  (document.getElementById('trboQtDel') as HTMLButtonElement).onclick = () => { if (trboQtSel < 0) return; trboQuickTextEdit.splice(trboQtSel, 1); trboQtSel = Math.min(trboQtSel, trboQuickTextEdit.length - 1); dirty(); renderTrboQuickText(); };
}

// Network (NETSET): data-driven form. Renders controls up front; IP fields as dotted quads, ports
// as numbers. Read-only fields (Radio IP, Forward-to-PC IP, LRRP/Air-Tracer ports) are disabled.
function renderTrboNetwork(fields: typeof trboNetwork): void {
  const sec = document.getElementById('view-network'); if (!sec) return;
  // IP addresses = the OEM 4-octet box (four 0-255 cells joined into one dotted-quad value).
  const ipBox = (name: string, v: string, disabled: boolean) => {
    const o = String(v || '0.0.0.0').split('.'); while (o.length < 4) o.push('0');
    // OEM IP-address control: ONE bordered box with four 3-digit cells separated by dots.
    return `<span class="trbo-ip" data-ipf="${name}">${o.slice(0, 4).map((x, i) =>
      `${i ? '.' : ''}<input type="text" inputmode="numeric" maxlength="3" class="ip-oct" value="${parseInt(x, 10) || 0}"${disabled ? ' disabled' : ''}>`).join('')}</span>`;
  };
  const ctl = (f: typeof fields[number]): string => {
    if (f.kind === 'ip') return ipBox(f.name, String(f.value), !f.editable);
    if (!f.editable) return `<input type="text" value="${esc(String(f.value))}" disabled>`;
    if (f.kind === 'enum' && (f as any).options) return `<select data-nf="${f.name}">${opts((f as any).options, Number(f.value))}</select>`;
    const mm = (f.min !== undefined ? ` min="${f.min}"` : '') + (f.max !== undefined ? ` max="${f.max}"` : '');
    return `<input type="number" data-nf="${f.name}"${mm} value="${Number(f.value)}">`;
  };
  // OEM IMG_0386 Basic View: Radio IP above the section, then "Radio Network" = CAI Network + CAI Group Network.
  // Every other NETSET field is Expert-only.
  const by = (n: string) => fields.find((f) => f.name === n);
  const rip = by('NETSET_RDIPADDR');
  const basicNames = ['NETSET_CAINETID', 'NETSET_CAIGRPNETID'];
  const basic = basicNames.map(by).filter((f): f is typeof fields[number] => !!f);
  const extra = fields.filter((f) => f.name !== 'NETSET_RDIPADDR' && !basicNames.includes(f.name));
  sec.innerHTML = fields.length
    ? `<div class="trbo-title">Network</div>
       <div class="trbo-anchors"><a href="#net-top">Top</a><a href="#net-sec">Radio Network</a></div>
       <div class="trbo-form" id="net-top">${rip ? fieldRow(rip.label, ctl(rip)) : ''}</div>
       <div class="trbo-secbar" id="net-sec">Radio Network</div>
       <div class="trbo-form">${basic.map((f) => fieldRow(f.label, ctl(f))).join('')}</div>
       ${extra.length ? `<div class="trbo-expert"><div class="trbo-secbar">Advanced (Expert View)</div><div class="trbo-form">${extra.map((f) => fieldRow(f.label, ctl(f))).join('')}</div></div>` : ''}`
    : `<div class="trbo-title">Network</div><p class="muted" style="text-align:center;margin-top:14px">Read the radio or open a .ctb to load network settings.</p>`;
  const touched = () => { trboDirty = true; ($('write') as HTMLButtonElement).disabled = false; setStatus('idle', 'Network setting edited — ⬆ Write to send to the radio'); };
  sec.querySelectorAll<HTMLInputElement>('[data-nf]').forEach((el) => {
    el.addEventListener('change', () => { trboNetworkEdits[el.dataset.nf!] = parseInt(el.value, 10) || 0; touched(); });
  });
  sec.querySelectorAll<HTMLElement>('[data-ipf]').forEach((box) => {
    box.querySelectorAll<HTMLInputElement>('.ip-oct').forEach((oct) => oct.addEventListener('change', () => {
      let n = parseInt(oct.value, 10); if (!Number.isFinite(n) || n < 0) n = 0; if (n > 255) n = 255; oct.value = String(n);
      trboNetworkEdits[box.dataset.ipf!] = Array.from(box.querySelectorAll<HTMLInputElement>('.ip-oct')).map((x) => parseInt(x.value, 10) || 0).join('.');
      touched();
    }));
  });
}

// Menu (RAD_MENU): which radio-menu items appear + Menu Hang Time. Data-driven; bools as checkboxes.
function renderTrboMenu(fields: typeof trboMenu): void {
  const sec = document.getElementById('view-menu'); if (!sec) return;
  const row = (f: typeof fields[number]) => fieldRow(f.label, f.ftype === 'Bool'
    ? `<span><input type="checkbox" data-mf="${f.name}"${Number(f.value) ? ' checked' : ''}></span>`
    : `<input type="number" min="0" data-mf="${f.name}" value="${Number(f.value)}">`);
  // OEM Menu page (IMG_0384, Basic View): Top = Text Message; Contacts = Call Alert; Scan = Scan, Edit List;
  // Utilities = Talkaround, Power, Backlight, Squelch, VOX. Every other menu item → that section's Expert-only block.
  const BASIC = new Set(['MENU_MSG', 'MENU_CALLALTSUB', 'MENU_SCANONOFFSUB', 'MENU_EDITLSTSUB', 'MENU_TKRNDSUB', 'MENU_POWERSUB', 'MENU_AUTOBLSUB', 'MENU_SQUSUB', 'MENU_VOXSUB']);
  const SECT: Record<string, 'top' | 'contacts' | 'scan' | 'util'> = {
    MENU_HANGTM: 'top', MENU_MSG: 'top',
    MENU_RADCHKSUB: 'contacts', MENU_RMTMOTSUB: 'contacts', MENU_RADENSUB: 'contacts', MENU_RSTYLESUB: 'contacts', MENU_RADDISSUB: 'contacts',
    MENU_EDITENTRY: 'contacts', MENU_CALLALTSUB: 'contacts', MENU_QCKDLSUB: 'contacts', MENU_MDIALSUB: 'contacts', MENU_TXTMSGALTSUB: 'contacts',
    MENU_PHOMDIAL: 'contacts', MENU_OUTSUB: 'contacts', MENU_ANSWSUB: 'contacts', MENU_MISSEDSUB: 'contacts',
    MENU_SCANONOFFSUB: 'scan', MENU_EDITLSTSUB: 'scan',
  };
  // Display order inside a section follows the OEM screen for the Basic items.
  const ORDER = ['MENU_MSG', 'MENU_CALLALTSUB', 'MENU_SCANONOFFSUB', 'MENU_EDITLSTSUB', 'MENU_TKRNDSUB', 'MENU_POWERSUB', 'MENU_AUTOBLSUB', 'MENU_SQUSUB', 'MENU_VOXSUB'];
  const sorted = [...fields].sort((a, b) => { const ia = ORDER.indexOf(a.name), ib = ORDER.indexOf(b.name); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); });
  const block = (key: 'top' | 'contacts' | 'scan' | 'util') => {
    const inSec = sorted.filter((f) => (SECT[f.name] ?? 'util') === key);
    const basic = inSec.filter((f) => BASIC.has(f.name)).map(row).join('');
    const expert = inSec.filter((f) => !BASIC.has(f.name)).map(row).join('');
    return (basic ? `<div class="trbo-form">${basic}</div>` : '') + (expert ? `<div class="trbo-form trbo-expert">${expert}</div>` : '');
  };
  sec.innerHTML = fields.length
    ? `<div class="trbo-title">Menu</div>
       <div class="trbo-anchors"><a href="#menu-top">Top</a><a href="#menu-contacts">Contacts</a><a href="#menu-scan">Scan</a><a href="#menu-util">Utilities</a></div>
       <div id="menu-top">${block('top')}</div>
       <div class="trbo-secbar" id="menu-contacts">Contacts</div>${block('contacts')}
       <div class="trbo-secbar" id="menu-scan">Scan</div>${block('scan')}
       <div class="trbo-secbar" id="menu-util">Utilities</div>${block('util')}`
    : `<div class="trbo-title">Menu</div><p class="muted" style="text-align:center;margin-top:14px">Read the radio or open a .ctb to load the menu.</p>`;
  sec.querySelectorAll<HTMLElement>('[data-mf]').forEach((el) => {
    el.addEventListener('change', () => {
      const name = el.dataset.mf!;
      const v = el instanceof HTMLInputElement && el.type === 'checkbox' ? (el.checked ? 1 : 0) : (parseInt((el as HTMLInputElement).value, 10) || 0);
      trboMenuEdits[name] = v;
      trboDirty = true;
      ($('write') as HTMLButtonElement).disabled = false;
      setStatus('idle', 'Menu edited — ⬆ Write to send to the radio');
    });
  });
}

// General Settings: data-driven form over the RAD_CFG fields. Renders controls up front (per the
// "settings visible before read" rule); fills values on Read; edits are tracked + written back.
type TrboSettingRow = { name: string; label: string; ftype: string; lov?: string; value: number | string; min?: number; max?: number; step?: number; options?: [number, string][] };
// Build the control HTML for one MOTOTRBO setting field: Bool→checkbox, List→enum dropdown, String→text,
// HexU16→hex text, QCII tone→freq+code pair, else a number input honoring min/max/step.
function trboFieldControlHtml(f: TrboSettingRow): string {
  const cur = f.value;
  if (/^QCIISYS_TONE[ABCD]RF$/.test(f.name)) {
    const hz = Number(cur) || 0; const fx = Math.round(hz * 10);
    // ONE grid cell (OEM row: "Tone A Freq (Hz) [288.5]  Code [138]") — loose siblings wrapped into a zig-zag.
    return `<span style="display:inline-flex;align-items:center;gap:8px;white-space:nowrap"><input type="number" min="288.5" max="3086.0" step="0.1" data-sf="${f.name}" id="sfHz_${f.name}" value="${hz.toFixed(1)}" style="width:100px"><label for="sfCode_${f.name}" style="margin:0">Code</label><select id="sfCode_${f.name}">${qciiCodeOptions(fx)}</select></span>`;
  }
  if (f.ftype === 'ReadOnly') return `<input type="text" value="${esc(String(cur))}" disabled title="Read-only in Massi — the CPS Bch digit encoding is not yet validated against a non-empty capture">`;
  if (f.ftype === 'Bool') return `<span><input type="checkbox" data-sf="${f.name}"${Number(cur) ? ' checked' : ''}></span>`;
  if (f.options && f.options.length) return `<select data-sf="${f.name}">${opts(f.options, Number(cur))}</select>`;
  if (f.ftype === 'List' && f.lov && TRBO_SETTING_ENUMS[f.lov]) return `<select data-sf="${f.name}">${opts(TRBO_SETTING_ENUMS[f.lov], Number(cur))}</select>`;
  if (f.ftype === 'String') return `<input type="text" data-sf="${f.name}" value="${esc(String(cur))}">`;
  if (f.ftype === 'HexU16') return `<input type="text" data-sf="${f.name}" value="${esc(String(cur))}" maxlength="${String(cur).length || 4}" style="text-transform:uppercase;width:6em" spellcheck="false">`;
  const a = [`type="number"`, `data-sf="${f.name}"`, `value="${cur === '' ? '' : Number(cur)}"`];
  if (f.min != null) a.push(`min="${f.min}"`);
  if (f.max != null) a.push(`max="${f.max}"`);
  if (f.step != null) a.push(`step="${f.step}"`);
  return `<input ${a.join(' ')}>`;
}
// OEM "Editable" rules for the emergency systems (decompiled PCR.RadioFeatures.Constraints: MDCSystems /
// DigitalEmergencySystems / CapacityPlusEmergencySystems Mode_Editable + PoliteRetries_Editable + Cycles_Editable):
// Alarm Type = Disabled greys every emergency field; Polite Retries is off for "…w/ Voice To Follow" (MDC/DE);
// Hot Mic Duration is on ONLY for "…w/ Voice To Follow" (MDC/DE) and off for Alarm / Alarm w/ Call (Cap+).
const TRBO_EMER_RULES: Array<{ alarm: string; mode: string; deps: string[]; polite?: string; hot?: string; hotOn: (m: number) => boolean }> = [
  { alarm: 'MDCSYS_EMGCYATYPE', mode: 'MDCSYS_EMGCYTYPE', deps: ['MDCSYS_EMGCYTYPE', 'MDCSYS_MDCEMGCYPERS', 'MDCSYS_IMPLTRET', 'MDCSYS_PLTRET', 'MDCSYS_EMGCYPTTSTEN'], polite: 'MDCSYS_PLTRET', hotOn: (m) => m === 2 },
  { alarm: 'DESS_EMGCYALRMTYPE', mode: 'DESS_EMALRTSEL', deps: ['DESS_EMALRTSEL', 'DESS_DIGITEMRVRTPERSIT', 'DESS_IMPOLITERETRYNUM', 'DESS_POLITERETRYNUM', 'DESS_EMHOTMICDUR', 'DESS_EMERINT'], polite: 'DESS_POLITERETRYNUM', hot: 'DESS_EMHOTMICDUR', hotOn: (m) => m === 2 },
  { alarm: 'CAPPLUSESS_EMGCYALRMTYPE', mode: 'CAPPLUSESS_EMALRTSEL', deps: ['CAPPLUSESS_EMALRTSEL', 'CAPPLUSESS_CAPPLUSECALLIDITEM', 'CAPPLUSESS_POLITERETRYNUM', 'CAPPLUSESS_EMHOTMICDUR', 'CAPPLUSESS_EMERINT'], hot: 'CAPPLUSESS_EMHOTMICDUR', hotOn: (m) => m !== 0 && m !== 1 },
];
// OEM QuikCallIISystems_Internal editable rules: Call Type None → Call Format + Tone/Code A,B off; Tone/Code C off also for
// formats A-B (0) / A-B/Long B (3); Tone/Code D on only for A-B/A-D/C-D (8) / A-B/C-D (9).
function trboApplyQciiRules(scope: HTMLElement): void {
  const ct = scope.querySelector<HTMLSelectElement>('[data-sf="QCIISYS_CALLTYPE"]'); if (!ct) return;
  const none = (parseInt(ct.value, 10) || 0) === 0;
  const fmt = parseInt(scope.querySelector<HTMLSelectElement>('[data-sf="QCIISYS_FORMATTYPE"]')?.value ?? '0', 10) || 0;
  const set = (tone: string, off: boolean) => { scope.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-sf="${tone}"], #sfCode_${tone}`).forEach((el) => { el.disabled = off; }); };
  scope.querySelectorAll<HTMLSelectElement>('[data-sf="QCIISYS_FORMATTYPE"]').forEach((el) => { el.disabled = none; });
  set('QCIISYS_TONEARF', none); set('QCIISYS_TONEBRF', none);
  set('QCIISYS_TONECRF', none || fmt === 0 || fmt === 3);
  set('QCIISYS_TONEDRF', none || !(fmt === 8 || fmt === 9));
  // AutoResetTimerType_Editable: only for Call Alert w/ Voice (2) / Selective Call (3).
  const ctv = parseInt(ct.value, 10) || 0;
  scope.querySelectorAll<HTMLSelectElement>('[data-sf="QCIISYS_ARTIMERTYPE"]').forEach((el) => { el.disabled = !(ctv === 2 || ctv === 3); });
}
// OEM GeneralSettings_Internal (PCR.RadioFeatures.Constraints): Analog Mic Gain is editable only while Analog Mic AGC is OFF,
// Digital Mic Gain only while Digital Mic AGC is OFF (AnalogMicGain_dB_MatPho_Editable / DigitalMicGain_dB_Mat_Editable).
// A gain changed while AGC is on makes the OEM's next read offer a "device conversion" (seen 2026-12-22 on Spare-05).
function trboApplyMicAgcRules(scope: HTMLElement): void {
  // Value of a settings field: the control on THIS page if present (live edit), else the stored/edited value (other pages —
  // e.g. the accessory mic gains depend on the AGC switches on General Settings).
  const val = (n: string): number => { const el = scope.querySelector<HTMLInputElement>(`[data-sf="${n}"]`); if (el) return el.type === 'checkbox' ? (el.checked ? 1 : 0) : (Number(el.value) || 0); return trboGenSetting(n); };
  const strVal = (n: string): string => { const el = scope.querySelector<HTMLInputElement>(`[data-sf="${n}"]`); if (el) return el.value; if (n in trboSettingsEdits) return String(trboSettingsEdits[n] ?? ''); return String(trboSettings.find((x) => x.name === n)?.value ?? ''); };
  // [field(s) greyed, condition that GREYS them] — OEM GeneralSettings_Internal/_External + Accessories_External (Matrix).
  const rules: Array<[string[], () => boolean]> = [
    [['RC_INTANLGFX', 'RC_EXTANLGFX'], () => val('RC_INTMICAGCEN') !== 0],                                   // *MicGain_dB_*_Editable
    [['RC_IXTDIGFX', 'RC_EXTDIGFX'], () => val('RC_DGTLMICAGCEN') !== 0],
    [['SURC_CALLALTTNDUR', 'SURC_ARTSADBIDCTP', 'RC_CHCGCLKTNEN', 'SURC_TXTMSGALTTNDUR', 'RC_ESCALRTEN', 'RC_DIGCFIENABLE', 'RC_GUITPT'],
      () => val('RC_DISABLEALLT') !== 0],                                                                      // CallAlertToneDuration / EscalertTone_Edit
    [['RC_DMBATTSVROPEN'], () => val('RC_BATTERYSAVEPREEN') === 0],                                          // Receive_Edit
    [['RC_DELPERSISLRRPREQ'], () => val('RC_SAVEPLRRPREQ') === 0],                                           // Delete_Editable
    [['PSWD_PSWDDATA'], () => val('PSWD_RADIOLCEN') === 0],                                                  // Password_Editable
    [['RC_QCIIBASICSELCALL', 'RC_SECAHTTIMER'], () => val('RC_QCIISELCALLENCODE') === 0],                   // SelCallTone_Editable (QCII Sel Call encode on)
    [['DSS_EMRMOTEN'], () => val('DSS_RMOTDECEN') !== 0],                                                    // EmergencyRemoteMonitorDecode_Editable (off while Remote Monitor Decode is on)
    [['RC_CODEPLUGPASSWORDPOLICY'], () => strVal('RC_CPPASSWORD') === ''],                                   // CheckforPassword_Editable
  ];
  for (const [fields, grey] of rules) { const off = grey(); for (const f of fields) scope.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-sf="${f}"]`).forEach((el) => { el.disabled = off; }); }
}
// OEM DigitalEmergencySystems_External (Matrix) revert-channel validity, checked only while Alarm Type is enabled:
// None → invalid (RevertChannel_validPrepend, when any zone holds a usable channel); Selected → invalid if any zoned digital
// channel is RX-only or has no / a non-group TX contact (RevertChannel_RxOnly_validPrepend); a channel → must be a TX-capable
// digital channel (RevertChannel_CnvType_ValidRecord). Returns the OEM's reason, or null when the OEM accepts it.
function trboDessRevertError(ref: number): string | null {
  const zoned = trboChannels.filter((c) => trboZoneOf(c.number) !== '');
  const usable = (c: any) => c.channelType === 1 && !c.rxOnly;
  const groupContact = (c: any) => { const k = trboContacts.find((x) => x.kind === 'digital' && (((0x0fbe << 16) | x.itemId) >>> 0) === ((c.contactRef ?? 0) >>> 0)); return !!k && k.callType === 1; };
  const r = (ref ?? 0) >>> 0;
  if (r === 0) return zoned.some(usable) ? 'Revert Channel can\'t be None while the Alarm Type is enabled — pick Selected or a channel (Motorola CPS rule).' : null;
  if (r === 0xffff) {
    const badCh = zoned.find((c: any) => c.channelType === 1 && (c.rxOnly || !groupContact(c)));
    return badCh ? `Selected isn't allowed here: digital channel "${badCh.name}" is RX-only or has no Group Call TX contact — pick a specific revert channel (Motorola CPS rule).` : null;
  }
  const ch = trboChannels.find((c) => (((0x0ffb << 16) | (c.itemId & 0xffff)) >>> 0) === r);
  return ch && !usable(ch) ? 'The revert channel must be a digital channel that can transmit (Motorola CPS rule).' : null;
}
function trboApplyDessRevertNote(scope: HTMLElement): void {
  scope.querySelectorAll<HTMLSelectElement>('[data-sf="DESS_DIGITEMRVRTPERSIT"]').forEach((r) => {
    const a = r.closest('tr, .trbo-form, form, div')?.querySelector<HTMLSelectElement>('[data-sf="DESS_EMGCYALRMTYPE"]') ?? scope.querySelector<HTMLSelectElement>('[data-sf="DESS_EMGCYALRMTYPE"]');
    const err = a && Number(a.value) ? trboDessRevertError(Number(r.value) >>> 0) : null;
    let n = r.parentElement?.querySelector<HTMLElement>('.trbo-dess-err') ?? null;
    if (!err) { n?.remove(); r.style.outline = ''; return; }
    if (!n) { n = document.createElement('div'); n.className = 'trbo-dess-err'; n.style.cssText = 'color:#c62828;font-size:11px;margin-top:3px;max-width:340px'; r.insertAdjacentElement('afterend', n); }
    n.textContent = err; r.style.outline = '2px solid #c62828';
  });
}
function trboApplyEmerRules(scope: HTMLElement): void {
  trboApplyDessRevertNote(scope);
  trboApplyQciiRules(scope);
  trboApplyMicAgcRules(scope);
  const get = (n: string) => scope.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-sf="${n}"]`);
  // MDCSystems_Internal PTTSidetone_Mat_Editable: PTT Sidetone only with PTT ID Type Pre-Only (1) / Pre- and Post (3).
  const pttId = get('MDCSYS_PTTIDTYPE');
  if (pttId) { const v = parseInt(pttId.value, 10) || 0; scope.querySelectorAll<HTMLSelectElement>('[data-sf="MDCSYS_PTTSTTYPE"]').forEach((el) => { el.disabled = !(v === 1 || v === 3); }); }
  for (const r of TRBO_EMER_RULES) {
    const a = get(r.alarm); if (!a) continue;
    // MDCSystems_External AlarmType_Editable = InUsed: some channel's TX Signaling System must reference THIS MDC system.
    if (r.alarm === 'MDCSYS_EMGCYATYPE') {
      const sys = trboMdcSystemList[trboMdcSysSel]; const ref = sys ? (((0x0fcc << 16) | sys.itemId) >>> 0) : -1;
      a.disabled = !trboChannels.some((c: any) => ((c.txSigSysRef ?? 0) >>> 0) === ref);
      if (a.disabled) { for (const n of r.deps) { const el = get(n); if (el) el.disabled = true; } continue; }
    }
    const on = (parseInt(a.value, 10) || 0) !== 0; const mode = parseInt(get(r.mode)?.value ?? '0', 10) || 0;
    for (const n of r.deps) { const el = get(n); if (!el) continue;
      let en = on;
      if (n === r.polite) en = en && mode !== 2;
      if (n === r.hot) en = en && r.hotOn(mode);
      el.disabled = !en; }
  }
}
// Wire change events for every [data-sf] control in a rendered settings section, into `edits`.
function trboBindSettings(sec: HTMLElement, settings: TrboSettingRow[], edits: Record<string, number | string>): void {
  const fractional = new Set(settings.filter((f) => f.step != null && f.step < 1).map((f) => f.name));
  sec.querySelectorAll<HTMLElement>('[data-sf]').forEach((el) => {
    el.addEventListener('change', () => {
      const name = el.dataset.sf!;
      let v: number | string;
      if (el instanceof HTMLInputElement && el.type === 'checkbox') v = el.checked ? 1 : 0;
      else if (el instanceof HTMLInputElement && el.type === 'text') v = el.value;
      else if (fractional.has(name)) v = parseFloat((el as HTMLInputElement | HTMLSelectElement).value) || 0;
      else v = parseInt((el as HTMLInputElement | HTMLSelectElement).value, 10) || 0;
      edits[name] = v;
      trboDirty = true;
      ($('write') as HTMLButtonElement).disabled = false;
      setStatus('idle', 'Setting edited — ⬆ Write to send to the radio');
      trboSettingValueSetters(sec, name, v);
      trboApplyEmerRules(sec);
    });
  });
  trboApplyEmerRules(sec);
  // QCII System tone↔Code pairing: the Code dropdown sets the matching freq; editing the freq re-selects
  // the code. Code has no storage — only the freq input carries data-sf, so edits flow via its change event.
  settings.forEach((f) => {
    if (!/^QCIISYS_TONE[ABCD]RF$/.test(f.name)) return;
    // Scoped to `sec` (not document) so several rows of a system GRID can each pair their own tone ↔ Code.
    const hz = sec.querySelector(`#sfHz_${f.name}`) as HTMLInputElement | null;
    const code = sec.querySelector(`#sfCode_${f.name}`) as HTMLSelectElement | null;
    if (!hz || !code) return;
    code.addEventListener('change', () => { hz.value = (parseInt(code.value, 10) / 10).toFixed(1); hz.dispatchEvent(new Event('change')); });
    hz.addEventListener('input', () => { const fx = Math.round((parseFloat(hz.value) || 0) * 10); code.innerHTML = qciiCodeOptions(fx); });
  });
}
// OEM PassiveValueSetters for settings (GeneralSettings / Security / QuikCallIISystems / MDCSystems, Matrix): when the controlling
// field changes, the dependent field is reset. Applied through the dependent's own control (its change event records the edit).
function trboSettingValueSetters(sec: HTMLElement, name: string, v: number | string): void {
  const reset = (dep: string, val: number) => {
    const el = sec.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-sf="${dep}"]`); if (!el) return;
    if (el instanceof HTMLSelectElement && !Array.from(el.options).some((o) => Number(o.value) === val)) return;   // value not offered on this field
    const cur = el instanceof HTMLInputElement && el.type === 'checkbox' ? (el.checked ? 1 : 0) : (parseInt(el.value, 10) || 0);
    if (cur === val) return;
    if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = !!val; else el.value = String(val);
    el.dispatchEvent(new Event('change'));
  };
  if (name === 'RC_SAVEPLRRPREQ' && !Number(v)) reset('RC_DELPERSISLRRPREQ', 0);           // Delete_ValueSetter
  if (name === 'RC_BATTERYSAVEPREEN' && !Number(v)) reset('RC_DMBATTSVROPEN', 0);         // Receive_ValueSetter
  if (name === 'RC_CPPASSWORD' && String(v) === '') reset('RC_CODEPLUGPASSWORDPOLICY', 0); // CheckforPassword_valuesetter → NONE
  if (name === 'QCIISYS_CALLTYPE' && !Number(v)) reset('QCIISYS_FORMATTYPE', 0);          // CallFormat_ValueSetter → A-B
  if (name === 'MDCSYS_EMGCYATYPE' && !Number(v)) reset('MDCSYS_MDCEMGCYPERS', 0);        // RevertChannel_ValueSetter → None (alarm Disabled)
  if (name === 'DSS_RMOTDECEN' && Number(v)) reset('DSS_EMRMOTEN', 1);                    // EmergencyRemoteMonitorDecode_ValueSetter → on
  // DigitalEmergencySystems RevertChannel_validPrepend (Matrix): Revert Channel = None is INVALID once the Alarm Type is enabled
  // (when any zone holds a usable revert channel) — the OEM rejects it. Turning the alarm on with None → Selected (always valid).
  if (name === 'DESS_EMGCYALRMTYPE' && Number(v)) {
    const r = sec.querySelector<HTMLSelectElement>('[data-sf="DESS_DIGITEMRVRTPERSIT"]');
    if (r && (Number(r.value) || 0) === 0 && !trboDessRevertError(0xffff)) reset('DESS_DIGITEMRVRTPERSIT', 0xffff);   // only when Selected is itself valid
  }
  if (name === 'RC_QCIISELCALLENCODE' && !Number(v)) {                                    // SelCallTone_ValueSetter → Always (when the timer is 0)
    const t = sec.querySelector<HTMLInputElement>('[data-sf="RC_SECAHTTIMER"]');
    if (t && (Number(t.value) || 0) === 0) reset('RC_QCIIBASICSELCALL', 0);
  }
  // GPIO pin direction follows the Feature — derived in the codec (applyAccessories), like the OEM GPIO_ValueSetter/Converter.
  // ControlButtons_Internal EmergencyOnOrOff_ValueSetter: a button's short and long press are a pair — Emergency On on one
  // forces Emergency Off on the other (and vice versa); any other function clears an Emergency On/Off left on the partner.
  const m = /^CBP_(\w+BTN)(SHORT|LONG)$/.exec(name);
  if (m) {
    const partner = `CBP_${m[1]}${m[2] === 'SHORT' ? 'LONG' : 'SHORT'}`, n = Number(v);
    const pel = sec.querySelector<HTMLSelectElement>(`[data-sf="${partner}"]`); const pv = pel ? parseInt(pel.value, 10) || 0 : -1;
    if (n === 136) reset(partner, 137);
    else if (n === 137) reset(partner, 136);
    else if (pv === 136 || pv === 137) reset(partner, 135);
  }
}
// Shared renderer for the data-driven MOTOTRBO settings screens (Accessories, Control Buttons, systems…).
// General Settings uses its own renderGeneralSettings (OEM sectioned layout). Edits go to the edits map.
function renderTrboSettingScreen(secId: string, title: string, _note: string, legend: string, settings: TrboSettingRow[], edits: Record<string, number | string>, selector?: { systems: Array<{ itemId: number; name: string }>; selIdx: number; onSelect: (i: number) => void }, sub?: { title: string; names: string[]; labels?: Record<string, string> }, layout?: { basic: string[]; noBar?: boolean }): void {
  const sec = document.getElementById(secId); if (!sec) return;
  // OEM MOTOTRBO CPS layout (same as General Settings / Security): blue title bar, anchor links, a blue
  // section bar, and a right-aligned 2-column form. (Replaces the old card/fieldset style — the per-field
  // descriptions now live in the context-help dock, matching the vendor.)
  if (!settings.length) {
    sec.innerHTML = `<div class="trbo-title">${esc(title)}</div><p class="muted" style="text-align:center;margin-top:14px">Read the radio or open a .ctb to load settings.</p>`;
    return;
  }
  const anchorId = `${secId}-sec`;
  const selHtml = (selector && selector.systems.length > 1)
    ? `<div class="trbo-form" style="margin-bottom:10px"><label>System</label><select id="${secId}-syssel">${selector.systems.map((s, i) => `<option value="${i}"${i === selector.selIdx ? ' selected' : ''}>${esc(s.name || '#' + s.itemId)}</option>`).join('')}</select></div>`
    : '';
  // Optional OEM sub-section (e.g. MDC "Emergency", IMG_0389): those fields render under their own bar + anchor.
  const subNames = new Set(sub?.names ?? []);
  let main = settings.filter((f) => !subNames.has(f.name)); const subF = settings.filter((f) => subNames.has(f.name));
  const rowOf = (f: TrboSettingRow) => fieldRow(sub?.labels?.[f.name] ?? f.label, trboFieldControlHtml(f));
  // Optional OEM Basic-View layout: `basic` = the OEM Basic fields in OEM order; every other field goes under
  // "Advanced (Expert View)" (.trbo-expert — hidden in Basic View, like the OEM).
  let expertHtml = '';
  if (layout) {
    const extra = main.filter((f) => !layout.basic.includes(f.name));
    main = layout.basic.map((n) => main.find((f) => f.name === n)).filter((f): f is TrboSettingRow => !!f);
    if (extra.length) expertHtml = `<div class="trbo-expert"><div class="trbo-secbar">Advanced (Expert View)</div><div class="trbo-form">${extra.map(rowOf).join('')}</div></div>`;
  }
  const rows = main.map(rowOf).join('');
  const subId = `${secId}-sub`;
  const bar = layout?.noBar ? `<span id="${anchorId}"></span>` : `<div class="trbo-secbar" id="${anchorId}">${esc(legend)}</div>`;
  const anchors = layout?.noBar ? '' : `<a href="#${anchorId}">Top</a><a href="#${anchorId}">${esc(legend)}</a>`;
  const anchorRow = anchors || subF.length ? `<div class="trbo-anchors">${anchors}${subF.length ? `<a href="#${subId}">${esc(sub!.title)}</a>` : ''}</div>` : '';   // OEM Scan page: no anchors
  sec.innerHTML = `<div class="trbo-title">${esc(title)}</div>
    ${anchorRow}
    ${selHtml}
    ${bar}
    <div class="trbo-form">${rows}</div>${expertHtml}${subF.length ? `
    <div class="trbo-secbar" id="${subId}">${esc(sub!.title)}</div>
    <div class="trbo-form">${subF.map(rowOf).join('')}</div>` : ''}`;
  if (selector && selector.systems.length > 1) {
    const ss = document.getElementById(`${secId}-syssel`) as HTMLSelectElement | null;
    if (ss) ss.addEventListener('change', () => selector.onSelect(parseInt(ss.value, 10) || 0));
  }
  trboBindSettings(sec, settings, edits);
}
// General Settings — rebuilt to the OEM MOTOTRBO CPS layout: Top / Microphone / Alerts sections with blue
// section bars + anchor links (matches the vendor screen). The remaining RAD_CFG fields (the OEM's
// Expert-view settings) sit under an "Advanced" bar so nothing is lost. Byte round-trip is unchanged — this
// is layout only; the same data-driven GENSET_FIELDS feed it.
// Fields the OEM marks Applicable="NA" for the XPR 6550 portable (its own .ctb of the radio, every record). These
// exist in the shared Matrix layout but belong to other products (repeater / mobile / PSU / tiered-out TX power), so
// the Motorola CPS never shows them, and writing a non-default value makes it demand a "device conversion" on read
// (HW-proven 2026-12-22: RC_DCONLYMODE). Massi hides them too; their bytes stay untouched (encoders only write edits).
const TRBO_PRODUCT_NA = new Set([
  'RC_DCONLYMODE', 'RC_DROPOUTDELAYTMR', 'RC_EMERCALLHT', 'RC_GRPCALLHT', 'RC_PRVTCALLHT', 'RC_SIT', 'RC_MICOHDISPLEN',
  'RC_TXHGHPWR1', 'RC_TXHGHPWR2', 'RC_TXLOWPWR1', 'RC_TXLOWPWR2', 'MENU_HORNLGTSUB',
]);
function trboApplicable(rows: unknown): any[] {
  return ((rows ?? []) as any[]).filter((f) => !TRBO_PRODUCT_NA.has(f?.name));
}
const GENSET_SECTIONS: Array<{ title: string; bar: boolean; fields: string[] }> = [
  { title: 'Top', bar: false, fields: ['RC_RADIONAME', 'RC_RADIOID', 'RC_STFNDWTTMR'] },
  { title: 'Microphone', bar: true, fields: ['RC_ACTMICSRC'] },
  { title: 'Alerts', bar: true, fields: ['RC_DISABLEALLT', 'RC_ESCALRTEN', 'RC_DIGCFIENABLE', 'RC_STALRTONE'] },
];
function renderGeneralSettings(settings: TrboSettingRow[]): void {
  const sec = document.getElementById('view-settings'); if (!sec) return;
  if (!settings.length) {
    sec.innerHTML = `<div class="trbo-title">General Settings</div><p class="muted" style="text-align:center;margin-top:14px">Read the radio or open a .ctb to load settings.</p>`;
    return;
  }
  const byName = new Map(settings.map((f) => [f.name, f] as const));
  const used = new Set<string>();
  const section = (title: string, bar: boolean, names: string[]): string => {
    const fields = names.map((n) => byName.get(n)).filter((f): f is TrboSettingRow => !!f);
    fields.forEach((f) => used.add(f.name));
    if (!fields.length) return '';
    const rows = fields.map((f) => fieldRow(f.label, trboFieldControlHtml(f))).join('');
    const head = bar ? `<div class="trbo-secbar" id="gs-${title}">${title}</div>` : `<span id="gs-${title}"></span>`;
    return `${head}<div class="trbo-form">${rows}</div>`;
  };
  const basic = GENSET_SECTIONS.map((s) => section(s.title, s.bar, s.fields)).join('');
  const adv = settings.filter((f) => !used.has(f.name) && !TRBO_ANALOG_SIG_FIELDS.includes(f.name));   // analog signaling → Signaling page
  const advHtml = adv.length
    ? `<div class="trbo-expert"><div class="trbo-secbar" id="gs-Advanced">Advanced (Expert View)</div><div class="trbo-form">${adv.map((f) => fieldRow(f.label, trboFieldControlHtml(f))).join('')}</div></div>`
    : '';
  sec.innerHTML = `<div class="trbo-title">General Settings</div>
    <div class="trbo-anchors"><a href="#gs-Top">Top</a><a href="#gs-Microphone">Microphone</a><a href="#gs-Alerts">Alerts</a>${adv.length ? '<a href="#gs-Advanced">Advanced</a>' : ''}</div>
    ${basic}${advHtml}`;
  trboBindSettings(sec, settings, trboSettingsEdits);
}
function renderTrboSettings(settings: TrboSettingRow[]): void {
  renderGeneralSettings(settings);
}
// Accessories = OEM "Top" (accessory-connector settings) + the "GPIO Physical Pins" table (Pin #4/#9/#12 →
// Feature / Active Level / Debounce), matching the Motorola CPS (IMG_0379). All fields are ACCY_FIELDS (blocks
// 0x6d + 0x6c), so edits flow through the proven applyAccessories path; HW-validated offsets.
function renderTrboAccessories(settings: TrboSettingRow[]): void {
  const sec = document.getElementById('view-accessories'); if (!sec) return;
  if (!settings.length) {
    sec.innerHTML = `<div class="trbo-title">Accessories</div><p class="muted" style="text-align:center;margin-top:14px">Read the radio or open a .ctb to load settings.</p>`;
    return;
  }
  const byName = new Map(settings.map((f) => [f.name, f] as const));
  const top = settings.filter((f) => !f.name.startsWith('AC_GPIO'));
  const pin = (fs: string, al: string, db: string, label: string): string => {
    const ffs = byName.get(fs), fal = byName.get(al), fdb = byName.get(db);
    if (!ffs || !fal || !fdb) return '';
    return `<tr><td class="pin">${label}</td><td>${trboFieldControlHtml(ffs)}</td>
      <td style="text-align:center">${trboFieldControlHtml(fal)}</td>
      <td style="text-align:center">${trboFieldControlHtml(fdb)}</td></tr>`;
  };
  const pinRows = [pin('AC_GPIO1FS', 'AC_GPIO1AL', 'AC_GPIO1DB', 'Pin #4'),
    pin('AC_GPIO3FS', 'AC_GPIO3AL', 'AC_GPIO3DB', 'Pin #9'),
    pin('AC_GPIO4FS', 'AC_GPIO4AL', 'AC_GPIO4DB', 'Pin #12')].filter(Boolean).join('');
  const topRows = top.map((f) => fieldRow(f.label, trboFieldControlHtml(f))).join('');
  const gpioHtml = pinRows ? `<div class="trbo-secbar" id="accy-gpio">GPIO Physical Pins</div>
    <table class="trbo-pintable"><thead><tr><th></th><th>Feature</th><th>Active Level</th><th>Debounce</th></tr></thead>
    <tbody>${pinRows}</tbody></table>` : '';
  // OEM IMG_0379 Basic View = the GPIO Physical Pins table only; Volume Control / Cable Type / accessory mic
  // gains are Expert-only.
  sec.innerHTML = `<div class="trbo-title">Accessories</div>
    <div class="trbo-anchors"><a href="#accy-top">Top</a>${pinRows ? '<a href="#accy-gpio">GPIO Physical Pins</a>' : ''}</div>
    <span id="accy-top"></span>${gpioHtml}${topRows ? `<div class="trbo-expert"><div class="trbo-secbar">Advanced (Expert View)</div><div class="trbo-form">${topRows}</div></div>` : ''}`;
  trboBindSettings(sec, settings, trboAccessoryEdits);
}
// Buttons — the OEM MOTOTRBO CPS "Buttons" page is a SINGLE page with four sections:
// Radio/Accessory button assignments, then the One Touch Access table, then the Number Key Quick
// Contact Access table. Massi used to split One Touch + Number Key into separate ("Other") nav nodes;
// that bucket was not in the OEM, so they are folded back onto this page to match the vendor 1:1.
// OEM Buttons page icons (IMG_0380): orange dot, side-button dots, P1/P2 front keys, accessory dot keys.
function trboBtnIcon(lab: string): string {
  // OEM IMG_0380 icon column: orange disc; side buttons = light-blue disc / dark disc with white dot / solid dark disc;
  // front P1/P2 tags; accessory keys = dark disc with 0 / 1 / 2 white dots.
  const disc = (bg: string, dots = 0) => `<span class="bi-disc" style="background:${bg}">${'<i></i>'.repeat(dots)}</span>`;
  const tag = (t: string) => `<span class="bi-tag">${t}</span>`;
  if (/Orange/.test(lab)) return disc('#f28c28');
  if (/Front Button 1/.test(lab)) return tag('P1');
  if (/Front Button 2/.test(lab)) return tag('P2');
  if (/Side Button 1/.test(lab)) return disc('#7cc4f0');
  if (/Side Button 2/.test(lab)) return disc('#2b2f36', 1);
  if (/Side Button 3/.test(lab)) return disc('#2b2f36');
  if (/No Dot/.test(lab)) return disc('#2b2f36');
  if (/1-Dot/.test(lab)) return disc('#2b2f36', 1);
  if (/2-Dot/.test(lab)) return disc('#2b2f36', 2);
  return '';
}
function renderTrboControls(settings: TrboSettingRow[]): void {
  const sec = document.getElementById('view-controls'); if (!sec) return;
  if (!settings.length) {
    sec.innerHTML = `<div class="trbo-title">Buttons</div><p class="muted" style="text-align:center;margin-top:14px">Read the radio or open a .ctb to load the button assignments.</p>`;
    return;
  }
  // OEM Buttons page layout (IMG_0380): Top (the 2 press-duration timers) → Radio Buttons section
  // (Orange/Side 1-3/Front P1-P2 × Short|Long) → Accessory Buttons section (Orange/No Dot/1-Dot/2-Dot ×
  // Short|Long). All controls bind by data-sf (position-independent), so this split is pure presentation.
  const byName = new Map(settings.map((f) => [f.name, f] as const));
  const ctl = (name: string) => { const f = byName.get(name); return f ? trboFieldControlHtml(f) : '<span class="muted">—</span>'; };
  const RADIO_BTNS: [string, string, string][] = [
    ['Orange Button', 'CBP_TOPBTNSHORT', 'CBP_TOPBTNLONG'],
    ['Side Button 1', 'CBP_S1BTNSHORT', 'CBP_S1BTNLONG'],
    ['Side Button 2', 'CBP_S2BTNSHORT', 'CBP_S2BTNLONG'],
    ['Side Button 3', 'CBP_S3BTNSHORT', 'CBP_S3BTNLONG'],
    ['Front Button 1', 'CBP_F1BTNSHORT', 'CBP_F1BTNLONG'],
    ['Front Button 2', 'CBP_F2BTNSHORT', 'CBP_F2BTNLONG'],
  ];
  const ACCY_BTNS: [string, string, string][] = [
    ['Orange Button', 'CBP_ACCYORGBTNSHORT', 'CBP_ACCYORGBTNLONG'],
    ['No Dot Button', 'CBP_ACCYNODOTBTNSHORT', 'CBP_ACCYNODOTBTNLONG'],
    ['1-Dot Button', 'CBP_ACCY1DOTBTNSHORT', 'CBP_ACCY1DOTBTNLONG'],
    ['2-Dot Button', 'CBP_ACCY2DOTBTNSHORT', 'CBP_ACCY2DOTBTNLONG'],
  ];
  const btnTable = (btns: [string, string, string][]) =>
    `<div class="gridwrap"><table class="grid trbo-btntable"><thead><tr><th></th><th></th><th>Short Press</th><th>Long Press</th></tr></thead><tbody>${btns.map(([lab, s, l]) => `<tr><td class="btn-ic">${trboBtnIcon(lab)}</td><td>${lab}</td><td>${ctl(s)}</td><td>${ctl(l)}</td></tr>`).join('')}</tbody></table></div>`;
  const durRows = ['RC_EMSHRTKEYDUR', 'RC_LONGKEYDUR'].map((n) => { const f = byName.get(n); return f ? fieldRow(f.label, trboFieldControlHtml(f)) : ''; }).join('');
  // Shared option lists: digital contacts + quick-text, same ref encoding the OEM/telemetry use.
  const dcRefOf = (c: { itemId: number }) => ((0x0fbe << 16) | (c.itemId & 0xffff)) >>> 0;
  const callOpts = ([[0, 'None']] as [number, string][]).concat(trboContacts.filter((c) => c.kind === 'digital').map((c) => [dcRefOf(c), c.name || '#' + c.itemId] as [number, string]));
  const qtRefOf = (idx: number) => ((0x0fbb << 16) | (idx & 0xffff)) >>> 0;
  const textOpts = ([[0, 'None']] as [number, string][]).concat(trboQuickText.map((s, idx) => [qtRefOf(idx), s || `Message ${idx + 1}`] as [number, string]));
  // OEM OTC_CALLMODETYPE_Lov / OTC_CALLTYPE_Lov (PCR.RadioFeatures.Consts) + OEM help labels. (Were guessed
  // "Call/Text/Alert" + "All Call/Private/Group" — wrong labels on the right bits; audit 2026-12-19.)
  const OT_MODE: [number, string][] = [[0, 'None'], [1, 'Digital'], [2, 'Capacity Plus - Single Site'], [3, 'Home Revert'], [4, 'MDC']];
  const OT_TYPE: [number, string][] = [[1, 'Group Call'], [2, 'Private Call'], [3, 'Phone Call'], [4, 'Call Alert'], [5, 'Text Message']];
  const chOpts = ([[0, 'None']] as [number, string][]).concat(trboChannels.map((c, idx) => [(((0x0ffb << 16) | (c.itemId & 0xffff)) >>> 0), `${c.name || '(unnamed)'}`] as [number, string]));
  const NK_MODE: [number, string][] = [[0, 'None'], [1, 'Digital'], [2, 'Capacity Plus'], [3, 'Phone']];
  // One Touch Access (slots 1–6) — EDITABLE selects bound to trboOneTouchEdit.
  if (!trboOneTouchEdit.length) trboOneTouchEdit = (trboOneTouch.length ? trboOneTouch : Array.from({ length: 6 }, (_, i) => ({ slot: i + 1, callMode: 0, callType: 0, contactRef: 0, textRef: 0 }))).map((s) => ({ ...s }));
  // Column order = OEM FieldAttribute OneTouchAccessItems: # | Mode | Channel | Call | Call Type | Text Message.
  // Channel (OTC_HMREVTITEM) applies to Home Revert; Call/Call Type/Text apply otherwise (OEM help).
  const otRows = trboOneTouchEdit.map((s, i) => `<tr>
    <td class="num">${s.slot}</td>
    <td><select class="ot-in" data-i="${i}" data-f="callMode">${opts(OT_MODE, s.callMode)}</select></td>
    <!-- Channel (OTC_HMREVTITEM): OEM Applicable="NA" on every One Touch slot of this XPR 6550 (IMG_0381 has no Channel column) — not shown, bytes kept -->
    <td><select class="ot-in" data-i="${i}" data-f="contactRef">${opts(callOpts, s.contactRef >>> 0)}</select></td>
    <td><select class="ot-in" data-i="${i}" data-f="callType">${opts(OT_TYPE, s.callType)}</select></td>
    <td><select class="ot-in" data-i="${i}" data-f="textRef">${opts(textOpts, s.textRef >>> 0)}</select></td></tr>`).join('');
  // Number Key Quick Contact Access (number keys 0–9) — EDITABLE selects bound to trboProgramKeyEdit.
  if (!trboProgramKeyEdit.length) trboProgramKeyEdit = (trboProgramKeys.length ? trboProgramKeys : Array.from({ length: 10 }, (_, i) => ({ key: i, mode: 0, contactRef: 0 }))).map((k) => ({ ...k }));
  const nkRows = trboProgramKeyEdit.map((k, i) => `<tr>
    <td class="num">${k.key}</td>
    <td><select class="nk-in" data-i="${i}" data-f="mode">${opts(NK_MODE, k.mode)}</select></td>
    <td><select class="nk-in" data-i="${i}" data-f="contactRef">${opts(callOpts, k.contactRef >>> 0)}</select></td></tr>`).join('');
  sec.innerHTML = `<div class="trbo-title">Buttons</div>
    <div class="trbo-anchors"><a href="#btn-top">Top</a><a href="#btn-radio">Radio Buttons</a><a href="#btn-accy">Accessory Buttons</a><a href="#btn-ot">One Touch Access</a><a href="#btn-nk">Number Key Quick Contact Access</a></div>
    <span id="btn-top"></span>
    <div class="trbo-form">${durRows}</div>
    <div class="trbo-secbar" id="btn-radio" style="margin-top:14px">Radio Buttons</div>
    ${btnTable(RADIO_BTNS)}
    <div class="trbo-secbar" id="btn-accy" style="margin-top:14px">Accessory Buttons</div>
    ${btnTable(ACCY_BTNS)}
    <div class="trbo-secbar" id="btn-ot" style="margin-top:14px">One Touch Access</div>
    <div class="gridwrap"><table class="grid"><thead><tr><th class="num">One Touch Access</th><th>Mode</th><th>Call</th><th>Call Type</th><th>Text Message</th></tr></thead><tbody>${otRows}</tbody></table></div>
    <div class="trbo-secbar" id="btn-nk" style="margin-top:14px">Number Key Quick Contact Access</div>
    <div class="gridwrap"><table class="grid"><thead><tr><th class="num">Number Key</th><th>Mode</th><th>Call</th></tr></thead><tbody>${nkRows}</tbody></table></div>`;
  trboBindSettings(sec, settings, trboControlEdits);
  sec.querySelectorAll<HTMLTableElement>('.gridwrap table.grid:not(.trbo-btntable)').forEach((t) => trboRowSelect(t));
  // OEM OneTouchAccessItems_Internal (Matrix): Channel only for Home Revert; Call only for Digital / Capacity Plus;
  // Call Type only with a Call in those modes; Text Message only with a Call and Call Type = Text Message (QUICKTXT 5).
  const otRules = (row: Element | null, i: number) => {
    const s0 = trboOneTouchEdit[i]; if (!row || !s0) return;
    const dig = s0.callMode === 1 || s0.callMode === 2; const hasCall = (s0.contactRef >>> 0) !== 0;
    const en: Record<string, boolean> = { channelRef: s0.callMode === 3, contactRef: dig, callType: dig && hasCall, textRef: hasCall && s0.callType === 5 };
    for (const [f, on] of Object.entries(en)) { const el = row.querySelector<HTMLSelectElement>(`[data-f="${f}"]`); if (el) el.disabled = !on; }
  };
  sec.querySelectorAll<HTMLSelectElement>('.ot-in').forEach((el) => otRules(el.closest('tr'), parseInt(el.dataset.i!, 10)));
  sec.querySelectorAll<HTMLSelectElement>('.ot-in').forEach((el) => el.addEventListener('change', () => {
    const i = parseInt(el.dataset.i!, 10); const f = el.dataset.f!; (trboOneTouchEdit[i] as any)[f] = parseInt(el.value, 10) >>> 0;
    trboBtnListsDirty = true; ($('write') as HTMLButtonElement).disabled = false; setStatus('idle', 'One Touch edited — ⬆ Write to send to the radio');
    otRules(el.closest('tr'), i);
  }));
  // OEM NumberKeyQuickContactAccessItems_Internal: Call is editable only when Mode ≠ None, and is reset to None otherwise.
  const nkRule = (i: number) => { const k = trboProgramKeyEdit[i] as any; if (!k) return; const on = (Number(k.mode) || 0) !== 0;
    if (!on && k.contactRef) k.contactRef = 0;
    const el = sec.querySelector<HTMLSelectElement>(`.nk-in[data-i="${i}"][data-f="contactRef"]`); if (el) { el.disabled = !on; if (!on) el.value = '0'; } };
  trboProgramKeyEdit.forEach((_, i) => nkRule(i));
  sec.querySelectorAll<HTMLSelectElement>('.nk-in').forEach((el) => el.addEventListener('change', () => {
    const i = parseInt(el.dataset.i!, 10); const f = el.dataset.f!; (trboProgramKeyEdit[i] as any)[f] = parseInt(el.value, 10) >>> 0;
    nkRule(i);
    trboBtnListsDirty = true; ($('write') as HTMLButtonElement).disabled = false; setStatus('idle', 'Number Key edited — ⬆ Write to send to the radio');
  }));
}
function renderTrboScan(settings: TrboSettingRow[]): void {
  renderTrboSettingScreen('view-scanwide', 'Scan',
    'Radio-wide scan parameters — exact Motorola CPS labels and value ranges. Edit and ⬆ Write to send to the radio (backed up + verified).',
    'Scan Settings', settings, trboScanEdits, undefined, undefined,
    // OEM IMG_0418: no section bar; order Digital Hang Time, Analog Hang Time, Priority Alert.
    { basic: ['SC_HANGTIME_DIGITAL', 'SC_ALGHANGTIME', 'SC_PSCANALERTEN'], noBar: true });
  // OEM PriorityAlert_Editable (Constraints Scan_External): editable only when General Settings "Disable All Tones" is
  // off AND some scan list has a Priority 1 member (or an RX group has a first-priority member — not used on this radio).
  const pa = document.querySelector<HTMLInputElement>('#view-scanwide [data-sf="SC_PSCANALERTEN"]');
  if (pa) {
    const dat = trboSettingsEdits['RC_DISABLEALLT'] ?? trboSettings.find((f) => f.name === 'RC_DISABLEALLT')?.value ?? 0;
    const anyP1 = Object.values(trboScPri).some((p) => p && p.p1 >= 0);
    pa.disabled = !!Number(dat) || !anyP1;
  }
}
// OEM Signaling Systems page = Digital section + Analog section (IMG_0387). The Analog fields live in RAD_CFG (General
// Settings data), so they render here bound to the General-Settings edit map — and are excluded from General Settings.
const TRBO_ANALOG_SIG_FIELDS = ['RC_QCIICALLALERTENCODE', 'RC_QCIISELCALLENCODE', 'RC_QCIIBASICSELCALL', 'RC_SECAHTTIMER', 'RC_QCIIAUTORESETTIMER'];
function renderTrboDigSig(settings: TrboSettingRow[]): void {
  renderTrboSettingScreen('view-digsig', 'Signaling Systems',
    'Radio-wide digital signaling features — exact Motorola CPS labels. Edit and ⬆ Write to send to the radio (backed up + verified).',
    'Digital', settings, trboDigSigEdits, undefined, undefined,
    // OEM IMG_0387 Basic: Radio Disable Decode, Remote Monitor Decode, Emergency Remote Monitor Decode, Remote
    // Monitor Duration. TX Sync Wakeup TOT + TX Wakeup Message Limit are Expert-only.
    { basic: ['DSS_RDDISDECEN', 'DSS_RMOTDECEN', 'DSS_EMRMOTEN', 'DSS_RMOTTXTMR'] });
  const sec = document.getElementById('view-digsig'); if (!sec || !settings.length) return;
  const an = TRBO_ANALOG_SIG_FIELDS.map((n) => trboSettings.find((f) => f.name === n)).filter((f): f is TrboSettingRow => !!f) as TrboSettingRow[];
  if (!an.length) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = `<div class="trbo-secbar" id="view-digsig-analog">Analog</div><div class="trbo-form">${an.map((f) => fieldRow(f.label, trboFieldControlHtml(f))).join('')}</div>`;
  const exp = sec.querySelector(':scope > .trbo-expert');
  if (exp) sec.insertBefore(wrap, exp); else sec.appendChild(wrap);
  const anc = sec.querySelector('.trbo-anchors'); if (anc) anc.insertAdjacentHTML('beforeend', '<a href="#view-digsig-analog">Analog</a>');
  trboBindSettings(wrap, an, trboSettingsEdits);
}
function renderTrboDigEmer(settings: TrboSettingRow[]): void {
  void settings; renderTrboSysForm('digemer', trboDigEmerSel, false);
}

// ── Signaling-system pages 1:1 with the OEM (IMG_0388–0397) ──
// Folder node (MDC / Quik-Call II / Digital Emergency / Capacity Plus Emergency / Phone) = a GRID, one row per system,
// cells editable. System node = a form titled with the SYSTEM NAME, no System Name field (the name lives in the tree /
// grid), only the OEM Basic fields (+ OEM sections); every other field → "Advanced (Expert View)".
type TrboSysUiKind = 'mdc' | 'qcii' | 'digemer' | 'capplus' | 'phone';
const TRBO_SYS_UI: Record<TrboSysUiKind, { folder: string; secId: string; alias: string; grid: Array<[string, string]>; form: Array<{ section?: string; names: string[]; labels?: Record<string, string> }> }> = {
  mdc: { folder: 'MDC', secId: 'view-mdcsys', alias: 'MDCSYS_MDCSYSALIAS',
    grid: [['MDCSYS_MDCSYSALIAS', 'System Name'], ['MDCSYS_PRMID', 'Primary ID (Hex)'], ['MDCSYS_PTTIDTYPE', 'PTT ID Type'], ['MDCSYS_GRPID', 'Group ID (Hex)'], ['MDCSYS_EMGCYATYPE', 'Emergency Alarm Type'], ['MDCSYS_EMGCYTYPE', 'Emergency Mode'], ['MDCSYS_MDCEMGCYPERS', 'Emergency Revert Channel'], ['MDCSYS_IMPLTRET', 'Emergency Impolite Retries'], ['MDCSYS_PLTRET', 'Emergency Polite Retries'], ['MDCSYS_EMGCYPTTSTEN', 'Emergency PTT Sidetone']],
    form: [{ names: ['MDCSYS_PRMID', 'MDCSYS_PTTIDTYPE', 'MDCSYS_GRPID'] }, { section: 'Emergency', names: ['MDCSYS_EMGCYATYPE', 'MDCSYS_EMGCYTYPE', 'MDCSYS_MDCEMGCYPERS', 'MDCSYS_IMPLTRET', 'MDCSYS_PLTRET', 'MDCSYS_EMGCYPTTSTEN'], labels: { MDCSYS_EMGCYPTTSTEN: 'PTT Sidetone' } }] },
  qcii: { folder: 'Quik-Call II', secId: 'view-qcii', alias: 'QCIISYS_QCIISYSALIAS',
    grid: [['QCIISYS_QCIISYSALIAS', 'System Name'], ['QCIISYS_CALLTYPE', 'Call Type'], ['QCIISYS_FORMATTYPE', 'Call Format'], ['QCIISYS_TONEARF', 'Tone A Freq (Hz)'], ['QCIISYS_TONEARF#code', 'Code A'], ['QCIISYS_TONEBRF', 'Tone B Freq (Hz)'], ['QCIISYS_TONEBRF#code', 'Code B'], ['QCIISYS_TONECRF', 'Tone C Freq (Hz)'], ['QCIISYS_TONECRF#code', 'Code C'], ['QCIISYS_TONEDRF', 'Tone D Freq (Hz)'], ['QCIISYS_TONEDRF#code', 'Code D']],
    form: [{ names: ['QCIISYS_CALLTYPE', 'QCIISYS_FORMATTYPE', 'QCIISYS_TONEARF', 'QCIISYS_TONEBRF', 'QCIISYS_TONECRF', 'QCIISYS_TONEDRF'] }] },
  digemer: { folder: 'Digital Emergency', secId: 'view-digemer', alias: 'DESS_ALIAS',
    grid: [['DESS_ALIAS', 'System Name'], ['DESS_EMGCYALRMTYPE', 'Alarm Type'], ['DESS_EMALRTSEL', 'Mode'], ['DESS_DIGITEMRVRTPERSIT', 'Revert Channel'], ['DESS_IMPOLITERETRYNUM', 'Impolite Retries'], ['DESS_POLITERETRYNUM', 'Polite Retries'], ['DESS_EMHOTMICDUR', 'Hot Mic Duration (sec)']],
    form: [{ names: ['DESS_EMGCYALRMTYPE', 'DESS_EMALRTSEL', 'DESS_DIGITEMRVRTPERSIT', 'DESS_IMPOLITERETRYNUM', 'DESS_POLITERETRYNUM', 'DESS_EMHOTMICDUR'] }] },
  capplus: { folder: 'Capacity Plus Emergency', secId: 'view-capplus', alias: 'CAPPLUSESS_ALIAS',
    grid: [['CAPPLUSESS_ALIAS', 'System Name'], ['CAPPLUSESS_EMGCYALRMTYPE', 'Alarm Type'], ['CAPPLUSESS_EMALRTSEL', 'Mode'], ['CAPPLUSESS_CAPPLUSECALLIDITEM', 'Contact'], ['CAPPLUSESS_POLITERETRYNUM', 'Number of Retries'], ['CAPPLUSESS_EMHOTMICDUR', 'Hot Mic Duration (sec)']],
    form: [{ names: ['CAPPLUSESS_EMGCYALRMTYPE', 'CAPPLUSESS_EMALRTSEL', 'CAPPLUSESS_CAPPLUSECALLIDITEM', 'CAPPLUSESS_POLITERETRYNUM', 'CAPPLUSESS_EMHOTMICDUR'] }] },
  phone: { folder: 'Phone', secId: 'view-phone', alias: 'CS_CNVSYSALIAS',
    grid: [['CS_CNVSYSALIAS', 'System Name'], ['DTPSYS_PGID', 'Gateway ID'], ['DTMFCLELL_ACCCODE', 'Access Code'], ['DTMFCLELL_DEACCCODE', 'Deaccess Code'], ['DVSLELL_INITDL', 'Pretime (ms)'], ['DVSLELL_DGTDUR', 'TX Tone Duration (ms)'], ['DVSLELL_ITDGTDL', 'TX Tone Interval (ms)'], ['CS_DTMFPTM', 'Pause Duration (ms)']],
    // OEM IMG_0397: Gateway ID, Access Code, Deaccess Code, then the DTMF bar over the four timing fields.
    form: [{ names: ['DTPSYS_PGID', 'DTMFCLELL_ACCCODE', 'DTMFCLELL_DEACCCODE'] }, { section: 'DTMF', names: ['DVSLELL_INITDL', 'DVSLELL_DGTDUR', 'DVSLELL_ITDGTDL', 'CS_DTMFPTM'] }] },
};
function trboSysList(kind: TrboSysUiKind): Array<{ itemId: number; name: string; settings: TrboSettingRow[]; edits: Record<string, number | string> }> {
  const by = (m: Record<number, Record<string, number | string>>, id: number) => (m[id] ??= {});
  if (kind === 'mdc') return trboMdcSystemList.map((s) => ({ itemId: s.itemId, name: s.name, settings: s.settings, edits: by(trboMdcSysEditsBy, s.itemId) }));
  if (kind === 'qcii') return trboQciiSystemList.map((s) => ({ itemId: s.itemId, name: s.name, settings: s.settings, edits: by(trboQciiEditsBy, s.itemId) }));
  if (kind === 'digemer') return trboDigEmerSystemList.length
    ? trboDigEmerSystemList.map((s) => ({ itemId: s.itemId, name: s.name, settings: s.settings, edits: s.itemId >= 0 ? by(trboDigEmerEditsBy, s.itemId) : {} }))
    : (trboDigEmer.length ? [{ itemId: 0, name: trboSettingName(trboDigEmer, 'DESS_ALIAS', 'Sys1'), settings: trboDigEmer, edits: trboDigEmerEdits }] : []);
  if (kind === 'capplus') return trboCapPlus.length ? [{ itemId: 0, name: trboSettingName(trboCapPlus, 'CAPPLUSESS_ALIAS', 'Sys1'), settings: trboCapPlus, edits: trboCapPlusEdits }] : [];
  return trboPhone.length ? [{ itemId: 0, name: trboSettingName(trboPhone, 'CS_CNVSYSALIAS', 'Sys1'), settings: trboPhone, edits: trboPhoneEdits }] : [];
}
// Show a pending edit (not the stale read value) wherever a setting is re-rendered.
const trboWithEdits = (rows: TrboSettingRow[], edits: Record<string, number | string>): TrboSettingRow[] => rows.map((f) => (f.name in edits ? { ...f, value: edits[f.name] } : f));
function renderTrboSysFolder(kind: TrboSysUiKind): void {
  const ui = TRBO_SYS_UI[kind]; const sec = document.getElementById('view-trbo-folder'); if (!sec) return;
  const list = trboSysList(kind);
  selectView('trbo-folder');
  const head = ui.grid.map(([, l]) => `<th>${esc(l)}</th>`).join('');
  const rows = list.map((s, i) => {
    const rows2 = trboWithEdits(s.settings, s.edits); const by = new Map(rows2.map((f) => [f.name, f] as const));
    // OEM IMG_0390: each QCII tone is TWO grid columns — "Tone x Freq (Hz)" spinner + "Code x" dropdown (linked).
    const cells = ui.grid.map(([n]) => {
      const base = n.replace(/#code$/, ''); const f = by.get(base); if (!f) return '<td></td>';
      if (s.itemId < 0) return `<td>${n.endsWith('#code') ? '' : esc(String(f.value))}</td>`;
      if (/^QCIISYS_TONE[ABCD]RF$/.test(base)) {
        const hz = Number(f.value) || 0;
        return n.endsWith('#code') ? `<td><select id="sfCode_${base}" style="min-width:70px">${qciiCodeOptions(Math.round(hz * 10))}</select></td>`
          : `<td><input type="number" min="288.5" max="3086.0" step="0.1" data-sf="${base}" id="sfHz_${base}" value="${hz.toFixed(1)}" style="width:90px"></td>`;
      }
      return `<td>${trboFieldControlHtml(f)}</td>`;
    }).join('');
    return `<tr data-sysrow="${i}">${cells}</tr>`;
  }).join('');
  sec.innerHTML = `<div class="trbo-title">${esc(ui.folder)}</div>
    <div style="overflow-x:auto"><table class="grid"><thead><tr>${head}</tr></thead><tbody>${rows || `<tr><td colspan="${ui.grid.length}" class="placeholder">No systems — read the radio or open a codeplug.</td></tr>`}</tbody></table></div>`;
  trboRowSelect(sec.querySelector('table'), '⚙');
  sec.querySelectorAll<HTMLTableRowElement>('tr[data-sysrow]').forEach((tr) => {
    const s = list[Number(tr.dataset.sysrow)]; if (!s || s.itemId < 0) return;
    trboBindSettings(tr, s.settings, s.edits);
    // renaming a system here renames it in the tree too
    tr.querySelector<HTMLInputElement>(`[data-sf="${ui.alias}"]`)?.addEventListener('change', (e) => { const v = (e.target as HTMLInputElement).value; const src = kind === 'mdc' ? trboMdcSystemList : kind === 'qcii' ? trboQciiSystemList : kind === 'digemer' ? trboDigEmerSystemList : null; const m = src?.find((x) => x.itemId === s.itemId); if (m) { m.name = v; renderTrboTree(); } });
  });
}
function renderTrboSysForm(kind: TrboSysUiKind, idx: number, show = true): void {
  const ui = TRBO_SYS_UI[kind]; const sec = document.getElementById(ui.secId); if (!sec) return;
  const list = trboSysList(kind); const s = list[idx] ?? list[0];
  if (show) selectView(ui.secId.replace('view-', ''));
  if (!s) { sec.innerHTML = `<div class="trbo-title">${esc(ui.folder)}</div><p class="muted" style="text-align:center;margin-top:14px">Read the radio or open a .ctb to load this system.</p>`; return; }
  const rows = trboWithEdits(s.settings, s.edits); const by = new Map(rows.map((f) => [f.name, f] as const));
  const used = new Set<string>([ui.alias]);
  const blocks = ui.form.map((b, bi) => {
    const fs = b.names.map((n) => by.get(n)).filter((f): f is TrboSettingRow => !!f); fs.forEach((f) => used.add(f.name));
    const rowsHtml = fs.map((f) => fieldRow(b.labels?.[f.name] ?? f.label, trboFieldControlHtml(f))).join('');
    return (b.section ? `<div class="trbo-secbar" id="${ui.secId}-s${bi}">${esc(b.section)}</div>` : `<span id="${ui.secId}-s${bi}"></span>`) + `<div class="trbo-form">${rowsHtml}</div>`;
  }).join('');
  const extra = rows.filter((f) => !used.has(f.name));
  const anchors = [`<a href="#${ui.secId}-s0">Top</a>`, ...ui.form.map((b, bi) => (b.section ? `<a href="#${ui.secId}-s${bi}">${esc(b.section)}</a>` : '')).filter(Boolean)].join('');
  // Single-section system pages (QCII / Digital Emergency / Cap+ Emergency Sys1) have NO anchor row in the OEM.
  const hasSections = ui.form.some((b) => b.section);
  sec.innerHTML = `<div class="trbo-title">${esc(s.name || ui.folder)}</div>
    ${hasSections ? `<div class="trbo-anchors">${anchors}</div>` : ''}
    ${s.itemId < 0 ? '<p class="muted" style="text-align:center">New system — Write, then Read, to edit it.</p>' : blocks}
    ${s.itemId >= 0 && extra.length ? `<div class="trbo-expert"><div class="trbo-secbar">Advanced (Expert View)</div><div class="trbo-form">${extra.map((f) => fieldRow(f.label, trboFieldControlHtml(f))).join('')}</div></div>` : ''}`;
  if (s.itemId >= 0) trboBindSettings(sec, s.settings, s.edits);
}
// OEM Channels page (IMG_0414): "Drag zones to desired position" — Position | Zone Name, Channel Pool included as a row.
let trboZoneOrderDirty = false;
function renderTrboChannelsPage(): void {
  const sec = document.getElementById('view-trbo-folder'); if (!sec) return;
  selectView('trbo-folder');
  const rows = trboZones.map((z, i) => `<tr draggable="true" data-zord="${i}"${z.isPool ? ' data-ic="⬢"' : ''}><td class="trbo-rowsel"></td><td style="cursor:grab;text-align:left" title="Drag to reorder">${i + 1}</td><td>${esc(z.isPool ? 'Channel Pool' : (z.name || '(unnamed)'))}</td></tr>`).join('');
  sec.innerHTML = `<div class="trbo-title">Channels</div>
    <div class="frow" style="justify-content:center;margin:4px 0 8px"><span class="muted">Drag zones to desired position</span></div>
    <table class="grid" style="width:auto;margin:0"><thead><tr><th class="trbo-rowsel"></th><th>Position</th><th>Zone Name</th></tr></thead><tbody>${rows || '<tr><td colspan="2" class="placeholder">Read the radio or open a codeplug.</td></tr>'}</tbody></table>`;
  trboRowSelect(sec.querySelector('table'));
  let from = -1;
  sec.querySelectorAll<HTMLTableRowElement>('tr[data-zord]').forEach((tr) => {
    tr.addEventListener('dragstart', (e) => { from = Number(tr.dataset.zord); e.dataTransfer?.setData('text/plain', String(from)); tr.style.opacity = '0.5'; });
    tr.addEventListener('dragend', () => { tr.style.opacity = ''; });
    tr.addEventListener('dragover', (e) => e.preventDefault());
    tr.addEventListener('drop', (e) => {
      e.preventDefault(); const to = Number(tr.dataset.zord); if (from < 0 || from === to) return;
      const [m] = trboZones.splice(from, 1); trboZones.splice(to, 0, m); from = -1;
      trboZones.forEach((z, i) => { z.zoneIndex = i + 1; });
      trboZoneOrderDirty = true; trboDirty = true; ($('write') as HTMLButtonElement).disabled = false;
      setStatus('idle', 'Zone order changed — ⬆ Write to send to the radio');
      renderTrboChannelsPage(); renderTrboTree();
    });
  });
}
// OEM folder nodes with no screen of their own show a blank page titled with the folder name (IMG_0409/0410/0412/0420/0422/0423).
function renderTrboFolderTitle(label: string): void {
  const sec = document.getElementById('view-trbo-folder'); if (!sec) return;
  selectView('trbo-folder');
  sec.innerHTML = `<div class="trbo-title">${esc(label)}</div>`;
}
// Add / Delete signaling systems (OEM: the MDC / Quik-Call II / Digital Emergency folder pages). Limits from the CPLayout
// (MDC 1-4, Quik-Call II 1-32, Digital Emergency 1-4). A new system is a copy of an existing one (created by the next
// Write; edit it after writing + reading). Deleting clears every reference to it (channels / contacts) — on screen here and
// in the written codeplug (deleteSystem).
function trboSysCfg(kind: TrboSysKind) {
  return kind === 'mdc' ? { list: trboMdcSystemList, setSel: (i: number) => { trboMdcSysSel = i; }, max: 4, label: 'MDC', type: 0x0fcc }
    : kind === 'qcii' ? { list: trboQciiSystemList, setSel: (i: number) => { trboQciiSel = i; }, max: 32, label: 'Quik-Call II', type: 0x0f9e }
    : { list: trboDigEmerSystemList, setSel: (i: number) => { trboDigEmerSel = i; }, max: 4, label: 'Digital Emergency', type: 0x0fb6 };
}
function trboSysAdd(kind: TrboSysKind): void {
  const cfg = trboSysCfg(kind);
  if (trboFileMode) { setStatus('idle', 'Read the radio to add a system (a .ctb file import cannot write).'); return; }
  if (!cfg.list.length) { setStatus('idle', 'Read the radio first.'); return; }
  if (cfg.list.length >= cfg.max) { setStatus('bad', `The radio allows at most ${cfg.max} ${cfg.label} systems.`); return; }
  const name = `Sys${cfg.list.length + 1}`; const tmp = trboSysTmp--;
  cfg.list.push({ itemId: tmp, name, settings: (cfg.list[0]?.settings ?? []).map((r) => (r.label === 'System Name' ? { ...r, value: name } : { ...r })) } as TrboSystem);
  trboSysOps.adds.push({ kind, name, tmp });
  cfg.setSel(cfg.list.length - 1); trboDirty = true; ($('write') as HTMLButtonElement).disabled = false; renderTrboTree();
  renderTrboSysForm(kind as TrboSysUiKind, cfg.list.length - 1);
  setStatus('idle', `New ${cfg.label} system "${name}" — ⬆ Write to create it`);
}
function trboSysDelete(kind: TrboSysKind, idx: number): void {
  const cfg = trboSysCfg(kind); const s = cfg.list[idx];
  if (!s) return;
  if (cfg.list.length <= 1) { setStatus('bad', 'The radio needs at least one system of each kind.'); return; }
  if (!confirm(`Delete ${cfg.label} system "${s.name}"?\n\nChannels and contacts that use it will be set to None. Takes effect when you Write.`)) return;
  if (s.itemId < 0) trboSysOps.adds = trboSysOps.adds.filter((a) => a.tmp !== s.itemId);
  else {
    trboSysOps.dels.push({ kind, itemId: s.itemId });
    const ref = ((cfg.type << 16) | s.itemId) >>> 0;
    for (const c of trboChannels) {
      if (kind === 'mdc') { if ((c.txSigSysRef >>> 0) === ref) c.txSigSysRef = 0; if ((c.rxSigSysRef >>> 0) === ref) c.rxSigSysRef = 0; }
      if (kind === 'digemer' && (c.emSysRef >>> 0) === ref) c.emSysRef = 0;
    }
    for (const ct of trboContacts as any[]) { if (kind === 'mdc' && (ct.mdcSysRef >>> 0) === ref) ct.mdcSysRef = 0; if (kind === 'qcii' && (ct.qciiSysRef >>> 0) === ref) ct.qciiSysRef = 0; }
  }
  cfg.list.splice(idx, 1); cfg.setSel(0); trboDirty = true; ($('write') as HTMLButtonElement).disabled = false; renderTrboTree();
  renderTrboSysFolder(kind as TrboSysUiKind);
  setStatus('idle', `${cfg.label} system "${s.name}" deleted — ⬆ Write to apply`);
}
// OEM tree right-click menu (Add / Delete / Copy). Each item reuses Massi's existing, write-path-proven action.
function trboTreeMenu(key: string, x: number, y: number): void {
  document.getElementById('trboCtxMenu')?.remove();
  const items: Array<[string, () => void]> = [];
  const click = (id: string) => document.getElementById(id)?.click();
  const m = (re: RegExp) => key.match(re);
  let mm: RegExpMatchArray | null;
  if (key === 'chan') items.push(['Add Zone', () => click('zn-add')]);
  else if ((mm = m(/^zone-(-?\d+)$/))) {
    const zi = trboZones.findIndex((z) => z.itemId === Number(mm![1]));
    items.push(['Add Channel', () => { click('tb-add'); setStatus('idle', 'New channel added to the Channel Pool — ⬆ Write, then add it to a zone'); }]);
    items.push(['Delete Zone', () => { trboZoneSelIdx = zi; click('zn-del'); }]);
  } else if ((mm = m(/^zch-(-?\d+)-(\d+)$/))) {
    const rec = (trboZoneMembers[Number(mm[1])] ?? [])[Number(mm[2])]; const ci = trboChannels.findIndex((c) => c.itemId === rec);
    items.push(['Copy', () => { trboSelIdx = ci; click('tb-dup'); }]);
    items.push(['Delete', () => { trboSelIdx = ci; click('tb-del'); }]);
  } else if (key === 'sig-mdc' || key === 'sig-qcii' || key === 'sig-de') items.push(['Add System', () => trboSysAdd(key === 'sig-mdc' ? 'mdc' : key === 'sig-qcii' ? 'qcii' : 'digemer')]);
  else if ((mm = m(/^(mdc|qcii)-sys-(\d+)$/))) items.push(['Delete System', () => trboSysDelete(mm![1] as TrboSysKind, Number(mm![2]))]);
  else if ((mm = m(/^sig-de-(\d+)$/))) items.push(['Delete System', () => trboSysDelete('digemer', Number(mm![1]))]);
  else if ((mm = m(/^ct-(analog|qcii|digital|capplus|phone)$/))) items.push(['Add Contact', () => { trboCtFilter = mm![1] as typeof trboCtFilter; selectView('contacts'); renderTrboContacts(trboContacts); click('ct-add'); }]);
  else if ((mm = m(/^ct-(analog|qcii|digital|capplus|phone)-(\d+)$/))) items.push(['Delete', () => { trboCtFilter = mm![1] as typeof trboCtFilter; trboContactSel = Number(mm![2]); click('ct-del'); }]);
  else if ((mm = m(/^rx-(digital|capplus)$/))) items.push(['Add List', () => { trboRxFilter = mm![1] as 'digital' | 'capplus'; selectView('rxgroups'); renderTrboRxGroups(trboRxGroups); click('rg-add'); }]);
  else if ((mm = m(/^rx-(digital|capplus)-(\d+)$/))) items.push(['Delete', () => { trboRxFilter = mm![1] as 'digital' | 'capplus'; if (mm![1] === 'digital') trboRxSel = Number(mm![2]); else trboCapRxSel = Number(mm![2]); selectView('rxgroups'); renderTrboRxGroups(trboRxGroups); click('rg-del'); }]);
  else if (key === 'scan') items.push(['Add List', () => { selectView('scans'); click('sc-add'); }]);
  else if ((mm = m(/^scan-(\d+)$/))) items.push(['Delete', () => { trboScSel = Number(mm![1]); selectView('scans'); renderTrboScans(trboScanLists); click('sc-del'); }]);
  else if (key === 'roam' || key === 'capp-v' || key === 'capp-d' || key === 'capp-s') {
    const view = key === 'roam' ? 'trbo-roam' : key === 'capp-v' ? 'trbo-cap-voice' : key === 'capp-d' ? 'trbo-cap-data' : 'trbo-cap-sites';
    items.push(['Add List', () => { selectView(view); (document.querySelector<HTMLElement>(`#view-${view} [data-ll-newlist], #view-${view} [data-cs-newlist]`))?.click(); }]);
  } else if ((mm = m(/^(roam|capv|capd|caps)-(\d+)$/))) {
    const view = mm[1] === 'roam' ? 'trbo-roam' : mm[1] === 'capv' ? 'trbo-cap-voice' : mm[1] === 'capd' ? 'trbo-cap-data' : 'trbo-cap-sites';
    items.push(['Delete', () => { selectView(view); (document.querySelector<HTMLElement>(`#view-${view} [data-ll-del="${mm![2]}"], #view-${view} [data-cs-del="${mm![2]}"]`))?.click(); }]);
  }
  if (!items.length) return;
  const menu = document.createElement('div'); menu.id = 'trboCtxMenu'; menu.className = 'menu-drop';
  menu.style.cssText = `position:fixed;left:${x}px;top:${y}px;display:block;z-index:10000;min-width:160px`;
  menu.innerHTML = items.map(([l], i) => `<div class="mitem" data-ctx="${i}">${esc(l)}</div>`).join('');
  document.body.appendChild(menu);
  menu.querySelectorAll<HTMLElement>('[data-ctx]').forEach((el) => el.addEventListener('click', () => { menu.remove(); items[Number(el.dataset.ctx)][1](); setTimeout(() => renderTrboTree(), 0); }));
  setTimeout(() => document.addEventListener('click', () => menu.remove(), { once: true }), 0);
}
function renderTrboCapPlus(settings: TrboSettingRow[]): void {
  void settings; renderTrboSysForm('capplus', 0, false);
}
// Resolve a channel member ref (type<<16|id, or a raw let id) to its channel name for display.
function trboChName(ref: number): string {
  if (ref >= TRBO_RAW_REF) return esc(trboRawRefLabel(ref));
  const id = ref & 0xffff;
  const c = trboChannels.find((x) => (x as any).itemId === id);
  return c ? (esc((c as any).name) || `#${id}`) : `#${id}`;
}
// ── Editable channel-list editors (Roam / Capacity Plus Voice / Capacity Plus Data) ──────────────────────
// All three share the same shape: a list of lists, each with an editable name + an Available|Members dual
// list (click a row to move it), plus Roam's RSSI threshold. The write path reuses the same HW-proven list
// machinery as scan/RX-group lists (applyListEdits/applyListName/rebuildListMembers), byte-validated against
// his real codeplug. Add/delete whole lists is gated on a live radio read (a .ctb import has no ISH base to
// thread the member chain — same posture as new scan/RX-group lists and the .rdt import).
type TrboChKind = 'roam' | 'capVoice' | 'capData';
function trboChListCfg(kind: TrboChKind): { body: string; lists: typeof trboRoam; members: Record<number, number[]>; hasRssi: boolean; slot: boolean; filter: (c: any) => boolean; addLabel: string; defName: string } {
  if (kind === 'capVoice') return { body: 'capVoiceBody', lists: trboCapVoice, members: trboCvMembers, hasRssi: false, slot: true, filter: (c) => (c.channelType ?? 0) >= 2, addLabel: 'Voice list', defName: 'Voice List' };
  if (kind === 'capData') return { body: 'capDataBody', lists: trboCapData, members: trboCdMembers, hasRssi: false, slot: false, filter: (c) => (c.channelType ?? 0) >= 2, addLabel: 'Data list', defName: 'Data List' };
  return { body: 'roamBody', lists: trboRoam, members: trboRmMembers, hasRssi: true, slot: false, filter: (c) => (c.channelType ?? 0) >= 1, addLabel: 'roam list', defName: 'Roam List' };
}
// One list's Available | Members dual list, mirroring the OEM editor. Rows carry data-attrs; a delegated
// handler on the body wires them. `slot` adds the OEM Capacity Plus Voice **IDs** column — a fixed third
// column listing the 8 repeater slot-pairs (1-2 … 15-16), always shown regardless of member count (exactly
// as the OEM Voice list page draws it, IMG_0424).
function trboDualListHtml(li: number, members: number[], filter: (c: any) => boolean, slot: boolean, allowSelected = false): string {
  // OEM interaction: click selects a row, Add >> / << Remove move the selection (double-click also moves).
  // Roam lists also offer the OEM "Selected" member (0x0000FFFF), which the OEM shows by default.
  const memberIds = new Set(members.filter((r) => r < TRBO_RAW_REF).map((r) => r & 0xffff));
  const avail = trboChannels.filter((c) => !memberIds.has((c as any).itemId) && filter(c));
  const selRow = allowSelected && !members.includes(TRBO_SELECTED_RAW) ? `<div class="dl-row dl-click" data-ll-add="${li}:${TRBO_SELECTED_RAW}">Selected</div>` : '';
  const availRows = (selRow + avail.map((c) => `<div class="dl-row dl-click" data-ll-add="${li}:${(c as any).itemId}">${esc((c as any).name) || '(unnamed)'}</div>`).join('')) || '<div class="dl-empty">No channels</div>';
  const memRows = members.length
    ? members.map((r, i) => `<div class="dl-row dl-click" data-ll-rem="${li}:${i}">${trboChName(r)}</div>`).join('')
    : '<div class="dl-empty">No channels in this list</div>';
  const idsCol = slot
    ? `<div class="dl-col dl-idscol"><div class="dl-head">IDs</div><div class="dl-body">${Array.from({ length: 8 }, (_, i) => `<div class="dl-row dl-idrow">${i * 2 + 1}-${i * 2 + 2}</div>`).join('')}</div></div>`
    : '';
  return `<div class="trbo-dual${slot ? ' trbo-dual3' : ''}">
    <div class="dl-col"><div class="dl-head">Available</div><div class="dl-body">${availRows}</div></div>
    <div class="dl-mid"><button class="mini" data-ll-addsel="${li}">Add &gt;&gt;</button><button class="mini" data-ll-remsel="${li}">&lt;&lt; Remove</button></div>
    <div class="dl-col"><div class="dl-head">Members</div><div class="dl-body">${memRows}</div></div>
    ${idsCol}
  </div>`;
}
function renderTrboChLists(kind: TrboChKind): void {
  const cfg = trboChListCfg(kind);
  const body = document.getElementById(cfg.body); if (!body) return;
  const addBtn = trboFileMode ? '' : `<div class="frow" style="margin-bottom:10px"><button class="mini" data-ll-newlist="1">＋ Add ${cfg.addLabel}</button></div>`;
  if (!cfg.lists.length) {
    body.innerHTML = addBtn + `<div class="placeholder">No ${cfg.addLabel}s. ${trboFileMode ? 'This codeplug has none.' : 'Add one, or Read the radio / open a codeplug.'}</div>`;
  } else {
    body.innerHTML = addBtn + cfg.lists.map((l, li) => {
      const members = cfg.members[l.itemId] ?? (cfg.members[l.itemId] = []);
      const newNote = l.itemId < 0 ? ' <span class="muted">new (write, then Read to add members)</span>' : '';
      const rssiRow = cfg.hasRssi ? `<label class="trbo-rssi">RSSI Threshold (dBm) <input type="number" data-ll-rssi="${li}" min="-130" max="-60" value="${trboRmRssi[l.itemId] ?? -108}" style="width:80px"></label>` : '';
      const del = trboFileMode ? '' : `<button class="mini" data-ll-del="${li}" title="Delete list">✕ Delete</button>`;
      const dual = l.itemId < 0 ? '<div class="placeholder" style="margin:6px 0">Write this list to the radio and Read again, then add channels.</div>' : trboDualListHtml(li, members, cfg.filter, cfg.slot, kind === 'roam');
      // OEM IMG_0421: Roam RSSI Threshold sits BELOW the dual list.
      return `<div class="trbo-listblock"><div class="frow trbo-expert" style="gap:8px;align-items:center;margin-bottom:6px"><b>Name</b><input type="text" maxlength="16" data-ll-name="${li}" value="${esc(l.name)}" style="width:200px"><span style="flex:1"></span>${del}</div>${newNote}${dual}${rssiRow}</div>`;
    }).join('');
  }
  // Delegated wiring.
  body.querySelectorAll<HTMLInputElement>('[data-ll-name]').forEach((inp) => inp.oninput = () => { const li = Number(inp.dataset.llName); cfg.lists[li].name = inp.value; trboDirtyLists(); });
  body.querySelectorAll<HTMLInputElement>('[data-ll-rssi]').forEach((inp) => inp.onchange = () => { const li = Number(inp.dataset.llRssi); trboRmRssi[cfg.lists[li].itemId] = parseInt(inp.value, 10) || -108; trboDirtyLists(); });
  const addCh = (li: number, ch: number) => { const l = cfg.lists[li]; (cfg.members[l.itemId] ??= []).push(ch); };
  // OEM: Add >> / << Remove are greyed until something is selected on their side.
  const syncLl = (blk: Element | null) => { if (!blk) return; const a = blk.querySelector<HTMLButtonElement>('[data-ll-addsel]'), r = blk.querySelector<HTMLButtonElement>('[data-ll-remsel]'); if (a) a.disabled = !blk.querySelector('[data-ll-add].sel'); if (r) r.disabled = !blk.querySelector('[data-ll-rem].sel'); };
  body.querySelectorAll('.trbo-dual').forEach((blk) => { (blk.querySelector<HTMLElement>('[data-ll-add]') ?? blk.querySelector<HTMLElement>('[data-ll-rem]'))?.classList.add('sel'); syncLl(blk); });
  body.querySelectorAll<HTMLElement>('[data-ll-add],[data-ll-rem]').forEach((el) => el.onclick = (ev) => {
    const blk = el.closest('.trbo-dual'); const side = el.hasAttribute('data-ll-add') ? '[data-ll-add]' : '[data-ll-rem]';
    if (ev.ctrlKey || ev.metaKey || ev.shiftKey) el.classList.toggle('sel'); else blk?.querySelectorAll(side).forEach((x) => x.classList.toggle('sel', x === el));
    syncLl(blk); });
  body.querySelectorAll<HTMLElement>('[data-ll-add]').forEach((el) => el.ondblclick = () => { const [li, ch] = el.dataset.llAdd!.split(':').map(Number); addCh(li, ch); trboDirtyLists(); renderTrboChLists(kind); });
  body.querySelectorAll<HTMLElement>('[data-ll-rem]').forEach((el) => el.ondblclick = () => { const [li, i] = el.dataset.llRem!.split(':').map(Number); (cfg.members[cfg.lists[li].itemId] ?? []).splice(i, 1); trboDirtyLists(); renderTrboChLists(kind); });
  body.querySelectorAll<HTMLElement>('[data-ll-addsel]').forEach((b) => b.onclick = () => {
    const li = Number(b.dataset.llAddsel); const blk = b.closest('.trbo-dual');
    const picks = Array.from(blk ? blk.querySelectorAll<HTMLElement>('[data-ll-add].sel') : []).map((el) => Number(el.dataset.llAdd!.split(':')[1]));
    if (!picks.length) { setStatus('idle', 'Select channels in Available first, then Add >>'); return; }
    for (const ch of picks) addCh(li, ch); trboDirtyLists(); renderTrboChLists(kind);
  });
  body.querySelectorAll<HTMLElement>('[data-ll-remsel]').forEach((b) => b.onclick = () => {
    const li = Number(b.dataset.llRemsel); const blk = b.closest('.trbo-dual');
    const idx = Array.from(blk ? blk.querySelectorAll<HTMLElement>('[data-ll-rem].sel') : []).map((el) => Number(el.dataset.llRem!.split(':')[1])).sort((x, y) => y - x);
    if (!idx.length) { setStatus('idle', 'Select members first, then << Remove'); return; }
    const arr = cfg.members[cfg.lists[li].itemId] ?? []; for (const i of idx) arr.splice(i, 1); trboDirtyLists(); renderTrboChLists(kind);
  });
  body.querySelectorAll<HTMLElement>('[data-ll-del]').forEach((el) => el.onclick = () => { const li = Number(el.dataset.llDel); const l = cfg.lists[li]; delete cfg.members[l.itemId]; delete trboRmRssi[l.itemId]; cfg.lists.splice(li, 1); trboDirtyLists(); renderTrboChLists(kind); });
  const nb = body.querySelector<HTMLElement>('[data-ll-newlist]');
  if (nb) nb.onclick = () => { const id = trboNewCapSeq--; cfg.lists.push({ itemId: id, name: `${cfg.defName}${cfg.lists.length + 1}` }); cfg.members[id] = []; if (cfg.hasRssi) trboRmRssi[id] = -108; trboDirtyLists(); renderTrboChLists(kind); };
  trboReapplyLeaf();
}
function renderTrboCapVoice(): void { renderTrboChLists('capVoice'); }
function renderTrboCapData(): void { renderTrboChLists('capData'); }
function renderTrboRoam(): void { renderTrboChLists('roam'); }

// ── Editable Capacity Plus Sites table ───────────────────────────────────────────────────────────────────
// Each site row = Site ID + alias + Voice/Data/RX-group dropdowns (refs into the Cap+ Voice/Data lists and the
// RX group lists). Writes via rebuildSiteList (full-record let rebuild), byte-validated. Add/delete sites is
// gated on a live read (needs the ISH base to thread the site-let chain).
const trboSiteSel: Record<number, number> = {};
function renderTrboCapSites(): void {
  const body = document.getElementById('capSitesBody'); if (!body) return;
  const addListBtn = trboFileMode ? '' : `<div class="frow" style="margin-bottom:10px"><button class="mini" data-cs-newlist="1">＋ Add site list</button></div>`;
  if (!trboCapSites.length) { body.innerHTML = addListBtn + `<div class="placeholder">No site lists. ${trboFileMode ? 'This codeplug has none.' : 'Add one, or Read the radio / open a codeplug.'}</div>`; wireTrboSites(body); return; }
  // Option values are FULL refs (hdrType<<16 | listId), same as stored on the radio — None = 0. (Bare ids made
  // id 0 = List1 collide with None and wrote type-less refs. Audit 2026-12-19.)
  const refOpts = (sel: number, src: Array<{ itemId: number; name: string }>, hdr: number) =>
    `<option value="0"${!sel ? ' selected' : ''}>None</option>` + src.filter((x) => x.itemId >= 0).map((x) => { const v = ((hdr << 16) | (x.itemId & 0xffff)) >>> 0; return `<option value="${v}"${v === (sel >>> 0) ? ' selected' : ''}>${esc(x.name) || '(unnamed)'}</option>`; }).join('');
  body.innerHTML = addListBtn + trboCapSites.map((l, li) => {
    const del = trboFileMode ? '' : `<button class="mini" data-cs-del="${li}" title="Delete list">✕ Delete list</button>`;
    // OEM IMG_0428: [Add] [Delete] above the grid; the grid has a row-selector column. Adding/removing sites needs a
    // live radio read (the site-let chain is threaded on write), so in file mode the buttons are shown disabled.
    const fileTip = '';
    if (trboSiteSel[li] === undefined && l.sites.length) trboSiteSel[li] = 0;   // OEM: first row current on entry
    const sel = trboSiteSel[li] ?? -1;
    const btns = `<div style="text-align:center;margin:6px 0"><button data-cs-addsite="${li}"${fileTip}>Add</button> <button data-cs-delsel="${li}"${sel < 0 ? ' disabled' : ''}>Delete</button></div>`;
    const rows = l.sites.map((s, si) => `<tr data-cs-row="${li}:${si}"${si === sel ? ' class="sel"' : ''}>
          <td class="trbo-rowsel">${si === sel ? '▶' : ''}</td>
          <td><input type="number" min="1" max="255" data-cs-siteid="${li}:${si}" value="${s.siteId}" style="width:60px"></td>
          <td><input type="text" maxlength="16" data-cs-name="${li}:${si}" value="${esc(s.name)}" style="width:150px"></td>
          <td><select data-cs-voice="${li}:${si}">${refOpts(s.voiceRef ?? 0, trboCapVoice, 0x0fa7)}</select></td>
          <td><select data-cs-data="${li}:${si}">${refOpts(s.dataRef ?? 0, trboCapData, 0x0fa5)}</select></td>
          <td><select data-cs-rx="${li}:${si}">${refOpts(s.rxGroupRef ?? 0, trboCapRxGroups as any, 0x0fa1)}</select></td>
        </tr>`).join('');
    return `<div class="trbo-listblock"><div class="frow trbo-expert" style="gap:8px;align-items:center;margin-bottom:6px"><b>Name</b><input type="text" maxlength="16" data-cs-listname="${li}" value="${esc(l.name)}" style="width:200px"><span style="flex:1"></span>${del}</div>${btns}
      <table class="grid trbo-sitetable"><thead><tr><th class="trbo-rowsel"></th><th>Site ID</th><th>Site Alias</th><th>Voice List</th><th>Data List</th><th>RX Group List</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }).join('');
  wireTrboSites(body);
  trboReapplyLeaf();
}
function wireTrboSites(body: HTMLElement): void {
  const two = (el: HTMLElement, key: string) => el.dataset[key]!.split(':').map(Number) as [number, number];
  body.querySelectorAll<HTMLInputElement>('[data-cs-listname]').forEach((inp) => inp.oninput = () => { trboCapSites[Number(inp.dataset.csListname)].name = inp.value; trboDirtyLists(); });
  body.querySelectorAll<HTMLInputElement>('[data-cs-siteid]').forEach((inp) => inp.onchange = () => { const [li, si] = two(inp, 'csSiteid'); trboCapSites[li].sites[si].siteId = Math.max(1, Math.min(255, parseInt(inp.value, 10) || 1)); trboDirtyLists(); });
  body.querySelectorAll<HTMLInputElement>('[data-cs-name]').forEach((inp) => inp.oninput = () => { const [li, si] = two(inp, 'csName'); trboCapSites[li].sites[si].name = inp.value; trboDirtyLists(); });
  body.querySelectorAll<HTMLSelectElement>('[data-cs-voice]').forEach((sel) => sel.onchange = () => { const [li, si] = two(sel, 'csVoice'); trboCapSites[li].sites[si].voiceRef = (Number(sel.value) >>> 0); trboDirtyLists(); });
  body.querySelectorAll<HTMLSelectElement>('[data-cs-data]').forEach((sel) => sel.onchange = () => { const [li, si] = two(sel, 'csData'); trboCapSites[li].sites[si].dataRef = (Number(sel.value) >>> 0); trboDirtyLists(); });
  body.querySelectorAll<HTMLSelectElement>('[data-cs-rx]').forEach((sel) => sel.onchange = () => { const [li, si] = two(sel, 'csRx'); trboCapSites[li].sites[si].rxGroupRef = (Number(sel.value) >>> 0); trboDirtyLists(); });
  body.querySelectorAll<HTMLElement>('[data-cs-row] td.trbo-rowsel').forEach((td) => td.onclick = () => { const [li, si] = two(td.parentElement as HTMLElement, 'csRow'); trboSiteSel[li] = si; renderTrboCapSites(); });
  body.querySelectorAll<HTMLElement>('[data-cs-row] input, [data-cs-row] select').forEach((el) => el.addEventListener('focus', () => { const [li, si] = two(el.closest('tr') as HTMLElement, 'csRow'); if (trboSiteSel[li] !== si) { trboSiteSel[li] = si; const tb = el.closest('tbody'); tb?.querySelectorAll('tr').forEach((tr, k) => { tr.classList.toggle('sel', k === si); const rs = tr.querySelector('.trbo-rowsel'); if (rs) rs.textContent = k === si ? '▶' : ''; }); const d = body.querySelector<HTMLButtonElement>(`[data-cs-delsel="${li}"]`); if (d && !trboFileMode) d.disabled = false; } }));
  body.querySelectorAll<HTMLElement>('[data-cs-delsel]').forEach((el) => el.onclick = () => { if (trboFileMode) { setStatus('idle', 'Read the radio first — adding or deleting sites is written into the radio\'s own site list'); return; } const li = Number(el.dataset.csDelsel); const si = trboSiteSel[li] ?? -1; if (si < 0) return; trboCapSites[li].sites.splice(si, 1); trboSiteSel[li] = -1; trboDirtyLists(); renderTrboCapSites(); });
  // From a .ctb file there is no radio item chain to thread new site records into, so add/delete needs a live read.
  const needRadio = () => { if (!trboFileMode) return false; setStatus('idle', 'Read the radio first — adding or deleting sites is written into the radio\'s own site list'); return true; };
  body.querySelectorAll<HTMLElement>('[data-cs-addsite]').forEach((el) => el.onclick = () => { if (needRadio()) return; const li = Number(el.dataset.csAddsite); const l = trboCapSites[li]; l.sites.push({ itemId: trboNewCapSeq--, name: `Site${l.sites.length + 1}`, siteId: l.sites.length + 1, voiceRef: 0, dataRef: 0, rxGroupRef: 0 }); trboDirtyLists(); renderTrboCapSites(); });
  body.querySelectorAll<HTMLElement>('[data-cs-del]').forEach((el) => el.onclick = () => { const li = Number(el.dataset.csDel); delete trboRmRssi[trboCapSites[li].itemId]; trboCapSites.splice(li, 1); trboDirtyLists(); renderTrboCapSites(); });
  const nb = body.querySelector<HTMLElement>('[data-cs-newlist]');
  if (nb) nb.onclick = () => { const id = trboNewCapSeq--; trboCapSites.push({ itemId: id, name: `Site List${trboCapSites.length + 1}`, rssi: -108, sites: [] }); trboRmRssi[id] = -108; trboDirtyLists(); renderTrboCapSites(); };
}

function renderTrboQcii(): void {
  renderTrboSysForm('qcii', trboQciiSel, false);
}
function renderTrboMdcSys(): void {
  renderTrboSysForm('mdc', trboMdcSysSel, false);
}
function renderTrboPhone(settings: TrboSettingRow[]): void {
  void settings; renderTrboSysForm('phone', 0, false);
}

// ── MOTOTRBO context help dock (1:1 with the OEM CPS help pane) ──────────────────────────────
// Massi parses the user's OWN installed CPS help XML at runtime (main `mototrbo:help`) and shows the
// real Motorola text for whichever field is focused. No Motorola prose is bundled (copyright-safe).
async function loadTrboHelp(): Promise<void> {
  if (trboHelpLoaded) return;
  trboHelpLoaded = true;
  try {
    const r = await window.radio.mototrboHelp();
    trboHelp = r?.help ?? {};
    trboHelpFound = !!r?.found;
  } catch { trboHelp = {}; trboHelpFound = false; }
  if (!trboHelpFound) {
    const body = document.getElementById('trboHelpBody');
    if (body) body.innerHTML = `<div class="hempty">Field help comes from the Motorola CPS. Install the MOTOTRBO CPS (or set MASSI_MOTOTRBO_HELP_XML to its <code>resources/help_en-us.xml</code>) and Massi will show the 1:1 help text here.</div>`;
  }
}
function renderTrboHelpTopic(key: string): string {
  const t = trboHelp[key];
  if (!t) return `<div class="hempty">No Motorola help text for this field${trboHelpFound ? '' : ' (CPS not installed)'}.</div>`;
  let h = `<div class="hh">${esc(t.title || key)}</div>`;
  if (t.description) h += `<div>${esc(t.description)}</div>`;
  if (t.options && t.options.length) {
    h += `<div class="hsub">Options</div>`;
    for (const o of t.options) h += `<div class="hopt"><b>${esc(o.label)}</b>${esc(o.description)}</div>`;
  }
  if (t.notes && t.notes.length) {
    h += `<div class="hsub">Notes</div><ul>${t.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`;
  }
  return h;
}
function showTrboHelp(key: string): void {
  const body = document.getElementById('trboHelpBody');
  if (body) body.innerHTML = renderTrboHelpTopic(key);
}
let trboHelpOn = false;
function setTrboHelpVisible(on: boolean): void {
  trboHelpOn = on;
  document.body.classList.toggle('trbo-help-on', on);
  const ck = document.getElementById('trboHelpCheck'); if (ck) ck.textContent = on ? '✓' : ' ';
  if (on) void loadTrboHelp();
}
// View ▸ Help Pane — the OEM's show/hide toggle for the bottom context-help dock.
function toggleTrboHelp(): void { setTrboHelpVisible(!trboHelpOn); }
let trboHelpDockInit = false;
function initTrboHelpDock(): void {
  if (trboHelpDockInit) return; trboHelpDockInit = true;
  const content = document.querySelector('main.content');
  // Help follows the focused/hovered field (reads data-help, else the data-sf field key).
  const pick = (e: Event) => {
    if (!trboIsMode()) return;
    const el = (e.target as HTMLElement)?.closest?.('[data-help],[data-sf]') as HTMLElement | null;
    if (!el) return;
    const key = el.dataset.help || el.dataset.sf;
    if (key) showTrboHelp(key);
  };
  content?.addEventListener('focusin', pick);
  content?.addEventListener('mouseover', pick);
  // Draggable splitter — the OEM's movable field/help divider. Resizes the dock (and the content's
  // bottom padding, via the shared --trbo-help-h var) so nothing is hidden behind it.
  const split = document.getElementById('trboHelpSplit');
  split?.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    (ev.target as HTMLElement).setPointerCapture?.(ev.pointerId);
    const move = (m: PointerEvent) => {
      const h = Math.max(90, Math.min(window.innerHeight * 0.6, window.innerHeight - m.clientY));
      document.documentElement.style.setProperty('--trbo-help-h', h + 'px');
    };
    const up = (u: PointerEvent) => {
      (ev.target as HTMLElement).releasePointerCapture?.(u.pointerId);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
}

// ── MOTOTRBO Security screen (Privacy) — 1:1 with the OEM CPS Security page ───────────────────
// Privacy Type (RC_PRVCYSVCTP, via the shared settings-edit path) + the Enhanced-Privacy (ARC4) key
// table (0x0FAB ENHPRI). Basic Privacy Key is shown to match the OEM but reads blank (the radio
// redacts it) and is disabled unless Privacy Type = Basic; its write byte is not yet mapped (see
// PARITY_GAPS). Key Values read back from a radio show "Ø" (redacted) exactly like the OEM.
function trboPrivacyTypeCur(): number {
  if ('RC_PRVCYSVCTP' in trboSettingsEdits) return Number(trboSettingsEdits['RC_PRVCYSVCTP']) || 0;
  const f = trboSettings.find((s) => s.name === 'RC_PRVCYSVCTP');
  return f ? Number(f.value) || 0 : 0;
}
// Saved Enhanced Privacy keys (keyId → 10-hex), mirrored from main's local key store (~/.massi/privacy_keys.json).
let trboSavedKeys: Record<string, string> = {};
let trboBasicPrivacyIndex = 0;          // 1..255 when the user picked a Basic Privacy Key this session (0 = unchanged)
let trboBasicPrivacyAvailable = false;  // local key file has the OEM Basic Privacy table
async function refreshTrboSavedKeys(): Promise<void> {
  try { const r = await window.radio.mototrboKeystoreGet(); trboSavedKeys = r.keys ?? {}; } catch { trboSavedKeys = {}; }
}
function renderTrboSecurity(): void {
  const sec = document.getElementById('view-trbo-security'); if (!sec) return;
  const loaded = trboSettings.length > 0 || trboPrivacyKeys.length > 0 || trboPrivacyEdit.length > 0 || trboRasKeys.length > 0;
  if (!loaded) {
    sec.innerHTML = `<div class="trbo-title">Security</div><p class="muted" style="text-align:center;margin-top:14px">Read the radio or open a .ctb to load Privacy settings.</p>`;
    return;
  }
  const pt = trboPrivacyTypeCur();
  const enh = pt === 2, basic = pt === 1;
  const dis = enh ? '' : ' disabled';
  if (trboPrivacySel < 0 && trboPrivacyEdit.length) trboPrivacySel = 0;   // OEM: first row current on entry (Delete live)
  if (trboPrivacySel >= trboPrivacyEdit.length) trboPrivacySel = trboPrivacyEdit.length - 1;
  // Key values: the radio never returns them (like the Motorola CPS). A hidden value shows Massi's saved key
  // for that Key ID when it has one; typing a value and Writing loads it onto the radio (delete→create, the
  // HW-proven way the radio installs a key) and saves it in Massi.
  const rows = trboPrivacyEdit.map((k, i) => {
    const saved = trboSavedKeys[String(k.keyId)] ?? '';
    const shown = k.redacted ? saved : k.key;
    const hint = k.redacted ? (saved ? 'saved in Massi' : 'hidden by radio — type the key') : '';
    return `<tr data-pi="${i}"${i === trboPrivacySel ? ' class="sel"' : ''}>
      <td><input type="text" inputmode="numeric" maxlength="3" data-pk="keyId" data-help="ENHPRI_PKEYID" value="${k.keyId}"${dis} style="width:50px"></td>
      <td><input type="text" maxlength="16" data-pk="name" data-help="ENHPRI_PKEYALIAS" value="${esc(k.name)}"${dis}></td>
      <td><input type="text" data-pk="key" data-help="ENHPRI_PKEY" spellcheck="false" maxlength="10" value="${esc(shown)}" placeholder="${esc(hint)}" title="${esc(hint)}"${dis}></td>
      <td class="trbo-expert"><button class="x" data-pdel="${i}" title="Delete this key"${dis}>✕</button></td></tr>`;
  }).join('');
  const savedCount = Object.keys(trboSavedKeys).length;
  const canLoad = enh && !trboFileMode && trboPrivacyEdit.length > 0 && trboPrivacyEdit.every((k) => !k.redacted || trboSavedKeys[String(k.keyId)]);
  const rasRows = trboRasKeys.map((k) => `<tr>
      <td>${esc(k.name || '')}</td>
      <td>${k.redacted ? '<span class="muted">Ø (hidden by radio)</span>' : esc(k.key || '')}</td></tr>`).join('');
  sec.innerHTML = `<div class="trbo-title">Security</div>
    <div class="trbo-anchors"><a href="#sec-Privacy">Top</a><a href="#sec-Privacy">Privacy</a><a href="#sec-RAS" class="trbo-expert">Restricted Access to System</a></div>
    <div class="trbo-secbar" id="sec-Privacy">Privacy</div>
    <div class="trbo-form">
      <label>Privacy Type</label>
      <select id="secPrivType" data-help="RC_PRVCYSVCTP">${opts([[0, 'None'], [1, 'Basic'], [2, 'Enhanced']], pt)}</select>
      <label>Basic Privacy Key</label>
      <input type="number" min="1" max="255" id="secBasicKey" data-help="PRISVC_PKEYIND"${basic && trboBasicPrivacyAvailable ? '' : ' disabled'} value="${trboBasicPrivacyIndex || ''}" placeholder="${basic ? 'hidden by radio — pick 1-255' : ''}" title="The radio hides the Basic Privacy Key on read (Motorola shows it blank too). Pick 1-255 and Write to set it.">
    </div>
    <div style="text-align:center;margin:14px 0 10px">
      <button id="secAddKey" data-help="BTN_ADDPRIVACY"${dis || (trboPrivacyEdit.length >= 16 ? ' disabled title="16 keys is the maximum"' : '')}>Add</button>
      <button id="secDelKey" data-help="BTN_DELPRIVACY"${dis || (trboPrivacySel < 0 ? ' disabled' : '')}>Delete</button>
      <button class="trbo-expert" id="secLoadKeys"${canLoad ? '' : ' disabled'} title="${canLoad ? 'Marks every key to be written to this radio with your saved values. Then click ⬆ Write.' : 'Needs a live radio read, Privacy Type = Enhanced, and a saved value for every key.'}">Load saved keys onto radio</button>
    </div>
    <table class="grid" id="secKeyTable" style="max-width:620px;margin:0 auto">
      <thead><tr><th data-help="ENHPRI_PKEYID">Key ID</th><th data-help="ENHPRI_PKEYALIAS">Key Alias</th><th data-help="ENHPRI_PKEY">Key Value</th><th class="trbo-expert" style="width:34px"></th></tr></thead>
      <tbody id="secKeyRows">${rows || `<tr><td colspan="4" class="placeholder">${enh ? 'No Enhanced Privacy keys — click Add.' : 'Set Privacy Type to Enhanced to add ARC4 keys.'}</td></tr>`}</tbody>
    </table>
    <p class="muted trbo-expert" style="max-width:620px;margin:12px auto 0;font-size:12px">Enhanced Privacy uses 40-bit ARC4 keys (10 hex digits), up to 16. Like the Motorola CPS, the radio never sends key values back, so you enter them here. Massi remembers them on this computer (${savedCount} saved), and opening a .ctb saves the keys it contains. To put keys on a radio, type them or click <b>Load saved keys onto radio</b>, then <b>⬆ Write</b>. Clone loads your saved keys onto each radio it programs. Basic Privacy Key: the radio hides it on read; pick an index 1–255 and Write to set it (needs a live radio read).</p>
    <div class="trbo-expert">
    <div class="trbo-secbar" id="sec-RAS" style="margin-top:28px">Restricted Access to System</div>
    <div style="text-align:center;margin:14px 0 10px">
      <button id="secRasAdd" disabled>Add</button>
      <button id="secRasDel" disabled>Delete</button>
    </div>
    <table class="grid" id="secRasTable" style="max-width:620px;margin:0 auto">
      <thead><tr><th data-help="RASDATA_RASALIAS">Key Alias</th><th data-help="RASDATA_RASKEY">Key Value</th></tr></thead>
      <tbody>${rasRows || `<tr><td colspan="2" class="placeholder">No Restricted Access keys.</td></tr>`}</tbody>
    </table>
    <p class="muted" style="max-width:620px;margin:12px auto 0;font-size:12px">Restricted Access to System (RAS) is an <b>Available&nbsp;for&nbsp;Purchase</b> feature — it is not enabled on this radio (<code>CFS_RAS = Disabled</code>), so the key list is empty. Massi shows this section to mirror the OEM Security page and displays any RAS keys read from the codeplug (key values are redacted by the radio, shown as <b>Ø</b>); editing is read-only because there is no licensed RAS codeplug to validate a write against.</p>
    </div>`;

  trboRowSelect(document.getElementById('secKeyTable') as HTMLTableElement | null);
  const bk = document.getElementById('secBasicKey') as HTMLInputElement | null;
  bk?.addEventListener('change', () => {
    const v = parseInt(bk.value, 10);
    if (!(v >= 1 && v <= 255)) { setStatus('bad', 'Basic Privacy Key is 1–255.'); bk.value = trboBasicPrivacyIndex ? String(trboBasicPrivacyIndex) : ''; return; }
    trboBasicPrivacyIndex = v; trboDirty = true; ($('write') as HTMLButtonElement).disabled = false;
    setStatus('idle', `Basic Privacy Key ${v} — ⬆ Write to send to the radio`);
  });
  const typeSel = document.getElementById('secPrivType') as HTMLSelectElement | null;
  typeSel?.addEventListener('change', () => {
    trboSettingsEdits['RC_PRVCYSVCTP'] = parseInt(typeSel.value, 10) || 0;
    trboDirty = true; ($('write') as HTMLButtonElement).disabled = false;
    setStatus('idle', 'Privacy Type edited — ⬆ Write to send to the radio');
    renderTrboSecurity();
  });
  const markKeyDirty = () => { trboPrivacyDirty = true; ($('write') as HTMLButtonElement).disabled = false; setStatus('idle', 'Privacy key edited — ⬆ Write to send to the radio'); };
  sec.querySelectorAll<HTMLElement>('#secKeyRows [data-pk]').forEach((el) => {
    el.addEventListener('change', () => {
      const tr = el.closest('tr'); const i = tr ? parseInt(tr.dataset.pi || '-1', 10) : -1;
      if (i < 0 || !trboPrivacyEdit[i]) return;
      const fld = el.dataset.pk!; const v = (el as HTMLInputElement).value;
      if (fld === 'keyId') trboPrivacyEdit[i].keyId = Math.max(1, Math.min(255, parseInt(v, 10) || 1));
      else if (fld === 'name') trboPrivacyEdit[i].name = v;
      else if (fld === 'key') {
        const hex = v.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
        if (hex && hex.length !== 10) { setStatus('bad', 'A key value is exactly 10 hex digits (0-9, A-F).'); (el as HTMLInputElement).value = trboPrivacyEdit[i].redacted ? (trboSavedKeys[String(trboPrivacyEdit[i].keyId)] ?? '') : trboPrivacyEdit[i].key; return; }
        trboPrivacyEdit[i].key = hex; trboPrivacyEdit[i].redacted = !hex;
      }
      markKeyDirty();
    });
  });
  sec.querySelectorAll<HTMLElement>('#secKeyRows tr[data-pi]').forEach((tr) => {
    tr.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('input,button')) return; trboPrivacySel = parseInt((tr as HTMLElement).dataset.pi || '-1', 10); renderTrboSecurity(); });
  });
  sec.querySelectorAll<HTMLElement>('[data-pdel]').forEach((b) => {
    b.addEventListener('click', () => { const i = parseInt(b.dataset.pdel!, 10); if (i < 0) return; trboPrivacyEdit.splice(i, 1); trboPrivacySel = -1; markKeyDirty(); renderTrboSecurity(); });
  });
  document.getElementById('secAddKey')?.addEventListener('click', () => {
    if (trboPrivacyEdit.length >= 16) { setStatus('idle', 'Enhanced Privacy supports at most 16 keys.'); return; }
    const usedIds = new Set(trboPrivacyEdit.map((k) => k.keyId));
    let nid = 1; while (usedIds.has(nid) && nid < 255) nid++;
    trboPrivacyEdit.push({ itemId: -1, keyId: nid, key: trboSavedKeys[String(nid)] ?? '', name: 'Privacy Key' + (trboPrivacyEdit.length + 1), redacted: false });
    trboPrivacySel = trboPrivacyEdit.length - 1; markKeyDirty(); renderTrboSecurity();
  });
  document.getElementById('secDelKey')?.addEventListener('click', () => {
    if (trboPrivacySel < 0 || !trboPrivacyEdit[trboPrivacySel]) return;
    trboPrivacyEdit.splice(trboPrivacySel, 1); trboPrivacySel = -1; markKeyDirty(); renderTrboSecurity();
  });
  document.getElementById('secLoadKeys')?.addEventListener('click', () => {
    for (const k of trboPrivacyEdit) { const sv = trboSavedKeys[String(k.keyId)]; if (k.redacted && sv) { k.key = sv; k.redacted = false; } }
    markKeyDirty(); renderTrboSecurity();
    setStatus('idle', `${trboPrivacyEdit.length} privacy key(s) ready — click ⬆ Write to load them onto the radio`);
  });
}

// ── MOTOTRBO channel editor — OEM-style inline page (Top | RX | TX), not a modal ──
// The Motorola CPS shows each channel (personality) as a full page with a blue title bar, Top/RX/TX
// anchors and side-by-side RX and TX columns — never a pop-up. This renders those exact fields inline
// in the Channel List view. Every control carries the byte-validated data-tf the old modal used; edits
// auto-apply to the channel object on change (OEM pages apply live — there is no OK/Cancel).
let trboDraftIdx = -1;
// Returns the inner-page HTML (secbars + forms) for channel c, in OEM order: Top, then RX and TX side
// by side with an Offset/Copy helper, then Digital (DMR) / Capacity Plus / Analog (FM).
function trboChannelSectionsHtml(c: Record<string, any>): string {
  const chk = (f: string, v: boolean) => `<span><input type="checkbox" data-tf="${f}"${v ? ' checked' : ''}></span>`;
  // Analog (FM) channels use the OEM's parallel RX | Offset/Copy | TX layout (verified against the Motorola CPS
  // GMRS1 screen, IMG_0416): each of RX and TX carries Frequency, Squelch Type, DPL Code (Octal), DPL Invert,
  // TPL Frequency (Hz), TPL Code, Signaling System. Top = Bandwidth/Scan List/Auto Scan/Allow Talkaround/RX Only;
  // VOX + Power Level below. Expert-only fields go in a collapsible "Advanced" section so nothing is lost.
  if (c.channelType === 0) return trboAnalogChannelHtml(c, chk);
  // Digital / Capacity Plus family — OEM Basic View layout from the Motorola CPS digital channel screen (IMG_0429):
  //   Top = Scan/Roam List, Auto Scan, Color Code (spinner 0-15), Repeater/Time Slot (1/2), Allow Talkaround, RX Only
  //   RX  = Frequency, Group List   |  Offset (MHz) + Copy  |  TX = Frequency, Contact Name, Emergency System, VOX,
  //   Power Level, Private Call Confirmed.  Every other digital field → "Advanced (Expert View)" (.trbo-expert), so
  //   Basic View matches the OEM and nothing is lost. (Audit 2026-12-19; was one long unsectioned form.)
  const cap = TRBO_CAPPLUS_TYPES.has(c.channelType);
  return `
    <span id="trboch-top"></span>
    <div class="form4">
      <div class="trbo-expert" style="display:contents">${fieldRow('Channel Type', `<select data-tf="channelType">${opts(TRBO_TYPE_OPTS, c.channelType)}</select>`)}
      ${fieldRow('Channel Name', `<input type="text" maxlength="16" data-tf="name" value="${esc(c.name)}">`)}</div>
      ${fieldRow('Scan/Roam List', `<select data-tf="scanRoamRef">${opts(trboScanRoamRefOpts(c), trboScanRoamCur(c))}</select>`)}
      ${fieldRow('Auto Scan', chk('autoScan', c.autoScan))}
      ${fieldRow('Color Code', `<input type="number" min="0" max="15" step="1" data-tf="colorCode" value="${c.colorCode ?? 0}" style="width:70px">`)}
      ${fieldRow('Repeater/Time Slot', `<select data-tf="timeslot" style="width:70px">${opts([[0, '1'], [1, '2']], c.timeslot)}</select>`)}
      ${fieldRow('Allow Talkaround', chk('talkaround', c.talkaround))}
      ${fieldRow('RX Only', chk('rxOnly', c.rxOnly))}
    </div>

    <div class="trbo-cols">
      <div>
        <div class="trbo-colbar" id="trboch-rx">RX</div>
        <div class="trbo-colbox"><div class="form2">
          <label>Frequency (MHz)</label><input type="text" inputmode="decimal" class="trbo-mhz" data-tf="rxMHz" value="${c.rxMHz ? Number(c.rxMHz).toFixed(6) : ''}">
        </div></div>
        <div class="form2" style="margin-top:10px">
          <label>Group List</label><select data-tf="groupListRef">${opts(trboGroupListRefOpts(c), (c.groupListRef ?? 0) >>> 0)}</select>
        </div>
      </div>
      <div class="trbo-mid">
        <small>Offset (MHz)</small>
        <input type="text" inputmode="decimal" class="trbo-mhz" id="trboChOffset" value="${(((c.txMHz || 0) - (c.rxMHz || 0)) || 0).toFixed(6)}">
        <button type="button" id="trboChCopyOff" class="pencil" title="Set TX = RX + offset">Copy</button>
      </div>
      <div>
        <div class="trbo-colbar" id="trboch-tx">TX</div>
        <div class="trbo-colbox"><div class="form2">
          <label>Frequency (MHz)</label><input type="text" inputmode="decimal" class="trbo-mhz" data-tf="txMHz" value="${c.txMHz ? Number(c.txMHz).toFixed(6) : ''}">
        </div></div>
        <div class="form2" style="margin-top:10px">
          <label>Contact Name</label><select data-tf="contactRef">${opts(trboContactRefOpts(c), (c.contactRef ?? 0) >>> 0)}</select>
          <label>Emergency System</label><select data-tf="emSysRef">${opts(trboEmSysRefOpts(c), (c.emSysRef ?? 0) >>> 0)}</select>
          <label>VOX</label>${chk('vox', c.vox)}
          <label>Power Level</label><select data-tf="power">${opts(TRBO_PWR_OPTS, c.power)}</select>
          <label>Private Call Confirmed</label>${chk('prvtClStPop', c.prvtClStPop)}
        </div>
      </div>
    </div>

    <div class="trbo-expert">
    <div class="trbo-secbar">Advanced (Expert View)</div>
    <div class="form4">
      ${fieldRow('Admit Criteria', `<select data-tf="admit">${opts(TRBO_ADMIT_OPTS, c.admit)}</select>`)}
      ${fieldRow('In Call Criteria', `<select data-tf="inCallCrit">${opts(TRBO_INCALL_OPTS, c.inCallCrit)}</select>`)}
      ${fieldRow('TOT (sec)', `<select data-tf="tot">${opts(TRBO_TOT_OPTS, c.tot)}</select>`)}
      ${fieldRow('TOT Rekey Delay (sec)', `<input type="number" min="0" max="255" data-tf="totRekeyDelay" value="${c.totRekeyDelay}">`)}
      ${fieldRow('Privacy', chk('voicePrivacy', c.voicePrivacy))}
      ${fieldRow('Privacy Alias (Enh)', `<select data-tf="privacyAliasRef">${opts(trboPrivacyRefOpts(c), (c.privacyAliasRef ?? 0) >>> 0)}</select>`)}
      ${fieldRow('Allow Interruption', chk('allowInterrupt', c.allowInterrupt))}
      ${fieldRow('Data Call Confirmed', chk('devMedData', c.devMedData))}
      ${fieldRow('Messaging Delay (ms)', `<select data-tf="intrptMsgDly">${opts(TRBO_MSGDLY_OPTS, c.intrptMsgDly)}</select>`)}
      ${fieldRow('Compressed UDP Data Header', `<select data-tf="compUdpHeader">${opts(TRBO_COMPUDP_OPTS, c.compUdpHeader)}</select>`)}
      ${fieldRow('Phone System', `<select data-tf="phoneSysRef">${opts(trboPhoneSysRefOpts(c), (c.phoneSysRef ?? 0) >>> 0)}</select>`)}
      ${fieldRow('GNSS Revert', `<select data-tf="gpsRevertRef">${opts(trboGpsRevertRefOpts(c), (c.gpsRevertRef ?? 0) >>> 0)}</select>`)}
      ${fieldRow('IP Site Connect', chk('ipSiteConnect', c.ipSiteConnect))}
      ${fieldRow('Option Board Trunking', chk('optionBoardTrunking', c.optionBoardTrunking))}
      ${fieldRow('Enhanced Channel Access', chk('enhChannelAccess', c.enhChannelAccess))}
      ${fieldRow('Emergency Call Indication', chk('emCallInd', c.emCallInd))}
      ${fieldRow('Emergency Alarm Indication', chk('emAlarmInd', c.emAlarmInd))}
      ${fieldRow('Emergency Alarm Ack', chk('emAlarmAck', c.emAlarmAck))}
      <!-- OEM Applicable=NA on the XPR 6550 (never shown): IP Site Connect Slot, Phone Gateway, Shared Channel Frequency, Squelch Level -->
      ${fieldRow('Lone Worker', chk('loneWorker', c.loneWorker))}
      ${fieldRow('Option Board', chk('optionBoard', c.optionBoard))}
      ${fieldRow('TX Interruptible Frequencies', chk('opOnTich', c.opOnTich))}
      ${fieldRow('Enhanced GPS', chk('enhancedGps', c.enhancedGps))}
      ${fieldRow('RX Ref Frequency (MHz)', `<select data-tf="rxRefFreq">${opts(TRBO_REFFREQ_OPTS, c.rxRefFreq)}</select>`)}
      ${fieldRow('TX Ref Frequency (MHz)', `<select data-tf="txRefFreq">${opts(TRBO_REFFREQ_OPTS, c.txRefFreq)}</select>`)}
    </div>
    ${cap ? `
    <div class="trbo-secbar">Capacity Plus</div>
    <div class="form4">
      ${fieldRow('Beacon Interval (ms)', `<select data-tf="capPlusBeacon">${opts(TRBO_CAPPLUS_BEACON_OPTS, c.capPlusBeacon ?? 0)}</select>`)}
      ${fieldRow('Slot 1 Channel ID', `<input type="number" min="0" max="253" data-tf="capPlusSlot1" value="${c.capPlusSlot1 ?? 0}">`)}
      ${fieldRow('Slot 2 Channel ID', `<input type="number" value="${c.capPlusSlot2 ?? 0}" disabled title="Read-only in the Motorola CPS — automatically Slot 1 + 1">`)}
      ${fieldRow('Preference Level', `<select data-tf="capPlusPrefLev">${opts(TRBO_CAPPLUS_PREFLEV_OPTS, c.capPlusPrefLev ?? 0)}</select>`)}
      ${fieldRow('Rest Channel Acquisition TOT (min)', `<input type="number" min="0" max="20" data-tf="restChanAcqTot" value="${c.restChanAcqTot ?? 5}">`)}
    </div>` : ''}</div>`;
}
// Analog (FM) channel page — OEM parallel RX | Offset/Copy | TX columns (IMG_0416). Each column holds
// Frequency, Squelch Type, DPL Code (Octal), DPL Invert, TPL Frequency (Hz), TPL Code, Signaling System.
function trboAnalogChannelHtml(c: Record<string, any>, chk: (f: string, v: boolean) => string): string {
  // OEM greys the tone controls by Squelch Type: CSQ → DPL + TPL off; TPL → DPL off; DPL → TPL off (IMG_0416).
  const sqDis = (side: 'rx' | 'tx', kind: 'dpl' | 'tpl') => { const t = c[side + 'SquelchTy'] ?? 0; return (kind === 'dpl' ? t !== 2 : t !== 1) ? ' disabled' : ''; };
  const col = (side: 'rx' | 'tx') => `
      <label>Frequency (MHz)</label><input type="text" inputmode="decimal" class="trbo-mhz" data-tf="${side}MHz" value="${c[side + 'MHz'] ? Number(c[side + 'MHz']).toFixed(6) : ''}">
      <label>Squelch Type</label><select data-tf="${side}SquelchTy">${opts(TRBO_SQ_OPTS, c[side + 'SquelchTy'])}</select>
      <label>DPL Code (Octal)</label><input type="text" class="trbo-dpl" maxlength="3" inputmode="numeric" data-tf="${side}Dpl" data-sq="${side}-dpl"${sqDis(side, 'dpl')} value="${String(c[side + 'Dpl'] || 23).padStart(3, '0')}" style="width:50px">
      <label>DPL Invert</label><span><input type="checkbox" data-tf="${side}DplInvert" data-sq="${side}-dpl"${c[side + 'DplInvert'] ? ' checked' : ''}${sqDis(side, 'dpl')}></span>
      <label>TPL Frequency (Hz)</label><input type="number" class="trbo-tplspin" step="0.1" min="67" max="254.1" data-tf="${side}ToneHz" data-sq="${side}-tpl"${sqDis(side, 'tpl')} value="${(c[side + 'ToneHz'] || 67).toFixed(1)}" style="width:90px">
      <label>TPL Code</label><select data-tf-code="${side}ToneHz" data-sq="${side}-tpl"${sqDis(side, 'tpl')}>${trboTplCodeOpts(c[side + 'ToneHz'] || 0)}</select>
      <label>Signaling System</label><select data-tf="${side}SigSysRef">${opts(trboSigSysRefOpts(c[side + 'SigSysRef'] ?? 0), (c[side + 'SigSysRef'] ?? 0) >>> 0)}</select>`;
  return `
    <span id="trboch-top"></span>
    <div class="form4">
      <div class="trbo-expert" style="display:contents">${fieldRow('Channel Type', `<select data-tf="channelType">${opts(TRBO_TYPE_OPTS, c.channelType)}</select>`)}
      ${fieldRow('Channel Name', `<input type="text" maxlength="16" data-tf="name" value="${esc(c.name)}">`)}</div>
      ${fieldRow('Channel Bandwidth (kHz)', `<select data-tf="bandwidth">${opts(TRBO_BW_OPTS, c.bandwidth)}</select>`)}
      ${fieldRow('Scan List', `<select data-tf="scanListRef">${opts(trboScanListRefOpts(c), (c.scanListRef ?? 0) >>> 0)}</select>`)}
      ${fieldRow('Auto Scan', chk('autoScan', c.autoScan))}
      ${fieldRow('Allow Talkaround', chk('talkaround', c.talkaround))}
      ${fieldRow('RX Only', chk('rxOnly', c.rxOnly))}
    </div>

    <div class="trbo-cols">
      <div>
        <div class="trbo-colbar" id="trboch-rx">RX</div>
        <div class="trbo-colbox"><div class="form2">${col('rx')}</div></div>
      </div>
      <div class="trbo-mid">
        <small>Offset (MHz)</small>
        <input type="text" inputmode="decimal" class="trbo-mhz" id="trboChOffset" value="${(((c.txMHz || 0) - (c.rxMHz || 0)) || 0).toFixed(6)}">
        <button type="button" id="trboChCopyOff" class="pencil" title="Set TX = RX + offset">Copy</button>
      </div>
      <div>
        <div class="trbo-colbar" id="trboch-tx">TX</div>
        <div class="trbo-colbox"><div class="form2">${col('tx')}</div></div>
        <div class="form2" style="margin-top:10px">
          <label>VOX</label>${chk('vox', c.vox)}
          <label>Power Level</label><select data-tf="power">${opts(TRBO_PWR_OPTS, c.power)}</select>
        </div>
      </div>
    </div>

    <div class="trbo-expert">
    <div class="trbo-secbar">Advanced (Expert View)</div>
    <div class="form4">
      ${fieldRow('Admit Criteria', `<select data-tf="admit">${opts(TRBO_ADMIT_OPTS, c.admit)}</select>`)}
      ${fieldRow('TOT (sec)', `<select data-tf="tot">${opts(TRBO_TOT_OPTS, c.tot)}</select>`)}
      ${fieldRow('TOT Rekey Delay (sec)', `<input type="number" min="0" max="255" data-tf="totRekeyDelay" value="${c.totRekeyDelay}">`)}
      ${fieldRow('Lone Worker', chk('loneWorker', c.loneWorker))}
      ${fieldRow('Option Board', chk('optionBoard', c.optionBoard))}
      ${fieldRow('DPL Turn-Off Code', chk('tocEn', c.tocEn))}
      ${fieldRow('TPL Reverse Burst', `<select data-tf="revBurst">${opts(TRBO_REVBURST_OPTS, c.revBurst)}</select>`)}
      ${fieldRow('PL for Data', chk('plReqData', c.plReqData))}
      ${fieldRow('TX Interruptible Frequencies', chk('opOnTich', c.opOnTich))}
      ${fieldRow('Enhanced GPS', chk('enhancedGps', c.enhancedGps))}
      ${fieldRow('RX Ref Frequency (MHz)', `<select data-tf="rxRefFreq">${opts(TRBO_REFFREQ_OPTS, c.rxRefFreq)}</select>`)}
      ${fieldRow('TX Ref Frequency (MHz)', `<select data-tf="txRefFreq">${opts(TRBO_REFFREQ_OPTS, c.txRefFreq)}</select>`)}
      ${fieldRow('Signaling Squelch', `<select data-tf="rxSigSql">${opts(TRBO_SIGSQL_OPTS, c.rxSigSql)}</select>`)}
      ${fieldRow('Unmute Rule', `<select data-tf="unmuteRule">${opts(TRBO_UNMUTE_OPTS, c.unmuteRule)}</select>`)}
      ${fieldRow('Voice Emphasis', `<select data-tf="emphasis">${opts(TRBO_EMPHASIS_OPTS, c.emphasis)}</select>`)}
      ${fieldRow('RF AGC', `<select data-tf="rfAgc">${opts(TRBO_AGC_OPTS, c.rfAgc)}</select>`)}
      ${fieldRow('Audio Enhancement', `<select data-tf="audioEnh">${opts(TRBO_HCS_OPTS, c.audioEnh)}</select>`)}
      ${fieldRow('IF Filter Type', `<select data-tf="iffilter">${opts(TRBO_IFFILTER_OPTS, c.iffilter)}</select>`)}
    </div></div>`;
}
// ct = CP_PERSTYPE code. Analog (0) shows the Analog section; everything else (Digital + Capacity Plus)
// is digital-family and shows the Digital (DMR) section; the Capacity Plus subsection shows only for
// Cap+ personalities (2-4, 6-8). Scoped to a container so it works for the inline page.
// Apply one edited control to the channel object (same byte-validated coercion the old modal used).
function trboApplyField(c: Record<string, any>, el: HTMLElement): void {
  const f = (el as HTMLElement).dataset.tf!;
  if (el instanceof HTMLInputElement && el.type === 'checkbox') { c[f] = el.checked; trboSyncResets(el, c, trboChValueSetters(c, f)); return; }
  const v = (el as HTMLInputElement | HTMLSelectElement).value;
  if (f === 'name') c[f] = v;
  else if (f === 'rxMHz' || f === 'txMHz' || f === 'rxToneHz' || f === 'txToneHz') c[f] = parseFloat(v) || 0;
  else if (f === 'scanRoamRef') {
    // OEM "Scan/Roam List" = scan OR roam; route the full [type][id] ref to the right field, clear the other.
    const ref = (parseInt(v, 10) || 0) >>> 0; const type = (ref >>> 16) & 0xffff;
    if (type === 0x0faa) { c.roamListRef = ref; c.scanListRef = 0; }
    else { c.scanListRef = ref; c.roamListRef = 0; }
  }
  else if (f === 'colorCode') c[f] = Math.max(0, Math.min(15, parseInt(v, 10) || 0));   // OEM spinner 0-15
  else c[f] = parseInt(v, 10) || 0;
  trboSyncResets(el, c, trboChValueSetters(c, f));
}
// OEM PassiveValueSetters (PCR.RadioFeatures.Constraints ConventionalPersonality, Matrix): when a controlling field changes,
// the Motorola CPS resets the dependent field to its default (FieldAttribute Default) once it is no longer editable. They
// fire ONLY on a change of their own controlling field (never on load or on an unrelated edit) — so do Massi's.
function trboChValueSetters(c: Record<string, any>, changed: string): string[] {
  const out: string[] = []; const put = (k: string, v: any) => { if (c[k] !== v) { c[k] = v; out.push(k); } };
  const dig = trboIsDigitalCh(c.channelType), rxSq = Number(c.rxSquelchTy) || 0, txSq = Number(c.txSquelchTy) || 0;
  if (changed === 'emAlarmInd' && !c.emAlarmInd) put('emAlarmAck', false);                                  // EmergencyAlarmAck_ValueSetter
  if (['channelType', 'rxSigSysRef', 'rxSquelchTy'].includes(changed) && trboChRuleState(c).plReqData) put('plReqData', false);   // PLforData_ValueSetter
  if (['txSquelchTy', 'rxOnly'].includes(changed) && (txSq !== 1 || c.rxOnly)) put('revBurst', 2);           // TPLReverseBurst_ValueSetter → STANDARD
  if (['txSquelchTy', 'rxOnly'].includes(changed) && (txSq !== 2 || c.rxOnly)) put('tocEn', true);           // DPLTurn_OffCode_ValueSetter → true
  if (changed === 'enhancedGps' && dig && c.enhancedGps) put('devMedData', false);                           // DataCallConfirmed_ValueSetter
  if (changed === 'rxSquelchTy') {                                                                             // TPL/DPL Rx ValueSetters → 67.0 / 023
    if (rxSq !== 1) put('rxToneHz', 67);
    if (rxSq !== 2) { put('rxDpl', 23); put('rxDplInvert', false); }
  }
  if (changed === 'txSquelchTy') {
    if (txSq !== 1) put('txToneHz', 67);
    if (txSq !== 2) { put('txDpl', 23); put('txDplInvert', false); }
  }
  return out;
}
// Show values a value setter changed in the controls of the same channel (editor page or zone-grid row).
function trboSyncResets(el: HTMLElement, c: Record<string, any>, keys: string[]): void {
  if (!keys.length) return;
  const rec = el.dataset.zrec; const root: ParentNode = el.closest('#trboChPage') ?? el.closest('table') ?? document;
  for (const k of keys) root.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-tf="${k}"]${rec ? `[data-zrec="${rec}"]` : ''}`).forEach((x) => {
    if (x instanceof HTMLInputElement && x.type === 'checkbox') x.checked = !!c[k];
    else if (k === 'rxToneHz' || k === 'txToneHz') x.value = Number(c[k]).toFixed(1);
    else x.value = String(typeof c[k] === 'boolean' ? (c[k] ? 1 : 0) : c[k]);
  });
}
function trboMarkChEdited(c: Record<string, any>): void {
  trboDirty = true;
  ($('write') as HTMLButtonElement).disabled = false;
  setStatus('idle', `Edited channel ${c.number} — ⬆ Write to send edits to the radio (backed up + verified)`);
}
// Render the inline OEM-style channel page into #trboChPage and hide the grid. openTrboModal keeps its
// name so every existing caller (row double-click, ✎, + Add, Prev/Next) opens the page.
function openTrboModal(i: number): void {
  if (i < 0 || i >= trboChannels.length) return;
  trboDraftIdx = i;
  const c = trboChannels[i];
  const page = document.getElementById('trboChPage'); if (!page) return;
  const grid = document.getElementById('chGrid')?.closest('.gridwrap') as HTMLElement | null;
  const bar = document.querySelector('#view-channels .toolbar') as HTMLElement | null;
  if (grid) grid.hidden = true;
  if (bar) bar.style.display = 'none';   // .toolbar sets display:flex, which beats the [hidden] UA rule
  page.hidden = false;
  // OEM IMG_0416/0429: the page is just the channel-name title bar + Top/RX/TX anchors (no list chrome).
  document.getElementById('view-channels')?.classList.add('trbo-chopen');
  page.innerHTML = `
    <div class="trbo-title">${esc(c.name) || '(unnamed)'}</div>
    <div class="trbo-anchors">
      <a data-a="trboch-top">Top</a><a data-a="trboch-rx">RX</a><a data-a="trboch-tx">TX</a>
    </div>
    <div id="trboChForm">${trboChannelSectionsHtml(c)}</div>`;
  // Anchors scroll to the section bars.
  page.querySelectorAll<HTMLElement>('.trbo-anchors a').forEach((a) => {
    a.addEventListener('click', () => document.getElementById(a.dataset.a!)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  });
  // Live-apply every field edit.
  page.querySelectorAll<HTMLElement>('[data-tf]').forEach((el) => {
    const evt = (el instanceof HTMLInputElement && (el.type === 'text' || el.type === 'number')) ? 'input' : 'change';
    el.addEventListener(evt, () => {
      trboApplyField(c, el);
      trboApplyChRules(page, c);
      if (el.dataset.tf === 'channelType') { openTrboModal(trboDraftIdx); return; } // re-render to toggle sections
      if (el.dataset.tf === 'name') { const t = page.querySelector('.trbo-title'); if (t) t.textContent = c.name || '(unnamed)'; }
      if (el.dataset.tf === 'colorCode' && (el as HTMLInputElement).value !== String(c.colorCode)) el.addEventListener('change', () => { (el as HTMLInputElement).value = String(c.colorCode); }, { once: true });
      if (el.dataset.tf === 'rxSquelchTy' || el.dataset.tf === 'txSquelchTy') {   // OEM greying by squelch type
        const side = el.dataset.tf.slice(0, 2); const t = c[side + 'SquelchTy'] ?? 0;
        page.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-sq="${side}-dpl"]`).forEach((x) => { x.disabled = t !== 2; });
        page.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-sq="${side}-tpl"]`).forEach((x) => { x.disabled = t !== 1; });
      }
      // TPL Frequency changed → keep the linked "TPL Code" dropdown in step (same stored tone field).
      if (el.dataset.tf === 'rxToneHz' || el.dataset.tf === 'txToneHz') {
        const code = page.querySelector<HTMLSelectElement>(`[data-tf-code="${el.dataset.tf}"]`);
        if (code) code.innerHTML = trboTplCodeOpts(c[el.dataset.tf] || 0);
      }
      trboMarkChEdited(c);
    });
  });
  // "TPL Code" dropdowns edit the same stored tone field as "TPL Frequency" — mirror the OEM's linked pair.
  page.querySelectorAll<HTMLSelectElement>('[data-tf-code]').forEach((el) => {
    el.addEventListener('change', () => {
      const f = el.dataset.tfCode!;               // rxToneHz / txToneHz
      c[f] = parseFloat(el.value) || 0;
      const freq = page.querySelector<HTMLInputElement>(`[data-tf="${f}"]`);
      if (freq) { freq.value = (c[f] || 67).toFixed(1); freq.dataset.prev = freq.value; }
      trboMarkChEdited(c);
    });
  });
  trboApplyChRules(page, c);
  // Frequency / Offset (MHz) = OEM plain text boxes; normalise to 6 decimals when the field is left.
  page.querySelectorAll<HTMLInputElement>('input.trbo-mhz').forEach((el) => el.addEventListener('change', () => {
    const v = parseFloat(el.value); if (Number.isFinite(v)) el.value = v.toFixed(6);
  }));
  // DPL Code (Octal) = OEM text box (IMG_0416). Only the OEM's 83 codes are accepted; anything else reverts on leave.
  page.querySelectorAll<HTMLInputElement>('.trbo-dpl').forEach((el) => {
    el.dataset.good = el.value;
    el.addEventListener('change', () => {
      const n = parseInt(el.value, 10);
      const okCode = /^[0-7]{1,3}$/.test(el.value) && TRBO_DPL_CODES.includes(n);
      el.value = okCode ? String(n).padStart(3, '0') : (el.dataset.good || '023'); el.dataset.good = el.value;
      if (!okCode) setStatus('idle', 'DPL Code must be one of the standard octal DPL codes (e.g. 023)');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, true);
  });
  // TPL Frequency = OEM spinner over the 42 OEM tones: the up/down arrows step to the next/previous tone, and a
  // typed value snaps to the nearest OEM tone (the radio only takes list tones).
  const TONES = Object.keys(TRBO_PL_CODE).map(Number).sort((a, b) => a - b);
  page.querySelectorAll<HTMLInputElement>('.trbo-tplspin').forEach((el) => {
    el.dataset.prev = el.value;
    el.addEventListener('input', () => {
      const prev = parseFloat(el.dataset.prev || '0'), v = parseFloat(el.value);
      if (!Number.isFinite(v)) return;
      const d = Math.round((v - prev) * 10);
      if (d === 1 || d === -1) {   // spinner arrow click / arrow key
        const i = TONES.findIndex((t) => t >= prev - 0.01);
        const cur = i < 0 ? TONES.length - 1 : i;
        const nx = TONES[Math.max(0, Math.min(TONES.length - 1, (TONES[cur] === prev ? cur : (d > 0 ? cur - 1 : cur)) + d))];
        el.value = nx.toFixed(1); el.dataset.prev = el.value;
        el.dispatchEvent(new Event('input', { bubbles: true }));   // the channel page applies number fields on 'input'
      }
    });
    el.addEventListener('change', () => {
      const v = parseFloat(el.value) || 67;
      const near = TONES.reduce((b, t) => Math.abs(t - v) < Math.abs(b - v) ? t : b, TONES[0]);
      if (near.toFixed(1) !== el.value) { el.value = near.toFixed(1); el.dataset.prev = el.value; el.dispatchEvent(new Event('input', { bubbles: true })); return; }
      el.dataset.prev = el.value;
    }, true);
  });
  // Offset / Copy RX→TX helper.
  page.querySelector('#trboChCopyOff')?.addEventListener('click', () => {
    const off = parseFloat(($('trboChOffset') as HTMLInputElement).value) || 0;
    c.txMHz = Math.round((Number(c.rxMHz || 0) + off) * 100000) / 100000;
    const tx = page.querySelector<HTMLInputElement>('[data-tf="txMHz"]'); if (tx) tx.value = Number(c.txMHz).toFixed(6);
    trboMarkChEdited(c); trboApplyChRules(page, c);
  });
  page.querySelector('#trboChBack')?.addEventListener('click', closeTrboModal);
  page.querySelector('#trboChPrev')?.addEventListener('click', () => { if (trboDraftIdx > 0) openTrboModal(trboDraftIdx - 1); });
  page.querySelector('#trboChNext')?.addEventListener('click', () => { if (trboDraftIdx + 1 < trboChannels.length) openTrboModal(trboDraftIdx + 1); });
  page.scrollTop = 0;
}
// Leave the channel page and return to the grid (edits already applied live).
function closeTrboModal(): void {
  const page = document.getElementById('trboChPage');
  const grid = document.getElementById('chGrid')?.closest('.gridwrap') as HTMLElement | null;
  const bar = document.querySelector('#view-channels .toolbar') as HTMLElement | null;
  if (page) { page.hidden = true; page.innerHTML = ''; }
  document.getElementById('view-channels')?.classList.remove('trbo-chopen');
  if (grid) grid.hidden = false;
  if (bar) bar.style.display = '';
  trboDraftIdx = -1;
  renderTrboRows(trboChannels);
}
$('ctmClose').onclick = closeCtModal;
$('ctmCancel').onclick = closeCtModal;
$('ctmOk').onclick = saveCtModal;
$('ctmPrev').onclick = () => { let i = ctDraftIdx; saveCtModal(); for (i -= 1; i >= 0; i--) { openCtModal(i); break; } };
$('ctmNext').onclick = () => { let i = ctDraftIdx; saveCtModal(); for (i += 1; i < trboContacts.length; i++) { openCtModal(i); break; } };
$('telmClose').onclick = closeTelModal;
$('telmCancel').onclick = closeTelModal;
$('telmOk').onclick = saveTelModal;
$('telmPrev').onclick = () => { const i = telDraftIdx; saveTelModal(); if (i - 1 >= 0) openTelModal(i - 1); };
$('telmNext').onclick = () => { const i = telDraftIdx; saveTelModal(); if (i + 1 < trboTelemetry.length) openTelModal(i + 1); };
function updateToolbar() {
  const has = selIdx >= 0 && selIdx < channels.length;
  (['tb-dup', 'tb-del', 'tb-up', 'tb-down'] as const).forEach((id) => ($<HTMLButtonElement>(id)).disabled = !has);
}

// ---- toolbar ops (in-memory; committed on the header ⬆ Write) ----
const markCh = () => { channelsDirty = true; };
// V1 (.tw) edits overlay the original record stream by index, so add/remove/reorder isn't supported
// yet (it would shift every record). Block those ops and tell the user why.
function v1Blocked(): boolean {
  if (!v1Mode) return false;
  setStatus('idle', v1FromRadio
    ? 'V1 radio: editing existing channels works — add / remove / reorder needs the presence-bitmap write (not built yet).'
    : 'Editing a .tw: rename and re-tune work; add / remove / reorder isn’t supported yet.');
  return true;
}
// MOTOTRBO: editing existing channels (double-click a row) + General Settings are supported and
// writable. Add/remove/reorder would resize the channel pool and rewrite the zone slices + 0x0FFD
// pointer table (an ISH list rebuild not yet built), so block those with a clear message.
// MOTOTRBO add/delete are supported (pool-level, via the ISH list rebuild). Reorder is a per-ZONE
// operation on the radio (channels have no global pool order), so up/down stay blocked with a note.
function trboReorderBlocked(): boolean {
  if (currentRadioModel() !== 'mototrbo') return false;
  setStatus('idle', 'XPR 6550: channel order is per-zone on the radio — reorder channels inside a zone (pool reorder isn’t a radio concept).');
  return true;
}
function trboIsMode(): boolean { return currentRadioModel() === 'mototrbo'; }
// Build a NEW MOTOTRBO channel for the pool. itemId=-1 marks it new; the main process clones a
// template record (preserving reserved bytes) and overlays these editable fields.
function newTrboChannel(from?: Record<string, any>): Record<string, any> {
  const base: Record<string, any> = from ? { ...from } : (trboChannels[0] ? { ...trboChannels[0] } : {});
  base.srcItemId = from && from.itemId >= 0 ? from.itemId : -1;  // clone this record's reserved bytes
  base.itemId = -1;
  base.name = from ? `${from.name || 'CH'} copy` : `CH${trboChannels.length + 1}`;
  if (!from) { base.contactRef = 0; base.groupListRef = 0; }
  return base;
}
// HD2 V1 Insert / Delete / Up / Down = the OEM's contiguous channel table (oracle 2026-12-19: delete compacts, the
// presence bitmaps follow the count). Zones store channel POSITIONS, so every op remaps zone members by channel identity.
function v1ChannelOp(op: () => void) {
  const zoneRefs = zones.map((z) => z.channels.map((n) => channels[n - 1]).filter(Boolean));
  op();
  zones.forEach((z, k) => { z.channels = zoneRefs[k].map((c) => channels.indexOf(c) + 1).filter((n) => n > 0); });
  channelsDirty = true; zonesDirty = true; renderGrid(); renderZones();
}
// DM-32 channel numbers are positions 1..N, and zones / scan lists store those numbers (also the scan's designated TX
// channel). Every structural op re-maps them by channel identity so nothing points at the wrong channel after a shift
// (the generic Delete/Up/Down/Duplicate used to leave them stale). A deleted channel drops out of its zones/scans.
function dm32ChannelOp(op: () => void) { dm32ChannelStructOp(op); }
function dm32ChannelOpOld(op: () => void) {
  const zr = zones.map((z) => z.channels.map((n) => channels[n - 1]));
  const sr = scans.map((sc: any) => ({ m: (sc.channels ?? []).map((n: number) => channels[n - 1]), tx: sc.txChannel ? channels[sc.txChannel - 1] : null }));
  op();
  const pos = (c: Channel | undefined | null) => (c ? channels.indexOf(c) + 1 : 0);
  zones.forEach((z, k) => { z.channels = zr[k].map(pos).filter((n) => n > 0); });
  scans.forEach((sc: any, k) => { sc.channels = sr[k].m.map(pos).filter((n: number) => n > 0); if (sr[k].tx !== null) sc.txChannel = pos(sr[k].tx); });
  channelsDirty = true; zonesDirty = true; scansDirty = true; markCh(); renderGrid(); renderZones(); renderScans();
}
function v1EmptySlot(): Channel { return { ...(blankChannel() as any), empty: true, src: undefined } as Channel; }
// OEM refuses Clear/Delete of a channel a zone uses: "Cannot delete CH - N\n\nIt's used in ZONES - <zone> setting".
function v1ZoneBlocks(i: number): boolean {
  const z = zones.find((zz) => zz.channels.includes(i + 1));
  if (!z) return false;
  alert(`Cannot delete CH - ${i + 1}\n\nIt's used in ZONES - ${z.name} setting`);
  return true;
}
function v1NewChannel(near?: Channel): Channel {
  const f = near?.rxMHz || 145.325;
  return { ...(blankChannel() as any), name: '', rxMHz: f, txMHz: near?.txMHz || f, modeCode: 1, bwCode: 1, pwCode: 3, colorCode: 1, slot: 0, scanAdd: true, src: undefined } as Channel;
}
$('tb-add').onclick = () => {
  if (v1Mode) {
    const at = selIdx >= 0 && selIdx < channels.length ? selIdx : channels.length;
    v1ChannelOp(() => { channels.splice(at, 0, v1EmptySlot()); });   // OEM Insert = a BLANK slot at the selection, the rest shift down (oracle 2026-12-20)
    selIdx = at; renderGrid(); return;
  }
  if (v1Blocked()) return;
  if (trboIsMode()) { if (!trboChannels.length) { setStatus('idle', 'Read the XPR 6550 first.'); return; } trboChannels.push(newTrboChannel()); trboSelIdx = trboChannels.length - 1; trboDirty = true; renderTrboRows(trboChannels); ($('write') as HTMLButtonElement).disabled = false; openTrboModal(trboSelIdx); return; }
  const c = anytoneMode ? newChannelFromTemplate() : blankChannel(); c.name = String(channels.length + 1);
  if (bffMode || rt97Mode) { const n = freeSlotNum(); if (!n) { setStatus('bad', `all ${bffMode ? 128 : 16} channels are in use`); return; } c.num = n; if (rt97Mode) Object.assign(c, { name: '', rxMHz: GMRS_RPT_RX[0], txMHz: GMRS_RPT_TX[0], pwCode: 1, bwCode: 1 }); }   // RT97: OEM SetModel defaults (tones off, High, 12.5KHz)
  channels.push(c); selIdx = channels.length - 1; renderGrid(); openModal(selIdx, true);
};
$('tb-dup').onclick = () => {
  if (v1Blocked()) return;
  if (trboIsMode()) { if (trboSelIdx < 0) { setStatus('idle', 'Select a channel row to duplicate.'); return; } trboChannels.splice(trboSelIdx + 1, 0, newTrboChannel(trboChannels[trboSelIdx])); trboSelIdx++; trboDirty = true; renderTrboRows(trboChannels); ($('write') as HTMLButtonElement).disabled = false; return; }
  if (dm32Mode) {   // OEM "Insert" = a new default channel at the selection; the rest shift down
    const at = selIdx >= 0 ? selIdx : channels.length; const c = blankChannel(); c.name = 'Channel ' + (at + 1);
    dm32ChannelOp(() => { channels.splice(at, 0, c); }); selIdx = at; renderGrid(); return;
  }
  if (selIdx < 0) return; const c = JSON.parse(JSON.stringify(channels[selIdx])); if (anytoneMode) delete (c as any)._k;   // a copy is a NEW channel (own slot)
  if (anytoneMode) { const at = selIdx + 1; anyChannelOp(() => { channels.splice(at, 0, c); }); selIdx = at; renderGrid(); return; }
  if (bffMode || rt97Mode) { const n = freeSlotNum(); if (!n) { setStatus('bad', `all ${bffMode ? 128 : 16} channels are in use`); return; } c.num = n; }   // its own slot, not the original's
  channels.splice(selIdx + 1, 0, c); selIdx++; markCh(); renderGrid();
};
/** BF-F8HP / RT97: channels are SLOT-addressed by num (encoders place by num) — a new or copied channel needs a free slot. */
function freeSlotNum(): number { const used = new Set(channels.map((c) => c.num)); const max = bffMode ? 128 : 16; for (let n = 1; n <= max; n++) if (!used.has(n)) return n; return 0; }
$('tb-del').onclick = () => {
  // OEM: a blank row can be deleted too (the rows below shift up)
  if (v1Mode) { if (selIdx < 0 || selIdx >= channels.length) return; if (!(channels[selIdx] as any).empty && v1ZoneBlocks(selIdx)) return; const at = selIdx; v1ChannelOp(() => { channels.splice(at, 1); }); selIdx = Math.min(at, channels.length - 1); renderGrid(); return; }
  if (v1Blocked()) return;
  if (trboIsMode()) { if (trboSelIdx < 0) { setStatus('idle', 'Select a channel row to delete.'); return; } const c = trboChannels[trboSelIdx]; if (!confirm(`Delete channel ${c.number ?? ''} “${c.name || ''}”? It is removed from the pool and from every zone that uses it.`)) return; trboChannels.splice(trboSelIdx, 1); if (trboSelIdx >= trboChannels.length) trboSelIdx = trboChannels.length - 1; trboDirty = true; renderTrboRows(trboChannels); ($('write') as HTMLButtonElement).disabled = false; return; }
  if (dm32Mode) { if (selIdx < 0) return; const at = selIdx; dm32ChannelOp(() => { channels.splice(at, 1); }); if (selIdx >= channels.length) selIdx = channels.length - 1; renderGrid(); return; }
  if (anytoneMode) { if (selIdx < 0) return; const at = selIdx; anyChannelOp(() => { channels.splice(at, 1); }); if (selIdx >= channels.length) selIdx = channels.length - 1; renderGrid(); return; }   // OEM: slot cleared, removed from zones/scan lists
  if (selIdx < 0) return; channels.splice(selIdx, 1); if (selIdx >= channels.length) selIdx = channels.length - 1; markCh(); renderGrid();
};
$('tb-up').onclick = () => { if (dm32Mode) { if (selIdx <= 0) return; const i = selIdx; dm32ChannelOp(() => { [channels[i - 1], channels[i]] = [channels[i], channels[i - 1]]; }); selIdx = i - 1; renderGrid(); return; } if (v1Mode) { if (selIdx <= 0 || selIdx >= channels.length) return; const i = selIdx; v1ChannelOp(() => { [channels[i - 1], channels[i]] = [channels[i], channels[i - 1]]; }); selIdx = i - 1; renderGrid(); return; } if (trboReorderBlocked() || v1Blocked() || selIdx <= 0) return; [channels[selIdx - 1], channels[selIdx]] = [channels[selIdx], channels[selIdx - 1]]; selIdx--; markCh(); renderGrid(); };
$('tb-down').onclick = () => { if (dm32Mode) { if (selIdx < 0 || selIdx >= channels.length - 1) return; const i = selIdx; dm32ChannelOp(() => { [channels[i + 1], channels[i]] = [channels[i], channels[i + 1]]; }); selIdx = i + 1; renderGrid(); return; } if (v1Mode) { if (selIdx < 0 || selIdx >= channels.length - 1) return; const i = selIdx; v1ChannelOp(() => { [channels[i + 1], channels[i]] = [channels[i], channels[i + 1]]; }); selIdx = i + 1; renderGrid(); return; } if (trboReorderBlocked() || v1Blocked() || selIdx < 0 || selIdx >= channels.length - 1) return; [channels[selIdx + 1], channels[selIdx]] = [channels[selIdx], channels[selIdx + 1]]; selIdx++; markCh(); renderGrid(); };

// ---- Channel CSV (import/export; labels match the grid, reversible on import) ----
const rlabel = (list: [number, string][], s: string): number => { const t = s.trim().toLowerCase(); const h = list.find(([, l]) => l.toLowerCase() === t); return h ? h[0] : (parseInt(s, 10) || 0); };
function toneFromLabel(s: string): Tone {
  s = (s || '').trim();
  if (!s || /^(off|none)$/i.test(s)) return { type: 'off' };
  const m = s.match(/^D?(\d+)\s*([NI])$/i);
  if (m) return { type: m[2].toUpperCase() === 'N' ? 'dcsN' : 'dcsI', code: parseInt(m[1], 10) };
  const hz = parseFloat(s); return isNaN(hz) ? { type: 'off' } : { type: 'ctcss', hz };
}
const CH_CSV_HEAD = ['No', 'Name', 'Type', 'RX Freq', 'TX Freq', 'Power', 'Bandwidth', 'RX Tone', 'TX Tone', 'Color Code', 'Time Slot', 'Admit', 'TOT', 'Contact Type', 'Contact', 'RX Group', 'Scan List'];

// ---- DM-32 channel CSV = the OEM Export/Import format (40 columns, captured from CPS V1.45's own Export) ----
const DM32_CH_CSV_HEAD = 'No.,Channel Name,Channel Type,RX Frequency[MHz],TX Frequency[MHz],Power,Band Width,Scan List,TX Admit,Emergency System,Squelch Level,APRS Report Type,Forbid TX,APRS Receive,Forbid Talkaround,Auto Scan,Lone Work,Emergency Indicator,Emergency ACK,Analog APRS PTT Mode,Digital APRS PTT Mode,TX Contact,RX Group List,Color Code,Time Slot,Encryption,Encryption ID,APRS Report Channel,Direct Dual Mode,Private Confirm,Short Data Confirm,DMR ID,CTC/DCS Decode,CTC/DCS Encode,Scramble,RX Squelch Mode,Signaling Type,PTT ID,VOX Function,PTT ID Display';
const dmToneCsv = (t: Tone) => (t.type === 'off' ? 'None' : toneLabel(t));
function dm32ChannelCsvRows(): (string | number)[][] {
  const nm = (arr: any[], id: number, k = 'name') => (id > 0 && arr[id - 1] ? arr[id - 1][k] : 'None');
  const b = (v: unknown) => (v ? 1 : 0);
  return channels.map((c: any, i) => { const dig = c.dmMode === 1 || c.dmMode === 3;
    return [i + 1, c.name, label(DM32_CH_MODES, c.dmMode ?? 0), c.rxMHz.toFixed(5), c.txMHz.toFixed(5), label(DM32_PWS, c.pwCode), label(DM32_BWS, c.bwCode),
      nm(scans, c.dmScanListId ?? 0), label(dig ? DM32_TXADMIT_DIG : DM32_TXADMIT, c.dmTxAdmit ?? 0), nm(recRows('emergency'), c.dmEmergSys ?? 0), c.dmSquelch ?? 0, label(DM32_APRSMODE, c.dmAprsMode ?? 0),
      b(c.dmForbidTX), b(c.dmAprsReceive), b(c.dmForbidTalkaround), b(c.scanAdd), b(c.dmLoneWorker), b(c.dmEmergInd), b(c.dmEmergAck), 0, 0,
      c.txContactValid && contacts[c.txContact] ? (contacts[c.txContact] as any).alias : 'None', nm(rxGroups, c.dmRxGroupId ?? 0), c.colorCode ?? 0, c.slot ? 'Slot 2' : 'Slot 1',
      b(c.dmEncryption), nm(recRows('encrypt'), c.dmEncId ?? 0), (c.dmAprsReportCh ?? 0) + 1, b(c.dmTdmaDirect), b(c.dmPrivateConfirm), b(c.dmShortData),
      (radioIds[c.dmDmrId === 0xff ? 0 : c.dmDmrId ?? 0] ?? radioIds[0])?.alias ?? '', dmToneCsv(c.rxTone), dmToneCsv(c.txTone), c.dmScramble ? '1' : 'None',
      label(DM32_RXSQ, c.dmRxSqMode ?? 0), label(DM32_SIGNAL, c.dmSignaling ?? 0), label(DM32_PTTID, c.dmPttIdType ?? 0), b(c.dmVox), b(c.dmPttIdDisplay)];
  });
}
function dm32ChannelsFromCsv(rows: string[][]): Channel[] {
  const head = rows[0].map((h) => h.trim()); const ix = (n: string) => head.indexOf(n);
  if (ix('Channel Name') < 0 || ix('RX Frequency[MHz]') < 0) throw new Error('not a DM-32 channel CSV (needs the OEM Export columns)');
  const g = (r: string[], n: string) => (ix(n) >= 0 ? (r[ix(n)] ?? '').trim() : '');
  const byName = (arr: any[], n: string, k = 'name') => (n && n !== 'None' ? arr.findIndex((x) => x[k] === n) + 1 : 0);
  return rows.slice(1).filter((r) => g(r, 'Channel Name') || g(r, 'RX Frequency[MHz]')).slice(0, 4000).map((r) => {
    const mode = rlabel(DM32_CH_MODES, g(r, 'Channel Type')); const dig = mode === 1 || mode === 3; const tc = g(r, 'TX Contact');
    const tci = tc && tc !== 'None' ? contacts.findIndex((x: any) => x.alias === tc) : -1; const rid = radioIds.findIndex((x) => x.alias === g(r, 'DMR ID'));
    // name NOT trimmed: a trailing space is real data ("Mesa ")
    const c: any = { ...blankChannel(), name: (ix('Channel Name') >= 0 ? r[ix('Channel Name')] ?? '' : '').slice(0, 16), rxMHz: parseFloat(g(r, 'RX Frequency[MHz]')) || 0, txMHz: parseFloat(g(r, 'TX Frequency[MHz]')) || 0,
      dmMode: mode, modeCode: dig ? 1 : 0, pwCode: rlabel(DM32_PWS, g(r, 'Power')), bwCode: rlabel(DM32_BWS, g(r, 'Band Width')),
      dmScanListId: byName(scans, g(r, 'Scan List')), dmTxAdmit: rlabel(dig ? DM32_TXADMIT_DIG : DM32_TXADMIT, g(r, 'TX Admit')), dmEmergSys: byName(recRows('emergency'), g(r, 'Emergency System')),
      dmSquelch: parseInt(g(r, 'Squelch Level'), 10) || 0, dmAprsMode: rlabel(DM32_APRSMODE, g(r, 'APRS Report Type')),
      dmForbidTX: g(r, 'Forbid TX') === '1', dmAprsReceive: g(r, 'APRS Receive') === '1', dmForbidTalkaround: g(r, 'Forbid Talkaround') === '1', scanAdd: g(r, 'Auto Scan') === '1',
      dmLoneWorker: g(r, 'Lone Work') === '1', dmEmergInd: g(r, 'Emergency Indicator') === '1', dmEmergAck: g(r, 'Emergency ACK') === '1',
      txContact: Math.max(0, tci), txContactValid: tci >= 0, dmRxGroupId: byName(rxGroups, g(r, 'RX Group List')), colorCode: Math.min(15, parseInt(g(r, 'Color Code'), 10) || 0), slot: g(r, 'Time Slot') === 'Slot 2' ? 1 : 0,
      dmEncryption: g(r, 'Encryption') === '1', dmEncId: byName(recRows('encrypt'), g(r, 'Encryption ID')), dmAprsReportCh: Math.max(0, Math.min(7, (parseInt(g(r, 'APRS Report Channel'), 10) || 1) - 1)),
      dmTdmaDirect: g(r, 'Direct Dual Mode') === '1', dmPrivateConfirm: g(r, 'Private Confirm') === '1', dmShortData: g(r, 'Short Data Confirm') === '1', dmDmrId: rid >= 0 ? rid : 0,
      rxTone: toneFromLabel(g(r, 'CTC/DCS Decode')), txTone: toneFromLabel(g(r, 'CTC/DCS Encode')), dmScramble: !!g(r, 'Scramble') && g(r, 'Scramble') !== 'None',
      dmRxSqMode: rlabel(DM32_RXSQ, g(r, 'RX Squelch Mode')), dmSignaling: rlabel(DM32_SIGNAL, g(r, 'Signaling Type')), dmPttIdType: rlabel(DM32_PTTID, g(r, 'PTT ID')),
      dmVox: g(r, 'VOX Function') === '1', dmPttIdDisplay: g(r, 'PTT ID Display') === '1', _src: undefined };
    return c as Channel;
  });
}
$('tb-export').onclick = () => {
  if (currentRadioModel() === 'mototrbo') { trboExportCsv(); return; }
  if (dm32Mode) { dmCsvDownload('Channel.csv', [DM32_CH_CSV_HEAD.split(','), ...dm32ChannelCsvRows()]); return; }
  const rows = channels.map((c) => [String(c.num), csvField(c.name), label(MODES, c.modeCode), c.rxMHz.toFixed(5), c.txMHz.toFixed(5), label(PWS, c.pwCode), label(BWS, c.bwCode), toneLabel(c.rxTone), toneLabel(c.txTone), String(c.colorCode), label(SLOTS, c.slot), label(ADMITS, c.admit), String(c.tot), label(CONTACT_TYPES, c.txContactType), String(c.txContact), String(c.rxGroup), String(c.scanList)].join(','));
  const blob = new Blob([[CH_CSV_HEAD.join(',')].concat(rows).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'channels.csv'; a.click(); URL.revokeObjectURL(a.href);
};
$('tb-import').onclick = () => {
  if (currentRadioModel() === 'mototrbo' && !trboChannels.length) { setStatus('idle', 'Read the XPR 6550 first, then import a CSV to edit its channels.'); return; }
  ($<HTMLInputElement>('tb-file')).click();
};
// MOTOTRBO CSV: Zone-aware export matching his channel sheet; import edits existing channels by
// number (re-tune / rename / tones — the writable path; it does not add or remove channels).
const TRBO_CSV_HEAD = ['Zone', 'No', 'Name', 'Mode', 'RX (MHz)', 'TX (MHz)', 'BW kHz', 'CTCSS RX', 'CTCSS TX', 'Color Code', 'Slot', 'Power', 'Admit', 'TOT'];
function trboZoneOf(num: number): string {
  const z = trboZones.find((zz) => !zz.isPool && (zz.channelNumbers ?? []).includes(num));
  return z ? z.name : '';
}
function trboExportCsv(): void {
  if (!trboChannels.length) { setStatus('idle', 'Read the XPR 6550 first.'); return; }
  const sq = (ty: number, hz: number, dpl: number, inv: boolean) => ty === 1 ? (hz ? hz.toFixed(1) : '') : ty === 2 ? ('D' + String(dpl).padStart(3, '0') + (inv ? 'I' : 'N')) : '';
  const rows = trboChannels.map((c) => [
    csvField(trboZoneOf(c.number)), String(c.number), csvField(c.name), trboTypeLabel(c.channelType),
    (c.rxMHz || 0).toFixed(5), (c.txMHz || 0).toFixed(5), (TRBO_BW[c.bandwidth] ?? String(c.bandwidth)),
    sq(c.rxSquelchTy, c.rxToneHz, c.rxDpl, c.rxDplInvert), sq(c.txSquelchTy, c.txToneHz, c.txDpl, c.txDplInvert),
    trboIsDigitalCh(c.channelType) ? String(c.colorCode) : '', trboIsDigitalCh(c.channelType) ? String(c.timeslot + 1) : '',
    c.power === 1 ? 'High' : 'Low', String(c.admit), String(c.tot),
  ].join(','));
  const blob = new Blob([[TRBO_CSV_HEAD.join(',')].concat(rows).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'xpr6550-channels.csv'; a.click(); URL.revokeObjectURL(a.href);
  setStatus('ok', `exported ${trboChannels.length} channels to CSV`);
}
function trboImportCsv(rows: string[][]): void {
  const start = /name/i.test(rows[0]?.[2] ?? '') || /zone/i.test(rows[0]?.[0] ?? '') ? 1 : 0;
  const byNum = new Map<number, Record<string, any>>();
  for (const c of trboChannels) byNum.set(c.number, c);
  let edited = 0;
  for (const r of rows.slice(start)) {
    const num = parseInt(r[1], 10); const c = byNum.get(num); if (!c) continue;
    const set = (k: string, v: any) => { if (v !== undefined && v !== '' && v !== null) { c[k] = v; } };
    set('name', (r[2] ?? '').slice(0, 16));
    if (r[4]) set('rxMHz', parseFloat(r[4]));
    if (r[5]) set('txMHz', parseFloat(r[5]));
    const bw = (r[6] ?? '').trim(); if (bw) c.bandwidth = bw.startsWith('12') ? 50 : bw.startsWith('20') ? 80 : 100;
    const parseTone = (s: string, which: 'rx' | 'tx') => {
      s = (s || '').trim(); if (!s) { c[which + 'SquelchTy'] = 0; return; }
      const m = s.match(/^D(\d+)([NI])$/i);
      if (m) { c[which + 'SquelchTy'] = 2; c[which + 'Dpl'] = parseInt(m[1], 10); c[which + 'DplInvert'] = m[2].toUpperCase() === 'I'; }
      else { const hz = parseFloat(s); if (!isNaN(hz)) { c[which + 'SquelchTy'] = 1; c[which + 'ToneHz'] = hz; } }
    };
    parseTone(r[7] ?? '', 'rx'); parseTone(r[8] ?? '', 'tx');
    if (r[9]) set('colorCode', parseInt(r[9], 10));
    if (r[10]) c.timeslot = (parseInt(r[10], 10) || 1) - 1;
    const pw = (r[11] ?? '').trim(); if (pw) c.power = /high/i.test(pw) ? 1 : 0;
    if (r[13]) set('tot', parseInt(r[13], 10));
    edited++;
  }
  renderTrboRows(trboChannels);
  if (edited) { trboDirty = true; ($('write') as HTMLButtonElement).disabled = false; }
  setStatus('ok', `CSV applied to ${edited} channel(s) — ⬆ Write to send to the radio`);
}
$('tb-file').addEventListener('change', async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
  const rows = parseCsv(await f.text()); if (!rows.length) { ($<HTMLInputElement>('tb-file')).value = ''; return; }
  if (currentRadioModel() === 'mototrbo') { trboImportCsv(rows); ($<HTMLInputElement>('tb-file')).value = ''; return; }
  if (dm32Mode) { ($<HTMLInputElement>('tb-file')).value = ''; try { const next = dm32ChannelsFromCsv(rows); if (!next.length) throw new Error('no channels in file'); channels = next; channelsDirty = true; selIdx = 0; markCh(); renderGrid(); setStatus('ok', `Import successful! (${next.length} channels)`); } catch (err: any) { alert('Import failed: ' + (err?.message ?? err)); } return; }
  const start = /name/i.test(rows[0][1] ?? '') || /no/i.test(rows[0][0] ?? '') ? 1 : 0;
  channels = rows.slice(start).filter((r) => (r[1] ?? '').trim() !== '' || (r[3] ?? '').trim() !== '').map((r, i) => {
    const c = blankChannel(); c.num = i + 1;
    c.name = (r[1] ?? '').slice(0, 14); c.modeCode = rlabel(MODES, r[2] ?? ''); c.rxMHz = parseFloat(r[3]) || 0; c.txMHz = parseFloat(r[4]) || 0;
    c.pwCode = rlabel(PWS, r[5] ?? ''); c.bwCode = rlabel(BWS, r[6] ?? ''); c.rxTone = toneFromLabel(r[7] ?? ''); c.txTone = toneFromLabel(r[8] ?? '');
    c.colorCode = parseInt(r[9], 10) || 0; c.slot = rlabel(SLOTS, r[10] ?? ''); c.admit = rlabel(ADMITS, r[11] ?? ''); c.tot = parseInt(r[12], 10) || 0;
    c.txContactType = rlabel(CONTACT_TYPES, r[13] ?? ''); c.txContact = parseInt(r[14], 10) || 0; c.txContactValid = c.txContact > 0; c.rxGroup = parseInt(r[15], 10) || 0; c.scanList = parseInt(r[16], 10) || 0;
    return c;
  });
  selIdx = channels.length ? 0 : -1; markCh(); renderGrid(); $('chStatus').textContent = `${channels.length} channels (imported)`;
  ($<HTMLInputElement>('tb-file')).value = '';
});

// ---- CSV for the member-list pages (Zones / Scan Lists / RX Groups) ----
function csvDownload(fname: string, head: string[], rows: string[][]) {
  const blob = new Blob([[head.join(',')].concat(rows.map((r) => r.join(','))).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fname; a.click(); URL.revokeObjectURL(a.href);
}
function onCsvFile(id: string, cb: (rows: string[][]) => void) {
  $(id).addEventListener('change', async (e) => { const el = e.target as HTMLInputElement; const f = el.files?.[0]; if (!f) return; const rows = parseCsv(await f.text()); el.value = ''; if (rows.length) cb(rows); });
}
const numList = (s: string) => (s || '').split(/[;| ]+/).map((n) => parseInt(n, 10)).filter((n) => !isNaN(n) && n > 0);
const skipHdr = (rows: string[][]) => (/name/i.test(rows[0][0] ?? '') ? 1 : 0);

$('zn-export').onclick = () => csvDownload('zones.csv', ['Name', 'Channels'], zones.map((z) => [csvField(z.name), z.channels.join(';')]));
$('zn-import').onclick = () => ($<HTMLInputElement>('zn-file')).click();
onCsvFile('zn-file', (rows) => { zones = rows.slice(skipHdr(rows)).filter((r) => (r[0] ?? '').trim()).map((r) => ({ name: (r[0] ?? '').slice(0, 14), channels: numList(r[1] ?? '') })); zonesDirty = true; znSel = -1; renderZones(); });

$('rg-export').onclick = () => csvDownload('rx-groups.csv', ['Name', 'Contacts'], rxGroups.map((g) => [csvField(g.name), g.members.join(';')]));
$('rg-import').onclick = () => ($<HTMLInputElement>('rg-file')).click();
onCsvFile('rg-file', (rows) => { rxGroups = rows.slice(skipHdr(rows)).filter((r) => (r[0] ?? '').trim()).map((r, i) => ({ num: i + 1, name: (r[0] ?? '').slice(0, 16), members: (r[1] ?? '').split(/[;| ]+/).map((n) => parseInt(n, 10)).filter((n) => !isNaN(n)) })); rxGroupsDirty = true; rgSel = -1; renderRxGroups(); });

$('sc-export').onclick = () => csvDownload('scan-lists.csv', ['Name', 'Scan Mode', 'Condition', 'TX Mode', 'Hang', 'TX Ch', 'Priority 1', 'Priority 2', 'Talkback', 'Channels'], scans.map((s) => [csvField(s.name), label(VFO_SCANMODE, s.scanMode), label(VFO_SCANCOND, s.scanCond), label(VFO_SPECIFYTX, s.txMode), String(s.hangTime), String(s.txChannel), String(s.priCh1), String(s.priCh2), s.talkback ? 'Yes' : 'No', s.channels.join(';')]));
$('sc-import').onclick = () => ($<HTMLInputElement>('sc-file')).click();
onCsvFile('sc-file', (rows) => { scans = rows.slice(skipHdr(rows)).filter((r) => (r[0] ?? '').trim()).map((r, i) => ({ num: i + 1, name: (r[0] ?? '').slice(0, 14), scanMode: rlabel(VFO_SCANMODE, r[1] ?? ''), scanCond: rlabel(VFO_SCANCOND, r[2] ?? ''), txMode: rlabel(VFO_SPECIFYTX, r[3] ?? ''), hangTime: parseInt(r[4], 10) || 0, txChannel: parseInt(r[5], 10) || 0, priCh1: parseInt(r[6], 10) || 0, priCh2: parseInt(r[7], 10) || 0, talkback: /^(yes|true|1)$/i.test((r[8] ?? '').trim()), channels: numList(r[9] ?? '') })); scansDirty = true; scSel = -1; renderScans(); });

// ---- Channel Edit modal ----
let draft: Channel | null = null;
let draftIdx = -1;
let pendingNewIdx = -1; // >=0 while a just-added channel is unconfirmed (Cancel discards it)

function fieldRow(lab: string, control: string, labelAttr = '') { return `<label${labelAttr}>${lab}</label>${control}`; }

// build <option>s for a select, guaranteeing the current value is present
function optHtml(list: [number, string][], cur: number): string {
  const has = list.some(([v]) => v === cur);
  return list.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('') + (has ? '' : `<option value="${cur}" selected>(${cur})</option>`);
}
const TOT_OPTS: [number, string][] = Array.from({ length: 41 }, (_, i) => [i, String(i * 15)] as [number, string]);   // byte29 b0-5 ×15 s (OEM LaunchTime; default 10 = 150)
const V3_VOXLVL_OPTS: [number, string][] = Array.from({ length: 9 }, (_, i) => [i, String(i + 1)] as [number, string]);   // byte31 b0-3 stored 0..8, shown 1..9
const CC_OPTS = numRange(0, 15);
const VOXLVL_OPTS = numRange(1, 9);
// HD2 V1 DMR Work Mode (+0x2A low nibble): 0=Simplex, 1=Repeat, 2=Double Slot (OEM V1.14 labels; fw "Simplex/Repeater/Double Slot")
const V1_WORKMODE: [number, string][] = [[0, 'Simplex'], [1, 'Repeat'], [2, 'Double Slot']];
// HD2 V1 digital TX Authority (+0x2B bits7:6): V1.14 CPS labels, fenfir-mapped 00/01/10/11
const V1_TXAUTH_DIG: [number, string][] = [[0, 'Prohibit TX'], [1, 'Always'], [2, 'Color Code'], [3, 'Channel Free']];
// HD2 V1 analog TX Authority (+0x29 bits5:4): fenfir 00=Allow / 01=Channel Free / 11=Prohibit (10 unused)
const V1_TXAUTH_ANA: [number, string][] = [[0, 'Allow TX'], [1, 'Channel Free'], [3, 'Prohibit TX']];
// HD2 V1 PTT ID (+0x11 bits1:0, analog): None / BOT / EOT / Both (CPS labels)
const V1_PTTID: [number, string][] = [[0, 'None'], [1, 'BOT'], [2, 'EOT'], [3, 'Both']];
// HD2 V1 GPS Timing Report (+0x22): OFF, then 30..1000 s step 10; encoding (seconds-20)/10
const V1_GPSTIMING: [number, string][] = [[0, 'OFF'], ...Array.from({ length: 98 }, (_, i) => [i + 1, `${(i + 1) * 10 + 20} s`] as [number, string])];
// HD2 V1 Encryption Type (+0x28 bits6:5 family): V1.14 CPS labels (1 Normal / 2 Enhanced / 3 Special=AES)
const V1_ENC_TYPE: [number, string][] = [[1, 'Normal Mode'], [2, 'Enhanced Mode'], [3, 'Special Encrypt']];
// HD2 V1 Contacts mode (derived from the +0x1C value range: 0=None, 100001+=Priority, else Address Book idx)
const V1_CONTACT_MODE: [number, string][] = [[0, 'None'], [1, 'Priority'], [2, 'Address Book']];
// HD2 V1 Opt.Signal (analog) dropdown: None / DTMF (= +0x11 b2 DTMF-enable). HW-confirmed 2026-12-02.
const V1_OPTSIG: [number, string][] = [[0, 'None'], [1, 'DTMF']];
// Priority-contact <option>s for the channel Contacts picker. The slot stores a POSITIONAL id,
// 100000 + CALL-number (CALL1 -> 100001, CALL3 -> 100003; HW-confirmed), NOT the contact's own DMR ID.
// Labels come from the loaded contact list; value is always 100001 + its index.
function v1PriorityOpts(cur: number): string {
  const n = Math.max(contacts.length, 4);   // CALL1..CALLn (at least CALL1..4 as the OEM shows)
  let found = false;
  let o = '';
  for (let i = 0; i < n; i++) {
    const v = 100001 + i;
    if (v === cur) found = true;
    const label = (contacts[i] as any)?.alias || `CALL${i + 1}`;
    o += `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
  }
  if (!found && cur >= 100001) o = `<option value="${cur}" selected>CALL${cur - 100000}</option>` + o;
  return o;
}
// RX Group Lists member panel (digital). The OEM "Available <-> Selected" panel picks RX-group members
// from Group-type priority contacts (CALL1..) + Address Book contacts. Members store as 100000+0-based
// priority index (HW-confirmed); address-book members (<100000) are PRESERVED untouched (his address book
// is empty, so only priority members are selectable here). A member = checked.
function v1RxGroupPanel(x: any): string {
  // OEM "RX Group Lists" frame: red "Available Members" (Address Book Contacts textbox + →, then the Priority Contacts
  // "Available" grid of Group-Call contacts not yet selected), ← / → between, red "Selected Members" grid.
  const members: number[] = x.rxGroupMembers ?? [];
  const avail = contacts.map((ct, i) => ({ ct, i })).filter((o) => o.ct.callType === 0 && !members.includes(100000 + o.i));
  const selName = (v: number) => v >= 100000 ? (contacts[v - 100000]?.alias || `CALL${v - 99999}`) : (addrBook[v - 1]?.alias || String(v));
  const pad = (n: number, cols: number) => Array.from({ length: Math.max(0, n) }, () => `<tr>${'<td>&nbsp;</td>'.repeat(cols)}</tr>`).join('');
  return `<fieldset class="v1-oem-grp v1ch-rx" data-only="1"><legend>RX Group Lists</legend>
    <div class="v1-3pane" style="justify-content:center">
      <div style="width:210px"><div class="red">Available Members</div>
        <div style="text-align:center;font-weight:600">Address Book Contacts</div>
        <div class="frow" style="gap:6px;margin-bottom:6px"><input type="text" id="v1rxAbIn" value="1" style="width:200px"></div>
        <div style="text-align:center;font-weight:600">Priority Contacts</div>
        <div class="gridwrap" style="height:170px"><table class="grid" id="v1rxAvail"><thead><tr><th>Available</th></tr></thead><tbody>${avail.map((o) => `<tr data-v="${100000 + o.i}"><td>${esc(o.ct.alias || `CALL${o.i + 1}`)}</td></tr>`).join('')}${pad(8 - avail.length, 1)}</tbody></table></div></div>
      <div class="mv" style="gap:40px"><button type="button" id="v1rxAbAdd">➡</button><button type="button" id="v1rxRem">⬅</button><button type="button" id="v1rxAdd">➡</button></div>
      <div style="width:270px"><div class="red">Selected Members</div>
        <div class="gridwrap" style="height:236px"><table class="grid" id="v1rxSel"><thead><tr><th>Selected</th></tr></thead><tbody>${members.map((v) => `<tr data-v="${v}"><td>${esc(selName(v))}</td></tr>`).join('')}${pad(11 - members.length, 1)}</tbody></table></div></div>
    </div></fieldset>`;
}
// ID Setting (+0x2B bits4:0): dropdown of the radio's defined Radio IDs. Stored 0-based; OEM shows
// them 1-based as No.1..32. Value = the 0-based table index (HW-confirmed No.1->0, No.2->1, No.3->2).
function v1IdSettingSelect(cur: number): string {
  if (!radioIds.length) return `<input type="number" min="0" max="31" data-f="idSetting" value="${cur}" style="width:80px">`;
  let found = false;
  let o = radioIds.map((r, i) => { if (i === cur) found = true; return `<option value="${i}"${i === cur ? ' selected' : ''}>${esc((r as any).alias || `No.${i + 1}`)}</option>`; }).join('');
  if (!found) o = `<option value="${cur}" selected>No.${cur + 1}</option>` + o;
  return `<select data-f="idSetting">${o}</select>`;
}
// Priority-contact index picker: 0 = None, else 1-based index into the priority-contact (CALL) list.
// Used by GPS Timing TX Contacts (+0x12), Kill Code (+0x2c) and WakeUp Code (+0x2e) — all the same
// None/CALLx dropdown the OEM shows (HW-confirmed 2026-12-02: CALL2 -> 2).
function v1ContactIdxSelect(field: string, cur: number): string {
  if (!contacts.length) return `<input type="number" min="0" data-f="${field}" value="${cur}" style="width:80px">`;
  let found = cur === 0;
  let o = `<option value="0"${cur === 0 ? ' selected' : ''}>None</option>`;
  contacts.forEach((ct, i) => { const v = i + 1; if (v === cur) found = true; o += `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(ct.alias)}</option>`; });
  if (!found) o = `<option value="${cur}" selected>(index ${cur})</option>` + o;
  return `<select data-f="${field}">${o}</select>`;
}
// Encryption Key list depends on Type. Normal/Enhanced = 1..16 (value = key index 0..15). Special =
// ARC4-1..16, AES128-1..16, AES256-1..16 (value = aesVariant*16 + keyIndex; variant 0/1/2).
function v1EncKeyOpts(type: number): [number, string][] {
  if (type === 3) {
    const out: [number, string][] = [];
    for (const [v, p] of [[0, 'ARC4'], [1, 'AES128'], [2, 'AES256']] as [number, string][])
      for (let k = 0; k < 16; k++) out.push([v * 16 + k, `${p}-${k + 1}`]);
    return out;
  }
  return Array.from({ length: 16 }, (_, k) => [k, String(k + 1)] as [number, string]);
}
const CHSQ_OPTS: [number, string][] = [[0, 'Always Open'], ...numRange(1, 9)];
const scanListOpts = (): [number, string][] => [[127, 'None'], ...scans.map((s, i) => [i, s.name || `Scan ${i + 1}`] as [number, string])];

// dropdown of named references (Radio IDs / RX Groups), 1-based; falls back to a number input.
function idSelect(f: 'radioId' | 'rxGroup', current: number, list: { alias?: string; name?: string }[], includeNone: boolean): string {
  if (!list.length) return `<input type="number" min="0" data-f="${f}" value="${current}">`;
  let found = includeNone && current === 0;
  let o = includeNone ? `<option value="0"${current === 0 ? ' selected' : ''}>None</option>` : '';
  list.forEach((it, i) => { const v = i + 1; if (v === current) found = true; o += `<option value="${v}"${v === current ? ' selected' : ''}>${esc(it.alias || it.name || `#${v}`)}</option>`; });
  if (!found) o = `<option value="${current}" selected>(index ${current})</option>` + o;
  return `<select data-f="${f}">${o}</select>`;
}
// TX contact: 0-based index into contacts; "none" keeps the channel's contact unassigned.
function contactSelect(c: Channel): string {
  if (!contacts.length) return `<input type="number" min="0" data-f="txContact" value="${c.txContact}">`;
  const cur = c.txContactValid ? c.txContact : -1;
  let found = cur < 0;
  let o = `<option value="-1"${cur < 0 ? ' selected' : ''}>— none —</option>`;
  contacts.forEach((ct, i) => { if (i === cur) found = true; o += `<option value="${i}"${i === cur ? ' selected' : ''}>${esc(ct.alias)} (${ct.dmrId})</option>`; });
  if (!found) o = `<option value="${cur}" selected>(index ${cur})</option>` + o;
  return `<select data-f="txContact">${o}</select>`;
}
// contact picker for a GPS/stun/wake contact-index field (-1 = none)
function contactRefSelect(field: string, val: number): string {
  if (!contacts.length) return `<input type="number" min="-1" data-f="${field}" value="${val}">`;
  let found = val < 0;
  let o = `<option value="-1"${val < 0 ? ' selected' : ''}>— none —</option>`;
  contacts.forEach((ct, i) => { if (i === val) found = true; o += `<option value="${i}"${i === val ? ' selected' : ''}>${esc(ct.alias)} (${ct.dmrId})</option>`; });
  if (!found) o = `<option value="${val}" selected>(index ${val})</option>` + o;
  return `<select data-f="${field}">${o}</select>`;
}

// The V1 (C7000) radio channel exposes only the fields we've verified round-trip 0-diff against
// his real codeplug. We show exactly those — not the big V3 form, whose ~40 fields a V1 channel
// doesn't carry (that's why editing a V1 channel used to open a modal full of blank/garbage fields).
// TX Power is shown read-only: encodeV1Slot PRESERVES the power bits (their 4-state encoding is
// still ambiguous), so letting the user change it would be a control that silently does nothing.
// A number input that is a SINGLE grid cell (input + inline hint wrapped in one span, so the 4-col
// .form4 grid stays aligned — a bare sibling <span> would become its own cell and shift every field).
function numField(f: string, v: number, width: number, hint = ''): string {
  return `<span class="numcell"><input type="number" min="0" max="${f === 'contact' ? 16777215 : 255}" data-f="${f}" value="${v}" style="width:${width}px">${hint ? `<small class="muted">${hint}</small>` : ''}</span>`;
}

// HD2 V1 channel editor — laid out to mirror the OEM "Channel Information" dialog's grouping and
// field order: Digital/Analog Data (always on), Analog Data (greyed when digital), Digital Data
// (left column paired with the Encryption column), GPS. Every fieldRow control is ONE grid cell.
// HD2 V1 "Channel Information - N" dialog = 1:1 the OEM V1.10 form (layout, labels, option lists and greying from the
// running OEM CPS + its control dump, 2026-12-19). Two columns + a full-width bottom frame:
//   left  = [Digital/Analog Data] over [Digital Data]      right = [Analog Data] over [GPS]      bottom = [RX Group Lists]
// Greying = the OEM's: a Digital CH disables the whole Analog Data frame; an Analog CH disables Digital Data + RX Group
// Lists. Encryption Type / Key / Fixed key decryption are enabled only while Encryption is ticked.
const V1_CHTYPE: [number, string][] = [[0, 'Analog CH'], [1, 'Digital CH']];
// OEM TX Power list order: Low, Mid, High, 0.5W (stored codes 1, 2, 3, 0).
const V1_PWS_OEM: [number, string][] = [[1, 'Low'], [2, 'Mid'], [3, 'High'], [0, '0.5W']];
const V1_TOT_OEM: [number, string][] = [[0, 'Endless'], ...Array.from({ length: 40 }, (_, i) => [i + 1, String((i + 1) * 15)] as [number, string])];
const V1_GPSTIMING_OEM: [number, string][] = [[0, 'OFF'], ...Array.from({ length: 98 }, (_, i) => [i + 1, String((i + 1) * 10 + 20)] as [number, string])];
// V1 bandwidth: the codec's bwCode is 0 = narrow (12.5K), 1 = wide (25K) — NOT the V3 BWS list.
const V1_BWS: [number, string][] = [[0, '12.5K'], [1, '25K']];
const V1_ENC_TYPE_OEM: [number, string][] = [[1, 'Normal Mode'], [2, 'Enhanced Mode'], [3, 'Special Encryption']];
const V1_TXAUTH_DIG_OEM: [number, string][] = [[0, 'Prohibit TX'], [1, 'Always'], [2, 'Color Code'], [3, 'Channel free']];
// OEM tone list = one flat list: None, 62.5, 67.0 … 254.1, D023N … D754N, D023I … D754I (DCS adds 645).
const V1_CTCSS = [62.5, ...CTCSS_HZ];
const V1_DCS = [...DCS_CODES.slice(0, DCS_CODES.indexOf(632) + 1), 645, ...DCS_CODES.slice(DCS_CODES.indexOf(632) + 1)];
function v1ToneOptions(sel: Tone): string {
  const cur = toneValue(sel);
  const o: Array<[string, string]> = [['off', 'None'], ...V1_CTCSS.map((h): [string, string] => ['c' + h, h.toFixed(1)]),
    ...V1_DCS.map((d): [string, string] => ['n' + d, 'D' + String(d).padStart(3, '0') + 'N']), ...V1_DCS.map((d): [string, string] => ['i' + d, 'D' + String(d).padStart(3, '0') + 'I'])];
  if (!o.some(([v]) => v === cur)) o.push([cur, toneLabel(sel)]);
  return o.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${l}</option>`).join('');
}
// Kill Code / WakeUp Code: OEM list = None + the PRIVATE-call priority contacts (value = 1-based contact index).
function v1PrivateIdxSelect(field: string, cur: number): string {
  let o = `<option value="0"${cur === 0 ? ' selected' : ''}>None</option>`; let found = cur === 0;
  contacts.forEach((ct, i) => { if (ct.callType !== 1) return; const v = i + 1; if (v === cur) found = true; o += `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(ct.alias || `CALL${v}`)}</option>`; });
  if (!found) o += `<option value="${cur}" selected>CALL${cur}</option>`;
  return `<select data-f="${field}">${o}</select>`;
}
function v1ModalBody(c: Channel, chk: (f: string, v: boolean) => string): string {
  const x = c as any;
  const fam = x.encFamily ?? 0, encOn = fam !== 0, typeVal = encOn ? fam : 1;
  const keyCombined = typeVal === 3 ? ((x.aesVariant ?? 0) * 16 + (x.encKey ?? 0)) : (x.encKey ?? 0);
  const ctVal = x.contact ?? 0;
  const ctMode = ctVal === 0 ? 0 : (ctVal >= 100001 ? 1 : 2);
  const dis = (on: boolean) => on ? '' : ' disabled';
  const r = (label: string, ctl: string) => `<label>${esc(label)}</label>${ctl}`;
  const sigNum = Math.max(1, Math.min(128, (x.dtmfSignal ?? 0) + 1));
  return `<div class="v1ch">
    <div class="v1ch-col">
      <fieldset class="v1-oem-grp"><legend>Digital/Analog Data</legend><div class="v1ch-f">
        ${r('Channel Type:', `<select data-f="modeCode">${opts(V1_CHTYPE, c.modeCode)}</select>`)}${r('Channel Alias:', `<input type="text" maxlength="14" data-f="name" value="${esc(c.name)}">`)}
        ${r('TX Power:', `<select data-f="pwCode">${opts(V1_PWS_OEM, c.pwCode)}</select>`)}${r('RX Frequency:', `<input type="text" data-f="rxMHz" value="${c.rxMHz ? c.rxMHz.toFixed(5) : ''}">`)}
        ${r('Time Out Timer(s)', `<select data-f="tot">${opts(V1_TOT_OEM, x.tot ?? 0)}</select>`)}${r('TX Frequency:', `<input type="text" data-f="txMHz" value="${c.txMHz ? c.txMHz.toFixed(5) : ''}">`)}
        ${r('VOX Level:', `<select data-f="voxLevel">${opts(VOXLVL_OPTS, x.voxLevel || 1)}</select>`)}${r('VOX:', chk('voxEnable', x.voxEnable))}
        ${r('Scan Add:', chk('scanAdd', x.scanAdd))}<label>Default to Talkaround:</label><span></span>
        ${r('Channel Work Alone:', chk('workAlone', x.workAlone))}<span></span><span></span>
      </div></fieldset>
      <fieldset class="v1-oem-grp" data-only="1"><legend>Digital Data</legend><div class="v1ch-f">
        ${r('Work Mode:', `<select data-f="dmrMode">${opts(V1_WORKMODE, x.dmrMode ?? 0)}</select>`)}${r('Encryption:', chk('enc', encOn))}
        ${r('Slot:', `<select data-f="slot">${opts([[0, 'Slot1'], [1, 'Slot2']], c.slot)}</select>`)}${r('Encryption Type:', `<select data-f="encType" data-encdep${dis(encOn)}>${opts(V1_ENC_TYPE_OEM, typeVal)}</select>`)}
        ${r('ID Setting:', v1IdSettingSelect(x.idSetting ?? 0))}${r('Encryption Key:', `<select data-f="encKeyCombined" data-encdep${dis(encOn)}>${opts(v1EncKeyOpts(typeVal), keyCombined)}</select>`)}
        ${r('Colour Code:', `<select data-f="colorCode">${optHtml(CC_OPTS, c.colorCode)}</select>`)}${r('Fixed key decryption:', `<span><input type="checkbox" data-f="fixedKeyDec" data-encdep${x.fixedKeyDec ? ' checked' : ''}${dis(encOn)}></span>`)}
        ${r('TX Authority:', `<select data-f="txAuthDigital">${opts(V1_TXAUTH_DIG_OEM, x.txAuthDigital ?? 1)}</select>`)}${r('Rx all CC:', chk('promiscuous', x.promiscuous))}
        ${r('Kill Code:', v1PrivateIdxSelect('killCode', x.killCode ?? 0))}${r('RX all private call:', chk('rxAllPc', x.rxAllPc))}
        ${r('WakeUp Code:', v1PrivateIdxSelect('wakeCode', x.wakeCode ?? 0))}${r('Promiscuous', chk('promiscuousMode', x.promiscuousMode))}
        ${r('RX Group Lists:', `<select><option>Custom</option></select>`)}${r('Contacts:', `<select data-f="contactMode">${opts(V1_CONTACT_MODE, ctMode)}</select>`)}
        <span></span><span></span><span></span><span class="v1ch-ct">
          <select data-f="contactPriority"${ctMode === 1 ? '' : ' hidden'}>${v1PriorityOpts(ctMode === 1 ? ctVal : 0)}</select>
          <input type="text" data-f="contactAddrBook" value="${ctMode === 2 ? ctVal : 1}"${ctMode === 2 ? '' : ' hidden'}>
          <select disabled${ctMode === 0 ? '' : ' hidden'} data-ctnone><option></option></select></span>
      </div></fieldset>
    </div>
    <div class="v1ch-col">
      <fieldset class="v1-oem-grp" data-only="0"><legend>Analog Data</legend><div class="v1ch-f1">
        ${r('Bandwidth:', `<select data-f="bwCode">${opts(V1_BWS, c.bwCode)}</select>`)}
        ${r('Dec QT/DQT:', `<select data-f="rxTone">${v1ToneOptions(c.rxTone)}</select>`)}
        ${r('Enc QT/DQT:', `<select data-f="txTone">${v1ToneOptions(c.txTone)}</select>`)}
        ${r('TX Authority:', `<select data-f="txAuthority">${opts(V1_TXAUTH_ANA, x.txAuthority ?? 0)}</select>`)}
        ${r('Relay:', chk('relay', x.relay))}
        ${r('PTT ID', `<select data-f="pttId">${opts(V1_PTTID, x.pttId ?? 0)}</select>`)}
        ${r('Opt.Signal:', `<select data-f="optSigMode">${opts(V1_OPTSIG, x.dtmfEnable ? 1 : 0)}</select>`)}
        ${r('Opt.Signal:', `<select data-f="dtmfSignalNum">${Array.from({ length: 128 }, (_, k) => `<option value="${k + 1}"${k + 1 === sigNum ? ' selected' : ''}>${k + 1}</option>`).join('')}</select>`)}
      </div></fieldset>
      <fieldset class="v1-oem-grp"><legend>GPS</legend><div class="v1ch-f1">
        ${r('GPS:', chk('gpsEnable', x.gpsEnable))}
        ${r('Receive GPS Info:', chk('rxGpsInfo', x.rxGpsInfo))}
        ${r('Send GPS Info:', chk('txGps', x.txGps))}
        ${r('GPS Timing Report(s)', `<select data-f="gpsTiming">${opts(V1_GPSTIMING_OEM, x.gpsTiming ?? 0)}</select>`)}
        ${r('GPS Timing Report TX Contacts:', v1ContactIdxSelect('gpsContact', x.gpsContact ?? 0))}
      </div></fieldset>
    </div>
    ${v1RxGroupPanel(x)}
  </div>`;
}
// HD2 V3 "Channel Edit" = 1:1 the OEM RetevisCps dialog (captured from the real UI + decompiled HD2 Channel page, 2026-12-19):
// Common (row pairs) · Digital Section OR Analog Section (only the active one) · GPS. OEM lists: Emergency System OFF=255 +
// alarm names, DTMF System OFF=15 + DTMF names, Rx Group OFF=0 + list aliases (1-based), Encryption Key = "<Type>-n".
const V3_ENC_PREFIX: Record<number, string> = { 1: 'Normal', 2: 'ARC4', 3: 'AES128', 4: 'AES256' };
// OEM Remote Kill / Remote Wake Contact: None + the PRIVATE-call priority contacts only (PriorityList.FindAll Type==1), label = alias.
function v3PrivateSelect(field: string, cur: number): string {
  let o = `<option value="-1"${cur < 0 ? ' selected' : ''}>None</option>`; let found = cur < 0;
  contacts.forEach((ct, i) => { if (ct.callType !== 1) return; if (i === cur) found = true; o += `<option value="${i}"${i === cur ? ' selected' : ''}>${esc(ct.alias)}</option>`; });
  if (!found) o += `<option value="${cur}" selected>${esc(contacts[cur]?.alias ?? String(cur))}</option>`;
  return `<select data-f="${field}">${o}</select>`;
}
function v3ToneOptions(sel: Tone): string { return v1ToneOptions(sel).replace('>None<', '>OFF<'); }
function v3ModalBody(c: Channel, chk: (f: string, v: boolean) => string): string {
  const x = c as any;
  const sel = (f: string, list: [number, string][], v: number, extra = '') => `<select data-f="${f}"${extra}>${opts(list, v)}</select>`;
  const r = (lab: string, ctl: string) => `<label>${esc(lab)}</label>${ctl}`;
  const emer: [number, string][] = [[255, 'OFF'], ...alarms.map((a, i): [number, string] => [i, (a as any).name || `emg${i + 1}`])];
  const dsys: [number, string][] = [[15, 'OFF'], ...dtmf.map((d, i): [number, string] => [i, (d as any).name || `System${i + 1}`])];
  const rxg: [number, string][] = [[0, 'OFF'], ...rxGroups.map((g, i): [number, string] => [i + 1, g.name])];
  const encOn = !!c.encrypt;
  const ekeys: [number, string][] = Array.from({ length: 16 }, (_, k): [number, string] => [k, `${V3_ENC_PREFIX[c.encryptType] ?? 'Normal'}-${k + 1}`]);
  const ctType = c.txContactValid ? c.txContactType : 255;
  return `<div class="v3ch">
    <fieldset class="v1-oem-grp"><legend>Common</legend><div class="v3form">
      ${r('Channel Type', sel('modeCode', [[0, 'Analog'], [1, 'Digital']], c.modeCode))}${r('Channel Name', `<input type="text" maxlength="12" data-f="name" value="${esc(c.name)}"${c.num > 3000 ? ' disabled' : ''}>`)}
      ${r('TX Power', sel('pwCode', PWS, c.pwCode, x.powerFixed ? ' disabled' : ''))}${r('Rx Freq[MHz]', `<input type="text" data-f="rxMHz" value="${c.rxMHz ? c.rxMHz.toFixed(5) : ''}">`)}
      ${r('TOT[s]', `<select data-f="tot">${optHtml(TOT_OPTS, c.tot)}</select>`)}${r('Tx Freq[MHz]', `<input type="text" data-f="txMHz" value="${c.txMHz ? c.txMHz.toFixed(5) : ''}">`)}
      ${r('Vox Level', `<select data-f="voxLevel">${optHtml(V3_VOXLVL_OPTS, c.voxLevel)}</select>`)}${r('VOX Switch', chk('vox', c.vox))}
      ${r('Talkaround & Reversal', sel('talkaround', TALKAROUND, c.talkaround))}${r('Channel Work Alone', chk('loneWorker', c.loneWorker))}
      ${r('Emergency System', sel('emergencySystem', emer, x.emergencySystem ?? 255))}${c.num > 3000 ? r('VFO Step Freq', sel('freqStep', HD2_STEP, c.freqStep)) : '<span></span><span></span>'}
    </div></fieldset>
    <fieldset class="v1-oem-grp" data-only="1"><legend>Digital Section</legend><div class="v3form">
      ${r('DMR Mode', sel('dmrMode', DMR_MODES, c.dmrMode))}${r('Encryption', chk('encrypt', encOn))}
      ${r('Time Slot', sel('slot', [[0, 'Slot 1'], [1, 'Slot 2']], c.slot))}${r('Encryption Type', sel('encryptType', ENCTYPES, c.encryptType, ` data-encdep${encOn ? '' : ' disabled'}`))}
      ${r('Radio ID', idSelect('radioId', c.radioId, radioIds, false))}${r('Encryption Key', sel('encryptKey', ekeys, c.encryptKey, ` data-encdep${encOn ? '' : ' disabled'}`))}
      ${r('Color Code', `<select data-f="colorCode">${optHtml(CC_OPTS, c.colorCode)}</select>`)}${r('Receive All Color Codes', chk('rxAllColorCode', c.rxAllColorCode))}
      ${r('TX Admit', sel('admit', ADMITS, c.admit))}${r('Receive All Private Call', chk('rxAllPrivateCall', c.rxAllPrivateCall))}
      ${r('Remote Kill Contact', v3PrivateSelect('stunContact', c.stunContact))}${r('Enable Promiscuous Mode', chk('mixedMode', c.mixedMode))}
      ${r('Remote Wake Contact', v3PrivateSelect('wakeContact', c.wakeContact))}${r('TX Contact Name Type', sel('txContactNameType', [[255, 'None'], [0, 'Priority Contacts'], [1, 'Address Book Contacts']], ctType))}
      ${r('Rx Group', idSelect('rxGroup', c.rxGroup, rxGroups, true).replace('>None<', '>OFF<'))}<span></span><span class="v3txc"${ctType === 255 ? ' hidden' : ''}>${contactSelect(c)}</span>
    </div></fieldset>
    <fieldset class="v1-oem-grp" data-only="0"><legend>Analog Section</legend><div class="v3form">
      ${r('Band Width', sel('bwCode', BWS, c.bwCode))}${r('Optional Signal', sel('dtmfEnableSel', [[0, 'None'], [1, 'DTMF']], x.dtmfEnable ? 1 : 0))}
      ${r('RX CTCSS/DCS', `<select data-f="rxTone">${v3ToneOptions(c.rxTone)}</select>`)}${r('DTMF System', sel('dtmfSystem', dsys, x.dtmfSystem ?? 15))}
      ${r('TX CTCSS/DCS', `<select data-f="txTone">${v3ToneOptions(c.txTone)}</select>`)}${r('Tx Permission', sel('admit', ADMITS_ANA, c.admit))}
    </div></fieldset>
    <fieldset class="v1-oem-grp"><legend>GPS</legend><div class="v3form">
      ${r('GPS', chk('gpsEnable', c.gpsEnable))}${r('GPS TX Contact', contactRefSelect('gpsContact', c.gpsContact).replace('— none —', 'None'))}
      ${r('Tx GPS', chk('txGps', c.txGps))}${r('Tx Interval', sel('gpsInterval', GPS_INTERVAL, c.gpsInterval))}
      ${r('Rx GPS', chk('rxGps', c.rxGps))}<span></span><span></span>
    </div></fieldset>
  </div>`;
}
// ---- DM-32 channel editor (matches the stock CPS Channel Information screen) ----
const DM32_CH_MODES: [number, string][] = [[0, 'Analog'], [1, 'Digital'], [2, 'Fixed Analog'], [3, 'Fixed Digital']];
// [ChannelAprsReport] — HW-confirmed 2026-12-01: "Digital" stores as 1 (was mislabeled Analog). Matches OEM resource (0 Off/1 Digital/2 Analog).
const DM32_APRSMODE: [number, string][] = [[0, 'Off'], [1, 'Digital']];   // OEM dialog offers only Off|Digital on this model
// APRS Report Channel 1-8, stored 0-indexed (0-7). HW-captured 2026-12-01 (ch16 set to 8 → rec+0x20 = 7).
const DM32_APRS_REPORT_CH: [number, string][] = [[0, '1'], [1, '2'], [2, '3'], [3, '4'], [4, '5'], [5, '6'], [6, '7'], [7, '8']];
// OEM RX Squelch Mode = rec 0x26 bits 4-5, value = OEM index (OEM-saved-file diff 2026-12-20: 0x00/0x10/0x20/0x30).
const DM32_RXSQ: [number, string][] = [[0, 'Carrier/CTC'], [1, 'Optional Signaling'], [2, 'CTC & Optional Signaling'], [3, 'CTC | Optional Signaling']];
const DM32_SIGNAL: [number, string][] = [[0, 'None'], [1, 'DTMF'], [2, 'Two Tone'], [3, 'Five Tone'], [4, 'BDC1200']];
const DM32_PTTID: [number, string][] = [[0, 'OFF'], [1, 'BOT'], [2, 'EOT'], [3, 'BOTH']];   // OEM dialog
const DM32_TXADMIT: [number, string][] = [[0, 'Allow TX'], [1, 'Channel Idle'], [2, 'Match CTC'], [3, 'Non Match CTC']];   // OEM analog list
const DM32_TXADMIT_DIG: [number, string][] = [[0, 'Always'], [1, 'Channel Idle'], [2, 'Color Code Idle']];   // OEM list on a digital channel
function dm32ModalBody(c: any, chk: (f: string, v: boolean) => string): string {
  const sel = (f: string, o: [number, string][], v: any) => `<select data-f="${f}">${opts(o, v)}</select>`;
  // dropdowns built from the loaded codeplug, matching the CPS "None / name" lists
  const noneList = (names: Array<Record<string, unknown>>, fallback: string): [number, string][] => [[0, 'None'], ...names.map((n: any, i) => [i + 1, String(n.name || n.alias || `${fallback} ${i + 1}`)] as [number, string])];
  const nameList = (names: string[], fallback: string): [number, string][] => [[0, 'None'], ...names.map((n, i) => [i + 1, n || `${fallback} ${i + 1}`] as [number, string])];
  const scanOpts = noneList(scans as any, 'Scan');
  const rxgOpts = noneList(rxGroups as any, 'RX Grp');
  const emergOpts = nameList(dm32EmergNames, 'Emer');
  const encOpts = nameList(dm32EncryptNames, 'Encrypt');
  const sqOpts: [number, string][] = Array.from({ length: 10 }, (_, i) => [i, String(i)]);
  const dmrIdOpts: [number, string][] = (radioIds as any[]).length ? (radioIds as any[]).map((r, i) => [i, String(r.alias || `Radio ${i + 1}`)] as [number, string]) : [[0, 'Radio 1']];
  const dmrIdVal = (c.dmDmrId === 0xff || c.dmDmrId == null) ? 0 : c.dmDmrId;   // 0xff = default (Radio 1)
  const pending = (label: string, cur: string) => `<select disabled title="Needs one CPS capture to map — coming"><option>${esc(cur)}</option></select>`;
  return `
    <div class="sec">Channel</div>
    <div class="form4">
      ${fieldRow('Channel Name', `<input type="text" maxlength="16" data-f="name" value="${esc(c.name)}">`)}
      ${fieldRow('Channel Type', sel('dmMode', DM32_CH_MODES, c.dmMode))}
      ${fieldRow('RX Frequency (MHz)', `<input type="number" step="0.00001" data-f="rxMHz" value="${c.rxMHz || ''}">`)}
      ${fieldRow('TX Frequency (MHz)', `<input type="number" step="0.00001" data-f="txMHz" value="${c.txMHz || ''}">`)}
      ${fieldRow('TX Power', sel('pwCode', DM32_PWS, c.pwCode))}
      ${fieldRow('Band Width', sel('bwCode', DM32_BWS, c.bwCode))}
      ${fieldRow('Scan List', sel('dmScanListId', scanOpts, c.dmScanListId))}
      ${fieldRow('TX Admit', sel('dmTxAdmit', (c.dmMode === 1 || c.dmMode === 3) ? DM32_TXADMIT_DIG : DM32_TXADMIT, c.dmTxAdmit))}
      ${fieldRow('Emergency System', sel('dmEmergSys', emergOpts, c.dmEmergSys))}
      ${fieldRow('Squelch Level', sel('dmSquelch', sqOpts, c.dmSquelch))}
      ${fieldRow('APRS Report Mode', sel('dmAprsMode', DM32_APRSMODE, c.dmAprsMode))}
      ${fieldRow('Auto Scan', chk('scanAdd', c.scanAdd))}
      ${fieldRow('Forbid TX', chk('dmForbidTX', c.dmForbidTX))}
      ${fieldRow('Forbid Talkaround', chk('dmForbidTalkaround', c.dmForbidTalkaround))}
      ${fieldRow('Lone Work', chk('dmLoneWorker', c.dmLoneWorker))}
      ${fieldRow('APRS Receive', chk('dmAprsReceive', c.dmAprsReceive))}
      ${fieldRow('Emergency Indicator', chk('dmEmergInd', c.dmEmergInd))}
      ${fieldRow('Emergency Ack', chk('dmEmergAck', c.dmEmergAck))}
    </div>
    <div class="sec" data-only="1">Digital (DMR)</div>
    <div class="form4" data-only="1">
      ${fieldRow('TX Contact', contactSelect(c))}
      ${fieldRow('RX Group List', sel('dmRxGroupId', rxgOpts, c.dmRxGroupId))}
      ${fieldRow('Color Code', `<select data-f="colorCode">${optHtml(CC_OPTS, c.colorCode)}</select>`)}
      ${fieldRow('Slot Operation', sel('slot', SLOTS, c.slot))}
      ${fieldRow('DMR ID', sel('dmDmrId', dmrIdOpts, dmrIdVal))}
      ${fieldRow('APRS Report Channel', sel('dmAprsReportCh', DM32_APRS_REPORT_CH, c.dmAprsReportCh))}
      ${fieldRow('Encryption', chk('dmEncryption', c.dmEncryption))}
      ${fieldRow('Encryption ID', sel('dmEncId', encOpts, c.dmEncId))}
      ${fieldRow('TDMA Direct Mode', chk('dmTdmaDirect', c.dmTdmaDirect))}
      ${fieldRow('Private Confirm', chk('dmPrivateConfirm', c.dmPrivateConfirm))}
      ${fieldRow('Short Data Confirm', chk('dmShortData', c.dmShortData))}
    </div>
    <div class="sec" data-only="0">Analog (FM)</div>
    <div class="form4" data-only="0">
      ${fieldRow('CTC/DCS Decode', `<select data-f="rxTone">${toneOptions(c.rxTone, 'None')}</select>`)}
      ${fieldRow('CTC/DCS Encode', `<select data-f="txTone">${toneOptions(c.txTone, 'None')}</select>`)}
      ${fieldRow('RX Squelch Mode', sel('dmRxSqMode', DM32_RXSQ, c.dmRxSqMode))}
      ${fieldRow('Signaling Type', sel('dmSignaling', DM32_SIGNAL, c.dmSignaling))}
      ${fieldRow('PTT ID', sel('dmPttIdType', DM32_PTTID, c.dmPttIdType))}
      ${fieldRow('VOX Function', chk('dmVox', c.dmVox))}
      ${fieldRow('Scramble', chk('dmScramble', c.dmScramble))}
      ${fieldRow('Compander', chk('dmCompander', c.dmCompander))}
      ${fieldRow('PTT ID Display', chk('dmPttIdDisplay', c.dmPttIdDisplay))}
    </div>`;
}

// ---- VFO A / VFO B inline editor (the CPS VFO screen = the Channel editor, minus Name, plus 3 VFO fields) ----
const DM32_STEP: [number, string][] = [[0, '2.5K'], [1, '5K'], [2, '6.25K'], [3, '10K'], [4, '12.5K'], [5, '25K'], [6, '50K'], [7, '100K']];
const DM32_SHIFTDIR: [number, string][] = [[0, 'None'], [1, '+'], [2, '-']];
let dm32VfoDraftA: any = null;
let dm32VfoDraftB: any = null;
let vfoDirty = false;
let vfoModalWhich: 'A' | 'B' | null = null;
function vfoToDraft(v: any) {
  return {
    name: '', rxMHz: v.rxMHz, txMHz: v.txMHz, dmMode: v.mode, pwCode: v.power, bwCode: v.wide ? 1 : 0,
    dmScanListId: v.scanListId, dmTxAdmit: v.txAdmit, dmEmergSys: v.emergencySystem, dmSquelch: v.squelch, dmAprsMode: v.aprsMode,
    dmForbidTX: v.rxOnly, dmForbidTalkaround: v.forbidTalkaround, dmLoneWorker: v.loneWorker, dmAprsReceive: v.aprsReceive,
    dmEmergInd: v.emergencyIndicator, dmEmergAck: v.emergencyAck,
    txContact: Math.max(0, dm32ContactIdxOfLink(v.txContact ?? 0)), txContactValid: dm32ContactIdxOfLink(v.txContact ?? 0) >= 0,
    dmRxGroupId: v.rxGroupId, colorCode: v.colorCode, slot: v.slot2 ? 1 : 0, dmDmrId: v.dmrId,
    dmEncryption: v.encryption, dmEncId: v.encryptionId, dmTdmaDirect: v.tdmaDirect, dmPrivateConfirm: v.privateConfirm, dmShortData: v.shortDataConfirm,
    rxTone: v.rxTone, txTone: v.txTone, dmRxSqMode: v.rxSquelchMode, dmSignaling: v.signalingType, dmPttIdType: v.pttIdType, dmPttIdDisplay: v.pttIdDisplay,
    vfoStep: v.stepFreq, vfoShift: v.freqShiftDir, vfoOffset: v.freqOffsetMHz,
  };
}
function dm32VfoBody(c: any): string {
  const sel = (f: string, o: [number, string][], v: any) => `<select data-f="${f}">${opts(o, v)}</select>`;
  const chk = (f: string, v: boolean) => `<span><input type="checkbox" data-f="${f}"${v ? ' checked' : ''}></span>`;
  const noneList = (names: Array<Record<string, unknown>>, fb: string): [number, string][] => [[0, 'None'], ...names.map((n: any, i) => [i + 1, String(n.name || n.alias || `${fb} ${i + 1}`)] as [number, string])];
  const nameList = (names: string[], fb: string): [number, string][] => [[0, 'None'], ...names.map((n, i) => [i + 1, n || `${fb} ${i + 1}`] as [number, string])];
  const scanOpts = noneList(scans as any, 'Scan'), rxgOpts = noneList(rxGroups as any, 'RX Grp');
  const emergOpts = nameList(dm32EmergNames, 'Emer'), encOpts = nameList(dm32EncryptNames, 'Encrypt');
  const sqOpts: [number, string][] = Array.from({ length: 10 }, (_, i) => [i, String(i)]);
  const dmrIdOpts: [number, string][] = (radioIds as any[]).length ? (radioIds as any[]).map((r, i) => [i, String(r.alias || `Radio ${i + 1}`)] as [number, string]) : [[0, 'Radio 1']];
  const dmrIdVal = (c.dmDmrId === 0xff || c.dmDmrId == null) ? 0 : c.dmDmrId;
  return `
    <div class="form4">
      ${fieldRow('RX Frequency (MHz)', `<input type="number" step="0.00001" data-f="rxMHz" value="${c.rxMHz || ''}">`)}
      ${fieldRow('TX Frequency (MHz)', `<input type="number" step="0.00001" data-f="txMHz" value="${c.txMHz || ''}">`)}
      ${fieldRow('Channel Type', sel('dmMode', DM32_CH_MODES, c.dmMode))}
      ${fieldRow('TX Power', sel('pwCode', DM32_PWS, c.pwCode))}
      ${fieldRow('Band Width', sel('bwCode', DM32_BWS, c.bwCode))}
      ${fieldRow('Scan List', sel('dmScanListId', scanOpts, c.dmScanListId))}
      ${fieldRow('TX Admit', sel('dmTxAdmit', (c.dmMode === 1 || c.dmMode === 3) ? DM32_TXADMIT_DIG : DM32_TXADMIT, c.dmTxAdmit))}
      ${fieldRow('Emergency System', sel('dmEmergSys', emergOpts, c.dmEmergSys))}
      ${fieldRow('Squelch Level', sel('dmSquelch', sqOpts, c.dmSquelch))}
      ${fieldRow('APRS Report Mode', sel('dmAprsMode', DM32_APRSMODE, c.dmAprsMode))}
      ${fieldRow('Step Freq', sel('vfoStep', DM32_STEP, c.vfoStep))}
      ${fieldRow('Freq Shift Direction', sel('vfoShift', DM32_SHIFTDIR, c.vfoShift ?? 0))}
      ${fieldRow('Frequency Offset (MHz)', `<input type="number" step="0.001" data-f="vfoOffset" value="${c.vfoOffset ?? 0}">`)}
      ${fieldRow('', '<span></span>')}
      ${fieldRow('Forbid TX', chk('dmForbidTX', c.dmForbidTX))}
      ${fieldRow('Forbid Talkaround', chk('dmForbidTalkaround', c.dmForbidTalkaround))}
      ${fieldRow('Lone Work', chk('dmLoneWorker', c.dmLoneWorker))}
      ${fieldRow('APRS Receive', chk('dmAprsReceive', c.dmAprsReceive))}
      ${fieldRow('Emergency Indicator', chk('dmEmergInd', c.dmEmergInd))}
      ${fieldRow('Emergency Ack', chk('dmEmergAck', c.dmEmergAck))}
    </div>
    <div class="sec" data-only="1">Digital (DMR)</div>
    <div class="form4" data-only="1">
      ${fieldRow('TX Contact', contactSelect(c))}
      ${fieldRow('RX Group List', sel('dmRxGroupId', rxgOpts, c.dmRxGroupId))}
      ${fieldRow('Color Code', `<select data-f="colorCode">${optHtml(CC_OPTS, c.colorCode)}</select>`)}
      ${fieldRow('Slot Operation', sel('slot', SLOTS, c.slot))}
      ${fieldRow('DMR ID', sel('dmDmrId', dmrIdOpts, dmrIdVal))}
      ${fieldRow('Encryption', chk('dmEncryption', c.dmEncryption))}
      ${fieldRow('Encryption ID', sel('dmEncId', encOpts, c.dmEncId))}
      ${fieldRow('TDMA Direct Mode', chk('dmTdmaDirect', c.dmTdmaDirect))}
      ${fieldRow('Private Confirm', chk('dmPrivateConfirm', c.dmPrivateConfirm))}
      ${fieldRow('Short Data Confirm', chk('dmShortData', c.dmShortData))}
    </div>
    <div class="sec" data-only="0">Analog (FM)</div>
    <div class="form4" data-only="0">
      ${fieldRow('CTC/DCS Decode', `<select data-f="rxTone">${toneOptions(c.rxTone, 'None')}</select>`)}
      ${fieldRow('CTC/DCS Encode', `<select data-f="txTone">${toneOptions(c.txTone, 'None')}</select>`)}
      ${fieldRow('RX Squelch Mode', sel('dmRxSqMode', DM32_RXSQ, c.dmRxSqMode))}
      ${fieldRow('Signaling Type', sel('dmSignaling', DM32_SIGNAL, c.dmSignaling))}
      ${fieldRow('PTT ID', sel('dmPttIdType', DM32_PTTID, c.dmPttIdType))}
      ${fieldRow('PTT ID Display', chk('dmPttIdDisplay', c.dmPttIdDisplay))}
      ${fieldRow('Scramble', chk('dmScramble', c.dmScramble))}
      ${fieldRow('Compander', chk('dmCompander', c.dmCompander))}
      ${fieldRow('VOX', chk('dmVox', c.dmVox))}
    </div>`;
}
function applyVfoMode(host: HTMLElement, mode: number) {
  const digital = mode === 1 || mode === 3;
  host.querySelectorAll<HTMLElement>('[data-only="1"]').forEach((e) => { e.style.opacity = digital ? '1' : '.4'; e.style.pointerEvents = digital ? '' : 'none'; });
  host.querySelectorAll<HTMLElement>('[data-only="0"]').forEach((e) => { e.style.opacity = digital ? '.4' : '1'; e.style.pointerEvents = digital ? 'none' : ''; });
}
// Draft (renderer field names) -> DM32Vfo (codec field names) for write-back / save.
function draftToVfo(d: any, num: number) {
  return {
    num, name: '', rxMHz: d.rxMHz, txMHz: d.txMHz, txNone: false,
    mode: d.dmMode, power: d.pwCode, wide: d.bwCode === 1, rxOnly: !!d.dmForbidTX, scanAdd: false,
    rxTone: d.rxTone, txTone: d.txTone, colorCode: d.colorCode, slot2: d.slot === 1,
    rxGroupId: d.dmRxGroupId ?? 0, squelch: d.dmSquelch ?? 0, txContact: dm32LinkOfContactIdx(d.txContact, !!d.txContactValid),
    loneWorker: !!d.dmLoneWorker, scanListId: d.dmScanListId ?? 0, forbidTalkaround: !!d.dmForbidTalkaround,
    txAdmit: d.dmTxAdmit ?? 0, aprsReceive: !!d.dmAprsReceive, aprsMode: d.dmAprsMode ?? 0,
    emergencyIndicator: !!d.dmEmergInd, emergencyAck: !!d.dmEmergAck, emergencySystem: d.dmEmergSys ?? 0,
    encryption: !!d.dmEncryption, shortDataConfirm: !!d.dmShortData, tdmaDirect: !!d.dmTdmaDirect, privateConfirm: !!d.dmPrivateConfirm,
    rxSquelchMode: d.dmRxSqMode ?? 0, pttIdDisplay: !!d.dmPttIdDisplay, signalingType: d.dmSignaling ?? 0, pttIdType: d.dmPttIdType ?? 0,
    encryptionId: d.dmEncId ?? 0, dmrId: d.dmDmrId ?? 0, stepFreq: d.vfoStep ?? 0, freqShiftDir: d.vfoShift ?? 0, freqOffsetMHz: d.vfoOffset ?? 0,
  };
}
// The VFO screen shows a single row (like the CPS); double-click opens the editor as a modal dialog.
function renderDM32Vfo(which: 'A' | 'B') {
  const host = document.getElementById(which === 'A' ? 'dmVfoA' : 'dmVfoB');
  if (!host) return;
  const d = which === 'A' ? dm32VfoDraftA : dm32VfoDraftB;
  if (!d) { host.innerHTML = '<p class="muted">Select the DM-32 or open a codeplug to edit the VFO.</p>'; return; }
  host.innerHTML = `<table class="grid"><thead><tr><th>No.</th><th>RX Frequency</th><th>TX Frequency</th><th>Channel Type</th><th>TX Power</th><th>Band Width</th></tr></thead>
    <tbody><tr class="vforow" title="Double-click to edit"><td class="num">VFO ${which}</td><td>${(d.rxMHz || 0).toFixed(5)}</td><td>${(d.txMHz || 0).toFixed(5)}</td><td>${esc(label(DM32_CH_MODES, d.dmMode))}</td><td>${esc(label(DM32_PWS, d.pwCode))}</td><td>${esc(label(DM32_BWS, d.bwCode))}</td></tr></tbody></table>
    <p class="muted" style="font-size:12px;margin-top:6px">Double-click the row to edit VFO ${which}.</p>`;
  host.querySelector('.vforow')!.addEventListener('dblclick', () => openVfoModal(which));
}
// Open the VFO editor in the shared channel modal (same dialog pattern as the CPS).
function openVfoModal(which: 'A' | 'B') {
  const src = which === 'A' ? dm32VfoDraftA : dm32VfoDraftB;
  if (!src) return;
  vfoModalWhich = which;
  draft = JSON.parse(JSON.stringify(src));
  $('mTitle').textContent = `VFO ${which}`;
  $('mBody').innerHTML = dm32VfoBody(draft);
  const body = $('mBody');
  applyVfoMode(body, (draft as any).dmMode);
  body.querySelectorAll<HTMLElement>('[data-f]').forEach((el) => {
    el.addEventListener('input', () => {
      const f = el.getAttribute('data-f')!;
      const input = el as HTMLInputElement;
      let val: any;
      if (input.type === 'checkbox') val = input.checked;
      else if (f === 'rxTone' || f === 'txTone') val = parseTone(input.value);
      else if (f === 'rxMHz' || f === 'txMHz' || f === 'vfoOffset') val = parseFloat(input.value) || 0;
      else val = Number(input.value);
      (draft as any)[f] = val;
      if (f === 'dmMode') applyVfoMode(body, (draft as any).dmMode);
    });
  });
  $<HTMLButtonElement>('mPrev').disabled = true;
  $<HTMLButtonElement>('mNext').disabled = true;
  $('chModal').classList.add('show');
}

// Anytone D878UVII+ / GD-AT10G channel editor — fields match the anytone write mapping (name, rx/tx,
// modeCode, pwCode, bwCode, rxTone/txTone, colorCode, slot, txContact, scanAdd).
const ANY_ADMIT: [number, string][] = [[0, 'Always'], [1, 'ChannelFree'], [2, 'Different Color Code'], [3, 'Same Color Code']];   // digital "TX Permit" (OEM CSV probe)
const ANY_BUSYLOCK: [number, string][] = [[0, 'Off'], [1, 'Different CDT'], [2, 'Channel Free']];   // analog "Busy Lock" (OEM CSV probe: 1 Different CDT, 2 Channel Free)
const ANY_DMRMODE_OEM: [number, string][] = [[0, 'DMO/simplex'], [1, 'Repeater'], [2, 'DCDM/Double Slot'], [3, 'DCDM TS split']];   // OEM DMR MODE dropdown (Default Channel Information)
const ANY_DMRMODE: [number, string][] = [[0, 'Simplex'], [1, 'Positive (+)'], [2, 'Negative (−)']];
const ANY_SQUELCH: [number, string][] = [[0, 'Carrier'], [1, 'CTCSS/DCS']];
const ANY_OPTSIG: [number, string][] = [[0, 'Off'], [1, 'DTMF'], [2, '2Tone'], [3, '5Tone']];
const ANY_PTTID: [number, string][] = [[0, 'Off'], [1, 'Start (BOT)'], [2, 'End (EOT)'], [3, 'Both']];
function anytoneModalBody(c: any, chk: (f: string, v: boolean) => string): string {
  // GD-AT10G CPS channel = its Channel.CSV columns: no separate TX Color Code, no Extend Encryption (ex_emg_kind), no ARC4 key (GD export 2026-12-21)
  const anyGdCh = currentRadioModel() === 'gdat10g';
  const sel = (f: string, o: [number, string][], v: any) => `<select data-f="${f}">${opts(o, v)}</select>`;
  const numIn = (f: string, v: any, max = 255) => `<input type="number" min="0" max="${max}" data-f="${f}" value="${v ?? 0}" style="width:80px">`;
  // contacts by key (slot) — slot 0 is a real contact (the OEM default for a new channel); 'None' only for a stored 0xFFFF
  const ctOpts: [number, string][] = [...(c.txContact === 0xffff || c.txContact == null ? [[0xffff, 'None'] as [number, string]] : []), ...(contacts as any[]).map((ct: any) => [anyKey(ct), String(ct.alias || 'Contact')] as [number, string])];
  const ridOpts: [number, string][] = (radioIds as any[]).length ? (radioIds as any[]).map((r: any, i) => [anyKey(r), String(r.alias || r.name || `Radio ${i + 1}`)] as [number, string]) : [[0, 'Radio 1']];
  const rgOpts: [number, string][] = [[0xff, 'None'], ...(rxGroups as any[]).map((g: any, i) => [anyKey(g), String(g.name || `RX Grp ${i + 1}`)] as [number, string])];
  return `
    <div class="sec">Common</div>
    <div class="form4">
      ${fieldRow('Channel Name', `<input type="text" maxlength="16" data-f="name" value="${esc(c.name)}">`)}
      ${fieldRow('Channel Type', sel('modeCode', ANY_MODES, c.modeCode))}
      ${fieldRow('Receive Frequency', `<input type="number" step="0.00001" data-f="rxMHz" value="${c.rxMHz || ''}">`)}
      ${fieldRow('Transmit Frequency', `<input type="number" step="0.00001" data-f="txMHz" value="${c.txMHz || ''}">`)}
      ${fieldRow('Correct Frequency[Hz]', `<input type="number" step="10" data-f="freqCorrection" value="${c.freqCorrection ?? 0}" style="width:90px">`)}
      ${fieldRow('Transmit Power', sel('pwCode', ANY_PWS, c.pwCode))}
      ${fieldRow('Band Width', sel('bwCode', ANY_BWS, c.bwCode))}
      ${Number(c.modeCode ?? 0) === 0 ? fieldRow('Busy Lock', sel('admit', ANY_BUSYLOCK, c.admit)) : fieldRow('TX Permit', sel('admit', ANY_ADMIT, c.admit))}
      ${fieldRow('DMR MODE', sel('dmrMode', ANY_DMRMODE_OEM, c.dmrMode ?? 0))}
      ${fieldRow('PTT Prohibit', chk('rxOnly', c.rxOnly))}
      ${fieldRow('Talk Around(Simplex)', chk('talkaround', c.talkaround))}
      ${fieldRow('Work Alone', chk('workAlone', c.workAlone))}
      ${fieldRow('Reverse', chk('reverse', c.reverse))}
      ${fieldRow('Auto Scan', chk('autoScan', c.autoScan))}
      ${fieldRow('Scan List', sel('scanListIndex', [[255, 'None'] as [number, string], ...(anyScanLists as any[]).map((s: any, i) => [i, String(s.name || `Scan ${i + 1}`)] as [number, string])], c.scanListIndex ?? 255))}
      ${fieldRow('APRS RX', chk('rxAPRS', c.rxAPRS))}
      ${fieldRow('Analog APRS Report Freq', numIn('aprsReportFreq', c.aprsReportFreq, 7))}
      ${fieldRow('Exclude channel from roaming', chk('excludeRoaming', c.excludeRoaming))}
      ${fieldRow('APRS Report Type', sel('aprsReportType', [[0, 'Off'], [1, 'Analog'], [2, 'Digital']], c.aprsReportType ?? 0))}
      ${fieldRow('Analog APRS PTT Mode', sel('anaAprsPtt', [[0, 'Off'], [1, 'Start Of Transmission'], [2, 'End Of Transmission']], c.anaAprsPtt ?? 0))}
      ${fieldRow('Digital APRS PTT Mode', sel('digAprsPtt', [[0, 'Off'], [1, 'On']], c.digAprsPtt ? 1 : 0))}
      ${fieldRow('Digital APRS Report Channel', sel('digAprsReportCh', Array.from({ length: 8 }, (_, i) => [i, String(i + 1)] as [number, string]), c.digAprsReportCh ?? 0))}
      ${fieldRow('Ana Aprs Mute', chk('anaAprsMute', !!c.anaAprsMute))}
    </div>
    <div class="sec">Digital (DMR)</div>
    <div class="form4">
      ${fieldRow('Contact', sel('txContact', ctOpts, c.txContact))}
      ${fieldRow('Radio ID', sel('radioId', ridOpts, c.radioId))}
      ${fieldRow('RX Color Code', `<input type="number" min="0" max="15" data-f="colorCode" value="${c.colorCode ?? 0}" style="width:70px">`)}
      ${anyGdCh ? '' : fieldRow('TX Color Code', `<input type="number" min="0" max="15" data-f="txColorCode" value="${c.txColorCode ?? c.colorCode ?? 0}" style="width:70px">`)}
      ${fieldRow('Slot', sel('slot', [[0, 'Slot1'], [1, 'Slot2']], c.slot))}
      ${fieldRow('Receive Group List', sel('rxGroupIndex', rgOpts, c.rxGroupIndex))}
      ${fieldRow('DataACK Disable', chk('dataAckDisable', c.dataAckDisable))}
      ${fieldRow('SMS Confirmation', chk('smsConfirm', c.smsConfirm))}
      ${fieldRow('Call Confirmation', chk('callConfirm', c.callConfirm))}
      ${fieldRow('Ranging', chk('ranging', c.ranging))}
      ${fieldRow('Slot Suit', chk('slotSuit', c.slotSuit))}
      ${fieldRow('Send Talker Alias', chk('talkerAlias', c.talkerAlias))}
    </div>
    <div class="sec">Encryption</div>
    <div class="form4">
      ${anyGdCh ? '' : fieldRow('Extend Encryption', sel('extendEncType', [[0, 'AES'], [1, 'ARC4']], c.extendEncType))}
      ${fieldRow('Digital Encryption', sel('encEnhanced', [[0, 'Normal Encryption'], [1, 'Enhanced Encryption']], c.encEnhanced ? 1 : 0))}
      ${fieldRow('AES Digital Encryption', numIn('aesKeyIndex', c.aesKeyIndex))}
      ${anyGdCh ? '' : fieldRow('ARC4 Encryption Code', numIn('arc4KeyIndex', c.arc4KeyIndex))}
      ${fieldRow('Multiple Key', chk('multipleKey', c.multipleKey))}
      ${fieldRow('Random Key', chk('randomKey', c.randomKey))}
      ${fieldRow('SMS Forbid', chk('smsForbid', c.smsForbid))}
    </div>
    <div class="sec">Analog (FM)</div>
    <div class="form4">
      ${fieldRow('CTCSS/DCS Decode', `<select data-f="rxTone">${toneOptions(c.rxTone)}</select>`)}
      ${fieldRow('CTCSS/DCS Encode', `<select data-f="txTone">${toneOptions(c.txTone)}</select>`)}
      ${fieldRow('Squelch Mode', sel('squelchMode', ANY_SQUELCH, c.squelchMode))}
      ${fieldRow('Optional Signal', sel('optSignal', ANY_OPTSIG, c.optSignal))}
      ${fieldRow('PTT ID', sel('pttID', ANY_PTTID, c.pttID))}
      ${fieldRow('DTMF ID', numIn('dtmfID', c.dtmfID))}
      ${fieldRow('2Tone ID', numIn('twoToneID', c.twoToneID))}
      ${fieldRow('2TONE Decode', numIn('twoToneDecode', c.twoToneDecode))}
      ${fieldRow('5Tone ID', numIn('fiveToneID', c.fiveToneID))}
      ${fieldRow('R5toneBot', numIn('r5toneBot', c.r5toneBot ?? 0))}
      ${fieldRow('R5ToneEot', numIn('r5toneEot', c.r5toneEot ?? 0))}
    </div>`;
}
// Retevis RT97S GMRS repeater channel editor — exactly the OEM RT97 Channel page columns:
// RxFreq, TxFreq, ReciverValueTypeIndex (RX tone), LaunchValueTypeIndex (TX tone), BandWidth,
// LaunchPower. A GMRS repeater has NO name/DMR/color-code/slot/contact/encryption fields.
// Tool > Reset to Factory GMRS Channels (OEM Info-page "Fre" band reset). Rebuilds all 16 channels
// from the 8 GMRS repeater pairs (467 in / 462 out), no tone, Wide, High power. DESTRUCTIVE — it
// replaces every channel, so it takes TWO explicit confirmations and does NOT write to the radio
// (you review, then ⬆ Write). Two dialogs mean a stray Enter can't trigger it.
function rt97FactoryReset(): void {
  if (!rt97Mode) return;
  if (!confirm('Reset all 16 channels to the factory GMRS repeater plan?\n\nThis REPLACES every channel — any edits you have not written to the repeater will be lost.')) return;
  if (!confirm('Step 2 of 2 — are you sure?\n\nAll 16 channels will be overwritten with the 8 factory GMRS repeater pairs (467 MHz in / 462 MHz out, no tone). This cannot be undone. Click OK to replace them, Cancel to keep your channels.')) return;
  channels = Array.from({ length: 16 }, (_, i) => {
    const rx = GMRS_RPT_RX[i % 8];
    return {
      num: i + 1, name: '', rxMHz: rx, txMHz: +(rx - 5).toFixed(4),
      modeCode: 0, mode: '', bwCode: 0, bandwidth: '', pwCode: 1, power: '',
      rxTone: { type: 'off' }, txTone: { type: 'off' }, colorCode: 0, slot: 0, txContact: 0,
      encrypt: false, encryptType: 0, scanAdd: true, autoScan: false,
    } as unknown as Channel;
  });
  selIdx = 0; channelsDirty = true; renderGrid(); setCount('c-channels', String(channels.length));
  setStatus('ok', 'Reset to factory GMRS channels (16 ch) — review, then ⬆ Write to send to the repeater');
}
function rt97FreqOpts(list: number[], sel: number): string {
  const inList = (f: number) => list.some((x) => Math.abs(x - f) < 1e-5);
  const head = !sel ? '<option value="" selected>—</option>'
    : !inList(sel) ? `<option value="${sel}" selected>${sel.toFixed(4)} (non-GMRS)</option>` : '';
  return head + list.map((f) => `<option value="${f}"${sel && Math.abs(f - sel) < 1e-5 ? ' selected' : ''}>${f.toFixed(4)}</option>`).join('');
}
// BF-F8HP (UV-5R family) channel editor — analog only, correct BF power/bandwidth lists + Scan Add.
// Was falling through to the HD2 DMR modal (wrong PWS/BWS labels, phantom DMR/GPS sections).
function bffModalBody(c: any, chk: (f: string, v: boolean) => string): string {
  const tx = ' data-txdep="1"';   // TX-dependent fields (dimmed when Receive-Only)
  return `
    <div class="sec">Frequency</div>
    <div class="form4">
      ${fieldRow('Channel Name', `<span class="wide"><input type="text" maxlength="7" data-f="name" value="${esc(c.name)}" style="width:100%"></span>`)}
      ${fieldRow('RX Freq [MHz]', `<input type="number" step="0.00001" data-f="rxMHz" value="${c.rxMHz || ''}">`)}
      ${fieldRow('TX Freq [MHz]', `<input type="number" step="0.00001" data-f="txMHz" value="${c.txMHz || ''}">`, tx)}
      ${fieldRow('Receive Only (TX off)', chk('txNone', !!c.txNone))}
    </div>
    <div class="sec">Tone / Squelch</div>
    <div class="form4">
      ${fieldRow('RX CTCSS/DCS', `<select data-f="rxTone">${toneOptions(c.rxTone)}</select>`)}
      ${fieldRow('TX CTCSS/DCS', `<select data-f="txTone">${toneOptions(c.txTone)}</select>`, tx)}
    </div>
    <div class="sec">Power &amp; Bandwidth</div>
    <div class="form4">
      ${fieldRow('TX Power', `<select data-f="pwCode">${opts(BF_PWS, c.pwCode)}</select>`, tx)}
      ${fieldRow('Band Width', `<select data-f="bwCode">${opts(BF_BWS, c.bwCode)}</select>`)}
    </div>
    <div class="sec">Signaling &amp; Options</div>
    <div class="form4">
      ${fieldRow('PTT-ID', `<select data-f="pttid">${opts(BF_PTTID, c.pttid ?? 0)}</select>`)}
      ${fieldRow('PTT-ID Code (S-CODE)', `<select data-f="scode">${opts(BF_SCODE, c.scode ?? 0)}</select>`)}
      ${fieldRow('Scan Add', chk('scanAdd', c.scanAdd))}
      ${fieldRow('Busy Channel Lockout', chk('bcl', !!c.bcl))}
    </div>`;
}
function rt97ModalBody(c: Channel): string {
  return `
    <div class="sec">Repeater Channel</div>
    <div class="form4">
      ${fieldRow('Rx Freq[MHz]', `<select data-f="rxMHz">${rt97FreqOpts(GMRS_RPT_RX, c.rxMHz)}</select>`)}
      ${fieldRow('Tx Freq[MHz]', `<select data-f="txMHz">${rt97FreqOpts(GMRS_RPT_TX, c.txMHz)}</select>`)}
      ${fieldRow('RX CTCSS/DCS', `<select data-f="rxTone">${toneOptions(c.rxTone)}</select>`)}
      ${fieldRow('TX CTCSS/DCS', `<select data-f="txTone">${toneOptions(c.txTone)}</select>`)}
      ${fieldRow('Band Width', `<select data-f="bwCode">${opts(RT97_BWS, c.bwCode)}</select>`)}
      ${fieldRow('TX Power', `<select data-f="pwCode">${opts(RT97_PWS, c.pwCode)}</select>`)}
    </div>`;
}
function openModal(i: number, isNew = false) {
  // Contacts + RX-groups come from the default codeplug load or an explicit Read — the editor never
  // triggers its own radio read (that surprised the user). If empty, dropdowns fall back to numbers.
  pendingNewIdx = isNew ? i : -1;
  draftIdx = i; draft = JSON.parse(JSON.stringify(channels[i]));
  const c = draft!;
  const v3m = !rt97Mode && !bffMode && !anytoneMode && !dm32Mode && !v1Mode;
  $('mTitle').textContent = rt97Mode ? `RT97 Channel ${i + 1}` : v1Mode ? `Channel Information - ${i + 1}` : v3m ? 'Channel Edit' : `Channel ${i + 1} — ${c.name || 'New'}`;
  $('mBody').classList.toggle('v3m', v3m);
  v1ModalChrome(i);
  const chk = (f: string, v: boolean) => `<span><input type="checkbox" data-f="${f}"${v ? ' checked' : ''}></span>`;
  $('mBody').innerHTML = rt97Mode ? rt97ModalBody(c) : bffMode ? bffModalBody(c, chk) : anytoneMode ? anytoneModalBody(c, chk) : dm32Mode ? dm32ModalBody(c, chk) : v1Mode ? v1ModalBody(c, chk) : v3ModalBody(c, chk);

  $('mBody').querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-f]').forEach((el) =>
    el.addEventListener('input', () => onModalField(el)));
  dimModal();
  wireV1RxPanel();
  $<HTMLButtonElement>('mPrev').disabled = i <= 0;
  $<HTMLButtonElement>('mNext').disabled = i >= channels.length - 1;
  if (v3m) { $('mPrev').hidden = true; $('mNext').hidden = true; }   // OEM Channel Edit = Cancel / OK only
  $('chModal').classList.add('show');
}

function dimModal() {
  if (!draft) return;
  $('mBody').querySelectorAll<HTMLElement>('[data-only]').forEach((el) => el.classList.toggle('off', String(draft!.modeCode) !== el.dataset.only));
  // TX-dependent fields (data-txdep label + its control) dim when the channel is Receive-Only.
  const rxOnly = !!(draft as any).txNone;
  $('mBody').querySelectorAll<HTMLElement>('[data-txdep]').forEach((lbl) => {
    const ctrl = lbl.nextElementSibling as HTMLElement | null;
    for (const e of [lbl, ctrl]) { if (!e) continue; e.style.opacity = rxOnly ? '.4' : ''; e.style.pointerEvents = rxOnly ? 'none' : ''; }
  });
}

// Tool > Default Channel Information: edit the template in the normal channel modal (Anytone only).
// Tool ▸ Export — the OEM's 25-file CSV set (exp.lst order), every file byte-exact vs the OEM 3.06 export (PARITY_GAPS).
const ANY_EXP_FILES = ['Channel.CSV', 'RadioIDList.CSV', 'Zone.CSV', 'ScanList.CSV', 'AnalogAddressBook.CSV', 'TalkGroups.CSV', 'PrefabricatedSMS.CSV', 'FM.CSV',
  'ReceiveGroupCallList.CSV', '5ToneEncode.CSV', '2ToneEncode.CSV', 'DTMFEncode.CSV', 'HotKey_QuickCall.CSV', 'HotKey_State.CSV', 'HotKey_HotKey.CSV',
  'DigitalContactList.CSV', 'AutoRepeaterOffsetFrequencys.CSV', 'RoamingChannel.CSV', 'RoamingZone.CSV', 'APRS.CSV', 'GPSRoaming.CSV', 'OptionalSetting.CSV',
  'AlertTone.CSV', 'AESEncryptionCode.CSV', 'ARC4EncryptionCode.CSV'];
const ANY_EXP_PENDING = new Set<string>();
// Tool ▸ Boot Image / Standby BK Picture1/2 — 160×128, RGB565 big-endian, pixel (x,y) at x*128+y (OEM write captures, exact on a BMP).
let anyPic: Uint8Array = new Uint8Array(0xa000); let anyPicWhich = 'boot';
function anyPicToCanvas() {
  const cv = $('anyPicCanvas') as HTMLCanvasElement; const ctx = cv.getContext('2d')!; const img = ctx.createImageData(160, 128);
  for (let x = 0; x < 160; x++) for (let y = 0; y < 128; y++) { const i = (x * 128 + y) * 2, v = (anyPic[i] << 8) | anyPic[i + 1], o = (y * 160 + x) * 4;
    img.data[o] = ((v >> 11) & 31) * 255 / 31; img.data[o + 1] = ((v >> 5) & 63) * 255 / 63; img.data[o + 2] = (v & 31) * 255 / 31; img.data[o + 3] = 255; }
  ctx.putImageData(img, 0, 0);
}
function anyPicFromCanvas() {
  const d = ($('anyPicCanvas') as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 160, 128).data; const out = new Uint8Array(0xa000);
  for (let x = 0; x < 160; x++) for (let y = 0; y < 128; y++) { const o = (y * 160 + x) * 4, v = ((d[o] >> 3) << 11) | ((d[o + 1] >> 2) << 5) | (d[o + 2] >> 3), i = (x * 128 + y) * 2; out[i] = v >> 8; out[i + 1] = v & 0xff; }
  anyPic = out;
}
function openAnyPicture(which: 'boot' | 'bk1' | 'bk2') {
  anyPicWhich = which; $('anyPicTitle').textContent = which === 'boot' ? 'Boot Image' : which === 'bk1' ? 'Standby BK Picture1' : 'Standby BK Picture2';
  anyPicToCanvas();
  const imgIn = $('anyPicImgFile') as HTMLInputElement, binIn = $('anyPicBinFile') as HTMLInputElement;
  $('anyPicClose').onclick = () => $('anyPicModal').classList.remove('show');
  $('anyPicOpenImg').onclick = () => { imgIn.value = ''; imgIn.click(); };
  imgIn.onchange = () => { const f = imgIn.files?.[0]; if (!f) return; const url = URL.createObjectURL(f); const im = new Image();
    im.onload = () => { const ctx = ($('anyPicCanvas') as HTMLCanvasElement).getContext('2d')!; ctx.drawImage(im, 0, 0, 160, 128); URL.revokeObjectURL(url); anyPicFromCanvas(); anyPicToCanvas(); setStatus('ok', 'Open Picture OK'); };
    im.src = url; };
  $('anyPicOpenBin').onclick = () => { binIn.value = ''; binIn.click(); };
  binIn.onchange = async () => { const f = binIn.files?.[0]; if (!f) return; const b = new Uint8Array(await f.arrayBuffer());
    if (b.length !== 0xa000) { setStatus('bad', `a picture .bin is 40960 bytes (this one is ${b.length})`); return; } anyPic = b; anyPicToCanvas(); };
  $('anyPicSaveBin').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([anyPic as unknown as BlobPart])); a.download = `${anyPicWhich}.bin`; a.click(); URL.revokeObjectURL(a.href); };
  $('anyPicRead').onclick = async () => { if (!confirm(`Read the ${$('anyPicTitle').textContent} from the radio?`)) return; setBusy(true);
    try { const r = await window.radio.anytonePicture('read', anyPicWhich); if (!r.ok) { setStatus('bad', r.error ?? 'read failed'); return; } anyPic = Uint8Array.from(r.data ?? []); anyPicToCanvas(); setStatus('ok', 'Read Data Completed'); } finally { setBusy(false); } };
  $('anyPicWrite').onclick = async () => { if (!confirm(`Write this picture to the radio's ${$('anyPicTitle').textContent}?`)) return; setBusy(true);
    try { const r = await window.radio.anytonePicture('write', anyPicWhich, [...anyPic]); setStatus(r.ok ? 'ok' : 'bad', r.ok ? 'Write Data Completed' : (r.error ?? 'write failed')); } finally { setBusy(false); } };
  $('anyPicModal').classList.add('show');
}
// Tool ▸ GPS Satellite Data Update (D878) — anytone_sat_tle.ts (table + TLE parse); main encodes + writes like the OEM.
let anySatRows: SatRow[] = [];
function renderAnySat() {
  const tone = (i: number, f: 'rxTone' | 'txTone', v: number) => `<select data-sat="${i}:${f}"><option value="0"${v ? '' : ' selected'}>Off</option>${CTCSS_HZ.map((h) => `<option value="${h}"${Math.abs(h - v) < 0.05 ? ' selected' : ''}>${h.toFixed(1)}</option>`).join('')}</select>`;
  $('anySatRows').innerHTML = anySatRows.map((r, i) => `<tr><td>${i + 1}</td><td><select data-sat="${i}:write"><option value="1"${r.write ? ' selected' : ''}>Yes</option><option value="0"${r.write ? '' : ' selected'}>No</option></select></td>
    <td>${esc(r.name)}</td><td><input type="number" data-sat="${i}:rx" value="${r.rx || ''}" style="width:120px"></td><td><input type="number" data-sat="${i}:tx" value="${r.tx || ''}" style="width:120px"></td>
    <td>${r.rxTone ? 'CTCSS' : 'Off'}</td><td>${tone(i, 'rxTone', r.rxTone)}</td><td>${r.txTone ? 'CTCSS' : 'Off'}</td><td>${tone(i, 'txTone', r.txTone)}</td></tr>`).join('')
    || '<tr><td colspan="9" class="placeholder">Load DownLoad File to list the satellites.</td></tr>';
  $('anySatRows').querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-sat]').forEach((el) => el.addEventListener('change', () => {
    const [i, f] = el.dataset.sat!.split(':'); const r: any = anySatRows[+i]; r[f] = f === 'write' ? el.value === '1' : Number(el.value) || 0; if (f.endsWith('Tone')) renderAnySat(); }));
}
function openAnySat() {
  const fileIn = $('anySatFile') as HTMLInputElement; renderAnySat();
  $('anySatClose').onclick = () => $('anySatModal').classList.remove('show');
  $('anySatAll').onchange = () => { const on = ($('anySatAll') as HTMLInputElement).checked; anySatRows.forEach((r) => { if (r.rx) r.write = on; }); renderAnySat(); };
  $('anySatLoad').onclick = () => { fileIn.value = ''; fileIn.click(); };
  fileIn.onchange = async () => { const f = fileIn.files?.[0]; if (!f) return; anySatRows = parseTleFile(await f.text()); renderAnySat(); setStatus('ok', `${anySatRows.length} satellites loaded, ${anySatRows.filter((r) => r.write).length} known to the OEM table`); };
  $('anySatWrite').onclick = async () => { const n = anySatRows.filter((r) => r.write).length; if (!n) { setStatus('bad', 'no satellite set to Write = Yes'); return; }
    if (!confirm(`Write ${Math.min(n, 11)} satellite(s) to the radio's GPS Satellite Data?`)) return; setBusy(true);
    try { const r = await window.radio.anytoneSatellites(anySatRows); setStatus(r.ok ? 'ok' : 'bad', r.ok ? `Write Data Completed — ${r.written} satellite(s)` : (r.error ?? 'write failed')); } finally { setBusy(false); } };
  $('anySatModal').classList.add('show');
}
// Tool ▸ Import — OEM .CSV folder → the editor (sections found replace the current ones; ⬆ Write sends them over the radio's codeplug).
async function doAnyImport() {
  const r = await window.radio.importAnytoneCsv();
  if (!r.ok) { if (r.error !== 'cancelled') setStatus('bad', r.error ?? 'import failed'); return; }
  const rn = RADIO_NAMES[currentRadioModel()] ?? 'Anytone';
  applyAnytonePayload(r, rn, 'read');
  const im = new Set<string>(r.imported ?? []);
  if (im.has('channels')) channelsDirty = true; if (im.has('vfoChannels')) anyVfoDirty = true;
  if (im.has('contacts')) contactsDirty = true; if (im.has('radioIds')) radioIdsDirty = true; if (im.has('zones')) zonesDirty = true;
  if (im.has('scanLists')) scansDirty = true; if (im.has('groupLists')) rxGroupsDirty = true; if (im.has('sms')) anySmsDirty = true;
  if (im.has('fmChannels')) anyFmDirty = true; if (im.has('dtmf')) anyDtmfDirty = true; if (im.has('offsetFreqs')) anyOffsetDirty = true;
  if (im.has('roamCh')) anyRoamChDirty = true; if (im.has('roamZone')) anyRoamZoneDirty = true; if (im.has('twoTone')) anyTwoToneDirty = true;
  if (im.has('fiveTone')) anyFiveToneDirty = true; if (im.has('statusMsgs')) anyStatusDirty = true; if (im.has('gpsRoam')) anyGpsRoamDirty = true;
  if (im.has('dtmfM') || im.has('alertTones') || im.has('settingsRaw')) settingsDirty = true; if (im.has('hotKeys')) anyHotKeyDirty = true; if (im.has('quickCalls')) anyQuickCallDirty = true; if (im.has('aprs')) anyAprsDirty = true;
  if (im.has('users') && Array.isArray(r.users)) { anyUserDb = r.users; anyUserDbLoaded = true; anyUserDbDirty = true; }
  const w = (r.warnings ?? []) as string[];
  setStatus(w.length ? 'idle' : 'ok', `Import Complete — ${(r.files ?? []).length} file(s); edited: ${[...im].join(', ')} — ⬆ Write to send them${w.length ? ` · ${w.length} warning(s): ${w.slice(0, 2).join('; ')}` : ''}`);
}
function openAnyExport() {
  const list = $('anyExpList');
  const gdExp = currentRadioModel() === 'gdat10g';   // GD-AT10G CPS exports 21 files (no OptionalSetting / AlertTone / AES / ARC4)
  list.innerHTML = ANY_EXP_FILES.filter((f) => !gdExp || !['OptionalSetting.CSV', 'AlertTone.CSV', 'AESEncryptionCode.CSV', 'ARC4EncryptionCode.CSV'].includes(f)).map((f) => `<label style="display:flex;gap:6px;align-items:center${ANY_EXP_PENDING.has(f) ? ';opacity:.45' : ''}"><input type="checkbox" data-expf="${f}"${ANY_EXP_PENDING.has(f) ? ' disabled' : ' checked'}>${f}${ANY_EXP_PENDING.has(f) ? ' <span class="muted" style="font-size:11px">(not yet)</span>' : ''}</label>`).join('');
  const boxes = () => Array.from(list.querySelectorAll<HTMLInputElement>('input[data-expf]:not([disabled])'));
  $('anyExpAll').onclick = () => boxes().forEach((b) => { b.checked = true; });
  $('anyExpNone').onclick = () => boxes().forEach((b) => { b.checked = false; });
  $('anyExpClose').onclick = () => $('anyExpModal').classList.remove('show');
  $('anyExpGo').onclick = async () => {
    const files = boxes().filter((b) => b.checked).map((b) => b.dataset.expf!);
    if (!files.length) { setStatus('bad', 'tick at least one section to export'); return; }
    if (channelsDirty || contactsDirty || zonesDirty || radioIdsDirty || rxGroupsDirty || scansDirty || settingsDirty) setStatus('idle', 'Note: unsaved edits are not in the export — it is made from the codeplug as last read from / written to the radio.');
    const r = await window.radio.exportAnytoneCsv(files, anyUserDb.length ? anyUserDb : undefined);
    if (!r.ok) { if (r.error !== 'cancelled') setStatus('bad', r.error ?? 'export failed'); return; }
    $('anyExpModal').classList.remove('show'); setStatus('ok', `Export Complete — ${r.wrote} file(s) + exp.lst → ${r.dir}`);
  };
  $('anyExpModal').classList.add('show');
}
// Tool ▸ Channel Talker Alias Operation (OEM 3.06 / GD 1.27): sets every channel's "Send Talker Alias" (channel +0x3B bit4) at once.
function wireAnyTalkerAliasOp() {
  const m = document.getElementById('anyTaOpModal'); if (!m) return;
  const close = () => m.classList.remove('show');
  $('anyTaOpClose').onclick = close;
  $('anyTaOpOk').onclick = () => {
    const on = (document.querySelector<HTMLInputElement>('input[name="anyTaOp"]:checked')?.value ?? '0') === '1';
    let n = 0; for (const c of channels as any[]) { if (!!c.talkerAlias !== on) { c.talkerAlias = on; n++; } }
    if (n) { channelsDirty = true; renderGrid(); }
    setStatus('idle', `Send Talker Alias ${on ? 'checked' : 'unchecked'} on all ${channels.length} channels${n ? ' — ⬆ Write to send' : ' (no change)'}`); close();
  };
}
wireAnyTalkerAliasOp();
function openAnyVfoModal(k: number) {
  const src = anyVfos[k]; if (!src) return;
  anyVfoModal = k; draftIdx = -1; pendingNewIdx = -1; draft = JSON.parse(JSON.stringify(src));
  const chk = (f: string, v: boolean) => `<span><input type="checkbox" data-f="${f}"${v ? ' checked' : ''}></span>`;
  $('mTitle').textContent = `Channel VFO ${k ? 'B' : 'A'}`;
  $('mBody').classList.remove('v3m'); v1ModalChrome(0);
  $('mBody').innerHTML = anytoneModalBody(draft!, chk);
  $('mBody').querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-f]').forEach((el) => el.addEventListener('input', () => onModalField(el)));
  dimModal(); $<HTMLButtonElement>('mPrev').disabled = true; $<HTMLButtonElement>('mNext').disabled = true;
  $('chModal').classList.add('show');
}
function openDefaultChannelModal() {
  if (!anytoneMode) return;
  templateMode = true; draftIdx = -1; pendingNewIdx = -1;
  draft = loadDefaultChannel();
  const c = draft!;
  $('mTitle').textContent = 'Default Channel Information — template for new channels';
  const chk = (f: string, v: boolean) => `<span><input type="checkbox" data-f="${f}"${v ? ' checked' : ''}></span>`;
  $('mBody').innerHTML = anytoneModalBody(c, chk);
  $('mBody').querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-f]').forEach((el) =>
    el.addEventListener('input', () => onModalField(el)));
  dimModal();
  $<HTMLButtonElement>('mPrev').disabled = true;
  $<HTMLButtonElement>('mNext').disabled = true;
  $('chModal').classList.add('show');
}

// HD2 V1 dialog chrome = the OEM footer: "Channel Information - N" caption + |<  <<  >>  >|  + Add  - Del, and no
// OK/Cancel (the OEM applies edits live — closing the dialog keeps them). Other radios keep Prev/Next/OK/Cancel.
function v1ModalChrome(i: number) {
  const modal = $('chModal').querySelector('.modal') as HTMLElement; modal.classList.toggle('v1chm', v1Mode);
  let f = document.getElementById('mV1Foot');
  if (!v1Mode) { if (f) f.hidden = true; for (const id of ['mPrev', 'mNext', 'mCancel', 'mOk']) $(id).hidden = false; return; }
  for (const id of ['mPrev', 'mNext', 'mCancel', 'mOk']) $(id).hidden = true;
  if (!f) {
    f = document.createElement('div'); f.id = 'mV1Foot'; f.className = 'frow';
    f.style.cssText = 'gap:4px;width:100%;justify-content:center';
    f.innerHTML = `<span id="mV1Cap" style="margin-right:40px"></span><button id="mV1First">|◀</button><button id="mV1Prev">◀◀</button><button id="mV1Next">▶▶</button><button id="mV1Last">▶|</button><button id="mV1Add">+ Add</button><button id="mV1Del">- Del</button>`;
    $('mOk').parentElement!.appendChild(f);
    ($('mV1First') as HTMLButtonElement).onclick = () => navModal(-draftIdx);
    ($('mV1Prev') as HTMLButtonElement).onclick = () => navModal(-1);
    ($('mV1Next') as HTMLButtonElement).onclick = () => navModal(1);
    ($('mV1Last') as HTMLButtonElement).onclick = () => navModal(channels.length - 1 - draftIdx);
    ($('mV1Add') as HTMLButtonElement).onclick = () => { if (!draft || draftIdx < 0) return; channels[draftIdx] = draft; const at = channels.length; v1ChannelOp(() => { channels.push(v1NewChannel(channels[at - 1])); }); openModal(at); };
    ($('mV1Del') as HTMLButtonElement).onclick = () => { if (draftIdx < 0 || v1ZoneBlocks(draftIdx)) return; const at = draftIdx; draft = null; v1ChannelOp(() => { channels.splice(at, 1); }); if (channels.length) openModal(Math.min(at, channels.length - 1)); else { $('chModal').classList.remove('show'); } };
  }
  f.hidden = false; $('mV1Cap').textContent = `Channel Information - ${i + 1}`;
}
// RX Group Lists frame in the V1 dialog: pick a row, move it with → / ←; the top → adds an address-book entry number.
function wireV1RxPanel() {
  if (!v1Mode || !draft) return;
  let pickA = 0, pickS = 0;
  const redraw = () => { const fs = $('mBody').querySelector('.v1ch-rx'); if (!fs) return; const tmp = document.createElement('div'); tmp.innerHTML = v1RxGroupPanel(draft); fs.replaceWith(tmp.firstElementChild!); dimModal(); wireV1RxPanel(); };
  const sel = (tid: string, set: (v: number) => void) => $('mBody').querySelectorAll<HTMLTableRowElement>(`#${tid} tr[data-v]`).forEach((tr) => tr.addEventListener('click', () => {
    $('mBody').querySelectorAll(`#${tid} tr`).forEach((t) => t.classList.toggle('sel', t === tr)); set(parseInt(tr.dataset.v!, 10)); }));
  sel('v1rxAvail', (v) => { pickA = v; }); sel('v1rxSel', (v) => { pickS = v; });
  const mem = (): number[] => ((draft as any).rxGroupMembers ?? []).slice();
  const add = (v: number) => { const m = mem(); if (m.includes(v) || m.length >= 32) return; m.push(v); (draft as any).rxGroupMembers = m; redraw(); };
  ($('v1rxAdd') as HTMLButtonElement).onclick = () => { if (pickA) add(pickA); };
  ($('v1rxRem') as HTMLButtonElement).onclick = () => { if (!pickS) return; (draft as any).rxGroupMembers = mem().filter((x) => x !== pickS); redraw(); };
  ($('v1rxAbAdd') as HTMLButtonElement).onclick = () => { const n = parseInt(($('v1rxAbIn') as HTMLInputElement).value, 10); if (n >= 1 && n < 100000) add(n); };
}
function v1ApplyEncKey(type: number, combined: number) {
  if (!draft) return;
  if (type === 3) { (draft as any).aesVariant = Math.floor(combined / 16); (draft as any).encKey = combined % 16; }
  else { (draft as any).aesVariant = 0; (draft as any).encKey = combined; }
}

function onModalField(el: HTMLInputElement | HTMLSelectElement) {
  if (!draft) return;
  const f = el.dataset.f! as keyof Channel;
  // HD2 V1 encryption: Encryption (enable) + Type (family) + Key (variant+index). Type drives the Key list.
  if ((f as string) === 'enc') {
    const on = (el as HTMLInputElement).checked;
    const typeSel = $('mBody').querySelector('[data-f="encType"]') as HTMLSelectElement | null;
    (draft as any).encFamily = on ? (typeSel ? parseInt(typeSel.value, 10) : 1) : 0;
    $('mBody').querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-encdep]').forEach((e) => { e.disabled = !on; });  // OEM greying
    return;
  }
  if ((f as string) === 'encType') {
    const val = parseInt(el.value, 10);
    const encOn = ($('mBody').querySelector('[data-f="enc"]') as HTMLInputElement | null)?.checked ?? true;
    (draft as any).encFamily = encOn ? val : 0;
    const keySel = $('mBody').querySelector('[data-f="encKeyCombined"]') as HTMLSelectElement | null;
    if (keySel) {
      const ks = v1EncKeyOpts(val);
      keySel.innerHTML = ks.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
      keySel.value = String(ks[0][0]);
      v1ApplyEncKey(val, ks[0][0]);
    }
    return;
  }
  if ((f as string) === 'encKeyCombined') {
    const typeSel = $('mBody').querySelector('[data-f="encType"]') as HTMLSelectElement | null;
    v1ApplyEncKey(typeSel ? parseInt(typeSel.value, 10) : 1, parseInt(el.value, 10));
    return;
  }
  // HD2 V1 Contacts (+0x1C): mode dropdown (None/Priority/Address Book) drives which dependent control
  // supplies the value. None->0, Priority->100000+CALL, Address Book->1-based entry number.
  if ((f as string) === 'contactMode') {
    const mode = parseInt(el.value, 10);
    const prioSel = $('mBody').querySelector('[data-f="contactPriority"]') as HTMLSelectElement | null;
    const addrInp = $('mBody').querySelector('[data-f="contactAddrBook"]') as HTMLInputElement | null;
    if (mode === 0) (draft as any).contact = 0;
    else if (mode === 1) (draft as any).contact = prioSel ? parseInt(prioSel.value, 10) : 100001;
    else (draft as any).contact = addrInp ? (parseInt(addrInp.value, 10) || 1) : 1;
    if (v1Mode) {   // OEM: one unlabeled slot under Contacts — Priority → contact combo, Address Book → number box
      if (prioSel) prioSel.hidden = mode !== 1;
      if (addrInp) addrInp.hidden = mode !== 2;
      const none = $('mBody').querySelector<HTMLElement>('[data-ctnone]'); if (none) none.hidden = mode !== 0;
      return;
    }
    if (prioSel) { prioSel.disabled = mode !== 1; prioSel.style.opacity = mode === 1 ? '1' : '.4'; }
    if (addrInp) { addrInp.disabled = mode !== 2; addrInp.style.opacity = mode === 2 ? '1' : '.4'; }
    return;
  }
  if ((f as string) === 'contactPriority') { (draft as any).contact = parseInt(el.value, 10) || 100001; return; }
  if ((f as string) === 'contactAddrBook') { (draft as any).contact = parseInt(el.value, 10) || 1; return; }
  // Opt.Signal (analog): dropdown None/DTMF toggles dtmfEnable; the 1..128 number stores 0-based (num-1).
  if ((f as string) === 'optSigMode') {
    const on = parseInt(el.value, 10) === 1;
    (draft as any).dtmfEnable = on;
    if (v1Mode) return;   // OEM V1: the second Opt.Signal (1..128) stays enabled regardless
    const numInp = $('mBody').querySelector('[data-f="dtmfSignalNum"]') as HTMLInputElement | null;
    if (numInp) { numInp.disabled = !on; numInp.style.opacity = on ? '1' : '.4'; }
    return;
  }
  if ((f as string) === 'dtmfSignalNum') { (draft as any).dtmfSignal = Math.max(0, (parseInt(el.value, 10) || 1) - 1); return; }
  // RX Group Lists member checkbox: rebuild the member list (100000 + 0-based priority idx), preserving
  // any address-book members (<100000) and keeping priority members sorted.
  if ((f as string) === 'rxgMember') {
    const pri = parseInt(el.dataset.pri!, 10);
    const val = 100000 + pri;
    const cur: number[] = ((draft as any).rxGroupMembers ?? []).slice();
    const abook = cur.filter((v) => v < 100000);
    const pris = cur.filter((v) => v >= 100000 && v !== val);
    if ((el as HTMLInputElement).checked) pris.push(val);
    pris.sort((a, b) => a - b);
    (draft as any).rxGroupMembers = [...abook, ...pris];
    return;
  }
  if ((f as string) === 'dtmfEnableSel') { (draft as any).dtmfEnable = el.value === '1'; return; }   // V3 Optional Signal None/DTMF
  if ((f as string) === 'txContactNameType') {   // V3: None(255) = no TX contact; 0 Priority / 1 Address Book
    const v = parseInt(el.value, 10);
    if (v === 255) draft.txContactValid = false; else { draft.txContactType = v; draft.txContactValid = true; }
    const cell = $('mBody').querySelector<HTMLElement>('.v3txc'); if (cell) cell.hidden = v === 255;
    return;
  }
  if (f === 'rxTone' || f === 'txTone') { (draft as any)[f] = parseTone(el.value); return; }
  if (f === 'rxMHz' || f === 'txMHz') { (draft as any)[f] = parseFloat(el.value) || 0; return; }  // freq dropdowns (RT97) or number inputs
  if ((el as HTMLInputElement).type === 'checkbox') {
    const on = (el as HTMLInputElement).checked;
    (draft as any)[f] = on;
    if ((f as string) === 'txNone') dimModal();
    if ((f as string) === 'encrypt') $('mBody').querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-encdep]').forEach((e) => { e.disabled = !on; });   // V3 OEM greying
    // (V1 "Rx all CC" = +0x29 b0 and "Promiscuous" = +0x28 b7 are separate bits — OEM-oracle 2026-12-19; the old sync was wrong)
    return;
  }
  if (f === 'name') { draft.name = el.value; return; }
  if (f === 'dtmfCallId') { draft.dtmfCallId = el.value; return; }
  if ((el as HTMLInputElement).type === 'number') { (draft as any)[f] = parseFloat(el.value) || 0; if (f === 'txContact') draft.txContactValid = true; return; }
  const val = parseInt(el.value, 10); // selects (enum codes / reference indexes)
  if (f === 'txContact') { if (val < 0) { draft.txContactValid = false; } else { draft.txContact = val; draft.txContactValid = true; } return; }
  (draft as any)[f] = val;
  if ((f as string) === 'dmMode') { (draft as any).modeCode = (val === 1 || val === 3) ? 1 : 0; dimModal(); }
  if (f === 'modeCode') dimModal();
}

const closeModal = () => {
  if (templateMode) { templateMode = false; $('chModal').classList.remove('show'); draft = null; return; }
  if (vfoModalWhich && v1Mode) {   // HD2 V1 VFO-A/B: edits apply on close, like the OEM
    const k = vfoModalWhich === 'A' ? 'a' : 'b';
    if (draft && JSON.stringify(v1Vfos[k]) !== JSON.stringify(draft)) { v1Vfos[k] = draft as Channel; v1VfoDirty = true; }
    vfoModalWhich = null; $('chModal').classList.remove('show'); draft = null; renderGrid(); return;
  }
  if (vfoModalWhich) { vfoModalWhich = null; $('chModal').classList.remove('show'); draft = null; return; }
  if (anyVfoModal >= 0) { anyVfoModal = -1; $('chModal').classList.remove('show'); draft = null; return; }   // Anytone VFO Cancel
  if (v3VfoModal >= 0) { v3VfoModal = -1; $('chModal').classList.remove('show'); draft = null; return; }   // V3 VFO Cancel
  // HD2 V1: the OEM dialog has no OK/Cancel — edits apply live, so closing keeps them.
  if (v1Mode && draft && draftIdx >= 0 && pendingNewIdx < 0) {
    const changed = JSON.stringify(channels[draftIdx]) !== JSON.stringify(draft);
    channels[draftIdx] = draft; if (changed) channelsDirty = true; select(draftIdx); renderGrid();
    $('chModal').classList.remove('show'); draft = null; return;
  }
  // Cancel on a just-added channel discards it (no channel is created).
  if (pendingNewIdx >= 0) {
    channels.splice(pendingNewIdx, 1);
    selIdx = Math.min(pendingNewIdx, channels.length - 1);
    pendingNewIdx = -1; renderGrid();
  }
  $('chModal').classList.remove('show'); draft = null;
};
$('mClose').onclick = closeModal;
$('mCancel').onclick = closeModal;
$('chModal').addEventListener('click', (e) => { if (e.target === $('chModal')) closeModal(); });
$('mOk').onclick = () => {
  if (templateMode) {
    if (draft) { saveDefaultChannel(draft); setStatus('ok', 'Default Channel Information saved — new channels start from these values'); }
    templateMode = false; $('chModal').classList.remove('show'); draft = null;
    return;
  }
  if (vfoModalWhich) {
    if (vfoModalWhich === 'A') dm32VfoDraftA = draft; else dm32VfoDraftB = draft;
    vfoDirty = true; const w = vfoModalWhich; vfoModalWhich = null;
    $('chModal').classList.remove('show'); draft = null; renderDM32Vfo(w);
    return;
  }
  if (anyVfoModal >= 0) { if (draft && JSON.stringify(anyVfos[anyVfoModal]) !== JSON.stringify(draft)) { anyVfos[anyVfoModal] = draft; anyVfoDirty = true; } anyVfoModal = -1; $('chModal').classList.remove('show'); draft = null; renderGrid(); return; }
  if (v3VfoModal >= 0) { if (draft) { v3Vfos[v3VfoModal] = draft; v3VfoDirty = true; channelsDirty = true; } v3VfoModal = -1; $('chModal').classList.remove('show'); draft = null; renderGrid(); return; }
  if (draft && draftIdx >= 0) { channels[draftIdx] = draft; channelsDirty = true; pendingNewIdx = -1; select(draftIdx); renderGrid(); }
  $('chModal').classList.remove('show'); draft = null;
};

// Prev/Next: commit the current channel's edits, then open the adjacent channel without closing.
function navModal(delta: number) {
  if (!draft || draftIdx < 0) return;
  let next = draftIdx + delta;
  if (v1Mode) { const step = delta < 0 ? -1 : 1; while (next >= 0 && next < channels.length && (channels[next] as any).empty) next += step; }   // skip empty slots
  if (next < 0 || next >= channels.length) return;
  channels[draftIdx] = draft; channelsDirty = true; pendingNewIdx = -1; // commit current
  select(next); renderGrid();
  openModal(next);
}
$('mPrev').onclick = () => navModal(-1);
$('mNext').onclick = () => navModal(1);

// ---- single Write: writes only the sections that changed ----
$('write').onclick = async () => {
  if (isBusy()) return;                                              // re-entry guard; lock engages at the actual transfer (below)
  const btn = $<HTMLButtonElement>('write');
  // MOTOTRBO (XPR 6550): write edits back over the ISH link. HW-proven on the owner's radios (field edits,
  // add/delete, clone, privacy-key load — 2026-12-14…19). Still an explicit, backed-up, read-back-verified
  // operation behind a confirm — it fires ONLY here, never automatically.
  if (currentRadioModel() === 'mototrbo') {
    const nSet = Object.keys(trboSettingsEdits).length;
    const nNet = Object.keys(trboNetworkEdits).length;
    const nMenu = Object.keys(trboMenuEdits).length;
    const nAcc = Object.keys(trboAccessoryEdits).length;
    const nCtrl = Object.keys(trboControlEdits).length;
    const nScan = Object.keys(trboScanEdits).length;
    const nDsig = Object.keys(trboDigSigEdits).length;
    const nDemer = Object.keys(trboDigEmerEdits).length;
    const nCapP = Object.keys(trboCapPlusEdits).length;
    // Per-system QCII / MDC edits → array of { itemId, edits } (only systems actually edited).
    const qciiSysEditsList = Object.entries(trboQciiEditsBy).map(([id, e]) => ({ itemId: +id, edits: e })).filter((x) => Object.keys(x.edits).length);
    const mdcSysEditsList = Object.entries(trboMdcSysEditsBy).map(([id, e]) => ({ itemId: +id, edits: e })).filter((x) => Object.keys(x.edits).length);
    const digEmerSysEditsList = Object.entries(trboDigEmerEditsBy).map(([id, e]) => ({ itemId: +id, edits: e })).filter((x) => x.itemId >= 0 && Object.keys(x.edits).length);
    const sysOps = (trboSysOps.adds.length || trboSysOps.dels.length) ? { adds: trboSysOps.adds.map((a) => ({ kind: a.kind, name: a.name })), dels: trboSysOps.dels } : undefined;
    const nQcii = qciiSysEditsList.reduce((a, x) => a + Object.keys(x.edits).length, 0);
    const nMdcSys = mdcSysEditsList.reduce((a, x) => a + Object.keys(x.edits).length, 0);
    const nPhone = Object.keys(trboPhoneEdits).length;
    if (!trboDirty && !trboZonesDirty && !trboContactsDirty && !trboListsDirty && !trboPrivacyDirty && !trboQuickTextDirty && !trboBtnListsDirty) { setStatus('idle', 'no edits to write'); return; }
    // Enhanced-Privacy (ARC4) key table. Redacted (unedited) keys send a blank value so the backend
    // preserves the radio's existing key bytes; edited/new keys send the hex the user typed.
    const privacyEdits = trboPrivacyDirty
      ? trboPrivacyEdit.map((k) => ({ itemId: k.itemId, keyId: k.keyId, key: k.redacted ? '' : k.key, name: k.name }))
      : undefined;
    // Text Messages (Quick Text): send the full edited message list; applyQuickText rebuilds the 0x0FBB set.
    const quickTextEdits = trboQuickTextDirty ? trboQuickTextEdit.slice() : undefined;
    // Buttons page: One Touch Access (6 slots) + Number Key Quick Contact (10 keys). In-place field edits.
    const oneTouchEdits = trboBtnListsDirty ? trboOneTouchEdit.map((s) => ({ ...s })) : undefined;
    const programKeyEdits = trboBtnListsDirty ? trboProgramKeyEdit.map((k) => ({ ...k })) : undefined;
    // RX group + scan list edits (members / name / scan priorities). No-op when nothing changed.
    const listEdits = trboListsDirty ? {
      rxGroups: trboRxGroups.map((g) => ({ itemId: g.itemId, name: g.name, memberContactIds: trboRxMembers[g.itemId] ?? [] })),
      // Capacity Plus RX group lists (CAPPLUS_RX_TG_LIST) — same list machinery, members are Cap+ UCL contacts.
      capRxGroups: trboCapRxGroups.map((g) => ({ itemId: g.itemId, name: g.name, memberContactIds: trboCapRxMembers[g.itemId] ?? [] })),
      scanLists: trboScanLists.map((s) => ({ itemId: s.itemId, name: s.name, memberChannelIds: trboOemScanOrder(trboScMembers[s.itemId] ?? []),
        priority1: trboScPri[s.itemId]?.p1 ?? -1, priority2: trboScPri[s.itemId]?.p2 ?? -1, designatedTx: trboScPri[s.itemId]?.dtx ?? -1,
        plType: s.plType, talkback: s.talkback, channelMarker: s.channelMarker, signalingHoldMs: s.signalingHoldMs, prioritySampleMs: s.prioritySampleMs })),
      // Roam / Capacity Plus Voice / Data / Sites — same list machinery (applyListEdits/applyListName/
      // rebuildListMembers + rebuildSiteList), byte-validated against his real codeplug.
      roam: trboRoam.map((l) => ({ itemId: l.itemId, name: l.name, memberChannelIds: trboRmMembers[l.itemId] ?? [], rssi: trboRmRssi[l.itemId] ?? -108 })),
      capVoice: trboCapVoice.map((l) => ({ itemId: l.itemId, name: l.name, memberChannelIds: trboCvMembers[l.itemId] ?? [] })),
      capData: trboCapData.map((l) => ({ itemId: l.itemId, name: l.name, memberChannelIds: trboCdMembers[l.itemId] ?? [] })),
      capSites: trboCapSites.map((l) => ({ itemId: l.itemId, name: l.name, rssi: trboRmRssi[l.itemId] ?? -108,
        sites: l.sites.map((s) => ({ letId: s.itemId, name: s.name, siteId: s.siteId,
          voiceRef: (s.voiceRef ?? 0) < 0 ? 0 : (s.voiceRef ?? 0), dataRef: (s.dataRef ?? 0) < 0 ? 0 : (s.dataRef ?? 0), rxGroupRef: (s.rxGroupRef ?? 0) < 0 ? 0 : (s.rxGroupRef ?? 0) })) })),
    } : undefined;
    // Contact edits (field edits + add/delete, both kinds). Sent whenever contacts are dirty; a no-op
    // when nothing changed (every existing contact kept → byte-identical).
    const contactEdits = trboContactsDirty
      ? trboContacts.map((c) => ({ itemId: c.itemId, kind: c.kind, name: c.name, callId: c.callId, callType: c.callType, anType: c.anType, mdcSysRef: c.mdcSysRef, revertRef: c.revertRef, callFormat: c.callFormat, stripTones: c.stripTones, toneA: c.toneA, toneB: c.toneB, qciiSysRef: c.qciiSysRef, ringType: c.ringType, routeType: c.routeType, callRxTone: c.callRxTone, txMsgAlertTone: c.txMsgAlertTone, phoneNumber: c.phoneNumber }))
      : undefined;
    // Telemetry edits (6 fixed VIO entries). Sent when dirty; a no-op when unchanged (byte-identical).
    const telemetryEdits = trboTelemetryDirty
      ? trboTelemetry.map((t) => ({ itemId: t.itemId, desc: t.desc, ioConfig: t.ioConfig, mode: t.mode, pulseMs: t.pulseMs, targetVio: t.targetVio, channelRef: t.channelRef, callRef: t.callRef, textRef: t.textRef }))
      : undefined;
    const zoneAssignEdits = trboZonesDirty
      ? Object.entries(trboZoneMembers).map(([zid, recs]) => ({ zoneItemId: Number(zid), recordIds: recs }))
      : undefined;
    // Zone add / delete / rename: the desired non-pool zone set (itemId < 0 = a new zone to create).
    // Sent whenever zones are dirty; when nothing structural changed it is a no-op (all zones kept).
    const zoneEdits = trboZonesDirty
      ? trboZones.filter((z) => !z.isPool).map((z) => ({ itemId: z.itemId, name: z.name }))
      : undefined;
    const n = trboChannels.length;
    const extra = [nSet ? `${nSet} setting(s)` : '', nNet ? `${nNet} network field(s)` : '', nMenu ? `${nMenu} menu item(s)` : '', nAcc ? `${nAcc} accessory field(s)` : '', nCtrl ? `${nCtrl} button field(s)` : '', nScan ? `${nScan} scan field(s)` : '', nDsig ? `${nDsig} signaling field(s)` : '', nDemer ? `${nDemer} emergency field(s)` : '', nCapP ? `${nCapP} Capacity Plus field(s)` : '', nQcii ? `${nQcii} Quik-Call II field(s)` : '', nMdcSys ? `${nMdcSys} MDC System field(s)` : '', nPhone ? `${nPhone} phone field(s)` : '', trboTelemetryDirty ? 'telemetry' : '', trboZonesDirty ? 'zones' : '', trboContactsDirty ? 'contacts' : '', trboListsDirty ? 'scan/RX-group lists' : '', trboPrivacyDirty ? 'privacy keys' : '', trboQuickTextDirty ? 'text messages' : '', trboBtnListsDirty ? 'one-touch / number keys' : ''].filter(Boolean).join(' + ');
    if (!confirm(
      'Write your channel edits to the XPR 6550?\n\n' +
      'Each changed item is backed up first and read back to verify; on any mismatch it is restored.\n\n' +
      `Only changed items are written (of ${n} channels${extra ? ` + ${extra}` : ''}). The radio resets to apply.`)) return;
    btn.disabled = true; setStatus('idle', 'writing to XPR 6550…'); progressTarget = { btn, label: '⬆ Writing…' }; setBusy(true);
    try {
      let r = await window.radio.mototrboWrite(trboChannels, true, trboSettingsEdits, trboNetworkEdits, trboMenuEdits, trboAccessoryEdits, trboControlEdits, trboScanEdits, trboDigSigEdits, trboDigEmerEdits, trboCapPlusEdits, qciiSysEditsList, mdcSysEditsList, trboPhoneEdits, telemetryEdits, zoneAssignEdits, zoneEdits, contactEdits, listEdits, false, privacyEdits, quickTextEdits, oneTouchEdits, programKeyEdits, trboBasicPrivacyIndex || undefined, digEmerSysEditsList, sysOps, trboZoneOrderDirty ? trboZones.map((z) => z.itemId).filter((id) => id >= 0) : undefined);
      if (!r.ok && r.needsStructuralConfirm) {
        progressTarget = null; setBusy(false);
        const ok = confirm(`This write ADDS ${r.creates ?? 0} and DELETES ${r.deletes ?? 0} item(s) on the radio (channels and/or zones).\n\n` +
          `Every item is backed up first and restored on any failure.\n\nProceed?`);
        if (!ok) { setStatus('idle', 'structural write cancelled'); return; }
        setBusy(true); progressTarget = { btn, label: '⬆ Writing…' };
        r = await window.radio.mototrboWrite(trboChannels, true, trboSettingsEdits, trboNetworkEdits, trboMenuEdits, trboAccessoryEdits, trboControlEdits, trboScanEdits, trboDigSigEdits, trboDigEmerEdits, trboCapPlusEdits, qciiSysEditsList, mdcSysEditsList, trboPhoneEdits, telemetryEdits, zoneAssignEdits, zoneEdits, contactEdits, listEdits, true, privacyEdits, quickTextEdits, oneTouchEdits, programKeyEdits, trboBasicPrivacyIndex || undefined, digEmerSysEditsList, sysOps, trboZoneOrderDirty ? trboZones.map((z) => z.itemId).filter((id) => id >= 0) : undefined);
      }
      if (!r.ok) { setStatus('bad', 'write failed (radio restored): ' + (r.error ?? '')); return; }
      if (trboPrivacyDirty) {  // remember the keys just written, so Clone/Write can load them on other radios
        const ents = trboPrivacyEdit.filter((k) => !k.redacted && /^[0-9A-F]{10}$/.test(k.key)).map((k) => ({ keyId: k.keyId, key: k.key }));
        if (ents.length) void window.radio.mototrboKeystoreSave(ents).then(() => refreshTrboSavedKeys());
      }
      if ((r as any).radioIp) setTimeout(() => setStatus('ok', `Radio IP is now ${(r as any).radioIp} — Massi will connect there (Setting ▸ Radio IP to connect)`), 50);
      trboSysOps = { adds: [], dels: [] }; trboZoneOrderDirty = false; for (const k of Object.keys(trboDigEmerEditsBy)) delete trboDigEmerEditsBy[+k];
      trboDirty = false; trboZonesDirty = false; trboContactsDirty = false; trboListsDirty = false; trboPrivacyDirty = false; trboQuickTextDirty = false; trboBtnListsDirty = false;
      for (const k of Object.keys(trboSettingsEdits)) delete trboSettingsEdits[k];
      for (const k of Object.keys(trboNetworkEdits)) delete trboNetworkEdits[k];
      for (const k of Object.keys(trboMenuEdits)) delete trboMenuEdits[k];
      for (const k of Object.keys(trboAccessoryEdits)) delete trboAccessoryEdits[k];
      for (const k of Object.keys(trboControlEdits)) delete trboControlEdits[k];
      for (const k of Object.keys(trboScanEdits)) delete trboScanEdits[k];
      for (const k of Object.keys(trboDigSigEdits)) delete trboDigSigEdits[k];
      for (const k of Object.keys(trboDigEmerEdits)) delete trboDigEmerEdits[k];
      for (const k of Object.keys(trboPhoneEdits)) delete trboPhoneEdits[k];
      trboTelemetryDirty = false;
      { const parts: string[] = [];
        if (r.written) parts.push(`${r.written} changed`);
        if (r.created) parts.push(`+${r.created} added`);
        if (r.deleted) parts.push(`−${r.deleted} deleted`);
        setStatus('ok', parts.length ? `wrote to the XPR 6550 ✓ (${parts.join(', ')})` : (r.message ?? 'no changes')); }
      ($('write') as HTMLButtonElement).disabled = true;
    } finally {
      btn.disabled = false; btn.textContent = '⬆ Write'; progressTarget = null; setBusy(false);
    }
    return;
  }
  // RT97S: write edited repeater channels + settings back.
  if (rt97Mode) {
    if (!channelsDirty && !settingsDirty) { setStatus('idle', 'no edits to write'); return; }
    if (!confirm('Write your edits to the RT97 repeater?\n\nThis overwrites the repeater\'s channels/settings (the factory calibration curve is never touched).')) return;
    btn.disabled = true; setStatus('idle', 'writing to RT97…'); progressTarget = { btn, label: '⬆ Writing…' }; setBusy(true);
    const payload: { channels?: any[]; settings?: any } = {};
    if (channelsDirty) payload.channels = channels.map((c) => ({ num: c.num, rxMHz: c.rxMHz, txMHz: c.txMHz, rxTone: c.rxTone, txTone: c.txTone, highPower: c.pwCode === 1, narrow: c.bwCode === 1 }));
    if (settingsDirty) payload.settings = { tail: !!v1Settings.tail, transit: !!v1Settings.transit, keylock: !!v1Settings.keylock, squelch: Number(v1Settings.squelch) || 0, relayDelay: Number(v1Settings.relayDelay) || 0, embed1: String(v1Settings.embed1 ?? ''), embed2: String(v1Settings.embed2 ?? '') };
    const r = await window.radio.writeRT97(payload);
    btn.disabled = false; btn.textContent = '⬆ Write'; progressTarget = null; setBusy(false);
    if (!r.ok) { setStatus('bad', 'write failed: ' + (r.error ?? '')); return; }
    channelsDirty = settingsDirty = false;
    setStatus('ok', `wrote the RT97 repeater ✓`);
    return;
  }
  // DM-32: write edited records back over the DM-32 page protocol (raw-baseline per 4 KB page; dirty-gated).
  if (dm32Mode) {
    if (!channelsDirty && !contactsDirty && !zonesDirty && !scansDirty && !radioIdsDirty && !quickTextDirty && !rxGroupsDirty && !settingsDirty && !vfoDirty && !roamChannelsDirty && !Object.values(recDirty).some(Boolean)) { setStatus('idle', 'no edits to write'); return; }
    if (!confirm('Write your edits to the DM-32?\n\nThis overwrites the matching pages on the radio. Make sure you have a backup codeplug saved from the CPS. (The calibration page is never touched.)')) return;
    btn.disabled = true; setStatus('idle', 'writing to DM-32…'); progressTarget = { btn, label: '⬆ Writing…' }; setBusy(true);
    const payload = buildDM32Payload();
    const r = await window.radio.writeDM32(payload);
    btn.disabled = false; btn.textContent = '⬆ Write'; progressTarget = null; setBusy(false);
    if (!r.ok) { setStatus('bad', 'write failed: ' + (r.error ?? '')); return; }
    channelsDirty = contactsDirty = zonesDirty = scansDirty = radioIdsDirty = quickTextDirty = rxGroupsDirty = settingsDirty = vfoDirty = roamChannelsDirty = zoneHeaderDirty = false; for (const k of Object.keys(recDirty)) delete recDirty[k];
    setStatus('ok', `wrote ${r.wrote ?? 0} page(s) to the DM-32 ✓`);
    return;
  }
  // Anytone: write edited records back over the dmrconfig protocol (raw-baseline; only dirty types sent).
  if (anytoneMode) {
    if (!channelsDirty && !contactsDirty && !zonesDirty && !radioIdsDirty && !rxGroupsDirty && !scansDirty && !settingsDirty && !anyMasterIdDirty && !anyGpsRoamDirty && !anyVfoDirty
        && !anyDtmfDirty && !anyTwoToneDirty && !anyFiveToneDirty && !anyAprsDirty && !anyRoamChDirty && !anyRoamZoneDirty && !encDirty && !anyBasicEncDirty && !anyFmDirty && !anyDtmfSetDirty && !any2toneSetDirty && !any5toneSetDirty && !anyOffsetDirty && !anyHotKeyDirty && !anyQuickCallDirty && !anyTwoToneDecDirty && !anyFiveToneFnDirty && !anySmsDirty && !anyStatusDirty && !anyAlarmDirty) { setStatus('idle', 'no edits to write'); return; }
    const rn = RADIO_NAMES[currentRadioModel()] ?? 'Anytone';
    if (!confirm(`Write your edits to the ${rn}?\n\nThis overwrites the matching records on the radio. Make sure you have a backup codeplug saved from the CPS.`)) return;
    btn.disabled = true; setStatus('idle', `writing to ${rn}…`); progressTarget = { btn, label: '⬆ Writing…' }; setBusy(true);
    const payload: { channels?: any[]; contacts?: any[]; radioIds?: any[]; zones?: any[]; groupLists?: any[]; scanLists?: any[]; settings?: Record<string, number | boolean | string>; dtmf?: any[]; twoTone?: any[]; fiveTone?: any[]; aprs?: any; talkAlias?: any; roamCh?: any[]; roamZone?: any[]; encKeys?: any[]; basicEncCodes?: string[]; fm?: { channels: number[]; vfo: number; scan?: boolean[] }; dtmfSettings?: any; twoToneSettings?: any; fiveToneSettings?: any; offsetFreqs?: number[]; hotKeys?: any[]; quickCalls?: any[]; fiveToneFns?: any[]; twoToneDec?: any[]; sms?: string[]; statusMsgs?: string[]; alarm?: any } = {};
    if (settingsDirty) payload.settings = v1Settings as Record<string, number | boolean | string>;
    if (channelsDirty) {
      // merge grid edits onto the preserved base (keeps index + admit/rxOnly/rxGroup/scanList)
      const baseByKey = new Map<number, any>(); anytoneBase.forEach((b: any) => baseByKey.set(b.index, b));
      payload.channels = channels.map((c) => anyEditorToPayload(c, baseByKey.get(anyKey(c as any)), anyKey(c as any)));
    }
    // convert the editors' 1-based list positions back to Anytone raw record-slot indices
    // keys, not list positions: every item keeps its radio slot from the read (new items get a key ≥ 100000 and a free slot
    // in planAnytoneWrite); references use keys, so a delete/insert can never shift data into another slot
    const numToChSlot = (num: number) => (channels[num - 1] ? anyKey(channels[num - 1]) : undefined);
    const posToCtSlot = (pos: number) => (contacts[pos] ? anyKey(contacts[pos]) : undefined);
    const mapDefined = <T>(arr: T[], f: (x: T) => number | undefined) => arr.map(f).filter((n): n is number => n !== undefined);
    const ctBase = new Map<number, any>(); anyContacts.forEach((b: any) => ctBase.set(b.index, b));
    if (anyVfoDirty) (payload as any).vfoChannels = anyVfos.map((c, k) => anyEditorToPayload(c, anyVfoBase[k], 4000 + k));   // VFO A/B = slots 4000/4001
    if (contactsDirty) payload.contacts = contacts.map((c: any) => { const k = anyKey(c); return { alert: 0, ...(ctBase.get(k) ?? {}), ...(c.alert !== undefined ? { alert: c.alert } : {}), index: k, type: c.callType === 0 ? 1 : c.callType === 2 ? 2 : 0, name: c.alias, id: c.dmrId }; });   // canonical → Anytone byte
    if (zonesDirty) payload.zones = zones.map((z: any) => { const members = mapDefined(z.channels as number[], numToChSlot); const pos = (k: any) => Math.max(0, members.indexOf(k));
      return { index: anyKey(z), name: z.name, members, hidden: !!z.hidden, aPos: pos(z._aKey), bPos: pos(z._bKey) }; });
    if (radioIdsDirty) payload.radioIds = radioIds.map((r2: any) => ({ index: anyKey(r2), name: r2.alias, id: r2.id }));
    if (rxGroupsDirty) payload.groupLists = rxGroups.map((g: any) => ({ index: anyKey(g), name: g.name, members: mapDefined(g.members as number[], posToCtSlot) }));
    if (scansDirty) payload.scanLists = scans.map((s: any) => ({ index: anyKey(s), name: s.name, members: mapDefined(s.channels as number[], numToChSlot),
      priSelect: s.priSelect, priCh1: s.priCh1, priCh2: s.priCh2, lookBackA: s.lookBackA, lookBackB: s.lookBackB, dropout: s.dropout, dwell: s.dwell, revert: s.revert }));
    if (anyDtmfDirty) payload.dtmf = (anyDtmf as any[]).filter((d) => !!(d.number || '').trim());   // compacted like the OEM
    if (anyTwoToneDirty) payload.twoTone = Array.from({ length: 24 }, (_, i) => (anyTwoTone as any[]).find((t) => t.index === i) ?? { index: i, toneA: 0, toneB: 0, name: '' });   // 24 fixed rows (OEM)
    if (anyTwoToneDecDirty) payload.twoToneDec = Array.from({ length: 16 }, (_, i) => anyTwoToneDec.find((t) => t.index === i) ?? { index: i, toneA: 0, toneB: 0, response: 0, name: '' });
    if (anyFiveToneDirty) payload.fiveTone = Array.from({ length: 100 }, (_, i) => (anyFiveTone as any[]).find((f) => f.index === i) ?? { index: i, standard: 0, id: '', toneMs: 70, name: '' });   // 100 fixed rows (OEM)
    if (anyFiveToneFnDirty) payload.fiveToneFns = anyFiveToneFns;
    if (anyAprsDirty) payload.aprs = anyAprs;
    if (anyTalkAliasDirty && anyTalkAlias) payload.talkAlias = anyTalkAlias;
    if (anyRoamChDirty) payload.roamCh = anyRoamCh;
    if (anyRoamZoneDirty) payload.roamZone = anyRoamZone.map((z: any) => ({ index: z.index, name: z.name, members: z.members ?? [] }));
    if (encDirty) {
      // Only lines that are On AND have a key get written. On-but-empty lines are harmless (ignored).
      const live = anyEncKeys.filter((k) => (k.key || '').length > 0);
      const bad = live.filter((k) => { const n = k.key.length; return k.type === 'AES' ? (n !== 32 && n !== 64) : n !== 10; });
      if (bad.length) { setStatus('bad', `encryption: ${bad.length} line(s) are On with the wrong key length — AES needs 32 or 64 hex, ARC4 needs 10. Fix them or turn the line Off.`); btn.disabled = false; progressTarget = null; setBusy(false); return; }
      payload.encKeys = live.map((k) => ({ type: k.type, id: k.id, key: k.key }));
    }
    if (anyBasicEncDirty) payload.basicEncCodes = anyBasicCodes.slice(0, 32);
    if (anyFmDirty) { const keep = anyFmChannels.map((f, i) => [f, i] as [number, number]).filter(([f]) => f > 0); payload.fm = { channels: keep.map(([f]) => f), vfo: anyFmVfo, scan: keep.map(([, i]) => anyFmScan[i] !== false) }; }
    if (anyDtmfSetDirty && anyDtmfSet) payload.dtmfSettings = anyDtmfSet;
    if (any2toneSetDirty && any2toneSet) payload.twoToneSettings = any2toneSet;
    if (any5toneSetDirty && any5toneSet) payload.fiveToneSettings = any5toneSet;
    if (anyOffsetDirty) payload.offsetFreqs = anyOffsetFreqs.filter((f) => f > 0);
    if (anyHotKeyDirty) payload.hotKeys = anyHotKeys;
    if (anySmsDirty) payload.sms = anySms.slice(0, 100).map((m) => (m || '').slice(0, 99));   // 100 fixed slots (OEM)
    if (anyStatusDirty) payload.statusMsgs = anyStatus.slice(0, 32).map((m) => (m || '').slice(0, 32));   // 32 fixed slots (OEM)
    if (anyQuickCallDirty) payload.quickCalls = anyQuickCalls;
    if (anyAlarmDirty && anyAlarm) payload.alarm = anyAlarm;
    if (anyMasterIdDirty) (payload as any).masterId = anyMasterId;
    if (anyGpsRoamDirty) (payload as any).gpsRoam = anyGpsRoam;
    const r = await window.radio.writeAnytone(payload);
    btn.disabled = false; btn.textContent = '⬆ Write'; progressTarget = null; setBusy(false);
    if (!r.ok) { setStatus('bad', 'write failed: ' + (r.error ?? '')); return; }
    anyAdoptRefreshed((r as any).refreshed);
    channelsDirty = contactsDirty = zonesDirty = radioIdsDirty = rxGroupsDirty = scansDirty = settingsDirty = encDirty = anyBasicEncDirty = false; anyMasterIdDirty = anyGpsRoamDirty = false; anyVfoDirty = false; if ((payload as any).vfoChannels) anyVfoBase = (payload as any).vfoChannels;
    anyDtmfDirty = anyTwoToneDirty = anyFiveToneDirty = anyAprsDirty = anyRoamChDirty = anyRoamZoneDirty = anyFmDirty = anyDtmfSetDirty = any2toneSetDirty = any5toneSetDirty = anyOffsetDirty = anyHotKeyDirty = anyQuickCallDirty = anyTwoToneDecDirty = anyFiveToneFnDirty = anySmsDirty = anyStatusDirty = anyAlarmDirty = false;
    const warns = (r as { warnings?: string[] }).warnings ?? [];
    if (warns.length) { setStatus('bad', `wrote ${r.wrote ?? 0} record(s) — ⚠ ${warns.join(' ')}`); alert('⚠ Write completed with a warning:\n\n' + warns.join('\n\n')); }
    else setStatus('ok', `wrote ${r.wrote ?? 0} record(s) to the ${rn} ✓`);
    return;
  }
  // BF-F8HP: write the 128-channel image back over the UV-5R protocol.
  if (bffMode) {
    if (!channelsDirty && !settingsDirty && !bfDtmfDirty && !bfVfoDirty) { setStatus('idle', 'no edits to write'); return; }
    if (!confirm('Write your edits to the BF-F8HP?\n\nThis overwrites the radio\'s channel memory and settings.')) return;
    btn.disabled = true; setStatus('idle', 'writing to BF-F8HP…'); progressTarget = { btn, label: '⬆ Writing…' }; setBusy(true);
    const payload: { channels?: any[]; settings?: Record<string, number | boolean>; dtmf?: { codes: string[]; ani: string; alarm: string }; vfos?: { a: any; b: any } } = {};
    if (channelsDirty) payload.channels = channels.map((c) => ({
      num: c.num, name: c.name, rxMHz: c.rxMHz, txMHz: c.txMHz,
      rxTone: c.rxTone, txTone: c.txTone, powerCode: c.pwCode, wideCode: c.bwCode, scan: !!(c as any).scanAdd,
      scode: (c as any).scode, pttid: (c as any).pttid, bcl: !!(c as any).bcl, txNone: !!(c as any).txNone,
    }));
    if (settingsDirty) payload.settings = v1Settings as Record<string, number | boolean>;
    if (bfDtmfDirty) payload.dtmf = bfDtmf;
    if (bfVfoDirty) payload.vfos = bfVfos;
    const r = await window.radio.writeBFF8HP(payload);
    btn.disabled = false; btn.textContent = '⬆ Write'; progressTarget = null; setBusy(false);
    if (!r.ok) { setStatus('bad', 'write failed: ' + (r.error ?? '')); return; }
    channelsDirty = settingsDirty = bfDtmfDirty = bfVfoDirty = false;
    setStatus('ok', `wrote the BF-F8HP ✓`);
    return;
  }
  // V1 + an opened OEM .tw: write the WHOLE codeplug to the radio (the OEM's Open-then-Write).
  if (v1Mode && v1TwImage && !v1FromRadio) {
    if (!confirm('Write this whole codeplug file to the HD2 V1?\n\nThis replaces the radio\'s channels, contacts, zones, RX group lists, quick text and all settings with the file (the radio reboots to save). The FreqSet table and the address book are not written.')) return;
    btn.disabled = true; setStatus('idle', 'writing the codeplug file to the V1 radio…'); progressTarget = { btn, label: '⬆ Writing…' }; setBusy(true);
    const r = await window.radio.writeV1Image(buildV1Payload(false) as Record<string, unknown>);
    btn.disabled = false; btn.textContent = '⬆ Write'; progressTarget = null; setBusy(false);
    if (!r.ok) { setStatus('bad', 'write failed: ' + (r.error ?? '')); return; }
    setStatus('ok', `wrote the codeplug file to the radio ✓ (${r.chunksWritten ?? 0} pages/chunks) — it reboots to apply`);
    return;
  }
  // V1 radio: write edited channels back over the C7000 protocol (existing channels only).
  if (v1Mode && v1FromRadio) {
    if (!channelsDirty && !radioIdsDirty && !contactsDirty && !settingsDirty && !zonesDirty && !rxGroupsDirty && !quickTextDirty && !v1OneKeyDirty && !v1EncDirty && !v1DtmfDirty && !v1FmDirty && !v1VfoDirty && !v1FsDirty) { setStatus('idle', 'no edits to write'); return; }
    if (!confirm('Write your edits to the HD2 V1?\n\nThis changes the radio (it reboots to save).')) return;
    btn.disabled = true; setStatus('idle', 'writing to V1 radio…'); progressTarget = { btn, label: '⬆ Writing…' }; setBusy(true);
    const payload = buildV1Payload(false);   // incl. FreqSet (bank 0x0E) + the OEM "Update the Radio system time" choice
    const r = await window.radio.writeV1(payload);
    btn.disabled = false; btn.textContent = '⬆ Write'; progressTarget = null; setBusy(false);
    if (!r.ok) { setStatus('bad', 'write failed: ' + (r.error ?? '')); return; }
    channelsDirty = false; radioIdsDirty = false; contactsDirty = false; settingsDirty = false; zonesDirty = false; quickTextDirty = false; v1OneKeyDirty = false; v1EncDirty = false; v1DtmfDirty = false; v1FmDirty = false; v1FreqsetDirty = false; v1VfoDirty = false; v1FsDirty = false;
    v1FsDirty = false;
    setStatus('ok', `wrote ${r.chunksWritten ?? 0} block group(s) to the radio ✓ — it reboots to apply`);
    return;
  }
  const anyDirty = settingsDirty || channelsDirty || zonesDirty || radioIdsDirty || contactsDirty || rxGroupsDirty ||
    quickTextDirty || scansDirty || dmrBasicDirty || alarmsDirty || dtmfDirty || dtmfSettingDirty || vfoScanDirty ||
    fmSettingDirty || fmDirty || oneTouchDirty || encDirty || anyBasicEncDirty || anyDtmfDirty || anyTwoToneDirty || anyFiveToneDirty || anyAprsDirty || anyTalkAliasDirty || anyRoamChDirty || anyRoamZoneDirty || anyFmDirty || anyDtmfSetDirty || any2toneSetDirty || any5toneSetDirty || anyOffsetDirty || anyHotKeyDirty || anyQuickCallDirty || anyTwoToneDecDirty || anyFiveToneFnDirty || anySmsDirty || anyStatusDirty || anyAlarmDirty || anyVfoDirty;
  let reflash = false;
  if (!anyDirty) {
    if (!codeplugLoaded) { setStatus('ok', 'nothing to write — Read or Open a codeplug first'); return; }
    markAllDirty(); reflash = true; // re-flash the whole loaded codeplug so you can write again
  }
  btn.disabled = true;
  const jobs: string[] = [];
  if (settingsDirty) jobs.push('settings');
  if (channelsDirty) jobs.push('channels');
  if (zonesDirty) jobs.push('zones');
  if (radioIdsDirty) jobs.push('radio IDs');
  if (contactsDirty) jobs.push('contacts');
  if (rxGroupsDirty) jobs.push('RX groups');
  if (quickTextDirty) jobs.push('quick text');
  if (scansDirty) jobs.push('scan lists');
  if (dmrBasicDirty) jobs.push('DMR basic');
  if (alarmsDirty) jobs.push('alarm');
  if (dtmfDirty) jobs.push('DTMF');
  if (dtmfSettingDirty) jobs.push('DTMF settings');
  if (vfoScanDirty) jobs.push('VFO scan');
  if (fmSettingDirty) jobs.push('FM settings');
  if (fmDirty) jobs.push('FM');
  if (oneTouchDirty) jobs.push('one touch');
  if (encDirty) jobs.push('keys');
  setStatus('idle', (reflash ? 're-flashing full codeplug: ' : 'writing ') + jobs.join(' + ') + '…');
  progressTarget = { btn, label: '⬆ Writing…' }; setBusy(true);
  try {
    if (settingsDirty) { const r = await window.radio.applySettings(buildSettingsEdit()); if (!r.ok) throw new Error('settings: ' + r.error); settingsDirty = false; }
    if (channelsDirty) { const r = await window.radio.writeChannels(channels, v3VfoDirty ? v3Vfos : undefined); if (!r.ok) throw new Error('channels: ' + r.error); if (r.channels) channels = r.channels; if (r.vfoChannels) v3Vfos = r.vfoChannels; channelsDirty = false; v3VfoDirty = false; renderGrid(); }
    if (zonesDirty) { const r = await window.radio.writeZones(zones); if (!r.ok) throw new Error('zones: ' + r.error); if (r.zones) zones = r.zones; zonesDirty = false; renderZones(); }
    if (radioIdsDirty) { const r = await window.radio.writeRadioIds(radioIds); if (!r.ok) throw new Error('radio IDs: ' + r.error); if (r.radioIds) radioIds = r.radioIds; radioIdsDirty = false; renderRadioIds(); }
    if (contactsDirty) { const r = await window.radio.writeContacts(contacts); if (!r.ok) throw new Error('contacts: ' + r.error); if (r.contacts) contacts = r.contacts; contactsDirty = false; renderContacts(); }
    if (rxGroupsDirty) { const r = await window.radio.writeRxGroups(rxGroups); if (!r.ok) throw new Error('RX groups: ' + r.error); if (r.rxGroups) rxGroups = r.rxGroups; rxGroupsDirty = false; renderRxGroups(); }
    if (quickTextDirty) { const r = await window.radio.writeQuickText(quickText); if (!r.ok) throw new Error('quick text: ' + r.error); if (r.quickText) quickText = r.quickText; quickTextDirty = false; renderQuickText(); }
    if (scansDirty) { const r = await window.radio.writeScans(scans); if (!r.ok) throw new Error('scan lists: ' + r.error); if (r.scans) scans = r.scans; scansDirty = false; renderScans(); }
    if (dmrBasicDirty) { const r = await window.radio.writeDmrBasic(buildDmrBasic()); if (!r.ok) throw new Error('DMR basic: ' + r.error); if (r.dmrBasic) dmrBasic = r.dmrBasic; dmrBasicDirty = false; renderDmrBasic(); }
    if (alarmsDirty) { const r = await window.radio.writeAlarms(alarms); if (!r.ok) throw new Error('alarm: ' + r.error); if (r.alarms) alarms = r.alarms; alarmsDirty = false; renderAlarms(); }
    if (dtmfDirty) { const r = await window.radio.writeDtmf(dtmf); if (!r.ok) throw new Error('DTMF: ' + r.error); if (r.dtmf) dtmf = r.dtmf; dtmfDirty = false; renderDtmf(); }
    if (dtmfSettingDirty && dtmfSetting) { const r = await window.radio.writeDtmfSetting(buildDtmfSetting()); if (!r.ok) throw new Error('DTMF settings: ' + r.error); if (r.dtmfSetting) dtmfSetting = r.dtmfSetting; dtmfSettingDirty = false; renderDtmfSetting(); }
    if (vfoScanDirty && vfoScan) { const r = await window.radio.writeVfoScan(buildVfoScan()); if (!r.ok) throw new Error('VFO scan: ' + r.error); if (r.vfoScan) vfoScan = r.vfoScan; vfoScanDirty = false; renderVfoScan(); }
    if (fmSettingDirty && fmSetting) { const r = await window.radio.writeFmSetting(buildFmSetting()); if (!r.ok) throw new Error('FM settings: ' + r.error); if (r.fmSetting) fmSetting = r.fmSetting; fmSettingDirty = false; renderFmSetting(); }
    if (fmDirty) { const r = await window.radio.writeFm(fm); if (!r.ok) throw new Error('FM: ' + r.error); if (r.fm) fm = r.fm; fmDirty = false; renderFm(); }
    if (oneTouchDirty) { const r = await window.radio.writeOneTouch(oneTouch); if (!r.ok) throw new Error('one touch: ' + r.error); if (r.oneTouch) oneTouch = r.oneTouch; oneTouchDirty = false; renderOneTouch(); }
    if (encDirty) { const r = await window.radio.applyEncryption(encryption); if (!r.ok) throw new Error('keys: ' + r.error); if (r.encryption) encryption = r.encryption; encDirty = false; renderEnc(); }
    setStatus('ok', 'written ✓ — power-cycle the radio'); $('progress').textContent = '';
  } catch (e: any) { setStatus('bad', String(e?.message ?? e)); }
  progressTarget = null; setBusy(false);
  btn.textContent = '⬆ Write';
  btn.disabled = false;
};

// ---- encryption keys ----
let encryption: EncKey[] = [];
let encType = 0;
// fill the key-type dropdown once at startup (independent of reading the radio)
(() => {
  const sel = $<HTMLSelectElement>('encType');
  sel.innerHTML = ENC_TYPE_NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join('');
  sel.onchange = () => { encType = parseInt(sel.value, 10); renderEnc(); };
})();
function populateEnc() {
  $<HTMLSelectElement>('encType').value = String(encType);
  setCount('c-enc', String(encryption.filter((k) => k.enabled).length));
  renderEnc();
}
// OEM tabs: keyType 0 Normal (4 hex) · 2 ARC4 (14) · 3 AES128 (32) · 4 AES256 (64); 16 keys per tab.
const V3_ENC_TABS: Array<[number, string, number]> = [[0, 'Normal Encryption', 4], [2, 'ARC4 Algorithm', 14], [3, 'AES128 Algorithm', 32], [4, 'AES256 Algorithm', 64]];
function renderEnc() {
  if (encType === 1) encType = 0;   // Enhanced has no OEM tab
  const tabs = document.getElementById('encTabs');
  if (tabs) {
    tabs.innerHTML = V3_ENC_TABS.map(([t, lab]) => `<button class="oem-tab${t === encType ? ' active' : ''}" data-et="${t}">${lab}</button>`).join('');
    tabs.querySelectorAll<HTMLButtonElement>('button[data-et]').forEach((b) => b.addEventListener('click', () => { encType = parseInt(b.dataset.et!, 10); renderEnc(); }));
  }
  const len = V3_ENC_TABS.find(([t]) => t === encType)?.[2] ?? 64;
  const rows = encryption.filter((k) => k.keyType === encType && k.index < 16);
  // OEM HD2 EncryptList = No. | Key Value (+ Massi's Alias column, kept at the owner's request — PARITY_GAPS). Shown = the first <tab width> hex digits of the
  // 32 stored key bytes (empty slots read FFFF…); edits keep hex only, cut to the width, and on blur pad LEFT with '0'
  // to the width (OEM EncryptPasswordOnBlur).
  const shown = (k: EncKey) => ((k as any).keyFull ?? k.keyHex ?? '').toUpperCase().slice(0, len);
  $('encRows').innerHTML = rows.map((k) => `<tr data-ki="${k.index}">
    <td class="num">${k.index + 1}</td>
    <td><input type="text" class="e-key" maxlength="${len}" value="${esc(shown(k))}" style="width:${Math.min(560, 40 + len * 9)}px;font-family:ui-monospace,monospace"></td>
    <td><input type="text" class="e-alias" maxlength="16" value="${esc(k.alias)}" style="width:150px"></td></tr>`).join('');
  $('encRows').querySelectorAll<HTMLTableRowElement>('tr[data-ki]').forEach((tr) => {
    const k = encryption.find((x) => x.keyType === encType && x.index === parseInt(tr.dataset.ki!, 10))!;
    tr.querySelector<HTMLInputElement>('.e-alias')!.addEventListener('input', (e) => { k.alias = (e.target as HTMLInputElement).value; k.dirty = true; encDirty = true; });
    const inp = tr.querySelector<HTMLInputElement>('.e-key')!;
    inp.addEventListener('input', () => {
      const raw = inp.value;
      // Paste the OEM CPS key string (base64-style) → real hex; otherwise hex only, OEM fixed length.
      let hex = /[^0-9a-fA-F]/.test(raw) && raw.length > len ? oemAesToHex(raw) : raw.replace(/[^0-9a-fA-F]/g, '');
      inp.value = hex.toUpperCase().slice(0, len);
    });
    inp.addEventListener('change', () => {
      const hex = inp.value.replace(/[^0-9a-fA-F]/g, '').toUpperCase().slice(0, len).padStart(len, '0');
      inp.value = hex;
      k.keyHex = hex; (k as any).keyFull = hex; k.length = Math.floor(hex.length / 2); k.dirty = true; encDirty = true; k.enabled = true;
    });
  });
}

// OEM EncryptList Export/Import: CSV with one "Key Value" column, one row per slot (16), file <Tab>_yyyyMMdd_HHmmss.csv.
// Import: rows with a key replace slots 1..N in order (others kept); a non-hex key rejects the whole import; keys are
// cut / left-padded with '0' to the tab width (OEM OnImport).
const V3_ENC_FILE: Record<number, string> = { 0: 'NormalEncryption', 2: 'ARC4Algorithm', 3: 'AES128Algorithm', 4: 'AES256Algorithm' };
$('enc-export').onclick = () => {
  const len = V3_ENC_TABS.find(([t]) => t === encType)?.[2] ?? 64;
  const rows = encryption.filter((k) => k.keyType === encType && k.index < 16).sort((a, b) => a.index - b.index);
  const d = new Date(); const p2 = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  v3ExportCsv(`${V3_ENC_FILE[encType] ?? 'Encryption'}_${stamp}.csv`, ['Key Value'], rows.map((k) => [((k as any).keyFull ?? k.keyHex ?? '').toUpperCase().slice(0, len)]));
};
$('enc-import').onclick = () => v3ImportCsv((rows) => {
  const len = V3_ENC_TABS.find(([t]) => t === encType)?.[2] ?? 64;
  const keys = rows.map((r) => (r[0] ?? '').trim()).filter((v) => v !== '').slice(0, 16);
  if (keys.some((v) => !/^[0-9a-fA-F]+$/.test(v))) { setStatus('bad', 'Import failed: Key Value must be hex (0-9, A-F).'); return; }
  keys.forEach((v, i) => {
    const k = encryption.find((x) => x.keyType === encType && x.index === i); if (!k) return;
    const hex = (v.length > len ? v.slice(0, len) : v.padStart(len, '0')).toUpperCase();
    k.keyHex = hex; (k as any).keyFull = hex; k.length = Math.floor(hex.length / 2); k.enabled = true; k.dirty = true;
  });
  encDirty = true; renderEnc(); setStatus('ok', `Imported ${keys.length} key(s).`);
});

// ---- zones (master list + two-column move-over editor) ----
let zoneMaxCh = 16;  // channels-per-zone cap: 16 stock, 32 in MassiOS M1.0 mode
let znSel = -1;
const chName = (num: number) => { const c = v1Mode ? channels[num - 1] : (channels.find((x) => x.num === num) ?? channels[num - 1]); return c ? `${num}  ${c.name || '—'}` : String(num); };
const selectedVals = (id: string) => Array.from(($<HTMLSelectElement>(id)).selectedOptions).map((o) => parseInt(o.value, 10));

// ── HD2 V1 three-pane editors = 1:1 the OEM V1.10 "Zone Information" and "RX Group Lists" screens: a fixed numbered
// list (number | alias, alias edited in the cell) with + Add · - Del · ↑ · ↓ under it, a red "Available …" grid, → / ←
// between, and a red "Selected …" grid (zones add ↑ / ↓ to reorder the selection). Title = "<screen> - <selected no.>".
function v1Grid(cols: string[], rows: Array<{ key: number; cells: string[] }>, sel: number | null, id: string, blankRows = 0): string {
  const body = rows.map((r) => `<tr data-k="${r.key}"${r.key === sel ? ' class="sel"' : ''}>${r.cells.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')
    + Array.from({ length: Math.max(0, blankRows - rows.length) }, () => `<tr>${cols.map(() => '<td>&nbsp;</td>').join('')}</tr>`).join('');
  return `<div class="gridwrap"><table class="grid" id="${id}"><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
}
function v1PickRow(tableId: string, onPick: (k: number) => void) {
  document.querySelectorAll<HTMLTableRowElement>(`#${tableId} tbody tr[data-k]`).forEach((tr) => tr.addEventListener('click', () => onPick(parseInt(tr.dataset.k!, 10))));
}
let znV1Avail = -1, znV1Selected = -1;
const v1ChType = (n: number) => (channels[n - 1]?.modeCode === 1 ? 'Digital CH' : 'Analog CH');
function renderV1Zones() {
  const host = document.getElementById('znV1'); if (!host) return;
  host.hidden = false; for (const id of ['znGenHead', 'znGenBody']) { const e = document.getElementById(id); if (e) e.hidden = true; }
  setCount('c-zones', String(zones.length));
  if (znSel >= zones.length) znSel = zones.length - 1;
  if (znSel < 0 && zones.length) znSel = 0;
  const z = znSel >= 0 ? zones[znSel] : undefined;
  const inZ = new Set(z?.channels ?? []);
  const availRows = z ? channels.map((_, i) => i + 1).filter((n) => !inZ.has(n) && !(channels[n - 1] as any).empty).map((n) => ({ key: n, cells: [String(n), channels[n - 1]?.name ?? '', v1ChType(n)] })) : [];
  const selRows = (z?.channels ?? []).map((n) => ({ key: n, cells: [String(n), channels[n - 1]?.name ?? '', v1ChType(n)] }));
  const zoneRows = Array.from({ length: 256 }, (_, i) => `<tr data-i="${i}"${i === znSel ? ' class="sel"' : ''}><td class="num">${i + 1}</td><td>${zones[i] ? `<input class="znv1-alias" data-i="${i}" maxlength="14" value="${esc(zones[i].name)}" style="width:120px;border:none;background:transparent">` : '&nbsp;'}</td></tr>`).join('');
  host.innerHTML = `<div class="v1-oem-title">Zone Information - ${znSel + 1 || 1}</div>
    <div class="v1-3pane" style="margin-top:8px">
      <div><div class="red">&nbsp;</div><div class="gridwrap" style="width:220px"><table class="grid" id="znv1Zones"><thead><tr><th>Zone</th><th>Zone Alias</th></tr></thead><tbody>${zoneRows}</tbody></table></div>
        <div class="frow" style="gap:6px;margin-top:8px"><button id="znv1-add">+ Add</button><button id="znv1-del"${znSel < 0 ? ' disabled' : ''}>- Del</button>
        <button id="znv1-up"${znSel <= 0 ? ' disabled' : ''}>↑</button><button id="znv1-dn"${znSel < 0 || znSel >= zones.length - 1 ? ' disabled' : ''}>↓</button></div></div>
      <div style="width:280px"><div class="red">Available Channels</div>${v1Grid(['CH', 'CH Alias', 'Channel Type'], availRows, znV1Avail, 'znv1Avail', 28)}</div>
      <div class="mv"><button id="znv1-to"${znV1Avail < 0 || !z ? ' disabled' : ''}>➡</button><button id="znv1-from"${znV1Selected < 0 ? ' disabled' : ''}>⬅</button></div>
      <div style="width:280px"><div class="red">Selected Channels</div>${v1Grid(['CH', 'CH Alias', 'Channel Type'], selRows, znV1Selected, 'znv1Sel', 28)}</div>
      <div class="mv"><button id="znv1-sup"${znV1Selected < 0 ? ' disabled' : ''}>⬆</button><button id="znv1-sdn"${znV1Selected < 0 ? ' disabled' : ''}>⬇</button></div>
    </div>`;
  host.querySelectorAll<HTMLTableRowElement>('#znv1Zones tbody tr').forEach((tr) => tr.addEventListener('click', (ev) => {
    const i = parseInt(tr.dataset.i!, 10); if (i >= zones.length || (ev.target as HTMLElement).tagName === 'INPUT' && i === znSel) return;
    znSel = i; znV1Avail = -1; znV1Selected = -1; renderV1Zones(); }));
  host.querySelectorAll<HTMLInputElement>('input.znv1-alias').forEach((inp) => inp.addEventListener('input', () => { zones[parseInt(inp.dataset.i!, 10)].name = inp.value; zonesDirty = true; }));
  v1PickRow('znv1Avail', (k) => { znV1Avail = k; renderV1Zones(); });
  v1PickRow('znv1Sel', (k) => { znV1Selected = k; renderV1Zones(); });
  ($('znv1-add') as HTMLButtonElement).onclick = () => { if (zones.length >= 256) return; /* OEM: 256 zones */ zones.push({ name: 'Zone' + (zones.length + 1), channels: [] }); znSel = zones.length - 1; zonesDirty = true; renderV1Zones(); };
  ($('znv1-del') as HTMLButtonElement).onclick = () => { if (znSel < 0) return; zones.splice(znSel, 1); znSel = Math.min(znSel, zones.length - 1); zonesDirty = true; renderV1Zones(); };
  ($('znv1-up') as HTMLButtonElement).onclick = () => { if (znSel <= 0) return; [zones[znSel - 1], zones[znSel]] = [zones[znSel], zones[znSel - 1]]; znSel--; zonesDirty = true; renderV1Zones(); };
  ($('znv1-dn') as HTMLButtonElement).onclick = () => { if (znSel < 0 || znSel >= zones.length - 1) return; [zones[znSel + 1], zones[znSel]] = [zones[znSel], zones[znSel + 1]]; znSel++; zonesDirty = true; renderV1Zones(); };
  ($('znv1-to') as HTMLButtonElement).onclick = () => { if (!z || znV1Avail < 0 || z.channels.length >= 63) return; z.channels.push(znV1Avail); znV1Avail = -1; zonesDirty = true; renderV1Zones(); };
  ($('znv1-from') as HTMLButtonElement).onclick = () => { if (!z || znV1Selected < 0) return; z.channels = z.channels.filter((n) => n !== znV1Selected); znV1Selected = -1; zonesDirty = true; renderV1Zones(); };
  const mv = (d: number) => { if (!z) return; const i = z.channels.indexOf(znV1Selected), j = i + d; if (i < 0 || j < 0 || j >= z.channels.length) return; [z.channels[i], z.channels[j]] = [z.channels[j], z.channels[i]]; zonesDirty = true; renderV1Zones(); };
  ($('znv1-sup') as HTMLButtonElement).onclick = () => mv(-1);
  ($('znv1-sdn') as HTMLButtonElement).onclick = () => mv(1);
}
// HD2 V3 "Zone List" = OEM grid: No. · Area Name (inline, 12 chars) · Channel Count · Operation (✎ "Channel List" checkbox
// dialog · 🗑). Add (default "Zone<N>", max 64) · Export · Import. The OEM keeps the last zone and at least one channel per zone.
function renderV3Zones() {
  const host = document.getElementById('znV3'); if (!host) return;
  v3ShowOwn('znV3', ['znGenHead', 'znGenBody'], true);
  setCount('c-zones', String(zones.length));
  v3ListScreen(host, {
    cols: ['No.', 'Area Name', 'Channel Count'],
    rows: zones.map((z) => [`<input class="zv-name" maxlength="12" value="${esc(z.name)}" style="width:160px">`, String(z.channels.length)]),
    onAdd: () => { if (zones.length >= 64) return; zones.push({ name: `Zone${zones.length + 1}`, channels: channels.length ? [channels[0].num] : [] }); zonesDirty = true; renderV3Zones(); },
    onExport: () => ($('zn-export') as HTMLButtonElement).click(), onImport: () => ($('zn-import') as HTMLButtonElement).click(),
    onEdit: (i) => v3PickDialog('Channel List', channels.map((c): [number, string] => [c.num, c.name || String(c.num)]), zones[i].channels, zoneMaxCh, (sel) => {
      if (!sel.length) { setStatus('bad', 'A zone must keep at least one channel (as in the OEM).'); return; }
      zones[i].channels = sel; zonesDirty = true; renderV3Zones(); }),
    onDelete: (i) => { zones.splice(i, 1); zonesDirty = true; renderV3Zones(); }, keepLast: true,
    wire: (tr, i) => tr.querySelector<HTMLInputElement>('.zv-name')!.addEventListener('input', (e) => { zones[i].name = (e.target as HTMLInputElement).value; zonesDirty = true; }),
  });
}
function renderZones() {
  if (dm32Mode) { renderDM32Zones(); return; } dmOwnOff('view-zones');
  if (v1Mode) { v3ShowOwn('znV3', [], false); renderV1Zones(); return; }
  if (isV3()) { renderV3Zones(); return; }
  v3ShowOwn('znV3', ['znGenHead', 'znGenBody'], false);
  { const v = document.getElementById('znV1'); if (v && !v.hidden) { v.hidden = true; v.innerHTML = ''; for (const id of ['znGenHead', 'znGenBody']) { const e = document.getElementById(id); if (e) e.hidden = false; } } }
  setCount('c-zones', String(zones.length));
  $('znlist').innerHTML = zones.map((z, i) => `<div class="row${i === znSel ? ' sel' : ''}" data-i="${i}">
    <span>${esc(z.name) || '—'}${z.hidden ? ' <span class="muted" style="font-size:11px">(hidden)</span>' : ''}</span><span class="c">${z.channels.length}</span></div>`).join('') ||
    '<div class="placeholder">No zones.</div>';
  $('znlist').querySelectorAll<HTMLElement>('.row').forEach((row) =>
    row.addEventListener('click', () => { znSel = parseInt(row.dataset.i!, 10); renderZones(); }));
  ($<HTMLButtonElement>('zn-del')).disabled = znSel < 0;
  ($<HTMLButtonElement>('zn-up')).disabled = znSel <= 0;
  ($<HTMLButtonElement>('zn-dn')).disabled = znSel < 0 || znSel >= zones.length - 1;
  renderZoneDetail();
}
// Reorder the zones themselves (changes the order the radio shows them). Rebuild writes the whole block in array order.
function moveZone(dir: number) {
  if (znSel < 0) return;
  const j = znSel + dir;
  if (j < 0 || j >= zones.length) return;
  [zones[znSel], zones[j]] = [zones[j], zones[znSel]];
  znSel = j; zonesDirty = true; renderZones();
}

function renderZoneDetail() {
  const d = $('zndetail');
  if (znSel < 0 || !zones[znSel]) { d.className = 'detail empty'; d.textContent = 'Select a zone to edit its channels.'; return; }
  const z = zones[znSel]; d.className = 'detail';
  const inSet = new Set(z.channels);
  const avail = channels.map((_, i) => i + 1).filter((n) => !inSet.has(n));
  d.innerHTML = `
    <div class="frow"><label class="name">Zone name</label>
      <input id="zn-name-input" type="text" maxlength="${anytoneMode ? 16 : 14}" value="${esc(z.name)}" style="width:220px">
      ${anytoneMode ? `<label style="margin-left:18px;display:inline-flex;align-items:center;gap:6px;font-weight:400">
        <input id="zn-hidden" type="checkbox" ${z.hidden ? 'checked' : ''}> Zone Hide</label>` : ''}</div>
    ${anytoneMode ? (() => { const za: any = z; const opts = (key: number | undefined) => z.channels.map((n) => { const k = (channels[n - 1] as any)?._k; return `<option value="${k}"${k === key ? ' selected' : ''}>${esc(chName(n))}</option>`; }).join('');
      return `<div class="frow" style="gap:14px;margin:6px 0"><label>A Channel <select id="zn-a">${opts(za._aKey)}</select></label><label>B Channel <select id="zn-b">${opts(za._bKey)}</select></label>
        <span class="muted" style="font-size:12px">Order By</span><button id="zn-ord-id" class="mini">ID</button><button id="zn-ord-name" class="mini">Name</button></div>`; })() : ''}
    <div class="dual">
      <div class="dualcol"><div class="dualhdr">Available channels (${avail.length})</div>
        <select id="zn-avail" multiple>${avail.map((n) => `<option value="${n}">${esc(chName(n))}</option>`).join('')}</select></div>
      <div class="dualbtns">
        <button id="zn-mv-add">Add →</button>
        <button id="zn-mv-rem">← Remove</button>
        <button id="zn-mv-up">↑ Up</button>
        <button id="zn-mv-dn">↓ Down</button></div>
      <div class="dualcol"><div class="dualhdr">In this zone (${z.channels.length}/${zoneMaxCh})</div>
        <select id="zn-inzone" multiple>${z.channels.map((n) => `<option value="${n}">${esc(chName(n))}</option>`).join('')}</select></div>
    </div>`;
  $('zn-name-input').addEventListener('input', (e) => {
    z.name = (e.target as HTMLInputElement).value; zonesDirty = true;
    const lab = $('znlist').querySelector<HTMLElement>(`.row[data-i="${znSel}"] span`); if (lab) lab.textContent = z.name || '—';
  });
  document.getElementById('zn-hidden')?.addEventListener('change', (e) => { z.hidden = (e.target as HTMLInputElement).checked; zonesDirty = true; renderZones(); });
  document.getElementById('zn-a')?.addEventListener('change', (e) => { (z as any)._aKey = Number((e.target as HTMLSelectElement).value); zonesDirty = true; });
  document.getElementById('zn-b')?.addEventListener('change', (e) => { (z as any)._bKey = Number((e.target as HTMLSelectElement).value); zonesDirty = true; });
  const ord = (by: 'id' | 'name') => { z.channels.sort((a, b) => by === 'id' ? a - b : chName(a).localeCompare(chName(b))); zonesDirty = true; rerenderZoneDetail(); };   // OEM "Order By" on the member list
  document.getElementById('zn-ord-id')?.addEventListener('click', () => ord('id'));
  document.getElementById('zn-ord-name')?.addEventListener('click', () => ord('name'));
  const moveSel = (dir: number) => {
    const s = selectedVals('zn-inzone'); if (!s.length) return;
    const idxs = s.map((n) => z.channels.indexOf(n)).sort((a, b) => dir < 0 ? a - b : b - a);
    for (const i of idxs) { const j = i + dir; if (j < 0 || j >= z.channels.length) continue; [z.channels[i], z.channels[j]] = [z.channels[j], z.channels[i]]; }
    zonesDirty = true; rerenderZoneDetail();
    const keep = new Set(s); Array.from(($<HTMLSelectElement>('zn-inzone')).options).forEach((o) => { if (keep.has(parseInt(o.value, 10))) o.selected = true; });
  };
  $('zn-mv-add').onclick = () => { const at = $<HTMLSelectElement>('zn-avail').selectedIndex; for (const n of selectedVals('zn-avail')) { if (z.channels.length >= zoneMaxCh) break; if (!z.channels.includes(n)) z.channels.push(n); } zonesDirty = true; rerenderZoneDetail(); selectAt('zn-avail', at); };
  $('zn-mv-rem').onclick = () => { const at = $<HTMLSelectElement>('zn-inzone').selectedIndex; const rem = new Set(selectedVals('zn-inzone')); z.channels = z.channels.filter((n) => !rem.has(n)); zonesDirty = true; rerenderZoneDetail(); selectAt('zn-inzone', at); };
  $('zn-mv-up').onclick = () => moveSel(-1);
  $('zn-mv-dn').onclick = () => moveSel(1);
  // double-click to move a single channel across
  $('zn-avail').addEventListener('dblclick', () => { if (z.channels.length >= zoneMaxCh) return; const at = $<HTMLSelectElement>('zn-avail').selectedIndex; const n = selectedVals('zn-avail')[0]; if (n && !z.channels.includes(n)) { z.channels.push(n); zonesDirty = true; rerenderZoneDetail(); selectAt('zn-avail', at); } });
  $('zn-inzone').addEventListener('dblclick', () => { const at = $<HTMLSelectElement>('zn-inzone').selectedIndex; const n = selectedVals('zn-inzone')[0]; if (n) { z.channels = z.channels.filter((x) => x !== n); zonesDirty = true; rerenderZoneDetail(); selectAt('zn-inzone', at); } });
}
// Re-render the zone detail but KEEP both lists' scroll positions — Add/Remove/move must not jump to top.
function rerenderZoneDetail() {
  const a = document.getElementById('zn-avail'), b = document.getElementById('zn-inzone');
  const as = a ? a.scrollTop : 0, bs = b ? b.scrollTop : 0;
  renderZoneDetail();
  const a2 = document.getElementById('zn-avail'); if (a2) a2.scrollTop = as;
  const b2 = document.getElementById('zn-inzone'); if (b2) b2.scrollTop = bs;
}
// After Add/Remove, re-select the item now sitting at the same spot so repeated clicks walk down the list.
function selectAt(id: string, idx: number) {
  const el = document.getElementById(id) as HTMLSelectElement | null;
  if (!el || !el.options.length || idx < 0) return;
  el.selectedIndex = Math.min(idx, el.options.length - 1);
  el.focus();
}
$('zn-add').onclick = () => {
  if (trboIsMode()) {
    const nextIdx = (trboZones.reduce((m, z) => Math.max(m, z.zoneIndex), 0)) + 1;
    const z = { itemId: trboNewZoneSeq--, name: 'Zone ' + (trboZones.filter((zz) => !zz.isPool).length + 1), zoneIndex: nextIdx, zoneType: 1, isPool: false, channelNumbers: [] as number[] };
    trboZones.push(z); trboZoneMembers[z.itemId] = []; trboZoneSelIdx = trboZones.length - 1;
    trboZonesDirty = true; ($('write') as HTMLButtonElement).disabled = false; renderTrboZones(trboZones);
    setCount('c-zones', String(trboZones.length));
    return;
  }
  zones.push({ name: 'Zone ' + (zones.length + 1), channels: [] }); znSel = zones.length - 1; zonesDirty = true; renderZones();
};
$('zn-del').onclick = () => {
  if (trboIsMode()) {
    const i = trboZoneSelIdx; const z = trboZones[i];
    if (!z || z.isPool) { setStatus('idle', 'Select a zone to delete (the channel pool cannot be deleted).'); return; }
    if (!confirm(`Delete zone "${z.name || '(unnamed)'}"?\n\nThe channels themselves stay in the pool; only this zone and its channel assignments are removed.`)) return;
    trboZones.splice(i, 1); delete trboZoneMembers[z.itemId];
    trboZoneSelIdx = Math.min(i, trboZones.length - 1);
    trboZonesDirty = true; ($('write') as HTMLButtonElement).disabled = false; renderTrboZones(trboZones);
    setCount('c-zones', String(trboZones.length));
    return;
  }
  if (znSel < 0) return; zones.splice(znSel, 1); znSel = Math.min(znSel, zones.length - 1); zonesDirty = true; renderZones();
};
$('zn-up').onclick = () => moveZone(-1);
$('zn-dn').onclick = () => moveZone(1);
// MassiOS 32-ch zone mode is AUTO-DETECTED from the data on Read/Open (stock 48-byte vs MassiOS 80-byte
// records) — no manual toggle. Writes reuse whatever format the backend detected, so they can't mismatch.

// ---- radio IDs ----
let ridSel = -1;
// HD2 V1 "ID Setting" = 1:1 the OEM V1.10 grid: No. | Radio ID | Radio Name, every one of the 32 slots shown as a
// fixed numbered row (blank slots blank + editable in place), no Add/Delete buttons. The radio stores the list
// contiguously (first empty slot ends it), so typing into a blank row appends; clearing both cells removes the row.
function renderV1RadioIds() {
  setCount('c-rid', String(radioIds.length));
  ($('ridHead') as HTMLElement).hidden = true; ($('ridToolbar') as HTMLElement).hidden = true; ($('ridV1Title') as HTMLElement).hidden = false;
  $('ridThead').innerHTML = '<tr><th class="num">No.</th><th>Radio ID</th><th>Radio Name</th></tr>';
  const rows: string[] = [];
  for (let i = 0; i < 32; i++) {
    const d = radioIds[i];
    rows.push(`<tr data-i="${i}"><td class="num">${i + 1}</td>
      <td><input type="number" class="rid-id" min="0" max="16776415" value="${d && d.id < 0xffffffff ? d.id : ''}" style="width:160px"></td>
      <td><input type="text" class="rid-alias" maxlength="16" value="${esc(d?.alias ?? '')}" style="width:180px"></td></tr>`);
  }
  $('ridRows').innerHTML = rows.join('');
  $('ridRows').querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) => {
    const i = parseInt(tr.dataset.i!, 10);
    const idIn = tr.querySelector<HTMLInputElement>('.rid-id')!, nmIn = tr.querySelector<HTMLInputElement>('.rid-alias')!;
    const commit = () => {
      const id = parseInt(idIn.value, 10), nm = nmIn.value;
      if (!idIn.value && !nm) { if (i < radioIds.length) { radioIds.splice(i, 1); radioIdsDirty = true; renderV1RadioIds(); } return; }
      if (i < radioIds.length) { radioIds[i].id = Number.isFinite(id) ? id : 0; radioIds[i].alias = nm; }
      else { radioIds.push({ num: radioIds.length + 1, alias: nm, id: Number.isFinite(id) ? id : 0 }); radioIdsDirty = true; renderV1RadioIds(); return; }
      radioIdsDirty = true;
    };
    idIn.addEventListener('change', commit); nmIn.addEventListener('change', commit);
  });
}
// HD2 V3 "Radio ID List" = OEM grid No. · Radio ID (≤ 8 digits) · Radio Name (12) · Operation 🗑; Add ("Radio ID N", max 32) · Export · Import.
function renderV3RadioIds() {
  const host = document.getElementById('ridV3'); if (!host) return; v3Own('view-radioids', 'ridV3', true);
  setCount('c-rid', String(radioIds.length));
  v3ListScreen(host, {
    cols: ['No.', 'Radio ID', 'Radio Name'],
    rows: radioIds.map((d) => [`<input class="rv-id" inputmode="numeric" maxlength="8" value="${d.id >= 0xffffffff ? '' : d.id}" style="width:120px">`, `<input class="rv-name" maxlength="12" value="${esc(d.alias)}" style="width:160px">`]),
    onAdd: () => { if (radioIds.length >= 32) return; radioIds.push({ num: radioIds.length + 1, alias: `Radio ID ${radioIds.length + 1}`, id: 1 }); radioIdsDirty = true; renderV3RadioIds(); },
    onExport: () => v3ExportCsv('radio-ids.csv', ['No.', 'Radio ID', 'Radio Name'], radioIds.map((d, i) => [i + 1, d.id, d.alias])),
    onImport: () => v3ImportCsv((rows) => { radioIds = rows.slice(0, 32).map((r, i) => ({ num: i + 1, id: parseInt(r[1] ?? '0', 10) || 0, alias: (r[2] ?? '').slice(0, 12) })); radioIdsDirty = true; renderV3RadioIds(); }),
    onDelete: (i) => { radioIds.splice(i, 1); radioIds.forEach((d, k) => { d.num = k + 1; }); radioIdsDirty = true; renderV3RadioIds(); }, keepLast: true,
    wire: (tr, i) => {
      tr.querySelector<HTMLInputElement>('.rv-id')!.addEventListener('input', (e) => { const t = e.target as HTMLInputElement; t.value = t.value.replace(/\D/g, '').slice(0, 8); radioIds[i].id = parseInt(t.value, 10) || 0; radioIdsDirty = true; });
      tr.querySelector<HTMLInputElement>('.rv-name')!.addEventListener('input', (e) => { radioIds[i].alias = (e.target as HTMLInputElement).value; radioIdsDirty = true; });
    },
  });
}
function renderRadioIds() {
  if (dm32Mode) { renderDM32RadioIds(); return; } dmOwnOff('view-radioids');
  if (isV3()) { renderV3RadioIds(); return; }
  v3Own('view-radioids', 'ridV3', false);
  if (v1Mode) { renderV1RadioIds(); return; }
  { const h = document.getElementById('ridHead'), t = document.getElementById('ridToolbar'), v = document.getElementById('ridV1Title'), th = document.getElementById('ridThead');
    const v3 = currentRadioModel() === 'v3';   // OEM V3: No. | Radio ID | Radio Name (ID first), name 12 chars
    if (h) h.hidden = v3; if (t) t.hidden = false; if (v) v.hidden = true;
    if (th) th.innerHTML = v3 ? '<tr><th class="num">No.</th><th>Radio ID</th><th>Radio Name</th></tr>' : '<tr><th class="num">#</th><th>Alias</th><th>DMR ID</th></tr>';
    const ad = document.getElementById('rid-add'); if (ad) ad.textContent = v3 ? 'Add' : '+ Add';
    const hint = document.querySelector('#ridToolbar .muted') as HTMLElement | null; if (hint) hint.hidden = v3; }
  setCount('c-rid', String(radioIds.length));
  const v3r = currentRadioModel() === 'v3';
  const nameCell = (d: RadioIdEntry) => `<td><input type="text" class="rid-alias" maxlength="${v3r ? 12 : 16}" value="${esc(d.alias)}" style="width:180px"></td>`;
  const idCell = (d: RadioIdEntry) => `<td><input type="number" class="rid-id" min="0" max="16776415" value="${d.id >= 0xffffffff ? '' : d.id}" style="width:160px"></td>`;
  $('ridRows').innerHTML = radioIds.map((d, i) => `<tr data-i="${i}"${i === ridSel ? ' class="sel"' : ''}>
    <td class="num">${i + 1}</td>
    ${v3r ? idCell(d) + nameCell(d) : nameCell(d) + idCell(d)}</tr>`).join('') ||
    '<tr><td colspan="3" class="placeholder">No radio IDs.</td></tr>';
  $('ridRows').querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) => {
    const d = radioIds[parseInt(tr.dataset.i!, 10)];
    tr.addEventListener('click', () => { ridSel = parseInt(tr.dataset.i!, 10); $('ridRows').querySelectorAll('tr[data-i]').forEach((x) => x.classList.toggle('sel', x === tr)); ($<HTMLButtonElement>('rid-del')).disabled = false; });
    tr.querySelector<HTMLInputElement>('.rid-alias')!.addEventListener('input', (e) => { d.alias = (e.target as HTMLInputElement).value; radioIdsDirty = true; });
    tr.querySelector<HTMLInputElement>('.rid-id')!.addEventListener('input', (e) => { d.id = parseInt((e.target as HTMLInputElement).value, 10) || 0; radioIdsDirty = true; });
  });
}
$('rid-add').onclick = () => { const v3 = currentRadioModel() === 'v3'; if (radioIds.length >= 32) return; radioIds.push({ num: radioIds.length + 1, alias: (v3 ? 'Radio ID ' : 'ID ') + (radioIds.length + 1), id: 0 }); radioIdsDirty = true; renderRadioIds(); };
$('rid-del').onclick = () => { if (ridSel < 0) return; radioIds.splice(ridSel, 1); ridSel = -1; ($<HTMLButtonElement>('rid-del')).disabled = true; radioIdsDirty = true; renderRadioIds(); };

// ---- contacts (lazy-loaded; the big block is skipped by the fast read) ----
let ctSel = -1;
// HD2 V1 "Priority Contacts" = 1:1 the OEM V1.10 screen: title bar, [Import Contacts] [Export Contacts], grid
// No. | Call Type | Contacts Alias | City | Province | Country | Call ID (All Call → Call ID cell greyed + blank), then
// "( ID: 0 - 16776415 )" and Add · Del · No. Sort ? · Contacts Alias Sort ? · ID Sort ? (OEM captions verbatim —
// the "?" is how the OEM itself draws them).
let ctV1Sel = -1;
const ctV1SortDir: Record<string, number> = { no: 1, alias: 1, id: 1 };
function renderV1Contacts() {
  const host = document.getElementById('ctV1'); if (!host) return;
  host.hidden = false;
  for (const id of ['ctGenHead', 'ctGenGrid']) { const e = document.getElementById(id); if (e) e.hidden = true; }
  setCount('c-contacts', contacts.length ? String(contacts.length) : '');
  const rows = contacts.map((c, i) => {
    const all = c.callType === 2;
    return `<tr data-i="${i}"${i === ctV1Sel ? ' class="sel"' : ''}><td class="num">${i + 1}</td>
      <td><select class="ct-type">${CALL_TYPES.map(([v, l]) => `<option value="${v}"${v === c.callType ? ' selected' : ''}>${l}</option>`).join('')}</select></td>
      <td><input type="text" class="ct-alias" maxlength="16" value="${esc(c.alias)}" style="width:120px"></td>
      <td><input type="text" class="ct-city" maxlength="16" value="${esc(c.city ?? '')}" style="width:110px"></td>
      <td><input type="text" class="ct-state" maxlength="16" value="${esc(c.state ?? '')}" style="width:110px"></td>
      <td><input type="text" class="ct-country" maxlength="16" value="${esc(c.country ?? '')}" style="width:110px"></td>
      <td${all ? ' style="background:#808080"' : ''}><input type="number" class="ct-id" min="0" max="16776415" value="${all ? '' : c.dmrId}" style="width:90px"${all ? ' disabled' : ''}></td></tr>`;
  }).join('');
  host.innerHTML = `<div class="v1-oem-title">Priority Contacts</div>
    <div class="frow" style="gap:80px;margin:8px 0 8px 170px"><button id="ctv1-import">Import Contacts</button><button id="ctv1-export">Export Contacts</button></div>
    <div class="gridwrap" style="max-height:calc(100vh - 330px)"><table class="grid"><thead><tr><th class="num">No.</th><th>Call Type</th><th>Contacts Alias</th><th>City</th><th>Province</th><th>Country</th><th>Call ID</th></tr></thead>
    <tbody id="ctv1Rows">${rows}</tbody></table></div>
    <div style="margin:14px 0 4px 290px">( ID: 0 - 16776415 )</div>
    <div class="frow" style="gap:16px"><button id="ctv1-add" style="min-width:130px">Add</button><button id="ctv1-del" style="min-width:130px"${ctV1Sel < 0 ? ' disabled' : ''}>Del</button>
      <button id="ctv1-sno" style="min-width:130px">No. Sort ?</button><button id="ctv1-salias" style="min-width:130px">Contacts Alias Sort ?</button><button id="ctv1-sid" style="min-width:130px">ID Sort ?</button></div>`;
  host.querySelectorAll<HTMLTableRowElement>('#ctv1Rows tr[data-i]').forEach((tr) => {
    const i = parseInt(tr.dataset.i!, 10); const c = contacts[i];
    tr.addEventListener('click', (ev) => { const t = (ev.target as HTMLElement).tagName; if (t !== 'INPUT' && t !== 'SELECT') { ctV1Sel = i; renderV1Contacts(); } });
    tr.querySelector<HTMLSelectElement>('.ct-type')!.addEventListener('change', (e) => { c.callType = parseInt((e.target as HTMLSelectElement).value, 10); contactsDirty = true; renderV1Contacts(); });
    tr.querySelector<HTMLInputElement>('.ct-alias')!.addEventListener('input', (e) => { c.alias = (e.target as HTMLInputElement).value; contactsDirty = true; });
    tr.querySelector<HTMLInputElement>('.ct-id')!.addEventListener('input', (e) => { c.dmrId = Math.max(0, Math.min(16776415, parseInt((e.target as HTMLInputElement).value, 10) || 0)); contactsDirty = true; });
    tr.querySelector<HTMLInputElement>('.ct-city')!.addEventListener('input', (e) => { c.city = (e.target as HTMLInputElement).value; contactsDirty = true; });
    tr.querySelector<HTMLInputElement>('.ct-state')!.addEventListener('input', (e) => { c.state = (e.target as HTMLInputElement).value; contactsDirty = true; });
    tr.querySelector<HTMLInputElement>('.ct-country')!.addEventListener('input', (e) => { c.country = (e.target as HTMLInputElement).value; contactsDirty = true; });
  });
  ($('ctv1-import') as HTMLButtonElement).onclick = () => ($<HTMLInputElement>('ct-file')).click();
  ($('ctv1-export') as HTMLButtonElement).onclick = () => $<HTMLButtonElement>('ct-export').click();
  ($('ctv1-add') as HTMLButtonElement).onclick = () => { const n = contacts.length + 1; contacts.push({ num: n, alias: 'CALL' + n, callType: 0, dmrId: 0, city: '', state: '', country: '' }); ctV1Sel = contacts.length - 1; contactsDirty = true; renderV1Contacts(); };
  ($('ctv1-del') as HTMLButtonElement).onclick = () => { if (ctV1Sel < 0) return; contacts.splice(ctV1Sel, 1); ctV1Sel = -1; contactsDirty = true; renderV1Contacts(); };
  const sortBy = (k: 'no' | 'alias' | 'id') => {
    const d = ctV1SortDir[k]; ctV1SortDir[k] = -d;
    if (k === 'no') contacts.sort((a, b) => d * ((a.num ?? 0) - (b.num ?? 0)));
    else if (k === 'alias') contacts.sort((a, b) => d * a.alias.localeCompare(b.alias));
    else contacts.sort((a, b) => d * (a.dmrId - b.dmrId));
    ctV1Sel = -1; contactsDirty = true; renderV1Contacts();
  };
  ($('ctv1-sno') as HTMLButtonElement).onclick = () => sortBy('no');
  ($('ctv1-salias') as HTMLButtonElement).onclick = () => sortBy('alias');
  ($('ctv1-sid') as HTMLButtonElement).onclick = () => sortBy('id');
}
// HD2 V3 "Priority Contacts" = OEM grid: Add · Export · Import · No. Sort↑ · Contacts Alias Sort↑ · ID Sort↑ (toggle ↑/↓), columns
// No. · Contacts Alias · Call Type · Call ID (greyed for All Call) · City · Province · Country · Operation 🗑.
const v3CtSort: Record<string, number> = { no: 1, alias: 1, id: 1 };
function renderV3Contacts() {
  const host = document.getElementById('ctV3'); if (!host) return; v3Own('view-contacts', 'ctV3', true);
  setCount('c-contacts', contacts.length ? String(contacts.length) : '');
  const arrow = (k: string) => (v3CtSort[k] > 0 ? '↑' : '↓');
  v3ListScreen(host, {
    above: `<div class="frow" style="gap:8px;margin-bottom:8px"><button data-cs="no">No. Sort${arrow('no')}</button><button data-cs="alias">Contacts Alias Sort${arrow('alias')}</button><button data-cs="id">ID Sort${arrow('id')}</button></div>`,
    cols: ['No.', 'Contacts Alias', 'Call Type', 'Call ID', 'City', 'Province', 'Country'],
    rows: contacts.map((c) => [`<input class="cv-alias" maxlength="16" value="${esc(c.alias)}" style="width:130px">`,
      `<select class="cv-type">${opts(CALL_TYPES, c.callType)}</select>`,
      `<input class="cv-id" inputmode="numeric" value="${c.callType === 2 ? '' : c.dmrId}" style="width:100px"${c.callType === 2 ? ' disabled' : ''}>`,
      `<input class="cv-city" maxlength="16" value="${esc(c.city ?? '')}" style="width:100px">`, `<input class="cv-state" maxlength="16" value="${esc(c.state ?? '')}" style="width:100px">`,
      `<input class="cv-country" maxlength="16" value="${esc(c.country ?? '')}" style="width:100px">`]),
    onAdd: () => { contacts.push({ num: contacts.length + 1, alias: `Contact${contacts.length + 1}`, callType: 0, dmrId: 1, city: '', state: '', country: '' }); contactsDirty = true; renderV3Contacts(); },
    onExport: () => ($('ct-export') as HTMLButtonElement).click(), onImport: () => ($('ct-import') as HTMLButtonElement).click(),
    onDelete: (i) => { contacts.splice(i, 1); contactsDirty = true; renderV3Contacts(); }, keepLast: true,
    wire: (tr, i) => {
      const c = contacts[i]; const q = <T extends HTMLElement>(s2: string) => tr.querySelector<T>(s2)!;
      q<HTMLInputElement>('.cv-alias').addEventListener('input', (e) => { c.alias = (e.target as HTMLInputElement).value; contactsDirty = true; });
      q<HTMLSelectElement>('.cv-type').addEventListener('change', (e) => { c.callType = parseInt((e.target as HTMLSelectElement).value, 10); contactsDirty = true; renderV3Contacts(); });
      q<HTMLInputElement>('.cv-id').addEventListener('input', (e) => { const t = e.target as HTMLInputElement; t.value = t.value.replace(/\D/g, ''); c.dmrId = Math.min(16776415, parseInt(t.value, 10) || 0); contactsDirty = true; });
      q<HTMLInputElement>('.cv-city').addEventListener('input', (e) => { c.city = (e.target as HTMLInputElement).value; contactsDirty = true; });
      q<HTMLInputElement>('.cv-state').addEventListener('input', (e) => { c.state = (e.target as HTMLInputElement).value; contactsDirty = true; });
      q<HTMLInputElement>('.cv-country').addEventListener('input', (e) => { c.country = (e.target as HTMLInputElement).value; contactsDirty = true; });
    },
  });
  host.querySelectorAll<HTMLButtonElement>('button[data-cs]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.cs!; const d = v3CtSort[k];
    contacts.sort((x, y) => d * (k === 'no' ? x.num - y.num : k === 'alias' ? x.alias.localeCompare(y.alias) : x.dmrId - y.dmrId));
    v3CtSort[k] = -d; contactsDirty = true; renderV3Contacts();
  }));
}
// DM-32 talk-group structural ops: channels, VFOs and RX groups reference contacts by list position, so re-map them by
// identity around every change (a removed contact → that link becomes none, like the OEM's Delete).
function dm32ContactOp(op: () => void) {
  const chRef = channels.map((c: any) => (c.txContactValid ? contacts[c.txContact] : null));
  const vfoRef = [dm32VfoDraftA, dm32VfoDraftB].map((d: any) => (d && d.txContactValid ? contacts[d.txContact] : null));
  const rgRef = rxGroups.map((g: any) => (g.members as number[]).map((ix) => contacts[ix]));
  const before = new Set<any>(contacts as any[]);
  op();
  for (const c of before) if (!(contacts as any[]).includes(c) && typeof c.slot === 'number') dm32DeletedSlots.add(c.slot);
  channels.forEach((c: any, i) => { const r = chRef[i]; if (!r) return; const ix = (contacts as any[]).indexOf(r); if (ix < 0) { c.txContactValid = false; c.txContact = 0; } else c.txContact = ix; });
  [dm32VfoDraftA, dm32VfoDraftB].forEach((d: any, k) => { const r = vfoRef[k]; if (!d || !r) return; const ix = (contacts as any[]).indexOf(r); if (ix < 0) { d.txContactValid = false; d.txContact = 0; } else d.txContact = ix; vfoDirty = true; });
  rxGroups.forEach((g: any, k) => { g.members = rgRef[k].map((c) => (contacts as any[]).indexOf(c)).filter((ix: number) => ix >= 0); });
  contacts.forEach((c, i) => { c.num = i + 1; });
  contactsDirty = true; channelsDirty = true; rxGroupsDirty = true; ctSel = -1; renderContacts(); renderGrid();
}
const DM32_CT_TYPES: [number, string][] = [[1, 'Private Call'], [0, 'Group Call'], [2, 'All Call']];   // OEM order; canonical values
function dm32SortedContactIdx(): number[] {
  const key = (i: number) => String(contacts[i].alias ?? '');
  return contacts.map((_, i) => i).sort((a, b) => { const x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : a - b; });   // OEM shows talk groups sorted by name (byte order)
}
function renderDM32TalkGroups() {
  const head = document.querySelector('#ctGenHead h2'); if (head) head.textContent = 'Talk Groups';
  const bar = document.getElementById('ctGenHead')!;
  let da = document.getElementById('ct-delall') as HTMLButtonElement | null;
  if (!da) { da = document.createElement('button'); da.id = 'ct-delall'; da.textContent = 'Delete All'; document.getElementById('ct-del')!.after(da);
    da.onclick = () => { if (!confirm('Delete all talk groups?')) return; dm32ContactOp(() => { contacts.splice(0, contacts.length); contacts.push({ num: 1, alias: 'Contacts 1', callType: 1, dmrId: 1 } as any); }); }; }
  da.hidden = false;
  const lbl: Record<string, string> = { 'ct-add': 'Add', 'ct-del': 'Delete', 'ct-import': 'Import', 'ct-export': 'Export' };
  for (const [id, t] of Object.entries(lbl)) { const b = document.getElementById(id); if (b) b.textContent = t; }
  for (const id of ['ct-add', 'ct-del', 'ct-delall', 'ct-import', 'ct-export']) { const b = document.getElementById(id); if (b) bar.insertBefore(b, document.getElementById('ctStatus')); }
  const ld = document.getElementById('ct-load'); if (ld) ld.hidden = true;
  const th = document.querySelector('#ctGenGrid thead tr'); if (th) th.innerHTML = '<th class="num">No.</th><th>Name</th><th>TG/DMR ID</th><th>Call Type</th>';
  ($<HTMLButtonElement>('ct-add')).disabled = false; ($<HTMLButtonElement>('ct-del')).disabled = ctSel < 0;
  const order = dm32SortedContactIdx();
  $('ctRows').innerHTML = order.map((i, k) => { const c = contacts[i]; const all = c.callType === 2;
    return `<tr data-i="${i}"${i === ctSel ? ' class="sel"' : ''}><td class="num">${k + 1}</td>
      <td><input type="text" class="ct-alias" maxlength="16" value="${esc(c.alias)}" style="width:170px"></td>
      <td><input type="number" class="ct-id" min="1" max="16777215" value="${c.dmrId}" style="width:120px"${all ? ' disabled' : ''}></td>
      <td><select class="ct-type">${DM32_CT_TYPES.map(([v, l]) => `<option value="${v}"${v === c.callType ? ' selected' : ''}>${l}</option>`).join('')}</select></td></tr>`; }).join('')
    || '<tr><td colspan="4" class="placeholder">No talk groups.</td></tr>';
  $('ctRows').querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) => {
    const i = parseInt(tr.dataset.i!, 10); const c = contacts[i];
    tr.addEventListener('click', (ev) => { const t = (ev.target as HTMLElement).tagName; if (t !== 'INPUT' && t !== 'SELECT') { ctSel = i; renderDM32TalkGroups(); } });
    tr.querySelector<HTMLInputElement>('.ct-alias')!.addEventListener('change', (e) => { c.alias = (e.target as HTMLInputElement).value; contactsDirty = true; renderDM32TalkGroups(); });
    tr.querySelector<HTMLInputElement>('.ct-id')!.addEventListener('change', (e) => { c.dmrId = parseInt((e.target as HTMLInputElement).value, 10) || 1; contactsDirty = true; });
    tr.querySelector<HTMLSelectElement>('.ct-type')!.addEventListener('change', (e) => { c.callType = parseInt((e.target as HTMLSelectElement).value, 10); if (c.callType === 2) c.dmrId = 16777215; contactsDirty = true; renderDM32TalkGroups(); });   // OEM: All Call → ID 16777215
  });
  setCount('c-contacts', contacts.length ? String(contacts.length) : '');
}
function renderContacts() {
  if (isV3()) { renderV3Contacts(); return; }
  v3Own('view-contacts', 'ctV3', false);
  if (v1Mode) { renderV1Contacts(); return; }
  if (dm32Mode) { renderDM32TalkGroups(); return; }
  { const h = document.querySelector('#ctGenHead h2'); if (h) h.textContent = 'Contacts'; const da = document.getElementById('ct-delall'); if (da) da.hidden = true;
    for (const [id, t] of Object.entries({ 'ct-add': '+ Add', 'ct-import': 'Import CSV…', 'ct-export': 'Export CSV' })) { const b = document.getElementById(id); if (b) b.textContent = t; } }
  { const v = document.getElementById('ctV1'); if (v && !v.hidden) { v.hidden = true; v.innerHTML = ''; for (const id of ['ctGenHead', 'ctGenGrid']) { const e = document.getElementById(id); if (e) e.hidden = false; } } }
  setCount('c-contacts', contacts.length ? String(contacts.length) : '');
  // HD2 V3: OEM Priority Contacts header names, sort buttons (No. / Contacts Alias / ID, toggling ↑↓), no "Load" button.
  { const v3 = currentRadioModel() === 'v3';
    const th = document.querySelector('#ctGenGrid thead tr'); if (th) th.innerHTML = v3
      ? '<th class="num">No.</th><th>Contacts Alias</th><th>Call Type</th><th>Call ID</th><th>City</th><th>Province</th><th>Country</th>'
      : '<th class="num">#</th><th>Alias</th><th>Call Type</th><th>DMR ID / TG</th><th>City</th><th>State / Prov</th><th>Country</th>';
    const ld = document.getElementById('ct-load'); if (ld) ld.hidden = v3;
    let sb = document.getElementById('ctV3Sort');
    if (v3 && !sb) {
      sb = document.createElement('span'); sb.id = 'ctV3Sort'; sb.className = 'frow'; sb.style.gap = '6px';
      sb.innerHTML = '<button data-cs="no">No. Sort↑</button><button data-cs="alias">Contacts Alias Sort↑</button><button data-cs="id">ID Sort↑</button>';
      document.getElementById('ctGenHead')?.appendChild(sb);
      sb.querySelectorAll<HTMLButtonElement>('button[data-cs]').forEach((b) => b.addEventListener('click', () => {
        const up = b.textContent!.endsWith('↑'); const d = up ? 1 : -1; const k = b.dataset.cs!;
        contacts.sort((x, y) => d * (k === 'no' ? x.num - y.num : k === 'alias' ? x.alias.localeCompare(y.alias) : x.dmrId - y.dmrId));
        b.textContent = b.textContent!.slice(0, -1) + (up ? '↓' : '↑'); contactsDirty = true; renderContacts();
      }));
    }
    if (sb) sb.hidden = !v3; }
  if (ANYTONE_MODELS.has(currentRadioModel())) {   // OEM Contact/Talk Group list: No. · TG/DMR ID · Call Alert · Name · Call Type
    { const ld = document.getElementById('ct-load'); if (ld) ld.hidden = true; const h = document.querySelector('#ctGenHead h2'); if (h) h.textContent = 'Contact/Talk Group'; }   // ct-load = HD2 V3 (RDTP) address-book read — never on an Anytone
    const th = document.querySelector('#ctGenGrid thead tr'); if (th) th.innerHTML = '<th class="num">No.</th><th>TG/DMR ID</th><th>Call Alert</th><th>Name</th><th>Call Type</th>';
    const ALERT: [number, string][] = [[0, 'None'], [1, 'Ring'], [2, 'Online Alert']];   // english.ini 20553/20554/20557; raw = qdmr AlertType (+0x27)
    (['ct-add', 'ct-del'] as const).forEach((id) => { ($<HTMLButtonElement>(id)).disabled = id === 'ct-del' ? ctSel < 0 : false; });
    $('ctRows').innerHTML = contacts.length ? contacts.map((c: any, i) => `<tr data-i="${i}"${i === ctSel ? ' class="sel"' : ''}><td class="num">${i + 1}</td>
      <td><input type="number" class="ct-id" min="0" max="16776415" value="${c.dmrId}" style="width:120px"></td>
      <td><select class="ct-alert">${(ALERT.some(([v]) => v === (c.alert ?? 0)) ? ALERT : [...ALERT, [c.alert, String(c.alert)] as [number, string]]).map(([v, l]) => `<option value="${v}"${v === (c.alert ?? 0) ? ' selected' : ''}>${l}</option>`).join('')}</select></td>
      <td><input type="text" class="ct-alias" maxlength="16" value="${esc(c.alias)}" style="width:160px"></td>
      <td><select class="ct-type">${CALL_TYPES.map(([v, l]) => `<option value="${v}"${v === c.callType ? ' selected' : ''}>${l}</option>`).join('')}</select></td></tr>`).join('') : '<tr><td colspan="5" class="placeholder">Read the radio (or Open a codeplug) to load contacts.</td></tr>';
    $('ctRows').querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) => {
      const c: any = contacts[parseInt(tr.dataset.i!, 10)];
      tr.addEventListener('click', (ev) => { const tg = (ev.target as HTMLElement).tagName; if (tg !== 'INPUT' && tg !== 'SELECT') { ctSel = parseInt(tr.dataset.i!, 10); $('ctRows').querySelectorAll('tr[data-i]').forEach((x) => x.classList.toggle('sel', x === tr)); ($<HTMLButtonElement>('ct-del')).disabled = false; } });
      tr.querySelector<HTMLInputElement>('.ct-alias')!.addEventListener('input', (e) => { c.alias = (e.target as HTMLInputElement).value; contactsDirty = true; });
      tr.querySelector<HTMLSelectElement>('.ct-type')!.addEventListener('input', (e) => { c.callType = parseInt((e.target as HTMLSelectElement).value, 10); contactsDirty = true; });
      tr.querySelector<HTMLSelectElement>('.ct-alert')!.addEventListener('input', (e) => { c.alert = parseInt((e.target as HTMLSelectElement).value, 10); contactsDirty = true; });
      tr.querySelector<HTMLInputElement>('.ct-id')!.addEventListener('input', (e) => { c.dmrId = parseInt((e.target as HTMLInputElement).value, 10) || 0; contactsDirty = true; });
    });
    return;
  }
  const loaded = contacts.length > 0;
  (['ct-add', 'ct-del'] as const).forEach((id) => { if (id === 'ct-del') ($<HTMLButtonElement>(id)).disabled = ctSel < 0; else ($<HTMLButtonElement>(id)).disabled = false; });
  $('ctRows').innerHTML = loaded ? contacts.map((c, i) => `<tr data-i="${i}"${i === ctSel ? ' class="sel"' : ''}>
    <td class="num">${i + 1}</td>
    <td><input type="text" class="ct-alias" maxlength="16" value="${esc(c.alias)}" style="width:150px"></td>
    <td><select class="ct-type">${CALL_TYPES.map(([v, l]) => `<option value="${v}"${v === c.callType ? ' selected' : ''}>${l}</option>`).join('')}</select></td>
    <td><input type="number" class="ct-id" min="0" max="16776415" value="${c.dmrId}" style="width:120px"></td>
    <td><input type="text" class="ct-city" maxlength="16" value="${esc(c.city ?? '')}" style="width:110px"></td>
    <td><input type="text" class="ct-state" maxlength="16" value="${esc(c.state ?? '')}" style="width:110px"></td>
    <td><input type="text" class="ct-country" maxlength="16" value="${esc(c.country ?? '')}" style="width:90px"></td></tr>`).join('') :
    '<tr><td colspan="7" class="placeholder">Click “⬇ Load contacts” (or Open a saved .json), then edit.</td></tr>';
  $('ctRows').querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) => {
    const c = contacts[parseInt(tr.dataset.i!, 10)];
    tr.addEventListener('click', (ev) => { if ((ev.target as HTMLElement).tagName !== 'INPUT' && (ev.target as HTMLElement).tagName !== 'SELECT') { ctSel = parseInt(tr.dataset.i!, 10); $('ctRows').querySelectorAll('tr[data-i]').forEach((x) => x.classList.toggle('sel', x === tr)); ($<HTMLButtonElement>('ct-del')).disabled = false; } });
    tr.querySelector<HTMLInputElement>('.ct-alias')!.addEventListener('input', (e) => { c.alias = (e.target as HTMLInputElement).value; contactsDirty = true; });
    tr.querySelector<HTMLSelectElement>('.ct-type')!.addEventListener('input', (e) => { c.callType = parseInt((e.target as HTMLSelectElement).value, 10); contactsDirty = true; });
    tr.querySelector<HTMLInputElement>('.ct-id')!.addEventListener('input', (e) => { c.dmrId = parseInt((e.target as HTMLInputElement).value, 10) || 0; contactsDirty = true; });
    tr.querySelector<HTMLInputElement>('.ct-city')!.addEventListener('input', (e) => { c.city = (e.target as HTMLInputElement).value; contactsDirty = true; });
    tr.querySelector<HTMLInputElement>('.ct-state')!.addEventListener('input', (e) => { c.state = (e.target as HTMLInputElement).value; contactsDirty = true; });
    tr.querySelector<HTMLInputElement>('.ct-country')!.addEventListener('input', (e) => { c.country = (e.target as HTMLInputElement).value; contactsDirty = true; });
  });
}
$('ct-load').onclick = async () => {
  if (v1Mode) { setStatus('bad', 'Not available for the HD2 V1 — this button uses the HD2 V3 protocol. V1 data comes from Device ▸ Read.'); return; }   // safety: never send V3 (RDTP) frames to a V1 radio
  if (currentRadioModel() !== 'v3') { setStatus('bad', 'This button reads the HD2 V3 address book — use Read for this radio.'); return; }   // never send RDTP frames to another radio
  const btn = $<HTMLButtonElement>('ct-load'); btn.disabled = true;
  $('ctStatus').textContent = 'reading contacts from radio…';
  const r = await window.radio.readContacts();
  btn.disabled = false; $('progress').textContent = '';
  if (r.ok) { contacts = r.contacts ?? []; $('ctStatus').textContent = `${contacts.length} contacts`; renderContacts(); }
  else $('ctStatus').textContent = 'failed: ' + (r.error ?? '');
};
$('ct-add').onclick = () => {
  if (trboIsMode()) {
    // Kind from the active typed sub-node (Contacts ▸ MDC/QCII/Digital/Cap+/Phone), else the legacy picker.
    // A new analog/capplus/qcii contact clones an existing let of that kind (it carries the trailing system
    // ref / fixed layout); if no template of the chosen kind exists, fall back to digital. Phone contacts
    // (Name + dial Number) clone a blank 52-byte template when none exists, so phone add always works.
    const kindSel = trboCtFilter ?? (document.getElementById('ct-kind') as HTMLSelectElement | null)?.value ?? 'digital';
    if (kindSel === 'phone') {
      // Phone contact = Name + dial Number (PHNUCLELL_CALLALIAS / CALLID). New lets clone an existing phone
      // let or a blank 52-byte template in the rebuild, so add works with or without an existing entry.
      const c = { itemId: trboNewContactSeq--, kind: 'phone', name: 'Phone ' + (trboContacts.filter((x) => x.kind === 'phone').length + 1), callId: 0, callType: 0, phoneNumber: '' };
      trboContacts.push(c); trboContactSel = trboContacts.length - 1;
      trboContactsDirty = true; ($('write') as HTMLButtonElement).disabled = false;
      renderTrboContacts(trboContacts); setCount('c-contacts', String(trboContacts.length));
      return;
    }
    const kind = ((kindSel === 'analog' || kindSel === 'capplus' || kindSel === 'qcii') && trboContacts.some((x) => x.kind === kindSel)) ? kindSel : 'digital';
    const namePfx = kind === 'analog' ? 'Analog ' : kind === 'capplus' ? 'Cap+ ' : kind === 'qcii' ? 'QCII ' : 'Contact ';
    const c = { itemId: trboNewContactSeq--, kind, name: namePfx + (trboContacts.filter((x) => x.kind === kind).length + 1), callId: 0, callType: 1 };
    trboContacts.push(c); trboContactSel = trboContacts.length - 1;
    trboContactsDirty = true; ($('write') as HTMLButtonElement).disabled = false;
    renderTrboContacts(trboContacts); setCount('c-contacts', String(trboContacts.length));
    return;
  }
  contacts.push({ num: contacts.length + 1, alias: 'Contact ' + (contacts.length + 1), callType: 0, dmrId: 0, city: '', state: '', country: '' }); contactsDirty = true; renderContacts();
};
$('ct-export').onclick = () => {
  if (dm32Mode) {   // OEM Talk Groups CSV: No.,Name,ID,Type (rows in the OEM's name order)
    const lines = ['No.,Name,ID,Type'].concat(dm32SortedContactIdx().map((i, k) => [String(k + 1), csvField(contacts[i].alias), String(contacts[i].dmrId), label(DM32_CT_TYPES, contacts[i].callType)].join(',')));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })); a.download = 'Talk Groups.csv'; a.click(); URL.revokeObjectURL(a.href); return;
  }
  const head = ['Alias', 'CallType', 'DMR ID', 'City', 'State', 'Country'];
  const lines = [head.join(',')].concat(contacts.map((c) => [csvField(c.alias), String(c.callType), String(c.dmrId), csvField(c.city ?? ''), csvField(c.state ?? ''), csvField(c.country ?? '')].join(',')));
  const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'priority-contacts.csv'; a.click(); URL.revokeObjectURL(a.href);
};
$('ct-import').onclick = () => ($<HTMLInputElement>('ct-file')).click();
$('ct-file').addEventListener('change', async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
  const rows = parseCsv(await f.text()); if (!rows.length) return;
  if (dm32Mode) {   // OEM Talk Groups CSV (No.,Name,ID,Type) — the OEM's Import replaces the whole list
    const body = rows.slice(/name/i.test(rows[0][1] ?? '') ? 1 : 0).filter((r) => (r[1] ?? '').trim());
    const next = body.map((r, i) => { const t = (r[3] ?? '').trim().toLowerCase(); const ct = t.startsWith('private') ? 1 : t.startsWith('all') ? 2 : 0;
      return { num: i + 1, alias: (r[1] ?? '').slice(0, 16), callType: ct, dmrId: ct === 2 ? 16777215 : (parseInt(r[2] ?? '0', 10) || 1) } as any; });
    dm32ContactOp(() => { contacts.splice(0, contacts.length, ...next); });
    $('ctStatus').textContent = `Import successful! (${next.length})`; ($<HTMLInputElement>('ct-file')).value = ''; return;
  }
  const start = /alias/i.test(rows[0][0] ?? '') ? 1 : 0;
  contacts = rows.slice(start).filter((r) => r.some((c) => c.trim() !== '')).map((r, i) => ({
    num: i + 1, alias: (r[0] ?? '').slice(0, 16), callType: parseInt(r[1] ?? '0', 10) || 0, dmrId: parseInt(r[2] ?? '0', 10) || 0,
    city: (r[3] ?? '').slice(0, 16), state: (r[4] ?? '').slice(0, 16), country: (r[5] ?? '').slice(0, 16),
  }));
  ctSel = -1; contactsDirty = true; renderContacts(); $('ctStatus').textContent = `${contacts.length} contacts (imported)`;
  ($<HTMLInputElement>('ct-file')).value = '';
});
$('ct-del').onclick = () => {
  if (trboIsMode()) {
    const i = trboContactSel; const c = trboContacts[i]; if (!c) return;
    const warn = c.kind === 'phone'
      ? `Delete phone contact "${c.name || '(unnamed)'}"?`
      : `Delete contact "${c.name || '(unnamed)'}"?\n\nAny channel whose TX contact is this contact will have it cleared.`;
    if (!confirm(warn)) return;
    trboContacts.splice(i, 1); trboContactSel = -1;
    ($<HTMLButtonElement>('ct-del')).disabled = true; trboContactsDirty = true;
    ($('write') as HTMLButtonElement).disabled = false;
    renderTrboContacts(trboContacts); setCount('c-contacts', String(trboContacts.length));
    return;
  }
  if (dm32Mode) { if (ctSel < 0) return; const at = ctSel; dm32ContactOp(() => { contacts.splice(at, 1); }); return; }   // OEM: slot blanked, links to it cleared
  if (anytoneMode) { if (ctSel < 0) return; const at = ctSel; anyContactOp(() => { contacts.splice(at, 1); }); ctSel = -1; ($<HTMLButtonElement>('ct-del')).disabled = true; renderContacts(); return; }   // OEM: contacts compact, links re-pointed
  if (ctSel < 0) return; contacts.splice(ctSel, 1); ctSel = -1; ($<HTMLButtonElement>('ct-del')).disabled = true; contactsDirty = true; renderContacts();
};

// ---- RX groups (master list + two-column move-over of contacts) ----
let rgSel = -1;
const ctName = (idx: number) => { const c = contacts[idx]; return c ? `${idx + 1}  ${c.alias || '—'}` : `contact ${idx + 1}`; };
let rgV1Avail = -1, rgV1Selected = '';
function v1RgAbook(g: RxGroup): { id: number; abook: number[] } { try { const o = JSON.parse(g.raw ?? '{}'); return { id: o.id ?? 0, abook: Array.isArray(o.abook) ? o.abook : [] }; } catch { return { id: 0, abook: [] }; } }
function renderV1RxGroups() {
  const host = document.getElementById('rgV1'); if (!host) return;
  host.hidden = false; for (const id of ['rgGenHead', 'rgGenGrid', 'rgdetail']) { const e = document.getElementById(id); if (e) e.hidden = true; }
  setCount('c-rg', rxGroups.length ? String(rxGroups.length) : '');
  if (rgSel >= rxGroups.length) rgSel = rxGroups.length - 1;
  if (rgSel < 0 && rxGroups.length) rgSel = 0;
  const g = rgSel >= 0 ? rxGroups[rgSel] : undefined;
  const ab = g ? v1RgAbook(g) : { id: 0, abook: [] as number[] };
  const inG = new Set(g?.members ?? []);
  // OEM: the Available list holds the Group-Call priority contacts not yet in the list.
  const avail = g ? contacts.map((_, i) => i).filter((i) => !inG.has(i) && contacts[i].callType === 0) : [];
  const selItems = [...(g?.members ?? []).map((i) => ({ k: 'p' + i, t: contacts[i]?.alias || `CALL${i + 1}` })), ...ab.abook.map((r) => ({ k: 'a' + r, t: addrBook[r - 1]?.alias || String(r) }))];
  const listRows = Array.from({ length: 256 }, (_, i) => `<tr data-i="${i}"${i === rgSel ? ' class="sel"' : ''}><td class="num">${i + 1}</td><td>${rxGroups[i] ? `<input class="rgv1-alias" data-i="${i}" maxlength="10" value="${esc(rxGroups[i].name)}" style="width:120px;border:none;background:transparent">` : '&nbsp;'}</td></tr>`).join('');
  const one = (rows: string[], sel: (k: string) => boolean, id: string) => `<div class="gridwrap"><table class="grid" id="${id}"><thead><tr><th>${id === 'rgv1Avail' ? 'Available' : 'Selected'}</th></tr></thead><tbody>${rows.join('')}${Array.from({ length: Math.max(0, 26 - rows.length) }, () => '<tr><td>&nbsp;</td></tr>').join('')}</tbody></table></div>`;
  const availRows = avail.map((i) => `<tr data-k="p${i}"${rgV1Avail === i ? ' class="sel"' : ''}><td>${esc(contacts[i].alias || `CALL${i + 1}`)}</td></tr>`);
  const selRowsH = selItems.map((x) => `<tr data-k="${x.k}"${rgV1Selected === x.k ? ' class="sel"' : ''}><td>${esc(x.t)}</td></tr>`);
  host.innerHTML = `<div class="v1-oem-title">RX Group Lists - ${rgSel + 1 || 1}</div>
    <div class="v1-3pane" style="margin-top:8px">
      <div><div class="red">&nbsp;</div><div class="gridwrap" style="width:220px"><table class="grid" id="rgv1Lists"><thead><tr><th>Lists</th><th>Group List Alias</th></tr></thead><tbody>${listRows}</tbody></table></div>
        <div class="frow" style="gap:6px;margin-top:8px"><button id="rgv1-add">+ Add</button><button id="rgv1-del"${rgSel < 0 ? ' disabled' : ''}>- Del</button><button disabled>↑</button><button disabled>↓</button></div></div>
      <div style="width:210px"><div class="red">Available Members</div>
        <div style="text-align:center;font-weight:600;margin-bottom:4px">Address Book Contacts</div>
        <div class="frow" style="gap:6px;margin-bottom:10px"><input id="rgv1-abin" type="text" style="width:150px"${g ? '' : ' disabled'}><button id="rgv1-abadd"${g ? '' : ' disabled'}>➡</button></div>
        ${one(availRows, () => false, 'rgv1Avail')}</div>
      <div class="mv"><button id="rgv1-from"${rgV1Selected ? '' : ' disabled'}>⬅</button><button id="rgv1-to"${rgV1Avail >= 0 && g ? '' : ' disabled'}>➡</button></div>
      <div style="width:300px"><div class="red">Selected Members</div>${one(selRowsH, () => false, 'rgv1Sel')}</div>
    </div>`;
  host.querySelectorAll<HTMLTableRowElement>('#rgv1Lists tbody tr').forEach((tr) => tr.addEventListener('click', (ev) => {
    const i = parseInt(tr.dataset.i!, 10); if (i >= rxGroups.length || (ev.target as HTMLElement).tagName === 'INPUT' && i === rgSel) return;
    rgSel = i; rgV1Avail = -1; rgV1Selected = ''; renderV1RxGroups(); }));
  host.querySelectorAll<HTMLInputElement>('input.rgv1-alias').forEach((inp) => inp.addEventListener('input', () => { rxGroups[parseInt(inp.dataset.i!, 10)].name = inp.value; rxGroupsDirty = true; }));
  host.querySelectorAll<HTMLTableRowElement>('#rgv1Avail tbody tr[data-k]').forEach((tr) => tr.addEventListener('click', () => { rgV1Avail = parseInt(tr.dataset.k!.slice(1), 10); renderV1RxGroups(); }));
  host.querySelectorAll<HTMLTableRowElement>('#rgv1Sel tbody tr[data-k]').forEach((tr) => tr.addEventListener('click', () => { rgV1Selected = tr.dataset.k!; renderV1RxGroups(); }));
  const total = (gg: RxGroup) => gg.members.length + v1RgAbook(gg).abook.length;
  ($('rgv1-to') as HTMLButtonElement).onclick = () => { if (!g || rgV1Avail < 0 || total(g) >= 32) return; g.members.push(rgV1Avail); rgV1Avail = -1; rxGroupsDirty = true; renderV1RxGroups(); };
  ($('rgv1-from') as HTMLButtonElement).onclick = () => {
    if (!g || !rgV1Selected) return;
    const n = parseInt(rgV1Selected.slice(1), 10);
    if (rgV1Selected[0] === 'p') g.members = g.members.filter((x) => x !== n);
    else { const o = v1RgAbook(g); o.abook = o.abook.filter((x) => x !== n); g.raw = JSON.stringify(o); }
    rgV1Selected = ''; rxGroupsDirty = true; renderV1RxGroups();
  };
  ($('rgv1-abadd') as HTMLButtonElement).onclick = () => {
    if (!g || total(g) >= 32) return;
    const v = ($('rgv1-abin') as HTMLInputElement).value.trim(); if (!v) return;
    // OEM: type an address-book entry by its number or its alias.
    let n = /^\d+$/.test(v) ? parseInt(v, 10) : addrBook.findIndex((e) => e.alias === v) + 1;
    if (!(n >= 1 && n < 100000)) { setStatus('bad', `"${v}" is not an address-book entry`); return; }
    const o = v1RgAbook(g); if (!o.abook.includes(n)) o.abook.push(n); g.raw = JSON.stringify(o); rxGroupsDirty = true; renderV1RxGroups();
  };
  // + Add / - Del = the OEM's behaviour (oracle 2026-12-19): add appends "list<N>" (no id), delete compacts the list.
  ($('rgv1-add') as HTMLButtonElement).onclick = () => { if (rxGroups.length >= 256) return; rxGroups.push({ num: rxGroups.length + 1, name: 'list' + (rxGroups.length + 1), members: [], raw: JSON.stringify({ id: 0xffffffff, abook: [] }) }); rgSel = rxGroups.length - 1; rxGroupsDirty = true; renderV1RxGroups(); };
  ($('rgv1-del') as HTMLButtonElement).onclick = () => { if (rgSel < 0) return; rxGroups.splice(rgSel, 1); rxGroups.forEach((g, i) => { g.num = i + 1; }); rgSel = Math.min(rgSel, rxGroups.length - 1); rxGroupsDirty = true; renderV1RxGroups(); };
}
// HD2 V3 "Rx Group List" = OEM grid: No. · RX Group List Alias (inline, 12 chars) · RX Group Members Count · Operation
// (✎ "RX Group Members" = Group-Call priority contacts only, max 64 · 🗑). Add (default "Rx Group List N") · Export · Import.
function renderV3RxGroups() {
  const host = document.getElementById('rgV3'); if (!host) return;
  v3ShowOwn('rgV3', ['rgGenHead', 'rgGenGrid', 'rgdetail'], true);
  setCount('c-rg', rxGroups.length ? String(rxGroups.length) : '');
  v3ListScreen(host, {
    cols: ['No.', 'RX Group List Alias', 'RX Group Members Count'],
    rows: rxGroups.map((g) => [`<input class="gv-name" maxlength="12" value="${esc(g.name)}" style="width:180px">`, String(g.members.length)]),
    onAdd: () => { if (rxGroups.length >= 250) return; rxGroups.push({ num: rxGroups.length + 1, name: `Rx Group List ${rxGroups.length + 1}`, members: [] }); rxGroupsDirty = true; renderV3RxGroups(); },
    onExport: () => ($('rg-export') as HTMLButtonElement).click(), onImport: () => ($('rg-import') as HTMLButtonElement).click(),
    onEdit: (i) => v3PickDialog('RX Group Members', contacts.map((c, k): [number, string] => [k, c.alias]).filter(([k]) => contacts[k].callType === 0), rxGroups[i].members, 64, (sel) => { rxGroups[i].members = sel; rxGroupsDirty = true; renderV3RxGroups(); }),
    onDelete: (i) => { rxGroups.splice(i, 1); rxGroups.forEach((g, k) => { g.num = k + 1; }); rxGroupsDirty = true; renderV3RxGroups(); }, keepLast: true,
    wire: (tr, i) => tr.querySelector<HTMLInputElement>('.gv-name')!.addEventListener('input', (e) => { rxGroups[i].name = (e.target as HTMLInputElement).value; rxGroupsDirty = true; }),
  });
}
function renderRxGroups() {
  if (dm32Mode) { renderDM32RxGroups(); return; } dmOwnOff('view-rxgroups');
  if (v1Mode) { v3ShowOwn('rgV3', [], false); renderV1RxGroups(); return; }
  if (isV3()) { renderV3RxGroups(); return; }
  v3ShowOwn('rgV3', ['rgGenHead', 'rgGenGrid', 'rgdetail'], false);
  { const v = document.getElementById('rgV1'); if (v && !v.hidden) { v.hidden = true; v.innerHTML = ''; for (const id of ['rgGenHead', 'rgGenGrid', 'rgdetail']) { const e = document.getElementById(id); if (e) e.hidden = false; } } }
  setCount('c-rg', rxGroups.length ? String(rxGroups.length) : '');
  // OEM "RX Group List" grid: Name | Contacts Number | Contacts (member-name preview).
  $('rgRows').innerHTML = rxGroups.length ? rxGroups.map((grp, i) => {
    const names = grp.members.map((ix) => (contacts[ix] as { alias?: string })?.alias || `contact ${ix + 1}`).join(', ');
    return `<tr data-i="${i}"${i === rgSel ? ' class="sel"' : ''}>
      <td class="num">${i + 1}</td><td>${esc(grp.name) || '—'}</td>
      <td style="text-align:center">${grp.members.length}</td>
      <td class="muted" style="font-size:12px">${esc(names) || '—'}</td></tr>`;
  }).join('') : `<tr><td colspan="4" class="placeholder">Click “⬇ Load” (or Open a saved ${codeplugExt()}).</td></tr>`;
  $('rgRows').querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) =>
    tr.addEventListener('click', () => { rgSel = parseInt(tr.dataset.i!, 10); renderRxGroups(); }));
  // V1: rename of existing lists is HW-verified; add/delete (new RCDB id allocation) isn't confirmed yet → gate off.
  ($<HTMLButtonElement>('rg-add')).disabled = v1Mode;
  ($<HTMLButtonElement>('rg-del')).disabled = v1Mode || rgSel < 0;
  renderRgDetail();
}
function renderRgDetail() {
  const d = $('rgdetail');
  if (rgSel < 0 || !rxGroups[rgSel]) { d.className = 'detail empty'; d.textContent = 'Select a group to edit its contact members.'; return; }
  const grp = rxGroups[rgSel]; d.className = 'detail';
  const note = (v1Mode ? '<div class="frow muted" style="font-size:12px">HD2 V1: list <b>names</b> and <b>members</b> save on Write. Members are picked from the Group-type priority contacts (CALL…); any address-book members are preserved untouched. Add/delete of whole lists is done on the radio.</div>' : '')
    + (contacts.length ? '' : '<div class="frow muted" style="font-size:12px">Load Contacts first to see names.</div>');
  const inSet = new Set(grp.members);
  // V1 RX-group members must be Group-type contacts (OEM rule); other radios allow any contact.
  const avail = contacts.map((_, i) => i).filter((i) => !inSet.has(i) && (!v1Mode || (contacts[i] as any).callType === 0));
  const RG_MAX = 32;   // members start at a fixed record offset → 32-member cap (HW-confirmed)
  d.innerHTML = `<div class="dualhdr" style="margin-bottom:6px">RX Group List ${rgSel + 1}</div>${note}
    <div class="frow"><label class="name">RX Group Name</label>
      <input id="rg-name-input" type="text" maxlength="11" value="${esc(grp.name)}" style="width:220px"></div>
    <div class="dual">
      <div class="dualcol"><div class="dualhdr">Available Contacts (${avail.length})</div>
        <select id="rg-avail" multiple size="10">${avail.map((i) => `<option value="${i}">${esc(ctName(i))}</option>`).join('')}</select></div>
      <div class="dualbtns">
        <button id="rg-mv-add" title="Add to group">&gt;&gt;</button>
        <button id="rg-mv-rem" title="Remove from group">&lt;&lt;</button></div>
      <div class="dualcol"><div class="dualhdr">Contact Members (${grp.members.length}/${RG_MAX})</div>
        <select id="rg-inzone" multiple size="10">${grp.members.map((i) => `<option value="${i}">${esc(ctName(i))}</option>`).join('')}</select></div>
      <div class="dualbtns">
        <button id="rg-mv-up" title="Move up">↑ Up</button>
        <button id="rg-mv-down" title="Move down">↓ Down</button></div>
    </div>`;
  $('rg-name-input').addEventListener('input', (e) => {
    grp.name = (e.target as HTMLInputElement).value; rxGroupsDirty = true;
    const lab = $('rgRows').querySelector<HTMLElement>(`tr[data-i="${rgSel}"] td:nth-child(2)`); if (lab) lab.textContent = grp.name || '—';
  });
  $('rg-mv-add').onclick = () => { for (const i of selectedVals('rg-avail')) { if (grp.members.length >= RG_MAX) break; if (!grp.members.includes(i)) grp.members.push(i); } rxGroupsDirty = true; renderRxGroups(); };
  $('rg-mv-rem').onclick = () => { const rem = new Set(selectedVals('rg-inzone')); grp.members = grp.members.filter((i) => !rem.has(i)); rxGroupsDirty = true; renderRxGroups(); };
  $('rg-avail').addEventListener('dblclick', () => { if (grp.members.length >= RG_MAX) return; const i = selectedVals('rg-avail')[0]; if (i >= 0 && !grp.members.includes(i)) { grp.members.push(i); rxGroupsDirty = true; renderRxGroups(); } });
  $('rg-inzone').addEventListener('dblclick', () => { const i = selectedVals('rg-inzone')[0]; if (i >= 0) { grp.members = grp.members.filter((x) => x !== i); rxGroupsDirty = true; renderRxGroups(); } });
  // Up/Down reorder the selected member (members are stored on the radio in list order — matches OEM).
  const rgMove = (dir: -1 | 1) => {
    const sel = selectedVals('rg-inzone'); if (!sel.length) return;
    const pos = sel.map((v) => grp.members.indexOf(v)).filter((p) => p >= 0).sort((a, b) => dir < 0 ? a - b : b - a);
    for (const p of pos) { const np = p + dir; if (np < 0 || np >= grp.members.length) continue;
      [grp.members[p], grp.members[np]] = [grp.members[np], grp.members[p]]; }
    rxGroupsDirty = true; renderRxGroups();
    const keep = new Set(sel.map(String)); $('rg-inzone').querySelectorAll('option').forEach((o) => { (o as HTMLOptionElement).selected = keep.has((o as HTMLOptionElement).value); });
  };
  $('rg-mv-up').onclick = () => rgMove(-1);
  $('rg-mv-down').onclick = () => rgMove(1);
}
$('rg-load').onclick = async () => {
  if (v1Mode) { setStatus('bad', 'Not available for the HD2 V1 — this button uses the HD2 V3 protocol. V1 data comes from Device ▸ Read.'); return; }   // safety: never send V3 (RDTP) frames to a V1 radio
  const btn = $<HTMLButtonElement>('rg-load'); btn.disabled = true; $('rgStatus').textContent = 'reading…';
  if (!contacts.length) { const rc = await window.radio.readContacts(); if (rc.ok) contacts = rc.contacts ?? []; }
  const r = await window.radio.readRxGroups();
  btn.disabled = false; $('progress').textContent = '';
  if (r.ok) { rxGroups = r.rxGroups ?? []; $('rgStatus').textContent = `${rxGroups.length} groups`; renderContacts(); renderRxGroups(); }
  else $('rgStatus').textContent = 'failed: ' + (r.error ?? '');
};
$('rg-add').onclick = () => {
  if (trboIsMode()) {
    if (trboRxFilter === 'capplus') {
      const g = { itemId: trboNewCapRxSeq--, name: 'Rx Group ' + (trboCapRxGroups.length + 1), memberCount: 0, memberRefs: [] as number[] };
      trboCapRxGroups.push(g); trboCapRxMembers[g.itemId] = []; trboCapRxSel = trboCapRxGroups.length - 1;
      trboDirtyLists(); renderTrboRxGroups(trboRxGroups); return;
    }
    const g = { itemId: trboNewRxSeq--, name: 'Rx Group ' + (trboRxGroups.length + 1), memberCount: 0, memberRefs: [] as number[] };
    trboRxGroups.push(g); trboRxMembers[g.itemId] = []; trboRxSel = trboRxGroups.length - 1;
    trboDirtyLists(); renderTrboRxGroups(trboRxGroups); setCount('c-rg', String(trboRxGroups.length)); return;
  }
  rxGroups.push({ num: rxGroups.length + 1, name: 'RxGrp ' + (rxGroups.length + 1), members: [] }); rgSel = rxGroups.length - 1; rxGroupsDirty = true; renderRxGroups();
};
$('rg-del').onclick = () => {
  if (trboIsMode()) {
    if (trboRxFilter === 'capplus') {
      const i = trboCapRxSel; const g = trboCapRxGroups[i]; if (!g) return;
      if (!confirm(`Delete Capacity Plus RX group list "${g.name || '(unnamed)'}"?`)) return;
      trboCapRxGroups.splice(i, 1); delete trboCapRxMembers[g.itemId]; trboCapRxSel = -1;
      ($<HTMLButtonElement>('rg-del')).disabled = true; trboDirtyLists(); renderTrboRxGroups(trboRxGroups); return;
    }
    const i = trboRxSel; const g = trboRxGroups[i]; if (!g) return;
    if (!confirm(`Delete RX group list "${g.name || '(unnamed)'}"?`)) return;
    trboRxGroups.splice(i, 1); delete trboRxMembers[g.itemId]; trboRxSel = -1;
    ($<HTMLButtonElement>('rg-del')).disabled = true; trboDirtyLists(); renderTrboRxGroups(trboRxGroups); setCount('c-rg', String(trboRxGroups.length)); return;
  }
  if (rgSel < 0) return; rxGroups.splice(rgSel, 1); rgSel = Math.min(rgSel, rxGroups.length - 1); rxGroupsDirty = true; renderRxGroups();
};

// ---- quick text ----
let qtSel = -1;
// HD2 V3 "Quick Text" = OEM grid No. · Quick Text (100 chars, inline) · Operation 🗑; Add (default "Message N", max 50) · Export · Import.
function renderV3QuickText() {
  const host = document.getElementById('qtV3'); if (!host) return; v3Own('view-quicktext', 'qtV3', true);
  setCount('c-qt', quickText.length ? String(quickText.length) : '');
  v3ListScreen(host, {
    cols: ['No.', 'Quick Text'], rows: quickText.map((q) => [`<input class="qv" maxlength="100" value="${esc(q.text)}" style="width:100%;min-width:480px">`]),
    onAdd: () => { if (quickText.length >= 50) return; quickText.push({ num: quickText.length + 1, text: `Message ${quickText.length + 1}` }); quickTextDirty = true; renderV3QuickText(); },
    onExport: () => v3ExportCsv('quick-text.csv', ['No.', 'Quick Text'], quickText.map((q, i) => [i + 1, q.text])),
    onImport: () => v3ImportCsv((rows) => { quickText = rows.slice(0, 50).map((r, i) => ({ num: i + 1, text: (r[1] ?? r[0] ?? '').slice(0, 100) })); quickTextDirty = true; renderV3QuickText(); }),
    onDelete: (i) => { quickText.splice(i, 1); quickText.forEach((q, k) => { q.num = k + 1; }); quickTextDirty = true; renderV3QuickText(); }, keepLast: true,
    wire: (tr, i) => tr.querySelector<HTMLInputElement>('.qv')!.addEventListener('input', (e) => { quickText[i].text = (e.target as HTMLInputElement).value; quickTextDirty = true; }),
  });
}
function renderQuickText() {
  if (dm32Mode) { renderDM32QuickText(); return; } dmOwnOff('view-quicktext');
  if (isV3()) { renderV3QuickText(); return; }
  v3Own('view-quicktext', 'qtV3', false);
  setCount('c-qt', quickText.length ? String(quickText.length) : '');
  const v3 = currentRadioModel() === 'v3';   // OEM V3: No. | Quick Text, 100 chars, Add (default "Message N"), cap 50
  { const th = document.querySelector('#view-quicktext thead tr'); if (th) th.innerHTML = v3 ? '<th class="num">No.</th><th>Quick Text</th>' : '<th class="num">#</th><th>Message</th>';
    const h = document.querySelector('#view-quicktext h2') as HTMLElement | null; if (h) h.hidden = v3;
    const st = document.getElementById('qtStatus'); if (st) st.hidden = v3;
    const ad = document.getElementById('qt-add'); if (ad) ad.textContent = v3 ? 'Add' : '+ Add'; }
  (['qt-add', 'qt-del'] as const).forEach((id) => ($<HTMLButtonElement>(id)).disabled = id === 'qt-del' ? qtSel < 0 : false);
  $('qtRows').innerHTML = quickText.map((q, i) => `<tr data-i="${i}"${i === qtSel ? ' class="sel"' : ''}>
    <td class="num">${i + 1}</td>
    <td><input type="text" class="qt-text" maxlength="${v3 ? 100 : 128}" value="${esc(q.text)}" style="width:100%;min-width:420px"></td></tr>`).join('') ||
    '<tr><td colspan="2" class="placeholder">No quick-text messages.</td></tr>';
  $('qtRows').querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) => {
    const q = quickText[parseInt(tr.dataset.i!, 10)];
    tr.addEventListener('click', () => { qtSel = parseInt(tr.dataset.i!, 10); $('qtRows').querySelectorAll('tr[data-i]').forEach((x) => x.classList.toggle('sel', x === tr)); ($<HTMLButtonElement>('qt-del')).disabled = false; });
    tr.querySelector<HTMLInputElement>('.qt-text')!.addEventListener('input', (e) => { q.text = (e.target as HTMLInputElement).value; quickTextDirty = true; });
  });
}
$('qt-add').onclick = () => { const v3 = currentRadioModel() === 'v3'; if (v3 && quickText.length >= 50) return; quickText.push({ num: quickText.length + 1, text: v3 ? `Message ${quickText.length + 1}` : '' }); quickTextDirty = true; renderQuickText(); };
$('qt-del').onclick = () => { if (qtSel < 0) return; quickText.splice(qtSel, 1); qtSel = -1; ($<HTMLButtonElement>('qt-del')).disabled = true; quickTextDirty = true; renderQuickText(); };

// ---- DMR Basic (single struct) ----
// The only DMR-basic field the Retevis CPS exposes is the hang time — it lives in Basic Settings ▸ Audio &
// Signaling as "Private/Group Call Hangup Time" (one control → groupCallHang). Stored raw = seconds×10 (HW-
// verified: 5s→50, 10s→100). defaultRadioId / txPreamble / privateCallHang are NOT bound by the CPS, so we
// preserve the radio's existing values (no control) and only write the hang time.
function renderDmrBasic() {
  if (!dmrBasic) return;
  g('callHangTime').value = String(dmrBasic.groupCallHang);   // option values ARE the raw bytes
}
$('callHangTime').addEventListener('change', () => { dmrBasicDirty = true; });
function buildDmrBasic(): DmrBasic {
  return {
    defaultRadioId: dmrBasic?.defaultRadioId ?? 0,
    txPreamble: dmrBasic?.txPreamble ?? 0,
    groupCallHang: parseInt(g('callHangTime').value, 10) || 0,  // raw seconds×10
    privateCallHang: dmrBasic?.privateCallHang ?? 0,
  };
}

// ---- DTMF Settings / ANI (single struct) ----
const DTMF_AUTORESET: [number, string][] = [[0, 'OFF'], ...numRange(1, 15)]; // HD2 AutoResetTimeList
const DTMF_CODEDELAY: [number, string][] = [[0, '300'], [1, '550'], [2, '800'], [3, '1050']]; // HD2 DigitDelayList
const DTMF_STUNMODE: [number, string][] = [[1, 'Stun TX'], [2, 'Stun TX/RX']];   // OEM Stun Type (no Off) // HD2 StunModeList
const DTMF_PTTID: [number, string][] = [[0, 'OFF'], [1, 'BOT'], [2, 'EOT'], [3, 'Both']]; // HD2 PTTIDTypeList
function renderDtmfSetting() {
  const d = dtmfSetting ?? { autoReset: 0, codeDelay: 0, stunMode: 0, pttIdType: 0, showAni: false, sideTone: false, callId: '', stunId: '', reviveId: '', bot: '', eot: '' };
  fillSelect('dtmfAutoReset', d.autoReset, DTMF_AUTORESET);
  fillSelect('dtmfCodeDelay', d.codeDelay, DTMF_CODEDELAY);
  fillSelect('dtmfStunMode', d.stunMode, DTMF_STUNMODE);
  fillSelect('dtmfPttIdType', d.pttIdType, DTMF_PTTID);
  if (!dtmfSetting) return;
  g('dtmfShowAni').checked = dtmfSetting.showAni;
  g('dtmfSideTone').checked = dtmfSetting.sideTone;
  g('dtmfCallId').value = dtmfSetting.callId;
  g('dtmfStunId').value = dtmfSetting.stunId;
  g('dtmfReviveId').value = dtmfSetting.reviveId;
  g('dtmfBot').value = dtmfSetting.bot;
  g('dtmfEot').value = dtmfSetting.eot;
}
$('view-dtmfsettings').addEventListener('input', () => { dtmfSettingDirty = true; });
function buildDtmfSetting(): DtmfSetting {
  return {
    autoReset: parseInt(g('dtmfAutoReset').value, 10) || 0,
    codeDelay: parseInt(g('dtmfCodeDelay').value, 10) || 0,
    stunMode: parseInt(g('dtmfStunMode').value, 10) || 0,
    pttIdType: parseInt(g('dtmfPttIdType').value, 10) || 0,
    showAni: g('dtmfShowAni').checked, sideTone: g('dtmfSideTone').checked,
    callId: g('dtmfCallId').value.trim(), stunId: g('dtmfStunId').value.trim(),
    reviveId: g('dtmfReviveId').value.trim(), bot: g('dtmfBot').value.trim(), eot: g('dtmfEot').value.trim(),
  };
}

// ---- VFO SCAN (single struct) ----
// HD2 VFO SCAN option lists (decompiled)
const VFO_SPECIFYTX: [number, string][] = [[0, 'Selected channel'], [1, 'Last active channel'], [2, 'Designated channel']];
const VFO_SCANCOND: [number, string][] = [[0, 'CTC/CDC Disable'], [1, 'CTC/CDC Enable']];   // OEM Scan Condition
const VFO_SCANMODE: [number, string][] = [[0, 'Carrier'], [1, 'Time'], [2, 'Search']];
// DM-32 scan-list record enums (infamy spec 0x0C) — ⚠️ labels DERIVED; values round-trip exact.
const DM_CTCMODE: [number, string][] = [[0, 'Not Detection'], [1, 'Detection Non-Priority'], [2, 'Detection Priority'], [3, 'Detection CTC']];
const DM_SCANTXMODE: [number, string][] = [[0, 'Current Channel'], [1, 'Last Active'], [2, 'Designated']];
const DM_SCANPRITYPE: [number, string][] = [[0, 'None'], [1, 'Current Channel'], [2, 'Other']];  // OEM [ScanPriorityType]
// Anytone scan-list record enums (qdmr/dmrconfig): priority-select @1, revert-channel @14.
const ANY_SCAN_PRISEL: [number, string][] = [[0, 'Off'], [1, 'Priority Ch 1'], [2, 'Priority Ch 2'], [3, 'Priority Ch 1 + 2']];
const ANY_SCAN_REVERT: [number, string][] = [[0, 'Selected'], [1, 'Selected + TalkBack'], [2, 'Priority Ch 1'], [3, 'Priority Ch 2'], [4, 'Last Called'], [5, 'Last Used'], [6, 'Pri Ch 1 + TalkBack'], [7, 'Pri Ch 2 + TalkBack']];
const VFO_STARTCOND: [number, string][] = [[0, 'Current Frequency'], [1, 'Preset Frequency']];
function renderVfoScan() {
  const v = vfoScan ?? { specifyTxCh: 0, scanConditions: 0, scanMode: 0, startCond: 0 };
  // "Specify TX channel" is NOT on the OEM VFO Scan page (it's a Scan-Channel-List concept) — no control; the
  // codec still parses/encodes specifyTxCh so writes stay byte-identical.
  fillSelect('vfoScanCond', v.scanConditions, VFO_SCANCOND);
  fillSelect('vfoScanMode', v.scanMode, VFO_SCANMODE);
  fillSelect('vfoStartCond', v.startCond, VFO_STARTCOND);
  fillSelect('vfoHangTime', vfoScan?.hangTime ?? 0, SCAN_HANG);
  if (!vfoScan) return;
  g('vfoTalkback').checked = vfoScan.talkback;
  // OEM VFOScan: whole MHz shown as-is ("136"), digits only (max 3); blur clamps VHF 136–225 / UHF 400–520 and refuses a
  // start ≥ stop (keeps the previous value, OEM warning).
  g('vfoVhfLo').value = String(vfoScan.vhfStart); g('vfoVhfHi').value = String(vfoScan.vhfEnd);
  g('vfoUhfLo').value = String(vfoScan.uhfStart); g('vfoUhfHi').value = String(vfoScan.uhfEnd);
}
for (const [id, key, lo, hi, isStart, other] of [['vfoVhfLo', 'vhfStart', 136, 225, true, 'vhfEnd'], ['vfoVhfHi', 'vhfEnd', 136, 225, false, 'vhfStart'], ['vfoUhfLo', 'uhfStart', 400, 520, true, 'uhfEnd'], ['vfoUhfHi', 'uhfEnd', 400, 520, false, 'uhfStart']] as const) {
  const el = g(id);
  el.maxLength = 3; el.inputMode = 'numeric';
  el.addEventListener('input', () => { el.value = el.value.replace(/\D/g, '').slice(0, 3); });
  el.addEventListener('blur', () => {
    if (!vfoScan) return;
    const v = vfoScan as any; const f = parseFloat(el.value);
    if (!Number.isFinite(f) || f < lo) { v[key] = lo; setStatus('bad', `Out of range [${lo}-${hi}]`); }
    else if (f > hi) { v[key] = hi; setStatus('bad', `Out of range [${lo}-${hi}]`); }
    else if (isStart ? f >= v[other] : v[other] >= f) setStatus('bad', isStart ? 'Start frequency must be below the stop frequency' : 'Stop frequency must be above the start frequency');
    else v[key] = f;
    el.value = String(v[key]); vfoScanDirty = true;
  });
}
$('view-vfoscan').addEventListener('input', () => { vfoScanDirty = true; });
function buildVfoScan(): VfoScan {
  return {
    specifyTxCh: vfoScan?.specifyTxCh ?? 0,   // preserved; no UI (not on the OEM VFO Scan page)
    scanConditions: parseInt(g('vfoScanCond').value, 10) || 0,
    hangTime: parseInt(g('vfoHangTime').value, 10) || 0,
    scanMode: parseInt(g('vfoScanMode').value, 10) || 0,
    startCond: parseInt(g('vfoStartCond').value, 10) || 0,
    talkback: g('vfoTalkback').checked,
    vhfStart: vfoScan?.vhfStart ?? 136, vhfEnd: vfoScan?.vhfEnd ?? 174,   // validated on blur (OEM rules)
    uhfStart: vfoScan?.uhfStart ?? 400, uhfEnd: vfoScan?.uhfEnd ?? 470,
  };
}

// ---- FM Radio settings (single struct) ----
const FM_WORKMODE: [number, string][] = [[0, 'Channel'], [1, 'VFO']];
function renderFmSetting() {
  const d = fmSetting ?? { vfoFreq: 88, radioSwitch: false, radioDW: false, workMode: 0, workCH: 0 };
  g('fmVfoFreq').value = String(d.vfoFreq);
  fillSelect('fmWorkMode', d.workMode, FM_WORKMODE);
  // OEM Work Channel = a dropdown of the preset numbers that hold a frequency (value n-1, label n).
  // OEM WorkCHList: list rows with FMNum > 0 and a frequency → Id = FMNum − 1, label = FMNum.
  const wc: [number, string][] = fm.filter((p) => p.num > 0 && p.freqMHz > 0).map((p): [number, string] => [p.num - 1, String(p.num)]);
  fillSelect('fmWorkCH', d.workCH, wc.length ? wc : [[d.workCH, '']]);   // OEM: empty list → blank (placeholder), value kept
  g('fmRadioSwitch').checked = d.radioSwitch;
  g('fmRadioDW').checked = d.radioDW;
  renderFm();
}
$('view-fmsetting').addEventListener('input', () => { fmSettingDirty = true; });
function buildFmSetting(): FmSetting {
  return { vfoFreq: parseFloat(g('fmVfoFreq').value) || 0, radioSwitch: g('fmRadioSwitch').checked, radioDW: g('fmRadioDW').checked, workMode: parseInt(g('fmWorkMode').value, 10) || 0, workCH: parseInt(g('fmWorkCH').value, 10) || 0 };
}

// ---- Address Book (bulk DMR contact DB; CSV-managed, separate from codeplug) ----
interface AddrBookEntry { alias: string; callType: number; dmrId: number; city: string; state: string; country: string }
let addrBook: AddrBookEntry[] = [];
let abSel = -1;
// HD2 V1 "Address Book Contacts" = 1:1 the OEM V1.10 screen: framed [Import Contacts] [Read Contacts] [Write Contacts]
// [Export Contacts], a pager |< << [page] page >> >| at 30 rows/page, and a 30-row grid No. | Call Type | Contacts Alias |
// City | Province | Country | Call ID (blank rows are typed into in place). Read/Write Contacts = the V1 bank-0x31 address
// book (hd2v1_addrbook.ts, byte-identical to the OEM V1.10 Write Contacts captures); Import/Export = the OEM CSV.
let abV1Page = 0;
const AB_V1_PAGE = 30;
function renderV1AddrBook() {
  const host = document.getElementById('abV1'); if (!host) return;
  host.hidden = false;
  for (const id of ['abGenTitle', 'abGenBar', 'abGenGrid', 'abGenNote']) { const e = document.getElementById(id); if (e) e.hidden = true; }
  const pages = Math.max(1, Math.ceil((addrBook.length + 1) / AB_V1_PAGE));
  abV1Page = Math.max(0, Math.min(abV1Page, pages - 1));
  const rows: string[] = [];
  for (let k = 0; k < AB_V1_PAGE; k++) {
    const i = abV1Page * AB_V1_PAGE + k; const e = addrBook[i];
    rows.push(`<tr data-i="${i}"><td class="num">${i + 1}</td>
      <td><select class="ab-ctype"><option value=""${e ? '' : ' selected'}></option>${CALL_TYPES.filter(([v]) => v === 0 || v === 1).map(([v, l]) => `<option value="${v}"${e && v === e.callType ? ' selected' : ''}>${l}</option>`).join('')}</select></td>
      <td><input class="ab-alias" maxlength="16" value="${esc(e?.alias ?? '')}" style="width:110px"></td>
      <td><input class="ab-city" maxlength="16" value="${esc(e?.city ?? '')}" style="width:110px"></td>
      <td><input class="ab-state" maxlength="16" value="${esc(e?.state ?? '')}" style="width:110px"></td>
      <td><input class="ab-country" maxlength="16" value="${esc(e?.country ?? '')}" style="width:110px"></td>
      <td><input class="ab-id" type="number" min="0" max="16776415" value="${e ? e.dmrId : ''}" style="width:90px"></td></tr>`);
  }
  const one = pages <= 1;
  host.innerHTML = `<div class="v1-oem-title">Address Book Contacts</div>
    <fieldset class="v1-oem-grp" style="max-width:770px"><div class="frow" style="justify-content:space-between">
      <button id="abv1-import">Import Contacts</button>
      <span class="frow" style="gap:24px"><button id="abv1-read">Read Contacts</button><button id="abv1-write">Write Contacts</button></span>
      <button id="abv1-export">Export Contacts</button></div></fieldset>
    <div class="frow" style="gap:8px;margin:8px 0 8px 160px">
      <button id="abv1-first"${one || abV1Page === 0 ? ' disabled' : ''}>|&lt;</button><button id="abv1-prev"${one || abV1Page === 0 ? ' disabled' : ''}>&lt;&lt;</button>
      <input id="abv1-page" type="text" value="${abV1Page + 1}" style="width:56px;text-align:center"> page
      <button id="abv1-next"${one || abV1Page >= pages - 1 ? ' disabled' : ''}>&gt;&gt;</button><button id="abv1-last"${one || abV1Page >= pages - 1 ? ' disabled' : ''}>&gt;|</button></div>
    <div class="gridwrap" style="max-width:770px;max-height:calc(100vh - 300px)"><table class="grid"><thead><tr><th class="num">No.</th><th>Call Type</th><th>Contacts Alias</th><th>City</th><th>Province</th><th>Country</th><th>Call ID</th></tr></thead>
    <tbody id="abv1Rows">${rows.join('')}</tbody></table></div>`;
  const go = (p: number) => { abV1Page = p; renderV1AddrBook(); };
  ($('abv1-first') as HTMLButtonElement).onclick = () => go(0);
  ($('abv1-prev') as HTMLButtonElement).onclick = () => go(abV1Page - 1);
  ($('abv1-next') as HTMLButtonElement).onclick = () => go(abV1Page + 1);
  ($('abv1-last') as HTMLButtonElement).onclick = () => go(pages - 1);
  ($('abv1-page') as HTMLInputElement).onchange = (ev) => { const n = parseInt((ev.target as HTMLInputElement).value, 10); go(Number.isFinite(n) ? n - 1 : abV1Page); };
  // OEM CSV: `Call Type,Contacts Alias,City,Province,Country,Call ID,` (Private Call / Group Call)
  const toAb = (e: AddrBookEntry): V1AbContact => ({ callType: e.callType === 0 ? 'Group Call' : 'Private Call', alias: e.alias, city: e.city, province: e.state, country: e.country, id: e.dmrId });
  const fromAb = (c: V1AbContact): AddrBookEntry => ({ alias: c.alias, callType: c.callType === 'Group Call' ? 0 : 1, dmrId: c.id, city: c.city, state: c.province, country: c.country });
  ($('abv1-import') as HTMLButtonElement).onclick = () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.csv,text/csv';
    inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return; addrBook = v1AddrBookFromCsv(await f.text()).slice(0, V1_AB_MAX).map(fromAb); abV1Page = 0; renderV1AddrBook(); alert('Import success'); };
    inp.click();
  };
  ($('abv1-export') as HTMLButtonElement).onclick = () => {
    const blob = new Blob([v1AddrBookToCsv(addrBook.filter((e) => e.dmrId > 0).map(toAb))], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'address-book.csv'; a.click(); URL.revokeObjectURL(a.href);
  };
  ($('abv1-read') as HTMLButtonElement).onclick = async () => {
    if (!confirm('Read data from radio\nDo you wish to continue?')) return;
    setBusy(true);
    try { const r = await window.radio.readV1AddrBook(); if (!r.ok) { alert('Read failed: ' + (r.error ?? '')); return; } addrBook = (r.contacts ?? []).map(fromAb); abV1Page = 0; renderV1AddrBook(); alert('ReadOK!'); }
    finally { setBusy(false); }
  };
  ($('abv1-write') as HTMLButtonElement).onclick = async () => {
    const list = addrBook.filter((e) => e.dmrId > 0).map(toAb);
    if (!confirm(`Write data to radio\nDo you wish to continue?\n\n${list.length} contact(s) — this replaces the radio's whole address book.`)) return;
    setBusy(true);
    try { const r = await window.radio.writeV1AddrBook(list); alert(r.ok ? 'WriteOK!' : 'Write failed: ' + (r.error ?? '')); }
    finally { setBusy(false); }
  };
  host.querySelectorAll<HTMLTableRowElement>('#abv1Rows tr[data-i]').forEach((tr) => {
    const i = parseInt(tr.dataset.i!, 10);
    const ensure = () => { const grew = i >= addrBook.length; while (addrBook.length <= i) addrBook.push({ alias: '', callType: 0, dmrId: 0, city: '', state: '', country: '' }); return grew; };
    const u = (sel: string, set: (e: AddrBookEntry, v: string) => void) => tr.querySelector<HTMLInputElement | HTMLSelectElement>(sel)!.addEventListener('change', (ev) => {
      const grew = ensure(); set(addrBook[i], (ev.target as HTMLInputElement).value); if (grew) renderV1AddrBook(); });
    u('.ab-ctype', (e, v) => e.callType = parseInt(v, 10) || 0);
    u('.ab-alias', (e, v) => e.alias = v);
    u('.ab-city', (e, v) => e.city = v);
    u('.ab-state', (e, v) => e.state = v);
    u('.ab-country', (e, v) => e.country = v);
    u('.ab-id', (e, v) => e.dmrId = Math.max(0, Math.min(16776415, parseInt(v, 10) || 0)));
  });
}
// OEM password dialog → resolves the typed password (≤ 8 chars) or null on Cancel.
function askPassword(title: string): Promise<string | null> {
  return new Promise((res) => {
    const m = $('pwdModal'); const inp = $('pwdInput') as HTMLInputElement;
    $('pwdTitle').textContent = title; inp.value = ''; inp.type = 'password'; m.classList.add('show'); setTimeout(() => inp.focus(), 50);
    const done = (v: string | null) => { m.classList.remove('show'); res(v); };
    ($('pwdOk') as HTMLButtonElement).onclick = () => done(inp.value);
    ($('pwdCancel') as HTMLButtonElement).onclick = () => done(null); ($('pwdClose') as HTMLButtonElement).onclick = () => done(null);
    ($('pwdEye') as HTMLButtonElement).onclick = () => { inp.type = inp.type === 'password' ? 'text' : 'password'; };
    inp.onkeydown = (e) => { if (e.key === 'Enter') done(inp.value); };
  });
}
// HD2 V3 "Address Book Contacts" = OEM page: Read Contacts · Export · Import · Write Contacts (in that order; the radio's
// Reading/Writing password is asked for when the radio requires it), grid No. · Contacts Alias · Call Type · Call ID · City ·
// Province · Country. No Add/Delete (edit the rows; import a CSV for bulk changes).
async function v3AddrBookXfer(write: boolean) {
  let pwd: string | undefined;
  for (;;) {
    setStatus('idle', write ? `writing ${addrBook.length} address-book contacts…` : 'reading the address book…');
    const r = write ? await window.radio.writeAddrBook(addrBook, pwd) : await window.radio.readAddrBook(0, pwd);
    if (!r.ok && r.error === 'PWD_REQUIRED') {
      const p = await askPassword(write ? 'Writing Password' : 'Reading Password'); if (p == null) { setStatus('idle', 'cancelled'); return; }
      pwd = p; continue;
    }
    if (!r.ok) { setStatus('bad', 'address book: ' + (r.error ?? '')); return; }
    if (!write) { addrBook = ((r as any).addrBook ?? []) as AddrBookEntry[]; renderAddrBook(); }
    setStatus('ok', write ? `wrote ${((r as any).written ?? 0).toLocaleString()} contacts ✓` : `read ${addrBook.length.toLocaleString()} contacts`);
    $('progress').textContent = ''; return;
  }
}
function renderV3AddrBook() {
  const host = document.getElementById('abV3'); if (!host) return; v3Own('view-addrbook', 'abV3', true);
  const rows = addrBook.slice(0, 2000);
  host.innerHTML = `<fieldset class="v1-oem-grp"><div class="frow" style="gap:12px"><button id="abv3-read">Read Contacts</button><button id="abv3-exp">Export</button><button id="abv3-imp">Import</button><button id="abv3-write"${addrBook.length ? '' : ' disabled'}>Write Contacts</button>
      <span class="muted" style="font-size:12px">${addrBook.length.toLocaleString()} contacts</span></div></fieldset>
    <div class="gridwrap" style="max-height:calc(100vh - 230px)"><table class="grid"><thead><tr><th class="num">No.</th><th>Contacts Alias</th><th>Call Type</th><th>Call ID</th><th>City</th><th>Province</th><th>Country</th></tr></thead>
    <tbody>${rows.map((e, i) => `<tr data-i="${i}"><td class="num">${i + 1}</td><td><input class="av-a" maxlength="16" value="${esc(e.alias)}" style="width:130px"></td>
      <td><select class="av-t">${opts(CALL_TYPES, e.callType)}</select></td><td><input class="av-id" inputmode="numeric" value="${e.dmrId}" style="width:100px"></td>
      <td><input class="av-c" maxlength="16" value="${esc(e.city)}" style="width:100px"></td><td><input class="av-s" maxlength="16" value="${esc(e.state)}" style="width:100px"></td><td><input class="av-co" maxlength="16" value="${esc(e.country)}" style="width:100px"></td></tr>`).join('')}</tbody></table></div>`;
  ($('abv3-read') as HTMLButtonElement).onclick = () => void v3AddrBookXfer(false);
  ($('abv3-write') as HTMLButtonElement).onclick = () => { if (confirm(`Write ${addrBook.length.toLocaleString()} contact(s) to the radio? This replaces the radio's whole address book.`)) void v3AddrBookXfer(true); };
  ($('abv3-exp') as HTMLButtonElement).onclick = () => ($('ab-export') as HTMLButtonElement).click();
  ($('abv3-imp') as HTMLButtonElement).onclick = () => ($('ab-import') as HTMLButtonElement).click();
  host.querySelectorAll<HTMLTableRowElement>('tbody tr[data-i]').forEach((tr) => {
    const e = addrBook[parseInt(tr.dataset.i!, 10)]; const q = <T extends HTMLElement>(c: string) => tr.querySelector<T>(c)!;
    q<HTMLInputElement>('.av-a').addEventListener('input', (ev) => { e.alias = (ev.target as HTMLInputElement).value; });
    q<HTMLSelectElement>('.av-t').addEventListener('change', (ev) => { e.callType = parseInt((ev.target as HTMLSelectElement).value, 10); });
    q<HTMLInputElement>('.av-id').addEventListener('input', (ev) => { const t = ev.target as HTMLInputElement; t.value = t.value.replace(/\D/g, ''); e.dmrId = parseInt(t.value, 10) || 0; });
    q<HTMLInputElement>('.av-c').addEventListener('input', (ev) => { e.city = (ev.target as HTMLInputElement).value; });
    q<HTMLInputElement>('.av-s').addEventListener('input', (ev) => { e.state = (ev.target as HTMLInputElement).value; });
    q<HTMLInputElement>('.av-co').addEventListener('input', (ev) => { e.country = (ev.target as HTMLInputElement).value; });
  });
}
function renderAddrBook() {
  if (isV3()) { renderV3AddrBook(); return; }
  v3Own('view-addrbook', 'abV3', false);
  if (v1Mode) { renderV1AddrBook(); return; }
  { const v = document.getElementById('abV1'); if (v && !v.hidden) { v.hidden = true; v.innerHTML = ''; for (const id of ['abGenTitle', 'abGenBar', 'abGenGrid', 'abGenNote']) { const e = document.getElementById(id); if (e) e.hidden = false; } } }
  setCount('ab-count', addrBook.length ? `${addrBook.length.toLocaleString()} contacts` : 'empty — import a CSV or read from radio');
  ($<HTMLButtonElement>('ab-del')).disabled = abSel < 0;
  const wb = document.getElementById('ab-write') as HTMLButtonElement | null; if (wb) wb.disabled = addrBook.length === 0;
  const rows = addrBook.slice(0, 2000); // cap render for responsiveness
  $('abRows').innerHTML = rows.map((e, i) => `<tr data-i="${i}"${i === abSel ? ' class="sel"' : ''}>
    <td class="num">${i + 1}</td>
    <td><input class="ab-alias" maxlength="16" value="${esc(e.alias)}" style="width:150px"></td>
    <td><input class="ab-ctype" type="number" min="0" max="255" value="${e.callType}" style="width:64px"></td>
    <td class="num"><input class="ab-id" type="number" min="0" value="${e.dmrId}" style="width:110px"></td>
    <td><input class="ab-city" maxlength="16" value="${esc(e.city)}" style="width:120px"></td>
    <td><input class="ab-state" maxlength="16" value="${esc(e.state)}" style="width:120px"></td>
    <td><input class="ab-country" maxlength="16" value="${esc(e.country)}" style="width:120px"></td></tr>`).join('')
    + (addrBook.length > rows.length ? `<tr><td class="num"></td><td colspan="6" class="muted" style="font-size:12px">…and ${addrBook.length - rows.length} more (edit via CSV export/import)</td></tr>` : '');
  $('abRows').querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) => {
    const i = parseInt(tr.dataset.i!, 10);
    tr.addEventListener('click', (ev) => { if ((ev.target as HTMLElement).tagName !== 'INPUT') { abSel = i; $('abRows').querySelectorAll('tr[data-i]').forEach((x) => x.classList.toggle('sel', x === tr)); ($<HTMLButtonElement>('ab-del')).disabled = false; } });
    const u = (sel: string, set: (v: string) => void) => tr.querySelector<HTMLInputElement>(sel)!.addEventListener('input', (e) => set((e.target as HTMLInputElement).value));
    u('.ab-alias', (v) => addrBook[i].alias = v);
    u('.ab-ctype', (v) => addrBook[i].callType = parseInt(v, 10) || 0);
    u('.ab-id', (v) => addrBook[i].dmrId = parseInt(v, 10) || 0);
    u('.ab-city', (v) => addrBook[i].city = v);
    u('.ab-state', (v) => addrBook[i].state = v);
    u('.ab-country', (v) => addrBook[i].country = v);
  });
}
function csvField(s: string): string { return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur.length || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
$('ab-read').onclick = async () => {
  if (v1Mode) { setStatus('bad', 'Not available for the HD2 V1 — this button uses the HD2 V3 protocol. V1 data comes from Device ▸ Read.'); return; }   // safety: never send V3 (RDTP) frames to a V1 radio
  const btn = $<HTMLButtonElement>('ab-read'); const old = btn.textContent;
  btn.disabled = true; btn.textContent = 'Reading…';
  setStatus('idle', 'reading address book from radio…');
  try {
    const r = await window.radio.readAddrBook(0); // 0 = full database (like Retevis)
    if (!r.ok) { setStatus('bad', 'address book: ' + (r.error ?? '')); }
    else {
      addrBook = (r.addrBook ?? []) as AddrBookEntry[]; abSel = -1; renderAddrBook();
      const tot = r.total ?? addrBook.length;
      setStatus('ok', tot ? `read ${addrBook.length.toLocaleString()} of ${tot.toLocaleString()} address-book contacts` : 'address book empty');
    }
  } catch (e: any) { setStatus('bad', String(e?.message ?? e)); }
  btn.disabled = false; btn.textContent = old; $('progress').textContent = '';
};
$('ab-write').onclick = async () => {
  if (v1Mode) { setStatus('bad', 'Not available for the HD2 V1 — this button uses the HD2 V3 protocol. V1 data comes from Device ▸ Read.'); return; }   // safety: never send V3 (RDTP) frames to a V1 radio
  if (!addrBook.length) return;
  if (!confirm(`Write ${addrBook.length.toLocaleString()} contact(s) to the radio?\n\nThis REPLACES the radio's entire address book (any existing contacts, including a radioid.net database, are removed).`)) return;
  const btn = $<HTMLButtonElement>('ab-write'); const old = btn.textContent; btn.disabled = true; btn.textContent = 'Writing…';
  setStatus('idle', `writing ${addrBook.length} contacts to radio…`);
  try {
    const r = await window.radio.writeAddrBook(addrBook);
    setStatus(r.ok ? 'ok' : 'bad', r.ok ? `wrote ${(r.written ?? 0).toLocaleString()} contacts ✓ — power-cycle the radio` : 'address book write: ' + (r.error ?? ''));
  } catch (e: any) { setStatus('bad', String(e?.message ?? e)); }
  btn.disabled = false; btn.textContent = old; $('progress').textContent = '';
};
$('ab-add').onclick = () => { addrBook.push({ alias: '', callType: 0, dmrId: 0, city: '', state: '', country: '' }); renderAddrBook(); };
$('ab-del').onclick = () => { if (abSel < 0) return; addrBook.splice(abSel, 1); abSel = -1; renderAddrBook(); };
$('ab-export').onclick = () => {
  const head = ['Alias', 'CallType', 'DMR ID', 'City', 'State', 'Country'];
  const lines = [head.join(',')].concat(addrBook.map((e) => [csvField(e.alias), String(e.callType), String(e.dmrId), csvField(e.city), csvField(e.state), csvField(e.country)].join(',')));
  const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'address-book.csv'; a.click(); URL.revokeObjectURL(a.href);
};
$('ab-import').onclick = () => ($<HTMLInputElement>('ab-file')).click();
$('ab-file').addEventListener('change', async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
  const rows = parseCsv(await f.text()); if (!rows.length) return;
  const start = /alias/i.test(rows[0][0] ?? '') ? 1 : 0; // skip header if present
  addrBook = rows.slice(start).filter((r) => r.some((c) => c.trim() !== '')).map((r) => ({
    alias: (r[0] ?? '').slice(0, 16), callType: parseInt(r[1] ?? '0', 10) || 0, dmrId: parseInt(r[2] ?? '0', 10) || 0,
    city: (r[3] ?? '').slice(0, 16), state: (r[4] ?? '').slice(0, 16), country: (r[5] ?? '').slice(0, 16),
  }));
  abSel = -1; renderAddrBook();
  ($<HTMLInputElement>('ab-file')).value = '';
});
renderAddrBook();

// ---- DTMF systems ----
let dtSel = -1;
// HD2 V3 "DTMF List" = the OEM's single 19-column inline grid: No. · DTMF Name · DTMF Code Length[ms] · DTMF Signaling ·
// Group Code · IntermediateCode · IsEncodingEnable · IsDecodingEnable · FastCall1…10 · Operation (🗑). Add only (default
// "System<N>", Encoding/Decoding ticked, max 4); fast calls = 0-9 A-D * #, 14 chars (OEM GetFallCallStr).
function renderV3Dtmf() {
  const host = document.getElementById('dtV3'); if (!host) return;
  const sec = document.getElementById('view-dtmf');
  sec?.querySelectorAll<HTMLElement>(':scope > *:not(#dtV3)').forEach((e) => { e.hidden = true; });
  host.hidden = false;
  const sel = (cls: string, list: [number, string][], v: number) => `<select class="${cls}">${opts(list.some(([x]) => x === v) ? list : [...list, [v, String(v)] as [number, string]], v)}</select>`;
  v3ListScreen(host, {
    cols: ['No.', 'DTMF Name', 'DTMF Code Length[ms]', 'DTMF Signaling', 'Group Code', 'IntermediateCode', 'IsEncodingEnable', 'IsDecodingEnable', ...Array.from({ length: 10 }, (_, k) => `FastCall${k + 1}`)],
    rows: dtmf.map((d) => [`<input class="dv-name" maxlength="12" value="${esc(d.name)}" style="width:100px">`, sel('dv-len', DTMF_CODELEN, d.codeLength), sel('dv-sig', DTMF_SIGNALING, d.signaling),
      sel('dv-grp', DTMF_GROUPCODE, d.groupCode ?? 0), sel('dv-int', DTMF_INTERCODE, d.intermediateCode ?? 0),
      `<input type="checkbox" class="dv-enc"${d.encodingEnable ? ' checked' : ''}>`, `<input type="checkbox" class="dv-dec"${d.decodingEnable ? ' checked' : ''}>`,
      ...Array.from({ length: 10 }, (_, k) => `<input class="dv-fc" data-k="${k}" maxlength="14" value="${esc(d.fastCalls?.[k] ?? '')}" style="width:110px">`)]),
    onAdd: () => { if (dtmf.length >= 4) return; dtmf.push({ num: dtmf.length + 1, name: `System${dtmf.length + 1}`, codeLength: 0, signaling: 0, groupCode: 0, intermediateCode: 0, encodingEnable: true, decodingEnable: true, fastCalls: Array.from({ length: 10 }, () => '') }); dtmfDirty = true; renderV3Dtmf(); },
    onDelete: (i) => { dtmf.splice(i, 1); dtmf.forEach((d, k) => { d.num = k + 1; }); dtmfDirty = true; renderV3Dtmf(); }, keepLast: true,
    wire: (tr, i) => {
      const d = dtmf[i]; const q = <T extends HTMLElement>(c: string) => tr.querySelector<T>(c)!;
      q<HTMLInputElement>('.dv-name').addEventListener('input', (e) => { d.name = (e.target as HTMLInputElement).value; dtmfDirty = true; });
      const num = (c: string, set: (v: number) => void) => q<HTMLSelectElement>(c).addEventListener('change', (e) => { set(parseInt((e.target as HTMLSelectElement).value, 10)); dtmfDirty = true; });
      num('.dv-len', (v) => { d.codeLength = v; }); num('.dv-sig', (v) => { d.signaling = v; }); num('.dv-grp', (v) => { d.groupCode = v; }); num('.dv-int', (v) => { d.intermediateCode = v; });
      q<HTMLInputElement>('.dv-enc').addEventListener('change', (e) => { d.encodingEnable = (e.target as HTMLInputElement).checked; dtmfDirty = true; });
      q<HTMLInputElement>('.dv-dec').addEventListener('change', (e) => { d.decodingEnable = (e.target as HTMLInputElement).checked; dtmfDirty = true; });
      tr.querySelectorAll<HTMLInputElement>('.dv-fc').forEach((inp) => inp.addEventListener('input', () => {
        inp.value = inp.value.toUpperCase().replace(/[^0-9A-D#*]/g, '').slice(0, 14);
        const k = parseInt(inp.dataset.k!, 10); d.fastCalls = d.fastCalls ?? Array.from({ length: 10 }, () => ''); d.fastCalls[k] = inp.value; dtmfDirty = true;
      }));
    },
  });
}
function renderDtmf() {
  if (isV3()) { renderV3Dtmf(); return; }
  { const h = document.getElementById('dtV3'); if (h && !h.hidden) { h.hidden = true; document.getElementById('view-dtmf')?.querySelectorAll<HTMLElement>(':scope > *:not(#dtV3)').forEach((e) => { e.hidden = false; }); } }
  (['dt-add', 'dt-del'] as const).forEach((id) => ($<HTMLButtonElement>(id)).disabled = id === 'dt-del' ? dtSel < 0 : false);
  $('dtRows').innerHTML = dtmf.map((t, i) => `<tr data-i="${i}"${i === dtSel ? ' class="sel"' : ''}>
    <td class="num">${i + 1}</td>
    <td><input type="text" class="dt-name" maxlength="14" value="${esc(t.name)}" style="width:150px"></td>
    <td><select class="dt-sig">${DTMF_SIGNALING.map(([v, l]) => `<option value="${v}"${v === t.signaling ? ' selected' : ''}>${l}</option>`).join('')}</select></td>
    <td class="num"><select class="dt-len">${optHtml(DTMF_CODELEN, t.codeLength)}</select></td></tr>`).join('') ||
    '<tr><td colspan="4" class="placeholder">No DTMF systems.</td></tr>';
  $('dtRows').querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) => {
    const t = dtmf[parseInt(tr.dataset.i!, 10)];
    tr.addEventListener('click', () => { dtSel = parseInt(tr.dataset.i!, 10); $('dtRows').querySelectorAll('tr[data-i]').forEach((x) => x.classList.toggle('sel', x === tr)); ($<HTMLButtonElement>('dt-del')).disabled = false; renderDtmfDetail(); });
    tr.querySelector<HTMLInputElement>('.dt-name')!.addEventListener('input', (e) => { t.name = (e.target as HTMLInputElement).value; dtmfDirty = true; if (dtSel === parseInt(tr.dataset.i!, 10)) $('dt-detail-name').textContent = t.name; });
    tr.querySelector<HTMLSelectElement>('.dt-sig')!.addEventListener('input', (e) => { t.signaling = parseInt((e.target as HTMLSelectElement).value, 10); dtmfDirty = true; });
    tr.querySelector<HTMLSelectElement>('.dt-len')!.addEventListener('input', (e) => { t.codeLength = parseInt((e.target as HTMLSelectElement).value, 10) || 0; dtmfDirty = true; });
  });
  renderDtmfDetail();
}
// Per-system detail: GroupCode, IntermediateCode, Enc/Dec enable, FastCall 1-10 (vendor HD2 DTMFList columns).
function renderDtmfDetail() {
  const panel = $('dt-detail');
  if (dtSel < 0 || !dtmf[dtSel]) { panel.hidden = true; return; }
  panel.hidden = false;
  const t = dtmf[dtSel];
  $('dt-detail-name').textContent = t.name;
  const gc = $<HTMLSelectElement>('dt-groupcode'); gc.innerHTML = optHtml(DTMF_GROUPCODE, t.groupCode ?? 0);
  gc.oninput = () => { t.groupCode = parseInt(gc.value, 10) || 0; dtmfDirty = true; };
  const ic = $<HTMLSelectElement>('dt-intercode'); ic.innerHTML = optHtml(DTMF_INTERCODE, t.intermediateCode ?? 0);
  ic.oninput = () => { t.intermediateCode = parseInt(ic.value, 10) || 0; dtmfDirty = true; };
  const ee = $<HTMLInputElement>('dt-encenable'); ee.checked = !!t.encodingEnable;
  ee.oninput = () => { t.encodingEnable = ee.checked; dtmfDirty = true; };
  const de = $<HTMLInputElement>('dt-decenable'); de.checked = !!t.decodingEnable;
  de.oninput = () => { t.decodingEnable = de.checked; dtmfDirty = true; };
  const fc = t.fastCalls ?? (t.fastCalls = []);
  $('dt-fastcalls').innerHTML = Array.from({ length: 10 }, (_, k) =>
    `<label style="font-size:12px;display:flex;flex-direction:column;gap:3px">Fast call ${k + 1}<input type="text" class="dt-fc" data-k="${k}" maxlength="16" value="${esc(fc[k] ?? '')}"></label>`).join('');
  $('dt-fastcalls').querySelectorAll<HTMLInputElement>('.dt-fc').forEach((inp) => {
    inp.addEventListener('input', () => { const k = parseInt(inp.dataset.k!, 10); while (fc.length <= k) fc.push(''); fc[k] = inp.value; dtmfDirty = true; });
  });
}
$('dt-add').onclick = () => { dtmf.push({ num: dtmf.length + 1, name: 'DTMF ' + (dtmf.length + 1), codeLength: 0, signaling: 0 }); dtmfDirty = true; renderDtmf(); };
$('dt-del').onclick = () => { if (dtSel < 0) return; dtmf.splice(dtSel, 1); dtSel = -1; ($<HTMLButtonElement>('dt-del')).disabled = true; dtmfDirty = true; renderDtmf(); };

// ---- Alarm / Emergency systems ----
let alSel = -1;
function renderAlarms() {
  if (isV3()) { renderV3Alarms(); return; }
  v3Own('view-alarm', 'alV3', false);
  renderAlarmsGeneric();
}
// HD2 V3 "Alarm Settings" = OEM grid (columns in OEM order, Siren greying) with Add ("emgN", max 8) and Operation 🗑.
function renderV3Alarms() {
  const host = document.getElementById('alV3'); if (!host) return; v3Own('view-alarm', 'alV3', true);
  // reuse the row renderer: render into the hidden generic table, then lift its rows into the OEM list frame
  renderAlarmsGeneric();
  const rows = Array.from(document.querySelectorAll<HTMLTableRowElement>('#alRows tr[data-i]')).map((tr) => Array.from(tr.children).slice(1).map((td) => (td as HTMLElement).innerHTML));
  v3ListScreen(host, {
    cols: ['No.', 'AlarmSheetName', 'Alarm Type', 'Alarm Mode', 'Alarm Revert Channel', 'Local Alarm Tone', 'Alarm Cycle', 'Alarm Duration[s]', 'Alarm Interval[s]', 'Alarm MIC Time[s]'], rows,
    onAdd: () => { if (alarms.length >= 8) return; ($('al-add') as HTMLButtonElement).onclick?.call($('al-add') as HTMLButtonElement, new PointerEvent('click')); },
    onDelete: (i) => { alarms.splice(i, 1); alarmsDirty = true; renderAlarms(); }, keepLast: true,
    wire: (tr, i) => {
      const a = alarms[i]; const q = <T extends HTMLElement>(c: string) => tr.querySelector<T>(c);
      q<HTMLInputElement>('.al-name')?.addEventListener('input', (e) => { a.name = (e.target as HTMLInputElement).value; alarmsDirty = true; });
      const num = (c: string, set: (v: number) => void, re = false) => q<HTMLSelectElement>(c)?.addEventListener('change', (e) => { set(parseInt((e.target as HTMLSelectElement).value, 10)); alarmsDirty = true; if (re) renderAlarms(); });
      num('.al-type', (v) => { a.alarmType = v; }, true); num('.al-mode', (v) => { a.alarmMode = v; }); num('.al-revert', (v) => { a.revertCh = v; });
      num('.al-cyc', (v) => { a.cycle = v; }); num('.al-dur', (v) => { a.duration = v; }); num('.al-interval', (v) => { a.alarmInterval = v; }); num('.al-mic', (v) => { a.micTime = v; });
      q<HTMLInputElement>('.al-local')?.addEventListener('change', (e) => { a.localAlarm = (e.target as HTMLInputElement).checked; alarmsDirty = true; });
    },
  });
}
function renderAlarmsGeneric() {
  $('c-alarm')?.remove?.(); // no count badge
  (['al-add', 'al-del'] as const).forEach((id) => ($<HTMLButtonElement>(id)).disabled = id === 'al-del' ? alSel < 0 : false);
  // OEM Alarm Settings column order: No. · AlarmSheetName · Alarm Type · Alarm Mode · Alarm Revert Channel · Local Alarm Tone ·
  // Alarm Cycle · Alarm Duration[s] · Alarm Interval[s] · Alarm MIC Time[s]. Mode/Revert/Local Tone/Cycle are disabled for Siren.
  const revOpts: [number, string][] = [[65535, 'Current Channel'], ...channels.map((c, k): [number, string] => [currentRadioModel() === 'v3' && c.num ? c.num - 1 : k, c.name || String(c.num || k + 1)])];
  const so = (list: [number, string][], v: number) => (list.some(([x]) => x === v) ? list : [...list, [v, String(v)] as [number, string]]).map(([x, l]) => `<option value="${x}"${x === v ? ' selected' : ''}>${esc(l)}</option>`).join('');
  $('alRows').innerHTML = alarms.map((a, i) => { const siren = a.alarmType === 0 ? ' disabled' : ''; return `<tr data-i="${i}"${i === alSel ? ' class="sel"' : ''}>
    <td class="num">${i + 1}</td>
    <td><input type="text" class="al-name" maxlength="12" value="${esc(a.name)}" style="width:130px"></td>
    <td><select class="al-type">${so(ALARM_TYPES, a.alarmType)}</select></td>
    <td><select class="al-mode"${siren}>${so(ALARM_MODES, a.alarmMode)}</select></td>
    <td><select class="al-revert"${siren}>${so(revOpts, a.revertCh)}</select></td>
    <td style="text-align:center"><input type="checkbox" class="al-local"${a.localAlarm ? ' checked' : ''}${siren}></td>
    <td><select class="al-cyc"${siren}>${so(ALARM_CYCLE, a.cycle)}</select></td>
    <td><select class="al-dur">${so(ALARM_DURATION, a.duration)}</select></td>
    <td><select class="al-interval">${so(ALARM_INTERVAL, a.alarmInterval)}</select></td>
    <td><select class="al-mic">${so(ALARM_MIC, a.micTime)}</select></td></tr>`; }).join('') ||
    '<tr><td colspan="12" class="placeholder">No alarm systems.</td></tr>';
  $('alRows').querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) => {
    const a = alarms[parseInt(tr.dataset.i!, 10)];
    tr.addEventListener('click', () => { alSel = parseInt(tr.dataset.i!, 10); $('alRows').querySelectorAll('tr[data-i]').forEach((x) => x.classList.toggle('sel', x === tr)); ($<HTMLButtonElement>('al-del')).disabled = false; });
    tr.querySelector<HTMLInputElement>('.al-name')!.addEventListener('input', (e) => { a.name = (e.target as HTMLInputElement).value; alarmsDirty = true; });
    tr.querySelector<HTMLSelectElement>('.al-type')!.addEventListener('input', (e) => { a.alarmType = parseInt((e.target as HTMLSelectElement).value, 10); alarmsDirty = true; renderAlarms(); });   // re-render for the Siren greying
    tr.querySelector<HTMLSelectElement>('.al-mode')!.addEventListener('input', (e) => { a.alarmMode = parseInt((e.target as HTMLSelectElement).value, 10); alarmsDirty = true; });
    tr.querySelector<HTMLSelectElement>('.al-revert')!.addEventListener('input', (e) => { a.revertCh = parseInt((e.target as HTMLSelectElement).value, 10); alarmsDirty = true; });
    tr.querySelector<HTMLInputElement>('.al-local')!.addEventListener('input', (e) => { a.localAlarm = (e.target as HTMLInputElement).checked; alarmsDirty = true; });
    tr.querySelector<HTMLInputElement>('.al-dur')!.addEventListener('input', (e) => { a.duration = parseInt((e.target as HTMLInputElement).value, 10) || 0; alarmsDirty = true; });
    tr.querySelector<HTMLInputElement>('.al-cyc')!.addEventListener('input', (e) => { a.cycle = parseInt((e.target as HTMLInputElement).value, 10) || 0; alarmsDirty = true; });
    tr.querySelector<HTMLInputElement>('.al-mic')!.addEventListener('input', (e) => { a.micTime = parseInt((e.target as HTMLInputElement).value, 10) || 0; alarmsDirty = true; });
    tr.querySelector<HTMLSelectElement>('.al-interval')!.addEventListener('input', (e) => { a.alarmInterval = parseInt((e.target as HTMLSelectElement).value, 10) || 0; alarmsDirty = true; });
  });
}
$('al-add').onclick = () => { alarms.push({ num: alarms.length + 1, name: 'emg' + (alarms.length + 1), alarmType: 1, alarmMode: 0, revertCh: 65535, toneMode: 0, localAlarm: false, backgroundTx: false, duration: 0, cycle: 0, micTime: 5, alarmInterval: 0 }); alarmsDirty = true; renderAlarms(); };
$('al-del').onclick = () => { if (alSel < 0) return; alarms.splice(alSel, 1); alSel = -1; ($<HTMLButtonElement>('al-del')).disabled = true; alarmsDirty = true; renderAlarms(); };

// ---- scan lists (master list + dual-list of channels, up to 100) ----
const SCAN_MAX_CH = 100;
let scSel = -1;
// ── HD2 V3 OEM list conventions (RetevisCps 1.4.7): buttons Add · Export · Import above a grid whose rows are edited in place,
// with an Operation column (✎ members dialog where the OEM has one, 🗑 delete — the OEM keeps the last row). Shared helper.
function v3ListScreen(host: HTMLElement, o: { above?: string; cols: string[]; rows: string[][]; onAdd?: () => void; onExport?: () => void; onImport?: () => void; onEdit?: (i: number) => void; onDelete?: (i: number) => void; keepLast?: boolean; wire?: (tr: HTMLTableRowElement, i: number) => void }) {
  const n = o.rows.length;
  host.innerHTML = `<div class="v3list"><div class="v3btns">${o.onAdd ? '<button data-v3="add">Add</button>' : ''}${o.onExport ? '<button data-v3="exp">Export</button>' : ''}${o.onImport ? '<button data-v3="imp">Import</button>' : ''}</div>${o.above ?? ''}
    <div class="gridwrap" style="max-height:calc(100vh - 240px)"><table class="grid"><thead><tr>${o.cols.map((c) => `<th>${esc(c)}</th>`).join('')}${o.onEdit || o.onDelete ? '<th>Operation</th>' : ''}</tr></thead>
    <tbody>${o.rows.map((r, i) => `<tr data-i="${i}"><td class="num">${i + 1}</td>${r.map((c) => `<td>${c}</td>`).join('')}${o.onEdit || o.onDelete ? `<td class="op">${o.onEdit ? `<button data-op="edit" title="Edit members">✎</button>` : ''}${o.onDelete ? `<button data-op="del" title="Delete"${o.keepLast && n <= 1 ? ' disabled' : ''}>🗑</button>` : ''}</td>` : ''}</tr>`).join('')}</tbody></table></div></div>`;
  host.querySelector<HTMLButtonElement>('[data-v3="add"]')?.addEventListener('click', () => o.onAdd!());
  host.querySelector<HTMLButtonElement>('[data-v3="exp"]')?.addEventListener('click', () => o.onExport!());
  host.querySelector<HTMLButtonElement>('[data-v3="imp"]')?.addEventListener('click', () => o.onImport!());
  host.querySelectorAll<HTMLTableRowElement>('tbody tr[data-i]').forEach((tr) => {
    const i = parseInt(tr.dataset.i!, 10);
    tr.querySelector<HTMLButtonElement>('[data-op="edit"]')?.addEventListener('click', () => o.onEdit!(i));
    tr.querySelector<HTMLButtonElement>('[data-op="del"]')?.addEventListener('click', () => { if (confirm('Delete this row?')) o.onDelete!(i); });
    o.wire?.(tr, i);
  });
}
// OEM member dialog: one checkbox per item (two columns) + Save, capped at `max` ticked.
function v3PickDialog(title: string, items: [number, string][], selected: number[], max: number, onSave: (sel: number[]) => void) {
  const chosen = new Set(selected);
  $('v3PickTitle').textContent = title;
  $('v3PickBody').innerHTML = `<div class="v3pick">${items.map(([v, l]) => `<label><input type="checkbox" data-v="${v}"${chosen.has(v) ? ' checked' : ''}>${esc(l)}</label>`).join('') || '<span class="muted">No data available</span>'}</div>`;
  const cnt = () => { $('v3PickCount').textContent = `${chosen.size}/${max}`; };
  $('v3PickBody').querySelectorAll<HTMLInputElement>('input[data-v]').forEach((cb) => cb.addEventListener('change', () => {
    const v = parseInt(cb.dataset.v!, 10);
    if (cb.checked) { if (chosen.size >= max) { cb.checked = false; return; } chosen.add(v); } else chosen.delete(v);
    cnt();
  }));
  cnt();
  ($('v3PickSave') as HTMLButtonElement).onclick = () => { onSave(selected.filter((v) => chosen.has(v)).concat(items.map(([v]) => v).filter((v) => chosen.has(v) && !selected.includes(v)))); $('v3PickModal').classList.remove('show'); };
  ($('v3PickClose') as HTMLButtonElement).onclick = () => $('v3PickModal').classList.remove('show');
  $('v3PickModal').classList.add('show');
}
function isV3(): boolean { return currentRadioModel() === 'v3'; }   // hoisted: render fns run during module init (a const arrow here aborted init)
// OEM Export / Import = CSV files. Shared helpers for the V3 list screens.
function v3ExportCsv(file: string, head: string[], rows: Array<Array<string | number>>) {
  const lines = [head.join(',')].concat(rows.map((r) => r.map((c) => csvField(String(c))).join(',')));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })); a.download = file; a.click(); URL.revokeObjectURL(a.href);
}
function v3ImportCsv(onRows: (rows: string[][]) => void) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.csv,text/csv';
  inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return; const rows = parseCsv(await f.text()); onRows(rows.slice(1).filter((r) => r.some((c) => c.trim() !== ''))); };
  inp.click();
}
// Show a section's own V3 container and hide every other direct child of the section (or the reverse).
function v3Own(sectionId: string, ownId: string, on: boolean) {
  const sec = document.getElementById(sectionId); const own = document.getElementById(ownId); if (!sec || !own) return;
  if (on) { sec.querySelectorAll<HTMLElement>(':scope > *').forEach((e) => { if (e !== own && !e.dataset.v3hid) { if (!e.hidden) e.dataset.v3hid = '1'; e.hidden = true; } }); own.hidden = false; }
  else if (!own.hidden) { own.hidden = true; own.innerHTML = ''; sec.querySelectorAll<HTMLElement>(':scope > *[data-v3hid]').forEach((e) => { e.hidden = false; delete e.dataset.v3hid; }); }
}
const v3ShowOwn = (own: string, generic: string[], show: boolean) => { const o = document.getElementById(own); if (o) o.hidden = !show; for (const id of generic) { const e = document.getElementById(id); if (e) e.hidden = show; } };
// HD2 V3 "Scan Channel List" = OEM grid: Enable Scan List (settings byte 93) · No. · Scan Name · Scan Mode · Scan Condition ·
// Scan Tx Mode · Designated Channel (only for Tx Mode = Designated) · Priority Channel1/2 · Scan Hang Time[s] · Scan Channel Count ·
// Operation (✎ "Scan Channel List" dialog, max 100 · 🗑). Name 12 chars, default "Scan-N", max 16 lists.
const V3_SCAN_COND: [number, string][] = [[0, 'Carrier'], [1, 'CTC/CDC']];
const V3_SCAN_TX: [number, string][] = [[0, 'Selected'], [1, 'Last Active Channel'], [2, 'Designated Channel']];
function renderV3Scans() {
  const host = document.getElementById('scV3'); if (!host) return;
  v3ShowOwn('scV3', ['scGenHead', 'scGenBody'], true);
  const chOpts = (v: number, none: boolean) => `${none ? `<option value="0"${v === 0 ? ' selected' : ''}>None</option>` : ''}${channels.map((c) => `<option value="${c.num}"${c.num === v ? ' selected' : ''}>${esc(c.name || String(c.num))}</option>`).join('')}`;
  const so = (list: [number, string][], v: number) => opts(list.some(([x]) => x === v) ? list : [...list, [v, String(v)] as [number, string]], v);
  const en = String((window as any).__v3ScanEn ?? 0);
  v3ListScreen(host, {
    above: `<div class="v3form" style="grid-template-columns:max-content 220px;margin-bottom:8px"><label>Enable Scan List</label><select id="scanListEnable">${scans.length ? scans.map((s, i) => `<option value="${i}"${String(i) === en ? ' selected' : ''}>${esc(s.name)}</option>`).join('') : '<option value="0">No data available</option>'}</select></div>`,
    cols: ['No.', 'Scan Name', 'Scan Mode', 'Scan Condition', 'Scan Tx Mode', 'Designated Channel', 'Priority Channel1', 'Priority Channel2', 'Scan Hang Time[s]', 'Scan Channel Count'],
    rows: scans.map((s) => [
      `<input class="sv-name" maxlength="12" value="${esc(s.name)}" style="width:110px">`,
      `<select class="sv-mode">${so(VFO_SCANMODE, s.scanMode)}</select>`, `<select class="sv-cond">${so(V3_SCAN_COND, s.scanCond)}</select>`,
      `<select class="sv-tx">${so(V3_SCAN_TX, s.txMode)}</select>`, `<select class="sv-txch"${s.txMode === 2 ? '' : ' disabled'}>${chOpts(s.txChannel, false)}</select>`,
      `<select class="sv-p1">${chOpts(s.priCh1, true)}</select>`, `<select class="sv-p2">${chOpts(s.priCh2, true)}</select>`,
      `<select class="sv-hang">${so(SCAN_HANG, s.hangTime)}</select>`, String(s.channels.length)]),
    onAdd: () => { if (scans.length >= 16) return; scans.push({ num: scans.length + 1, name: `Scan-${scans.length + 1}`, channels: [], txMode: 0, scanCond: 0, hangTime: 0, talkback: false, txChannel: 1, priCh1: 0, priCh2: 0, scanMode: 0 } as ScanList); scansDirty = true; renderV3Scans(); },
    onExport: () => ($('sc-export') as HTMLButtonElement).click(), onImport: () => ($('sc-import') as HTMLButtonElement).click(),
    onEdit: (i) => v3PickDialog('Scan Channel List', channels.map((c): [number, string] => [c.num, c.name || String(c.num)]), scans[i].channels, SCAN_MAX_CH, (sel) => { scans[i].channels = sel; scansDirty = true; renderV3Scans(); }),
    onDelete: (i) => { scans.splice(i, 1); scansDirty = true; renderV3Scans(); }, keepLast: true,
    wire: (tr, i) => {
      const s = scans[i]; const q = <T extends HTMLElement>(c: string) => tr.querySelector<T>(c)!;
      q<HTMLInputElement>('.sv-name').addEventListener('input', (e) => { s.name = (e.target as HTMLInputElement).value; scansDirty = true; });
      const num = (c: string, set: (v: number) => void, re = false) => q<HTMLSelectElement>(c).addEventListener('change', (e) => { set(parseInt((e.target as HTMLSelectElement).value, 10)); scansDirty = true; if (re) renderV3Scans(); });
      num('.sv-mode', (v) => { s.scanMode = v; }); num('.sv-cond', (v) => { s.scanCond = v; }); num('.sv-tx', (v) => { s.txMode = v; }, true);
      num('.sv-txch', (v) => { s.txChannel = v; }); num('.sv-p1', (v) => { s.priCh1 = v; }); num('.sv-p2', (v) => { s.priCh2 = v; }); num('.sv-hang', (v) => { s.hangTime = v; });
    },
  });
  document.getElementById('scanListEnable')?.addEventListener('change', (e) => { (window as any).__v3ScanEn = (e.target as HTMLSelectElement).value; settingsDirty = true; });
}
function renderScans() {
  if (dm32Mode) { renderDM32Scans(); return; } dmOwnOff('view-scans');
  if (isV3()) { renderV3Scans(); return; }
  v3ShowOwn('scV3', ['scGenHead', 'scGenBody'], false);
  setCount('c-sc', scans.length ? String(scans.length) : '');
  $('sclist').innerHTML = scans.map((s, i) => `<div class="row${i === scSel ? ' sel' : ''}" data-i="${i}">
    <span>${esc(s.name) || '—'}</span><span class="c">${s.channels.length}</span></div>`).join('') ||
    '<div class="placeholder">No scan lists.</div>';
  $('sclist').querySelectorAll<HTMLElement>('.row').forEach((row) =>
    row.addEventListener('click', () => { scSel = parseInt(row.dataset.i!, 10); renderScans(); }));
  ($<HTMLButtonElement>('sc-add')).disabled = false;
  ($<HTMLButtonElement>('sc-del')).disabled = scSel < 0;
  renderScanDetail();
}
function renderScanDetail() {
  const d = $('scdetail');
  if (scSel < 0 || !scans[scSel]) { d.className = 'detail empty'; d.textContent = 'Select a scan list to add channels.'; return; }
  const s = scans[scSel]; d.className = 'detail';
  const inSet = new Set(s.channels);
  const avail = channels.map((_, i) => i + 1).filter((n) => !inSet.has(n));
  const chRefOpts = (sel: number) => `<option value="0"${sel === 0 ? ' selected' : ''}>None</option>` + channels.map((c) => `<option value="${c.num}"${c.num === sel ? ' selected' : ''}>${c.num} — ${esc(c.name)}</option>`).join('');
  // Anytone priority-channel reference: record value 0xFFFF=Off, 0=Current Channel, else 1-based channel number.
  const anyPriOpts = (sel: number) => `<option value="65535"${(sel === 65535 || sel == null) ? ' selected' : ''}>Off</option><option value="0"${sel === 0 ? ' selected' : ''}>Current Channel</option>` + channels.map((c) => `<option value="${c.num}"${c.num === sel ? ' selected' : ''}>${c.num} — ${esc(c.name)}</option>`).join('');
  const priOpts = anytoneMode ? anyPriOpts : chRefOpts;
  d.innerHTML = `
    <div class="frow"><label class="name">Scan list name</label>
      <input id="sc-name-input" type="text" maxlength="14" value="${esc(s.name)}" style="width:220px"></div>
    <div class="form4" style="margin:4px 0 10px">
      ${anytoneMode ? `
      <label>Priority Select</label><select id="sc-prisel">${opts(ANY_SCAN_PRISEL, s.priSelect ?? 0)}</select>
      <label>Revert Channel</label><select id="sc-revert">${opts(ANY_SCAN_REVERT, s.revert ?? 0)}</select>
      <label>Look Back Time A</label><input id="sc-lba" type="number" min="0" max="65535" value="${s.lookBackA ?? 0}">
      <label>Look Back Time B</label><input id="sc-lbb" type="number" min="0" max="65535" value="${s.lookBackB ?? 0}">
      <label>Dropout Delay</label><input id="sc-drop" type="number" min="0" max="65535" value="${s.dropout ?? 0}">
      <label>Dwell Time</label><input id="sc-dwell" type="number" min="0" max="65535" value="${s.dwell ?? 0}">` : dm32Mode ? `
      <label>CTC Scan Mode</label><select id="sc-mode">${opts(DM_CTCMODE, s.scanMode)}</select>
      <label>TX Mode</label><select id="sc-txmode">${opts(DM_SCANTXMODE, s.txMode)}</select>
      <label>Designated TX ch</label><select id="sc-txch">${chRefOpts(s.txChannel)}</select>
      <label>Priority CH 1 Type</label><select id="sc-prit1">${opts(DM_SCANPRITYPE, s.priType1 ?? 0)}</select>
      <label>Priority CH 2 Type</label><select id="sc-prit2">${opts(DM_SCANPRITYPE, s.priType2 ?? 0)}</select>` : `
      <label>Scan mode</label><select id="sc-mode">${opts(VFO_SCANMODE, s.scanMode)}</select>
      <label>Scan condition</label><select id="sc-cond">${opts(VFO_SCANCOND, s.scanCond)}</select>
      <label>TX mode</label><select id="sc-txmode">${opts(VFO_SPECIFYTX, s.txMode)}</select>
      <label>Hang time</label><select id="sc-hang">${opts(SCAN_HANG, s.hangTime)}</select>
      <label>Designated TX ch</label><select id="sc-txch">${chRefOpts(s.txChannel)}</select>`}
      <label>Priority ch 1</label><select id="sc-pri1">${priOpts(s.priCh1)}</select>
      <label>Priority ch 2</label><select id="sc-pri2">${priOpts(s.priCh2)}</select>
    </div>
    <div class="dual">
      <div class="dualcol"><div class="dualhdr">Available channels (${avail.length})</div>
        <select id="sc-avail" multiple>${avail.map((n) => `<option value="${n}">${esc(chName(n))}</option>`).join('')}</select></div>
      <div class="dualbtns"><button id="sc-mv-add">Add →</button><button id="sc-mv-rem">← Remove</button></div>
      <div class="dualcol"><div class="dualhdr">In this scan list (${s.channels.length}/${SCAN_MAX_CH})</div>
        <select id="sc-inzone" multiple>${s.channels.map((n) => `<option value="${n}">${esc(chName(n))}</option>`).join('')}</select></div>
    </div>`;
  $('sc-name-input').addEventListener('input', (e) => {
    s.name = (e.target as HTMLInputElement).value; scansDirty = true;
    const lab = $('sclist').querySelector<HTMLElement>(`.row[data-i="${scSel}"] span`); if (lab) lab.textContent = s.name || '—';
  });
  const sh = (id: string, set: (v: string) => void) => { const el = document.getElementById(id); if (el) el.addEventListener('input', (e) => { set((e.target as HTMLInputElement).value); scansDirty = true; }); };  // some fields hidden for Anytone
  sh('sc-mode', (v) => s.scanMode = parseInt(v, 10) || 0);
  sh('sc-cond', (v) => s.scanCond = parseInt(v, 10) || 0);
  sh('sc-txmode', (v) => s.txMode = parseInt(v, 10) || 0);
  sh('sc-hang', (v) => s.hangTime = parseInt(v, 10) || 0);
  sh('sc-txch', (v) => s.txChannel = parseInt(v, 10) || 0);
  sh('sc-pri1', (v) => s.priCh1 = parseInt(v, 10) || 0);
  sh('sc-pri2', (v) => s.priCh2 = parseInt(v, 10) || 0);
  sh('sc-prit1', (v) => s.priType1 = parseInt(v, 10) || 0);  // DM-32 Priority CH 1/2 Type (OEM [ScanPriorityType])
  sh('sc-prit2', (v) => s.priType2 = parseInt(v, 10) || 0);
  sh('sc-prisel', (v) => s.priSelect = parseInt(v, 10) || 0);  // Anytone scan-list record fields
  sh('sc-revert', (v) => s.revert = parseInt(v, 10) || 0);
  sh('sc-lba', (v) => s.lookBackA = parseInt(v, 10) || 0);
  sh('sc-lbb', (v) => s.lookBackB = parseInt(v, 10) || 0);
  sh('sc-drop', (v) => s.dropout = parseInt(v, 10) || 0);
  sh('sc-dwell', (v) => s.dwell = parseInt(v, 10) || 0);
  $('sc-mv-add').onclick = () => { for (const n of selectedVals('sc-avail')) { if (s.channels.length >= SCAN_MAX_CH) break; if (!s.channels.includes(n)) s.channels.push(n); } scansDirty = true; renderScanDetail(); };
  $('sc-mv-rem').onclick = () => { const rem = new Set(selectedVals('sc-inzone')); s.channels = s.channels.filter((n) => !rem.has(n)); scansDirty = true; renderScanDetail(); };
  $('sc-avail').addEventListener('dblclick', () => { if (s.channels.length >= SCAN_MAX_CH) return; const n = selectedVals('sc-avail')[0]; if (n && !s.channels.includes(n)) { s.channels.push(n); scansDirty = true; renderScanDetail(); } });
  $('sc-inzone').addEventListener('dblclick', () => { const n = selectedVals('sc-inzone')[0]; if (n) { s.channels = s.channels.filter((x) => x !== n); scansDirty = true; renderScanDetail(); } });
}
$('sc-add').onclick = () => {
  if (trboIsMode()) {
    const s = { itemId: trboNewScSeq--, name: 'Scan ' + (trboScanLists.length + 1), memberCount: 0, priority1: 0, priority2: 0, designatedTx: 0, memberRefs: [] as number[] };
    trboScanLists.push(s); trboScMembers[s.itemId] = []; trboScPri[s.itemId] = { p1: -1, p2: -1, dtx: -1 }; trboScSel = trboScanLists.length - 1;
    trboDirtyLists(); renderTrboScans(trboScanLists); setCount('c-scans', String(trboScanLists.length)); return;
  }
  scans.push({ num: scans.length + 1, name: 'Scan ' + (scans.length + 1), channels: [], txMode: 0, scanCond: 0, hangTime: 0, talkback: false, txChannel: 0, priCh1: 0, priCh2: 0, scanMode: 0 }); scSel = scans.length - 1; scansDirty = true; renderScans();
};
$('sc-del').onclick = () => {
  if (trboIsMode()) {
    const i = trboScSel; const s = trboScanLists[i]; if (!s) return;
    if (!confirm(`Delete scan list "${s.name || '(unnamed)'}"?`)) return;
    trboScanLists.splice(i, 1); delete trboScMembers[s.itemId]; delete trboScPri[s.itemId]; trboScSel = -1;
    ($<HTMLButtonElement>('sc-del')).disabled = true; trboDirtyLists(); renderTrboScans(trboScanLists); setCount('c-scans', String(trboScanLists.length)); return;
  }
  if (scSel < 0) return; scans.splice(scSel, 1); scSel = Math.min(scSel, scans.length - 1); scansDirty = true; renderScans();
};

// ---- FM presets ----
let fmSel = -1;
function renderFm() {
  // 1:1 the OEM HD2 FM List: rows VFO + 1..32 are the FM list slots 0..32 (slot-addressed; num = row). The OEM page has no
  // VFO-frequency field — the "VFO" row IS list slot 0 (the FM-setting VFOFreq is never shown or edited by the OEM).
  setCount('c-fm', fm.length ? String(fm.length) : '');
  const at = (r: number) => fm.find((p) => p.num === r);
  const row = (r: number) => `<tr data-k="${r}"><td class="num">${r === 0 ? 'VFO' : r}</td><td><input type="text" class="fm-freq" value="${at(r)?.freqMHz ? at(r)!.freqMHz.toFixed(1) : ''}" style="width:120px"></td></tr>`;
  $('fmRows').innerHTML = Array.from({ length: 33 }, (_, r) => row(r)).join('');
  $('fmRows').querySelectorAll<HTMLTableRowElement>('tr[data-k]').forEach((tr) => {
    const inp = tr.querySelector<HTMLInputElement>('.fm-freq')!;
    inp.addEventListener('change', () => {
      const r = parseInt(tr.dataset.k!, 10);
      const f = parseFloat(inp.value); const ok = Number.isFinite(f) && f >= 76 && f <= 108;
      const cur = at(r);
      if (!ok) { inp.value = ''; if (cur) fm.splice(fm.indexOf(cur), 1); }
      else { inp.value = f.toFixed(1); if (cur) cur.freqMHz = f; else fm.push({ num: r, name: '', freqMHz: f }); }
      fm.sort((a, b) => a.num - b.num);
      fmDirty = true; renderFm(); renderFmSetting();
    });
  });
}
$('fm-add').onclick = () => { const r = Array.from({ length: 32 }, (_, k) => k + 1).find((k) => !fm.some((p) => p.num === k)); if (r === undefined) return; fm.push({ num: r, name: '', freqMHz: 100.0 }); fm.sort((a, b) => a.num - b.num); fmDirty = true; renderFm(); };
$('fm-del').onclick = () => { if (fmSel < 0) return; fm.splice(fmSel, 1); fmSel = -1; ($<HTMLButtonElement>('fm-del')).disabled = true; fmDirty = true; renderFm(); };

// ---- one touch calls (6 fixed slots) ----
function renderOneTouch() {
  setCount('c-ot', oneTouch.length ? String(oneTouch.filter((o) => o.enabled).length) : '');
  // 1:1 the RetevisCps OneTouchCall page: NO. | Call Mode | Call List Type | Call List | Call Type | Quick Text, with the OEM's
  // per-cell option gating (Mode None → only None downstream; List Type None → Call Type/Quick Text None; Call Type ≠ Quick
  // Text → Quick Text None) and the OEM OnChange cascades. Call List = Priority-contact dropdown (value = contact number) for
  // Priority, or a 1-based address-book index box (1..500000, 6 digits) for Local — same as the OEM.
  const NONE = 255, NOCONTACT = 0xffffff, ABOOK_MAX = 500000;
  // OEM OnInitializedAsync runs CallListTypeOnChange(item, flag:true) + CallTypeOnChange(item) on every row: normalise the
  // same way (idempotent, so safe on every render).
  for (const o of oneTouch) {
    if (o.contactType === NONE) { o.callType = NONE; o.quickText = NONE; o.contact = NOCONTACT; }
    else if (o.contactType === 1) o.contact = o.contact === NOCONTACT || o.contact < 0 ? 0 : Math.min(o.contact, ABOOK_MAX);
    if (o.callType === NONE || o.callType === 0) o.quickText = NONE;
  }
  const sel = (opts: [number, string][], v: number) => opts.map(([val, l]) => `<option value="${val}"${val === v ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const qtAll: [number, string][] = [[NONE, 'None'], ...quickText.map((_q, i): [number, string] => [i, `Quick Text${i + 1}`])];
  const prio: [number, string][] = contacts.map((c): [number, string] => [c.num, c.alias]);
  const only = (opts: [number, string][], keep: boolean) => keep ? opts : opts.filter(([v]) => v === NONE);
  const rowHtml = (o: OneTouch, i: number) => {
    const mode = o.enabled ? 0 : NONE;
    let listCell: string;
    if (o.contactType === 1) listCell = `<input class="ot-contact" inputmode="numeric" maxlength="6" value="${o.contact === NOCONTACT ? 1 : o.contact + 1}" style="width:110px">`;
    else if (o.contactType === NONE) listCell = `<select class="ot-contact" disabled><option value="${NOCONTACT}">None</option></select>`;
    else listCell = `<select class="ot-contact">${o.contact === NOCONTACT || !prio.some(([v]) => v === o.contact) ? `<option value="${NOCONTACT}" selected></option>` : ''}${sel(prio, o.contact)}</select>`;
    return `<tr data-i="${i}"><td class="num">${i + 1}</td>
    <td><select class="ot-mode">${sel(OT_CALLMODE, mode)}</select></td>
    <td><select class="ot-ltype">${sel(only(OT_CALLLISTTYPE, mode !== NONE), o.contactType)}</select></td>
    <td>${listCell}</td>
    <td><select class="ot-ctype">${sel(only(OT_CALLTYPE, mode !== NONE && o.contactType !== NONE), o.callType)}</select></td>
    <td><select class="ot-qt">${sel(only(qtAll, mode !== NONE && o.contactType !== NONE && o.callType === 1), o.quickText)}</select></td></tr>`;
  };
  $('otRows').innerHTML = oneTouch.slice(0, 6).map(rowHtml).join('') || '<tr><td colspan="6" class="placeholder">No one-touch slots.</td></tr>';
  const dirty = () => { oneTouchDirty = true; renderOneTouch(); };
  $('otRows').querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) => {
    const o = oneTouch[parseInt(tr.dataset.i!, 10)];
    const val = (c: string) => parseInt(tr.querySelector<HTMLSelectElement | HTMLInputElement>(c)!.value, 10);
    tr.querySelector<HTMLSelectElement>('.ot-mode')!.addEventListener('change', () => {
      o.enabled = val('.ot-mode') === 0;
      if (!o.enabled) { o.contactType = NONE; o.callType = NONE; o.quickText = NONE; o.contact = NOCONTACT; } // CallModeOnChange
      dirty();
    });
    tr.querySelector<HTMLSelectElement>('.ot-ltype')!.addEventListener('change', () => {
      o.contactType = val('.ot-ltype');                                               // CallListTypeOnChange
      if (o.contactType === NONE) { o.callType = NONE; o.quickText = NONE; o.contact = NOCONTACT; }
      else if (o.contactType === 1) o.contact = o.contact === NOCONTACT || o.contact < 0 ? 0 : Math.min(o.contact, ABOOK_MAX);
      else o.contact = NOCONTACT;
      dirty();
    });
    const ct = tr.querySelector<HTMLSelectElement | HTMLInputElement>('.ot-contact')!;
    if (ct instanceof HTMLInputElement) {
      ct.addEventListener('input', () => { ct.value = ct.value.replace(/\D/g, '').slice(0, 6); });   // CallContactNameOnInput
      ct.addEventListener('blur', () => {                                                            // CallContactNameOnBlur
        const n = parseInt(ct.value, 10);
        o.contact = !Number.isFinite(n) || n < 1 ? 0 : n > ABOOK_MAX ? ABOOK_MAX - 1 : n - 1;
        oneTouchDirty = true; ct.value = String(o.contact + 1);
      });
    } else ct.addEventListener('change', () => { o.contact = val('.ot-contact'); oneTouchDirty = true; });
    tr.querySelector<HTMLSelectElement>('.ot-ctype')!.addEventListener('change', () => {
      o.callType = val('.ot-ctype');
      if (o.callType !== 1) o.quickText = NONE;                                       // CallTypeOnChange
      dirty();
    });
    tr.querySelector<HTMLSelectElement>('.ot-qt')!.addEventListener('change', () => { o.quickText = val('.ot-qt'); oneTouchDirty = true; });
  });
}

// HD2 V3: render every settings screen's controls up front (repo rule) — before a Read the dropdowns carry the OEM option
// lists (first option selected) instead of being empty; a Read/Open then fills the real values.
// HD2 V3 "Model Information" = 1:1 the OEM page: four disabled boxes Model · Serial Number · Hardware Version · Firmware
// Version, shown up front and filled by a Read.
function renderV3Info(v?: { model?: string; serial?: string; hardware?: string; firmware?: string }) {
  const box = document.getElementById('infoBox'); if (!box) return;
  const t = document.getElementById('infoTitle'); if (t) { t.textContent = 'Model Information'; t.className = ''; }
  box.className = '';
  const row = (lab: string, val?: string) => `<label>${esc(lab)}</label><input type="text" disabled value="${esc(val ?? '')}">`;
  box.innerHTML = `<div class="v1-oem-info">${row('Model', v?.model)}${row('Serial Number', v?.serial)}${row('Hardware Version', v?.hardware)}${row('Firmware Version', v?.firmware)}</div>`;
}
function renderV3UpFront() {
  renderV3Info();
  for (const k of SETTING_NUMS) {
    const el = document.getElementById(k) as HTMLSelectElement | null;
    if (el && el.tagName === 'SELECT' && el.options.length === 0) fillSelect(k, (SETTING_OPTIONS[k] ?? numRange(0, 15))[0]?.[0] ?? 0, SETTING_OPTIONS[k] ?? numRange(0, 15));
  }
  for (const k of ['aZone', 'bZone']) fillSelect(k, 4095, [[4095, 'All Channel']]);   // OEM default before a Read
  for (const k of ['aCh', 'bCh']) { const el = document.getElementById(k) as HTMLSelectElement | null; if (el) el.innerHTML = ''; }
  renderDtmfSetting(); renderVfoScan(); renderFmSetting();
}
document.querySelectorAll<HTMLButtonElement>('.pwdeye').forEach((b) => b.addEventListener('click', () => { const t = document.getElementById(b.dataset.eye!) as HTMLInputElement | null; if (t) t.type = t.type === 'password' ? 'text' : 'password'; }));
document.querySelectorAll<HTMLInputElement>('#pwdRead, #pwdWrite, #pwdPowerOn, #machineId').forEach((el) => el.addEventListener('input', () => { el.value = el.value.replace(/\D/g, ''); }));   // OEM: digits only
document.querySelectorAll<HTMLInputElement>('input.dtmfdig').forEach((el) => el.addEventListener('input', () => { el.value = el.value.toUpperCase().replace(/[^0-9A-D*#]/g, ''); }));   // OEM DTMF code filter
// ---- settings ----
function populateSettings(s: Settings) {
  g('txVhfLo').value = String(s.txRange.vhf[0]); g('txVhfHi').value = String(s.txRange.vhf[1]);
  g('txUhfLo').value = String(s.txRange.uhf[0]); g('txUhfHi').value = String(s.txRange.uhf[1]);
  if (s.rxRange) { g('rxVhfLo').value = String(s.rxRange.vhf[0]); g('rxVhfHi').value = String(s.rxRange.vhf[1]); g('rxUhfLo').value = String(s.rxRange.uhf[0]); g('rxUhfHi').value = String(s.rxRange.uhf[1]); }
  (window as any).__v3ScanEn = Number((s as any).scanListEnable ?? 0); if (isV3()) renderV3Scans();   // Enable Scan List lists scan NAMES
  for (const k of SETTING_NUMS) {
    if (k === 'scanListEnable') continue;
    const el = document.getElementById(k) as HTMLElement | null; if (!el) continue;
    if (el.tagName === 'SELECT') fillSelect(k, Number(s[k] ?? 0), SETTING_OPTIONS[k] ?? numRange(0, 15));
    else (el as HTMLInputElement).value = String(s[k] ?? 0);
  }
  syncV3Iaru();
  for (const k of SETTING_BOOLS) { const el = document.getElementById(k) as HTMLInputElement | null; if (!el) continue; if (el.tagName === 'SELECT') el.value = s[k] ? '1' : '0'; else el.checked = !!s[k]; }   // a bit shown as an OEM 2-item dropdown (e.g. Time Format 12H/24H)
  for (const k of SETTING_STRS) { const el = document.getElementById(k) as HTMLInputElement | null; if (el) el.value = String(s[k] ?? ''); }
  // Dual-band zone/channel = NAME dropdowns (value is the stored index), not raw numbers
  // OEM: Specify Zone = "All Channel" (4095) + zone names; Specify Channel = the channel names (of the zone, or all).
  const zoneOpts: [number, string][] = [[4095, 'All Channel'], ...zones.map((z, i): [number, string] => [i, z.name])];
  const chOpts = channels.map((c): [number, string] => [c.num - 1, c.name || String(c.num)]);
  fillSelect('aZone', Number(s.aZone ?? 0), zoneOpts); fillSelect('bZone', Number(s.bZone ?? 0), zoneOpts);
  fillSelect('aCh', Number(s.aCh ?? 0), chOpts); fillSelect('bCh', Number(s.bCh ?? 0), chOpts);
}
function buildSettingsEdit(): SettingsEdit {
  const e: SettingsEdit = {
    txVhf: [parseFloat(g('txVhfLo').value), parseFloat(g('txVhfHi').value)],
    txUhf: [parseFloat(g('txUhfLo').value), parseFloat(g('txUhfHi').value)],
    rxVhf: [parseFloat(g('rxVhfLo').value), parseFloat(g('rxVhfHi').value)],
    rxUhf: [parseFloat(g('rxUhfLo').value), parseFloat(g('rxUhfHi').value)],
  };
  for (const k of SETTING_NUMS) { const el = document.getElementById(k) as HTMLInputElement | null; if (el) e[k] = parseInt(el.value, 10) || 0; }
  for (const k of SETTING_BOOLS) { const el = document.getElementById(k) as HTMLInputElement | null; if (el) e[k] = el.tagName === 'SELECT' ? el.value === '1' : el.checked; }
  for (const k of SETTING_STRS) { const el = document.getElementById(k) as HTMLInputElement | null; if (el) e[k] = el.value; }
  return e;
}
// V3 FreqSet IARU checkboxes (OEM FreqSet.cs Region_nOnChange + HD2_Para EU/US/China tables).
const V3_IARU: Record<number, { rxA: [number, number]; txA: [number, number]; rxB: [number, number]; txB: [number, number] }> = {
  2: { rxA: [136, 225], txA: [144, 146], rxB: [400, 520], txB: [430, 440] },   // Region 1 (EU)
  1: { rxA: [136, 225], txA: [144, 148], rxB: [400, 520], txB: [420, 450] },   // Region 2 (US; the OEM's extra 222-225 TX row has no Massi field)
  0: { rxA: [136, 225], txA: [144, 148], rxB: [400, 520], txB: [430, 440] },   // Region 3
};
function syncV3Iaru() {
  const r = parseInt((document.getElementById('region') as HTMLInputElement | null)?.value ?? '', 10);
  document.querySelectorAll<HTMLInputElement>('[data-v3iaru]').forEach((cb) => { cb.checked = parseInt(cb.dataset.v3iaru!, 10) === r; });
  // OEM FreqSet: with Region 2 ticked, the US table's hidden 222-225 TX band is noted beside the TX(A-Freq) row.
  const n = document.getElementById('fs222'); if (n) n.hidden = r !== 1;
}
document.querySelectorAll<HTMLInputElement>('[data-v3iaru]').forEach((cb) => cb.addEventListener('change', () => {
  const reg = document.getElementById('region') as HTMLInputElement;
  if (!cb.checked) { reg.value = '255'; settingsDirty = true; syncV3Iaru(); return; }   // OEM: no region ticked → 255
  const k = parseInt(cb.dataset.v3iaru!, 10); reg.value = String(k);
  const t = V3_IARU[k];
  g('rxVhfLo').value = String(t.rxA[0]); g('rxVhfHi').value = String(t.rxA[1]); g('txVhfLo').value = String(t.txA[0]); g('txVhfHi').value = String(t.txA[1]);
  g('rxUhfLo').value = String(t.rxB[0]); g('rxUhfHi').value = String(t.rxB[1]); g('txUhfLo').value = String(t.txB[0]); g('txUhfHi').value = String(t.txB[1]);
  settingsDirty = true; syncV3Iaru();
}));
const PRESETS: Record<string, { vhf: [number, number]; uhf: [number, number] }> = {
  iaru1: { vhf: [144, 146], uhf: [430, 440] }, iaru2: { vhf: [144, 148], uhf: [420, 450] },
  iaru3: { vhf: [144, 148], uhf: [430, 440] }, full: { vhf: [136, 174], uhf: [400, 520] },
};
document.querySelectorAll<HTMLElement>('[data-p]').forEach((btn) => btn.addEventListener('click', () => {
  const p = PRESETS[btn.dataset.p!]; if (!p) return;
  g('txVhfLo').value = String(p.vhf[0]); g('txVhfHi').value = String(p.vhf[1]);
  g('txUhfLo').value = String(p.uhf[0]); g('txUhfHi').value = String(p.uhf[1]);
  // RX range tracks TX for the preset (Full Range unlocks both bands end to end).
  g('rxVhfLo').value = String(p.vhf[0]); g('rxVhfHi').value = String(p.vhf[1]);
  g('rxUhfLo').value = String(p.uhf[0]); g('rxUhfHi').value = String(p.uhf[1]);
  settingsDirty = true;
}));
// any settings input flags the settings block dirty
$('view-settings').addEventListener('input', () => { settingsDirty = true; });

$('open').onclick = async () => {
  setStatus('idle', 'opening…');
  // V1 radio selected → open the older .tw codeplug (read-only decode, no write-back yet).
  if (currentRadioModel() === 'v1') {
    const r = await window.radio.openV1();
    if (!r.ok) { setStatus(r.error === 'canceled' ? 'idle' : 'bad', r.error === 'canceled' ? 'ready' : 'open failed: ' + (r.error ?? '')); return; }
    if ((r as any).fullImage) {   // OEM .tw decoded as a whole codeplug → every screen, like a Read
      applyV1Payload(r, false); v1TwImage = true;
      selectView('channels');
      setStatus('ok', `Opened ${String((r as any).path ?? '').split('/').pop()} — ${r.channelCount} channels. Edit, then Save.`);
      ($('save') as HTMLButtonElement).disabled = false;
      ($('write') as HTMLButtonElement).disabled = false;   // Write sends the whole opened codeplug to the radio
      return;
    }
    v1TwImage = false;
    channels = (r.channels ?? []) as Channel[];
    selIdx = channels.length ? 0 : -1;
    channelsDirty = false;
    v1Mode = true; v1FromRadio = false;
    renderGrid();
    setCount('c-channels', String(channels.length));
    selectView('channels');
    const approxN = (r.channels ?? []).filter((c: any) => c.approx).length;
    setStatus('ok', `Opened .tw — ${r.channelCount} channels. Edit name/RX/TX, then Save.${approxN ? ` (${approxN} approximate)` : ''}`);
    ($('save') as HTMLButtonElement).disabled = false;  // Save writes a .tw
    return;
  }
  // Anytone / GD-AT10G selected → open an OEM .rdt file (not an HD2 .bin/.json).
  if (ANYTONE_MODELS.has(currentRadioModel())) { await openAnytoneFile(); return; }
  // DM-32 selected → its own .data opener.
  if (currentRadioModel() === 'dm32') { await openDM32File(); return; }
  // MOTOTRBO selected → open an OEM .ctb codeplug file (read-only import).
  if (currentRadioModel() === 'mototrbo') { await openMototrboFile(); return; }
  v1Mode = false;
  const r = await window.radio.open();
  if (!r.ok) { setStatus(r.error === 'canceled' ? 'idle' : 'bad', r.error === 'canceled' ? 'ready' : 'open failed: ' + (r.error ?? '')); return; }
  // Zone layout (stock 48-byte vs MassiOS 80-byte) is auto-detected by the backend and surfaced in populate() — no toggle.
  setStatus('ok', 'loaded file — click Write to flash it to the radio'); populate(r); ($('save') as HTMLButtonElement).disabled = false;
  codeplugLoaded = true;
  // Opened codeplugs are a full replacement: mark every section pending so one Write flashes the whole thing.
  markAllDirty();
};
$('save').onclick = async () => {
  if (v1Mode && (v1TwImage || v1FromRadio)) { await saveV1Image(!v1TwImage); if (!v1TwImage && v1FromRadio) { /* the saved file is now the open document */ } return; }
  if (v1Mode) {
    const edits = channels.map((c) => ({ name: c.name, rxMHz: c.rxMHz, txMHz: c.txMHz }));
    const r = await window.radio.saveV1(edits);
    if (r.ok) {
      const warn = r.skipped && r.skipped.length ? ` — ${r.skipped.length} freq edit(s) need a different length, not saved: ${r.skipped.slice(0, 4).join(', ')}` : '';
      $('progress').textContent = `saved ✓ ${r.path?.split('/').pop() ?? '.tw'}${warn}`;
    } else { $('progress').textContent = r.error === 'canceled' ? '' : 'save failed: ' + (r.error ?? ''); }
    return;
  }
  const r = await window.radio.save(); $('progress').textContent = r.ok ? 'saved ✓ (.json + .bin)' : (r.error === 'canceled' ? '' : 'save failed');
};

// ---- firmware: boot image + power-on tone ----
let fwBaseLoaded = false;
let fwImageRgb565: string | null = null; // base64 of 40960-byte RGB565, or null = keep stock logo
const fwCanvas = () => $<HTMLCanvasElement>('fw-canvas');
function fwUpdateButtons() {
  ($<HTMLButtonElement>('fw-save')).disabled = !fwBaseLoaded;
}
$('fw-base').onclick = async () => {
  const r = await window.radio.fwPickBase();
  if (!r.ok) { if (r.error !== 'canceled') $('fw-baseName').textContent = 'error: ' + (r.error ?? ''); return; }
  fwBaseLoaded = true;
  $('fw-baseName').textContent = `${r.name} ✓`;
  (r.powerOnTone ? $<HTMLInputElement>('fw-tone-on') : $<HTMLInputElement>('fw-tone-off')).checked = true;
  fwUpdateButtons();
};
// draw a File/Blob image fitted (cover) into the 160×128 canvas
function drawImageToCanvas(src: string) {
  const img = new Image();
  img.onload = () => {
    const c = fwCanvas(), ctx = c.getContext('2d')!;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 160, 128);
    const scale = Math.max(160 / img.width, 128 / img.height);
    const w = img.width * scale, h = img.height * scale;
    ctx.drawImage(img, (160 - w) / 2, (128 - h) / 2, w, h);
    fwImageRgb565 = canvasToRgb565Base64(c);
    ($<HTMLButtonElement>('fw-img-clear')).disabled = false;
  };
  img.src = src;
}
function canvasToRgb565Base64(c: HTMLCanvasElement): string {
  const d = c.getContext('2d')!.getImageData(0, 0, 160, 128).data;
  const out = new Uint8Array(160 * 128 * 2);
  let j = 0;
  for (let i = 0; i < d.length; i += 4) {
    const v = ((d[i] & 0xf8) << 8) | ((d[i + 1] & 0xfc) << 3) | (d[i + 2] >> 3);
    out[j++] = v & 0xff; out[j++] = (v >> 8) & 0xff; // little-endian RGB565
  }
  let s = ''; for (let i = 0; i < out.length; i++) s += String.fromCharCode(out[i]);
  return btoa(s);
}
$('fw-img').onclick = () => {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = () => {
    const f = inp.files?.[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => drawImageToCanvas(rd.result as string);
    rd.readAsDataURL(f);
  };
  inp.click();
};
$('fw-img-clear').onclick = () => {
  fwImageRgb565 = null;
  const c = fwCanvas(), ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 160, 128);
  ctx.fillStyle = '#555'; ctx.font = '11px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('(stock logo kept)', 80, 66);
  ($<HTMLButtonElement>('fw-img-clear')).disabled = true;
};
$('fw-save').onclick = async () => {
  const toneOn = $<HTMLInputElement>('fw-tone-on').checked;
  $('fwStatus').textContent = 'saving patched firmware…';
  const r = await window.radio.fwSavePatched({ bootImage: fwImageRgb565 ?? undefined, powerOnTone: toneOn, zone32: $<HTMLInputElement>('fw-zone32').checked });
  $('fwStatus').textContent = r.ok ? 'saved ✓ — ' + r.path : (r.error === 'canceled' ? '' : 'failed: ' + (r.error ?? ''));
};
$('fw-flash').onclick = async () => {
  const path = $<HTMLSelectElement>('ports').value;
  if (!path || path.startsWith('—')) { $('fwProbeStatus').textContent = 'pick the port up top (click Refresh)'; return; }
  // VERSION GUARD: MassiOS patches are built for stock V3.1.9 ONLY. Flashing onto a different stock can brick.
  const rv = (radioFirmware.match(/\d+\.\d+\.\d+/) || [''])[0];
  const want = (MASSIOS_BASE.match(/\d+\.\d+\.\d+/) || [''])[0];
  if (!radioFirmware) {
    if (!confirm(`⚠ This radio hasn't been read, so I can't verify its firmware version.\n\nMassiOS firmware is built for stock ${MASSIOS_BASE} ONLY — flashing onto a different version can brick the radio.\n\nDo a 📻 Read first to verify, or flash anyway at your own risk?`)) return;
  } else if (rv !== want) {
    $('fwProbeStatus').textContent = `BLOCKED — radio reports ${radioFirmware}, but this build is for stock ${MASSIOS_BASE} only`;
    alert(`Flash blocked.\n\nThis radio reports firmware ${radioFirmware}, but this MassiOS build is built for stock ${MASSIOS_BASE} only. The patch offsets would land on the wrong code and likely brick the radio.\n\nUse a MassiOS build matched to ${radioFirmware}, or restore stock ${MASSIOS_BASE} first.`);
    return;
  }
  if (!confirm('Flash firmware to the radio?\n\nThe radio must be in DFU mode (power off, hold PTT+PF1, power on).\nHave your stock recovery .bin ready — a failed flash is fixed by re-entering DFU and flashing again.\n\nDo not unplug the cable during the flash.')) return;
  const btn = $<HTMLButtonElement>('fw-flash'); btn.disabled = true;
  ($<HTMLButtonElement>('fw-probe')).disabled = true;
  $('fwProbeStatus').textContent = 'opening port…'; $('fwProbeOut').textContent = '';
  const c = await window.radio.connect(path);
  if (!c.ok) { $('fwProbeStatus').textContent = 'could not open port: ' + (c.error ?? ''); btn.disabled = false; ($<HTMLButtonElement>('fw-probe')).disabled = false; return; }
  setBusy(true);                                                     // lock the whole app during the flash — interrupting a YMODEM flash can brick
  $('fwProbeStatus').textContent = 'flashing… do not unplug';
  const toneOn = $<HTMLInputElement>('fw-tone-on').checked;
  const r = await window.radio.fwFlash({ bootImage: fwImageRgb565 ?? undefined, powerOnTone: toneOn, zone32: $<HTMLInputElement>('fw-zone32').checked });
  setBusy(false);
  btn.disabled = false; ($<HTMLButtonElement>('fw-probe')).disabled = false; $('progress').textContent = '';
  $('fwProbeStatus').textContent = r.ok ? 'flashed ✓ — radio will reboot' : 'flash stopped: ' + (r.error ?? '');
  if (r.log) $('fwProbeOut').textContent = r.log.join('\n');
};
$('fw-probe').onclick = async () => {
  const btn = $<HTMLButtonElement>('fw-probe'); btn.disabled = true;
  const path = $<HTMLSelectElement>('ports').value;
  if (!path || path.startsWith('—')) { $('fwProbeStatus').textContent = 'pick the port up top (click Refresh)'; btn.disabled = false; return; }
  $('fwProbeStatus').textContent = 'opening port…'; $('fwProbeOut').textContent = '';
  const c = await window.radio.connect(path);
  if (!c.ok) { $('fwProbeStatus').textContent = 'could not open port: ' + (c.error ?? ''); btn.disabled = false; return; }
  $('fwProbeStatus').textContent = 'knocking the bootloader…';
  const r = await window.radio.fwDfuProbe();
  btn.disabled = false; $('progress').textContent = '';
  if (!r.ok) { $('fwProbeStatus').textContent = 'error'; $('fwProbeOut').textContent = r.error ?? ''; return; }
  if (!r.responded) {
    $('fwProbeStatus').textContent = 'no response — radio not in DFU?';
    $('fwProbeOut').textContent = 'The radio did not answer. Make sure it is in DFU (power off, hold PTT+PF1, power on — screen dark), then Refresh the port and try again.';
    return;
  }
  const plain = /HD2|IAP|AHD|V\d|PCB|Ailunce|NR40|Menu/i.test((r.menu ?? '') + (r.infoAscii ?? ''));
  $('fwProbeStatus').textContent = plain ? 'DFU link OK ✓ — IAP bootloader (plaintext)' : 'DFU link OK ✓ — response received';
  $('fwProbeOut').textContent =
    '— bootloader menu —\n' + (r.menu || '(none)') + '\n\n' +
    'Copy the menu above to Claude so the flash uses the right option.';
};
refresh();

// ===== Power On Picture (DM-32 Tool) — offline image <-> 240×320 RGB565 bin =====
const PIC_W = 240, PIC_H = 320, PIC_BYTES = PIC_W * PIC_H * 2;
let picImg: HTMLImageElement | null = null;
let picLoadedBin: Uint8Array | null = null;   // last opened .bin (re-decoded when Color Reversal toggles)
const picCtx = () => $<HTMLCanvasElement>('pic-canvas').getContext('2d')!;
function openPowerPic() { $('picModal').classList.add('show'); picRender(); }
function picClear() { const c = picCtx(); c.fillStyle = '#000'; c.fillRect(0, 0, PIC_W, PIC_H); c.fillStyle = '#555'; c.font = '14px system-ui'; c.textAlign = 'center'; c.fillText('No image', PIC_W / 2, PIC_H / 2); }
function picDrawImg(img: HTMLImageElement) {
  const c = picCtx(); c.fillStyle = '#000'; c.fillRect(0, 0, PIC_W, PIC_H);
  const scale = Math.max(PIC_W / img.width, PIC_H / img.height);   // cover-fit
  const w = img.width * scale, h = img.height * scale;
  c.drawImage(img, (PIC_W - w) / 2, (PIC_H - h) / 2, w, h);
}
function picDecodeBin(bytes: Uint8Array) {
  const reverse = $<HTMLInputElement>('pic-reverse').checked;
  const c = picCtx(); const im = c.createImageData(PIC_W, PIC_H); const o = im.data;
  for (let p = 0; p < PIC_W * PIC_H; p++) {
    const b0 = bytes[p * 2] ?? 0, b1 = bytes[p * 2 + 1] ?? 0;
    const v = reverse ? ((b0 << 8) | b1) : ((b1 << 8) | b0);
    o[p * 4] = Math.round(((v >> 11) & 0x1f) * 255 / 31);
    o[p * 4 + 1] = Math.round(((v >> 5) & 0x3f) * 255 / 63);
    o[p * 4 + 2] = Math.round((v & 0x1f) * 255 / 31);
    o[p * 4 + 3] = 255;
  }
  c.putImageData(im, 0, 0);
}
function picRender() { if (picImg) picDrawImg(picImg); else if (picLoadedBin) picDecodeBin(picLoadedBin); else picClear(); }
function picEncodeRgb565(): Uint8Array {
  const reverse = $<HTMLInputElement>('pic-reverse').checked;
  const d = picCtx().getImageData(0, 0, PIC_W, PIC_H).data;
  const out = new Uint8Array(PIC_BYTES); let j = 0;
  for (let i = 0; i < d.length; i += 4) {
    const v = ((d[i] & 0xf8) << 8) | ((d[i + 1] & 0xfc) << 3) | (d[i + 2] >> 3);
    if (reverse) { out[j++] = (v >> 8) & 0xff; out[j++] = v & 0xff; } else { out[j++] = v & 0xff; out[j++] = (v >> 8) & 0xff; }
  }
  return out;
}
const b64ToBytes = (b64: string) => { const s = atob(b64); const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };
const bytesToB64 = (a: Uint8Array) => { let s = ''; for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); };
$('pic-open-img').onclick = () => {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = () => { const f = inp.files?.[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => { const img = new Image(); img.onload = () => { picImg = img; picLoadedBin = null; picRender(); $('picStatus').textContent = `loaded ${f.name} → fitted to 240×320`; }; img.src = rd.result as string; }; rd.readAsDataURL(f); };
  inp.click();
};
$('pic-open-bin').onclick = async () => {
  const r = await window.radio.picOpenBin();
  if (!r.ok) { if (r.error !== 'canceled') $('picStatus').textContent = 'open failed: ' + (r.error ?? ''); return; }
  if (r.bytes !== PIC_BYTES) { $('picStatus').textContent = `not a 240×320 image (${r.bytes} bytes, expected ${PIC_BYTES})`; return; }
  picLoadedBin = b64ToBytes(r.data!); picImg = null; picDecodeBin(picLoadedBin);
  $('picStatus').textContent = `loaded ${r.path} (${r.bytes} bytes)`;
};
$('pic-save-bin').onclick = async () => {
  if (!picImg && !picLoadedBin) { $('picStatus').textContent = 'open a picture first'; return; }
  const r = await window.radio.picSaveBin(bytesToB64(picEncodeRgb565()));
  $('picStatus').textContent = r.ok ? 'saved ✓ — ' + r.path : (r.error === 'canceled' ? '' : 'save failed: ' + (r.error ?? ''));
};
$('pic-download').onclick = () => { $('picStatus').textContent = 'Download to radio needs the DM-32 serial picture protocol (not yet captured). Use Save bin for now, or capture the CPS↔radio traffic to add it.'; };
$<HTMLInputElement>('pic-reverse').onchange = () => picRender();
$('picClose').onclick = () => $('picModal').classList.remove('show');
$('picModal').addEventListener('click', (e) => { if (e.target === $('picModal')) $('picModal').classList.remove('show'); });

// ===== Power On Picture (HD2 V1 Tool) — 160×128 RGB565 boot logo, read/write over the C7000 cable =====
const V1PIC_W = 160, V1PIC_H = 128, V1PIC_BYTES = V1PIC_W * V1PIC_H * 2;
let v1picImg: HTMLImageElement | null = null;
let v1picBin: Uint8Array | null = null;
const v1picCtx = () => $<HTMLCanvasElement>('v1pic-canvas').getContext('2d')!;
function v1picClear() { const c = v1picCtx(); c.fillStyle = '#000'; c.fillRect(0, 0, V1PIC_W, V1PIC_H); c.fillStyle = '#555'; c.font = '12px system-ui'; c.textAlign = 'center'; c.fillText('No image', V1PIC_W / 2, V1PIC_H / 2); }
function v1picDrawImg(img: HTMLImageElement) {
  const c = v1picCtx(); c.fillStyle = '#000'; c.fillRect(0, 0, V1PIC_W, V1PIC_H);
  const scale = Math.max(V1PIC_W / img.width, V1PIC_H / img.height);   // cover-fit
  const w = img.width * scale, h = img.height * scale;
  c.drawImage(img, (V1PIC_W - w) / 2, (V1PIC_H - h) / 2, w, h);
}
function v1picDecodeBin(bytes: Uint8Array) {
  const c = v1picCtx(); const im = c.createImageData(V1PIC_W, V1PIC_H); const o = im.data;
  for (let p = 0; p < V1PIC_W * V1PIC_H; p++) {
    const lo = bytes[p * 2] ?? 0, hi = bytes[p * 2 + 1] ?? 0;
    const v = (hi << 8) | lo;   // little-endian RGB565
    o[p * 4] = ((v >> 11) & 0x1f) << 3; o[p * 4 + 1] = ((v >> 5) & 0x3f) << 2; o[p * 4 + 2] = (v & 0x1f) << 3; o[p * 4 + 3] = 255;
  }
  c.putImageData(im, 0, 0);
}
function v1picRender() { if (v1picImg) v1picDrawImg(v1picImg); else if (v1picBin) v1picDecodeBin(v1picBin); else v1picClear(); }
function v1picEncode(): Uint8Array {
  const d = v1picCtx().getImageData(0, 0, V1PIC_W, V1PIC_H).data;
  const out = new Uint8Array(V1PIC_BYTES); let j = 0;
  for (let i = 0; i < d.length; i += 4) {
    const v = ((d[i] & 0xf8) << 8) | ((d[i + 1] & 0xfc) << 3) | (d[i + 2] >> 3);
    out[j++] = v & 0xff; out[j++] = (v >> 8) & 0xff;   // little-endian RGB565
  }
  return out;
}
function openV1PowerPic() { $('v1picModal').classList.add('show'); v1picRender(); }
$('v1pic-open-img').onclick = () => {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = () => { const f = inp.files?.[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => { const img = new Image(); img.onload = () => { v1picImg = img; v1picBin = null; v1picRender(); $('v1picStatus').textContent = `loaded ${f.name} → fitted to 160×128`; }; img.src = rd.result as string; }; rd.readAsDataURL(f); };
  inp.click();
};
// OEM frmLOGO progress line ("Completion percentage: N%") — driven by the shared read:progress events while the modal is open.
function v1picProgress(pct: number) { const b = document.getElementById('v1picBar'); if (b) b.style.width = pct + '%'; const t = document.getElementById('v1picPct'); if (t) t.textContent = `Completion percentage:\u00a0 ${pct}%`; }
window.radio.onProgress?.((p: any) => { if ($('v1picModal').classList.contains('show') && /logo/.test(String(p?.phase ?? '')) && p.total) v1picProgress(Math.round((p.done / p.total) * 100)); });
$('v1pic-read').onclick = async () => {
  if (!confirm('Read data from radio\nDo you wish to continue?')) return;
  v1picProgress(0); $('v1picStatus').textContent = '';
  setBusy(true); let r: Awaited<ReturnType<typeof window.radio.readV1Logo>>;
  try { r = await window.radio.readV1Logo(); } finally { setBusy(false); }
  if (!r.ok) { $('v1picStatus').textContent = 'Read failed: ' + (r.error ?? ''); return; }
  v1picBin = b64ToBytes(r.data!); v1picImg = null; v1picRender(); v1picProgress(100);
  alert('ReadOK!');
};
$('v1pic-write').onclick = async () => {
  if (!v1picImg && !v1picBin) { $('v1picStatus').textContent = 'Open a picture (or Read the radio) first'; return; }
  if (!confirm('Write data to radio\nDo you wish to continue?')) return;
  v1picProgress(0); $('v1picStatus').textContent = '';
  setBusy(true); let r: { ok: boolean; error?: string };
  try { r = await window.radio.writeV1Logo(bytesToB64(v1picEncode())); } finally { setBusy(false); }
  if (r.ok) { v1picProgress(100); alert('WriteOK!'); } else $('v1picStatus').textContent = 'Write failed: ' + (r.error ?? '');
};
$('v1picClose').onclick = () => $('v1picModal').classList.remove('show');
$('v1picModal').addEventListener('click', (e) => { if (e.target === $('v1picModal')) $('v1picModal').classList.remove('show'); });

// ===== Firmware Upgrade (DM-32 Tool) — UI shell; the serial flash needs the DM-32 protocol (not yet captured) =====
let fwupFile: { name: string; size: number } | null = null;
$('fwup-open').onclick = () => {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.bin,.dat';
  inp.onchange = () => { const f = inp.files?.[0]; if (!f) return; fwupFile = { name: f.name, size: f.size }; $('fwup-bartext').textContent = `${f.name} (${f.size.toLocaleString()} bytes)`; $('fwupStatus').textContent = 'firmware file selected — ready'; };
  inp.click();
};
$('fwup-go').onclick = () => {
  if (!fwupFile) { $('fwupStatus').textContent = 'click Open and pick a firmware .bin first'; return; }
  $('fwupStatus').textContent = '⚠ Firmware flashing needs the DM-32 serial upgrade protocol, which is not captured yet. Flashing an unverified protocol can brick the radio, so this is intentionally disabled until the CPS↔radio traffic is captured and a recovery path is confirmed.';
};
$('fwupClose').onclick = () => $('fwupModal').classList.remove('show');
$('fwupModal').addEventListener('click', (e) => { if (e.target === $('fwupModal')) $('fwupModal').classList.remove('show'); });

// ===== Record Function (DM-32 Tool) — UI shell; reading recordings needs the DM-32 record-transfer protocol =====
function recNeedsProto() { $('recStatus').textContent = 'Reading/playing recordings needs the DM-32 record-transfer serial protocol (not captured yet). The recordings live on the radio, not in the .data codeplug, so this needs a CPS↔radio capture to implement.'; }
for (const id of ['rec-update', 'rec-stop-update', 'rec-play', 'rec-stopplay', 'rec-save', 'rec-read', 'rec-del']) $(id).onclick = recNeedsProto;
$('recClose').onclick = () => $('recModal').classList.remove('show');
$('recModal').addEventListener('click', (e) => { if (e.target === $('recModal')) $('recModal').classList.remove('show'); });

// ===== Embedded Information (DM-32 Tool) — read-only version query over serial =====
$('emb-read').onclick = async () => {
  const btn = $<HTMLButtonElement>('emb-read'); btn.disabled = true;
  $('embStatus').textContent = 'reading from radio…';
  const r = await window.radio.dm32Info();
  btn.disabled = false;
  if (!r.ok) { $('embStatus').textContent = 'read failed: ' + (r.error ?? ''); return; }
  const i = r.info ?? {};
  $('emb-model').textContent = i.model || '—';
  $('emb-firmware').textContent = i.firmware || '—';
  $('emb-date').textContent = i.buildDate || '—';
  $('emb-v04').textContent = i.version04 || '—';
  $('emb-v05').textContent = i.version05 || '—';
  $('emb-v0b').textContent = i.version0b || '—';
  $('embStatus').textContent = 'read ✓';
};
$('embClose').onclick = () => $('embModal').classList.remove('show');
$('embModal').addEventListener('click', (e) => { if (e.target === $('embModal')) $('embModal').classList.remove('show'); });

// ===== generic Tool info dialog (for tools whose radio op isn't captured/exposed) =====
function toolInfo(title: string, body: string) { $('toolInfoTitle').textContent = title; $('toolInfoBody').textContent = body; $('toolInfoModal').classList.add('show'); }
$('toolInfoClose').onclick = () => $('toolInfoModal').classList.remove('show');
$('toolInfoModal').addEventListener('click', (e) => { if (e.target === $('toolInfoModal')) $('toolInfoModal').classList.remove('show'); });

// ---- E2E test hook (only when the app is launched with MASSI_TEST=1) — drives the REAL renderer payload + write path ----
if ((window as any).radio?.testMode) {
  (window as any).__v1test = {
    state: () => ({ channels, zones, radioIds, contacts, rxGroups, quickText, v1OneKey, v1Enc, v1Dtmf, v1Fm, v1Vfos, v1Settings, v1Fs }),
    markAll: () => { channelsDirty = radioIdsDirty = contactsDirty = settingsDirty = zonesDirty = rxGroupsDirty = quickTextDirty = true; v1OneKeyDirty = v1EncDirty = v1DtmfDirty = v1FmDirty = v1VfoDirty = v1FsDirty = true; },
    mark: (k: string) => { const m: Record<string, () => void> = { channels: () => { channelsDirty = true; }, radioIds: () => { radioIdsDirty = true; }, contacts: () => { contactsDirty = true; }, settings: () => { settingsDirty = true; }, zones: () => { zonesDirty = true; }, rxGroups: () => { rxGroupsDirty = true; }, quickText: () => { quickTextDirty = true; }, oneKey: () => { v1OneKeyDirty = true; }, enc: () => { v1EncDirty = true; }, dtmf: () => { v1DtmfDirty = true; }, fm: () => { v1FmDirty = true; }, vfos: () => { v1VfoDirty = true; }, freqset: () => { v1FsDirty = true; } }; m[k]?.(); },
    payload: () => buildV1Payload(false),
  };
}

// ===================================================================================================================
// DM-32 OEM LIST PAGES (CPS V1.45, running-OEM audit 2026-12-20). Every list page = the OEM grid (its columns) + the OEM
// toolbar (Add / Delete / Insert / Up / Down / Import / Export — placed above the grid, owner rule "nothing below a list") +,
// where the OEM opens one, its double-click dialog (Previous / Next / OK / Cancel). Limits, Add defaults ("<prefix> N" =
// lowest unused N) and CSV formats are the OEM's. Structural ops keep every item's original storage slot in `_src`
// (the writer rebuilds the list block the OEM way) and re-map every reference by object identity.
// ===================================================================================================================
let dm32ZoneHeader: { chA: number; chB: number; zoneA: number; zoneB: number } = { chA: 1, chB: 1, zoneA: 1, zoneB: 1 };
let zoneHeaderDirty = false;
const dmSel: Record<string, number> = {};
function dmOwn(view: string): HTMLElement | null {
  const sec = document.getElementById(view); if (!sec) return null;
  let own = document.getElementById(view + '-dm');
  if (!own) { own = document.createElement('div'); own.id = view + '-dm'; own.hidden = true; sec.appendChild(own); }
  v3Own(view, view + '-dm', true);
  return own;
}
function dmOwnOff(view: string) { if (document.getElementById(view + '-dm')) v3Own(view, view + '-dm', false); }
function dmUniqueName(prefix: string, used: string[]): string { let n = 1; const s = new Set(used); while (s.has(prefix + n)) n++; return prefix + n; }
function dmUniqueNum(used: number[]): number { let n = 1; const s = new Set(used); while (s.has(n)) n++; return n; }
function dmCsvDownload(name: string, lines: (string | number)[][]) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.map((l) => l.join(',')).join('\r\n') + '\r\n'], { type: 'text/csv' }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}
function dmCsvPick(onRows: (rows: string[][]) => void) {
  const f = document.createElement('input'); f.type = 'file'; f.accept = '.csv';
  f.onchange = async () => { const file = f.files?.[0]; if (!file) return; const t = await file.text();
    const rows = t.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(','));
    try { onRows(rows.slice(1)); } catch (e: any) { alert('Import failed: ' + (e?.message ?? e)); } };
  f.click();
}
/** Run a structural op on `list`, then call remap(old0 → new0 | -1) for every reference into it (identity based). */
function dmRefOp<T extends object>(list: T[], op: () => void, remap: (m: (old0: number) => number) => void) {
  const before = list.slice(); op();
  const idx = new Map<T, number>(); list.forEach((x, i) => idx.set(x, i));
  remap((o) => (o >= 0 && o < before.length ? idx.get(before[o]) ?? -1 : -1));
}
const dmMap1 = (m: (o: number) => number, v: number) => (v > 0 ? m(v - 1) + 1 : 0);   // 1-based ref, 0 = none (deleted → none)

// ---- generic OEM dialog (Previous / Next / OK / Cancel) ----
interface DmDlg { title: (i: number) => string; count: () => number; body: (i: number) => string; wire?: (root: HTMLElement, i: number) => void; commit: (root: HTMLElement, i: number) => void; after: () => void; width?: number }
let dmDlgCur: { d: DmDlg; i: number } | null = null;
function dmDialog(d: DmDlg, i: number) {
  dmDlgCur = { d, i };
  const root = $('dmDlgBody'); $('dmDlgTitle').textContent = d.title(i); root.innerHTML = d.body(i); d.wire?.(root, i);
  ($('dmDlgBox') as HTMLElement).style.maxWidth = (d.width ?? 640) + 'px';
  ($('dmDlgPrev') as HTMLButtonElement).disabled = i <= 0; ($('dmDlgNext') as HTMLButtonElement).disabled = i >= d.count() - 1;
  $('dmDlg').classList.add('show');
}
function dmDlgClose() { $('dmDlg').classList.remove('show'); dmDlgCur = null; }
function dmDlgStep(delta: number) { if (!dmDlgCur) return; const { d, i } = dmDlgCur; d.commit($('dmDlgBody'), i); d.after(); const j = i + delta; if (delta === 0 || j < 0 || j >= d.count()) { dmDlgClose(); return; } dmDialog(d, j); }
// Dual list (OEM "Available … >> << … Members  Up Down"). items = [value, label]; members = values (ordered).
function dmDualHtml(id: string, availTitle: string, memTitle: string, fixed?: string) {
  return `<div class="dmdual" data-dual="${id}" style="display:grid;grid-template-columns:1fr auto 1fr auto;gap:8px;align-items:start;margin-top:8px">
    <div><div class="muted" style="font-size:12px">${esc(availTitle)}</div><select multiple size="14" class="dd-av" style="width:100%"></select></div>
    <div style="display:flex;flex-direction:column;gap:6px;margin-top:60px"><button class="dd-add">&gt;&gt;</button><button class="dd-rm">&lt;&lt;</button></div>
    <div><div class="muted" style="font-size:12px">${esc(memTitle)}</div><select multiple size="14" class="dd-mem" style="width:100%">${fixed ? `<option disabled>${esc(fixed)}</option>` : ''}</select></div>
    <div style="display:flex;flex-direction:column;gap:6px;margin-top:60px"><button class="dd-up">Up</button><button class="dd-dn">Down</button></div></div>`;
}
function dmDualWire(root: HTMLElement, id: string, items: [number, string][], members: number[], max: number, fixed?: string, onChange?: () => void) {
  const host = root.querySelector<HTMLElement>(`[data-dual="${id}"]`)!; const av = host.querySelector<HTMLSelectElement>('.dd-av')!, mem = host.querySelector<HTMLSelectElement>('.dd-mem')!;
  const lab = new Map(items);
  const draw = () => {
    const ms = new Set(members);
    av.innerHTML = items.filter(([v]) => !ms.has(v)).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
    mem.innerHTML = (fixed ? `<option disabled>${esc(fixed)}</option>` : '') + members.map((v) => `<option value="${v}">${esc(lab.get(v) ?? String(v))}</option>`).join('');
    onChange?.();
  };
  const picked = (s: HTMLSelectElement) => Array.from(s.selectedOptions).filter((o) => !o.disabled).map((o) => Number(o.value));
  host.querySelector<HTMLElement>('.dd-add')!.onclick = () => { for (const v of picked(av)) { if (members.length >= max) { alert(`At most ${max} members.`); break; } members.push(v); } draw(); };
  host.querySelector<HTMLElement>('.dd-rm')!.onclick = () => { const p = new Set(picked(mem)); for (let k = members.length - 1; k >= 0; k--) if (p.has(members[k])) members.splice(k, 1); draw(); };
  const move = (d: number) => { const p = picked(mem); if (p.length !== 1) return; const k = members.indexOf(p[0]), j = k + d; if (j < 0 || j >= members.length) return; [members[k], members[j]] = [members[j], members[k]]; draw(); mem.value = String(p[0]); };
  host.querySelector<HTMLElement>('.dd-up')!.onclick = () => move(-1); host.querySelector<HTMLElement>('.dd-dn')!.onclick = () => move(1);
  av.ondblclick = () => host.querySelector<HTMLElement>('.dd-add')!.click(); mem.ondblclick = () => host.querySelector<HTMLElement>('.dd-rm')!.click();
  draw();
}

// ---- generic OEM list page ----
interface DmCol<T> { h: string; cell: (r: T, i: number) => string }
interface DmList<T extends object> {
  view: string; key: string; title: string;
  rows: () => T[]; max: number; min?: number;
  make: (rows: T[]) => T; dirty: () => void;
  cols: DmCol<T>[];
  remap?: (m: (o: number) => number) => void;
  dialog?: (i: number) => void;
  bind?: (root: HTMLElement, rerender: () => void) => void;
  csv?: { file: string; header: string; row: (r: T, i: number) => (string | number)[]; parse: (f: string[], i: number) => T };
  side?: () => string; bindSide?: (root: HTMLElement) => void;
  canDelete?: (i: number) => string | null;
}
function dmListPage<T extends object>(sp: DmList<T>) {
  const own = dmOwn(sp.view); if (!own) return;
  const rows = sp.rows(); let sel = dmSel[sp.key] ?? -1; if (sel >= rows.length) sel = rows.length - 1; dmSel[sp.key] = sel;
  const min = sp.min ?? 0; const rerender = () => dmListPage(sp);
  own.innerHTML = `<div class="sechead"><h2>${esc(sp.title)}</h2>
      <button data-op="add"${rows.length >= sp.max ? ' disabled' : ''}>Add</button><button data-op="del"${sel < 0 || rows.length <= min ? ' disabled' : ''}>Delete</button>
      <button data-op="ins"${sel < 0 || rows.length >= sp.max ? ' disabled' : ''}>Insert</button><button data-op="up"${sel <= 0 ? ' disabled' : ''}>Up</button>
      <button data-op="dn"${sel < 0 || sel >= rows.length - 1 ? ' disabled' : ''}>Down</button>
      ${sp.csv ? '<button data-op="imp">Import</button><button data-op="exp">Export</button>' : ''}
      <span class="muted" style="font-size:12px">${rows.length} / ${sp.max}</span></div>
    <div style="display:flex;gap:18px;align-items:flex-start"><div style="flex:1;min-width:0;overflow:auto">
    <table class="grid dmgrid"><thead><tr><th class="num">No.</th>${sp.cols.map((c) => `<th>${esc(c.h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r, i) => `<tr data-i="${i}"${i === sel ? ' class="sel"' : ''}><td class="num">${i + 1}</td>${sp.cols.map((c) => `<td>${c.cell(r, i)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${sp.cols.length + 1}" class="placeholder">Empty.</td></tr>`}</tbody></table></div>
    ${sp.side ? `<div class="card dmside" style="min-width:280px">${sp.side()}</div>` : ''}</div>`;
  own.querySelectorAll<HTMLTableRowElement>('tbody tr[data-i]').forEach((tr) => {
    const i = Number(tr.dataset.i);
    tr.addEventListener('click', (ev) => { const t = (ev.target as HTMLElement).tagName; if (t === 'INPUT' || t === 'SELECT' || t === 'BUTTON') return; if (dmSel[sp.key] !== i) { dmSel[sp.key] = i; rerender(); } });
    if (sp.dialog) tr.addEventListener('dblclick', (ev) => { const t = (ev.target as HTMLElement).tagName; if (t === 'INPUT' || t === 'SELECT') return; dmSel[sp.key] = i; sp.dialog!(i); });
  });
  const op = (fn: () => void) => { dmRefOp(rows, fn, (m) => sp.remap?.(m)); sp.dirty(); rerender(); };
  const btn = (o: string, fn: () => void) => { const b = own.querySelector<HTMLButtonElement>(`[data-op="${o}"]`); if (b) b.onclick = fn; };
  btn('add', () => op(() => { rows.push(sp.make(rows)); dmSel[sp.key] = rows.length - 1; }));
  btn('ins', () => op(() => { rows.splice(sel, 0, sp.make(rows)); }));
  btn('del', () => { const why = sp.canDelete?.(sel); if (why) { alert(why); return; } op(() => { rows.splice(sel, 1); dmSel[sp.key] = Math.min(sel, rows.length - 1); }); });
  btn('up', () => op(() => { [rows[sel - 1], rows[sel]] = [rows[sel], rows[sel - 1]]; dmSel[sp.key] = sel - 1; }));
  btn('dn', () => op(() => { [rows[sel + 1], rows[sel]] = [rows[sel], rows[sel + 1]]; dmSel[sp.key] = sel + 1; }));
  if (sp.csv) {
    btn('exp', () => dmCsvDownload(sp.csv!.file, [sp.csv!.header.split(','), ...rows.map((r, i) => sp.csv!.row(r, i))]));
    btn('imp', () => dmCsvPick((lines) => { const next = lines.slice(0, sp.max).map((f, i) => sp.csv!.parse(f, i)); if (!next.length) throw new Error('no rows');
      rows.splice(0, rows.length, ...next); sp.dirty(); dmSel[sp.key] = -1; rerender(); alert(`Import successful! (${next.length})`); }));
  }
  sp.bind?.(own, rerender);
  if (sp.side) sp.bindSide?.(own);
}
// inline cell helpers (grid cells the OEM edits in place)
const dmIn = (k: string, i: number, v: string | number, max = 16, w = 140) => `<input type="text" data-dk="${k}" data-di="${i}" maxlength="${max}" value="${esc(String(v ?? ''))}" style="width:${w}px">`;
const dmNum = (k: string, i: number, v: number, lo: number, hi: number, w = 100, step = '1') => `<input type="number" data-dk="${k}" data-di="${i}" min="${lo}" max="${hi}" step="${step}" value="${v}" style="width:${w}px">`;
const dmSelC = (k: string, i: number, v: number, opts: [number, string][], w = 0) => `<select data-dk="${k}" data-di="${i}"${w ? ` style="width:${w}px"` : ''}>${opts.map(([o, l]) => `<option value="${o}"${o === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
function dmBindInline<T>(root: HTMLElement, rows: () => T[], set: (r: T, k: string, el: HTMLInputElement | HTMLSelectElement) => void, dirty: () => void, rerender?: () => void) {
  root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-dk]').forEach((el) => el.addEventListener('change', () => {
    const r = rows()[Number(el.dataset.di)]; if (!r) return; set(r, el.dataset.dk!, el); dirty(); rerender?.(); }));
}
const dmLabel = (opts: [number, string][], v: number) => opts.find((o) => o[0] === v)?.[1] ?? String(v);

// ---------- reference re-maps (who points into which list) ----------
function dmRemapChannels(m: (o: number) => number, before: Channel[]) {
  const nz = (n: number) => dmMap1(m, n);
  zones.forEach((z) => { z.channels = z.channels.map(nz).filter((n) => n > 0); });
  scans.forEach((s: any) => {
    s.channels = (s.channels as number[]).map(nz).filter((n) => n > 0);
    if (s.txChannel > 0) s.txChannel = nz(s.txChannel) || 1;
    if (s.priType1 === 2) { s.priCh1 = nz(s.priCh1); if (!s.priCh1) s.priType1 = 0; }
    if (s.priType2 === 2) { s.priCh2 = nz(s.priCh2); if (!s.priCh2) s.priType2 = 0; }
  });
  for (const e of dm32Records.emergency ?? []) e.revertChannel = dmMap1(m, Number(e.revertChannel) || 0);   // stored = channel NUMBER, 0 = Select (deleted → Select)
  // Current Channel A/B = 1-based position inside the current zone: keep the same channel selected (by identity)
  const keep = (zone: number, pos: number, oldZoneMembers: number[] | undefined) => { const ch = oldZoneMembers ? before[(oldZoneMembers[pos - 1] ?? 0) - 1] : undefined; const z = zones[zone - 1]; if (!ch || !z) return pos; const k = z.channels.indexOf(channels.indexOf(ch) + 1); return k >= 0 ? k + 1 : 1; };
  return keep;
}
function dm32ChannelStructOp(op: () => void) {
  const before = channels.slice(); const zm = zones.map((z) => z.channels.slice());
  const h = dm32ZoneHeader; const zA = zm[h.zoneA - 1], zB = zm[h.zoneB - 1];
  let keep: any = null;
  dmRefOp(channels, op, (m) => { keep = dmRemapChannels(m, before); });
  if (keep) { dm32ZoneHeader = { ...h, chA: keep(h.zoneA, h.chA, zA), chB: keep(h.zoneB, h.chB, zB) }; zoneHeaderDirty = true; }
  channelsDirty = true; zonesDirty = true; scansDirty = true; recDirty.emergency = true; markCh(); renderGrid(); renderZones(); renderScans();
}

// ---------- Zone (grid No./Name/Channel Number + Current Zone/Channel A/B panel + "Zone Information" dialog) ----------
function renderDM32Zones() {
  const chName = (n: number) => channels[n - 1]?.name ?? `CH ${n}`;
  dmListPage<Zone>({
    view: 'view-zones', key: 'zones', title: 'Zone', rows: () => zones as Zone[], max: 250, min: 1,
    make: (rows) => ({ name: dmUniqueName('Zone ', rows.map((z) => z.name)), channels: channels.length ? [1] : [] } as any),
    dirty: () => { zonesDirty = true; zoneHeaderDirty = true; },
    cols: [{ h: 'Name', cell: (z) => esc(z.name) }, { h: 'Channel Number', cell: (z) => String(z.channels.length) }],
    remap: (m) => { const h = dm32ZoneHeader; const f = (v: number) => { const n = dmMap1(m, v); return n || 1; };
      const a = f(h.zoneA), b = f(h.zoneB); dm32ZoneHeader = { chA: a === h.zoneA || dmMap1(m, h.zoneA) ? h.chA : 1, chB: b === h.zoneB || dmMap1(m, h.zoneB) ? h.chB : 1, zoneA: a, zoneB: b }; },
    dialog: (i) => dmDialog({ title: (k) => `Zone Information ${k + 1}`, count: () => zones.length, width: 760,
      body: (k) => `<div class="frow"><label style="width:110px">Zone Name</label><input id="dzName" maxlength="16" value="${esc(zones[k].name)}"></div>${dmDualHtml('z', 'Available Channel', 'Zone Channel Member')}`,
      wire: (root, k) => { (root as any)._mem = zones[k].channels.slice(); dmDualWire(root, 'z', channels.map((c, j) => [j + 1, `${j + 1}  ${c.name}`]), (root as any)._mem, 64); },
      commit: (root, k) => { zones[k].name = (root.querySelector<HTMLInputElement>('#dzName')!.value || zones[k].name).slice(0, 16); zones[k].channels = (root as any)._mem; zonesDirty = true; zoneHeaderDirty = true; },
      after: () => renderDM32Zones() }, i),
    csv: { file: 'Zone.csv', header: 'No.,Zone Name,Channel Members', row: (z, i) => [i + 1, z.name, z.channels.map(chName).join('|')],
      parse: (f) => ({ name: (f[1] ?? '').slice(0, 16), channels: (f[2] ?? '').split('|').filter(Boolean).map((n) => channels.findIndex((c) => c.name === n) + 1).filter((n) => n > 0).slice(0, 64) } as any) },
    side: () => { const h = dm32ZoneHeader; const zo = (v: number) => zones.map((z, k) => `<option value="${k + 1}"${k + 1 === v ? ' selected' : ''}>${esc(z.name)}</option>`).join('');
      const co = (zone: number, v: number) => (zones[zone - 1]?.channels ?? []).map((n, k) => `<option value="${k + 1}"${k + 1 === v ? ' selected' : ''}>${esc(chName(n))}</option>`).join('');
      return `<div class="frow"><label style="width:130px">Current Zone A</label><select id="dzZA">${zo(h.zoneA)}</select></div>
        <div class="frow"><label style="width:130px">Current Channel A</label><select id="dzCA">${co(h.zoneA, h.chA)}</select></div>
        <div class="frow"><label style="width:130px">Current Zone B</label><select id="dzZB">${zo(h.zoneB)}</select></div>
        <div class="frow"><label style="width:130px">Current Channel B</label><select id="dzCB">${co(h.zoneB, h.chB)}</select></div>`; },
    bindSide: (root) => {
      const g = (id: string) => Number(root.querySelector<HTMLSelectElement>('#' + id)!.value) || 1;
      root.querySelector<HTMLSelectElement>('#dzZA')!.onchange = () => { dm32ZoneHeader = { ...dm32ZoneHeader, zoneA: g('dzZA'), chA: 1 }; zoneHeaderDirty = true; renderDM32Zones(); };   // OEM: changing the zone resets its channel to 1
      root.querySelector<HTMLSelectElement>('#dzZB')!.onchange = () => { dm32ZoneHeader = { ...dm32ZoneHeader, zoneB: g('dzZB'), chB: 1 }; zoneHeaderDirty = true; renderDM32Zones(); };
      root.querySelector<HTMLSelectElement>('#dzCA')!.onchange = () => { dm32ZoneHeader = { ...dm32ZoneHeader, chA: g('dzCA') }; zoneHeaderDirty = true; };
      root.querySelector<HTMLSelectElement>('#dzCB')!.onchange = () => { dm32ZoneHeader = { ...dm32ZoneHeader, chB: g('dzCB') }; zoneHeaderDirty = true; };
    },
  });
  setCount('c-zones', zones.length ? String(zones.length) : '');
}

// ---------- Scan (grid + "Scan Information" dialog; Current Channel is the implicit first member) ----------
const DM32_SCAN_CTC: [number, string][] = [[0, 'Not Detection CTC'], [1, 'Detection CTC Non Priority'], [2, 'Detection CTC Priority'], [3, 'Detection CTC']];
const DM32_SCAN_TX: [number, string][] = [[0, 'Current Channel'], [1, 'Last Actived Channel'], [2, 'Designed Channel']];
const DM32_SCAN_HANG: [number, string][] = Array.from({ length: 20 }, (_, k) => [k + 1, ((k + 1) / 2).toFixed(1)] as [number, string]);
const DM32_SCAN_SWEEP: [number, string][] = Array.from({ length: 64 }, (_, k) => [k, String(500 + 300 * k)] as [number, string]);
function renderDM32Scans() {
  const chName = (n: number) => channels[n - 1]?.name ?? `CH ${n}`;
  const priLabel = (t: number, ch: number) => (t === 1 ? 'Current Channel' : t === 2 ? chName(ch) : 'None');
  dmListPage<any>({
    view: 'view-scans', key: 'scans', title: 'Scan', rows: () => scans as any[], max: 32, min: 1,
    make: (rows) => ({ name: dmUniqueName('ScanList ', rows.map((s) => s.name)), channels: [], scanMode: 3, txMode: 0, hangTime: 6, txChannel: 1, priType1: 0, priType2: 0, priCh1: 0, priCh2: 0, sweep: 0, talkback: false, scanCond: 0 }),
    dirty: () => { scansDirty = true; },
    cols: [{ h: 'Name', cell: (s) => esc(s.name) }, { h: 'Scan Number', cell: (s) => String(s.channels.length + 1) },
      { h: 'CTC Scan Mode', cell: (s) => esc(dmLabel(DM32_SCAN_CTC, s.scanMode)) }, { h: 'Scan TX Mode', cell: (s) => esc(dmLabel(DM32_SCAN_TX, s.txMode)) },
      { h: 'Stay Time[s]', cell: (s) => esc(dmLabel(DM32_SCAN_HANG, s.hangTime)) }],
    remap: (m) => { for (const c of channels as any[]) c.dmScanListId = dmMap1(m, c.dmScanListId ?? 0); channelsDirty = true; },
    dialog: (i) => dmDialog({ title: (k) => `Scan Information ${k + 1}`, count: () => scans.length, width: 820,
      body: (k) => { const s: any = scans[k];
        return `<div class="frow"><label style="width:150px">Scan Name</label><input id="dsName" maxlength="10" value="${esc(s.name)}"></div>
          ${dmDualHtml('s', 'Available Channel', 'Scan Channel Members', '0  Current Channel')}
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 24px;margin-top:10px">
            <div class="frow"><label style="width:150px">CTC Scan Mode</label>${dmSelC('ctc', 0, s.scanMode, DM32_SCAN_CTC)}</div>
            <div class="frow"><label style="width:170px">Designated Tx Channel</label>${dmSelC('dtx', 0, s.txChannel || 1, channels.map((c, j) => [j + 1, c.name] as [number, string]), 190)}</div>
            <div class="frow"><label style="width:150px">Scan TX Mode</label>${dmSelC('tx', 0, s.txMode, DM32_SCAN_TX)}</div>
            <div class="frow"><label style="width:170px">Priority Sweep Time[ms]</label>${dmSelC('sw', 0, s.sweep ?? 0, DM32_SCAN_SWEEP)}</div>
            <div class="frow"><label style="width:150px">Hang Time[s]</label>${dmSelC('hang', 0, s.hangTime || 6, DM32_SCAN_HANG)}</div>
            <div class="frow"><label style="width:170px">Talkback</label><input type="checkbox" data-dk="tb"${s.talkback ? ' checked' : ''}></div>
            <div class="frow"><label style="width:150px">Priority Channel 1</label><select data-dk="p1"></select></div><div></div>
            <div class="frow"><label style="width:150px">Priority Channel 2</label><select data-dk="p2"></select></div></div>`; },
      wire: (root, k) => { const s: any = scans[k]; const mem = (root as any)._mem = (s.channels as number[]).slice();
        const pri = (sel: HTMLSelectElement, t: number, ch: number) => { const v = t === 1 ? -1 : t === 2 ? ch : 0;
          sel.innerHTML = `<option value="0">None</option><option value="-1">Current Channel</option>` + mem.map((n) => `<option value="${n}">${esc(chName(n))}</option>`).join('');
          sel.value = mem.includes(v) || v <= 0 ? String(v) : '0'; };
        const p1 = root.querySelector<HTMLSelectElement>('[data-dk="p1"]')!, p2 = root.querySelector<HTMLSelectElement>('[data-dk="p2"]')!;
        dmDualWire(root, 's', channels.map((c, j) => [j + 1, `${j + 1}  ${c.name}`]), mem, 15, '0  Current Channel', () => { pri(p1, s.priType1, s.priCh1); pri(p2, s.priType2, s.priCh2); }); },
      commit: (root, k) => { const s: any = scans[k]; const q = (d: string) => root.querySelector<HTMLSelectElement>(`[data-dk="${d}"]`)!;
        s.name = (root.querySelector<HTMLInputElement>('#dsName')!.value || s.name).slice(0, 10); s.channels = (root as any)._mem;
        s.scanMode = Number(q('ctc').value); s.txMode = Number(q('tx').value); s.hangTime = Number(q('hang').value); s.txChannel = Number(q('dtx').value);
        s.sweep = Number(q('sw').value); s.talkback = (root.querySelector<HTMLInputElement>('[data-dk="tb"]')!).checked;
        const pv = (v: number) => (v === -1 ? [1, 0] : v > 0 ? [2, v] : [0, 0]);
        [s.priType1, s.priCh1] = pv(Number(q('p1').value)); [s.priType2, s.priCh2] = pv(Number(q('p2').value)); scansDirty = true; },
      after: () => renderDM32Scans() }, i),
    csv: { file: 'Scan.csv', header: 'No.,Scan Name,CTC Scan Mode,Scan Tx Mode,Hang Time,Priority Channel 1,Priority Channel 2,Designed Channel,Priority Sweep Time,Talkback,Channel Members',
      row: (s, i) => [i + 1, s.name, dmLabel(DM32_SCAN_CTC, s.scanMode), dmLabel(DM32_SCAN_TX, s.txMode), dmLabel(DM32_SCAN_HANG, s.hangTime), priLabel(s.priType1, s.priCh1), priLabel(s.priType2, s.priCh2), chName(s.txChannel || 1), 500 + 300 * (s.sweep ?? 0), s.talkback ? 1 : 0, s.channels.map(chName).join('|') + '|'],
      parse: (f) => { const byName = (n: string) => channels.findIndex((c) => c.name === n) + 1; const rl = (o: [number, string][], t: string) => o.find((x) => x[1] === t)?.[0] ?? 0;
        const pr = (t: string) => (t === 'Current Channel' ? [1, 0] : t && t !== 'None' && byName(t) ? [2, byName(t)] : [0, 0]);
        const [t1, c1] = pr(f[5] ?? ''), [t2, c2] = pr(f[6] ?? '');
        return { name: (f[1] ?? '').slice(0, 10), scanMode: rl(DM32_SCAN_CTC, f[2] ?? ''), txMode: rl(DM32_SCAN_TX, f[3] ?? ''), hangTime: rl(DM32_SCAN_HANG, f[4] ?? '') || 6,
          priType1: t1, priCh1: c1, priType2: t2, priCh2: c2, txChannel: byName(f[7] ?? '') || 1, sweep: Math.max(0, Math.round(((parseInt(f[8], 10) || 500) - 500) / 300)), talkback: f[9] === '1',
          channels: (f[10] ?? '').split('|').filter(Boolean).map(byName).filter((n) => n > 0).slice(0, 15), scanCond: 0 }; } },
  });
  setCount('c-scans', scans.length ? String(scans.length) : '');
}

// ---------- DMR ID (grid No./ID/Name, edited in place) ----------
function renderDM32RadioIds() {
  dmListPage<RadioIdEntry>({
    view: 'view-radioids', key: 'radioids', title: 'DMR ID', rows: () => radioIds, max: 64, min: 1,
    make: (rows) => { const n = dmUniqueNum(rows.map((r) => Number(/^Radio (\d+)$/.exec(r.alias)?.[1] ?? 0))); return { num: 0, alias: `Radio ${n}`, id: n }; },
    dirty: () => { radioIdsDirty = true; },
    cols: [{ h: 'ID', cell: (r, i) => dmNum('id', i, r.id, 1, 16776415, 120) }, { h: 'Name', cell: (r, i) => dmIn('alias', i, r.alias, 12, 160) }],
    remap: (m) => { for (const c of channels as any[]) { const v = Number(c.dmDmrId ?? 0); if (v === 0xff) continue; const n = m(v); c.dmDmrId = n >= 0 ? n : 0; } channelsDirty = true; },   // OEM: a channel on a deleted ID falls back to the first
    bind: (root) => dmBindInline<RadioIdEntry>(root, () => radioIds, (r, k, el) => { if (k === 'id') r.id = Math.max(1, Math.min(16776415, parseInt(el.value, 10) || 1)); else r.alias = el.value.slice(0, 12); }, () => { radioIdsDirty = true; }),
    csv: { file: 'DMR ID.csv', header: 'No.,Radio ID,Radio Name', row: (r, i) => [i + 1, r.id, r.alias], parse: (f) => ({ num: 0, id: parseInt(f[1], 10) || 1, alias: (f[2] ?? '').slice(0, 12) }) },
  });
}

// ---------- Quick Text messages (grid No./Data) ----------
function renderDM32QuickText() {
  dmListPage<QuickText>({
    view: 'view-quicktext', key: 'quicktext', title: 'Quick Text messages', rows: () => quickText, max: 20, min: 1,
    make: (rows) => ({ num: 0, text: String(dmUniqueNum(rows.map((q) => (/^\d+$/.test(q.text) ? Number(q.text) : 0)))) }),
    dirty: () => { quickTextDirty = true; },
    cols: [{ h: 'Data', cell: (q, i) => dmIn('text', i, q.text, 100, 520) }],
    remap: (m) => { for (const k of ['okTouch', 'okFun']) for (const r of dm32Records[k] ?? []) { const v = Number(r.sms) || 0; if (v > 0) { const n = m(v - 1); r.sms = n >= 0 ? n + 1 : 0; } } recDirty.okTouch = recDirty.okFun = true; },
    bind: (root) => dmBindInline<QuickText>(root, () => quickText, (q, _k, el) => { q.text = el.value.slice(0, 100); }, () => { quickTextDirty = true; }),
    csv: { file: 'Quick Text.csv', header: 'No.,Data', row: (q, i) => [i + 1, q.text], parse: (f) => ({ num: 0, text: (f.slice(1).join(',') ?? '').slice(0, 100) }) },
  });
}

// ---------- RX Group List (grid + "RX Group" dialog with talk-group members) ----------
function renderDM32RxGroups() {
  const tg = (ix: number) => (contacts[ix] as any)?.alias ?? '?';
  dmListPage<RxGroup>({
    view: 'view-rxgroups', key: 'rxgroups', title: 'RX Group List', rows: () => rxGroups, max: 32, min: 1,
    make: (rows) => ({ num: 0, name: dmUniqueName('RX Group ', rows.map((g) => g.name)), members: [] }),
    dirty: () => { rxGroupsDirty = true; },
    cols: [{ h: 'Name', cell: (g) => esc(g.name) }, { h: 'Contacts Number', cell: (g) => String(g.members.length) }, { h: 'Contacts', cell: (g) => esc(g.members.map(tg).join(' | ') + (g.members.length ? ' |' : '')) }],
    remap: (m) => { for (const c of channels as any[]) c.dmRxGroupId = dmMap1(m, c.dmRxGroupId ?? 0); channelsDirty = true; },
    dialog: (i) => dmDialog({ title: (k) => `RX Group ${k + 1}`, count: () => rxGroups.length, width: 760,
      body: (k) => `<div class="frow"><label style="width:110px">Name</label><input id="drName" maxlength="10" value="${esc(rxGroups[k].name)}"></div>${dmDualHtml('r', 'Available Contacts', 'Contacts Member')}`,
      wire: (root, k) => { (root as any)._mem = rxGroups[k].members.slice(); dmDualWire(root, 'r', dm32SortedContactIdx().filter((ix) => (contacts[ix] as any).callType !== 2).map((ix) => [ix, tg(ix)]), (root as any)._mem, 32); },
      commit: (root, k) => { rxGroups[k].name = (root.querySelector<HTMLInputElement>('#drName')!.value || rxGroups[k].name).slice(0, 10); rxGroups[k].members = (root as any)._mem; rxGroupsDirty = true; },
      after: () => renderDM32RxGroups() }, i),
    csv: { file: 'RX Group List.csv', header: 'No.,RX Group Name,Contact Members', row: (g, i) => [i + 1, g.name, g.members.map(tg).join('|') + (g.members.length ? '|' : '')],
      parse: (f) => ({ num: 0, name: (f[1] ?? '').slice(0, 10), members: (f[2] ?? '').split('|').filter(Boolean).map((n) => contacts.findIndex((c: any) => c.alias === n)).filter((x) => x >= 0).slice(0, 32) }) },
  });
}

// ---------- record-backed lists (Emergency, Encrypt, Analog Contacts, Roaming Zone) + Roaming Channel ----------
const recRows = (k: string) => { if (!dm32Records[k]) dm32Records[k] = []; return dm32Records[k] as any[]; };
const DM32_EMG_TYPE: [number, string][] = [[0, 'None'], [1, 'Only Whistle'], [2, 'Normal'], [3, 'Secret'], [4, 'Secret With Voice'], [5, 'Alarm Whistle']];
const DM32_EMG_MODE: [number, string][] = [[1, 'Emergency Alarm'], [2, 'Alarm Call'], [3, 'Emergency Call']];   // stored = index + 1
const DM32_EMG_SEC: [number, string][] = Array.from({ length: 12 }, (_, k) => [(k + 1) * 10, String((k + 1) * 10)] as [number, string]);
const dmDigitalChannels = () => channels.map((c: any, j) => [j, c] as [number, any]).filter(([, c]) => c.dmMode === 1 || c.dmMode === 3);
function renderDM32Emergency() {
  const rev = (v: number) => (v > 0 ? channels[v - 1]?.name ?? `CH ${v}` : 'Select');
  dmListPage<any>({
    view: 'view-dm-emergency', key: 'emergency', title: 'Digital Emergency Systems', rows: () => recRows('emergency'), max: 8, min: 1,
    make: (rows) => ({ name: dmUniqueName('DEmer ', rows.map((r) => r.name)), alarmType: 0, alarmMode: 3, revertChannel: 0, retries: 5, retransmission: 5, hotMic: 10, alarmCallNumber: 1, rxDuration: 10, autoEmergencyCall: false }),
    dirty: () => { recDirty.emergency = true; },
    cols: [{ h: 'Name', cell: (r) => esc(r.name) }, { h: 'Alarm Type', cell: (r) => esc(dmLabel(DM32_EMG_TYPE, r.alarmType)) },
      { h: 'Alarm Mode', cell: (r) => `<span${r.alarmType ? '' : ' class="muted"'}>${esc(dmLabel(DM32_EMG_MODE, r.alarmMode))}</span>` }, { h: 'Revert Channel', cell: (r) => `<span${r.alarmType ? '' : ' class="muted"'}>${esc(rev(r.revertChannel))}</span>` }],
    remap: (m) => { for (const c of channels as any[]) c.dmEmergSys = dmMap1(m, c.dmEmergSys ?? 0); channelsDirty = true; },
    dialog: (i) => dmDialog({ title: (k) => `Digital Emergency System ${k + 1}`, count: () => recRows('emergency').length, width: 520,
      body: (k) => { const r = recRows('emergency')[k]; const dis = r.alarmType ? '' : ' disabled';
        const row = (l: string, c: string) => `<div class="frow"><label style="width:170px">${l}</label>${c}</div>`;
        void dis;
        return row('Emergency Name', `<input id="deName" maxlength="10" value="${esc(r.name)}">`) + row('Alarm Type', dmSelC('type', 0, r.alarmType, DM32_EMG_TYPE)) +
          `<fieldset class="dmemg">` + row('Alarm Mode', dmSelC('mode', 0, r.alarmMode, DM32_EMG_MODE)) +
          row('Revert Channel', dmSelC('rev', 0, r.revertChannel, [[0, 'Select'], ...dmDigitalChannels().map(([j, c]) => [j + 1, c.name] as [number, string])], 200)) +
          row('Retries Number', dmSelC('ret', 0, r.retries, Array.from({ length: 15 }, (_, k2) => [k2 + 1, String(k2 + 1)] as [number, string]))) +
          row('HOT MIC Duration', dmSelC('hot', 0, r.hotMic, DM32_EMG_SEC)) + row('Alarm Call Number', dmSelC('acn', 0, r.alarmCallNumber, Array.from({ length: 255 }, (_, k2) => [k2 + 1, String(k2 + 1)] as [number, string]))) +
          row('RX Duration Time', dmSelC('rxd', 0, r.rxDuration, DM32_EMG_SEC)) + row('Auto Emergency Call', `<input type="checkbox" data-dk="auto"${r.autoEmergencyCall ? ' checked' : ''}>`) + '</fieldset>'; },
      wire: (root) => {   // OEM enable rules (probed per Alarm Type × Alarm Mode on the running OEM, 2026-12-20)
        const q = (d: string) => root.querySelector<HTMLSelectElement | HTMLInputElement>(`[data-dk="${d}"]`)!;
        const upd = () => { const t = Number(q('type').value), m = Number(q('mode').value) - 1;   // m: 0 Emergency Alarm / 1 Alarm Call / 2 Emergency Call
          const en: Record<string, boolean> = { mode: t >= 2 && t <= 4, rev: t >= 2, ret: t >= 2 && t <= 4 && m !== 2,
            hot: t === 3 && m >= 1, acn: t === 3 && m >= 1, rxd: t === 3 && m >= 1, auto: ((t === 2 || t === 4) && m >= 1) || (t === 3 && m === 1) };
          for (const [k, on] of Object.entries(en)) { const el = q(k); el.disabled = !on; (el.closest('.frow') as HTMLElement | null)?.classList.toggle('dimmed', !on); } };
        q('type').addEventListener('change', upd); q('mode').addEventListener('change', upd); upd(); },
      commit: (root, k) => { const r = recRows('emergency')[k]; const q = (d: string) => Number(root.querySelector<HTMLSelectElement>(`[data-dk="${d}"]`)!.value);
        r.name = (root.querySelector<HTMLInputElement>('#deName')!.value || r.name).slice(0, 10); r.alarmType = q('type'); r.alarmMode = q('mode'); r.revertChannel = q('rev');
        r.retries = q('ret'); r.hotMic = q('hot'); r.alarmCallNumber = q('acn'); r.rxDuration = q('rxd'); r.autoEmergencyCall = root.querySelector<HTMLInputElement>('[data-dk="auto"]')!.checked; recDirty.emergency = true; },
      after: () => renderDM32Emergency() }, i),
    csv: { file: 'Digital Emergency Systems.csv', header: 'No.,Name,Alarm Type,Alarm Mode,Revert Channel,Retransmission,HOT MIC Duration,Emergency Calls Number,Rx Duration Time,Auto Emergency Call',
      row: (r, i) => [i + 1, r.name, dmLabel(DM32_EMG_TYPE, r.alarmType), dmLabel(DM32_EMG_MODE, r.alarmMode), rev(r.revertChannel), r.retransmission ?? 5, r.hotMic, r.alarmCallNumber, r.rxDuration, r.autoEmergencyCall ? 1 : 0],
      parse: (f) => { const rl = (o: [number, string][], t: string, d: number) => o.find((x) => x[1] === t)?.[0] ?? d; const rc = f[4] === 'Select' ? 0 : channels.findIndex((c) => c.name === f[4]) + 1;
        return { name: (f[1] ?? '').slice(0, 10), alarmType: rl(DM32_EMG_TYPE, f[2], 0), alarmMode: rl(DM32_EMG_MODE, f[3], 3), revertChannel: rc, retries: 5, retransmission: Math.min(15, Math.max(1, parseInt(f[5], 10) || 5)),
          hotMic: Math.min(120, Math.max(10, parseInt(f[6], 10) || 10)), alarmCallNumber: Math.min(255, Math.max(1, parseInt(f[7], 10) || 1)), rxDuration: Math.min(120, Math.max(10, parseInt(f[8], 10) || 10)), autoEmergencyCall: f[9] === '1' }; } },
  });
}
function renderDM32Encrypt() {
  const types: [number, string][] = (dm32RecScreens.find((s: any) => s.key === 'encrypt')?.fields.find((f: any) => f.key === 'type')?.options) ?? [[4, 'AES256']];
  dmListPage<any>({
    view: 'view-dm-encrypt', key: 'encrypt', title: 'Digital Encrypt Systems', rows: () => recRows('encrypt'), max: 32, min: 1,
    make: (rows) => ({ name: dmUniqueName('Encrypt ', rows.map((r) => r.name)), type: rows[0]?.type ?? 4, encKey: '0'.repeat(64), encId: rows.length + 1 }),
    dirty: () => { recDirty.encrypt = true; },
    cols: [{ h: 'Name', cell: (r, i) => dmIn('name', i, r.name, 10, 120) }, { h: 'Type', cell: (r, i) => dmSelC('type', i, Number(r.type), types) },
      { h: 'Encryption', cell: (r, i) => dmIn('encKey', i, r.encKey, 64, 470).replace('<input', '<input style="font-family:monospace" ') }, { h: 'Encryption ID', cell: (_r, i) => String(i + 1) }],   // OEM: the ID is the row number
    remap: (m) => { for (const c of channels as any[]) c.dmEncId = dmMap1(m, c.dmEncId ?? 0); channelsDirty = true; },
    bind: (root) => dmBindInline<any>(root, () => recRows('encrypt'), (r, k, el) => {
      if (k === 'encKey') { const raw = el.value; const v = /[^0-9a-fA-F]/.test(raw) ? oemAesToHex(raw).toUpperCase() : raw.toUpperCase(); r.encKey = v; el.value = v; }
      else if (k === 'type') r.type = Number(el.value); else r.name = el.value.slice(0, 10); }, () => { recDirty.encrypt = true; }),
    csv: { file: 'Digital Encrypt Systems.csv', header: 'No.,Name,Type,Key Value,Encryption ID', row: (r, i) => [i + 1, r.name, dmLabel(types, Number(r.type)), r.encKey, i + 1],
      parse: (f, i) => ({ name: (f[1] ?? '').slice(0, 10), type: types.find((x) => x[1] === f[2])?.[0] ?? 4, encKey: (f[3] ?? '').replace(/[^0-9a-fA-F]/g, '').toUpperCase(), encId: i + 1 }) },
  });
}
function renderDM32AnalogContacts() {
  dmListPage<any>({
    view: 'view-dm-analogcontacts', key: 'analogContacts', title: 'Analog Contacts', rows: () => recRows('analogContacts'), max: 64, min: 1,
    make: (rows) => { const n = dmUniqueNum(rows.map((r) => Number(/^AContacts (\d+)$/.exec(r.name)?.[1] ?? 0))); return { name: `AContacts ${n}`, number: String(n) }; },
    dirty: () => { recDirty.analogContacts = true; },
    cols: [{ h: 'Name', cell: (r, i) => dmIn('name', i, r.name, 12, 180) }, { h: 'ID', cell: (r, i) => dmIn('number', i, r.number, 16, 160) }],
    bind: (root) => dmBindInline<any>(root, () => recRows('analogContacts'), (r, k, el) => { r[k] = el.value; }, () => { recDirty.analogContacts = true; }),
    csv: { file: 'Analog Contacts.csv', header: 'No.,Analog Contacts,ID', row: (r, i) => [i + 1, r.name, r.number], parse: (f) => ({ name: (f[1] ?? '').slice(0, 12), number: (f[2] ?? '').trim() }) },
  });
}
function renderDM32RoamZones() {
  const rcName = (n: number) => dm32RoamChannels[n - 1]?.name ?? `Roam CH ${n}`;
  const mem = (r: any) => String(r.channels ?? '').split(',').map((x) => parseInt(x, 10)).filter((x) => x > 0);
  dmListPage<any>({
    view: 'view-dm-roamzone', key: 'roamZone', title: 'Roaming Zone', rows: () => recRows('roamZone'), max: 64, min: 1,
    make: (rows) => ({ name: dmUniqueName('Roam Zone ', rows.map((r) => r.name)), channels: dm32RoamChannels.length ? '1' : '' }),
    dirty: () => { recDirty.roamZone = true; },
    cols: [{ h: 'Name', cell: (r) => esc(r.name) }, { h: 'Channel Numbers', cell: (r) => String(mem(r).length) }],
    remap: (m) => { const v = Number(v1Settings.roamZoneSel ?? 1); const n = dmMap1(m, v); if (n !== v) { v1Settings.roamZoneSel = n || 1; settingsDirty = true; } },
    dialog: (i) => dmDialog({ title: (k) => `Roaming Zone ${k + 1}`, count: () => recRows('roamZone').length, width: 720,
      body: (k) => `<div class="frow"><label style="width:110px">Zone Name</label><input id="drzName" maxlength="16" value="${esc(recRows('roamZone')[k].name)}"></div>${dmDualHtml('rz', 'Available Channel', 'Zone Channel Member')}`,
      wire: (root, k) => { (root as any)._mem = mem(recRows('roamZone')[k]); dmDualWire(root, 'rz', dm32RoamChannels.map((c, j) => [j + 1, `${j + 1}  ${c.name}`]), (root as any)._mem, 16); },
      commit: (root, k) => { const r = recRows('roamZone')[k]; r.name = (root.querySelector<HTMLInputElement>('#drzName')!.value || r.name).slice(0, 16); r.channels = ((root as any)._mem as number[]).join(','); recDirty.roamZone = true; },
      after: () => renderDM32RoamZones() }, i),
    csv: { file: 'Roaming Zone.csv', header: 'No.,Zone Name,Channel Members', row: (r, i) => [i + 1, r.name, mem(r).map(rcName).join('|')],
      parse: (f) => ({ name: (f[1] ?? '').slice(0, 16), channels: (f[2] ?? '').split('|').filter(Boolean).map((n) => dm32RoamChannels.findIndex((c) => c.name === n) + 1).filter((n) => n > 0).slice(0, 16).join(',') }) },
    side: () => `<div id="dmRoamCfgSide"></div>`,
    bindSide: (root) => { const s = root.querySelector('#dmRoamCfgSide'); const cfg = document.getElementById('dmRoamCfg'); if (s && cfg) { s.appendChild(cfg); cfg.hidden = false; renderDM32RoamCfg(); } },
  });
}
function renderDM32RoamChannels() {
  dmListPage<any>({
    view: 'view-dm-roamchan', key: 'roamChan', title: 'Roaming Channel', rows: () => dm32RoamChannels, max: 150, min: 1,
    make: (rows) => ({ name: dmUniqueName('Roam CH ', rows.map((r) => r.name)), rxMHz: 400, txMHz: 410, colorCode: 0, slot2: false }),
    dirty: () => { roamChannelsDirty = true; },
    cols: [{ h: 'Name', cell: (r, i) => dmIn('name', i, r.name, 16, 140) }, { h: 'RX Frequency', cell: (r, i) => dmNum('rxMHz', i, r.rxMHz, 0, 999, 110, '0.00001') },
      { h: 'TX Frequency', cell: (r, i) => dmNum('txMHz', i, r.txMHz, 0, 999, 110, '0.00001') }, { h: 'Color Code', cell: (r, i) => dmNum('colorCode', i, r.colorCode, 0, 15, 60) },
      { h: 'Time Slot', cell: (r, i) => dmSelC('slot2', i, r.slot2 ? 1 : 0, [[0, 'Slot 1'], [1, 'Slot 2']]) }],
    remap: (m) => { for (const z of recRows('roamZone')) z.channels = String(z.channels ?? '').split(',').map((x) => parseInt(x, 10)).filter((x) => x > 0).map((n) => dmMap1(m, n)).filter((n) => n > 0).join(','); recDirty.roamZone = true; },
    bind: (root) => dmBindInline<any>(root, () => dm32RoamChannels, (r, k, el) => { if (k === 'name') r.name = el.value.slice(0, 16); else if (k === 'slot2') r.slot2 = el.value === '1'; else r[k] = parseFloat(el.value) || 0; }, () => { roamChannelsDirty = true; }),
    csv: { file: 'Roaming Channel.csv', header: 'No.,Channel Name,RX Frequency,TX Frequency,Color Code,Time Slot', row: (r, i) => [i + 1, r.name, Number(r.rxMHz).toFixed(5), Number(r.txMHz).toFixed(5), r.colorCode, r.slot2 ? 1 : 0],
      parse: (f) => ({ name: (f[1] ?? '').slice(0, 16), rxMHz: parseFloat(f[2]) || 400, txMHz: parseFloat(f[3]) || 410, colorCode: Math.min(15, parseInt(f[4], 10) || 0), slot2: f[5] === '1' }) },
  });
}

$('dmDlgOk').onclick = () => dmDlgStep(0); $('dmDlgCancel').onclick = () => dmDlgClose(); $('dmDlgX').onclick = () => dmDlgClose();
$('dmDlgPrev').onclick = () => dmDlgStep(-1); $('dmDlgNext').onclick = () => dmDlgStep(1);

// ---------- Radio Information (OEM: Serial Number / Hardware Version / Firmware Version, read-only) ----------
let dm32RadioInfoHtml = ['Serial Number', 'Hardware Version', 'Firmware Version'].map((l) => `<div class="frow"><label style="display:inline-block;width:150px">${l}</label><input type="text" readonly value="" style="width:160px"></div>`).join('');
function renderDM32Info() { const own = dmOwn('view-info'); if (own) own.innerHTML = `<div class="sechead"><h2>Radio Information</h2></div><div class="card" style="max-width:420px">${dm32RadioInfoHtml}</div>`; }

// ---------- One Key Operation (OEM: Analog Call ×4 · One Touch Call ×5 · Fun+0…9, dependent cells + OEM greying) ----------
const OK_ANALOG_TYPE: [number, string][] = [[0, 'Off'], [1, 'DTMF Encode'], [2, 'Two Tone Encode'], [3, 'Five Tone Special Call']];
const OK_WAY: [number, string][] = [[0, 'Off'], [1, 'Analog'], [2, 'Digital']];
const OK_DIG: [number, string][] = [[0, 'Off'], [2, 'Group'], [3, 'Message']];   // OEM list (stored 0 / 2 / 3)
const OK_MENU: [number, string][] = [[0, 'Off'], [1, 'SMS'], [2, 'New SMS'], [3, 'Shortcut Text'], [4, 'Inbox'], [5, 'Outbox'], [6, 'Contact List'], [7, 'Manual Dial'], [8, 'Call Log'], [9, 'Sent Call'], [10, 'Answered Call'], [11, 'Missed Call'], [12, 'Zone'], [13, 'Radio Setting']];
function dm32OkTgOptions(): [number, string][] { return [[0, 'Off'], ...dm32SortedContactIdx().map((ix, k) => [k + 1, (contacts[ix] as any).alias] as [number, string])]; }
function dm32OkObjOptions(way: number): [number, string][] { return way === 1 ? [[0, 'Off'], [1, 'Analog Call 1'], [2, 'Analog Call 2'], [3, 'Analog Call 3'], [4, 'Analog Call 4']] : dm32OkTgOptions(); }
function dm32OkCallIdOptions(type: number): [number, string][] {
  const rows = type === 1 ? recRows('dtmfEncode').map((r: any) => String(r.code ?? r.number ?? r.encode ?? '')) : type === 2 ? recRows('twoTone').map((r: any) => r.name) : type === 3 ? recRows('ftSpecialCall').map((r: any) => r.name) : [];
  return [[0, 'Off'], ...rows.map((t, k) => [k + 1, `${k + 1}:${t ?? ''}`] as [number, string])];
}
function renderDM32OneKey() {
  const own = dmOwn('view-dm-onekey'); if (!own) return;
  const A = recRows('okAnalog'), T = recRows('okTouch'), F = recRows('okFun');
  const sel = (g: string, i: number, k: string, v: number, opts: [number, string][], on: boolean) => `<td><select data-ok="${g}" data-oi="${i}" data-ok-k="${k}"${on ? '' : ' disabled'}>${opts.map(([o, l]) => `<option value="${o}"${o === Number(v ?? 0) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></td>`;
  const tgPos = (r: any) => (r._tg ? dm32SortedContactIdx().findIndex((ix) => contacts[ix] === r._tg) + 1 : Number(r.callObject) || 0);
  own.innerHTML = `<div class="sechead"><h2>One Key Operation</h2></div>
    <table class="grid dmgrid"><thead><tr><th>No.</th><th>Call Type</th><th>Call ID</th></tr></thead><tbody>${A.map((r: any, i) => `<tr><td>Analog Call ${i + 1}</td>${sel('a', i, 'callType', r.callType, OK_ANALOG_TYPE, true)}${sel('a', i, 'callId', r.callId, dm32OkCallIdOptions(Number(r.callType)), Number(r.callType) > 0)}</tr>`).join('')}</tbody></table>
    <table class="grid dmgrid" style="margin-top:14px"><thead><tr><th>No.</th><th>Call Type</th><th>Call Object</th><th>Digital Call Type</th><th>SMS</th></tr></thead><tbody>${T.map((r: any, i) => { const ct = Number(r.callType), obj = ct === 2 ? tgPos(r) : Number(r.callObject) || 0, dg = Number(r.digitalCallType) || 0;
      return `<tr><td>One Touch Call ${i + 1}</td>${sel('t', i, 'callType', ct, OK_WAY, true)}${sel('t', i, 'callObject', obj, dm32OkObjOptions(ct), ct > 0)}${sel('t', i, 'digitalCallType', dg, OK_DIG, ct === 2 && obj > 0)}${sel('t', i, 'sms', r.sms, [[0, 'Off'], ...quickText.map((q, k) => [k + 1, q.text] as [number, string])], ct === 2 && dg === 3)}</tr>`; }).join('')}</tbody></table>
    <table class="grid dmgrid" style="margin-top:14px"><thead><tr><th>Fun+Number</th><th>Operate Mode</th><th>Menu Select</th><th>Call Way</th><th>Call Object</th><th>Digital Call Type</th><th>SMS</th></tr></thead><tbody>${F.map((r: any, i) => { const op = Number(r.operateMode), way = Number(r.callWay), obj = way === 2 ? tgPos(r) : Number(r.callObject) || 0, dg = Number(r.digitalCallType) || 0;
      return `<tr><td>Fun+${i}</td>${sel('f', i, 'operateMode', op, [[0, 'Call'], [1, 'Menu']], true)}${sel('f', i, 'menuSelect', r.menuSelect, OK_MENU, op === 1)}${sel('f', i, 'callWay', way, OK_WAY, op === 0)}${sel('f', i, 'callObject', obj, dm32OkObjOptions(way), op === 0 && way > 0)}${sel('f', i, 'digitalCallType', dg, OK_DIG, op === 0 && way === 2 && obj > 0)}${sel('f', i, 'sms', r.sms, [[0, 'Off'], ...quickText.map((q, k) => [k + 1, q.text] as [number, string])], op === 0 && way === 2 && dg === 3)}</tr>`; }).join('')}</tbody></table>`;
  own.querySelectorAll<HTMLSelectElement>('select[data-ok]').forEach((el) => el.addEventListener('change', () => {
    const g = el.dataset.ok!, i = Number(el.dataset.oi), k = el.dataset.okK!, v = Number(el.value);
    const rows = g === 'a' ? A : g === 't' ? T : F; const r: any = rows[i];
    r[k] = v;
    if (k === 'callType' || k === 'callWay') { r.callObject = 0; r._tg = undefined; r.digitalCallType = 0; r.sms = 0; if (g === 'a') r.callId = 0; }   // OEM resets the dependent cells
    if (k === 'operateMode') { r.menuSelect = 0; r.callWay = 0; r.callObject = 0; r._tg = undefined; r.digitalCallType = 0; r.sms = 0; }
    if (k === 'callObject') { const digital = (g === 't' ? Number(r.callType) : Number(r.callWay)) === 2; r._tg = digital && v > 0 ? contacts[dm32SortedContactIdx()[v - 1]] : undefined; if (!v) { r.digitalCallType = 0; r.sms = 0; } }
    if (k === 'digitalCallType' && v !== 3) r.sms = 0;
    recDirty[g === 'a' ? 'okAnalog' : g === 't' ? 'okTouch' : 'okFun'] = true; renderDM32OneKey();
  }));
}


// ---- Anytone structural keys (2026-12-21): items keep their radio slot as `_k`; new items get a key ≥ 100000 ----
let anyNextKey = 100000;
function anyKey(o: any): number { if (o._k == null) o._k = anyNextKey++; return o._k; }
/** Channel list op that keeps zone / scan-list members pointing at the same channels (by identity), like the OEM. */
function anyChannelOp(fn: () => void): void {
  const zr = zones.map((z: any) => (z.channels as number[]).map((n) => channels[n - 1]));
  const sr = scans.map((s: any) => (s.channels as number[]).map((n) => channels[n - 1]));
  fn();
  zones.forEach((z: any, i) => { z.channels = zr[i].map((o) => channels.indexOf(o) + 1).filter((n) => n > 0); });
  scans.forEach((s: any, i) => { s.channels = sr[i].map((o) => channels.indexOf(o) + 1).filter((n) => n > 0); });
  channelsDirty = zonesDirty = scansDirty = true; renderZones(); renderScans();
}
/** Contact list op that keeps talk-group list members on the same contacts (by identity). */
function anyContactOp(fn: () => void): void {
  const gr = rxGroups.map((g: any) => (g.members as number[]).map((p) => contacts[p]));
  fn();
  rxGroups.forEach((g: any, i) => { g.members = gr[i].map((o) => contacts.indexOf(o)).filter((p) => p >= 0); });
  contactsDirty = rxGroupsDirty = true; channelsDirty = true; renderRxGroups();
}
/** After a write: adopt the radio's slots for every structural list (new items got slots, contacts were compacted). */
function anyAdoptRefreshed(r: any): void {
  if (!r) return;
  const chByOld = new Map<number, any>(); channels.forEach((c: any) => chByOld.set(c._k, c));
  anytoneBase = (r.channels ?? anytoneBase) as any; anyContacts = (r.contacts ?? anyContacts) as any; anyZones = (r.zones ?? anyZones) as any;
  anyRadioIds = (r.radioIds ?? anyRadioIds) as any; anyGroupLists = (r.groupLists ?? anyGroupLists) as any; anyScanLists = (r.scanLists ?? anyScanLists) as any;
  if (r.channels) (r.channels as any[]).forEach((b, i) => { if (channels[i]) { (channels[i] as any)._k = b.index; (channels[i] as any).txContact = b.contactIndex; (channels[i] as any).radioId = b.radioId; (channels[i] as any).rxGroupIndex = b.rxGroupIndex; (channels[i] as any).scanListIndex = b.scanListIndex; } });
  if (r.contacts) (r.contacts as any[]).forEach((b, i) => { if (contacts[i]) (contacts[i] as any)._k = b.index; });
  if (r.zones) (r.zones as any[]).forEach((b, i) => { if (zones[i]) (zones[i] as any)._k = b.index; });
  if (r.radioIds) (r.radioIds as any[]).forEach((b, i) => { if (radioIds[i]) (radioIds[i] as any)._k = b.index; });
  if (r.groupLists) (r.groupLists as any[]).forEach((b, i) => { if (rxGroups[i]) (rxGroups[i] as any)._k = b.index; });
  if (r.scanLists) (r.scanLists as any[]).forEach((b, i) => { if (scans[i]) (scans[i] as any)._k = b.index; });
  if (r.hotKeys) { anyHotKeys = (r.hotKeys as any[]).map((k) => ({ ...k })); renderAnyHotKey(); }
  void chByOld;
}


// ── Anytone D878 "Optional Setting" = 1:1 the OEM CPS 3.06 dialog: 17 tabs in OEM order (Work Mode … Volume/Audio), the OEM's
// labels and option lists (schema from main: buildAnytoneOemSchema). 5-tone tables show Frequency[Hz] / Period[10ms] like the
// OEM (period shown = raw × 10). Zone / zone-channel / offset / roaming-zone dropdowns list the codeplug's own items.
let anyOptTab = 'Work Mode';
const ANY_OPT_TABS = ['Work Mode', 'Vox/BT', 'STE', 'FM', 'Power Save', 'Key Function', 'Other', 'Digital Func', 'Alert Tone1', 'Power-on', 'Alert Tone', 'Display', 'GPS/Ranging', 'VFO Scan', 'Auto repeater', 'Record', 'Volume/Audio'];
function anyOptOptions(f: any): [number, string][] {
  const v = Number(typeof v1Settings[f.key] === 'boolean' ? (v1Settings[f.key] ? 1 : 0) : v1Settings[f.key] ?? 0);
  let o: [number, string][] = (f.options ?? []) as [number, string][];
  if (f.kind === 'anyzone') o = (zones as any[]).map((z, i) => [z._k ?? i, String(z.name || `Zone ${i + 1}`)] as [number, string]);
  else if (f.kind === 'anyzone1') o = (zones as any[]).map((z, i) => [(z._k ?? i) - 1, String(z.name || `Zone ${i + 1}`)] as [number, string]).filter(([c]) => c >= 0);   // OEM Priority Zone: stored slot − 1
  else if (f.kind === 'anyfmch') o = anyFmChannels.filter((x) => x > 0).map((_, i) => [i, String(i + 1)] as [number, string]);   // only existing FM channels (OEM)
  else if (f.kind === 'anyzonech') { const zk = Number(v1Settings[f.zoneKey] ?? 0); const z = (zones as any[]).find((x, i) => (x._k ?? i) === zk);
    o = ((z?.channels ?? []) as number[]).map((n, i) => [i, String(channels[n - 1]?.name ?? n)] as [number, string]); }
  else if (f.kind === 'anyoffset') o = [[255, 'Off'], ...anyOffsetFreqs.map((mhz, i) => [i, `${mhz.toFixed(5)}`] as [number, string])];
  else if (f.kind === 'anyroamzone') o = (anyRoamZone as any[]).map((z, i) => [z.index ?? i, String(z.name || `Roam Zone ${i + 1}`)] as [number, string]);
  if (!o.some(([c]) => c === v)) o = [...o, [v, String(v)]];   // never hide a stored value the list doesn't name
  return o;
}
function anyTone5(f: any): string {
  const steps = String(v1Settings[f.key] ?? '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.split(':').map((n) => parseInt(n, 10) || 0));
  const rows = ['First Tone', 'Second Tone', 'Third Tone', 'Fourth Tone', 'Fifth Tone'].map((nm, i) => { const [fr, du] = steps[i] ?? [0, 0];
    return `<tr><td>${nm}</td><td><input type="number" min="0" max="65535" data-tone="${f.key}:${i}:f" value="${fr}" style="width:80px"></td><td><input type="number" min="0" max="655350" step="10" data-tone="${f.key}:${i}:d" value="${du * 10}" style="width:80px"></td></tr>`; }).join('');
  return `<fieldset><legend>${esc(f.frame ?? f.label)}</legend><table class="grid" style="width:auto"><thead><tr><th></th><th>Frequency[Hz]</th><th>Period[10ms]</th></tr></thead><tbody>${rows}</tbody></table></fieldset>`;
}
function renderAnyOptional(): void {
  const host = document.getElementById('view-settings'); if (!host) return;
  const fields = (v1SettingsSchema as any[]).filter((f) => f.screen === 'anyopt' && f.group === anyOptTab);
  const ctl = (f: any): string => {
    if (f.kind === 'tone5') return '';
    if (f.kind === 'ascii') return `<input data-skey="${f.key}" maxlength="${f.len ?? 16}" value="${esc(String(v1Settings[f.key] ?? ''))}" style="width:180px">`;
    if (f.kind === 'freqle') return `<input data-skey="${f.key}" type="number" step="0.00001" value="${Number(v1Settings[f.key] ?? 0).toFixed(5)}" style="width:120px">`;
    const cur = Number(typeof v1Settings[f.key] === 'boolean' ? (v1Settings[f.key] ? 1 : 0) : v1Settings[f.key] ?? 0);
    return `<select data-skey="${f.key}"${f.disabled ? ' disabled' : ''}>${anyOptOptions(f).map(([c, n]) => `<option value="${c}"${c === cur ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  };
  const plain = fields.filter((f) => f.kind !== 'tone5'); const tones = fields.filter((f) => f.kind === 'tone5');
  host.innerHTML = `<h2 style="margin-top:0">Optional Setting <span class="muted" style="font-weight:400;font-size:13px">— ${esc(settingsRadioLabel)}</span></h2>
    <div class="anyopt-tabs" style="display:flex;flex-wrap:wrap;gap:2px;margin-bottom:8px">${ANY_OPT_TABS.filter((t) => (v1SettingsSchema as any[]).some((f) => f.screen === 'anyopt' && f.group === t)).map((t) => `<button class="${t === anyOptTab ? 'primary' : ''}" data-anytab="${esc(t)}" style="padding:3px 10px">${esc(t)}</button>`).join('')}</div>
    <fieldset><legend>${esc(anyOptTab)}</legend>${((): string => {   // the OEM lays some tabs out as two independent columns (col 2 = right)
      const L = plain.filter((f) => f.col !== 2), R = plain.filter((f) => f.col === 2);
      const stack = (fs: any[]) => `<div class="form4" style="grid-template-columns:max-content 1fr">${fs.map((f) => `<label>${esc(f.label)}</label>${ctl(f)}`).join('')}</div>`;
      return R.length ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;align-items:start">${stack(L)}${stack(R)}</div>` : `<div class="form4">${plain.map((f) => `<label>${esc(f.label)}</label>${ctl(f)}`).join('')}</div>`; })()}</fieldset>
    ${tones.map(anyTone5).join('')}`;
  host.querySelectorAll<HTMLButtonElement>('[data-anytab]').forEach((b) => b.onclick = () => { anyOptTab = b.dataset.anytab!; renderAnyOptional(); });
  wireSettingInputs(host);
  host.querySelectorAll<HTMLSelectElement>('select[data-skey]').forEach((el) => el.addEventListener('change', () => { if ((v1SettingsSchema as any[]).some((f) => f.zoneKey === el.dataset.skey)) renderAnyOptional(); }));
  host.querySelectorAll<HTMLInputElement>('[data-tone]').forEach((el) => el.addEventListener('change', () => {
    const [key] = el.dataset.tone!.split(':');
    const steps = [0, 1, 2, 3, 4].map((i) => { const fr = (host.querySelector(`[data-tone="${key}:${i}:f"]`) as HTMLInputElement).value; const du = Math.round(Number((host.querySelector(`[data-tone="${key}:${i}:d"]`) as HTMLInputElement).value) / 10);
      return `${parseInt(fr, 10) || 0}:${du || 0}`; });
    v1Settings[key] = steps.join(', '); settingsDirty = true;
  }));
}


// RULE (settings up front): selecting the D878 / GD-AT10G shows the OEM Optional Setting tabs before any Read (controls empty).
async function loadAnytoneSchemaOnly(gd: boolean): Promise<void> {
  try { const r = await window.radio.anytoneSchema(gd); if (!r?.ok || channels.length) return;
    v1SettingsSchema = r.settingsSchema as V1SettingField[]; v1Settings = {}; settingsRadioLabel = RADIO_NAMES[currentRadioModel()] ?? 'Anytone'; renderV1Settings(); } catch { /* main too old */ }
}


// ── D878 OEM pages added 2026-12-21: Master Id, GPS Roaming, Local Information (read-only, as in the OEM), Digital Contact List / Friends List
let anyMasterId: any = { id: 0, used: false, name: '' }, anyMasterIdDirty = false;
let anyGpsRoam: any[] = Array.from({ length: 32 }, () => ({ on: false, zone: 0xff, latDeg: 0, latMin: 0, latMark: 0, south: false, lonDeg: 0, lonMin: 0, lonMark: 0, west: false, radius: 0 })), anyGpsRoamDirty = false;
let anyLocalInfo: any = { producedDate: '', description: '' };
// ---- Digital Contact List (DMR-ID user database) + Friends List — format = the OEM's own writes (src/codeplug/anytone_userdb.ts) ----
let anyUserDb: any[] = []; let anyUserDbLoaded = false; let anyUserDbDirty = false; let anyUdbQuery = ''; let anyFrSearch: any[] = [];
const UDB_CT: [number, string][] = [[0, 'Private Call'], [1, 'Group Call'], [2, 'All Call']];
const UDB_ALERT: [number, string][] = [[0, 'None'], [1, 'Ring'], [2, 'Online Alert']];
async function anyUdbRead(): Promise<void> {
  setStatus('idle', 'reading the Digital Contact List…'); const r = await window.radio.readAnytoneUserDb();
  if (!r.ok) { setStatus('bad', 'Digital Contact List: ' + (r.error ?? '')); return; }
  anyUserDb = (r.users ?? []).map((u: any) => ({ ...u })); anyUserDbLoaded = true; anyUserDbDirty = false;
  setStatus('ok', `read ${anyUserDb.length.toLocaleString()} digital contacts`); rerenderCurrentUdb();
}
async function anyUdbWrite(): Promise<void> {
  if (!anyUserDbLoaded && !anyUserDb.length) { setStatus('bad', 'read or import the Digital Contact List first'); return; }
  if (!confirm(`Write the Digital Contact List (${anyUserDb.length.toLocaleString()} contacts, ${anyUserDb.filter((u) => u.friend).length} friends) to the radio?\n\nThis replaces the radio's whole Digital Contact List.`)) return;
  setStatus('idle', 'writing the Digital Contact List…'); const r = await window.radio.writeAnytoneUserDb(anyUserDb);
  if (!r.ok) { setStatus('bad', 'Digital Contact List write: ' + (r.error ?? '')); return; }
  anyUserDbDirty = false; setStatus('ok', `wrote ${anyUserDb.length.toLocaleString()} digital contacts ✓`);
}
function rerenderCurrentUdb(): void { const host = document.getElementById('anyNewHost') ?? document.querySelector('.anyudb-host')?.parentElement; const v = document.querySelector('.anyudb-host') as HTMLElement | null; if (v) renderAnyUserDb(v.parentElement as HTMLElement, v.dataset.friends === '1'); void host; }
function anyUdbFromCsv(text: string): any[] {
  const rows = parseCsv(text); if (!rows.length) return []; const h = rows[0].map((x) => x.trim().toLowerCase());
  const col = (...names: string[]) => h.findIndex((x) => names.includes(x));
  const ci = { id: col('radio id', 'tg/dmr id', 'dmr id', 'radio_id'), cs: col('callsign', 'call sign'), name: col('name', 'first_name'), city: col('city'), state: col('state', 'state/prov'), country: col('country'), rem: col('remarks', 'remark'), ct: col('call type'), al: col('call alert') };
  const g = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
  return rows.slice(1).filter((r) => Number(g(r, ci.id)) > 0).map((r) => { const ct = g(r, ci.ct).toLowerCase(); const al = g(r, ci.al).toLowerCase();
    return { id: Number(g(r, ci.id)), callsign: g(r, ci.cs), name: g(r, ci.name), city: g(r, ci.city), state: g(r, ci.state), country: g(r, ci.country), remarks: g(r, ci.rem),
      callType: ct.startsWith('group') ? 1 : ct.startsWith('all') ? 2 : 0, alert: al.startsWith('ring') ? 1 : al.startsWith('online') ? 2 : 0, friend: false }; });
}
function renderAnyUserDb(host: HTMLElement, friends: boolean): void {
  const btns = `<div class="frow" style="gap:8px;margin-bottom:8px;flex-wrap:wrap"><button id="udb-read">⬇ Read From Radio</button><button id="udb-write"${anyUserDb.length ? '' : ' disabled'}>⬆ Write To Radio</button>
    ${friends ? '' : '<button id="udb-import">Import CSV…</button><button id="udb-export"' + (anyUserDb.length ? '' : ' disabled') + '>Export CSV</button><input id="udb-file" type="file" accept=".csv,text/csv" hidden>'}
    <span class="muted" style="font-size:12px">${anyUserDb.length.toLocaleString()} contacts${anyUserDbDirty ? ' · edited (not written)' : ''}</span></div>`;
  if (friends) {
    const fr = anyUserDb.map((u, i) => [u, i] as [any, number]).filter(([u]) => u.friend);
    host.innerHTML = `<div class="anyudb-host" data-friends="1"><h2 style="margin-top:0">Friends List</h2>${btns}
      <div style="display:grid;grid-template-columns:minmax(280px,360px) 1fr;gap:16px;align-items:start">
        <fieldset class="v1-oem-grp"><legend>Available contacts</legend><div class="form4" style="grid-template-columns:auto auto">
          <label>DMR ID</label><input id="fr-id" style="width:140px"><label>Name</label><input id="fr-name" style="width:140px"><label>Call Sign</label><input id="fr-cs" style="width:140px"></div>
          <button id="fr-search" style="margin:6px 0"${anyUserDb.length ? '' : ' disabled'}>Search</button>
          <div style="max-height:260px;overflow:auto">${anyFrSearch.slice(0, 50).map((i) => { const u = anyUserDb[i]; return `<div class="frow" style="gap:6px"><input type="checkbox" data-frpick="${i}"> No.:${i + 1} · ${u.id} · ${esc(u.name)} · ${esc(u.callsign)}</div>`; }).join('') || '<span class="muted" style="font-size:12px">Search the Digital Contact List.</span>'}</div>
          <button id="fr-add" style="margin-top:6px"${anyFrSearch.length ? '' : ' disabled'}>Add</button></fieldset>
        <fieldset class="v1-oem-grp"><legend>Friend Members</legend><table class="grid"><thead><tr><th></th><th>No.</th><th>Name</th><th>TG/DMR ID</th><th>Callsign</th></tr></thead><tbody>
          ${fr.map(([u, i]) => `<tr><td><input type="checkbox" data-frdel="${i}"></td><td>${i + 1}</td><td>${esc(u.name)}</td><td>${u.id}</td><td>${esc(u.callsign)}</td></tr>`).join('') || '<tr><td colspan="5" class="placeholder">No friends.</td></tr>'}</tbody></table>
          <button id="fr-del" style="margin-top:6px"${fr.length ? '' : ' disabled'}>Del</button></fieldset></div>
      <p class="muted" style="font-size:12px">If a friend is on the list, the radio beeps when the friend is online in the same Talk Group. Friends are stored in the Digital Contact List — Write To Radio writes it.</p></div>`;
    (host.querySelector('#fr-search') as HTMLButtonElement | null)?.addEventListener('click', () => {
      const id = (host.querySelector('#fr-id') as HTMLInputElement).value.trim(), nm = (host.querySelector('#fr-name') as HTMLInputElement).value.trim().toLowerCase(), cs = (host.querySelector('#fr-cs') as HTMLInputElement).value.trim().toLowerCase();
      anyFrSearch = anyUserDb.map((u, i) => [u, i] as [any, number]).filter(([u]) => (!id || String(u.id).includes(id)) && (!nm || u.name.toLowerCase().includes(nm)) && (!cs || u.callsign.toLowerCase().includes(cs)) && (id || nm || cs) && !u.friend).map(([, i]) => i);
      renderAnyUserDb(host, true); });
    host.querySelector('#fr-add')?.addEventListener('click', () => { host.querySelectorAll<HTMLInputElement>('[data-frpick]:checked').forEach((c) => { anyUserDb[Number(c.dataset.frpick)].friend = true; anyUserDbDirty = true; }); anyFrSearch = []; renderAnyUserDb(host, true); });
    host.querySelector('#fr-del')?.addEventListener('click', () => { host.querySelectorAll<HTMLInputElement>('[data-frdel]:checked').forEach((c) => { anyUserDb[Number(c.dataset.frdel)].friend = false; anyUserDbDirty = true; }); renderAnyUserDb(host, true); });
  } else {
    const q = anyUdbQuery.toLowerCase();
    const hits = anyUserDb.map((u, i) => [u, i] as [any, number]).filter(([u]) => !q || String(u.id).includes(q) || u.name.toLowerCase().includes(q) || u.callsign.toLowerCase().includes(q) || u.city.toLowerCase().includes(q));
    const shown = hits.slice(0, 500);
    const sel = (i: number, f: string, o: [number, string][], v: number) => `<select class="cell-in" data-ui="${i}" data-uf="${f}">${o.map(([c, l]) => `<option value="${c}"${c === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
    const inp = (i: number, f: string, v: string, n: number, w = 110) => `<input class="cell-in" data-ui="${i}" data-uf="${f}" value="${esc(v ?? '')}" maxlength="${n}" style="width:${w}px">`;
    host.innerHTML = `<div class="anyudb-host" data-friends="0"><h2 style="margin-top:0">Digital Contact List</h2>${btns}
      <div class="frow" style="gap:8px;margin-bottom:6px"><input id="udb-q" type="search" placeholder="Search ID / name / callsign / city" value="${esc(anyUdbQuery)}" style="width:280px">
      <span class="muted" style="font-size:12px">${hits.length > shown.length ? `showing the first ${shown.length} of ${hits.length.toLocaleString()} — search to narrow` : `${hits.length.toLocaleString()} shown`}</span></div>
      <div class="gridwrap" style="max-height:calc(100vh - 300px)"><table class="grid"><thead><tr><th>No.</th><th>TG/DMR ID</th><th>Call Alert</th><th>Name</th><th>City</th><th>Call Type</th><th>Callsign</th><th>State/Prov</th><th>Country</th><th>Remarks</th></tr></thead><tbody>
      ${shown.map(([u, i]) => `<tr><td>${i + 1}</td><td><input class="cell-in" type="number" min="1" max="16777215" data-ui="${i}" data-uf="id" value="${u.id}" style="width:100px"></td><td>${sel(i, 'alert', UDB_ALERT, u.alert)}</td><td>${inp(i, 'name', u.name, 16, 140)}</td><td>${inp(i, 'city', u.city, 15)}</td><td>${sel(i, 'callType', UDB_CT, u.callType)}</td><td>${inp(i, 'callsign', u.callsign, 8, 90)}</td><td>${inp(i, 'state', u.state, 16)}</td><td>${inp(i, 'country', u.country, 16)}</td><td>${inp(i, 'remarks', u.remarks, 16)}</td></tr>`).join('')
        || '<tr><td colspan="10" class="placeholder">Read the Digital Contact List from the radio, or import a CSV (OEM or radioid.net format).</td></tr>'}</tbody></table></div></div>`;
    const qi = host.querySelector('#udb-q') as HTMLInputElement | null; if (qi) qi.oninput = () => { anyUdbQuery = qi.value; renderAnyUserDb(host, false); const n = host.querySelector('#udb-q') as HTMLInputElement; n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    host.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-ui]').forEach((el) => el.addEventListener('change', () => { const u = anyUserDb[Number(el.dataset.ui)]; const f = el.dataset.uf!; u[f] = (f === 'id' || f === 'alert' || f === 'callType') ? Number(el.value) : el.value; anyUserDbDirty = true; }));
    host.querySelector('#udb-import')?.addEventListener('click', () => (host.querySelector('#udb-file') as HTMLInputElement).click());
    host.querySelector('#udb-file')?.addEventListener('change', async (e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return; const list = anyUdbFromCsv(await f.text());
      if (!list.length) { setStatus('bad', 'no contacts found in that CSV'); return; } anyUserDb = list.slice(0, currentRadioModel() === 'gdat10g' ? 200000 : 500000); /* GD CPS lists 1–200000; D878 500000 */ anyUserDbDirty = true; setStatus('ok', `imported ${anyUserDb.length.toLocaleString()} digital contacts — ⬆ Write To Radio to send them`); renderAnyUserDb(host, false); });
    host.querySelector('#udb-export')?.addEventListener('click', () => {
      const lines = ['"No.","Radio ID","Callsign","Name","City","State","Country","Remarks","Call Type","Call Alert"'].concat(anyUserDb.map((u, i) => [String(i + 1), String(u.id), u.callsign, u.name, u.city, u.state, u.country, u.remarks, UDB_CT.find(([c]) => c === u.callType)?.[1] ?? 'Private Call', UDB_ALERT.find(([c]) => c === u.alert)?.[1] ?? 'None'].map((x) => '"' + String(x).replace(/"/g, '""') + '"').join(',')));
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv' })); a.download = 'DigitalContactList.CSV'; a.click(); URL.revokeObjectURL(a.href); });
  }
  host.querySelector('#udb-read')?.addEventListener('click', () => { void anyUdbRead(); });
  host.querySelector('#udb-write')?.addEventListener('click', () => { void anyUdbWrite(); });
}
function renderAnyNewPage(view: string): void {
  const host = document.getElementById('view-' + view); if (!host) return;
  const ro = (v: string) => `<input value="${esc(v)}" readonly style="width:240px">`;
  if (view === 'anyMasterId') {
    host.innerHTML = `<h2 style="margin-top:0">Master Id</h2><fieldset><legend>Mastid ID Edit</legend><div class="form4" style="grid-template-columns:max-content 1fr">
      <label>Mastid ID</label><input id="amId" type="number" min="0" max="16776415" value="${Number(anyMasterId.id) || 0}" style="width:160px">
      <label>Mastid ID Name</label><input id="amName" maxlength="16" value="${esc(anyMasterId.name ?? '')}" style="width:220px">
      <label></label><label style="justify-self:start;display:flex;gap:6px;align-items:center"><input id="amUsed" type="checkbox"${anyMasterId.used ? ' checked' : ''}> Used</label></div></fieldset>`;
    const upd = () => { anyMasterId = { id: Number(($('amId') as HTMLInputElement).value) || 0, name: ($('amName') as HTMLInputElement).value, used: ($('amUsed') as HTMLInputElement).checked }; anyMasterIdDirty = true; };
    ['amId', 'amName', 'amUsed'].forEach((id) => $(id).addEventListener('change', upd));
  } else if (view === 'anyGpsRoam') {
    const zopt = (v: number) => `<option value="255"${v === 255 ? ' selected' : ''}>Off</option>` + (zones as any[]).map((z, i) => { const k = z._k ?? i; return `<option value="${k}"${k === v ? ' selected' : ''}>${esc(z.name || 'Zone ' + (i + 1))}</option>`; }).join('');
    const num = (i: number, f: string, max: number, w = 56) => `<input type="number" min="0" max="${max}" data-gr="${i}:${f}" value="${anyGpsRoam[i][f]}" style="width:${w}px">`;
    host.innerHTML = `<h2 style="margin-top:0">GPS Roaming</h2><div class="gridwrap"><table class="grid"><thead><tr><th>No.</th><th>OnOff</th><th>Zone</th><th>Latitude Degree</th><th>Latitude Minute</th><th>LatiMinMark</th><th>North or South</th><th>Longtitude Degree</th><th>Longtitude Minute</th><th>LongiMinMark</th><th>East or West</th><th>Radius(Meter)</th></tr></thead><tbody>${anyGpsRoam.map((g, i) => `<tr>
      <td class="num">${i + 1}</td><td><select data-gr="${i}:on"><option value="0"${g.on ? '' : ' selected'}>off</option><option value="1"${g.on ? ' selected' : ''}>on</option></select></td><td><select data-gr="${i}:zone">${zopt(g.zone)}</select></td>
      <td>${num(i, 'latDeg', 90)}</td><td>${num(i, 'latMin', 59)}</td><td>${num(i, 'latMark', 99)}</td><td><select data-gr="${i}:south"><option value="0"${g.south ? '' : ' selected'}>N</option><option value="1"${g.south ? ' selected' : ''}>S</option></select></td>
      <td>${num(i, 'lonDeg', 180)}</td><td>${num(i, 'lonMin', 59)}</td><td>${num(i, 'lonMark', 99)}</td><td><select data-gr="${i}:west"><option value="0"${g.west ? '' : ' selected'}>E</option><option value="1"${g.west ? ' selected' : ''}>W</option></select></td>
      <td>${num(i, 'radius', 99999999, 90)}</td></tr>`).join('')}</tbody></table></div>`;
    host.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-gr]').forEach((el) => el.addEventListener('change', () => { const [i, f] = el.dataset.gr!.split(':'); const v = Number(el.value) || 0;
      anyGpsRoam[+i][f] = (f === 'on' || f === 'south' || f === 'west') ? v === 1 : v; anyGpsRoamDirty = true; }));
  } else if (view === 'anyLocalInfo') {
    const gdLi = currentRadioModel() === 'gdat10g';   // GD CPS v1.27 "Embedded Message": Area Code first, Radio Type AT10_G-UHF, one band, Serial @+0x30
    host.innerHTML = `<h2 style="margin-top:0">Local Information</h2><fieldset><legend>Embedded Message</legend><div class="form4" style="grid-template-columns:max-content 1fr">
      ${gdLi ? `<label>Area Code</label>${ro(anyLocalInfo.areaCode ?? '')}<label>Manufacture Code</label>${ro('')}<label>Radio Type</label>${ro('AT10_G-UHF')}`
        : `<label>Manufacture Code</label>${ro('')}<label>Area Code</label>${ro(anyLocalInfo.areaCode ?? '')}<label>Radio Type</label>${ro('D878UVII')}`}
      <label>Frequency</label><textarea readonly rows="3" style="width:240px">${gdLi ? 'UHF(400 - 480 MHz)' : 'UHF(400 - 480 MHz)\nVHF(136 - 174 MHz)'}</textarea>
      <label>Serial Number</label>${ro(gdLi ? (anyLocalInfo.serial ?? '') : '')}<label>Producted Date</label>${ro(anyLocalInfo.producedDate ?? '')}<label>Maintained Date</label>${ro('')}
      <label>Maintained Description</label><textarea readonly rows="4" style="width:240px">${esc(anyLocalInfo.description ?? '')}</textarea></div></fieldset>
      <fieldset><legend>Dealer Information</legend><div class="form4" style="grid-template-columns:max-content 1fr"><label>Dealer Code</label>${ro('')}<label>Stock Date</label>${ro('')}<label>Sell Date</label>${ro('')}<label>Seller</label>${ro('')}</div></fieldset>
      <p class="muted" style="font-size:12px">Embedded Message information about the radio. As in the OEM CPS, it can't be changed here.</p>`;
  } else if (view === 'anyDigContacts' || view === 'anyFriends') {
    renderAnyUserDb(host, view === 'anyFriends');
  }
}

// ---- boot ----
renderTrboTree();   // MOTOTRBO tree folders render up front (filled on Read/Open)
{ // MOTOTRBO Basic/Expert view: OEM default Basic, else the user's last choice — applied silently at startup.
  let v: 'basic' | 'expert' = 'basic';
  try { const st = localStorage.getItem('massi.trboView'); if (st === 'expert' || st === 'basic') v = st; } catch { /* ignore */ }
  trboView = v; document.body.classList.toggle('trbo-basic', v === 'basic');
  const b = document.getElementById('trboBasicCheck'); if (b) b.textContent = v === 'basic' ? '✓' : ' ';
  const e = document.getElementById('trboExpertCheck'); if (e) e.textContent = v === 'expert' ? '✓' : ' ';
}
// Runs LAST, after every module-level state var is initialized (see the note by the localStorage restore
// above): applyRadioModel() renders the selected radio's up-front screens (which read v1Dtmf/v1Fm/
// v1Freqset/…), so those vars must already be live or its init-render calls throw and abort the handler
// wiring above. All functions here are hoisted declarations, so calling them at EOF is safe.
initTrboHelpDock();                                                    // wire the MOTOTRBO help dock (focus → help, splitter drag) once
wireTrboTypedNav();                                                    // wire the MOTOTRBO typed Contacts / RX-Group sub-nodes (filtered views)
applyRadioModel();
renderAnytoneAprs(); renderAnytoneDtmfSet(); renderAny2toneSet(); renderAny5toneSet(); renderAnyAlarm(); renderAnyHotKey(); renderAnySms();  // settings screens visible before a read (rule)
// Comparison convenience: if launched with MASSI_AUTOLOAD_CTB, open that codeplug into MOTOTRBO on boot
// (so screens can be compared to the OEM CPS side by side). No-op in normal launches.
void (async () => {
  try {
    const a = await window.radio.autoloadCtb();
    if (!a?.path) return;
    hideRadioSelect();
    $<HTMLSelectElement>('radioModel').value = 'mototrbo';
    applyRadioModel();
    await openMototrboFile(a.path);
    setStatus('ok', 'Sample codeplug loaded for OEM comparison');
    if (a.view) { try { selectView(a.view); } catch { /* ignore */ } }
  } catch { /* autoload is best-effort */ }
})();
