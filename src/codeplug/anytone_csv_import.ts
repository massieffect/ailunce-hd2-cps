// Anytone D878UVII / GD-AT10G — OEM "Tool ▸ Import": the inverse of anytone_csv.ts. Parses the OEM's .CSV files back into codeplug
// sections (the same shapes main's download() returns), resolving references by NAME exactly like the OEM CSV format carries them
// (Contact + TG/DMR ID, Radio ID name, Scan List / Receive Group List names, zone/scan members by name + RX/TX frequency).
// A section is replaced only if its file was given. Round-trip contract (verify.ts): import(export(cp)) re-exports byte-identical.

/* eslint-disable @typescript-eslint/no-explicit-any */
import { CTCSS_HZ } from './anytone.js';
import { exportAnytoneHotKeys as exportHotKeysFor, importAnytoneOptionalSetting } from './anytone_csv.js';

/** OEM CSV → rows of fields (quoted fields, commas inside quotes kept, CRLF/LF, trailing commas tolerated). Row 0 = header. */
export function parseOemCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let f = ''; let inq = false; let any = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inq) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else inq = false; } else f += ch; continue; }
    if (ch === '"') { inq = true; any = true; continue; }
    if (ch === ',') { row.push(f); f = ''; any = true; continue; }
    if (ch === '\r') continue;
    if (ch === '\n') { if (any || f) row.push(f); if (row.length) rows.push(row); row = []; f = ''; any = false; continue; }
    f += ch; any = true;
  }
  if (any || f) row.push(f); if (row.length) rows.push(row);
  return rows;
}
const col = (rows: string[][]) => { const h = rows[0] ?? []; const ix = new Map(h.map((n, i) => [n.trim(), i])); return (r: string[], name: string) => r[ix.get(name) ?? -1] ?? ''; };
const num = (s: string, d = 0) => { const v = parseFloat(s); return Number.isFinite(v) ? v : d; };
const idx = (list: string[], s: string, d = 0) => { const i = list.indexOf(s); return i < 0 ? d : i; };

const CALLTYPE = ['Private Call', 'Group Call', 'All Call'];
const ALERT = ['None', 'Ring', 'Online Alert'];
const CH_TYPES = ['A-Analog', 'D-Digital', 'A+D TX A', 'D+A TX D'];
const CH_PWR = ['Low', 'Mid', 'High', 'Turbo'];
const CH_ADMIT = ['Always', 'ChannelFree', 'Different Color Code', 'Same Color Code'];
const CH_BUSY = ['Off', 'Different CDT', 'Channel Free'];
const CH_SQL = ['Carrier', 'CTCSS/DCS'];
const CH_OPT = ['Off', 'DTMF', '2Tone', '5Tone'];
const CH_PTTID = ['Off', 'Start', 'End', 'Start&End'];
const CH_APRS_TYPE = ['Off', 'Analog', 'Digital'];
const CH_ANA_PTT = ['Off', 'Start Of Transmission', 'End Of Transmission'];
const PRISEL = ['Off', 'Priority Channel Select1', 'Priority Channel Select2', 'Priority Channel Select1 + Priority Channel Select2'];
const REVERT = ['Selected', 'Selected + TalkBack', 'Priority Channel Select1', 'Priority Channel Select2', 'Last Called', 'Last Used', 'Priority Channel Select1 + TalkBack', 'Priority Channel Select2 + TalkBack'];
const FT_STD = ['ZVEI1', 'ZVEI2', 'ZVEI3', 'PZVEI', 'DZVEI', 'PDZVEI', 'CCIR1', 'CCIR2', 'PCCIR', 'EEA', 'EuroSignal', 'NATEL', 'MODAT', 'CCITT', 'EIA'];
const dtmfIn = (s: string) => String(s ?? '').toUpperCase().replace(/E/g, '*').replace(/F/g, '#');

function tone(s: string, customHz: number): any {
  const t = (s ?? '').trim();
  if (!t || t === 'Off') return { type: 'off' };
  const m = /^D(\d{3})([NI])$/.exec(t); if (m) return { type: m[2] === 'I' ? 'dcsI' : 'dcsN', code: parseInt(m[1], 10) };
  const hz = num(t); if (!hz) return { type: 'off' };
  return CTCSS_HZ.some((h) => Math.abs(h - hz) < 0.05) ? { type: 'ctcss', hz } : { type: 'ctcss', hz: hz || customHz, custom: true };
}

