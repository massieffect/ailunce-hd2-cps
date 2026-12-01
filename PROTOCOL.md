# Ailunce HD2 serial protocol (RDTP / RRCP)

Interoperability notes for the HD2's codeplug read/write protocol, recovered by
observing the stock Retevis CPS. This describes the **wire format** (facts), so an
independent implementation can talk to the radio. No vendor code is reproduced here.

The same protocol is shared across many Retevis/Ailunce radios (EZTALK, HA1G, HA2,
NR40, RB48D, …) via a common read/write layer; only the radio-id and codeplug layout
differ per model.

## Link

- **USB programming cable**, **115200 baud**, 8-N-1.
- Firmware flashing uses a different path (**YMODEM**); this doc is the **codeplug**
  protocol only.

## Frame format

All frames (both directions) share this shape. Multi-byte integers are noted inline.

```
offset  size  field
0       4     magic  = "RDTP"  (52 44 54 50)
4       8     header = 01 00 00 00 00 00 00 00   (fixed; version/flags)
12      2     bodyLen  (LITTLE-ENDIAN uint16 = length of body)
14      N     body
14+N    2     crc      = frameCrc(bytes[0 .. 14+N-1])
16+N    1     trailer  = FF
```

### CRC

`CRC-16/ARC` — table CRC, **init 0x0000, poly 0xA001 (reflected 0x8005), refin/refout
true**. Computed over every byte from the magic up to (not including) the CRC. The two
result bytes are then **swapped** before being placed on the wire (see
`src/protocol/crc16.ts`, `rdtpCrc`). Check: `CRC("123456789") = 0xBB3D`.

## Handshake

Sent first to wake the radio into programming mode and select the model.

```
body = 00 00 00 00 01 00                       (6 bytes, command)
     | radioId (32 bytes: ASCII name, zero-padded)
     | password (ASCII/hex, usually empty; truncated to ≤18 chars by stock CPS)
```

- HD2 `radioId` = **`"HD2  "`** (the string "HD2" followed by **two spaces**).
- Related variants: `RB48D` → `"RB48D"`, `RB58F` → `"RB58F"`, `RT81S` → `"RT81S"` (all
  share the HD2 codeplug family).
- Success is signalled by the radio's reply (a status byte); detection is being refined.

Full decoded handshake frame (no password), 55 bytes — see `npm run verify`:
`52 44 54 50 | 01 00 00 00 00 00 00 00 | 26 00 | 00 00 00 00 01 00 | 48 44 32 20 20 00×27 | crc crc | FF`

## Codeplug read / write

The codeplug is **type-based**, not a flat image. Each data category is read/written
separately by a numeric **data type**, in **1024-byte pages**. Page 0 of a read tells you
how many pages that type has. Everything is wrapped in the frame above (so every request
and reply is CRC-checked).

`PAGE = 1024`. Reference implementation: `src/protocol/rdtp.ts` (frame builders),
`src/main/reader.ts` (read loop), `src/main/writer.ts` (write loop).

### Read exchange

1. **Handshake** once (above). The radio replies with a frame; a reply whose first 4
   bytes are `"RDTP"` means it's listening.
2. For each data type, request **page 0**, then pages `1 … total-1`. No host ACK is sent
   between read pages — you just request the next page.

**Read-request body (8 bytes):**
```
offset size field
0      1    dataType
1      1    dataCode = 0x02
2      4    00 00 01 00     (fixed)
6      2    pageIndex  (LITTLE-ENDIAN uint16, 0-based)
```

**Read-reply body** (inside the RDTP frame; `bodyLen` at frame offset 12 gives its size):
```
offset size field
0      4    reply header (echo/status)
4      2    pageCount  (LITTLE-ENDIAN uint16 — total pages for this type; valid on page 0)
6      N    payload    (the codeplug bytes for this page; up to 1024)
```
So: send read-request page 0 → read `pageCount` from reply bytes 4–5 → concatenate each
page's `payload` (bytes 6…) for pages `0 … pageCount-1`. Concatenated payloads form that
type's region of the assembled image (see the block table below).

