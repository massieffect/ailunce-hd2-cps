# Massi CPS — Ailunce HD2 codeplug programming software

Cross-platform Electron CPS to replace the vendor CPS for several radios. Started as the Ailunce HD2 (V3)
programmer; now **multi-radio**: HD2 V3 (RDTP, HW-verified R/W), HD2 V1 (.tw, read-only), Baofeng DM-32UV
(full 1:1, HW-verified R/W), BF-F8HP, **Anytone D878UVII+ / Radioddity GD-AT10G** (shared `anytone.ts`
dmrconfig/qdmr codec, GD32-CDC VID 28e9, HW-verified R/W — GD-AT10G idents "878S", an 878 variant so it
shares the full D878 map; built: 140 settings, Key Function, Analog DTMF/2T/5T+APRS editable, Roaming,
Encryption (ARC4/basic — write HW-proven at 0x025c0c00; **AES-256 write HW-PROVEN on the GD-AT10G "878S"** at its real bank **0x024c8000** (GD_AES_BASE) — NOT the Anytone 0x024c4000; same [id+1][key@1][len-nibbles@0x22] record, NO bitmap (presence=id byte), keys are raw hex. ⚠ writing the region PAGE-ERASES the whole 0x1000 page so the app rewrites EVERY present key in one session when the AES set changes (`isGd` branch in main.ts). AES write stays disabled+warns on other models (Anytone 878UV2 unverified). Full read→page-safe-write→restore verified on HW 2026-11-29; see memory `project_ailunce_hd2_cps`. ⚠ model ident = **"D878S"** (leading D) so match `model.includes('878S')`, not `=== '878S'`. GD LEFT-aligns the key (`encodeAnytoneAes`/`parseAnytoneAes` `leftAlign` param); 32-byte keys unaffected, only matters for AES-128. OEM CPS "encrypts" keys as base64 (`s43Lej…`) but it's NOT crypto — it's a lossy hex-prefix parser (read 2 chars/byte as hex, stop at first non-hex: `CF`→0xCF, `3L`→0x03, `s4`→0x00). `oemAesToHex()` in renderer reproduces it; every enc-key field (Anytone/GD AES, HD2 keys, DM-32 hexkey) accepts a pasted OEM base64 string → real hex (activates only on non-hex input). Cracked on all 4 of his keys; Massi shows/compares the real hex to match radios),
Roaming Zone (editable), FM broadcast presets + DTMF/2-Tone/5-Tone Settings + Auto Repeater Offset + Hot Key + Prefab SMS + Status Messages + Alarm Setting (all HW-proven). **General Settings @0x02500000 (0x640):** +22 fields added & HW-verified byte-exact on the GD 2026-11-30 — auto-repeater VHF/UHF lower+upper limits (0xc4/0xc8/0xcc/0xd0) and VFO-scan UHF/VHF bounds (0x58/0x5c/0x60/0x64) use the **`freqle`** kind = **uint32 LE in 10 Hz units → MHz** (NOT BCD — confirmed on radio); plus power-on display/auto-shutdown/boot-interface/boot-password/auto-key-lock, squelch A/B, VOX source, analog call hold, pre-wave/wake-head, record delay, call-display-mode, auto-rep offset idx UHF/VHF. Raw-baseline encode; no-op write round-trips byte-identical (HW-proven). ⚠️ **GD ext-sector write hazard (HW-proven 2026-11-30):** on the GD-AT10G, committing an isolated targeted write to ANY block in the 0x02501000–0x02501fff sector (APRS 0x02501000, analog-APRS 0x02501200, Talk Alias / Anytone ext element 0x02501400) triggers a cross-page flash erase that ALSO wipes General settings at 0x02500000 (a one-block Talk-Alias write erased 1311 bytes to 0xff). The GD has NO independent ext-settings element there — reads are real flash but isolated writes erase the neighbour page; the Anytone D878 extended settings (channel-B/zone colors, display-on-screen toggles, date format, manual-dial hang times, gpsMode/roaming) are therefore NOT programmable on the GD and must NOT be added. main.ts gates aprsRegion+talkAliasRegion on `!isGd` and warns; General writes (0x02500000) are self-contained & safe. full 1:1 channel editor (35 fields incl. separate TX Color Code in the ch+0x2000
extension), Zone Hide (bitmap 0x024c1360, HW-proven write+restore) and Default Channel Information (Tool menu,
app-local template applied on channel add); see Claude memory `project_ailunce_hd2_cps` + `reference_anytone_oem_cps`), Retevis RT97S.
Goal per radio: 100% feature parity with that radio's vendor CPS. Each radio = its own `src/codeplug/<radio>.ts`
driver + a nav tree behind the Radio selector; Tool-menu items are radio-specific (`data-tool-radio`).
**Consistency (2026-11-29):** every radio starts EMPTY on Channel List (Read/Open/File>New to populate) and a
global `#busyLock` overlay blocks all input during read/write/flash. **The overlay is a GLOBAL progress bar
(2026-11-30):** `onProgress` forces it visible on any `read:progress` event and shows live phase + % + count +
bar for EVERY radio's read/write (all radios already emit progress). No per-radio brand in progress labels
(`reading ${label}`); the shared d878 nav header (`#navhdrD878`) shows the actual selected radio. Maximus's
rule: make as much GLOBAL/shared across radios as possible. **Rule: every SETTINGS screen must render its
controls up front (visible before any Read)** — default the screen's state to an object (not null) and call its
render() at startup; the controls show empty/defaults and fill on Read. Only LISTS (channels/contacts/zones)
start empty. A blank settings pane that says "read first" violates this. The dev-only **Settings Mapper** RE tool
was removed from the shipped UI (it diffed two dumps to find a setting's byte — how the 118 offsets were cracked;
no vendor CPS has it). The OEM Anytone CPS is on disk + extracted
(english.ini = the 1:1 label/option/menu reference — `reference_anytone_oem_cps`).
UI = clean modern-SaaS styling (design tokens in the `index.html` `<style>` head).

