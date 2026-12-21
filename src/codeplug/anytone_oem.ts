// Anytone D878UVII — the OEM CPS 3.06 "Optional Setting" page, 1:1: 17 tabs, the OEM's field order, labels and option labels.
// Labels/option strings: the OEM's own language file (english.ini [OTHER] 39xxx/302xxx) and its exe string table (time zones,
// date formats, GNSS modes, frequency steps). Each option's RAW code comes from the qdmr encoding and was checked against what
// the running OEM shows for his radio (2026-12-21 audit); `verified` lists the codes seen in the OEM.
// A schema field the OEM page doesn't show keeps its bytes (raw-baseline encode) but gets no control here.
import { ANYTONE_SETTINGS_SCHEMA } from './anytone.js';

type Opt = [number, string];
const offOn: Opt[] = [[0, 'Off'], [1, 'On']];
const range = (from: number, to: number, f: (n: number) => string = String, raw0 = from): Opt[] => Array.from({ length: to - from + 1 }, (_, i) => [raw0 + i, f(from + i)]);
const NAME_COLORS: Opt[] = [[0, 'Orange'], [1, 'Red'], [2, 'Yellow'], [3, 'Green'], [4, 'Turquoise'], [5, 'Blue'], [6, 'White']];
const TEXT_COLORS: Opt[] = [[0, 'White'], [1, 'Black'], [2, 'Orange'], [3, 'Red'], [4, 'Yellow'], [5, 'Green'], [6, 'Turquoise'], [7, 'Blue']];
const TZ = ['UTC-12:00', 'UTC-11:00', 'UTC-10:00', 'UTC-09:00', 'UTC-08:00', 'UTC-07:00', 'UTC-06:00', 'UTC-05:00', 'UTC-04:00', 'UTC-03:30', 'UTC-03:00',
  'UTC-02:00', 'UTC-01:00', 'UTC', 'UTC+01:00', 'UTC+02:00', 'UTC+03:00', 'UTC+03:30', 'UTC+04:00', 'UTC+04:30', 'UTC+05:00', 'UTC+05:30', 'UTC+05:45',
  'UTC+06:00', 'UTC+07:00', 'UTC+08:00', 'UTC+08:30', 'UTC+09:00', 'UTC+10:00', 'UTC+11:00', 'UTC+12:00', 'UTC+13:00'];   // exe order; his radio: 19 = UTC+04:30 ✓
/** OEM key-function names by code (exe string-table order = code order; codes 0/2/5/15/19/48 seen in the OEM on his radio). */
export const ANY_KEYFUNC_OEM: Opt[] = [   // every code below was shown by the OEM 3.06 for a probe value (fake radio, 2026-12-21); codes 6, 9, 12, 17, 35, 37, 40, 43, 46 and ≥57 display as Off (not offered)
  [0, 'Off'], [1, 'Voltage'], [2, 'Power'], [3, 'Talk Around'], [4, 'Reverse'], [5, 'Digital Encryption'], [7, 'Vox'], [8, 'V/M'], [10, 'Scan'], [11, 'FM'],
  [13, 'Record Switch'], [14, 'Record'], [15, 'SMS'], [16, 'Dial'], [18, 'Monitor'], [19, 'Main Channel Switch'], [20, 'Hot Key 1'], [21, 'Hot Key 2'],
  [22, 'Hot Key 3'], [23, 'Hot Key 4'], [24, 'Hot Key 5'], [25, 'Hot Key 6'], [26, 'Work Alone'], [27, 'Nuisance Delete'], [28, 'Digital Monitor'],
  [29, 'Sub CH Switch'], [30, 'Priority Zone'], [31, 'VFO Scan'], [32, 'MIC Sound Quality'], [33, 'LastCall Reply'], [34, 'Channel Type Switch'], [36, 'Roaming'],
  [38, 'Max Volume'], [39, 'Slot Switch'], [41, 'Zone Select'], [42, 'Timed Roaming Set'], [44, 'Mute timing'], [45, 'CTC/DCS Set'], [47, 'Bluetooth'], [48, 'Gps'],
  [49, 'Ch.Name'], [50, 'CDT Scan'], [51, 'APRS Send'], [52, 'Ana Aprs Info'], [53, 'GPS Roaming'], [54, 'Dim Shut'], [55, 'Satellite Predicting'], [56, 'ANA SQL'],
];

