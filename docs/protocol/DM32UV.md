# Baofeng DM-32UV serial protocol (codeplug read/write)

Interoperability notes for the Baofeng **DM-32UV** (identifies as **`DP570UV`**; same radio as the DP570UV) codeplug
protocol. This is the **wire format and memory layout** (facts), recovered by observing the stock CPS on the wire,
diffing CPS-saved files, and black-box tests on a real radio. No vendor code is reproduced here. Where something is
not known it says **not mapped**.

Reference implementation (the code is the truth): `src/main/dm32.ts` (session, read/write, list writer),
`src/codeplug/dm32.ts` (record codecs), `src/codeplug/dm32_csvdb.ts` (CSV Contacts address book).
Tested firmware: **DM32.01.L01.048** (stock CPS "DMR Radio" V1.45 / Baofeng CPS v1.60 used as oracles).

> ⚠ **NEVER WRITE THE CALIBRATION PAGE — logical block `0x02`.** It holds the RF alignment / calibration data.
> Find it by its block-id byte (`page[0xFFF] == 0x02`), never by address. The reference `writePage()` throws if the
> outgoing page carries id `0x02`, and the settings encoder skips any field located in block `0x02`. One CPS field
> (DTMF ▸ Special Call ▸ "Other Side Code", block `0x02` @`0xFE8`) lives there — expose it **read-only**.

## Link

- USB programming cable with a **CH340-class** USB-serial bridge (VID `1a86` in practice; the app also accepts
  CP210x/FTDI/Prolific VIDs). **115200 baud, 8-N-1, no flow control.**
- **No framing, no checksum, no CRC.** Commands are raw bytes / ASCII words; integrity is only the expected reply.
- Open settle: wait 400 ms, flush input, 200 ms, flush, 200 ms. Ending the session = close the port (DTR drop
  resets the radio out of program mode); wait ~400 ms before reopening.
- The CH340 occasionally drops bytes mid-page: retry a failed page read (reference: 3 attempts, 120 ms backoff).

## Handshake / identify

All steps in order; any unexpected reply = abort.

| step | host sends | radio replies |
|---|---|---|
| 1 | ASCII `PSEARCH` (`50 53 45 41 52 43 48`), wait ~150 ms | 8 B: `06` + 7-char model (`"DP570UV"`). Accept if model matches `DP570` / `DM32` / `DM-32`. |
| 2 | ASCII `PASSSTA` | 3 B, byte0 must be `0x50` (observed `50 00 00`) |
| 3 | ASCII `SYSINFO` | 1 B `06` |
| 4 | V-frame queries (below), optional | |
| 5 | Radio-info query `47 00 00 00 00 01` (optional) | `53` + 5 header bytes, then 256 B info block |
| 6 | `FF FF FF FF 0C` + ASCII `PROGRAM` | `06` |
| 7 | `02` | `FF` × 8 |
| 8 | `06` | `06` → now in program mode |

Steps 6–8 are sent ~10 ms apart. The `0x0C` byte in step 6 is not mapped (constant).

**V-frame query:** send `56 00 00 00 <id>` → reply `56 <id> <len>` + `len` bytes. Known ids:

| id | content |
|---|---|
| `0x01` | firmware string, ASCII (e.g. `DM32.01.L01.048`) |
| `0x03` | build date ASCII · `0x04` baseband/DSP version · `0x05` RF version · `0x0B` another version string (meaning not mapped) |
| `0x09` | record (voice-recording) store range, 8 B — zero-size on fw 048 (record function absent); format not mapped |
| `0x0A` | main-config range, start/end u32 LE (`0x001000..0x0C8FFF`). The reference code hard-codes this range. |
| `0x0F` | **CSV Contacts DB base**: bytes 0..3 = u32 LE start address (4 KB aligned, ≥ `0x100000`; `0x278000` observed) |
| `0x10` | **CSV Contacts capacity**: 3-byte LE record count (150000 observed on fw 048; community docs show 50000 on other fw) |

