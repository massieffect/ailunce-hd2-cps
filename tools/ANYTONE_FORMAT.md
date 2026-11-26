# Anytone D868/D878 (incl. D878UVII+, GD-AT10G) — radio memory + serial protocol

Source: dmrconfig (OpenRTX fork) `anytone_ht.c` + `serial.c` (GPL). This is the **radio memory**
format (what the radio stores + the USB protocol), fully reverse-engineered. The CPS `.rdt` FILE is
a DIFFERENT, undocumented layout (variable-length records; see src/codeplug/rdt.ts) — but the field
ENCODINGS below are shared, and this is the format to PORT for direct radio read/write (full parity,
like CHIRP → BF-F8HP). `MEMSZ` = 1606528. Compatible model strings: D868UVE / D878UV2 / D878UV / D6X2UV.

## Serial protocol (serial.c), 115200 8N1
- Ident: send `PROGRAM` (7B) → expect `QX\x06` (51 58 06). Send `\x02` → expect 16B reply, `[0]=='I'`, `[15]==0x06` (e.g. `49 44 38 36 38 55 56 45 00 56 31 30 32 00 00 06` = "ID868UVE"+"V102"). Retry ≤10, 500ms.
- Read 64B: send `R` + addr(4B BIG-endian) + `0x40` (6B) → reply 72B: `[0]=='W'(0x57)`, data `[6..69]`, checksum `[70]`=sum(`[1..69]`)&0xff, `[71]==0x06`. Retry ≤3.
- Write 16B: send `W` + addr(4B BE) + `0x10` + data(16B) + checksum(sum `[1..21]`&0xff) + `0x06` (24B) → expect `0x06`.
- Close: send `END` → expect 1B.
- Read fills per-type validity bitmaps first, then 64B chunks; unused entries (per bitmap) skipped→0xff.

## channel_t — 64 bytes. Bank: 0x40 + i*64 within each 0x2000 bank; get_bank(i)=0x000040 + i*0x2000, 128/bank, NCHAN=4000. Validity bitmap @0x070a40 (SET bit = valid).
- +0..3 rx_frequency: 8-digit BCD, 10 Hz units (145.5MHz = digits 14550000). +4..7 tx_offset (same; applies if repeater_mode pos/neg).
- +8 bits: mode(b0-1: 0 Analog/1 Digital/2 A+D/3 D+A), power(b2-3: 0 Low/1 Mid/2 High/3 Turbo), bandwidth(b4: 0=12.5k/1=25k), repeater_mode(b6-7: 0 simplex/1 TXpos/2 TXneg).
- +9 bits: rx_ctcss(b0), rx_dcs(b1), tx_ctcss(b2), tx_dcs(b3), reverse(b4), rx_only/TXprohibit(b5), call_confirm(b6), talkaround(b7).
- +10 ctcss_transmit (index into CTCSS table), +11 ctcss_receive (index). +12..13 dcs_transmit u16, +14..15 dcs_receive u16.
- +16..17 custom_ctcss (Hz×10 when index=51). +18 tone2_decode. +19 unused.
- +20..21 contact_index u16 (0-based, 0xffff=empty; talkgroup for digital). +22..23 unused.
- +24 id_index (radio-ID table). +25 bits: ptt_id(b0-1), squelch_mode(b4: 0 carrier/1 tone).
- +26 bits: tx_permit/admit(b0-1: 0 Always/1 Free/2 DiffCC/3 SameCC), opt_signal(b4-5).
- +27 scan_list_index (0-based, 0xff=none). +28 group_list_index (RX group, 0-based, 0xff=none). +29 id_2tone, +30 id_5tone, +31 id_dtmf.
- **+32 color_code (0-15). +33 bits: slot2(b0: 0=slot1/1=slot2), simplex_tdma(b2), tdma_adaptive(b4), enh_encryption(b6), work_alone(b7).** +34 encryption (1-32, 0=off).
- +35..50 name[16] (zero-filled). +51 unused. +52 ranging(b0)/through_mode(b1). +53 aprs_report(b0). +54 aprs_channel. +55..63 unused.

## contact_t — 100 bytes @0x080640 + i*100, NCONTACTS=10000. Bitmap @0x080140 (set bit = INVALID).
+0 type (0 Private/1 Group/2 All). +1..16 name ASCII. +35..38 id[4] BCD 8-digit (MSD first). +39 call_alert (0 None/1 Ring/2 Online).

## zone: names 16ch/32B stride @0x071dc0 (NZONES=250, bitmap @0x070940). member list = u16[] @0x03e8c0 + i*512, ≤250 entries, 0xffff=empty, 0-based channel indices.

## scanlist_t — 192B @0x05dcc0 + i*192, NSCANL=250, bitmap @0x070980. +1 prio_ch_select, +2 priority_ch1 u16, +4 priority_ch2 u16, +6/+8/+10/+12 lookbackA/B/dropout/dwell (sec×10 u16), +14 revert_channel, +15..30 name[16], +32..131 member u16[50] (0xffff=empty).

## grouplist_t — 320B @0x174b00 + i*320. +0..255 member u32[64] (0-based contact idx, 0xffffffff=empty). +256.. name[35].