/** Import the given files (name → text) onto `cp` (the current codeplug, for bases and name lookups). Returns the replaced sections. */
export function importAnytoneCsv(cp: any, files: Record<string, string>): { sections: Record<string, any>; warnings: string[] } {
  const out: Record<string, any> = {}; const warn: string[] = [];
  const rowsOf = (f: string) => (files[f] ? parseOemCsv(files[f]) : null);

  // contacts, radio IDs first (channels reference them by name)
  const tg = rowsOf('TalkGroups.CSV');
  if (tg) { const g = col(tg); out.contacts = tg.slice(1).map((r, i) => ({ index: i, id: num(g(r, 'Radio ID')), name: g(r, 'Name'), type: idx(CALLTYPE, g(r, 'Call Type'), 1), alert: idx(ALERT, g(r, 'Call Alert')) })); }
  const contacts: any[] = out.contacts ?? cp.contacts ?? [];
  const rid = rowsOf('RadioIDList.CSV');
  if (rid) { const g = col(rid); out.radioIds = rid.slice(1).map((r, i) => ({ index: i, id: num(g(r, 'Radio ID')), name: g(r, 'Name') })); }
  const radioIds: any[] = out.radioIds ?? cp.radioIds ?? [];
  const rg = rowsOf('ReceiveGroupCallList.CSV');
  if (rg) { const g = col(rg); out.groupLists = rg.slice(1).map((r, i) => { const names = g(r, 'Contact').split('|'), ids = g(r, 'Contact TG/DMR ID').split('|');
    return { index: i, name: g(r, 'Group Name'), members: names.map((n, k) => contacts.find((c) => c.name === n && String(c.id) === ids[k])?.index ?? contacts.find((c) => c.name === n)?.index).filter((x) => x !== undefined) }; }); }
  const groupLists: any[] = out.groupLists ?? cp.groupLists ?? [];

  // channels (scan-list refs resolved after the scan lists are known)
  const chRows = rowsOf('Channel.CSV'); const scanNameOf = new Map<number, string>();
  if (chRows) {
    const g = col(chRows); const hasCol = new Set((chRows[0] ?? []).map((x) => x.trim()));   // GD-AT10G file: 52 cols, "Color Code"
    const baseBy = new Map<number, any>(); for (const c of cp.channels ?? []) baseBy.set(c.index, c); for (const c of cp.vfoChannels ?? []) baseBy.set(c.index, c);
    const chans: any[] = []; const vfos: any[] = [];
    for (const r of chRows.slice(1)) {
      const no = num(g(r, 'No.')); if (!no) continue; const slot = no - 1; const base = baseBy.get(slot) ?? {};
      const custom = num(g(r, 'Custom CTCSS'), 251.1); const mode = idx(CH_TYPES, g(r, 'Channel Type'));
      const ctName = g(r, 'Contact'), ctId = g(r, 'Contact TG/DMR ID');
      const ct = contacts.find((c) => c.name === ctName && String(c.id) === ctId) ?? contacts.find((c) => c.name === ctName);
      const rd = radioIds.find((x) => x.name === g(r, 'Radio ID'));
      const glName = g(r, 'Receive Group List'); const gl = groupLists.find((x) => x.name === glName);
      const aes = g(r, 'Digital Encryption');
      const c = { ...base, index: slot, num: chans.length + 1, name: g(r, 'Channel Name'), rxMHz: num(g(r, 'Receive Frequency')), txMHz: num(g(r, 'Transmit Frequency')),
        mode, power: idx(CH_PWR, g(r, 'Transmit Power'), 2), wide: g(r, 'Band Width') === '25K',
        rxTone: tone(g(r, 'CTCSS/DCS Decode'), custom), txTone: tone(g(r, 'CTCSS/DCS Encode'), custom),
        contactIndex: ct ? ct.index : 0xffff, radioId: rd ? rd.index : (base.radioId ?? 0),
        admit: idx(mode === 0 || mode === 2 ? CH_BUSY : CH_ADMIT, g(r, 'Busy Lock/TX Permit')), squelchMode: idx(CH_SQL, g(r, 'Squelch Mode')),
        optSignal: idx(CH_OPT, g(r, 'Optional Signal')), dtmfID: num(g(r, 'DTMF ID'), 1) - 1, twoToneID: num(g(r, '2Tone ID'), 1) - 1, fiveToneID: num(g(r, '5Tone ID'), 1) - 1,
        pttID: idx(CH_PTTID, g(r, 'PTT ID')), colorCode: num(g(r, hasCol.has('RX Color Code') ? 'RX Color Code' : 'Color Code')), slot2: g(r, 'Slot') === '2',
        scanListIndex: 0xff, rxGroupIndex: gl ? gl.index : 0xff, rxOnly: g(r, 'PTT Prohibit') === 'On', reverse: g(r, 'Reverse') === 'On',
        slotSuit: g(r, 'Slot Suit') === 'On', encEnhanced: g(r, 'AES Digital Encryption') === 'Enhanced Encryption', aesKeyIndex: aes === 'Off' ? 0 : num(aes),
        callConfirm: g(r, 'Call Confirmation') === 'On', talkaround: g(r, 'Talk Around(Simplex)') === 'On', workAlone: g(r, 'Work Alone') === 'On',
        twoToneDecode: num(g(r, '2TONE Decode'), 1) - 1, ranging: g(r, 'Ranging') === 'On', rxAPRS: g(r, 'APRS RX') === 'On',
        anaAprsPtt: idx(CH_ANA_PTT, g(r, 'Analog APRS PTT Mode')), digAprsPtt: g(r, 'Digital APRS PTT Mode') === 'On' ? 1 : 0, aprsReportType: idx(CH_APRS_TYPE, g(r, 'APRS Report Type')),
        digAprsReportCh: num(g(r, 'Digital APRS Report Channel'), 1) - 1, freqCorrection: num(g(r, 'Correct Frequency[Hz]')), smsConfirm: g(r, 'SMS Confirmation') === 'On',
        excludeRoaming: g(r, 'Exclude channel from roaming') === '1', dmrMode: num(g(r, 'DMR MODE')), dataAckDisable: g(r, 'DataACK Disable') === '1',
        r5toneBot: num(g(r, 'R5toneBot')), r5toneEot: num(g(r, 'R5ToneEot')), autoScan: g(r, 'Auto Scan') === '1', anaAprsMute: g(r, 'Ana Aprs Mute') === '1',
        talkerAlias: g(r, 'Send Talker Alias') === '1',
        arc4KeyIndex: hasCol.has('ARC4') ? num(g(r, 'ARC4')) : (base.arc4KeyIndex ?? 0), extendEncType: hasCol.has('ex_emg_kind') ? num(g(r, 'ex_emg_kind')) : (base.extendEncType ?? 0),
        txColorCode: hasCol.has('TxCC') ? num(g(r, 'TxCC')) : num(g(r, hasCol.has('RX Color Code') ? 'RX Color Code' : 'Color Code')) };   // GD file has no TxCC → TX CC = RX CC
      if (glName !== 'None' && !gl) warn.push(`channel ${no}: Receive Group List "${glName}" not found`);
      if (ctName && !ct) warn.push(`channel ${no}: contact "${ctName}" not found`);
      const sl = g(r, 'Scan List'); if (sl && sl !== 'None') scanNameOf.set(slot, sl);
      if (slot >= 4000) vfos.push(c); else chans.push(c);
    }
    out.channels = chans; if (vfos.length) out.vfoChannels = vfos;
  }
  const channels: any[] = out.channels ?? cp.channels ?? [];
  // channel lookup for member lists: name + RX + TX frequency (names may repeat)
  const chFind = (name: string, rx?: string, tx?: string) => (channels.find((c) => c.name === name && (rx === undefined || Math.abs(c.rxMHz - num(rx)) < 1e-6) && (tx === undefined || Math.abs(c.txMHz - num(tx)) < 1e-6))
    ?? channels.find((c) => c.name === name))?.index;
  const memberList = (names: string, rxs: string, txs: string) => { if (!names) return []; const n = names.split('|'), a = rxs.split('|'), b = txs.split('|'); return n.map((x, k) => chFind(x, a[k], b[k])).filter((x) => x !== undefined) as number[]; };

  const sc = rowsOf('ScanList.CSV');
  if (sc) { const g = col(sc); out.scanLists = sc.slice(1).map((r, i) => {
    const pri = (p: string) => { const v = g(r, p); if (v === 'Off' || !v) return 0xffff; if (v === 'Current Channel') return 0; const k = chFind(v, g(r, `${p} RX Frequency`), g(r, `${p} TX Frequency`)); return k === undefined ? 0xffff : k + 1; };
    const t10 = (s: string) => Math.round(num(g(r, s)) * 10);
    return { index: i, name: g(r, 'Scan List Name'), members: memberList(g(r, 'Scan Channel Member'), g(r, 'Scan Channel Member RX Frequency'), g(r, 'Scan Channel Member TX Frequency')),
      priSelect: idx(PRISEL, g(r, 'Priority Channel Select')), priCh1: pri('Priority Channel 1'), priCh2: pri('Priority Channel 2'), revert: idx(REVERT, g(r, 'Revert Channel')),
      lookBackA: t10('Look Back Time A[s]'), lookBackB: t10('Look Back Time B[s]'), dropout: t10('Dropout Delay Time[s]'), dwell: t10('Dwell Time[s]') }; }); }
  const scanLists: any[] = out.scanLists ?? cp.scanLists ?? [];
  if (out.channels) for (const c of out.channels) { const n = scanNameOf.get(c.index); if (n) { const s = scanLists.find((x) => x.name === n); if (s) c.scanListIndex = s.index; else warn.push(`channel ${c.index + 1}: Scan List "${n}" not found`); } }

  const zr = rowsOf('Zone.CSV');
  if (zr) { const g = col(zr); const baseZ = new Map<number, any>(); for (const z of cp.zones ?? []) baseZ.set(z.index, z);
    out.zones = zr.slice(1).map((r, i) => { const members = memberList(g(r, 'Zone Channel Member'), g(r, 'Zone Channel Member RX Frequency'), g(r, 'Zone Channel Member TX Frequency'));
      const pos = (p: string) => { const k = chFind(g(r, p), g(r, `${p} RX Frequency`), g(r, `${p} TX Frequency`)); const j = k === undefined ? 0 : members.indexOf(k); return j < 0 ? 0 : j; };
      return { ...(baseZ.get(i) ?? {}), index: i, name: g(r, 'Zone Name'), members, aPos: pos('A Channel'), bPos: pos('B Channel'), hidden: g(r, 'Zone Hide') === '1' }; }); }

  const sms = rowsOf('PrefabricatedSMS.CSV'); if (sms) { const g = col(sms); out.sms = sms.slice(1).map((r, i) => ({ index: i, text: g(r, 'Text') })); }
  const fm = rowsOf('FM.CSV'); if (fm) { const g = col(fm); out.fmChannels = fm.slice(1).map((r, i) => ({ index: i, freqMHz: num(g(r, 'Frequency[MHz]')), scan: g(r, 'Scan') === 'Add' })); }
  const ab = rowsOf('AnalogAddressBook.CSV'); if (ab) { const g = col(ab); out.dtmf = ab.slice(1).map((r, i) => ({ index: i, number: dtmfIn(g(r, 'Number')), name: g(r, 'Name') })); }
  const ofs = rowsOf('AutoRepeaterOffsetFrequencys.CSV'); if (ofs) { const g = col(ofs); out.offsetFreqs = ofs.slice(1).map((r) => { const v = g(r, 'Offset Frequency'); return /KHz/i.test(v) ? num(v) / 1000 : num(v); }); }
  const rc = rowsOf('RoamingChannel.CSV'); if (rc) { const g = col(rc); out.roamCh = rc.slice(1).map((r, i) => ({ index: i, rxMHz: num(g(r, 'Receive Frequency')), txMHz: num(g(r, 'Transmit Frequency')), colorCode: num(g(r, 'Color Code')), slot: g(r, 'Slot') === 'Slot2' ? 1 : 0, name: g(r, 'Name') })); }
  const roamCh: any[] = out.roamCh ?? cp.roamCh ?? [];
  const rz = rowsOf('RoamingZone.CSV'); if (rz) { const g = col(rz); out.roamZone = rz.slice(1).map((r, i) => ({ index: i, name: g(r, 'Name'), members: g(r, 'Roaming Channel Member').split('|').filter(Boolean).map((n) => roamCh.find((x) => x.name === n)?.index).filter((x) => x !== undefined) })); }
  const t2 = rowsOf('2ToneEncode.CSV'); if (t2) { const g = col(t2); out.twoTone = t2.slice(1).map((r) => ({ index: num(g(r, 'NO.')) - 1, toneA: num(g(r, '1st Tone Frequency[Hz]')), toneB: num(g(r, '2nd Tone Frequency[Hz]')), name: g(r, 'Name') })); }
  const t5 = rowsOf('5ToneEncode.CSV'); if (t5) { const g = col(t5); out.fiveTone = t5.slice(1).map((r) => ({ index: num(g(r, 'NO.')) - 1, id: g(r, 'Encode ID').toLowerCase(), standard: idx(FT_STD, g(r, 'Encode/Decode Standard')), toneMs: num(g(r, 'Time Of Encode Tone[ms]'), 70), name: g(r, 'Name') })); }
  const st = rowsOf('HotKey_State.CSV'); if (st) { const g = col(st); const a = Array.from({ length: 32 }, () => ''); for (const r of st.slice(1)) { const n = num(g(r, 'No.')); if (n >= 1 && n <= 32) a[n - 1] = g(r, 'State Content'); } out.statusMsgs = a; }
  const gr = rowsOf('GPSRoaming.CSV'); if (gr) { const g = col(gr); out.gpsRoam = gr.slice(1).map((r) => { const mm = (s: string) => { const [a, b] = g(r, s).split('.'); return [num(a), num(b)]; };
    const [latMin, latMark] = mm('Latitude Minute'), [lonMin, lonMark] = mm('Longtitude Minute');
    return { on: g(r, 'OnOff') === '1', zone: num(g(r, 'Zone'), 255), latDeg: num(g(r, 'Latitude Degree')), latMin, latMark, south: g(r, 'North or South') === '1', lonDeg: num(g(r, 'Longtitude Degree')), lonMin, lonMark, west: g(r, 'East or West') === '1', radius: num(g(r, 'Radius(Meter)')) }; }); }
  const dc = rowsOf('DigitalContactList.CSV'); if (dc) { const g = col(dc); out.users = dc.slice(1).map((r) => ({ id: num(g(r, 'Radio ID')), callsign: g(r, 'Callsign'), name: g(r, 'Name'), city: g(r, 'City'), state: g(r, 'State'), country: g(r, 'Country'), remarks: g(r, 'Remarks'), callType: idx(CALLTYPE, g(r, 'Call Type'), 0), alert: idx(ALERT, g(r, 'Call Alert')) })); }
  const dt = rowsOf('DTMFEncode.CSV'); if (dt) { const g = col(dt); const m: Record<string, string> = {}; for (let k = 1; k <= 16; k++) m[`dtmfM${k}`] = ''; for (const r of dt.slice(1)) { const n = num(g(r, 'DTMF ID')); if (n >= 1 && n <= 16) m[`dtmfM${n}`] = dtmfIn(g(r, 'DTMF Encode')); } out.dtmfM = m; }
  // Hot keys / Quick Call / Alert Tone: labels don't encode every raw value (e.g. any non-zero Mode prints "Menu"), so a row that
  // still exports the same as the radio's record keeps the radio's bytes; only changed rows are parsed.
  const qc = rowsOf('HotKey_QuickCall.CSV');
  if (qc && cp.quickCalls) { const g = col(qc); const OP = ['Off', 'DTMF', '2Tone', '5Tone'];
    out.quickCalls = cp.quickCalls.map((k: any, i: number) => { const r = qc[i + 1]; if (!r) return { ...k };
      const opType = idx(OP, g(r, 'Operation Type')); const id = g(r, 'Call ID'); return { opType, callId: !opType || id === 'Off' ? 0xff : num(id) - 1 }; }); }
  const hk = rowsOf('HotKey_HotKey.CSV');
  if (hk && cp.hotKeys) { const MENU = ['Off', 'SMS', 'New SMS', 'Hot Text', 'Received SMS', 'Send SMS', 'Contact List', 'Manual Dial', 'Call Log', 'Dialed Call', 'Received Call', 'Missed Call', 'Zone', 'Radio Set', 'Channel Set'];
    const DIGI: Record<string, number> = { 'Group Call': 0, 'Person Call': 1, 'All Call': 2, 'Hot Text': 3, 'Call Tip': 4, 'State Information': 5 };
    const before = parseOemCsv(exportHotKeysFor(cp));
    out.hotKeys = cp.hotKeys.map((h: any, i: number) => { const r = hk[i + 1]; if (!r || before[i + 1]?.join('\u0001') === r.join('\u0001')) return { ...h };
      const [, mode, menu, ct, obj, , , tgid, digi, content] = r; const dig = ct === 'Digital', ana = ct === 'Analog';
      const contact = dig ? contacts.find((c) => c.name === obj && String(c.id) === tgid) ?? contacts.find((c) => c.name === obj) : undefined;
      const qcm = ana ? /^QuickCall (\d+)$/.exec(obj ?? '') : null;
      return { ...h, mode: mode === 'Call' ? 0 : 1, menu: menu ? idx(MENU, menu, 0xff) : 0xff, callType: dig ? 1 : ana ? 0 : 0xff,
        callObject: contact ? contact.index : qcm ? num(qcm[1]) - 1 : -1, digiCallType: dig ? (DIGI[digi] ?? 0xff) : 0xff, content: num(content) > 0 ? num(content) - 1 : 0xff }; }); }
  const at = rowsOf('AlertTone.CSV');
  if (at && at[1]) { const v = at[1].map((x) => num(x)); const keys = ['callToneMelody', 'idleToneMelody', 'resetToneMelody', 'callEndToneMelody', 'allCallToneMelody'];
    const m: Record<string, string> = {}; keys.forEach((k, gi) => { const p: string[] = []; for (let i = 0; i < 5; i++) p.push(`${v[gi * 10 + i * 2] ?? 0}:${Math.round((v[gi * 10 + i * 2 + 1] ?? 0) / 10)}`); m[k] = p.join(', '); });
    out.alertTones = m; }
  const osr = rowsOf('OptionalSetting.CSV');
  if (osr && osr[1] && cp.settings && cp.rawExt) out.settingsRaw = importAnytoneOptionalSetting(osr[1], cp.settings, cp.rawExt);
  // APRS.CSV → the APRS dialog model (Receive Filter / packet-type columns are CSV-only in the OEM and are kept as read).
  const ap = rowsOf('APRS.CSV');
  if (ap && ap[1] && cp.aprs) { const r = ap[1].slice(); const j = r.findIndex((x) => /^[^"]*"[^"]*$/.test(x));   // the OEM's missing comma: freq7"latDeg2
    if (j >= 0) { const [x, y] = r[j].split('"'); r.splice(j, 1, x, y); }
    const n = (i: number) => num(r[i]); const a = JSON.parse(JSON.stringify(cp.aprs));
    a.manualTx = n(0); a.autoTx = n(1); a.roaming = n(2);
    const fk = ['latDeg', 'latMin', 'latHund', 'south', 'lonDeg', 'lonMin', 'lonHund', 'west'];
    fk.forEach((k, i) => { a.fixes[0][k] = n(4 + i); });
    for (let i = 0; i < 8; i++) { const ch = n(12 + i * 4); a.reports[i] = { channel: ch ? ch - 1 : (cp.aprs.reports[i]?.channel >= 4000 ? cp.aprs.reports[i].channel : 4002), slot: n(13 + i * 4), tg: n(14 + i * 4), callType: n(15 + i * 4) }; }
    a.repDelay = n(46); a.txTone = n(47); a.destCall = r[48] ?? ''; a.destSSID = n(49); a.srcCall = r[50] ?? ''; a.srcSSID = n(51); a.symbolTable = r[52] || ' '; a.symbol = r[53] || ' ';
    a.path = r[54] ?? ''; a.text = r[55] ?? ''; a.txDelay = Math.round(n(57) / 20); a.subTone = n(58); a.ctcss = n(59); a.dcs = n(60); a.prewave = Math.round(n(61) / 10); a.power = n(62);
    for (let i = 0; i < 8; i++) a.freqs[i] = n(168 + i);
    if (r.length >= 176 + 7 * 8) for (let f = 1; f < 8; f++) fk.forEach((k, i) => { a.fixes[f][k] = n(176 + (f - 1) * 8 + i); });   // GD-AT10G file has no Fix2–8 columns
    out.aprs = a; }
  return { sections: out, warnings: warn };
}