## Run / build
- `npm run build` → esbuild to `dist/`; `npm start` → launch Electron (`dist/main.js`).
- `npm run typecheck` → `tsc --noEmit`. Keep zero TS errors before shipping.
- Node-serialport 12; Electron 33; TypeScript + esbuild.

## Architecture
- `src/protocol/rdtp.ts` — RDTP serial protocol (115200 baud, CRC-16/ARC byte-swapped, "HD2 " handshake, block read/write by type number). `buildHandshake/buildReadRequest/buildWriteRequest`, `DEFAULT_BAUD`, `HD2_RADIO_ID`.
- `src/codeplug/hd2.ts` — all parse/apply. `codeplugToJson(blob)` is the top-level parse. Per-block `parseX`/`writeXData`/`applyX`. `OFF` = block offsets into the concatenated `.bin` blob (1065300 bytes). Universal list block = `[u16 count][MaxCount×u16 index][MaxCount×record]`; `listBase`/`writeListBlock`.
- `src/codeplug/layout.ts` — `BLOCKS` (type→offset), `BLOB_SIZE`.
- `src/main/reader.ts` — `readCodeplug(port)` → `{blob, lengths}` (reads only `USED_TYPES`, caps chData to active channels). `readAddrBook(port, progress, limit)` — bulk DMR contact DB (block type 31).
- `src/main/writer.ts` — `writeBlock(port, type, data, progress)` (paged, ACK-checked). `writeAddrBook(port, contacts)` — replaces the address book.
- `src/main/main.ts` — all IPC handlers. `src/main/preload.ts` — the `window.radio` bridge.
- `src/renderer/{index.html,renderer.ts}` — all UI. One **Write** button writes only dirty sections; **Open** a `.bin` marks everything dirty (so Write flashes a whole loaded codeplug).
- `src/firmware/patch.ts`, `src/main/flash.ts` — firmware boot-image/power-tone patch + DFU/YMODEM flasher.
- `src/codeplug/hd2v1.ts` — **READ-ONLY** parser for the older HD2 **V1** `.tw` codeplug (`parseTw`). Variable-length records delimited by `a1 86 01`; freq = LE packed-BCD 10 Hz units (high bytes stored, low 0x00s dropped). Opened via the Radio selector = "Ailunce HD2 V1 · .tw" (IPC `codeplug:openV1`). No write-back — not round-trip-proven, and the V1 serial protocol is unknown (brick risk). Multi-radio: each future radio = its own `src/codeplug/<radio>.ts` driver behind the selector.

