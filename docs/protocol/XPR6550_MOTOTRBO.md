# Motorola XPR 6550 (MOTOTRBO, first-gen "Matrix" family) — interoperability protocol

Interoperability notes for the XPR 6550 codeplug read/write path, recovered by
observing the stock Motorola MOTOTRBO CPS and by reproducing the published
MOTOTRBO link stack. This describes the **wire format and data model** (facts),
so an independent implementation (e.g. a web programmer) can talk to the radio.
No vendor source is reproduced here.

The XPR 6550 is a first-generation MOTOTRBO portable (Matrix / PCR family). The
same link and item-store protocol is shared across first-gen MOTOTRBO subscribers
(XPR/DP/DM series); only the codeplug item layout differs per model. This doc is
the **codeplug** protocol only — there is **no firmware-flash content here** (that
path is removed and must not be rebuilt).

> **Keys are Motorola's — not in this document and not in this repo.** Two secrets
> are needed and must come from the user's own licensed MOTOTRBO CPS installation:
> (1) the **XNL authentication key** (the TEA key + its delta, key-id and the
> security-unlock LFSR seed), used for the radio link; and (2) the **`.ctb` file
> AES-256-CBC key + IV**, used only for reading saved `.ctb` codeplug files. This
> implementation loads them at runtime from a user-supplied local file
> (`~/.massi/mototrbo.json`), never from the repo. This document gives only the
> **algorithm names and frame positions** — never any key bytes. Do not use any of
> this to bypass Motorola licensing or entitlements.

---

## 1. Link (USB)

The radio's "programming cable" link is **USB RNDIS** (USB-Ethernet). The radio is
an Ethernet endpoint; the vendor CPS simply opens a **TCP socket to the radio's IP,
port 8002**.

- **USB IDs:** VID `0x0CAD`. PID `0x1020` (seen on firmware R01.08.x) or `0x1021`
  (older R01.06.x). Probe both.
- **RNDIS interfaces:** communication interface 0 (control, class requests
  `SEND_ENCAPSULATED` `0x00` / `GET_ENCAPSULATED` `0x01`), data interface 1
  (bulk). Bulk OUT endpoint `0x03`, bulk IN endpoint `0x82`.
- **IP addressing:** stock pair is radio `192.168.10.1`, host `192.168.10.2`. The
  radio's USB IP is its editable "Radio IP" (OEM CPS field; e.g. `192.168.11.1`).
  The radio does **not** answer DHCP on this link (verified on an XPR 6550), so the
  host must **ARP-probe** the candidate IP(s) and take the host address as the next
  host in the radio's /24 (`.1` → `.2`). The host answers ARP for its own address.
- **RNDIS bring-up:** `HALT` (clears stale state) → `INIT` → `SET` OID
  `0x0001010E` (packet filter) → wait a few seconds for the radio network to come
  up. Received RNDIS data messages (message-type 1) carry one Ethernet frame each;
  the host runs a tiny TCP/IP stack (ARP reply, SYN/SYN-ACK/ACK, PSH|ACK data,
  FIN) over them.
- **macOS full-speed re-enumerate note:** older units (R01.06.x, PID `0x1021`)
  enumerate their RNDIS interface at USB **full-speed**, and macOS can leave the
  device wedged *pre-configuration* — it answers descriptors but STALLs
  `SET_CONFIGURATION` (`kUSBHostReturnPipeStalled`). The fix is a single IOKit
  `USBDeviceReEnumerate` before opening the device (a tiny native helper, darwin
  only, no-op if the device is already configured / on high-speed units). After
  the re-enumerate the normal RNDIS link works with no hub and no Windows driver.

---

## 2. Transport layers

Nested, outermost first:

```
USB RNDIS  →  Ethernet / IPv4 / TCP (to radio:8002)  →  XNL  →  XCMP/RCMP  →  ISH item read/write
```

### 2.1 XNL framing

Every XNL message on the TCP stream is length-prefixed:

```
offset size field
0      2    length (BIG-endian) = byte count of the XNL message that follows
2      N    XNL message
```

XNL message header (the bytes after the 2-byte length):

