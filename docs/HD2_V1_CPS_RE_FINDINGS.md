# HD2 V1 OEM CPS — Reverse-Engineering Findings

Source: `HD2 v1.10.exe` (VB6 native, Chinese toolchain). Analyzed statically with radare2/rabin2.
These are the raw 0x0F config-bank partition offsets the CPS reads/writes.

## Config addressing (CRACKED & validated)
The CPS loads the raw 0x10000 config partition into an internal 2-D VB6 buffer at
global `[0x702614]`, and resolves every field through serialize/accessor functions
(cluster at 0x6d1xxx-0x6daxxx and 0x51xxxx, 0x53xxxx, 0x55xxxx, 0x5axxxx) with:

    rawOffset = regionBase + (record-1)*recordSize + fieldOffset

The region base is emitted as `sar reg,0xa ; add reg, <regionBase>` (the `/1024` split is
just the internal 2-D buffer plane math; `regionBase` IS the raw partition offset).
VALIDATED: regionBase 0x4400 == confirmed DTMF offset (base.hex shows real DTMF bytes);
0x4000 holds an ASCII name ("Massimo"); 0x3e37/0x3e43 hold live data.

## Raw region bases (15 found)
| base   | sites | note / likely owner                               |
|--------|-------|---------------------------------------------------|
| 0x1b77 |   7   | (empty in base.hex — unpopulated region)          |
| 0x1b84 |  14   |                                                   |
| 0x1bcc |  587  | dominant record array (channels/zones; 72B recs)  |
| 0x1dd0 |   6   |                                                   |
| 0x2050 |  16   |                                                   |
| 0x21d8 |  58   | "JS" form (frmJSLB — enc/recv group list)         |
| 0x2200 |  47   | "QY" form (frmQuYu — zones/区域)                  |
| 0x22c0 |  28   |                                                   |
| 0x3e37 |   9   | live data in base.hex                             |
| 0x3e43 |  16   | live data in base.hex                             |
| 0x4000 |  11   | name/string region ("Massimo")                    |
| 0x4280 |   2   |                                                   |
| 0x4400 |  29   | DTMF  (CONFIRMED — matches Massi codec)           |
| 0xe8cc |  11   | high bulk region (Address Book contacts?)         |
| 0xe918 |   8   | high bulk region                                  |

Record sizes per region (imul before the sar;add):
  0x1b84=72, 0x1bcc=176 (channels), 0x21d8=142 (0x8e, JS enc/recv list),
  0x2200=145 (0x91, QY zones), 0x22c0=72, 0x4000=72 (names), 0x4280=72,
  0x4400=72 (DTMF), 0xe918=4, 0x2050/0x3e43/0x1dd0 = small (2/4).
Separate CHANNEL bank also at buffer `[0x702594]`, dispatcher fcn.0x620a00 (Rx@+0x97, Tx@+0x9b, 176B).
NOTE: low bases (0x1bcc etc.) fall in the 0x100-0x2000 gap Massi's CONFIG_PAGES skips —
either a separate bank mapped into [0x702614], or a Massi read-gap to resolve.

## FreqSet "Frequency Range" band edges (CRACKED 2026-12-03, round-trip-verified)
The 0x0F config partition keeps a **2-entry band-edge table** at 0x0000 — header
`a0 86 01 00  a2 86 01 00` = record ids 0x000186a0 (100000) and 0x000186a2 (100002). Each band is a
176-byte record in the **channel-record format but with NO name** (name@+0x04 all zero), so the normal
channel parser skips it. Only two fields are populated:

    LOW edge  = record+0x14   HIGH edge = record+0x18   (4-byte LE packed BCD, /100000 = MHz; `a1 86 01` delimiter @+0x1c)

| band | record | lo offset | hi offset | his radio |
|------|--------|-----------|-----------|-----------|
| VHF  | 0x0080 | 0x0094    | 0x0098    | 136.0 .. 136.0 (dump) / 174.0 set |
| UHF  | 0x0130 | 0x0144    | 0x0148    | 400.0 .. 480.0  (= his stated FreqSet exactly) |

