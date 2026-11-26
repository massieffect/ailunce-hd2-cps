# Baofeng DM-32UV (also DP570UV) — serial protocol + codeplug layout

Sources (all MIT/open): [infamy/DM32-Protocol-Spec](https://github.com/infamy/DM32-Protocol-Spec)
(has `serial_capture_example.txt` from the real OEM CPS, firmware DM32.01.01.046 — highest authority),
[insideTheFlux/dm32uv-tools](https://github.com/insideTheFlux/dm32uv-tools) `dm32_read.py` (working read-only
reader, matched qdmr byte-for-byte on one radio), and [radiofoundry.org](https://radiofoundry.org/radios/dm32)
(replacement-firmware project; independently confirms the flash map + 115200 8N1 + the calibration-page warning).

⚠ Many fields are marked *derived/unknown* by the spec — tested on ONE radio (fw DM32.00.01.048). Treat like the
BF-F8HP / Anytone ports: faithful to the open RE, validated offline by round-trip, **hardware read is the true test**.
Preserve unknown bytes via read-modify-write (we write whole 4 KB pages, so untouched bytes pass through).

## Serial protocol — 115200 8N1, no flow control, no checksums
Open settle: wait 400 ms, flush input, 200 ms, flush, 200 ms. Exit = close port (DTR resets the radio); wait 400 ms before reopen.

Handshake (ASCII command words, then fixed replies):
- `PSEARCH` (50 53 45 41 52 43 48) → wait 150 ms, read 8 B: `06` + 7-char model. Capture: `06 "DP570UV"`. Accept if model contains `DP570`, `DM32` or `DM-32`.
- `PASSSTA` → read 3 B, check byte0 == `0x50` (capture `50 00 00`).
- `SYSINFO` → read 1 B, expect `0x06`.
- V-frame query: `56 00 00 <hint> <frame_id>` (hint 0x00). Reply `56 <id> <len>` + len bytes:
  - `0x01` firmware ASCII ("DM32.01.01.046")
  - `0x0A` main-config range: start/end uint32 LE → 0x001000..0x0C8FFF
  - `0x0F` contacts range → 0x278000..0x6DBFFF
  - `0x10` max contacts, 3-byte LE → 50000
- Enter PROGRAM mode, 10 ms apart: (1) send `FF FF FF FF 0C` + `PROGRAM`, expect `06`; (2) send `02`, expect `FF`×8; (3) send `06`, expect `06`. (The `0x0C` is unexplained.)

Read block, opcode `0x52`: send exactly 6 B `52 <addr:3 LE> <len:2 LE>` (e.g. `52 00 A0 0A 00 10` = 4096 B @ 0x0AA000).
  Reply: 6-B header `57 <addr echo:3 LE> <len:2 LE>` then `len` data bytes. No host ACK. 25 ms gap, 30 ms settle.
Write block, opcode `0x57`: send exactly 4102 B = `57 <addr:3 LE> 00 10` + 4096 data bytes. **The logical block ID goes INSIDE the payload at data[0xFFF]** (not appended). Radio replies single `0x06`. No retry; 150 ms gap.
Page/block size = 4096 (0x1000). Sentinel addr `0xFFF001` (bytes `01 F0 FF`) = unallocated logical ID.

## Memory map — 16 MB, 24-bit addressing
Main config 0x001000..0x0C8FFF = **200 × 4 KB pages**. Each page's byte at **+0xFFF is a logical block ID**.
**Physical page addresses are NOT stable** — discover the layout by probing every page's +0xFFF byte
(`52 <pageBase+0xFFF:3> 01 00` → 1 byte). Build a logical-ID → physical-address map at connect; never hardcode.

Logical block IDs:
- `0x02` calibration — **NEVER WRITE** (bricks RF alignment). Page header `00 40 00 47 FF FF FF FF`.
- `0x03` Call/alias list (UTF-16LE names) · `0x04` radio settings · `0x06` analog/DTMF config
- `0x0A` quick text (129-B entries) · `0x0B` quick-access contact list
- `0x0F` RX group list (109-B entries) · `0x10` emergency + encryption keys
- `0x11` scan lists (57-B entries) · `0x12`..`0x41` channel slots (1-48; 0x41 also holds VFO A/B)
- `0x42`,`0x43` TX-contact index (2 B per channel) · `0x44`..`0x48` talk-group slots (24-B entries; entry 1 is slot 25)
- `0x5C`..`0x64` zone slots 1-9 (145-B entries) · `0x65` roaming zones (33 B) · `0x66` roaming channels (26 B)
- `0x67` DMR radio-ID list (16-B entries)
- Contact DB (big): 0x278000..0x6DBFFF via V-frame 0x0F, **92-B records** (NOT paged by logical ID).

## Channel record — 48 bytes (0x30)
Block 0x12: uint16 LE count @0x00; records start @0x010 (84 fit). Blocks 0x13-0x41: no header, 85 records from 0x00.
Channel N (1-based): N≤84 → block 0x12 @ 0x010+(N-1)*48; else block 0x12+1+floor((N-85)/85) @ ((N-85) mod 85)*48.
- `0x00-0x0F` name, ASCII, 0x00-padded (no terminator needed)
- `0x10-0x13` RX freq, **BCD little-endian**: round(MHz*100000) → 8 BCD digits MSD-first, stored LE. 145.350 = `00 50 53 14`; 432.025 = `00 25 20 43`.
- `0x14-0x17` TX freq, same. `FF FF FF FF` = receive-only.
- `0x18` bits7-4 mode (0 analog/1 digital/2 fixed-analog/3 fixed-digital); bit3 forbid-TX; bits2-1 power (0 low/1 med/2 high); bit0 lone-worker.
- `0x19` bit7 bandwidth (polarity UNVERIFIED); bit6 scan-add; bits5-2 scan-list ID.
- `0x1A` bit7 forbid-talkaround; bit2 APRS-RX.
- `0x1B` bit7 emergency; bit6 emergency-ack; bits4-0 emergency-system ID.
- `0x1C` bits7-4 squelch (0-15); bits3-2 APRS mode.
- `0x1D` DIGITAL: bit7 encryption; bit6 short-data-confirm; bit5 TDMA-direct; **bit4 timeslot (0=TS1/1=TS2)**; **bits3-0 color code** (confirmed 0x01 = CC1 TS1). ANALOG: bit7 VOX; bit6 scramble; bit5 compander; bit4 talkback.
- `0x1F` DIGITAL: bits5-0 RX-group-list ID (0=none); bit6 private-call-confirm. ANALOG: bit6 PTT-ID display; bits5-0 PTT-ID.
- `0x20` unknown (NOT color code). `0x21-0x22` RX tone [low,high]; `FF FF`/`00 00` = none. `0x23-0x24` TX tone, same.
- `0x25` bit5 compander-dup. `0x26` bits6-4 RX squelch-mode. `0x27` bits7-4 step (0=2.5k..7=100k); bits3-0 signaling.
- `0x28` unknown. `0x29` PTT-ID type. `0x2A` encryption key ID. `0x2B` DMR radio-ID index (0xFF none; base 0/1 contested). `0x2C-0x2F` unknown.
- TONE encoding: CTCSS = round(Hz*10) as 4 BCD digits [low,high]; 127.3 Hz = `73 12`. DCS = high `0x80` normal / `0xC0` inverted | hundreds; low = tens<<4 | ones. D023N = `23 80`; D754I = `54 C7`.

## TX-contact index (talkgroup per channel) — blocks 0x42/0x43, 2 B/channel
Ch 1-2047 → block 0x42 @ (ch-1)*2; ch 2048-4000 → block 0x43 @ (ch&0x7FF)*2. VFO A @0x0FFA, VFO B @0x0FFC in 0x43.
contactId = ((byte0>>4)<<8)|byte1; bit0 of byte0 = digital flag. Index → block 0x44 talk-group slot, 1-based (0=none).

## Other records (SUMMARY, confirm against serial_capture before writing)
- **Talk groups** (0x44-0x48, 24 B): name @+0x01 (16 B); contact number uint24 LE @ entry+0x12. Entry 1 at block offset 0x002.
- **DMR contacts** (V-frame 0x0F region, 92 B): region header 16 B, uint32 LE count @+0; records from +0x10 (first page), 44/page after. name@0x00(16), callsign@0x14(8), city@0x1C(16), province@0x2C(16), country@0x3C(16), remark@0x4C(16), DMR ID uint24 LE @0x10 (preserve +0x13).
- **Zones** (0x5C-0x64, 145 B): global count @ block 0x5C byte 0x00; zone1 @0x010, zone2 @0x0A1. name@+0x00 (11 B, ≤10 chars); channel count @+0x10; up to 64 uint16 LE channel list @+0x11.
- **Scan lists** (0x11, 57 B): entry N @ (57*N)-56. name@+0x00 (11); priority ch1 @+0x0F (u16); designated-TX @+0x11 & priority ch2 @+0x13 (stored actual-2); 15 uint16 LE channel list @+0x1A; terminate on 0x0000/0xFFFF.
- **Radio IDs** (0x67, 16 B). **Settings** (0x04): line1 @0x001(14), line2 @0x00F, auto-power-off @0x01E, backlight @0x030(0-5), lat @0x306, lon @0x310 — ~98% unmapped.

## BUILT 2026-11-26 — FULL codeplug, validated vs KE7JTF.data (0-diff end-to-end)
VALIDATED record layouts (all round-trip 0-diff against his real codeplug; some CORRECTED from the spec above):
- **Channels** (0x12-0x41, 48 B): as documented. 256 channels parse + round-trip 0-diff. ⚠ name NOT zero-padded past terminator; `txNone` (TX field FFFFFFFF) is SEPARATE from `rxOnly` (forbid-TX bit).
- **Zones** (0x5C-0x64, 145 B, 28/page after 16 B header, records @ page+0x10): name @+0x00 (16 B), channel **count u8 @+0x10**, channel-number list **u16 LE @+0x11** (1-based; max 64). Do NOT clear past the list (CPS leaves stale bytes). 21 zones 0-diff.
- **Scan lists** (0x11, 57 B, count u8 @ block+0, records @ block+0x001): name @+0x00 (11 B, stale trailing kept), priority ch1 u16 @+0x0F, channel-number list u16 LE @+0x1A (15 max, 0x0000-terminated). 5 lists 0-diff.
- **Radio IDs** (0x67, 16 B, count @ block+0, records @ block+0x010): DMR id **u24 LE @+0x00**, name @+0x03 (13 B). KE7JTF=3221581. 2 IDs 0-diff.
- **Contacts / talk groups** (0x44-0x48, 24 B, records @ block+0x002, 170/page): name @+0x00 (16 B), call-type @+0x10, DMR id **u24 LE @+0x11** ("Arizona - 10 Min"=3104, Parrot=9990). 20 contacts 0-diff.
- Settings (0x04) + RX groups (0x0F) + roaming (0x65/66): preserved losslessly (whole-page raw-baseline), not yet parsed/edited.

DRIVER (`src/codeplug/dm32.ts` + `src/main/dm32.ts`): DM32Session handshake + PROGRAM + 0x52 read / 0x57 whole-4KB-page write + logical-ID→physical map (probe +0xFFF). writePage REFUSES logical id 0x02 (calibration). upload() = whole-page raw-baseline: re-encode edited records into their pages, write only pages that changed. download() assembles all record types. Wired: IPC/preload/renderer, dm32 card Ready, navDM32 (channels/contacts/scans/zones/radioids), reuses the shared editors. END-TO-END his whole codeplug reads→assembles→re-encodes→0 changed pages.
TODO: settings editors + RX-group/roaming parse (preserved, not surfaced); hardware write test.

## Record Function (Tool → Record) — serial protocol, captured 2026-11-26 (VM→bridge→radio, port 7778)
Same session/handshake as codeplug (PSEARCH/SYSINFO/V-frames/PROGRAM). Record-specific commands:
- **V-frame 0x09 = record info**: send `56 00 00 00 09` → reply `56 09 08` + 8 bytes = record count/range.
  Empty radio replied `00 00 00 00 00 00 00 00` (ZERO records). Non-zero needed to see the real list format.
- **`0x47` 'G' = get record block**: send `47 <addr:4 LE> <len:1>` → reply `53 <addr:4 LE> <len:1>` + `len`-ish data bytes
  (reply data block observed 32/64 B; empty store = all 0xff). Analogous to the 0x52/0x57 codeplug read but a separate opcode for the recording store.
- With 0 records the CPS enters PROGRAM mode, reads empty, and shows **"Communication failed!"**.
- **TODO to finish**: capture again WITH ≥1 recording on the radio (enable Record Switch = settings 0x04 @0x45 bit0, then RX/TX a call so a recording is stored). Then V-frame 0x09 count>0 and G/S returns a real record header+audio to decode. Capture preserved: tools/capture.record-empty.log.

### Record region located — but format NOT online (checked infamy/DM32-Protocol-Spec + insideTheFlux/dm32uv-tools, 2026-11-26)
- **V-frame 0x09 = the record store**: memory range **0x6DC000–0xFFFFFF (~9.1 MiB ≈ 10 h audio)**, read via the 0x47/0x52 reads. Spec marks it **❓ UNKNOWN** and says "nothing reads this frame" — no OEM record-readout capture exists publicly. A past guess ("255-byte records, 0xFFFFFF=disabled") was RETRACTED as unsourced.
- **This radio (fw DM32.01.L01.048)**: V-frame 0x09 returned `00 00 00 00 00 00 00 00` (start=end=0, zero-size) vs the spec's normal `00 C0 6D 00 FF FF FF 00`. = record region DISABLED. Firmware **048 removed the record function** (freed memory for 50K contacts); **049 restored it** (M7OCM/DM-32UV archive). Recording is **DMR-digital only**; CPS saves records as WAV (fields: Record ID/TX-RX/Call ID/Call Type/time/duration).
- **To finish Record**: need fw 049 + one DMR recording, then capture V-frame 0x09 (non-zero range) and the 0x47/0x52 reads of 0x6DC000+. Decompile column lists already in hand: RecordType[Receive/Transmit/Both], RecordRxTx[Call In/Out/Radio], RecordCallType[Private/Group/All], RecordDataType[Analog/Digital].
