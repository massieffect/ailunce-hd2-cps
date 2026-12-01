# Massi CPS + MassiOS — Ailunce HD2 programming software & custom firmware

**Cross-platform (macOS · Linux · Windows)** open-source programming software for the **Ailunce HD2**
DMR radio — a clean-room alternative to the stock Retevis CPS — plus **MassiOS**, a custom-firmware
patch that adds features the stock firmware lacks, starting with **32 channels per zone** (stock is 16).

Standalone **Electron / TypeScript** app, talking to the radio over USB with `node-serialport`.

---

## ⬇️ Download

> ### ✅ v1.0.2 — zone display fixed
> In v1.0.0 / v1.0.1 the radio could show the **wrong channel names** after you switched zones, and zones with
> **more than 16 channels** showed wrong names past channel 16. **v1.0.2 fixes this** (tested on a real radio) —
> every zone now shows its own channels correctly. **If you installed v1.0.0 or v1.0.1, download v1.0.2, open
> Firmware, and flash your radio again.** Your channels were never actually wrong — they always transmitted
> fine; only the name shown on the screen was off.

Get the installer for your OS from the **[latest release](../../releases/latest)**:

| OS | File |
|----|------|
| **macOS** (Apple Silicon) | `Massi CPS-x.y.z-arm64.dmg` |
| **Windows** | `Massi CPS Setup x.y.z.exe` |
| **Linux** | `Massi CPS-x.y.z.AppImage` |

These are **unsigned community builds** — your OS will warn "unidentified developer" (macOS) or
SmartScreen (Windows). That's expected; allow it to run.

> ℹ️ **Looking for "the patch"?** There isn't a separate patch or firmware file — **the 32-channel
> firmware patch is built into the app.** Download the installer above, open **Firmware**, load your
> own stock V3.1.9, and it patches your firmware for you. (A loose firmware file would be Retevis's
> copyright and would brick radios on the wrong version — so the app does it safely instead.)

---

## What it does

### Program the radio
Channels, zones, scan lists, contacts, DMR IDs, RX groups, DTMF, alarms, FM, one-touch, settings,
boot image, and the full 300k+ DMR contact address book. Read → edit → write over the USB cable.
Codeplugs save as **self-contained `.json`** (open one on its own, no companion file needed).

### MassiOS — custom firmware (HD2 V3)
The **Firmware** screen patches **your own** stock firmware to add:

- **32 channels per zone** (stock is 16) — displays, selects **and transmits** all 32 on the radio
- **Custom boot image** (160×128)
- **Startup-chime off** (keeps the keypad/PTT beeps)

The patcher is built into the app — there is **no firmware file to download** (that would be Retevis's
copyright, and a wrong-version flash bricks the radio). You load your own stock **V3.1.9** image and the
app patches it for *your* radio; it refuses any other base version.

➡️ **Full firmware install steps + brick-safety rules: [MASSIOS.md](MASSIOS.md)**

### Frequency (TX) unlock
The HD2 ships with its transmit range locked. A built-in service code widens it to **136–174 MHz** and
**400–520 MHz**, and the change **persists** across reboots. On the radio: open the frequency-unlock
service entry (**PTT + 8**) and enter password **`777888`**.

> ⚠️ **Legal:** only transmit on frequencies you are **licensed and authorized** to use. Unlocking the
> hardware does **not** make out-of-band transmission legal — in most countries it is a serious offense.
> This is for MARS/CAP and other authorized operation only. You are responsible for staying in your bands.

---

## Supported radios

| Radio | Status |
|-------|--------|
| **Ailunce HD2 V3** | ✅ Full — programming **and** MassiOS firmware (hardware-verified) |
| **Baofeng DM-32UV** | ✅ Programming (hardware-verified) |
| **Baofeng BF-F8HP** | Programming |
| **Retevis RT97S** (GMRS repeater) | Programming |
| Ailunce HD2 V1 · Anytone D878UVII+ · Radioddity GD-AT10G | 🚧 In progress |

---

## Safety & recovery (firmware only)

Flashing firmware is the only risky operation, and it's recoverable:

1. Power the radio **off**.
2. Hold **PTT + PF1** together, then power **on** (screen stays dark = DFU/bootloader mode).
3. Reflash your **stock `.bin`** (or a correct MassiOS build).

**Keep your own stock `.bin` on hand every time you flash.** MassiOS is locked to stock **V3.1.9** —
see [MASSIOS.md](MASSIOS.md) before flashing anything.

---

## Develop

```bash
npm install          # electron + serialport (native build)
npm run verify       # protocol self-test (CRC + handshake) — no radio needed
npm run typecheck    # tsc --noEmit
npm start            # build + launch the app
npm run dist         # package an installer for the current OS
```

Protocol spec: **[PROTOCOL.md](PROTOCOL.md)**. Architecture & conventions: **[CLAUDE.md](CLAUDE.md)**.

---

## Disclaimer — use entirely at your own risk

**This software and firmware are provided "AS IS", with NO WARRANTY of any kind.** You use them
**entirely at your own risk**, and **you — the owner/operator — are solely responsible** for anything
that happens to your radio, your computer, or your license.

By using this project you accept that:

- **It can brick your radio.** Flashing firmware, patching, and writing codeplugs carry real risk of
  permanent damage. Keep your own stock recovery `.bin` and follow [MASSIOS.md](MASSIOS.md).
- **It voids your warranty.** Modifying firmware ends any manufacturer warranty or support.
- **You are responsible for legal, in-band transmission.** Unlocking TX does not authorize out-of-band
  use — transmitting where you are not licensed is **your** violation, not the author's.
- **The authors and contributors are NOT liable** for any damage, loss, bricked hardware, data loss,
  fines, or legal consequences arising from use of this project, to the maximum extent permitted by law.

Independent community project — **not affiliated with, authorized by, or endorsed by Retevis / Ailunce**.
Firmware patches are derived by reverse-engineering; this project ships only the derived patcher and
offsets, never Retevis's firmware binary (bring your own stock image). **Proceed only if you accept all
of the above.**

## License

MIT (see [LICENSE](LICENSE)) — **except** `src/main/uv5r.ts` and `src/codeplug/bff8hp.ts`, which are
derived from CHIRP's `uv5r.py` and are therefore **GPLv3**. See [NOTICE.md](NOTICE.md) for details.
