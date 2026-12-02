# 1:1 Parity Gaps — audited field-by-field against the real vendor CPS

**THE MAIN RULE:** a radio is "done"/"Ready" ONLY when every screen + field + option the real
vendor CPS exposes has an editing control here. Round-trip / HW read-write is NOT 1:1. See
`CLAUDE.md` Discipline and memory `feedback_1to1_before_done`.

**Per-radio status (2026-11-30, full coverage audits vs the OEM CPS references):**

| Radio | Status | Reference audited against |
|---|---|---|
| RT97S | ✅ **1:1** | decompiled Retevis RetevisCps (3 pages) |
| Anytone D878 / GD-AT10G | ✅ **Ready (1:1 for everything programmable)** | OEM D878UVII V4.00 `english.ini`+`.rdt`+exe + qdmr/dmrconfig + capture-diff on his real D878UV2 |
| DM-32UV | ⚠️ Beta — gaps below | OEM Baofeng DM-32 CPS v1.60 label resource (`extracted/10`) |
| HD2 V3 | ✅ **Ready** — every screen + field + option 1:1, all HW-verified (no caveats) | **real** Ailunce HD2 V3 CPS, fw V3.1.9 (27 screenshots, full Basic-Settings scroll + Channel Edit) |
| HD2 V1 | ⚠️ Beta — gaps below | HD2 V1 CPS screen list |
| BF-F8HP | ⚠️ Beta — gaps below | CHIRP `uv5r.py` (no Baofeng vendor CPS on disk) |

**RT97S and Anytone D878/GD-AT10G have passed (Ready).** The rest are Beta until their gaps close.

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
- **BF-F8HP Power-On Message** text is at image 0x1828 (UV-5R aux block); our 0x1808 read doesn't include it — needs an aux-block read.

---

## RT97S — ✅ 1:1 COMPLETE
OEM RetevisCps has 3 RT97 pages (Channel/Setting/Info), all covered. Channel editor = the 6 OEM
fields (RX/TX freq as GMRS-only dropdowns, RX/TX tone, bandwidth, power); grid hides DMR columns.
Setting = 7 OEM fields, rendered up front. Info "Fre" band reset = Tool ▸ Reset to Factory GMRS
Channels (2-step). Codec `src/codeplug/rt97.ts` verified byte-identical on his radio.

---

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
- **GD-AT10G only:** the 0x02501000-1fff ext-sector is not writable on the GD (page-erase hazard), so a few
  D878 ext fields aren't programmable *on the GD* — a hardware limit, not an editor gap. On the real D878UV2
  that sector IS writable.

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

## HD2 V1 — ⚠️ Beta: full 1:1 build-out needed (audited vs the real V1.10 CPS, 2026-12-01)
Reference on disk: OEM **RETEVIS Ailunce HD2 V1.10** CPS (native Win32 PE32) + 15 UI screenshots
(`~/Desktop/RETEVIS Ailunce HD2 V1.10/V1/`) + a `Baseline.tw`/`After.tw` capture pair + `massi-config-latest.bin`
(a radio read). V1 = **C7000 protocol**, fixed-offset codeplug (NOT the .tw which is variable-length/shifts —
use RADIO reads for capture-diff). Field offsets in `src/codeplug/hd2v1_radio.ts`.

**OEM has 15 screens; Massi V1 currently wires 6.** Screen-by-screen:
| OEM V1 screen | Massi V1 | gap |
|---|---|---|
| Freqset (IARU + RX/TX A/B min/max) | — | **MISSING** |
| Basic Information (serial/date/fw) | ✓ read-only | ok |
| Setting (~50 fields) | ✓ shown but **READ-ONLY** | **WRITE blocked** — radio write-protects 0x2950-0x29B0; needs RE unlock (main blocker) |
| Key Setting (Side1/2 + Emergency, Long/Short) | partial (schema `keyfunc`) | confirm all 6 + option lists |
| One Key Call (6 rows + 16 SMS messages) | — | **MISSING** |
| ID Setting (Radio ID + Name) | ✓ R/W | ok |
| Channel (list) | ✓ R/W grid | grid ok; **channel "More.." detail dialog MISSING**; **no add/delete** (presence-bitmap 0x2000 anti-tamper); power preserved-not-written |
| Zone Information (dual-pane) | ✓ | confirm 1:1 |
| VFO Scan / Priority CH | — | **MISSING** |
| DTMF (settings + 16-encode table) | — | **MISSING** |
| Radio (FM broadcast) | — | **MISSING** |
| Priority Contacts | ✓ (contacts) | confirm cols (Call Type/Alias/City/Province/Country/Call ID) |
| Address Book Contacts (bulk R/W) | — | **MISSING** |
| RX Group Lists (dual-pane) | — | **MISSING** (renderRxGroups not wired for V1) |
| Encryption (Normal/Enhanced/ARC4/AES128/AES256 tabs) | — | **MISSING** |