Proof these are band EDGES not VFO channels: record 1 = RX(+0x14) 400.0 / TX(+0x18) 480.0 — an 80 MHz
"pair" is impossible for a transceiver VFO, so +0x14/+0x18 are min/max of a band. The radio stores ONE
range per band (no separate RX vs TX store found), so the OEM screen's RX+TX columns share it. All three
pages (0x0000/0x0080/0x0100) are already in CONFIG_PAGES → writes use the proven whole-partition path.
Massi: `parseV1Freqset`/`encodeV1Freqset`, `FREQSET_PAGES`, screen `view-freqset`/`renderFreqset`.
TODO: locate the IARU R1/R2/R3 region-select byte (+0x21 of each record is 0x09 VHF / 0x19 UHF — candidate band/region flags).

### Firmware analysis (2026-12-03, via `~/ailunce-hd2-re/analysis/ckdis.py`, now a 35/35-validated CK803S decoder)
⚠️ **CORRECTION of a prior (2026-12-03 earlier) overclaim.** An earlier note here said the firmware "confirmed"
TX=RX mirror via a writer @file 0x64780. **That was WRONG** — it was a misread made while the 16-bit `lsli`/`cmpnei`
and `lrw` forms were still undecoded. With the completed decoder the function is now readable and is **RF-hardware
init, not a config writer**:
- @file 0x64780 the base is `movi r3,0x88 ; lsli r3,r3,0x15` ⇒ **r3 = 0x88<<21 = 0x11000000**, a hardware
  peripheral register block (**44 sites** in the image build this same base). The values stored (`st.w r1,(r3,0x148)`
  etc.) come from **fixed pool constants** (`0x3122004f`, `0x42442040`, `0x00d5d7f7`, …) — RF synthesizer/baseband
  tuning words, **not** config FreqSet data and **not** BCD frequencies. So this function proves nothing about the
  config partition's TX/RX storage.
- The reader @file 0x5a81a uses a base `r8` computed as `addu r8, r3` (**base + index*stride** into a RAM record
  array), reading a long run of word fields 0x148…0x174. That is a RAM working struct, **not** the 0x0F partition.
  Its field offsets (0x148/0x14c/0x150/0x154, 4 slots/band) do **NOT** equal the partition FreqSet offsets
  (UHF lo/hi at 0x144/0x148). ⇒ **The "offset-preserving" principle (RAM scalar offset == partition offset) is
  DISPROVEN for FreqSet** and must not be assumed for other fields.

**What still stands (unchanged):** the FreqSet *partition* model is validated **independently** by the CPS dump
round-trip (band-edge records @0x0080/0x0130, one lo/hi pair per band, 0-diff vs his real radio). "RX/TX columns
share one band edge" rests on that dump evidence (no separate TX store exists in the partition) — NOT on firmware.

**Decoder status:** `ckdis.py` now decodes the full CK803S load/store (imm + register-indexed), ldm/stm, push/pop
(16+32), the 16-bit ALU/immediate groups (addi/subi/movi/cmphsi/cmplti/cmpnei/bclri/bseti/btsti/lsli/lsri/asri/addu/
subu), reg-reg/mov, and lrw (pool math firmware-validated). 35/35 ground-truth checks pass. This is the reusable,
trustworthy asset; prior firmware conclusions drawn before it was complete must be re-derived, not trusted.

Channel Dis display-mode still unresolved: strings (file 0x8b2d6 "alias:%s, len:%d, format:%d", 0x8b2fa "DispAlias:%s")
are reached via a string-TABLE base+index (no literal-pool pointer), so string-xref can't isolate the handler.

### FM Radio Setup 4 fields — why static firmware RE cannot reach their partition offsets (2026-12-03)
Investigated with the complete 35/35 decoder. The 4 OEM "Radio Setup" controls (Radio Functions=`onOffStatus`,
Radio DW=`Allow_Radio_Rx`, Work Mode=`iFmMode`, Work CH=`iFmChnlIndex`/`WorkCH`) are **not statically recoverable**
to a 0x0F partition offset, for two structural reasons:
1. **No offset-preserving.** The firmware does not access the raw partition by partition offset; it parses the raw
   bytes into runtime structs with *different* layouts (proven by the FreqSet RAM struct: 4 slots/band at
   0x148/0x14c/0x150/0x154, vs the partition's one lo/hi pair at 0x144/0x148). So a RAM-struct `ld.b (base,off)` does
   NOT give a partition offset. Searches for `ld.b/st.b (base, 0x971/0x973/0x975/0x977)` (= confirmed settings bytes
   under a `global+0x2000` sub-pointer) returned **zero** hits — the settings are not accessed by those literal offsets.
2. **GUI data-binding.** The FM screen's handler (`FUN_0306bd90`) is a widget/message dispatcher (compares widget IDs
   0x400/0x401/0x409/0x1d, calls the widget library `FUN_0306bd10`/`03083a10`/`0308399c`). Field values are committed
   through that binding layer, not a direct store to a config offset — so there is no "write field X to offset Y" to read.
