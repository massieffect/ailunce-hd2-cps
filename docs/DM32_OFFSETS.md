# DM-32UV codeplug offsets — field roadmap (from community RE, cross-checked vs our codec)

Sources: **[infamy/DM32-Protocol-Spec](https://github.com/infamy/DM32-Protocol-Spec)** (HW-captured from a DP570UV / DM-32UV rebadge, fw DM32.01.01.046) and
[emuehlstein/dmrconfig_dm32](https://github.com/emuehlstein/dmrconfig_dm32) (coarse, read-only). Our `src/codeplug/dm32.ts`
channel + settings offsets were built from captures of **Maximus's own DM-32** and were verified to **match the infamy spec
byte-for-byte** for every field we already decode — so the spec's offsets for the fields below are high-confidence, BUT:

> ⚠️ **His CPS is v1.60; the spec captures are a different fw/variant.** Block addresses are a flash-translation layer (logical
> block ID at page `+0xFFF`), which our codec already discovers at runtime — do NOT hardcode block addresses. **Before enabling
> WRITE of any field below, verify its offset against HIS radio** (read → change it in the OEM CPS → re-read → diff). Fields
> flagged ⚠️DERIVED are NOT HW-confirmed even in the spec — treat as hypotheses.

## CHANNEL record (48 B, blocks 0x12–0x41) — our codec already matches the spec here
Missing editable fields we could add (offsets confirmed vs our codec):
- **0x1D is DUAL-PURPOSE by mode.** We decode only the DIGITAL side (enc@b7, shortData@b6, tdma@b5, TS@b4, CC@b3-0).
  ANALOG side: VOX@b7, **Scramble@b6**, Compander@b5 (dup 0x25.b5), Talkback@b4 ⚠️DERIVED. → add mode-aware analog controls.
- 0x25.b5 Compander (dup), 0x25.b4 VOX-related ⚠️.
- 0x1A: Forbid Talkaround@b7 (have), txAdmit@b4-5 (have), APRS Receive@b2 (have). bits we don't map: b6-4, b3, b1-0 (CPS writes 3).
- APRS "PTT Mode" (analog/digital) and "APRS Report Channel" — NOT in the channel record in the spec; location unknown.

## SCAN LIST record (57 B, block 0x11) — our codec only does name/members/priCh1; ADD these (spec-mapped):
- 0x0C: **CTC Scan Mode** b1-0 (0 Not-Detect,1 Detect-NonPri,2 Detect-Pri,3 Detect-CTC); **Scan TX Mode** b3-2 (0 Current,1 Last Active,2 Designated) ⚠️DERIVED
- 0x0D: **Hang Time** ⚠️DERIVED (HW stores 0x06; unit unknown)
- 0x0E: Priority-1 type b3-0; **Priority-2 type** b7-4 (0 None,1 Current,2 Designated)
- 0x0F-10: Priority Channel 1 (u16 LE, direct)  ·  0x11-12: Designated TX Channel (u16 LE, **stored = actual−2**)
- 0x13-14: **Priority Channel 2** (u16 LE, **stored = actual−2**)
- 0x15-17, 0x38: carry data — PRESERVE (raw-baseline). "Talkback"/"Channel Mark" UI controls likely live here but are NOT pinned.
- ⚠️ 0x0B channel_count is unreliable (one too high) — size the member list by scanning, not this byte.

## RX GROUP LIST record (109 B, block 0x0F) — ✅ FULLY HW-CAPTURED 2026-12-01, now editable 1:1
- count @ block +0 (u16); records @ +0x010, 109 B each.
- +0x00 slot flag (0x01 used); **+0x01 name = 11 B ASCII, null-terminated** (NOT 16 — members begin at a FIXED +0x0c);
  +0x0a–0x0b leftover-stale within the name field (OEM writes name+1 null, doesn't zero-pad — our `writeName` matches).
- **+0x0c members = up to 32 × u24-LE DMR ID, in list order, zero-ID terminated** (32 = (0x6c−0x0c)/3). Members
  reference CONTACTS **by DMR ID**, not table index. +0x6c trailing flag (0x02 observed) — preserve raw.
- Captured: a 10-member "Fuck you" group → Arizona 3104 @+0x0c, Mesa 2 @+0x0f, North America 3 @+0x12, Southwest
  3176 @+0x15, World Wide 13 @+0x18, World Wide-2 91 @+0x1b, North America-2 93 @+0x1e, Disconnect 4000 @+0x21,
  Southern Plains 3175 @+0x24, Business Private 0xfffcdf @+0x27. parse→encode byte-identical on his real record;
  renderer index↔DMR-ID boundary round-trips with zero members dropped. Editor = dual-list + Up/Down reorder.

## SETTINGS block 0x04 (single 4096-B record) — ADD to DM32_SETTINGS_SCHEMA (block:0x04):
- Power-on line1@0x001(14B ASCII, have as boot text), line2@0x00F.
- **Alert tones — ✅ FULLY HW-CAPTURED via radio-menu capture-diff on his DP570UV (2026-11-30); the old DERIVED map was WRONG:** `0x020` bit7=Radio Silent, bit6=Key Tone, bit5=SMS Alert, **bit4=Group Call Tone (pre-existing)**, bit3=Private Call Tone, bit2=Call End Tone, bit1=Talk Permit Tone, bit0=StartUp Sound; `0x021` bit7=Voice Prompt, **bit6=Battery Low (pre-existing)**, **bits5-4=Analog TX End Tone (3-way: 0 Off / 1 Tone / 2 "1200" — captured both states, NOT a boolean)**, **bits2-1=Analog Roger Tone (pre-existing)**. All 9 new ones shipped in DM32_SETTINGS_SCHEMA. **His radio's original bytes: 0x020=0x80, 0x021=0x40 (restore target — RESTORED after capture, HW-verified).** Method: read all 200 pages, diff by LOGICAL block id (byte 0xfff), NOT physical addr (the DM-32 relocates the block on every save).
- **Display 0x030-0x03B:** 0x030 Backlight Brightness(0-5→1-6), 0x031 Auto Backlight(0-5→(r+1)*5s), 0x033 flags{b0 Vol Change Prompt,b1 Time Display,b3 Date Format 0=y/m/d 1=d/m/y}, 0x034 Callsign Colour(low nib), 0x035 Standby Text Colour, 0x036 Menu Exit Time, 0x037 Standby Char Colour, 0x038 Channel A Colour, 0x039 Channel B Colour, 0x03A Zone A Colour, 0x03B Zone B Colour. Colour enum {0 White,1 Black,2 Orange,3 Red,4 Yellow,5 Green,6 Cyan,7 Blue}.
- **GPS 0x040-0x045 (CONFIRMED via CPS RE):** 0x040 {b0 GPS Switch,b1 Distance Unit 0 Metric/1 British,b3-2 GPS Mode 0 GPS/1 BDS/2 GPS+BDS,b5-4 Speed Unit 0 Kph/1 Mph/2 Kts,b6 Display Format}; 0x041 UTC Zone(0-25,12=UTC); 0x042 GPS Report Interval(5-255 s).
- **Digital 0x060-0x067 (CONFIRMED):** 0x060{b0 Private Call Match,b1 Group Call Match}; 0x061 Call Hold(0-61 s); 0x062 Active Wait((r−1)*30+300 ms); 0x063 Active Retries(1-8); 0x064 Pre-Carrier((r+1)*120 ms); 0x065{b7 Remote Monitor,b6 Radio Disable,b5 Radio Check,b4 Radio Enable,b3 Call Alert,b2-1 Data Service,b0 Missed Call}; 0x066 SMS Format((r+1)*10); 0x067{b7-6 Name Data Format,b3 Send TX Name,b2 Name Display Priority}.
- Key/button funcs 0x085-0x093; One-Touch 0x200(5×5B); Fun+ 0x230(10×7B); APRS/fixed-GPS 0x301-0x334; Menu enable flags 0x500-0x507 (RMW — unlabelled bits carry data).
- **Boot password** (from RadioFoundry): block 0x04 +0x439 status, +0x43B write-pw(8B), +0x443 read-pw(8B).

## EMERGENCY / ENCRYPTION — block 0x10, three sections
- **Digital Emergency (section1 @0x000, 20B) — ✅ HW-CONFIRMED on HIS radio 2026-12-01** (set Ass Man/Secret/HOTMIC120/
  AlarmCall40/RxDur90 → diffed): +0x00 name[10] ASCII; +0x0A Alarm Type (raw 0-5: None/Only Whistle/Normal/Secret/
  Secret With Voice/Alarm Whistle); **+0x0B Alarm Mode (STORED = displayIndex+1 → 1 Emergency Alarm / 2 Alarm Call /
  3 Emergency Call; baseline 0x0b=3="Emergency Call" proved it)**; +0x0C Revert Channel (byte; 0 shows "Select"=current);
  +0x0E Retries Number (raw, often greyed); +0x0F =5 unknown (preserve); **+0x10 HOT MIC Duration (=(stored+1)*10 ms =
  our scale10/bias10; 120→0x0b CONFIRMED — the old spec's 0x0f was WRONG)**; **+0x11.b0 = Auto Emergency Call checkbox**
  (HW-captured 2026-12-01: Alarm Type Normal + box checked → 0x11 0→1; editable only for Alarm Types Normal/Secret With
  Voice/etc., forced-on+greyed for Secret); **+0x12 Alarm Call Number (raw; 40→0x28)**; **+0x13 RX Duration Time
  (=(stored+1)*10; 90→0x08)**. Our codec offsets were all correct; only Alarm Mode enum needed the +1 fix, and Auto
  Emergency Call (0x11.b0 checkbox) was added. ✅ Screen now fully 1:1. (Minor: Revert Channel is still a raw byte, not a
  channel/"Selected" dropdown.)
- **Analog Emergency (section2 @~0x0AC, 36B):** ⚠️**ENTIRE LAYOUT DERIVED / "probably wrong"** — the one captured entry doesn't decode cleanly. Do NOT implement writes without a fresh capture of HIS radio.
- **Encryption keys (section3 @0x300, 44B, CONFIRMED):** +0x00 Entry ID(1-8),+0x01 name[10],+0x0B Type(0 None,1 Custom,2 ARC4,3 AES128,4 AES256),+0x0C key 32B (AES right-aligned, ARC4/Custom left-aligned).

## NOT located anywhere (need a fresh capture of his radio to RE):
- Standalone **BDC1200 Settings** record (only appears as Analog-Emergency ⚠️DERIVED fields + a "BDC Contacts" table in block 0x06, layout UNKNOWN).
- **Two-Tone / Five-Tone DECODE** frequency tables (fall in unmapped block-0x06 0x2E0-0xA9F or logical IDs 0x50-0x5B).
- Scan-list "Talkback" / "Channel Mark" (undecoded 0x15-0x17/0x38).
- Channel Analog/Digital APRS PTT Mode, APRS Report Channel.
- Man Down tab, Bluetooth tab (may be variant/firmware-gated).

## Work Mode (settings block 0x04 byte 0x80) — HW-captured via CPS-write diff (2026-11-30/12-01)
- bit1 = Work Mode A (0 VFO / 1 MR); bit2 = Work Mode B (same); bit5 = Main Channel (0 A / 1 B).
  (bit0 onlyChannelMode, bit3/4 display mode A/B, bits6-7 dual-watch mode — pre-existing.)
- ⚠️ Each CPS write also smears 3 unrelated bytes (block 0x14@0x438, zone 0x5c@0x3/0x7) — restore them.
- **Dual Watch Hang Time — LOCATED but not yet added:** value 4000 ms found at **logical block 0x44, off 0x103 (u16 LE)**.
  NOT added yet: (a) the scratchpad wipe lost the diff-baseline so it's value-matched only, and (b) it lives in
  block 0x44, while DM32_SETTINGS_SCHEMA is block-0x04-only — needs a clean diff-confirm + per-field block support.
- **TX/RX Backlight Delay: DOES NOT EXIST on 048 fw** — it's the general Light Time (= autoBacklightDuration @0x31, already have it). Not a gap.
