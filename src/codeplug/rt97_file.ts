// Retevis CPS RT97 codeplug FILE (File ▸ Open / Save / Save as, `.json`) — the OEM serializes its model Hashtable with
// Newtonsoft: { SettingData, ChannelData[16], RadioType, ParaInfo }. Both directions are ports of the OEM RT97Cps code:
//   image → file = HandleReciverEvent (GetCHByBytes per record) + Save
//   file → image = ReadJsonFile_Cps + GetAllInfo (the 832 bytes 0x000–0x33F the OEM writes to the radio)
// Proven against the OEM's own code run headless (~/massi-config/v3host/rt97oracle save/encode) — see PARITY_GAPS.
import { RT97_OEM_LEN, RT97_MEM_SIZE } from './rt97.js';

export interface RT97OemChannel {
  ChannelSheetIndex: number; Index: string; Status: boolean; ChNum: null;
  ReciverFre: number | null; ReciverFreStr: string | null; LaunchFre: number | null; LaunchFreStr: string | null;
  BandWidth: number | null; BandWidthStr: null; ChannelPower: number | null; ChannelPowerStr: null;
  ReciverValueIndex: string | null; ReciverValueIndexStr: null; LaunchValueIndex: string | null; LaunchValueIndexStr: null; IsEdit: boolean;
}
export interface RT97OemSetting { RelayTailDelay: number | null; TransitFunction: boolean; SquelchLevel: number | null; KeyLock: number | null; TailToneEliminate: boolean; EmbeddedText_1: string | null; EmbeddedText_2: string | null; }

// RT97_Info as Newtonsoft writes it (public fields FreqList / RT97P_FreqList are serialized too). FreqType = the band.
const PARA_INFO_HEAD = '{"FreqList":[{"Min":450.0,"MinStr":null,"Max":520.0,"MaxStr":null,"Name":"450M-520M","Id":4,"IsShow":false,"IsEdit":false,"IsRX":false,"IsTX":false},{"Min":350.0,"MinStr":null,"Max":390.0,"MaxStr":null,"Name":"350M-390M","Id":5,"IsShow":false,"IsEdit":false,"IsRX":false,"IsTX":false},{"Min":136.0,"MinStr":null,"Max":174.0,"MaxStr":null,"Name":"136M-174M","Id":3,"IsShow":false,"IsEdit":false,"IsRX":false,"IsTX":false},{"Min":400.0,"MinStr":null,"Max":520.0,"MaxStr":null,"Name":"400M-520M","Id":1,"IsShow":false,"IsEdit":false,"IsRX":false,"IsTX":false}],"RT97P_FreqList":[{"Min":136.0,"MinStr":null,"Max":174.0,"MaxStr":null,"Name":"136M-174M","Id":0,"IsShow":false,"IsEdit":false,"IsRX":false,"IsTX":false},{"Min":400.0,"MinStr":null,"Max":470.0,"MaxStr":null,"Name":"400M-470M","Id":1,"IsShow":false,"IsEdit":false,"IsRX":false,"IsTX":false}]';

const hx = (b: number) => b.toString(16).padStart(2, '0');
// C# double.TryParse of the record's hex-digit string: digits only (a BCD record), else no value.
function bcdDigits(s: string): number | null { return /^[0-9]+$/.test(s) ? Number(s) : null; }

/** OEM GetCHByBytes for one 16-byte record. */
function oemChannel(index: number, b: Buffer): RT97OemChannel {
  const c: RT97OemChannel = { ChannelSheetIndex: index - 1, Index: String(index), Status: false, ChNum: null, ReciverFre: null, ReciverFreStr: null, LaunchFre: null, LaunchFreStr: null,
    BandWidth: null, BandWidthStr: null, ChannelPower: null, ChannelPowerStr: null, ReciverValueIndex: null, ReciverValueIndexStr: null, LaunchValueIndex: null, LaunchValueIndexStr: null, IsEdit: false };
  const rx = bcdDigits(hx(b[3]) + hx(b[2]) + hx(b[1]) + hx(b[0])); if (rx === null) return c;
  c.ReciverFre = rx / 100000; c.ReciverFreStr = c.ReciverFre.toFixed(5);
  const tx = bcdDigits(hx(b[7]) + hx(b[6]) + hx(b[5]) + hx(b[4])); if (tx === null) return c;
  c.Status = true; c.LaunchFre = tx / 100000; c.LaunchFreStr = c.LaunchFre.toFixed(5);
  const tone = (hi: number, lo: number): string => {
    if (hi >= 128 && hi < 192) return 'D' + (hi - 128).toString(16) + hx(lo) + 'N';
    if (hi >= 192 && hi !== 255) return 'D' + (hi - 192).toString(16) + hx(lo) + 'I';
    if (hi === 255) return '0';
    const v = bcdDigits(hi.toString(16) + hx(lo)); return v === null ? '0' : String(v / 10);
  };
  c.ReciverValueIndex = tone(b[9], b[8]); c.LaunchValueIndex = tone(b[11], b[10]);
  c.BandWidth = (b[14] & 8) >> 3; c.ChannelPower = (b[14] & 0x10) >> 4;
  return c;
}
function oemText(b: Buffer): string { return Buffer.from([...b].filter((x) => x !== 0xff)).toString('latin1').replace(/\0/g, ''); }

