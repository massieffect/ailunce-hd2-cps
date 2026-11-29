# Radio 1:1 parity tracker

Goal: **each radio = 100% feature parity with its own vendor (OEM) CPS**, on the shared canonical
nav tree (Radio Info → Basic Settings → Channels → Digital → Analog). "1:1" means every field the
OEM CPS lets you edit is editable here, round-trips byte-identical, and is verified on real hardware.

**Source of truth = the OEM CPS** (the owner has all of them). For each unfinished radio the fastest
path is: (1) read a real codeplug over USB to lock offsets, (2) screenshot each OEM CPS screen to
enumerate the exact editable fields + labels + dropdown values, (3) map → implement → round-trip →
re-verify on the radio.

> Round-trip ≠ coverage. A field can round-trip (parse+encode preserve it) yet have no editor — still
> a gap. Audit each OEM screen's editable fields, not just the byte round-trip.

## Status

| Radio | Driver | R/W wired | Settings editor | HW-verified | 1:1? |
|-------|--------|-----------|-----------------|-------------|------|
| **Ailunce HD2 V3** | `hd2.ts` | ✅ | ✅ full + extras | ✅ | ✅ **1:1** |
| **Baofeng DM-32UV** | `dm32.ts` | ✅ | ✅ full | ✅ | ✅ **1:1** |
| **Retevis RT97S** | `rt97.ts` | ✅ | ✅ (small radio) | ⚠️ confirm | 🟡 near |
| **Baofeng BF-F8HP** | `bff8hp.ts` | ✅ | ✅ | ❌ not on HW | 🟡 code-done, unverified |
| **Anytone D878UVII+** | `anytone.ts` | ✅ ch/zone/contact/rID/GL/SL | ✅ 118 fields (HW-validated) | ✅ reads | 🟡 settings done; writes + analog pending |
| **Radioddity GD-AT10G** | `anytone.ts` (shared) | ✅ (shared) | ✅ shared (same 0xF0 layout) | ✅ reads | 🟡 = D878 + UHF band limit |

> **GD-AT10G identity (HW-read 2026-11-29):** idents as **"878S" fw V100** — an 878 *variant*, NOT an
> Anytone 868. Settings element is 0xF0 (same as D878UVII), so the entire D878 map applies unchanged.
> Only GD-AT10G-specific need: UHF-only channel band limit. D878UVII idents "878UV2" fw V101.
| **Ailunce HD2 V1 (.tw)** | `hd2v1*.ts` | read-only | read-only | partial | ⛔ write protocol unknown (brick risk) — stays disabled |

## Per-radio plan

### Anytone D878UVII+ (and GD-AT10G)  — the active push
Codec `src/codeplug/anytone.ts` (dmrconfig/qdmr-derived memory format; GD-AT10G is a UHF-only rebadge
of the same hardware → same codec, different band limits + model ID). Done: channels, zones, contacts,
radio IDs, group lists, scan lists (parse+encode). **Gaps to 1:1:**
1. **General settings incomplete + unvalidated.** `ANYTONE_SETTINGS_SCHEMA` has ~35 fields from mixed
   sources (qdmr D878UV + dmrconfig), never checked on a real radio. The full qdmr layout is bigger:
   - `GeneralSettingsElement` size **0x0F0** (~70 fields) — D878UV-specific offsets captured; the D868UV
     **base class** adds funcKey A/B/1..6 (short/long), backlight, GPS timezone, auto-repeater base, etc.
     (base `d868uv_codeplug` Offset struct — still to pull).
   - `ExtendedSettingsElement` size **0x200** (~30 more: talker alias, BT PTT, auto-repeater VHF2/UHF2,
     date format, display color-code/slot/type bits, call-end melodies, GNSS mode…).
   - Enums captured verbatim (KeyFunction, FreqStep, DTMFDuration, TBST, STE, Backlight, SMS format,
     name/text colors). See session notes / memory `project_ailunce_hd2_cps`.
   → **Offsets MUST be validated against a real read** before trusting (current schema warns it's unvalidated).
2. **Verify against OEM CPS screens** (Anytone CPS) — enumerate every editable field + exact labels +
   dropdown values; add any the vendor shows that we lack; drop any struct field the vendor never edits.
3. **Hardware verify** read→edit→write→read-back byte-identical on the real D878 (then GD-AT10G).
4. **GD-AT10G specifics:** model-ID string, firmware handshake, and VHF lockout (UHF-only) — confirm the
   read/write handshake accepts it and band limits are enforced.

**What I need from you:** a USB **read of your D878** (and GD-AT10G) to lock the offsets, and **OEM CPS
screenshots** of each screen (General Settings, Optional Settings, Key assignments, Display, etc.).

### BF-F8HP
`bff8hp.ts` read/write wired (UV-5R-family protocol). **Not yet verified on hardware** → do a no-op
write round-trip on the real radio, then audit fields vs the Baofeng CPS. Then promote to 1:1.

### RT97S
`rt97.ts` done for this small GMRS repeater. Confirm against OEM CPS field list + one HW round-trip.

### HD2 V1 (.tw)
Read-only parser only. The V1 **serial write protocol is unknown** (brick risk) → stays disabled until
the protocol is reverse-engineered. Not a settings-coverage problem; a protocol problem.

### HD2 V3 / DM-32UV
Already 1:1 and hardware-proven. Re-audit only if the OEM CPS adds fields.
