// HD2 V1 .tw image ⇄ radio address map — lets Massi open/save the OEM CPS's own codeplug files with the SAME
// readV1()/write*() code it uses on a live radio, by presenting the decoded image as a fake C7000 session.
//
// Segment table = the OEM V1.10 CPS's own pack routine (HD2 v1.10.exe 0x620260 / unpack 0x61fdeb, disassembled
// 2026-12-19). Image offset = packed-array index + 0x10 (the 16-byte file header "SLQFEO…" precedes it).
//   img 0x000010–0x01000F  bank 0x0F 0x0000–0xFFFF            (radio address = image − 0x10)
//   img 0x010010–0x01004F  bank 0x0F 0xE000–0xE03F            (info page: serial / date — the live copy)
//   img 0x010050–0x0A304F  bank 0x31 blocks 0x1B84–0x1DCF     (contacts, channels…)
//   img 0x0A3050–0x0B704F  bank 0x31 blocks 0x21D8–0x2227     (RX group lists, zones)
//   img 0x0B7050–0x0B705F  FreqSet IARU table, 16 bytes (radio READ = bank 0x0D @0, OEM capture 2026-12-20;
//                          the OEM pack routine tags it 0x0E — the write bank is unproven until a write capture)
//   img 0x0B7060–0x0B985F  bank 0x31 blocks 0x1DF8–0x1E01     (quick text)
//   img 0x0B9860–0x10005F  bank 0x31 blocks 0x4000–0x4119     (address book)
//   img 0x100060–0x10045F  bank 0x31 block 0x4280
// Everything else in the image (header, tail) is preserved untouched on save.
import { decodeTw, encodeTw } from './twcodec.js';
import type { V1ReadResult, V1Freqset } from './hd2v1_radio.js';

export const TW_IMAGE_LEN = 1055489;
const BLOCK_SEGS: Array<[number, number, number]> = [   // [firstBlock, lastBlock, imageOffset]
  [0x1b84, 0x1dcf, 0x010050],
  [0x21d8, 0x2227, 0x0a3050],
  [0x1df8, 0x1e01, 0x0b7060],
  [0x4000, 0x4119, 0x0b9860],
  [0x4280, 0x4280, 0x100060],
];
export const TW_FREQSET_OFFSET = 0x0b7050;   // FreqSet, 16 bytes (read = bank 0x0D @0)

function smallOff(addr: number): number | null {
  if (addr >= 0xe000 && addr < 0xe040) return 0x010010 + (addr - 0xe000);
  if (addr >= 0 && addr <= 0xffff) return addr + 0x10;
  return null;
}
function blockOff(blk: number): number | null {
  for (const [a, b, o] of BLOCK_SEGS) if (blk >= a && blk <= b) return o + (blk - a) * 0x400;
  return null;
}

/** A C7000Session look-alike over a decoded .tw image (reads/writes go to the image). */
export class TwImageSession {
  constructor(public img: Buffer) {}
  async begin(): Promise<void> { /* no radio */ }
  async writeEnable(): Promise<void> { /* no radio */ }
  async end(): Promise<void> { /* no radio */ }
  async readSmall(addr: number): Promise<Buffer | null> {
    const out = Buffer.alloc(0x80, 0xff);
    for (let k = 0; k < 0x80; k++) { const o = smallOff(addr + k); if (o != null && o < this.img.length) out[k] = this.img[o]; }
    return out;
  }
  async readBlock(blk: number): Promise<Buffer | null> {
    const o = blockOff(blk); if (o == null) return null;
    return Buffer.from(this.img.subarray(o, o + 0x400));
  }
  async readFreqset(): Promise<Buffer | null> { return Buffer.from(this.img.subarray(TW_FREQSET_OFFSET, TW_FREQSET_OFFSET + 16)); }
  async writeSmall(addr: number, data: Buffer): Promise<boolean> {
    for (let k = 0; k < data.length; k++) { const o = smallOff(addr + k); if (o == null) return false; this.img[o] = data[k]; }
    return true;
  }
  async writeBulk(blk: number, data4096: Buffer): Promise<boolean> {
    for (let i = 0; i < data4096.length / 0x400; i++) {
      const o = blockOff(blk + i);
      if (o == null) continue;   // a block the .tw does not carry (the OEM file never stores it) — skip
      data4096.copy(this.img, o, i * 0x400, (i + 1) * 0x400);
    }
    return true;
  }
}

