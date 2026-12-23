# Radio protocol notes — index

Interoperability notes for every radio Massi CPS programs: the **wire format** (link, framing, handshake, read/write
exchanges), the **memory map**, and a pointer to the codec source that is the authoritative byte-level field map.
Facts recovered by capture-diff and by running each vendor CPS as an oracle — no vendor code is reproduced, and no
key material is included (see each file's notes).

| Radio | Notes | Codec (field map) |
|---|---|---|
| Ailunce HD2 (V3 firmware) | [`../../PROTOCOL.md`](../../PROTOCOL.md) | `src/codeplug/hd2.ts`, `layout.ts` |
| Ailunce HD2 V1 | [`HD2_V1.md`](HD2_V1.md) | `src/codeplug/hd2v1_radio.ts`, `hd2v1_twimage.ts`, `twcodec.ts` |
| Baofeng DM-32UV | [`DM32UV.md`](DM32UV.md) | `src/codeplug/dm32.ts`, `src/main/dm32.ts`, `dm32_csvdb.ts` |
| Anytone D878UVII+ | [`ANYTONE_D878UVII.md`](ANYTONE_D878UVII.md) | `src/codeplug/anytone.ts`, `src/main/anytone.ts` |
| Radioddity GD-AT10G (878 variant, own CPS) | [`RADIODDITY_GD-AT10G.md`](RADIODDITY_GD-AT10G.md) | `src/codeplug/anytone.ts`, `src/main/anytone.ts` (`isGd` paths) |
| Baofeng BF-F8HP | [`BF-F8HP.md`](BF-F8HP.md) | `src/codeplug/bff8hp.ts`, `src/main/uv5r.ts` (CHIRP uv5r lineage) |
| Retevis RT97S (GMRS repeater) | [`RT97S.md`](RT97S.md) | `src/codeplug/rt97.ts` |
| Motorola XPR 6550 (MOTOTRBO) | [`XPR6550_MOTOTRBO.md`](XPR6550_MOTOTRBO.md) | `src/codeplug/mototrbo*.ts`, `src/main/mototrbo*.ts` |

Each radio's safety rules (regions never to write, erase-unit behaviour, write order) are in its file — read those
before writing to a real radio.