The stock CPS sends `0x0F` then `0x10` (same order) before PROGRAM when it touches the CSV Contacts DB.

**Radio-info block** (read-only, from step 5): 16-byte ASCII strings, `00`/`FF`-terminated — Serial @`0x30`,
Hardware version @`0x40`, Firmware @`0x50`. Older firmware may not answer; treat as optional.

Embedded-info only (no PROGRAM mode): steps 1–3 then V-frames; safe at any time.

## Read exchange

Page size **4096 (`0x1000`)**, 24-bit little-endian addresses.

```
request  (6 B):  52  addr[0] addr[1] addr[2]  len_lo len_hi        (len = 00 10 for a page)
reply:           57  addr[0] addr[1] addr[2]  len_lo len_hi  + len data bytes
```

No host ACK between reads. Reference timing: ~30 ms settle after each page.

- **Main config** = 200 pages, `0x001000 + i*0x1000`, i = 0..199. Byte **`+0xFFF` of every page is its logical
  block id**. `0x00`/`0xFF` = unallocated page.
- The stock CPS first **probes** each page's id byte (`52 <pageBase+0xFFF> 01 00` → 1 byte), then reads only the
  76 allocated pages in full. The reference reads all 200 pages in full (simpler, same result). Either way: build a
  `logical id → physical address` map; **never hard-code physical addresses**.
- If an id appears on more than one page, the reference keeps the **first** (lowest address). Whether the radio
  can hold a stale duplicate is not mapped.

## Write exchange

```
request (4102 B):  57  addr[0] addr[1] addr[2]  00 10   + 4096 data bytes
reply:             06                               (anything else = failure)
```

- Whole-page writes only. The **logical block id travels inside the payload at `data[0xFFF]`** — keep it intact.
- Write the page back to the physical address it was read from. ~150 ms gap after each ACK. No retry on failure.
- Reference strategy (`DM32Session.upload` / `buildDM32EditedPages`): read the whole config → re-encode only the
  edited records into copies of their pages (**raw baseline**: every undecoded byte passes through untouched) →
  send only pages whose bytes actually changed. A one-field edit is typically 1–4 pages.
- Before writing: refuse any page with `data[0xFFF] == 0x02`.

## Memory map — logical block table

**Rule: identify blocks by id byte `0xFFF`, never by address.** The physical location of a block is not stable
(the radio/CPS relocate blocks on save), and CPS `.data` files store pages in a different order from the radio.
When diffing a CPS file against a radio read, pair pages by id. (A CPS-saved `.data` may leave `+0xFFF = 0`; the
reference then falls back to a fixed file-page → id table, `DM32_FILE_LAYOUT` in `src/main/dm32.ts`.)

