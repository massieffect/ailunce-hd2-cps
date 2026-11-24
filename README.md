# Ailunce HD2 CPS (open source)

A cross-platform (**Mac · Linux · Windows**) programming tool for the **Ailunce HD2**
DMR radio — a clean-room, open-source alternative to the stock Retevis CPS.

Standalone **Electron** app, written in **TypeScript**, talking to the radio over the
USB cable with **`node-serialport`**. The radio protocol is a clean reimplementation of
the HD2's RDTP serial protocol — see **[PROTOCOL.md](PROTOCOL.md)**.

> Status: **v0.1, early.** Working: serial port discovery, connect, and the handshake
> frame. Next: codeplug read/write and the channel/settings/band editor.

## Develop

```bash
npm install          # installs electron + serialport (native build)
npm run verify       # protocol self-test (CRC + handshake frame) — no radio needed
npm start            # build + launch the app
npm run typecheck    # tsc --noEmit
npm run dist         # package a standalone installer for the current OS
```

## Project layout

```
src/protocol/   RDTP protocol — crc16.ts, rdtp.ts (framing), verify.ts (self-test)
src/main/       Electron main process: serial I/O + protocol, exposed over IPC
src/renderer/   UI (pure, talks to main via the preload bridge)
build.mjs       esbuild bundler (main / preload / renderer)
PROTOCOL.md     the HD2 serial protocol spec
```

## Scope / roadmap

1. ✅ Serial discovery + connect + handshake frame
2. ⏳ Codeplug **read** (all data types, 1024-byte pages, CRC-verified)
3. ⏳ Codeplug **write**
4. ⏳ Editor UI: channels, zones, contacts, settings
5. ⏳ Expose what the stock CPS hides — **band/region (TX range)** and **boot image**
6. ⏳ Codeplug file load/save (own format + import stock)

## Legal

Clean-room interoperability work for a radio you own. No vendor firmware, CPS binaries,
or decompiled vendor source are included. Changing TX limits may allow transmitting
outside the bands the radio is type-accepted for — your responsibility. No warranty.
Not affiliated with Ailunce/Retevis.
