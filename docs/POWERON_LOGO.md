# Power On Picture (HD2 V1) — SOLVED 2026-12-20

Captured from the OEM V1.10 CPS frmLOGO ("PowerOn Logo": Open · Read · Write) on a real radio under Wine
(`~/massi-config/wine-serial`), then implemented and HW-proven in Massi.

- **Location:** bank 0x31 blocks **0x1DD0–0x1DF7** (40 × 1024 bytes), between the contacts region (…0x1DCF) and quick text
  (0x1DF8…). The 2026-12-06 note that the logo is not in the codeplug flash was wrong — the old scan only looked below
  block 136.
- **Format:** 160×128 RGB565, little-endian, row-major, top-down (40960 bytes).
- **Read:** 40 ordinary 0x31 block reads (`68 31 00 01 xx cs 00 04 [blk lo hi] 10`).
- **Write:** 10 bulk frames `68 31 01 01 [progress 10…100] 31 00 10 [blk lo hi]` + 4096 bytes + `10` at 0x1DD0, 0x1DD4 …
  0x1DF4. No session frames, no END.
- **Massi:** `C7000Session.readLogo()` / `writeLogo()`; dialog = the OEM's (Function ▸ PowerOn Logo).
- **Proof:** Massi Read == OEM Read; Massi Write of an inverted image reads back exactly; original restored byte-identical.