```
offset size field
0      2    opcode (BE)   e.g. 0x0002 master-status, 0x0004 key-request,
                           0x0005 key-reply, 0x0006 auth-reply, 0x000B data,
                           0x000C data-ack
2      1    protocol/version = 0x01 (on data frames)
3      1    flag (rolling 0..7 on data frames)
4      2    payload-length (BE)
6      2    destination XNL address
8      2    source XNL address  (on data frames: 0x01 + transaction id)
...         opcode-specific body
```

### 2.2 XCMP / RCMP

XCMP (radio control) and RCMP (the ISH item-store command set, opcodes `0x01xx` /
`0x02xx`) travel inside an XNL **data** frame (opcode `0x000B`). The data frame
carries `[01][flag][00 06][xnlAddr][01][transId][len:BE16][payload]`. Each received
`0x000B` data frame is acknowledged with a `0x000C` frame echoing its message-id.

A command payload is `[opcode:2 BE][operands…]`; the matching reply opcode is
`request_opcode | 0x8000` and its byte `[2]` is the result (0 = success).

### 2.3 ISH item read/write

The codeplug is **not a flat image**. It is a store of **ISH items**, each keyed by
`(partition, type, id)` with a byte `data` payload. All codeplug reads and writes
are RCMP commands over the XCMP data path above. Item types and the partition map
are in §6.

---

## 3. Session

1. **Connect** the link (§1): RNDIS up, ARP the radio, TCP SYN/SYN-ACK/ACK,
   absorb the radio's master-status greeting (`0x0002`).
2. **XNL authentication** (see mechanism below). Fails → stop.
3. **Security unlock** (no password) — read the radio key, transform it, send it
   back. Fails → stop.
4. **Program mode / partition unlock**, then read or write items.

### 3.1 XNL authentication *mechanism* (no key bytes here)

1. Host sends a **key-request** (opcode `0x0004`).
2. Radio replies **key-reply** (`0x0005`) carrying a temporary XNL address and an
   **8-byte challenge**.
3. Host computes the response with **TEA** (Tiny Encryption Algorithm, 32 rounds,
   **big-endian** word order — the CPS byte-swaps the challenge dwords) under the
   Motorola **XNL key** and **delta**. The key, delta, key-id and LFSR seed are the
   user's licensed secret (loaded from `~/.massi/mototrbo.json`), **never in this
   document**.
4. Host sends the **auth response** (`0x0006`) with the key-id and the 8-byte TEA
   output. Radio replies with the assigned XNL address and success byte.

### 3.2 Security unlock *mechanism*

1. Host sends XCMP `03 00` (**read radio key**); reply `83 00` returns a 32-byte
   `RadioKey`.
2. Host transforms `RadioKey → UnlockKey` with the fixed Motorola **32-byte LFSR**
   transform seeded by the `seqSeed` value (part of the licensed key file). This is
   a **password-less** unlock — no CPS password is required to read.
3. Host sends XCMP `03 01` + the 32-byte `UnlockKey`; reply `83 01`, result 0 =
   unlocked.

The stored CPS password itself is recoverable **offline** from the read codeplug
(part `0x80` type `0x000A` carries `[algoId=1][salt:24][SHA-256(salt‖password):32]`)
— a dictionary/numeric search over that hash. This is for the user's own radio.

---

## 4. Codeplug model

- **Partitions:**
  - `0x80` — **App_Partition** (the whole programmable codeplug: channels, zones,
    contacts, lists, settings…). **This implementation reads/writes part `0x80`
    only.**
  - `0x81` — **Security partition** (read-only here; the Serial Number lives in
    `RADIO_SECURITY_INFO` type `4112`).
  - `0x82` — **calibration** (never touched).
- **ISH item** = `(part, type, id, data)`. `type` is a 16-bit Motorola CPLayout
  type number; `id` is a 16-bit item id within that type; `data` is the raw record.
- Within a record, named fields are at fixed byte offsets with scalar, bit-field,
  big-endian-integer, UTF-16-BE-string, and packed-BCD ("Bch") encodings. Parsing
  **overlays** onto the preserved raw bytes so untouched fields stay byte-identical
  on write.