| id | content | layout summary |
|---|---|---|
| `0x02` | **calibration — NEVER WRITE** | read-only; DTMF Special Call "Other Side Code" @`0xFE8` |
| `0x03` | two-tone / five-tone | 2-tone decode @`0x41` (4×4 B), 2-tone encode @`0x220` (40 B, UTF-16LE names), 5-tone msg code @`0x750` (8×16 B), special call @`0x820` (32×48 B), plus 2T/5T settings |
| `0x04` | general settings (one 4 KB record) | option features, key functions @`0x85–0x93`, work mode @`0x80`, analog one-key @`0x120`, one-touch @`0x200` (5×5 B), Fun+Number @`0x230` (10×7 B), APRS ~`0x301–0x334`, menu flags `0x500–0x507`, BDC1200 settings ~`0xA20` |
| `0x06` | DTMF / analog | DTMF encode @`0x000` (16×16 B), analog contacts @`0x200` (32 B, count @`0x1FF`), BDC1200 contacts @`0xAA0` (20 B, count @`0xA90`), DTMF settings |
| `0x0A` | quick text | count u8 @0, 129-B records @`0x010` (OEM max 20) |
| `0x0B` | talk-group lookup index | see "Talk groups" below |
| `0x0F` | RX group lists | 4-byte **used-slot bitmap** @0 (not a count), 109-B records @`0x010` (max 32) |
| `0x10` | emergency + encryption | digital emergency @`0x000` (20-B rec, max 8), encryption keys @`0x300` (44-B rec, max 32); analog emergency ~`0x0AC` **not mapped** (layout unverified) |
| `0x11` | scan lists | count u8 @0, 57-B records @`0x001` (max 32); VFO-scan settings @`0xE00` |
| `0x12–0x41` | channels (48 B) | `0x12`: count u16 LE @0, records @`0x010` (84 fit); `0x13+`: 85 records from 0. Max 4000. |
| `0x41` tail | VFO A @`0xF9F`, VFO B @`0xFCF` | standard 48-B channel records + VFO-only fields |
| `0x42` / `0x43` | channel → TX contact link | 2 B per channel (see below); VFO A/B links @`0x43`+`0xFFA` / `+0xFFC` |
| `0x44–0x48` | talk groups (24 B) | records @`0x002`, 170 per page; `0x44`+`0x103` = Dual Watch Hang Time (u16, value-matched only) |
| `0x5C–0x64` | zones (145 B) | 28 per page after a 16-B header in `0x5C`; `0x5C`[0] = zone count; `0x5C`[1]/[3]/[5]/[7] = current ch A / ch B (1-based in zone) / zone A / zone B. Max 250. |
| `0x65` | roaming zones (33 B) | count @0, Auto Roaming @1, Timer (min) @2, Roaming Zone @3, records @`0x010` (max 64) |
| `0x66` | roaming channels (26 B) | records from 0, count u8 @`0xFF0` (max 150) |
| `0x67` | DMR radio IDs (16 B) | count u8 @0, records @`0x010` (id u24 LE @+0, name 13 B @+3; max 64) |
| others | — | preserve byte-for-byte; **not mapped** |

**Channel → TX contact link** (`0x42`/`0x43`): channel n (1-based) ≤ 2047 → block `0x42` @`(n-1)*2`; else block
`0x43` @`(n & 0x7FF)*2`. `contactSlot = ((b0>>4)<<8) | b1` (1-based **storage slot** in the talk-group table, 0 =
none); `b0` bit0 = digital flag; other `b0` low bits preserved. Map by slot, not by list position (tables have holes).

**Talk groups** (`0x44–0x48`, 24 B): name 16 B @+0, DMR id u24 LE @+`0x11`, call type @+`0x14` = **3 Private /
4 Group / 5 All Call** (byte `0x10` is not the call type). Deleted slot = name `FF`×16 + id 0.
**Lookup index** (`0x0B`) — the radio's contact menus and ID→name lookup use it; **rebuild it on every talk-group
write**: `[0..1]` u16 N in use · `[2..3]` u16 number that are Group Call · `[0x10..]` free-slot bitmap (bit=1 → slot
free, LSB first) · `[0x100..]` N entries sorted by name (byte order) · `[0x740..]` N entries sorted by DMR id. Entry =
`(slot+1) | (callTypeByte << 12)`; unused entries `0xFFFF`. Readers must honor the bitmap (the CPS leaves stale names
in freed slots). Reference: `rebuildDM32TgIndex`, reproduces both the radio's index and a CPS rebuild byte-for-byte.

**Encodings used throughout:** frequency = 8 BCD digits, value in 10 Hz units, stored **little-endian** (4 B; `FF`×4 =
no TX freq). CTCSS = Hz×10 as 4 BCD digits `[low, high]` (127.3 → `73 12`). DCS: high byte `0x80` normal / `0xC0`
inverted | hundreds; low = tens<<4 | ones. `FF FF` or `00 00` = no tone. Names are ASCII, `00`-terminated; the CPS
does not zero-pad, so preserve trailing bytes.