export function twToImage(tw: Uint8Array): Buffer {
  const img = Buffer.from(decodeTw(tw));
  if (img.length !== TW_IMAGE_LEN || img.subarray(0, 4).toString('latin1') !== 'SLQF') throw new Error('not an Ailunce HD2 V1 .tw codeplug (unexpected image)');
  return img;
}
export function imageToTw(img: Buffer): Buffer { return Buffer.from(encodeTw(img)); }

/**
 * Compose an OEM-format codeplug image from a LIVE radio read (so Save works right after Read, as in the OEM): the whole
 * config partition, the 0xE000 info page, and every 0x31 region Massi read, placed with the OEM pack map. Regions Massi does
 * not read (address book 0x4000…, block 0x4280) stay 0xFF. FreqSet (read live from bank 0x0D) is taken from `freqset` (the screen's table).
 */
export function composeImageFromRead(lv: V1ReadResult, freqset: V1Freqset | null, chanBlockBase: number, contactBlock: number, zoneBlock: number, rxglBlock: number, qtBlock: number, encodeFreqset: (b: Buffer, f: V1Freqset) => Buffer): Buffer {
  const img = Buffer.alloc(TW_IMAGE_LEN, 0xff);
  Buffer.from('SLQFEO', 'latin1').copy(img, 0);
  const sess = new TwImageSession(img);
  for (const [addr, page] of lv.config ?? []) for (let k = 0; k < page.length; k++) { const o = smallOff(addr + k); if (o != null) img[o] = page[k]; }
  if (lv.infoPage) for (let k = 0; k < 0x40; k++) img[0x010010 + k] = lv.infoPage[k];
  const putBlocks = (base: number, buf: Buffer) => { for (let k = 0; k * 0x400 < buf.length; k++) { const o = blockOff(base + k); if (o != null) buf.copy(img, o, k * 0x400, Math.min((k + 1) * 0x400, buf.length)); } };
  putBlocks(chanBlockBase, lv.region); putBlocks(contactBlock, lv.contactRegion); putBlocks(zoneBlock, lv.zoneRegion);
  putBlocks(rxglBlock, lv.rxGroupListRegion); putBlocks(qtBlock, lv.qtRegion);
  if (freqset) encodeFreqset(img.subarray(TW_FREQSET_OFFSET, TW_FREQSET_OFFSET + 16), freqset).copy(img, TW_FREQSET_OFFSET);
  void sess;
  return img;
}

/**
 * Write a whole codeplug IMAGE (an opened OEM .tw, with Massi's edits applied) to the radio, the way the OEM writes its
 * in-memory codeplug: the entire 0x0F config partition page by page (`configPages`, base-first as the settings write does),
 * then the 0x31 regions Massi already writes on a normal Write — channels (sized to cover both the file's and the radio's
 * channel extent), priority contacts, zones, RX group lists and quick text — in 4-block chunks. Address-book blocks and
 * FreqSet are NOT written (write bank unproven). `session` must already be begun + write-enabled.
 */
export async function writeImageToRadio(
  session: { writeSmall(addr: number, data: Buffer, seq?: number): Promise<boolean>; writeBulk(blk: number, data: Buffer): Promise<boolean> },
  img: Buffer, configPages: number[],
  regions: Array<{ base: number; blocks: number; what: string }>,
  progress?: (phase: string, done: number, total: number) => void,
): Promise<{ written: number }> {
  const file = new TwImageSession(img);
  let written = 0;
  for (let i = 0; i < configPages.length; i++) {
    const page = await file.readSmall(configPages[i]);
    if (!(await session.writeSmall(configPages[i], page!, i & 0xff))) throw new Error(`config write not acknowledged at 0x${configPages[i].toString(16)}`);
    written++; progress?.('writing config', i + 1, configPages.length);
  }
  for (const r of regions) {
    const blocks = Math.ceil(r.blocks / 4) * 4;
    for (let k = 0; k < blocks; k += 4) {
      const chunk = Buffer.alloc(0x1000, 0xff);
      for (let j = 0; j < 4; j++) { const b = await file.readBlock(r.base + k + j); if (b) b.copy(chunk, j * 0x400); }
      if (!(await session.writeBulk(r.base + k, chunk))) throw new Error(`${r.what} write not acknowledged at block 0x${(r.base + k).toString(16)}`);
      written++; progress?.(`writing ${r.what}`, k / 4 + 1, blocks / 4);
    }
  }
  return { written };
}