- **App_Partition capacity** on this model is reported by the OEM as **162740
  bytes**; "used" = Σ of part-`0x80` item `data.length`.

---

## 5. Read

After the session is established:

1. `programMode(0)` — **EnterProgramMode** (XCMP `01 06 00`).
2. For each partition to read (here just `0x80`):
   a. `unlockPartition(part)` (XCMP `01 08 <part>`).
   b. **Enumerate types** — `01 05 <part> <want:BE16> <offset:BE16>` → reply `8105`
      gives `[num, total, type×num]`. Page by `offset` until `total` reached.
   c. For each type, **enumerate ids** — `01 04 <part> <type:2> <want:2> <offset:2>`
      → reply `8104` gives `[num, total, id×num]`. Page until complete.
   d. For each id, **read the item** — `01 00 <part> <type:2> <id:2> <nbytes:2>
      <offset:2>` → reply `8100` returns `[itemSize:BE16 @12][data…@14]`. A first
      probe with `nbytes=0` returns the true item size; then read in ≤`0x80`-byte
      chunks until the full item is assembled.
3. `programMode(3)` — **ExitWithoutRadioReset**.

**Read gotchas (hardware-observed):**
- A tired radio (busy from a prior rapid program-mode session) can **under-report**
  the channel id-set (returns N ids + total N while a reserved record exists at
  id = channel-count). The protocol gives no signal for this, so probe forward from
  the enumerated max id for existing `0x0FFB` items until the first free id.
- An item the radio **enumerated but then could not return** is a guaranteed lost
  item → treat as a fatal "incomplete read" (do not hand back a partial codeplug).
- Live item payloads are byte views — copy them (`Uint8Array.from`), never alias.

---

## 6. Write

All writes go through RCMP over the same session. Two primitives:

- **WriteIshItem** (RCMP `0x0101`): `01 01 <part> <type:2> <id:2> <nbytes:2>
  <off:2> <itemsize:2> <data>`; reply `8101`, result `[2]==0`.
- **DeleteIshIDs** (RCMP `0x0102`): `01 02 <part> <type:2> <startId:2> <endId:2>`
  (inclusive id range of ONE type); reply `8102`, result `[2]==0`.

### 6.1 Field-edit (overwrite) write

An existing item's slot is already sized, so an overwrite may be **chunked** in
≤`0x80`-byte writes (the radio appends into the pre-sized slot). Byte-safe pattern:
read the live item as a **backup**, write the new bytes, read back and **verify
byte-identical**; on any failure restore every item already written from its
backup, then exit without reset.

### 6.2 Create / delete items (structural)

- **Create:** a NEW item is sized by the **FIRST write's byte count** — the radio
  ignores the declared `itemsize` for allocation. So the **whole record must go in
  ONE WriteIshItem** (a chunked create allocates only the first chunk and the next
  chunk fails `IshOffsetOutOfRange` — hardware-proven). Every creatable record
  (channel 132 B, zone header, assignment let, contact let) fits one write; large
  items are only ever overwrites. A create must land on a **free id** — if the
  target already exists, abort and re-read (a stale/truncated read raced the id
  allocation).
- **Delete:** `DeleteIshIDs` over the id range.
- Structural writes are fully rolled back on any failure: each create is
  read-back-verified then deleted on a later failure; each overwrite/delete is
  backed up first and restored on failure (a delete's inverse is a single-write
  create of the backed-up bytes).

### 6.3 Commit / reset semantics — ⚠ `commit=false` STILL persists to flash

`programMode(1)` = **ExitWithRadioReset** (commit — the radio resets to apply).
`programMode(3)` = **ExitWithoutRadioReset**.

> ⚠ **On this radio, `commit=false` (exit without reset) STILL persists the writes
> to flash — it only skips the RESET.** Never treat a write or delete as a
> non-persisting "probe". Only read-only operations are safe probes.

---

## 7. ISH item type table (part `0x80`)

Types are given as their CPLayout number (hex ISH type in parentheses). "Let" = a
linked-list element; "header"/"DLH" = its list head. Lengths are the record byte
size where fixed.

