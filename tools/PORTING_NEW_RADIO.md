# Porting a new radio to Massi — the reusable method (proven on the DM-32)

The DM-32 CPS was brought to full 1:1 using a repeatable toolkit. Almost all of it transfers to the other
radios. What's radio-specific is only the **byte offsets, the serial command set, and the page layout** — and
the method below maps those routinely.

## The reusable toolkit (radio-agnostic — already built)
1. **Capture rig — `tools/serial-bridge.cjs`.** Relays the vendor CPS (in a UTM Windows VM) to the real radio on
   the Mac, logging every byte both directions to `tools/capture.log`. Works for ANY radio: just set the env vars.
   ```
   BRIDGE_PORT=7778 RADIO_PORT=/dev/cu.usbserial-XXX RADIO_BAUD=<baud> node tools/serial-bridge.cjs
   ```
   (7778 = the VM's usb-serial COM backend; the CPS picks that COM port. 7777 = VM COM1/console.)
2. **Decompile the vendor CPS for option lists.** Never guess named dropdown values — extract them. For the DM-32
   they live in the extracted resources (INI-style `[SectionName]` → `index=label`). Grep that, don't invent.
3. **Shared schema codec.** `V1SettingField { off, kind, options?, scale?, bias?, bit?, shift?, mask?, block?, screen? }`
   is already shared by BF-F8HP, RT97, Anytone and DM-32. `readField`/`writeField` support kinds: ascii, byte, bits,
   bool, flag, digits (digit-per-byte), bcd16, freq (BCD-LE MHz), freq10, hex16, chlist, utf16, and `scale`/`bias`
   (map a raw index to a displayed value). The **record-screen framework** (`DM32_REC_SCREENS`, `fixedCount`) renders
   list/table screens generically. A new radio's settings plug into the SAME renderers (`renderV1Settings`,
   `renderDM32ScreenFields`, `renderDM32RecScreens`).
4. **Round-trip 0-diff proof.** parse → encode → assert byte-identical against a REAL codeplug. This is the only
   real proof of 1:1. Never ship a field without it.
5. **Single-field capture-diff.** To map one offset: in the CPS change ONE field to a distinct value, export, diff
   against the default. The changed byte = that field. For index/enum bytes, set to a unique value so the stored
   value identifies the field. Confirm the decompiled list gives the named values.

## Per-radio loop (what you actually do for each new radio)
1. Get the vendor CPS → run in the VM, decompile for option lists.
2. Get a real codeplug file (CPS "save") + the serial protocol (bridge-capture a read AND a write).
3. Map the codeplug page/record layout; express each screen's fields in the shared schema.
4. Validate: round-trip the real codeplug to 0-diff; capture-diff any ambiguous field.
5. Wire the serial read/write (handshake + block read/write opcodes from the capture).

## Current state of the other radios (as of 2026-11-26)
- **Ailunce HD2 V3** — the main radio; codeplug read+write HARDWARE-VERIFIED. Firmware flash built (DFU/YMODEM).
- **BF-F8HP** — codec ported from CHIRP `uv5r.py` (open source = format already known, little capture needed);
  read/write wired, codec 0-diff, **NOT hardware-tested**. → Next: connect the radio, round-trip a read, verify.
- **Anytone D878UVII+** — `tools/ANYTONE_FORMAT.md` + `anytone_ht-map.h` map a lot already. → Next: more fields via
  capture-diff + round-trip.
- **Radioddity GD-AT10G** — firmware + CPS are on the desktop (`Radioddity_GD-AT10G_Firmware_v3.02_CPS_v1.27`).
  Fresh crack: decompile its CPS for lists, bridge-capture its protocol. Good candidate because the CPS is in hand.
- **Retevis RT97S** — `RT97_SETTINGS_SCHEMA` exists (partial).
- **HD2 V1 (.tw)** — read-only parser; write protocol unknown (brick risk) — leave read-only.

## Recommended order (most leverage first)
1. **BF-F8HP** — closest to done; the format is open-source, just needs a hardware round-trip to confirm. Fastest win.
2. **Anytone D878** — most already mapped; extend with capture-diff.
3. **GD-AT10G** — CPS+firmware already on disk; full crack but all inputs are available.

The DM-32 is the template: a fully schema-driven, round-trip-proven, capture-mapped 1:1 port. Every other radio
follows the same five steps.
