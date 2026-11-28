# MassiOS — custom firmware for the Ailunce HD2 (V3)

MassiOS is a set of **byte patches applied on top of Retevis's official HD2 stock firmware**. It is not a
from-source firmware; it is the stock image with specific bytes changed to add features the stock firmware
lacks (e.g. more channels per zone). It is flashed the same way as a normal firmware update.

---

## ⚠️ READ THIS FIRST — how NOT to brick your radio

**MassiOS patches are locked to one exact stock firmware version.** Every patch is a change at a specific
byte offset. Those offsets are only correct for the stock version the build was made from. Flash a MassiOS
build onto a radio running a *different* stock version and the patches land on the wrong code — that can
corrupt or brick the radio.

Before you flash **anything**:

1. **Check your radio's stock firmware version.** On the radio / in the CPS, read *Radio Information → Firmware
   Version*. The current baseline is **V3.1.9**.
2. **Confirm it matches the MassiOS build's stated base.** Every MassiOS release names its base, e.g.
   *"MassiOS 1.0 (base HD2 V3.1.9)"*. If your stock firmware is **not** that exact version, **do not flash it.**
3. **Back up your own stock firmware first.** Read/save your radio's current firmware to a `.bin` and keep it.
   That file is your guaranteed recovery image. Do not rely on someone else's dump.

If your stock version isn't covered yet, MassiOS has to be re-derived for it — ask, don't guess.

### Recovery if a flash goes wrong
The HD2 bootloader can always be re-entered, so a bad flash is recoverable:
1. Power the radio **off**.
2. Hold **PTT + PF1** together, then power **on** (screen stays dark = DFU/bootloader mode).
3. Reflash your **stock** `.bin` (or a correct MassiOS build). The radio comes back.

Keep your stock recovery `.bin` on hand every single time you flash.

---

## Version numbers

Format: **`MassiOS <major>.<minor> (base HD2 V<stock>)`**, shown on the radio as **`V<stock>-M<major>.<minor>`**
(e.g. `V3.1.9-M1.0`). The version string always shows **both** the stock base it was built from and the MassiOS
build, so it is always obvious (a) that the radio is modified and (b) which stock it is safe on.

- **Minor** (`M1.0 → M1.1`) = a new feature or patch set on the same stock base.
- **Major** (`M1.x → M2.0`) = **re-based onto a new stock firmware** (all offsets re-derived). A major bump means
  the base version changed — re-check compatibility before flashing.
- `M0.x` = cosmetic-only pre-releases (custom boot image, startup-chime toggle).

---

## Releases

| MassiOS | Base stock | Adds | Status |
|---|---|---|---|
| M0.x | HD2 V3.1.9 | Custom boot image, startup-chime off | Pre-release (cosmetic only) |
| **M1.0** | HD2 V3.1.9 | **32 channels per zone** (was 16); max zones 64 → 38 | **Built, not yet hardware-tested** |

> **M1.0 note:** raising the per-zone channel limit also lowers the max number of zones from 64 to 38 (the
> firmware's zone storage is a fixed size), and it must be paired with a matching CPS that writes the larger
> zone records. **Never flash an M1.0 firmware without using the matching MassiOS-aware CPS, and vice-versa** —
> a mismatch writes zone data the other side can't read and corrupts your codeplug.
>
> **How M1.0 is built (reproducible):** the firmware change is 17 byte-patches on stock V3.1.9 — the zone
> record stride `0x30→0x50` (7 sites), the zone-index cap `0x3F→0x25` and max-count `0x40→0x26` (10 sites) —
> which grow each zone record from 48 to 80 bytes. CPS zone-write is a bulk block-copy (verified against the
> firmware), so no firmware *code* is rewritten. In the Massi CPS: build the image via Firmware → "Build
> 32-channels-per-zone patch", flash it (the flasher checks the radio reports V3.1.9 first), then enable
> "MassiOS 32-ch zones" on the Zone List screen before writing. On-radio keypad zone editing stays 16-channel
> (the HD2 has no on-radio zone editor anyway).

---

## For the technically curious

- Radio: Ailunce HD2 **V3** ("HD2 pluse"), C-SKY CK803S MCU.
- Patches are derived by reverse-engineering the stock image; MassiOS ships **only the derived offsets/patches**,
  never Retevis's firmware binary (that's their copyright — bring your own stock image).
- The stock bootloader does not signature-check the image, which is why patched firmware boots at all. That also
  means **nothing stops you flashing a wrong-version build** — the version check is on *you*. Hence the rule above.

MassiOS is an independent community modification. It is **not** affiliated with or endorsed by Retevis/Ailunce,
and it voids any warranty. Use at your own risk.
