# Ailunce HD2 V1 serial protocol (C7000) and `.tw` file format

These are interoperability notes for the **older Ailunce HD2 ("V1": firmware V2.x, OEM CPS "RETEVIS Ailunce HD2 V1.10",
`.tw` files)**. This radio does **not** speak the V3 RDTP protocol in `PROTOCOL.md`. Everything here was recovered from
serial captures of the stock CPS talking to a real radio, from single-field diffs of images the running OEM CPS saved, and
from Massi's own hardware-verified reads and writes. This document covers the wire format only. It contains no vendor code,
no key values and no personal data.

Reference implementation (the code is authoritative where this text and the code disagree):
- `src/protocol/c7000frame.ts`: frame builders and checksum
- `src/main/c7000.ts`: `C7000Session`, the transport and session steps
- `src/codeplug/hd2v1_radio.ts`: every codec, the read set (`readV1`) and the config write (`buildConfigWrite`/`writeV1Settings`)
- `src/codeplug/hd2v1_addrbook.ts`: address book
- `src/main/hd2v1_apply.ts`: write ordering
- `src/codeplug/twcodec.ts` + `src/codeplug/hd2v1_twimage.ts`: the `.tw` file format

## Link

- USB programming cable. **120000 baud**, 8-N-1, no flow control, **RTS and DTR raised**. At 115200 the radio's replies
  arrive garbled.
- There are three kinds of traffic: (a) ASCII commands (`GetVer`, `END`), (b) binary frames `68 … 10`, and (c) the boot
  log, which the radio prints in ASCII at power-up and after every `END`.
- ⛔ **Never send ASCII `SLC7000`.** It puts the radio into a continuous debug console that drowns the protocol.

## Frame format

Every binary frame starts with `0x68` and ends with `0x10`. Multi-byte fields are **little-endian u16**.

```
read request (11 B):  68 <bank> 00 01 <pct> <cs> <size lo> <size hi> <addr lo> <addr hi> 10
read reply:           68 <bank> <x> … (10-byte header echoing size + addr) | <size bytes payload> | 10
write (0x0F small):   68 0f 01 01 <seq> 00 80 00 <addr lo> <addr hi> | 128 data bytes | 10        (139 B)
write (0x31 bulk):    68 31 01 01 <pct> 31 00 10 <blk lo>  <blk hi>  | 4096 data bytes | 10       (4107 B)
write ACK:            11 bytes, 68 … 10, with the write's address echoed at bytes 8–9
```

- **Banks** (byte 1):
  - `0x0F` is the config partition. It is byte-addressed (addr = byte address) and transfers 0x80 bytes per frame.
  - `0x31` is bulk flash. It is block-addressed (addr = **1024-byte block index**). Reads are 0x400 bytes. Writes are
    **0x1000 bytes (4 blocks) and must start on a 4-aligned block index**.
  - `0x0D` is read only by the FreqSet read (16 bytes at addr 0).
  - `0x0E` is written only by the FreqSet write.
- `<pct>`/`<seq>` (byte 4) is a progress byte that the radio echoes back. It is cosmetic: the OEM sends values like
  `0x2f`, `0x63` or `10…100`, while Massi sends `0` on reads and the page counter on config writes.
- **Read checksum `<cs>`** (byte 5), exactly as `c7000Checksum`. The `>>` is arithmetic.
  - bank 0x31: `cs = (0xFF − (0x15 + ((blk − 0x88) >> 8))) & 0xFF`. Check: blk 0x1B88 → `cf`, blk 0x1B84 → `d0`. Both
    values were seen in OEM captures.
  - other banks: `cs = (0xFF − (0x10 + (addr >> 8) + (((addr & 0xFF) + size − 1) >> 7))) & 0xFF`. Check:
    `68 0f 00 01 00 c5 40 00 50 29 10` (0x40 bytes at 0x2950) and `68 0d 00 01 00 ef 10 00 00 00 10`.
  - Whether the radio rejects a bad checksum is **not mapped**.