/** One OEM control. `kind` overrides the schema kind for dynamic lists (zones, a zone's channels, offset list, roam zones). */
interface OemField { key: string; label: string; options?: Opt[]; kind?: string; frame?: string; zoneKey?: string; disabled?: boolean; col?: 2 }   // col 2 = the OEM's right-hand column
export const ANYTONE_OEM_TABS: Array<{ tab: string; fields: OemField[] }> = [
  { tab: 'Work Mode', fields: [
    { key: 'displayMode', label: 'Display mode', options: [[0, 'Channel'], [1, 'Frequency']] },
    { key: 'vfoModeA', label: 'VF/MR(A)', options: [[0, 'MEM'], [1, 'VFO']] }, { key: 'memZoneA', label: 'MEM Zone(A)', kind: 'anyzone' },
    { key: 'vfoModeB', label: 'VF/MR(B)', options: [[0, 'MEM'], [1, 'VFO']] }, { key: 'memZoneB', label: 'MEM Zone(B)', kind: 'anyzone' },
    { key: 'channelBActive', label: 'Main Channel Set', options: [[0, 'A'], [1, 'B']] }, { key: 'subChannel', label: 'Sub-Channel Mode', options: offOn },
    { key: 'proMode', label: 'choose working mode', options: [[0, 'amateur mode'], [1, 'professional mode']] }] },
  { tab: 'Vox/BT', fields: [
    { key: 'vox', label: 'VOX Level', options: [[0, 'Off'], [1, '1'], [2, '2'], [3, '3']] },
    { key: 'voxDelay', label: 'VOX Delay', options: range(0, 25, (n) => `${(0.5 + n / 10).toFixed(1)}s`) },
    { key: 'voxSource', label: 'VOX Detection', options: [[0, 'Built-in Microphone'], [1, 'External Microphone'], [2, 'Both']] }] },
  { tab: 'STE', fields: [
    { key: 'steType', label: 'STE Type Of CTCSS', options: [[0, 'Off'], [1, 'Silent'], [2, '120 Degree'], [3, '180 Degree'], [4, '240 Degree']] },
    { key: 'steFreq', label: 'STE When No Signal', options: [[0, 'Off'], [1, '55.2Hz'], [2, '259.2Hz']] },
    { key: 'steTime', label: 'Ste Time', options: range(1, 100, (n) => `${n * 10}MS`) }] },
  { tab: 'FM', fields: [
    { key: 'wfmVFO', label: 'FM VFO/MEM', options: [[0, 'MEM'], [1, 'VFO']] }, { key: 'wfmChannel', label: 'FM Work Channel', kind: 'anyfmch' },
    { key: 'wfmMonitor', label: 'FM Monitor', options: offOn }] },
  { tab: 'Power Save', fields: [
    { key: 'autoShutdown', label: 'Auto Shutdown', options: [[0, 'Off'], [1, '10m'], [2, '30m'], [3, '60m'], [4, '120m']] },
    { key: 'powerSave', label: 'Power save', options: [[0, 'Off'], [1, '1:1'], [2, '2:1']] },
    { key: 'autoShutdownType', label: 'Auto Shutdown Type', options: [[0, 'is affected by call'], [1, 'is not affected by call']] }] },
  { tab: 'Key Function', fields: [
    { key: 'autoKeyLock', label: 'Key Lock', options: [[0, 'Manual'], [1, 'Auto']] },
    { key: 'pfKeyAShort', label: 'PF1 Short Key', options: ANY_KEYFUNC_OEM }, { key: 'pfKeyBShort', label: 'PF2 Short Key', options: ANY_KEYFUNC_OEM },
    { key: 'pfKeyCShort', label: 'PF3 Short Key', options: ANY_KEYFUNC_OEM }, { key: 'pfKey1Short', label: 'P1 Short Key', options: ANY_KEYFUNC_OEM },
    { key: 'pfKey2Short', label: 'P2 Short Key', options: ANY_KEYFUNC_OEM }, { key: 'pfKeyALong', label: 'PF1 Long Key', options: ANY_KEYFUNC_OEM },
    { key: 'pfKeyBLong', label: 'PF2 Long Key', options: ANY_KEYFUNC_OEM }, { key: 'pfKeyCLong', label: 'PF3 Long Key', options: ANY_KEYFUNC_OEM },
    { key: 'pfKey1Long', label: 'P1 Long Key', options: ANY_KEYFUNC_OEM }, { key: 'pfKey2Long', label: 'P2 Long Key', options: ANY_KEYFUNC_OEM },
    { key: 'longPressDur', label: 'Long Key Time[s]', options: range(1, 5, String, 0) },
    { key: 'knobLock', label: 'Knob Lock', options: offOn }, { key: 'keypadLock', label: 'Keyboard Lock', options: offOn },
    { key: 'sidekeyLock', label: 'Side Key Lock', options: offOn }, { key: 'forceKeyLock', label: 'Forced Lock Key', options: offOn }] },
  { tab: 'Other', fields: [
    { key: 'fmSendIDAndContact', label: 'Address Book Is Sent With Its Own Code', options: offOn },
    { key: 'tot', label: 'TOT', options: [[0, 'Off'], ...range(1, 8, (n) => `${n * 30}s`)] },   // OEM: raw 0 Off … 8 240s (9+ invalid)
    { key: 'language', label: 'Language', options: [[0, 'English'], [1, 'German']] },
    { key: 'vfoStep', label: 'Frequency Step', options: [[0, '2.5K'], [1, '5K'], [2, '6.25K'], [3, '8.33K'], [4, '10K'], [5, '12.5K'], [6, '20K'], [7, '25K'], [8, '30K'], [9, '50K']] },
    { key: 'sqlLevelA', label: 'SQL Level(A)', options: [[0, 'Off'], ...range(1, 5)] }, { key: 'sqlLevelB', label: 'SQL Level(B)', options: [[0, 'Off'], ...range(1, 5)] },
    { key: 'tbst', label: 'TBST', options: [[0, '1000Hz'], [1, '1450Hz'], [2, '1750Hz'], [3, '2100Hz']] },
    { key: 'analogCallHold', label: 'Analog Call Hold Time[s]', options: range(0, 30) },
    { key: 'maintainCallCh', label: 'call channel is maintained', options: offOn },
    { key: 'priorityZoneA', label: 'Priority Zone A', kind: 'anyzone1' }, { key: 'priorityZoneB', label: 'Priority Zone B', kind: 'anyzone1' },   // stored = zone slot − 1 (OEM probe)
    { key: 'muteDelay', label: 'Mute timing', options: range(1, 255, (n) => `${n}minute`, 0) },
    { key: 'encryptionType', label: 'Encryption Type', options: [[0, 'Common'], [1, 'Extend Encryption']] },
    { key: 'totPredict', label: 'TOT Predict', options: offOn , col: 2 }, { key: 'txPowAgc', label: 'TxPow Agc', options: offOn , col: 2 }] },
  { tab: 'Digital Func', fields: [
    { key: 'groupHang', label: 'Group Call Hold Time', options: range(0, 30, (n) => `${n}s`) },
    { key: 'privHang', label: 'Private Call Hold Time', options: range(0, 30, (n) => `${n}s`) },
    { key: 'manGrpHang', label: 'Manual Dial - Group TG Hold Time', options: range(0, 30, (n) => `${n}s`) },
    { key: 'manPrivHang', label: 'Manual Dial - Private TG Hold Time', options: range(0, 30, (n) => `${n}s`) },
    { key: 'voiceHeaderRep', label: 'Voice header repetitions', options: range(4, 8) },   // OEM: 4–8 (1/2/9/10 invalid)
    { key: 'preWaveDelay', label: 'TX preamble duration', options: range(0, 50, (n) => `${n * 60}ms`) },
    { key: 'filterOwnID', label: 'Filter Own ID In MissCall', options: offOn },
    { key: 'remoteStunKill', label: 'Digital Remote Stun&&Kill', options: offOn },
    { key: 'monSlotMatch', label: 'Digital Monitor', options: [[0, 'Off'], [1, 'Single Slot'], [2, 'Double Slot']] },
    { key: 'monCCMatch', label: 'Digital Monitor CC', options: [[0, 'Any'], [1, 'Same']] }, { key: 'monIDMatch', label: 'Digital Monitor ID', options: [[0, 'Any'], [1, 'Same']] },
    { key: 'monTSHold', label: 'Monitor Slot Hold', options: offOn }, { key: 'remoteMonitor', label: 'Remote Monitor', options: offOn },
    { key: 'smsFormat', label: 'SMS Format', options: [[0, 'M-SMS'], [1, 'H-SMS'], [2, 'DMR Standard']] }] },
  { tab: 'Alert Tone1', fields: [
    { key: 'callEndToneMelody', label: 'Call End Tone', kind: 'tone5', frame: 'Call End Tone' },
    { key: 'allCallToneMelody', label: 'Call All Tone', kind: 'tone5', frame: 'Call All Tone' }] },
  { tab: 'Power-on', fields: [
    { key: 'bootDisplay', label: 'Power-on Interface', options: [[0, 'Default Interface'], [1, 'Custom Char'], [2, 'Custom Picture']] },
    { key: 'introLine1', label: 'Power-on Display' }, { key: 'introLine2', label: '' },
    { key: 'bootPassword', label: 'Power-on Password', options: offOn }, { key: 'bootPasswordChars', label: 'Power-on Password Char' },
    { key: 'poChannelsOn', label: 'Default Startup Channel', options: offOn },
    { key: 'poZoneA', label: 'Startup Zone A', kind: 'anyzone' }, { key: 'poChannelA', label: 'Startup Channel A', kind: 'anyzonech', zoneKey: 'poZoneA' },
    { key: 'poZoneB', label: 'Startup Zone B', kind: 'anyzone' }, { key: 'poChannelB', label: 'Startup Channel B', kind: 'anyzonech', zoneKey: 'poZoneB' },
    { key: 'bootGpsCheck', label: 'Startup GPS test', options: offOn }, { key: 'bootReset', label: 'Startup Reset', options: offOn }] },
  { tab: 'Alert Tone', fields: [
    { key: 'smsAlert', label: 'SMS Alert', options: [[0, 'Off'], [1, 'Ring']] }, { key: 'callAlert', label: 'Call Alert', options: [[0, 'Off'], [1, 'Ring']] },
    { key: 'dmrResetTone', label: 'Digi Call ResetTone', options: offOn },
    { key: 'talkPermit', label: 'Talk Permit', options: [[0, 'Off'], [1, 'Digital'], [2, 'Analog'], [3, 'Digital&Analog']] },
    { key: 'keyTone', label: 'Key Tone', options: offOn }, { key: 'idleChannelTone', label: 'Digi Idle Channel Tone', options: offOn },
    { key: 'startupTone', label: 'Startup Sound', options: offOn },
    { key: 'keyToneLevel', label: 'Tone/Key Sound Adjustable', options: [[0, 'Adjustable'], ...range(1, 15)] },
    { key: 'anaIdleTone', label: 'Ana Idle Channel Tone', options: offOn },
    { key: 'callToneMelody', label: 'Call Permit Tone', kind: 'tone5', frame: 'Call Permit Tone' },
    { key: 'idleToneMelody', label: 'Idle Channel Tone', kind: 'tone5', frame: 'Idle Channel Tone' },
    { key: 'resetToneMelody', label: 'Call Reset Tone', kind: 'tone5', frame: 'Call Reset Tone' }] },
  { tab: 'Display', fields: [
    { key: 'brightness', label: 'Brightness', options: range(1, 5, String, 0) },
    { key: 'backlight', label: 'Auto Backlight Duration', options: [[0, 'Always'], [1, '5s'], [2, '10s'], [3, '15s'], [4, '20s'], [5, '25s'], [6, '30s'], [7, '1m'], [8, '2m'], [9, '3m'], [10, '4m'], [11, '5m'], [12, '15m'], [13, '30m'], [14, '45m'], [15, '60m']] },
    { key: 'txBacklight', label: 'Backlight Delay Of TX[s]', options: [[0, 'Off'], ...range(1, 30)] },
    { key: 'menuExitTime', label: 'Menu Exit Time[s]', options: range(0, 11, (n) => String((n + 1) * 5)) },
    { key: 'showClock', label: 'Time Display', options: offOn },
    { key: 'lastCallerDisplay', label: 'Last Caller', options: [[0, 'Off'], [1, 'Display ID'], [2, 'Display Callsign'], [3, 'Show Both']] },
    { key: 'callDisplayMode', label: 'Call Display Mode', options: [[0, 'Turn off Talker Alias'], [1, 'Call Sign Based'], [2, 'Name Based']] },
    { key: 'callColor', label: 'Call Sign Display Color', options: NAME_COLORS },
    { key: 'callEndPrompt', label: 'Call End Prompt Box', options: offOn },
    { key: 'showChNumber', label: 'Display Channel Number', options: [[0, 'Actual Channel Number'], [1, 'Sequence Number In Zone']] },
    { key: 'showContact', label: 'Display Current Contact', options: offOn },
    { key: 'standbyTextColor', label: 'Standby Char Color', options: TEXT_COLORS },
    { key: 'standbyBackground', label: 'Standby BK Picture', options: [[0, 'Default'], [1, 'Custom1'], [2, 'Custom2']] },
    { key: 'showLastHeard', label: 'Show Last Call On Launch', options: offOn },
    { key: 'separateDisplay', label: 'Separate display', options: offOn },
    { key: 'keepLastCaller', label: 'CH Switching Keeps Last Caller', options: offOn },
    { key: 'channelNameColor', label: 'A Channel Name Color', options: NAME_COLORS , col: 2 },
    { key: 'rxBacklight', label: 'Receive Backlight Delay[s]', options: [[0, 'Always'], ...range(1, 30)] , col: 2 },
    { key: 'chBNameColor', label: 'B Channel Name Color', options: NAME_COLORS , col: 2 },
    { key: 'zoneANameColor', label: 'Zone Name Colour A', options: NAME_COLORS , col: 2 }, { key: 'zoneBNameColor', label: 'Zone Name Colour B', options: NAME_COLORS , col: 2 },
    { key: 'dispChannelType', label: 'Display Channel Type', options: offOn , col: 2 }, { key: 'dispTimeSlot', label: 'Display Time Slot', options: offOn , col: 2 },
    { key: 'dispColorCode', label: 'Display Color Code', options: offOn , col: 2 },
    { key: 'dateFormat', label: 'Date Display Format', options: [[0, 'yyyy/m/d'], [1, 'd/m/yyyy']] , col: 2 },
    { key: 'volChangePrompt', label: 'Volume Bar', options: offOn, col: 2 }] },   // OEM write capture: Volume Bar = General +0x47 (qdmr calls it "volume change prompt")
  { tab: 'GPS/Ranging', fields: [
    { key: 'getGpsPosition', label: 'Get GPS Positioning', options: offOn }, { key: 'gpsTimeZone', label: 'Time Zone', options: TZ.map((t, i) => [i, t] as Opt) },
    { key: 'gpsMode', label: 'Gps Mode', options: [[0, 'GPS'], [1, 'BDS'], [2, 'GPS+BDS'], [3, 'GLONASS'], [4, 'GPS+GLON'], [5, 'BDS+GLON'], [6, 'ALL']] },
    { key: 'gpsRoaming', label: 'GPS Roaming', options: offOn, disabled: true },
    { key: 'aprsFixBeacon', label: 'Satellite Location', options: [[0, 'GPS'], ...range(1, 8, (n) => `FIX-${n}`)] },   // ext +0x6F (OEM capture FIX-4 → 4) — same byte as APRS ▸ Fixed Location Beacon
    { key: 'sateTxPower', label: 'Sate TX Power', options: [[0, 'Low'], [1, 'Mid'], [2, 'High']] },
    { key: 'sateAnaSql', label: 'Sate ANA Sql', options: range(0, 5) }, { key: 'sateAosLimit', label: 'Sate Aos Limit', options: range(0, 90) }] },   // Aos: the OEM writes ext 0x72 but reads it back as 0 (OEM bug)
  { tab: 'VFO Scan', fields: [
    { key: 'vfoScanType', label: 'VFO Scan Type', options: [[0, 'TO'], [1, 'CO'], [2, 'SE']] },
    { key: 'vfoScanMinUHF', label: 'VFO Scan Start Freq(UHF)' }, { key: 'vfoScanMaxUHF', label: 'VFO Scan End Freq(UHF)' },
    { key: 'vfoScanMinVHF', label: 'VFO Scan Start Freq(VHF)' }, { key: 'vfoScanMaxVHF', label: 'VFO Scan End Freq(VHF)' }] },
  { tab: 'Auto repeater', fields: [
    { key: 'autoRepDirA', label: 'Auto Repeater A', options: [[0, 'Off'], [1, 'Positive'], [2, 'Negative']] },
    { key: 'autoRepDirB', label: 'Auto Repeater B', options: [[0, 'Off'], [1, 'Positive'], [2, 'Negative']] },
    { key: 'autoRepOffsetIdxUHF', label: 'Auto Repeater1(UHF)', kind: 'anyoffset' }, { key: 'autoRepOffsetIdxVHF', label: 'Auto Repeater1(VHF)', kind: 'anyoffset' },
    { key: 'ar2OffsetIdxUHF', label: 'Auto Repeater2(UHF)', kind: 'anyoffset' }, { key: 'ar2OffsetIdxVHF', label: 'Auto Repeater2(VHF)', kind: 'anyoffset' },
    { key: 'repRangeCheck', label: 'Repeater Check', options: offOn },
    { key: 'rangeCheckIntvl', label: 'Repeater Check Interval[s]', options: range(0, 9, (n) => String((n + 1) * 5)) },
    { key: 'rangeCheckCount', label: 'Repeater Check Reconnections', options: range(0, 2, (n) => String(n + 3)) },
    { key: 'repCheckNotify', label: 'Repeater Out of Range Notify', options: offOn },
    { key: 'repCheckNumNotify', label: 'Out of Range Notify(times)', options: range(0, 9, (n) => String(n + 1)) },
    { key: 'roaming', label: 'Auto Roaming', options: offOn },
    { key: 'roamStartCond', label: 'Auto Roaming start condition', options: [[0, 'Fixed time'], [1, 'Out Of Range']] },
    { key: 'autoRoamPeriod', label: 'Auto Roaming at Fixed Time[m]', options: range(0, 255, (n) => String(n + 1)) , col: 2 },
    { key: 'autoRoamDelay', label: 'Roaming Effect Wait Time[s]', options: [[0, 'None'], ...range(1, 30)] , col: 2 },
    { key: 'defaultRoamZone', label: 'Roaming Zone', kind: 'anyroamzone' , col: 2 },
    { key: 'autoRepMinVHF', label: 'Min Freq Of Auto Repeater1(VHF)' , col: 2 }, { key: 'autoRepMaxVHF', label: 'Max Freq Of Auto Repeater1(VHF)' , col: 2 },
    { key: 'autoRepMinUHF', label: 'Min Freq Of Auto Repeater1(UHF)' , col: 2 }, { key: 'autoRepMaxUHF', label: 'Max Freq Of Auto Repeater1(UHF)' , col: 2 },
    { key: 'ar2MinVHF', label: 'Min Freq Of Auto Repeater2(VHF)' , col: 2 }, { key: 'ar2MaxVHF', label: 'Max Freq Of Auto Repeater2(VHF)' , col: 2 },
    { key: 'ar2MinUHF', label: 'Min Freq Of Auto Repeater2(UHF)' , col: 2 }, { key: 'ar2MaxUHF', label: 'Max Freq Of Auto Repeater2(UHF)' , col: 2 }] },
  { tab: 'Record', fields: [
    { key: 'recording', label: 'Record Function', options: offOn },
    { key: 'recordDelay', label: 'Record Delay', options: range(0, 25, (n) => `${(n * 0.2).toFixed(1)}s`) }] },   // Record Delay (OEM): 0.0s–5.0s
  { tab: 'Volume/Audio', fields: [
    { key: 'maxVolume', label: 'Maximum Volume', options: range(1, 8) }, { key: 'maxHpVolume', label: 'Max Headphone Volume', options: range(1, 8) },
    { key: 'micGain', label: 'Digi Mic Gain', options: range(1, 5, String, 0) },
    { key: 'enhanceAudio', label: 'Enhanced Sound Quality', options: offOn },
    { key: 'anaMicGain', label: 'Ana Mic Gain', options: range(1, 5, String, 0) }] },
];