⇒ The partition offsets for these 4 fields are reachable only by (a) the capture-diff method (toggle each in the OEM
CPS, diff the partition — the user has set this aside), or (b) a **dynamic** trace (hardware debugger / live RAM watch).
Static analysis is exhausted for them. The capture-era guesses (Work Mode ~0x2973 b2, Radio DW ~0x2973 b4, Work CH
~0x297d) remain **unconfirmed guesses** and MUST NOT drive a write (brick-safety). HD2 V1 stays Beta on this item; the
FM preset/VFO *frequencies* (the primary FM data) are already editable and HW-verified.

### Channel Dis A/B — firmware confirms it is RUNTIME-RESOLVED, not in readable config (2026-12-03)
Cracked the string table: the "alias:%s, len:%d, format:%d" / "DispAlias:%s" strings are a literal pool at
VA 0x300e858..0x300e864 (file 0x1858). The getter that fills them is **`FUN_0306fd24`**: it reads a per-channel
**runtime display struct** — `format` at struct+0x0, `len`/alias at struct+0x1 (with `format==3` special-cased:
`len = (struct+0x1) >> 1`) — and caches `format` to a RAM global (lrw =0x0004bb70). So the channel display format
is computed/held at RUNTIME, not read from a 0x0F partition field in this path. This independently corroborates the
prior full-partition 0x0000–0xFFFF before/after diff (toggling Channel Dis = **0 bytes changed**): the global
Channel Dis A/B setting is **not stored in any readable bank** (write-only register or non-responding bank).
⇒ Channel Dis A/B is unrecoverable from the config by design; closable only by capturing the OEM serial WRITE
(set aside) or a dynamic trace. Not a codec gap — there is nothing in the partition to encode.

### 2026-12-05 — deeper firmware/CPS pass on the two gaps (FM-Setup, Channel Dis). Partition OFFSETS are not static.
What was PROVEN this session (keep, do not re-derive):
- **Both gap fields are in the 0x2900 settings page**, not the FM page. The FM page 0x3000 is all 0xff except the
  VFO word at 0x3084 (`full0f_base` vs `full0f_now` = 0 diff across 0x3000–0x30ff). So the FM "Radio Setup" scalars
  persist (if at all) as **0x2900 settings bits**, which are already in the proven whole-partition write path.
- **Firmware semantic structures identified** (RAM structs, via debug-logger format strings):
  - FM Radio Setup = `pFmArrt` with fields logged in order at file 0x9e490:
    `onOffStatus, iFmMode, iFmChnlIndex, Allow_Radio_Rx, fmChNum, fmMrChInx` (= OEM Radio Functions / Work Mode /
    Work CH / Radio DW). `onOffStatus` sits at FM-UI struct **+0x29** (toggled 0/1 with UI events 0x400/0x401).
  - Channel Dis = `bDispInfoCfg[%d].chdInx` (file 0x942d4) — a **per-VFO display-config array** (A = index 0,
    B = index 1). So "Channel Dis A/B" is two per-VFO display settings, and it IS a real config concept (this
    refines the 2026-12-03 "runtime-only" note: the value is held in a per-VFO struct, populated at runtime).
- **The partition OFFSET of each gap field is not statically encoded in either binary.** Rigorous negatives:
  1. Firmware literal-pool scan for config-region offsets found **0x2000/0x4000 only; zero hits for 0x2900, 0x2971,
     0x2973, or any 0x29xx** — the settings region base is never a code immediate (region access is table/bank-indexed
     or bulk, not `lrw 0x2900`).
  2. Offset-preserving (config mirrored to `global+0x2000`, settings read as `ld.b (subbase, 0x9NN)`) was **tested and
     disproven**: the only apparent matches (`ld.b r24,(r20,0x998)` → would be 0x2998 loneWorkerResp) are the SAME
     recurring **data/jump-table byte pattern** `14 db 98 09` at 3 unrelated sites (surrounded by incoherent decode +
     ASCII strings), not real instructions. No coherent config-subbase displacement reads exist.
  3. CPS (`HD2 v1.10.exe`, native VB6): config buffer `[0x702614]` is a **2-D SAFEARRAY** addressed
     `mov al,[eax+edi]` with a `column<<16` plane term — nonlinear, not a flat `regionBase+offset` map. Scalar
     FM/settings fields carry **no offset literal** (`0x2973` appears 0× as an immediate); control-name strings
     (`WorkMode`, `cboRadio`, `cboRadioCh`, `frmRadio`, `frmSZ`) exist but bind through that accessor.