## Field map

The byte-level field map for every record is the codec itself — plain offset/bit math, each block headed by a comment
giving record size, offsets and how each was proven:

- `src/codeplug/dm32.ts` — `parseDM32Channel`/`encodeDM32Channel` (48-B channel; note `0x1D` bits are **mode-dependent**:
  digital = Private Confirm b7 / Short Data b6 / TDMA b5 / TS b4 / CC b3-0, analog = VOX / Scramble / Compander;
  Encryption = `0x1F` b6), `parseDM32Vfo`, `parseDM32Zone`, `parseDM32ScanList` (dialog-exact offsets, incl. `0x0B`
  count *including* the implicit "Current Channel"), `parseDM32RadioId`, `parseDM32QuickText`, `parseDM32RxGroup`
  (members = up to 32 × u24 LE **DMR id** @+`0x0C`, zero-terminated), `parseDM32Contact`, `parseDM32RoamChannel`,
  `DM32_SETTINGS_SCHEMA` (every settings field: block, offset, bit/shift, scale/bias), `DM32_REC_SCREENS` (emergency,
  encryption, roaming zone, 2-tone, 5-tone, one-key, DTMF, BDC1200, analog contacts).
- `src/codeplug/dm32_oemopts.ts` — generated OEM option-list texts/indexes for settings combos.
- `docs/DM32_OFFSETS.md` — provenance notes (some entries there are historical; where it disagrees with the codec,
  the codec wins).

Encryption records hold key material: structure only — +0 Entry ID, +1 name 10 B, +`0x0B` type (0 None, 1 Custom,
2 ARC4, 3 AES-128, 4 AES-256), +`0x0C` key 32 B.

## Structural list writes (Add / Delete / Insert / Reorder)

Each list = **packed records + a count** (the radio reads only `count` records). The count must be written — the
earlier reference omitted it and adds/deletes never took effect. Semantics (captured from the CPS, reference
`writeDM32List` + `DM32_LIST_SPECS` / `DM32_REC_LIST_SPECS` in `src/main/dm32.ts`):

| list | count location |
|---|---|
| channels | u16 LE @ `0x12`+0 |
| zones · scan lists · radio IDs · quick text | u8 @ byte 0 of `0x5C` · `0x11` · `0x67` · `0x0A` |
| RX groups | `0x0F`[0..3] **used-slot bitmap** (bit k set for k < n, cleared above) |
| roaming channels · roaming zones | u8 @ `0x66`+`0xFF0` · `0x65`+0 |
| analog contacts · BDC1200 | u8 @ `0x06`+`0x1FF` · `0x06`+`0xA90` |
| emergency · encryption | no count: list ends at the first empty name |

- **Delete/move:** later records shift up; each moved record's **fields** are re-written into the destination slot's
  existing bytes (undecoded residue stays with the slot). Exception: quick text copies the whole record. A moved channel
  gets `0x19` b1-0 cleared (CPS behaviour).
- **Vacated tail slot → the list's blank record:** channels = name `FF`×16 only (rest left as is); zone = zeros + name
  `FF`; scan = zeros + name `FF`×11 + hang byte `0x0D`=1; radio ID = `00 00 00` + `FF`×12 + `00`; RX group = `00` +
  `FF`×11 + zeros; encryption = `00` + `FF`… ; emergency / analog contacts / roam channel / quick text = all `FF`.
- **Add:** new fields are patched onto whatever the tail slot holds; a record inserted inside the old list starts from
  the CPS channel template. Emergency Add also sets +`0x0F` = 5. Encryption ID (byte 0) = row number, re-numbered.
- **References are by channel number / DMR id / slot**, so a structural op must re-map: zone + scan members, scan
  priority/designated channels, emergency revert channel, roam-zone members, zone header, channel→scan/RX/emergency/
  encryption/radio-ID refs, TX contact links (moved with their channel), and the talk-group index.
