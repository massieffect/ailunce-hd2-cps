# Power On Picture (HD2 V1) — known limitation

The Tool ▸ **Power On Picture** screen for the HD2 V1 is shipped with its **image pipeline
complete** (open a picture, cover-fit to 160×128, RGB565 encode, live preview, Save bin) but
its **radio Read/Write is not yet verified 1:1** with the OEM V1.10 CPS frmLOGO. This note
records why, so the protocol work isn't repeated from scratch.

## Why Read/Write isn't 1:1 yet
The boot image does **not** live in the codeplug / data-flash that the normal C7000 block-read
reaches:
- A full 0x31 bank dump (blocks 0..~1100) of a real radio reads entirely `0xFF` except config.
- The 0x0f bank is the 64 KB config partition (no room for a 40 KB image); 0x0d is band-limits.
- => the boot image is stored in the **program / boot-image flash region**, the same region the
  firmware boot splash occupies (see the firmware boot-image RE notes). The standard block-read
  does not expose it.

The OEM frmLOGO reaches that region with a command whose **flash address is computed at runtime**
inside the VB6 CPS (packed UDT + vtable accessors) — it is **not a liftable static constant**, it
is not present in any existing serial capture, and the radio has no readable copy to diff against.

## What's confirmed from the OEM binary
- Frames use the `0x68 0x31 … 0x10` family (same as the codeplug protocol).
- The transfer is committed with ASCII `END` (`45 4e 44`).
- Image geometry is 160×128 RGB565 (40960 bytes) — assumed, not byte-confirmed vs the transfer.

## The one remaining step to reach 1:1
Capture the OEM CPS performing **one** frmLOGO operation (a Read is non-destructive) through the
serial bridge (`tools/serial-bridge.cjs`) — the same method used to crack the settings-write
protocol. That capture yields the exact command + address; Read is then implemented from it and
Write mirrors it. No flash-region write is wired until that capture exists (wrong address = brick).

## Safety of what ships today
- Image open / fit / RGB565 encode / Save bin: correct and offline.
- Read = non-destructive region scan. Write refuses unless a Read first locates a logo region
  (which, on current firmware, it does not) — so Write cannot fire at a guessed address.