⇒ For the FM-Setup 4 + Channel Dis A/B, static RE yields the FIELD IDENTITY and the PAGE (0x2900), but **not** the
  per-bit offset. The 40-entry 0x2900 map was all built by **labeled single-setting writes** (every row says
  "HW-confirmed"); the 2 gaps are simply the bits that method didn't finish. Candidate unmapped bits the Dec-2
  capture chain toggled: `0x2971` b3/b4, `0x2973` b2/b4, `0x2975` b0/b3, `0x2977`, `0x2978` b2/b5, `0x2991`,
  `0x299d` b0/b1. (Note: `0x2971` b6/b7 are NOT candidates — already HW-confirmed as Enable Read/Write Password.)

### IARU region / FreqSet residual — region is tied to factory `SaleRegion`, not a plain FreqSet byte (2026-12-03)
His dump has exactly **two** band-edge records (header `a0 86 01 00 a2 86 01 00` = 2 ids; VHF @0x0080, UHF @0x0130) —
no third per-region structure. Each stores ONE freq range (lo@+0x14 / hi@+0x18); `+0x21` = 0x09 (VHF) / 0x19 (UHF)
is a **band-index** discriminator (high nibble 0/1), not a region selector. BUT the firmware DOES have an
`IARU_Region` concept used in TX/RX validation (strings `Tx_freq IARU_Region = %d %d…`, `Rx_freq IARU_Region = %d…`)
and it is tied to **`SaleRegion[0]/[1]`** (a factory sales-region code: `SaleRegion=%x-%x`) — i.e. region is a
factory/calibration value, NOT a user-selectable FreqSet config byte. ⇒ The OEM FreqSet R1/R2/R3 checkboxes
**prefill the stored min/max freqs** (which Massi stores correctly as the 4 linked values); they do not persist a
separate "region" field in normal config. Massi's client-side prefill is therefore correct for everything the
*normal config* holds. Residual: whether `SaleRegion` is user-writable is unconfirmed (likely factory-only, bank
0x0D calibration); FreqSet stays Beta pending a HW write-confirm of the edges, but "IARU byte not located" is
re-characterized — it is not a missing normal-config field.

## Still to finish
Per-region recordSize + per-field in-record offsets + field types, and label the
unlabeled bases. Then validate each read-side vs the raw dumps before enabling writes.

---

## 2026-12-05 — RESOLVED: FM-Setup 4 + Channel Dis A/B are NOT codeplug fields (4 independent proofs)

Tooling finally sufficient: **Ghidra 12.2 + CSKY processor** on the main-MCU firmware
(`RECOVERY_stock_original.bin`, base 0x0300D000) + Ghidra on `cps.exe`, with `ResolveLrw.java`
to create the lrw constant-pool refs the CSKY analyzer omits. This supersedes the old `ckdis.py`
"BLOCKED" conclusions in `ailunce-hd2-re/analysis/FW_CONFIG_MAP.md` §3a/§3b — the blocker there was
the decoder, not the data. Re-attacked with a decompiler that reads these forms, the answer is:
**these fields have no codeplug/partition offset because the OEM does not store them in the codeplug.**
They are **runtime operating-state**, held in RAM, defaulted at boot, mutated by menu/tasks.

Four independent lines of evidence, all converging:

1. **CPS binary-wide immediate scan (decisive).** The *already-HW-confirmed* 0x2900 settings offsets
   `micGain(0x299b)`, `brightness(0x299c)`, `priorityScan(0x299d)`, `timeFmt(0x299f)`,
   `defaultZoneA(0x29a4)`, `voxDelay(0x2976)` appear **0 times** as 32-bit LE immediates anywhere in the
   3.5 MB binary. The few 1-hit matches for other offsets are coincidences scattered MB apart — no cluster.
   ⇒ the CPS provably does **not** address the 0x2900 settings page via per-field offset literals (unlike
   the record regions 0x1bcc/0x2200/0x4400, whose bases ARE carried as `add reg,imm32` literals). The
   settings page is serialized through a packed VB6 UDT whose field offsets are declaration-order layout,
   not recoverable constants in native-compiled VB6. So the FM-Setup/Channel-Dis offsets cannot be lifted
   from the CPS even in principle.

