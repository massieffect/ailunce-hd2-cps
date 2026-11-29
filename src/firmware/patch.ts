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
  // ⚠ FUN_030356b0's frame must stay STOCK (0x60). It is the rebuild's zone-metadata reader; its stage-1
  // lookup (FUN_0303a420) reads five UNINITIALISED stack slots (sp+0x18/0x1c/0x20/0x24/0x2c) supplied by
  // frame-overlap at caller-fixed positions. Growing the frame 0x60→0xA0 moved sp down 0x40, so those reads
  // landed 0x40 off → lookup returned 0xffff → the caller (cmpnei r0,0xffff @0x030237d0) SKIPPED the zone
  // refresh, pinning the on-screen zone to the ACTIVE zone (count refreshed via a separate path). The buffer
  // here is only metadata (record[0xe]=count, record[0x10]=first ch) copied `len`=r6 (≤0x30) bytes into
  // sp+0x30 — NOT the 0x50 stride — so the stock 0x60 frame is sufficient and the grow was never needed.
  // (Stride/maxcnt INSIDE this fn stay patched — they only address the widened record.) Root cause of the
  // "every zone shows the active zone's channels, sliced to count" bug; 2026-11-29 static trace + HW.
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

// ★★ ON-RADIO DISPLAY of channels 17-32 — CODE INJECTION (2026-11-29, HW-PROVEN: shows + transmits).
// The stock resolver FUN_03031e2c reads a 48-byte/16-ch working CACHE (a fixed, size-coupled buffer inside the
// shared context struct) and defaults slot ≥16 to channel 0. Byte-patching couldn't widen that cache without a
// risky struct re-layout. Instead we INJECT a NEW resolver into free flash (0xD7B10, all-zero in stock) that
// reads the FULL 80-byte zone record from storage via FUN_0303519c (zoneIdx = *(u16)(ctx+0x10e), ctx=*(0x30E36F4)),
// count-clamps, and returns record[0x10+2*inx] for all 32 slots — then redirects the DISPLAY callers of
// FUN_03031e2c to it. Found by enabling the firmware's own debug logger over the cable and watching inx→abs live.
const Z32_INJ_OFF = 0xd7b10; // free flash, VA 0x030E4B10
const Z32_INJ: number[] = [
  0xce,0xe5,0x6f,0x10, 0x8e,0xdc,0x00,0x20, 0xae,0xdc,0x01,0x20, 0xee,0xdd,0x02,0x20,
  0x4c,0x75, 0x24,0xea, 0x0e,0x03, 0x84,0xec, 0xf4,0x36, 0x80,0x94, 0x87,0x6c, 0x03,0x6c,
  0x00,0x30, 0x04,0x19, 0xfa,0xe3, 0x34,0x83, 0x6e,0xd8, 0x0f,0x10, 0xd4,0x64, 0x06,0x08,
  0xa1,0x45, 0xc5,0xc5, 0x25,0x00, 0x10,0x8d, 0x02,0x04, 0x00,0x30, 0x8e,0xd8, 0x00,0x20,
  0xae,0xd8, 0x01,0x20, 0xee,0xd9, 0x02,0x20, 0xce,0xe5, 0x6f,0x00, 0x3c,0x78, 0x00,0x00,
  0x00,0x00, 0x00,0x00,
]; // 84 bytes. M1.4: idx 28-31 was `ld.h r2,(r4,0x10e)` (hardcoded band-0 zone) — now `mov16 r2,r1 ; nop`
   // so the zone index comes from r1, which the trampolines (Z32_TRAMPS) preload with the FOCUSED band's
   // zone. Everything else (the HW-proven FUN_0303519c record read + member return) is byte-for-byte unchanged.