- Write frames carry **no checksum**. Byte 5 is `0x31` for bulk writes and `0x00` for 0x0F writes.
- Reply matching: Massi finds the reply by `68`, bank, size (bytes 6–7), addr (bytes 8–9) and the `10` at the expected
  length. Byte 2 of the reply is not a plain echo (`0x02` is seen for bank 0x31). Don't match on it.

## Session / handshake

1. Open the port and raise RTS/DTR. Send ASCII **`END`**, which clears any earlier state and **reboots the radio**. Then
   drain the boot log until there has been about 1 s of silence.
2. Send ASCII **`GetVer`**. The reply is ASCII containing `HD`. Retry about 6 times with roughly 1 s gaps, because the radio
   may still be booting. The exact reply layout is **not mapped**. Massi only checks for `HD`.
3. *(Writes, optional)* **`68 0f 05` + clock** (16 B): `68 0f 05 <year u16> <month u16> <day u16> <hour u16> <min u16>
   <sec u16> 10`. Example: `68 0f 05 ea 07 0b 00 19 00 0e 00 2c 00 1b 00 10`. The radio echoes the frame back.
   - It sets the radio clock.
   - The OEM sends it **only when "Update the Radio system time" = Yes**. With "No" the frame is left out and the write
     still sticks (HW-proven 2026-12-20). An older note called this frame a required write gate. That note is superseded.
4. Do the reads and writes.
5. Send ASCII **`END`** to **commit**. The radio replies `11 c1`, then `10 30`, then reboots and applies the config.
   Without `END`, 0x0F config writes do not persist.

**Other session shapes seen in OEM captures:**
- *Quiet resume*: no `END` and no `GetVer`. The host goes straight to 0x31 block reads. This is the only thing that works
  straight after a Write Contacts, when the radio does not answer `GetVer`.
- *Address-book write*:
  1. Send `68 31 07 01 00 31 00 00 00 00` (10 B, no trailer). The radio echoes it.
  2. Send `68 31 07 02 00 31 00 00 00 00`. The radio answers `68 31 08 02 …`.
  3. Send the bulk writes. **No `END`** follows; release the port.
- *PowerOn Logo write*: the OEM sends neither `68 0f 05` nor `END`. It sends just the 10 bulk frames. Massi does the
  `GetVer` handshake, then the 10 frames, then closes the port.

Identity reads observed in the OEM's read sequence. They are safe to replicate or skip.
- `68 0f 00 01 00 07 07 00 00 e8 10`: 7 bytes at 0xE800, an ASCII identifier.
- 0x40 bytes at 0x2950: model `HDHD1A` at 0x295C.
- 0x40 bytes at 0xE000: serial number at +0, build date at +44 (ASCII).

## Read exchange

The read is a plain sequence of read requests, each answered by one reply. The host sends no ACK. The OEM's full Read is
**798 requests**, and Massi reproduces all of them byte-identically. The OEM's read set:

- the **whole config partition**, `CONFIG_PAGES` below (0x0F, 0x80 each);
- 0x0F 0xE000 (info page);
- 0x31 regions: contacts 0x1B84…, channels 0x1BCC…, quick text 0x1DF8…, RX group lists 0x21D8…, zones 0x2200…;
- FreqSet (bank 0x0D, 16 bytes).

Massi reads the channel blocks until it sees two blocks that are almost entirely 0xFF (cap 150 blocks). Presence comes from
the bitmap at 0x2000, not from the record contents.

## Write exchange

The host waits for each frame's 11-byte ACK before it sends the next. The radio ACKs a 4 KB bulk frame about 0.44 s after
receiving it, so poll for the ACK instead of sleeping a fixed time. Massi's write order (`applyV1Writes`), all HW-proven:

1. `GetVer` handshake, then `68 0f 05` (optional).
2. **0x31 bulk regions**: channels, priority contacts, zones, RX group lists, quick text. Only send the 4-block chunks that
   changed. Each chunk must be built from bytes you actually **read**. Never pad unread blocks with 0xFF.
3. **The whole 0x0F config partition**, every page of `CONFIG_PAGES`, in order. The page data is the radio's current
   bytes with your edits overlaid.