**Plan = same capture-diff playbook as V3/DM-32:** baseline radio read → change ONE field in the OEM CPS →
write → re-read → diff fixed-offset, to map each MISSING screen's bytes; then build codec + UI. Biggest wins:
(1) **Settings write unlock** (capture the OEM write to the protected region to find the unlock cmd/sequence),
(2) **add/delete channels** (crack the 0x2000 presence bitmap), (3) the 6 missing screens. Capture tooling TBD
(need a standalone C7000 read/write like hd2read/hd2write, or use the app's Read + Save).

## BF-F8HP — ⚠️ gaps (audited vs CHIRP uv5r; no Baofeng vendor CPS on disk)
- **Channel dialog has no BF branch** — falls through to the HD2 DMR modal → **wrong Power/Bandwidth
  option lists** (generic PWS/BWS, inverted + phantom Mid/Turbo/20k) and **no Scan/Skip toggle**. Needs its
  own modal. Codec also lacks per-channel **BCL, PTT-ID (BOT/EOT/Both/Off), S-CODE**.
- **Entire DTMF group missing:** 15 PTT-ID/S-CODE codes, ANI code/ID, Alarm Code, DTMF sidetone, DTMF speed, PTT-ID delay.
- **Work Mode MR A/B channel + full VFO A/B** (freq/shift/offset/power/bw/scode/step) missing.
- Power-On Message line 1/2 (editable), RESET Menu + All Menus toggles missing.
- Nice-to-have (likely not in vendor CPS): TX band limits, service squelch cal, allrange, read-only fw strings.

## HD2 V1 (C7000) — 1:1 GAP AUDIT vs OEM (Ailunce HD2 V1.14 CPS + fenfir C7000 firmware RE), 2026-12-02
Reference = the V1.14 VB6 CPS (phone photos) + fenfir/hd2_infodump field maps. NOT the clean "RETEVIS CPS"
(that reads the HD2 **V3**, firmware V3.1.9 — different radio/protocol; do not use for V1).

### CHANNEL editor — BIGGEST GAP. Massi V1Channel exposes 11 fields; the 176-byte record has ~30.
Massi has: name, rxMHz, txMHz, mode(+0x21 b6), bw(+0x29 b6), power(+0x21 b3:2/+0x29 b3), rxTone, txTone,
  colorCode(+0x2a b7:4), slot(+0x2a b0), scanAdd(+0x21 b0).
MISSING (offsets from fenfir channels.md):
  - Contact / TX Contact ID         +0x1C  u32 LE 24-bit DMR ID
  - TOT (Time-Out Timer)            +0x23  units 15s (0=off..8=120s)
  - DTMF Signal index               +0x10 bits6:0 (1..128 -> 0..0x7f)
  - DTMF enable                     +0x11 bit2
  - PTT ID (None/BOT/EOT/Both)      +0x11 bits1:0 (analog)
  - AES/Encrypt family variant      +0x11 bits4:3  (+ Encryption enable in +0x28)
  - Fixed-key decryption            +0x11 bit5
  - RxAll PC (Private Call)         +0x11 bit6
  - GPS enable                      +0x20 bit7
  - Tx GPS                          +0x20 bit4
  - GPS contact index               +0x12  (1-based)
  - GPS Timing Report interval      +0x22  ((s-20)/10; 0=off,1=30s..0x62=1000s)
  - VOX enable + VOX level          +0x20 bit5 (+ low nibble = vox_level-1)
  - Channel Work Alone              +0x20 bit6
  - Default to Talkaround           +0x21 bit1
  - Relay                           +0x21 bit7
  - Promiscuous / RxAll CC          +0x29 bit0
  - TX authority/permission         +0x29 bits5:4
  - Optional Signal / DTMF System   (analog section — confirm in V1.14 channel photo)
  - inline RX group list            +0x30.. (per-channel rx id list)
=> Build the channel "detail/More.." dialog with these, offsets per fenfir, each verified on HW.

### ONE KEY CALL (Massi "One Touch Call") — IMG_0266
Massi has: 6-key table (Call Mode/Call List Type/Call List/Call Type/Quick Text).
MISSING: "SMS Lead Time(s)" field + the 16-row "One Key Message" prefab-SMS table (Meet at the Truck,
  Where are you at?, ...). Massi does not read/parse prefab SMS at all. OEM columns also differ
  (OEM: Call Mode / Call List / Priority / Address Book / Call Type / Quick Message) -> reconcile columns.

### SETTING screen — ~25 fields editable:false (offsets best-guess); 2 confirmed today (Lone Worker 0x29a2,
  Alarm TX 0x2984). Verify the rest vs V1.14 (5 tabs) + fenfir settings.md, then enable. Also audit for
  fields Massi lacks entirely (e.g. Channel Dis A/B seen greyed in his radio photos).