2. **HW capture ground truth (`massi-config/v1/CAPTURE_STATE.md`, the user's own work).** Changing
   Channel Dis A/B in the OEM CPS writes **nothing readable** across 0x0F (full 0x10000) + 0x0D (full) +
   0x31 (0–0x4000), **and it is not stored in the OEM's own `.tw` save file** either. (`.tw` is a
   compressed container — a 7-byte logical change cascades to ~8600 differing bytes — so it can't be
   byte-diffed; absence was established structurally.) A field the OEM itself neither writes to flash nor
   saves to its codeplug file is, by definition, not a codeplug field.

3. **Firmware decompile (Ghidra+CSKY).** Channel-Dis display mode:
   - `FUN_03031510` ("RadioChannelInfoSet") resolves the shown value at runtime:
     `(*DAT_03031628 & 2)==0 ? activeChannelWorkStruct[+0x48]&0xf : freqWord`. It reads a **RAM
     working-channel struct**, not a flash offset.
   - The selector global `*DAT_03031628` → RAM address **0x437e0**. Its 5 writers are
     `FUN_030e3608` (= **`BSP_Init`/`InitTask`** boot init — sets a **default**, with the +0x1d0/+0x21c/+0x24
     pointer-fixup table of the structured RAM config object; **no 0x0F partition load**),
     `FUN_03023aa0` ("BandScanRoutine") and `FUN_0303ac4a` ("Task_Init") — runtime tasks. **Nothing loads
     it from the config partition.** ⇒ volatile runtime flag, boot-defaulted, menu/task-mutated.
   - FM "Radio Setup": `pFmArrt` is a RAM struct (`WorkCH/onOffStatus/iFmMode/iFmChnlIndex/Allow_Radio_Rx`,
     log strings @0x030AB4xx); the 0x3000 FM partition page reads **all-0xFF except the VFO word @0x3084**
     (full0f capture), i.e. the FM scalars aren't in the partition — only the FM **preset list** (0x3004+)
     is stored.

4. **Physical nature.** "Radio Functions" (FM on/off), "Work Mode", "Work CH" (current FM station),
   "Radio DW", and "Channel Dis A/B" (how VFO A/B renders) are all **current operating state**. A codeplug
   stores the FM preset list and channel/zone/contact tables — not which station you're tuned to right now
   or your on-screen display mode. Those are inherently volatile, like squelch-while-listening.

**Consequence for Massi 1:1 (THE MAIN RULE):** these are the one category where "1:1 vs the OEM codeplug"
does not mean "store a byte" — the OEM's own codeplug does not store them. Massi is already 1:1 on the
**codeplug** by not persisting them. Two defensible finishes: **(A)** omit them with a documented note
("radio-menu / runtime state — not stored in the codeplug; set on the radio"), matching what the OEM `.tw`
effectively does; or **(B)** expose them as **live-write-only** radio controls — which requires the live
C7000 command the OEM emits, obtainable only by the serial-**bridge capture** already on the roadmap
(`CAPTURE_STATE.md`), because static RE confirms there is no partition offset and the firmware applies the
value from a runtime RAM struct. This is distinct from the rejected per-field capture-diff approach: it is
a one-shot observation of a live command, not offset-hunting.

Reusable assets built this session: `ailunce-hd2-re/ghidra_scripts/{ResolveLrw,FmDispTrace,DumpFn,
TraceGlobal,DumpWriters}.java`; Ghidra project `ailunce-hd2-re/ghidra_proj/hd2` (firmware + cps analyzed).

### 2026-12-05 (cont.) — CORRECTION + deeper firmware trace (credit: user pushback was right)
The "RESOLVED: not codeplug" framing above was **too strong** for Channel Dis. Re-examination:
- The on-disk capture that supposedly proved "Channel Dis writes nothing" (`cfg_disb.hex`) differs from
  its base at **only 0x2971 b6/b7 = the read/write-PASSWORD bits** — it never isolated Channel Dis at all;
  and `full0f_base`/`full0f_now` are byte-identical. So that empirical leg was invalid. Retracted.
