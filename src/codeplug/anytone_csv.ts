// Anytone D878UVII / GD-AT10G — OEM "Tool ▸ Export" CSV set, written exactly like the OEM CPS 3.06 (byte-compared against the
// OEM's own Export All of the same codeplug: ~/massi-config tools + the session oracle, 2026-12-21). Every file: each field in
// double quotes, comma-separated, CRLF line ends, CRLF after the last line. OEM quirks kept on purpose (trailing space in the Zone
// "Zone Hide " header, trailing comma in the RoamingZone header, HotKey_HotKey rows one field longer than the header).
// Input = the decoded codeplug (main's AnytoneCodeplug shape), so an export reflects exactly what Massi would write.

/* eslint-disable @typescript-eslint/no-explicit-any */
type Cp = any;
const q = (fields: Array<string | number>) => fields.map((f) => `"${f}"`).join(',');
const file = (lines: string[]) => lines.join('\r\n') + '\r\n';
const f5 = (mhz: number) => (Math.round(mhz * 100000) / 100000).toFixed(5);

/** The OEM export list (exp.lst) — file order. */
export const ANYTONE_CSV_FILES = ['Channel.CSV', 'RadioIDList.CSV', 'Zone.CSV', 'ScanList.CSV', 'AnalogAddressBook.CSV', 'TalkGroups.CSV',
  'PrefabricatedSMS.CSV', 'FM.CSV', 'ReceiveGroupCallList.CSV', '5ToneEncode.CSV', '2ToneEncode.CSV', 'DTMFEncode.CSV', 'HotKey_QuickCall.CSV',
  'HotKey_State.CSV', 'HotKey_HotKey.CSV', 'DigitalContactList.CSV', 'AutoRepeaterOffsetFrequencys.CSV', 'RoamingChannel.CSV', 'RoamingZone.CSV',
  'APRS.CSV', 'GPSRoaming.CSV', 'OptionalSetting.CSV', 'AlertTone.CSV', 'AESEncryptionCode.CSV', 'ARC4EncryptionCode.CSV'];

/** GD-AT10G CPS v1.27 Export All = 21 files (no OptionalSetting / AlertTone / AES / ARC4), same order. */
export const GD_CSV_FILES = ANYTONE_CSV_FILES.filter((f) => !['OptionalSetting.CSV', 'AlertTone.CSV', 'AESEncryptionCode.CSV', 'ARC4EncryptionCode.CSV'].includes(f));
export function anytoneExpLst(gd = false): string { const L = gd ? GD_CSV_FILES : ANYTONE_CSV_FILES; return file([String(L.length), ...L.map((f, i) => `${i},"${f}"`)]); }

const CALLTYPE = ['Private Call', 'Group Call', 'All Call'];
const ALERT = ['None', 'Ring', 'Online Alert'];