4. FreqSet: `68 0e 01 01 64 8a 10 00 00 00` + 16 bytes + `10`. The radio ACKs with the same 10-byte header + `10`. The OEM
   sends this as its last frame before `END`.
5. `END`.

(When the OEM writes a whole opened `.tw`, it sends the config pages first and then the 0x31 regions. Both orders are proven
to work.)

### Config-partition write rules (load-bearing)

```
CONFIG_PAGES (111 pages, 0x80 B each, send order):
  0x0000, 0x0080, 0x0100
  0x2000 … 0x2280            (6 pages)
  0x2900 … 0x5B00            (101 pages)
  0x5B40                     (a page starting at +0x40, exactly as the stock CPS sends it)
```

- **Always write the full set, base-first (ascending).** The firmware erases each 4 KB SPI-NOR sector when the sector's
  base page is written, and then programs the pages. So a single-page write erases its neighbours: in testing, a partial
  write zeroed the squelch byte. Writing the full set in order means bits can be set as well as cleared.
- **Change only what you edit.** Encode a field only when the new value differs from what the radio's own bytes decode
  to. Leave bytes you cannot decode alone. Real incident: the VFO-scan bytes 0x29C0/0x29C2/0x29C8/0x29CA held `ff 00`
  (not BCD) on one radio. Writing them back re-encoded as `15 15` made the radio reset VFO-A, the 0x2177 bitmap and the
  zones on reboot.
- Bytes in partition holes that `CONFIG_PAGES` never covers (0x0180–0x1FFF, 0x2300–0x28FF): Massi follows the OEM page
  set exactly. What the sector erase does to those bytes is **not mapped**.

## Memory map

### Bank 0x0F: config partition (byte addresses)

| addr | size | content |
|---|---|---|
| 0x0000 | 8 | record-id header `a0 86 01 00 a2 86 01 00` (ids 100000 / 100002) |
| 0x0080 / 0x0130 | 0x30 used | **VFO-A / VFO-B records**, channel-record format (below), name bytes unused |
| 0x2000 | 375 | **channel presence bitmap**: 3000 bits, LSB-first, **bit CLEAR = slot populated** |
| 0x2177 | 375 | **Scan Add bitmap**: LSB-first, bit CLEAR = slot is in the scan list. Mirrors each record's +0x21 bit0. It is **not** a presence mirror. |
| 0x2900–0x29FF | 0x100 | settings: scalars, passwords, Key Setting, VFO scan, One Key Call (table below) |
| 0x3000 | 4 | FM preset presence bitmap: 32 bits, LSB-first, bit CLEAR = preset present |
| 0x3004 | 32×4 | FM presets, 4-byte LE packed BCD in 10 Hz units, `FFFFFFFF` = empty |
| 0x3084 | 4 | FM VFO frequency, same encoding |
| 0x3D00–0x593F | | encryption tables (structure below) |
| 0x4000 | 32×20 | radio IDs: `[id u32 LE][alias 16 ASCII, 0x00-padded]`; `id = FFFFFFFF` ends the list |
| 0x4400–0x457F | 0x180 | DTMF (below) |
| 0xE000 | 0x40 | info page: serial (ASCII, +0), date (ASCII, +44) |

### Bank 0x31: bulk flash (1024-byte block indices)

| blocks | content |
|---|---|
| 0x0000… | address-book records (below) |
| 0x1B77 (+0x100) | address-book presence bitmap |
| 0x1B84–0x1BCB | **priority contacts**: a continuous stream of 72-byte records, room for 1024. Records straddle block boundaries. |
| 0x1BCC–0x1DCF | **channels**: 3000 slots (layout below) |
| 0x1DD0–0x1DF7 | **PowerOn Logo**: 160×128 RGB565 **little-endian**, row-major, top-down = 40960 B (40 blocks) |
| 0x1DF8–0x1DFB | quick text |
| 0x2050… | address-book ID index |
| 0x21D8–0x21FB | global RX group lists: 256 × 142 B, flat, no header |
| 0x2200–0x2227 | zones: 256 × 0x91 B, flat, no header |

