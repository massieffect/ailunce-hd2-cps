# Ailunce HD2 V1 — Settings/Config WRITE protocol (captured from stock CPS V1.10)

Captured 2026-11-25 by bridging the stock RETEVIS Ailunce HD2 V1.10 CPS (in a Win11-ARM UTM VM,
via an emulated FTDI COM3) to the real radio through `tools/serial-bridge.cjs`.
Raw logs: `tools/stock-cps-capture-*/`. Radio firmware: HD-HD2PA-C7000-V2.0.7.bin.

All frames: `68 <bank> <cmd> ... 10`. Bank 0x0F = config/settings partition (byte-addressed).
Bank 0x31 = bulk 4 KB blocks (channels/contacts — Massi already does this).

## The config-partition WRITE sequence (what Massi was MISSING)

Massi already does `68 31` bulk writes and `68 0f 00` reads, but it NEVER sent the 0x0F
write-enable, the `68 0f 01` page writes, or the `END` commit — so config/settings writes
reverted on reboot. Full sequence:

### 1. Write-enable + set clock  (REQUIRED gate — opens the config partition for writing)
`68 0f 05 <YYYY_LE:2> <MM:1> 00 <DD:1> 00 <HH:1> 00 <MIN:1> 00 <SS:1> 00 10`  (16 bytes)

Example captured at wall-clock 2026-11-25 14:44:27:
`68 0f 05  ea 07  0b 00  19 00  0e 00  2c 00  1b 00  10`
         year=0x07ea=2026  mon=0x0b=11  day=0x19=25  hr=0x0e=14  min=0x2c=44  sec=0x1b=27

Radio echoes the frame back as ACK. (This is the CPS "Update the Radio system time: Yes"
option AND the write-enable gate — matches firmware RE `state->byte0 & 0x4`.)
Several of these appear through a write; re-send with current time is harmless.

### 2. Verify identity (reads — the CPS does these before writing)
- `68 0d 00 01 00 ef 10 00 00 00 10`  -> band limits
- `68 0f 00 01 00 07 07 00 00 e8 10`  -> "IHD8580"
- `68 0f 00 01 00 c5 40 00 50 29 10`  -> model "HDHD1A", serial "123", build bytes
(Not strictly required to WRITE, but the stock CPS does them. Safe to replicate or skip.)

### 3. Write config pages  (128 bytes each)
`68 0f 01 01 <blk:1> 00 80 00 <addrLo> <addrHi> <128 data bytes> 10`   (139 bytes)
- byte[2]=0x01 (WRITE), byte[3]=0x01, byte[4]=block counter, byte[6]=0x80 (len=128),
  byte[8..9]=target address (little-endian 16-bit), then 128 data bytes, then 0x10.
- Address advances by 0x80 (128) per frame.
- ACK = header echoed WITHOUT payload: `68 0f 01 01 <blk> 00 80 00 <addrLo> <addrHi> 10` (11 bytes).
Examples:
  `68 0f 01 01 00 00 80 00 00 00 ...128... 10`   addr 0x0000
  `68 0f 01 01 01 00 80 00 80 00 ...128... 10`   addr 0x0080
  `68 0f 01 01 01 00 80 00 00 01 ...128... 10`   addr 0x0100
  `68 0f 01 01 02 00 80 00 80 20 ...128... 10`   addr 0x2080  (the 0x2900 settings area lives in here)

### 4. Commit  (REQUIRED — this is what makes it stick)
- Final verify read of the serial/date region: `68 0f 00 01 63 0f 40 00 00 e0 10`
  -> radio returns serial "HD211101372" + "2024/4/20".
- Then send ASCII **`END`** (3 bytes: `45 4e 44`).
- Radio replies `11 c1` then `10 30`, then **REBOOTS** and applies the config
  (prints boot self-test over serial: JEDEC_ID ef 40 20 = Winbond flash, g_tune_data_struct, ...).

## Why Massi's old writes reverted
Massi wrote config bytes via 0x0F (1-byte/16-byte/block) or 0x31 bulk and they ACK'd but
reverted after reboot. Cause: no `68 0f 05` write-enable gate opened, and no `END` commit sent,
so the radio never latched the config partition. Implement steps 1 + 3 + 4 above.

## Baud / transport
Radio: 120000 baud 8N1, DTR/RTS high (115200 garbles). Each 0x0f page write waits for its
11-byte header-echo ACK before the next. The stock CPS has a per-page timeout — keep latency low.
