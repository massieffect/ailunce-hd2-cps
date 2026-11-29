# Anytone D878UVII+ / GD-AT10G — 1:1 coverage audit (2026-11-29)

Fine-tooth field-by-field audit of the built driver vs the OEM CPS (V4.00), done with the OEM
`english.ini`, the OEM dialog screenshots, and the qdmr 0.15.1 headers as ground truth. "Round-trips"
= the raw-baseline codec preserves the bytes on write, so nothing below is *clobbered* — the gaps are
missing UI, missing screens, or option-vocabulary issues. Ranked by priority.

## A. Correctness issues — verify/fix FIRST (these are not just missing UI)

1. **Channel "DMR MODE" option vocabulary + possible TX-offset bug.** The modal binds "DMR Mode" to
   `repeaterMode` (byte 0x08 bits 6-7) with options `[Simplex, Positive(+), Negative(−)]`. The OEM
   "DMR MODE" dropdown for the *same* field shows `DMO/simplex, Repeater, DCDM/Double Slot, DCDM TS split`.
   Values 0/1 agree; **2/3 disagree**, and `encodeAnytoneChannel` derives the TX-offset sign from this
   field — so a DCDM channel could get the wrong TX frequency on edit. ⚠️ NEEDS HARDWARE VERIFICATION
   before changing (the raw-baseline round-trip is unaffected; risk is only on edit).
2. **Scan List editor exposes phantom fields (Anytone).** `renderScanDetail` shows scan mode / condition /
   hang time / talkback / TX mode / designated-TX-channel, but `parseAnytoneScanList`/`encodeAnytoneScanList`
   only handle name + members + priCh1 + priCh2. For Anytone those extra controls load as defaults and
   write as no-ops. Either plumb them through the codec or hide them for Anytone.
3. **TX Color Code is write-only.** `encodeAnytoneChannelExt` writes it, but `parseAnytoneChannel` never
   reads the extension, so a freshly-read channel always shows TX CC = RX CC regardless of the stored value.

## B. Channel editor — OEM fields with no editing UI (all round-trip)
40 of 48 OEM channel controls are editable. Missing:
- **Scan List** assignment (pick which scan list; codec has `scanListIndex`, UI only has an Auto-Scan toggle)
- **Analog APRS Report Freq** (fmAPRSFrequencyIndex @0x3c)
- **Digital Encryption** (basic DMR key index @0x3a — distinct from Extend/AES/ARC4)
- **Slot Suit** (TDMA bits @0x21.2/0x21.4)
- **Reverse** (swap RX/TX, @0x09.4)
- **2TONE Decode** (@0x12, separate from "2Tone ID")
- **Custom CTCSS → R5toneBot / R5ToneEot** (extension @0x00/@0x01)
- Minor: "TX Permit" dropdown should relabel to "Busy Lock" (Off/Different CDT/Channel Free) on analog channels.

## C. Missing screens — BUILDABLE (qdmr documents them)
- **Encryption Code (basic DMR common encryption)** — the *third* encryption screen. We have ARC4
  (Normal) + AES (Enhanced) but not the basic DMR 32-code list. qdmr: `DMREncryptionType`,
  `dmrEncryptionKey`. Pairs with the channel "Digital Encryption" field in B.
- **Talk Alias Settings** — 2 enum fields (Alias Display Priority, Alias Data Format). qdmr `TalkerAliasEncoding`.
- **Zone default Channel A / B** — per-zone default channels. qdmr ZoneElement defaultChannelA/BIndex.
- **Contacts "Call Alert"** column — codec already round-trips `alert`; pure UI add.

## D. Missing screens — NOT in qdmr (would need from-scratch RE; no guessing)
- **Master Id** (Mastid ID + name + Used)
- **Friends List** (contact subset, max 1000)
- **Analog Address Book** (received 5Tone/DTMF-ID → display-name map)

## E. General Settings — missing fields (~40, grouped by OEM Optional-Setting tab)
Display: Call Display Mode, **B Channel Name Color** (we only do A), Zone Name Colour A/B, Display
Channel Type / Time Slot / Color Code, Date Display Format, Volume Bar. · Auto-repeater: Auto Repeater
1/2 (UHF/VHF) selectors + 8 band-limit freqs. · VFO Scan: 4 start/end freq bounds. · Power Save: Auto
Shutdown + type. · Digital Func: Manual-Dial group/private hang times, Voice-header reps, TX preamble. ·
Power-on: Interface, Password, Password Char. · Other: SQL Level A/B, Analog Call Hold, Encryption Type,
TOT Predict, TxPow Agc, Address-Book-own-code. · Vox/BT: VOX Detection source. · STE: Ste Time. · Key
Function: Key Lock mode. · GPS: Gps Mode, GPS Roaming toggle. · Record: Record Delay. · Volume/Audio:
Analog Mic Gain (we only do Digi). · Work Mode: Display mode. · Alert-tone **sequence tables** (Idle/
Permit/Reset/Call-End/Call-All — 5-step Freq/Period) = whole "Alert Tone1" feature uncovered.
(These live in the GeneralSettingsExtension region — byte offsets must be RE'd against our region;
qdmr only confirms the field is real.)

## F. Option-set / kind issues in existing settings
- `showChNumber` (bool) — OEM is an enum ("Actual Channel Number" …), not on/off.
- `maxHpVolume` (0–8) — OEM shows a named value ("Indoors"); likely an enum.
- `smsAlert` / `callAlert` (bool) — OEM are tone dropdowns (None/…), not on/off.

## G. Read-only info (low priority)
- Device Information, Local Information — approximated by the shared "Radio Information" screen.

---
### Suggested order
1. Fix A (correctness) — DMR MODE vocab (HW-verify), scan-list phantom fields, TX-CC read-back.
2. Build C — basic Encryption Code + its channel "Digital Encryption" field; Zone A/B; Contacts Call Alert; Talk Alias.
3. Fill B — the 7 missing channel checkboxes/fields.
4. Fill E/F — the missing General Settings (needs per-field offset RE in the extension region).
5. D / G — skip or defer (not in reference / read-only).
