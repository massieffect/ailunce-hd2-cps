# V1.10 CPS — channel field capture (for mapping byte offsets)

Goal: reveal where every channel field lives in the 176-byte record, by changing ONE field at a
time in the stock CPS and saving a `.tw` after each. Diffing consecutive files isolates each field.

## Rules (important)
- **Change ONLY the one named field between saves.** Two changes in one step can't be separated.
- **Each save keeps the previous changes** — don't undo. Just Save As the next filename.
- Save every file into ONE folder. Send me the whole folder when done.
- If you'll never use a field (Encryption, GPS, Opt.Signal…), **skip it and tell me which** — skipping
  is useful data too (means Massi can leave it out).
- Use the exact values below — they're picked to stand out in a hex diff and reveal the encoding.

## Pre-setup (needed for Contacts / RX Group steps)
1. Make sure at least one **Priority Contact** exists, e.g. alias `TESTTG`, DMR ID **1234567**.
2. Make one **RX Group List** named `ZGRP` containing that contact.
(If you don't use contacts/groups, skip steps B08–B09 and say so.)

## Baseline channel
Create/pick a throwaway channel: Alias `ZCAP`, RX `145.00000`, TX `145.00000`, Channel Type
**Analog CH**, everything else default. **Save As `A00_base.tw`.**

## Phase A — ANALOG (Channel Type stays Analog CH)
| # | Field | Set to | Save As |
|---|-------|--------|---------|
| A01 | Time Out Timer | the **max** option | `A01_tot.tw` |
| A02 | VOX Level | `9` | `A02_voxlvl.tw` |
| A03 | VOX | **checked** | `A03_vox.tw` |
| A04 | Default to Talkaround | **checked** | `A04_talkaround.tw` |
| A05 | Channel Work Alone | **checked** | `A05_workalone.tw` |
| A06 | Bandwidth | `12.5K` | `A06_bw.tw` |
| A07 | TX Authority (analog) | `Prohibit TX` | `A07_txauth.tw` |
| A08 | Relay | **checked** | `A08_relay.tw` |
| A09 | PTT ID | the **last** option | `A09_pttid.tw` |
| A10 | Opt.Signal (top) | the **last** option | `A10_optsig1.tw` |
| A11 | Opt.Signal (bottom `1`) | change to a different number | `A11_optsig2.tw` |
| A12 | GPS | **checked** | `A12_gps.tw` |
| A13 | Receive GPS Info | **uncheck** | `A13_rxgps.tw` |
| A14 | Send GPS Info | **uncheck** | `A14_txgps.tw` |
| A15 | GPS Timing Report(s) | a **non-OFF** value | `A15_gpstiming.tw` |
| A16 | GPS Timing Report TX Contacts | assign the `TESTTG` contact | `A16_gpscontact.tw` |

## Phase B — DIGITAL (now switch Channel Type)
| # | Field | Set to | Save As |
|---|-------|--------|---------|
| B00 | Channel Type | **Digital CH** | `B00_digital.tw` |
| B01 | Work Mode | a **non-Simplex** option | `B01_workmode.tw` |
| B02 | Slot | `Slot2` | `B02_slot.tw` |
| B03 | ID Setting | a **different** Radio ID (if you have one) | `B03_idsetting.tw` |
| B04 | Colour Code | `15` | `B04_cc.tw` |
| B05 | TX Authority (digital) | a **specific** option (note which) | `B05_txauth_d.tw` |
| B06 | Kill Code | a **non-None** value | `B06_killcode.tw` |
| B07 | WakeUp Code | a **non-None** value | `B07_wakeup.tw` |
| B08 | Contacts | assign `TESTTG` (ID 1234567) | `B08_contact.tw` |
| B09 | RX Group Lists | assign `ZGRP` | `B09_rxgroup.tw` |
| B10 | Encryption | **checked** | `B10_encrypt.tw` |
| B11 | Encryption Type | a **non-default** option | `B11_enctype.tw` |
| B12 | Encryption Key | `5` | `B12_enckey.tw` |
| B13 | Fixed key decryption | **checked** | `B13_fixedkey.tw` |
| B14 | Rx all CC | **checked** | `B14_rxallcc.tw` |
| B15 | RX all private call | **checked** | `B15_rxallpriv.tw` |
| B16 | Promiscuous | **checked** | `B16_promisc.tw` |

## When done
Send the whole folder. I'll diff each consecutive pair, pull the exact byte/bit for every field,
cross-check against your real codeplug, and build each field into the Massi V1 channel editor —
every one validated to round-trip 0-diff before you write anything.

Bonus: the `A00_base.tw` vs `B00_digital.tw` diff also confirms the full analog↔digital byte set
(the thing I inferred earlier), making mode-switch 100% verified instead of inferred.
