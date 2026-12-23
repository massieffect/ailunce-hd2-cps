# 1:1 Parity Gaps — audited field-by-field against the real vendor CPS

> ⛔ **2026-12-23 — MASSI CPS ONLY.** Every radio below is audited 1:1 and HW-proven, so the vendor CPSes, CHIRP, Wine, the
> RetevisCps host and all OEM-oracle tools were **deleted** from the Mac (owner decision). The "running OEM" / Wine / CHIRP /
> oracle steps recorded in this file are the **history** of how each radio was proven — those tools no longer exist. Verify
> future changes with `npm run verify`, the Massi-only harnesses and backed-up hardware tests (see CLAUDE.md).

**THE MAIN RULE:** a radio is "done"/"Ready" ONLY when every screen + field + option the real
vendor CPS exposes has an editing control here. Round-trip / HW read-write is NOT 1:1. See
`CLAUDE.md` Discipline and memory `feedback_1to1_before_done`.

**Per-radio status (2026-11-30, full coverage audits vs the OEM CPS references):**

| Radio | Status | Reference audited against |
|---|---|---|
| RT97S | ✅ **1:1** | decompiled Retevis RetevisCps (3 pages) |
| Anytone D878 / GD-AT10G | ✅ **Ready (1:1 for everything programmable)** | OEM D878UVII V4.00 `english.ini`+`.rdt`+exe + qdmr/dmrconfig + capture-diff on his real D878UV2 |
| DM-32UV | ✅ **Ready** (owner decision 2026-12-17) — HW-verified R/W + every major screen 1:1 vs CPS v1.60 (048 fw); remaining items are capture-blocked edge cases (Digital APRS screen; Digital-Emergency record offset conflict) documented below, accepted as non-blocking | OEM Baofeng DM-32 CPS v1.60 label resource (`extracted/10`) |
| HD2 V3 | ⚠️ **Beta** (2026-12-19 audit vs the REAL RetevisCps 1.4.7 UI found the old "every screen 1:1" claim false — One Touch screen had been deleted, several value labels were wrong; fixed items + remaining gaps in the HD2 V3 section) | **real** Ailunce HD2 V3 CPS, fw V3.1.9 (27 screenshots, full Basic-Settings scroll + Channel Edit) |
| HD2 V1 | ⚠️ **Beta** (2026-12-19 re-audit against the RUNNING OEM V1.10 CPS — most screens now 1:1, remaining gaps listed in the HD2 V1 section; was "Ready" 2026-12-06, which the audit showed was premature) | HD2 V1 CPS screen list |
| BF-F8HP | ✅ **Ready** (owner decision 2026-12-17) — HW-tested on his radio (owner-confirmed); built 1:1 from CHIRP `uv5r.py` (the de-facto reference — no Baofeng vendor CPS exists); one known read gap: Power-On Message text in the UV-5R aux block @0x1828 (see below) | CHIRP `uv5r.py` (no Baofeng vendor CPS on disk) |

**All 8 radios Ready (2026-12-17): HD2 V3, HD2 V1, DM-32UV, D878/GD-AT10G, BF-F8HP, RT97S, Motorola XPR 6550.**
MOTOTRBO was flipped Beta→Ready (owner decision 2026-12-17) after the full 60-screenshot/27-Expert-view audit
closed every screen-level gap: the byte path (read/field-edit/add/delete) is 1:1 and HW-proven (the real OEM CPS
read Massi's structural write with zero errors), the Security → Restricted Access to System section and the
Device Information → Language Pack Memory Usage section were the last two visible gaps and are now built.
**One documented limitation (out of the owner's control):** a *populated* Capacity Plus write has never been
exercised on real hardware because his radio is conventional and no populated Cap+ codeplug exists — the Cap+
encoders are byte-proven offline + against the OEM DMR sample (same safety bar as the shipped scan editor).
Language Pack Memory Usage renders real per-language data when a source provides it and otherwise shows an honest
note (the TTS language-pack partition is not part of the codeplug read and is absent from `.ctb` files — verified:
the sample XPR6550 `.ctb` has zero `CS_LANGPACK_*` nodes), so no numbers are ever invented.

### Closed this session (each round-trip-verified, typecheck/verify/build clean, pushed)
- DM-32 channel: **Scramble + Compander** added, **VOX** fixed (was wired to encryption). Scan: **Priority CH 1/2 Type**. Optional>Digital: **SMS Format, Name Data Format, Send TX Name, Name Display Priority** (0x066/0x067).
- HD2 V3 channel: **0.5W Power, Scan List, Scan Add** (codec decoded them; no UI before).
- Anytone: the whole **Scan Information screen** (priorities were silently dropped on save) — codec extended with priSelect/lookBackA/B/dropout/dwell/revert (offsets verified vs qdmr + dmrconfig).
- BF-F8HP: **own channel editor** (power/bandwidth labels were wrong), + per-channel **PTT-ID/S-CODE/BCL**, + settings **RESET Menu / All Menus / MR A-B Channel** (CHIRP offsets).
- **HD2 V3 Basic Settings REBUILT 1:1 vs the real V3 CPS** (removed 9 struct-only controls, relabeled/regrouped to the OEM's 5 sections + 50 fields). Only `Private/Group Call Hangup Time` remains (capture-blocked). See HD2 V3 section.
- **Zone format now AUTO-DETECTS** (stock 48-byte vs MassiOS 80-byte) on Read/Open — removed the manual "MassiOS 32-ch zones" toggle; `detectZoneFormat()` in `hd2.ts` scores both layouts and picks the valid one (verified on his stock codeplug + synthetic MassiOS).

### Genuinely blocked (need a HW capture of HIS radio, or OEM-CPS RE — NOT guessable)
- **Anytone optional-settings** (Screen Direction, Auto Power On, RX Way Select, Speaker Switch, Hand-Mic Key Brightness, Save Channel Parameter, TRF Enable, Scan Recovery Time): **confirmed ABSENT from qdmr** — need OEM-CPS RE or a radio capture.
- **DM-32 Digital Emergency record:** our codec offsets CONFLICT with the confirmed spec (our HOT MIC @0x10 vs spec @0x0F; RX Dur / Auto-Emergency-Timer shifted). Needs HIS DM-32 connected to resolve before adding Revert Channel / Polite Retries / Auto Emergency Call.
- **DM-32 Alert Tones / Analog Emergency / BDC1200 / Man Down / Bluetooth:** offsets DERIVED/"probably wrong"/unknown in the spec — need a fresh capture of his radio.
- ~~**BF-F8HP Power-On Message** not read~~ — RESOLVED: the read includes the aux block (image 0x1948 bytes); CHIRP-oracle 2026-12-21 shows Power-On Message 1/2, firmware/6+ messages, TX limits and service squelch all equal to CHIRP's decode.

---

## RT97S — ✅ 1:1 COMPLETE
OEM RetevisCps has 3 RT97 pages (Info/Setting/Channel) + File Open/Save, all covered 1:1 as of 2026-12-23 (see the running-OEM UI
audit below; the older GMRS-dropdown / Tool-reset design is gone). Codec `src/codeplug/rt97.ts` verified byte-identical on his radio.
**2026-12-21 OEM-ORACLE AUDIT** (the OEM's own `CpsHelper.Spec.RT97Cps` run headless: `~/massi-config/v3host/rt97oracle`,
`decode <img> <json>` / `encode <json> <img>`; the RT97_setup210126 Setup Factory installer crashes in Wine, so RetevisCps = the oracle):
decode of a 12-channel/all-tone-kinds/settings image = **0 mismatches**. Fixed: (1) Massi read AND wrote 0x340–0x3BF (CHIRP range,
incl. calibration) — the OEM reads/writes only **0x000–0x33F** (52 × 16 B), now Massi too; (2) the OEM recomputes the channel
**presence bitmaps 0x320/0x322** on every write, Massi never did (a Reset-to-Factory/added channel could be ignored) — now recomputed;
(3) a deleted channel was never cleared on the radio — now the OEM empty record `FF×12 00 00 10 00` + bit cleared (byte-identical to
the OEM's encode of "clear Rx Freq"); (4) Embedded Text is zero-padded (old comment said 0xFF); (5) Band Width / Power labels = OEM
(`12.5KHz`,`25KHz` / `Low`,`High`; "Rx Freq[MHz]"). Protocol vs the OEM code (fake RT97 pty): read = PROGRAM,02,06,07,R×52,E;
write = PROGRAM,02,06,07,W×52 (⚠ the 12-21 "no E after a write" was WRONG — corrected 12-23, see below). By design: bytes with no field are
preserved (the OEM zeroes them), never-used empty slots are left as read. Owner decisions kept: GMRS-only Rx/Tx dropdowns, Info
"Fre" band → Tool ▸ Reset to Factory GMRS Channels (the OEM's Info page is a band selector 450–520/350–390/136–174/400–520 stored in
header byte 5 bits 4–6 that clears all 16 channels). Also: Add/Delete were disabled after an RT97 read (the OEM fills an empty row / clears Rx Freq) —
enabled; a new channel takes the first free slot with the OEM SetModel defaults (tones off, High, 12.5KHz) — real-app E2E on a fake
RT97 pty (MASSI_TEST_PORT): read 12, delete, add, write → OEM write sequence, only the new slot's bytes + nothing ≥0x340. Not HW-tested
since these fixes (radio not connected).
**2026-12-23 RUNNING-OEM UI AUDIT** (owner: "check it is 1:1"; the RT97 installer still crashes in Wine, also under GPTK, so the
OEM = native RetevisCps via `~/massi-config/v3host`, which READ his radio): data was 1:1 (16/16 channels, 7/7 settings) but the UI
was not. Rebuilt to the OEM pages — this SUPERSEDES the 12-21 "owner decisions kept" (GMRS dropdowns + Tool reset), per the
per-radio 1:1 rule:
- **Tree** = OEM flat `Model Information / Basic Settings / Channel List` (was Radio Information / Basic ▸ General / Channels ▸ List).
- **Model Information** = OEM Info: Radio Type (read-only `RT97`) + **Frequency** select (OEM FreqList order 450M-520M=4,
  350M-390M=5, 136M-174M=3, 400M-520M=1; default 4; his radio = 1). Changing it = OEM FreqOnSelect: sets FreqType and EMPTIES all 16
  channels (Massi asks first — the OEM doesn't). Encoded like the OEM pack: header b5 = `3 | FreqType<<4`. Renders up front.
- **Basic Settings** = OEM labels/order: Relay Tail Delay | Transit Function, Squelch Level | Key Lock, Tail Tone Eliminate (no group
  title), then "Embedded Message" with two unlabeled inputs.
- **Channel List** = OEM grid: 16 fixed rows, columns No. | Rx Freq[MHz] | Tx Freq[MHz] | RX CTCSS/DCS | TX CTCSS/DCS | Band Width |
  TX Power, edited IN PLACE (click a row). OEM rules from Pages.RT97/Channel.cs: RX free text clamped to the band; empty RX empties the
  channel; new channel = tones OFF, 12.5KHz, High, TX = RX; TX disabled without RX; invalid TX → RX; tone list starts with "OFF".
  No toolbar (Add/Dup/Move/CSV) — the OEM has none. GMRS-only dropdown modal removed.
- **Tool ▸ Reset to Factory GMRS Channels removed** (not in the OEM; the band selector is its real function).
- **File ▸ Open / Save / Save as = the OEM `.json` codeplug** (`src/codeplug/rt97_file.ts`, ports of RT97Cps HandleReciverEvent/Save
  and ReadJsonFile_Cps/GetAllInfo). Oracle-proven with `rt97oracle save|encode` on 4 images (his radio, empties, DCS N/I, integral
  freqs, every band): every JSON section TEXT-identical to the OEM's (top-level key order is Hashtable order, which varies between OEM
  runs), file→832 bytes identical to the OEM encode both from the OEM's file and Massi's. Real-app E2E: Open of an OEM-saved file shows
  every channel/setting/band, Save As = OEM content. Write after Open reads its own baseline first (separate session) when there was no
  Read — the OEM reads on Connect.
- **HW WRITE TEST 2026-12-23 (owner OK): PASSED.** Backup read → real-app Read + edit ch16 (TX tone 167.9→100.0, High→Low) → Write →
  Massi read-back = exactly 3 bytes changed (0x10A/0x10B tone, 0x10E power bit) → the **OEM RetevisCps read it clean** with exactly
  that edit, every other channel/setting unchanged → restored via Massi → read-back **byte-identical** to the backup. The FIRST
  attempt failed safely ("serial timeout", radio untouched): Massi sent each handshake/block once, but the repeater ignores commands
  while it is still leaving the previous session (Write right after Read). Fixed to the OEM `SendPageData`: every step resent up to
  15 × 600 ms, 100 ms after port open, and **'E' after a write too** (OEM `Write` → `SendFailStr` on success; the 12-21 "no E" note
  was wrong). Band change + file write still not HW-run (they replace all channels).

## BF-F8HP — CHIRP UI AUDIT (2026-12-23) — screens = CHIRP's
Owner: "lets do the bf-f8HP first. install chirp in wine". CHIRP-next built from source runs in Wine (`~/.wine-chirp`, launcher
`~/massi-config/chirpwine/run_chirp.sh`; the chirpmyradio.com archive is Cloudflare-gated, the Python .exe installer hangs in Wine →
embeddable Python 3.10.11 + wxPython 4.2.0). Read-only reads by CHIRP (`chirp/tools/uv5r_download.py`, CHIRP's own sync_in) and by
Massi of his radio: **6472/6472 bytes identical**. Decode: all 128 memories = CHIRP get_memory; every setting value = CHIRP's.
The SCREENS were Massi's generic DMR-style grid → rebuilt to CHIRP:
- **Tree** = CHIRP tabs: Memories | Settings ▸ Basic / Advanced / Other / Work Mode / DTMF / Service Settings | Info.
- **Memories** = CHIRP's grid (`renderBFGrid`, `src/codeplug/bff8hp_chirp.ts`): rows 0–127; columns Frequency, Name, Tone Mode, Tone,
  Tone Squelch, DTCS, RX DTCS, DTCS Polarity, Duplex, Offset/TX Freq, Cross Mode, Mode, Skip, Power (High/Med/Low), BCL, PTT ID, PTT ID
  Code; CHIRP's hidden-cell rules; Filter box; in-place cell editing with CHIRP's edit flow (_memory_edited: tone edits set the tone
  mode, Duplex → "Enter Offset/TX Frequency (MHz)" prompt, Cross → "Choose Cross Mode" + TX/RX tone prompts + the TSQL/DTCS info
  note, Offset with no duplex → "Choose duplex", split stays split (_wants_split), validate_memory band messages); right-click menu =
  CHIRP's (Properties, Insert Row Above, Cut, Copy, Copy portable, Paste, Delete ▸ This Memory / …shift block up / …shift all up,
  Sort ▸ ascending/descending by column, Cluster); row-header click/shift/cmd selection.
- **Settings** = CHIRP get_settings order/labels per group, incl. VFO A/B rows (Work Mode) and PTT ID Code 1–15 / ANI / Alarm (DTMF);
  added 6+Power-On Message 2 (0x181F, read-only); TOT "Off (if supported by radio)"; limits 1–1000; VFO tones removed (CHIRP has none).
- **Info** = CHIRP Info tab Features (get_features) + Driver.
- **Codec**: an edited/added memory is now rebuilt from zero exactly like CHIRP set_memory ("off" tone = 0x0000; unchanged memories
  untouched). Oracle `chirp/tools/uv5r_ops.py`: CHIRP-model conversions + encoder = CHIRP bytes (0 diffs); a real-app UI session
  (rename, duplex+offset prompt, tone mode, Cross prompts, delete, insert row, new memory, Properties) with the write stubbed = CHIRP
  doing the same edits, **0 differing bytes**.
- **File ▸ Open / Save / Save As = CHIRP `.img`** (raw image + MAGIC + base64 JSON metadata, Python json spacing): a Massi Save of his
  radio is **byte-identical** to the `.img` CHIRP saved from the same radio; Open accepts CHIRP images (rclass must be the BF-F8HP);
  Write after Open reads the radio's own baseline first (separate session).
- **File ▸ Export… / Import… = CHIRP CSV** (generic_csv + import_logic.import_mem + validate_memory, `bfCsvExport`/`bfCsvImport`):
  export text-identical to CHIRP's export of his radio (oracle `chirp/tools/uv5r_export_csv.py`); import of a CSV with edits, a gap,
  out-of-band / AM / bad-step rows = CHIRP's import image (0 diffs), same rows rejected; CHIRP's dialogs ("Import not recommended",
  "Overwrite memories?", "Some memories are incompatible with this radio"). The CHIRP "Open" choice of the import dialog (open the
  CSV as its own tab) is not offered — Massi has one document per radio.
- **HW WRITE TEST 2026-12-23 (owner OK): PASSED.** Backup read → real-app Read + edit memory 40 (name 16-1→MASSI, power High→Low)
  → Write → Massi read-back = exactly 6 bytes changed (power byte 0x296 + name 0x1288–0x128C) → **CHIRP read the radio clean** with
  only memory 40 changed and every setting equal → restored through Massi's editor → read-back **byte-identical** to the backup.
  The first attempt failed safely (radio untouched): right after a clone session the radio ignores the ident handshake for a few
  seconds and Massi (like CHIRP) tried each magic once → `UV5RSession.ident()` now cycles the magics for up to 20 s.
- Not ported (documented): **Range Override Parameter** (a CHIRP upload switch that sends ALL ranges incl. calibration areas — not
  radio data; Massi always writes CHIRP's safe default ranges); CHIRP's **band-plan auto-defaults** (CHIRP fills duplex/offset from its
  band plan when you type a frequency — Massi prompts instead); Info ▸ Memory Hashes (CHIRP internal).

## BF-F8HP — CHIRP-ORACLE AUDIT (2026-12-21)
CHIRP `uv5r.py` (the reference — no Baofeng vendor CPS on disk) run headless on his radio's image (`~/massi-config/chirp/src` = kk7ds/chirp
shallow clone, `tools/uv5r_dump.py` / `uv5r_edit.py`, python3.14): **128/128 channels identical** (name, freqs/split, CTCSS/DCS N/I/cross,
power, mode, skip, S-CODE, PTT-ID, BCL); all 100 CHIRP settings map to Massi fields with equal values (allrange = CHIRP-only upload
override, not radio data). Encoder: CHIRP set_memory/erase_memory vs Massi on the same edits = **byte-identical** after fixes. Fixed:
(1) **VFO Step list** was the 6-entry STEP_LIST — this firmware uses STEP291_LIST (2.5…12.5, **20.0**, 25.0, 50.0): his VFO A showed
"25.0" for 20.0 kHz and choosing 25.0 wrote 20.0; (2) **VFO Band Width** reused the channel list (0 = Narrow) — CHIRP vfo.widenarr is
0 = Wide; (3) **DTMF Speed on/off** = CHIRP DTMFSPEED_LIST (50–2000 ms) instead of a raw number; (4) a **deleted channel was never
cleared** (now record + name = FF like erase_memory); (5) **Add/Duplicate gave num 0 / the original's num** — channels are slot-addressed
by num, so an added channel was never written and a copy shared the original's slot; now the first free slot (BF + RT97). Not HW-tested
since (radio not connected). (6) The settings page rendered only after a Read — now at radio-select (standing rule), real-app checked.

---

## ⛔→✅ D878 ERASE-BLOCK INCIDENT (2026-12-21) — fixed + HW-proven on the D878UV2; GD-AT10G writes still DISABLED
Approved HW write test (delete ch3 + contact "Group", add a channel, 5 Optional Setting changes) wrote the right BYTES but the D878UV2
blanked (0xFF) channel bank 0 records+ext, bank 1 ext, general settings + APRS + ext element (0x02500000-0x02501FFF), most contact
records, part of the contact index list / ID map. Cause: the radio erases an ~8 KB flash block when a write RE-ENTERS that block
(settings written first, ext element later in the same block; the new channel's record written after bank 1; `writeBytesAt` reads
before every contact write). The OEM never hits it: it rewrites each region completely as ONE uninterrupted ascending run.
Restored byte-identical (71,876 bytes compared, 0 diffs) by replaying the OEM's captured write order for the damaged regions with the
backup bytes (`~/massi-config/tools/at878_oemreplay_restore.mts`). ⚠ The released v1.0.15 Anytone write path has the same weakness
(e.g. settings then Talk Alias/APRS in one session) — the old "GD-only sector hazard / 878UV2 per-page" note was WRONG. Fix in progress:
upload must copy the OEM region pattern (full baseline read of each region, whole-region ascending rewrite, no reads mid-write).
**Fix implemented (writes still disabled pending HW proof):** `AnytoneSession.upload()` now RECORDS every changed byte, then
`flushBlocks()` reads each touched 8 KB block in full (all reads first), applies the edits, and rewrites each block completely,
ascending, once (`rawWriteBlock`; no reads once writing starts). Harness `at878_struct_harness.mts` now simulates the D878 erase
model (entering/re-entering a block or writing after a read blanks it): the OLD pattern loses 11,556 bytes from channel bank 0 (the
incident's signature); the new pattern loses 0, its structural regions stay byte-identical to the OEM, and a settings + ext + structural
write gives the same final image with the erase model on or off. No-op writes nothing.
**HW test #2 (owner OK, 2026-12-21):** with whole-8 KB rewrites, settings / ext / contacts / index list / ID map / zone lists all wrote
correctly — but channel EXTENSION blocks were blanked: writing bank 1's records (0x840000) blanked 0x842000 (so channel banks erase in
16 KB units), and bank 0's extensions were lost even though they were rewritten right after the records in OEM order — the one
difference from the proven OEM-order restore was READS earlier in the same session. Radio restored byte-identical (71,876 bytes and all
eleven 8 KB blocks compared, 0 diffs). **Change:** erase unit = 16 KB; reads happen in their OWN session, then (after the radio restarts)
a fresh write-only session rewrites each unit completely, ascending, once (`recordEdits` → `readUnits` → `writeUnits`). Harness
(`FLOW=two`, 16 KB erase model): OEM-identical, 0 bytes lost. Writes stay disabled until HW test #3.
**✅ HW test #3 PASSED (owner OK, 2026-12-21):** the same edits (delete ch3 + contact "Group", add "MASSI TEST" 446.000, 5 Optional
Setting changes) through the real Massi UI with the two-session write: re-read = 439 bytes changed, all intended, nothing blanked; the
**OEM CPS read the radio clean** — row 3 = MASSI TEST, channels that used "Group" now show AZ Statewide (OEM rule), contacts compacted
to 13, Brightness 3 / Zone Name Colour A Green / Frequency Step 25K / PF1 Short Monitor / Voice header 6, everything else unchanged.
Restored byte-identical (71,876 bytes + eighteen 8 KB blocks, 0 diffs). **D878UV2 writes re-enabled; GD-AT10G stays disabled** until
the same test passes on a GD.
**⛔→✅ AES KEYS + GPS ROAMING LOST, then RESTORED and FIXED (2026-12-21):** an approved real-radio read after HW test #4 showed the
AES bank empty (0 keys, was 255) and GPS Roaming blank. Damage inventory vs the 04:49 full backup over every touched 64 KB block:
ONLY the AES bank 0x024C4000–7FFF, its bitmap 0x024C8000–801F and 0x02504000–043FF differed (6500 other blocks identical). Cause: the
radio **clears the AES bank + bitmap when unit 0x024C0000 is written, and GPS Roaming when unit 0x02500000 is written**. The OEM
never loses them because every OEM write puts them back right after those units (captured order: unit 0x024C0000 → AES bank 1024
blocks → bitmap 2 blocks `ff…ff`/`ff…7f` → unit 0x02500000 → GPS 0x02504000–043FF 64 blocks → 0x025C0000). Massi's unit write didn't.
Restored with owner OK (read session, then one write-only session of 3141 blocks: both units as read now + AES/bitmap/GPS from the
backup); a verify session read all 3141 blocks back identical and the full inventory showed no differences; the OEM read the radio
clean and lists the AES keys. **Fix:** `AnytoneSession.companions()` — when the write touches unit 0x024C0000 (or an AES unit) the
AES bank unit is read in session 1 and rewritten, plus the bitmap (bit set = key present, bit 255 clear); when it touches 0x02500000
the 64 GPS Roaming blocks are rewritten from the read; all merged into the same ascending write-only run. A write that touches
0x02500000 without GPS Roaming read is refused. Proven on the fake radio: 3138 blocks in exactly the OEM order, only the edited bytes
differ from the image; struct harness OEM-identical, 0 lost; no-op = 0 bytes; 2 verify anchors. **✅ HW test #5 PASSED (owner OK,
2026-12-21, `~/massi-config/tools/at878_hwtest5.mts`):** on the real D878UV2, a DTMF Setting edit (Sidetone, unit 0x024C0000) + a General edit
(Brightness, unit 0x02500000) through the main.ts flow wrote 3 units + 66 companion blocks; a verify session read the units = the written
image and the AES bank (all keys), bitmap and GPS Roaming = the pre-test bytes; the OEM read the radio clean (`at878_oemread_real.sh`);
the restore (same flow) left every touched unit byte-identical to before the test, AES/bitmap/GPS unchanged again. Note: the OEM
never exports AES keys (AESEncryptionCode.CSV is header-only for every image) — check keys by bytes or the AES page, not the CSV.
APRS Information Manager (captured on the real radio, read-only): CPS `kaprs` → radio `51 58 06`; CPS `58 00 00 00 00 06` and
`58 80 00 00 00 06` are echoed back when no packets are stored; then END. Decoding packet records needs a radio with stored APRS data.

## Anytone D878UV2 — RUNNING-OEM AUDIT (2026-12-21, IN PROGRESS) — ⚠️ NOT 1:1
Method: OEM CPS **3.06** runs in Wine (`~/.wine-anytone`, launch `C:\CPS\run.bat` — it recreates the volatile
`SERIALCOMM\\Device\USBSER000` + a fake `Enum\USB\VID_28E9` Ports device so Set COM lists COM1; local test copy
`D878UVII_wine.exe` pushes 115200 instead of 921600 at the two serial-open sites — Wine-mac rejects 921600; original exe
untouched). Read the real radio OK (fw ident `D878UV2 V101`). **Fake radio** `~/massi-config/tools/at878_fakeradio.py`
(pty on COM1, serves `cap/at878_backup_full_20261221.json`, captures every OEM write) → OEM read 4531 blocks clean and wrote
6924×16 B. OEM's own read→write is NOT identity: AES keys (0x024C4000-7FFF) get re-shifted by a nibble (the OEM's lossy key
parser) and unused 0x02501100+ is zero-filled — Massi preserving radio bytes is correct there. General +0x4E: radio 1, OEM
writes 0 (field unmapped in Massi).
**OEM Optional Setting (17 tabs) vs Massi — fields MISSING in Massi:** STE ▸ Ste Time; Power Save ▸ Auto Shutdown Type;
Other ▸ Encryption Type, TOT Predict, TxPow Agc; Digital Func ▸ Manual Dial Group/Private TG Hold Time, Voice header
repetitions; Alert Tone ▸ Ana Idle Channel Tone; Alert Tone1 ▸ Call End Tone + Call All Tone (5-tone melodies); Display ▸ B
Channel Name Color, Zone Name Colour A/B, Display Channel Type, Display Time Slot, Display Color Code, Date Display Format,
Volume Bar; GPS/Ranging ▸ Gps Mode, Satellite Location, Sate TX Power, Sate ANA Sql, Sate Aos Limit (+ GPS Roaming);
Auto repeater ▸ Auto Repeater2 (UHF/VHF) + its 4 frequency limits; Volume/Audio ▸ Ana Mic Gain.
**Display/value mismatches to verify in the Massi UI:** Power Save (1:1), VOX Delay (s), Digi Mic Gain (+1), Brightness (+1),
Talk Permit (label), Menu Exit Time (s), Tone/Key Sound (label), Priority Zone A/B (raw 0 shows "MURS Digital" in the OEM).
**Massi fields the OEM 3.06 does not show** (check before keeping): Bluetooth group, Man Down, Send GPS Message, GPS Units,
GPS Ranging Interval. Next: map each missing field by OEM-edit → fake-radio write → diff; then list pages + HW write proof.
**Offsets CONFIRMED (2026-12-21)** — ext element @0x02501400 (qdmr `ExtendedSettingsElement`), every one decoded from his radio
= the OEM display: AR2 idx UHF/VHF 0x22/0x23 (0xFF=Off), AR2 VHF min/max 0x24/0x28 + UHF min/max 0x2c/0x30 (u32 LE, 10 Hz),
Gps Mode 0x35 (GPS/BDS/GPS+BDS), Ste Time 0x36 (×10 ms), Manual Dial Grp/Priv hold 0x37/0x38, B Channel Name Color 0x39
(NAME_COLOR), Encryption Type 0x3a, TOT Predict 0x3b, TxPow Agc 0x3c, Zone Name Colour A/B 0x3d/0x3e, Auto Shutdown Type 0x3f,
Display bits 0x40 (b0 Channel Type, b1 Time Slot, b2 Color Code), Ana Idle Channel Tone 0x41, Date Format 0x42, Ana Mic Gain 0x43
(shown +1), GPS Roaming 0x44, Call End Tone 0x46 (5×u16 Hz) + 0x50 (5×u16 period), Call All Tone 0x5a + 0x64.
OEM-write-proven via the fake radio: **Voice header repetitions = ext 0x6e** (4→6), **Sate TX Power = ext 0x70** (Low 0 → High 2),
Sate Aos Limit written at ext 0x72 (but the OEM 3.06 reads it back as 0 — OEM bug). Still UNMAPPED: Sate ANA Sql (likely
ext 0x71), Satellite Location, Volume Bar. OEM melody tables display Period = raw×10 (Massi shows raw). OEM AES round trip
re-shifts every key by a nibble on EVERY read→write pass (OEM bug; Massi must keep preserving radio bytes).
**OEM tree (1:1 target):** Common Setting{Channel, Zone, Scan List, Roaming Channel, Roaming Zone, FM, Auto Repeater Offset
Frequency, Device information, Optional Setting (17 tabs: Work Mode, Vox/BT, STE, FM, Power Save, Key Function, Other, Digital
Func, Alert Tone1, Power-on, Alert Tone, Display, GPS/Ranging, VFO Scan, Auto repeater, Record, Volume/Audio), Alarm Setting,
Local Information, Hot Key, APRS, GPS Roaming} · Digital{Master Id, Radio ID List, Contact/Talk Group, Prefabricated SMS,
Receive Group Call List, Encryption Code, AES Encryption Code, ARC4 Encryption Code, Digital Contact List (paged 20000),
Friends List, Talk Alias Settings} · Analog{Analog Address Book, 5Tone Setting, 2Tone Setting, DTMF Setting}.
Massi's D878 tree is the old shared tree (Basic Settings/Channels/Digital/Analog/APRS) — MISSING Master Id, Friends List, GPS
Roaming, Local Information, Device information, Analog Address Book, Digital Contact List DB; has a Status Message page the
OEM 3.06 tree does not show. Rebuild to the OEM tree like the DM-32.
**✅ FIXED 2026-12-21 (bugs 1+2 below + more):** structural writes now follow the OEM exactly — `src/main/anytone_plan.ts`
(`planAnytoneWrite` = the pure planner the IPC handler uploads; `normalizeAnytoneStructure` = bitmaps, slot allocation, contact
compaction + index list 0x02600000 + D878UV2 contact-ID map 0x04800000, reference remaps, zone A/B table). Renderer items carry
their radio slot as `_k` (new items ≥100000), references use keys, Anytone channel/contact ops keep zone/scan/talk-group members
by identity, and after a write the renderer adopts the radio's slots (`anyAdoptRefreshed`). Proof (`~/massi-config/tools/
at878_struct_harness.mts`, simulated radio from the full backup): OEM ops delete channel 3 / zone 3 / radio ID 2 / contact 2 + add
a default channel → **all structural regions byte-identical to the OEM's own write**; the same deletes done in the REAL Massi UI
(`massi_d878_structcap.cjs`, write intercepted) → identical too, and all 480 bytes Massi changes equal the OEM's; a no-op writes
0 bytes. Also fixed: radio IDs + talk-group lists now read by their bitmaps (was 250 IDs / a phantom "Group List 1"); channel +
contact names keep stored spaces (" Kingman GMRS" was shifted on re-encode); hot-key encoder keeps the radio's bytes for unchanged
entries (menu entries' 0xFF byte); unchanged zone lists are no longer rewritten; the channel Contact dropdown offers contact 0
(was filtered out) and radio-ID / RX-group dropdowns use slots, not list positions; new channels use the OEM new-channel record.
**✅ Optional Setting = the OEM 17-tab page (2026-12-21):** `src/codeplug/anytone_oem.ts` (`ANYTONE_OEM_TABS`, OEM order/labels/
option lists, two-column tabs as in the OEM) + `buildAnytoneOemSchema` (main serves it on read and up front via
`codeplug:anytoneSchema`), renderer `renderAnyOptional` (tabs, 5-tone tables with Period shown ×10 like the OEM, zone / zone-channel /
offset / roam-zone / FM-channel lists from the codeplug). 30 new fields in the ext element (schema `region: 'ext'`, written at
0x02501420+, never on the GD). **Every option list validated by the OEM itself**: Massi encodes probe values with its real planner
→ fake radio → OEM 3.06 reads and displays them (6 rounds, `~/massi-config/tools/at878_probe_round.sh` + `at878_settings_probe.mts`):
labels, ranges and the full key-function code table (valid 0-5,7,8,10,11,13-16,18-34,36,38,39,41,42,44,45,47-56; 6/9/12/17/35/37/40/43/46/≥57
show Off), Priority Zone stored = zone slot − 1, TOT Off..240s, VOX Delay 0.5-3.0s, Ste Time 10-1000MS, Voice header 4-8, Record Delay
0.0-5.0s, Mute timing 1-255minute, Sate ANA Sql 0-5, Ana Mic Gain 1-5 (no Auto on 3.06), FM Work Channel = existing FM channels.
Settings no-op writes 0 bytes. ~~Volume Bar + Satellite Location unmapped~~ — both mapped (Volume Bar = General +0x47, re-confirmed 2026-12-21 by an OEM Display-tab On/Off write diff; Satellite Location = ext +0x6F; Sate ANA Sql = ext +0x71); TX preamble duration — the OEM control is stuck at
300ms and never reflects +0x1B (Massi keeps editing qdmr's +0x1B); Sate Aos Limit — the OEM writes ext 0x72 but reads it back as 0 (OEM bug).
**✅ OEM tree + new pages (2026-12-21):** the D878 nav is now the OEM 3.06 tree (Common Setting / Digital / Analog, OEM labels and
order; Status Message and the separate Key Function node removed — Key Function is an Optional Setting tab; 5Tone/2Tone Setting
nodes show list + settings together; Encryption Code / AES / ARC4 are three nodes opening the matching view; "DTMF" list renamed
Analog Address Book). New pages: **Master Id** (0x02582000, write matches the OEM's own captured write), **GPS Roaming** (0x02504000,
32 rows, radius u32 LE @+0x0C confirmed by the OEM display), **Local Information** (read-only like the OEM: Producted Date @+0x40,
Maintained Description @+0xB0; the other OEM fields are blank on his radio and unmapped). **Digital Contact List / Friends List**:
OEM grid shown with an honest "not supported yet" note — building the DMR-ID user database is still open.
**Remaining D878 pages — layouts found so far (2026-12-21, OEM display of Massi-patched images on the fake radio):**
- **Master Id** = 0x02582000 (one 32-byte record): DMR ID 4-byte BCD @+0, Used flag @+4, name ASCII @+5 (OEM write capture).
- **GPS Roaming** = 0x02504000, 32 entries × 0x20: OnOff @+0 (1 on), Zone @+1 (zone slot, 0xFF Off), Lat deg @+2, Lat min @+3,
  Lat min-mark @+4, N/S @+5 (0 N / 1 S), Lon deg @+6, Lon min @+7, Lon min-mark @+8, E/W @+9 (0 E / 1 W); Radius(Meter) shown
  1903884 for bytes +0x0C=0C +0x0D=0D +0x1D=1D (= 0x1D0D0C) → radius bytes still to confirm.
- **Analog Address Book** (Number, Name) = what Massi calls "DTMF" (records 0x02940000, bytemap 0x02900100) — rename/re-home.
- **Friends List** (0x02501800?, 32 × 8 B) references the **Digital Contact List** (the large DMR-ID user database, OEM pages of 20000)
  — Massi has no Anytone user-database support yet; his radio's database is empty. Both still to build.
- **Local Information** (Embedded Message) = factory data ~0x02FA0000 — the OEM itself marks it read-only.
- VFO A/B records at 0x00FC0800 / 0x00FC2800 are read by the OEM but not shown in the 3.06 tree.
**🐛 DATA BUGS found 2026-12-21 (Massi, not OEM):**
1. **Structural writes never touch the presence bitmaps.** Massi READS channel (0x024C1500), zone (0x024C1300), radio-ID
   (0x024C1320), scan-list (0x024C1340), group-list (0x025C0B10) and contact (0x02640000, SET=invalid) bitmaps but `radio:
   writeAnytone` writes NONE of them: a Massi-added channel/zone/ID/list/contact is written as a record whose bit stays clear
   (invisible on the radio) and a deleted one is simply omitted from the payload (stays valid on the radio). Field edits of
   existing records are fine. Fix like the DM-32: derive each bitmap from the final list and write it; capture the OEM's own
   add/delete semantics (renumbering? reference remap?) with the fake radio first.
2. **Radio ID List shows all 250 slots** (2 real + 248 blank shown as DMR ID 166666665 = FF FF FF FF) because the radio-ID
   bitmap (ZSL region +0x20) is ignored; the OEM lists only the 2 present IDs. Status line says "250 IDs".
3. General Settings renders raw bytes where the OEM shows scaled/labelled values (VOX Delay 10 vs 1.5s, DMR Mic Gain 2 vs 3,
   Time Out Timer 4 vs 120s, Menu Exit 5 vs 30, Power Save 1 vs 1:1, Priority Zone A 0 vs zone name, Brightness 4 vs 5, …).
**OEM dialog pages still to compare field-by-field vs Massi** (screenshots in /tmp/atpages, regenerate with the capture loop):
—
**✅ DTMF Setting — 1:1 (2026-12-21, OEM-display + OEM-write proven):** the old decoder was MISALIGNED from +0x05 on. True map of
the 0x024c1080 record: [0] interval char, [1] group code, [2] decoding response, [3] pretime ×10 ms, [4] first digit ×10 ms,
[5] auto reset (SECONDS, not ×10), [6..8] self ID, [9] **Side Tone** (on only if ==1), [0x0A] time-lapse after encode ×10 ms,
[0x0B] PTT ID pause (seconds), [0x0C] **PTT ID** (on only if ==1 — his radio holds 0x0A = off; Massi's "off" keeps a non-1 byte),
[0x0D] D code pause (s); BOT 0x10 / EOT 0x20 / Kill 0x30 / Stun 0x40 (digit per byte, 0xFF-terminated). **DTMF Transmitting
Time** = General 0x23 (OEM labels 50/100/200/300/500Millisecond). **M1–M16 DTMF Encode** = General +0x500, 16 × 16 B, digit per
byte, 0xFF-terminated (`dtmfM1..16`). **Special Call has NO storage**: Calling Type (ANI only) + The Other Side ID compose
"OtherID + interval char + Self ID" into M1 (OEM capture: 456/*/789 → M1 "456*789"); Massi's Special Call panel does the same.
Page laid out as the OEM dialog (left column order + DTMF Encode frame). Probe: every field Massi encoded displayed identically in
the OEM; no-op = 0 bytes; 4 `npm run verify` anchors. Cosmetic: OEM timing fields are dropdowns, Massi uses number inputs (same
bytes). OEM lists read off the 3.06 dialog 2026-12-21 (windowless VB6 combos — not enumerable; read by scrolling): First Digit Time
0–2500 ms step 10, Pretime and Time-Lapse After Encode 10–2500 ms step 10, Auto Reset Time 0–250 s, D Code Pause Off/1Second/2Second…
(end not read), PTT ID Pause includes Off (rest not read). Not switched to dropdowns until both open lists are complete. ~~Open: General 0x4E~~ — RESOLVED 2026-12-21: no OEM control reads it (the OEM's dialog-loaded OptionalSetting export of an image holding 0x4E = 1 equals Massi's, which never reads 0x4E); the OEM simply writes 0 there. Massi keeps the radio's byte (safer).
**✅ Alarm Setting (OEM "Emergency Information") — 1:1 (2026-12-21):** byte map (qdmr's, 0x024c1400 + ext 0x024c1440) PROVEN by 3
OEM-display rounds of Massi-encoded images — every field shows exactly. Page rebuilt as the OEM dialog: Analog Alarm / Digital
Alarm / Work Alone groups + Man Down & Man Down Delay (General 0x24/0x4F), OEM labels, OEM option lists (english.ini 2630–2636,
30230–30235): Analog Emergency Alarm = Alarm / Transpond+Backgound / Transpond+Alarm / Both; Digital = Alarm / Transpond+Backgound /
Transpond+NoLocalAlarm / Transpond+LocalAlarm; ENI Type = None/DTMF/5Tone; Send Select 0 Assigned / 1 Selected Channel; Cycle
0 = Continuous; Call Type Private/Group/All; voice switch = raw+1 minutes, **area switch = raw+1 SECONDS** (qdmr said minutes);
mic switch = Key / Voice Transmit; Emergency Channel = channel by slot; Emergency ID = entry number. OEM greying: Emergency ID +
TX/RX off when ENI = None, Alarm Time only for "Alarm", Emergency Channel off for Selected Channel. No-op = 0 bytes.
**✅ Hot Key Set — 1:1 (2026-12-21):** the OEM dialog's 3 tabs. **Hot Key** (18 rows: Hot Key 1–6, Fun Key+0–9/*/#; columns
Key/Mode/Menu/Call Type/Call Object/Digi Call Type/Content): raw fields mode@0 (0 Call, 1 Menu), menu@1 (1–14 = SMS … Radio Set,
Channel Set), callType@2 (FF Off/0 Analog/1 Digital), digiCallType@3 (FF Off, 0 "Group Call" = call the contact, 3 Hot Text, 4 Call
Tip, 5 State Information — OEM rewrites 1/2 → 0), callObject@4 u32 (contact slot / Quick Call 0–3), content@8 (SMS slot / status
slot). Massi's old qdmr model zero-filled the record and had an 8-item wrong menu list; the encoder now writes ONLY changed fields
like the OEM (Massi encode of the OEM's own UI edit = OEM capture byte-for-byte). **Analog Quick Call** (NEW) = 0x025C0000, 4 ×
[Operation Type Off/DTMF/2Tone/5Tone][Call ID]. **State Information** = the status messages, now **32 FIXED SLOTS** (the old dense
model would have shifted messages past a gap; OEM probe slot 2 → row 3) — region + bitmap = OEM write capture. The separate
"Status Message" view (not in the OEM tree) is gone. OEM greying: Menu only for Mode=Menu; Digi/Content only for Digital; Content
only for Hot Text / State. No-op = 0 bytes; 3 verify anchors.
**✅ Prefabricated SMS — 1:1 (2026-12-21):** the OEM is **100 fixed slots** (No. · Text), not a dense list. OEM capture of deleting
row 2 of 7: bytemap[1] 00→FF, text of slot 1 KEPT, index entry 0's next pointer 1→2 — nothing else. Index entry (16 B) =
[00][00][next present slot | FF][own slot]. Massi's old write was a dense qdmr rebuild with the qdmr index form ([+2]=FF,
[+3]=k+1) — it renumbered messages (breaking Hot Key "Hot Text" slot refs) and wrote an index the OEM doesn't. Now
`encodeSmsSlots` + text only for new/changed slots; Massi's delete-row-2 = the OEM's exact 2 bytes; no-op 0; verify anchor.
The OEM display walks the chain from slot 0 (a bitmap hole without a chain fix hides the rest — seen in a probe).
**✅ APRS — 1:1 (2026-12-21):** Massi showed ~12 of the OEM dialog's ~70 fields (several read-only). Full map proven by 4 OEM
display rounds of raw/Massi-patched images + an OEM UI-edit write capture: Manual TX +0x0A, Auto TX +0x0B (×30 s), Roaming +0x78,
Alt +0xA6 u16 (FEET; the OEM Feet/Meter selector is a CPS display preference — no radio byte, persists across re-reads),
AprsDisTime +0x82 (raw+3 s), Fix1 +0x0E..0x15 and **Fix2–8 as parallel 7-entry arrays** (lat deg 0xCD, lat min 0xD4, lat
1/100-min 0xDB, S 0xE2, lon deg 0xE9, lon min 0xF0, lon 1/100-min 0xF7, W 0xFE→0x104 — runs past the 0x100 element, so the region
is now 0x240), 8 report rows (channel u16 +0x40: 0xFA0 VFO A / 0xFA1 VFO B / 0xFA2 Current / digital channel slot; slot +0x79;
TG 4-byte BCD +0x50; call type +0x70), Repeater Activation Delay +0x81 (×100 ms), 8 analog freqs +0xAC (BCD 10 Hz), PASS ALL
+0xAB, TX Tone +0x0C, TOCALL/SSID +0x16/+0x1C, call/SSID +0x1D/+0x23, path +0x24, symbol table/icon +0x39/+0x3A, Transmit Delay
+0x05 (×20 ms), Sub Tone +0x06 (Off/CTC/DCS), CTCSS +0x07 (index, 0 = 62.5), DCS +0x08 u16 (octal value), Prewave +0x3C (×10 ms),
Power +0x3B (Low/Mid/High/Turbo), Ana Aprs Tx +0xAA (Narrow/Wide), **Sending Text @0x02501200**. **Fixed Location Beacon** = ext
+0x6F (OEM writes it; its own read-back always shows "1" — OEM quirk, like Sate Aos Limit). Encoder writes only changed fields:
Massi's encode of the OEM's Fix6 edit = the OEM capture bytes exactly; no-op 0 writes (planner now skips an unchanged APRS
region instead of rewriting it); 3 verify anchors. The OEM normalises analog report channels → Current Channel on its writes.
**✅ Talk Alias Settings — 1:1:** the OEM 3.06 dialog has only Alias Display Priority (ext +0x1E: Off / Contact Alias / Air Alias)
and Alias Data Format (+0x1F: ISO 8 / ISO 7 / Unicode) — OEM probe 2 → Air Alias, 1 → ISO 7. Massi's extra "Send Talker Alias"
row (not on the OEM dialog) removed; its bit is preserved. **✅ Local Information (Embedded Message):** OEM marker probe →
Producted Date +0x40, **Area Code +0x50** (added); **+0x20 = Program Password** (0xFF none; a non-FF value makes the OEM prompt
for a password on Read — Massi never writes this region). Manufacture Code / Serial Number / Maintained / Dealer fields are not
in what the OEM reads (it shows ÿ; dealer software only) — Massi shows them empty, read-only, like the OEM.
**✅ 5Tone — 1:1 (2026-12-21):** OEM probes + OEM write captures. Settings: Massi had **Auto Reset ×10 (wrong — plain seconds)** and
read +0x2F as "First Delay [s]" (it is **First Tone Lenght ×10 ms**); added **Disp AnyID** +0x31 (on only when == 1; his radio has
0x0D), **5TONE Dec Units** = 7-bit mask +0x37, Stop Code list Off/B/C/D/F (raw tone digit). **Information Code Function 1–16**
(NEW) @0x024C0D00 × 0x20: function (Squelch Off/Call All/Emergency Alarm/Remotely Kill/Remotely Stun/Remotely Wake Up/Msg Group),
response, ID length + nibbles, **name @+0x10** (qdmr's 0x0F loses the first letter in the OEM). Encode list: added **Time Of Encode
Tone[ms] @+0x03**; it is **100 FIXED rows** (a row with an Encode ID is present — bitmap bit set, record written, new rows start
from the OEM default record: tone 70 ms, name 7 spaces; clearing the ID only clears its bit). Massi could not add/remove rows
before (bitmap never written). Massi's replay of the OEM UI edit (row 2 ID 6789, row 1 cleared) = the OEM capture exactly, 0
other bytes. Encoders write only changed fields. Page = OEM layout with the list last. 5 verify anchors. **2Tone settings:**
Auto Reset was ×10 too (plain seconds, OEM probe 25 → 25 s); durations ×0.1 s (OEM list from 0.5), gap ×100 ms; OEM labels.
**✅ 2Tone lists (2026-12-21):** OEM dialog = Encode tab (settings + 24-row encode list) + **Decode tab (NEW: 16 rows @0x024C2400,
bitmap 0x024C2600 — tone1/tone2 ×10 Hz, response None/Beep Tone/Beep Tone & Respond @+4, name @+5)**. Both lists are fixed rows: a
row with a tone or name is present (bit set, record written from zeros); emptied → bit cleared. Massi replay of an OEM UI edit
(encode row 1 + decode row 1) = OEM capture bytes; no-op 0. **✅ Analog Address Book:** OEM columns No. · Number · Name
(Massi had Name first, titled "DTMF List"). The OEM COMPACTS on write (capture: an entry typed in row 2 of an empty book was
written to slot 0, bytemap[0]=00) — Massi now writes entries with a Number to slots 0..N-1 + the inverted bytemap (it could not
add/remove entries before); replay = OEM capture; record nibbles @0 / count @7 / name @8; verify anchor.
**✅ FM — 1:1 (2026-12-21):** OEM page = No. · Frequency[MHz] (2 decimals) · **Scan (Add/Del)** — the Scan column was missing;
it is a bitmap @0x02480220, SET = Add (OEM probe: 0x02 → row 1 Del, row 2 Add). Massi's extra "VFO frequency" input (not on the OEM
page) is hidden (value preserved). Writes are now an overlay (his radio holds 0xFF past the first block; the old dense rebuild
zero-filled the whole region) and the presence bitmap is only written when it changes. No-op 0.
**✅ Contact/Talk Group — 1:1:** OEM columns No. · TG/DMR ID · **Call Alert** · Name · Call Type (Call Alert column added; +0x27,
OEM probe 1 = Ring, 2 = Online Alert, 0 = None). The HD2-V3 "⬇ Load contacts" button is hidden on Anytone and its handler now refuses
on any radio but the V3 (it would have sent RDTP frames to an Anytone).
**✅ Zone editor:** OEM Zone Edit fields — Zone Name (16), Zone Hide, **A Channel / B Channel** (from the members; values read
from settings +0x100/+0x300 and written by the existing structural planner — the UI was missing), Order By ID/Name on the member
list. **Bug fixed:** the per-zone cap stayed at the HD2's 16 for Anytone, so Massi couldn't add a 17th channel to a zone (his GMRS
General zone already has 22); now 250 (OEM).
**✅ Volume Bar + Satellite Location mapped (OEM UI-edit write capture 2026-12-21):** **Volume Bar** (Display tab) = General
**+0x47** — the byte Massi had labelled "Volume Change Prompt" (qdmr's name); **Satellite Location** (GPS/Ranging: GPS / FIX-1…8)
= ext **+0x6F** — the SAME byte APRS ▸ Fixed Location Beacon writes (the OEM shows it in both dialogs). Both added to Optional
Setting; Massi encode = OEM capture. General +0x4E: the OEM rewrites 1→0 on EVERY write with no control attached (seen in 3
captures) — Massi preserves the radio's byte. Remaining Optional Setting gap: none (TX preamble stays Massi-only, see above).
**✅ Device Information:** OEM dialog = Model (D878UVII) · Band · Version (fw "V101" → "V1.01"); Massi's counts page replaced.
**✅ GPS Roaming grid:** columns match; the OEM, like Massi, shows raw 255 for an uninitialized (0xFF) entry — cosmetic only: the OEM
leaves N/S and E/W blank and shows radius 33488895 for all-0xFF bytes where Massi shows N/E and 4294967295 (his live radio's 32
entries are all 0xFF).
**✅ HW write test #4 (2026-12-21, owner-approved) — rebuilt pages proven on the real D878UV2:** the Massi app (real UI) edited DTMF
(Side Tone, M1), Hot Key (Fun Key+9 → Channel Set), Prefab SMS row 8, APRS (Manual TX 6, Fix2 lat 12°) and 5Tone (Auto Reset 7, row 1
ID 12345) and wrote with the two-session erase-safe flow. A read-only session found all 5 touched 16 KB units = backup + exactly the
planned edits (0 other bytes). The OEM CPS then read the radio clean and showed every edit (SMS page not viewed — screen in use;
its bytes passed). Restored with `~/massi-config/tools/at878_unit_restore.mts` (whole units, write-only session) → verified
byte-identical. ⚠ Lesson: opening a session while the radio is still re-enumerating after END (< ~30 s) left it stuck in PC mode
until a power cycle — the restore tool now waits 35 s before verifying.
**✅ Channel editor — OEM fields mapped via the OEM's own CSV Export/Import (2026-12-21).** The OEM channel dialog crashes under Wine
(VB6 run-time error 7), so the oracle is **Tool ▸ Export** (all 25 sections as CSV = the OEM's decode; `~/massi-config/tools/
at878_oemexport.sh`) + **Tool ▸ Import** of an edited Channel.CSV then Program ▸ Write to the fake radio (= OEM encode). Massi's decode
of all 200 channels already matched the OEM on every mapped column. Fixed/added: **DMR MODE** (OEM dropdown DMO/simplex · Repeater ·
DCDM/Double Slot · DCDM TS split = 0x34 b1 set / 0x34 b1 clear / 0x21 b2 / 0x21 b3 — OEM write: each choice flips only its bit;
CSV "Through Mode" is a derived view), **Slot Suit = 0x21 bit4** (Massi had put its checkbox on bit2 = DCDM), **Digital Encryption
Normal/Enhanced = 0x21 bit6** (missing), **APRS Report Type 0x35** (Off/Analog/Digital), **Analog APRS PTT Mode 0x36** (Off/Start Of
Transmission/End Of Transmission), **Digital APRS PTT Mode 0x37**, **Digital APRS Report Channel 0x38**, **Ana Aprs Mute 0x3b b3**,
and **Busy Lock** for analog (Off / Different CDT / Channel Free — Massi showed the digital TX Permit list on analog channels). OEM
labels throughout (Receive/Transmit Frequency, Transmit Power, Talk Around(Simplex), Slot, R5toneBot/R5ToneEot — Massi called those
"Custom CTCSS"). Massi replay of the OEM import = OEM capture on every edited byte (12,800 bytes compared; the only diffs are unused
bits I injected that the OEM zeroes); no-op 0; 3 verify anchors. Layout reference = Tool ▸ Default Channel Information (same form).
**✅ Digital Contact List + Friends List (2026-12-21) — NEW, format = the OEM's own writes.** Captured via OEM CSV Import → Program ▸
Write with "Digital Contact List" ticked on the fake radio (3- and 17,000-entry DBs): index @0x04000000 (banks of 16,000 × 8 B at a
0x40000 stride; [BCD<<1|group][virtual entry offset], sorted, 0xFF-padded block), limits @0x04840000 ([count][physical end]), entries
@0x05500000 (banks of 100,000 B at a 0x40000 stride, virtual offsets — entries straddle banks; [call type][BCD id][alert | friend
bit4] + NUL-terminated name/city/callsign/state/country/remarks; full banks written whole, last bank zero-filled to end+0x40).
`src/codeplug/anytone_userdb.ts` reproduces BOTH captures block-for-block (15 and 47,279 blocks, 0 diffs) and parses them back.
**Friends** = the entry's bit4 (OEM capture: adding a friend flipped exactly that bit). UI: Digital Contact List page (Read From
Radio / Write To Radio / Import CSV — OEM or radioid.net headers / Export CSV in OEM format, search, inline edit, first 500 shown) and
Friends List page (search by DMR ID / Name / Call Sign, Add / Del). Write = the OEM's blocks ascending in ONE write-only session.
✅ **HW-proven 2026-12-21 (owner-approved) on the real D878UV2:** backed up the 16-byte limits block (OEM-style read), wrote 3 contacts (the
OEM's 15 blocks, one write-only session), Massi read them back exactly, then the **OEM CPS read the radio with Digital Contact List ticked
and listed all 3 exactly**; cleared by restoring the limits block (read back = backup). 35 s gaps between sessions; no hang. Tools:
`~/massi-config/tools/at878_udbtest.mts` / `at878_udbclear.mts`. GD-AT10G refused like other GD writes.
**⚠ D878 HANG (2026-12-21, battery pull needed) → fixed reads + session gate.** After a Massi session that read the DB limits block
with a 64-byte request at 0x04840000 (48 bytes past the 16-byte element, flash the OEM never touches), the radio stopped answering and
would not power on until the battery was removed. An earlier hang (power-cycle) followed a session opened while the radio was still
restarting after END. Fake-radio trace of the OEM reading the Digital Contact List: it uses ONLY 16-byte requests, reads the limits
block then the entries up to the end address, and NEVER reads the index. Massi now does exactly that (`readBlock16`, `readUserDb`;
mock test = the OEM's request list) and `AnytoneSession.open()` waits until 35 s after the last END (timestamp shared by the app and
all tools via the temp dir). Never issue 64-byte reads in the 0x0400_0000–0x05FF_FFFF DB area.
**Verdict: the D878/GD-AT10G is NOT 1:1** — card status is the owner's call (was flipped Ready 2026-11-30 before this audit).

## Radioddity GD-AT10G — RUNNING-OEM AUDIT (2026-12-21, IN PROGRESS) — ⚠️ NOT 1:1 yet
Oracle = the GD's own CPS **AT10_G v1.27** in Wine (`C:\GDCPS`, baud-patched copy `AT10_G_wine.exe`, launcher `rungd.bat`) on the
fake radio (`at878_fakeradio.py` with `FAKE_IDENT=49443837385300000056313030000006` = ident "D878S"/V100). No radio connected.
- **Nav tree = the GD CPS tree (DONE).** Common: Channel, Zone, Scan List, Roaming Zone, FM, Auto Repeater Offset Freq, Roaming
  Channel, Device Information, Optional Setting, Alarm Setting, Local Information, Hot Key. Digital: Radio ID List, Contact/Talk
  Group, Prefabricated SMS, Receive Group Call List, AES Encryption Code, Digital Contact List, Friends List, Talk Alias Settings,
  Encryption Code. Analog: Analog Address Book, 5Tone, 2Tone, DTMF. The GD has **no APRS, GPS Roaming, Master Id or ARC4** node
  (`data-hide-radio="gdat10g"`); order applied by `orderAnytoneNav()`. Real-app check: Massi's GD tree = this list exactly.
- **Optional Setting = the GD page (DONE, `gdTabs()` in anytone_oem.ts):** all 16 GD tabs screenshotted; = the D878 page minus
  the Alert Tone1 tab, Voice header repetitions and Satellite Location / Sate TX Power / Sate ANA Sql / Sate Aos Limit; Digital
  Func has **Prewave Time** (General 0x1b) + **Wake Head Period** (0x1c), both 20 ms units starting at raw 5 = 100ms (lists
  100–1000 ms / 100–1200 ms, read off the GD dropdowns); **Gps Mode** = GPS/BDS/GPS+BDS; **Encryption Type** = Common/AES.
  Key-function list by display probe (codes 0–69 served in the 10 PF/P slots, read back): = the D878 list **+6 Call, +12 Alarm**,
  **without 18 Monitor, 53 GPS Roaming, 54 Dim Shut, 55 Satellite Predicting, 56 ANA SQL** (`GD_KEYFUNC_OEM`). Other option lists
  are taken as the D878's (same labels for the same bytes on every tab of the base image) — not individually probed.
- **Ext element:** the GD CPS reads AND writes ext 0x02501400–0x025014FF (and APRS 0x02501000–10FF, 0x02501200, 0x02501280,
  0x02501800) in its normal ascending write, right after General — so the old "GD has no ext element / sector hazard" note was the
  16 KB erase unit, not a missing element. The GD page binds every ext field up to +0x44 (AR2 offsets/limits, Gps Mode, GPS Roaming,
  Ste Time, Manual Dial hold times, B channel / zone colours, Encryption Type, TOT Predict, TxPow Agc, Auto Shutdown Type, display
  toggles, Ana Idle Tone, Date format, Ana Mic Gain) and none past it. Massi now shows those on the GD and the planner no longer
  drops ext-settings / Talk Alias edits on the GD (the two-session whole-unit write covers the unit). APRS stays skipped (no GD page).
- **GD CPS no-op write vs a D878 image** zeroes D878-only bytes the GD doesn't use: channel-extension byte 3, the Anytone AES bank
  0x024c4000 (GD's is 0x024c8000), General +0x4F (Man Down Delay), analog-APRS tail. Massi preserves bytes, so nothing to copy.
- **Digital Contact List (DONE, codec):** same index/entry/limits formats and bank sizes as the D878 but **limits 0x044C0000,
  entries 0x04500000, max 200,000** (`UDB_GD`). GD CPS write captures (3 and 20,000 entries) reproduced block-for-block (16/16,
  62,081/62,081, ascending); GD CPS read = limits then entries to the end, 16-byte reads (same pattern as Massi's `readUserDb`).
  Tail-fill rule corrected for both radios: zero-fill to (start of the last entry + 0x63) rounded up to 16 (the old "end + 0x40"
  missed the GD 3-entry capture; D878 3/17,000-entry captures still exact). `readUserDb`/`writeUserDb` pick the layout from the
  ident (Massi used to read the D878 limits address on a GD — an address the GD CPS never touches). DB write stays refused on the GD.
- **Device Information (DONE):** GD CPS = Model "AT10_G-UHF", Band "UHF(400 - 480 MHz)", Version V1.00 — Massi now shows the same
  on a GD. (The band comes from the GD CPS's own Model ▸ Model Information choice — AT10_G-UHF/VHF/LHF/MHF + Band 1…; not read from
  the radio. Massi shows the GD CPS default UHF; a VHF GD would need that selector — open.)
- **Alarm Setting (DONE):** same layout as the D878 page; the GD labels the Work Alone frame **Response Time / Warning Time /
  Response** (D878 CPS: voice/area/mic switch broadcast) — Massi uses the GD labels on a GD.
- **Local Information (DONE):** GD "Embedded Message" order = Area Code, Manufacture Code, Radio Type (AT10_G-UHF), Frequency (UHF
  only), Serial Number (**+0x30**, 16 ASCII — new `serial` field), Producted Date, Maintained Date/Description, Dealer frame.
- **Hot Key:** same 3 tabs / columns as the D878 (Analog Quick Call · State Information · Hot Key); Menu option list not probed.
- **⚠️ AES bank conflict (OWNER/HW):** the GD CPS v1.27 reads AND writes AES keys at **0x024C4000–0x024C7FFF** (the D878 bank;
  1024 sixteen-byte writes in its no-op write) and never touches 0x024C8000 — but Massi's GD AES path (2026-11-29, "HW-proven" by a
  Massi write + Massi read-back) uses **0x024C8000**. HW test #6 (below): the real GD holds its keys at 0x024C8000 (put there by
  Massi on 11-29) and 00 at 0x024C4000; which bank the radio uses ON AIR is still open.
- **GD CPS write order (fake-radio capture 2026-12-21, Program ▸ Write "Other Data", 6631 × 16 B, ascending):** same companion
  pattern as the D878 OEM — the 0x024C0000 unit's regions, then the AES bank **0x024C4000–7FFF (1024 blocks)**, …, General/ext/APRS
  regions, then **GPS 0x02504000–043FF (64 blocks)** although the GD has no GPS Roaming page — but **NO bitmap write at 0x024C8000**
  (the GD CPS never reads or writes that address). Its read (4242) also takes the 0x024C4000 bank and the GPS blocks. So Massi's
  write companions on a GD = AES bank unit + GPS, no bitmap (`companions(…, gd=true)`): the D878 bitmap write would have landed on
  key slot 0 of Massi's GD AES bank 0x024C8000. GD writes were disabled, so it never reached a radio. Massi's GD read vs the GD CPS's:
  a subset except 0x024C8000 (16 blocks, the AES conflict) and Local Info +0x30–0x5F (the GD page reads it live).
  Prepared GD HW test: `~/massi-config/tools/at878_hwtest5.mts` (TAG=hw6gd REAL=1 PHASE=test|restore; refuses the real port without
  REAL=1); dry run on the fake GD = test + restore byte-identical. Its session-A file saves both 0x024C4000 and 0x024C8000 — which
  of the two holds the GD's keys answers the AES conflict.
- **⭐ GD HW TEST #6 (owner OK, 2026-12-22, real GD-AT10G) — FAILED safely, radio restored byte-identical, two bugs fixed:**
  1. **Where the GD's keys are:** session A read its 4 AES keys at **0x024C8000** (records 01…/02…/03…/04…, len 0x40 @+0x22); the
     0x024C4000 bank (the GD CPS's AES page) reads all 00 on this radio. **Writing units 0x024C0000 + 0x024C4000 cleared
     0x024C8000** (whole 4 KB read back 00) — the GD's erase reaches one unit further than the D878's. **Key blocks written later in
     the same session did NOT stick** (tried in the restore); **a separate write-only session of just the 16 key blocks did** (keys
     back, verified). Fix: `AnytoneSession.gdKeyPass()` (called before the read session — takes unit 0x024C8000 out of the read/write
     set, overlays any key edit on the keys read, never reads the unit whole) + a **third write-only session** in
     `radio:writeAnytone` (`writeBlocks`). ⚠ The GD CPS never writes 0x024C8000, so **any GD CPS write also clears those keys** —
     whether the GD radio uses 0x024C8000 or 0x024C4000 keys on air is still OPEN (owner: encrypted-audio test).
  2. **DTMF Settings on a blank record:** the GD's record 0x024C1080 is all FF. Massi's encoder filled 13 bytes with invented
     defaults (`0e00000a0a0a…`) when Sidetone changed, and the restore couldn't undo them. GD CPS oracle (fake GD seeded with an FF
     record, OEM read + write): it writes **`0e0a00ff00ff000000ffffffffff0000` + 0x40×FF**. Now `DTMFSET_OEM_BLANK`; a blank record
     is left untouched when nothing in it changed, else only the edited fields change on top of the OEM bytes.
  Restore: units 0x024C0000/0x024C4000/0x02500000 = pre-test image byte-identical, AES keys = backup, GPS untouched. Dry run of the
  fixed flow on a fake GD seeded with the real GD's state: test + restore pass, key pass 16 blocks. **GD writes stay disabled**
  until test #6 is re-run on the GD with this flow (`TAG=hw7gd REAL=1 PHASE=test|restore`, `at878_hwtest5.mts`; its restore now
  writes the pre-test units back byte-for-byte + companions + key pass — dry run on the real-GD-seeded fake: BYTE-IDENTICAL). Data in
  `~/massi-config/cap/hw6gd/` (local only).
- **GD HW TEST #7 (owner OK, 2026-12-22) — key pass PROVEN, one open problem, radio restored byte-identical:** with `gdKeyPass` +
  the 3rd write-only session the **4 AES keys at 0x024C8000 survived the write** (verified) and Brightness (0x02500026) stuck. BUT
  the DTMF Settings edit at 0x024C1080 read back all FF — the whole 0x024C1000–1FFF range (5-Tone/DTMF/2-Tone settings) is FF on
  this GD before and after. In test #6 (no key pass) the same DTMF write DID stick, so the key-pass session (writes to 0x024C8000)
  most likely clears 0x024C1000–1FFF on the GD. OPEN: GD DTMF/2-Tone/5-Tone settings writes are not reliable yet (next test idea:
  put those regions' blocks in the 3rd session too, after the keys). Restore (pre-test units exact + companions + key pass) =
  BYTE-IDENTICAL, keys kept. **GD writes stay disabled.** Data `~/massi-config/cap/hw7gd/` (local).
- **GD HW TEST #8 (owner OK, 2026-12-22) — Massi side PASSED, restored byte-identical:** 3rd session = keys, THEN `gdTail(img)` (the
  non-FF blocks of 0x024C1000–1FFF). Verify: units = written image (DTMF Sidetone edit + Brightness held), AES keys at 0x024C8000
  kept, GPS kept. Restore (pre-test units + companions + keys + tail) = BYTE-IDENTICAL. **OEM check NOT done:** the GD CPS v1.27 in
  Wine (COM1 → the GD) fails every read with `GetPersonFromCommData_Error:2---2580040` and exits — it reads 0x02580000–3F (radio
  IDs) then fails at 0x02580040; the SAME error on the restored (= pre-test) radio, so it is not caused by Massi's write (on the
  fake radio, fewer radio IDs, the read completes). Rule 8 (OEM must read clean) is therefore unproven on the GD → **GD writes stay
  disabled** (owner call: test the GD CPS read on Windows, or accept Massi verify). Data `~/massi-config/cap/hw8gd/` (local).
- **⭐ GD CPS read error EXPLAINED (fake-radio repro, 2026-12-22):** the real GD's whole 0x024C1000–1FFF range is FF — incl. the
  zone / radio-ID / scan-list presence bitmaps at **0x024C1300 / +0x20 / +0x40** (plus 5-Tone/DTMF/2-Tone settings). Already FF in
  the first backup of the night (hw6, before any test write). A fake GD with only 0x024C1300–137F set to FF makes the GD CPS fail
  with the IDENTICAL `GetPersonFromCommData_Error:2---2580040` (blank bitmap = "all 250 radio IDs present" → radio ID 2 = FF record
  → parse error). So it is the radio's data, not Wine. Likely origin: test #7 showed a write at 0x024C8000 clears 0x024C1000–1FFF
  on the GD, and Massi wrote the GD AES keys at 0x024C8000 on 2026-11-29 (before the 3rd-session/gdTail fix). REPAIR (needs owner
  OK — radio write): Massi read → derive the real zone/radio-ID/scan-list presence from the records → write the 0x024C1300 bitmaps
  (unit 0x024C0000 two-session write + companions + key pass + gdTail), then GD CPS read must complete.
- **✅ GD REPAIRED + GD WRITES ENABLED (owner OK, 2026-12-22):** `~/massi-config/tools/gd_bitmap_repair.mts` rewrote 0x024C1000–1FFF
  on the real GD = the GD CPS's own bytes for his Feb 2026 `.rdt` (fake-radio capture: 5-Tone/DTMF/2-Tone/Alarm/basic-enc settings)
  with presence bits from the radio's records (Massi read hw9gd: 139 channels = the .rdt's set, 11 zones, 2 radio IDs, scan list 1
  added since Feb). Two-session unit write + 3rd session (keys, then the range); verify = written image, AES keys + GPS kept (dry run
  + rollback on the fake first). **The GD CPS then read the real GD: "Read Data Completed"** (channels from 26 = GMRS as expected).
  With test #8 that closes rule 8 → `radio:writeAnytone` GD guard REMOVED (v1.0.16). Still off on the GD (never HW-tested): Digital
  Contact List write, Boot/Standby picture writes. Backup of the pre-repair units: `~/massi-config/cap/gdrepair/` (local).
- **✅ GD END-TO-END IN THE v1.0.16 APP (owner OK, 2026-12-22):** the built app (no MASSI_TEST_PORT) read the real GD, Optional
  Setting ▸ Display ▸ Brightness 4→3 + DTMF Setting ▸ Side Tone off, ⬆ Write. Script compare vs a read-only backup: EXACTLY
  0x02500026 4→3 and 0x024C1089 1→0, everything else (units 0x024C0000/0x024C4000/0x02500000, AES keys, GPS) identical. **GD CPS
  read it: "Read Data Completed", Display ▸ Brightness shows "4" (= code 3; the OEM labels 0–4 as 1–5, as Massi does).** App
  restore (3→4, Side Tone on) → radio byte-identical to the backup. Status line counted 2 regions as "1 record" (General settings +
  basic enc were missing from `wrote`) — fixed. Data `~/massi-config/cap/hw10app/` (local).
  The first app Read in that test failed: after a session END the radio restarts and its USB port vanishes for a few seconds, and the
  handlers looked up the port BEFORE `open()`'s 35 s wait. v1.0.17: `anytonePortAfterGap()` (wait + countdown + port retries) in all
  6 Anytone handlers — real-app E2E on a fake GD with a fresh END stamp: countdown 34→1 s, then the read completed.
- **Talk Alias (DONE):** GD dialog = **Send Talker Alias** (Off/On) + Alias Display Priority + Alias Data Format; Send = ext
  0x02501400 **+0x00** (GD CPS write capture: 0→1, nothing else in the element) — shown on the GD only (the D878 dialog has 2 fields).
- **Friends List / Analog Address Book / 5Tone / 2Tone (Encode·Decode) / DTMF (M1–M16, Special Call):** same layouts as the D878
  pages Massi already mirrors (screenshots 2026-12-21); option lists not individually probed.
- **AES Encryption Code / Encryption Code presentation:** GD lists No. · Encryption Id (1…255 for AES; FFFF for the 32 basic codes)
  · Encryption Key; Massi shows the D878 layout (Encryption ID "Off" dropdown) — open (cosmetic + tied to the AES bank conflict).
- **Remaining on the GD:** the AES-bank conflict and the erase-safe write test (both need the GD); everything else above is done.
  Earlier list (all now covered):
  AES / Encryption Code pages, Analog pages, channel editor columns/dialog, Zone/Scan/Roaming dialogs, and the Tool menu (GD: Aprs
  Information Manager, Import, Export, Mode, eXtended, Firmware and Icon Update, Boot Image, Default Channel Information, Options,
  Standby BK Picture1/2, Zone Hide Operation, Channel Talker Alias Operation, export Data Conversion File).
- **Tool ▸ Export / Import on the GD (DONE):** the GD CPS v1.27 Export All = 21 files (no OptionalSetting / AlertTone / AES /
  ARC4); variants: Channel.CSV 52 columns with "Color Code" (no AnaAprsTxPath / ARC4 / ex_emg_kind / TxCC), APRS.CSV 176 columns (no
  Fix2–8, no quoting bug, Fixed Location Beacon 1), 5Tone header "Encode Standard". Real-app E2E on the fake radio with the GD ident:
  all 21 files + exp.lst byte-identical to the GD CPS export. GD import keeps the radio's values for columns the GD file lacks.
- **Boot Image / Standby BK Picture1/2 on the GD:** the GD CPS reads the same addresses (0x02AC0000 / 0x02B00000 / 0x02B80000) — Read
  enabled; Write refused like every GD write.
- **Aprs Information Manager / export Data Conversion File:** the manager talks a separate `kaprs` command (not the programming
  protocol) — needs a real radio with received packets to learn the reply; the .dcf is a D868UVE-V102 conversion image. Not built.
- **GD channel editor (DONE):** = the GD CPS channel fields (its Channel.CSV columns): no separate TX Color Code, no Extend
  Encryption (ex_emg_kind), no ARC4 key — hidden on the GD (real-app check: D878 shows them, GD doesn't). Zone / Scan List / Roaming
  files are identical to the D878's, so those dialogs already match.
- **GD writes stay DISABLED** until the two-session erase-safe write passes on a real GD (owner approval + GD connected).

## Anytone D878 + GD-AT10G — READ SET = the OEM's (2026-12-21)
Both OEM CPSes read ONLY 16-byte, 16-aligned requests (fake-radio traces: D878 3.06 = 4540, GD 1.27 = 4242). Massi read everything
in 64-byte requests (1319) and touched ~600 units neither OEM reads. Fixed (`readRegion` = aligned 16-byte requests; channels /
group-list heads too): radio IDs = only bitmap-present slots; FM = VFO + bitmap + scan bitmap, then only units of present
channels; AES (D878) = whole bank 0x024C4000–0x024C7FFF and ARC4 = all 255 records, presence from the id byte — the OEM never
reads either bitmap (it writes them: AES all-present `ff…7f`, ARC4 zeros when no keys); General skips +0xF0 / +0x630; contact
bitmap 0x000–0x4EF; SMS bytemap skips +0x70 (OEM writes it as zeros). GD only: no ARC4 / Master Id read, APRS +0x100–0x1FF skipped,
Local Info +0x20–0x5F. Massi's read set vs the OEM's now (mock run on the fake radio, `cmpreads.sh` in the session scratchpad):
D878 = OEM's set except Local Info (OEM reads +0x20 in the read and the rest when its page opens; Massi reads 0x100 up front);
GD = OEM's set except the disputed AES bank 0x024C8000 (see GD audit) and Local Info +0x30–0x5F (the GD page reads it live).
D878 decode of the real backup: identical before/after. Struct harness byte-identical, no-op probe 0 bytes, verify ALL PASS.
**Regions the OEMs read that Massi did not — mapped 2026-12-21** (D878 OEM Export-All of a marker-patched image + UI):
- **0x00FC0800 / 0x00FC0840 (+ext 0x00FC2800) = VFO A / VFO B** = channel slots 4000/4001; the OEM channel list ends with rows
  "VFO A"/"VFO B" (fixed names, the stored name is ignored) and rewrites both on every write. ✅ BUILT: read in `download()`
  (`vfoChannels`), grid rows + the normal channel dialog, `payload.vfoChannels` (never in the bitmap). Proof: OEM CSV-import edit
  of VFO A RX/TX → OEM write = Massi's encoding byte-for-byte (verify anchor); real app on the fake radio (`MASSI_TEST_PORT`):
  Read → edit VFO A → Write → the fake received exactly that block changed (rest of the 16 KB unit = image).
- **0x02501800 +0x100 = APRS Receive Filter** 32 × 8 B: [filter flag][call sign 6][SSID] (16 = all). In the OEM CSV only (APRS.CSV
  "Receive FilterN / Call SignN / SSIDN"); the OEM APRS dialog keeps its button hidden — no UI to copy. Massi preserves the bytes.
- Reserved (read by the OEM, bound by NO page or export): 0x024C1800 +0x500 (32 × 0x28 records), 0x02501280 +0x30, 0x02501480
  +0x180 (ext tail), 0x025C0010 +0xF0 (rest of the Quick Call block) — a marker codeplug exported with the Optional Setting dialog
  loaded changed none of the 25 files. 0x02600000 = contact index list and 0x02900000 = address-book index (both handled).
- **🐛 FIXED — Analog Address Book list index @0x02900000** (u8 slot per list position, 0xFF = end): the OEM reads entries THROUGH
  it and writes it with every address-book change; Massi never wrote it, so after a Massi address-book write the OEM showed the
  entries as "FFFFFFFFFFFFFF" / blank names (found by OEM Export of a Massi-built codeplug). Massi now reads it (list order) and
  writes 0…n-1 + 0xFF; the OEM export of the rebuilt codeplug shows the entries. (HW test #4 had no address-book edit.)
- **0x02600000 = contact index list** — Massi already rebuilds it on writes (struct harness checks it vs the OEM); not needed on read.
- **Tool ▸ Export CSV — IN PROGRESS** (`src/codeplug/anytone_csv.ts`): **23 of 25 files byte-identical** to the OEM's Export All
  of the real codeplug, of a Massi-built populated codeplug (scan lists with every Revert/Priority Select, RX group, offsets,
  address book, 2Tone/5Tone, status, DTMF M1/M2), of a channel probe (every channel label set: types, powers, DCS N/I, PTT ID,
  squelch, optional signal, Busy Lock vs TX Permit — A+D uses Busy Lock, Simplex TDMA = +0x21 b2, ex_emg_kind = +0x3B b5) and of
  the old hot-key probe (every mode/menu/call type/Digi Call Type, Quick Call objects, content rules). Channel.CSV includes the
  VFO rows 4001/4002. Only deviation: DTMFEncode — the OEM 3.06 export prints Mk with M1's digits cut to Mk's
  length (OEM bug; Massi writes the real digits). AES/ARC4 export header-only like the OEM (keys read from a radio are masked
  "xxxxxxxx" by the OEM). ✅ **Tool ▸ Export BUILT** (D878 + GD menu): section checklist → folder; real-app E2E on the fake radio wrote 23 CSVs + exp.lst all
  byte-identical to the OEM's Export All of the same codeplug. ✅ **APRS.CSV** (231 cols, header verbatim with its two OEM quoting
  bugs) = OEM on the real codeplug and on a synthetic one with every numeric APRS byte distinct; packet types POSITION…STATUS =
  +0xA8 bits 0–7, OTHER = +0xA9 b0 (binary probe); Receive Filter from 0x02501800 (now read, as the OEM does); Fixed Location
  Beacon / APRS TG / Call Type export as OEM constants 1/1/0 (no byte moves them). APRS import → encode reproduces the radio bytes
  on 3 codeplugs. ✅ **OptionalSetting.CSV** (177 cols, header verbatim): the OEM fills it only after its Optional Setting
  dialog has loaded (before that: 0s, and APRS "Fixed Location Beacon" = 1 instead of 0) — Massi exports the LOADED state. Column
  map from an 11-codeplug binary probe + calibration codeplug: raw General/ext bytes, hold/STE time ≥1, priority zones + startup
  channels +1, Ext_Opt1 = GPS imperial|knob|keypad|side-lock bits, Ext_Opt2 = last-heard|key-tone level, VFO-scan limits as VB
  Single, auto-repeater limits as Double, VoxHeadset also on when Remote Stun/Kill is set (OEM dialog), intro lines 14 / password 8
  chars; byte-identical on all 13 probe codeplugs; import restores the bytes (verify anchor). **Real-app E2E: all 25 files + exp.lst
  byte-identical to the OEM's (dialog-loaded) Export All.** Earlier remark kept for the record: — the OEM's OptionalSetting export writes 0 for most General fields (TOT/SQL/Step/Mic show 0 where the radio has 4/1/5/2)
  and its header quoting is corrupt (`=2`, `VcallRpheader"SateLocalKind`), so byte-matching it means copying OEM bugs.
  Channel No. = radio slot + 1 (OEM-proven with a gap image; members pointing at a deleted channel print '').
- ✅ **Tool ▸ Import BUILT** (`anytone_csv_import.ts`): folder of OEM .CSV files → every section found replaces the editor's
  (radio baseline unchanged; ⬆ Write sends them). Names resolved like the OEM format (Contact + TG ID, Radio ID / Scan List / RX
  Group names, members by name + RX/TX). export→import→export byte-identical on 5 real/probe codeplugs (+ verify anchor).
  Real-app E2E vs the OEM: same edited folder imported by both + written to the fake radio → contacts (new TG), radio IDs, new
  scan list, SMS, FM, roaming, status, GPS roaming, VFO A/B decode identical. Deliberate differences: the OEM import TRIMS names
  (" Kingman GMRS" → "Kingman GMRS", then it can't match that zone member and drops it) and rebuilds channel records from defaults
  (zeroes don't-care bytes); Massi keeps names exactly and keeps bytes the CSV doesn't carry. The OEM's "Import From File List"
  silently skipped Channel.CSV in that run (its single-file channel import works). HotKey_QuickCall / HotKey_HotKey / AlertTone import too
  (rows that still export identical keep the radio's raw bytes; edited rows parse — checked by edit→import→re-export). AES / ARC4
  files carry no keys (OEM masks them), nothing to import. GD CPS export format not yet compared (assumed = D878 3.06).
- **Tool menu (D878 OEM 3.06):** Aprs Information Manager (downloads received APRS packets from the radio — live tool), Import,
  Export (25-CSV set), Mode (CPS name/freq uniqueness + Blind Mode — CPS-side), eXtended (contact-list columns — CPS-side), Firmware
  and Icon Update, Boot Image, Default Channel Information ✅, Options (Annex: GPS/Bluetooth/500 Hours/APRS/Analog APRS — CPS-side,
  a write capture with GPS ticked changed no byte), Standby BK Picture1/2, Zone Hide Operation ✅, **Channel Talker Alias Operation ✅
  BUILT** (All Checked/All UNChecked → every channel's Send Talker Alias, +0x3B b4), export Data Conversion File, Satellite Data
  Update (GD menu = same minus Satellite Data Update). ✅ **Boot Image / Standby BK Picture1 / Standby BK Picture2 BUILT** (D878):
  160×128 RGB565 big-endian, pixel (x,y) at x*128+y; boot 0x02AC0000, BK1 0x02B00000, BK2 0x02B80000, 0xA000 bytes each. OEM
  read = 2560 sixteen-byte reads; OEM write = one write-only session, 2560 blocks ascending (fake-radio traces). Real-app E2E: Massi's
  write of the test picture = the OEM's BMP write block-for-block; Read round-trips. Open Image (resized to 160×128) / Open Bin /
  Save Bin like the OEM. GD-AT10G refused until its CPS addresses are checked. ✅ **GPS Satellite Data Update BUILT** (D878; the GD menu has none):
  `anytone_sat.ts` / `anytone_sat_tle.ts` — celestrak amateur.txt → the OEM's built-in table (lilacsat, iss, io-86, po-101, tevel-2/3/4/7/8,
  ao-27, ao-91, so-50 with their frequencies + CTCSS, every entry confirmed by loading it in the OEM), 11 slots × 0x200 at 0x02EC0000
  (name 8 chars + TLE fields as text, RX/TX u32 10 Hz, tone types + CTCSS indexes, APRS freq FFFFFFFF), written like the OEM (one
  write-only session, 0x1600 ascending). Real-app E2E: Massi's write of a 14-satellite file = the OEM's block-for-block. Not built:
  the OEM's "Http Download" (would make the app contact celestrak — owner's call), its Export/Load Data table files, DCS / ARM columns
  (not in its built-in table). Still missing: Aprs Information Manager, export Data Conversion File (Firmware and Icon Update
  deliberately not built). ⚠️ The write path's session-1 `readUnits` still reads whole 16 KB units (owner-approved, HW-proven erase-safe
pattern) — the OEM writes without reading.

## Anytone D878UVII+ / GD-AT10G — ✅ READY (1:1 for everything programmable)
Covers every channel field, the 143-field Optional-Settings schema, Scan Information (fixed this
session), zones, contacts, radio-IDs, group lists, DTMF/2-Tone/5-Tone, APRS, Talk-Alias, roaming,
FM, encryption (AES HW-proven). **Read + write byte-identical-verified on his real D878UV2 (fw V101).**
The diff workflow confirmed the codec is exact (Auto Power Off change landed on our `autoShutdown`@0x03).

**Only uncovered = 8 CPS-ONLY labels, documented not hidden:** Screen Direction, Auto Power On, RX Way
Select, Speaker Switch, Hand-Mic Key Brightness, Save Channel Parameter, TRF Enable, Scan Recovery Time.
These are (a) NOT in the radio's own menu (owner-confirmed), (b) NOT in qdmr's comprehensive map, and
(c) NOT recoverable from the provided OEM CPS files — checked exhaustively: `english.ini` has labels only;
`D878UVII.exe` is VB6 (offsets in compiled code, not in ASCII/UTF-16 strings); `Init/D868UVE_20.rdt` is
the CPS's own serialized format (not radio-flash layout, no field→offset table). So they are either
phantom/other-variant labels or CPS-only settings whose RADIO offset only the OEM Windows CPS can reveal
(change field → write radio → diff). Not blocking Ready; pin them if/when the OEM CPS writes one.

Historical gaps now CLOSED:
- **Scan Information screen** — NOW FULL: codec extended with priSelect@1, priCh1@2, priCh2@4, lookBackA@6,
  lookBackB@8, dropout@10, dwell@12, revert@14 (qdmr+dmrconfig agree, 192B record); priCh value 0=Current /
  0xFFFF=Off / else 1-based channel; UI un-hidden; load/save fixed (was dropping priorities). (scan_mode is
  NOT in the record — correctly omitted.)

Residual low-risk notes (do NOT block Ready; none is a missing programmable control his radio needs):
- **Channel Compander/BCL** — not in qdmr's D878 channel element; treated as not-a-real-D878-field unless a
  capture proves otherwise.
- **Contact friends/alert nibble** (rec[39]) — encoder writes the whole byte; his contacts are all CA=0x00 so
  no live impact; split the nibble when next touching the contact codec.
- **ARC4 channel-key path** (@0x3d) unverified vs qdmr; he uses AES (HW-proven), so unexercised.
- ~~GD-AT10G only: the 0x02501000-1fff ext-sector is not writable on the GD~~ — WRONG (2026-12-21): the GD CPS writes ext
  0x02501400–14FF itself; the hazard was the 16 KB erase unit. See the GD running-OEM audit above.

### OEM `.rdt` FILE import (added 2026-12-10)
The Open action for D878/GD-AT10G now imports the OEM CPS's own `.rdt` file (the CPS serialization
format — NOT the radio-flash layout; parser `src/codeplug/rdt.ts`, IPC `codeplug:openAnytoneRdt`).
This matters most on macOS where the Windows OEM CPS can't run. Reverse-engineered from
`Maximus Radioddity.rdt` and byte-validated vs the published GMRS table + his real CTCSS/DCS codes.
- **Record (variable):** `[0x30 header][name NUL-term, max 16][0x19 trailer]`; walk anchored on the
  longest clean run (⚠ a 16-char name has NO NUL — adding a phantom one drifts the walk).
- **Mapped & validated (139/139 ch):** index, rx freq (u32 LE ×10 @0x02), tx via offset mode
  (@0x06: 0 abs / 1 +off / 2 −off, amount u32 @0x07), analog/digital (@0x0b), CTCSS (@0x12 type +
  @0x13 idx) / DCS (code octal of @0x14), DMR color code (@0x28), encryption-key index (@0x2d),
  contact ref (@0x1c). Zones: `[name NUL][zone#][count][u16 members]`, members = channel indices
  (validated ⊆ channel set, which rejects the SMS/APRS/key text in the same file region).
- **NOT yet mapped (import gaps, honest):** per-channel power & bandwidth bytes (default High/25k),
  DMR time-slot, talkgroup/contact LIST + radio-ID LIST (contacts/radioIds return empty), APRS /
  roaming / prefab-SMS / AES-key material sections. The .rdt carries these but offsets aren't
  isolated — needs more samples or a second .rdt to diff.
- **WRITE to radio from a bare .rdt = intentionally NOT enabled.** The .rdt has no radio-slot
  baseline and its indices don't align to 0-based radio slots; `writeAnytone` overlays onto a
  radio-read baseline. So file-open is view/edit; Write button is disabled on file-open. Finishing
  write (from-scratch 64-byte record build + channel bitmap, or baseline re-index) MUST be
  HW-round-trip-validated before shipping — do NOT ship an unvalidated Anytone write.

## DM-32UV — ⚠️ gaps (audited vs CPS v1.60 label resource)
**FIXED this pass (codec was ready, UI was missing — a round-trip≠coverage miss):**
- ✅ Channel modal now has **Scramble + Compander** checkboxes, and **VOX** is wired to `dmVox` (was
  mis-wired to `dmEncryption`). Round-trip verified.
- ✅ Scan List now has **Priority CH 1/2 Type** (OEM [ScanPriorityType]: None/Current/Other). Round-trip verified.

**✅ HW-CAPTURED + ADDED this session (radio-menu + CPS-write diff on his DP570UV/048, each restored):**
- Optional>Digital: SMS Format, Name Data Format, Send TX Name, Name Display Priority (0x66/0x67).
- Optional>Alert Tone: ALL 9 (Radio Silent, Key Tone, SMS Alert, Private Call, Call End, Talk Permit, StartUp,
  Voice Prompt, Analog TX End=3-way) — the DERIVED map was WRONG on every one; see DM32_OFFSETS.md.
- Optional>Work Mode: Work Mode A/B (0x80 b1/b2), Main Channel (0x80 b5), Dual Watch Hang (block 0x44 @0x103, u16).
- Key Function: SK2/TK/P1/P2/P3 short+long (all 10 — 0x89-0x92, same DM_KEYFUNC enum).
- DTMF config: Side Tone, PTT-ID Pause, PTT-ID Up/Down Encode, Stun/Kill codes (block 0x06).
- Two-Tone config: First/Second/Lone Tone Duration, Interval, Polite Wait, Side Tone, Auto Reset (block 0x03).
- Five-Tone config: PTT-ID Pause (block 0x03 @0x73d).
- CONFIRMED pre-existing/validated via capture: Backlight Brightness, lockKeyMode, lockDelayTime.
- CONFIRMED does-not-exist on 048 fw: TX/RX Backlight Delay (= Light Time), Power On Interface, Allow Reset,
  Forbid Lock Key (CPS-only — not on the keypad).

**STILL TO CAPTURE (need more CPS-write diffs; some ambiguous, re-capture individually):**
- Two-Tone: Idle Ack. Five-Tone: First Delay (0x73e, scale TBD), Side Tone, BOT/EOT Encode ID. (CPS write smeared block-04 bits — re-capture one at a time.)
- APRS: APRS/Digital-APRS enable + Report Channel 1-8.
- DTMF Special Call table.
- ✅ **Two-Tone DECODE table — DONE 2026-12-01** (block 0x03 @0x41, 4 rows × 4 B [format, callType, reply, pad]).
  HW-captured row1 C-D/Select Call/Yes = 0x23/0x03/0x01. Decode Format = nibble-pair (firstTone<<4|secondTone),
  A=0 B=1 C=2 D=3, None=0xFF. ⚠ "Long A-D" = (X<<4)|X is a HYPOTHESIS — pending one confirm capture (set format=Long C → expect 0x22).
  Two-Tone config (A/B/C/D freq @0x37-0x3d, all timing) was already 1:1.
- ✅ **Man Down — DONE** (owner-confirmed: NO Angle/Delay screen in CPS v1.6; Man Down = assigning a key to "Man Down Alarm"
  = KeyFuncData 42, already in our key dropdowns). P1 Long key offset 0x8e HW-confirmed = 0x2a (42) 2026-12-01.
- ❌ **MDC1200 — STRUCK.** DM-32 CPS v1.6 has no MDC1200 contact/screen; its MDC-compatible signaling is **BDC1200**
  (analog signaling system, already captured @block-0x04 0xa20-0xa28). Not a separate gap.
- ✅ RX Group List: Contact Members — DONE 2026-12-01. Members = up to 32 × u24-LE DMR ID @rec+0x0c (block 0x0F),
  zero-terminated, name 11 B @+0x01. HW-captured (10-member group), parse→encode byte-identical, editor = dual-list + Up/Down.
- ✅ **Digital Emergency — HW-CONFIRMED + FIXED 2026-12-01.** All 8 editable offsets verified correct on his radio
  (Name/Alarm Type/Alarm Mode/Revert Ch/Retries/HOT MIC@0x10/Alarm Call@0x12/RX Dur@0x13); the "offset conflict" was the
  community spec being WRONG, not our code. FIXED: Alarm Mode enum was raw 0/1/2 but stored is index+1 (1/2/3) → would
  render blank. ✅ Auto Emergency Call checkbox ADDED (HW-captured: 0x11.b0). Screen now fully 1:1.
  (Minor: Revert Channel is a raw byte not a "Selected"/channel dropdown — functional.)
- ❌ **Channel "RX/TX Signaling System" + "APRS PTT Mode" — STRUCK (don't exist in CPS v1.6, owner-confirmed 2026-12-01).**
  The channel dialog has ONE "Signaling Type" (None/DTMF/Two Tone/Five Tone/BDC1200 — we have it) and ONE "APRS Report
  Mode" (Off/Digital/Analog — we have it). No separate RX/TX signaling, no APRS PTT Mode. FIXED: APRS Report Mode enum
  order was [Off/Analog/Digital] but HW shows Digital=1 → now [Off/Digital/Analog] (matches OEM resource).
  ✅ **Signaling Type offset FIXED 2026-12-01** (HW-confirmed 2 values: Two Tone=0x04, Five Tone=0x06). Real location =
  **rec+0x26 bits3-1, stored = index<<1** (NOT our old 0x27 b3-0). The old code also CORRUPTED 0x27 b3-0 (real data) on
  every write — now preserved. ✅ Channel **APRS Report Channel** BUILT (HW: ch16 set to 8 → rec+0x20 = 7; stored
  0-indexed, dropdown 1-8). Channel dialog now fully covered.
- ✅ **Roaming — already 1:1** (audit 2026-12-01): OEM DM-32 Roaming = Roaming Channel (Name/RX/TX/Color Code/Time Slot)
  + Roaming Zone (Name + Channel Members). Both built. "Auto Roaming/Zone/Timer" was an Anytone feature, NOT DM-32. Struck.
- ✅ **Lone Work, Analog Contacts — covered** (audit): Lone Work = En/Response/Reminder/Work Mode/Alert Tone; Analog
  Contacts = Name/ID. RecordList (recording log) is removed on 048 firmware — N/A.

**DM-32 coverage audit vs the 173-section OEM resource: every major screen now 1:1. All 3 remaining items resolved 2026-12-01:**
1. ✅ Five-Tone First Delay — HW-confirmed = byte 0x73e × 10 ms (2550→0xFF), SHIPPED. First Delay + Side Tone are a
   coupled pair on this byte (ST off→FD/10; ST on→0x02, FD locked 10). ⚠ BOTH are firmware-LOCKED in the OEM CPS on 048
   (Side Tone checked by default; edits revert on reopen) — so no separate Side Tone control is built (it couldn't
   persist). Same 048-locked pattern as Backlight Delay etc.
2. ✅ Two-Tone Decode "Long A-D" — HW-CONFIRMED: Long X = (tone<<4)|0x0F (Long C = 0x2F). Enum fixed.
3. ✅ Digital Emergency Revert Channel — now a "Selected + channel names" dropdown (new `chref` record-field kind).

**→ DM-32 is now fully 1:1 vs the OEM CPS v1.60 for his 048 firmware** (phantom/locked fields documented, not faked).

**Tier 4 — entire screens absent (need HW capture):** Digital APRS block. (Two-Tone Decode ✅ built; Man Down ✅ = key-only;
BDC1200 captured; Analog Emergency absent; Bluetooth/MDC1200 struck.)
- ❌ **Bluetooth — STRUCK (does not exist).** DM-32UV has no Bluetooth hardware; no Bluetooth tab in CPS v1.6 (owner-confirmed 2026-12-01). Not a gap.
- ⚠️ Analog Emergency System: `[AnalogEmergency]` is label-defined in the CPS resource but owner confirms it is NOT exposed in his CPS UI (048 fw) — Digital Emergency only. Treat as absent unless a future CPS shows it.
**Tier 5 — low value:** Address Book extended columns (City/Province/Country/Remark/Alert), Menu-visibility byte-verify.

## HD2 V3 — 2026-12-19 AUDIT against the REAL RetevisCps 1.4.7 UI (supersedes the "fully 1:1" claim below)
Ground truth: the OEM .NET/Blazor CPS hosted headless (real UI, factory codeplug) → `oem_capture/` text + screenshots, plus the
decompiled `RetevisCps.Pages.HD2/*` + `HD2_*` ByteField models (scratchpad only). The v1.0.3 "HD2 V3 fully 1:1" claim was
**wrong** — the audit found ~420 row-level gaps. Card = **Beta** again.

**Fixed this session (driven in the built app with his real V3 codeplug, 0 errors):**
- **BLOCKER:** the V3 One Touch Call screen (`#view-onetouch`) had been deleted by a MOTOTRBO commit (b42aabf, shipped in
  v1.0.6–v1.0.15) — `renderOneTouch()` threw on every V3 Read/Open and skipped the rest of `populate()` (scans, alarms, DTMF,
  VFO scan, FM, encryption, Model Information, Basic Settings never filled; Save never enabled). Restored.
- **Wrong value→label tables (the editor showed/wrote the wrong meaning)** — all now from the decompiled OEM lists:
  Band Width (code 3 = **25KHz**, 1 = 12.5KHz — was labelled the reverse), TX Power Extra Low/Low/Middle/High (was
  Low/Mid/High/Turbo), TOT ×15 s (was ×5), Vox Level stored 0–8 shown 1–9, Talkaround 1/2 swapped, TX Admit 1/2 swapped,
  VFO Step list, Tx Interval off by 10 s, Encryption Type list, DMR Mode label, **Time Format** (the "12-hour" checkbox wrote
  the OEM's 24H) → 12H/24H dropdown. Key Setting lists = OEM SkList1/2 order + names; "Alarm" only on the Top Key.
- Render-up-front (all V3 settings screens show their OEM option lists before a Read); OEM nav tree; OEM menus
  (File{Connect, Open, Save, Save as, Exit} · Operation{Read, Write, Communication Port, Firmware} · Language · About — MassiOS
  boot image / chime / patcher live on the Firmware screen); Model Information (4 OEM boxes); FreqSet (3 IARU checkboxes →
  Settings.Region byte 90, which the codec did not read before; OEM preset tables); Basic Settings (OEM 5 groups, two-column
  OEM rows, OEM option text/values, password boxes with eye toggle, digits only); Key Setting labels; Channel Edit (OEM
  dialog: row pairs, only the active Digital/Analog section, **added Optional Signal / DTMF System / Tx Permission**,
  Emergency System / Encryption Key / Rx Group as OEM dropdowns, encryption greying, OEM flat tone list incl. 62.5/D645);
  Channel List columns; VFO SCAN; DTMF Settings (OEM lists incl. Stun Type, code filters, max lengths); FM List (fixed 33-row
  grid VFO + 1–32, Work Channel dropdown); Priority Contacts (OEM headers + sort buttons, no Load button); Quick Text;
  Radio ID List; Alarm Settings (OEM column order, labels, Revert Channel dropdown, Siren greying); Encryption (OEM 4 tabs,
  16 fixed-length keys; Alias column kept at the owner's request).

**Closed in the "finish the gaps" pass (2026-12-19, all driven by real clicks in the built app on his real V3 codeplug,
0 page errors; `npm run verify` ALL PASS):**
1. OEM list-screen conventions — Zone, Scan Channel List, DTMF List (one 19-column inline grid), Rx Group List, Quick Text,
   Radio ID List, Alarm Settings, Priority Contacts now use the OEM Add / Export / Import + per-row ✎ 🗑 grids with inline
   editing and the OEM caps; member editing = OEM checkbox dialogs (`Channel List`, `Scan Channel List`, `RX Group Members`,
   Group-Call contacts only, cap 64).
2. Scan `Enable Scan List` = settings byte 93 (and FreqSet Region = byte 90): parsed, written, verify-anchored (only those
   bytes move; no-op parse→apply byte-identical on his real codeplug).
3. **Channel List = the OEM fixed-slot grid**: rows VFOA, VFOB, 1…3000; OEM toolbar Export · Import · Up · Down · Insert ·
   Insert Copy · Delete · Delete & Up; Ctrl+C / Ctrl+V; click a row → inline editors (Band Width + tones greyed for Digital,
   Channel Name greyed on VFO rows); typing an Rx Freq into an empty slot creates the channel with the OEM defaults
   (Digital, High, 12.5KHz, OFF, `CH-N`); clearing it = Delete. Every op re-points zone / scan (members, TX, priority) /
   Band A-B / alarm-revert references exactly like the OEM's `HD2_ChannelComm` (Delete blanks in place + ClearChannelReferences;
   Delete & Up / Insert / Up / Down renumber). VFOA/VFOB open Channel Edit with Channel Name greyed + `VFO Step Freq` shown.
4. One Touch Call: `NO.` header, OEM per-cell option gating, the OEM OnChange cascades + OnInitialized normalisation, Call
   List = Priority dropdown or a 1-based address-book index box (≤ 6 digits, 1..500000) by list type, `Quick Text<n>` labels.
5. Address Book: OEM button order (Read Contacts · Export · Import · Write Contacts), no Add/Delete, Reading/Writing password
   prompts end-to-end (handshake op byte + 8 ASCII password bytes; reply byte 20 == 1 = rejected; verify-anchored).
6. FreqSet: Region 2 shows the OEM's `(222-225)` note beside TX(A-Freq) (display-only — the OEM writes no 222 MHz range).
7. Remote Kill / Remote Wake Contact = None + Private-Call priority contacts only, label = alias.

**Data bugs found + fixed in the same pass (these were live in v1.0.15):**
- **Channel block holes were mis-read.** The OEM list format is count = programmed channels, `index[k]` = ChNum, record at
  6002 + ChNum×64 (`ByteFieldHelper.ToValidByteArrayFromList`). Massi read the first `count` record slots in order and ignored
  the index, so any codeplug with a gap (the OEM's Delete makes gaps) lost channels past the gap; Massi's writer always packed
  densely. `parseChannels`/`writeChannelData` are now slot-addressed (verify: sparse 1,2,5 round-trip; real codeplug no-op
  byte-identical).
- **V3 Delete / Up / Down never updated zone or scan references** (zones kept pointing at the old channel numbers). Fixed by (3).
- **VFOA/VFOB (block type 9 @201444) were never read or shown.** Added to the read, parsed (`parseVfoChannels`), written only
  when edited and only onto a block that was actually read (verify: real block re-encodes byte-identical; unread 0xff → never written).
- **Renderer init crash:** `const isV3 = () => …` was called by an init-time render (Address Book) before its line ran, so
  module init aborted and File ▸ Open did nothing. Now a hoisted function, and the verify VM guard fails on ANY init-time
  throw, not just `Buffer`.

**✅ HARDWARE PROOF (2026-12-20, his V3, 199 channels, MassiOS 32-ch zones):** full backup read → in the real Massi app:
Insert at slot 198 + VFO-A 145.325→145.350 → Write → independent re-read. Exactly the expected change and nothing else:
slot 198 empty, Pinal Peak/G 199, Mesa 200, all 199 records intact; every zone lists the same channel NAMES (Digit Repeater
197,198,199 → 197,199,200); Band B Specify Channel 197→198 (still Pinal Peak/G); scan/alarm unchanged; VFO-A only rx/tx moved.
Bytes changed: settings 1, zones 2, channels 132, VFO 4, elsewhere 0. **The OEM RetevisCps read the result cleanly** (owner),
which also proves the radio accepts a slot list with a hole. Restored with `dist/hd2write.mjs` (now also restores `chData` +
`vfoChData`) → re-read **byte-identical** to the backup.

**🔬 OEM-AS-ORACLE for the V3 (2026-12-20): the real RetevisCps 1.4.7 now runs NATIVELY on macOS** (`~/massi-config/v3host`:
the .NET single-file bundle extracted → 32-bit/R2R flags stripped → a Blazor-Server host serves the OEM's own Blazor UI to a
browser; `RJCP.SerialPortStream` replaced by a System.IO.Ports shim that also logs every byte). It read his V3 cleanly
(read-only frames only). Two oracles: (1) the OEM UI's own channel grid, (2) the OEM parser `HD2ReadUtil.GetDataByReadBytes`
run headless on Massi's 1,065,300-byte read (`v3host/oracle`) → `tools/v3oracle_cmp.mts` compares **301 fields across all 21
sections**. Bugs it found, all fixed + `npm run verify` anchors:
- **TX Power showed one level low and an edit wrote the wrong level.** OEM: level = `OneHalfPower(byte30 b0) ? Extra Low :
  ChPower(byte15 b2-3) + 1` (stored 0/1/2 = Low/Middle/High); write = Extra Low sets only the 0.5W bit. 201/201 rows match.
- **Every CTCSS/DCS tone was mis-decoded** (Massi read the u16 little-endian; OEM ByteField(…, false) = big-endian:
  `54 30` = 107.2, `90 59` = D131N). Same for the 24-bit **TX Contact / GPS / Stun / Wake-up contacts** (bytes 39/52/56/59).
- **DTMF list sat on top of DTMF Setting** (OEM ByteModel: items start +82, 190 bytes; Massi used +10 / 208 → a DTMF-list edit
  would have overwritten DTMF Setting).
- **FM List shifted one row + bound the wrong field**: the OEM list is slot-addressed (index = row, row 0 = "VFO"); the OEM page
  has no VFO-frequency input (Massi's VFO row edited the hidden FMSetting VFOFreq).
- **Encryption**: OEM page = No. | Key Value (Massi's extra Alias column stays — owner's decision); shows the first N hex digits of the 32 key
  bytes (empty = FFFF…); edits pad LEFT with '0' to the width; write = key bytes + 0x00 fill, length byte = digits (Normal) /
  bytes (ARC4/AES). Added the OEM Export/Import (one "Key Value" column CSV, <Tab>_yyyyMMdd_HHmmss.csv).
- Grid: digital rows show the tone greyed (OEM), not blank.
After the fixes: OEM parser vs Massi = 0 mismatches except zones — his radio runs **MassiOS 32-ch zones**, which the stock OEM
parser cannot read (Massi auto-detects; zones stay HW-proven by the 12-20 insert/restore test).

**Screen-by-screen audit vs the RUNNING OEM (2026-12-20):** both apps read his V3; every OEM page (19 leaves — the trees match
node-for-node) was captured side by side, and each page's control-bound OEM fields (`X = __value` in the decompiled page) were
checked against Massi's controls (Basic Settings 50/50 bound fields, no extras; Channel Edit all bound fields). Fixed on the way:
- **FM settings never reached the screen** — `radio:read` / Open / New returned no `fmSetting`, so FM / Radio DW / Work Mode
  showed defaults and FM-setting edits were silently never written. Now returned; Work Channel blank when no preset rows (OEM).
- Encryption gained the OEM **Export / Import** (CSV "Key Value", first N slots replaced, non-hex rejects the import).
- VFO SCAN frequencies = OEM whole-MHz fields (digits only, max 3; VHF 136–225 / UHF 400–520; start < stop else kept).
Specify Zone/Channel A/B = OEM semantics (zone index / 4095 All, channel = global ChNum) — the OEM itself mislabels them on his
radio only because it can't parse MassiOS zones.

**✅ HW WRITE PROOF read back by the OEM (2026-12-20, owner-approved):** in the real Massi app (`~/massi-config/tools/v3_writeproof.cjs`):
ch2 power Low→Middle + RX tone 107.2→100.0, ch16 TX contact → 12, FM row 1 = 88.5, DTMF entry 1 name TEST, Normal key 1 = 1234 →
Write. The OEM RetevisCps then read the radio cleanly and showed every edit; the OEM parser diff before/after = exactly those 11
fields, raw diff = 53 bytes in exactly the 4 edited blocks (channels 5, encryption 33, FM 11, DTMF 4). Restored with
`dist/hd2write.mjs` (now also restores fmData/dtmfData; rebuild it with esbuild — `npm run build` does not) → re-read
**byte-identical** to the backup. The read-back caught one more bug: **the TX-contact flag (byte 39 bit 4 = bit20) is INVERTED** —
set means **None** (OEM: `TxContactType = IsValidTxContact ? 255 : type`; write `IsValidTxContact = type == 255`). Massi showed
channels with a contact as "None" and would have written the opposite. Fixed in the codec + verify anchors.

**✅ V3 card = READY (owner decision 2026-12-20)** after the running-OEM audit + OEM-read HW write proof above.
Remaining owner item (not a gap in what the OEM normally shows):
- FreqSet `Full Range (unlock)` — the OEM hides it behind a Ctrl + `PassWord` dialog; Massi removed the button. Owner decision.

## DM-32UV — RUNNING-OEM AUDIT (2026-12-20, CPS DMR Radio V1.45 under Wine on his radio)
OEM runs in `~/.wine-dm32` (COM1 = the CH340 cable; the CPS enumerates ports from HKLM\HARDWARE\DEVICEMAP\SERIALCOMM, which Wine
leaves empty → `~/massi-config/wine-serial/regserial.exe` creates the volatile entry; `tools/dm32_oem_read.sh` = launch + Read;
`wine-serial/closedlg.exe` cancels OEM modal pages). The OEM Read is read-only (PSEARCH/PASSSTA/SYSINFO/V-frames/PROGRAM + 200
page-id probes + 76 full-page `R` reads). **Massi reads all 76 OEM pages byte-identical** (`tools/dm32cmp_oem.mts --radio`).
Fixed so far:
- **Nav tree = the OEM tree** (DMR Radio ▸ Public · Digital · Analog with OEM labels/order) — was the generic Basic/Channels/… tree.
- **Contact call type was read from the wrong byte**: real = byte 0x14 − 3 (3 Private / 4 Group / 5 All); Massi read byte 0x10
  (always 0) so EVERY talk group showed "Private Call" and an edit never changed the type. Proven with an OEM-saved .data.
- Encryption Key Value shows all 64 hex digits like the OEM (was trailing-zero-trimmed → "A0" / blank).
- **Option Feature + Key Setting = the OEM dialogs' own labels/option lists** (`src/codeplug/dm32_oemopts.ts`, GENERATED by
  `tools/dm32_genopts.mts` from `wine-serial/dumpdlg.exe` dumps of the running OEM dialogs — every combo's items + selected index,
  every checkbox, hidden flags; values proven per field against this radio). `tools/dm32_dlgcmp.mts`: **132/132 controls match**.
  Added the 3 OEM controls Massi lacked, offsets from OEM-saved-file diffs (`wine-serial/setctl.exe` sets a control, File▸Save,
  cmp): Power On Interface = 0x00, Allow Reset = 0x1D b0, SMS Fomat = 0x65 b1-2. **Record Type fixed: 0x45 b1-2** (Massi read
  0x43 b2-3). Massi's "SMS Format" (0x66) was really **Remote Monitor Time**. OEM-hidden controls (Analog TX End Tone, Distance/
  Speed Unit, TK/P3 keys) are kept in the codec but no longer shown; key-function lists drop the OEM-hidden Call / Analog Scramble.
- DTMF / Two Tone / Five Tone / BDC1200 settings: values already matched the OEM; their labels, option lists (e.g. PTT ID Pause
  "Off", Two Tone 0.0–… s) and checkbox-vs-dropdown now come from the same generated OEM dialog dumps (45 more controls).
- Channel/VFO editor lists = the OEM channel dialog (Middle; 12.5KHz/25KHz; APRS Off/Digital; PTT ID OFF/BOT/EOT/BOTH; CTC/DCS
  "None"; digital TX Admit = Always/Channel Idle/Color Code Idle). **RX Squelch Mode** = rec 0x26 b4-5 with the OEM's 4 options
  (file-diff proven) — Massi offered 6 invented ones. Channel grid = OEM columns/order/labels + OEM toolbar (Add/Delete/Insert/Up/
  Down/Import/Export). **Fixed a data bug: DM-32 Delete/Up/Down/Duplicate shifted channel numbers without updating zone/scan
  members** (they reference channel numbers) — `dm32ChannelOp` now re-maps by channel identity; Insert = OEM blank-at-selection.
- **VFO A/B TX Contact was never decoded** — it lives in the talk-group link table slots 4093/4094 (block 0x43 @0xFFA/@0xFFC;
  OEM shows "Arizona - 10 Min" = id 1, Massi showed none). Now read + written. Nav VFO A/B opens the VFO dialog directly (OEM).
- Roaming Zone page gained the OEM side panel: Auto Roaming (0x65+0x01), Roaming Timer[min] (+0x02 = minutes), Roaming Zone
  (+0x03 = zone number) — offsets from OEM-saved-file diffs.
- **Talk-group lookup index (block 0x0B) was never maintained.** The radio keeps N, #Group, a free-slot bitmap and two sorted
  lists of (slot+1)|(type<<12) — by name @0x100 and by DMR ID @0x740. Massi now rebuilds it on every talk-group write;
  the builder reproduces his radio's index AND an OEM Delete-All+Import rebuild byte-for-byte. Reads honor the bitmap (the
  OEM's Import leaves stale names in freed slots). Delete = OEM (slot blanked FF/ID 0, links cleared, RX-group membership
  dropped); new talk groups take the lowest free slot.
- **Channel/VFO TX-contact links were mapped by list position, not storage slot** — wrong for any talk group stored after an
  empty slot (his radio has empty slots 7/8 → Parrot, Tac310, …). Now mapped by slot both ways.
- Talk Groups page = OEM (No.|Name|TG/DMR ID|Call Type, sorted by name, Add/Delete/Delete All/Import/Export, OEM CSV format,
  All Call → ID 16777215). File page 27 = block 0x0B added to the `.data` layout.
- **CSV Contacts = the radio's DMR address book (built 2026-12-20).** Massi used to show the talk groups there; the OEM page
  is a separate DB with its own Read/Write. Format from ONE real OEM write to his radio + an OEM write of 60 contacts into a
  **fake radio** (`~/massi-config/tools/dm32_fakeradio.py`: a pty on Wine COM1 replaying the radio's recorded handshake replies,
  ACKing `W` and saving each page — lets the OEM write anything without touching the radio). Base = V-frame 0x0F (0x278000),
  capacity = V-frame 0x10 (150000). Page 0 = [u32 count][12×00] + 44 × 92-byte records; pages 1.. = 44 records from 0; record =
  name 16 (00-pad) · ID u32 LE · repeater 8 · city/province/country/remark 16 each (text+NUL+FF fill, empty = all FF); page
  buffers zeroed. OEM CSV file = `No.,ID,Repeater,Name,City,Province,Country,Remark,Type,Alert Call` (CRLF). Massi's page =
  OEM columns + Add/Delete/Delete All/Read/Write/Import/Export, always ≥1 row ("Contacts 1" like the OEM).
  `src/codeplug/dm32_csvdb.ts` + `DM32Session.readCsvDb/writeCsvDb` (raw writes refused outside the DB region). Encoder = the
  OEM's 60-contact pages **0 byte diffs**; Massi's write over the fake radio = **byte-identical to the OEM's on the wire**;
  Read from the real radio works; Massi's write to the real radio then read by the OEM: exact (owner-approved, restored after).
- **HW write proof (owner-approved, 2026-12-20):** backup (201 pages) → in the real Massi app: Group Call Tone on, talk group
  Southwest Group→Private, new talk group MASSI TEST (12345) as ch17's TX Contact → Write = 4 pages (settings 0x20 b4, link
  block 0x42, TG index 0x0B, contacts 0x44). **The OEM then read the radio clean and showed exactly those changes**: Option
  Feature 220/221 controls unchanged + Group Call Tone checked; Talk Groups list with MASSI TEST sorted in and Southwest =
  Private Call; channel 17 TX Contact = MASSI TEST (16/18 untouched). Restored from the backup → **re-read byte-identical,
  201/201 pages** (`tools/dm32_backup.mts`, `tools/dm32_restore.mts`, `tools/dm32_writeproof.cjs`).
- **⚠ STRUCTURAL WRITE BUG CLASS — FIXED (2026-12-20).** Massi never wrote any list's count: channels (u16 @ block 0x12),
  zones (0x5C[0]), scan lists (0x11[0]), radio IDs (0x67[0]), quick text (0x0A[0]), RX groups (0x0F[0..3] = a packed used-slot
  BITMAP, not a count — the reader also treated it as a count), roaming channels (0x66 @0xFF0), analog contacts (0x06 @0x1FF);
  and it paired records with the baseline by POSITION, so after a Delete the next channel's undecoded bytes and TX-link flags
  landed on the wrong record. Add/Delete in Massi therefore never reached the radio correctly. Fix = `writeDM32List` in
  src/main/dm32.ts: the OEM's own semantics, captured by doing Add/Delete in the running OEM and diffing its saved files —
  count/bitmap, packed records, Add patches fields onto the tail slot, Delete re-writes each moved record's FIELDS into the slot
  (Quick Text copies whole records), vacated slot = the list's blank record (channels: name FF only; scan: name FF + hang 1;
  radio ID: 000000+FF×12+00; RX: 00+FF×11+0…; encrypt: 00+FF…, ID = row number; emergency/analog contacts/roam ch: all FF).
  Renderer items carry `_src` (original slot) so every decoded field comes from its own record. Proof:
  `~/massi-config/tools/dm32_struct_harness.mts` — **31 OEM before/after file pairs, all byte-identical** (Add ×2 + Delete for
  every list incl. channels with zone/scan renumbering). Two documented deviations: the OEM's scan Delete leaves each moved
  list's Designated Tx (0x0F) in the old slot (an OEM bug — Massi moves it), and unused zone-member slots hold OEM memory
  leftovers (radio reads only `count`). End-to-end: real Massi app on an OEM-saved .data (no radio) — delete zone/scan/channel,
  add zone/ID/text/RX/emergency/roam ch, dialog edits, Current Zone A → saved → **the OEM opened Massi's file and showed every
  change** (`tools/dm32_struct_ui.cjs`). OEM maxima measured: 4000 ch, 250 zones, 32 scans, 64 IDs, 32 RX groups, 20 quick
  texts (Massi said 50), 150 roam ch, 64 roam zones, 8 emergency, 32 encrypt, 64 analog contacts.
- **Scan record = the OEM dialog** (file diffs): 0x0B count incl. "Current Channel", 0x0C CTC b1-0 + TX mode **b5-4** (Massi
  wrote b3-2), 0x0D hang (index+1), 0x0E priority types, **0x0F Designated Tx / 0x11 / 0x13 Priority 1/2** (Massi had 0x0F and
  0x11 swapped), 0x15 sweep b7-2 + talkback b1. Scan page = OEM grid + "Scan Information" dialog.
- **List pages = OEM** (grid columns, Add/Delete/Insert/Up/Down/Import/Export, OEM dialogs with Previous/Next, OEM CSV formats,
  OEM Add defaults "<prefix> N"): Zone (+ Current Zone/Channel A/B panel = block 0x5C [1]/[3]/[5]/[7] — was missing), Scan,
  DMR ID, Quick Text, RX Group, Digital Emergency (dialog with the OEM's exact enable rules per Alarm Type × Mode; Retries 1-15,
  HOT MIC/RX 10-120 s), Digital Encrypt, Analog Contacts, Roaming Zone, Roaming Channel. References re-map by identity on every
  structural op (zone/scan members, priority/designated, emergency revert, zone header, scan/RX/emergency/encrypt/radio-ID refs
  in channels, roam-zone members, one-key SMS).
- CSV Contacts write to the REAL radio: done (owner OK) — OEM read Massi's 2 contacts exactly; restored byte-identical.
- **Structural write to the REAL radio: done (owner OK, 2026-12-21).** Massi read the DM-32, then through its OEM list pages:
  deleted a zone + a scan list + channel 2 (all references renumbered), added a zone / DMR ID / quick text / RX group /
  emergency / roam channel, dialog-edited scan "Net" + emergency 1, added the new roam channel to roam zone 1, changed Current
  Zone A, and wrote 13 pages. The OEM CPS then read the radio: **every one of the 13 written blocks equals Massi's build and
  all 76 blocks in the OEM file equal (pre-test radio + Massi's edits)**. Restored → re-read byte-identical (201 pages).
  Tools: `~/massi-config/tools/dm32_struct_live.cjs` (live run), `dm32_struct_cap_{live,off}.cjs` (payload capture, write
  intercepted). Note: compare OEM `.data` files to radio pages by block id (byte 0xFFF), not by address — the file page order
  differs from the radio's. The 2026-12-20 "clean" OEM file is NOT a perfect copy of the radio (scan block byte 0x17 differs) —
  use a fresh `dm32_backup.mts` as the baseline for any HW comparison.
- **DTMF Special Call "Other Side Code"** (calibration block 0x02 @0xFE8): shown READ-ONLY; Massi never writes block 0x02
  (owner question asked 2026-12-21; kept read-only until the owner explicitly allows rewriting that page).
- **Second screen-by-screen pass (2026-12-20) — every OEM page compared side by side (OEM dumpdlg + screenshots vs Massi):**
  - **Channel data bug fixed:** Encryption = 0x1F b6 and Private Confirm = 0x1D b7 (Massi had them swapped — 4 EN-BUS channels
    showed encryption OFF). Found by the channel CSV comparison, proved by OEM checkbox diffs.
  - Channel CSV Import/Export = the OEM's 40-column format: Massi's export of a file == the OEM's export of the same file,
    **byte-identical (256 channels)**; Import→Export round-trips byte-identical. All 10 list CSV exports (Zone, Scan, Roaming
    Zone/Channel, DMR ID, RX Group, Emergency, Encrypt, Quick Text, Analog Contacts) byte-identical to the OEM's (the OEM's Scan
    export blanks a priority channel until its dialog has been opened once — after that it matches Massi exactly).
  - Radio Information = the radio's info block: read-only 'G' query (the OEM sends it before PROGRAM; file page 4) — Serial
    @0x30, Hardware @0x40 ("6" on his radio — real data, not an ACK byte as previously guessed), Firmware @0x50.
  - One Key Operation = OEM grids + option lists + dependent cells + greying (probed cell by cell on the running OEM); digital
    Call Object = 1-based position in the name-sorted talk-group list (u16), re-pointed by identity when talk groups change.
  - APRS: OEM dropdowns (Scheduled Send = index Off/30…7200, Repeater Active Delay = index Off/100…1000, Report Channel 1-8 =
    channel number / Current Channel), APRS + Digital APRS boxes, lat/lon in the OEM text format (%09.6f).
  - Digital Emergency: Revert Channel = channel NUMBER (confirmed by the OEM opening a Massi file); CSV "Retransmission" = a
    hidden OEM field at +0x0F (default 5), not Retries Number.
  - Five Tone Special Call = 32 rows (was 8; rows 9-32 exist on his radio), digit-string fields; DTMF Encode = fixed 16 rows;
    BDC1200 checkboxes + zero-padded Personal/Group ID + OEM column order; OEM field order and group boxes (PTT ID Start(BOT) /
    End(EOT), APRS / Digital APRS) on DTMF / Two Tone / Five Tone / BDC1200; settings screens render up front (static schema).
  - Not exposed, by evidence: Five Tone "Side Tone" (OEM bug — it has no storage and overwrites the First Delay byte 0x73E);
    Scramble / Analog & Digital APRS PTT Mode (hidden in the OEM channel dialog on this model; CSV carries the stored value).
Open — owner decision: **DTMF ▸ Special Call ▸ Other Side Code lives in block 0x02 (the calibration page) @0xFE8** — Massi shows
it read-only and never writes block 0x02 (hard safety rule). Writing it would mean rewriting the calibration page.

## HD2 V3 — ⚠️ Beta: ONE capture-blocked field (audited vs the REAL V3 CPS, 2026-12-01)
Audited field-by-field + screen-by-screen against the **actual Ailunce HD2 V3 CPS** (RETEVIS CPS, fw V3.1.9 —
27 screenshots `IMG_0205-0231`, every page + the full Basic Settings scroll + the Channel Edit dialog). All 13
OEM nav pages + both Scan sub-pages + DTMF sub-pages exist here. Channel editor = 1:1 (Common + Digital + GPS;
analog shares the one dialog). **Basic Settings REBUILT to the OEM's exact 5 sections + 50 fields** (Common
Settings / Band & Display / Audio & Signaling / Power & Battery / Security & Safety) — this closed the two-way
divergence below.

**Closed 2026-12-01:**
- **Removed 9 speculative Basic-Settings controls** the OEM CPS never binds (rule: don't expose struct-only
  fields): VOX threshold, AGC, Smart volume, Battery %, Auto-shutdown, Low-battery reminder, Battery report,
  Long-press time, global Scan mode. Codec still parses+encodes all 9 → writes stay byte-identical (radio keeps
  its values); they just have no misleading control.
- **Relabeled + regrouped** every remaining field to the OEM's wording/sections (Radio ID/Radio Name, Menu
  Timeout Setting[s], BT Switch, Call in Light, Voice Broadcast, CTC Tail Elimination, Tail Elimination Switch,
  Lone Worker Reminder/Response Time, Reading/Writing/PowerOn Password, etc.).

**Private/Group Call Hangup Time — CLOSED 2026-12-01 (HW capture).** It was NOT in settingData; it lives in
the **dmrBasic** block = `groupCallHang` (blob 205336, u16LE), stored **raw = seconds×10** (HW-proven via
capture-diff on his radio: baseline 5s=50, set-to-10s=100). The OEM's single control writes only
`groupCallHang`, not `privateCallHang` (stays 0). Wired into Basic Settings ▸ Audio & Signaling as a dropdown
(Off / 1s–10s, option values = raw bytes) routed through the existing dmrBasic write path; the orphaned, buggy
(`×10`-scaled) "DMR Basic" screen was removed. HW round-trip verified (wrote 70→read 70, other dmrBasic fields
preserved), radio restored to baseline (0-diff). Capture tooling: `dist/hd2read.mjs` / `dist/hd2write.mjs`
(standalone RDTP read/write) + `~/massi-config/cap/hd2_base.bin` baseline. **"Off" = raw 0 is now HW-CONFIRMED** (set Off in OEM CPS →
groupCallHang read back 0; radio restored 0-diff). Full mapping proven: Off=0, 1s=10 … 10s=100.

**List-screen sweep (2026-12-01).** Basic Settings, Channel Edit, Key Setting, DTMF Settings all 1:1. Of the 3
discrepancies found, 2 are CLOSED; 1 (One Touch Call Type) needs a capture:
1. ✅ **One Touch Call — REWORKED & verified (2026-12-01).** Codec remapped to the HW-verified bytes (b0=Call
   Mode Digital/None, b1=Call Type Voice Call/Quick Text/None, b3-5=Call List, b6=Call List Type Priority/Local/
   None, b2=Quick Text idx); UI now shows the OEM's 5 columns with correct option lists. Round-trips
   byte-identical on the real capture (`dist/ot_rt.mjs` on `hd2_ot3.bin` = YES). **Quick Text index encoding
   HW-CONFIRMED 0-based** (capture hd2_qt2: QuickText1/2/3 → b2 = 0/1/2) — matches our dropdown (value=list
   index), no change needed. One Touch fully 1:1, no caveats.
   History of how it was mapped:
1. ~~**One Touch Call — our codec is MIS-MAPPED (OPEN, needs rework + 1 confirm capture).**~~ HW capture
   (2026-12-01, `hd2_ot2.bin`) + OEM photos (`IMG_0233-0239`) revealed the REAL OEM One Touch page and that our
   codec/labels are wrong. The 8-byte record (base `OFF.oneTouch+2+6*2` = 636794, stride 8):
   | byte | field | encoding (HW-observed) |
   |---|---|---|
   | b0 | **Call Mode** | Digital=0x00, None/empty=0xff |
   | b1 | Call List Type **or** Call Type | None=ff; set→0x00 (row Priority+VoiceCall) / 0x01 (row Local+QuickText) |
   | b2 | reserved? | 0x00 empty → 0xff when configured |
   | b3-5 | **Call List** (contact index, u24) | 0-based; 0xffffff=none |
   | b6 | the OTHER of Call List Type / Call Type | same 00/01/ff pattern as b1 |
   | b7 | **Quick Text** index? | 0xff=None (QuickText1..N when Call Type=Quick Text) |
   Real OEM option lists (from photos): **Call Mode** = None/Digital · **Call List Type** = None/Priority/Local ·
   **Call Type** = None/**Voice Call**/**Quick Text** (NOT a DMR Group/Private/All!) · **Quick Text** =
   None/QuickText1…N (enabled only when Call Type=Quick Text). Our code's `OT_TYPES=[Call,Message,DTMF]` and
   `OT_CONTACT_TYPES=[Priority,Address Book]` are WRONG, there's no Call Type field, and the separate "enabled"
   checkbox should fold into Call Mode=None. **Blocker:** b1 vs b6 — in the capture both flipped 0→1 together
   (Call List Type Priority→Local AND Call Type VoiceCall→QuickText changed on the same two rows), so which byte
   is which is unresolved. One targeted capture fixes it: two rows identical except **Call Type** (row A=Voice
   Call, row B=Quick Text, same Call List Type) → whichever of b1/b6 differs is Call Type. Then rework the One
   Touch codec + screen 1:1. Niche feature; last HD2 V3 gap.
2. ✅ **Alarm Settings — CLOSED.** Removed the two extras (`toneMode` Carrier/CTCSS + `backgroundTx`) the CPS
   doesn't bind; kept `localAlarm` relabeled **"Local Alarm Tone"** (OEM's only tone col, ON/OFF). Codec still
   encodes all three → round-trip byte-identical. Verified on-device.
3. ✅ **VFO Scan — CLOSED.** Removed **Specify TX channel** (`vfoSpecifyTx`) — not on the OEM VFO SCAN page
   (TX-mode/designated-channel live on the Scan Channel List). Codec preserves specifyTxCh. Verified on-device.
**List-screen sweep DONE (2026-12-01).** Channel List, Zone List, Radio ID List, Contacts, Rx Group List,
FreqSet, Model Info, Scan Channel List — all 1:1 (columns/fields match the V3 screenshots). Stripped 2 struct-
only extras the CPS doesn't show: **FM preset Name** (OEM FM List = frequency only) and **Scan-list Talkback**
(OEM scan list has no talkback; only VFO Scan does). Codec still encodes both → round-trip byte-identical.
**Kept Encryption key Alias** — confirmed by Maximus the HD2 OEM encryption uses key aliases like the Anytone /
DM-32 CPS, so it IS a real CPS field. Only remaining item for Ready: the One Touch **Quick Text index encoding**
(0- vs 1-based), above.

Note: `bandSel` IS now exposed (Band & Display ▸ Power On A/B = `aPwrOn`/`bPwrOn`). `halfPower`/`scanAdd` were
earlier (mis)added then removed — the OEM Channel Edit TX Power list is High/Low only and scan membership lives
on the Scan page, so their removal was correct, not a gap.

## HD2 V1 — 2026-12-19 RE-AUDIT against the RUNNING OEM CPS (supersedes the older V1 notes below where they conflict)

**Method (new, repeatable):** the OEM `RETEVIS Ailunce HD2 V1.10` CPS (an Astrum installer; the real app is the VB6
`HD2 v1.10.exe`) runs under Wine (Gcenx `wine-stable` 11, prefix `~/.wine-hd2v1`). Screens/labels/option lists come from a
Win32 control dump of every OEM form (`windump.exe`, scratchpad). Byte offsets come from the **OEM-as-oracle**: change ONE
control in the OEM (real clicks, or `CB_SETCURSEL`+`CBN_SELCHANGE` via `setcombo.exe` — note the Setting form only commits on
focus loss), File ▸ Save As, and diff the uncompressed image the OEM writes (`temp*.dat`). **Radio address = image offset −
0x10** for bank 0x0F. No radio was touched.

**`.tw` file format CRACKED** (`src/codeplug/twcodec.ts`): the OEM's `modEnDecode_Eliminator` = Marco v/d Berg's public
"Comp_Eliminator" loop compressor; decode is exact on 44/44 OEM files and encode reproduces the OEM bytes exactly. The image
layout comes from the OEM's own pack routine (`src/codeplug/hd2v1_twimage.ts`, segment table in the file header comment).
Massi now **opens an OEM `.tw` as a whole codeplug** (every screen, via the same `readV1()` over an image-backed session) and
**saves it** (same write sequence, re-encoded). Proven: the OEM CPS opened a Massi-edited `.tw` (squelch 7 + an inserted
channel) and showed exactly Massi's values; an unedited save is byte-identical to the OEM file.

**Codec bugs found + fixed (all OEM-oracle-proven, verify.ts anchors added):**
- **"FreqSet band edges" at 0x0094/0x0098/0x0144/0x0148 were really the VFO-A / VFO-B channel records** (0x0080 / 0x0130). The
  old FreqSet editor would have overwritten the VFOs. VFO-A/B are now the first two Channel-grid rows (OEM), edited in the
  channel dialog. FreqSet = 8 u16-BCD values — read live from **bank 0x0D** (OEM capture 2026-12-20; the pack routine's 0x0E is the write frame) — editable and saved in `.tw` files;
  live radio R/W of bank 0x0E is **not implemented** (refused, never guessed).
- Setting offsets corrected: Wakeup Speed = 0x2976 hi nibble (Fast/Medium/Slow — the old 1-bit field couldn't hold Medium),
  **VOX Delay Time added** = 0x2976 lo nibble, Repeater Connect = 0x2988, RX Info Display Time = 0x299a+1, Alarm TX Time =
  0x2990+5, VFO Lock = 0x299f bit4, Noise Tail Mode = 0x2979 bit3, Menu Exit Permanent = 0, Backlight Cont = 0.
  Passwords now editable: Write/Read = 3-byte packed BCD, Power-on = 6 ASCII digits.
- **Key Setting codes 27–33 were wrong** (the old table interpolated): measured every item of all six combos — Freq Reversal
  27, Bluetooth 28, 0.5W 29, Analog Call 30, Current Voltage 31, NOAA 32, Emergency 33, Key Beep 34, Encryption 35, TX Digital
  Deviation 15. Side-key writes for those items were landing on the wrong function.
- **FM Work CH** = 0x297d (0-based) — the 2026-12-06 "0x2976" claim was a coincidence and would have clobbered VOX/Wakeup.
  **32 FM presets + a presence bitmap at 0x3000** (bit clear = present) — Massi had 16 and never set the bitmap.
- **DTMF:** TX Time = 0x4405 ×10 ms and Time-Lapse = 0x4406 ×10 ms (the two were swapped and mis-scaled).
- **Zones:** the real layout is flat 0x91-byte records `[count u8][63×u16 members]…[0xFF][name 16 @+0x81]` with NO header.
  The old "u16 count + index table" model read every zone with the NEXT zone's channels and its write clobbered Zone 1.
- **Channels:** presence = bitmap 0x2000 **and its mirror 0x2177**; the OEM allows unnamed channels (Massi dropped them).
  Insert / Delete / Up / Down now work (contiguous table, both bitmaps, zone members remapped).
- **V1 write dropped fields:** TX Power, ID Setting, GPS TX Contacts, Opt.Signal and per-channel RX-group members were never
  sent on Write. Fixed. VOX Level is now kept/edited while VOX is off (OEM behaviour).
- RX Group Lists: + Add / - Del enabled (OEM adds by writing only the name; delete compacts the 256-slot directory).

**UI now 1:1 with the OEM** (driven + screenshotted in the built app, before and after opening an OEM `.tw`): OEM nav tree;
OEM menus (File · Function · Device · Language · Help + the "Update the Radio system time" combo) and toolbar; Freqset (3
mutually-exclusive IARU checkboxes over a read-only Min/Max grid); Basic Information (3 read-only boxes); Setting (5 OEM
groups, OEM labels/options/greying, up front); Key Setting (Long | Short grid, per-list OEM option order); One Key Call (6 + 16
fixed rows, SMS Lead dropdown); ID Setting (32 fixed rows, No. | Radio ID | Radio Name); Channel (OEM columns, VFO-A/B rows,
button column, `>>`; dialog = OEM two-column frames, labels, option lists incl. 62.5 / D645, greying, footer nav, live apply);
Zone Information + RX Group Lists (OEM three-pane); VFO Scan; DTMF (dropdown timings, DTMF Encode frame); Radio (32 presets,
2-decimal, Radio Setup in OEM order); Priority Contacts (OEM columns + sort buttons, All Call greys Call ID); Address Book
(OEM button frame, 30-row pager); Encryption (5 OEM tab captions).

**Remaining V1 gaps (why it is Beta):**
1. **Address Book Read/Write Contacts — ✅ DONE 2026-12-20** (`src/codeplug/hd2v1_addrbook.ts`). Format from OEM Write Contacts
   captures (3 and 1100 contacts): 72-byte records from bank-0x31 block 0, presence bitmap at block 0x1B77+0x100 (LSB first,
   0 = used), u32 ID index at block 0x2050 (record numbers sorted by DMR ID, OEM writes the last entry +1 — reproduced), plus
   a fixed set of erased areas; session `68 31 07 01` / `68 31 07 02`. **Massi's encoder reproduces every OEM chunk:
   510/510 and 529/529.** Massi Read Contacts driven live in the app (ReadOK, empty book); Massi's write session +
   bulk writes proven on HW (restored his book to all-0xFF, 2108 blocks verified). Import/Export = the OEM CSV.
2. **FreqSet** — ✅ live READ (bank 0x0D @0) and ✅ WRITE frame from the OEM Device ▸ Write capture:
   `68 0e 01 01 64 8a 10 00 00 00` + 16 bytes + `10`, sent last before END (verify-anchored). Massi now sends it on Write.
3. **"Update the Radio system time"** — captured both ways: Yes = the session starts with `68 0f 05` + clock; **No = that frame
   is simply omitted**, the rest of the write is identical (575 vs 577 messages). Massi's combo now offers No (default Yes).
   ⚠ An older Massi note says config writes revert without `68 0f 05`; today's OEM "No" write wrote identical data, so a
   real change under No is still unproven on HW.
   Both OEM no-op Device ▸ Writes left the radio byte-identical (Massi re-read: 798/798 OEM requests identical).

**🩹 V1 settings-write bug — FOUND + FIXED + HW-PROVEN (2026-12-20):** every Massi V1 radio Write that touched settings
re-encoded the VFO-scan range bytes: his radio stores `ff 00` (not BCD) at 0x29C0/0x29C2/0x29C8/0x29CA, the codec decoded it
as "151.5" and wrote `15 15`. On reboot the radio then reset VFO-A (page 0x0080), the channel-presence mirror (0x2177…) and
wiped the zones (0x31 blocks 0x2200-0x2202). Radio restored via OEM Device ▸ Write of a verified image (798/798). Fix:
`encodeV1Settings` re-encodes ONLY fields whose value differs from what the radio's bytes decode to, and invalid BCD decodes
to NaN (blank) instead of a fake frequency. HW proof: squelch 4→6 written from the app → the ONLY change on the radio is
0x2970; restored → 798/798 identical. "Update the Radio system time = No" also proven: real changes stick without `68 0f 05`.
**✅ ALL V1 WRITE SECTIONS HW-PROVEN (2026-12-20)** — real app, renderer payload → main → radio, then a field-level decode diff
and the 798-request raw compare (tools in `~/massi-config/tools`):
- all-sections NO-OP write → 798/798 identical (fixed on the way: channel records re-encoded space-padded names + unknown
  power combos; RX-group parser counted an all-zero unnamed slot as a list and moved it; DTMF zeroed stale Self-ID digits);
- one real edit per section (channel name, ID alias, contact, zone, RX group, quick text, one-key, encryption key, DTMF,
  FM VFO, VFO-A) → exactly those fields/bytes change; inverse edits restore;
- STRUCTURAL: channel Insert → Delete round trip (now OEM-style: Insert = blank slot), contact / RX-list / quick-text add →
  remove, zone member remove → add — every round trip byte-identical. Fixed on the way: **0x2177 is the per-slot SCAN ADD
  bitmap, not a presence mirror** (matches every channel's +0x21 bit0; the OEM flips both on Scan Add and shifts it on Insert
  — Massi now does exactly what the OEM does, byte-identical vs OEM-saved files); renderer `src` is a SLOT index while
  lv.channels skips holes (channels after a hole were paired with their neighbour's record); the layout only blanked up to
  the channel COUNT (a freed tail slot kept a stale record); a deleted quick text left its text in the freed slot.
- Note: the OEM's own Insert re-serializes shifted channels and alters a few fields (digital bandwidth bit, a junk +0x11 byte,
  one RX member); Massi keeps each channel's own bytes (OEM insert→delete is not byte-identical; Massi's is).



**OEM ↔ radio capture now works on macOS (2026-12-20):** the OEM V1.10 CPS reads the real radio under Wine with a byte log
(recipe: `~/massi-config/wine-serial/README.md`). Full OEM Read captured: **Massi reads all 798 of the OEM's requests
byte-identical** (config 0x0000-0x5B80, info page, every 0x31 region, FreqSet). Captures: `~/massi-config/cap/oem_*.log`.
4. **Save after a live Read / Write an opened `.tw` to the radio — ✅ HW-PROVEN 2026-12-20**: Open `.tw` → Write leaves the
   radio 798/798 identical; a squelch edit in the opened file changes only 0x2970; writing the original file back restores.
5. **Channel Clear — ✅ HW-PROVEN 2026-12-20**: a zoned channel is refused with the OEM text ("Cannot delete CH - 200 | It's
   used in ZONES - DMR Repeaters setting"); a real Clear blanks the slot in place (presence bit + Scan Add bit set, record
   0xFF) and nothing else; restore 798/798.
6. ~~Zones beyond 28~~ — fixed 2026-12-19 (ZONE_MAX 256, flat 0x91 records, oracle-proven).
7. ~~One Key in-cell lists / ID Setting slot count / Rx-all-CC vs Promiscuous~~ — resolved 2026-12-19 by the OEM oracle.
8. **PowerOn Logo — ✅ DONE + HW-PROVEN 2026-12-20** (captured the OEM frmLOGO Read + Write): the logo is bank 0x31 blocks
   **0x1DD0–0x1DF7** (40 × 1024 = 160×128 RGB565 little-endian, rows top-down — his MASSIMO eagle); Read = 40 block reads;
   Write = 10 × 4 KB `68 31 01 01 [10·k] 31 00 10 [blk]` frames, no END. Massi's dialog is now the OEM's (PowerOn Logo:
   preview | Open · Read · Write, Completion percentage). Proof: Massi Read shows the logo; Write of a different (inverted)
   image reads back exactly; original restored byte-identical.
9. **Address book with real contacts — ✅ HW-PROVEN 2026-12-20**: Massi writes 3 contacts → the OEM Read Contacts shows them
   exactly; Massi reads them back immediately; clear → all 2108 blocks 0xFF. Write 599 s → 247 s (ack polling).

**V1 STATUS 2026-12-20: every gap from the 12-19 audit is closed and every write path is HW-proven against the running OEM.**
8. **None of the 2026-12-19 codec fixes has been written to a real radio yet** — all are proven against the OEM CPS's own
   output only. First HW write should be supervised, with a backup read first.
9. Window menu (the OEM's MDI window list) omitted — Massi is single-window.

## HD2 V1 (C7000) — ⚠️ Beta: full 1:1 audit vs the real OEM CPS (re-audited 2026-12-02)
Reference = **RETEVIS Ailunce HD2 V1.10** OEM CPS, 15 UI screenshots in `~/Desktop/RETEVIS Ailunce HD2 V1.10/V1/`
(`Screenshot 2026-11-25 at 6.02.26–6.06.43 PM.png`). **OEM binary/.tw are EXHAUSTED for offset mining**
(2026-12-02): the `.exe` is a packed Qt PE (28 UTF-16 strings, no field map); the `resources/dialog-*.bin`
are empty installer shells; `extracted/` is just the splash BMP; the `.tw` saves are bit-obfuscated and
`parseTw` decodes channels only, not the settings map. So remaining offsets come from **capture-diffs of the
plaintext 0x0F config partition** I read from the radio myself (NOT the .tw — it shifts). Driver:
`src/codeplug/hd2v1_radio.ts`. V1 = C7000 protocol, fixed-offset codeplug.

**OEM has 15 screens. Massi V1 now wires 8 end-to-end; the CHANNEL detail dialog reached 1:1 this session.**

| # | OEM V1 screen | Massi V1 status | gap to 1:1 |
|---|---|---|---|
| 1 | Freqset (3 IARU presets + RX/TX A/B Min/Max, 8 fields) | ✅ **DONE — IARU RESOLVED 2026-12-06 (non-gap)** / screen BUILT + R/W 2026-12-03 — `view-freqset` (`renderFreqset`), codec `parseV1Freqset`/`encodeV1Freqset`. **CPS-cracked** (not capture-diff) from his full 0x10000 config dump: the 0x0F partition keeps a 2-entry band-edge table (record ids 100000/100002 @0x0000) in the 176-byte channel-record format but **no name** — VHF record @0x0080 (lo 0x0094, hi 0x0098), UHF record @0x0130 (lo 0x0144, hi 0x0148), each a 4-byte LE packed-BCD MHz. His UHF reads **400–480 exactly** (= his stated FreqSet). Round-trips **0-diff** vs his dump; an edit touches only the 4 freq fields (111-page whole-partition write, HW-proven path). RX/TX columns **share** the one band edge per band (the radio stores one range/band — record 1's RX 400 / TX 480 proves an 80 MHz "pair" is a band range, not a VFO). ⚠️ **The earlier "firmware-confirmed via file 0x64780" note is RETRACTED 2026-12-03** — with the now-complete 35/35 CK803S decoder that function reads as **RF-hardware init** (base `movi r3,0x88; lsli r3,r3,0x15` = `0x11000000` peripheral, 44 such sites; stores fixed pool constants, not BCD freqs), NOT a config writer. The RX/TX-share conclusion rests on the **CPS dump round-trip alone** (no separate TX store exists in the 0x0F partition) — which is solid. Also now disproven: the "offset-preserving" principle (RAM-struct field offsets ≠ partition offsets). See `docs/HD2_V1_CPS_RE_FINDINGS.md`. | **IARU R1/R2/R3 = NOT A GAP (RESOLVED 2026-12-06).** Nothing is persisted — the region checkboxes are a pure client-side prefill of the min/max freqs (which Massi already stores at 0x94/0x98/0x144/0x148), exactly as Massi does it. Evidence: the 0x0F dump @0x0000 holds EXACTLY two band-edge record ids (100000/100002), no third per-region struct; the +0x21 nibble (0/1) is a VHF/UHF band discriminator, not a region selector; freqset-bracketing capture pairs show 0 bytes changed; firmware RE ties `IARU_Region` to the factory `SaleRegion` calibration (bank 0x0D, factory-only), not a user config field. Keep the client-side prefill; add no byte. |
| 2 | Basic Information (serial / version date / fw) | ✅ read-only | ok |
| 3 | Setting (~49 fields, 5 groups) | ✅ R/W — **all standard fields HW-confirmed + editable (2026-12-02 capture-diff round)** | ✅ **Channel Dis A+B DONE 2026-12-05.** Channel Dis A = 0x2974 bits6:5 (OEM .tw diff). **Channel Dis B = 0x2978 bits1:0** (CH=0/Alias=1/CH+Freq=2) — HW-PROVEN via a committed raw 0x0F partition read-pair (every B change moved only 0x2978 bits1:0, 2→1→0; parse/encode round-trip vs real radio bytes, 0 collateral). B was never in the `.tw` (it lives in the VFO-B block the OEM save doesn't pack — why bA/bB were byte-identical); only a committed radio read-pair finds it. A+B are the same 16-byte row (0x2970), parallel 2-bit fields. Every other Setting field HW-confirmed, round-trips byte-identical. |
| 4 | Key Setting (Side1/Side2/Emergency × Long/Short = 6 dropdowns) | ✅ **DONE 2026-12-03** — own screen `view-v1keysetting` (`renderV1KeySetting`), 6 dropdowns, **full 33-entry OEM function table byte-exact** (dropdown photos + 2 calibration passes; stored bytes skip reserved 13/15/34). Round-trips 0-diff; both calibration captures decode to the correct function names. | none |
| 5 | One Key Call (6-row call table + SMS Lead Time + 16 One-Key Messages) | ✅ **DONE 2026-12-03** — Call Type un-gated (None=0/Voice Call=1/Quick Text=2, HW-confirmed); Quick Message gated to Call Type=Quick Text; **SMS Lead Time** live (0x2997, sec×10, raw 200→20.0s round-trips). All other cells already wired. | none |

<!-- One Key Call — EXACT layout from OEM screenshot (2026-12-02, ~/Desktop/RETEVIS…/V1/Screenshot…6.03.08 PM.png):
  Top table, 6 rows, 7 columns: No. | Call Mode | Call List | Priority | Address Book | Call Type | Quick Message
    - Call Mode  = None / Digital            (codec byte[0]: 0xff/None, 0x00 Digital — CONFIRMED)
    - Call List  = None / Priority / Address Book  (the selector; greys out whichever of the next two cols is inactive)
    - Priority col  = pick a Priority contact   (active only when Call List=Priority)
    - Address Book col = pick an Address-Book contact (active only when Call List=Address Book; his addr book empty)
      → codec byte[1..4] contactRef u32 encodes BOTH: 0=None, 1..N = addr-book idx, 100000+N = priority idx
    - Call Type  = None / ??  (only "None" visible; OEM exe strings are in a COMPRESSED overlay, not minable →
                   NEED one screenshot of the expanded Call Type dropdown. codec byte[5] callType.)
    - Quick Message = None / One-Key-Message 1..16  (the 16 msgs below; codec byte[6] quickMsg, 1-based)
  SMS Lead Time(s): dropdown, default 2.0  (options + storage OFFSET both unknown → NEED expanded-dropdown
                   screenshot + a 1-field capture-diff. NOT in the mapped 0x29xx config bytes yet.)
  Bottom table = 16 One Key Messages = the quickText region (ALREADY R/W done).
  BLOCKERS to 1:1: (a) Call Type option list (screenshot), (b) SMS Lead Time options+offset (screenshot+capture).
  Everything else is buildable now from the existing codec + the already-read contacts/quickText. -->
<!-- OEM exe note: RETEVIS Ailunce HD2 V1.10.exe = PE32 wrapper, 158KB .text + 3.6MB packed overlay.bin;
  UI combo strings are NOT in plaintext (compressed payload). Dropdown option-lists must come from
  screenshots of the expanded control, not string-mining. -->
<!-- Setting screen (#3) VALIDATED 2026-12-02 against OEM screenshot (…6.02.48 PM.png): every visible value
  matches our parse (Emergency=Remote Alarm, Alarm TX/Idle=10, Keyboard Lock=Keyboard+CH, 12 Hours, YYYY-MM-DD,
  Backlight=5/Brightness=8, Noise Tail Elim Mode=54.7Hz, etc.). Confirms the 48/50 mapping is correct. -->

| 6 | ID Setting (Radio ID + Radio Name table, ≤32) | ✅ R/W | ok |
| 7 | Channel (grid + "More.." detail dialog) | ✅ grid R/W + **detail dialog 1:1 (DONE 2026-12-02)** | grid+dialog ok. Residual: **no add/delete** (0x2000 presence bitmap, anti-tamper); **VFO-A/VFO-B rows** in the grid not exposed; address-book RX-group members unselectable (his addr book empty) |
| 8 | Zone Information (zone list + dual-pane channel assign) | ✅ R/W | confirm zone-alias + member reorder 1:1 |
| 9 | VFO Scan / Priority CH (Scanning Mode + VHF/UHF scan bounds + Priority Scan + Priority CH) | ✅ **DONE 2026-12-03** — own screen `view-v1vfoscan` (`renderV1VfoScan`). Scanning Mode (0x2973 b0-1), VHF/UHF start+end (0x29c0/c2/c8/ca, 2-byte byte-swapped BCD ×10 = new `bcdfreq2` kind), Priority Scan (0x299d b3), Priority CH (0x29ac, stored −1). Decodes his capture (145/147/435/438) + round-trips 0-diff. | none |
| 10| DTMF (Self ID, interval/group/timings, PTT-ID BOT/EOT, Kill/Stun/Wake, 16-row encode table) | ✅ **DONE + HW-validated 2026-12-03** — own screen `view-v1dtmf` (`renderV1Dtmf`). Full codec (`parseV1Dtmf`/`encodeV1Dtmf`, region 0x4400 ∈ CONFIG_PAGES) round-trips 0-diff vs his capture (Self ID "1234", Interval B/Group D, codes CC11/DD22/AB34/BOT A1A1/EOT B2B2, 8 encode rows, timings 1160ms/18.1s/250ms/2500ms). Edit→reparse symmetric; Group OFF→0xFF. | ⚠ Interval/Group dropdowns offer the DTMF separator set (A–D,*,# / OFF+A–D,*,#) by hardware convention; exact OEM subset + the 4 timing fields' discrete dropdown steps are cosmetic (number inputs write identical bytes) — confirm against an open OEM dropdown if a mismatch ever shows. |
| 11| Radio (FM broadcast: VFO + 16 presets + Radio DW/Work Mode/Work CH) | ⚠️ **Radio CH table DONE + HW-confirmed 2026-12-03** — own screen `view-v1fm` (`renderV1Fm`). VFO @0x3084 + 16 presets @0x3004+n*4 (4-byte LE packed-BCD MHz, empty=0xFFFFFFFF), codec `parseV1Fm`/`encodeV1Fm` round-trips 0-diff vs his capture (presets 88.1–88.4, VFO 90.5; VFO also seen 87.5/99.9 across captures). Editable, write via config partition (0x3000 ∈ CONFIG_PAGES). | **Radio Setup 3/4 DONE 2026-12-05** (single-field OEM `.tw` diffs fm_func/fm_mode/fm_dw): **Radio Functions = 0x2975 bit0** (On/Off), **Work Mode = 0x296f bit2** (VFO=1/CH=0), **Radio DW = 0x296f bit4** (On/Off) — all editable on the FM screen (`screen:'v1fm'`), round-trip BYTE-IDENTICAL to the OEM's written bytes, 0 collateral. Supersedes the old ~0x2973 guesses. **Work CH WIRED 2026-12-06 (candidate, user-approved)** = **0x2977 bits0-6** (active FM preset index; bit7=keyBeep, masked). Proven via a Baseline→fm_ch (Work-CH-only) `.tw` diff: 99% identical, **0 true settings-scalar replaces** — only an inserted byte at the 0x2976 seam + a 176-byte reflow of the `.tw` header/FM-working-block (so the OEM does NOT store it as a settings scalar; the old "+2-byte insertion → different codeplug" was a positional-diff artifact). The live radio partition carries it as a clean byte at 0x2977 bits0-6 (Baseline.tw=8, live=7, both valid 1–16 presets). **Work CH OEM-CONFIRMED 2026-12-06 = flat 0x2976** (whole byte, active FM preset, 1-based CH1..16). Proof: OEM CPS screenshot of this radio showed VFO 87.50 + Work CH 1; live 0x0F partition reads VFO 0x3084=87.50 (same codeplug) and 0x2976=0x01 → the OEM's displayed "Work CH 1" IS the flat byte. Baseline.tw 0x2976=6 (CH6); fm_ch.tw change anchors exactly here. On the same settings line as Radio Functions (0x2975), as Maximus said. (0x2977=7 would be CH7 ≠ OEM "1" → earlier 0x2977 guess was WRONG; 'voxDelay'@0x2976 was an unverified V3 copy — both removed.) Codec round-trip clean: set CH6/CH16 changes only 0x2976, 1-based; parses live as CH1. Editable on the FM screen. |
| 12| Priority Contacts (Call Type/Alias/City/Province/Country/Call ID + sort) | ✅ R/W | confirm City/Province/Country columns present |
| 13| Address Book Contacts (bulk, 30/page, Read/Write/Import/Export) | ✅ **ALREADY BUILT (confirmed 2026-12-06)** — `view-addrbook` screen + `renderAddrBook()` + CSV import/export; `radio:readAddrBook`/`radio:writeAddrBook` IPC → `readAddrBook`/`writeAddrBook` (reader.ts:49 / writer.ts:50) over the dedicated **RDTP bulk-contact channel** (separate from the codeplug, matches the 500k-DMR-contact DB). The old "MISSING" verdict was STALE/WRONG. (Residual verify: confirm an `ab-read` pulls the radio's live DB end-to-end.) | ~~needed for 1:1~~ **DONE.** (Superseded note: candidate 0x31 block 0x22c0 reads all-0xFF — the bulk Address Book is NOT in the 0x31 config bank; it's the RDTP DB. The 0x31 "Massimo Private" records are RX-group-list member copies, not the address book.) (same stride/format as Priority Contacts 0x1b84 → mirror `parseV1Contacts`: u32-LE Call ID @+0, callType @+4, 16B ASCII alias @+5, city @+0x15, province @+0x25, country @+0x35). Reads all-0xFF (empty) in every dump → base/empty-marking UNCONFIRMED. **Needs capture:** import `ABTEST_import.csv` (or add 2 contacts w/ distinct Call IDs) in OEM CPS → **Write to radio** → read 0x31 bank blocks ~0x1b70-0x24ff, diff vs clean baseline. (Old guess 0xe8cc DISPROVEN = radio identity.) |
| 14| RX Group Lists (25 named global lists, dual-pane members) | ✅ **DONE 2026-12-06** — V1 directory R/W (names + **members**) wired end-to-end. `parseV1RxGroupLists`/`encodeV1RxGroupLists`/`writeV1RxGroupLists` (0x21d8, 4 blocks, 142B stride, overlay-preserve); read in `readV1Radio`→`rxGroupLists`; `radio:writeV1` dispatches `writeV1RxGroupLists`. Renderer decodes refs→contact indices and encodes back using the **HW-confirmed per-channel scheme** (priority = 100000 + 0-based contact idx; addr-book refs <100000 preserved). Member dual-pane un-gated for V1 (pool = Group-type contacts per OEM rule). Codec round-trips byte-identical **with members present**. Residual: whole-list **add/delete** still gated (new RCDB id allocation unconfirmed) — matches the OEM flow where lists are created on the radio. | **DECODED 2026-12-06 from live radio (his 2 existing lists):** members are **inline denormalized 72-byte records** (id@+0 u32LE / callType@+4 [4=Group,5=Private,6=All] / alias@+5[16] — SAME §11 record format), packed in a member array terminated by id==0xFFFFFFFF, **~50 members/list** cap. In his capture: **List A** member array @ block 0x2263+0x274 (8 members); **List B** @ 0x2267+0x0b6 (50, full). Master contact table (for refs) = 0x1b84 (CALL1–4). **NAME/DIRECTORY CRACKED 2026-12-06** via a named-list capture (user created "RXTest1"/"RXTEST2" → Write → re-read): the RX Group List directory = **block 0x21d8, flat array of 25 records, stride 0x8e (142 bytes), spanning 4 blocks (0x21d8–0x21db), NO count/index header** (unused slot = name all-0xFF + id 0xFFFFFFFF). **Record layout:** `+0x00` name[10] ASCII (NUL/0xFF pad); `+0x0a` record id u32 LE (RCDB id, e.g. 100000/100002; 0xFFFFFFFF=unused); `+0x0e` **32 × 4-byte LE member refs** (0xFFFFFFFF = empty/terminator — SAME raw-ref scheme as the per-channel rxGroup `parseV1RxGroup`). 10+4+128 = 142 ✓, and 32 members matches the editor's RG_MAX. **TODO (implement):** parseV1RxGroupLists/encodeV1RxGroupLists (overlay like encodeV1Zones, preserve id + untouched bytes), read 0x21d8 (4 blocks) in readV1Radio, add a V1 branch to read/writeRxGroups + populate rxGroups in the V1 read path. **Member-ref VALUE encoding** (DMR-id vs 100000+priority-idx vs 1-based addr-book idx) not yet confirmed — his RXTest lists have 0 members (address book was empty that session); reuse the HW-validated per-channel ref scheme and confirm with one list-with-member later. an*.py + rxg_after.json in scratchpad. |
| 15| Encryption (tabs: Normal 16-key + Enhanced + ARC4 + AES128 + AES256) | ✅ **ALL 5 TABS DONE + HW-validated 2026-12-03** (view `v1enc`, 5-tab editable UI, `renderV1Enc`). Full `V1Encryption` codec (`parseV1Encryption`/`encodeV1Encryption`, `ENC_LAYOUT`/`ENC_PAGES`) wired through the config partition (all tables ∈ CONFIG_PAGES). Bases/strides/formats HW-confirmed byte-exact vs his full 0x10000 config dump: Normal 0x3D00/0x02 (4-digit BCD), Enhanced 0x3E00/0x10 (16-byte BCD→32 digits), ARC4 0x5010/0x31 (lead 00, 7-byte key→14 hex; key1 "000AABBBCCDDEE" matches OEM exactly), AES128 0x5320/0x31 (id 01, 16-byte→32 hex; key2 "F302C74A.." matches OEM), AES256 0x5630/0x31 (id 02, 32-byte→64 hex). Whole-partition no-op re-write = 0 diffs; targeted set/clear across all formats re-parses symmetrically. | none |

**Status of the ⭐ MAIN RULE:** NOT 1:1 → Beta STAYS. Channel detail dialog = 1:1 (every OEM Channel-Information
field has a control, offsets HW-verified: ID Setting +0x2b b4:0, Kill +0x2c, WakeUp +0x2e, Contacts +0x1c,
GPS-timing contact +0x12, Opt.Signal +0x10/+0x11 b2, per-channel RX-group cross-addressed list).

**Remaining for 1:1 (updated 2026-12-06 — the old "screens 1,9,10,11,15 + residue" list below was STALE; those are
all ✅ DONE per the table above):**
- **Screen 13 — Address Book Contacts: MISSING** (same 7 columns as Priority Contacts; his book is empty). Need the
  partition base + record format, then build the bulk editor (30/page, Read/Write/Import/Export).
- **Screen 14 — global RX Group Lists (25 named lists): DONE 2026-12-06** — names + members R/W wired for V1
  (0x21d8 directory codec; per-channel ref encoding reused; round-trips byte-identical with members). Only
  whole-list add/delete stays on-radio (RCDB id allocation unconfirmed).
- ~~Screen 1 — Freqset IARU preset-selection~~ **RESOLVED 2026-12-06: NOT a gap** — nothing is persisted (pure
  client-side prefill, firmware ties it to factory SaleRegion calibration). See the Freqset row for evidence.
- Minor residuals (not blockers on their own, but part of the full audit): channel **add/delete** (0x2000 presence
  bitmap = anti-tamper), **VFO-A/VFO-B grid rows** not exposed, Zone alias/member-reorder 1:1 confirm.

**UPDATED 2026-12-06 after live-radio decode + code audit — the gap list collapsed to essentially ONE item:**
- Screen 13 Address Book: ✅ **already built** (RDTP bulk channel) — was never missing; doc was wrong.
- Screen 14 RX Group Lists: editor UI built; MEMBER format fully decoded from his live radio (72B inline records,
  ~50/list, terminator 0xFFFFFFFF). **The ONLY open item: the list NAMES + 25-slot directory** — his lists are
  UNNAMED so that region is blank on the radio and its format can't be seen. **Resolves with ONE tiny capture:
  name his 2 existing lists in the CPS → Write → re-read 0x31.** No new contacts/CSV needed. Until then: can show
  members but not ship a general name/write codec (MAIN RULE / brick safety). This is the last thing between V1 and 1:1.
Everything else — Setting (incl. Channel Dis A+B), Key Setting (4), One Key Call (5), VFO Scan (9), DTMF (10),
FM Radio incl. Work CH (11), Encryption all 5 tabs (15), Channel detail dialog — is ✅ done & HW-verified.

**Build order (each = capture-diff the 0x0F config partition → codec → UI → HW round-trip, the channel-editor
playbook):**
1. **Setting residue** — data already reads; add Power-on Password enable bit + verify/enable the `editable:false`
   offsets (one OEM Setting screenshot of HIS current radio cross-checks all ~33 at once vs the cfgbase parse).
2. **One Key Call 6-row table** — oneKeyCall already parsed; just UI + write.
3. **Key Setting** — pull the 6 key-function bytes into their own screen w/ OEM option lists.
4. **VFO Scan, DTMF, Freqset, FM Radio, Encryption, RX Group Lists (global), Address Book** — new codecs.

Captures needed from him (OEM files already exhausted, so this is the allowed next step): for each missing screen,
baseline radio read → change ONE field in the OEM CPS → write → re-read → diff. Start with the Setting-screen
cross-check screenshot (zero writes).

**All 15 OEM V1 screens cataloged from his screenshots (2026-12-02) — field layouts for the 6 remaining codecs
(offsets still TBD via capture-diff; option-lists are from the screenshots + the already-1:1 HD2 V3 lists since
the OEM exe strings are in a compressed overlay, not minable):**
- **Freqset** (`…6.02.26`): 3 IARU Region checkboxes (R1 TX144-146/430-440 RX136-174/400-480; R2 TX144-148,222-225,420-450; R3 TX144-148,430-440). Table RX(A)/TX(A)/RX(B)/TX(B) × Min/Max — his: A=136-174, B=400-480 (MHz). 8 numeric + 3 bool.
- **Key Setting** (`…6.02.58`): Long Press / Short Press × {Side Key 1, Side Key 2, Emergency Key} = 6 dropdowns. His values: SK1 L="0.5W Low Power Switch" S="High/Mid/Low Power Switch"; SK2 L="Freq Reversal" S="Scan"; Emerg L="Encryption" S="Promiscuous". Bytes already parsed at **0x29a8–0x29af** (settings region). ⚠ V1 key-function option list is NOT identical to V3 (V1 splits "0.5W Low Power Switch" vs "High/Mid/Low Power Switch") → need the expanded dropdown for the full V1 list before wiring values.
- **VFO Scan / Priority CH** (`…6.05.26`): Scanning Mode dropdown (his="TO"); VFO scan start/end freq VHF + start/end freq UHF (4 freq fields, all 0); Priority Scan bool (off); Priority Scan CH (1). Scan-Mode byte noted at settings 0x2973.
- **DTMF** (`…6.05.35`): Self ID (text 0-9,A-D,*,#); Interval Character (dropdown "A"); Group Code ("OFF"); DTMF Transmitting Time ms (0); First Digit Time ms (0); Auto Reset Time s (0.0); Time-Lapse After En. ms (10); PTT-ID BOT / EOT (text); Remotely Kill / Stun / Wake Up (text); DTMF Encode table 16 rows.
- **Radio (FM)** (`…6.05.46`): Radio CH table VFO (87.50) + 16 presets Frequency(MHz); Radio Setup: Radio Functions bool (on), Radio DW dropdown (ON), Work Mode dropdown (VFO), Work CH dropdown (1).
- **Address Book Contacts** (`…6.06.07`): same columns as Priority (No/Call Type/Contacts Alias/City/Province/Country/Call ID), 30/page, Import/Read/Write/Export. His is EMPTY.
- **RX Group Lists** (`…6.06.30`): 25 lists (Lists# + Group List Alias) + dual-pane Available(Address Book)/Selected member assign. His EMPTY (no address book).
- **Encryption** (`…6.06.43`): 5 tabs — Normal / Enhanced / ARC4 / AES128 / AES256. Normal tab = 16 rows Key No.+Key Value (his: 1000,2000…9000,1100…1700). ARC4/AES tabs = hex keys.
Already 1:1 & validated vs screenshots: Basic Information, Setting, ID Setting, Channel grid (note VFO-A/VFO-B rows
exist in OEM grid — our grid omits them = residual), Zone Information, Priority Contacts.

## Motorola XPR 6550 — RUNNING-OEM ORACLE AUDIT (2026-12-22, MOTOTRBO CPS 16.0.828 under Wine on his Mac)
The real Motorola CPS now runs on the Mac and READS a real radio (recipe: Claude memory `reference_mototrbo_cps_wine`;
tools outside the repo: `~/massi-config/wine-gptk/` launcher + `trbo_relay.mts` USB relay, `~/massi-config/tools/trbo_oem_audit.mts`).
Method: the OEM reads Spare-05 and saves a `.ctb` (= the OEM's own decode of every field); Massi reads the same radio live
(`buildTrboReadPayload`, now `src/main/mototrbo_payload.ts`, the exact app decode) and the two are diffed field by field.
Write side: Massi writes an edit, the OEM reads the radio, the OEM's value is checked; Spare-05 restored from backup after.
**Fixed (all OEM-proven, `npm run verify` anchors added/updated):**
- **DPL codes** were shown as raw (DPL 023 → "D019") and would have been written as digits (picking 023 wrote 027). Codec now
  octal ⇔ digits (`dplFromRaw`/`dplToRaw`) = the OEM `CP_RXTXTDPLCD_Converter` (`Convert.ToInt32(v, 8)`).
- **Scaled settings** (General/Accessories/Controls/Scan/DigSig/Phone/…): the old `min + raw×step` rule was wrong for 12 fields
  (SIT 6000 vs OEM 5000, mic gains −14/−23 vs 6/7, Volume Offset −25 vs 0, Long Press 1250 vs 1000, Hang Time 1500 vs 1000…).
  Now = the OEM converters: `MicGainConverter` fields are SIGNED bytes; TX-power fields literal (portable, tiered out);
  everything else `raw × step`, shown ≥ Min. Proven both ways: Massi wrote −5 dB / SIT 3000 → OEM read −5 / 3000.
  Unchanged fields keep their bytes on write. Scan-list Signaling Hold / Priority Sample had the same min-offset bug (fixed).
- **MDC Group ID** stored ×16 (OEM `BCHSRConverter`): "010" → "001".
- **Quick Text** string is at item byte 12, not 18 — Massi dropped 3 chars ("m Hungry") and wrote 6 bytes late. Proven both ways.
- **Quick Text / One Touch / Programmable Button edits were NEVER written** from a live read: `Buffer.slice()` is a view, the
  edit leaked into the diff baseline. Fixed (copies + the write handler snapshots the original bytes first).
- **Digital contact Call Type** labels were swapped: the live read gives OEM `DU_CALLTYPE` (1 Group / 2 Private / 3 All) but the
  form used 1 Private / 2 Group / 0 All, and the RX-group picker offered private contacts. Now OEM values everywhere.
- **MDC/Quik-Call contact Revert Channel**: OEM `AU/QU_RVRTPERS_Lov` = { SELECTED: 0 } — no "None"; raw 0 was shown as "None".
- **`.ctb` importer**: 16 channel fields were hard-coded (emphasis, RF AGC, audio enh, squelch level, in-call criteria,
  ref freqs, signaling squelch, messaging delay, reverse burst, IF filter, …) → now read via the OEM `CP_*_Lov` values;
  Cap+ RX-group members now full refs; call types / reverts per the OEM tables.
- **Messaging Delay** shown as Motorola's 60–510 ms (step 30) choices, stored as the 4-bit step index.
**Result:** every field VALUE in every section matches the OEM's decode of Spare-05. Remaining diffs: channel ORDER (and the
option lists / zone positions derived from it — owner decision 2026-12-18: leave), telemetry (no storage on the portable),
importer-only extras (MENU_HANGTM). **RESOLVED (same day):** the OEM "device conversion" prompt was NOT an encoding problem — Massi's DPL write (squelch DPL + code 754)
reads clean in the OEM and shows 754; the prompt only appeared for values left in fields the OEM GREYS (a DPL code on a CSQ channel,
Mic Gain changed while Mic AGC is on). Fix: Massi now applies the OEM's editability rules — mic gains greyed while their AGC is on
(GeneralSettings_Internal), and the full OEM channel rule set (ConventionalPersonality_Internal/_External, Matrix): RX Only greys every
transmit-side field (TX freq/ref, power, TOT, admit, TX squelch + tone/DPL, interruption fields, VOX, lone worker, data confirm, TX
interruptible, TX contact, emergency system); TOT Infinite greys TOT Rekey Delay; turn-off code needs TX DPL; reverse burst needs TX
TPL; VOX off with Allow Interruption (digital); Emergency Ack needs Alarm Indication; Option-Board Trunking needs Option Board (and
greys its dependants); Enhanced Channel Access off with Admit Always / Enhanced GNSS / RX Only; Enhanced GNSS + GNSS Revert need the
General GNSS; Privacy needs a Privacy Type, Privacy Alias needs Privacy + Enhanced; Messaging Delay needs IP Site Connect (digital);
Unmute Rule off on CSQ. UI-verified on the OEM .ctb (`~/massi-config/tools/trbo_oemfix_ui.cjs`). The context-help dock now also finds
the OEM help file inside Wine prefixes.
**Round 3 (same day) — the audit is now CLEAN (8 remaining "mismatches" = password ""/null, serial not passed to the tool,
telemetry entries in the .ctb that the portable has no storage for):**
- **Live-read channels were missing ~20 fields** (scan/roam/emergency/phone/privacy-alias/GNSS/IPSC/Cap+ refs and flags): the
  payload used a fixed field list. A live read showed e.g. Privacy Alias "None" on 25 channels that have Key1. Now every decoded
  field is sent (writes were never at risk: the merge only takes fields the renderer sent).
- **Channel Pool** = the pool's own assignment chain (OEM: channels in no zone). Spare-05's OEM pool is EMPTY; Massi listed all 116.
- **Zone member order** in the `.ctb` importer now follows the chain (OEM-saved .ctb files carry it); importer channel numbering
  = the live read's. All 13 zones + pool match the OEM tree in content AND order (checked against the OEM CPS's own tree).
- **Roam / Cap+ Site List RSSI** = OEM `Minus120Converter` (raw = dBm + 120): raw 12 ⇔ −108; Massi showed 12 and would have
  written −108 as 0x94.
- **Phone TX tone duration / interval** = raw × 20 (100 / 60 ms, was 140 / 100).
- Importer reads Menu Hang Time (`MENU_HANGTMR`).
Live UI check: `~/massi-config/tools/trbo_live_ui.cjs` (real app, live read, no write).

**Round 4 — WRITE sweep vs the OEM (2026-12-22, Spare-05, restored after every test).** Method: `~/massi-config/tools/trbo_sweep.mts`
changes every safe field of a section to another valid value with Massi's encoders → write → read-back → the real OEM CPS reads
the radio (`wine-gptk/oem_check.sh`; any "device conversion" prompt = the OEM rejects a value, always answered **No**) → OEM `.ctb`
values compared with what Massi meant (`MODE=check`); prompts bisected (`wine-gptk/bisect.py`, log `bisect.log`).
- **General Settings: 35/35 fields — OEM read clean, every value equal.** Culprits found + handled:
  `RC_DCONLYMODE` (DC Operation Only) → prompt; the OEM `.ctb` marks it **Applicable="NA"** (PSU/repeater field).
  `RC_INTANLGFX` / `RC_IXTDIGFX` only prompt when changed without their AGC flag (OEM rule; Massi greys them — fine).
  `RC_EMERCALLHT = 500` → prompt (1000 / 4000 clean; OEM rule hang ≤ SIT holds) — OPEN quirk, field is NA anyway (below).
  `RC_DELPERSISLRRPREQ` is cleared by the radio firmware when `RC_SAVEPLRRPREQ = 0` (= the OEM rule).
- **Fields the OEM marks Applicable="NA" for this portable are now HIDDEN** (bytes untouched): RC_DCONLYMODE, RC_SIT,
  RC_GRPCALLHT, RC_PRVTCALLHT, RC_EMERCALLHT, RC_DROPOUTDELAYTMR, RC_MICOHDISPLEN, RC_TXHGHPWR1/2, RC_TXLOWPWR1/2,
  MENU_HORNLGTSUB; channel IP Site Connect Slot / Phone Gateway / Shared Channel Frequency 1-2 / Squelch Level (NA on every
  channel; OEM Applicable/Visible rules = repeater / mobile / DMR-3 / flash-size products). `Applicable="Enabled"` is NOT a
  "shown" signal (serialized ≠ shown, see the 12-14 lesson) — only NA (hidden) and Disabled (greyed) are used.
- **Channel greying = the OEM's per-channel Applicable on all 116 channels** (`scratchpad chrules_ui.cjs`: real app, opens the
  OEM's .ctb, clicks every channel, compares each control's hidden/greyed state with the OEM's Enabled/Disabled/NA). Fixed:
  Talkaround (greyed only if TX == RX in freq AND squelch type/TPL/DPL/invert — `IsTxRxFieldsMatched_ParMat`), Lone Worker
  (Disabled on every channel), GNSS Revert (also needs ARS on — `CP_ARSEN` 0x34 b2 now read, not shown), Signaling Squelch
  (only with a Quik-Call II RX signaling system), PL for Data (analog; off with CSQ or RX signaling system None), Enhanced GPS /
  TX Interruptible Freqs hidden on analog, PL for Data / Signaling Squelch hidden on digital. Left as-is (serialized, not shown):
  analog emergency indications, digital RF AGC, digital `CP_SCANPERSLISTIT` (shown as Scan/Roam). Settings pages (General,
  Accessories, Buttons, Signaling, Menu, Network, Phone) = OEM greying, 0 differences.
- **Contacts / systems / lists vs the OEM's per-record Applicable** (`scratchpad setrules_ui.cjs` / `ct_ui.cjs`): MDC call Call ID
  greyed for Analog All System Call (CallID_Hex); MDC call Revert Channel HIDDEN (NA on every MDC call — the 12-14 add was from
  the layout, never an OEM screen); One Touch Channel (Home Revert item) column HIDDEN (NA on every slot, absent from IMG_0381);
  MDC Emergency Alarm Type + all emergency fields greyed unless a channel's TX Signaling System uses the system (InUsed);
  MDC PTT Sidetone only with PTT ID Pre-Only / Pre-and-Post; QCII Auto Reset Timer Type only for Call Alert w/ Voice /
  Selective Call; scan Priority 2 can't be set while Priority 1 is None. All system/contact pages then 0 differences.
- **OEM PassiveValueSetters now in Massi** (dependent resets when the controlling field changes, never on load): channel RX/TX
  TPL → 67.0 / DPL → 023 + no invert when the squelch type stops using them, TPL Reverse Burst → Standard, DPL Turn-Off Code →
  on, Emergency Alarm Ack off with Alarm Indication off, PL for Data off when greyed, Data Call Confirmed off with Enhanced GPS;
  settings Delete-LRRP off with Save-LRRP off, RX-on-battery-saver off with Battery Saver Preamble off, password policy None
  with no CPS password, QCII Call Format A-B with Call Type None, MDC emergency revert None with Alarm Type Disabled; button
  short/long Emergency On/Off pairing (EmergencyOnOrOff_ValueSetter); GPIO pin direction follows its Feature (GPIO_ValueSetter).
- **Option lists = the OEM's ModelTiering evaluated with the radio's REAL tokens** (scratchpad evaluators): the model number
  (RS_MODELNUM) resolves through the OEM AliasMap to **ae_NEOD** (Neo Display) + ae_PORTABLE/ae_SUBSCRIBER, plus the band alias,
  the codeplug version (13.02 → GEnnnn tokens) and the CFS features from the .ctb.
  ⚠ An earlier pass used partial tokens (family only) and wrongly widened GPIO to 27/35/11 — corrected the same night; the
  model token decides most lists. Result: GPIO pins = Unassigned / Telemetry VIO 1-3 / Generic Input 1-3 / Generic Output 1-3
  (Multi-Button PTT removed); all 20 button lists = OEM (+Tight/Normal Squelch, Site Lock On/Off, Manual Site Roam, Site Alias;
  −Zone Toggle / Phone Exit / Battery Indicator where hidden on Neo Display); Active Mic without Front Accessory; VOX 6 levels
  (Level 1 = High); MDC Emergency Mode without "w/ Voice"; channel Type without Linked Cap+ Voice/Data; Voice Emphasis
  None / De & Pre; Audio Enhancement None / Companding; Ref Frequency Default / 8.4 / 5.6. Visibility tiering of every Massi
  field = 18 hidden fields, all already hidden (independent confirmation of the NA list). Pin direction `AC_GPIO1/3/4`
  (0x6c byte 0 bits 0/2/3) read + kept in step with the Feature. Band-dependent lists assume UHF band 1 (his fleet).
- **Fields the OEM recomputes at COMPILE time are now written by Massi** (PCR.RadioFeatures.CompileLogic BLValueConverters with a
  sibling-reading Pack — the class behind several "device conversion" prompts): channel CP_TXDEV ← bandwidth (12.5 → 2.5 kHz,
  20 → 4, 25 → 5), CP_USELD ← TX==RX match & not on a roam list, digital-family TX/RX signaling ref → 0x0FBD0000 (all three
  validated 116/116 on Spare-05); Menu Write + Quick Text submenus ← Messages (HW culprit MENU_MSG); GPIO pin direction ←
  Telemetry VIO → Output (GPIO_Converter: telemetry item n+2's TEL_IOCONFIG; NOCONFIG on this portable) — the earlier
  "Telemetry VIO quirk" was this Massi gap; Phone access / de-access "code present" flags ← the codes. Derivations run only for
  records that actually change (untouched records stay byte-identical; verify anchors for each).
- **Rule audit independent of the radio's state:** every OEM Editable rule on a Massi field was listed and matched — added
  Emergency Remote Monitor Decode (greyed + forced on with Remote Monitor Decode), QCII Basic Sel Call / Sel Call timer
  (need Sel Call encode), TX Signaling System greyed on RX-only channels.
- **OPEN:** RC_EMERCALLHT = 500 prompts (1000/4000 clean) — moot, the field is NA/hidden on this radio.
- **Round 4 HW RESULTS (Spare-05, 2026-12-23; restored after, only the 0x000C write counter differs from the backup):**
  General Settings 35/35 OEM-equal · full sweep of accessories / buttons / scan / digital signaling / menu / network / phone /
  Cap+ / QCII / MDC systems (95 fields in ONE write) → OEM read clean, every value equal (after the fixes below) · Digital
  Emergency alarm on + a valid revert channel → clean · masters (Disable All Tones, Battery Saver Preamble + RX reset, GNSS
  off) → clean 4/4 · channel sweep (28 fields on GMRS1 analog + GMRS 5-3D digital incl. tones, ref freqs, emphasis, CC, slot,
  TOT, admit, in-call, data/UDP) → clean 28/28.
  Fixed on the way: Menu Scan / Call Log parents ← sub-items (Menu_Internal value setters); Remote Monitor Duration = OEM
  `MUL×(raw+1)×10` (Massi wrote 20 s as 30 s); Digital Emergency revert validation (None invalid with the alarm on; Selected
  invalid if any zoned digital channel is RX-only or has a non-group TX contact — Spare-05 has private-call contacts → OEM
  error; Massi now shows the OEM's reason inline and only auto-picks Selected when valid); `.ctb` importer read 6 more channel
  fields (Compressed UDP header, Unmute Rule, GNSS Revert, TX/RX Signaling System, Rest Channel TOT) — importer vs live decode
  = equal on all 116 channels.
  Method lesson: a value the OEM computes from other fields (compile converters, value setters, parent menus, telemetry IO)
  can't be seen in a read-back or round-trip — only the OEM's own read of a Massi write finds it.
- ⚠ **Sweep-tool lesson:** the sweep must pick values from the UI's own per-model lists (TRBO_SETTING_ENUMS / BUTTON_ENUMS /
  the evaluated GPIO lists) — the generic OEM LOV holds values this model hides (button fn 237, Channel Select 6) and produced
  false prompts.
- **Speed-up:** `wine-gptk/bisect2.py` — the starting set is known-bad (not re-tested), the radio is restored only after a
  PROMPT, and a FIRST=… group of likely culprits is tested first.

## Motorola XPR 6550 (MOTOTRBO, first-gen / Matrix family) — ⚠️ Beta: read + FIELD-EDIT write HARDWARE-PROVEN on his radio (2026-12-14, incl. persistence across a radio reset + byte-identical revert — see §1); **structural (add/delete) write is now HARDWARE-PROVEN (2026-12-15): a committed add+delete channel round-trip persisted across two radio resets and returned the codeplug byte-identical to the pre-test backup (all 173 part-0x80 items). Fix that unblocked it: a NEW ISH item is sized by the FIRST write's byte count, so a create must write the whole record in one RcmpWriteIshItem (the old 0x80-chunked path allocated 128 and failed IshOffsetOutOfRange on byte 129); plus the radio keeps a reserved 128-byte 0x0FFB record at id=channel-count that must be preserved and skipped when allocating a new id, and an intermittent channel-enum under-report needs a read backstop. ⚠️ LESSON: on this radio `commit=false` still PERSISTS writes to flash — it only skips the RESET; never treat a write/delete probe as non-persisting.** **❌ RETRACTED — the "FULL 1:1 COVERAGE AUDIT PASSES (2026-12-14)" claim was WRONG (owner-caught 2026-12-17).** That audit missed, at minimum: the entire **Security / Privacy screen** (there was no nav node and no ARC4 key entry — the owner's words: "YOU FUCKING ARE MISSING THE FUCKING PLACE TO PUT THE ARC4 KEYS IN"); the **per-field context-help pane** every OEM page carries at the bottom; the **draggable help/field splitter**; and the toolbar **Clone** button. An audit that drove screens from a `.ctb` but never diffed the Massi nav+chrome against the OEM nav+chrome screen-by-screen is NOT a 1:1 audit. **Beta STAYS.** Lesson re-logged: do the field-by-field AND screen-by-screen AND chrome diff against the real CPS before ever writing "1:1" (THE MAIN RULE). See the 2026-12-17 block below + a fresh full image audit of all 60 OEM screenshots in progress.

> 🔍 **2026-12-19 RE-AUDIT ROUNDS 1–4 (after v1.0.14; pre-v1.0.15, NOT yet released).** 60 OEM photos re-audited by
> independent reviewers against fresh Basic+Expert dumps of every Massi screen (`_dump4.cjs`), fix → re-dump → re-audit.
> Ground truth for behaviour = the decompiled Motorola code (scratchpad `moto_decomp2/`), not guesses:
> - **Tree:** Scan / Roam / Capacity Plus are TOP-LEVEL folders (siblings of Channels), not inside it (IMG_0417 zoom).
>   Zones are ordered by stored `ZP_ZI` — Motorola `CompileLogic.ZP_ZI_Unpaking` sorts by it on every read; there is NO
>   "Channel Pool last" rule (IMG_0429: a later zone sits after the pool). His pool is ZI 1 → first. Not a gap.
> - **Bugs found + fixed:** Phone **Pause Duration** decoded ×20 — real scale is **×500** (FieldAttribute 500–10000/500,
>   default 4000; Spare-01 byte 8 = 4000 = the .ctb's `RC_DTMFPTM` inside `CNV_SYS_CMP_TYPE`); `.ctb` import read the wrong
>   tag (0). Telemetry Text Message column was rendered before the messages loaded (showed only None). TPL spinner wrote
>   the pre-step value (listener was `input`, spinner fired `change`).
> - **Telemetry:** the XPR 6550 PORTABLE has NO telemetry block (CPLayout TEL_* exist only for MATRIXREPEATER 0x95 and
>   NEOD/MORPHEUS 0x1000; the radio's type list has none). Massi shows the 6 OEM rows greyed + one line. Deliberate.
> - **OEM write normalisation:** `CompileLogic.SortScanMembers` sorts scan members by RX freq (Slot 1 first) on every write;
>   its comparer never ranks "Selected" lower and .NET insertion-sorts short lists, so "Selected" never moves → Massi sorts
>   each run between "Selected" entries (`trboOemScanOrder`).
> - **OEM greying rules (Constraints DLL):** emergency fields off when Alarm Type = Disabled (+ Polite/Hot-Mic mode rules);
>   Auto Scan off when Scan/Roam List None or Roam; Allow Talkaround off on simplex or RX Only; Private Call Confirmed off
>   when RX Only; Priority Alert on only if Disable All Tones off AND a scan list has a Priority 1 member.
> - **Screens:** Basic/Expert field sets per OEM for Device Info / Network (4-octet IP control) / Signaling / Accessories /
>   Scan / Security / One Touch / channel Top / every contact editor; contact tree nodes open OEM form pages (Phone too);
>   Scan + RX + Roam/Voice/Data = Available | Add>> / <<Remove | Members dual lists (Set/Clear Priority 1/2 on Scan);
>   editable Telemetry / MDC / QCII grids; QCII system grid = separate Tone/Code columns; DPL Code = 3-digit text box;
>   Frequency/Offset = text boxes; digital layout per IMG_0429; ▶ row-header column (with type icon) on every grid,
>   first row current on entry; Sites [Add] [Delete]; Text Messages page; title bars, title-case headers, tree icons.
> - **HW proof (Spare-01, all reversible, fresh-read verified, OEM CPS read ZERO errors after each batch):** zone reorder,
>   MDC Call ID, QCII tone, scan member + Priority 1 (structural add/delete), digital contact Call ID (23/23); Pause
>   Duration 4000→4500→4000 + scan members written in OEM freq order (12/12).
> - **Not built (outside the codeplug screens) — OWNER DECISIONS 2026-12-19:** OEM **Edit menu = DON'T BUILD** (owner).
>   **Device ▸ Recover = DON'T BUILD**: decompiled `Operation.PCRRecoverFirmwareBatchOpForConfig` extends
>   `PCRUpgradeFirmwareBatchOpForConfig`. Purpose (owner): reset a LOCKED or CORRUPT codeplug to factory. Mechanism (code): it takes a
>   firmware+codeplug package (`PCRFirmwareCodeplugPairGroup`), builds a factory codeplug (`GetSyncDataForRecover`) and pushes both
>   through `UpgradePCRRadioBatch` = the firmware-update call (same path as the REMOVED flasher that bricked 2 radios);
>   a forgotten codeplug password alone is already handled by the .ctb unlock tool;
>   the other Recover jobs restore licenses from Motorola's back-office server. Recovering a dead radio = real Motorola CPS on
>   the Win7 box, never Massi. Device ▸ Update / Convert (firmware) likewise never; language packs, Features (license
>   purchase), Remote (OTA programming) not built.

> ✅ **2026-12-19 (after v1.0.13): nav TREE + zone GRID now 1:1.** Tree = exact Motorola CPS tree (IMG_0384/0415/0429): root
> XPR 6550, leaf node per system/contact/list/zone/channel, Scan/Roam/Capacity Plus under Channels, Channel Pool in codeplug order,
> ⊟/⊞ folders (19/19 real-click checks). Zone + Channel Pool grids EDITABLE in place with the OEM columns (Position, Channel Name,
> Bandwidth, Scan List, Scan/Roam List, Auto Scan, Color Code 0-15, Repeater/Time Slot, Allow Talkaround, Site/Cap+ Voice/Cap+ Data
> List; N/A per channel type) + drag-to-reorder (9/9). Cap+ Site/Voice/Data list refs made writable (CPLayout @124/108/112).
> OEM-PROOF: Spare-01 read clean in the Motorola CPS after the v1.0.13 E2E writes.

> 🔍 **2026-12-19 FULL 1:1 AUDIT — 60 OEM screenshots × Massi (498 fields, 4 independent reviewers) + OEM metadata + real-click
> menu reachability. Fixed + verified E2E (35/35 UI checks with MASSIMO.CTB; live read-only on Spare-01; reversible writes on
> Spare-01 incl. the Sites regression):**
> - DATA-SAFETY: Sites refs kept FULL end-to-end (live read stripped the type → Site1 Voice List1 0x0FA70000 became None on ANY
>   list write); Site RX Group dropdown = Cap+ RX groups (CPLayout 4001, was Digital). "Selected" (0x0000FFFF) in scan P2/TX
>   Designated/members + roam members now carried verbatim (was dropped or rewritten as 0x0FFBFFFF); rebuildListMembers keeps
>   non-channel refs instead of silently dropping them. Cap+/Digital RX member lookups by contact KIND (Cap+ #0 showed "Massimo").
> - Channel: TPL Code = OEM 42 codes (+8Z/9Z/0Z, no raw freqs); TPL Freq = OEM 42; DPL = OEM 83-code dropdown 3-digit; Offset =
>   real TX−RX (was hard-coded 5.00000); 6-decimal freqs; squelch-type greying; digital editor = OEM IMG_0429 layout (rest Expert).
> - One Touch: OEM Mode/Call Type lists (were guessed); new Channel column (OTC_HMREVTITEM @10); .ctb used the contact call-type map.
> - Basic Privacy Key now writable: index 1-255 → OEM table (key material in ~/.massi/mototrbo.json "basicPrivacy", never in repo).
> - Device Info: Serial = RS_SERIALNUM / Security partition 0x81 type 4112 (was a 64-hex hash); Last Programmed = RI_LPG* /
>   item 0x47 (was factory date). Digital Emergency Revert on .ctb import. Telemetry 9 columns, QCII contact 7 columns, RX Contacts
>   column, Menu sections, Analog signaling section, MDC Emergency section, QCII tone+Code rows, dual-list Add>>/<<Remove +
>   readable headers, Zone List order, Basic view default, OEM help found in nested Desktop folder, Clone/Reports/View in visible menus.
> - HELD on purpose: Radio IP edit (link hard-codes 192.168.10.1 — would lock Massi out until DHCP discovery exists); add/delete
>   MDC/QCII/Digital Emergency systems (structural, referenced by contacts/channels — needs HW validation); inline zone-grid edit.
> - N/A (verified): ARS/TMS Radio ID, Forward to PC, Voice Only — not in the Matrix CPLayout; Signaling System = MDC only by CPLayout.

> ✅ **2026-12-19 (v1.0.11) — ENHANCED PRIVACY KEYS LOAD FROM MASSI + REAL RADIO CLONE. HW air-tested on 3 radios.**
> - **Keys:** the 40-bit key lives in ENHPRI_CMP_TYPE (0x0FAB) `ENHPRI_PKEY` = Bch @1, 5 bytes (decrypted Matrix
>   CPLayout; OEM `PCR.CMDBLL.SpecialLogic` copies the key into this field before compile). **The radio only installs a
>   key when the 0x0FAB item is CREATED; an in-place OVERWRITE is stored and reads back but does nothing on-air.**
>   Massi writes changed key slots DELETE (session 1, no reset) → CREATE (session 2, commit) — `mototrbo_privacy.ts`
>   `planKeyWrites` + main `trboRunPlannedWrite` (with a recovery session). Radio hides values on read, so Massi keeps
>   a local key store `~/.massi/privacy_keys.json` (0600; filled on Write and by `.ctb` import). Security screen =
>   editable + **Load saved keys onto radio**. Air tests vs Massimo, clear audio: Spare-04 (script), **Spare-03 and
>   Spare-02 via the Massi UI** (Read → Security → Load saved keys → Write). The earlier "secure store / can't" note
>   was WRONG. Basic Privacy Key write byte still unmapped.
> - **Clone (Device ▸ Clone)** is now a real clone (`mototrbo_clone.ts`): source = last live read; target gets its own
>   Radio Name + Radio ID; Preview (read-only) → Write (re-read drift guard). Part 0x80 only; keeps target serial,
>   calibration, CPS password; loads saved keys. Same algorithm cloned 5 spares on HW (IDs 100-104).
> - **Radio ID (RC_RADIOID @0xA2) = packed BCD** (was mis-read as binary: 104 showed as 260). Fixed + live-read proven.
> - `.ctb` zone membership grouped by ListID (116/116 vs MASSIMO.CTB).
> - Supersedes item 8 below (Clone "gated") and the "redacted → can't load" notes.
> 🩹 **2026-12-17 — Security/Privacy screen + context-help dock + draggable splitter BUILT (owner-driven).**
> The owner compared Massi to the real CPS and found whole missing pieces. Built this session:
> - **Security screen** (new nav node under Digital, view `view-trbo-security`, `renderTrboSecurity`): 1:1 with the
>   OEM Security page — Privacy Type dropdown (None/Basic/Enhanced = RC_PRVCYSVCTP, wired through the shared
>   settings-edit path), Basic Privacy Key (number, disabled unless Basic), **Add/Delete + the Enhanced-Privacy
>   (ARC4) key table (Key ID | Key Alias | Key Value)** — the "place to put the ARC4 keys." The table edits the
>   `0x0FAB` ENHPRI items; write-back via new `applyPrivacyKeys` in `mototrbo.ts` (create/overwrite/delete flow
>   through the existing structural-write + dynamic-size-integrity path; `MOTOTRBO_ENHPRI_LEN=40`).
>   SECURITY/correctness: the radio **redacts key values on read** (returns zeros — OEM help `ENHPRI_PKEY`
>   "shown as Ø"), so `privacyKeysFromItems` flags all-zero keys `redacted` and the UI shows "Ø"; a blank value
>   on an existing key PRESERVES the radio's key bytes (a plain round-trip never wipes a key) — 6 new
>   `verify.ts` anchors guard this (read/no-op byte-identical/redacted-preserve/add/delete). HW write NOT yet
>   exercised (gated behind the usual show+confirm+backup Write).
> - **Context-help dock** (`#trboHelpDock`, bottom of content, MOTOTRBO-only): shows the real OEM help text for
>   whichever field is focused, on every field-screen. Driven off each control's `data-sf`/`data-help` key →
>   OEM help topic. COPYRIGHT-SAFE: Massi ships NO Motorola prose — `src/codeplug/mototrbo_help.ts` is only a
>   parser; main `mototrbo:help` reads the user's OWN installed `resources/help_en-us.xml` at runtime (candidate
>   paths + `MASSI_MOTOTRBO_HELP_XML` env) and parses ~1800 field topics. If the CPS isn't installed the dock
>   shows a one-line "install the CPS" note. (Same rule as never committing vendor binaries — the public repo
>   redistributes none of Motorola's help text.)
> - **Draggable splitter** (`#trboHelpSplit`): the OEM's movable form/help divider — drags `--trbo-help-h`.
> STILL OPEN after this (do NOT call MOTOTRBO 1:1): (a) **Clone** toolbar action not built; (b) **Basic Privacy
> Key** write byte not mapped (reads blank on all radios anyway — PRIVACY_SERVICE 0x73 offset unverified);
> (c) **channel-modal per-field help** not wired (modal controls use app-internal `data-tf` names, not OEM field
> keys — needs a tf→OEM-key map); (d) privacy-key HW write unexercised.
>
> 🔬 **2026-12-17 (later) — FULL 27-SCREEN EXPERT-VIEW AUDIT (owner's IMG_0443–0469, the radio-wide + Signaling**
> screens in **Expert View**, driven against his real XPR6550 serial 037TPGH815, fw R01.12.17). Result: only TWO
> gaps across all 27 screens.
> 1. **Security → "Restricted Access to System" (RAS) — BUILT this pass (read-only display).** The OEM Security
>    page (IMG_0456) has a 2nd section after Privacy: RAS, with Add/Delete + a Key Alias/Key Value table. RAS is an
>    **Available-for-Purchase** feature (`CFS_RAS = CFS_DISABLED`, `Applicable="NA"` on his radio and on every
>    codeplug we have; it is NOT in the Device Features list), so the table is empty. Massi now renders the RAS
>    section on the Security screen (`renderTrboSecurity`) mirroring the OEM: Key Alias/Key Value table + disabled
>    Add/Delete + an honest "Available for Purchase / read-only" note. Parser = `rasKeysFromItems`
>    (`mototrbo.ts`, type **0x0F7C** RASDATA_CMP, keyId@0 · 56-bit key@1 · UTF-16 alias@8, offsets from the
>    decrypted Matrix CPLayout RASDATA_CMP_TYPE IshType 3964) + `.ctb` parse (`ctb.ts` RASDATA_CMP_TYPE). WRITE is
>    intentionally NOT built — RAS is unlicensed and there is no populated RAS codeplug anywhere to byte-validate a
>    write against (same posture as Basic Privacy Key). Build+typecheck+verify all green.
> 2. **Device Information → "Language Pack Memory Usage" pie/table — still unbuilt (cosmetic).** His Device Info
>    (IMG_0448) shows a 2nd pie (Free / Español es-co / Français fr-fr). Massi builds only the Codeplug Memory pie.
>    Read-only accounting, no programmable field behind it — low value, left for later.
> Everything else on all 27 Expert screens is 1:1: General Settings (all 8 sub-sections), Device Info (model/
> features/codeplug-memory), Accessories+GPIO, Buttons (radio/accessory/one-touch/number-key), Text Messages,
> Telemetry, Menu (all sub-sections), Network (incl. CAI Network + Max TX PDU Size — a previously-flagged gap now
> CONFIRMED closed), Signaling Systems (MDC, Quik-Call II, Digital Emergency, Capacity Plus Emergency, Phone).
>
> 🔬 **2026-12-17 — FULL 60-IMAGE OEM AUDIT COMPLETE (read every OEM CPS screenshot IMG_0379–0438, fine-tooth).**
> The owner-caught "Other (Massi editors)" junk node was the tip of a NAV-STRUCTURE divergence. Ground-truth OEM
> tree (root `XPR 6550` → **Device Information** page): General Settings · Accessories · Buttons · Text Messages ·
> Telemetry · Menu · Security · Network · ▸Signaling Systems{MDC·Quik-Call II·Digital Emergency·Capacity Plus
> Emergency·Phone} · ▸Contacts{MDC·Quik-Call II·Digital·Capacity Plus·Phone} · ▸RX Group Lists{Digital·Capacity
> Plus} · ▸Channels{zones→channels, + **Channel Pool**} · ▸Scan{Scan page + List1} · ▸Roam{List1} · ▸Capacity
> Plus{Voice·Data·Sites}. There is **no** "Radio Information", "Program Key", "Digital Signaling", or "Other" node.
> **FIXED 2026-12-17:** removed "Other (Massi editors)"; folded **One Touch Access** + **Number Key Quick Contact
> Access** back onto the single **Buttons** page (OEM has them as sections of Buttons, not nodes); moved the
> signaling-overview to a **Digital / Analog** child under Signaling Systems; renamed root nav to **Device
> Information**. Nav order now matches the OEM tree. Typecheck/verify/build clean; verified on-device (sample .ctb
> auto-loaded, nav screenshot).
>
> REMAINING MOTOTRBO GAPS the image audit confirmed — STATUS UPDATED 2026-12-17 (later session):
> 1. ✅ **DONE — Channel editor is now a full OEM-style PAGE** (`Top | RX | TX` anchors), not a modal. Inline in
>    the Channel List view: blue title bar, Top/RX/TX anchors, side-by-side RX then TX sections with an
>    Offset(MHz)+Copy RX→TX helper, ◀ Channel List / ↑Prev / ↓Next, and LIVE auto-apply (OEM pages apply on
>    change — no OK/Cancel). All 69 byte-validated `data-tf` controls carried over from the old modal (VOX,
>    Power Level, RX Only, Allow Talkaround, separate RX/TX tone + signaling, DPL octal/invert, etc.). Verified
>    on-device against the N4HDF sample (87 ch; name edit updates the title + enables ⬆ Write). `openTrboModal`
>    kept its name but now renders the page; `trboChannelSectionsHtml()` + `trboToggleSections(root,ct)` +
>    `trboApplyField()` in renderer.ts; `#trboChPage` container in index.html.
> 2. ✅ **DONE — One Touch Access + Number Key Quick Contact Access are EDITABLE** on the Buttons page
>    (Mode/Call Type/Call List/Text Message; number-key 0–9 Mode/Call), write-back via `applyOneTouch`(0x0FB1) +
>    `applyProgramKeys`(0x0F8C). 5+5 verify.ts anchors PASS.
> 3. ✅ **DONE — Text Messages (Quick Text) EDITABLE** (inline inputs + ✕ delete + +Add), write-back via
>    `applyQuickText`(0x0FBB). 5 verify.ts anchors PASS.
> 4. ❌ **GAP (my earlier "NOT A GAP" was WRONG) — Accessories must be a GPIO Physical Pins TABLE.** The real OEM
>    Accessories screen (IMG_0379) is a per-pin table: **Pin #4 / Pin #9 / Pin #12**, columns **Feature / Active
>    Level (Low/High) / Debounce (checkbox)** — NOT the flat 4-field "Accessory Settings" form Massi shows. The
>    `GPIO Physical Pins` wording is literal, not a synonym for the flat fields. REBUILD as the pin table. (Being
>    fixed in the re-audit pass 2026-12-17.)
> 5. ⏳ **OPEN (presentation) — Contacts & RX Group Lists flattened** vs OEM per-signaling-type nesting
>    (Contacts: MDC/Quik-Call II/Digital/Capacity Plus/Phone; RX: Digital/Capacity Plus). Functionally all
>    contact kinds + RX lists are editable today; OEM splits them into sub-nodes. Deferred (reorg, not missing data).
> 6. ✅ **DONE — Channel Pool node added** under Channels (nav `data-view="chanpool"`): jumps to the Zone List and
>    auto-selects the `isPool` master pool (holds unassigned channels). Verified on-device (empty on the sample —
>    all 87 ch are zone-assigned, which is correct).
> 7. ✅ **DONE 2026-12-17 — Roam List + Capacity Plus Voice/Data/Sites screens FULLY EDITABLE + WRITABLE.**
>    Built from the decrypted CPLayout, byte-validated against his real codeplug + the DMR sample, and validated on
>    device. The radio IS entitled (Device Information ▸ Device Features, IMG_0430: Capacity Plus Single-Site AND
>    Multi-Site = "Free") and the OEM CPS renders these editors for the SAME conventional sample — Roam/List1 and
>    Cap+ Voice/Data List1 + Sites as the Available/Members dual-list (IMG_0413) and a Sites table.
>    **Editable UI:** Roam/Voice/Data = per-list name + Available|Members dual list (click a row to move) + (roam)
>    RSSI threshold input + add/delete list; Sites = per-row Site ID / alias text + Voice/Data/RX-group dropdowns +
>    add/delete site. Dirty edits flow through `listEdits.{roam,capVoice,capData,capSites}` → the SAME HW-proven
>    write machinery as scan/RX-group lists (`applyListEdits`/`applyListName`/`rebuildListMembers` +
>    `rebuildSiteList`/`applyRoamHeader`/`applySiteListHeader`). Offsets mined from the decoded XML
>    (`CAPACITY_PLUS_UCL_DLL`, `LCP_STLST_DLL`, `CP_SCNROAMLISTIT`, `SSP_RSSITHRFORROAM`) and byte-validated:
>    9/9 offline against his real codeplug + 13 `npm run verify` anchors (roam/voice/site no-op byte-identical,
>    member add→remove byte-identical, roam RSSI signed-byte, site-row refs round-trip). On-device (DMR sample
>    `.ctb`): Roam "DMRVA" RSSI −108 with 86 digital Available, click-to-add moves a channel to Members and dirties
>    Write; Voice/Data "List1"; Sites row Site1/List1 (= OEM IMG_0428) with populated dropdowns; 0 console/page errors.
>    Dynamic-size integrity (`mototrbo_integrity.ts`) already covers these list types (DBSL + ASSC pairings), so
>    member/site count changes recompute `0x000a` correctly. Add/delete WHOLE lists is gated on a live radio read
>    (`trboFileMode`) — a `.ctb` import has no ISH base to thread the member chain (same posture as new scan/RX lists
>    + the `.rdt` import). ⚠️ His radio is conventional, so a POPULATED Cap+ write has not yet been exercised on HW;
>    the encoders are byte-proven against his real data + the DMR sample, the same safety bar as the shipped scan
>    editor. (Built + validated 2026-12-17.)
> 8. ✅ **DONE 2026-12-17 — Clone** (Device ▸ Clone). Wired to an honest, brick-safe modal. Massi's write path is a
>    DIFF against the items read from the CONNECTED radio (no whole-codeplug image write), and a true cross-radio
>    clone is a whole-image transfer that can only be HW-validated with a SECOND physical radio (none available).
>    Per the brick-safety rules (two radios lost to firmware flashing; writes persist to flash; never ship an
>    unvalidated destructive write) the one-click cross-radio clone stays gated. The modal gives the real workflow
>    (Read source → review → connect target → Write through the HW-proven path) and a non-destructive **self-test**
>    (read → write-back no-op) that proves the clone/write path on his single radio. No guessed/untested write ships.
> 9. ✅ **DONE 2026-12-17 — Reports** (File ▸ Reports… + toolbar 📊). Read-only printable codeplug report built from
>    editor state (Device Information + Codeplug Memory Usage + Channels + Zones + Scan/RX-Group/Roam + Capacity Plus
>    Voice/Data/Sites), shown in a modal with **Print / Save PDF** (prints the report alone via a hidden iframe).
>    Verified on device vs the sample `.ctb` (all 9 sections, 87 ch / 8 zones, 0 errors).
> 10. ✅ **DONE 2026-12-17 — Basic / Expert View toggle** (View ▸ Basic / Expert, checkmarked). Faithful to the OEM's
>    global view filter. OEM field tiering is NOT in the decrypted CPLayout (pure byte-layout) nor the ModelTiering
>    file (model/feature visibility only) — it lives in the OEM UI DLLs — so Massi ships the full superset (Expert,
>    default) and tags its own "Advanced (Expert View)" sections (General Settings + the channel editor's Advanced
>    block) `.trbo-expert`; Basic view hides exactly those (`body.trbo-basic .trbo-expert{display:none}`). Verified on
>    device: toggling flips the body class + checkmarks; 0 errors.
> 11. ✅ **DONE 2026-12-17 — Device Information page**: `info` view now renders the hardware IDs the OEM shows —
>    Model Number, Tanapa, Serial, Firmware Version + ID, Flashcode, Frequency Range, Bootloader Version, Codeplug
>    Version, Last Programmed (+ source) — plus the Device Features entitlement table (already present). Parsed from
>    the `.ctb` RADIO_SECURITY_INFO block (RS_*/CS_*); verified on device vs the sample. The live-radio read path does
>    not yet carry the RS_* fields (separate partition); they show on `.ctb` import, blank on a bare live read —
>    honest partial on that one path only. **Codeplug Memory Usage — DONE 2026-12-17**: `renderTrboInfo` now renders a
>    conic-gradient pie + Description|Percentage|Size(bytes) table (mirrors OEM IMG_0430). Computed in `main.ts` from
>    the REAL items read off the radio: Used = Σ part-0x80 ISH item `data.length`; "Channels and Zones" = types
>    0x0FFB (channels) + 0x0FFC (zone headers) + 0x0FFD (zone/pool assignment lets); "Other" = the rest; Total = the
>    XPR 6550 App_Partition capacity constant **162740** (the value the OEM reports for this model — a per-model device
>    constant, not in any decrypted file, documented as observed); Free = Total − Used. Shown on a **live radio read**
>    only (the `.ctb` import is XML and carries no raw ISH byte sizes — panel omitted there, honestly). Pie math
>    verified on device; the live byte-accounting runs against his radio on the next read. Language-Pack Memory Usage
>    is still not shown (separate accounting; low value).
> 12. ✅ **DONE — Buttons** One Touch + Number Key sections correct, AND **2026-12-17 the Radio-vs-Accessory split
>    is now 1:1** (vs OEM IMG_0380): the Buttons page renders Top (Emergency Short Press / Long Press Duration) →
>    **Radio Buttons** table (Orange / Side 1-3 / Front 1-2 × Short Press | Long Press) → **Accessory Buttons** table
>    (Orange / No Dot / 1-Dot / 2-Dot × Short|Long) → One Touch Access → Number Key. All controls bind by `data-sf`
>    so the split is pure presentation; `renderTrboControls` buckets `CBP_ACCY*`=accessory, other `CBP_*`=radio,
>    `RC_*`=durations. Verified on device vs the sample (Side 1 Monitor|Permanent Monitor, Side 2 Scan|Nuisance, Front
>    1 Zone Selection, durations 100/1000 = OEM IMG_0380); 0 errors.
> **ALL FOUR remaining chrome items CLOSED 2026-12-17** (items 8–11 above): Clone (honest brick-safe modal — the
> destructive cross-radio one-click write stays gated because it needs a 2nd radio to HW-validate; the guided
> Read→Write workflow + non-destructive self-test ship), Reports (read-only printable report + Print/Save-PDF),
> Basic/Expert toggle (global view filter over the `.trbo-expert` Advanced sections), and Device Info Codeplug Memory
> Usage (pie + table, computed from the real items on a live read; exact byte accounting, no guessing). None ever
> gated a *programmable field* — the editable screen/field/option surface was already 1:1. Language-Pack Memory Usage
> remains the only unbuilt chrome (separate accounting, low value). **Beta status is an owner call**; the chrome gaps
> that kept it Beta are now closed.
>
> ✅ **2026-12-17 (continued re-audit "IS IT 1:1? KEEP GOING", owner supplied the OEM screenshots + CPS) — more real
> gaps found + closed, driven on device vs the sample `.ctb`, 0 console/page errors:**
> - **View ▸ Help Pane toggle** — the OEM context-help dock was built + shown-by-default but the OEM menu item was
>   `disabled` with a stale unchecked box. Wired `toggleTrboHelp`/`setTrboHelpVisible` (flips `body.trbo-help-on`,
>   syncs the ✓). Verified on→off→on.
> - **Typed Contacts + RX-Group sub-trees (owner chose "mirror the OEM typed sub-trees").** The OEM splits Contacts
>   into MDC / Quik-Call II / Digital / Capacity Plus / Phone and RX Group Lists into Digital / Capacity Plus (IMG_0385/
>   0401); Massi had single consolidated nodes. Rebuilt the nav as `navgrp`/`navsub` typed sub-nodes (`data-ctkind`/
>   `data-rxkind`), each a filtered view of the existing editor (`trboCtFilter`/`trboRxFilter`, `wireTrboTypedNav`),
>   with per-kind grid headers + titles. Verified against the sample: MDC 1 / QCII 1 / Digital 13 / Cap+ 1 / Phone 0;
>   RX Digital 1 / RX Cap+ 1. Contact kinds were already parsed; the typed tree is pure UI over them.
> - **Capacity Plus RX groups — fully EDITABLE + WRITABLE (2026-12-17).** (`CAPPLUS_RX_TG_LIST`, header type 4001 /
>   let 4000.) The OEM renders RX ▸ Capacity Plus as the SAME editable dual-list as RX ▸ Digital (IMG_0413:
>   Available | Add/Remove | Members), so Massi does too — editable name + member dual-list + add/delete whole list.
>   Write reuses the proven `applyListEdits`/`applyListName`/`rebuildListMembers` machinery with the Cap+ member
>   contact type (0x0FA2); **Cap+ Group = CAPPLUS_CTYPES value 1, not 2** (the digital CALL_TYPES Group value), so the
>   member pool filters `kind==='capplus' && callType===1`. Integrity already covers 4001/4000 (ASSC-paired); 5 new
>   `npm run verify` anchors (no-op/add/remove byte-identical, 0x0FA2 ref, rename). Same safety bar as the Cap+
>   Voice/Data editors: byte-validated offline, but a POPULATED Cap+ write is not HW-exercised on his conventional
>   radio. Driven on the sample (List1, add/remove member → Write dirty), 0 errors. (Was read-only; made editable to
>   match the OEM screen + the Cap+ Voice/Data decision.)
> - **Zone grid enriched to mirror the OEM per-position columns (2026-12-17).** The OEM zone view (IMG_0415) is a wide
>   grid: Position | Channel Name | Channel Bandwidth | Scan List | Scan/Roam List | Auto Scan | Color Code |
>   Repeater/Time Slot | Allow Talkaround | Site List | Cap+ Voice/Data List. Every one of those columns is a CHANNEL
>   field, 100% editable in Massi's Channel editor (IMG_0429, audited complete). Massi's zone view showed only
>   # | Channel | RX; it now adds the most-used params inline as READ-ONLY (BW kHz, CC/TS, Talkaround) with a caption
>   that channel params are edited in the Channel editor (same as the OEM: a row opens the channel). The editable
>   controls stay membership + order ("Drag channels to desired position"). Driven on the sample, 0 errors. (Full
>   inline editing of all 12 columns per position would just duplicate the Channel editor; field coverage is already
>   complete, so this is a presentation mirror, not a missing capability.)
> - **MDC Contacts grid columns corrected to the OEM (2026-12-17).** IMG_0399 (Contacts ▸ MDC) shows 3 columns:
>   Contact Name | Call ID (Hex) | **MDC System**. Massi's MDC grid showed Contact Name | Call Type | Call ID (Hex)
>   — wrong column 2/3 and missing the MDC System column. Fixed the `analog` grid header + `col34` to render
>   Call ID (Hex) + the resolved MDC System name (via `trboMdcSystems`/`AU_MDCSYS` ref). Driven on the sample →
>   `1 | (blank) | 003A | "LE MDC"`, matching the OEM. (Call Type `anType` + Revert Channel stay in the detail
>   editor — real `AU_CALLTYPE`/`AU_RVRTPERS` codeplug fields; kept there as a superset, not shown in the grid.)
> - **Phone System "Pause Duration (ms)" was MISSING — now added (2026-12-17).** IMG_0397 (Signaling ▸ Phone ▸ Sys1)
>   shows the DTMF section with FOUR fields: Pretime / TX Tone Duration / TX Tone Interval / **Pause Duration**. Massi
>   rendered only the first three — a prior note wrongly called Pause Duration "correctly excluded" (it was reasoned
>   from the report XSL + help, but the actual CPS SCREEN binds it). Mapped to **`CS_DTMFPTM` Byte @21** in the phone
>   block (from the decrypted CPLayout `CPLField` list — it sits between Pretime @20 and System Name @22), same
>   byte×20 ms scale as Pretime (OEM default 4000 ms = byte 200). Added to both the live (`phoneSystemFromItems`/
>   `applyPhoneSystem`) and `.ctb` (`ctb.ts`) paths + 2 verify anchors. (This sample's `.ctb` omits the element → it
>   imports 0; a live radio read carries the real raw byte, which is why his codeplug shows 4000.) The Phone System
>   screen is now 1:1 with the OEM (8 fields). **Lesson: audit against the CPS SCREEN, not the report/help field list.**
> - **Channel ROAM-list assignment was MISSING — now editable (2026-12-17).** The channel stores TWO scan refs:
>   `CP_SCANPERSLISTIT` @0x0C (Scan 4081, already parsed) AND **`CP_STSRCHLSTIT` @0x68 (Roam / ST_SRCH 4010)** —
>   Massi never parsed/wrote the roam ref, and the channel editor's single "Scan/Roam List" dropdown (OEM IMG_0429)
>   offered ONLY scan lists. So a digital channel could not be assigned a Roam list. Fixed: parse/encode
>   `roamListRef` @0x68 (+ `capVoiceRef` @0x6C / `capDataRef` @0x70 / `siteListRef` @0x7C read-only for the wide grid),
>   both the live and `.ctb` paths; the "Scan/Roam List" dropdown (`trboScanRoamRefOpts` + `scanRoamRef` apply) now
>   lists scan AND roam lists and routes the pick to the right ref (mutually exclusive). Added `roamListRef` to the
>   main.ts channel-edit allowlist; verify anchor locks @0x68 (parse + round-trip + edit-isolation). Driven on the DMR
>   sample → the dropdown shows `None | Richmond (Scan) | DMRVA (Roam)`. No-op stays byte-identical. Offsets from the
>   decrypted Matrix CPLayout `CP_STSRCHLSTIT`/`CP_TRUNKCHANLISTIT`/`CP_DATAREVCHANLISTIT`/`CP_LCPSTLSTIT`.
> - **Channel Pool / zone member grid widened to the OEM column set (2026-12-17).** IMG_0415 (zone) / IMG_0417
>   (Channel Pool) show 11 columns: Channel Name | Channel Bandwidth (kHz) | Scan List | Scan/Roam List | Auto Scan |
>   Color Code | Repeater/Time Slot | Allow Talkaround | Site List | Capacity Plus Voice List | Capacity Plus Data
>   List. Massi showed only a 3-param subset (BW / CC·TS / Talkaround). Now the pool + zone grids render the full OEM
>   column set READ-ONLY (`trboChWideCells` + `TRBO_ZONE_COLS`, refs resolved to list names via `trboRefName`) — every
>   column is a channel field edited in the Channel editor (unchanged), so this is a presentation mirror, not new
>   editable state. "Scan List" is the analog column, "Scan/Roam List" the digital column (one populated per type).
>   Driven on device: digital channel row shows `BW 12.5 | Scan "" | Scan/Roam None | Auto — | CC 1 | TS 1 | TA — |
>   Site None | Voice None | Data None`, matching the OEM. (RX/TX stay in the Channel List grid + editor, as the OEM
>   does — the OEM wide grid has no freq column.)
> - **Digital + Capacity Plus contact grid columns corrected to the OEM (2026-12-17).** IMG_0403 (Contacts ▸ Digital)
>   shows **Contact Name | Call ID | Route Type**; IMG_0405 (Contacts ▸ Capacity Plus) shows **Contact Name | Call ID |
>   Route Type | Call Receive Tone** (both in Basic view). Massi showed `Contact Name | Call Type | Call ID` for both —
>   wrong columns. Fixed the `digital`/`capplus` grid headers + the (renamed) `dataCells` to render Call ID (decimal
>   DMR ID, editable) + a **Route Type** dropdown (`DU_ROUTETYPE`/`CAPPLUSUCL_ROUTETYPE`, bits 7-6 @field byte0) +, for
>   Cap+, a **Call Receive Tone** checkbox (`CAPPLUSUCL_CALLPRCDTNEN`, bit4). Grounded in the decrypted Matrix CPLayout
>   `DU_*`/`CAPPLUSUCL_*` `CPLField` list. `routeType`/`callRxTone` were already parsed + encoded byte-validated, so the
>   inline edits round-trip. Call Type (`DU_CALLTYPE`, bits 2-0) is NOT an OEM grid column — it stays editable in the
>   double-click detail modal (superset). Driven on the sample → digital `SIMPLEX | 99 | Regular`, Cap+ `Cap Plus 1 | 8 |
>   Regular | ☑`, matching the OEM. `HEADS` generalized to variable column count; `_all` (legacy, no typed filter) keeps
>   a generic Type|ID pair so mixed kinds stay aligned.
> - **Phone contacts (`UCL_GLB_PHONE_NUMBER_LIST`) FULLY EDITABLE + WRITABLE (2026-12-17) — gap CLOSED.** IMG_0407
>   (Contacts ▸ Phone) = **Name | Number**, and his own codeplug HAS a phone contact ("Call1" / "1"), so "no fixture →
>   not parsed" was the recurring deflection. Field layout is fully in the decrypted CPLayout
>   (`UCL_GLB_PHONE_NUMBER_LIST_TYPE`, Type **76/0x004C**): let type **3977 (0x0F89)**, `listEntrySize` 46 → let 52 B;
>   **`PHNUCLELL_CALLID` Bch @field+2** (Size 11 / StringLength 22 / Terminator 0x70, same Bch codec as the phone-System
>   access codes), **`PHNUCLELL_CALLALIAS` UTF-16 BE @field+14** (Size 32 / StringLength 16). Byte 0 (`PU_OTCF`) is NOT
>   bound by the OEM Phone screen → preserved untouched. **The header is a 12-byte DLH with `headerDataAreaSize=0` — head
>   ref @[8:12], NO running-count field** (unlike the digital/analog UCL headers). Built in BOTH paths (parse) + the
>   WRITE path: `encodeContactLet` gained a `phone` branch (name @+14, number via `bchEncodePhone(num,11,22)`);
>   `rebuildContactList` gained phone to its `kinds` table with `hasCount:false` (so the header rewrite writes the head
>   ref but skips the absent count) + a `blankPhoneLet()` so Add works even when the list is empty. The Phone grid Number
>   cell is now an editable input (digits + `* # P`, sanitized), and Add/Delete are wired like the other contact kinds.
>   Integrity: the dynamic-size DBSL already includes let type 3977, so add/delete recompute `0x000a` correctly (his real
>   42-ch codeplug — which HAS the one phone entry — hits 9818 exactly). **Byte-proven:** a no-op rebuild of HIS real
>   52-byte phone let + 12-byte header round-trips **byte-identical** (validated offline against his radio backup); 6
>   `npm run verify` anchors (parse, no-op let/header, field-edit round-trip, add chain-thread, delete-all head-clear).
>   Driven on device (sample .ctb has no phone entry → Add creates an editable Name/Number row, 0 console errors). The
>   `.ctb` XML path uses the same chain machinery as the other UCL lists. Write-to-radio needs a live read (a `.ctb`
>   import has no ISH base, same posture as the other structural edits).
> - **Digital Signaling "Remote Monitor Duration (sec)" was MISSING — now added + byte-validated (2026-12-17).**
>   OEM IMG_0387 (Signaling Systems ▸ Digital) binds FOUR fields: Radio Disable Decode / Remote Monitor Decode /
>   Emergency Remote Monitor Decode / **Remote Monitor Duration (sec) = 10**. Massi's DIGSIG screen had the three
>   decodes + the two TX-wakeup timers but NOT the Duration. A 2026-12-14 audit had explicitly dismissed it as "zero
>   entries in the Matrix CPLayout, not a gap" — but that grepped the **help-node alias `DSS_RMOTDUR`**; the field is
>   actually stored as **`DSS_RMOTTXTMR`** (`CPLIntField` in block `DIGITAL_SIG_SYS` 0xFBD, `ByteOffset=1`, BitSize 8 =
>   whole byte), and his model's sample `.ctb` has it (`<DSS_RMOTTXTMR>10</DSS_RMOTTXTMR>`). Added to `DIGSIG_FIELDS`
>   with the proven **index encoding** (`display = min + raw*step`; help range min 10 / max 120 / increment 10 sec,
>   same model as `DSS_TXSYNCWAKETOT`) — the sample's decoded 10 = minimum = raw index 0; it is NOT the step-1-literal
>   exception (step is 10). Both the live (`digSigFromItems`/`applyDigSig`) and `.ctb` (`settingsFromXml`, element name
>   `DSS_RMOTTXTMR`) paths pick it up. Driven on device → the Digital Signaling screen now shows all 6 fields incl.
>   "Remote Monitor Duration (sec)". 2 verify anchors (raw 2 → 30 sec; edit 60 sec → raw 5 @byte1 only). **Lesson:
>   grep the CPLayout by the XML element name, not the help-pane alias — the help node `DSS_RMOTDUR` and the stored
>   field `DSS_RMOTTXTMR` are different strings for the same field, and the mismatch hid a real gap for 3 days.**
> - **Analog Signaling "Sel Call Tone" was MISSING — now added + byte-validated (2026-12-17).** OEM IMG_0387
>   (Signaling Systems ▸ Analog) shows FIVE fields: Call Alert Encode / Sel Call Encode / **Sel Call Tone [Always ▼]**
>   / Sel Call Hang Time (ms) / Auto Reset Timer (sec). Massi had the other four but NOT Sel Call Tone — a prior note
>   had called `RC_QCIIBASICSELCALL` "ModelTiering-hidden for a_MATRIX, so correctly omitted," which the actual CPS
>   screen of HIS radio contradicts (another ModelTiering over-exclusion, like the Phone Pause Duration miss). Added
>   `RC_QCIIBASICSELCALL` to `GENSET_FIELDS` as a List @**byte301 bit5** (RAD_CFG 0x000A), Lov **0=Always / 1=Pre**
>   (help order; "defines when the Radio ID is sent during a Selective Call"). **Polarity byte-validated against his
>   REAL radio read** (today's `trbo_backup`, which IS the IMG_0387 codeplug): RAD_CFG byte301=0x58 → Call Alert b6=1 /
>   Sel Call Encode b4=1 / **Sel Call Tone b5=0 = "Always"** (matching the screenshot) / Hang Time b3:0=8 → 4000 ms,
>   byte302=10 → Auto Reset 10 s — every adjacent field matches IMG_0387 exactly, confirming the offset + the 0=Always
>   mapping are right (NOT guessed). Both paths: live (`radioSettingsFromItems`/`applyRadioSettings`) + `.ctb`
>   (`SETTINGS_ENUM_TOKENS` ALWAYS→0/PRE→1) + renderer Lov. 7 verify anchors (the 5 analog fields read byte-exact +
>   Pre edit sets b5 only + no-op byte-identical). Driven on device: General Settings shows `Sel Call Tone` as a
>   dropdown `Always | Pre`, value 0 = "Always". (Massi groups these RAD_CFG analog fields on General Settings, per the
>   one-canonical-nav rule; the OEM puts them on Signaling ▸ Analog — same fields, Massi's grouping.) **Lesson
>   (again): the OEM SCREEN of his radio beats any ModelTiering/report inference — and when enum polarity is unknown,
>   read it off his real codeplug at a state the screenshot pins, don't guess.**
> - **Full 60-screenshot audit COMPLETED 2026-12-17** (every `det_IMG_0381..0438` crop viewed field-by-field).
>   Confirmed-covered screens with NO gap: MDC System (0389), QCII System tones + Code dropdowns (0391), Digital
>   Emergency / DESS (0393), Capacity Plus ESS (0395 — has the Contact ref + Number of Retries + Hot Mic), MDC/typed
>   Contacts grids (0399/0401/0403/0405/0407), full nav tree (0409 — Signaling{MDC·QCII·DigEmer·Cap+Emer·Phone},
>   Contacts{MDC·QCII·Digital·Cap+·Phone}, RX Group Lists{Digital·Cap+}, Channels), Digital RX Group dual-list (0411),
>   Scan List editor w/ Priority 1/2 + Talkback + PL Type + TX Designated (0419), Roam (0421), Cap+ Voice/Data/Sites
>   (0423/0425/0427), channel editor (0429), Device Info top fields (0431/0433/0438). **QCII System has NO emergency
>   sub-screen** (the nav 0409 confirms QCII/Sys1 is standalone; its emergency is handled by the Digital Emergency /
>   Cap+ ESS nodes) — and the Matrix CPLayout has zero QCIISYS_ emergency fields + his real QCII item is 48 bytes with
>   no emergency storage, so there is no QCII-emergency gap.
> - **✅ CLOSED 2026-12-17: Device Information ▸ "Device Features" entitlement table now matches the OEM 1:1.**
>   My earlier conclusion here — "the OEM names are flashcode-license-derived through a proprietary decode map we do
>   not have" — was **WRONG** (a deflection; the owner's "IS IT 1:1? IF NOT KEEP GOING" push forced the re-mine).
>   The table is NOT derived from `FD_*` flags at all: it is the **Codeplug Feature Set**, driven by the `CFS_` nodes
>   that the codeplug stores plainly in the `LTD_CFS_CMP_TYPE` block (each `<CFS_X Applicable="..">VALUE</CFS_X>`).
>   Ground truth, all on disk (no proprietary decode, nothing guessed):
>   - **Row order** = the OEM report `reports/DetailedReport.xsl` `CFS_ROW` sequence.
>   - **Labels** = the exact strings in `RFResourceRepository.dll` (parsed its .NET `.resources`: `GUI_LOOK(nodeName)`),
>     e.g. `CFS_IPSITECON`→"IP Site Connect", `CFS_LCP`→"Capacity Plus - Multi-Site", `CFS_NEPTUNE`→"Connect Plus".
>   - **Status** = the same DLL resources (`GUI_LOOK(value)`): `FREE`→"Free", `CFS_DISABLED`→"Available for Purchase",
>     `CFS_ENABLED`→"Purchased".
>   - **Which rows show** = the OEM rule `Applicable != 'NA'`. After that filter the sample XPR6550's enabled nodes,
>     in report order, are EXACTLY IMG_0438: Digital → IP Site Connect / Capacity Plus - Single Site / Enhanced Privacy
>     / Transmit Interrupt / Capacity Plus - Multi-Site, then Connect Plus → Connect Plus Mandown. `CFS_DIGITAL` and
>     `CFS_NEPTUNE` render as group headers (matching the screen's indentation).
>   Implemented: `CFS_FEATURE_ORDER`/`CFS_LABELS`/`CFS_STATUS_LABELS`/`buildDeviceFeatures()` in
>   `mototrbo_tables.ts`; parsed in `ctb.ts` (`deviceInfo.deviceFeatures`); rendered in `renderTrboInfo`
>   (replaces the wrong FD_-flag taxonomy). 8 `npm run verify` anchors (order, NA-exclusion, headers, labels, status,
>   CFS_ENABLED→Purchased, empty→no-rows). Driven on device vs the sample `.ctb`: 8 rows byte-for-label-exact, 0
>   console errors. **CFS lives in the feature partition, which is in a `.ctb` file but NOT in the live App_Partition
>   read**, so the table shows on `.ctb` import and shows an **honest note** on a live read (same honesty posture as
>   the live-only Codeplug Memory Usage pie — inverse direction). This was the last documented screen-level divergence.
> - **✅ FIXED 2026-12-17: `.ctb` import gave every contact itemId 0 → channel "Contact Name" + RX-group members
>   showed `#19`/`#13` instead of the talkgroup name.** Root cause: `ctb.ts` keyed contacts on `listId()` = the
>   `ListID` XML attribute, but in a `.ctb` a list MEMBER's `ListID` is the *list's* id (0 for the single global
>   contact list) — the id other records reference is **`ListLetID`** (e.g. a channel's `CP_UKPPERSID` → a contact's
>   `ListLetID`). Every contact collided at id 0, so the Contact Name dropdown had identical option values (unusable)
>   and no channel/RX-group ref resolved. Fix: new `listLetId()` helper; digital/analog/QCII/Cap+ contacts now key on
>   `ListLetID` (components/lists — MDC/QCII systems, privacy keys, scan/RX/zone headers — stay on `ListID`, which is
>   correct and non-zero, e.g. privacy "Secure A" always resolved). Verified on device vs the DMR sample: Contact Name
>   = "TAC B", Privacy Alias = "Secure A", RX group "Monitor All" member = "WV STATEWIDE · 3154". 2 verify anchors.
>   **Live-radio path was unaffected (it uses real ISH let ids); this was `.ctb`-file-import only.** The old synthetic
>   test missed it because its lone contact had no `ListLetID` and the channel referenced id 0.
> - **Remaining honest limitation:** The Signaling "Digital/Analog" node is KEPT (it holds real editable radio-wide
>   digital-signaling fields — dropping it would orphan fields, which is less 1:1 than an extra node). Phone-contact
>   WRITE (add/delete/edit) is not built (read-only display, as above). Both noted, not hidden.
>
> 🛑 **2026-12-17 (owner demanded a re-audit "CHECK AGAIN EVERYTHING IS 1:1") — I had PREMATURELY treated MOTOTRBO
> as near-1:1. It is NOT. Corrections to the list above:**
> - **The entitlement nav-graying I shipped (commit `b42aabf`, pushed) is WRONG and has been REVERTED.** The OEM
>   shows Roam + Capacity Plus as NORMAL selectable nodes; `FD_LTRCAPBL` is NOT the Cap+ entitlement flag. This
>   radio IS Cap+ entitled (Device Features: Cap+ Single-Site + Multi-Site = Free). `applyTrboNavGating()` is now a
>   no-op that only clears any stale `.navdisabled`.
> - **#4 Accessories** — real gap (GPIO Physical Pins table), was wrongly called "not a gap".
> - **#7 Roam / Cap+ Voice-Data-Sites** — real gap (buildable, NOT data-blocked), was wrongly deferred.
> - **Channel editor RX/TX** — OEM uses PARALLEL RX and TX columns (each: Frequency, Squelch Type, DPL Code (Octal),
>   DPL Invert, TPL Freq (Hz), TPL Code, Signaling System), Top = Bandwidth/Scan List/Auto Scan/Allow Talkaround/RX
>   Only, Offset+Copy between, VOX + Power below (IMG_0416). Massi's flat "Analog" tone block is a structural
>   divergence — NEW gap found in re-audit.
> These are being worked in the re-audit pass. Byte/structural write staying 1:1 does NOT make the UI 1:1.
>
> ✅ **DONE in this pass (2026-12-17):**
> - Channel editor ANALOG = OEM parallel RX | Offset/Copy | TX columns (IMG_0416). Top = Channel Type/Name/
>   Bandwidth/Scan List/Auto Scan/Allow Talkaround/RX Only; each column = Frequency, Squelch Type (CSQ/TPL/DPL),
>   DPL Code (Octal), DPL Invert, TPL Frequency (Hz), TPL Code (standard Motorola PL letters, linked to the
>   frequency), Signaling System; VOX + Power Level below; Expert-only fields in a collapsible "Advanced" section
>   so nothing is lost. `trboAnalogChannelHtml()` in renderer.ts; verified on device (0 console errors, TPL
>   100.0→"1Z"). Digital branch left as-is (no digital Basic-View screenshot captured → not restructured).
> - Nav entitlement-graying reverted; docs + memory corrected (radio IS Cap+ capable).
>
> 🔓 **UNBLOCKED 2026-12-17 — the Matrix CPLayout offset table was RE-EXTRACTED this session** (see method
> below). All the "blocked on offsets" items are now buildable from ground truth, not guesses.
> - ✅ **DONE — Accessories GPIO Physical Pins table.** OEM "Top" = Massi's existing 4 fields (Volume Control /
>   Cable Type / Mic gains) + the "GPIO Physical Pins" table (Pin #4/#9/#12 → Feature / Active Level / Debounce).
>   Block `GCAI_MAP_CONNECTOR_CMP_TYPE` Type 108 (0x6c), Size 28. Offsets from the decrypted CPLayout, FS enum +
>   AL (LOW=0/HIGH=1) from the Matrix `_Lov` classes, per-pin visible option subset from the OEM help (_PORT).
>   Added to `ACCY_FIELDS` (blk 0x6c) so read/write go through the proven `applyAccessories` path; enum token→code
>   in ctb.ts `SETTINGS_ENUM_TOKENS`; per-pin enums in `TRBO_SETTING_ENUMS`; custom OEM table in
>   `renderTrboAccessories`. **HW-VALIDATED**: his live-radio backup item 108 decodes to Pin#4 Unassigned/Low/✓,
>   Pin#9 Unassigned/High/✓, Pin#12 Unassigned/Low/✓ — EXACTLY matching OEM IMG_0379. Verified on device
>   (correct values, per-pin Feature lists, 0 errors). Portable pin map: Pin #4=GPIO1, #5=GPIO2 (hidden), #9=GPIO3,
>   #12=GPIO4.
> - ✅ **DONE 2026-12-17 — Roam List + Cap+ Voice/Data/Sites screens + Device Info extra fields; now FULLY
>   EDITABLE + WRITABLE** (owner: "FIGURE IT OUT … MUST HAVE 1:1"). Built from the
>   decrypted CPLayout ground truth. **Write path reuses the SAME HW-proven list machinery as scan/RX-group lists**
>   (`applyListEdits`/`applyListName`/`rebuildListMembers` + `rebuildSiteList`/`applyRoamHeader`/`applySiteListHeader`),
>   wired in `main.ts radio:mototrboWrite` under `listEdits.{roam,capVoice,capData,capSites}` and the renderer's
>   `trboListsDirty` flag. Byte-validated: 9/9 offline vs his real codeplug + **13 `npm run verify` anchors**
>   (roam/voice/site no-op byte-identical, member add→remove byte-identical, roam RSSI signed-byte @hdr+54, site-row
>   alias/siteId/voice/data/rxgrp refs round-trip). Editable renderer: Roam/Voice/Data = per-list name input +
>   Available|Members dual list (click a row to move it) + roam RSSI input + add/delete list; Sites = per-row Site ID
>   / alias inputs + Voice/Data/RX-group dropdowns (refs into the Cap+ Voice/Data lists + RX group lists) + add/delete
>   site. **Voice adds the OEM `IDs` third column** (fixed 8 slot-pairs 1-2…15-16, IMG_0424). Add/delete WHOLE lists
>   is gated on a live radio read (`trboFileMode`) — a `.ctb` import has no ISH base to thread the member chain (same
>   posture as new scan/RX lists + the `.rdt` import); member edits still display on an import.
>   **FIELD-BY-FIELD AUDITED 2026-12-17 vs the OEM CPS screenshots** (`~/Desktop/MOTOROLA CPS IMAGES/`): IMG_0421 Roam
>   List = Available|Members dual-list + RSSI Threshold (dBm) ONLY — the `ST_SRCH` struct's extra `SSP_PR1MEM/PR2MEM/
>   DSGTXMEM/TLKSCNEN/PLLOCKCHMARKEN` fields are **NOT bound by the OEM page** (Basic View), so excluding them is
>   correct per THE RULE (don't add struct fields the CPS UI never binds); IMG_0424 Voice = Available|Members|IDs(8);
>   IMG_0426 Data = Available|Members; IMG_0428 Sites = Site ID/Alias/Voice List/Data List/RX Group List + Add/Delete.
>   The OEM tree confirms Scan/Roam/Capacity Plus{Voice,Data,Sites} are top-level nodes (siblings of Channels), which
>   Massi mirrors. **Result: Cap+/Roam screens are field-complete 1:1 for OEM Basic View.** (Interaction differs —
>   Massi uses click-to-move + ✕ vs the OEM's Add>>/<<Remove buttons, and puts the list name in an inline field vs
>   the OEM tree-node rename — both match Massi's own scan/RX convention; same capability, no missing field.) Dynamic-size integrity (`mototrbo_integrity.ts`) already covers these list types (DBSL 4010/4009, 4007/4006,
>   4005/4004, 3969/3968 + ASSC pairings), so count changes recompute `0x000a` correctly. ⚠️ His radio is conventional,
>   so a POPULATED Cap+ write has not yet been exercised on HW — the encoders are byte-proven against his real data +
>   the DMR sample, same safety bar as the shipped scan editor. Parse: live-radio item path
>   in `mototrbo.ts` (`capSitesListsFromItems`/`capVoiceListsFromItems`/`capDataListsFromItems`/`roamListsFromItems`,
>   type nums 3969/3968 Sites · 4007/4006 Voice · 4005/4004 Data · **4010/4009 Roam (`ST_SRCH` — its OWN ISH
>   type, NOT SCAN_PER)**, offsets `LCPSTLST_SITEALIAS@0 /
>   VCLSTIT@32 / DTLSTIT@36 / SITEID@40 / RXGRPLSTIT@42`; roam `SSP_SCANLISTALIAS@20 / SSP_RSSITHRFORROAM@54`),
>   and the `.ctb` XML path in `ctb.ts`. Editable render in
>   `renderer.ts` (`renderTrboChLists('roam'|'capVoice'|'capData')` + `renderTrboCapSites`/`wireTrboSites`; Sites
>   table = editable Site ID/Alias inputs + Voice/Data/RX-group dropdowns, Voice/Data = Available|Members dual-list
>   with click-to-move, Roam adds an RSSI Threshold input). The Available column is filtered to the channel kinds the OEM allows (roam = digital only;
>   Cap+ Voice/Data = Capacity Plus channels). **🐛 FIXED 2026-12-17 (owner: "it has DMR and is NOT 1:1"):** roam
>   was wrongly parsing SCAN_PER (4081), so the SCAN list showed up under the Roam node. Roam/scan are DISTINCT
>   ISH objects (channel ref `CP_SCANPERSLISTIT`→scan 4081 vs `CP_SCNROAMLISTIT`→roam `ST_SRCH` 4010). Now roam
>   parses `ST_SRCH_DLH_TYPE`. **Re-validated on the DMR sample .ctb:** Roam now shows the REAL roam list
>   **"DMRVA"** (RSSI −108, 0 members — matches the file's `ST_SRCH_DLL count = 0`), 86 digital-only Available
>   channels; the scan list "Richmond" stays correctly under Scan (0 member DLLs in the file). 0 console errors.
>   **Validated on device vs the OEM sample (N4HDF .ctb), editable UI driven:** Sites row = `[1, Site1, List1,
>   None, None]` (== OEM IMG_0428) with editable siteId/alias + populated Voice/Data/RX dropdowns; Voice/Data =
>   "List1"; Roam = "DMRVA" RSSI −108 with 86 digital Available — clicking an Available channel moves it to Members
>   and dirties Write (dirty tracking works); 0 console/page errors. Also byte-validated offline vs his live-radio
>   backup (site row + no-op lists decode/re-encode identically).
>   Device Info extras (`ctb.ts` deviceInfo + `renderTrboInfo`): Tanapa (RS_TANAPANUM), Model Number (RS_MODELNUM),
>   Frequency Range (RS_BANDFREQRGN+RS_BANDSEL), Bootloader (CS_BLVER), Codeplug Version (RS_SECVERS), Last
>   Programmed (RS_ORGPROG* → YYYY-MM-DD + source). Verified on device from the sample. ⚠️ Roam RSSI **byte**
>   encoding (live path @54) is still unverified (his byte=0/unset); the `.ctb` carries the signed dBm directly, so
>   the file path is exact and the live path shows the −108 default until a roam-populated radio confirms the scale.
>   Beta STAYS pending a clean full screen-by-screen pass (write path byte-proven; a POPULATED Cap+ write not yet
>   exercised on HW because his radio is conventional).
>
> 🔑 **HOW THE CPLAYOUT WAS DECRYPTED (method, for next session — keys are LOCAL-ONLY, NEVER committed):** the
> OEM CPS metadata `*.xml.rm` resources are **AES-256-CBC** encrypted (`Motorola.Common.CommonLib.
> MetaDataEnDecryptHelper.DecryptStreamToStream`, found via `EmbeddedResourceManager` → `CommonRepositoryManager`).
> Tooling: `ilspycmd` (dotnet global tool; needs `DOTNET_ROOT=/opt/homebrew/Cellar/dotnet/<ver>/libexec`).
> Steps: `ilspycmd --resource <name> -o <dir> <Assembly.dll>` to extract the `.rm`, then
> `openssl enc -d -aes-256-cbc -K <keyhex> -iv <ivhex>` (key/iv = the known Motorola metadata keys, base64 in
> `MetaDataEnDecryptHelper`; they are in the repo secret-scan blocklist — use only in scratchpad). Matrix layout =
> `PCR.Metadata.IA.CompileData.CPLayout.Matrix.App_Partition.xml.rm`; enum code tables = classes in
> `PCR.RadioFeatures.Consts.dll` (`<FIELD>_Lov`); per-model visible option subsets = OEM `help_en-us.xml`.
> Ground-truth notes saved to scratchpad `moto_re/GPIO_GROUNDTRUTH.md`.
>
> ⚠️ **2026-12-16 — 1:1 GAP FOUND (write integrity), audit was INCOMPLETE on this dimension.** The coverage audit
> verified fields, screens, and byte-identical round-trips, but did NOT verify that a Massi-WRITTEN codeplug is
> accepted by the OEM Motorola CPS on a subsequent read. It is NOT: after a Massi write the OEM CPS reports the
> codeplug **corrupt** (owner-confirmed on his working R01.12.17 XPR6550 — the radio OPERATES normally and Massi
> re-reads all 173 items + every parser clean; only the OEM CPS integrity check fails). Cause: Massi writes ISH
> items directly and does NOT recompute the OEM codeplug integrity value. The OEM has multiple integrity layers
> (`IshHelper.GetCheckSum` = a NATIVE per-item checksum; `CheckSumCRC32.GetCRC32CheckSum` + `CommonFileInvalidCrc32`
> in Common.Communication.CommonFile = partition CRC32; plus Haval256/feature-licensing hashes that are NOT this).
> TODO: (1) determine which integrity value the radio-read "corrupt" check uses and reproduce it; (2) recompute +
> write it on EVERY Massi MOTOTRBO write (field + structural); (3) a one-shot "repair integrity" that rewrites the
> correct value without changing data (to fix an already-Massi-written radio, keeping its data). Do NOT restore the
> "Ready/1:1" claim until the OEM CPS verifiably re-reads a Massi-written codeplug with no corrupt error. Decompiler:
> `ilspycmd` (~/.dotnet/tools), DOTNET_ROOT=/opt/homebrew/Cellar/dotnet/10.0.400/libexec; DLLs in ~/Desktop/Motorola/MOTOTRBO CPS/.
> **2026-12-16 progress:** EMPIRICALLY RULED OUT a per-ISH-item trailing CRC32 — on his live radio, over all 172
> data items, neither reflected CRC-32 (zlib) nor MSB-first CRC-32/0x04C11DB7 (init 0 or 0xFFFFFFFF) matches the
> item's trailing 4 bytes (LE or BE); channel item tail is all-zero padding, not a checksum. So the integrity is
> NOT a simple per-item CRC. Remaining candidates: (a) `IshHelper.GetCheckSum` is a NATIVE P/Invoke — the per-item
> checksum (if any) is computed by native code and likely stored in the ISH HEADER or validated at assembly time,
> not in the item data; (b) a PARTITION/PBA-level CRC32 (`CommonFile.CheckSumCRC32`, 4-byte LE trailer on a data
> block: `crc==data[^4..]` LE) computed over an ASSEMBLED partition blob, not raw ISH items; (c) `Pcr_EEPROM_CORRUPT`
> is device-info/serial, NOT the codeplug check (near-miss, excluded). ⚠️ VERIFICATION BOUNDARY: the ONLY proof a
> reproduced value is correct is the OEM Windows CPS re-reading a Massi-written codeplug clean — which requires
> iterative testing in the user's CPS. A candidate cannot be claimed fixed without that loop. Settings 1:1 closed 2026-12-14 (corrected — see §0 GATE): Digital Signaling, Digital Emergency, Phone System, Privacy Type, QCII/Sel-Call radio fields + 2 Network fields + **Quik Call II System (built 2026-12-14)** all BUILT & byte-validated. ⚠️ **CORRECTION: "MDC System + Quik-Call II System were FALSE gaps (NEO/Morpheus-only)" was WRONG** — that rested on misreading the CPLayout `ExistInModels` model-token; the validated gate (PCR FieldAttribute `ProductFamily="Matrix"`) shows MDC Systems (25 Matrix fields) and QCII Systems (16) ARE shown on his radio. QCII System + **MDC System** now BUILT (2026-12-14); **QCII/MDC Calls sub-lists + 2nd–4th system blocks also BUILT (2026-12-14; reconciled + test-verified 2026-12-16 — see §0)**. Phone Bch codes RESOLVED by decompiling the CPS Bch codec (editable, byte-validated). Channel Contact Name (TX @0x36) + RX Group List (@0x20) assignment DONE & byte-validated 2026-12-14. Channel ADD/DELETE DONE & byte-validated 2026-12-14 (zone-faithful ISH chain rebuild + RE'd delete opcode 0x0102; radio-write confirm-gated as not-yet-HW-proven). Zone-assignment editor + zone ADD/DELETE/RENAME DONE & byte-validated 2026-12-14 (empty-zone discriminator = header [4:6] 0x0010 user / 0x00a0 pool, FTLLISH None for empty). CONTACT editor (edit name/call-type/DMR-id) + digital ADD/DELETE + edit/delete for both kinds DONE & byte-validated 2026-12-14 (UCL headers digital 0x0060 / analog 0x005F, head ref @[8:12], count @[12] u32 LE; lets chain via NTLLISH @[0:4]; channel TX-contact refs auto-cleared on contact delete). SCAN LISTS + RX GROUP LISTS editor (name + members + scan priorities) + whole-list ADD/DELETE DONE & byte-validated 2026-12-14 (member-let layout mined from OEM Radio1.xml + the letLen=6+LEDSZ invariant; scan let 0x0FF0=12B channel ref, RX-group let 0x0FB4=10B digital-contact ref). Analog-contact ADD DONE 2026-12-14 (clones the template let → preserves its MDC-system ref 0x0FCC + call-list id, byte-validated; "+ Add" kind picker shown when an analog template exists). Analog (MDC) contact EDITING DONE & verified on the real app 2026-12-14 (item 11): the contact detail modal now opens for analog rows too and edits Call Type (AU_CALLTYPE: MDC Group/Private/Analog-All-System), Call ID (Hex) (AU_CALLLSTID, u16 BE — was wrongly read/written as u32; fixed), and MDC System (AU_MDCSYS ref 0x0FCC, dropdown fed by the new MDC-systems list). No residual analog-contact fields.

> ✅ **2026-12-16 — ROOT CAUSE SOLVED + FIX IMPLEMENTED (offline RE, no radio writes).** The OEM "corrupt"
> on a Massi-written Matrix codeplug is **not** a checksum/CRC — the PCR family's `ChecksumValidation()`
> returns false, and the empirically-ruled-out per-item CRC confirmed it. It is a stale **dynamic-size
> consistency field**. The OEM's `PBAData_Fixup_AfterCompile` (gated `ProductFamily.Matrix`) finds the
> PartitionID==128 (0x80) partition and, for the RAD_CFG header DataBlock (BlockType 10 / ISH type
> `0x000a`), writes a 4-byte **big-endian** `GetDynamicSize(pba)/8` at `PacketValue[284..287]`. Massi writes
> ISH items as raw bytes and never recomputed this, so a structural edit (add/delete channel) left it stale
> → the OEM's unpack (`OpenArchive` → `CORRUPTCPFILE`) fails. On his radio `item 0x000a` data[284..287]
> reads **9818** and stayed 9818 across both the 42-channel (Dec-13) and current 43-channel states — proving
> it is stale, not recomputed.
> **Method:** decrypted the Matrix App-partition CPLayout + AsscTypeList resources (`PCR.Metadata.dll`,
> AES-256-CBC — keys stayed in scratchpad, NEVER committed) and reproduced `GetDynamicSize` from the
> decompiled `PCR.RadioFeatures.CompileLogic`. The reproduction hits his real 42-channel codeplug at
> **exactly 9818** (`npm run verify` asserts this against the codeplug's structural fingerprint), which both
> validates the formula and pins the correct value for the current 43-channel codeplug at **9948 (0x26E4)**.
> **Residual ambiguity (documented, not hidden):** whether the privacy (0x73) and password (0x7c) blocks are
> counted toward this field. Excluding them → 9818/9948 (matches his radio exactly); the literal reading of
> the decompiled loop counts them → 9870/10000. We default to EXCLUDE (his-data-validated) AND the module
> **self-calibrates**: given a known-good reference codeplug it detects which variant that radio used and
> recomputes with it, so a future valid OEM-written read replaces the default with ground truth.
> **Fix (software only — no radio writes):** `src/codeplug/mototrbo_integrity.ts` bakes the derived
> dynamic-block table (structure sizes only — no keys) and exposes `computeDynamicSizeBytes` /
> `detectVariant` / `applyDynamicSize`. `main.ts` `radio:mototrboWrite` calls `applyDynamicSize(newItems,
> lastTrboItems)` after assembling the post-edit item set, so item `0x000a[284..287]` is recomputed on every
> write (the diff then writes the 0x000a item iff the value changed; calibrates off the cached pre-edit read).
> 6 self-tests in `verify.ts` (ALL PASS) anchor 42ch→9818, 43ch→9948, detect, and the BE patch.
>
> ✅ **PROVEN ON THE REAL OEM CPS — 2026-12-17.** Massi wrote a +1 structural change to his live XPR 6550
> (16→17 channel records; dynamic size recomputed 5820→5954, excl variant), then the genuine OEM MOTOTRBO
> CPS read the radio with **NO errors** and all 16 original GMRS channels intact. This is the OEM-re-read
> proof the boundary below demanded — the dynamic-size fix is confirmed end-to-end. 🐛 **Bug this uncovered
> (fixed):** `applyDynamicSize` mutated `hdr.data` in place; `rebuildChannelList` passes untouched ISH items
> through BY REFERENCE, so the 0x000a header object was shared between `newItems` and the cached read. The
> in-place write (a) moved the diff baseline with it, so the recomputed value diffed as "unchanged" and was
> NEVER sent to the radio, and (b) poisoned `lastTrboItems` for the next write. Fixed: clone the buffer and
> swap the item object in the array (verify.ts now has an 8th integrity anchor that regression-guards the
> shared-buffer-in-place mutation specifically; the add-sim in `mototrbo_dump.cjs
> --sim-add` shows 0x000a correctly appearing as an overwrite). Had this not been caught offline first, the
> structural write would have shipped a stale integrity field and the OEM would still have said "corrupt".
> Also fixed 2026-12-17: `channelsFromItems` ordered channels by let-id, not by walking the zone chain, so
> the OEM's ch15/ch16 were swapped (he edits "ch15" = GMRS 15 but Massi labeled it #16) — now walks each
> zone's next-pointer chain, then appends dangling lets (GMRS 16's let is dangling, so it lands at #16).
>
> 🩹 **ADD-VISIBILITY FIX (found + implemented 2026-12-17):** a Massi-ADDED channel WAS a bare 0x0FFB record
> with NO assignment let, so the OEM showed it NOWHERE — not in a zone (GMRS full at the 16-channel cap) and
> not in the Channel Pool node (that node lists the pool CHAIN, 0x0FFC disc 0xa0, EMPTY on his radio). The
> codeplug was structurally valid (OEM read clean) but the channel was invisible/unusable. FIXED:
> `rebuildChannelList` now threads each NEW record into the Channel-Pool chain — allocates a 0x0FFD let
> above all existing let ids, appends it to the pool chain, and sets the pool header's head pointer — so
> added channels appear in the OEM Channel Pool, ready to drag into a zone. Offline-proven: `mototrbo_dump.cjs
> --sim-noop` = byte-identical no-op rebuild (does NOT disturb his existing codeplug), and `--sim-add` = diff
> is exactly +1 0x0FFB record +1 0x0FFD pool let, overwrites {0x000a dynamic size 5820→5968 = +134 record
> +14 let, 0x0FFC pool header head flip}, 0 deletes, all 16 records + 16 lets preserved. ✅ **OEM-CONFIRMED
> ON HW 2026-12-17:** wrote the add to his live radio; the OEM MOTOTRBO CPS Channel Pool then SHOWED
> "MASSI ADD" (it showed nothing there before the pool-let threading), read clean, 16 originals intact. The
> add path is now 1:1. Delete + field-edit were already 1:1.
>
> If the OEM ever flags corrupt on a future codeplug, the include-variant (9870/10000) is the one-flag
> fallback (`countPrivacyPassword`), and a one-shot "repair integrity" tool (recompute [284] without
> changing data) is the remaining nicety for an already-written radio.

### Channel-screen 1:1 coverage audit (2026-12-15, offset-exact vs CNV_PER_CMP_TYPE)
Method: the authoritative channel layout is the CPLayout block **CNV_PER_CMP_TYPE** (ISH Type 4091 = 0x0FFB, Size 132, 133 fields, `ExistInModels=All` → applies to his radio). Validated offset-exact against the app's existing fields (CP_COLORCODE 0x12, CP_CHNLBWDTH 0x2d, CP_TXFREQ 0x24, CP_RXFREQ 0x28, CP_CNVPERSALIAS 0x3c, CP_TXPWR 0x10, CP_SLTASSGMNT 0x08, CP_TOT 0x14, CP_UKPPERS 0x36 — all match). OEM UI field set = `convpers_fields.json` filtered `_fams⊇Matrix & Visible & UIName≠UITag` = **93 user-facing channel fields**; the app covers ~62 directly. Classified residual:
- **✅ RESOLVED 2026-12-14 — all 7 implemented, byte-validated + HW-UI-driven (was the last channel-screen gap):** Signaling System TX (CP_TXSIGSYSIT, 0x18 Int32 ref → MDC_SYS 0x0FCC) + RX (CP_RXSIGSYSIT, 0x5c); GPS/GNSS Revert (CP_GPSRVRTPERSIT, 0x04 Int32 ref: 0 None / 0xffff0000 Selected / 0x0FFB<<16|id channel); Phone Gateway (CP_PHONEGWEN, **byte 59 bits1-3** = the v14.00.00 3-bit variant — the current CPS layout, needed to hold all 6 CP_PHONEGWEN_Lov options); Rest Channel Acquisition TOT (CP_LOSTAUDTONEINTERVAL, 0x13 bits0-4, 0-20 min); Slot1/Slot2 SCF "Shared Channel Frequency" (CP_S1SCF/CP_S2SCF, 0x77 b4/b5). Added to the `F` map + `MototrboChannel` + parse/encode in `src/codeplug/mototrbo.ts`, the `EDITABLE` allow-list in `src/main/main.ts`, and the channel modal in `src/renderer/renderer.ts` (GNSS Revert/Phone Gateway/SCF in the digital section, Signaling System TX/RX in the analog section, Rest Channel TOT in the Cap+ section — gating matches the OEM help's mode dependencies). Labels are the exact OEM resx strings (SCF_HDR "Shared Channel Frequency", CP_PHONEGWEN_Lov display strings).
- **Version-variant resolution:** only CP_PHONEGWEN has variant entries (ByteOffset 44 bits3-4 v13.00–14.00 vs ByteOffset 59 bits3-5 v14.00.00); chose the v14 3-bit layout (byte 59) because it is the only one that can hold all 6 CP_PHONEGWEN_Lov values and matches the current CPS 2.9.0 the owner runs. Every other field has a single unambiguous offset. Ref encoding is the app's already-proven `[refType:2 BE][refId:2 BE]` u32 (same format as the 6 existing channel refs). **Validation:** all 42 of his real channels (`complete_items.json`) round-trip byte-identical; a targeted edit of all 7 fields touches ONLY their own bytes/bits (0x04-07, 0x13, 0x18-1b, 0x3b, 0x5c-5f, 0x77 b4/5) and re-parses correctly; sample `.ctb` decode confirmed every field defaults as expected. Driven on the real app (Playwright `_electron`, Sample_XPR4550.ctb): digital channel shows GNSS Revert/Phone Gateway/SCF (+ reads a real SCF=on channel and an MDC "Sys1" system), analog channel flips to show Signaling System TX/RX and hide the digital fields.
- **Feature-gated non-gaps (the CPS itself hides these unless the matching mode/licence is enabled, which his radio/codeplug does not use): ** IP Site Connect RSSI Threshold (CP_MTSTFCCTP1RSSITHRSHD); Linked Capacity Plus (Wide Area / Auto Roam / Site List / System Controller Mode); Enhanced-GPS window fields (8); NAI Phone / RAS Alias / ARS+; trunking Voice/Data lists. Not shown for his conventional/CapPlus channels → not gaps for his radio.
- **Virtual non-gaps (absent from the storage block = alternate labels for fields the app already edits):** TPL Code (CP_RXTPLCODE/CP_TXTPLCODE → the TPL *frequency* the app edits); Squelch+ (CP_SQUELCHPLUS → the squelch byte the app edits as Squelch Level).
**Verdict: the channel editor is now strictly 1:1 — every user-facing CNV_PER_CMP_TYPE field has an editing control with OEM-exact labels + mode gating, and all 42 real channels round-trip byte-identical.** Beta STAYS only until the remaining MOTOTRBO feature screens are re-audited to this same offset-exact depth; the CNV_PER-style block-diff (each screen ↔ its CMP block in matrix_blocks.json, offsets validated vs the app's known fields) is the method to finish them.

> **§0 — THE VALIDATED PER-MODEL "SHOWN ON HIS XPR 6550" GATE (2026-12-14, supersedes the `ExistInModels` reasoning).**
> A feature's screen/fields are shown on his XPR 6550 ⟺ **its PCR FieldAttribute file has ≥1 OriginalVersion with
> `ProductFamily="Matrix"`.** VALIDATED BOTH WAYS against features DRIVEN on his real radio: EnhancedPrivacy (3 Matrix),
> ControlButtons (53), Cap+ ESS (8), Phone System (44) all have Matrix OriginalVersions and all render on his radio;
> IndoorLocations (0 Matrix), Phone Number List / `TEL` `Phone.xml` (0) do not apply. ⛔ **DO NOT use the CPLayout
> `ExistInModels` model-token list as the gate** — it is NOT "shown on his radio." Proof: Quick Text
> (`QCK_TXT_MSG_LIST_TYPE`), which is built + driven + shown on his radio, carries
> `ExistInModels="ae_NEOD,ae_NEOP,a_MORPHEUS,a_MORPHEUSP"` with NO `a_MATRIX` — identical to QCII/MDC. The literal token
> `a_MATRIX` appears alone only on repeater blocks (`a_MATRIXREPEATER`); his portable's token is in the NEO/Morpheus set,
> so those strings INCLUDE his radio. `ProductFamily="Matrix"` (the FieldAttribute generation, tied to all HW-validated
> work) is the right signal; the ExistInModels sub-token is not. (Two audits mis-used ExistInModels — §2's "MDC/QCII
> false gaps" and a same-day revert of QCII — both corrected.)
> **Gap inventory by this gate (2026-12-14):** BUILT: Digital Signaling, Digital Emergency, Phone System, Cap+ ESS,
> **QCII System**, **MDC System** (17 shown fields, built 2026-12-14 — see below), **MDC Calls** + **QCII Calls**
> per-call sub-lists (built 2026-12-14 — see below), + channels/contacts/zones/scan/
> rx-groups/menu/accessories/buttons/one-touch/program-keys/quick-text/privacy/network/general/**telemetry**
> (built 2026-12-14 — see below). **Multi-system MDC/QCII (2nd–4th blocks) — BUILT 2026-12-14** (see below).
> ⚠️ **CORRECTION 2026-12-14 (full re-audit, owner-requested): "No field/screen gaps remain" was WRONG.** A
> ModelTiering-verified sweep (FieldAttribute Matrix + OEM `DetailedReport.xsl` + ModelTiering for his exact
> model `a_MATRIX`/portable/`CFS_DIGITAL`) found **~24 genuinely-shown fields across 5 screens still MISSING**:
> - **General Settings:** Talk Permit Tone (`RC_GUITPT`), Noise Suppressor (`RC_NOISESUPPRESSOR`).
> - **Digital Signaling:** Remote Monitor Duration (`DSS_RMOTDUR`).
> - **Accessories/GPIO:** GPIO_1 + GPIO_3 Feature/Active-Level/Debounce + Debounce Duration (`AC_GPIO1*`/`AC_GPIO3*`/`AC_DBDURATION`) — only pins 1 & 3 are a_MATRIX-visible.
> - **Network:** ARS Radio ID (`NETSET_ARSRADIOID`), TMS Radio ID (`NETSET_TMSRADIOID`), Forward to PC (`NETSET_PCFWFLGPLUS`), Voice Only (`SURC_VOICEONLY`).
> - **QCII System:** Call Format, Tone A–D Freq + Code A–D, Auto Reset Timer Type (`QCIISYS_FORMATTYPE`/`QCIISYS_TONE[ABCD]RF`/`QCIISYS_CODE[ABCD]`/`QCIISYS_ARTIMERTYPE`).
>
> **Correctly EXCLUDED (ModelTiering-hidden for his Matrix portable — NOT gaps):** Front/Accessory button
> assignments `CBM_P1–4*`/`CBM_ACCY*` (Morpheus/mobile), Horn&Lights Alarm `AC_HLCONFIG`, Ignition Sense
> `AC_IGNSNSETYPE`, RX Audio Type `AC_RXAUDTYP`, Data Revert Channel `ACCY_DATARVTCHNL` (all mobile),
> Off-Hook-Suspends `SC_OHSUSPSCAN` (tiered), Codeplug Verification Flag `RC_CPVERIFYFLAG` (not in report),
> Beacon-Interval-sub `RC_BEACONINT_SUB` (IP-Site-Connect only), GPIO 2/4–10 (Morpheus/mobile). Lesson:
> the coarse gate (FieldAttribute Matrix minus FamilyTieredOut) OVER-REPORTS — the real "shown on his radio"
> test is ModelTiering `<Visibility>` evaluated for `a_MATRIX`.
>
> **STATUS: MOTOTRBO is NOT 1:1 → Beta STAYS** until (a) these ~24 fields are built + validated, AND (b) the
> OEM Office-style ribbon is rebuilt for this radio (owner decision 2026-12-14 — an intentional MOTOTRBO-only
> exception to the "one canonical chrome across all radios" rule), AND (c) the structural radio-WRITE path is
> hardware-proven (field-edit write IS proven, §1). Build in progress.
>
> ⚠️⚠️ **DEEP-VALIDATION REFINEMENT 2026-12-14 (follow-up — the ~24 list above was still too coarse).** The
> ModelTiering sweep proved a field is *visible* on his model, but NOT that it is *stored* on his first-gen
> Matrix **portable**. Validating each gap against the real **Matrix CPLayout storage map** + his **actual
> codeplug backup** (172-item read) reclassifies most of them:
> - **BUILT + byte-validated (real gaps, now closed):**
>   - **QCII System** — `QCIISYS_FORMATTYPE` (Call Format, 10 opts), `QCIISYS_TONE[ABCD]RF` (Tone A–D Hz, UInt16=Hz×10, paired Code dropdowns), `QCIISYS_ARTIMERTYPE` (Auto Reset Timer Type, 4 opts). Offsets from the Matrix CPLayout `QCII_SYS_CMP_TYPE` block (byte 12 packs ARTIMER/CALLTYPE/FORMATTYPE, no collision); Code A–D have **no storage** in the CPLayout → pure UI pairing of the freq (as the QCII contact modal). Labels verbatim OEM (`help_en-us.xml`).
>   - **Talk Permit Tone** (`RC_GUITPT`, General Settings) — **no flat field on Matrix**; it is a UI **composite** of `RC_TPTEN` (byte1 b5, digital) + `RC_ANLGTPTEN` (byte254 b1, analog). value = TPTEN | (ANLGTPTEN<<1) → None/Digital/Analog/Analog and Digital. Both bits byte-validated from the Matrix CPLayout; his sample = Digital. Codec special-cases the two-bit read/write by name.
> - **NOT real gaps on his Matrix portable (reclassified — do NOT build):**
>   - **Accessories/GPIO** (`AC_GPIO1*`/`AC_GPIO3*`/`AC_DBDURATION`): the GPIO block is `GCAI_MAP_CONNECTOR_CMP_TYPE` (ISH type 108) and the companion `ACCESSORY_CONNECTOR_CMP_TYPE` (type 109). His real codeplug's type-108/109 items contain only a repeating sentinel pattern (`d3 4d 34 …`) — NOT the flat CPLayout layout — so these connector blocks are not materially programmed on the handheld portable. (I fully resolved the GPIO offsets, the exact a_MATRIX **portable option subset** via `MinimalOptions.xml` + the per-option `ValueList`/`ValueListIsVisible` tiering — 27 opts pin-1 / 35 pin-3, repeater/wireline/mobile functions correctly hidden — and all OEM labels; the work is archived in scratchpad `audit/gpio_fs_subset.py` if a connector-equipped Matrix variant ever needs it. But on HIS radio it is not a gap.)
>   - ⚠️ **LATENT: the EXISTING Accessories screen** (`ACCY_FIELDS`, reads type 109) decodes his real codeplug to **out-of-range values** (Cable Type raw **125**, accessory mic-gain raw **197**). Flag for review — the Accessories screen may itself be over-exposed / reading a block that is sentinel on his portable. (Flagged, not changed — out of scope of this build.)
>   - **Noise Suppressor** (`RC_NOISESUPPRESSOR`), **ARS Radio ID** (`NETSET_ARSRADIOID`), **TMS Radio ID** (`NETSET_TMSRADIOID`), **Forward to PC** (`NETSET_PCFWFLGPLUS`), **Voice Only** (`SURC_VOICEONLY`): **zero entries in the Matrix App_Partition CPLayout** (present only in the newer Paradise/Phoenix CPLayouts). Not stored on his first-gen Matrix radio → not editable → not gaps.
>   - ⚠️ **CORRECTION 2026-12-17 — Remote Monitor Duration was a FALSE NEGATIVE here, it IS a real gap (now closed).** This line searched the **help-node alias `DSS_RMOTDUR`** and found zero CPLayout entries. But the field is actually **stored** under the element name **`DSS_RMOTTXTMR`** — a `CPLIntField` in the Matrix App_Partition CPLayout block `DIGITAL_SIG_SYS` (0xFBD), `ByteOffset=1`, BitSize 8 (whole byte) — and his model's sample codeplug has it (`<DSS_RMOTTXTMR>10</DSS_RMOTTXTMR>`). Grepping by the help alias instead of the XML element name is what hid it. See the 2026-12-17 closure block below.
> - **Net result:** every field gap that is real on his XPR6550 is now BUILT + byte-validated. The remaining 1:1
>   item is the **OEM ribbon** (b, owner-requested) and the structural-write HW-proof (c). Lesson reinforced:
>   `ExistInModels` AND field-visibility both OVER-report — the authoritative "is this editable on HIS radio"
>   test is **presence in the Matrix CPLayout storage map AND sensible bytes in his real codeplug**.
> NOT gaps (0 Matrix): Phone Number List (`TEL`), Indoor Locations, MDC message/status lists, Telegrams.
>
> **Capacity Plus Calls (`CAPACITY_PLUS_UCL`) — BUILT & validated against real sample data 2026-12-14.**
> It IS an XPR6550 screen: FieldAttribute `PCR.CapacityPlusCalls` has `ProductFamily="Matrix"`, and its CPLayout block
> shares the SAME `ExistInModels` token set (`ae_NEOD,ae_NEOP,a_MORPHEUS,a_MORPHEUSP`) as `DIGITAL_UCL_DLH_TYPE` and
> `ANALOG_UCL_DLH_TYPE`, both built and driven live. (⚠️ Do NOT read that token set as a Matrix exclusion — that's the
> ExistInModels trap; the digital/analog UCL prove it is not exclusionary; I nearly repeated the trap here and caught it
> by comparing to the known-present digital UCL.) Built as a **4th contact kind** (`capplus`) in the shared Contacts
> screen, mirroring the QCII/MDC Calls kinds. Structurally it is the **digital UCL minus the Revert field**: header type
> **0x007A (122)**, let type **0x0FA2 (4002)**, `headerDataAreaSize=4`, `listEntrySize=42` (let = 48 B). Let fields
> (Matrix CPLayout, byte-exact, field-area-relative, `LIST_LET_PREFIX`+N): CallType `@0 b2 w3` (CAPPLUSGRPCALL=1/
> PRIVCALL=2/DGTLALLSYSCALL=3/DISPATCHER=4/PC=5 — Editable=false, shown read-only, round-tripped), RouteType `@0 b7 w2`
> (REGULAR=0/OPTIONBOARD=1/NONIP_PERIPHERAL=2), TxMsgAlertTone `@0 b5` (MOMENTARY=0/REPETITIVE=1), CallReceiveTone `@0 b4`
> (bool), Call ID `@2` (**3-byte** BE = 24-bit DMR ID), Contact Name `@6` (UTF-16BE), RingStyle `@38 b3 w4`.
> `UKPOTCFLG` = internal (UIName==UITag, skipped). **CONNECTTYPE RESOLVED:** the OEM shows a "Connection Type" control,
> but it has **no byte offset** (virtual) and — confirmed against the sample's REAL Cap+ contact — is **absent from the
> stored data entirely** (the sample's `CAPACITY_PLUS_UCL_DLL` element carries no `CAPPLUSUCL_CONNECTTYPE`), so omitting
> it is faithful, not a gap. (Its decompiled `_Lov` was a nonsensical USB/BLUETOOTH ILSpy mismatch — correctly ignored.)
> **Ground truth:** his `Sample_XPR6550.ctb` DOES contain one real Cap+ Calls contact ("Call1", ID 1, Group, Regular,
> No Style, rx-tone off, Repetitive) — my earlier "zero Cap+ contacts" note (from the binary radio-read items only) was
> wrong. Verified: binary parse+edit round-trip asserts, a CTB parse assert, AND **driven on the real sample** — the
> Contacts grid shows "Cap+ Group Call 1", the modal renders every field matching the sample byte-for-byte with no
> Connection Type control, and an edit flows through `contactEdits` as `kind:"capplus"` at the write IPC.
> **Telemetry (VIO) — BUILT 2026-12-14.** `TEL_CMP` 0x1000, 6 FIXED composite entries (3 buttons + 3 VIO, the
> fixed "Feature" labels). Per-entry: Description (String @0), Action (`TEL_IOCONFIG` 11-value enum @42), Mode
> (`TEL_MODETYPE` @41 b2w3), Pulse Time ms (`TEL_PULWIDTH` @43, raw×200), Target VIO (`TEL_TGTVIO` @40 bitmask
> VIO1-5), Channel (`TEL_OTTRPIT` ref 0x0FFB @44), Call (`TEL_DUCLITEM` digital-contact ref 0x0FBE @32), Text
> Message (`TEL_QTXTMSGITEM` quick-text ref 0x0FBB @36). All 9 shown fields `ProductFamily="Matrix"` + friendly
> help titles. Offsets from the CPLayout TEL_CMP block; enums from decompiled `TEL_*_Lov`; range from the
> FieldAttribute. New "Telemetry" nav + a 6-row table with a per-entry detail modal. Both paths: `.ctb` import
> (ctb.ts) + radio binary (mototrbo.ts telemetryFromItems/applyTelemetry). verify.ts +3 asserts PASS; drove the
> real `Sample_XPR6550.ctb` — all 6 rows render with the codeplug's default values (Action None, Channel Selected,
> Pulse 200 ms, no VIO), matching the XML. (His sample has no configured telemetry, so the only unconfirmed-
> against-real-data detail is the Pulse-Time ×200 scaling, taken from the FieldAttribute Min/Max/Step and
> round-trip-proven.)
> **GPS/Location — NOT a gap (resolved 2026-12-14):** the only portable-shown GPS field is `GPS_GPSEN` (help topic
> "GNSS"; FieldAttribute UIName "GPS"; report-referenced), and it is ALREADY built — `GENSET_FIELDS` carries it with
> `blk: 0x6f` (GPS_CONFIG_CMP_TYPE 111), so the generic multi-block engine reads/writes it from the right block;
> drove the real `Sample_XPR6550.ctb` and the General Settings screen shows `GPS_GPSEN` checked. The other GPS_* in
> GeneralSettings/Radios are internal tokens (no friendly UIName/help topic → not UI-bound); `GPS_LOCATIONREPEATER*`
> (Repeater Lat/Long) are repeater-family, not this portable. So no GPS editor screen is needed.
> **MDC System screen — BUILT 2026-12-14.** `MDC_SYS_CMP` 0x0FCC. 17 OEM-order fields: System Name, Primary/Group ID
> (hex, new `HexU16` field type = u16 shown as fixed-width hex), PTT ID Type / PTT Sidetone / Criteria Type / Alarm Type /
> Mode (enums from re-decompiled `MDCSYS_*_Lov` consts), Pretime/Coast/Auto-Mute (×25 ms) / Fixed Retry (×0.1 s) /
> Preamble / Impolite+Polite Retries, Emergency PTT Sidetone (bool), and Revert Channel (Int32 item ref, None/Selected/
> channel — reuses the DESS pattern). Offsets from the CPLayout MDC block; scalings from the `PCR.MDCSystems` FieldAttribute
> Min/Max/Step. verify.ts +22 asserts PASS; drove the real `Sample_XPR6550.ctb` → renders "Sys1" with every grounded
> value.
>
> **Multiple MDC / QCII systems (2nd–4th blocks) — BUILT 2026-12-14.** MaxBlockNum=4: a codeplug may hold up to 4
> MDC and 4 QCII systems. Both the MDC System and Quik Call II screens now carry a **System selector** (shown only
> when >1 system exists) and edit the chosen system. Codec: `settingsFromItems`/`applySettings` (mototrbo.ts) and
> `mdcSystemFromItems`/`qciiSystemFromItems`/`applyMdcSystem`/`applyQciiSystem` take an optional `targetId` that
> scopes the block by item id (back-compat: omit = first block). ctb.ts builds per-system lists by parsing each
> `MDC_SYS_CMP_TYPE`/`QCII_SYS_CMP_TYPE` element's own body (`settingsFromXmlIn(body, …)`), resolving the MDC Revert
> ref per element. main.ts (radio path) builds the same lists via `*SystemsFromItems` (names) + per-id `*SystemFromItems`.
> Renderer tracks edits per-system (`trbo{Mdc,Qcii}SysEditsBy[itemId]`); the write IPC `qciiEdits`/`mdcSysEdits` is now
> `Array<{itemId, edits}>`, applied per block in main. verify.ts: binary-path multi-instance read+write asserts + a
> CTB multi-system-list assert, all PASS. Driven on the real app with a CRAFTED 2-system `.ctb` (made by the scratchpad
> encoder, duplicating the system elements): both selectors list both systems, switching re-renders the other system,
> and editing the 2nd system sends `mdcSysEdits=[{itemId:1, edits:{…}}]` (captured at the main IPC). His own sample has
> exactly 1 of each → no selector shows (regression-driven: renders identically to before).
>
> **MDC Calls + QCII Calls sub-lists — BUILT 2026-12-14.** These are the two analog-signaling contact lists
> ("Calls" under MDC / Quik-Call II in the OEM tree), integrated into Massi's Contacts screen as a third contact
> kind. (1) **MDC Calls** = ANALOG_UCL contacts (already had Call Type / Call ID / MDC System) — added the one
> missing shown field **Revert Channel** (AU_RVRTPERS Int32 ItemRef @field+2, IshType 4091 = channel; None/
> Selected/channel; AU_RVRTPERS_Zone is FamilyTieredOut on Matrix). (2) **QCII Calls** = QCII_UCL_DLL (let type
> 0x0F9D, separate list; header 0x7B) — a whole new contact kind Massi lacked, with ALL 9 shown fields: Contact
> Name (QU_CALLENTRYALIAS), Call Format (QU_CALLFORMAT Two/Long Tone), Revert Channel (QU_RVRTPERS), Tone A/B Freq
> (QU_TONEATXFRE/QU_TONEBTXFRE u16 Hz×10 @field+6/+8) each with a Code dropdown (QU_CODEA/QU_CODEB = 138 standard
> Motorola Reed tone codes, decompiled from `QU_CODEA_Lov`; derived from the freq — no own byte), Quik-Call II
> System (QU_QCIISYS ref 0x0F9E), Strip TPL/DPL (QU_STRIPPLDPL). All 9 verified `ProductFamily="Matrix"`. Offsets
> from the CPLayout QCII_UCL block; LOVs from re-decompiled consts. Both paths done: `.ctb` import (ctb.ts, +2
> asserts) and the radio binary let (mototrbo.ts contactsFromItems/encodeContactLet/rebuildContactList — now a
> 3-kind list, +2 round-trip asserts). Drove the real `Sample_XPR6550.ctb`: the QCII contact "Call1" renders
> Two Tone / Revert Selected / Tone A+B 288.5 Hz → Code 138 / QCII System Sys1 / Strip off — matching the XML.
>
> **2026-12-14 — authoritative 1:1 audit via the OEM CPS's OWN report + help.** The ground truth
> for "does the CPS show field X" is the union of its report templates (`reports/*.xsl`, keyed by
> field token) + help topics (`resources/help_en-us.xml`, `<TOKEN><title>Label</title>`) + UI
> resources — NOT FieldAttribute `Visible=true` (a generic flag that over-reports). Cross-referencing
> every field in every block present in his codeplug against that set, gated by ModelTiering for his
> a_MATRIX token set, found BOTH over- and under-exposure (details below). This is the real coverage
> test; round-trip and HW write-proof are necessary but not it.
>
> **Over-exposure — REMOVED (fields the CPS does NOT show, present only in cptags/Consts DLLs):**
> `SC_PSDEFSIGEN` ("PL Required", Scan), `RC_CPVERIFYFLAG` ("Codeplug Verification Flag", GenSet),
> `NETSET_LRRPUDP`/`NETSET_AIRTUDP` (LRRP / LTD Air Tracer ports, also Editable=false). Showing them
> overstated parity — same class of error as a guessed dropdown.

> **2026-12-14 breakthrough — the enum tables were NOT missing after all.** The earlier
> "one root blocker: the `*_Lov` value tables are absent from the decrypted metadata" conclusion
> was WRONG. Every assignable-value table lives in **`PCR.RadioFeatures.Consts.dll`** (decompiled:
> 614 `*_Lov` classes with explicit `int?` values — far more than the 116 parsed from XML), and the
> **friendly labels** in **`RFResourceRepository.dll`** embedded `.resources` (extracted to `.resx`,
> keyed by enum token). Per-model dropdown filtering comes from
> `ModelTiering.Fields.Button.xml` `ValueListIsVisible` + `ModelTiering.MinimalOptions.xml`,
> evaluated against his radio's token set (a_MATRIX, CFS_DIGITAL on, CFS_IPSITECON/CFS_LCP off,
> CFS_ENHPRIVACY on, CFS_TRANSINT on). All four previously-"blocked" dropdowns AND the full
> Control Buttons screen are now built and byte-validated. (Decompile stays in the session
> scratchpad only — never committed.)

Native-macOS driver (no Windows CPS): userspace RNDIS + TCP over node-usb, XNL/XCMP auth,
ISH item-store read. Transport + password recovery HW-PROVEN on his radio. Codec =
`src/codeplug/mototrbo.ts` (+ generated `mototrbo_tables.ts`); driver = `src/main/mototrbo*.ts`.
Keys load from `~/.massi/mototrbo.json` (never in this public repo).

**Format fully RE'd from the decrypted vendor metadata (no blind captures):**
- `Common.Metadata.dll` → 728 AES-256-CBC(+GZip) `*.xml.rm` (key/IV from `CommonLib.dll`).
- `PCR.Metadata.dll` → `CompileData.CPLayout.Matrix.App_Partition`: 52 blocks, every field with
  `ByteOffset`/`BitOffset`/`BitSize`. Channel = `CNV_PER_CMP_TYPE` (type 4091=0x0FFB), a **FLAT
  132-byte record at base 0, 133 fields** (the old "base 0x1A sub-block" note was a red herring).
- `PCR.RadioFeatures.Consts.dll` → 116 `CP_*_Lov` enum tables (option→int values).
- `FieldAttribute.PCR.ConventionalPersonality` = the real CPS channel screen: UITag→**UIName**
  labels, ChoicesMap, Visible/Editable (117 visible / 106 editable for Matrix). **This is the 1:1
  ground truth** used for labels + which fields to expose.

**DONE & byte-validated vs his real 42-channel read (42/42 round-trip byte-identical):**
- **Channel editor** (double-click a row → `#trboModal`), 44 fields across General/TX/RX/Digital/
  Analog: Channel Name, Channel Type, Power Level, Admit Criteria, TOT, TOT Rekey Delay, RX Only,
  Allow Talkaround, Auto Scan, VOX, Lone Worker, Option Board, DPL Turn-Off Code, TPL Reverse
  Burst, PL for Data, TX Interruptible Frequencies; TX/RX Frequency (@0x24/@0x28) + Ref Frequency;
  RX Signaling Squelch; Color Code, Repeater/Time Slot, In Call Criteria, Allow Interruption,
  Private Call Confirmed, Data Call Confirmed, Messaging Delay, Privacy, Group List (display)
  (digital); Channel Bandwidth, Squelch Type RX/TX, TPL Frequency RX/TX (CTCSS), DPL Code RX/TX +
  Invert, Voice Emphasis, RF AGC, Audio Enhancement, Squelch Level, IF Filter Type (analog). All
  labels = exact CPS UINames (FieldAttribute.PCR.ConventionalPersonality). 42/42 round-trip
  byte-identical.
  - ⚠️ **Fixed a latent bug (2026-12-14):** `admit` (CP_TXINHXPLEN) was decoded at bits 4..3; the
    CPLayout spec is bits 3..2. His byte0=0x58 → "Channel Free" (2), not "Color Code Free" (3);
    the old reading also clobbered the Busy LED bit on an admit edit. Fixed + guarded by self-tests.
  - **Full channel field audit vs the OEM (Matrix ConventionalPersonality), 2026-12-14:** 71
    editable+visible+friendly-labeled fields live in the channel record (`CNV_PER_CMP_TYPE`). The
    modal now exposes **44** (incl. **Unmute Rule** `CP_UNMUTETYPE` 0-2 and **Compressed UDP Data
  Header** `CP_TXCOMPUDPIPHEADEN`, a 1-bit field on Matrix → None/MSI only, added 2026-12-14 once
  the `_Lov` tables were found) — i.e. **every non-feature-gated conventional field**. The ~27 not shown
    break down as: (a) **feature-gated** and hidden by the OEM CPS unless that system is configured —
    IP Site Connect (`MLTSTPSNLTIND`/`MLTSTSLTEN`/`MTSTFCCTP1RSSITHRSHD`), Capacity Plus
    (`CAPPLUSBEACONINTERVAL`/`CAPPLUSCHANNUMSLOT1`/`CAPPLUSPREFLEV`/`LOSTAUDTONEINTERVAL`), Enhanced
    GPS (`SCHGPSEN`/`S*SCHGPSWDSZ`/`S*SCHGPSPRWDRSV`/`S*SCHGPSSLTEN`/`S*SCF`), Option Board Trunking
    (`OBTRUNKMODE`), Linked Cap+ (`LCPRPTDRWACEN`/`LCPALATRM`), Phone (`PHONEGWEN`/`NAIPHONEEN`),
    System Controller (`SYSTEMCONTROLLERMODE`), Enhanced Channel Access (`TRTEN`), Wireline GPIO
    (`WIRELINEMUTEGPIOINDEX`) — his GMRS/basic-digital radio uses none; (b) the Refer fields (Group
    List, Contact Name) — display-only pending ref-encoding validation. (`UNMUTETYPE` is no longer
    held — it's now built, with the correct `CP_UNMUTETYPE_Lov` 0/1/2 labels from the found tables.)
    The emergency-indication toggles (`EMCALINDEN`/`EMALRMINDEN`/`EMACKEN`) are shown only with a
    digital emergency system assigned.
- **Zones** (`zonesFromItems`): names + index from `ZN_PER_ASGN` list headers (0x0FFC, 12-byte
  item prefix + 36-byte header area). His 5: Channel Pool / GMRS General A+B / GMRS Analog 1+2.
- **Contacts** (`contactsFromItems`): digital (0x0FBE) + analog (0x0FBF) UCL lets → alias / DMR
  ID / call type. His: BACKUP 1 (digital) + Call1 (analog).
- **Radio Information** (`radioConfigFromItems`, RAD_CFG 0x000A): Radio Name, Radio ID, CPS
  password (plaintext @0x6C — a second recovery path), Language.
- **List serialization resolved:** list item `data` = fixed prefix (header 12 B / let 6 B) then
  the block field area. 0x0FFD channel-pointer parse fixed (ZP_PERSIT at bytes 6..9, not 4..7).
- **Zone channel membership** (`zonesFromItems`): resolved via the let prefix (letType@8 +
  startOffset@10, contiguous slices). His zones' channel sets match his CSV exactly (starts
  0/16/22/32 → 16/6/10/10 channels; boundary freqs verified).
- **Scan Lists** (0x0FF1) + **RX Group Lists** (0x0FB5): names + member counts.
- **General Settings** (`radioSettingsFromItems`, multi-block): **50 fields** mapped from
  `FieldAttribute.PCR.GeneralSettings` (exact UINames + CPLayout offsets) — data-driven form,
  controls up front, round-trips byte-identical. The 40 RAD_CFG fields PLUS 9 the OEM aggregates
  from other singleton blocks present in his codeplug: GPS enable (GPS_CONFIG 0x6F), Radio Lock
  Enable + Password (PSWD 0x7C), AF Suppressor / Test Mode / ARS Init Delay / Call Alert &
  Text-Message Alert Tone Durations (SURC 0x7D), TX Preamble Duration (TXT_MSG 0x6B). **Value
  scaling now faithful:** Int/Numeric fields display `min + raw*step` per FieldAttribute (SIT shows
  6000 ms, power shows W, signed dB gains) instead of the raw stored nibble — validated against his
  data (TX Preamble raw 16×60 = 960 ms = default; radio-lock password decodes to the factory default).
  **Monitor Type** (`CR_MONTYPE`, CNV_RAD 0x26 byte0 bit4: Open Squelch / Silent) is now built from
  the found `CR_MONTYPE_Lov` — his reads Open Squelch; byte-isolated edit self-tested. Repeater-only
  fields correctly excluded (no BASE_REPEATER block in a portable's codeplug).
  - ✅ **Scaling resolved (2026-12-14):** display = `min + raw*step` for every scaled field EXCEPT
    step-1 positive-min counters, which store the literal value (`display = raw`) — retry counts
    (raw 15 = 15, not 16), TX Wakeup Message Limit (raw 2 = 2). This also settles the old mic-gain
    **sign**: `min + raw` (unsigned offset), confirmed by Alert-Tone Volume Offset (min -25, raw 25 =
    0 dB); his mic gains read -15 / -14 dB. No capture needed. (Was wrongly flagged as ambiguous.)
- **Accessories** (`accessoriesFromItems`/`applyAccessories`): the accessory-connector fields a
  portable actually exposes — Volume Control (ACCESSORY_CONNECTOR 0x6D) + Analog/Digital Accessory
  Mic Gain (RAD_CFG, scaled dB). The OEM Accessories page is otherwise all repeater/wireline
  (BASE_REPEATER), GCAI connector, and newer-model (NEO/MORPHEUS) GPIO blocks. **Cable Type**
  (`ACCY_3RDPPCBLMD`, 0x6d byte1) is now built from the found `ACCY_3RDPPCBLMD_Lov` — confirmed
  a_MATRIX-visible (ModelTiering Share `<IsVisible option="a_MATRIX"/>`) and present in the Matrix
  CPLayout; exposed as the single-connector portable subset (Motorola Solutions / PC & Audio / Data
  Accessory / Telemetry / Generic — MBPTT a_MATRIX-hidden, DEFAULT subscriber-hidden, FRONT/REAR =
  mobile dual-connector). His reads Motorola Solutions (0). Validated vs his data (Volume Control on;
  mic gains raw 15/16 — see scaling-sign caveat above); no-op byte-identical across both blocks,
  edits byte-isolated incl. Cable Type (self-tested).
- **Control Buttons** (`controlButtonsFromItems`/`applyControlButtons`, CBP_CMP_TYPE 0x19 + RAD_CFG,
  2026-12-14): all 10 portable buttons (Orange, Side 1-3, P1, P2, + 4 accessory/RSM buttons), each
  **Short + Long** press, plus the two press-duration timers (Emergency Short Press / Long Press).
  Each button's feature dropdown is its own `CBP_*BTN{SHORT,LONG}_Lov` (value+label from the found
  tables) **filtered to his a_MATRIX radio** by evaluating `ModelTiering.Fields.Button.xml`
  `ValueListIsVisible` against his token set → ~43-46 of ~93 features per button (IPSC/LCP/NEO-era
  features correctly hidden). Validated vs his real codeplug: all 22 fields decode (Side 1 = High/Low
  Power, accessory buttons = RSM factory defaults Permanent Monitor / Nuisance Delete, timers
  50/1250 ms), **every stored value is present in its filtered list**, no-op apply 0-diff, per-field
  edit isolation incl. read-only BCO bytes preserved (self-tested, 11 checks).
  - ⚠️ **Two button features are flashcode-licence-dependent (flag):** `REMOTE_VOICE_DEKEY` (needs
    `CFS_TRANSINT`) and `TGPRVSERVONOFF` (needs `CFS_ENHPRIVACY`) are INCLUDED based on his codeplug
    evidence (digital radio; a named privacy key "Privacy Key 1" present). The radio's actual
    flashcode (read over XCMP, not fully in the codeplug) would confirm; a capture could prune them.
- **Scan (radio-wide)** (`scanSettingsFromItems`/`applyScanSettings`, SCAN_RAD_CMP_TYPE 0x34, 12 B
  singleton, 2026-12-14): the radio-wide scan parameters (distinct from the per-scan *lists*).
  Exposes exactly the three fields the OEM CPS report+help expose for his a_MATRIX portable —
  **Priority Alert** (`SC_PSCANALERTEN`), **Digital Hang Time (ms)** (`SC_HANGTIME_DIGITAL`,
  ModelTiering a_MATRIX min 500 / step 500 / max 10000), **Analog Hang Time (ms)** (`SC_ALGHANGTIME`,
  min 0 / step 500 / max 10000). Labels are the help `<title>`s; offsets/bits from the Matrix CPLayout;
  per-model visibility from ModelTiering vs his token set. Validated vs his real block (Priority Alert
  off, Digital Hang Time 4500 ms, Analog Hang Time 1000 ms); no-op apply 0-diff (whole-codeplug),
  edits byte-isolated (self-tested).
  - **Correctly NOT shown (verified against the CPS, not guessed):** `SC_PSDEFSIGEN` (FieldAttribute
    UIName "PL Required") — removed 2026-12-14 after the audit found it absent from every report XSL
    and help topic (present only in cptags/Consts DLLs); the CPS does not expose it. Same for
    `SC_NUMPRISAM` / `SC_NUIDELEN` — the earlier "label unresolved, held" note was wrong; the real
    reason they don't appear is the CPS never shows them.
  - **Excluded correctly:** `SC_OHSUSPSCAN` ("Off-Hook Suspends") — ModelTiering hides it on
    a_MATRIX (visible only on Morpheus / Paradise-mobile / Tahiti). Six `Editable=false` display-only
    internals (`SC_RADSCANMONHT`/`SC_RADDTCSQ`/`SC_USERINITSCANRT`/`SCAN_RAD_DTPL`/
    `SCAN_RAD_DATAHOLDTIME`/`SC_DGTSCANDTTM`) — the CPS does not let you edit them.
- **One Touch Calls** (0x0FB1, 6 slots) + **Text Messages / Quick Text** (0x0FBB): parsed + shown.
- **Network** (`networkFromItems`/`applyNetwork`, NETSET 0x0072, 68 B singleton): CAI Group
  Network, Radio IP, Forward-to-PC (Accessory) IP, ARS/TMS IP, TMS/Telemetry/ARS UDP ports,
  User-Defined UDP Ports 1–3. Labels + Visible/Editable from `FieldAttribute.PCR.Network`; offsets
  from CPLayout. Validated vs his real block. No-op apply byte-identical; edits byte-isolated.
  ⚠️ Audit found 2 CPS-shown fields still missing here: `NETSET_CAINETID` ("CAI Network") and
  `NETSET_MAXTXPDUSZ` ("Max TX PDU Size (bytes)", List — needs its Lov values resolved). To add.
- **Menu** (`menuFromItems`/`applyMenu`, RAD_MENU 0x005E, 16 B singleton): Menu Hang Time + 33
  menu-item toggles (which items appear on the radio). Labels from `FieldAttribute.PCR.Menu`;
  offsets/bits from CPLayout. Validated vs his block (Hang Time 10 s); no-op byte-identical, toggles
  byte-isolated (self-tested). **Definitive ISH-type→block map found:** the CPLayout
  `<CPLBlockParameter Type="N">` attribute IS the ISH item type — so every singleton is now
  identifiable (RAD_MENU=0x5E, ACCESSORY_CONNECTOR=0x6D, GPS_CONFIG=0x6F, PSWD=0x7C, SURC=0x7D, …),
  no more size-match guessing.
- **Write path** (`radio:mototrboWrite`): merges channel + General-Settings + Network + Menu +
  Accessories + Control-Buttons + Scan edits onto the cached items, encodes, and writes ONLY changed records
  via the backup→write→read-back-verify driver path (restores on any mismatch). Config-block edits
  are chained on one evolving item set before diffing, so a block shared by two screens (RAD_CFG,
  touched by General / Accessories / Control Buttons) accumulates all edits instead of one clobbering
  another. Gated behind an explicit confirm.

**Remaining gaps to full 1:1 (tracked honestly — keep Beta until closed):**
1. ✅ **FIELD-EDIT write-to-radio FULLY HARDWARE-PROVEN (2026-12-14, on his live XPR 6550).** `WriteIshItem`
   (0x0101) via the byte-safe driver path (enter program mode → unlock partition → backup item →
   write chunked ≤0x80 → read-back verify → restore on mismatch). Proven end-to-end on a cosmetic
   RAD_CFG field (radio name), full 172-item codeplug backed up first:
   - **Staged** (commit=false / ExitWithoutRadioReset): wrote a CHANGED value, read it back exactly,
     restored the original byte-identical — nothing flashed.
   - **Persistence (the app's normal apply path, commit=true / ExitWithRadioReset):** wrote the change,
     the radio RESET + USB re-enumerated, reconnected, re-read == the new value → **the committed edit
     survived a flash + reset**; then wrote the original back with another commit+reset and re-read it
     **byte-identical to the backup.** This closes the previously-open "committed edit surviving a
     power-cycle" caveat. Radio left exactly as found.
   - ⚠️ **Radio session-degradation discovered + designed around:** the XPR gives ONE clean program-mode
     session per fresh connect, then a FULL-codeplug read truncates on rapid back-to-back sessions
     (172→125→73 items observed) until it rests (~30-90s idle) or resets; close+reconnect alone does
     NOT clear it. The write path is robust against this because the app's write handler goes straight
     to `writeItems` (single-item backup reads + writes — never a heavy pre-read) as the radio's first
     session; a normal Read→edit→Write flow is safe (separate fresh-connect IPC calls with edit-time
     between). **`readCodeplug` now has a data-integrity guard** (`src/main/mototrbo.ts`): a degraded read
     used to SILENTLY return a partial codeplug; it now throws a loud "incomplete codeplug read … wait
     ~30s / power-cycle and read again" when an enumerated item can't be fetched (`missing>0` — the one
     reliable loss signal; list-length/`total` heuristics false-positive on a complete read and were
     rejected). Guard HW-verified: healthy read→172 no throw; degraded read with 7 missing→throws.
2. **Signaling / Phone 1:1 — NOT closed; MDC System + QCII are REAL gaps (corrected 2026-12-14, see §0).**
   ⛔ **THIS PARAGRAPH'S ORIGINAL CLAIM WAS WRONG.** It said MDC System and Quik-Call II System were FALSE
   gaps because `ExistInModels` on their CPLayout blocks = `ae_NEOD,ae_NEOP,a_MORPHEUS,a_MORPHEUSP` (no
   `a_MATRIX`). But `ExistInModels` is NOT the "shown on his radio" gate (§0): Quik Text — built, driven,
   shown on his radio — carries the identical ExistInModels string. The validated gate is PCR FieldAttribute
   `ProductFamily="Matrix"`, and by it:
   - `MDCSystems` = **25 Matrix fields** and `QuikCallIISystems` = **16** → BOTH shown on his XPR 6550. MDC-1200
     and Quik-Call II are classic analog signaling features this radio genuinely has. **Quik Call II System is
     now BUILT (2026-12-14)**; the **MDC System screen is now BUILT too (2026-12-14)** — 17 fields, drove clean on
     the real sample "Sys1". ✅ **RESOLVED 2026-12-16 (code+test reconciliation):** the QCII/MDC per-call
     sub-lists AND the 2nd–4th system blocks are BUILT (see the dated build notes above: "MDC Calls + QCII
     Calls sub-lists — BUILT 2026-12-14" and "Multiple MDC / QCII systems (2nd–4th blocks) — BUILT
     2026-12-14"). Verified executably: `kind:'qcii'`/`'capplus'` + MDC-Calls Revert in the code, and
     `npm run verify` passes the round-trip asserts incl. "QCII Calls edit", "Cap+ Calls edit", "MDC
     Revert=CH7 writes item ref", and "MDC multi-instance write: targetId 1 writes block 1 and leaves block
     0 untouched". This "Still open" line was a stale earlier note. (Block-present ≠ screen-shown is still true — but the right
     screen-shown test is `ProductFamily="Matrix"`, not the ExistInModels token.)
   - ✅ **Digital Signaling** (`DIGITAL_SIG_SYS` 0xFBD, All) — BUILT, byte-validated.
   - ✅ **Digital Emergency System** (`DIGITAL_ESS` 0xFB6, All) — BUILT 2026-12-14, byte-validated vs his
     real block: all 8 CPS fields incl. the Revert Channel item-ref dropdown (HW-proven
     `[type:2 BE][id:2 BE]` encoding, None/Selected + live channel list); enums/ranges from `*_Lov` + FA.
   - ✅ **Phone System** (`CNV_SYS_CMP_TYPE` 3976 / 0xF88, All; ModelTiering `CFS_DIGITAL $$ a_MATRIX` =
     visible) — BUILT 2026-12-14, **ALL 7 fields editable + byte-validated** (report∩help∩ModelTiering):
     System Name, Gateway ID, Access Code, Deaccess Code, TX Tone Duration, TX Tone Interval, Pretime.
     ✅ **Access/Deaccess Code Bch codec RESOLVED by decompiling the OEM CPS** (no capture needed) —
     `BL.Compile.Engine.BinaryCodedChar{Encoder,Decoder}` + `PhoneDigitStringConverter` + the CPLayout
     field attrs (Encoding=Bch, Justification=Left, StringLength=10, StartNibble=Upper, Terminator=0x70
     'F'). Display↔bytes: digits 0–9 + `*`→A `#`→B `P`→C, PadRight(10,'F'), high-nibble-first pack. His
     stored `0F FF FF FF FF` = Bch **"0"** (one DTMF '0' — NOT empty; empty = `FF FF FF FF FF`), proven by
     byte-identical round-trip; `123*#P` → `12 3A BC FF FF` → round-trips. The 4 ModelTiering-visible but
     NOT-rendered fields (Pause Duration + 3 internal `DTPSYS_*` with token-only ui_names) correctly
     excluded. **No remaining Phone gap.** (Lesson: mining the DLL beat the "needs a capture" deferral —
     the earlier read-only call was the lazy failure.)
   - ✅ **Quik-Call II / Sel-Call radio-wide fields (RAD_CFG)** — BUILT 2026-12-14 on General Settings.
     4 fields that ARE a_MATRIX-visible AND rendered even though the QCII system screen isn't:
     `RC_QCIICALLALERTENCODE` (Call Alert Encode), `RC_QCIISELCALLENCODE` (Sel Call Encode),
     `RC_SECAHTTIMER` (Sel Call Hang Time, 0–7000 ms step 500), `RC_QCIIAUTORESETTIMER` (Auto Reset Timer,
     0–255 s). Validated vs his block (= defaults). `RC_QCIIBASICSELCALL` is ModelTiering-hidden for
     a_MATRIX → correctly omitted.
   - ✅ **Privacy Type** (`RC_PRVCYSVCTP`, RAD_CFG off3 bits1:0) — BUILT 2026-12-14. List 0 None /
     1 Basic / 2 Enhanced (his CFS_ENHPRIVACY=1 → all 3 apply), on General Settings. Validated vs his
     block (None); set Enhanced round-trips, 1 byte changed. The Enhanced key LIST stays absent —
     `PRIVACY_SERVICE` (0x73) and `ENHPRI_CMP_TYPE` (0xFAB) expose 0 editable fields in the metadata.
   - ✅ **Network: CAI Network + Max TX PDU Size** — BUILT 2026-12-14. `NETSET_CAINETID` (CAI Network,
     Int 1–126, off0 whole byte) and `NETSET_MAXTXPDUSZ` (Max TX PDU Size, List 300/500/750/1500, off2
     bits3:2 — the Lov labels, previously called "unresolvable", were found in the RF resx). Added to
     the Network screen (new `enum` kind = sub-byte List with resolved options). Validated vs his real
     block: CAI Network 12, Max TX PDU Size 500; no-op 0-diff; edits isolated to their own bits.
   - Method: generate each block's field table from CPLayout offsets + FieldAttribute labels + found
     `*_Lov` enums, filter to his a_MATRIX token set via ModelTiering, byte-validate round-trip vs his
     real block, reuse the generic multi-block settings infra.
   - ✅ **Resolved NOT-gaps (ExistInModels confirms not a_MATRIX):** `GCAI_MAP_CONNECTOR` GPIO
     (a_MORPHEUS/NEO/a_MATRIXREPEATER — not the portable) and `SITE_SEARCH` (NEO/Morpheus; IP-Site-
     Connect). Both correctly absent from his XPR 6550. **The settings-screen field-coverage audit is
     now COMPLETE** — every a_MATRIX-visible, CPS-rendered config field has an editing control.
   - **Correctly NOT shown (verified absent from CPS report+help):** `SC_NUMPRISAM`, `SC_NUIDELEN`
     (the CPS does not expose them — NOT "label unresolved"), `SC_PSDEFSIGEN`, `RC_CPVERIFYFLAG`.
     `RDIS_AUTOLITEEN` ("On User Event") is a real CPS field but ModelTiering limits it to
     Paradise/Phoenix-NEO/Bermuda, NOT a_MATRIX, so correctly off his radio.
   (Every built screen shares the write path, now HW-proven per #1.)
3. ✅ **Contact Name (TX) + RX Group List assignment editing — DONE 2026-12-14.** Both are now editable
   dropdowns in the channel modal (`trboContactRefOpts`/`trboGroupListRefOpts` → `data-tf="contactRef"` /
   `data-tf="groupListRef"`; populated from the parsed digital contacts + RX group lists). Resolved from the
   authoritative CPLayout: the channel holds TWO distinct references, both plain Int32 `[refType:2 BE][refId:2
   BE]` item-refs (the SAME HW-proven encoding as the zone list / Digital-Emergency revert — NOT a special
   "List selection" payload; the `LayoutType="List"` on `CP_TGLISTIT` describes the *target* kind, not the
   stored bytes):
   - `CP_TGLISTIT` @**0x20** = **RX Group List** (`groupListRef`, refType `0x0FB5` = RX_TG_LIST_DLH header).
   - `CP_UKPPERS` @**0x36** = **TX Contact Name** (`contactRef`, refType `0x0FBE` = digital contact / DIGITAL_UCL).
   The read path previously mis-read the contact at 0x20 with the wrong type; both offset+type are now
   corrected in `F` (mototrbo.ts). Byte-validated against his real codeplug: all 42 channels = None (ref 0) →
   whole-codeplug channel no-op round-trips **byte-identical**; a set-contact/set-group edit writes exactly
   `0F BE 00 ⟨id⟩` @0x36 and `0F B5 00 ⟨id⟩` @0x20 and reads back the same Int32. verify.ts covers all four.
   (No on-radio populated example was needed — the encoding is the already-HW-proven item-ref, and the no-op
   proves his real bytes are preserved exactly.)
   **Confirmed 1:1 against the OEM CPS itself** (not just his dump): decoded the Motorola CPS's own
   `samples/Sample_XPR6550.ctb` (the shipped sample codeplug for his exact radio) → its `LTD_CODEPLUG
   VERSION="13.01.03"` XML declares each channel's two refs explicitly — `<CP_TGLISTIT
   TypeID="RX_TG_LIST_DLH_TYPE">` (RX Group List, 0xFB5) and `<CP_UKPPERS TypeID="DIGITAL_UCL_DLL_TYPE">`
   (TX Contact, 0xFBE), each carrying a Type + ID (`CP_TGLISTITTYPE`/`CP_TGLISTITID`,
   `CP_UKPPERSTYPE`/`CP_UKPPERSID`) whose ID is the target list item's `ListID`. That is byte-for-byte the
   `[refType:2 BE][refId:2 BE]` scheme implemented at 0x20/0x36, with the exact type tags — the OEM
   serialization is the ground truth, no live radio needed. (`.ctb` = XML-wrapped AES-256-CBC + gzip +
   RSA-SHA1 sig; decoded in-scratchpad with the already-RE'd codec. Sample channels are also all-None,
   which is why the no-op is the validating test.)
   **OEM `.ctb` FILE import — DONE 2026-12-14** (`src/codeplug/ctb.ts`, IPC `codeplug:openMototrboCtb`,
   renderer `openMototrboFile`/`applyTrboPayload`). The Open action for MOTOTRBO now decodes a Motorola
   `.ctb` file (AES-256-CBC + gzip → `LTD_CODEPLUG` XML) and maps it into the **same payload shape the
   radio read returns**, so every editor screen populates with no live radio — the Motorola analogue of
   the Anytone `.rdt` import, and the whole point of a native-Mac CPS. Validated end-to-end against the
   OEM's own `Sample_XPR6550.ctb`: identity (name/id/lang/password), both channels (digital + analog with
   correct enums), digital+analog contacts, **zones WITH per-zone channel membership** (Zone1 → channels
   1,2; Channel Pool flagged), **scan-list + RX-group names WITH members**, 6 one-touch slots, quick text,
   **all settings screens** (General / Accessories / Scan-wide / Digital Signaling / Digital Emergency /
   Menu), **Network**, **Control Buttons** (20 button Short/Long feature dropdowns + 2 press-duration
   timers — feature token→code mined from the unified `CBP_*BTN{SHORT,LONG}_Lov` set, 96 tokens, no
   conflicts; codes cross-checked against the renderer's `BUTTON_ENUMS` labels), and **Phone System**
   (7 CPS-rendered fields; the `.ctb` stores logical display values so no Bch/scale decode is needed) —
   **every screen the radio read surfaces, 0 import gaps on the real `Sample_XPR6550.ctb`** (2026-12-14).
   Six settings enums whose XML tokens differ from their `_Lov` keys (`RC_OORIND` STR_DISABLED→0 =
   renderer's "Disabled" slot, `CR_MONTYPE`, `DESS_EMALRTSEL`, `DESS_EMGCYALRMTYPE`, `RC_PRVCYSVCTP`,
   `ACCY_3RDPPCBLMD`) were resolved by reading each field's `_Lov` AND its shipped renderer dropdown
   codes (grounded, never guessed). Guarded by synthetic-XML self-tests in `verify.ts`
   (incl. the chain walks, control-button token→code, phone fields, and the settings-enum resolution).
   List/zone members are read by walking the **FTLLISH/NTLLISH linked list** in
   the XML (DLL lets are flat siblings carrying `ListID`=owner + `ListLetID`=own id; `walkChain` threads
   head→next scoped per list — the same linked list as the ISH read). Enum token→code maps are grounded
   on the renderer's `CP_*_Lov`-validated lists; an **unobserved** token falls back to a sensible default
   and is flagged in `importGaps` (never silently guessed). **WRITE-from-file is intentionally gated off**
   (same as `.rdt`): a file import carries no live ISH base to merge a radio write against, so Write/Save
   + the add buttons stay disabled for `source:'file'`. The `.ctb` AES key/IV are Motorola's — loaded at
   runtime from the out-of-repo key store (`~/.massi/mototrbo.json`: `ctbKey`/`ctbIv`, base64), never in
   the public repo.
4. **Add / delete CHANNELS — DONE 2026-12-14** (byte-validated vs his real codeplug). The channel
   pool = 0x0FFB records; membership = 0x0FFD assignment lets (ZN_PER_ASGN) in ONE linked chain PER ZONE
   (zone header 0x0FFC → head let id; 12-byte let `[next.type:2][next.id:2][0x0001][ref.type:2][ref.id:2][0]`,
   tail = null next). `rebuildChannelList` re-threads every zone chain around a pool add/delete, keeps let
   ids stable, and fixes/nulls a zone's head pointer when its head let is removed. Delete uses the RE'd
   **`RcmpDeleteIshIDs` opcode 0x0102** (`01 02 [part][type:2][startId:2][endId:2]`, from CommonIshHandler);
   create = `WriteIshItem 0x0101` to a fresh id. `radio:mototrboWrite` diffs the rebuilt item set into
   create/overwrite/delete; `writeItemsStructural` does it with full backup + rollback. Validated on his
   codeplug: no-op diff = 0/0/0, delete-channel = 1 overwrite (re-threaded predecessor) + 2 deletes (record
   + its let), add = 1 create; unchanged rebuild byte-identical. UI: channel grid row-select + Add/Dup/Delete
   (reorder stays per-zone, see below). ⚠️ The structural RADIO write (create/delete items) is RE'd but **not
   yet hardware-proven** (ordinary field edits ARE) → it is confirm-gated with an honest warning; backup +
   rollback protect it, first run supervised. **Reorder** is NOT a pool concept on MOTOTRBO (order is per-zone
   via the chain) — global pool reorder is intentionally not offered. **Zone↔channel assignment editor DONE
   2026-12-14:** the zone detail view adds per-zone **add / remove / reorder** of channels; `rebuildZoneAssignments`
   re-emits that zone's ZN_PER_ASGN chain **minimal-diff** (reuses the zone's own let ids in place, frees surplus,
   pulls a fresh/freed id for an add, re-threads next-pointers, updates the head pointer). Byte-validated on his
   codeplug: no-op 0/0/0, reorder = overwrites of only that zone's lets (non-structural → proven write path),
   remove = a few overwrites + 1 let delete (structural → confirm-gated), add = 1 let create. **Add/delete/rename
   ZONES DONE 2026-12-14:** `applyZoneEdits` creates a new 0x0FFC header (cloned from an existing user zone, fresh
   id = max+1, next zoneIndex, empty chain), drops a deleted zone's header (its ZN_PER_ASGN lets fall out via
   `rebuildZoneAssignments`, which only re-threads surviving zones), and renames a kept zone in place. UI: "+ Add
   Zone" / "Delete Zone" toolbar + an inline zone-name field (`zoneEdits` on the write path). **KEY ENCODING FIX
   (byte-validated on his real codeplug):** the user/pool discriminator is the header's **[4:6] field** (0x0010 user
   / 0x00a0 pool), NOT the FTLLISH type — because an EMPTY user zone is FTLLISH **None** (`[8:12]=0`, like the pool),
   and a non-empty zone's head let id may legitimately be **0** (his "GMRS General A" head = let 0). Using the old
   FTLLISH-type test, a new empty zone with head 0 ALIASED let 0's chain and showed 16 phantom channels; fixed by
   keying on [4:6] and only tracing a chain when FTLLISH type = 0x0FFD. `setZoneHead()` now writes type 0x0FFD + head
   when populating and None when emptying, so a freshly-created empty zone is still recognized and can be populated.
   Validated: unchanged zone-edit byte-identical, add = empty non-pool zone, delete drops exactly the victim's lets
   (pool records untouched), rename changes only name bytes, new-zone populate sets 0x0FFD + a head let.
   **CONTACT editor + add/delete DONE 2026-12-14:** contacts are the same DLH/DLL linked list — UCL headers (digital
   `0x0060` / analog `0x005F`) carry the head ref @[8:12] (type+id of the first let) and the live count @[12] (u32 LE);
   `[4:6]` is the max count (digital 1000 / analog 500, untouched). Lets (digital 0x0FBE / analog 0x0FBF) chain via
   NTLLISH @[0:4] (next type+id, 0 = tail), marker 0x0001 @[4:6], fields @[6:] — digital: call type in field-byte-0's
   low 3 bits (upper bits preserved), DMR ID u32 BE @+6, name 32-byte UTF-16 BE @+10; analog keeps a trailing ref to
   a `0x0FCC` analog-system sub-record. `rebuildContactList` re-threads both chains (reuse ids in place, fresh id for
   add, drop deleted, update header head+count) and returns `removedDigitalIds` so `main.ts` clears any channel
   TX-contact ref pointing at a deleted contact. UI: the contact grid is inline-editable (name / call-type / DMR ID),
   with the "+ Add" / "Delete" toolbar. Byte-validated on his codeplug: unchanged 0-diff, edit = only that let changes,
   add = new let + header count/head threaded + parses back, delete = let gone + header None/count 0 + analog list
   intact. **Analog-contact ADD DONE 2026-12-14** (kind picker + 0x0FCC; `verify.ts` "analog add" passes). Minor
   workflow note (not a parity gap): assigning channels to a brand-new (unsaved) zone/channel still takes two
   writes (add zone/channel → write → re-read → assign), not one.
   **SCAN LISTS + RX GROUP LISTS — EDITOR + member add/remove + whole-list add/delete DONE 2026-12-14.** Both his
   lists are empty (no member lets to diff), but the member-let layout was NOT guessed — it was mined from the OEM-
   decoded codeplug `scratchpad/Radio1.xml` (a full LTD_CODEPLUG) + the layout invariant **letLen = 6 (prefix) + LEDSZ**
   (verified on DIGITAL_UCL 46→52 and ZN_PER_ASGN 6→12). Results: scan member let (0x0FF0) = 12 bytes
   `[next:4][0x0001][SP_CNVPERCOMP channel ref 0x0FFB:4][reserved:2]` (LEDSZ 6); RX-group member let (0x0FB4) = 10 bytes
   `[next:4][0x0001][RXTG_DGUCLCOMP digital-contact ref 0x0FBE:4]` (LEDSZ 4). Headers thread via FTLLISH @[8:12], NO
   running-count field (chain length is the count); scan priorities (SP_PR1MEM @hdr+2 / PR2 @+6 / DSGTX @+10) are
   channel refs. `rebuildListMembers` (generic, reuses let ids in place → unchanged byte-identical), `applyListName`,
   `applyScanHeaderRefs`, `applyListEdits` (whole-list add/delete, clone header + empty FTLLISH, fresh id). Parsers now
   chain-trace per header (multi-list correct, was `out[0]`). UI: scan + RX-group screens are member editors (name,
   members add/remove/reorder, scan priority-channel selectors) + Add/Delete-list toolbar; `listEdits` on the write path.
   Byte-validated on his codeplug: no-op 0-diff, empty→add→remove returns byte-identical, add let = the proven bytes,
   parses back, rename, whole-list add = fresh empty header, delete = header gone. RX group members filtered to GROUP-type
   digital contacts (OEM rule). Residual: a brand-new unsaved list must be Written + re-Read before members can be added
   (temp-id, same as zones). verify.ts: 176 PASS / 0 FAIL.
   **ANALOG-CONTACT ADD DONE 2026-12-14** (closing the last contact residual): mined `Radio1.xml` → the analog contact
   (ANALOG_UCL_DLL) references an **MDC_SYS_CMP_TYPE** system = the 0x0FCC "Sys1" record via `AU_MDCSYS`, with
   `AU_CALLLSTID` (e.g. E001) the analog call id @ let+6 and `AU_CALLALIAS` the name. A new analog contact CLONES the
   existing analog let, preserving the MDC-system ref + call-list id (points at a real system — no new 0x0FCC is
   fabricated); byte-validated on his codeplug. UI: a Digital/Analog kind picker by "+ Add", shown when an analog
   template exists. Residual: per-analog-contact MDC-system / call-type / call-list-id EDITING (niche MDC signaling).
   **⚠️ BETA-GATING BLOCKER (the one that matters):** the structural RADIO WRITE (any ISH item create/delete, opcode
   0x0102) is RE'd and backup/rollback-guarded but **NOT yet hardware-proven** — ordinary field overwrites ARE. All
   structural ops are confirm-gated behind an honest warning; the first real structural write needs to be run on his
   radio, supervised, with a known-good .ctb in hand. Beta stays until that passes.
5. **Privacy-key list** — `PRIVACY_SERVICE` (0x73) has 0 Visible+Editable fields in the metadata (the
   key list lives elsewhere / is read-only here); the Privacy *Type* field is covered under #2.
6. **Per-channel refs + Enhanced GPS — DONE 2026-12-14** (byte-validated + verified on the real app against the
   factory `Sample_XPR6550.ctb`). The channel editor exposes **Scan/Roam List** (CP_SCANPERSLISTIT, ref type 0x0FF1,
   populated from the radio's scan lists), **Emergency System** (CP_EMSYSIT) + **Phone System** (CP_PHONESYSIT)
   singleton refs (show None unless assigned), and **Enhanced GPS** (CP_SCHGPSEN @0x3A b4). Wired through both input
   paths (binary read + `.ctb`) and the write/encode path.
   **⚠ CORRECTION (same day):** an earlier build of this item also added ARS (CP_ARSEN), All System Call
   (CP_ALLSYSCALLEN) and TOT Pre-Alert (CP_TOTWRN) — those were REMOVED. They are NOT shown on the a_MORPHEUS
   channel screen (absent from the CPS report-token set `reptok`; CP_ARSEN has no FieldAttribute entry at all;
   CP_ALLSYSCALLEN/CP_TOTWRN have unresolved help labels). They were wrongly added from the weaker
   "Applicable=Enabled + has a value" signal; the authoritative gate is **report-token membership** (see #7).
   Also relabeled CP_SCHGPSEN "Scheduled GPS" → the CPS help title **"Enhanced GPS"**.
7. **FULL settings coverage audit vs the a_MATRIX block layout — 2026-12-14.** Audited every editable field in
   every a_MATRIX block (`moto_re/matrix_blocks.json` = the real byte layout for this radio family) against what
   Massi ships, using the FA index (`audit_idx.pkl['FA']` = `{token:{ed,vis,un}}`). **Method matters — the AUTHORITATIVE
   surfacing gate is `audit_idx.pkl['reptok']`** (the set of tokens the CPS report template emits): a field appears on
   the CPS page IFF its token is in `reptok` AND it is not ModelTiering-hidden on this radio (Applicable != "NA" in the
   sample). `reptok` ∧ resolved-label are each necessary; `Applicable="Enabled"` ALONE is NOT sufficient (it ignores
   report-tiering — that is how the ARS/All-System-Call/TOT-Pre-Alert phantoms in #6 slipped in; all three are
   `reptok=False`). A base-schema field that is `Visible` but `Editable=false`, or present in the universal `.ctb`/sample
   XML but **absent from the a_MATRIX block layout**, is tiered OUT on this radio and is NOT a gap.
   **Proven false gaps (do NOT re-add):** the ~10 extra **Menu** toggles (MENU_CONTACTS/SCAN/ZONE/CALLLOG/UTILITIES/
   WRITESUB/QTEXTSUB/COMPSUB/LANSUB/RADINFOSUB) are all `Editable=false` (UIName unresolved) — the shipped 34 are
   exactly the `Editable=true` menu toggles; **Privacy/GPS/Site-Search/Display/Accessory-Power-Up-Delay** (ACCY_PWRUPDEL
   `ed=false`); and the General-Settings / Network "extras" the earlier audit flagged (RC_GUITPT, NETSET_ARSRADIOID,
   NETSET_TMSRADIOID, SURC_VOICEONLY, NETSET_PCFWFLGPLUS) are in the **base** schema but **not in the a_MATRIX
   RAD_CFG/NETSET blocks** (shipped peers RC_DISABLEALLT/NETSET_CAINETID *are*), so they don't exist on this radio.
   GPIO/wireline, MDC/QCII signaling, Capacity Plus / Linked Cap Plus, Base Repeater, Data Revert, Trunking/DMR3/Emerald,
   Telemetry, RAS = out of scope (their feature blocks are not presented on the a_MATRIX portable).
8. **Per-digital-contact behaviors — DONE 2026-12-14** (verified on the real app + self-test). Contact detail modal
   (double-click a digital contact row) adds **Ring Style** (`DU_RINGTYPE` @let+42 b3 w4 = No Style / Ringer 1-10),
   **Route Type** (`DU_ROUTETYPE` @let+0 b7 w2 = Regular / Option Board / Non-IP Peripheral / Broadcast), **Call Receive
   Tone** (`DU_CALLPRCDTNEN` @let+0 b4, bool), **Text Message Alert Tone** (`DU_TXTMSGALTTNTP` @let+0 b5 = Momentary /
   Repetitive). Both input paths + the contact write/encode path (`encodeContactLet` sets the bits, preserving others).
   On-device: Call1 reads No Style / Regular / Repetitive / Call-Rx-Tone off — matches the codeplug.
9. **Program Key list — DONE 2026-12-14** (verified on the real app + self-test). New "Program Key" screen (Basic Settings
   nav) lists the 10 number keys 0-9, each with **Mode** (`PGK_KYMDTY` = None / Digital / Capacity Plus / Phone) and the
   assigned **Call** (`PGK_UCLITEM`, digital-contact ref 0x0FBE for Digital/Cap+). `CP_PGK_CMP_TYPE` = type 0x0F8C, 8-byte
   records (mode @0 b1 w2, ref @4 i32). Display-only, matching the sibling One-Touch screen's convention. On-device: all 10
   keys read "None / —" on the factory sample. Confirmed a real a_MORPHEUS screen (its block's `ExistInModels` includes
   `a_MORPHEUS`, this radio's family — the same marker the confirmed-surfaced RAD_MENU / ONE_TCH_CALL / DIGITAL_UCL carry).

10. **Scan-list per-list behaviors + Beacon Interval — DONE & verified on the real app 2026-12-14** (the last two
   reptok-confirmed field gaps from the #7 audit). (a) **Scan list editor** now exposes the 4 per-list behaviors held in
   the `SCAN_PER_LIST_TYPE` header (type 0x0FF1, field-area offsets = matrix ByteOffset, read/written at `LIST_HDR_PREFIX(12)+off`):
   **Talkback** (SP_TLKSCNEN @52 b4, bool), **Channel Marker** (SP_PLLOCKCHMARKEN @52 b5, bool), **Signaling Hold Time (ms)**
   (SC_SCANSIGHT @53, 8-bit, logical = 50 + raw×25, range 50–6375) and **Priority Sample Time (ms)** (SCAN_RAD_TBPRIOSAMP @18,
   8-bit, logical = 750 + raw×250, range 750–7750). Parsed in BOTH paths (binary `scanListsFromItems` + `.ctb` XML import,
   which carries logical values), editable controls in the scan detail pane, and written via `applyScanHeaderRefs`' new
   `behaviors` arg (bit-set @+52, raw-scaled bytes @+53/+18, guarded on a full-length header). (b) **Beacon Interval (sec)**
   (RC_BEACONINT, RAD_CFG @106 b5 w6, logical = 10 + raw×10, range 10–600) added to `GENSET_FIELDS` → auto-surfaces in General
   Settings on both the binary and `.ctb` paths. All scales anchored on the codebase's proven `min + raw×step` convention (no
   guessing). verify.ts: `.ctb` import + binary parse→apply→re-parse round-trip + raw-byte assertions all PASS. **Driven on the
   real Electron app against Sample_XPR6550.ctb (not a parser self-check):** Beacon Interval reads 60; the scan editor shows
   Talkback ✓ / Channel Marker ✓ / Signaling Hold 500 / Priority Sample 2000 — all matching the sample's logical values.

11. **Analog (MDC) contact editing — DONE & verified on the real app 2026-12-14.** The contact detail modal (`openCtModal`)
   was digital-only; analog contacts had no editor, so the OEM MDC-call screen's editable fields had no controls. Nearly missed
   because the FA `ed` flag reads `false` for Contact Name / Call Type on BOTH digital and analog — yet Massi has always edited
   those on digital (HW-validated), so `ed` is NOT a reliable editability signal; the real gate is report-token membership
   (reptok), and AU_CALLTYPE/AU_CALLLSTID/AU_MDCSYS are all reptok + Applicable=Enabled on this radio. Built: the modal now
   opens for analog rows and edits **Call Type** (AU_CALLTYPE_Lov: 1 MDC Group / 2 MDC Private / 3 Analog All-System, field byte 0
   low 3 bits), **Call ID (Hex)** (AU_CALLLSTID — a 16-bit MDC ANI id; fixed a real defect: it was read/written as a u32 DMR-ID,
   matrix says UInt16, now u16 BE @ data[12:13]), and **MDC System** (AU_MDCSYS ref 0x0FCC @ data[48], dropdown fed by a new
   `mdcSystemsFromItems` / `.ctb` MDC-systems list, alias UTF-16BE @ d[20]). Parsed/written in both paths; verify.ts covers the
   `.ctb` import + binary u16 parse + edit round-trip (PASS). Driven on the real app against Sample_XPR6550.ctb: analog "Call1"
   shows Call Type = MDC Group Call, Call ID (Hex) = E001, MDC System = Sys1 (ref 0x0FCC0000) — all matching the sample.

12. **Per-record-block coverage sweep (2026-12-14)** — the #7 audit covered the settings SINGLETONS; this sweep diffed every
   per-record/list block's reptok fields (a_MORPHEUS/All) against the editors, to catch the kind of per-record gap that let the
   analog-contact one (item 11) slip. Findings: DIGITAL_UCL (7/7 surfaced ✓); ANALOG_UCL (AU_RVRTPERS "Revert Channel" is
   Applicable=NA on this radio — tiered out, not a gap; rest done, item 11); ZN_PER_ASGN (ZP_ZONETYPE is reptok but its help
   label is unresolved + it's the internal user/pool discriminator Massi already handles via `isPool` — not a user field);
   ONE_TCH_CALL (OTC_HMREVTITEM "Home Revert Channel" is Applicable=NA — tiered out); CP_PGK (both fields surfaced). SP_PR1MEM /
   SP_PR2MEM read reptok=False with unresolved labels, but Priority Channel 1/2 are bedrock scan-list fields (SP_DSGTXMEM beside
   them IS reptok, and both carry Enabled + real values) — a gate false-negative for Refer list-members, NOT phantoms, so they
   stay. **One genuine gap found & fixed: SP_SCPLTYPE "PL Type"** (reptok + ed + resolved label + Applicable=Enabled) — added to
   the scan list editor as a dropdown (SP_SCPLTYPE_Lov: 0 Disabled / 1 Non-Priority Channel / 2 Priority Channel / 3 Priority and
   Non-Priority Channel; header @52 bits7:6, folded into `applyScanHeaderRefs` behaviors). Parsed/written both paths; verify.ts
   PASS; driven on the real app vs Sample_XPR6550.ctb → reads "Priority and Non-Priority Channel" (sample value 3).
   - **Channel (CNV_PER_CMP) block re-swept too (same pass):** re-derived all 57 reptok+labeled channel fields that carry a
     non-NA `Applicable` on the sample, and diffed against the 51-field channel editor. The 11 not in the editor
     (GPS Revert, IP Site Connect, Option Board Trunking, Enhanced Channel Access, RX/TX Signaling System, Emergency
     Call/Alarm Indication + Ack, Privacy Alias, RAS Alias) are exactly the **feature-gated** set the prior channel audit
     (below) already excluded — NOT new gaps. **Method refinement (important): `.ctb Applicable != NA` is NOT the same as
     "shown on the CPS screen."** Proof: the sample defines ZERO digital emergency systems and every channel's CP_EMSYSIT =
     NONE, yet CP_EMCALINDEN/EMALRMINDEN serialize as `Applicable="Enabled"`. So `Applicable` means the field applies to the
     record's serialization, while the OEM CPS still hides it until its parent feature/system is configured. The authoritative
     gate therefore stays **reptok ∧ resolved-label ∧ (not model-tiered NA) ∧ not dynamically feature-gated** — the last clause
     needs the OEM's dynamic-visibility rules (domain knowledge / the prior audit), which `Applicable` alone can't supply.
     Building the 11 on the `Applicable` signal would have re-created the ARS/All-System-Call phantom class.

13. **Entitlement-UNLOCK (owner directive 2026-12-14) — expose the CPS-16 feature-gated channel fields rather than mirror
    Motorola's gating.** The OEM CPS hides these behind purchased entitlements (and a live entitlement server); Massi has no
    entitlement server and the radio firmware honours whatever the codeplug carries, so on a radio the owner owns we EXPOSE the
    fields directly. This intentionally reverses item 12's "exclude the feature-gated set to match the OEM" stance — for these,
    the owner wants them shown. **Batch A (built + byte-validated + driven on the real app vs Sample_XPR6550.ctb, 2026-12-14):**
    the 7 channel bits that need no entity list — IP Site Connect (CP_MLTSTPSNLTIND off0x08 b7), IP Site Connect Slot
    (CP_MLTSTSLTEN off0x11 b7:6, CP_MLTSTSLTEN_Lov 0 None/1 Slot 1/2 Slot 2/3 Slot 1 and 2), Option Board Trunking
    (CP_OBTRUNKMODE off0x0a b6), Enhanced Channel Access (CP_TRTEN off0x2f b0), Emergency Call Indication (CP_EMCALINDEN
    off0x3a b3), Emergency Alarm Indication (CP_EMALRMINDEN off0x3a b2), Emergency Alarm Ack (CP_EMACKEN off0x3a b0). Added to
    the F-table + `MototrboChannel` + `channelFromItems`/`encodeChannelRecord` (mototrbo.ts), the `.ctb` channel parse (ctb.ts),
    and the renderer channel-modal Digital section + `TRBO_IPSC_SLOT_OPTS`. **Channel Bandwidth was already fully unlocked**
    (`TRBO_BW_OPTS` = 12.5/20/25 kHz, verified on the real app). **Also fixed a real coverage bug surfaced while wiring the
    write path:** `scanListRef`, `emSysRef`, `phoneSysRef`, `unmuteRule`, `compUdpHeader`, `enhancedGps` had editor controls but
    were MISSING from main.ts's `EDITABLE` channel-merge allowlist, so their edits were silently dropped on write; all 6 (plus
    the Batch-A 7) are now in `EDITABLE`. verify.ts: 11 new entitlement-field assertions PASS (parse + byte-placement + no-op
    round-trip + edit-isolation). **Batch B — ref-based gated channel fields that need a backing entity list:**
    - **Enhanced Privacy / Privacy Alias — BUILT; `.ctb` import path verified on the real app 2026-12-14.** The headline
      40-bit RC4 item from his research. `.ctb` import parses the ENHPRI key table + the channel's CP_ENHCPRVCYITTYPE/ID
      token and the renderer resolves the Privacy Alias dropdown to the real key end-to-end — driven on the real
      Sample_XPR6550.ctb, dropdown shows `None` + `Privacy Key1 [SEL]`. Layout: key-id @0 (byte), 40-bit KEY @1..5
      (5 raw bytes, hex), alias @6 (UTF-16 BE) — mirrors the MDC_SYS component-offset convention. ✅ **The binary ISH refType `0x0FAB`
      is CONFIRMED** (2026-12-14) by proving the general rule **CMP-block CPLayout Type == runtime ISH ref type** against
      FOUR HW-confirmed refs: RX group 0xFB5=4021, Scan 0xFF1=4081, Channel 0xFFB=4091, MDC 0xFCC=4044 — all four
      CPLayout Types equal their known ISH types exactly (mined from `matrix_blocks.json` in his Motorola folder). ENHPRI
      CPLayout Type is 4011 = 0x0FAB, so by that proven pattern the ISH type is 0x0FAB. (The pattern holds for self-contained
      CMP/LIST blocks; the `_UCL_LIST` container blocks are the exception — their contained component has its own type —
      but none of the privacy/sig/RAS refs are container-based.) Earlier "inferred/circular" caveat withdrawn. Added `MOTOTRBO_ENHPRI_TYPE`/`privacyKeysFromItems` + channel `privacyAliasRef`
      (F @0x64 i32) across parse/encode (mototrbo.ts), `.ctb` import of the ENHPRI key table + channel ref (ctb.ts),
      main.ts read/import forward + `EDITABLE`, and the renderer channel modal "Privacy Alias (Enh)" dropdown fed by
      `trboPrivacyKeys`. verify.ts: 8 new assertions (binary parse/encode/read-back/no-op + `.ctb` key table + channel ref)
      ALL PASS. Driven: the dropdown shows `None` + `Privacy Key1 [SEL]` against the real sample. ⚠ *Creating/editing* a
      key (a new ENHPRI block) is a structural write — not built yet; same confirm-gate + HW-proof requirement as channel-add.
    - **Capacity Plus System (ESS) screen — BUILT + 1:1 field-audited + driven on the real app (2026-12-14).** New
      "Capacity Plus" nav item + `#view-capplus` settings screen (shared `renderTrboSettingScreen` engine). Backing
      block = `CAPACITY_PLUS_ESS_CMP` (ISH type **0x0F9F**, 40-byte component). **Field coverage audited against the OEM
      CPS metadata in his Motorola folder** (`moto_re/xml/Common.Metadata.IA.FieldAttribute.PCR.CapacityPlusEmergencySystems.xml`):
      that FieldAttribute lists 11 record fields, but only those carrying a `ProductFamily="Matrix"` `OriginalVersion` are
      shown on the XPR 6550 (a_MATRIX family). The 7 Matrix-shown fields are **exactly** what Massi exposes, in CPS order:
      System Name (`CAPPLUSESS_ALIAS`), Alarm Type (`EMGCYALRMTYPE`, DESS_EMGCYALRMTYPE_Lov), Mode (`EMALRTSEL`,
      DESS_EMALRTSEL_Lov), Contact (`CAPPLUSECALLIDITEM` — DBRefField→PCRContacts, resolved to a digital-contact 0x0FBE
      ref dropdown), Number of Retries (`POLITERETRYNUM` 0–15), Hot Mic Duration (`EMHOTMICDUR` 10–120 s), TX Interrupt
      (`EMERINT`). **Correctly OMITTED** (verified, not guessed): `EMHOTMICCLCNT`/`EMHOTMICTXDUR`/`EMHOTMICRXDUR` have NO
      Matrix OriginalVersion (Paradise/ParadiseLight-only — newer radios, same as the DESS Hot-Mic sub-fields), and
      `CAPPLUSEAWT` is `Editable="false" IsNonCPSField="true"` (the internal Alert Wait Time). Reuses the DESS enum Lovs
      (identical value sets). Built across `mototrbo_tables.ts` (`CAPPLUS_ESS_FIELDS`), `mototrbo.ts`
      (`capPlusSystemFromItems`/`applyCapPlusSystem` + Contact ref off2 i32), `ctb.ts` (`.ctb` import incl. the Contact
      dropdown resolved from the file's TypeID attr + its digital contacts), `main.ts` (read `capPlusSystem` + write
      `capPlusEdits`), `preload.ts`, and the renderer (view/state/edits/dirty-count/write-summary). verify.ts: 13 new
      round-trip assertions ALL PASS. **Driven on the real Sample_XPR6550.ctb:** the screen renders "Sys1" with Alarm
      Type Disabled / Mode Emergency Alarm / Contact None / Retries 5 / Hot Mic 10 / TX Interrupt off — matches the
      sample's one factory-default ESS exactly, both the `.ctb`-open and radio-read paths (same 7 fields). ⚠ The sample's
      Cap+ data is factory-default placeholder (all channels conventional/`NA`, trunking off); *creating* a new ESS
      system / Cap+ talkgroup are later structural increments, not needed for this screen's 1:1.
    - **Per-channel Cap+ trunking fields + Channel Type dropdown — BUILT + verified against a CREATED Cap+ codeplug
      (2026-12-15).** None of the 39 OEM sample codeplugs that decode with this key has a Cap+ channel (gen-1 XPR4/6/8xxx
      are all conventional; the Cap+-provisioned gen-2 radios — XPR5550e/7550e/SLR — use a different key and don't decode),
      so per the owner's directive a Cap+ codeplug was **created** (scratchpad encoder = exact inverse of `decodeCtb`,
      self-verified round-trip; modified the decoded XPR6550 sample to make one channel `CAPPLUSVOICECONV` with the 4 Cap+
      fields populated, re-encoded to `Sample_XPR6550_CapPlus.ctb`) and driven through the real app. **Channel Type**
      (`CP_PERSTYPE`) dropdown expanded Analog/Digital → + Capacity Plus System/Voice/Data + Linked Cap+ System/Voice/Data
      (`CP_PERSTYPE_Lov` vals 2/3/4/6/7/8); all Cap+ types are digital-family so the DMR section stays shown (new
      `trboIsDigitalCh` helper applied to the grid, CSV, contact-name, and modal toggles). The 4 Cap+ channel fields (shown
      only for a Cap+ type, via `data-trbo-cap`): Beacon Interval (ms) `CP_CAPPLUSBEACONINTERVAL` matrix off0x15 bits3:0
      (raw×480, 0–4800); Slot 1 Channel ID `CP_CAPPLUSCHANNUMSLOT1` off0x74 whole byte 0–253; Slot 2 Channel ID
      `CP_CAPPLUSCHANNUMSLOT2` off0x75 whole byte, **read-only** (OEM Editable=false, = Slot1+1); Preference Level
      `CP_CAPPLUSPREFLEV` off0x76 bits3:0 = ID0..ID10 (shares byte 0x76 with squelchLevel's high nibble — edits don't
      collide). Offsets from `matrix4091.json`; Lov from `mototrbo_lov.json`. Built across mototrbo.ts (F-table + interface
      + parse/encode + `CAPPLUS_PERSTYPES`), ctb.ts (`PERSTYPE_MAP` + the 4 fields), main.ts `EDITABLE`, renderer (type opts
      + Cap+ subsection + beacon/pref opts + digital-family helper). verify.ts +9 Cap+ channel asserts ALL PASS. **Driven on
      the created codeplug:** grid shows the Cap+ channel with a "Cap+" badge; its modal shows Channel Type = Capacity Plus
      Voice + Beacon 2880 / Slot1 5 / Slot2 6 (read-only) / Pref ID2 (the exact fixture values); the analog channel hides
      the Cap+ section. ⚠ Still NOT built (deeper Cap+ trunking, needs its own subsystems + no sample data): the Cap+
      **Voice/RX-Group/Site Channel Lists** (`CP_TRUNKCHANLISTIT` "Voice List" ref target), new-ESS creation, Cap+ talkgroups.
    - **Full channel-coverage re-verification (2026-12-14) — confirms the item-10/12 audit is genuinely closed, not
      just assumed.** Swept all **82** distinct `CP_` fields that read `Applicable="Enabled"` across the real sample's two
      channel blocks and cross-checked each against Massi's channel coverage. Every independently-stored, human-labeled,
      shown field is covered. The only `Enabled` fields with a real CPS UIName (not `UIName==UITag`, which marks an
      unlabeled internal/derived field) that Massi does not bind **by that exact tag** are three **virtual/computed fields
      with NO channel-record storage offset** (absent from `matrix4091.json`), so there is nothing to independently store
      or byte-validate — they are UI aggregates over fields Massi already covers: **Scan/Roam List** (`CP_SCNROAMLISTIT`)
      is the display label for the scan/roam ref Massi exposes as `scanListRef` = `CP_SCANPERSLISTIT` (off12) ✅ covered;
      **ARS** (`CP_ARSPLUS`) wraps `CP_ARSEN` (off52 b2), which the prior audit already documented as internal/not-shown on
      this radio; **Squelch** (`CP_SQUELCHPLUS`, value `NORMAL`) is a squelch aggregate over the stored squelch fields Massi
      already covers (level off0x76, RX/TX type CSQ/TPL/DPL off0x34, signaling squelch off0x08). Conclusion: the MOTOTRBO
      channel + settings field/screen coverage for everything this codeplug exercises is complete; all remaining
      serialization entries are virtual display aggregates (above) or tiered-out `NA` (Cap+ channel, GPS Revert, RAS, Sig Sys).
    - **Applicability check on the real sample (2026-12-14) — these three are NOT worth a channel dropdown now**
      (applying the item-12 "serialized ≠ shown" lesson): **GPS Revert** reads `Applicable="Disabled"` (digital) / `NA`
      (analog) — not shown; **RAS** reads `Enabled` in serialization but the codeplug has ZERO RASDATA blocks → the
      dropdown would be permanently empty (None only); **Sig Sys** is `NA` on the digital channel and `Enabled` only on
      the analog one — it is the standard analog MDC/QuikCall signaling-system selector, not an entitlement unlock, and
      was already weighed in the item-12 sweep. The ISH ref types are recorded (below) so these can be built quickly IF a
      future codeplug actually populates the backing systems, but on this radio none has a populated, shown use.
    - **ISH ref types (recorded for later):** Signaling System TX/RX
      (CP_TXSIGSYSIT off24 / CP_RXSIGSYSIT off92 — multi-target: digital channel → **DIGITAL_SIG_SYS 0x0FBD**, analog →
      **MDC 0x0FCC** / **QCII 0x0F9E**; sample ch1 TYPE token = DIGITAL_SIG_SYS_CMP_TYPE), GPS Revert (CP_GPSRVRTPERSIT
      off4 — modes None / **SELECTED** sentinel / specific channel 0x0FFB; sample = SELECTED, so the binary sentinel value
      for SELECTED still needs a radio dump or CPS16 check before the binary path is trusted), RAS (CP_RASDATAITEM off128
      → **RASDATA 0x0F7C**). CMP type codes: ENHPRI 4011/0xFAB, RASDATA 3964/0xF7C, DIGITAL_SIG_SYS 4029/0xFBD,
      QCII 3998/0xF9E, MDC 4044/0xFCC.
    - **🔎 FULL-CODEPLUG screen audit (2026-12-15) — the remaining XPR 6550 1:1 gaps, measured, not guessed.** Decoded
      the real `Sample_XPR6550.ctb` and enumerated its 34 record types, cross-checked each against Massi + its OEM
      FieldAttribute (genuine shown control = `Editable="true"` AND a real UIName ≠ its UITag). Massi covers 20 screens
      (channels, General Settings, Network, Menu, Accessories, Control Buttons, Scan, Digital Signaling, Digital Emergency,
      MDC, Phone system, One-Touch, Program Keys, Quick Text, Contacts, Zones, Scan Lists, RX Groups, Enhanced Privacy,
      password) + this session's Cap+ ESS and Cap+ channel. **Genuine remaining gaps for this radio:**
      - **⛔ SUPERSEDED BY §0 (2026-12-14): the QCII/GPS/Phone-List "NOT a gap" conclusions below were WRONG.**
        They used `ExistInModels` as the gate; §0 shows that's not the screen-shown signal. By the validated
        `ProductFamily="Matrix"` gate: **QCII System IS shown → now BUILT**; ~~**GPS IS a real gap**~~ → ✅ **NOT a
        gap (resolved 2026-12-14, re-verified 2026-12-16):** the only portable-shown GPS field is `GPS_GPSEN`,
        built in General Settings (`blk 0x6f`, byte1 b0; `verify.ts` asserts it reads on), and the per-channel
        **GNSS Revert** (`CP_GPSRVRTPERSIT`) is built in the channel editor (`gpsRevertRef`, renderer ~L2490).
        Other `GPS_*` are repeater-family/internal (no UIName). **Phone Number List (`TEL`) is
        correctly NOT a gap** (0 Matrix fields — right answer, wrong original reason). Also real gaps this audit missed
        entirely: **MDC System screen** (25 Matrix), **QCII/MDC Calls** sub-lists (10/6). Original bullets kept below,
        struck through, for the paper trail:
      - ~~**Quik Call II signaling** — NOT a gap~~ (WRONG — now built; see §0). It reasoned from
        `QCII_SYS_CMP_TYPE` `ExistInModels` lacking `a_MATRIX`, byte-identical to `MDC_SYS` — but Quick Text shares that
        exact string and IS shown, so the gate was invalid. QCII has 16 `ProductFamily="Matrix"` fields → shown → built.
      - ~~**GPS / Location settings** — NOT a confirmed gap~~ ~~(WRONG — it IS a gap)~~ → ✅ **NOT a gap after all
        (closed 2026-12-14, re-verified 2026-12-16).** The worry here — "the GPS field is in the `GPS_CONFIG`
        sibling block that Massi's RAD_CFG-only reader misses" — is obsolete: `GENSET_FIELDS` carries `GPS_GPSEN`
        with `blk: 0x6f`, so the multi-block settings engine reads it from `GPS_CONFIG` (type 111), NOT RAD_CFG,
        and `verify.ts` proves it. The only other portable GPS control, per-channel GNSS Revert, is in the channel
        editor. **Built.**
      - **Phone Number List (`TEL`) — correctly NOT a gap.** Its FieldAttribute (`Phone.xml` / `PhoneNumberList.xml`)
        has **0 `ProductFamily="Matrix"`** OriginalVersions → not shown on his radio. (The XPR 6550's Phone *system*,
        `PhoneSystem` 44 Matrix, IS built.) Right answer; the original ExistInModels rationale was coincidental.
      - **Display (`RAD_DISPLAY` block) — NOT a gap (corrected).** First flagged from the gen-2 `Common.Display.xml`
        (35 fields, `DispMenu*_Axxxx` — a NEWER CPS field set that does not apply to the gen-1 XPR6550). The gen-1
        `RDIS_*` fields that actually back this radio are almost all `UIName==UITag` (unlabeled/internal) + `Editable=false`
        (scroll rates, timers, 16 brightness-curve bytes); they live inside the GeneralSettings FieldAttribute, not a
        separate screen. No genuine shown control is missing here.
      - **Capacity Plus trunking LISTS — structural, larger.** Voice / RX-Group / Site Channel Lists
        (`CP_TRUNKCHANLISTIT` "Voice List" ref target) + new-ESS/Cap+-talkgroup creation. Needed only to fully provision a
        Cap+ channel; the channel-side fields are built (above).
      So the honest state (corrected 2026-12-14 per §0): the settings surface is NOT as closed as this audit claimed.
      BUILT: ~20 screens + Cap+ ESS + **QCII System** + **MDC System** (17 fields) + **QCII Calls** + **MDC Calls** sub-lists
      + **Capacity Plus Calls** (`CAPACITY_PLUS_UCL`, 4th contact kind, validated vs the sample's real "Call1")
      + **Telemetry** + **multiple MDC/QCII systems (2nd–4th blocks, selector)** + GPS (`GPS_GPSEN` already in General
      Settings via the GPS_CONFIG block) — all built & driven 2026-12-14. **No field/screen gaps remain for his codeplug**
      (MOTOTRBO stays Beta only because the structural radio-WRITE path is not yet HW-proven). NOT gaps:
      Phone Number List (`TEL`), Indoor Locations, MDC message/status lists, Telegrams (all 0 Matrix). ✅ **Cap+ ESS is
      genuinely shown** (8 Matrix fields — the earlier "entitlement-superset, maybe not shown" worry is resolved: it IS
      on his radio), though its field map is still only fixture-validated pending a real Cap+-provisioned a_MATRIX read.
      (Earlier "90%" was an unmeasured figure; so were the two ExistInModels-based gap calls — all three replaced by the
      §0-gated inventory.)
    - **Phone Gateway (CP_PHONEGWEN) — RESOLVED: not a gap on the XPR 6550.** It reads `Applicable="NA"` on every channel
      of the real sample (value NONE) — tiered-out / not shown on this radio — so the two conflicting matrix offsets
      (off44 vs off59) are moot and correctly excluded per "only expose fields the CPS shows." No build needed.
    - ⚠️ **1000-channel capacity is NOT a pure CPS unlock** and is deliberately NOT exposed as one: channel capacity is a
      device-level entitlement the radio's own firmware enforces (its option/model region), unlike the above CPS-side flags.
      Exposing 1000 slots in Massi would not make a lower-capacity radio accept them — the radio rejects/truncates. Treat
      capacity as hardware-gated until proven otherwise on physical hardware.

**→ MOTOTRBO settings + per-screen field coverage vs the a_MATRIX/a_MORPHEUS CPS is CLOSED** (the #7 reptok-gated audit's
last two confirmed gaps [item 10], the analog-contact editing residual [item 11], and the per-record-block sweep [item 12,
which found & fixed SP_SCPLTYPE and confirmed every other per-record block complete] are all built & verified on the real app).
**Beyond 1:1, the owner-directed entitlement UNLOCK adds the CPS-gated channel features [item 13, Batch A done; Batch B
Enhanced Privacy done; Capacity Plus System (ESS) screen done + 1:1 field-audited; Capacity Plus Channel Type + the 4
per-channel Cap+ fields done + verified against a CREATED Cap+ codeplug. The remaining unlock candidates are tiered-out
(`NA`) or empty on this radio's only sample — Signaling System TX/RX, GPS Revert, RAS — applicability-documented with
offsets for a quick build once a codeplug populates the backing data. The deeper Cap+ trunking subsystems (Voice/RX-Group/
Site Channel Lists, new-ESS/talkgroup creation) are structural and still unbuilt].** UPDATE 2026-12-16: the
structural RADIO WRITE is now HARDWARE-PROVEN (2026-12-15, §1), so that is no longer the blocker. The only thing
holding a "1:1/Ready" claim is the codeplug-integrity OEM-CPS re-read (the dynamic-size fix, 2026-12-16 block
above) — NOT any missing field/screen.
