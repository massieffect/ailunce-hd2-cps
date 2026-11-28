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

// --- MassiOS M1.0: 32 channels per zone (stock is 16). V3.1.9 ONLY — see MASSIOS.md. ---
// Firmware stores zones in a fixed 3072-byte ERP region (base 0x20F0, records @0x2172) with a
// 48-byte (0x30) record = name(14)+count(2)+16×u16 channels. These patches grow the record to
// 80 bytes (0x50) = 32 channels, and lower the zone-count cap 64→38 so 80-byte records still fit
// the fixed region (38×80=3040 ≤ 3072). CPS zone-write is a bulk block-copy (verified: the clone
// handler calls no record parser), so no firmware CODE rewrite is needed — only these byte flips.
// Each site is GUARDED: we only change a byte holding the exact expected stock value (else abort),
// which doubles as a wrong-version / already-patched check.
// COMPLETE 32-channel-READ set (v3, 2026-11-28 — HW-confirmed boots + reads 1-16; v3 adds 17-32).
// The full-record reader FUN_0303519C: (a) the engine reads <read-len> bytes into a stack buffer, then
// (b) memcpy's <copy-len> bytes to the display's buffer. BOTH were 0x30 (48 = name+count+16ch). To get
// all 32 channels we grow read-len (0x281b2) AND copy-len (0x281d8) to 0x50 (80), and ENLARGE this
// function's stack frame 0x60→0xA0 (subi/addi sp) so the 80-byte read doesn't smash the return address
// (that overflow was the earlier boot loop). Saved r4/r15 are push/pop (auto-relative) so the frame
// grow is a clean byte patch. The SAVE path (FUN_030351FC) stays stock — not in the boot/CPS path.
// Channels/zone the firmware actually reads+displays. The display buffer (RAM-dispatched, can't be
// statically grown) overflows at 32 (80-byte copy) → boot loop; 28 (72-byte copy) fits it. The record
// on the radio stays 80 bytes (stride 0x50) — we just read the first 72 bytes = name+count+28 channels.
export const MASSIOS_CHANNELS = 32;
const Z32_READLEN = 0x10 + 2 * MASSIOS_CHANNELS; // bytes read+copied per record (32ch → 0x50)
const Z32_STRIDE = [0x28172, 0x281ac, 0x28720, 0x28774]; // movi …,0x30 → 0x50 — record stride (80-byte records)
const Z32_RDCP = [0x281b2, 0x281d8, 0x283fe, 0x28410, 0x284ba]; // movi …,0x30 → Z32_READLEN — read/copy lengths: FUN_0303519C (0x281b2 read + 0x281d8 memcpy), FUN_030353e0 (0x283fe read + 0x28410), and FUN_030353e0 WRITE-BACK length (0x284ba) so the CPS "remove channel from zone" edit writes all 80 bytes, not 48 — all drive the 0x2172+len×idx zone stride, MUST match
const Z32_IDXCAP = [0x2816a, 0x281a4, 0x28206, 0x283e8]; // cmphsi oimm 0x3F → 0x25 (reject zone index ≥ 38, so 0x50 stride stays inside the fixed region) — incl. FUN_030353e0 @0x283e8
const Z32_MAXCNT = [0x2817e, 0x281ba, 0x28726, 0x2877a, 0x28408]; // movi r3,0x40 → 0x26 (zone maxCount 64 → 38) — incl. FUN_030353e0 @0x28408
// Stack-frame grow in FUN_0303519C (2-byte halfword): subi/addi sp 0x60 → 0xA0 so the ≤80-byte read fits.
const Z32_FRAME: { off: number; from: [number, number]; to: [number, number]; what: string }[] = [
  { off: 0x2819e, from: [0x38, 0x14], to: [0x28, 0x15], what: 'frame subi sp 0x60→0xA0' },
  { off: 0x281e6, from: [0x18, 0x14], to: [0x08, 0x15], what: 'frame addi sp 0x60→0xA0' },
];
// THE display buffer (found 2026-11-28 by firmware trace): the ON-SCREEN zone→channel-list builder
// FUN_03035798 hands FUN_0303519C a 48-byte dst on its OWN stack (sp+0x4), butted against the saved
// registers with ZERO slack — copying an 80-byte (32-ch) record smashed the saved return → boot loop.
// Grow that frame 0x34→0x54 (+32 bytes) so the 80-byte copy fits exactly. This was the missing patch
// that sank every >16-channel build. subi/addi sp are halfword-encoded (byte0 = 0x20+imm/4 / imm/4).
const Z32_DISPFRAME: { off: number; from: [number, number]; to: [number, number]; what: string }[] = [
  { off: 0x2879a, from: [0x2d, 0x14], to: [0x35, 0x14], what: 'display builder subi sp 0x34→0x54' },
  { off: 0x2884a, from: [0x0d, 0x14], to: [0x15, 0x14], what: 'display builder addi sp 0x34→0x54' },
];
// TWO MORE zone-record readers (found 2026-11-28, 2nd trace pass) whose frames ALSO must grow — the real
// boot-loop cause: there are FOUR readers that pull a record onto the stack; we grew FUN_0303519C +
// FUN_03035798 but these two kept stock frames while the 0x50 read length (above) overran them → the saved
// return addr got clobbered on the record read itself, so it crashed BEFORE any display. DB-verified bytes.
// FUN_030356b0 reads into sp+0x30 → needs 0xA0; FUN_03035854's dst is sp+0x00 → 0x80 is ample. 16-bit
// subi/addi sp imm = imm/4 in 6 bits (max 0xFC), so these are clean in-place halfword patches.
const Z32_READER_FRAMES: { off: number; from: [number, number]; to: [number, number]; what: string }[] = [
  { off: 0x286b2, from: [0x38, 0x14], to: [0x28, 0x15], what: 'FUN_030356b0 subi sp 0x60→0xA0' },
  { off: 0x286c8, from: [0x18, 0x14], to: [0x08, 0x15], what: 'FUN_030356b0 addi sp 0x60→0xA0' },
  { off: 0x28856, from: [0x2c, 0x14], to: [0x20, 0x15], what: 'FUN_03035854 subi sp 0x30→0x80' },
  { off: 0x288da, from: [0x0c, 0x14], to: [0x00, 0x15], what: 'FUN_03035854 addi sp 0x30→0x80' },
  // FUN_030353e0 — the 3rd vtable-dispatched display/boot handler (Ghidra never auto-created it, so the
  // first passes missed it). Reads AND writes a record at sp+0x50; stock frame is already 0x80, grow to
  // 0xA0 for the 80-byte record. Its OWN stride/length constants (below) must also go 0x30→0x50 or it
  // addresses 80-byte zone data with a 48-byte stride → garbage → boot loop. THIS was the real culprit.
  { off: 0x283e2, from: [0x20, 0x15], to: [0x28, 0x15], what: 'FUN_030353e0 subi sp 0x80→0xA0' },
  { off: 0x284f6, from: [0x00, 0x15], to: [0x08, 0x15], what: 'FUN_030353e0 addi sp 0x80→0xA0' },
  // ★ THE COLD-BOOT READER (found 2026-11-28, bsr-encoding scan — Ghidra had NO xref to it because its
  // call sites live in never-disassembled code; that's why 6 passes missed it). FUN_0301e4a8 is the actual
  // home-screen reader: it loads the current zone via FUN_0303519c into sp+0x8 inside a 0x38 frame. An
  // 80-byte copy overruns it by 0x20 into the saved return → THE boot loop. Grow 0x38→0x60. This was the
  // last-mile fix: frames proven safe + caps ruled out by HW bisection pointed exactly here.
  { off: 0x114aa, from: [0x2e, 0x14], to: [0x38, 0x14], what: 'FUN_0301e4a8 (boot reader) subi sp 0x38→0x60' },
  { off: 0x114d6, from: [0x0e, 0x14], to: [0x18, 0x14], what: 'FUN_0301e4a8 (boot reader) addi sp 0x38→0x60' },
];
export const ZONE32_CHANNELS = MASSIOS_CHANNELS, ZONE32_MAXZONES = 38, ZONE32_STRIDE_BYTES = 80;

