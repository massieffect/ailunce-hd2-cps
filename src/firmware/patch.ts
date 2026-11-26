// HD2 firmware patcher — boot image + power-on tone.
// Patch points VERIFIED by diffing RECOVERY_stock_original.bin vs the *_SINEoff.bin builds.

export const FW_SIZE = 908048;

// Boot logo: 160×128 RGB565 at 0xa275e (40960 bytes).
export const IMG_W = 160, IMG_H = 128;
export const BOOT_IMG_OFF = 0xa275e;
export const BOOT_IMG_LEN = IMG_W * IMG_H * 2; // 40960

// The HD2 has TWO independent sine engines (each muteable at its entry: ON=C8 14, OFF=3C 78):
//   0x7f58 (FUN_03014f58) -> the STARTUP CHIME (verified on hardware)
//   0x8224 (FUN_03015224) -> key / PTT / PF beeps
// The startup chime is NOT codeplug-controllable — it's firmware-only. Muting ONLY 0x7f58
// silences the chime while every beep keeps working (= MassiOS v2). So the "startup chime"
// control touches 0x7f58 alone and never the beep engine.
const CHIME_OFF = 0x7f58;
const TONE_ON = [0xc8, 0x14];
const TONE_OFF = [0x3c, 0x78];

export function isValidFirmware(buf: Buffer): boolean {
  return buf.length === FW_SIZE;
}

// The tone sites hold a known ON (c8 14) or OFF (3c 78) value in the Ailunce HD2 (V1) firmware
// (HD-HD2PA-C7000-V2.x, 908048 bytes; offsets 0x7f58/0x8224 from the beep RE). If they don't, this
// isn't a firmware image we have verified offsets for — refuse the tone patch rather than corrupt it.
export function firmwareRecognized(fw: Buffer): boolean {
  const ok = (o: number) => (fw[o] === 0xc8 && fw[o + 1] === 0x14) || (fw[o] === 0x3c && fw[o + 1] === 0x78);
  return isValidFirmware(fw) && ok(0x7f58) && ok(0x8224);
}

/** Overlay a 40960-byte RGB565 boot image into a firmware buffer (in place). */
export function applyBootImage(fw: Buffer, rgb565: Buffer): void {
  if (rgb565.length !== BOOT_IMG_LEN) throw new Error(`boot image must be ${BOOT_IMG_LEN} bytes (160×128 RGB565), got ${rgb565.length}`);
  rgb565.copy(fw, BOOT_IMG_OFF);
}

export function getBootImage(fw: Buffer): Buffer {
  return Buffer.from(fw.subarray(BOOT_IMG_OFF, BOOT_IMG_OFF + BOOT_IMG_LEN));
}

/** Startup chime on/off. Patches ONLY the chime engine (0x7f58); beeps (0x8224) are untouched. */
export function applyPowerOnTone(fw: Buffer, on: boolean): void {
  const v = on ? TONE_ON : TONE_OFF;
  fw[CHIME_OFF] = v[0]; fw[CHIME_OFF + 1] = v[1];
}

export function getPowerOnTone(fw: Buffer): boolean {
  // "on" if the first site matches the stock C8 14 pattern
  return fw[0x7f58] === 0xc8 && fw[0x7f59] === 0x14;
}

export interface FirmwarePatch { bootImage?: Buffer; powerOnTone?: boolean; }

/** Apply a set of patches to a base firmware buffer, returning a new patched buffer. */
export function patchFirmware(base: Buffer, patch: FirmwarePatch): Buffer {
  if (!isValidFirmware(base)) throw new Error(`not an HD2 firmware image (${base.length} bytes, expected ${FW_SIZE})`);
  const fw = Buffer.from(base);
  if (patch.bootImage) applyBootImage(fw, patch.bootImage);
  if (patch.powerOnTone !== undefined) {
    if (!firmwareRecognized(fw)) throw new Error('power-on-tone offsets are only verified for the Ailunce HD2 (V1) firmware (HD-HD2PA-C7000-V2.x); this image is not recognized. The boot image can still be patched.');
    applyPowerOnTone(fw, patch.powerOnTone);
  }
  return fw;
}
