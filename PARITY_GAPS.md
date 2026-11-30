# 1:1 Parity Gaps — audited against the real vendor CPS (2026-11-30)

Audited our editor against the **actual vendor CPS** (not just qdmr): Anytone/GD vs 49 CPS
screenshots (`~/Desktop/{Analog,Digital,Common settings,Channel edit}`), DM-32 vs the CPS
label/option resource (`~/Desktop/BAOFENG_DM-32UV_CPS_v1.60.../extracted/10`).

**Status: NOT fully 1:1 on either radio.** Anytone coverage is very high (handful of real
programmable gaps). DM-32 has substantial gaps (several entire screens). Fix order: data
bugs → programmable gaps (verify flash region first) → new screens.

**RT97S = ✅ FULLY 1:1 (2026-11-30, audited vs decompiled OEM RetevisCps RT97Cps).**

---

## Retevis RT97S — ✅ 1:1 COMPLETE
Audited against the decompiled OEM CPS (`RetevisCps_Client_V1.4.3`, `Pages.RT97.*`). The OEM has
exactly **3 pages**: Channel, Setting, Info. Every stored field reads/edits/writes 1:1.
- **Channel page (1:1):** OEM `RT97_Channel` = RxFreq, TxFreq, BandWidth, ChannelPower,
  ReciverValueIndex (RX tone), LaunchValueIndex (TX tone) — the 6 fields in our `rt97ModalBody`.
  No name/CHType/CC/slot/contact/encryption on the RT97 (the CHType selector is the *RT97P* variant,
  a different radio). The grid hides those DMR columns for RT97 (`#chGrid.rt97 .col-dmr{display:none}`).
  **RX/TX are GMRS-only dropdowns** (467.550–467.725 in / 462.550–462.725 out) per Maximus's request —
  stricter than the OEM's free-entry+validation, intentional.
- **Setting page (1:1):** TransitFunction, RelayTailDelay (OFF/1–9), SquelchLevel (0–9),
  KeyLock (Manual/Auto), TailToneEliminate, EmbeddedText_1, EmbeddedText_2 (7/7, exact OEM option lists).
  Renders up front before Read (rule) via `applyRadioModel()` — was previously showing the HD2 V3
  static form (fixed 2026-11-30).
- **Info page:** `MachineCode` (RadioType) comes from the radio-identity handshake
  (`radioInfo.ModelNumber`), NOT the 0x03C0 codeplug — we show it as the model name. The **"Fre"**
  band selector regenerates channels from a factory plan → implemented as **Tool ▸ Reset to Factory
  GMRS Channels** (TWO-step confirm, rebuilds 16 ch from the 8 GMRS pairs, no-tone/Wide/High; does
  NOT write to the radio — you review then ⬆ Write).
- Codec (`src/codeplug/rt97.ts`) offsets confirmed against OEM + his real radio; all edits round-trip
  byte-identical (channels + settings + embedded text verified).

---

## ⚠️ Verify flash region before adding ANY Anytone field
The screenshot audit classified by screen, not by flash offset. On the **GD-AT10G**, the
extended-settings sector 0x02501000–0x02501fff is **NOT writable** (wipes General settings —
see CLAUDE.md). qdmr says these audit "gaps" live in that ext sector, so they are **real on a
genuine 878UVII+ but must NOT be added on the GD**: Ste Time (steDuration @ext 0x36), Auto
Shutdown Type (autoShutdownMode @ext 0x3f), Ana Mic Gain (analogMicGain @ext 0x43),
Auto-Repeater2 band (ext 0x22–0x30), Call-End/Call-All tone melodies (ext 0x46/0x5a), TxPow
Agc (atpc @ext 0x3c), B/zone name colors + display-on-screen toggles + Date Display Format
(ext 0x39–0x42), Gps Mode/GPS Roaming (ext 0x35/0x44), Manual-Dial Grp/Priv hold times (ext
0x37/0x38), APRS advanced + GPS-Roaming table. **Each of the "programmable" gaps below still
needs its qdmr offset confirmed in the 0x02500000 (general) region, the channel record, or a
dedicated list block before adding.**