- Talk groups are not packed: new ones take the lowest free slot; delete blanks the slot and clears its links.

## CSV Contacts (DMR address book) — separate region, own read/write

Not part of the 200-page config and has **no block-id byte**. Located via V-frames `0x0F` (base) / `0x10` (capacity).

- **Read:** handshake with the two V-frames, PROGRAM, read page 0 at `base`; `count` = u32 LE @0 (`0xFFFFFFFF` or
  > capacity = erased → 0); then read pages 1 … `ceil(count/44)-1` at `base + k*0x1000`.
- **Write:** write exactly `max(1, ceil(count/44))` pages from `base` (same `57` command); nothing else. Refuse any raw
  write outside `[base, base + ceil(capacity/44)*0x1000)`.
- **Page 0** = `[u32 LE count][12 × 00]` then 44 records; **pages 1..** = 44 records from offset 0; records never span pages.
- **Record 92 B:** name 16 B (`00`-padded) · DMR id **u32 LE** @`0x10` · repeater/callsign 8 B @`0x14` · city 16 @`0x1C` ·
  province 16 @`0x2C` · country 16 @`0x3C` · remark 16 @`0x4C`. The last five: text + `00` then `FF` fill; empty = all `FF`
  (so max 7 / 15 chars). Page buffers start zeroed.
- Encoder output is byte-identical to the CPS on the wire. CPS CSV file: header
  `No.,ID,Repeater,Name,City,Province,Country,Remark,Type,Alert Call`, CRLF.

## Hazards

- ⚠ **Calibration block `0x02`: never write** (see top). Also never write pages whose id you didn't read.
- Locate everything by block id; a stale `logical id → address` map from a previous session may be wrong after the
  radio or the CPS has written. Re-read before writing if anything else touched the radio.
- Raw baseline is mandatory: unmapped bytes inside known records (and every unmapped block) carry real data.
- Settings block `0x04` menu-enable flags `0x500–0x507` and other partially-mapped bytes: read-modify-write only.
- A stock-CPS write also changes ~3 unrelated bytes (seen in `0x14`@`0x438`, `0x5C`@3/@7) — expect noise when diffing.
- Scan record `0x0B` count is off by one vs the visible list (includes "Current Channel"); size members by scanning.
- The CPS scan-list Delete leaves a moved list's Designated TX (`0x0F`) in the old slot — a CPS bug; don't copy it.
- Talk-group writes without rebuilding `0x0B` leave the radio's contact menus/lookup inconsistent.
- Closing the port resets the radio; don't reopen within ~400 ms.

## Not mapped

Analog Emergency record (block `0x10` ~`0x0AC`); `0x0C` byte in the PROGRAM command; V-frame `0x0B` meaning; record
(voice recording) store format (absent on fw 048); unused bits in channel `0x1A` (b6, b3, b1-0) and scan `0x15–0x17`/`0x38`;
VFO "Freq Shift Direction" byte; whether duplicate block ids can occur. Dual Watch Hang Time (`0x44`+`0x103`) is
value-matched, not diff-confirmed. Other firmware versions untested.

## Status (hardware-verified on a real DM-32UV, fw 048)

- **Read:** all 76 allocated pages byte-identical to the stock CPS read; every assembler round-trips 0-diff.
- **Field write:** settings bit + talk-group call type + new talk group as a channel's TX contact (4 pages: `0x04`,
  `0x42`, `0x0B`, `0x44`) → stock CPS then read exactly those changes; restore re-read byte-identical (201/201 pages).
- **Structural write:** deletes + adds across 9 lists, 13 pages → every written block equal to the reference build when
  read by the stock CPS; restored byte-identical. Offline harness: 31 CPS before/after file pairs all byte-identical.
- **CSV Contacts:** read from radio; write to radio read back exactly by the stock CPS; restored.
- **Never exercised:** writes to block `0x02` (refused by design).