## Discipline (do not skip)
- **Every block edit must round-trip byte-identical.** parse → apply(parsed) → assert 0 diff against a real codeplug before shipping. Ground truth: `~/Desktop/untitled folder/HD2_codeplug_2026-11-25*.bin`.
- **Only expose fields the Retevis CPS actually shows.** The HD2 structs have many fields the CPS UI never binds — don't add struct fields speculatively. Verify against the decompiled CPS UI (bound `Model.X` per page), not just the struct. (This burned us repeatedly.)
- **Round-trip ≠ coverage.** A field can round-trip (parse+encode preserve it) yet have no editing UI — that's still a gap. Audit each screen's editable fields against the vendor page's bound fields, not just the byte round-trip.
- Named dropdown values come from the decompiled CPS lists — never guess them. **And when a correct option list is recorded (memory/docs), grep the renderer to confirm it actually shipped** — DTMF signaling had the right values written down but the code still used wrong ones.
- **All radios share ONE canonical nav structure** (Maximus's hard requirement): order = Radio Information → Basic Settings → Channels → Digital → Analog, same grouping/Tool-menu placement for every radio; each radio just omits items it lacks. Keep this when adding a radio/screen — do NOT reorder one radio to match its vendor tree.

## Verified on real hardware (2026-11-25 / 2026-11-28)
- Codeplug **read + write** (no-op settings write round-trips byte-identical on the radio).
- Address Book **read** (his radio = full radioid.net DB, 309,969 contacts) and **write** (3-contact write/read-back matched).
- **Firmware flash: PROVEN** (2026-11-28, DFU/YMODEM both directions — `flash.ts`). Still needs explicit go-ahead + `RECOVERY_stock_original.bin` on hand every time.
- **MassiOS M1.0 = 32 channels/zone: FULLY HARDWARE PROVEN** — boots, displays, selects AND transmits all 22/32 channels per zone on his radio. `src/firmware/patch.ts` `applyZone32()` = (a) grows all SEVEN zone-reader stack frames + stride/length 0x30→0x50 (storage/boot), and (b) **CODE INJECTION** for the on-screen display: an 84-byte CSKY function written into free flash (0xD7B10) that reads the full 80-byte record, with the 3 display callers of FUN_03031e2c redirected to it (byte-patching the display cache was impossible — size-coupled struct buffer). Keeper build = `patchFirmware(stock,{zone32:true,powerOnTone:false,bootImage})`, reproduces the proven image byte-for-byte. Test needs matching 80-byte zone data on the radio FIRST (write block 7 via CPS), else stride mismatch boot-loops. The firmware's own gated debug logger (enable: file 0x31040 `63 e4 01 20`→`63 ec 01 00`) streams over the programming cable @115200 — the master RE tool. On-radio keypad zone-EDIT past 16 still caps (future injection, same technique). See Claude memory `reference_massios_firmware`.
- **MassiOS M1.4 = MULTI-ZONE display fix: HARDWARE PROVEN, shipped in v1.0.2 (2026-11-29).** The M1.0 injection read the zone from `ctx+0x10e` = **per-VFO SLOT 0 (band 0)**, so on any other VFO every zone showed band-0's channels, and >16-ch zones showed channel 0 ("murs1-1") past slot 16. The per-VFO zone table is `ctx + 0x14*band + 0x10e` (driver reads it at VA 0x030685f8; proven by the firmware's own debug logger + instruction-level RE). Fix (all in `applyZone32()`): two 22-byte **trampolines** at 0xD7B70/0xD7B86 — one per redirected knob driver — load the FOCUSED band's zone index (band is live in **r8** at the Setting driver 0x5bc0a / **r4** at the Sw driver 0x5b652) and br into the base injection, whose single zone-read line became `mov r2,r1`. One path, all 32 slots, both VFOs. Verified on HW: FRS/GMRS (22ch) show real names for ch 17-22 on both bands; zero "wrong zone"/ch-0 in the logger capture. Disassembler used: hand-written CSKY-V2 decoder (`scratchpad/ckdis.py`), encodings from LLVM CSKYInstrFormats; radare2/capstone here LACK CSKY. Redirect targets changed (Sw→0xD7B86, Setting→0xD7B70); base-injection idx 28-31 now `87 6c 03 6c`.
- **Distributing MassiOS: ship the PATCHER, never the patched/stock .bin** (Retevis firmware is copyright — .gitignore excludes *.bin). The Massi CPS Firmware screen IS the distribution vehicle: a user loads THEIR OWN stock V3.1.9 dump, ticks zone32/chime/boot-image, and the app patches + flashes it. `firmwareRecognized()` refuses any non-V3.1.9 base (brick safety); users keep their own recovery .bin. `patch.ts` (our offsets + our injected code) and `MASSIOS.md` (base-lock + recovery rules) are publishable; the firmware binary is not.

