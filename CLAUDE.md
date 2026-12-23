# Massi CPS — Ailunce HD2 codeplug programming software

Cross-platform Electron CPS to replace the vendor CPS for several radios. Started as the Ailunce HD2 (V3)
programmer; now **multi-radio**: HD2 V3 (RDTP, HW-verified R/W), HD2 V1 (C7000 protocol — live read + write of channels/radio-IDs/contacts HW-verified; settings WRITE WORKS — HW-verified 2026-12-02 (writeV1Settings writes the whole 0x0F config partition base-first; the firmware erases each 4KB SPI-NOR sector on its base-page write then programs, so bit-SET sticks; the old read-only note was wrong, from single-page probes); no add/delete channels; also a .tw file editor — radio-select card = "Ready" as of 2026-11-30, was greyed "Soon"; **Encryption all 5 tabs + DTMF + FM Radio CH table built & byte-validated 2026-12-03** — Encryption (Normal/Enhanced/ARC4/AES128/AES256, view `v1enc`, `ENC_LAYOUT`/`parseV1Encryption`; ARC4/AES128/AES256 all stride 0x31), DTMF (view `v1dtmf`, `parseV1Dtmf`, region 0x4400), FM Radio CH (view `v1fm`, VFO 0x3084 + 16 presets 0x3004); all codecs round-trip 0-diff through `buildConfigWrite` vs his real 0x10000 config dumps. ⚠️ **2026-12-19 RE-AUDIT against the RUNNING OEM V1.10 CPS (Wine + OEM-as-oracle) CORRECTED several earlier claims —
read `PARITY_GAPS.md` "HD2 V1 — 2026-12-19 RE-AUDIT" before touching V1:** the old "FreqSet band-edge table" at
0x0094/0x0098/0x0144/0x0148 was really the **VFO-A / VFO-B channel records** (FreqSet = bank 0x0E, file-only); "FM Work CH =
0x2976" was a coincidence (Work CH = 0x297d; 0x2976 = VOX Delay + Wakeup Speed); FM has 32 presets + a presence bitmap at
0x3000; Key Setting codes 27–33 were wrong; DTMF TX/Time-Lapse were swapped; the zone layout was wrong (flat 0x91 records,
members at rec+0, name at +0x81); channel presence = bitmap 0x2000 + mirror 0x2177. **OEM `.tw` files now open/save as full
codeplugs** (`twcodec.ts` = the OEM's "Comp_Eliminator" compressor, exact; `hd2v1_twimage.ts` = the OEM pack-routine segment
map; `TwImageSession` lets readV1()/write*() run on a file). **V1 writes are HW-proven byte-exact (2026-12-20): every encoder writes ONLY fields that differ from what the radio's own bytes
decode to; 0x2177 = Scan Add bitmap (not a presence mirror); renderer channel `src` = SLOT index (translate via slotIndex).**
Test any V1 write change with `~/massi-config/tools` (v1_write_e2e.cjs + v1fielddiff.mts + v1cmp_oem.mts; restore = OEM write of
~/massi-config/cap/v1_RESTORE.tw via oem_restore.sh). The renderer imports `hd2v1_radio.ts` — **never add a
module-level `Buffer` in it** (it aborted renderer init once; `npm run verify` now guards this). Card = **Ready** (owner flipped it 2026-12-22, v1.0.16; was Beta) — as of 2026-12-20 every V1 gap from the 12-19 audit is closed and every write path
(settings, all sections, structural, address book, FreqSet, PowerOn Logo, .tw→radio, Clear) is HW-proven vs the running OEM. Baofeng DM-32UV
(full 1:1, HW-verified R/W; **2026-12-20 running-OEM audit (CPS V1.45 in `~/.wine-dm32`) — see PARITY_GAPS "DM-32UV — RUNNING-OEM
AUDIT": Massi write → OEM reads clean with exactly the edits → restore byte-identical. CSV Contacts = separate address book
(`dm32_csvdb.ts`, own Read/Write, OEM bytes exact). To capture any OEM WRITE without touching the radio, run
`~/massi-config/tools/dm32_fakeradio.py` (pty on Wine COM1 replaying the radio's handshake); point COM1 back at
/dev/cu.usbserial-210 afterwards. **Structural list writes (Add/Delete/Insert/Up/Down) = `writeDM32List`** — items carry `_src`
(original slot); any change to a DM-32 list writer must keep `~/massi-config/tools/dm32_struct_harness.mts` at "ALL structural ops
byte-identical to the OEM" (31 OEM before/after file pairs in /tmp/od — regenerate with tools/dm32_oem_opdiff.sh if gone). **HW-proven 2026-12-21:** a Massi structural write (deletes + adds across 9 lists, 13 pages) was read by the OEM with every block = Massi's build; restored byte-identical. Compare OEM `.data` to radio pages by block id (byte 0xFFF), never by address. OEM
field offsets come from `tools/dm32_oem_fdiff.sh` (dialog) / `dm32_oem_mdiff.sh` (main window) = set a control, File▸Save, diff;
⚠ the OEM saves to the file it has OPEN (dm32_oem_save.sh reads the title) and a fresh OEM process collapses the tree (Digital/Analog
rows move). Never trust one OEM experiment's numbers after an earlier structural op in the same OEM session (channel renumbering
fooled the Revert Channel mapping once).**), BF-F8HP (**screens = CHIRP's, 2026-12-23**: tree Memories | Settings ▸ 6 groups | Info; `renderBFGrid` + `src/codeplug/bff8hp_chirp.ts` = CHIRP grid/edit flow/right-click menu; edited memories rebuilt like CHIRP set_memory; oracle `~/massi-config/chirp/tools/uv5r_ops.py`, CHIRP in Wine `~/massi-config/chirpwine/run_chirp.sh`; see PARITY_GAPS "BF-F8HP — CHIRP UI AUDIT"), **Anytone D878UVII+ / Radioddity GD-AT10G** (shared `anytone.ts`
dmrconfig/qdmr codec, GD32-CDC VID 28e9, HW-verified R/W — **BOTH now HW-verified on physical radios: GD-AT10G (idents "D878S") AND a real Anytone D878UV2/fw V101 (read 200 ch clean + no-op write byte-identical, neighbor untouched = no page-wipe), 2026-11-30 → both radio-select cards = "Ready" (Beta removed). ⚠️ AES channel-key WRITE stays gated OFF on the 878UV2 (Anytone AES bank 0x024c4000 vs GD 0x024c8000 — HW-proven only on GD; reading AES is fine).** GD-AT10G idents "878S", an 878 variant so it
shares the full D878 map; built: 143 settings (incl. 3 alert-tone melody tables — `melody` kind, "freq:dur,…" strings at 0x72/0x86/0x9a, qdmr-only extra, HW-verified; bool encode preserves the radio's existing non-1 "on" code e.g. repCheckNotify=2 so settings re-encode byte-identical), Key Function, Analog DTMF/2T/5T+APRS editable, Roaming,
Encryption (ARC4/basic — write HW-proven at 0x025c0c00; **AES-256 write HW-PROVEN on the GD-AT10G "878S"** at its real bank **0x024c8000** (GD_AES_BASE) — NOT the Anytone 0x024c4000; same [id+1][key@1][len-nibbles@0x22] record, NO bitmap (presence=id byte), keys are raw hex. ⚠ writing the region PAGE-ERASES the whole 0x1000 page so the app rewrites EVERY present key in one session when the AES set changes (`isGd` branch in main.ts). AES write stays disabled+warns on other models (Anytone 878UV2 unverified). Full read→page-safe-write→restore verified on HW 2026-11-29; see memory `project_ailunce_hd2_cps`. ⚠ model ident = **"D878S"** (leading D) so match `model.includes('878S')`, not `=== '878S'`. GD LEFT-aligns the key (`encodeAnytoneAes`/`parseAnytoneAes` `leftAlign` param); 32-byte keys unaffected, only matters for AES-128. OEM CPS "encrypts" keys as base64 (`s43Lej…`) but it's NOT crypto — it's a lossy hex-prefix parser (read 2 chars/byte as hex, stop at first non-hex: `CF`→0xCF, `3L`→0x03, `s4`→0x00). `oemAesToHex()` in renderer reproduces it; every enc-key field (Anytone/GD AES, HD2 keys, DM-32 hexkey) accepts a pasted OEM base64 string → real hex (activates only on non-hex input). Cracked on all 4 of his keys; Massi shows/compares the real hex to match radios),
Roaming Zone (editable), FM broadcast presets + DTMF/2-Tone/5-Tone Settings + Auto Repeater Offset + Hot Key + Prefab SMS + Status Messages + Alarm Setting (all HW-proven). **General Settings @0x02500000 (0x640):** +22 fields added & HW-verified byte-exact on the GD 2026-11-30 — auto-repeater VHF/UHF lower+upper limits (0xc4/0xc8/0xcc/0xd0) and VFO-scan UHF/VHF bounds (0x58/0x5c/0x60/0x64) use the **`freqle`** kind = **uint32 LE in 10 Hz units → MHz** (NOT BCD — confirmed on radio); plus power-on display/auto-shutdown/boot-interface/boot-password/auto-key-lock, squelch A/B, VOX source, analog call hold, pre-wave/wake-head, record delay, call-display-mode, auto-rep offset idx UHF/VHF. Raw-baseline encode; no-op write round-trips byte-identical (HW-proven). ⛔→✅ **2026-12-21 ERASE-BLOCK INCIDENT** — a Massi write blanked parts of a real D878UV2 (the radio erases a flash unit — 16 KB for channel banks — when a write enters/re-enters it, and reads earlier in the same session broke a rewrite). FIX (HW-proven test #3, OEM read clean): `radio:writeAnytone` = `recordEdits` → session 1 `readUnits` (every touched 16 KB unit) → END + radio restart → session 2 `writeUnits` (each unit complete, ascending, once, NO reads). Never write Anytone flash any other way. ⛔ **Writing unit 0x024C0000 clears the AES bank + bitmap, writing 0x02500000 clears GPS Roaming** (lost on the D878UV2 2026-12-21, restored from backup): `AnytoneSession.companions()` rewrites them in the same run, OEM order — keep it. **GD-AT10G writes stay disabled** until the same test passes on a GD — HW test #6 (2026-12-22) found that on the GD the unit writes ALSO clear its AES keys at 0x024C8000 and same-session rewrites don't stick → `gdKeyPass()` + a 3rd write-only session (HW test #7 12-22: keys now SURVIVE a GD write ✅; but the GD's DTMF settings edit @0x024C1080 read back FF — the key session likely clears 0x024C1000–1FFF → `gdTail()` rewrites it after the keys; HW test #8 PASSED Massi verify + byte-identical restore, but the GD CPS in Wine can't read the GD at all (`GetPersonFromCommData_Error` @0x02580040, also on the untouched radio) so the OEM check is open → writes stay disabled; CAUSE found on a fake radio: the GD's zone/radio-ID/scan-list bitmaps at 0x024C1300 are blank (all FF) — probably wiped by the 11-29 Massi AES write at 0x024C8000 — repaired 2026-12-22 with owner OK, GD CPS read clean → **GD writes ENABLED in v1.0.16** (DB + picture writes still off on the GD)), and blank DTMF records now follow the GD CPS (`DTMFSET_OEM_BLANK`). Radio restored byte-identical. **2026-12-21 running-OEM page audit:** DTMF/Alarm/Hot Key (3 tabs)/Prefab SMS/APRS/Talk Alias/Local Info/2Tone/5Tone/Analog
Address Book/FM/Contacts/Zone editor/Device Info rebuilt to the OEM dialogs, every byte proven by OEM display of patched images or OEM
UI-edit write captures (maps + traps in PARITY_GAPS). Rules learned: **Anytone encoders write ONLY changed fields** (the OEM does; a
whole-record rewrite clobbers bytes the OEM keeps, e.g. 0x0A "off" codes, space-padded names); **the planner must skip unchanged
regions** (each region = a 16 KB erase-unit rewrite); several OEM lists are FIXED-slot (SMS 100, status 32, 5Tone 100, 2Tone 24/16) while
the Analog Address Book is COMPACTED on write; Local Info +0x20 is the Program Password — never write 0x02FA0000. Test any change with
`~/massi-config/tools/at878_dtmf_probe.mts` (no-op must be 0 bytes) + `at878_struct_harness.mts`. **OEM CSV oracle:** Tool ▸ Export
(`~/massi-config/tools/at878_oemexport.sh <img> <newdir>`) = the OEM's decode of every section; Tool ▸ Import of an edited CSV then
Program ▸ Write to the fake radio = the OEM's encode. Use it instead of the OEM channel dialog (it crashes the OEM under Wine).
Digital Contact List (DMR-ID DB) = `src/codeplug/anytone_userdb.ts` (byte-exact vs OEM captures); never write it to a real radio
without the owner's OK. Restore tool = OEM-order replay `~/massi-config/tools/at878_oemreplay_restore.mts`. The GD-only note below was wrong: the 878UV2 erases the same way. ⚠️ **CORRECTED 2026-12-21 (GD running-OEM audit, PARITY_GAPS "Radioddity GD-AT10G — RUNNING-OEM AUDIT"):** the GD CPS v1.27 itself
reads+writes ext 0x02501400–14FF and its Optional Setting binds every ext field up to +0x44, so those are now shown on the GD and
planned like the D878's; the "hazard" below was the 16 KB erase unit (handled by the two-session unit write). GD tree/Optional
Setting/key-function list = the GD CPS (`orderAnytoneNav`, `gdTabs`, `GD_KEYFUNC_OEM`); GD Digital Contact List = limits 0x044C0000 /
entries 0x04500000 (`UDB_GD`, byte-exact vs GD CPS captures). GD CPS oracle: `C:\GDCPS\rungd.bat` in `~/.wine-anytone` + the fake
radio with `FAKE_IDENT=49443837385300000056313030000006`. **Read set (2026-12-21):** both OEMs read only 16-byte requests and Massi now does too (`readRegion`), touching only what the OEM reads (PARITY_GAPS "READ SET = the OEM's"); keep it that way — check a new read with the fake radio's reads.json vs the OEM's. **Anytone Tool menu (2026-12-21):** Export (all 25 OEM files; GD = its 21-file variant) / Import / Boot Image / Standby BK Picture1-2 /
GPS Satellite Data Update / Channel Talker Alias Operation / Default Channel Information / Zone Hide — each byte-compared with the OEM
(fake-radio captures + real-app E2E via MASSI_TEST_PORT). Pictures = 160×128 RGB565 BE column-major at 0x02AC0000/0x02B00000/0x02B80000;
satellites = 11 × 0x200 at 0x02EC0000. Not built (need a real radio / owner call): Aprs Information Manager (`kaprs` command),
celestrak Http Download, D868 .dcf conversion, firmware update. **Tool ▸ Export / Import (OEM CSV set):** `anytone_csv.ts` / `anytone_csv_import.ts`; every format is byte-compared with the OEM 3.06
Export All (`~/massi-config/tools/at878_oemexport.sh <img> <dir>` — types the full path C:\CPS\exp; the OEM's save dialog remembers the
last folder). OEM traps: its OptionalSetting.CSV export only carries real values after the Optional Setting dialog has been opened
(else 0s); its Import trims channel names; exp.lst names resolve against C:\CPS. **E2E without a radio:** launch the app with `MASSI_TEST_PORT=/dev/ttysNNN` (the fake radio's pty) to Read/Write through the real UI (`/tmp/gdtabs/massi_vfo_e2e.cjs` pattern). ⚠️ GD CPS v1.27 keeps AES at 0x024C4000, Massi's GD path uses 0x024C8000 — unresolved, needs the GD. HISTORY (superseded): **GD ext-sector write hazard (HW-proven 2026-11-30):** on the GD-AT10G, committing an isolated targeted write to ANY block in the 0x02501000–0x02501fff sector (APRS 0x02501000, analog-APRS 0x02501200, Talk Alias / Anytone ext element 0x02501400) triggers a cross-page flash erase that ALSO wipes General settings at 0x02500000 (a one-block Talk-Alias write erased 1311 bytes to 0xff). The GD has NO independent ext-settings element there — reads are real flash but isolated writes erase the neighbour page; the Anytone D878 extended settings (channel-B/zone colors, display-on-screen toggles, date format, manual-dial hang times, gpsMode/roaming) are therefore NOT programmable on the GD and must NOT be added. main.ts gates aprsRegion+talkAliasRegion on `!isGd` and warns; General writes (0x02500000) are self-contained & safe. full 1:1 channel editor (coverage-audited vs qdmr ChannelElement = 100%; incl. separate TX Color Code in the ch+0x2000
extension), Zone Hide (bitmap 0x024c1360, HW-proven write+restore) and Default Channel Information (Tool menu,
app-local template applied on channel add); see Claude memory `project_ailunce_hd2_cps` + `reference_anytone_oem_cps`), **Retevis RT97S GMRS repeater (✅ 1:1 vs the RUNNING OEM RetevisCps UI, 2026-12-23):** tree = OEM flat Model Information /
Basic Settings / Channel List. Model Information = Radio Type + **Frequency band** select (OEM FreqList; change empties all 16
channels, Massi confirms; header b5 = `3 | FreqType<<4`). Basic Settings = OEM labels/order + "Embedded Message". Channel List =
`renderRT97Grid` in the `#chV1` host: 16 fixed rows, OEM columns, edited in place with the OEM rules (band clamp, empty RX = empty
channel, new = OFF/12.5KHz/High, TX = RX); no toolbar, no modal, no Tool reset (the old GMRS-only dropdowns + "Reset to Factory GMRS
Channels" were Massi inventions — removed). File ▸ Open/Save/Save as = the OEM `.json` (`src/codeplug/rt97_file.ts`, oracle-proven
vs the OEM's own Save/GetAllInfo). Every RT97 screen renders up front (16 blank rows before a Read). Codec `src/codeplug/rt97.ts`
(0x03C0 image, 9600-baud CH341); read/write = OEM range 0x000–0x33F only (never the calibration), presence bitmaps 0x320/0x322
recomputed, delete = OEM empty record, every step retried like the OEM (15 × 600 ms) and 'E' after read AND write (HW write test PASSED 2026-12-23: OEM read clean, restore byte-identical) — oracle `~/massi-config/v3host/rt97oracle` (`decode|encode|save`,
OEM RT97Cps headless). The RT97 installer crashes in Wine (also GPTK); use the native RetevisCps host. See `PARITY_GAPS.md`.
**1:1 PARITY AUDIT vs the real vendor CPS → tracked in `PARITY_GAPS.md`** (2026-11-30). Anytone/GD audited vs 49 OEM CPS screenshots, DM-32 vs its CPS resource. Anytone/GD = effectively 1:1 for everything GD-programmable (AES channel encryption VERIFIED read-only on his real EN-BU channels via aesKeyIndex@0x22; Power-on Password added @0x620). DM-32 has real remaining gaps BLOCKED on HW captures (its field offsets live in the CPS DLLs, not the label resource). ⚠️ A screenshot audit can't tell general-region from ext-sector — always confirm the qdmr flash offset before adding an Anytone field (several "gaps" are ext-sector/unprogrammable on GD). ⚠️ ARC4 channel-key path (our arc4KeyIndex@0x3d) is UNVERIFIED vs qdmr (@0x22+bit6) — verify before trusting. **Contact call-type is CANONICAL in the renderer** (0=Group/1=Private/2=All = CALL_TYPES = HD2 byte); DM-32/Anytone convert from their native byte (0=Private/1=Group/2=All) at populate/payload — don't reintroduce the string representation (it broke the shared dropdown + lost All-Call).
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
- `npm run verify` → codec round-trip self-tests. **Run before every push** (this repo's guard; not `npm run check`).
- `npm run dist` → `electron-builder` (mac `.dmg` / Win `.exe` / Linux `AppImage`) into `release/`.
- Node-serialport 12; Electron 33; TypeScript + esbuild.
- **macOS code-signing (load-bearing, 2026-12-06):** builds are unsigned/ad-hoc (no Apple Dev ID). With
  `CSC_IDENTITY_AUTO_DISCOVERY=false` and **no** `mac.identity`, electron-builder shipped a BROKEN ad-hoc
  sig (`Sealed Resources=none`, no `CodeResources`) → macOS reports **"Massi CPS is damaged and can't be
  opened"** (not the normal "unidentified developer"). Fix (in `package.json` build): `mac.identity:null` +
  `mac.gatekeeperAssess:false` + **`afterSign: build/afterSign.cjs`** which does `codesign --remove-signature`
  then `--deep --force --sign -` then `--verify --deep --strict`. Verify any mac build with
  `codesign --verify --deep --strict "Massi CPS.app"` (must show `Sealed Resources version=2`). Users still
  right-click → Open (ad-hoc, not notarized), but it no longer says "damaged".

## Architecture
- `src/protocol/rdtp.ts` — RDTP serial protocol (115200 baud, CRC-16/ARC byte-swapped, "HD2 " handshake, block read/write by type number). `buildHandshake/buildReadRequest/buildWriteRequest`, `DEFAULT_BAUD`, `HD2_RADIO_ID`.
- `src/codeplug/hd2.ts` — all parse/apply. `codeplugToJson(blob)` is the top-level parse. Per-block `parseX`/`writeXData`/`applyX`. `OFF` = block offsets into the concatenated `.bin` blob (1065300 bytes). Universal list block = `[u16 count][MaxCount×u16 index][MaxCount×record]`; `listBase`/`writeListBlock`.
  **V3 card = READY (owner, 2026-12-20).** **Third-party check (2026-12-21):** NewChirp's read-only HD2 V3 web driver (built from the owner's protocol notes) was validated against Massi — its `.img` is Massi's raw blob + a 169-byte CHIRP trailer, every block it reads is byte-identical, decode correct. ⚠ When parsing a raw V3 blob in a script, call `setZoneFormat(detectZoneFormat(blob))` before `codeplugToJson` (the owner's radio is MassiOS 80-byte zones). **V3 = OEM-as-oracle (2026-12-20):** the real RetevisCps runs natively here (`~/massi-config/v3host`, see PARITY_GAPS); its
  parser + `~/massi-config/tools/v3oracle_cmp.mts` compares every field. OEM ByteField(…, false) = BIG-endian: tones (24/27),
  24-bit contacts (39/52/56/59). Power level = 0.5W bit ? Extra Low : ChPower+1. DTMF items at +82 (190 B). FM list slot-addressed.
  **V3 channels are SLOT-addressed (2026-12-19):** count = programmed channels, `index[k]` = ChNum, record at 6002 + ChNum×64 —
  holes are legal (the OEM's Delete blanks in place). `Channel.num` = slot (ChNum+1); the renderer keeps `channels` = programmed
  channels only and the V3 grid (`renderV3Grid`) shows VFOA/VFOB + 1..3000. Every channel op must go through `v3Renumber` /
  `v3ClearRefs` (zones, scans, Band A/B, alarm revert) — never splice `channels` for V3. VFOA/VFOB = block 9 (`parseVfoChannels`).
- `src/codeplug/layout.ts` — `BLOCKS` (type→offset), `BLOB_SIZE`.
- `src/main/reader.ts` — `readCodeplug(port)` → `{blob, lengths}` (reads only `USED_TYPES`, caps chData to active channels). `readAddrBook(port, progress, limit)` — bulk DMR contact DB (block type 31).
- `src/main/writer.ts` — `writeBlock(port, type, data, progress)` (paged, ACK-checked). `writeAddrBook(port, contacts)` — replaces the address book.
- `src/main/main.ts` — all IPC handlers. `src/main/preload.ts` — the `window.radio` bridge.
- `src/renderer/{index.html,renderer.ts}` — all UI. One **Write** button writes only dirty sections; **Open** a `.bin` marks everything dirty (so Write flashes a whole loaded codeplug).
- `src/firmware/patch.ts`, `src/main/flash.ts` — firmware boot-image/power-tone patch + DFU/YMODEM flasher.
- `src/codeplug/hd2v1.ts` — **READ-ONLY** parser for the older HD2 **V1** `.tw` codeplug (`parseTw`). Variable-length records delimited by `a1 86 01`; freq = LE packed-BCD 10 Hz units (high bytes stored, low 0x00s dropped). Opened via the Radio selector = "Ailunce HD2 V1 · .tw" (IPC `codeplug:openV1`). No write-back — not round-trip-proven, and the V1 serial protocol is unknown (brick risk). Multi-radio: each future radio = its own `src/codeplug/<radio>.ts` driver behind the selector.
- `src/codeplug/rdt.ts` — **READ/IMPORT-ONLY** parser for the Anytone/GD-AT10G OEM `.rdt` codeplug FILE
  (the CPS's own serialization — a different layout from the radio-flash image in `anytone.ts`). `parseRdt(buf)`
  → channels (139/139 byte-validated) + zones, in the same shape `radio:readAnytone` returns, so the editor
  populates identically. IPC `codeplug:openAnytoneRdt`; renderer `openAnytoneFile()` → shared
  `applyAnytonePayload(r, rn, source)` (also used by the radio Read). Lets macOS open OEM codeplugs with no
  Windows CPS. Record/field map + import gaps + why WRITE-from-file is gated OFF: `PARITY_GAPS.md`.
- `src/codeplug/mototrbo.ts` + `src/main/mototrbo.ts` + `src/codeplug/mototrbo_tables.ts` + `src/codeplug/ctb.ts`
  — **Motorola XPR 6550 (MOTOTRBO, first-gen / Matrix family) — ⚠️ feature-complete; structural-write
  integrity PROVEN against the real OEM CPS 2026-12-17 (see below). Add-visibility fix OEM-CONFIRMED on HW
  2026-12-17 — a Massi-added channel now threads into the Channel-Pool chain and APPEARS in the OEM Channel
  Pool, reads clean. The codeplug read / field-edit / delete / add BYTE path is 1:1 and HW-proven. **✅ READY
  (owner decision 2026-12-17): the full 60-screenshot / 27-Expert-view audit closed every screen-level gap — the
  last two (Security ▸ Restricted Access to System, and Device Information ▸ Language Pack Memory Usage) are now
  built. UI is screen-for-screen 1:1 for OEM Basic+Expert View. ONE documented limitation (out of the owner's
  control): a POPULATED Capacity Plus write has never been exercised on real HW because his radio is conventional
  and no populated Cap+ codeplug exists — Cap+ encoders are byte-proven offline + vs the OEM DMR sample, same
  safety bar as the shipped scan editor. Language Pack Memory Usage renders real per-language data if a source
  provides it, else an honest note (the TTS language-pack partition is not in the codeplug read and is absent from
  `.ctb` — the sample XPR6550 `.ctb` has zero `CS_LANGPACK_*` nodes; never invent sizes).** Done: channel ANALOG editor = OEM parallel RX|TX columns; the earlier
  entitlement nav-graying was WRONG and is reverted (the radio IS Capacity Plus-capable); Accessories GPIO
  Physical Pins table (HW-validated); and **2026-12-17 Roam List + Capacity Plus Voice/Data/Sites screens +
  Device Information extras (Tanapa/Model Number/Freq Range/Bootloader/Codeplug Version/Last Programmed)** — all
  built from the decrypted Matrix CPLayout ground truth and verified on device vs the OEM sample `.ctb` (Sites
  row `[1, Site1, List1, None, None]` == OEM IMG_0428; Voice/Data Available|Members dual-lists; Roam = the real
  roam list "DMRVA" + RSSI −108; 0 errors). **Roam = `ST_SRCH` (its OWN ISH type, header 4010/0x0FAA + let
  4009/0x0FA9), NOT SCAN_PER** — scan and roam are distinct objects (channel refs `CP_SCANPERSLISTIT`→scan 4081
  vs `CP_SCNROAMLISTIT`→roam `ST_SRCH`); a 2026-12-17 fix corrected roam from wrongly parsing 4081 (it had shown
  the SCAN list under Roam). Available columns are channel-kind-filtered (roam=digital, Cap+=Cap+ channels).
  Cap+/Roam editors are **FULLY EDITABLE + WRITABLE (2026-12-17)** — the write path reuses the SAME
  HW-proven list machinery as scan/RX-group lists (`applyListEdits`/`applyListName`/`rebuildListMembers` +
  `rebuildSiteList`/`applyRoamHeader`/`applySiteListHeader`), with offsets mined from the decrypted CPLayout and
  **byte-validated against his real codeplug** (9/9 offline, plus 13 `npm run verify` anchors: roam/voice/site
  no-op byte-identical, member add→remove byte-identical, roam RSSI signed-byte, site-row refs round-trip). Editable
  renderer: Roam/Voice/Data = per-list name + Available|Members dual list (click a row to move) + roam RSSI input +
  add/delete list; Voice adds the OEM **IDs** third column (fixed 8 slot-pairs 1-2…15-16); Sites = per-row Site ID /
  alias inputs + Voice/Data/RX-group dropdowns + add/delete site. **Field-by-field audited 2026-12-17 vs the OEM
  CPS screenshots** (IMG_0421 Roam = members + RSSI Threshold ONLY — the extra `SSP_PR1/PR2/DSGTX/TLKSCN` struct
  fields are NOT bound by the OEM page, correctly excluded; IMG_0424 Voice = Available|Members|IDs; IMG_0426 Data =
  Available|Members; IMG_0428 Sites = Site ID/Alias/Voice/Data/RX + Add/Delete): **field-complete 1:1 for OEM Basic
  View.** Member
  add/delete + whole-list add/delete persist via the `listEdits.{roam,capVoice,capData,capSites}` payload (same
  `trboListsDirty` flag as scan/RX). Add/delete WHOLE lists is gated on a live radio read (`trboFileMode`) — a `.ctb`
  import has no ISH base to thread the member chain (same posture as new scan/RX lists + the `.rdt` import); member
  edits on an import still display. Dynamic-size integrity (`mototrbo_integrity.ts`) already covers the Cap+/roam
  list types (DBSL 4010/4009, 4007/4006, 4005/4004, 3969/3968 with ASSC pairings), so member/site count changes
  recompute `0x000a` correctly. ⚠️ His radio is conventional, so a POPULATED Cap+ write has not yet been exercised on
  HW (no populated Cap+ codeplug exists) — the encoders are byte-proven against his real data + the DMR sample, same
  safety bar as the shipped scan editor. Parse: item path (`cap{Sites,Voice,Data}ListsFromItems`/`roamListsFromItems`,
  `mototrbo.ts`) + `.ctb` XML (`ctb.ts`). **All four remaining chrome items CLOSED 2026-12-17** (none ever gated a
  programmable field): **Reports** (File ▸ Reports… + toolbar 📊 — read-only printable codeplug report: device info +
  memory usage + every programmed list, Print/Save-PDF via hidden iframe, `buildTrboReportHtml`/`openTrboReports`);
  **Basic/Expert toggle** (View ▸ Basic/Expert — global view filter; OEM tiering lives in UI DLLs, not CPLayout/
  ModelTiering, so Massi ships the full superset = Expert and tags its "Advanced (Expert View)" sections `.trbo-expert`,
  `body.trbo-basic` hides them, `setTrboView`); **Clone** (Device ▸ Clone — REAL radio-to-radio clone as of 2026-12-19, `src/codeplug/mototrbo_clone.ts` +
  IPC `radio:mototrboClone{Source,Preview,Write}` + `openTrboClone`. Source = last LIVE read; target gets its own Radio
  Name + BCD Radio ID; Preview reads the target and writes nothing; Write re-reads and refuses if the radio changed, then
  structural write commit=true. Part 0x80 only — never 0x81/0x82 (serial/calibration); keeps target CPS password; keeps
  the target's own 0x0FAB key slots when slot IDs match. Refuses: source radio connected, duplicate source ID, config-size
  mismatch (different model/fw). Same algorithm cloned 5 of his spares on HW (IDs 100-104); in-app guards proven live
  on Spare-04 read-only. Loads saved privacy keys delete→create. 14 verify anchors + 10 key anchors.); **Device Info Codeplug Memory Usage** (conic-gradient
  pie + Description|Percentage|Size table = OEM IMG_0430 — computed in `main.ts` from REAL live-read items: Used = Σ
  part-0x80 item `data.length`; Channels and Zones = types 0x0FFB+0x0FFC+0x0FFD; Other = rest; Total = 162740 (observed
  XPR6550 App_Partition capacity constant); shown on a LIVE read only — the `.ctb` is XML with no raw byte sizes so the
  panel is omitted there, honestly). **Language Pack Memory Usage BUILT 2026-12-17** (OEM `CS_LANGPACK_CHART`,
  Device Info anchor + section in `renderTrboInfo`): renders the OEM Name/ID/Version/Size table or a Description/
  Percentage/Size pie if `deviceInfo.langPacks`/`langPackUsage` is ever populated, else an honest "not read" note —
  the TTS language-pack partition is not part of the App_Partition read and is absent from `.ctb` files, so sizes
  are never invented. Also added the OEM Device Information anchor row (Top | Device Features | Codeplug Memory
  Usage | Language Pack Memory Usage), which Massi's info screen previously lacked.
  **Buttons radio-vs-accessory split DONE
  2026-12-17** (Top durations + Radio Buttons + Accessory Buttons tables, Short/Long columns, = OEM IMG_0380).
  **Typed Contacts + RX-Group sub-trees DONE 2026-12-17** (owner chose "mirror the OEM typed sub-trees" after a
  screenshot-driven re-audit): the nav now splits Contacts → MDC/Quik-Call II/Digital/Capacity Plus/Phone and RX
  Group Lists → Digital/Capacity Plus (= OEM IMG_0385/0401), each a filtered view of the existing editor
  (`data-ctkind`/`data-rxkind` + `trboCtFilter`/`trboRxFilter`/`wireTrboTypedNav`, per-kind headers). **Capacity Plus
  RX groups fully EDITABLE + WRITABLE (2026-12-17)** (`CAPPLUS_RX_TG_LIST`, hdr 4001/let 4000,
  `capRxGroupsFromItems` + ctb.ts) — screen = OEM IMG_0413 (editable name + Available|Members dual-list +
  add/delete whole list). Same proven list machinery as the Digital RX / Cap+ Voice-Data path
  (`applyListEdits`/`applyListName`/`rebuildListMembers`); members are Capacity Plus UCL contacts (ref type
  0x0FA2, **Group = CAPPLUS_CTYPES value 1, NOT 2**); integrity already covers 4001/4000 (ASSC-paired); 5 new
  `npm run verify` anchors (no-op/add/remove byte-identical, 0x0FA2 ref, rename). Same safety bar as Cap+
  Voice/Data — a POPULATED Cap+ write is not HW-exercised on his conventional radio, but the encoder is identical
  to the HW-proven digital-RX path. **View ▸ Help Pane toggle wired**
  (`toggleTrboHelp`; the OEM context-help dock was built but the menu toggle was dead). **Zone grid enriched to
  mirror OEM IMG_0415** — the zone member table now shows per-position channel params inline (BW kHz / CC·TS /
  Talkaround) READ-ONLY (edited in the Channel editor, same as the OEM); editable controls stay membership+order.
  **One Touch Access columns reordered to OEM order** (# | Mode | Call | Call Type | Text Message, IMG_0381).
  **Phone System "Pause Duration (ms)" added** (`CS_DTMFPTM` Byte @21, byte×20 ms; was wrongly excluded — the OEM
  DTMF section IMG_0397 binds it; audit the SCREEN not the report/help field list). **Phone contacts
  (`UCL_GLB_PHONE_NUMBER_LIST`, Type 76/0x004C → let 3977/0x0F89) now FULLY EDITABLE + WRITABLE 2026-12-17** — Name
  (`PHNUCLELL_CALLALIAS` UTF-16 @+14) + dial Number (`PHNUCLELL_CALLID` Bch @+2, StringLength 22); byte-0 `PU_OTCF`
  unbound→preserved. The phone DLH is a bare 12-byte header (`headerDataAreaSize=0`, head ref @[8:12], NO count), so
  `rebuildContactList` carries a per-kind `hasCount` flag (phone=false) + a `blankPhoneLet()` for Add-from-empty;
  `encodeContactLet` has a `phone` branch (`bchEncodePhone(num,11,22)`). Grid Number cell editable + Add/Delete wired
  like the other kinds. No-op rebuild of HIS real 52-byte let + 12-byte header is **byte-identical** (offline-proven vs
  his radio backup); 6 verify anchors; driven on device (0 errors). DBSL already counts let 3977 so add/delete recompute
  the dynamic size. The Signaling "Digital/Analog" node is KEPT (holds real editable fields;
  dropping it would orphan them). All driven on device vs the sample .ctb, 0 errors. Beta is an
  owner call; the chrome gaps that kept it Beta are now closed. Full status:
  `PARITY_GAPS.md`.** Native
  ISH/RCMP/XNL over RNDIS+TCP (no Windows CPS). Channel record = ISH type `0x0FFB` (132 B); the `F` map in
  `mototrbo.ts` is offset-exact vs the OEM CPLayout block `CNV_PER_CMP_TYPE`, parse/encode OVERLAY onto the
  preserved raw so untouched bytes stay byte-identical. **Read + field-edit write + structural (add/delete)
  write all HARDWARE-PROVEN** on his radio (incl. persistence across a radio reset + byte-identical revert).
  ⚠️ On this radio `commit=false` STILL persists writes to flash — it only skips the RESET; never treat a
  write/delete probe as non-persisting (read-only probes are the only safe ones). All 22 screens built +
  byte-validated (channel incl. the final 7 fields 2026-12-14; settings/lists/systems + QCII/MDC
  systems+sublists 2026-12-14). `.ctb` FILE import via `codeplug:openMototrboCtb` (AES-256-CBC+gzip → XML;
  keys local-only in `~/.massi/mototrbo.json`, NEVER committed) populates every editor screen with no live
  radio — validated against the OEM's own `Sample_XPR6550.ctb` (his exact model), zero errors. Full field +
  screen coverage audit + method: `PARITY_GAPS.md`; phase log: memory `reference_mototrbo_ctb_unlock`.
  🩹 **Codeplug integrity (2026-12-16):** the OEM "corrupt" after a Massi structural write was a stale
  dynamic-size field (NOT a CRC) — ISH `0x000a` data[284..287] = BE32 `GetDynamicSize/8`, set by the OEM's
  `PBAData_Fixup_AfterCompile`. `src/codeplug/mototrbo_integrity.ts` reproduces it (RE'd from the decrypted
  Matrix CPLayout — structure sizes only, NO keys) and `main.ts` recomputes it on every MOTOTRBO write.
  Validated offline against his real codeplug (42ch→9818 exact, so 43ch→9948); `npm run verify` has 8
  anchors. ✅ **PROVEN 1:1 2026-12-17:** Massi wrote a +1 structural change to his live radio (16→17
  channel records, recomputed dynamic size 5820→5954), then the real OEM MOTOTRBO CPS read it with **NO
  errors** and all 16 original channels intact. 🐛 Fixed en route: `applyDynamicSize` mutated `hdr.data`
  in place, and since `rebuildChannelList` passes untouched items through by reference, that poisoned the
  diff baseline so the recomputed `0x000a` value was NEVER written to the radio (and corrupted the cache
  for the next write). Now it clones+swaps the item (a new 8th verify.ts anchor regression-guards this).
  Also fixed the same
  day: `channelsFromItems` numbered channels by let-id instead of walking the zone chain, so the OEM's
  ch15/ch16 were swapped — now it follows each zone's next-pointer chain then appends dangling lets.
  🩹 Add-visibility fix (2026-12-17): a Massi-ADDED channel used to be a bare 0x0FFB record with no
  assignment let, so the OEM showed it nowhere (GMRS zone full at 16; Massi didn't thread it into the
  Channel-Pool chain — 0x0FFC disc 0xa0). `rebuildChannelList` now threads each NEW record into the pool
  chain (allocates a 0x0FFD let above all existing let ids, sets the pool header's head pointer) so added
  channels appear in the OEM's Channel Pool, ready to drag into a zone. Offline-proven: no-op rebuild stays
  byte-identical (`mototrbo_dump.cjs --sim-noop`), and the add diff is exactly +1 record +1 pool let with
  the 0x000a dynamic size 5820→5968 (= +134 record +14 let) and the pool header head flip, 0 deletes
  (`--sim-add`). ✅ OEM-CONFIRMED on HW 2026-12-17: wrote the add to his radio, the OEM CPS Channel Pool
  showed "MASSI ADD" (it did NOT before the pool-let threading), reads clean, 16 originals intact. Delete +
  field-edit are already 1:1. Privacy/password accounting has a documented ±52-byte fallback (`countPrivacyPassword`).
  Details: `PARITY_GAPS.md`.
  🛑 **FIRMWARE UPDATE — REMOVED (2026-12-16, owner decision).** The MOTOTRBO/XPR 6550 firmware flasher
  (FlashZap/Fudally over USB, `fudally.ts`/`mototrbo_fw.ts`/`fudally_frame.ts`/`fzbridge.ts`/
  `moto_fzbridge.c`/`fw_version_probe.ts`/`moto_fw_flash.ts` + the `flashFirmware`/`flashOverFudally`
  executor and flash primitives in `mototrbo.ts` + the Tool ▸ Firmware Update modal/IPC) was deleted
  after two of the owner's radios died during supervised flashing. **Do NOT rebuild it.** MOTOTRBO stays
  codeplug-only (read / field-edit / structural write) over the RNDIS/XNL link; that is the whole feature.
  (The HD2 V3 MassiOS firmware patcher — `src/firmware/patch.ts` + `src/main/flash.ts` — is a SEPARATE,
  HW-proven, shipped feature and is untouched.)
  ✅ **Both radios RECOVERED (2026-12-22) — root cause = the removed flasher.** It wrote app+DSP (R01.12.17) but
  NOT the L2 bootloader (R02.04.00) or the "PHDR" software header table at 0x0C00E000 (the OEM updater writes all
  of them together) → blank screen. Recovery was done from FlashZap (Emergency+PTT at power-on) with RE tools kept
  OUTSIDE this repo (`~/massi-config/fzrecover/`, owner-approved write per step, full flash read-back before reset).
  Spare-6 then booted but the normal-mode programming cable gave only a short tone (no "IMPRES (TM) Accessory", no
  USB): cause = factory identity record **0x1011 byte +7** — R01.12.17 reads `byte & 3` (DeviceControlManager) and
  Spare-6 had 0xa0 (→0) where Spare-05 has 0x03; set to 0x03 → cable recognized. ⚠ Earlier "hardware / clean the
  contacts / dealer" conclusions were WRONG — when one radio works and another doesn't on identical firmware, diff
  EVERY per-radio identity field and trace its reader before blaming hardware. Spare-6 then cloned as Spare-06 /
  ID 106 + keys. Details: Claude memory `reference_mototrbo_firmware_update`. Massi still has NO flasher.
  ✅ **OEM oracle (2026-12-22): the real Motorola CPS 16 runs on the Mac (Wine) and reads radios through Massi's USB link** —
  Massi's live decode is now diffed against the OEM's own `.ctb` of the same radio (see PARITY_GAPS "RUNNING-OEM ORACLE AUDIT").
  Value conversions come from the OEM `BLValueConverter`s (PCR.RadioFeatures.CompileLogic) and `CP_*_Lov` tables — never infer a
  scale from defaults again (the inferred `min + raw×step` rule was wrong for 12 fields). Live items are Node Buffers: never
  `.slice()` item data to copy it (it's a view) — use `Uint8Array.from`.
  ✅ **Round 4 (2026-12-22/23): WRITE sweep vs the OEM** — every settings section, the masters and a 28-field channel sweep were
  written by Massi and read CLEAN by the OEM with every value equal (PARITY_GAPS "Round 4"). Rules for XPR work: (1) the OEM's
  own `.ctb` carries `Applicable` per field per record — NA = hide, Disabled = grey, Enabled ≠ shown; (2) option lists and
  visibility come from the OEM ModelTiering evaluated with the radio's REAL tokens (model alias → ae_NEOD, codeplug version,
  band, CFS features) — family-only tokens give wrong lists; (3) fields the OEM derives (compile converters, value setters,
  menu parents, GPIO direction, TX deviation, USELD, digital sig ref, phone code flags) must be written by Massi, and only for
  records that change; (4) test any XPR write change with `~/massi-config/tools/trbo_sweep.mts` + `wine-gptk/oem_check.sh`.
  ✅ **macOS full-speed USB link to the OLDER radio — SOLVED (2026-12-15).** His R01.06.10 unit enumerates its
  RNDIS interface at USB *full-speed* (0cad:1021) and macOS left it wedged pre-configuration — answers
  descriptors but STALLs SET_CONFIGURATION (`kUSBHostReturnPipeStalled` 0xe0005000). Fix is a single IOKit
  `USBDeviceReEnumerate`: `native/moto_reenum.c` (universal, built by build.mjs → `dist/native/moto_reenum`,
  asarUnpacked) + `src/main/moto_reenum.ts` `reenumerateMototrbo()` called at the top of `MototrboLink.connect()`
  (darwin-only, no-op if already configured). PROVEN end-to-end on his radio: connect → RNDIS + ARP + TCP
  handshake + radio's master-status greeting. No hub, no Windows. Mine confirmed `mototrbo.inf` binds 0cad:1021
  to RNDIS (mot.rndis5/6).

## MOTOTRBO Enhanced Privacy keys — Massi LOADS them (HW air-test PASSED 2026-12-19)
The 40-bit key DOES live in the codeplug: ENHPRI_CMP_TYPE (ISH 0x0FAB), `ENHPRI_PKEY` = Bch @1, 5 bytes (decrypted
Matrix CPLayout; the OEM's `PCR.CMDBLL.SpecialLogic` copies each key into this field right before compile). **The radio
only INSTALLS a key when the 0x0FAB item is CREATED** — an in-place OVERWRITE verifies on read-back but does NOT take
effect on-air (that's why the early clone failed). Working method (Spare-04 ↔ Massimo clear audio): session 1 DELETE the
slots (commit=false), session 2 CREATE them with the key bytes (commit=true). Code: `src/codeplug/mototrbo_privacy.ts`
(`planKeyWrites` turns every 0x0FAB overwrite into a recreate, fills hidden values from the saved store, REFUSES unknown
values — never guess), `trboRunPlannedWrite` in main.ts (two sessions + recovery session that recreates the slots if the
second session fails). The radio hides values on read (FF on this fw, 00 on others), so Massi keeps a local key store
`~/.massi/privacy_keys.json` (0600, never in repo) — filled by typed keys on Write and by opening a `.ctb`. Security screen
= editable + "Load saved keys onto radio"; Clone loads saved keys onto each target. ⚠ The earlier "IsVirtual / secure
store / Massi can't" conclusion was WRONG. ⚠ PUBLIC REPO: tests use dummy keys only — never commit real key values.

## ⛔ 2026-12-23: MASSI CPS ONLY — vendor software + Wine REMOVED (owner decision)
All 8 radios are audited 1:1 and HW-proven, so the owner moved to Massi CPS only. REMOVED from the Mac: Wine (wine-stable,
Whisky, winetricks, mingw-w64), every Wine prefix (`~/.wine*` — DM-32, Anytone/GD, HD2 V1, V3, RT97, Motorola CPS, CHIRP),
.NET + the native RetevisCps host (`v3host`, `rt97oracle`), CHIRP (Wine build, source/venv, CHIRP.app), the decompiled vendor
sources (`dec`, `v3cps_*`), the Motorola recovery tools (`fzrecover`, `fzshim`), every vendor installer/firmware package on the
Desktop, and the OEM-driving scripts in `~/massi-config/tools`. Also removed: the Windows 7 UTM VM (`~/Documents/Windows 7.utm`, which had the Motorola CPS installed) and UTM itself. **Every "OEM oracle" / "running OEM" / Wine / CHIRP recipe in this
file and in PARITY_GAPS is now HISTORY — those tools no longer exist; do not try to run them or suggest reinstalling them.**
Verification from here = `npm run verify` anchors + the Massi-only harnesses left in `~/massi-config/tools` (fake radios,
struct harnesses, e2e drivers) + hardware read/write tests with backups (`~/massi-config/cap/` = radio backups, kept).
The XPR Help Pane's Motorola help text: the owner's own copy of the CPS `help_en-us.xml` (1,769 topics, recovered from the Win7 UTM VM disk 2026-12-23) lives at `~/.massi/mototrbo_help_en-us.xml` — first entry of `oemHelpCandidates()`; NEVER commit it (Motorola copyright, public repo). Keys stay in `~/.massi/`.

**Rick packs (NewChirp, `~/Desktop/Rick-radio-packs/` → one `Rick-radio-packs.zip`):** Gmail BLOCKS `.img` attachments even
inside a zip (2026-12-23) — raw reads ship as `.bin` (same bytes); no nested zips, no `__MACOSX`/`.DS_Store`; never put
`.img/.exe/.dll/.iso/.dmg/.msi` in an emailed pack. Docs pinned at 09b16f4 (D878UVII and GD-AT10G have SEPARATE protocol docs since 12-23 — different CPS, key/DMR-ID locations, write flow).

## Discipline (do not skip)
- **⭐ THE MAIN RULE — 1:1 BEFORE "DONE":** Never call a radio/feature "done", "1:1", "complete", or "Ready", and never remove a Beta/status badge, until a full **field-by-field + screen-by-screen coverage audit against that radio's real vendor CPS** passes with zero missing programmable fields. Round-trip and HW read/write verification are necessary but NOT sufficient — they prove bytes move, not that every CPS field has an editing control. Check this rule FIRST, on your own, and do the audit without asking whether to — it's always required. If gaps exist, it is NOT done: keep Beta and list exactly what's missing in `PARITY_GAPS.md`. OEM refs: Anytone `scratchpad/oem878x/app/language/english.ini` + `D878UVII.exe`; DM-32 CPS resource; Retevis RetevisCps decompile.
- **Exhaust the provided OEM CPS before asking him to run it.** When the OEM CPS is on disk, mine EVERY file for the field map first — label resource (english.ini), the `.exe` (ASCII + UTF-16 strings; VB6 holds offsets in compiled code), any `.rdt`/`.dat`/`.mdb`/default-codeplug/template (dump + parse; may be diffable or hold the map), DB-engine DLLs (DAO/Jet → hunt for `.mdb`). Only after that is empty do you ask him to open the Windows CPS / do a capture, and say what you already checked. Asking him to connect/run the OEM CPS before reading the files he handed you is the lazy failure.
- **Every block edit must round-trip byte-identical.** parse → apply(parsed) → assert 0 diff against a real codeplug before shipping. Ground truth: `~/Desktop/untitled folder/HD2_codeplug_2026-11-25*.bin`.
- **Only expose fields the Retevis CPS actually shows.** The HD2 structs have many fields the CPS UI never binds — don't add struct fields speculatively. Verify against the decompiled CPS UI (bound `Model.X` per page), not just the struct. (This burned us repeatedly.)
- **Round-trip ≠ coverage.** A field can round-trip (parse+encode preserve it) yet have no editing UI — that's still a gap. Audit each screen's editable fields against the vendor page's bound fields, not just the byte round-trip.
- Named dropdown values come from the decompiled CPS lists — never guess them. **And when a correct option list is recorded (memory/docs), grep the renderer to confirm it actually shipped** — DTMF signaling had the right values written down but the code still used wrong ones.
- **⭐ EXCEPTION — the 1:1 rule wins for the tree (owner, 2026-12-19): each radio's nav tree must be a 1:1 copy of THAT radio's
  vendor CPS tree.** The XPR 6550 tree is now the Motorola tree (`renderTrboTree`/`trboTreeModel`, built from the loaded codeplug:
  XPR 6550 ▸ … ▸ Signaling Systems{MDC▸Sys…} ▸ Contacts{kind▸each contact} ▸ RX Group Lists ▸ Channels{zones▸channels + Channel
  Pool, ordered by stored ZP_ZI exactly like Motorola's ZP_ZI_Unpaking} ▸ Scan▸lists ▸ Roam▸lists ▸ Capacity Plus{Voice/Data/
  Sites▸lists} — Scan/Roam/Capacity Plus are TOP-LEVEL siblings of Channels (IMG_0417, corrected 2026-12-19). The shared-structure
  note below is SUPERSEDED wherever it conflicts with a radio's own vendor tree.
- **MOTOTRBO behaviour comes from the decompiled Motorola code, not guesses** (scratchpad `moto_decomp2/` — Constraints =
  greying/validation rules, CompileLogic = write normalisation such as SortScanMembers / ZP_ZI sort; OEM metadata FieldAttribute =
  ranges/steps/scales). Pause Duration was wrong (×20 vs real ×500) until checked against FieldAttribute — check scales there.
  The XPR 6550 portable has NO telemetry block (TEL_* only on MATRIXREPEATER / other families). Re-audit status + HW proof:
  `PARITY_GAPS.md` "RE-AUDIT ROUNDS 1–4".
- **All radios share ONE canonical nav structure** (Maximus's hard requirement): order = Radio Information → Basic Settings → Channels → Digital → Analog, same grouping/Tool-menu placement for every radio; each radio just omits items it lacks. Keep this when adding a radio/screen — do NOT reorder one radio to match its vendor tree.
- **renderer.ts init ORDER is load-bearing — the boot call runs LAST.** esbuild lowers top-level `let`→`var`: it hoists the *declaration* but NOT the *initializer*. So any module-level function **call** that (even transitively) reads a `let` state var declared further down the file sees `undefined` at that moment. `applyRadioModel()` renders the selected radio's up-front screens, whose render fns read `v1Dtmf`/`v1Fm`/`v1Freqset`/`v1Enc`/…; calling it before those lines threw a TypeError that aborted the rest of module init, so NO click handlers (radio-select, menus) ever attached → "can't select radio, does nothing" (fixed 2026-12-06 by moving the `applyRadioModel()` + up-front Anytone renders to a `// ---- boot ----` block at EOF). When adding init-time renders or new module state, keep the boot call after every `let` it depends on — don't move it back up. Same trap for `const f = () => …` helpers: a render that runs at init and calls one declared further down throws "f is not a function" (2026-12-19 `isV3`) — use `function` declarations for helpers that render fns call; `npm run verify` now fails on any init-time throw.

## Verified on real hardware (2026-11-25 / 2026-11-28)
- Codeplug **read + write** (no-op settings write round-trips byte-identical on the radio).
- Address Book **read** (his radio = full radioid.net DB, 309,969 contacts) and **write** (3-contact write/read-back matched).
- **Firmware flash: PROVEN** (2026-11-28, DFU/YMODEM both directions — `flash.ts`). Still needs explicit go-ahead + `RECOVERY_stock_original.bin` on hand every time.
- **MassiOS M1.0 = 32 channels/zone: FULLY HARDWARE PROVEN** — boots, displays, selects AND transmits all 22/32 channels per zone on his radio. `src/firmware/patch.ts` `applyZone32()` = (a) grows all SEVEN zone-reader stack frames + stride/length 0x30→0x50 (storage/boot), and (b) **CODE INJECTION** for the on-screen display: an 84-byte CSKY function written into free flash (0xD7B10) that reads the full 80-byte record, with the 3 display callers of FUN_03031e2c redirected to it (byte-patching the display cache was impossible — size-coupled struct buffer). Keeper build = `patchFirmware(stock,{zone32:true,powerOnTone:false,bootImage})`, reproduces the proven image byte-for-byte. Test needs matching 80-byte zone data on the radio FIRST (write block 7 via CPS), else stride mismatch boot-loops. The firmware's own gated debug logger (enable: file 0x31040 `63 e4 01 20`→`63 ec 01 00`) streams over the programming cable @115200 — the master RE tool. On-radio keypad zone-EDIT past 16 still caps (future injection, same technique). See Claude memory `reference_massios_firmware`.
- **MassiOS M1.4 = MULTI-ZONE display fix: HARDWARE PROVEN, shipped in v1.0.2 (2026-11-29).** The M1.0 injection read the zone from `ctx+0x10e` = **per-VFO SLOT 0 (band 0)**, so on any other VFO every zone showed band-0's channels, and >16-ch zones showed channel 0 ("murs1-1") past slot 16. The per-VFO zone table is `ctx + 0x14*band + 0x10e` (driver reads it at VA 0x030685f8; proven by the firmware's own debug logger + instruction-level RE). Fix (all in `applyZone32()`): two 22-byte **trampolines** at 0xD7B70/0xD7B86 — one per redirected knob driver — load the FOCUSED band's zone index (band is live in **r8** at the Setting driver 0x5bc0a / **r4** at the Sw driver 0x5b652) and br into the base injection, whose single zone-read line became `mov r2,r1`. One path, all 32 slots, both VFOs. Verified on HW: FRS/GMRS (22ch) show real names for ch 17-22 on both bands; zero "wrong zone"/ch-0 in the logger capture. Disassembler used: hand-written CSKY-V2 decoder (`scratchpad/ckdis.py`), encodings from LLVM CSKYInstrFormats; radare2/capstone here LACK CSKY. Redirect targets changed (Sw→0xD7B86, Setting→0xD7B70); base-injection idx 28-31 now `87 6c 03 6c`.
- **Distributing MassiOS: ship the PATCHER, never the patched/stock .bin** (Retevis firmware is copyright — .gitignore excludes *.bin). The Massi CPS Firmware screen IS the distribution vehicle: a user loads THEIR OWN stock V3.1.9 dump, ticks zone32/chime/boot-image, and the app patches + flashes it. `firmwareRecognized()` refuses any non-V3.1.9 base (brick safety); users keep their own recovery .bin. `patch.ts` (our offsets + our injected code) and `MASSIOS.md` (base-lock + recovery rules) are publishable; the firmware binary is not.

## Codeplug `.json` is self-contained (2026-11-28)
Save embeds the exact bytes as `_rawBase64` + `_zoneFormat` INSIDE the `.json` (no `.bin` sibling). Open reads them straight from the `.json` — a lone `.json` opens with zero loss (legacy pre-embed `.json` falls back to a `.bin` sibling). `codeplug:open`/`codeplug:save` in `main.ts`. Always "Open the `.json`", never a `.bin`.

## HD2 V1 — Beta again (2026-12-19 re-audit; see PARITY_GAPS.md). History: Ready 2026-12-06 (owner decision)
Card badge Beta→Ready (2026-12-06) → Beta (2026-12-19: audit vs the running OEM found the gaps listed in PARITY_GAPS.md). Codeplug/settings/encryption(5 tabs)/DTMF/FM/FreqSet/Channel-Dis all
byte-validated + HW-verified. **Function ▸ PowerOn Logo — ✅ SOLVED 2026-12-20** (OEM frmLOGO captured): logo = bank 0x31 blocks 0x1DD0–0x1DF7, 160×128
RGB565 LE; `readLogo()`/`writeLogo()` HW-proven (see docs/POWERON_LOGO.md). The text below is HISTORY. Previously: Radio Read/Write was **NOT yet 1:1** — the boot image lives in the
program/boot flash region (full 0x31 dump = all 0xFF; it's not in the codeplug), and the OEM's
command address is runtime-computed in the VB6 CPS (not liftable) + absent from all captures.
Read = non-destructive region scan; Write refuses unless a Read locates a region (it currently
can't) so it can't fire at a guessed address (brick-safe). Finishing 1:1 needs ONE serial-bridge
capture of the OEM frmLOGO. Full writeup: `docs/POWERON_LOGO.md`, memory `reference_hd2_poweron_logo_re`.

## Pending UI: ✅ (1) global read/write BUSY-LOCK — DONE 2026-11-29. (2) HD2 Zone List 32-ch — DONE 2026-12-01: the manual "MassiOS 32-ch zones" toggle is GONE; the zone layout (stock 48-byte/16-ch vs MassiOS 80-byte/32-ch) **auto-detects** from the data on Read/Open via `detectZoneFormat()` in `hd2.ts` (scores both layouts, picks the valid one; `zoneStatus` shows "max N channels per zone · MassiOS 32-ch (auto-detected)"). Writes reuse the detected format so they can't mismatch. `_zoneFormat` tag still written into `.json`; legacy `.json`/raw `.bin` auto-detect too.

## Constraints
- **PUBLIC repo** (`massieffect/ailunce-hd2-cps`) as of 2026-11-29. **v1.0.20 (2026-12-23)** — XPR 6550 Help Pane also reads the user's own Motorola help file from `~/.massi/mototrbo_help_en-us.xml` (Mac) / `C:\Users\<you>\.massi\mototrbo_help_en-us.xml` (Windows), for Massi-only machines with no Motorola CPS installed; no Motorola text ships. Released like v1.0.18/19: the macOS runner stayed queued → local dmg uploaded as `Massi.CPS-1.0.20-arm64.dmg` (checksum-verified), CI run cancelled after Windows/Linux attached; installed to /Applications and help pane verified (1,769 topics). Rick packs unaffected (pinned 207205b; nothing protocol-related changed). Owner copies: `~/Desktop/mototrbo_help_en-us.xml` (iCloud-synced backup of the help file) + `~/Desktop/Massi XPR6550 Help - install instructions.txt` (Mac/Windows install steps for his other machines). **v1.0.19 (2026-12-23)** — RT97S screens 1:1 with the running Retevis CPS (Model Information band select, OEM settings, in-place 16-row Channel List, OEM .json Open/Save; GMRS dropdowns/Tool reset removed) + OEM-style retries and 'E' after write (HW write test PASSED, OEM read clean); BF-F8HP screens 1:1 with CHIRP (Memories grid + edit flow + right-click menu, 6 Settings groups, Info, CHIRP .img Open/Save byte-identical, CHIRP CSV Import/Export) + ident retry (HW write test PASSED, CHIRP read clean). **v1.0.18 (2026-12-23)** — XPR 6550 round-4 OEM write sweep: every settings section, masters and channel fields written by Massi read CLEAN by the Motorola CPS with values equal; OEM greying/NA-hiding, ModelTiering option lists (real model tokens), value setters, compile-derived fields, Remote Monitor Duration fix, Digital Emergency revert validation, .ctb importer +6 channel fields (PARITY_GAPS "Round 4"). **v1.0.17 (2026-12-22)** — Anytone/GD handlers wait out the radio's 35 s restart after END and retry the port lookup (`anytonePortAfterGap`, progress shows the countdown; a Read right after a write used to fail "no serial port found"); write status counts General settings + basic enc. GD end-to-end proven in the v1.0.16 app (OEM read clean, restore byte-identical). **v1.0.16 (2026-12-22)** — all 8 cards Ready (HD2 V1 flipped by owner); GD-AT10G writes enabled (HW tests #6–#8 + GD bitmap repair, GD CPS read clean); D878 AES/GPS companions; RT97 + BF-F8HP oracle-audit fixes. **v1.0.15 (2026-12-19)** — XPR 6550 re-audit rounds 1–4 vs all 60 OEM
  photos, behaviour taken from the decompiled Motorola code: Basic/Expert field sets per OEM, contact form pages, dual-list editors,
  editable grids, ▶ row headers, OEM greying rules (emergency / channel / QCII / One Touch / Priority Alert), Scan/Roam/Cap+ top-level
  tree, Phone Pause Duration ×500 fix, scan members written in OEM freq order, Telemetry (no storage on the portable) greyed.
  OEM-PROOF: Spare-01 23/23 + 12/12 reversible writes, Motorola CPS read ZERO errors after each batch. Details: `PARITY_GAPS.md`.
  **v1.0.14 (2026-12-19)** — XPR 6550 nav TREE = 1:1 Motorola tree
  (per-radio tree rule) + zone/Channel Pool grids EDITABLE in place (OEM columns, N/A per type, drag-to-reorder) + Cap+ Site/
  Voice/Data list refs writable. OEM-PROOF: Spare-01 read clean in the Motorola CPS after the zone-grid E2E writes (Auto Scan
  edit+revert, drag reorder+revert, 10/10) — and after the v1.0.13 writes. **v1.0.13 (2026-12-19)** — FULL 1:1 AUDIT of the XPR 6550
  vs 60 OEM screenshots (498 fields) — ~25 fixes incl. 2 data-safety bugs (Sites ref type stripped; "Selected" refs dropped);
  Basic Privacy Key writable (table in local key file only). Details + HELD items: `PARITY_GAPS.md` 2026-12-19 audit block.
  E2E verified: 35/35 UI, live read, reversible writes + air test on Spare-01. Also: MOTOTRBO Clone/Reports/
  Help Pane/Basic-Expert were UNREACHABLE: they lived only in the hidden `#trboMenubar` (all radios use `#sharedMenubar`
  since 2026-12-17), so the XPR Tool menu was EMPTY. Moved into the shared menus with `data-tool-radio="mototrbo"`
  (Tool ▸ Clone, File ▸ Reports, View ▸ Help Pane/Basic/Expert). ⚠ LESSON: verify features by REAL clicks on the
  VISIBLE menus, never by calling the action from code. Real-click verified. **v1.0.12 (2026-12-19)** — removed the stale
  MOTOTRBO Write/structural confirm text claiming the write path was "NOT yet hardware-proven" (it is: field edits,
  add/delete, clone, key load all HW-proven). Confirms + backup/verify stay. **v1.0.11 (2026-12-19)** — MOTOTRBO: **Massi loads
  Enhanced Privacy keys** (0x0FAB delete→create; air-tested Spare-02/03/04 vs Massimo — see the Enhanced Privacy section
  above), **real Device ▸ Clone** (own name + BCD ID per target, loads saved keys), **Radio ID = BCD** fix, `.ctb` zone
  ListID fix. Owner is now fully off the Motorola CPS for his XPR 6550s. **v1.0.10 (2026-12-19)** — MOTOTRBO
  **`.ctb` import dropped Radio Name + Radio ID from the General Settings screen.** `GENSET_FIELDS` keys
  these two by their CPLayout offset names (`RC_RADIONAME` @0x82 / `RC_RADIOID` @0xa2), but the `.ctb` XML
  tags them **`RC_RADIOALIAS` / `RC_SUBSCRIBERID`** — so the name-based XML lookup in `ctb.ts`
  `settingsFromXmlIn` found nothing and omitted both (they showed only on the read-only Radio Information
  screen, not on General Settings where the OEM has them). Fix: `XML_TAG_ALIAS` maps RC_RADIONAME→RC_RADIOALIAS,
  RC_RADIOID→RC_SUBSCRIBERID. Verified vs his `MASSIMO.CTB`: General Settings now shows Radio Name=MASSIMO,
  Radio ID=3221581. (The LIVE-radio read already populated both — `settingsFromItems` reads by OFFSET, not
  name.) ⚠ CORRECTED 2026-12-19: `RC_RADIOID` IS packed BCD (4 bytes) like the contact Call ID — the earlier "binary 24-bit" note was WRONG. His radio stores 3221581 as `03 22 15 81`; the binary read showed 52565377 (and spares showed 258/260 for 102/104). Live-read proven: Spare-04 now reads ID 104. Fixed in `genReadRaw`/`genWriteRaw` (`BCD_GEN_FIELDS`) + `radioConfigFromItems`.
  **v1.0.9 (2026-12-18)** — MOTOTRBO
  **digital contact DMR Call ID = packed BCD** fix (was binary → OEM **Error 1073 / HEXOUTOFRANGE**).
  The 0x0FBE digital-contact let's Call ID (byte +12, 4 bytes) is **packed BCD** (8 decimal digits, MS
  nibble first), NOT a binary u32. Ground truth: his "Massimo" contact = DMR ID 3221581 stored as bytes
  `03 22 15 81` (binary would be `00 31 29 0d`). `contactsFromItems`/`encodeContactLet` read+wrote it as
  binary, so a contact created from a real talkgroup (TG 31325 → `00 00 7a 5d`) put **illegal BCD nibbles**
  (`a`,`d`) on the radio and the OEM CPS rejected the whole codeplug with Error 1073. No-op round-trips
  masked it (binary-decode→binary-encode of valid BCD bytes reproduces them) — textbook round-trip≠coverage;
  the bug only bites when CREATING a contact from a decimal TG/ID. Fix: `bcdToNum`/`numToBcd` in
  `mototrbo.ts`, **digital contacts only** (Cap+ 3-byte CALLLSTID left binary — 6 BCD digits can't hold a
  7-digit DMR ID, no ground truth). Bonus: Massimo now reads 3221581 (was mis-shown 52565377). **✅
  OEM-CONFIRMED (first real OEM .ctb of his radio):** he fixed the contacts in the OEM CPS and saved
  `MASSIMO.CTB` — the OEM itself wrote TG 31325 as `00 03 13 25`, byte-identical to `numToBcd`, and **all
  116 channels parse 1:1 with zero field mismatches vs MASSIMO.CTB** (matched by itemId; cross-validated
  both the ISH read and the `.ctb` parser). Note learned: **403.025 MHz is the OEM's DEFAULT freq for a
  freshly-added channel** (not a bug). Also wrote 3 real AZ repeater freqs to his radio via the proven
  **freq-only field edit** (`writeItems`, byte-diff = only 0x24-0x2b change): South Mt KD4IML 442.350/447.350,
  Flagstaff KF7LRD 445.7375/440.7375, Show Low NX7R 449.625/444.625 (CC1 TS2, RepeaterBook-sourced) —
  owner confirmed working on-air. `verify.ts` `digLet` fixture corrected to BCD + new anchor "contact DMR id
  = legal BCD (no HEXOUTOFRANGE/1073)". ⚠ Still open: a Massi STRUCTURAL-write → OEM-read-0-errors has NOT
  been run (he reprogrammed contacts via OEM himself; only a freq FIELD-edit was HW-written by Massi this
  round) — don't re-claim the structural add-channel path "OEM-proven" until that specific test passes.
  Also: his radio's Channel Pool header head = None/empty, so Massi's channel-list ORDER (zone-walk) differs
  from the OEM's for the last ~9 channels — owner decided LEAVE IT (data + zones all correct). **v1.0.8 (2026-12-18)** — MOTOTRBO
  **RX-group member-let LENGTH fix**: HW-observed on the XPR 6550, RX-group member lets (0x0FB4) are
  **12 bytes** (6 prefix + LEDSZ 6), NOT the RE-guessed 10 — Massi was writing wrong-length RX-group
  records (same offset hazard class as the 128-vs-132 reserved-channel bug). Fix: `rebuildListMembers`
  now clones the radio's OWN let length from an existing let (falls back to the constant, corrected
  10→12 for RX). Found while wiring real AZ-TRBO local talkgroups onto the owner's XPR 6550 live over
  the native link: added a digital contact **Local = TG 2 (Group)** + RX group **AZ Local** and wired the
  4 AZ DMR Repeater channels (Globe Pinal Peak CC15, Mt Lemmon/Mesa Usery/Mesa Usery 2 CC1) to TX=Local /
  RX=AZ Local / **Time Slot 2** (AZ-TRBO "local use" = TS2, verified vs RepeaterBook N7CI/N7HND/KE7JFH/
  N7TWW), and corrected Mt Lemmon's RX freq 440.8625→445.8750. The write was simulated offline against a
  full backup first (every changed byte accounted for: slot/groupListRef/contactRef/freq only, 0 deletes),
  then written + commit + **verified by a fresh radio read**. Note: UCL header "count" @[12] in his codeplug
  was stale (digital said 1 for 2 contacts; analog said 1 for a 5-long chain) — rebuildContactList
  recomputes it to the true chain length (corrective; the OEM tolerates the mismatch). ⚠️ Another
  round-trip-vs-coverage miss: RX-group no-op round-trips passed because they reused existing let ids, but
  the let LENGTH was never checked against real HW. **v1.0.7 (2026-12-18)** — MOTOTRBO
  **Time Slot read+write bug fix**: `CP_SLTASSGMNT` (byte 0x08 bits1-2) is a 2-bit ONE-HOT enum on the radio
  (raw 1 = Slot 1, raw 2 = Slot 2, per `mototrbo_tables.ts` SLTASSGMNT), but the live-ISH codec passed the raw
  1/2 straight to the renderer, which uses the internal 0=Slot1/1=Slot2 convention (same as `ctb.ts` SLOT_MAP).
  Result: every digital channel displayed ONE SLOT TOO HIGH (a raw-2 Slot-2 channel showed the bogus "TS3"),
  AND the write side wrote the internal 0/1 as the raw value — so editing a slot in Massi + writing would have
  put the channel on the WRONG slot (Slot 1 → raw 0 = invalid; Slot 2 → raw 1 = Slot 1). Fix in `mototrbo.ts`:
  parse normalizes raw{1,2}→internal{0,1}; encode maps back {0→1,1→2} and ONLY for digital channels
  (`channelType !== 0`) so analog records' byte-0x08 slot bits stay byte-identical. 6 `verify.ts` regression
  anchors (raw1↔Slot1, raw2↔Slot2, analog untouched). ⚠️ This is a textbook "round-trip ≠ coverage" miss — the
  no-op round-trip passed (raw→raw) and masked the semantic bug; MOTOTRBO was NOT truly 1:1 at the v1.0.6
  "Ready" flip. **v1.0.6 (2026-12-17)** — ALL 8 radio
  cards flipped to **Ready** (DM-32UV + BF-F8HP owner-confirmed HW-tested; **MOTOTRBO/XPR 6550** after the full
  60-screenshot/27-Expert-view audit closed every screen gap — Security ▸ Restricted Access to System + Device
  Information ▸ Language Pack Memory Usage were the last two, now built; only limitation = a POPULATED Cap+ write
  isn't HW-exercisable on his conventional radio). Released via tag push (all 3 platform binaries attached after a
  macOS-runner retry). **v1.0.18 (2026-12-23): the GitHub macOS runner never started (queued → cancelled, twice)** — the Mac `.dmg` was
  built locally from the tag (`CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac dmg`, afterSign verified), uploaded with
  `gh release upload v1.0.18 Massi.CPS-<ver>-arm64.dmg` (CI asset name), checksum-verified by re-download, and the stuck CI run was
  cancelled first so it can't upload a clashing copy. Use the same path if the macOS runner stalls again. **v1.0.19 (2026-12-23): same again** — macOS runner stayed queued; local dmg built from the tag, uploaded as `Massi.CPS-1.0.19-arm64.dmg`, checksum-verified by re-download, CI run cancelled after the Windows/Linux assets were attached; installed to /Applications (1.0.18 replaced, codesign --strict OK, launch-checked). Testing a radio write right after a Read: both the RT97 and the BF-F8HP ignore the handshake for a few seconds after a session — their sessions now retry (RT97 OEM-style 15 × 600 ms, BF ident cycled up to 20 s). ⚠️ **BUILD HYGIENE (bit us 2026-12-17):** the gitignored `release/` folder holds **stale**
  packaged builds from prior `npm run dist` runs — the owner double-clicked a stale `release/mac-arm64/Massi
  CPS.app` (v1.0.4, no MOTOTRBO card, "update available" nag) thinking it was the new release. The real build is
  the GitHub-release `.dmg`; install it to **/Applications** (not run from `release/`), and `xattr -dr
  com.apple.quarantine` so it opens without the Gatekeeper "damaged/unidentified" prompt. After cutting a release,
  delete stale `release/` builds so an old app can't be launched by mistake. **Do it as the LAST step of every local Mac build** (`rm -rf release` after the dmg is uploaded/installed) — the build's `release/mac-arm64/Massi CPS.app` shows up in Launchpad/Spotlight as a second "Massi CPS" (owner saw two copies 2026-12-23). The in-app update checker compares the
  running version to the latest GitHub release. **v1.0.5 (2026-12-10)** added OEM `.rdt`
  codeplug file import for the Anytone D878 / GD-AT10G (open+edit on macOS where the Windows CPS can't run; see
  `src/codeplug/rdt.ts` + `PARITY_GAPS.md` — write-from-file stays gated off pending HW validation). **shipped v1.0.3 (2026-12-01)** — HD2 V3 claimed fully 1:1 with the Retevis CPS (⚠️ FALSE — the 2026-12-19 audit against the real RetevisCps 1.4.7 UI found the One Touch screen deleted since v1.0.6, wrong Band Width/Power/TOT/VOX/Talkaround/Admit/Time-Format labels and ~400 layout gaps; V3 card = Beta, see PARITY_GAPS.md), and the release advertises all **8 supported radios** (HD2 V3, HD2 V1, DM-32UV, D878UVII+, GD-AT10G, BF-F8HP, RT97S, Motorola XPR 6550 / MOTOTRBO); v1.0.2 was the multi-zone display fix + in-app update checker + `.json` 32-ch auto-detect — cross-platform via GitHub Actions (`.github/workflows/build.yml` — mac `.dmg`/Windows `.exe`/Linux `AppImage` on `vX.Y.Z` tag push, attaches MASSIOS.md + MassiOS-instructions.txt). It's public now, so keep source secret-free: No secrets/crypto keys; `src/firmware/patch.ts` is pure byte-patching + the derived 32-ch injection (no AES, no Retevis binary). `*.bin`/`*.data` stay gitignored (the bundled default codeplugs carry the owner's DMR ID — history was purged of `dm32-default.data`).
- `.gitignore` excludes real radio data + vendor binaries: `*.bin`, `*.data` (bundled default codeplugs `hd2-default.bin`/`dm32-default.data` carry the owner's DMR ID — local only), `*.exe`, `tools/capture.log*`, `release/`, `node_modules/`. Never commit decompiled vendor source (lives in the session scratchpad only).
- NEVER commit decompiled vendor (Retevis) source, CPS binaries, or firmware `.bin` (see `.gitignore`). Decompile lives only in the session scratchpad.

## Reference
- Persistent project notes (offsets, field maps, protocol details, audit results): Claude memory `project_ailunce_hd2_cps.md` and the other `*ailunce_hd2*` memories.