/** Radioddity GD-AT10G CPS v1.27 key-function list (display probe on the fake radio, 2026-12-21: every code 0–69 served in
 *  the PF/P short+long slots and read back in the GD CPS). vs the D878: +6 Call, +12 Alarm; no 18 Monitor, 53 GPS Roaming,
 *  54 Dim Shut, 55 Satellite Predicting, 56 ANA SQL (those show as Off). */
export const GD_KEYFUNC_OEM: Opt[] = [
  ...ANY_KEYFUNC_OEM.filter(([c]) => c < 6), [6, 'Call'], ...ANY_KEYFUNC_OEM.filter(([c]) => c > 6 && c < 12), [12, 'Alarm'],
  ...ANY_KEYFUNC_OEM.filter(([c]) => c > 12 && c <= 52 && c !== 18),
];
const KEYFUNC_KEYS = new Set(['pfKeyAShort', 'pfKeyBShort', 'pfKeyCShort', 'pfKey1Short', 'pfKey2Short', 'pfKeyALong', 'pfKeyBLong', 'pfKeyCLong', 'pfKey1Long', 'pfKey2Long']);

/** The GD-AT10G CPS v1.27 Optional Setting (16 tabs, screenshots of every tab on the fake radio, 2026-12-21) = the D878 page
 *  minus: the Alert Tone1 tab, Voice header repetitions, Satellite Location / Sate TX Power / Sate ANA Sql / Sate Aos Limit;
 *  and with: Digital Func "Prewave Time" + "Wake Head Period" (General 0x1b / 0x1c, 20 ms units: raw 5 shows 100ms; lists
 *  100–1000 ms and 100–1200 ms) in place of "TX preamble duration"; Gps Mode = GPS/BDS/GPS+BDS only; Encryption Type =
 *  Common/AES. The GD CPS reads only ext 0x02501400–0x025014FF: it shows every ext field up to +0x44 and none beyond. */