### Write exchange

Handshake, then for each dirty type send its pages in order; the radio replies with an
**ACK frame** (again, any reply starting `"RDTP"`) per page before you send the next.

**Write-request body (6-byte header + data):**
```
offset size field
0      1    dataType
1      1    00
2      2    pageIndex  (LE uint16)
4      2    pageCount  (LE uint16 — total pages being written for this type)
6      N    data       (this page's bytes, up to 1024)
```

Writing is per-type and self-contained — e.g. editing settings only rewrites the settings
type. (The firmware region is **not** reachable this way; flashing uses YMODEM, separate.)

## Assembled image & block table

The reference implementation reassembles the paged types into one **1,065,300-byte image**
(`BLOB_SIZE`), each type at a fixed offset. Decoders can work on that image, or per-type.
`dataType → name → offset` (from `src/codeplug/layout.ts`):

| type | name | offset | notes |
|---|---|---|---|
| 3 | radioInfo | 14 | model/serial/hw/fw strings |
| 4 | radioVer | 82 | version block |
| 6 | settingData | 92 | general/basic settings (148 B) |
| 7 | zoneData | 240 | zones (stock 48-B rec / MassiOS 80-B rec) |
| 8 | chData | 3442 | channels — `[u16 count][3000×u16 index][count×64-B record]` |
| 9 | vfoChData | 201444 | VFO A/B channels |
| 11 | scanData | 201644 | scan lists |
| 12 | vfoScanData | 205262 | VFO scan |
| 34 | dmrBasic | 205330 | default radio id / preamble / call-hang times |
| 30 | radioIdList | 205346 | DMR radio-id list |
| 32 | FavoriteContactList | 206116 | priority contacts (5000-slot block) |
| 33 | RXGroupList | 556118 | RX group lists (250-slot) |
| 35 | EncryptInfo | 625620 | encryption keys (5 groups × 32) |
| 13 | alarmData | 634590 | alarm/emergency systems |
| 14 | fMData | 634848 | FM broadcast presets |
| 15 | dTMFData | 635648 | DTMF systems + ANI settings |
| 37 | OneTouchCall | 636780 | one-touch slots (6 × 8-B record) |
| 42 | roamData | 636842 | roaming |
| 36 | QuickText | 1058795 | quick-text / SMS presets |
| 31 | *(address book)* | — | bulk DMR contact DB; `[u32 count][68-B records]`, read-only, huge |

Most list blocks follow the universal shape **`[u16 count][MaxCount×u16 index][MaxCount×record]`**.

## Field map

The byte-level field map for every block is the codec itself, which is plain offset/bit
math (no vendor code): **`src/codeplug/hd2.ts`** — one `parseX`/`writeX` pair per block,
each headed by a comment giving the record size and field offsets. Read that as the map.

Everything there was recovered in the **change-one-field → diff → offset** style, verified
on real hardware. Two worked examples (both found by capture-diff this way):

- **Private/Group Call Hangup Time** → `dmrBasic` (type 34) byte **+6**, `uint16-LE`,
  stored as **seconds × 10** (5 s = 50, 10 s = 100). Set it in the CPS, write, re-read,
  diff → only that byte moves.
- **One-Touch record** (type 37, 8 bytes): `b0`=Call Mode (0x00 Digital / 0xff None),
  `b1`=Call Type (0 Voice Call / 1 Quick Text / 0xff None), `b2`=Quick Text index (0-based,
  0xff None), `b3–5`=Call List (contact index, u24-LE), `b6`=Call List Type (0 Priority /
  1 Local / 0xff None), `b7`=unused (0xff).

> Reference only: the stock CPS was decompiled locally to recover the *protocol* framing;
> that decompiled vendor source is **not** included here, and the field map above comes from
> black-box capture-diffs, not from vendor code.