| Record | Type | Notes |
|---|---|---|
| Radio config / General Settings (`RAD_CFG`) | `0x000A` (10) | Singleton. Carries CPS-password block + the **dynamic-size** field (§8). |
| Channel record (`CNV_PER_CMP`, 4091) | `0x0FFB` | **132 bytes**, flat record. |
| Zone/pool assignment let (`ZN_PER_ASGN_DLL`) | `0x0FFD` | 12-byte let: next-ptr + `0x0001` marker + channel-record ref. Defines channel-pool order and zone membership chains. |
| Zone header (`ZN_PER_ASGN_DLH`) | `0x0FFC` | Zone name (UTF-16 BE) + zone index + chain-head pointer. The Channel Pool is a `0x0FFC` header with discriminator `0x00A0` (not a user zone). |
| Digital contact let (`DIGITAL_UCL_DLL`) | `0x0FBE` | Name UTF-16 BE; DMR id + call type. |
| Analog contact let (`ANALOG_UCL_DLL`) | `0x0FBF` | |
| Quik-Call II contact let (`QCII_UCL_DLL`) | `0x0F9D` | listEntrySize 46. |
| Capacity Plus contact let (`CAPACITY_PLUS_UCL_DLL`) | `0x0FA2` | listEntrySize 42; Group = CAPPLUS value **1** (not 2). |
| Phone contact let (`UCL_GLB_PHONE_NUMBER_DLL`, 3977) | `0x0F89` | Bare 12-byte DLH (no running-count field); Name + Bch dial string. |
| RX group list header / let (`RX_TG_LIST`) | `0x0FB5` / `0x0FB4` | Member let length observed on HW. |
| Capacity Plus RX group header / let (`CAPPLUS_RX_TG_LIST`) | `0x0FA1` / `0x0FA0` | |
| Scan list header / let (`SCAN_PER`) | `0x0FF1` / `0x0FF0` | Channel `CP_SCANPERSLISTIT` → scan (4081). |
| Roam list header / let (`ST_SRCH`) | `0x0FAA` / `0x0FA9` | **Distinct object from scan** — channel `CP_SCNROAMLISTIT` → roam (4010). Carries SSP_* fields incl. RSSI threshold (`Minus120` converter). |
| Cap+ Voice list header / let (`TRUNK_PER_LIST`) | `0x0FA7` / `0x0FA6` | |
| Cap+ Data-revert list header / let (`DATA_REVERT_PER_LIST`) | `0x0FA5` / `0x0FA4` | |
| Cap+ Sites list header / let (`LCP_STLST`) | `0x0F81` / `0x0F80` | Site row refs Voice/Data/RX-group lists (full `[type:2][id:2]` refs). |
| Enhanced Privacy key slot (`ENHPRI_CMP`) | `0x0FAB` | §9. Key = Bch @1, 5 bytes (40-bit). |
| RAS key slot (`RASDATA_CMP`, 3964) | `0x0F7C` | Read-only here (feature NA on this model). |
| MDC signaling system (`MDC_SYS_CMP`) | `0x0FCC` | |
| Digital signaling (`DIGITAL_SIG_SYS_CMP`) | `0x0FBD` | Radio-wide digital signaling features. |
| Digital emergency system (`DIG_EMER`) | `0x0FB6` | |
| One Touch Access (`ONE_TCH_CALL_CMP`) | `0x0FB1` | 6 fixed slots (ids 0..5). |
| Quick Text message (`QCK_TXT_MSG`) | `0x0FBB` | One item per message; string @12 UTF-16 BE. |
| Menu config (`MENU`) | `0x005E` | §10 (menu parent derivations). |
| Phone system (`CS_*`) | `0x0F88` | §10 (phone code-present flags). |
| Network / data system (`NETSET_CMP`) | `0x0072` | Radio id, IP, UDP ports. |
| Accessory connector | `0x6D` | GPIO pins (§10 GPIO direction). |

---

## 8. Codeplug integrity — the `0x000A` dynamic-size field

The OEM CPS flags a codeplug "corrupt" (a generic unpack failure, **not a CRC**)
when a derived consistency field goes stale after a structural edit. The field is
written by the OEM's `PBAData_Fixup_AfterCompile`: in the part-`0x80` `RAD_CFG`
header (ISH type `0x000A`), a **4-byte big-endian value at `data[284..287]`** =
`GetDynamicSize(pba) / 8`.

