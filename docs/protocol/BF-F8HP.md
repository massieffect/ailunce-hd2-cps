# Baofeng BF-F8HP serial protocol (UV-5R family)

Interoperability notes for how Massi CPS reads and writes the Baofeng BF-F8HP. **The protocol
is CHIRP's.** Massi's driver is a direct port of CHIRP `chirp/drivers/uv5r.py`, with the same
magics, block sequence and `MEM_FORMAT` offsets. Because of that, the two driver files are
GPLv3; see `NOTICE.md`. There is no Baofeng vendor CPS to check against, so CHIRP is the
reference. This page covers what Massi actually sends, where it differs from CHIRP, and what
has been verified. It does not re-teach uv5r.py.

Reference implementation: `src/main/uv5r.ts` (transport), `src/codeplug/bff8hp.ts` (codec),
`radio:readBFF8HP` / `radio:writeBFF8HP` in `src/main/main.ts`.

## Link

- **9600 baud, 8-N-1**, no flow control. The cable is the usual Baofeng K-plug USB-serial lead.
- Port auto-pick: the first port whose USB VID is in `1a86`/`10c4`/`0403`/`067b`/`28e9`
  (CH34x, CP210x, FTDI, Prolific, GD32), or whose path matches `usbserial|wchusb|SLAB`.
- There is no explicit exit command. The session ends when the port closes, as in CHIRP.

## Frames / commands

The protocol uses raw bytes with no framing or CRC. `ACK = 0x06`. Addresses are
**big-endian u16 radio addresses**.

| dir | bytes | meaning |
|---|---|---|
| H→R | `53 aH aL sz` (`'S'`) | read `sz` bytes at `addr` |
| R→H | `06` | ACK of the read request. **Not sent for the first read of a session.** |
| R→H | `58 aH aL sz` + `sz` data (`'X'`) | read reply. Massi checks the header echo: addr and size must match. |
| H→R | `06` | host ACK after each read block. Massi then sleeps 50 ms. |
| H→R | `58 aH aL len` + `len` data (`'X'`) | write block |
| R→H | `06` | write ACK. Massi sleeps 50 ms before waiting for it. |

Massi reads in **0x40-byte** blocks and writes in **0x10-byte** blocks, the same sizes as CHIRP.
There is no checksum on the payload. Integrity rests on the header echo and the ACKs.

## Ident

This is CHIRP's `_do_ident`. Massi tries two 7-byte magics, in this order. Both are the
CHIRP `MODEL_291` / `MODEL_A58` magics that CHIRP uses for the BF-F8HP:

```
MAGIC_291 = 50 BB FF 20 12 07 25
MAGIC_A58 = 50 BB FF 20 14 04 13
```

