# Radioddity GD-AT10G serial protocol

Interoperability notes for reading and writing the codeplug of the **Radioddity GD-AT10G**. This document
covers wire-format facts only, so that someone can write an independent implementation. No vendor code is
reproduced.

The GD-AT10G is an Anytone 878 variant: it speaks the **same wire protocol** as the Anytone D878UVII+ and shares
most of its flash map, but it has **its own CPS (Radioddity GD CPS v1.27)**, its own key, DMR-ID and feature
locations, and a longer write flow. Everything you need for the GD is in this file. The D878 has its own
document: [`ANYTONE_D878UVII.md`](ANYTONE_D878UVII.md).

**Lineage.** The framing and base map come from **dmrconfig** (`anytone_ht.c`, `anytone_ht-map.h`) and **qdmr**.
Massi checked and extended them against the running GD CPS v1.27 using a fake radio that records every request,
against the GD CPS's CSV export/import, and against a real GD-AT10G (firmware V100). Addresses are **radio
addresses**.

Reference implementation:
- Wire protocol: `src/main/anytone.ts` (`AnytoneSession`; GD paths branch on `isGd`)
- Write planning: `src/main/anytone_plan.ts`
- Codecs: `src/codeplug/anytone*.ts` (GD variants: `UDB_GD`, `GD_KEYFUNC_OEM`, `gdTabs`, `gdKeyPass`, `gdTail`)

---

## Link

- **USB CDC-ACM** (GD32 MCU), **VID `0x28e9`**. It shows up as a plain serial port: `/dev/cu.usbmodem*` on
  macOS, a COM port on Windows.
- **115200 baud, 8-N-1**, no flow control. The baud is nominal on CDC, but set it anyway.
- The radio must be in **PROGRAM mode** (screen says PROGRAM).
- **After every `END` the radio restarts.** It takes about **35 s**, and the USB port disappears for a few
  seconds and then comes back. Never open a new session before the 35 s are up (an early reopen hung an 878);
  Massi enforces the gap across processes (`AnytoneSession.END_GAP_MS`, `gapLeft()`) and then re-scans for
  the port (`anytonePortAfterGap()`).
- Firmware update uses a different path and is out of scope.

## Frames and commands

All multi-byte addresses are **big-endian u32**. There is no CRC, only an 8-bit additive checksum.

| Command | Host → radio | Radio → host |
|---|---|---|
| Enter program mode | `"PROGRAM"` (7 ASCII bytes) | `51 58 06` (`"QX"` + ACK) |
| Identify | `02` | 16 bytes: `'I'` + model[8] + fw[6] + `06` |
| Read | `'R'(52) addr[4 BE] 10` (6 bytes) | `'W'(57) addr[4] 10 data[16] sum 06` |
| Write | `'W'(57) addr[4 BE] 10 data[16] sum 06` (24 bytes) | `06` (1-byte ACK) |
| Leave | `"END"` (3 ASCII bytes) | 1 byte, which some firmware never sends. The radio then restarts. |

**Checksum.** `sum = (Σ bytes[1 .. len-3]) & 0xFF`: addr + len + data, not the leading `'R'`/`'W'` and not the
trailing `sum 06`. For a 16-byte read reply (24 bytes) the data is bytes 6..21, the sum byte 22, byte 23 = `06`.

**Reads and writes are always 16 bytes and 16-aligned.** Massi retries a read up to 3 times. It never retries a
write silently: a missing ACK aborts the operation.

## Identify

`PROGRAM` → `QX\x06`, then `02` →

```
49 44 38 37 38 53 00 00 00 56 31 30 30 00 00 06
'I' "D878S" (NUL-padded)    "V100"      ACK
```

- Model **`D878S`**, firmware **`V100`**. **Detect the GD with `model.includes('878S')`**, not `=== '878S'` —
  the ident has a leading `D`.
- Massi retries the PROGRAM/ident pair up to 10 times, 500 ms apart.

## Read exchange

1. `PROGRAM`, then `02`.
2. Issue 16-byte reads only. The GD CPS reads 4242 sixteen-byte requests (fake-radio trace), only for the
   regions its pages bind, presence bitmaps first and then only present records. Massi does the same.
   Compared with the D878's read set, the GD CPS reads **no ARC4 and no Master ID**, and skips APRS
   `+0x100–0x1FF`.
3. `END`, then wait out the restart.

## Write exchange

16-byte frames, each ACKed with `06` — but **the flash erases under you** and the GD needs an extra session.
Read the Write safety rules before sending any `W`.

---

## Memory map

Notation: "bm SET=valid" = presence bitmap, bit *i* = byte `i>>3`, bit `i&7` (LSB-first). BCD freq = 4 bytes
big-endian packed BCD in 10 Hz units. BCD id = 4 bytes packed BCD DMR ID.