An independent writer must **recompute this field after any structural (add/delete)
write** or the OEM's unpack fails. The computation sums, over the present item set,
per dynamic block type: `data.length*8 + count*16` bits, plus for header types an
extra `count * value * 8` (the associated list-let size×capacity). The block-size
table is derived codeplug **structure** (block types and sizes), not key material.

Validation note: on a real 42-channel R01.12 codeplug the value is exactly 9818
(what the radio stored), which pins the formula. One documented ambiguity — whether
the privacy (`0x73`) and password (`0x7C`) blocks are counted — is resolved by
**calibrating** against a known-good reference codeplug (read the stored value,
detect which variant matches, recompute with that rule); default is "exclude"
(matches the owner's real data). Write the recomputed value into a **clone** of the
`0x000A` item and swap it in — never mutate the shared read buffer in place (that
poisons the diff baseline so the corrected size never gets written).

---

## 9. Enhanced Privacy key slots (`0x0FAB`) — install-on-CREATE *mechanism* (no key values)

The 40-bit Enhanced Privacy key lives in the codeplug: `ENHPRI_CMP` (ISH `0x0FAB`),
`ENHPRI_PKEY` = Bch @ byte 1, 5 bytes. Byte 0 is the key id.

> **Mechanism, not values.** The radio only **INSTALLS** a key when the `0x0FAB`
> item is **CREATED**. An in-place **OVERWRITE** is stored and even reads back
> correctly in that session, but does **not take effect on-air**. So to change a
> key slot you must do it in **two sessions**: session 1 **DELETE** the slot
> (`commit=false`), session 2 **CREATE** it fresh with the key bytes (`commit=true`).
> A recovery session recreates the slots if the second session fails.

The radio **hides key values on read** (returns all-`0xFF` on this firmware, all-
`0x00` on others), exactly like the Motorola CPS, which re-injects keys from its own
key store on every write. An independent tool must therefore keep its **own local
key store** (here `~/.massi/privacy_keys.json`, mode 0600, never committed), filled
by the user typing keys or by opening a `.ctb`. A slot rewrite whose value is hidden
and not in the store is **refused, never guessed** (guessing installs a junk key).
**No key bytes appear in this document or in the repo; test vectors use dummy keys.**

---

## 10. OEM-derived fields that must be written

Several fields are **computed by the OEM at compile time** from other fields. They
can't be seen in a read-back or round-trip — only the OEM's own read of a write
reveals a stale one (a stale value triggers the OEM "device conversion" prompt).
An independent writer must reproduce these, and only for **records that actually
change** (untouched records stay byte-identical):

- **`CP_TXDEV`** (channel TX deviation, @44 bits 1:0) ← bandwidth (12.5 kHz → 2.5,
  20 → 4, 25 → 5).
- **`CP_USELD`** (@52 bit 3) ← (TX == RX frequency/squelch match) AND not on a roam
  list.
- **Digital signaling ref** — on digital-family channels, TX/RX signaling refs
  (`CP_TXSIGSYSIT` @0x18 / `CP_RXSIGSYSIT` @0x5C) → `0x0FBD0000`
  (SignalingSystems[0]).
- **Menu Write + Quick Text submenu** bits ← the Messages (MENU_MSG) setting.
- **Menu Scan / Call Log parents** ← their sub-items (the top-level Scan entry =
  Scan On/Off OR Edit List; Call Log = Missed OR Answered OR Outgoing).
- **GPIO pin direction** (`AC_GPIOn`, hidden) ← the pin's Feature (input functions
  → 0, output functions → 1), per the OEM GPIO value-setter.
- **Phone access / de-access "code present" flags** (phone system byte 4 bits 4/5)
  ← whether the access / de-access code decodes to non-empty.

Related rules the writer should honor (OEM Applicable / value-setter logic): hide
fields the OEM marks `Applicable="NA"` for this portable (leave their bytes
untouched); grey (don't force) `Disabled` fields; drive dependent resets (Passive
ValueSetters) only when the controlling field changes; and evaluate option-list
visibility from the model's real tokens (model alias, codeplug version, band, CFS
features) — family-only tokens give wrong lists.