## Anytone/GD — programmable gaps
General-region gaps are now CLOSED; what remains needs HW/OEM verification or niche-block RE.
- [x] **Power-on Password Char** — DONE (added `bootPasswordChars` @0x620, qdmr BootSettingsElement; GD-safe; no-op byte-identical verified).
- [x] ~~Optional>Work Mode · Main Channel Set~~ — FALSE POSITIVE: qdmr has no separate field; it is our `channelBActive`@0x2c (activeChannelB). Covered.
- [x] ~~Encryption Type / TOT Predict~~ — ext-sector or not in qdmr general → NOT programmable on GD (see ext list above).
- [x] **Channel AES encryption — VERIFIED CORRECT (read-only, 2026-11-30).** Maximus's radio has 2 AES channels (EN-BU 3-1/4-1) using `aesKeyIndex@0x22` = 3/4 with bit6=0 (AES), 0x3a=0, 0x3b.5=0, 0x3d=0. Our codec reads/writes @0x22 and both channels round-trip 0-diff. The channel modal already exposes it ("AES Digital Encryption" → aesKeyIndex, + Extend Encryption AES/ARC4 + ARC4 Encryption Code). So the AES path (his actual use) is complete and faithful.
- [ ] (low value, unused by Maximus) **Basic "Digital Encryption" type** (common/basic encryption codes — the 3rd type, distinct from AES/ARC4). Needs the @0x21.6 bit + global Encryption-Type interaction; verify against OEM CPS before adding. He uses AES, so low priority.
- [ ] ⚠️ **ARC4 path UNVERIFIED / possibly wrong:** we read `arc4KeyIndex@0x3d`, but qdmr says ARC4 uses the SAME key byte @0x22 with @0x21.6=1 selecting ARC4 (no separate 0x3d). None of his channels use ARC4, so can't confirm from his data. If ARC4 is ever used, verify @0x3d vs @0x22+bit6 against the OEM CPS before trusting it — do NOT change blind.
- [x] ~~Digital **Master Id** screen~~ — FALSE POSITIVE: the D878 memory map (reald/anytone-flash-tools) has no "master" element; it's the **Radio ID List** (0x02580000), which we already have.
- [x] ~~Digital **Friends List** screen~~ — NOT a block: it's the **high nibble of the contact `CA` byte** (friend bit @ contact rec[39] bits4-7; Call Alert = low nibble). We read rec[39] as `alert`. Maximus's contacts all have CA=0x00 (no friend/alert set). Minor latent bug: our encoder writes the whole `alert` byte, so editing Call Alert would clobber the friend nibble — fix by splitting the nibble (low value for him; do when touching the contact codec).
- [ ] (niche, addable from the memory map) 5-Tone **Information-Code Function** = block **0x024c0d00** (16×32B: FO/DR/LI/II/FN) — GD-safe, documented; Analog **Quick Call** = 0x025c0000 but **firmware-1.22-only** (removed 1.23) → skip unless his fw has it; Digital-contact City/Callsign/State = the big contact DB @0x04500000 (variable-length records).
- Note: channel "DMR Mode" (Simplex/+/−) vs OEM "DMO/Repeater/DCDM/DCDM-TS" — field present (repeaterMode + slotSuit + slot); folding into one dropdown is cosmetic.

**Anytone/GD state: effectively 1:1 for every GD-programmable general-settings and channel
field, EXCEPT the channel Basic-encryption selector (HW/OEM-gated) and a few niche paging/
contact sub-screens (need capture-based RE, low value).**

## DM-32 — gaps (bigger; from the CPS resource audit)
**Data/correctness (CROSS-RADIO — affects HD2 too; fix carefully, not a one-liner):**
- [x] **FIXED** — DM-32/Anytone now convert native byte ↔ canonical number at populate/payload (HD2 path unchanged); shared dropdown works for all radios, All Call round-trips, read-only list shows labels. (Was:) **Contact call-type representation is inconsistent** — `callType` is a STRING ('Group'/'Private'/'All') in the Anytone/DM-32 populate+payload (renderer.ts 1227/1297/1417/2274) but a NUMBER in the shared contact-table dropdown (CALL_TYPES line 63 = 0 Group/1 Private/2 All; render :2570 does `v===c.callType` with v number vs c.callType string → NEVER matches → the dropdown always shows the first option regardless of the real type), and a NUMBER again in CSV export/import (:2598/:2608) and the generic payload (:2339). Consequences: (a) the contact table's call-type dropdown is visually wrong for every radio; (b) if the user changes it, `c.callType` becomes a number and the string-comparing payloads write Private (0) for all; (c) DM-32/Anytone **All Call** (radio byte 2) is lost (DM-32 populate maps 2→'Private'). Radio byte mapping is 0=Private/1=Group/2=All (CPS [NormalCallType]; Anytone AL_CALLTYPE). The CODECS round-trip the raw byte fine — bug is entirely in the renderer's mixed representation. FIX = pick ONE canonical representation and convert at every boundary (DM-32, Anytone, HD2/generic, shared table, CSV), with a per-radio byte↔canonical map; unit-test each radio's populate→table→payload path. Practical risk to Maximus's data is LOW today (his contacts are Group/Private and the bug mainly bites on dropdown interaction), which is why it's safe to do right rather than rushed.

**⚠️ Channel encryption model needs OEM/HW verification before changes:** qdmr's D878 channel encryption uses @0x21.6 (AES=0/ARC4=1), a shared key index @0x22, and encryptionType @0x3a — our code uses a different layout (aesKeyIndex@0x22 + separate arc4KeyIndex@0x3d + extendEncType@0x3b.5). These MAY already diverge. Do NOT add the Basic "Digital Encryption" selector or touch channel-encryption bytes without verifying against the OEM CPS + a real radio (set a key in OEM → read back → confirm byte) — a wrong guess mis-encrypts channels.