## Codeplug `.json` is self-contained (2026-11-28)
Save embeds the exact bytes as `_rawBase64` + `_zoneFormat` INSIDE the `.json` (no `.bin` sibling). Open reads them straight from the `.json` — a lone `.json` opens with zero loss (legacy pre-embed `.json` falls back to a `.bin` sibling). `codeplug:open`/`codeplug:save` in `main.ts`. Always "Open the `.json`", never a `.bin`.

## Pending UI: ✅ (1) global read/write BUSY-LOCK — DONE 2026-11-29 (`#busyLock` overlay blocks all clicks during read/write/flash, auto-cleared on terminal status). (2) HD2 Zone List label "max 22" → "max 32" — still TODO.

## Constraints
- **PUBLIC repo** (`massieffect/ailunce-hd2-cps`) as of 2026-11-29; **shipped v1.0.2** (multi-zone display fix + in-app update checker + `.json` 32-ch auto-detect; v1.0.0/v1.0.1 have the zone-display bug and carry an "update to v1.0.2" banner) cross-platform via GitHub Actions (`.github/workflows/build.yml` — mac `.dmg`/Windows `.exe`/Linux `AppImage` on `vX.Y.Z` tag push, attaches MASSIOS.md + MassiOS-instructions.txt). It's public now, so keep source secret-free: No secrets/crypto keys; `src/firmware/patch.ts` is pure byte-patching + the derived 32-ch injection (no AES, no Retevis binary). `*.bin`/`*.data` stay gitignored (the bundled default codeplugs carry the owner's DMR ID — history was purged of `dm32-default.data`).
- `.gitignore` excludes real radio data + vendor binaries: `*.bin`, `*.data` (bundled default codeplugs `hd2-default.bin`/`dm32-default.data` carry the owner's DMR ID — local only), `*.exe`, `tools/capture.log*`, `release/`, `node_modules/`. Never commit decompiled vendor source (lives in the session scratchpad only).
- NEVER commit decompiled vendor (Retevis) source, CPS binaries, or firmware `.bin` (see `.gitignore`). Decompile lives only in the session scratchpad.

## Reference
- Persistent project notes (offsets, field maps, protocol details, audit results): Claude memory `project_ailunce_hd2_cps.md` and the other `*ailunce_hd2*` memories.