---

## 11. `.ctb` file format (read-only here)

A saved `.ctb` is an outer XML wrapper whose `<RADIO>` body is an **AES-256-CBC +
gzip** blob that decodes to the full `LTD_CODEPLUG` XML (the same object model as
the live read, with field values as named enum tokens like `HIGHPWR`, `SLOT1`). The
**AES key and IV are Motorola's** and are loaded at runtime from the user's own key
file (`ctbKey`/`ctbIv` in `~/.massi/mototrbo.json`), never from the repo. Reading a
`.ctb` populates the editor without a live radio; it has no ISH item ids, so
structural (whole-list add/delete) writes that need an ISH chain base are gated to
live reads. Writing a `.ctb` file back is **not** implemented (it needs the
signed-XML round-trip).

---

## 12. Field-map pointer (reference implementation)

- **Link / transport:** `src/main/mototrbo_link.ts` (RNDIS + TCP/IP), `src/main/
  moto_reenum.ts` + `native/moto_reenum.c` (macOS re-enumerate), `src/main/
  mototrbo.ts` (XNL/XCMP/RCMP, auth, security unlock, ISH read/write primitives),
  `src/main/mototrbo_keys.ts` (runtime key loading — user-supplied, out of repo).
- **Codeplug codecs:** `src/codeplug/mototrbo.ts` (channel/zone/contact/list/
  settings parse+encode, compile-derived fields), `src/codeplug/mototrbo_tables.ts`
  (field maps), `src/codeplug/mototrbo_integrity.ts` (dynamic-size field),
  `src/codeplug/mototrbo_privacy.ts` (key-slot recreate planning),
  `src/codeplug/ctb.ts` (`.ctb` file reader).
- **Read payload builder:** `src/main/mototrbo_payload.ts` (`buildTrboReadPayload`).

---

## 13. Hazards

- ⚠ **`commit=false` still persists to flash** (§6.3). There is no non-persisting
  write probe — only reads are safe.
- ⚠ **Channel create must be one write** (§6.2); a chunked create corrupts/truncates
  the new item.
- ⚠ **Recompute `0x000A` dynamic size after structural writes** (§8) or the OEM
  calls the codeplug corrupt.
- ⚠ **Enhanced Privacy keys install only on CREATE** (§9); overwrite verifies but
  fails on-air.
- ⚠ **Write part `0x80` only.** Never write `0x81` (security/serial) or `0x82`
  (calibration).
- ⚠ **A new channel must be threaded into the Channel-Pool chain** (a new `0x0FFD`
  let) or the OEM shows it nowhere; and the **reserved record** at id =
  channel-count must be preserved and skipped when allocating a new id.
- ⚠ **Back up and verify every write**; roll back on any failure.
- ⚠ **This is codeplug only — no firmware flashing.** The flasher path was removed
  after it bricked radios (it wrote app/DSP but not the L2 bootloader + software
  header table). Do not rebuild it.

---

## 14. Status

- **Link, session, read:** hardware-proven on real XPR 6550 radios (incl. the
  macOS full-speed re-enumerate for older R01.06.x units).
- **Field-edit write + structural (add/delete) write:** hardware-proven, including
  persistence across radio reset and byte-identical revert.
- **Round 4 (OEM write-sweep vs the real Motorola CPS):** every settings section,
  the masters, and a channel-field sweep written by this implementation were **read
  CLEAN by the Motorola CPS with every value equal** — General Settings 35/35; a
  95-field sweep across accessories / buttons / scan / digital signaling / menu /
  network / phone / Cap+ / QCII / MDC in one write; digital emergency; masters 4/4;
  a 28-field channel sweep (analog + digital). The compile-derived fields in §10
  were the specific culprits found and fixed during this sweep.
- **Open item:** one NA/hidden field (`RC_EMERCALLHT = 500`) prompts on the OEM —
  moot on this model since the field is NA. Populated Capacity Plus writes are
  byte-proven offline but not hardware-exercised (the test radio is conventional).