**Missing editable controls (codec already preserves via raw-baseline — not data loss, just not editable):**
- [x] Channel: **Auto Scan** — DONE (added checkbox in dm32ModalBody; codec already round-tripped scanAdd).
- [ ] Channel: **Scramble**, **Analog/Digital APRS PTT Mode**, editable **APRS Report Channel** (currently disabled) — need offset RE/capture.
- [ ] Scan Information: codec persists only name/members/priCh1 — add controls for CTC Scan Mode, Scan TX Mode, Hang Time, Priority Ch2, Designated Tx Ch, Priority Sweep Time, Talkback, Channel Mark, PriCh1/2 Type.

**✅ IMPLEMENTED + HW-VERIFIED on his DP570UV (2026-11-30, DM-32 connected):**
- Settings: GPS Switch/Distance/Speed, Menu Exit Time, Digital Private/Group Call Match + Call Hold/Active Wait/Pre-Carrier (editable, block 0x04 round-trips byte-identical).
- Scan list: CTC Scan Mode, TX Mode, Designated TX, Priority 2 (codec + editor, 5/5 scans round-trip 0-diff).
- Reliability: readPage now retries transient CH340 byte-drops.
- Channel **Scramble / Compander / VOX** (mode-aware 0x1D) — DONE + HW-CONFIRMED (84/84 of his channels round-trip 0-diff, 64 analog + 20 digital).
- Remaining = low-value / unverifiable on his radio: **Analog Emergency** system is EMPTY on his radio (0x0AC all-zero) so the spec's ⚠️DERIVED layout can't be verified — skip until someone has analog-emergency data; **Revert Channel** (digital emergency @0x0c u16) reads 0=None on his one record so the offset/semantics can't be disambiguated (needs a record with a revert channel set, or a new u16 record-field kind); BDC1200-settings / Two-Tone-DECODE tables are niche DMR-paging features (his are empty) in unmapped regions. **DM-32 is now 1:1 for every field his radio actually uses and has data for.**

**✅ OFFSETS NOW SOURCED** (online, 2026-11-30) — see `docs/DM32_OFFSETS.md`. The infamy DM32-Protocol-Spec has HW-captured offsets, and our dm32.ts channel/settings offsets were verified to MATCH it byte-for-byte → high confidence. Ready to implement, but ⚠️ his CPS is a different fw than the spec captures, so **verify each offset against HIS DM-32 (read→change in OEM→re-read→diff) before enabling writes.** The analog-emergency/BDC1200/two-tone-decode layouts are ⚠️DERIVED/"probably wrong" even in the spec → need a fresh capture of his radio.

**Missing fields (offsets in docs/DM32_OFFSETS.md; implement + HW-verify when DM-32 connected):**
- [ ] Option>Power on/off: Power On Interface, Allow Reset.
- [ ] Option>Alert Tone: Radio Silent, Key Tone, SMS Alert, Private Call Tone, Call End Tone, Talk Permit Tone, StartUp Sound, Voice Prompt, Analog TX End Tone (9).
- [ ] Option>Display: Menu Exit Time, TX/RX Backlight Delay.
- [ ] Option>GPS: GPS Switch, Distance Unit, Speed Unit.
- [ ] Option>Digital: Call Hold, Active Wait, Pre-Carrier, SMS Format, Remote Monitor Time, Name Data Format, Send TX Name, Name Display Priority, Private/Group Call Match (10).
- [ ] Option>Work Mode: Work Mode A/B (VFO/MR), Main Channel, Dual Watch Hang Time.
- [ ] DTMF config: Side Tone, PTT ID Up/Down Encode, Stun/Kill Code, PTT ID Pause.
- [ ] Five Tone config: PTT ID Pause, First Delay, Side Tone, BOT/EOT Encode ID.
- [ ] Two Tone config: tone durations, Interval/Polite/Auto-Reset times, Idle Ack, Side Tone.
- [ ] Digital Emergency: Revert Channel, Polite Retries, Auto Emergency Call.

**Missing whole screens:**
- [ ] **Analog Emergency System** (~15 fields) — entirely absent (app has digital emergency only).
- [ ] **BDC1200 Settings** screen (8 fields; the BDC1200 contact list is covered).
- [ ] **Two Tone Decode** list (app has Two Tone Encode only).
- [ ] **Man Down** tab (~8 fields) — may be feature-gated on some units.
- [ ] **Bluetooth** tab (4 fields) — verify the unit has BT before treating as a hard gap.
- [ ] APRS: entire **Digital APRS** block (Report Channel 1–8 + enables).