**Channel slots.** Slot *n* (0-based) occupies a 0xB0-byte unit inside the stream that starts at block 0x1BCC, byte 0:
`[0x80 B per-channel RX-group member list][0x30 B channel record]`. The record begins at stream offset
`0x80 + n×0xB0`, so the absolute block is `0x1BCC + floor((0x80 + n×0xB0) / 0x400)`. Slot 0's RX-group list sits in the
first 0x80 bytes of block 0x1BCC. The RX-group list holds 32 × u32 LE member refs, with `FFFFFFFF` as empty/terminator.

- **Insert, Delete and reorder** move the whole 0xB0 unit. The table is kept contiguous from slot 0, and freed slots become
  all-0xFF.
- **Clear** blanks one slot in place: its presence bit and Scan Add bit are set to 1, and the record becomes 0xFF.
- Zone member indices must be remapped after Insert or Delete.
- A new channel starts from the OEM default record (48 B, hex): `ffffffff 00000000000000000000000000 f80000 00000000
  ffffffff a1860100 00690005 ffffffff 00801060 00000000`.

**Channel record (0x30 B)** (`parseV1Slot`/`encodeV1Slot`):

| off | field |
|---|---|
| +0x00 | 4 × 0xFF |
| +0x04 | name, 10 B ASCII, 0x00-padded. Unnamed channels are legal. |
| +0x10 | b6:0 Opt.Signal DTMF index (0-based) |
| +0x11 | b6 RX all private · b5 fixed-key decrypt · b4:3 AES variant (0 ARC4 / 1 AES128 / 2 AES256) · b2 DTMF on · b1:0 PTT ID |
| +0x12 | GPS TX contact (1-based, 0 = none) |
| +0x14 / +0x18 | RX / TX frequency: 4 B LE packed BCD, 10 Hz units (`00 25 53 14` = 145.32500) |
| +0x1C | TX contact u24 LE (+0x1F = 0). Priority contacts store 100000 + 1-based index; address-book contacts store a small 1-based entry number. |
| +0x20 | b7 GPS · b6 work alone · b5 VOX · b4 TX GPS · b3:0 VOX level − 1 |
| +0x21 | b7 relay · **b6 digital mode** · b3:2 power · b1 talkaround · b0 Scan Add |
| +0x22 / +0x23 | GPS timing report · TOT (×15 s) |
| +0x24 / +0x26 | RX / TX tone, u16 LE: `FFFF` off; CTCSS = BCD of Hz×10 (88.5 → `0x0885`); DCS = `0x80|…` normal, `0xC0|…` inverted, code digits in the remaining BCD nibbles (DCS encode is best-effort) |
| +0x28 | b7 promiscuous · b6:5 encryption (0 off / 1 Normal / 2 Enhanced / 3 ARC4·AES) · b3:0 key index |
| +0x29 | b6 wide · b5:4 analog TX authority · b3 0.5 W flag · b0 Rx-all-CC |
| +0x2A | b7:4 colour code · b3 double slot · b1 repeater · b0 timeslot (0 = TS1) |
| +0x2B | b7:6 digital TX authority · b5 RX GPS info · b4:0 ID Setting (radio-ID index, 0-based) |
| +0x2C / +0x2E | kill / wake code (1-based priority-contact index) |

- TX power is set by the pair (+0x21 b3:2, +0x29 b3): Extra Low = (1,1), Low = (0,0), Mid = (1,0), High = (2,0). Other
  combinations exist on real radios but their meaning is **not mapped**. Preserve them.
- When a channel changes from analog to digital, the OEM sets +0x24..0x27 to `FF` and leaves +0x1C and +0x29 untouched.
- Bytes +0x0E–0x0F, +0x13, +0x2D and +0x2F are **not mapped**. Preserve them.

**Priority contact (72 B):**

| off | field |
|---|---|
| 0 | id, u32 LE. All Call = `00FFFFFF`. |
| 4 | type: 4 Group / 5 Private / 6 All |
| 5 | alias, 16 B ASCII |
| 0x15 | city, 16 B ASCII |
| 0x25 | state, 16 B ASCII |
| 0x35 | country, 16 B ASCII |
| 0x45–0x47 | `FF` |

