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
  const members = (idx: number[]) => [idx.map(chName).join('|'), idx.map((i) => f5(chBy.get(i)?.rxMHz ?? 0)).join('|'), idx.map((i) => f5(chBy.get(i)?.txMHz ?? 0)).join('|')];

  out['RadioIDList.CSV'] = file([q(['No.', 'Radio ID', 'Name']), ...(cp.radioIds ?? []).map((r: any, i: number) => q([i + 1, r.id, r.name]))]);

  out['Zone.CSV'] = file([q(['No.', 'Zone Name', 'Zone Channel Member', 'Zone Channel Member RX Frequency', 'Zone Channel Member TX Frequency', 'A Channel',
    'A Channel RX Frequency', 'A Channel TX Frequency', 'B Channel', 'B Channel RX Frequency', 'B Channel TX Frequency', 'Zone Hide ']),
  ...(cp.zones ?? []).map((z: any, i: number) => { const m: number[] = z.members ?? []; const a = m[z.aPos ?? 0], b = m[z.bPos ?? 0];
    const one = (k: number | undefined) => (k === undefined ? ['', '', ''] : [chName(k), f5(chBy.get(k)?.rxMHz ?? 0), f5(chBy.get(k)?.txMHz ?? 0)]);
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

  const pri = (v: number) => (v === 0xffff || v === undefined ? ['Off', '', ''] : v === 0 ? ['Current Channel', '', ''] : [chName(v - 1), f5(chBy.get(v - 1)?.rxMHz ?? 0), f5(chBy.get(v - 1)?.txMHz ?? 0)]);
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
