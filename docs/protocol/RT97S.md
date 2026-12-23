# Retevis RT97S GMRS repeater serial protocol

These are interoperability notes on how Massi CPS reads and writes the Retevis RT97S. The RT97S is a
GMRS repeater with 16 channel presets and a small settings block. The transport and codec started as
a port of CHIRP's `chirp/drivers/retevis_rt97s.py`. They were then corrected to match the stock
Retevis CPS (RetevisCps, RT97 model) using an OEM-oracle audit on 2026-12-21. Where Massi now differs
from CHIRP, it follows the OEM. Those differences are flagged **Delta**.

This document covers the wire format only. It contains no vendor code.

Reference implementation:
- `src/main/rt97.ts` (transport)
- `src/codeplug/rt97.ts` (codec)
- `radio:readRT97` and `radio:writeRT97` in `src/main/main.ts`

## Link

- **9600 baud, 8-N-1**, no flow control.
- The cable is a USB-serial lead with a CH341 chip (VID `1a86`).
- Massi picks the port the same way for all of its serial radios. It takes the first port with VID
  `1a86`, `10c4`, `0403`, `067b` or `28e9`, or a path matching `usbserial|wchusb|SLAB`.

## Frames and commands

Commands are raw bytes. There is no framing and no CRC. `ACK = 0x06`. Addresses are **big-endian u16**.
The block size is always **0x10**.

| dir | bytes | meaning |
|---|---|---|
| H→R | `52 aH aL 10` (`'R'`) | read 16 bytes at addr |
| R→H | `57 aH aL 10` + 16 data + `cs` (`'W'`) | read reply, 21 bytes. Massi checks the addr/size echo and the checksum. |
| H→R | `57 aH aL 10` + 16 data + `cs` | write block |
| R→H | `06` | write ACK |
| H→R | `45` (`'E'`) | exit. Sent **after a read only**. |

The host sends no ACK between read blocks. It simply issues the next `R`.

**Checksum (`cs`):** an 8-bit sum (mod 256) of the 16 data bytes only, not the header. CHIRP calls this
`checksum_8bit`.

## Enter and ident

This sequence opens every session, both read and write:

```
H→R  "PROGRAM" (50 52 4F 47 52 41 4D)   R→H  06
H→R  02                                  R→H  8-byte ident; first 5 bytes = "P3118"
H→R  06                                  R→H  06
H→R  07                                  R→H  4E
```

Massi rejects the radio if any reply byte differs. It also rejects an ident that does not start with
ASCII `P3118`. The remaining 3 ident bytes are not checked.

**Retry every step like the OEM.** The OEM (`SendPageData`) sends each command — every handshake
step and every `R`/`W` block — waits up to **600 ms** for the expected reply, and resends, up to
**15 times**. It also waits 100 ms after opening the port. Massi does the same. This matters: right
after a session ends, the repeater ignores commands for a few seconds, so a single-try client fails
a write that follows a read (seen on hardware 2026-12-23; the radio was untouched).

## Read

1. Run the enter/ident sequence.
2. Issue `R` for each 16-byte block from `0x000` through `0x330`. That is **52 blocks**, covering
   `0x000–0x33F`.
3. Send `E`.

The on-wire sequence is `PROGRAM, 02, 06, 07, R×52, E`. This matches the OEM's sequence exactly, as
captured with the OEM code talking to an emulated RT97 on a pty.

Massi keeps a **0x03C0-byte image buffer**. Bytes `0x340–0x3BF` are not read and stay `0xFF` in the
buffer.

**Delta:** CHIRP reads the full `0x000–0x3BF`, which includes the calibration area. The OEM does not
read that area, and neither does Massi.

## Write

1. Run the enter/ident sequence.
2. Send `W` for each 16-byte block from `0x000` through `0x330`, ascending. That is **52 blocks**.
   The radio sends `06` after each block.
3. Send `E` (then 100 ms). The OEM sends it after a write as well as after a read (its `Write`
   calls `SendFailStr` on success, which sends `45`). An earlier version of this note said "no `E`";
   that was wrong.

The on-wire sequence is `PROGRAM, 02, 06, 07, W×52, E`.

The write is a **baseline overlay**. Massi starts from the image of the last read and changes only
the edited fields. Bytes not tied to any field are preserved. The OEM zeroes those bytes instead;
this difference is intentional.

**Delta:** CHIRP writes up to `0x3BF`. Massi never writes `0x340` or above.

## Memory map

| addr | size | content |
|---|---|---|
| `0x000` | 16 | header. Byte `0x005` bits 4–6 = band selector (see Hazards). Rest **not mapped**. |
| `0x010` | 16 × 16 | channels 1–16 |
| `0x110–0x2FF` | — | not mapped. Preserved. |
| `0x300` | 16 | Embedded Text 1: ASCII, **zero-padded** |
| `0x310` | 16 | Embedded Text 2: ASCII, zero-padded |
| `0x320` | 2 | channel presence bitmap A |
| `0x322` | 2 | channel presence bitmap B (same value as A) |
| `0x330` | 7+ | settings (below) |
| `0x340–0x3BF` | — | **outside the OEM range**. Contains calibration (curve at `0x350–0x36F`). Never read or written by Massi. |