## CTCSS table (NCTCSS=51, Hz×10; index 0x0f=1072=107.2 ✓ matches our .rdt decode):
625 670 693 719 744 770 797 825 854 885 915 948 974 1000 1035 1072 1109 1148 1188 1230 1273 1318 1365 1413 1462 1514 1567 1598 1622 1655 1679 1713 1738 1773 1799 1835 1862 1899 1928 1966 1995 2035 2065 2107 2181 2257 2291 2336 2418 2503 2541. Index 51 = custom (read custom_ctcss, Hz×10).

## DCS: u16. i=(v>>9)&1 (inversion), a=(v>>6)&7, b=(v>>3)&7, c=v&7 → octal "D<a><b><c>" + (i? "I":"N"). 0=D000N, 17=D021N, 1023=D777I.

## PORT PLAN (full parity, direct radio): serial session (PROGRAM/R/W/END) → read full MEMSZ via bitmaps → parse channels/contacts/zones/scans/grouplists/settings per above → editors → write back (16B blocks). Memory map fragment table = dmrconfig `anytone_ht-map.h`, FETCHED to `tools/anytone_ht-map.h` (exact region addresses).

## BUILT 2026-11-26 (channels end-to-end, offline-validated)
- `src/codeplug/anytone.ts` = codec: channel parse/encode (64B), CTCSS/DCS tables, radio-address helpers + validity-bitmap reader, contact parse. Round-trip test (scratchpad): encode→parse→re-encode 0-diff + field-faithful on 4 samples (simplex, +offset repeater w/ CTCSS, DMR TS2/CC1, DCS). NOT yet diffed vs the user's own data (his ground truth = `.rdt` FILES, a different layout) → first HARDWARE read is the real test, same posture as the BF-F8HP port.
- `src/main/anytone.ts` = AnytoneSession: 115200, PROGRAM handshake (returns ident model string), readBlock (R 64B), writeBlock (W 16B), end (END). `download()` = ident → channel bitmap → valid channels + zone names + contacts (capped). `upload()` = per-channel 4×16B raw-baseline write.
- Wired: IPC `radio:readAnytone`/`radio:writeAnytone` (main+preload), renderer `anytoneMode` + ANY_PWS/ANY_BWS/ANY_MODES + navAny tree (info/channels/contacts/zones) + read/write branches; radio-select cards for D878UVII+ (fw 4.0) and GD-AT10G flipped to Ready (both run this one Anytone driver).
- KEY ADDRS (radio): channels 0x00800000 + bank*0x40000 + (i&127)*0x40; ch bitmap 0x024c1500/0x240; contacts 0x02680000 (100B, bitmap 0x02640000 SET=INVALID); zone names 0x02540000/0x20; settings 0x02500000/0x640.
## FULL CODEPLUG parity 2026-11-26 (all record types, offline-validated)
READ: channels, contacts, radio IDs, zones (name+member list), talkgroup/RX group lists, scan lists, + general-settings region (preserved losslessly). WRITE-back (raw-baseline, dirty-gated so only edited types are sent): channels, contacts, zones, radio IDs, talkgroup lists, scan lists — ALL browsable + editable in Massi (talkgroup lists reuse the RX-group editor, scan lists the scan-list editor). The editors use 1-based list positions; the renderer converts to/from Anytone's raw record-slot indices (chSlotToNum / ctSlotToPos maps) on read and write so member lists stay correct.
- All record structs ported from dmrconfig `anytone_ht.c`: contact_t (100B: type@0, name@1, id BCD@35, alert@39), radioid_t (32B: id BCD@0, name@5), grouplist_t (320B: member u32[64]@0, name@256), scanlist_t (192B: priCh@2/4, name@15, member u16[50]@32), zone (name 32B + member u16[256]@512-stride). All 6 round-trip 0-diff (scratchpad anytone_records_test.ts).
- Addr helpers + bitmaps: zones/scanlists SET=valid (bitmap 0x024c1300: zones@+0, scanlists@+0x40); contacts SET=INVALID (0x02640000); radio IDs/grouplists have no bitmap (read all 250, prune empties). scanlistAddr = 0x01080000 + (i>>4)*0x40000 + (i&15)*0x200.
- WRITE alignment: all types are 16B-aligned except contacts (100B stride) → `writeBytesAt` does read-modify-write of overlapping 16B blocks (reads neighbor fragments fresh, preserves them). Others use direct 16B-block writes.
- Settings: dmrconfig only maps a handful of fields (power_on@6, working_mode@0x34, intro_line1@0x600, intro_line2@0x610, password@0x620) — the full settings page is NOT open-source-documented; Massi preserves the whole 0x640 region losslessly (no field editors yet).
- STILL TODO: settings field editors (beyond the 5 dmrconfig maps — needs CPS-diff capture, not portable); channel UI for A+D/D+A modes + admit/rxGroup editing; add/remove records (bitmap edit); **confirm freq-BCD endianness + repeater-offset storage + member-index base on REAL hardware** (first hw read is the true test). Every editable record type (channels/contacts/zones/radio IDs/talkgroup lists/scan lists) now reads, displays, edits and writes back.
