# V1.10 CPS parity — gap list (from the Desktop/V1 screenshots)

Status key: ✅ built · ⚠️ partial · ❌ missing. "Offsets" = needs the .tw capture to locate bytes.

## Freqset ❌ MISSING
- IARU Region 1 / 2 / 3 checkboxes (band-plan presets)
- Frequency range table: RX(A) / TX(A) / RX(B) / TX(B) each Min + Max (MHz)
- Massi has no V1 Freqset page. Needs: UI + offsets.

## Basic Information ✅ BUILT
- Serial No, Version Date, Firmware Version — all present and correct.

## Setting ⚠️ PARTIAL (have ~13 of ~45 fields)
Have: Squelch, Battery Save, Time Format, Keylock-on-Power, Auto Keylock, Key Beep, Roger Beep,
BackLight Time, Backlight Brightness, Menu Exit, VOX Delay, Mic Gain, Power-On Password, Voice
Prompt/Language, Scan Mode, Zone-name display, DMR/FM TX beep.
MISSING (~30):
- Password Setting: Enable Write Password, Write Password, Enable Read Password, Read Password
- Repeater Connect, A/B Scan Time in Dual Band, Wakeup Speed From Powersave
- Priv/Group Call Response, Lone Worker Response Time, Lone Worker Pre-Alarm
- Default Zone Band A, Default Zone Band B
- VFO Lock, Keyboard Lock, Date format
- Noise Tail Elimination + Noise Tail Elimination Mode
- Dual Watch Band A/B (BDR)
- Accept Radio Kill Cmd, Accept Radio Wakeup Cmd
- Talk Permit Tone (Digital), Talk Permit Tone (Analogue)
- No RX Info when Operating Menu, RX Info Bright Screen, RX Info Display Time
- Missed Call Reminder, Double PTT
- Active Band At Power-On, Night Mode Switch
- Press PTT to cancel VOX, Insert Headset Activates VOX
- Emergency Mode, Alarm TX Time, Alarm Idle Time
All in the 0x0F config region — need offsets (capture by changing each).

## Key Setting ⚠️ PARTIAL (data exists, no matching page)
- The 6 values (Side Key 1 / Side Key 2 / Emergency Key × Long/Short) exist in Massi's Settings
  schema, but there is no dedicated Key Setting page laid out Long Press / Short Press like the CPS.
- Option lists must match CPS exactly: 0.5W Low Power Switch, High/Mid/Low Power Switch, Freq
  Reversal, Scan, Encryption, Promiscuous, … (need the full list from the dropdowns).
- Needs: dedicated page + verified option enums.

## One Key Call ⚠️ PARTIAL
- One Key Messages (16) = Massi Quick Text ✅ built (reachable; folds under this page in CPS).
- MISSING: the 6-slot One-Touch table (Call Mode, Call List, Priority, Address Book, Call Type,
  Quick Message) + SMS Lead Time(s). Massi has a V3 onetouch page; V1 wiring + offsets needed.

## ID Setting ✅ BUILT
- Radio ID + Radio Name table — present and correct.

---
## Other sidebar nodes (no screenshots yet — status from the build)
- Channel ⚠️ in progress (full-field editor underway; ~9 fields live, ~25 pending capture)
- Zone Information ✅ built
- VFO Scan / Priority CH ❌ V1 page not wired
- DTMF ❌ V1 page not wired
- Radio ❌ (mapped to Firmware page as placeholder)
- Contacts → Priority ✅ / Address Book ✅ built
- RX Group Lists ❌ V1 not wired (needs channel-contact offsets from capture)
- DMR Service → Encryption ❌ V1 not wired

## What unblocks the ❌/⚠️ data pages
Everything above that says "offsets" needs the one-field-at-a-time .tw capture (tools/V1_CHANNEL_CAPTURE.md
for channels; the Setting/Key/OneKey pages want the same treatment on those screens). Freqset, Key
Setting layout, and the One-Touch table can be built as UI now; their byte offsets come from the capture.