// ★★ MULTI-ZONE DISPLAY FIX (M1.4, 2026-11-29 — PROVEN by live logger capture, then instruction-level RE).
// The base injection read the zone from ctx+0x10e = PER-VFO SLOT 0 (band 0 / VFO A). The logger proved it:
// any zone selected on VFO B showed band-A's channels. First M1.4 attempt read the focused 16-ch cache (r2)
// for slot<16 — that FIXED ≤16-ch zones (confirmed on HW: "band 1 and 2 hold different zones now"), but >16-ch
// zones (FRS 22ch, GMRS) still showed channel 0 ("murs1-1") past slot 16 because the ≥16 fallback still used
// ctx+0x10e (band 0) and count-clamped to 0. Measured again: z=2(FRS,22ch) → ichnl 38/39/40 for <16 (correct)
// then = 0 for ≥16. Root cause confirmed at instruction level: the per-VFO zone table is ctx+0x14*band+0x10e
// (driver reads it verbatim at VA 0x030685f8). So the COMPLETE fix: compute the focused zone index with the
// right band and feed the proven storage-reread path for ALL slots. band is live in a known reg at each call
// site (r8 at the Setting driver 0x5bc0a, r4 at the Sw driver 0x5b652 — both verified in the disassembly), so
// each redirect points at its own 22-byte trampoline that loads zoneIdx = *(u16)(ctx + 0x14*band + 0x10e) into
// r1, then br's into the base injection (whose zone-read line is now `mov r2,r1`). One path, all 32 slots, all
// bands. Opcodes assembled + verified by disassembling the built image against stock's own encodings.
const Z32_TRAMP_OFF = 0xd7b70; // two trampolines in free flash past the 84-byte base injection
const Z32_TRAMP_A_VA = 0x030e4b70; // Setting driver (band in r8)
const Z32_TRAMP_B_VA = 0x030e4b86; // Sw driver (band in r4)
const Z32_TRAMPS: number[] = [
  // --- Trampoline A @0xD7B70 (Setting driver, band = r8) ---
  0x21,0xea,0x0e,0x03, // movih32 r1, 0x030e0000
  0x21,0xec,0xf4,0x36, // ori32   r1, r1, 0x36f4        ; r1 = &ctxptr (0x030E36F4)
  0x20,0x91,           // ld16.w  r1, (r1, 0)           ; r1 = ctx
  0x14,0x30,           // movi16  r0, 0x14              ; per-VFO stride
  0x20,0x7c,           // mult16  r0, r8                ; r0 = 0x14 * band(r8)
  0x40,0x60,           // addu16  r1, r0                ; r1 = ctx + 0x14*band
  0x21,0xd8,0x87,0x10, // ld.h    r1, (r1, 0x10e)       ; r1 = focused zone index
  0xc6,0x07,           // br16    0x030E4B10            ; -> base injection (reads r1 as zone)
  // --- Trampoline B @0xD7B86 (Sw driver, band = r4) ---
  0x21,0xea,0x0e,0x03, // movih32 r1, 0x030e0000
  0x21,0xec,0xf4,0x36, // ori32   r1, r1, 0x36f4
  0x20,0x91,           // ld16.w  r1, (r1, 0)           ; r1 = ctx
  0x14,0x30,           // movi16  r0, 0x14
  0x10,0x7c,           // mult16  r0, r4                ; r0 = 0x14 * band(r4)
  0x40,0x60,           // addu16  r1, r0
  0x21,0xd8,0x87,0x10, // ld.h    r1, (r1, 0x10e)       ; r1 = focused zone index
  0xbb,0x07,           // br16    0x030E4B10            ; -> base injection
]; // 44 bytes (2 x 22)
const Z32_REDIR: { off: number; from: number[]; to: number[]; what: string }[] = [
  { off: 0x5b652, from: [0xfe, 0xe3, 0xed, 0x4b], to: [0x03, 0xe0, 0x9a, 0xe2], what: '_iChnl Sw (knob, band=r4) → trampoline B 0xD7B86' },
  { off: 0x5bc0a, from: [0xfe, 0xe3, 0x11, 0x49], to: [0x03, 0xe0, 0xb3, 0xdf], what: '_iChnl Setting (knob, band=r8) → trampoline A 0xD7B70' },
];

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
  // ★ THE ON-SCREEN DISPLAY FIX (found 2026-11-29, caught LIVE). FUN_03031e2c ("RadioGetChannel Abs_index")
  // resolves a zone's RELATIVE slot → ABSOLUTE channel. It hard-capped with `cmphsi inx,0x10` (if slot ≥ 16
  // return 0), so on-screen slots 17-32 showed channel 0 (MURS1-1) even though the record stored them. We
  // enabled the firmware's OWN debug logger over the programming cable and watched it: inx=0→abs=167 (FRS 1),
  // inx=21→abs=0 (bug). Raise 16→32. A count-clamp right after (cmphs inx,count @0x03031e4a) bounds inx to the
  // record's real count, so this is safe even on un-migrated 48-byte zones. ONE byte: 0x0f→0x1f (cmphsi 0x10→0x20).
  flip(0x24e3a, 0x0f, 0x1f, 'abs-index resolver FUN_03031e2c cmphsi inx 0x10→0x20');
  for (const f of [...Z32_FRAME, ...Z32_DISPFRAME, ...Z32_READER_FRAMES]) {
    if (fw[f.off] !== f.from[0] || fw[f.off + 1] !== f.from[1]) throw new Error(`zone-32 patch aborted at 0x${f.off.toString(16)} (${f.what}): ${fw[f.off].toString(16)} ${fw[f.off + 1].toString(16)}, expected stock ${f.from[0].toString(16)} ${f.from[1].toString(16)}. Wrong version or already patched.`);
    fw[f.off] = f.to[0]; fw[f.off + 1] = f.to[1];
  }
  // Inject the full-record display resolver into free flash, then redirect the 3 display callers to it.
  for (let i = 0; i < Z32_INJ.length; i++) {
    if (fw[Z32_INJ_OFF + i] !== 0x00) throw new Error(`zone-32 injection aborted: free flash 0x${(Z32_INJ_OFF + i).toString(16)} holds 0x${fw[Z32_INJ_OFF + i].toString(16)}, expected 0x00. Wrong version or already patched.`);
    fw[Z32_INJ_OFF + i] = Z32_INJ[i];
  }
  // Write the two focused-zone trampolines (M1.4 multi-zone display fix).
  for (let i = 0; i < Z32_TRAMPS.length; i++) {
    if (fw[Z32_TRAMP_OFF + i] !== 0x00) throw new Error(`zone-32 trampoline aborted: free flash 0x${(Z32_TRAMP_OFF + i).toString(16)} holds 0x${fw[Z32_TRAMP_OFF + i].toString(16)}, expected 0x00. Wrong version or already patched.`);
    fw[Z32_TRAMP_OFF + i] = Z32_TRAMPS[i];
  }
  void Z32_TRAMP_A_VA; void Z32_TRAMP_B_VA;
  for (const r of Z32_REDIR) {
    if (!r.from.every((b, i) => fw[r.off + i] === b)) throw new Error(`zone-32 redirect aborted at 0x${r.off.toString(16)} (${r.what}): ${r.from.map((_, i) => fw[r.off + i].toString(16)).join(' ')}, expected ${r.from.map(b => b.toString(16)).join(' ')}. Wrong version or already patched.`);
    r.to.forEach((b, i) => { fw[r.off + i] = b; });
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