- Firmware flash read primitive found: `FUN_0302a840(addr,buf,len)` → `FUN_0300f804` issues SPI READ
  opcode 0x03/0x13 against one byte-addressed SPI NOR. Config header "RCDB_COMM_HEAD" @flash 0x2000.
- **`FUN_03032880` = "[Bitmap] GetAlias"**: reads a per-channel record, **stride 0x44**, at flash
  **0x36c36 + channelIndex*0x44**. So channel alias+format is PERSISTENT flash data (an internal "RCDB"
  the firmware expands the codeplug into), not volatile. Display mode also gated by RAM global behind
  `DAT_03031628` (boot-defaulted).
- FM-setup: the 0x3000 FM page reads all-0xFF except the VFO word @0x3084 (full0f dump) → the 4 FM-setup
  scalars (on/off, work mode, work CH, DW) are **not** in the partition; they read as current FM-tuner
  operating state. FM *presets* (0x3004+) are the only persisted FM data. (This leg still holds.)

**Accurate status:** two different categories. **FM-setup 4 fields = live tuner state** (not codeplug;
0x3000 page empty — strong). **Channel Dis A/B = persistent** per-channel alias-format data in the RCDB,
mapped from the codeplug by firmware. The per-field codeplug OFFSET is provably **not a static literal in
the CPS** (triple-confirmed: known offsets 0× as immediates; settings/FM region bases 0x2900/0x3000 0×
as `add reg,imm32` while channels/zones/DTMF/radioIDs ALL appear with counts matching record counts).
The CPS serializes the settings/FM page as a bulk offset-preserving UDT block — no per-field constant.
⇒ The offset EXISTS in the codeplug image but is encoded only as VB6 UDT field order (lost in native
compile). Recoverable only by observing the bytes: ONE clean capture isolating exactly Channel-Dis, or a
serial-bridge capture of the CPS write. The prior captures never isolated it — so this is a targeted
confirmation of a proven static dead-end, not the rejected mass capture-diff.

### 2026-12-05 (RESOLVED for real) — Channel Dis A = 0x2974 bits6:5, via OEM .tw differential
The static-only pessimism above was wrong about recoverability. The answer came from the method that
actually works: a single-field OEM `.tw` differential. User opened Baseline.tw (Channel Dis A = CH Alias),
changed ONLY Channel Dis A to CH+Freq, Save As. `tw_field_diff.py` aligned both at the HDHD1A landmark
(partition 0x295c) → EXACTLY ONE byte changed: **partition 0x2974, 0x2a -> 0x4a**.
⇒ **Channel Dis A (VFO-A display mode) = 0x2974 bits 6:5** — CH Alias=1, CH+Freq=2, CH=0 (inferred).
Byte 0x2974 is shared: bits0-4 = A/B scan time (abScanTimeDual), bits6-5 = channelDisA. WIRED into
hd2v1_radio.ts with masked read-modify-write (abScanTimeDual changed 'byte'->'bits' mask 0x1f so it no
longer clobbers the display bits). Round-trip byte-exact vs the OEM: encode CH+Freq onto 0x2a -> 0x4a.
So Channel Dis IS a codeplug field (contradicts the "not codeplug / runtime" framing earlier this day).
STILL OPEN: Channel Dis B (one more .tw diff), confirm CH=0, and the FM-setup 4 (same .tw-diff method —
if a full-codeplug diff shows no 0x29xx/0x30xx change, only then are they live-state).

### 2026-12-05 — Channel Dis B: NOT codeplug-stored (measured, 4 identical full saves)
Tested with full-codeplug .tw saves: Baseline.tw, ChanB.tw, bA.tw (B=CH Alias), bB.tw (B=CH+Freq) —
ALL FOUR byte-identical (MD5 ab6130ad4da7be7d1f5eef29524f3b2f), all with 0x2974=0x4a. Setting Channel Dis B
to two DIFFERENT values yields identical codeplugs, while the A change did move 0x2974. ⇒ Channel Dis B
(VFO-B display mode) is display-only / not persisted by the OEM (matches the earlier "greyed/conditional"
observation). No codeplug byte to store; Massi is 1:1 by not storing it. Do NOT invent a B offset.
Net: Channel Dis = ONE stored field, 0x2974 bits6:5 (the "A" control). DONE.