/** Export the list-type sections (everything except Channel / APRS / OptionalSetting / AlertTone, which have their own encoders). */
export function exportAnytoneLists(cp: Cp, gd = false): Record<string, string> {
  const out: Record<string, string> = {};
  const chBy = new Map<number, any>(); for (const c of cp.channels ?? []) chBy.set(c.index, c);
  const ctBy = new Map<number, any>(); for (const c of cp.contacts ?? []) ctBy.set(c.index, c);
  const chName = (i: number) => chBy.get(i)?.name ?? '';
  const fq = (i: number, k: 'rxMHz' | 'txMHz') => (chBy.has(i) ? f5(chBy.get(i)[k]) : '');   // a member pointing at a deleted channel prints '' (OEM)
  const members = (idx: number[]) => [idx.map(chName).join('|'), idx.map((i) => fq(i, 'rxMHz')).join('|'), idx.map((i) => fq(i, 'txMHz')).join('|')];

  out['RadioIDList.CSV'] = file([q(['No.', 'Radio ID', 'Name']), ...(cp.radioIds ?? []).map((r: any, i: number) => q([i + 1, r.id, r.name]))]);

  out['Zone.CSV'] = file([q(['No.', 'Zone Name', 'Zone Channel Member', 'Zone Channel Member RX Frequency', 'Zone Channel Member TX Frequency', 'A Channel',
    'A Channel RX Frequency', 'A Channel TX Frequency', 'B Channel', 'B Channel RX Frequency', 'B Channel TX Frequency', 'Zone Hide ']),
  ...(cp.zones ?? []).map((z: any, i: number) => { const m: number[] = z.members ?? []; const a = m[z.aPos ?? 0], b = m[z.bPos ?? 0];
    const one = (k: number | undefined) => (k === undefined ? ['', '', ''] : [chName(k), fq(k, 'rxMHz'), fq(k, 'txMHz')]);
    return q([i + 1, z.name, ...members(m), ...one(a), ...one(b), z.hidden ? 1 : 0]); })]);

  out['TalkGroups.CSV'] = file([q(['No.', 'Radio ID', 'Name', 'Call Type', 'Call Alert']),
    ...(cp.contacts ?? []).map((c: any, i: number) => q([i + 1, c.id, c.name, CALLTYPE[c.type] ?? 'Group Call', ALERT[c.alert & 0x0f] ?? 'None']))]);

  out['PrefabricatedSMS.CSV'] = file([q(['No.', 'Text']), ...(cp.sms ?? []).map((m: any, i: number) => q([i + 1, m.text]))]);
  out['FM.CSV'] = file([q(['No.', 'Frequency[MHz]', 'Scan']), ...(cp.fmChannels ?? []).map((f: any, i: number) => q([i + 1, (Math.round(f.freqMHz * 1000) / 1000).toFixed(3), f.scan ? 'Add' : 'Del']))]);
  out['RoamingChannel.CSV'] = file([q(['No.', 'Receive Frequency', 'Transmit Frequency', 'Color Code', 'Slot', 'Name']),
    ...(cp.roamCh ?? []).map((r: any, i: number) => q([i + 1, f5(r.rxMHz), f5(r.txMHz), r.colorCode, r.slot ? 'Slot2' : 'Slot1', r.name]))]);
  const rcBy = new Map<number, any>(); for (const r of cp.roamCh ?? []) rcBy.set(r.index, r);
  out['RoamingZone.CSV'] = file([q(['No.', 'Name', 'Roaming Channel Member']) + ',',
    ...(cp.roamZone ?? []).map((z: any, i: number) => q([i + 1, z.name, (z.members ?? []).map((m: number) => rcBy.get(m)?.name ?? '').join('|')]))]);
  out['GPSRoaming.CSV'] = file([q(['OnOff', 'Zone', 'Latitude Degree', 'North or South', 'Longtitude Degree', 'East or West', 'Latitude Minute', 'Latitude Minute1',
    'Longtitude Minute', 'Longtitude Minute1', 'Radius(Meter)']),
  ...(cp.gpsRoam ?? []).map((g: any) => { const mm = (a: number, b: number) => `${String(a).padStart(2, '0')}.${String(b).padStart(2, '0')}`;
    return q([g.on ? 1 : 0, g.zone, g.latDeg, g.south ? 1 : 0, g.lonDeg, g.west ? 1 : 0, mm(g.latMin, g.latMark), mm(g.latMin, g.latMark), mm(g.lonMin, g.lonMark), mm(g.lonMin, g.lonMark), g.radius]); })]);
  out['HotKey_QuickCall.CSV'] = file([q(['No.', 'Operation Type', 'Call ID']),
    ...(cp.quickCalls ?? []).map((k: any, i: number) => q([i + 1, ['Off', 'DTMF', '2Tone', '5Tone'][k.opType] ?? 'Off', k.callId === 0xff || !k.opType ? 'Off' : String(k.callId + 1)]))]);   // Call ID = 1-based list number (0xFF = Off), as the OEM page
  out['HotKey_State.CSV'] = file([q(['No.', 'State Content']), ...(cp.statusMsgs ?? []).map((t: string, i: number) => (t ? q([i + 1, t]) : '')).filter(Boolean)]);   // No. = slot

  const pri = (v: number) => (v === 0xffff || v === undefined ? ['Off', '', ''] : v === 0 ? ['Current Channel', '', ''] : [chName(v - 1), fq(v - 1, 'rxMHz'), fq(v - 1, 'txMHz')]);
  const PRISEL = ['Off', 'Priority Channel Select1', 'Priority Channel Select2', 'Priority Channel Select1 + Priority Channel Select2'];
  const REVERT = ['Selected', 'Selected + TalkBack', 'Priority Channel Select1', 'Priority Channel Select2', 'Last Called', 'Last Used', 'Priority Channel Select1 + TalkBack', 'Priority Channel Select2 + TalkBack'];
  const s10 = (v: number) => ((v ?? 0) / 10).toFixed(1);
  out['ScanList.CSV'] = file([q(['No.', 'Scan List Name', 'Scan Channel Member', 'Scan Channel Member RX Frequency', 'Scan Channel Member TX Frequency', 'Scan Mode',
    'Priority Channel Select', 'Priority Channel 1', 'Priority Channel 1 RX Frequency', 'Priority Channel 1 TX Frequency', 'Priority Channel 2',
    'Priority Channel 2 RX Frequency', 'Priority Channel 2 TX Frequency', 'Revert Channel', 'Look Back Time A[s]', 'Look Back Time B[s]', 'Dropout Delay Time[s]', 'Dwell Time[s]']),
  ...(cp.scanLists ?? []).map((sl: any, i: number) => q([i + 1, sl.name, ...members(sl.members ?? []), 'Off', PRISEL[sl.priSelect ?? 0] ?? 'Off', ...pri(sl.priCh1), ...pri(sl.priCh2),
    REVERT[sl.revert ?? 0] ?? 'Selected', s10(sl.lookBackA), s10(sl.lookBackB), s10(sl.dropout), s10(sl.dwell)]))]);   // Scan Mode is not stored in the list record — the OEM prints Off
  const dtmfE = (n: string) => String(n ?? '').toUpperCase().replace(/\*/g, 'E').replace(/#/g, 'F');   // OEM CSV writes * as E, # as F
  out['AnalogAddressBook.CSV'] = file([q(['No.', 'Number', 'Name']), ...(cp.dtmf ?? []).map((d: any, i: number) => q([i + 1, dtmfE(d.number), d.name]))]);
  out['ReceiveGroupCallList.CSV'] = file([q(['No.', 'Group Name', 'Contact', 'Contact TG/DMR ID']),
    ...(cp.groupLists ?? []).map((g: any, i: number) => q([i + 1, g.name, (g.members ?? []).map((m: number) => ctBy.get(m)?.name ?? '').join('|'), (g.members ?? []).map((m: number) => ctBy.get(m)?.id ?? '').join('|')]))]);
  out['AutoRepeaterOffsetFrequencys.CSV'] = file([q(['No.', 'Offset Frequency']),
    ...(cp.offsetFreqs ?? []).map((m: number, i: number) => q([i + 1, m < 1 ? `${(Math.round(m * 1e5) / 100).toFixed(2)} KHz` : `${m.toFixed(5)} MHz`]))]);
  const FT_STD = ['ZVEI1', 'ZVEI2', 'ZVEI3', 'PZVEI', 'DZVEI', 'PDZVEI', 'CCIR1', 'CCIR2', 'PCCIR', 'EEA', 'EuroSignal', 'NATEL', 'MODAT', 'CCITT', 'EIA'];
  out['5ToneEncode.CSV'] = file([q(['NO.', 'Encode ID', gd ? 'Encode Standard' : 'Encode/Decode Standard', 'Time Of Encode Tone[ms]', 'Name']),   // GD CPS header: "Encode Standard"
    ...(cp.fiveTone ?? []).map((f: any) => q([f.index + 1, String(f.id ?? '').toUpperCase(), FT_STD[f.standard] ?? String(f.standard), f.toneMs ?? 70, String(f.name ?? '').replace(/ +$/, '')]))]);   // NO. = slot
  out['2ToneEncode.CSV'] = file([q(['NO.', '1st Tone Frequency[Hz]', '2nd Tone Frequency[Hz]', 'Name']),
    ...(cp.twoTone ?? []).map((t: any) => q([t.index + 1, (t.toneA ?? 0).toFixed(1), (t.toneB ?? 0).toFixed(1), t.name]))]);   // NO. = slot
  // DTMF Encode = M1–M16 (General +0x500, 16 B each). Rows = non-empty Mn, each line ends with an extra comma (OEM). NOTE: the OEM 3.06
  // export prints Mk with M1's digits truncated to Mk's length (an OEM bug, seen with M2 "#0A" → "123"); Massi writes the real digits.
  out['DTMFEncode.CSV'] = file([q(['DTMF ID', 'DTMF Encode']),
    ...Array.from({ length: 16 }, (_, k) => String(cp.settingsDecoded?.[`dtmfM${k + 1}`] ?? '')).map((v, k) => (v ? q([k + 1, dtmfE(v)]) + ',' : '')).filter(Boolean)]);
  out['AESEncryptionCode.CSV'] = file([q(['id', 'num', 'aeskey'])]);
  out['ARC4EncryptionCode.CSV'] = file([q(['id', 'aeskey'])]);
  return out;
}

// ---------------------------------------------------------------- Channel.CSV (56 columns, channels then VFO A/B as 4001/4002)
const ONOFF = (b: unknown) => (b ? 'On' : 'Off');
const tone = (t: any) => (!t || t.type === 'off' ? 'Off' : t.type === 'ctcss' ? (Math.round(t.hz * 10) / 10).toFixed(1)
  : `D${String(t.code).padStart(3, '0')}${t.type === 'dcsI' ? 'I' : 'N'}`);
const CH_HEAD = ['No.', 'Channel Name', 'Receive Frequency', 'Transmit Frequency', 'Channel Type', 'Transmit Power', 'Band Width', 'CTCSS/DCS Decode',
  'CTCSS/DCS Encode', 'Contact', 'Contact Call Type', 'Contact TG/DMR ID', 'Radio ID', 'Busy Lock/TX Permit', 'Squelch Mode', 'Optional Signal', 'DTMF ID',
  '2Tone ID', '5Tone ID', 'PTT ID', 'RX Color Code', 'Slot', 'Scan List', 'Receive Group List', 'PTT Prohibit', 'Reverse', 'Simplex TDMA', 'Slot Suit',
  'AES Digital Encryption', 'Digital Encryption', 'Call Confirmation', 'Talk Around(Simplex)', 'Work Alone', 'Custom CTCSS', '2TONE Decode', 'Ranging',
  'Through Mode', 'APRS RX', 'Analog APRS PTT Mode', 'Digital APRS PTT Mode', 'APRS Report Type', 'Digital APRS Report Channel', 'Correct Frequency[Hz]',
  'SMS Confirmation', 'Exclude channel from roaming', 'DMR MODE', 'DataACK Disable', 'R5toneBot', 'R5ToneEot', 'Auto Scan', 'Ana Aprs Mute',
  'Send Talker Alias', 'AnaAprsTxPath', 'ARC4', 'ex_emg_kind', 'TxCC'];
const CH_TYPES = ['A-Analog', 'D-Digital', 'A+D TX A', 'D+A TX D'];
const CH_PWR = ['Low', 'Mid', 'High', 'Turbo'];
const CH_ADMIT = ['Always', 'ChannelFree', 'Different Color Code', 'Same Color Code'];
const CH_BUSY = ['Off', 'Different CDT', 'Channel Free'];
const CH_SQL = ['Carrier', 'CTCSS/DCS'];
const CH_OPT = ['Off', 'DTMF', '2Tone', '5Tone'];
const CH_PTTID = ['Off', 'Start', 'End', 'Start&End'];
const CH_APRS_TYPE = ['Off', 'Analog', 'Digital'];
const CH_ANA_PTT = ['Off', 'Start Of Transmission', 'End Of Transmission'];

export function exportAnytoneChannels(cp: Cp, rawCh?: Map<number, Buffer>, gd = false): string {
  const ctBy = new Map<number, any>(); for (const c of cp.contacts ?? []) ctBy.set(c.index, c);
  const ridBy = new Map<number, any>(); for (const r of cp.radioIds ?? []) ridBy.set(r.index, r);
  const slBy = new Map<number, any>(); for (const s of cp.scanLists ?? []) slBy.set(s.index, s);
  const glBy = new Map<number, any>(); for (const g of cp.groupLists ?? []) glBy.set(g.index, g);
  const row = (c: any, no: string | number, name: string) => {
    const ct = ctBy.get(c.contactIndex);
    const raw = rawCh?.get(c.index);
    const custom = raw ? raw.readUInt16LE(0x10) / 10 : 251.1;
    return q([no, name, f5(c.rxMHz), f5(c.txMHz), CH_TYPES[c.mode] ?? String(c.mode), CH_PWR[c.power] ?? String(c.power), c.wide ? '25K' : '12.5K',
      tone(c.rxTone), tone(c.txTone), ct?.name ?? '', CALLTYPE[ct?.type ?? 1] ?? 'Group Call', ct?.id ?? '', ridBy.get(c.radioId)?.name ?? '',
      (c.mode === 0 || c.mode === 2 ? CH_BUSY : CH_ADMIT)[c.admit] ?? String(c.admit), CH_SQL[c.squelchMode] ?? String(c.squelchMode), CH_OPT[c.optSignal] ?? '',
      c.dtmfID + 1, c.twoToneID + 1, c.fiveToneID + 1, CH_PTTID[c.pttID] ?? '', c.colorCode, c.slot2 ? 2 : 1,
      c.scanListIndex === 0xff ? 'None' : slBy.get(c.scanListIndex)?.name ?? 'None', c.rxGroupIndex === 0xff ? 'None' : glBy.get(c.rxGroupIndex)?.name ?? 'None',
      ONOFF(c.rxOnly), ONOFF(c.reverse), ONOFF(raw ? raw[0x21] & 0x04 : 0), ONOFF(c.slotSuit),   // Simplex TDMA = +0x21 b2 (OEM CSV probe)
      c.encEnhanced ? 'Enhanced Encryption' : 'Normal Encryption', c.aesKeyIndex ? String(c.aesKeyIndex) : 'Off', ONOFF(c.callConfirm), ONOFF(c.talkaround),
      ONOFF(c.workAlone), (Math.round(custom * 10) / 10).toFixed(1), c.twoToneDecode + 1, ONOFF(c.ranging), ONOFF(c.dmrMode !== 1),
      ONOFF(c.rxAPRS), CH_ANA_PTT[c.anaAprsPtt ?? 0] ?? 'Off', ONOFF(c.digAprsPtt), CH_APRS_TYPE[c.aprsReportType ?? 0] ?? 'Off', (c.digAprsReportCh ?? 0) + 1,
      c.freqCorrection ?? 0, ONOFF(c.smsConfirm), c.excludeRoaming ? 1 : 0, c.dmrMode ?? 0, c.dataAckDisable ? 1 : 0, c.r5toneBot ?? 0, c.r5toneEot ?? 0,
      c.autoScan ? 1 : 0, c.anaAprsMute ? 1 : 0, c.talkerAlias ? 1 : 0, 0, c.arc4KeyIndex ?? 0, c.extendEncType ? 1 : 0, c.txColorCode ?? c.colorCode]);   // ex_emg_kind = +0x3B b5
  };
  // GD-AT10G CPS: 52 columns (no AnaAprsTxPath / ARC4 / ex_emg_kind / TxCC) and "Color Code" for "RX Color Code"
  const head = gd ? CH_HEAD.slice(0, 52).map((h) => (h === 'RX Color Code' ? 'Color Code' : h)) : CH_HEAD;
  const cut = (line: string) => (gd ? line.split('","').slice(0, 52).join('","') + (line.split('","').length > 52 ? '"' : '') : line);
  const lines = [q(head), ...(cp.channels ?? []).map((c: any) => cut(row(c, c.index + 1, c.name))),
    ...(cp.vfoChannels ?? []).map((c: any, k: number) => cut(row(c, 4001 + k, `Channel VFO ${k ? 'B' : 'A'}`)))];
  return file(lines);
}

// ---------------------------------------------------------------- AlertTone.CSV: 5 melodies × 5 (freq Hz, time = raw × 10 ms); row ends with ','
// order = Call Permit (General +0x72) · Idle Channel (+0x86) · Call Reset (+0x9A) · Call End (ext +0x46) · Call All (ext +0x5A)
export function exportAnytoneAlertTone(settings: Buffer, rawExt: Buffer): string {
  const head: string[] = []; for (let g = 1; g <= 5; g++) for (let k = 1; k <= 5; k++) head.push(`Freq${g}${k}`, `Time${g}${k}`);
  const vals: number[] = [];
  for (const [b, o] of [[settings, 0x72], [settings, 0x86], [settings, 0x9a], [rawExt, 0x46], [rawExt, 0x5a]] as Array<[Buffer, number]>)
    for (let i = 0; i < 5; i++) vals.push(b.readUInt16LE(o + 2 * i), b.readUInt16LE(o + 0x0a + 2 * i) * 10);
  return file([q(head) + ',', q(vals) + ',']);
}

// ---------------------------------------------------------------- DigitalContactList.CSV (the DMR-ID database; same columns the OEM imports)
export function exportAnytoneUserDb(users: Array<{ id: number; callsign: string; name: string; city: string; state: string; country: string; remarks: string; callType: number; alert: number }>): string {
  return file([q(['No.', 'Radio ID', 'Callsign', 'Name', 'City', 'State', 'Country', 'Remarks', 'Call Type', 'Call Alert']),
    ...users.map((u, i) => q([i + 1, u.id, u.callsign, u.name, u.city, u.state, u.country, u.remarks, CALLTYPE[u.callType] ?? 'Private Call', ALERT[u.alert] ?? 'None']))]);
}

// ---------------------------------------------------------------- HotKey_HotKey.CSV: 18 keys; rows carry 10 values under a 9-name header (OEM)
// values: Key · Mode (0 Call, else Menu) · Menu (OEM list; out-of-range → '') · Call Type (Analog/Digital) · Call Object (contact name / Off) ·
// object's call type ('' if none) · 'Group Call' (constant in every OEM row seen) · object's TG/DMR ID ('' if none) · Digi Call Type · Content.
// Pinned by an OEM export of a probe codeplug covering every mode/menu/call type/Digi Call Type 0–6/255 and analog Quick Call objects.
const HK_MENU_CSV = ['Off', 'SMS', 'New SMS', 'Hot Text', 'Received SMS', 'Send SMS', 'Contact List', 'Manual Dial', 'Call Log', 'Dialed Call', 'Received Call', 'Missed Call', 'Zone', 'Radio Set', 'Channel Set'];
const HK_DIGI_CSV: Record<number, string> = { 0: 'Group Call', 1: 'Person Call', 2: 'All Call', 3: 'Hot Text', 4: 'Call Tip', 5: 'State Information' };
export function exportAnytoneHotKeys(cp: Cp): string {
  const ctBy = new Map<number, any>(); for (const c of cp.contacts ?? []) ctBy.set(c.index, c);
  return file([q(['Key', 'Mode', 'Menu', 'Call Type', 'Call Object', 'Call Object Call Type', 'Call Object TG/DMR ID', 'Digi Call Type', 'Content']),
    ...(cp.hotKeys ?? []).map((h: any, i: number) => {
      const dig = h.callType === 1, ana = h.callType === 0;
      const ct = dig && h.callObject >= 0 ? ctBy.get(h.callObject) : undefined;
      const obj = ct ? ct.name : ana && h.callObject >= 0 ? `QuickCall ${h.callObject + 1}` : 'Off';   // analog object = Analog Quick Call N
      const digi = dig ? HK_DIGI_CSV[h.digiCallType] ?? 'Off' : 'Off';
      const content = dig && (h.digiCallType === 3 || h.digiCallType === 5) && h.content !== 255 ? h.content + 1 : 0;   // Hot Text / State Information index
      return q([i + 1, h.mode === 0 ? 'Call' : 'Menu', HK_MENU_CSV[h.menu] ?? '', dig ? 'Digital' : ana ? 'Analog' : 'Off', obj, ct ? CALLTYPE[ct.type] ?? '' : '',
        'Group Call', ct ? ct.id : '', digi, content]); })]);
}


// ---------------------------------------------------------------- APRS.CSV (231 columns) — header kept VERBATIM (it carries two OEM quoting
// bugs: "Transmission Frequency"0…7 with the digit outside the quotes, and no comma between "…Frequency"7 and "LatiDegree1"; the data
// row has the matching missing comma). Values from the APRS element 0x02501000 (+0x200 text) and the Receive Filter 0x02501800.
// Pinned by OEM exports of the real codeplug and two synthetic codeplugs (every numeric APRS byte distinct); the OEM masks invalid
// bytes (e.g. roaming &1, slot &3, report channel ≥4000 → 0, bad BCD → 0) — valid data exports as the raw values below.
const APRS_HEAD = "\"Manual TX Interval[s]\",\"APRS Auto TX Interval[s]\",\"Support For Roaming\",\"Fixed Location Beacon\",\"LatiDegree\",\"LatiMinInt\",\"LatiMinMark\",\"North or South\",\"LongtiDegree\",\"LongtiMinInt\",\"LongtiMinMark\",\"East or West Hemisphere\",\"channel1\",\"slot1\",\"Aprs Tg1\",\"Call Type1\",\"channel2\",\"slot2\",\"Aprs Tg2\",\"Call Type2\",\"channel3\",\"slot3\",\"Aprs Tg3\",\"Call Type3\",\"channel4\",\"slot4\",\"Aprs Tg4\",\"Call Type4\",\"channel5\",\"slot5\",\"Aprs Tg5\",\"Call Type5\",\"channel6\",\"slot6\",\"Aprs Tg6\",\"Call Type6\",\"channel7\",\"slot7\",\"Aprs Tg7\",\"Call Type7\",\"channel8\",\"slot8\",\"Aprs Tg8\",\"Call Type8\",\"APRS TG\",\"Call Type\",\"Repeater Activation Delay[ms]\",\"APRS TX Tone\",\"TOCALL\",\"TOCALL SSID\",\"Your Call Sign\",\"Your SSID\",\"APRS Symbol Table\",\"APRS Map Icon\",\"Digipeater Path\",\"Enter Your Sending Text\",\"Transmission Frequency [MHz]\",\"Transmit Delay[ms]\",\"Send Sub Tone\",\"CTCSS\",\"DCS\",\"Prewave Time[ms]\",\"Transmit Power\",\"Receive Filter1\",\"Call Sign1\",\"SSID1\",\"Receive Filter2\",\"Call Sign2\",\"SSID2\",\"Receive Filter3\",\"Call Sign3\",\"SSID3\",\"Receive Filter4\",\"Call Sign4\",\"SSID4\",\"Receive Filter5\",\"Call Sign5\",\"SSID5\",\"Receive Filter6\",\"Call Sign6\",\"SSID6\",\"Receive Filter7\",\"Call Sign7\",\"SSID7\",\"Receive Filter8\",\"Call Sign8\",\"SSID8\",\"Receive Filter9\",\"Call Sign9\",\"SSID9\",\"Receive Filter10\",\"Call Sign10\",\"SSID10\",\"Receive Filter11\",\"Call Sign11\",\"SSID11\",\"Receive Filter12\",\"Call Sign12\",\"SSID12\",\"Receive Filter13\",\"Call Sign13\",\"SSID13\",\"Receive Filter14\",\"Call Sign14\",\"SSID14\",\"Receive Filter15\",\"Call Sign15\",\"SSID15\",\"Receive Filter16\",\"Call Sign16\",\"SSID16\",\"Receive Filter17\",\"Call Sign17\",\"SSID17\",\"Receive Filter18\",\"Call Sign18\",\"SSID18\",\"Receive Filter19\",\"Call Sign19\",\"SSID19\",\"Receive Filter20\",\"Call Sign20\",\"SSID20\",\"Receive Filter21\",\"Call Sign21\",\"SSID21\",\"Receive Filter22\",\"Call Sign22\",\"SSID22\",\"Receive Filter23\",\"Call Sign23\",\"SSID23\",\"Receive Filter24\",\"Call Sign24\",\"SSID24\",\"Receive Filter25\",\"Call Sign25\",\"SSID25\",\"Receive Filter26\",\"Call Sign26\",\"SSID26\",\"Receive Filter27\",\"Call Sign27\",\"SSID27\",\"Receive Filter28\",\"Call Sign28\",\"SSID28\",\"Receive Filter29\",\"Call Sign29\",\"SSID29\",\"Receive Filter30\",\"Call Sign30\",\"SSID30\",\"Receive Filter31\",\"Call Sign31\",\"SSID31\",\"Receive Filter32\",\"Call Sign32\",\"SSID32\",\"POSITION\",\"MIC-E\",\"OBJECT\",\"ITEM\",\"MESSAGE\",\"WX REPORT\",\"NMEA REPORT\",\"STATUS REPORT\",\"OTHER\",\"Transmission Frequency\"0,\"Transmission Frequency\"1,\"Transmission Frequency\"2,\"Transmission Frequency\"3,\"Transmission Frequency\"4,\"Transmission Frequency\"5,\"Transmission Frequency\"6,\"Transmission Frequency\"7\"LatiDegree1\",\"LatiMinInt1\",\"LatiMinMark1\",\"North or South1\",\"LongtiDegree1\",\"LongtiMinInt1\",\"LongtiMinMark1\",\"East or West Hemisphere1\",\"LatiDegree2\",\"LatiMinInt2\",\"LatiMinMark2\",\"North or South2\",\"LongtiDegree2\",\"LongtiMinInt2\",\"LongtiMinMark2\",\"East or West Hemisphere2\",\"LatiDegree3\",\"LatiMinInt3\",\"LatiMinMark3\",\"North or South3\",\"LongtiDegree3\",\"LongtiMinInt3\",\"LongtiMinMark3\",\"East or West Hemisphere3\",\"LatiDegree4\",\"LatiMinInt4\",\"LatiMinMark4\",\"North or South4\",\"LongtiDegree4\",\"LongtiMinInt4\",\"LongtiMinMark4\",\"East or West Hemisphere4\",\"LatiDegree_21\",\"LatiMinInt_21\",\"LatiMinMark_21\",\"North or South_21\",\"LongtiDegree_21\",\"LongtiMinInt_21\",\"LongtiMinMark_21\",\"East or West Hemisphere_21\",\"LatiDegree_22\",\"LatiMinInt_22\",\"LatiMinMark_22\",\"North or South_22\",\"LongtiDegree_22\",\"LongtiMinInt_22\",\"LongtiMinMark_22\",\"East or West Hemisphere_22\",\"LatiDegree_23\",\"LatiMinInt_23\",\"LatiMinMark_23\",\"North or South_23\",\"LongtiDegree_23\",\"LongtiMinInt_23\",\"LongtiMinMark_23\",\"East or West Hemisphere_23\"";
const bcd4v = (b: Buffer, o: number) => { let v = 0; for (let i = 0; i < 4; i++) { const x = b[o + i], hi = x >> 4, lo = x & 15; if (hi > 9 || lo > 9) return 0; v = v * 100 + hi * 10 + lo; } return v; };
const zs = (b: Buffer, o: number, n: number) => { let s = ''; for (let i = 0; i < n; i++) { const c = b[o + i]; if (c === 0 || c === 0xff) break; s += String.fromCharCode(c); } return s; };
export function exportAnytoneAprs(r: Buffer, filt?: Buffer, gd = false): string {
  const v: Array<string | number> = [r[0x0a], r[0x0b], r[0x78] & 1, 0];   // Fixed Location Beacon: OEM constant — 1 before its Optional Setting dialog has loaded, 0 after (Massi = the loaded state)
  for (const o of [0x0e, 0x0f, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15]) v.push(r[o]);
  for (let i = 0; i < 8; i++) { const ch = r.readUInt16LE(0x40 + 2 * i); v.push(ch < 4000 ? ch + 1 : 0, r[0x79 + i] & 3, bcd4v(r, 0x50 + 4 * i), r[0x70 + i]); }
  v.push(1, 0, r[0x81] & 15, r[0x0c], zs(r, 0x16, 6), r[0x1c], zs(r, 0x1d, 6), r[0x23], String.fromCharCode(r[0x39]), String.fromCharCode(r[0x3a]), zs(r, 0x24, 0x15),
    r.length > 0x200 ? zs(r, 0x200, 0x3d) : '', String(bcd4v(r, 0x01) / 1e5), r[0x05] * 20, r[0x06], r[0x07], r.readUInt16LE(0x08), r[0x3c] * 10, r[0x3b] & 3);
  for (let k = 0; k < 32; k++) { const f = filt ? filt.subarray(k * 8, k * 8 + 8) : Buffer.from([0, 0, 0, 0, 0, 0, 0, 16]); v.push(f[0], zs(f, 1, 6), f[7]); }
  for (let k = 0; k < 9; k++) v.push(k < 8 ? (r[0xa8] >> k) & 1 : r[0xa9] & 1);   // packet types POSITION…STATUS = +0xA8 bits 0–7, OTHER = +0xA9 bit0 (binary probe)
  const freqs = Array.from({ length: 8 }, (_, i) => String(bcd4v(r, 0xac + 4 * i) / 1e5));
  const fix: number[] = []; for (let i = 0; i < 7; i++) for (const o of [0xcd, 0xd4, 0xdb, 0xe2, 0xe9, 0xf0, 0xf7, 0xfe]) fix.push(r[o + i]);
  if (gd) { v[3] = 1; return file([APRS_HEAD.slice(0, APRS_HEAD.indexOf('"LatiDegree1"')), q(v) + ',' + q(freqs)]); }   // GD CPS: no Fix2–8 columns; Fixed Location Beacon stays 1
  const head = q(v) + ',' + q(freqs.slice(0, 7)) + ',"' + freqs[7] + '""' + fix[0] + '",' + q(fix.slice(1));
  return file([APRS_HEAD, head]);
}


// ---------------------------------------------------------------- OptionalSetting.CSV (177 columns, header VERBATIM incl. the OEM's empty
// column and missing comma). = the OEM 3.06 export AFTER its Optional Setting dialog has been opened (before that the OEM exports 0 for
// most fields). Column → byte map from an 11-codeplug binary probe + a calibration codeplug (General 0x02500000 = g, ext 0x02501400 = e):
// mostly raw bytes; hold times / STE time show ≥1; priority zones and startup channels +1; Ext_Opt1/2 are packed bits; VFO-scan
// limits print as VB Single, auto-repeater limits as Double. Columns no byte moves (Work_FMCH, MeasurePeriod, AprsTxFreq, …) are the
// OEM's constants.
const OS_HEAD = "\"Beep\",\"DSP\",\"KeyLock\",\"AutoPowerOff\",\"TOT\",\"Language\",\"StartDspSet\",\"Password\",\"Step\",\"SQL1\",\"SQL2\",\"PowerSave\",\"VOX\",\"VOX_Delay\",\"ScanType\",\"MicLevel\",\"RMV1\",\"RMV2\",\"STE_Type\",\"STE_Freq\",\"GroupTalkHold\",\"PersonTalkHold\",\"PreWave\",\"Preamble\",\"Work_FMCH\",\"FM_VFO\",\"Work_Zone1\",\"Work_Zone2\",\"FM_En\",\"Record_En\",\"FailAlarm\",\"MonType\",\"Lightness\",\"AutoBKLightTime\",\"Gps\",\"MsgRing\",\"FreqDis\",\"FmMon\",\"MainState\",\"SubMode\",\"TBST\",\"CallRing\",\"TmZone\",\"TalkTips\",\"OverVoice\",\"VoxHeadset\",\"Start_Char\",\"Reserved_Start_Char\",\"Password_Char\",\"Reserved_EMG_Kind\",\"Voice_Note\",\"SqOnVoice\",\"IdleWait\",\"MissCallFilter\",\"Boot_Sound\",\"TalkOverPoint\",\"MaxVol\",\"DigiStunKillEn\",\"Reserved_DigiKillEn\",\"RemoteMoniEn\",\"GpsReplyEn\",\"ContactOutSetEn\",\"Start_Char2\",\"PfLongTime\",\"VolNoteEn\",\"AutoRepeater\",\"DigiMoni\",\"AprsUpDate\",\"AprsTxFreq\",\"ManDownWait\",\"AnaHoldTime\",\"DateDisKind\",\"VfoScanFreq0\",\"VfoScanFreq1\",\"VfoScanFreq2\",\"VfoScanFreq3\",\"UhfAutoRep\",\"VhfAutoRep\",\"CurTalkPathHold\",\"PriZoneA\",\"PriZoneB\",\"EnSoundEffect\",\"MsgOacsuSet\",\"DigiMoniCc\",\"DigiMoniId\",\"LastCallDis\",\"EarMaxVol\",\"GpsTextUsed\",\"RecordDelay\",\"CallModeDisKind\",\"BlueToothOn\",\"MicInBlueTooth\",\"SpkInBlueTooth\",\"WtRecordNote\",\"MeasurePeriod\",\"BhtMicGain\",\"BhtSpkGain\",\"ChanNumDisKind\",\"MenuDisWorkContact\",\"WanderPerod\",\"Ext_Opt1\",\"WanderEffectWait\",\"Ext_Opt2\",\"Scan_Pri_Current\",\"GroupCallS_Ext\",\"Contact_Compression\",\"RX_Contact_Compression\",\"File_Optimization\",\"AutoRepFreq0\",\"AutoRepFreq1\",\"AutoRepFreq2\",\"AutoRepFreq3\",\"AutoRepeaterB\",\"BookOwnId\",\"AprsDistanceDis\",\"StartChUse\",\"StartZone1\",\"StartZone2\",\"StartCurChan1\",\"StartCurChan2\",\"MenuLowPower\",\"BsModeCheck\",\"TimeBsCheck\",\"BsCheckTimes\",\"FixRomanStartOp\",\"TxDimWait\",\"DiviDisEn\",\"LastHeardChanSet\",\"ChanNameColour\",\"OutRepNote\",\"RxDimWait\",\"TimeRoamOn\",\"CurRoamZone\",\"RoamEffectChanDis\",\"FixTimeMute\",\"comVersion\",\"OutNoteTimes\",\"StartTestGps\",\"StartResetEn\",\"BhtHoldTime\",\"BhtHoldDelay\",\"WxAlarmSign\",\"BhtPttHold\",\"UhfAutoRep2\",\"VhfAutoRep2\",\"CurUhfAutoRep\",\"CurVhfAutoRep\",\"PttSleepTime\",\"GpsMode\",\"SteTime\",\"CallSignColour\",\"AutoRepMinFreqV2\",\"AutoRepMaxFreqV2\",\"AutoRepMinFreqU2\",\"autoRepMaxFreqU2\",\"DialGroupHold\",\"DialPrivateHold\",\"ChanNameColourB\",\"DigiEmgKind\",\"WorkCharDisColour\",\"bkpic\",\"TotPreEn\",\"TxAgcCon\",\"ZoneNameColourA\",\"ZoneNameColourB\",\"ApoKind\",\"SmsFormat\",\"ChanDisCtr\",\"AnaSqOnVoice\",\"DateDisFormat\",\"AnaMic\",\"ZoneBarsEn\",,\"VcallRpheader\"\"SateLocalKind\",\"SateTxPower\",\"SateAnaSql\",\"SateAosLimit\"";
const vbSingle = (x: number) => { const f = Math.fround(x); return String(Number(f.toPrecision(7))); };
const fq = (b: Buffer, o: number) => b.readUInt32LE(o) / 1e5;
const asc = (b: Buffer, o: number, n: number) => { let s = ''; for (let i = 0; i < n; i++) { const c = b[o + i]; if (c === 0 || c === 0xff) break; s += String.fromCharCode(c); } return s; };
type OsCol = ['g' | 'e', number, 'raw' | 'm1' | 'p1' | 'f1' | 'fd' | 'str' | 'vox' | 'x1' | 'x2' | 'rmv', number?] | ['c', string | number];
const G = (o: number, k: OsCol[2] = 'raw', n?: number): OsCol => ['g', o, k, n];
const E = (o: number, k: OsCol[2] = 'raw'): OsCol => ['e', o, k];
const C = (v: string | number): OsCol => ['c', v];
/** One spec drives both export and import (column order = the OEM header). */
const OS_COLS: OsCol[] = [   // RMV1/RMV2 follow +0x01 in every OEM probe ('rmv' = export only)
  ...Array.from({ length: 16 }, (_, o) => G(o)), G(0x01, 'rmv'), G(0x01, 'rmv'), G(0x17), G(0x18), G(0x19, 'm1'), G(0x1a, 'm1'), G(0x1b), G(0x1c), C(0), G(0x1e), G(0x1f), G(0x20), G(0x21), G(0x22),
  ...[0x24, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x2b, 0x2c, 0x2d, 0x2e, 0x2f, 0x30, 0x31, 0x32].map((o) => G(o)), G(0x33, 'vox'),
  G(0x600, 'str', 14), C(''), G(0x620, 'str', 8), C(0), ...[0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x3b, 0x3c].map((o) => G(o)),
  C(0), G(0x3e), G(0x3f), G(0x40), G(0x610, 'str', 14), G(0x46), G(0x47), G(0x48), G(0x49), C(0), C(445), G(0x4f), G(0x50), G(0x51),
  G(0x58, 'f1'), G(0x5c, 'f1'), G(0x60, 'f1'), G(0x64, 'f1'), C(0), C(0), G(0x6e), G(0x6f, 'p1'), G(0x70, 'p1'), G(0x57), G(0x71), G(0x4a), G(0x4b), G(0x4d), G(0x52), G(0x53),
  G(0xae), G(0xaf), G(0xb1), G(0xb2), G(0xb3), G(0xb4), C(5), G(0xb6), G(0xb7), G(0xb8), G(0xb9), G(0xba), G(0xbd, 'x1'), G(0xbf), G(0xc2, 'x2'), C(0), C(0), C(0), C(0), C(0),
  G(0xc4, 'fd'), G(0xc8, 'fd'), G(0xcc, 'fd'), G(0xd0, 'fd'), G(0xd4), G(0xd5), G(0xd6), G(0xd7), G(0xd8), G(0xd9), G(0xda, 'p1'), G(0xdb, 'p1'), C(0),
  ...[0xdd, 0xde, 0xdf, 0xe0, 0xe1, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7].map((o) => G(o)), C(0), G(0xe8), G(0xe9), G(0x34), G(0xea), G(0xeb), G(0xec), G(0xed), G(0xee),
  E(0x20), E(0x21), C(0), C(0), C(0), C(0), E(0x34), E(0x35), E(0x36, 'm1'), G(0xbc), E(0x24, 'fd'), E(0x28, 'fd'), E(0x2c, 'fd'), E(0x30, 'fd'), E(0x37, 'm1'), E(0x38, 'm1'),
  E(0x39), E(0x3a), G(0xc0), G(0xc1), E(0x3b), E(0x3c), E(0x3d), E(0x3e), E(0x3f), G(0xc3), E(0x40), E(0x41), E(0x42), E(0x43), E(0x44), C(2), C(0), C(0), C(0), C(0)];
export function exportAnytoneOptionalSetting(g: Buffer, e: Buffer): string {
  const v = OS_COLS.map((c) => {
    if (c[0] === 'c') return c[1];
    const b = c[0] === 'g' ? g : e, o = c[1];
    switch (c[2]) {
      case 'm1': return Math.max(1, b[o]);
      case 'p1': return b[o] + 1;
      case 'f1': return vbSingle(fq(b, o));
      case 'fd': return String(fq(b, o));
      case 'str': return asc(b, o, c[3] ?? 16);
      case 'vox': return b[o] || (g[0x3c] ? 1 : 0);   // the OEM's dialog also turns VoxHeadset on when Remote Stun/Kill (+0x3C) is set
      case 'x1': return ((g[0xbd] & 1) << 2) | ((g[0xbe] & 1) << 3) | (((g[0xbe] >> 1) & 1) << 4) | (((g[0xbe] >> 3) & 1) << 5);   // GPS imperial, knob/keypad/side lock
      case 'x2': return (g[0xc2] & 1) | ((g[0xbb] & 0x0f) << 4);   // show last heard, key-tone level
      default: return b[o];
    }
  });
  return file([OS_HEAD, q(v)]);
}
/** Inverse: OptionalSetting.CSV row → patched copies of the General / ext buffers (constants and derived columns are skipped). */
export function importAnytoneOptionalSetting(row: string[], g0: Buffer, e0: Buffer): { g: Buffer; e: Buffer } {
  const g = Buffer.from(g0), e = Buffer.from(e0); const n = (s: string) => { const x = parseFloat(s); return Number.isFinite(x) ? x : 0; };
  OS_COLS.forEach((c, i) => {
    if (c[0] === 'c' || c[2] === 'rmv' || row[i] === undefined) return;
    const b = c[0] === 'g' ? g : e, o = c[1], s = row[i];
    switch (c[2]) {
      case 'm1': if (!(b[o] === 0 && n(s) === 1)) b[o] = n(s) & 0xff; break;   // 0 exports as 1 — keep a 0 that still reads 1
      case 'p1': b[o] = (n(s) - 1) & 0xff; break;
      case 'f1': case 'fd': if (Math.abs(fq(b, o) - n(s)) > 1e-4) b.writeUInt32LE(Math.round(n(s) * 1e5) >>> 0, o); break;
      case 'str': { const len = c[3] ?? 16; if (asc(b, o, len) !== s) { b.fill(0, o, o + len); Buffer.from(s.slice(0, len), 'latin1').copy(b, o); } break; }
      case 'vox': if (!(b[o] === 0 && g[0x3c] && n(s) === 1)) b[o] = n(s) & 0xff; break;
      case 'x1': { const x = n(s); g[0xbd] = (g[0xbd] & ~1) | ((x >> 2) & 1); g[0xbe] = (g[0xbe] & ~0x0b) | ((x >> 3) & 1) | (((x >> 4) & 1) << 1) | (((x >> 5) & 1) << 3); break; }
      case 'x2': { const x = n(s); g[0xc2] = (g[0xc2] & ~1) | (x & 1); g[0xbb] = (x >> 4) & 0x0f; break; }
      default: b[o] = n(s) & 0xff;
    }
  });
  return { g, e };
}
