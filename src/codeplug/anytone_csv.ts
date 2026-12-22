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

export function anytoneExpLst(): string { return file([String(ANYTONE_CSV_FILES.length), ...ANYTONE_CSV_FILES.map((f, i) => `${i},"${f}"`)]); }

const CALLTYPE = ['Private Call', 'Group Call', 'All Call'];
const ALERT = ['None', 'Ring', 'Online Alert'];

/** Export the list-type sections (everything except Channel / APRS / OptionalSetting / AlertTone, which have their own encoders). */
export function exportAnytoneLists(cp: Cp): Record<string, string> {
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
  out['5ToneEncode.CSV'] = file([q(['NO.', 'Encode ID', 'Encode/Decode Standard', 'Time Of Encode Tone[ms]', 'Name']),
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

export function exportAnytoneChannels(cp: Cp, rawCh?: Map<number, Buffer>): string {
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
  const lines = [q(CH_HEAD), ...(cp.channels ?? []).map((c: any) => row(c, c.index + 1, c.name)),
    ...(cp.vfoChannels ?? []).map((c: any, k: number) => row(c, 4001 + k, `Channel VFO ${k ? 'B' : 'A'}`))];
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