An empty record (id 0 or `FFFFFFFF`, and no alias) ends the list.

**Zone (0x91 B):**

| off | field |
|---|---|
| +0x00 | member count (u8; `00` or `FF` = none) |
| +0x01 | 63 × u16 LE channel index (0-based, `FFFF` empty) |
| +0x7F | **not mapped**; preserve |
| +0x80 | `FF` |
| +0x81 | name, 16 B ASCII |

A name of all `FF` marks an unused slot, and the first unused slot ends the list.

**Global RX group list (142 B):**

| off | field |
|---|---|
| +0x00 | name, 10 B (unused slot: `FF`) |
| +0x0A | record id, u32 LE. Preserve it. |
| +0x0E | 32 × u32 LE member refs |

Only named slots are lists. Delete compacts the directory. In the per-channel RX-group lists, a priority-contact member is
`100000 + 0-based index` (HW-confirmed). Member values below 100000 are address-book refs. For the global lists, the member
encoding is **not confirmed**.

**Quick text (`0x1DF8`):** an index of 16 × u16 at +0. Slot *i* holds `i` when in use, and `FFFF` ends the list. Message *m*
is at `0xDC + m×0xC8`: a 0x64-byte text field, NUL-padded, followed by an `FF` tail up to 0xC8. A slot freed by a delete has
its text field zeroed.

**Address book** (`hd2v1_addrbook.ts`):
- Records: 72 B each from block 0, in list order: `[id u24 LE][00][type 05 Private / 04 Group][alias][city][province]
  [country]` (16 B ASCII each), then `FF FF FF`.
- Presence bitmap: at block 0x1B77 + 0x100, LSB-first, 0 = used. The record count is the length of the leading run of used
  bits.
- ID index: at block 0x2050, u32 LE record numbers sorted by DMR ID. The OEM writes the **last** index entry as
  record number + 1, and Massi reproduces this byte for byte.
- A write also erases a fixed list of areas (`AB_WRITE_AREAS`, in OEM order). Their purpose beyond the three structures
  above is **not mapped**. Write them as the OEM does.

### Settings 0x2900 region (highlights; full table = `V1_SETTINGS`)

| addr | field |
|---|---|
| 0x2950 / 0x2956 | write / read password: 3 B packed BCD (6 digits) |
| 0x295C | model string, 16 B ASCII |
| 0x2989 | power-on password: 6 ASCII digits |
| 0x296F–0x29A6 | scalars and bit-fields. Many bytes are shared: always read-modify-write the masked bits. |
| 0x29A8–0x29AB, 0x29AE–0x29AF | Key Setting (SK1 short/long, SK2 short/long, Emergency short/long), function codes in `KEYFUNC` |
| 0x29C0 / 0x29C2 / 0x29C8 / 0x29CA | VFO-scan VHF start/end and UHF start/end: 2 B **byte-swapped** BCD of MHz×10. Invalid BCD means "no value"; never rewrite it. |
| 0x29D0 | One Key Call, 6 × 7 B: `[mode][contact ref u32 LE][call type][quick msg]` |

FM "Radio Setup" fields:

| addr | field |
|---|---|
| 0x2975 b0 | Radio Functions |
| 0x296F b2 | Work Mode (1 = VFO) |
| 0x296F b4 | Radio DW |
| 0x297D | Work CH, 0-based |

Channel display mode: **Channel Dis A** is 0x2974 b6:5 and **Channel Dis B** is 0x2978 b1:0 (0 CH / 1 Alias / 2 CH+Freq).

### Encryption tables (structure only)

There are 16 entries per table.

| table | base | stride | layout | empty |
|---|---|---|---|---|
| Normal | 0x3D00 | 2 | 4-digit packed BCD | `FFFF` |
| Enhanced | 0x3E00 | 0x10 | 16 B packed BCD (32 digits) | all `FF` |
| ARC4 | 0x5010 | 0x31 | `[00][7 B key]` | key all `FF` |
| AES128 | 0x5320 | 0x31 | `[01][16 B key]` | id byte `FF`; presence is the id byte, not the key content |
| AES256 | 0x5630 | 0x31 | `[02][32 B key]` | id byte `FF`; short keys are `FF`-padded |

