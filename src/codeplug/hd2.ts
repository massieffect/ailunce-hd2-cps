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

export interface CodeplugJson {
  radio: string;
  model: string;
  channelCount: number;
  channels: Channel[];
}

export function codeplugToJson(blob: Buffer): CodeplugJson {
  const channels = parseChannels(blob);
  return { radio: 'Ailunce HD2', model: radioModel(blob), channelCount: channels.length, channels };
}