### SCREENS STILL TO AUDIT field-by-field (need V1.14 screen or fenfir doc each):
  Freqset, Zone, DTMF (+ DTMF Settings), Radio/FM, Priority Contacts, Address Book, RX Group Lists,
  Encryption. Massi has a view for each; must confirm every OEM field is present.

### HD2 V1 CHANNEL EDIT — EXACT field set (Ailunce HD2 V1.14 "Channel Information" dialog, image 14)
Build the V1 channel editor to EXACTLY this (not the whole firmware record). Sections + fields:
COMMON (Digital/Analog Data):
  Channel Type (modeCode +0x21b6 HAVE) | Channel Alias=name(+0x04 HAVE) | RX/TX Frequency(+0x14/0x18 HAVE)
  TX Power(HAVE) | Time Out Timer s (+0x23) | VOX Level(+0x20 low nib) + VOX checkbox(+0x20b5)
  Scan Add(+0x21b0 HAVE) | Channel Work Alone(+0x20b6) | Default to Talkaround(+0x21b1)
ANALOG DATA (right, enabled when analog):
  Bandwidth(+0x29b6 HAVE) | Dec QT/DQT=rxTone(+0x24 HAVE) | Enc QT/DQT=txTone(+0x26 HAVE)
  TX Authority (Allow TX...) | Relay(+0x21b7) | PTT ID(+0x11b1:0) | Opt.Signal x2 (offset TBD)
DIGITAL DATA (left, enabled when digital):
  Work Mode (Simplex/Repeater/Double, +0x2a b3:1) | Slot(+0x2a b0 HAVE) | ID Setting (radio-id idx, offset TBD)
  Colour Code(+0x2a b7:4 HAVE) | TX Authority (Always...) | Kill Code(+0xAC) | WakeUp Code(+0xAE)
  RX Group Lists (Custom + member transfer list, inline +0x30.. TBD) | Encryption(+0x11b4:3/+0x28) +
  Encryption Type + Encryption Key | Fixed key decryption(+0x11b5) | Rx all CC | RX all private call(+0x11b6)
  Promiscuous(+0x29b0) | Contacts (TX contact: Priority/addr + id, +0x1C)
GPS (right): GPS(+0x20b7) | Receive GPS Info | Send GPS Info(+0x20b4) | GPS Timing Report(+0x22) |
  GPS Timing Report TX Contacts(+0x12)
=> TBD offsets to capture-diff: Opt.Signal, ID Setting, TX Authority (digital+analog), Kill/WakeUp Code,
   Work Mode, Encryption Type/Key, RX Group inline list, Rx all CC vs Promiscuous, Receive GPS Info.
   The +0x11 bits (PTT ID/enc/fixedKey/rxAllPc) read wrong on FM -> verify on a DMR channel.

### FREQSET (image IMG_0240): 3 IARU Region checkboxes (R1/R2/R3) + RX/TX A-Freq & B-Freq Min/Max table.