const GD_SKIP = new Set(['voiceHeaderRep', 'aprsFixBeacon', 'sateTxPower', 'sateAnaSql', 'sateAosLimit', 'callEndToneMelody', 'allCallToneMelody']);
const GD_OVERRIDE: Record<string, Partial<OemField>> = {
  preWaveDelay: { label: 'Prewave Time', options: range(5, 50, (n) => `${n * 20}ms`) },
  gpsMode: { options: [[0, 'GPS'], [1, 'BDS'], [2, 'GPS+BDS']] },
  encryptionType: { options: [[0, 'Common'], [1, 'AES']] },
};
const GD_INSERT_AFTER: Record<string, OemField> = {
  preWaveDelay: { key: 'wakeHeadPeriod', label: 'Wake Head Period', options: range(5, 60, (n) => `${n * 20}ms`) },
};
function gdTabs(): Array<{ tab: string; fields: OemField[] }> {
  return ANYTONE_OEM_TABS.filter((t) => t.tab !== 'Alert Tone1').map((t) => ({ tab: t.tab, fields: t.fields.flatMap((o) => {
    if (GD_SKIP.has(o.key)) return [];
    const f: OemField = { ...o, ...(GD_OVERRIDE[o.key] ?? {}), ...(KEYFUNC_KEYS.has(o.key) ? { options: GD_KEYFUNC_OEM } : {}) };
    return GD_INSERT_AFTER[o.key] ? [f, GD_INSERT_AFTER[o.key]] : [f];
  }) }));
}

