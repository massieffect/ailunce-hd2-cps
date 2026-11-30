# 1:1 Parity Gaps — audited against the real vendor CPS (2026-11-30)

Audited our editor against the **actual vendor CPS** (not just qdmr): Anytone/GD vs 49 CPS
screenshots (`~/Desktop/{Analog,Digital,Common settings,Channel edit}`), DM-32 vs the CPS
label/option resource (`~/Desktop/BAOFENG_DM-32UV_CPS_v1.60.../extracted/10`).

**Status: NOT fully 1:1 on either radio.** Anytone coverage is very high (handful of real
programmable gaps). DM-32 has substantial gaps (several entire screens). Fix order: data
bugs → programmable gaps (verify flash region first) → new screens.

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

## Anytone/GD — programmable gaps (close these, after region check)
- [ ] **Channel · Basic "Digital Encryption" selector** + Basic/Enhanced type bit (channel
  record @0x22 key index when type-bit @0x21.6 = Basic). We have aesKeyIndex/arc4KeyIndex/
  extendEncType but no Basic digital-encryption selector. **HIGH VALUE, channel-record = safe.**
- [ ] Optional>Other · **Encryption Type** (Common / Extend Encryption global selector) — confirm offset.
- [ ] Optional>Other · **TOT Predict** — confirm offset.
- [ ] Optional>Work Mode · **Main Channel Set** (A/B) — confirm offset.
- [ ] Optional>Power-on · **Power-on Password Char** (the actual password digits; we have the enable bool only) — confirm offset/len.
- [ ] 5-Tone Setting · **Dec Units** checkboxes, **Disp AnyID** checkbox, and the **Information-Code Function** sub-panel (ID NO. / Function Option / Decoding Response / Information ID / Function Name).
- [ ] Digital · **Master Id** screen (Mastid ID / Name / Used) — separate block from Radio ID List.
- [ ] Digital · **Friends List** screen (DMR ID / Name / Call Sign list).
- [ ] Hot Key · **Analog Quick Call** tab (4-row Operation Type / Call ID table).
- [ ] (low) Digital Contact grid **City / Callsign / State** columns.
- Note: our channel "DMR Mode" (Simplex/+/−) vs OEM "DMO/Repeater/DCDM/DCDM-TS" — field present (repeaterMode + slotSuit + slot), option labels diverge; folding into one dropdown is cosmetic.

## DM-32 — gaps (bigger; from the CPS resource audit)
**Data/correctness:**
- [ ] **Talk Groups call-type** — renderer maps only 1↔Group/else↔Private, so **All Call (byte 2) is lost** on a dirty contact write (codec round-trips the raw byte fine; bug is in renderer populate :1227 / payload :1297). Also the shared CALL_TYPES ordering (0=Group) differs from DM-32 byte values — verify.

**Missing editable controls (codec already preserves via raw-baseline — not data loss, just not editable):**
- [ ] Channel: **Auto Scan** (0x19 bit6, codec has scanAdd, no DM-32 modal control), **Scramble**, **Analog/Digital APRS PTT Mode**, editable **APRS Report Channel** (currently disabled).
- [ ] Scan Information: codec persists only name/members/priCh1 — add controls for CTC Scan Mode, Scan TX Mode, Hang Time, Priority Ch2, Designated Tx Ch, Priority Sweep Time, Talkback, Channel Mark, PriCh1/2 Type.

**Missing fields (need offsets from CPS/capture):**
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