### DTMF (0x4400)

Each stored byte is one digit: 0–9 = `00`–`09`, A–D = `0A`–`0D`, `*` = `0E`, `#` = `0F`.

| addr | field |
|---|---|
| 0x4400 | interval character (one digit) |
| 0x4401 | group code (one digit) |
| 0x4402 | Self ID length |
| 0x4403 | first-digit time, ×10 ms |
| 0x4404 | auto reset, ÷10 s |
| 0x4405 | TX time, ×10 ms |
| 0x4406 | time-lapse, ×10 ms |
| 0x440A | Self ID digits (max 4) |
| 0x4410 / 0x4420 / 0x4430 / 0x4440 / 0x4450 | Kill / Stun / Wake / BOT / EOT: digits at +0, length at +0x0E |
| 0x4470 | 16 encode rows, stride 0x10: preserve +0x00, digits at +0x01, length at +0x0F |

The radio keeps stale digits past each code's length, so don't zero-pad unchanged codes.

### FreqSet (bank 0x0D read / 0x0E write, 16 bytes)

The table is 8 × u16 LE whose hex digits read as the decimal value MHz×10 (`60 13` → 0x1360 → 136.0). The order is
RX-A min, RX-A max, TX-A min, TX-A max, RX-B min, RX-B max, TX-B min, TX-B max. The table has no separate "region" byte.

The OEM's IARU checkboxes fill in these presets (`V1_IARU`):

| region | RX-A | TX-A | RX-B | TX-B |
|---|---|---|---|---|
| R1 | 136–174 | 144–146 | 400–480 | 430–440 |
| R2 | 136–225 | 144–148 | 400–480 | 420–450 |
| R3 | 136–174 | 144–148 | 400–480 | 430–440 |

## Field map

The authoritative byte map is the codec: **`src/codeplug/hd2v1_radio.ts`**. Each block has a parse/encode pair with its
layout in the header comment:

| block | functions / tables |
|---|---|
| channels | `parseV1Slot`/`encodeV1Slot`, `layoutV1Channels`, `encodeV1ChannelBitmap`, `encodeV1ScanBitmap` |
| settings | `V1_SETTINGS` + `parseV1Settings`/`encodeV1Settings` |
| One Key Call | `parseV1OneKeyCall` |
| encryption | `ENC_LAYOUT`, `parseV1Encryption` |
| DTMF | `parseV1Dtmf` |
| FM | `parseV1Fm`/`encodeV1Fm` |
| VFO-A/B | `parseV1Vfos`/`encodeV1Vfos` |
| FreqSet | `parseV1Freqset` |
| radio IDs | `parseRadioIds` |
| priority contacts | `parseV1Contacts` |
| zones | `parseV1Zones` |
| RX group lists | `parseV1RxGroup`, `parseV1RxGroupLists` |
| quick text | `parseV1QuickText` |
| address book | `src/codeplug/hd2v1_addrbook.ts` |
| frames | `src/main/c7000.ts` |

## `.tw` file format (OEM CPS files)

A `.tw` file is a compressed **1,055,489-byte image**, followed by **one trailing byte = the number of compression passes**.
To decode, apply the decompression pass that many times. The compressor is the public "Comp_Eliminator" loop algorithm by
Marco v/d Berg; the OEM module is named `modEnDecode_Eliminator`. Massi reimplements it independently in `twcodec.ts`:
decoding all 44 tested OEM files gives exactly the OEM image, and re-encoding gives a byte-identical OEM file.

**One pass, on buffer B:**

```
c    = the most frequent byte in B (ties → the highest byte value);  most = its count
out  = [OutPos: 3 B BE][c][most: 3 B BE][control bytes…][B with every c removed]
       OutPos = 4 + number of control bytes   (kept data starts at out[3 + OutPos])
```

