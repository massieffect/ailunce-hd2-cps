// Pure C7000 frame helpers (no serialport import) — shared by the live session and `npm run verify`.
export const FRAME_START = 0x68;
export const FRAME_END = 0x10;
export function c7000Checksum(addr: number, size: number, b1: number): number {
  if (b1 === 0x31) return (0xff - (0x15 + ((addr - 0x88) >> 8))) & 0xff;
  return (0xff - (0x10 + ((addr >> 8) & 0xff) + (((addr & 0xff) + size - 1) >> 7))) & 0xff;
}

export function buildCmd(b1: number, addr: number, size: number): Buffer {
  return Buffer.from([
    FRAME_START, b1, 0x00, 0x01, 0x00, c7000Checksum(addr, size, b1),
    size & 0xff, (size >> 8) & 0xff, addr & 0xff, (addr >> 8) & 0xff, FRAME_END,
  ]);
}


/** FreqSet table write (OEM V1.10 Device ▸ Write, captured 2026-12-20): `68 0e 01 01 64 8a 10 00 00 00` + 16 bytes + `10`. */
export const FREQSET_WRITE_HEAD = Buffer.from([FRAME_START, 0x0e, 0x01, 0x01, 0x64, 0x8a, 0x10, 0x00, 0x00, 0x00]);
export function buildFreqsetWrite(table16: Buffer): Buffer {
  if (table16.length !== 16) throw new Error('FreqSet table must be 16 bytes');
  return Buffer.concat([FREQSET_WRITE_HEAD, table16, Buffer.from([FRAME_END])]);
}
