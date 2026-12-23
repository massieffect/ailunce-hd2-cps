# Anytone D878UVII+ / Radioddity GD-AT10G serial protocol

Interoperability notes for reading and writing the codeplug of the **Anytone AT-D878UVII(+)** and the
**Radioddity GD-AT10G** (an 878 variant; it identifies as `"D878S"`). Both radios use the same wire protocol
and almost the same flash map. The differences are listed in [GD-AT10G differences](#gd-at10g-differences).
This document covers wire-format facts only, so that someone can write an independent implementation.
No vendor code is reproduced.

**Lineage.** The framing and most of the base map come from **dmrconfig** (OpenRTX fork, `serial.c`,
`anytone_ht.c`, `anytone_ht-map.h`) and **qdmr** (element names such as `ExtendedSettingsElement`,
`ScanListElement`, `hiddenZoneBitmap`). Massi then checked and extended them against the running OEM CPSes
(Anytone D878UVII CPS 3.06, GD CPS v1.27) using a fake radio that records every request, against OEM CSV
export/import, and against real hardware (a D878UV2 on fw V101 and a GD-AT10G on V100). Addresses are
**radio addresses**, the left column of `anytone_ht-map.h`.

Reference implementation:
- Wire protocol: `src/main/anytone.ts` (`AnytoneSession`)
- Write planning: `src/main/anytone_plan.ts`
- Codecs: `src/codeplug/anytone*.ts`

---

## Link

- **USB CDC-ACM** (GD32 MCU), **VID `0x28e9`**. It shows up as a plain serial port: `/dev/cu.usbmodem*` on
  macOS, a COM port on Windows.
- **115200 baud, 8-N-1**, no flow control. The baud is nominal on CDC, but set it anyway.
- The radio must be in **PROGRAM mode** (power on while holding the programming key combo; the screen says
  PROGRAM).
- **After every `END` the radio restarts.** It takes about **35 s**, and the USB port disappears for a few
  seconds and then comes back.
  - Opening a new session too early hung a D878 (a battery pull was needed).
  - Massi enforces a 35 s gap after each END, across processes, using a timestamp file
    (`AnytoneSession.END_GAP_MS`, `gapLeft()`).
  - After the gap it re-scans for the port with retries (`anytonePortAfterGap()` in `src/main/main.ts`).
- Firmware update uses a different path and is out of scope.

## Frames and commands

All multi-byte addresses are **big-endian u32**. There is no CRC, only an 8-bit additive checksum.

| Command | Host → radio | Radio → host |
|---|---|---|
| Enter program mode | `"PROGRAM"` (7 ASCII bytes) | `51 58 06` (`"QX"` + ACK) |
| Identify | `02` | 16 bytes: `'I'` + model[8] + fw[6] + `06` (see Identify) |
| Read | `'R'(52) addr[4 BE] len` (6 bytes); len = `0x10` (or `0x40`) | `'W'(57) addr[4] len data[len] sum 06` |
| Write | `'W'(57) addr[4 BE] 10 data[16] sum 06` (24 bytes) | `06` (1-byte ACK) |
| Leave | `"END"` (3 ASCII bytes) | 1 byte, which some firmware never sends. The radio then restarts. |

**Checksum.** `sum = (Σ bytes[1 .. len-3]) & 0xFF`. It covers addr + len + data. It does not cover the
leading `'R'`/`'W'`, and it does not cover the trailing `sum 06`.
- For a 16-byte read reply (24 bytes), the sum covers reply bytes 1..21. The data is bytes 6..21, the sum is
  byte 22, and byte 23 = `06`.
- For a write frame, the sum covers frame bytes 1..21.

**Writes are always 16 bytes and 16-aligned.** Massi retries a read up to 3 times. It never retries a write
silently: a missing ACK aborts the operation.

## Identify

`PROGRAM` → `QX\x06`, then `02` → a 16-byte reply with `[0]='I'` and `[15]=0x06`:

```
offset 0      1..8           9..14        15
       'I'    model (ASCII,  fw (ASCII,    06
              NUL-padded)    NUL-padded)
```

| Radio | model (bytes 1–8) | fw seen | Example reply |
|---|---|---|---|
| Anytone D878UVII+ | `D878UV2` | `V101` | `49 44 38 37 38 55 56 32 …` |
| Radioddity GD-AT10G | `D878S` | `V100` | `49 44 38 37 38 53 00 00 00 56 31 30 30 00 00 06` |

- **Detect the GD with `model.includes('878S')`**, not `=== '878S'`. The ident has a leading `D`.
- Massi retries the PROGRAM/ident pair up to 10 times, 500 ms apart.
- Firmware outside the tested pairs (`878UV2`/`V101`, `878S`/`V100`) still reads, but Massi warns the user.

## Read exchange

1. Send `PROGRAM`, then send the ident request (`02`).
2. Issue reads. **Both OEM CPSes read only 16-byte, 16-aligned requests**:
   - fake-radio traces: D878 CPS 3.06 = 4540 requests, GD CPS 1.27 = 4242;
   - the OEMs read only the regions their pages bind.

   Massi does the same (`readRegion`, `readBlock16`):
   - It reads exactly [addr, addr+len), rounded out to 16 bytes.
   - It never over-reads into neighbouring flash.
   - It reads presence bitmaps first, then only the present records.

   The 64-byte read (`len=0x40`, the dmrconfig style) works, but it is no longer used. A 64-byte read past the
   16-byte DMR-ID-DB limits element came right before a hard hang, so stay at 16.
3. Send `END`, then wait out the restart.

The OEM read set ("READ SET = the OEM's" in `PARITY_GAPS.md`) includes these details:
- The AES bank on the D878 is read as a whole 16 KB unit.
- ARC4 is read as all 255 records. Presence comes from the id byte; the OEM never reads either key bitmap.
- General settings skip `+0xF0` and `+0x630`.
- The contact bitmap is read for `0x000–0x4EF`.
- The SMS bytemap skips `+0x70`.
- On the GD only: no ARC4 and no Master ID reads, and APRS `+0x100–0x1FF` is skipped.

## Write exchange (see Write safety rules — they are mandatory)

Write frames are 16 bytes each, and the radio ACKs each frame with `06`. Unlike a CHIRP clone image, though,
**the flash erases under you**. Read the next section before sending any `W`.

---

## Memory map

Notation:
- "bm SET=valid": presence bitmap, bit *i* = byte `i>>3`, bit `i&7` (LSB-first).
- BCD freq: 4 bytes big-endian packed BCD in 10 Hz units.
- BCD id: 4 bytes packed BCD DMR ID.

### Channels, zones, lists, contacts

| Region | Address | Size / layout |
|---|---|---|
| Channels (4000) | `0x00800000 + (i>>7)*0x40000 + (i&127)*0x40` | 64 B records, 128 per bank |
| Channel extension | channel addr **+ 0x2000** | 64 B: +0 5-tone BOT, +1 5-tone EOT, +3 **TX colour code** |
| VFO A / VFO B | channel slots 4000/4001 = `0x00FC0800` / `0x00FC0840` (ext `0x00FC2800`) | Not in the bitmap. The OEM always reads and rewrites both. |
| Channel bitmap | `0x024C1500` | 0x240 B, bm SET=valid |
| Zone/radio-ID/scan-list bitmaps | `0x024C1300` | 0x80 B: zones +0x00, radio IDs +0x20, scan lists +0x40 (SET=valid) |
| Zone Hide bitmap | `0x024C1360` | 0x20 B, SET=hidden |
| Zone names (250) | `0x02540000 + i*0x20` | 16 ASCII |
| Zone member lists | `0x01000000 + i*0x200` | 256 × u16 LE channel slot, `FFFF` = end |
| Radio IDs (250) | `0x02580000 + i*0x20` | BCD id @0, name[16] @5 |
| Master ID (D878) | `0x02582000` | 0x20 |
| Scan lists (250) | `0x01080000 + (i>>4)*0x40000 + (i&15)*0x200` | 192 B (qdmr `ScanListElement`) |
| RX group lists (250) | `0x02980000 + i*0x200` | 320 B: u32[64] contact idx (`FFFFFFFF` empty) @0, name @256 |
| RX group list bitmap | `0x025C0B10` | 0x20, SET=valid |
| Contacts (10000) | `0x02680000 + i*100` | 100 B: type @0 (0 Private/1 Group/2 All), name[16] @1, BCD id @35, alert @39. Not 16-aligned. |
| Contact bitmap | `0x02640000` | 0x500, **SET = INVALID** (dmrconfig convention) |
| Contact index list | `0x02600000` | dense u32 slot per present contact, `FFFFFFFF` after |
| Contact ID map (D878) | `0x04800000` | 8 B `[key u32 LE][slot u32 LE]` sorted by key; key = BCD(id)<<1 \| group |
| Roaming channels / zones | `0x01040000` (bm `0x01042000`) / `0x01043000` (bm `0x01042080`) | 250 × 0x20 / 64 × 0x80 |
| Prefab SMS | text `0x02140000 + (n/8)*0x40000 + (n%8)*0x100`; bytemap `0x01640800` (00=present); index `0x01640000` | 100 messages |
| Status messages | `0x025C0100` (bm `0x025C0B00`) | 32 × 0x20 |
| Hot Key / Quick Call | `0x025C0500` (18 × 0x30) / `0x025C0000` | |

Channel record field map (short version): RX BCD freq @0; TX BCD @4 (an offset magnitude when byte8 b6–7 =
+/−); byte 8 = mode/power/wide/repeater mode; tones @9..0x11; contact u16 @0x14; radio ID @0x18; scan list
@0x1B; RX group @0x1C; CC @0x20; slot @0x21; AES key index @0x22; name[16] @0x23. Full map:
`parseAnytoneChannel`.

### Settings and ext sector

| Region | Address | Notes |
|---|---|---|
| **General settings** | **`0x02500000`** | 0x640 B. 143-field schema = `ANYTONE_SETTINGS_SCHEMA`. VFO-scan and auto-repeater limits are u32 LE in 10 Hz units (not BCD). Alert melodies @0x72/0x86/0x9A. Power-on password @0x620. |
| APRS | `0x02501000` | 0x240 (element + Fix 5–8 E/W + sending text @+0x200) |
| APRS Receive Filter | `0x02501800` | 0x100: 32 × [flag][call 6][SSID]. CSV-only in the OEM. |
| Ext element (Talk Alias + Optional Setting extras) | `0x02501400` | 0x80. Talk Alias = first 0x20. `0x02501480`+ is reserved. |
| GPS Roaming | `0x02504000` | 32 × 0x20 |
| DTMF / 2-Tone / 5-Tone | DTMF rec `0x02940000` (128 × 0x18, bytemap `0x02900100`, list index `0x02900000`); DTMF settings `0x024C1080` | |
| 2-Tone / 5-Tone records | 2T `0x024C1100` (bm `0x024C1280`), 2T dec `0x024C2400`; 5T `0x024C0000` (bm `0x024C0C80`), 5T fn `0x024C0D00`; settings 2T `0x024C1290`, 5T `0x024C1000` | |
| Alarm | `0x024C1400` (+ ext `0x024C1440`) | |
| Auto repeater offsets | `0x024C2000` | 250 × u32 |
| FM broadcast | `0x02480000` (128 × 4 B BCD); VFO `0x02480200`; bm `0x02480210`; scan bm `0x02480220` | |
| Local Info ("Embedded Message") | `0x02FA0000` | 0x100. +0x20 = **program password**. Produced date +0x40, area code +0x50, description +0xB0, serial +0x30 (GD). **Read-only. Never write.** |

### Encryption

| Region | D878UVII+ | GD-AT10G |
|---|---|---|
| Basic (32 × u16 BE) | `0x024C1700` | same |
| ARC4 (255 × 0x10, key 5 B @1) | `0x025C0C00`, bitmap `0x025C1C00` | none (no ARC4 page) |
| **AES-256** (record `[id+1][key 32 @1][len nibbles @0x22]`, stride 0x40) | **bank `0x024C4000`** (whole 16 KB unit). **Bitmap `0x024C8000`** (0x20 B, SET = present, bit 255 clear; the OEM writes all-present `ff…ff`/`ff…7f`). | **keys at `0x024C8000`**. No bitmap; presence = id byte ≠ 00/FF. Key **left-aligned**. Massi reads up to 64 slots. |

The GD's keys sit at the address where the D878 keeps its AES bitmap. See GD differences for the open conflict.

### DMR-ID database ("Digital Contact List")

Codec: `src/codeplug/anytone_userdb.ts`. It is byte-exact against the OEM's own writes for 3 to 20,000 entries.

| Part | D878UVII+ | GD-AT10G |
|---|---|---|
| Index | `0x04000000`, banks of 16,000 × 8 B at stride 0x40000; `[key u32 LE][virtual offset u32 LE]` sorted by key; FF pad | same |
| Limits (16 B) | **`0x04840000`**: `[count u32 LE][physical end addr u32 LE][8 × 00]` | **`0x044C0000`** |
| Entries | **`0x05500000`**, banks of 100,000 B at stride 0x40000, virtual offsets (entries may straddle banks) | **`0x04500000`** |
| Max entries | 500,000 | 200,000 |

Entry format: `[call type][BCD id 4][alert: low nibble 0/1/2, bit4 friend]` followed by six NUL-terminated
strings: name, city, callsign, state, country, remarks. Their maximum lengths are 16/15/8/16/16/16.

To read the database, read the limits block and then the entry banks up to the end address, using 16-byte
reads only. The OEM never reads the index.

To write it, send every block of `encodeUserDb` in **one write-only session, ascending**. Choose the layout
from the ident, and refuse the write if the ident has changed since the last read. Massi has DB writes
**disabled on the GD**, because they have not been hardware-tested there.

### Pictures and satellites (D878 Tool menu)

| Region | Address | Format |
|---|---|---|
| Boot image | `0x02AC0000` | 0xA000 B = **160×128 RGB565 big-endian, column-major** (pixel (x,y) at word x*128+y) |
| Standby BK Picture 1 | `0x02B00000` | same |
| Standby BK Picture 2 | `0x02B80000` | same |
| GPS satellite data | `0x02EC0000` | 11 × 0x200 (0x1600). Name[8], TLE fields as text, RX/TX u32 LE 10 Hz @0x60/0x64, tone types/CTCSS idx @0x68–0x6B, APRS freq @0x70 (`FFFFFFFF` = none) |

The OEM reads pictures as 2560 sixteen-byte reads. It writes pictures and satellite data in one write-only
session, ascending, with no reads. Pictures and satellites fill whole 16 KB units, so this is safe.

In Massi, picture writes are off on the GD, and the GD has no satellite data.

### Not mapped / reserved

These regions are read by the OEM but bound by no page or export. Massi preserves them:
- `0x024C1800` (+0x500)
- `0x02501280` (+0x30)
- `0x02501480` (+0x180)
- `0x025C0010` (+0xF0)

APRS Information Manager (`kaprs`): only the empty-buffer exchange has been captured, so the packet format is
**not mapped**. The `.rdt` OEM *file* format is a different, file-only layout, decoded for import only in
`src/codeplug/rdt.ts`.

---

## Field map pointer

The byte-level map is the codec itself: plain offset and bit math, with each `parseX`/`encodeX` pair headed
by its record layout.

| What | Where |
|---|---|
| Channels, contacts, zones, lists, DTMF/2T/5T, keys, FM, APRS, Talk Alias, GPS Roaming, Local Info, settings schema | `src/codeplug/anytone.ts` |
| DMR-ID DB | `src/codeplug/anytone_userdb.ts` |
| Satellites | `src/codeplug/anytone_sat.ts`, `src/codeplug/anytone_sat_tle.ts` |
| OEM CSV Export/Import oracle (25 files on the D878, 21 on the GD) | `src/codeplug/anytone_csv.ts`, `src/codeplug/anytone_csv_import.ts` |
| Structural add/delete (fixed slots + bitmaps; contacts compacted with index/ID-map rebuild and reference remap) | `src/main/anytone_plan.ts` (`normalizeAnytoneStructure`, `planAnytoneWrite`) |
| Older qdmr-era notes | `tools/ANYTONE_FORMAT.md` |

**Encoder rule:** write only the fields that changed, on top of the radio's own bytes. The OEM preserves
bytes such as 0x0A "off" codes and space-padded names, and a whole-record rewrite clobbers them. Skip
unchanged regions entirely, because each region touched costs a 16 KB erase-unit rewrite.

---

## Write safety rules

These rules come from a real incident (`PARITY_GAPS.md` "D878 ERASE-BLOCK INCIDENT", 2026-12-21). A
byte-correct write blanked these parts of a D878UV2 to 0xFF:
- channel bank 0 records and extensions;
- general settings, APRS and the ext element;
- most contacts.

**Mechanism:** the radio **erases a 16 KB flash unit (`addr & ~0x3FFF`) when a write enters or re-enters
it**. Erasure was first observed in 8 KB blocks; channel banks proved it is 16 KB, so Massi uses 16 KB
everywhere.
- Any partial or interleaved write to a unit loses the rest of that unit.
- Reads earlier in the same session also broke a correct rewrite (HW test #2).

The OEM never hits this, because it rewrites each region in one uninterrupted ascending run.

### Mandatory write flow (`radio:writeAnytone` in `src/main/main.ts`)

1. **Plan offline.** Run `recordEdits()` to record every changed byte (address → byte) with no radio I/O, then
   `unitsOf(patch)` to get the touched 16 KB units.
2. **Session 1 (read only).** `PROGRAM`/ident, then `readUnits()`: read **every touched unit in full**, using
   16-byte reads, plus the companion units (below). Then send `END`.
3. **Wait for the restart** (35 s) and re-open the port.
4. **Session 2 (write only).** `PROGRAM`/ident, then `writeUnits()`:
   - apply the patch to the unit images;
   - write **each unit complete (1024 sixteen-byte frames), ascending, exactly once, with no reads**, merged
     into one ascending run with the companion blocks;
   - send `END`.
5. **GD only, session 3** (after another 35 s): the key pass and tail pass (below).

Hard rules:
- Never write fewer than all 1024 blocks of a touched unit.
- Never revisit a unit.
- Never read after the first `W` of a session.
- If the radio does not come back after session 1, nothing has been written. Abort.

### Companion rewrites (`AnytoneSession.companions()`)

The radio clears related regions that sit **outside** the unit being written. The OEM rewrites them in every
write, and you must too. Session 1 has to read them first.

| If the write touches unit… | the radio also clears… | so session 2 also writes… |
|---|---|---|
| `0x024C0000` (or any AES unit) | the AES bank `0x024C4000–7FFF` and its bitmap `0x024C8000–801F` | the whole AES bank unit (as read), then the 2 bitmap blocks recomputed from it (D878 only, never on the GD) |
| `0x02500000` (General settings) | GPS Roaming `0x02504000–043FF` | the 64 GPS Roaming blocks from the read. Massi **refuses** the write if GPS Roaming was not read. |

Captured OEM order: unit `0x024C0000` → AES bank (1024 blocks) → bitmap (2) → unit `0x02500000` → GPS
(64 blocks) → `0x025C0000` and onwards. HW test #5 (D878) proved this order: the keys and GPS Roaming
survived, and the OEM read the radio clean.

### GD-AT10G extra passes (`gdKeyPass()`, `gdTail()`)

On the GD, writing units `0x024C0000`/`0x024C4000` **also clears its AES keys at `0x024C8000`**. Its erase
reaches one unit further than the D878's. Key blocks written later in the *same* session do not stick (HW
test #6). So the flow changes:

- **Before session 1:** `gdKeyPass()` takes unit `0x024C8000` out of the read/write set and applies any key
  edits to the key records from the last read. It returns the 16-byte blocks of every present record (id byte
  ≠ 00/FF; 64-slot span).
- **Session 3 (write only):** write those key blocks first. Then write `gdTail(img)`: every non-FF block of
  `0x024C1000–0x024C1FFF` from the written image, which holds the 5-Tone/DTMF/2-Tone settings and the
  zone/radio-ID/scan-list bitmaps at `0x024C1300`. The key session clears that range (HW test #7). Then send
  `END`.

A write at `0x024C8000` without the tail pass blanked the GD's `0x024C1300` bitmaps. The GD CPS then failed
every read with `GetPersonFromCommData_Error … 2580040`, because a blank bitmap reads as "all radio IDs
present" and an FF record then fails to parse. Massi repaired that and verified it on 2026-12-22.

### Never write

- **`0x02FA0000` (Local Info).** +0x20 holds the **program password**, and the OEM treats the whole block as
  read-only. Never include its unit in a write.
- On the GD: the D878 contact ID map `0x04800000`, because the GD's map location is not verified. Also skip
  the DMR-ID DB, pictures and APRS (the GD CPS has no APRS page).
- On the D878: AES key *edits* stay gated off in Massi. Rewriting the existing bank as a companion is fine.

### Verifying a write

Two checks:
- A no-op write must change 0 bytes.
- After a real write, re-read the radio: only the intended bytes should differ, and the AES bank, bitmap and
  GPS Roaming should be unchanged. Then let the OEM CPS read the radio. "Read clean" is the acceptance bar.

---

## GD-AT10G differences

- **Ident** `D878S` / `V100`. It shares the D878 map apart from the items below.
- **AES keys** are at `0x024C8000`: left-aligned, no bitmap, presence = id byte.
  - ⚠ **Open conflict:** GD CPS v1.27 reads and writes AES at `0x024C4000` (the D878 bank) and never touches
    `0x024C8000`. On the real GD, `0x024C4000` reads all 00 and the 4 keys live at `0x024C8000`, so any GD CPS
    write also clears them.
  - Which bank the radio uses on air is unverified; it needs an encrypted-audio test.
  - The GD CPS writes no AES bitmap, so Massi skips the D878 bitmap companion on the GD. On the GD, that
    bitmap write would land on key slot 0.
- **DMR-ID DB**: limits `0x044C0000`, entries `0x04500000`, max 200,000 (the index is the same).
- **No** ARC4, Master ID, APRS page, GPS Roaming page or satellite data. The GD CPS still rewrites the GPS
  Roaming blocks as a companion.
- **Ext element** `0x02501400–14FF`: the GD CPS reads and writes it. Optional Setting binds ext fields up to
  +0x44, plus a GD-only field at +0x00. The old "GD ext-sector hazard" note was the 16 KB erase unit, which
  the two-session write handles.
- **Key-function list and tree**: the GD CPS's own versions (`GD_KEYFUNC_OEM`, `orderAnytoneNav`, `gdTabs`).
- **Writes need the 3rd session** (keys, then the `0x024C1000–1FFF` tail).

## Status (2026-12-23, Massi v1.0.18)

| | D878UVII+ (D878UV2 / V101) | GD-AT10G (D878S / V100) |
|---|---|---|
| Read | ✅ HW, OEM read set | ✅ HW, OEM read set |
| Codeplug write (two-session units + companions) | ✅ HW tests #3 and #5, OEM read clean, restore byte-identical | ✅ HW test #8 + bitmap repair, GD CPS read clean (enabled in v1.0.16) |
| AES key edits | gated off | ✅ (at `0x024C8000`; see the conflict above) |
| DMR-ID DB write | byte-exact vs OEM captures; real-radio write needs the owner's OK | disabled |
| Pictures / satellites write | ✅ (OEM block-for-block on a fake radio) | disabled / n/a |
| Not mapped | APRS Information Manager packets, `.dcf` conversion, firmware update | same |