How the decoder interprets each control byte *d*:
- If d < 0x80: for bits 6→0, a 1 emits `c` and a 0 emits the next kept byte. Stop as soon as `most` copies of `c` have been
  emitted.
- If d ≥ 0x80: copy n = (d & 0x7F) + 7 kept bytes, then emit one `c`. The exception is n = 134 (`0xFF`), which emits no `c`.

After `most` copies of `c`, append the remaining kept bytes. The encoder repeats passes until one is rejected. A pass is
rejected when `controls + kept + 1 > len(B) − 1` and `most < 1100`. To get output identical to the OEM, follow `encodeTw`.

**Decoded image:**
- Header: the image starts with `SLQFEO`, inside a 16-byte header. The other header bytes are **not mapped**; preserve them.
- Segment map, from the OEM's pack routine (`hd2v1_twimage.ts`):

| image offset | radio source |
|---|---|
| 0x000010–0x01000F | bank 0x0F 0x0000–0xFFFF (radio addr = image − 0x10) |
| 0x010010–0x01004F | bank 0x0F 0xE000–0xE03F (info page; this copy is the one Massi uses) |
| 0x010050–0x0A304F | bank 0x31 blocks 0x1B84–0x1DCF (priority contacts + channels) |
| 0x0A3050–0x0B704F | bank 0x31 blocks 0x21D8–0x2227 (RX group lists + zones) |
| 0x0B7050–0x0B705F | FreqSet table (16 B) |
| 0x0B7060–0x0B985F | bank 0x31 blocks 0x1DF8–0x1E01 (quick text) |
| 0x0B9860–0x10005F | segment the OEM pack routine labels blocks 0x4000–0x4119 (address book) |
| 0x100060–0x10045F | segment labelled block 0x4280 (**content not mapped**) |

Bytes outside these segments are preserved unchanged. The PowerOn Logo is not stored in a `.tw` file.

## Hazards / quirks

- `END` reboots the radio, both after a read and after a write. The next session must drain the boot log again.
- Writing a partial 0x0F config, or changing bytes you didn't edit, corrupts the committed config on reboot. See the config
  write rules above.
- 0x2177 is the Scan Add bitmap. Writing a copy of the presence bitmap there overwrote every channel's Scan Add setting.
- Channels can have holes. Map editor rows to slot indices through the 0x2000 bitmap, not by counting channels.
- The radio stores some values the codecs cannot represent, such as space-padded names, unknown power combinations and
  non-BCD bytes. A no-op write must leave them byte-identical. Massi checks this with a 798-request raw compare.
- 0x31 writes cover a whole 4-block unit. Read every block in a chunk before you write it.
- After an address-book write the radio may not answer `GetVer`. Wait about 3 s, or resume quietly with a block read.
- On Insert, the OEM re-serializes shifted channels and changes a few of their bytes. Massi keeps each channel's own bytes,
  so Massi's insert followed by delete is byte-identical and the OEM's is not.

## Status (HW-verified on a real V1 radio; capture-era firmware HD-HD2PA-C7000-V2.0.7)

All of the following were verified on hardware, with restores checked byte-identical:

- **Read** of every region the OEM reads (798/798 requests byte-identical to the OEM's Read).
- **Write** of every section, against the running OEM CPS (2026-12-20):
  - sections: channels (including VFO-A/B), settings, radio IDs, One Key Call, encryption, DTMF, FM, priority contacts,
    zones, RX group lists, quick text;
  - structural edits: channel Insert/Delete/Clear, list add/remove;
  - whole-file `.tw` → radio, and FreqSet;
  - checks: a no-op write is 798/798 identical, and each single edit changes only its own bytes.
- **Address book** Write Contacts and Read Contacts. Massi's encoder matches 510/510 and 529/529 OEM chunks.
- **PowerOn Logo** read and write.
- **Not mapped:**
  - the `GetVer` reply format;
  - whether the radio checks the read checksum;
  - the unmapped channel bytes listed above;
  - the meaning of the address-book erase areas;
  - the image segment at block 0x4280;
  - the encoding of global RX-group-list members;
  - the bytes in the config-partition holes.
