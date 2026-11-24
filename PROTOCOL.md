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

## Codeplug read / write (next to document)

- The codeplug is **type-based**, not a flat image. Each data category is read/written
  separately by a numeric **type** (`NewCloneTypeEnum`): channels, settings, DTMF, tone,
  **band/region**, **introScreen (boot image)**, channel-name-ext, radioId list, FM,
  VFO-scan, roam, address-book contacts, …
- Transfers are paged in **1024-byte** blocks; total HD2 codeplug ≈ **650 KB**.
- Read: request a type for *pageCount* pages. Write: send each type's bytes in 1024-byte
  pages. Each page is CRC-16 verified.
- The per-type request/response body layout and the field maps of each category
  (`HD2_Channel`, `HD2_Setting`, `HD2_Para`, band/region, boot image) are the next items
  to document, then port.

> Reference only: the stock CPS was decompiled locally to recover these facts. That
> decompiled vendor source is **not** included in this repo.