### Channels, zones, lists, contacts (same layout as the D878)

| Region | Address | Size / layout |
|---|---|---|
| Channels (4000) | `0x00800000 + (i>>7)*0x40000 + (i&127)*0x40` | 64 B records, 128 per bank |
| Channel extension | channel addr **+ 0x2000** | 64 B: +0 5-tone BOT, +1 5-tone EOT, +3 TX colour code |
| VFO A / VFO B | `0x00FC0800` / `0x00FC0840` (ext `0x00FC2800`) | Not in the bitmap; the CPS always reads and rewrites both. |
| Channel bitmap | `0x024C1500` | 0x240 B, bm SET=valid |
| Zone/radio-ID/scan-list bitmaps | `0x024C1300` | 0x80 B: zones +0x00, radio IDs +0x20, scan lists +0x40 (SET=valid). **See the tail pass — losing these breaks the GD CPS.** |
| Zone Hide bitmap | `0x024C1360` | 0x20 B, SET=hidden |
| Zone names (250) | `0x02540000 + i*0x20` | 16 ASCII |
| Zone member lists | `0x01000000 + i*0x200` | 256 × u16 LE channel slot, `FFFF` = end |
| Radio IDs (250) | `0x02580000 + i*0x20` | BCD id @0, name[16] @5 |
| Scan lists (250) | `0x01080000 + (i>>4)*0x40000 + (i&15)*0x200` | 192 B |
| RX group lists (250) | `0x02980000 + i*0x200` | 320 B: u32[64] contact idx @0, name @256; bitmap `0x025C0B10` |
| Contacts (10000) | `0x02680000 + i*100` | 100 B: type @0, name[16] @1, BCD id @35, alert @39. Not 16-aligned. |
| Contact bitmap | `0x02640000` | 0x500, **SET = INVALID** |
| Contact index list | `0x02600000` | dense u32 slot per present contact, `FFFFFFFF` after |
| Roaming channels / zones | `0x01040000` (bm `0x01042000`) / `0x01043000` (bm `0x01042080`) | 250 × 0x20 / 64 × 0x80 |
| Prefab SMS | text `0x02140000 + (n/8)*0x40000 + (n%8)*0x100`; bytemap `0x01640800`; index `0x01640000` | 100 messages |
| Status messages | `0x025C0100` (bm `0x025C0B00`) | 32 × 0x20 |
| Hot Key / Quick Call | `0x025C0500` / `0x025C0000` | |

Channel record field map: RX BCD @0; TX BCD @4; byte 8 = mode/power/wide/repeater; tones @9..0x11; contact
u16 @0x14; radio ID @0x18; scan list @0x1B; RX group @0x1C; CC @0x20; slot @0x21; AES key index @0x22;
name[16] @0x23 (`parseAnytoneChannel`).

**Not present on the GD:** Master ID, the contact ID map (`0x04800000` is the D878's; the GD's location is
unverified — never write it).

### Settings and ext sector

| Region | Address | Notes |
|---|---|---|
| **General settings** | **`0x02500000`** | 0x640 B (`ANYTONE_SETTINGS_SCHEMA`, GD Optional Setting tabs = `gdTabs`). Power-on password @0x620. |
| Ext element | `0x02501400` | 0x80. The GD CPS **reads and writes** `0x02501400–14FF`; its Optional Setting binds ext fields up to +0x44 plus a GD-only field at +0x00. |
| GPS Roaming | `0x02504000` | 32 × 0x20. The GD CPS has **no GPS Roaming page** but still rewrites these blocks as a companion. |
| DTMF / 2-Tone / 5-Tone | as the D878: DTMF rec `0x02940000`, settings `0x024C1080`; 2T `0x024C1100`…; 5T `0x024C0000`… | Blank DTMF records follow the GD CPS (`DTMFSET_OEM_BLANK`). |
| Alarm / Auto repeater offsets / FM | `0x024C1400` / `0x024C2000` / `0x02480000` | as the D878 |
| Local Info | `0x02FA0000` | 0x100. +0x20 = **program password**, serial +0x30. **Read-only. Never write.** |