1. Send the magic **one byte at a time with a 10 ms gap**. The radio answers `06`.
2. Send `02`. Read up to 12 bytes, stopping after a `DD` byte.
   - 8 bytes returned: that is the ident.
   - 12 bytes returned: the ident is `r[0] r[3] r[5] r[7..11]` (CHIRP's 12-to-8 squeeze).
   - Any other length is a failure.
3. Send `06`. The radio answers `06`; this is the clone accept.

If ident fails, Massi waits 2 s and tries the next magic. CHIRP stops after one pass; Massi keeps
cycling both magics for up to **20 s**, because right after a clone session the radio ignores the
ident for a few seconds (a write straight after a read failed that way on hardware, 2026-12-23,
radio untouched). The 8-byte ident becomes bytes 0–7 of the image.

## Read (download)

The read happens right after ident, in one session:

1. Firmware probe reads of 0x40 bytes at radio `0x1E80` (this is the first command, so no ACK
   comes back), then `0x1EC0`, then `0x1FC0`. Massi discards the results. They only reproduce
   CHIRP's read sequence and its first-command state.
2. **Main:** radio `0x0000–0x17FF` in 0x40-byte blocks. Radio address `A` goes to image offset `A + 8`.
3. **Aux:** radio `0x1EC0–0x1FFF` in 0x40-byte blocks. Radio address `A` goes to image offset `A − 0x6B8`.

The result is a **0x1948-byte image**: `[8 B ident][0x1800 main][0x140 aux]`. Every image offset
in this document, and in the codec, matches CHIRP's `#seekto` values.

## Write (upload)

Ident runs again in a fresh session, and then come the 0x10-byte writes. Massi does **not** run
CHIRP's firmware-version comparison before uploading.

| region | image offsets | radio addresses |
|---|---|---|
| main 1 | `0x0008–0x0CF7` | `0x0000–0x0CEF` |
| main 2 | `0x0D08–0x0DF7` | `0x0D00–0x0DEF` |
| main 3 | `0x0E08–0x1807` | `0x0E00–0x17FF` |
| aux: power-on msg | `0x1828` | `0x1EE0` |
| aux: VHF squelch presets | `0x18A8` | `0x1F60` |
| aux: UHF squelch presets | `0x18C8` | `0x1F80` |
| aux: TX limits / TX-enable | `0x1908` | `0x1FC0` |

The main ranges are CHIRP's. They skip radio `0x0CF0–0x0CFF` and `0x0DF0–0x0DFF`.

**Delta from CHIRP:** CHIRP uploads the whole aux range. Massi writes only those **four** 16-byte
aux blocks. Each one is written back whole from the read baseline, so any non-setting bytes in
those blocks pass through unchanged. No other aux, calibration or firmware block is ever written.

The write starts from the last image read from the radio. A memory that was **not edited is left
untouched**. An **edited or added memory is rebuilt exactly like CHIRP `set_memory`**: the 16-byte
record is zeroed first, then every field is written (so an "off" tone is stored as `0000`, and stray
unmapped bits are cleared). A deleted memory = CHIRP `erase_memory` (record + name all `FF`).

## Memory map (image offsets = CHIRP `#seekto`)

| offset | size | content |
|---|---|---|
| `0x0000` | 8 | ident (not on radio) |
| `0x0008` | 128 × 16 | channels |
| `0x0B08` | 15 × 16 | PTT-ID / S-CODE DTMF codes (5 digits + 11 pad) |
| `0x0C92` | 3 | alarm code |
| `0x0CB2` | 5 | ANI code. `0x0CB7` = ANI ID (bits 1:0); `0x0CBA`/`0x0CBB` = DTMF speed on/off |
| `0x0E28` | ~0x58 | settings struct (`BF_SET`). Work-mode MR A/B channel at `+0x56`/`+0x57` |
| `0x0F10` / `0x0F30` | 0x20 each | VFO A / VFO B |
| `0x1008` | 128 × 16 | names: 7 ASCII bytes, **0xFF-padded**, + 9 pad bytes |
| `0x1808–0x1947` | 0x140 | aux (radio 0x1EC0–): 6+ power-on msg `0x1818`, power-on msg 1/2 `0x1828`/`0x182F`, firmware msgs `0x1838`/`0x183F`, VHF/UHF squelch `0x18A8`/`0x18C8`, TX limits `0x1908–0x1911` |

**Channel (16 B):** rx `lbcd[4]` and tx `lbcd[4]` (10 Hz units; tx `FF×4` means receive-only),
rxtone u16-LE, txtone u16-LE, `+0x0C` low nibble = S-CODE, `+0x0E` bits 1:0 = power
(0 = High 8 W, 1 = Mid 4 W, 2 = Low 1 W), `+0x0F` = wide (bit 6), BCL (bit 3), scan (bit 2),
PTT-ID (bits 1:0). An empty slot has `rxfreq[0] == 0xFF`.

**Tones:** same as CHIRP. `0x0000` or `0xFFFF` means off, and Massi preserves whichever of the
two was there. A value ≥ `0x0258` is CTCSS in tenths of a Hz. Otherwise the value is a DCS index
into the sorted `UV5R_DTCS` list (CHIRP's codes + 645): `idx+1` for normal polarity, `idx+1+0x69`
for inverted.

## Field map

The codec is the field map: `src/codeplug/bff8hp.ts`. That file contains `BFF8HP_SETTINGS_SCHEMA`
(label, offset, kind and options per setting) plus the channel, DTMF and VFO parse/encode pairs.
The option lists come from CHIRP. The aux offsets were also confirmed against a hardware read on
2026-12-01.

**Deletes** follow CHIRP `erase_memory`: the 16-byte record and the 16-byte name are both set to
`0xFF`. A new channel goes into the first free slot, because channels are addressed by slot.

## Hazards

- **Step list:** this firmware uses CHIRP's **STEP291_LIST** (… 12.5, **20.0**, 25.0, 50.0),
  not the 6-entry STEP_LIST. With the wrong list, 20 kHz and 25 kHz get swapped.
- **VFO bandwidth** has the opposite polarity from the channel bit: in CHIRP `vfo.widenarr`,
  0 = Wide, but in the channel record, wide bit 0 = Narrow.
- **DTMF speed** bytes index CHIRP `DTMFSPEED_LIST` (50–2000 ms). They are not raw milliseconds.
- Massi never writes calibration or firmware aux blocks. Writing the aux range wholesale (as
  CHIRP does) is outside what Massi has verified.
- The first read of a session gets **no ACK** after the `S` command. If your code waits for one,
  it will time out.

## Status

- Hardware-tested read/write on a real BF-F8HP (owner-confirmed). The radio-select card is
  **Ready** as of 2026-12-17.
- **CHIRP-oracle audit 2026-12-21:** CHIRP uv5r.py was run headless on a real radio image.
  Result: **128/128 channels identical** (name, freqs/split, CTCSS/DCS N/I/cross, power, mode,
  skip, S-CODE, PTT-ID, BCL). All 100 CHIRP settings map to Massi fields with equal values. Aux
  power-on, firmware messages, TX limits and service squelch all equal CHIRP's decode. For the
  same edits, CHIRP `set_memory`/`erase_memory` and Massi's encoder produce **byte-identical**
  output. The fixes from that audit (step list, VFO bandwidth, DTMF speed, delete, slot
  assignment) were re-run on hardware in the 2026-12-23 test below.
- **Hardware write test, 2026-12-23: passed.** A one-memory edit written by Massi changed exactly the
  expected 6 bytes (power byte + name); CHIRP then read the radio clean (only that memory changed, all
  settings equal); the original was restored byte-identical.
- **CHIRP `.img` file:** the 0x1948-byte image followed by `00 FF "chirp" EE "img" 00 01` and base64
  JSON metadata (`rclass`, `vendor`, `model`, `variant`, `chirp_version`; Python `json.dumps` spacing).
  A Massi save of a radio read is byte-identical to the `.img` CHIRP saves from the same radio.