/** Apply the MassiOS M1.0 "32 channels per zone" byte patches in place. Throws if any site does not
 *  hold the expected stock value (wrong firmware version, or already patched). */
export function applyZone32(fw: Buffer): void {
  const flip = (off: number, from: number, to: number, what: string) => {
    if (fw[off] !== from) throw new Error(`zone-32 patch aborted at 0x${off.toString(16)} (${what}): byte is 0x${fw[off].toString(16).padStart(2, '0')}, expected stock 0x${from.toString(16).padStart(2, '0')}. This firmware is the wrong version or already patched.`);
    fw[off] = to;
  };
  for (const o of Z32_STRIDE) flip(o, 0x30, 0x50, 'zone record stride');
  for (const o of Z32_RDCP) flip(o, 0x30, Z32_READLEN, 'zone read/copy length');
  for (const o of Z32_IDXCAP) flip(o, 0x3f, 0x25, 'zone index cap');
  for (const o of Z32_MAXCNT) flip(o, 0x40, 0x26, 'zone max count');
  for (const f of [...Z32_FRAME, ...Z32_DISPFRAME, ...Z32_READER_FRAMES]) {
    if (fw[f.off] !== f.from[0] || fw[f.off + 1] !== f.from[1]) throw new Error(`zone-32 patch aborted at 0x${f.off.toString(16)} (${f.what}): ${fw[f.off].toString(16)} ${fw[f.off + 1].toString(16)}, expected stock ${f.from[0].toString(16)} ${f.from[1].toString(16)}. Wrong version or already patched.`);
    fw[f.off] = f.to[0]; fw[f.off + 1] = f.to[1];
  }
}

/** True if the image already has the zone-32 patches (first stride site = 0x50). */
export function hasZone32(fw: Buffer): boolean {
  return fw.length === FW_SIZE && fw[Z32_STRIDE[0]] === 0x50;
}

export interface FirmwarePatch { bootImage?: Buffer; powerOnTone?: boolean; zone32?: boolean; }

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
  if (patch.zone32) applyZone32(fw);
  return fw;
}