/** The settings schema the renderer gets: every OEM-visible field tagged screen 'anyopt' + its tab (group), frame,
 *  OEM label/options/kind; every other field kept (screen 'anyhidden' → no control, bytes preserved).
 *  gd = the GD-AT10G's own CPS page (gdTabs); ext fields past +0x44 are outside what the GD CPS reads and stay hidden. */
export function buildAnytoneOemSchema(gd: boolean): Array<Record<string, unknown>> {
  const byKey = new Map(ANYTONE_SETTINGS_SCHEMA.map((f) => [f.key as string, f as Record<string, unknown>]));
  const out: Array<Record<string, unknown>> = []; const used = new Set<string>();
  for (const t of (gd ? gdTabs() : ANYTONE_OEM_TABS)) for (const o of t.fields) {
    const f = byKey.get(o.key); if (!f) continue;
    if (gd && f.region === 'ext' && Number(f.off) > 0x44) continue;
    used.add(o.key);
    // OEM shows booleans as Off/On dropdowns: a bool field with options is rendered as a select of its raw 0/1
    const kind = o.kind ?? (o.options ? 'byte' : f.kind);
    out.push({ ...f, screen: 'anyopt', group: t.tab, frame: o.frame, label: o.label, ...(o.options ? { options: o.options, min: undefined, max: undefined } : {}), kind, zoneKey: o.zoneKey, disabled: o.disabled, col: o.col, boolOrig: f.kind === 'bool' });
  }
  for (const f of ANYTONE_SETTINGS_SCHEMA) if (!used.has(f.key as string) && !(gd && (f as any).region === 'ext' && Number((f as any).off) > 0x44)) out.push({ ...f, screen: 'anyhidden' });
  return out;
}