### Channel record (16 bytes)

| off | content |
|---|---|
| 0–3 | RX frequency: `lbcd` (little-endian packed BCD), 10 Hz units. Example: 467.550 MHz = `00 50 75 46`. |
| 4–7 | TX frequency, same encoding |
| 8–9 | RX tone, u16-LE |
| 10–11 | TX tone, u16-LE |
| 12–13 | not mapped. The empty record holds `00 00` here. |
| 14 | bit 4 = power (1 = High, 0 = Low). Bit 3 = bandwidth (1 = 12.5 kHz, 0 = 25 kHz). Other bits preserved. |
| 15 | not mapped. The empty record holds `00` here. |

A slot is empty when **byte 0 = `0xFF`**.

The OEM's empty record, which Massi writes on delete, is `FF×12 00 00 10 00`. It is byte-identical to
what the OEM produces when you clear Rx Freq.

**Tones:** this is a BCD scheme with flag bits, not CHIRP's UV-5R-style index. Values decode as
follows:

| raw value | meaning |
|---|---|
| `0xFFFF` | off. `0x0000` is also decoded as off. Massi writes `0xFFFF` for off. |
| `BCD(Hz × 10)` | CTCSS. Example: 88.5 Hz = `0x0885`. |
| `0x8000 \| BCD(code)` | DCS, normal polarity |
| `0xC000 \| BCD(code)` | DCS, inverted polarity |

### Presence bitmaps

Bit `n` (LSB-first, byte `n >> 3`) is set at both `0x320` and `0x322` for every programmed channel
`n+1`. The OEM recomputes both bitmaps on every write, and Massi does the same. A channel whose bit is
not set can be ignored by the radio.

### Settings at 0x330

| addr | bits | field |
|---|---|---|
| `0x330` | bit 0 | Tail Tone Eliminate |
| `0x331` | bit 6 | Transit |
| `0x331` | bit 4 | Key Lock (0 = Manual, 1 = Auto, as shown in Massi's UI) |
| `0x334` | byte | Squelch level, 0–9 |
| `0x336` | byte | Relay (tail) Delay. 0 = OFF; 1–9 shown as-is. |

All other bits in these bytes are preserved.

## Field map

The codec is the field map: `src/codeplug/rt97.ts`. It has the channel parse/encode, settings,
embedded text, bitmap recompute and checksum.

The OEM exposes three pages:
- **Channel:** Rx/Tx Freq, RX/TX tone, Band Width, Power
- **Setting:** the 7 fields above
- **Info:** the band selector

## Hazards

- **Never write `0x340` or above.** That range is calibration. The OEM never touches it. Writing
  CHIRP's full range overwrites the calibration with whatever the image holds. In Massi's buffer that
  would be `0xFF`, because Massi never reads that range.
- **Recompute both presence bitmaps** on every write. Otherwise an added channel, or a factory-reset
  channel set, can be ignored, and a deleted channel can linger.
- **To delete a channel, write the OEM empty record** (`FF×12 00 00 10 00`) and clear its bitmap bit.
  Leaving the old record in place keeps the channel on the radio.
- **Don't send `E` after a write.** The OEM never does.
- **Band selector:** header byte `0x005` bits 4–6 hold the OEM Info page's band choice:
  450–520, 350–390, 136–174 or 400–520 MHz. Changing it in the OEM clears all 16 channels. Massi does
  not decode or write this field. Its "Reset to Factory GMRS Channels" tool only rebuilds the 16
  channel records from the 8 GMRS pairs. The exact value for each band is **not mapped**.
- **Channels are slot-addressed.** A new channel takes the first free slot. The OEM's defaults for a
  new channel are tones off, High power, 12.5 kHz.

## Status

- The codec was verified byte-identical on a real RT97S (2026-11-30).
- **OEM-oracle audit, 2026-12-21:** The stock CPS's own RT97 codec was run headless. Its decode of a
  12-channel image with every tone kind and all settings had **0 mismatches** against Massi.
- The wire sequence was checked against the OEM talking to an emulated radio. Massi's read and write
  sequences are identical to the OEM's.
- An end-to-end test of the real app against an emulated RT97 (read, delete, add, write) changed only
  the new slot's bytes, the bitmaps, and nothing at or above `0x340`.
- **Hardware write test, 2026-12-23: passed.** A one-channel edit written by Massi changed exactly the
  expected 3 bytes; the stock Retevis CPS then read the repeater clean with that edit; the original was
  restored byte-identical. (The range limit, bitmap recompute, delete record and zero-padded text are
  all exercised by that path.)
- **OEM codeplug file** (`.json`, File ▸ Open/Save in the Retevis CPS): Newtonsoft JSON of
  `{SettingData, ChannelData[16], RadioType, ParaInfo}`; `ParaInfo.FreqType` = the band (header byte 5).
  Massi's `src/codeplug/rt97_file.ts` converts both ways; every section is text-identical to the OEM's
  own Save, and file → bytes matches the OEM's encoder. Top-level key order follows a .NET Hashtable and
  varies between OEM runs — compare by content.
