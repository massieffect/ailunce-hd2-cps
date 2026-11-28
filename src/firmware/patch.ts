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

// MassiOS baseline: all firmware offsets here are verified ONLY against Ailunce HD2 V3 stock V3.1.9
// ("HD2 pluse", 908048 bytes). Patching any other stock version at these offsets can brick the radio —
// see MASSIOS.md. The radio's reported Firmware Version MUST equal this before flashing a MassiOS build.
export const STOCK_BASE = 'V3.1.9';

// Fingerprint the stock image: the tone sites hold a known ON (c8 14) or OFF (3c 78 = already chime-patched)
// value in V3.1.9 stock; offsets 0x7f58/0x8224 from the beep RE. If they don't, this isn't a firmware image
// we have verified offsets for — refuse to patch rather than corrupt/brick it (the stock bootloader does NOT
// version-check, so this guard is the only thing stopping a wrong-version patch).
export function firmwareRecognized(fw: Buffer): boolean {
  const ok = (o: number) => (fw[o] === 0xc8 && fw[o + 1] === 0x14) || (fw[o] === 0x3c && fw[o + 1] === 0x78);
  return isValidFirmware(fw) && ok(0x7f58) && ok(0x8224);
}

/** Does a radio's reported firmware version match the stock base these patches are built for? */
export function baseVersionMatches(reported: string | undefined): boolean {
  if (!reported) return false;
  const norm = (s: string) => (s.match(/\d+\.\d+\.\d+/)?.[0] ?? '');
  return norm(reported) !== '' && norm(reported) === norm(STOCK_BASE);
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
  // Refuse to patch ANY image we don't recognize as the supported stock (V3.1.9). Patching the wrong
  // version at these offsets can brick the radio, and the bootloader won't catch it — so we catch it here.
  if (!firmwareRecognized(base)) {
    throw new Error(`this is not a recognized Ailunce HD2 V3 stock ${STOCK_BASE} image (the fingerprint at the known offsets does not match). Refusing to patch — flashing a wrong-version or already-patched image can brick the radio. Use your radio's own stock ${STOCK_BASE} firmware dump.`);
  }
  const fw = Buffer.from(base);
  if (patch.bootImage) applyBootImage(fw, patch.bootImage);
  if (patch.powerOnTone !== undefined) applyPowerOnTone(fw, patch.powerOnTone);
  return fw;
}