No APRS page on the GD CPS (don't write `0x02501000`/`0x02501800`).

### Encryption

| Region | GD-AT10G |
|---|---|
| Basic (32 × u16 BE) | `0x024C1700` |
| ARC4 | **none** (no ARC4 page) |
| **AES-256** | keys at **`0x024C8000`**: record `[id+1][key 32 @1][len nibbles @0x22]`, stride 0x40, **no bitmap** — presence = id byte ≠ 00/FF; key **left-aligned** (matters for AES-128 only). Massi reads up to 64 slots. |

⚠ **Open conflict:** the GD CPS v1.27 itself reads and writes AES at `0x024C4000` (the D878's bank address) and
never touches `0x024C8000`. On the real GD, `0x024C4000` reads all 00 and the 4 programmed keys live at
`0x024C8000` — so any GD CPS write also clears them. Which bank the radio uses on air is unverified (needs an
encrypted-audio test). Do **not** write a D878-style AES bitmap on the GD: at `0x024C8000` it lands on key slot 0.

### DMR-ID database ("Digital Contact List")

| Part | GD-AT10G |
|---|---|
| Index | `0x04000000` (same layout as the D878: banks of 16,000 × 8 B, stride 0x40000) |
| Limits (16 B) | **`0x044C0000`**: `[count u32 LE][physical end addr u32 LE][8 × 00]` |
| Entries | **`0x04500000`**, banks of 100,000 B at stride 0x40000 |
| Max entries | 200,000 |

Entry format as the D878 (`src/codeplug/anytone_userdb.ts`, layout `UDB_GD`, byte-exact vs GD CPS captures).
Massi keeps DB **writes disabled on the GD** — not hardware-tested.

### Not on the GD

ARC4, Master ID, APRS page, GPS Roaming page, satellite data. Picture writes are disabled in Massi on the GD.

---

## Write safety rules

**Mechanism (shared with the D878):** the radio **erases a 16 KB flash unit (`addr & ~0x3FFF`) when a write
enters or re-enters it**. A partial or interleaved write loses the rest of the unit, and reads earlier in the
same session broke a correct rewrite. Rewrite each touched unit completely, ascending, once, with no reads in
that session.

**GD-specific:** writing units `0x024C0000`/`0x024C4000` **also clears the AES keys at `0x024C8000`** (the GD's
erase reaches one unit further than the D878's), and key blocks written later in the *same* session do not
stick (HW test #6). The key session in turn clears `0x024C1000–0x024C1FFF` (HW test #7). Hence three sessions.

### Mandatory write flow (`radio:writeAnytone`, `isGd` branch)

1. **Plan offline.** `recordEdits()` → every changed byte; `unitsOf(patch)` → touched 16 KB units.
   `gdKeyPass()` takes unit `0x024C8000` out of the read/write set, applies any key edits to the key records
   from the last read, and returns the 16-byte blocks of every present key record (64-slot span).
2. **Session 1 (read only).** `PROGRAM`/ident → `readUnits()`: every touched unit in full + the companion
   GPS Roaming blocks. `END`.
3. **Wait 35 s**, re-open.
4. **Session 2 (write only).** `PROGRAM`/ident → `writeUnits()`: each touched unit complete (1024 frames),
   ascending, exactly once, no reads, merged with the GPS Roaming companion blocks (64). **No AES bank/bitmap
   companion on the GD.** `END`.
5. **Wait 35 s**, re-open.
6. **Session 3 (write only).** The key blocks from `gdKeyPass()` first, then `gdTail(img)`: every non-FF block
   of `0x024C1000–0x024C1FFF` from the written image (5-Tone/DTMF/2-Tone settings and the zone/radio-ID/scan-list
   bitmaps at `0x024C1300`). `END`.

Why the tail pass matters: a key write at `0x024C8000` without it blanked the `0x024C1300` bitmaps, and the GD
CPS then failed every read with `GetPersonFromCommData_Error … 2580040` (a blank bitmap reads as "all radio IDs
present" and an FF record fails to parse). Massi repaired that and verified it 2026-12-22.

Hard rules: never write fewer than all 1024 blocks of a touched unit; never revisit a unit in a session; never
read after the first `W` of a session; if the radio doesn't return after session 1, nothing was written — abort.

### Never write

- **`0x02FA0000` (Local Info)** — holds the program password; read-only.
- The D878 contact ID map `0x04800000` (GD location unverified), the DMR-ID DB, pictures, APRS.

### Verifying a write

A no-op write must change 0 bytes. After a real write, re-read: only the intended bytes differ, the keys at
`0x024C8000` and the `0x024C1300` bitmaps are intact, GPS Roaming unchanged — then the GD CPS must read the
radio clean.

---

## Status (2026-12-23)

| | GD-AT10G (D878S / V100) |
|---|---|
| Read | ✅ HW, GD CPS read set |
| Codeplug write (three sessions: units + companions, then keys + tail) | ✅ HW test #8 + bitmap repair, GD CPS read clean (enabled in Massi v1.0.16) |
| AES key edits | ✅ at `0x024C8000` (see the open conflict) |
| DMR-ID DB / pictures write | disabled |
| Not mapped | APRS Information Manager packets, firmware update |