/** Radio image (≥ 0x340 bytes) → the OEM's .json text, as the Retevis CPS File ▸ Save writes it. */
export function rt97ImageToOemFile(img: Buffer): string {
  const ch: RT97OemChannel[] = [];
  for (let i = 1; i <= 16; i++) ch.push(oemChannel(i, img.subarray(i * 16, i * 16 + 16)));
  const set: RT97OemSetting = { RelayTailDelay: img[822], TransitFunction: (img[817] & 0x40) !== 0, SquelchLevel: img[820], KeyLock: (img[817] & 0x10) >> 4,
    TailToneEliminate: (img[816] & 1) !== 0, EmbeddedText_1: oemText(img.subarray(768, 784)), EmbeddedText_2: oemText(img.subarray(784, 800)) };
  // Newtonsoft writes doubles with a ".0" when integral (467.0 → "467.0"); JSON.stringify drops it.
  const chJson = JSON.stringify(ch).replace(/"(ReciverFre|LaunchFre)":(\d+)(?=[,}])/g, '"$1":$2.0');
  return `{"SettingData":${JSON.stringify(set)},"ChannelData":${chJson},"RadioType":"RT97","ParaInfo":${PARA_INFO_HEAD},"FreqType":${(img[5] & 0x70) >> 4},"FreqTypeValue":4,"MachineCode":"RT97"}}`;
}

/** The OEM .json → the 832 bytes the Retevis CPS would write (GetAllInfo). Throws where the OEM's GetAllInfo fails. */
export function rt97OemFileToImage(text: string): Buffer {
  const j = JSON.parse(text);
  if (!j || !Array.isArray(j.ChannelData) || typeof j.SettingData !== 'object' || j.SettingData === null) throw new Error('not a Retevis RT97 codeplug (.json needs ChannelData + SettingData)');
  if (j.RadioType && j.RadioType !== 'RT97') throw new Error(`this file is for a ${j.RadioType}, not the RT97`);
  const list = j.ChannelData as Array<Partial<RT97OemChannel>>;
  const a = Buffer.alloc(RT97_OEM_LEN);
  const freqTo = (f: number, o: number) => {   // (f * 100000.0).ToString().PadLeft(8,'0'), bytes from hex pairs, LE
    const t = String(f * 100000).padStart(8, '0'); const byte = (s: string) => { if (!/^[0-9a-fA-F]{2}$/.test(s)) throw new Error(`frequency ${f} cannot be encoded`); return parseInt(s, 16); };
    a[o] = byte(t.substring(6, 8)); a[o + 1] = byte(t.substring(4, 6)); a[o + 2] = byte(t.substring(2, 4)); a[o + 3] = byte(t.substring(0, 2));
  };
  const toneTo = (v: string | null | undefined, o: number) => {
    if (v && v.startsWith('D') && (v.endsWith('N') || v.endsWith('I'))) {
      const t = v.substring(1, v.length - 1).padStart(3, '0');
      a[o] = parseInt(t.substring(t.length - 2), 16); a[o + 1] = parseInt((v.endsWith('N') ? '8' : 'C') + t.substring(t.length - 3, t.length - 2), 16); return;
    }
    const r = v ? Number(v) : NaN;
    if (v && Number.isFinite(r) && r !== 0) {
      let n = Math.trunc(r * 10); if (n === 0) n = 65535;
      const t = String(n).padStart(4, '0'); a[o] = parseInt(t.substring(t.length - 2), 16); a[o + 1] = parseInt(t.substring(t.length - 4, t.length - 2), 16); return;
    }
    a[o] = 0xff; a[o + 1] = 0xff;
  };
  for (let i = 0; i <= 16; i++) {
    const o = i * 16;
    if (i === 0 || i > list.length) {
      a.fill(0xff, o, o + 16);
      if (i === 0) { a.write('P3118', 0, 'ascii'); a[5] = 3 | (((j.ParaInfo?.FreqType ?? 0) << 4) & 0x70); }
      continue;
    }
    const c = list[i - 1];
    if (c.ReciverFre != null) freqTo(c.ReciverFre, o); else a.fill(0xff, o, o + 4);
    if (c.LaunchFre != null) freqTo(c.LaunchFre, o + 4); else a.fill(0xff, o + 4, o + 8);
    toneTo(c.ReciverValueIndex, o + 8); toneTo(c.LaunchValueIndex, o + 10);
    a[o + 14] = (((c.BandWidth ?? 0) & 1) << 3) | (((c.ChannelPower ?? 1) & 1) << 4);
    if (c.ReciverFre != null) { a[800 + ((i - 1) >> 3)] |= 1 << ((i - 1) % 8); a[802 + ((i - 1) >> 3)] |= 1 << ((i - 1) % 8); }
  }
  const s = j.SettingData as Partial<RT97OemSetting>;
  a[822] = (s.RelayTailDelay ?? 0) & 0xff; a[820] = (s.SquelchLevel ?? 0) & 0xff;
  a[817] |= (s.TransitFunction ? 1 : 0) << 6; a[817] |= ((s.KeyLock ?? 0) & 1) << 4; a[816] |= s.TailToneEliminate ? 1 : 0;
  const txt = (v: string | null | undefined, o: number) => { if (v) Buffer.from(v.replace(/[^\x00-\x7f]/g, '?'), 'latin1').subarray(0, 16).copy(a, o); };
  txt(s.EmbeddedText_1, 768); txt(s.EmbeddedText_2, 784);
  return a;
}

/** A full RT97 image from an OEM file: the OEM's 832 bytes, the rest (calibration, never written) from `base` or 0xFF. */
export function rt97ImageFromOemFile(text: string, base?: Buffer | null): Buffer {
  const img = Buffer.alloc(RT97_MEM_SIZE, 0xff);
  if (base) base.copy(img, 0, 0, Math.min(base.length, RT97_MEM_SIZE));
  rt97OemFileToImage(text).copy(img, 0);
  return img;
}
