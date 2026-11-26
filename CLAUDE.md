# Massi CPS — Ailunce HD2 codeplug programming software

Cross-platform Electron CPS to replace the Retevis CPS for the Ailunce HD2 (V3) DMR radio.
Goal: 100% feature parity with the Retevis HD2 CPS, plus some bonus fields. Multi-radio capable in future (name is radio-agnostic).

## Run / build
- `npm run build` → esbuild to `dist/`; `npm start` → launch Electron (`dist/main.js`).
- `npm run typecheck` → `tsc --noEmit`. Keep zero TS errors before shipping.
- Node-serialport 12; Electron 33; TypeScript + esbuild.

## Architecture
- `src/protocol/rdtp.ts` — RDTP serial protocol (115200 baud, CRC-16/ARC byte-swapped, "HD2 " handshake, block read/write by type number). `buildHandshake/buildReadRequest/buildWriteRequest`, `DEFAULT_BAUD`, `HD2_RADIO_ID`.
- `src/codeplug/hd2.ts` — all parse/apply. `codeplugToJson(blob)` is the top-level parse. Per-block `parseX`/`writeXData`/`applyX`. `OFF` = block offsets into the concatenated `.bin` blob (1065300 bytes). Universal list block = `[u16 count][MaxCount×u16 index][MaxCount×record]`; `listBase`/`writeListBlock`.
- `src/codeplug/layout.ts` — `BLOCKS` (type→offset), `BLOB_SIZE`.
- `src/main/reader.ts` — `readCodeplug(port)` → `{blob, lengths}` (reads only `USED_TYPES`, caps chData to active channels). `readAddrBook(port, progress, limit)` — bulk DMR contact DB (block type 31).
- `src/main/writer.ts` — `writeBlock(port, type, data, progress)` (paged, ACK-checked). `writeAddrBook(port, contacts)` — replaces the address book.
- `src/main/main.ts` — all IPC handlers. `src/main/preload.ts` — the `window.radio` bridge.
- `src/renderer/{index.html,renderer.ts}` — all UI. One **Write** button writes only dirty sections; **Open** a `.bin` marks everything dirty (so Write flashes a whole loaded codeplug).
- `src/firmware/patch.ts`, `src/main/flash.ts` — firmware boot-image/power-tone patch + DFU/YMODEM flasher.
- `src/codeplug/hd2v1.ts` — **READ-ONLY** parser for the older HD2 **V1** `.tw` codeplug (`parseTw`). Variable-length records delimited by `a1 86 01`; freq = LE packed-BCD 10 Hz units (high bytes stored, low 0x00s dropped). Opened via the Radio selector = "Ailunce HD2 V1 · .tw" (IPC `codeplug:openV1`). No write-back — not round-trip-proven, and the V1 serial protocol is unknown (brick risk). Multi-radio: each future radio = its own `src/codeplug/<radio>.ts` driver behind the selector.

## Discipline (do not skip)
- **Every block edit must round-trip byte-identical.** parse → apply(parsed) → assert 0 diff against a real codeplug before shipping. Ground truth: `~/Desktop/untitled folder/HD2_codeplug_2026-11-25*.bin`.
- **Only expose fields the Retevis CPS actually shows.** The HD2 structs have many fields the CPS UI never binds — don't add struct fields speculatively. Verify against the decompiled CPS UI (bound `Model.X` per page), not just the struct. (This burned us repeatedly.)
- Named dropdown values come from the decompiled CPS lists — never guess them.

## Verified on real hardware (2026-11-25)
- Codeplug **read + write** (no-op settings write round-trips byte-identical on the radio).
- Address Book **read** (his radio = full radioid.net DB, 309,969 contacts) and **write** (3-contact write/read-back matched).
- **Firmware flash: NOT tested** — risky (DFU/YMODEM). Needs explicit go-ahead + recovery `.bin`.

## Constraints
- Private repo. Firmware AES key lives in `src/firmware/patch.ts` — OK here because private; never in a public repo.
- NEVER commit decompiled vendor (Retevis) source, CPS binaries, or firmware `.bin` (see `.gitignore`). Decompile lives only in the session scratchpad.

## Reference
- Persistent project notes (offsets, field maps, protocol details, audit results): Claude memory `project_ailunce_hd2_cps.md` and the other `*ailunce_hd2*` memories.
