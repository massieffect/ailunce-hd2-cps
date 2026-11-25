// Parse an HD2 codeplug image (the 1,065,300-byte assembled blob) into structured data.
// Field layout recovered from the radio (clean-room) — see PROTOCOL.md / channel notes.

export const BLOB_SIZE = 1065300;

// block offsets in the assembled blob
export const OFF = {
  radioInfo: 14,
  radioVer: 82,
  settingData: 92,
  zoneData: 240,
  chData: 3442,
} as const;

// channel block: [u16 count][3000 × u16 index][3000 × 64-byte record]
const CH_COUNT_OFF = OFF.chData;          // 3442
const CH_REC0 = OFF.chData + 2 + 3000 * 2; // 9444
const CH_REC = 64;
const CH_MAX = 3000;

const asciiTrim = (b: Uint8Array) =>
  Buffer.from(b).toString('latin1').replace(/[\x00\xff].*$/s, '').replace(/\u0000+/g, '').trim();

const MODE: Record<number, string> = { 0: 'Analog', 1: 'Digital' };
const BW: Record<number, string> = { 0: '25 kHz', 1: '20 kHz', 3: '12.5 kHz' };
const POWER: Record<number, string> = { 0: 'Low', 1: 'Mid', 2: 'High', 3: 'Turbo' };

export interface Channel {
  num: number;
  name: string;
  rxMHz: number;
  txMHz: number;
  mode: string;
  modeCode: number;
  bandwidth: string;
  power: string;
  rxToneRaw: number;
  txToneRaw: number;
  squelch: number;
}

export function parseChannels(blob: Buffer): Channel[] {
  const count = blob.readUInt16LE(CH_COUNT_OFF);
  const out: Channel[] = [];
  for (let i = 0; i < Math.min(count, CH_MAX); i++) {
    const r = blob.subarray(CH_REC0 + i * CH_REC, CH_REC0 + (i + 1) * CH_REC);
    const name = asciiTrim(r.subarray(0, 14));
    const rx = r.readUInt32LE(16);
    const tx = r.readUInt32LE(20);
    if (!name && rx === 0xffffffff) continue; // empty slot
    const modeCode = (r[14] >> 4) & 0xf;
    const bwCode = r[15] & 0x3;
    const pwCode = (r[15] >> 2) & 0x3;
    out.push({
      num: i + 1,
      name,
      rxMHz: rx === 0xffffffff ? 0 : rx / 1e6,
      txMHz: tx === 0xffffffff ? 0 : tx / 1e6,
      mode: MODE[modeCode] ?? `mode${modeCode}`,
      modeCode,
      bandwidth: BW[bwCode] ?? `bw${bwCode}`,
      power: POWER[pwCode] ?? `pw${pwCode}`,
      rxToneRaw: r.readUInt16LE(24),
      txToneRaw: r.readUInt16LE(27),
      squelch: r[26],
    });
  }
  return out;
}

export function radioModel(blob: Buffer): string {
  return asciiTrim(blob.subarray(OFF.radioInfo, OFF.radioInfo + 60));
}

export interface Settings {
  txRange: { vhf: [number, number]; uhf: [number, number] };
  rxRange: { vhf: [number, number]; uhf: [number, number] };
  rogerBeep: boolean;
  keyBeep: boolean;
  voicePrompts: boolean;
  dmrTxBeep: boolean;
  lowBatteryReminder: boolean;
  callToneIndex: number;
}

export function parseSettings(blob: Buffer): Settings {
  const S = OFF.settingData; // 92
  const f = (o: number) => blob.readUInt32LE(S + o) / 1e6;
  const b34 = blob[S + 34], b35 = blob[S + 35];
  return {
    rxRange: { vhf: [f(97), f(101)], uhf: [f(113), f(117)] },
    txRange: { vhf: [f(105), f(109)], uhf: [f(121), f(125)] },
    rogerBeep: !!(b35 & 0x04),
    keyBeep: !!(b35 & 0x40),
    voicePrompts: !!(b35 & 0x80),
    dmrTxBeep: !!(b34 & 0x80),
    lowBatteryReminder: !!(b34 & 0x04),
    callToneIndex: blob[S + 87],
  };
}

export interface SettingsEdit {
  txVhf?: [number, number];
  txUhf?: [number, number];
  rxVhf?: [number, number];
  rxUhf?: [number, number];
  rogerBeep?: boolean;
  keyBeep?: boolean;
  voicePrompts?: boolean;
  dmrTxBeep?: boolean;
}

/** Apply setting edits in-place to the settingData block of a codeplug blob. */
export function applySettings(blob: Buffer, e: SettingsEdit): void {
  const S = OFF.settingData;
  const wf = (o: number, mhz: number) => blob.writeUInt32LE(Math.round(mhz * 1e6), S + o);
  if (e.rxVhf) { wf(97, e.rxVhf[0]); wf(101, e.rxVhf[1]); }
  if (e.rxUhf) { wf(113, e.rxUhf[0]); wf(117, e.rxUhf[1]); }
  if (e.txVhf) { wf(105, e.txVhf[0]); wf(109, e.txVhf[1]); }
  if (e.txUhf) { wf(121, e.txUhf[0]); wf(125, e.txUhf[1]); }
  const bit = (o: number, mask: number, on: boolean) => { const i = S + o; blob[i] = on ? blob[i] | mask : blob[i] & ~mask; };
  if (e.rogerBeep !== undefined) bit(35, 0x04, e.rogerBeep);
  if (e.keyBeep !== undefined) bit(35, 0x40, e.keyBeep);
  if (e.voicePrompts !== undefined) bit(35, 0x80, e.voicePrompts);
  if (e.dmrTxBeep !== undefined) bit(34, 0x80, e.dmrTxBeep);
}

export const SETTINGDATA_TYPE = 6;

export interface CodeplugJson {
  radio: string;
  model: string;
  channelCount: number;
  settings: Settings;
  channels: Channel[];
}

export function codeplugToJson(blob: Buffer): CodeplugJson {
  const channels = parseChannels(blob);
  return { radio: 'Ailunce HD2', model: radioModel(blob), channelCount: channels.length, settings: parseSettings(blob), channels };
}
