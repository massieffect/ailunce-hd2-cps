// Pure write planner for the Anytone D878 / GD-AT10G: turns a renderer payload + the last read baseline into the exact
// record/region writes (no serial I/O). The IPC handler uploads `edits`; tools/harnesses can run it offline against a backup.
import {
  encodeAnytoneChannel, encodeAnytoneChannelExt, CHANNEL_EXT_OFFSET, encodeAnytoneContact, encodeAnytoneRadioId,
  encodeAnytoneZoneName, encodeAnytoneZoneList, encodeZoneHidden, encodeAnytoneGroupList, encodeAnytoneScanList,
  parseAnytoneSettings, encodeAnytoneSettings, ANYTONE_SETTINGS_SCHEMA, SETTINGS_LEN,
  channelAddr, radioIdAddr, zoneNameAddr, zoneListAddr, grouplistAddr, scanlistAddr,
  CONTACT_BASE, CONTACT_STRIDE,
  encodeAnytoneDtmf, encodeAnytoneTwoTone, encodeAnytoneFiveTone, encodeAnytoneAprs, encodeAnytoneTalkAlias, encodeAnytoneRoamCh, encodeAnytoneRoamZone,
  DTMF_BASE, DTMF_STRIDE, DTMF_COUNT, DTMF_BYTEMAP, DTMF_INDEX, TWOTONE_BASE, TWOTONE_STRIDE, FIVETONE_BASE, FIVETONE_STRIDE, FIVETONE_BITMAP, FIVETONE_COUNT, fiveToneNewRecord, TWOTONE_BITMAP, TWOTONE_COUNT, twoTonePresent, TWOTONEDEC_BASE, TWOTONEDEC_STRIDE, TWOTONEDEC_COUNT, TWOTONEDEC_BITMAP, encodeAnytoneTwoToneDec, type AnytoneTwoToneDec,
  ROAMCH_BASE, ROAMCH_STRIDE, ROAMZONE_BASE, ROAMZONE_STRIDE, type AnytoneAprs, type AnytoneTalkAlias, type AnytoneRoamCh,
  encodeAnytoneArc4, encodeAnytoneAes, encodeEncBitmap, encodeBasicEncCodes, ARC4_BASE, ARC4_STRIDE, ARC4_BITMAP, AES_BASE, AES_STRIDE, AES_BITMAP, GD_AES_BASE,
  mhzToFmBcd, encodeFmBitmap, FM_COUNT, FM_STRIDE, FM_SCAN_BITMAP,
  encodeAnytoneDtmfSettings, type AnytoneDtmfSettings,
  encodeAnytoneTwoToneSettings, type AnytoneTwoToneSettings, encodeAnytoneFiveToneSettings, type AnytoneFiveToneSettings,
  encodeAnytoneOffsetFreqs, encodeAnytoneHotKeys, type AnytoneHotKey, encodeAnytoneQuickCalls, type AnytoneQuickCall, encodeAnytoneFiveToneFns, type AnytoneFiveToneFn, encodeSmsText, encodeSmsSlots, parseSmsText, smsMsgAddr, SMS_COUNT, SMS_MSG_STRIDE, encodeStatusMsgRegion, encodeStatusMsgBitmap, STATUSMSG_COUNT, encodeAnytoneAlarm, encodeAnytoneAlarmExt, type AnytoneAlarm,
  type AnytoneChannel, type AnytoneContact, type AnytoneRadioId, type AnytoneZone,
  type AnytoneGroupList, type AnytoneScanList,
  type AnytoneDtmf, type AnytoneTwoTone, type AnytoneFiveTone,
} from '../codeplug/anytone.js';
import type { AnytoneCodeplug } from './anytone.js';
import {
  ANY_VFO_SLOT, CH_BITMAP_ADDR, ZSL_BITMAP_ADDR, ZONE_BIT_OFF, SCANL_BIT_OFF, RADIOID_BIT_OFF, GLIST_BITMAP, CONTACT_BITMAP_ADDR, NCONTACTS,
  CONTACT_INDEX_BASE, CONTACT_IDTABLE_878, contactMapKey, EXT_SETTINGS_BASE, MASTERID_BASE, GPSROAM_BASE, encodeAnytoneMasterId, encodeAnytoneGpsRoam, type AnytoneMasterId, type AnytoneGpsRoam, ZONE_A_OFF, ZONE_B_OFF, OEM_NEW_CHANNEL, OEM_NEW_CHANNEL_EXT,
} from '../codeplug/anytone.js';

export interface AnytoneWritePayload {
  masterId?: AnytoneMasterId; gpsRoam?: AnytoneGpsRoam[];
  channels?: AnytoneChannel[]; contacts?: AnytoneContact[]; radioIds?: AnytoneRadioId[];
  vfoChannels?: AnytoneChannel[];   // VFO A/B (slots 4000/4001): encoded over their own records, never in the channel bitmap
  zones?: AnytoneZone[]; groupLists?: AnytoneGroupList[]; scanLists?: AnytoneScanList[];
  settings?: Record<string, number | boolean | string>;
  dtmf?: AnytoneDtmf[]; twoTone?: AnytoneTwoTone[]; fiveTone?: AnytoneFiveTone[]; aprs?: AnytoneAprs; talkAlias?: AnytoneTalkAlias; roamCh?: AnytoneRoamCh[];
  roamZone?: Array<{ index: number; name: string; members: number[] }>;
  encKeys?: Array<{ type: 'ARC4' | 'AES'; id: number; key: string }>;
  basicEncCodes?: string[];
  fm?: { channels: number[]; vfo: number; scan?: boolean[] };
  dtmfSettings?: AnytoneDtmfSettings;
  twoToneSettings?: AnytoneTwoToneSettings;
  fiveToneSettings?: AnytoneFiveToneSettings;
  offsetFreqs?: number[];
  hotKeys?: AnytoneHotKey[];
  quickCalls?: AnytoneQuickCall[];
  fiveToneFns?: AnytoneFiveToneFn[];
  twoToneDec?: AnytoneTwoToneDec[];
  sms?: string[];
  statusMsgs?: string[];
  alarm?: AnytoneAlarm;
}


/** A renderer key ≥ NEW_KEY marks an item created in Massi (no radio slot yet). */
export const NEW_KEY = 100000;
type Write = { addr: number; data: Buffer };
const bitOf = (bm: Buffer, i: number) => (bm[i >> 3] >> (i & 7)) & 1;
const setBitIn = (bm: Buffer, i: number, on: boolean) => { if (on) bm[i >> 3] |= 1 << (i & 7); else bm[i >> 3] &= ~(1 << (i & 7)); };
function diffBlocks(addr: number, oldB: Buffer, newB: Buffer, out: Write[]): void {
  for (let o = 0; o < newB.length; o += 16) if (!newB.subarray(o, o + 16).equals(oldB.subarray(o, o + 16))) out.push({ addr: addr + o, data: Buffer.from(newB.subarray(o, o + 16)) });
}

/**
 * Structural add/delete, OEM semantics (CPS 3.06 fake-radio captures 2026-12-21):
 *  • channel / zone / radio-ID / scan-list / talk-group list: slots are fixed; presence = bitmap. Delete clears the bit (record
 *    left as is); a deleted zone's A/B channel entries reset to 0; channels pointing at a deleted radio ID → 0, at a deleted
 *    scan / talk-group list → 0xFF (none).
 *  • contacts are COMPACTED in list order: records shift down (freed tail zero-filled), contact bitmap (SET = invalid) and the
 *    dense index list 0x02600000 are rebuilt, the D878UV2 contact-ID map 0x04800000 is rewritten (sorted by BCD key), and every
 *    contact reference (channel +0x14, talk-group members, hot keys) is remapped; a reference to a deleted contact → 0.
 * Renderer keys: an item's `index` is its slot from the read, or ≥ NEW_KEY for an item created in Massi; references use keys.
 */
export function normalizeAnytoneStructure(lp: AnytoneCodeplug, payload: AnytoneWritePayload): { payload: AnytoneWritePayload; extra: Write[]; settingsPatch: Array<[number, number]>; contactWrites?: Array<{ rec: Buffer; addr: number }>; newCh: Set<number> } {
  const p: AnytoneWritePayload = { ...payload };
  const extra: Write[] = []; const settingsPatch: Array<[number, number]> = [];
  let chs: AnytoneChannel[] | undefined = p.channels ? p.channels.map((c) => ({ ...c })) : undefined;
  const chList = (): AnytoneChannel[] => (chs ??= lp.channels.map((c) => ({ ...c })));
  // ---- slot-allocate NEW items (key ≥ NEW_KEY) per fixed-slot list, lowest free slot first ----
  const alloc = <T extends { index: number }>(items: T[] | undefined, taken: Iterable<number>, max: number): Map<number, number> => {
    const m = new Map<number, number>(); if (!items) return m;
    const used = new Set<number>(taken); for (const it of items) if (it.index < NEW_KEY) used.add(it.index);
    let next = 0;
    for (const it of items) if (it.index >= NEW_KEY) { while (used.has(next)) next++; if (next >= max) throw new Error('no free slot'); m.set(it.index, next); used.add(next); it.index = next; }
    return m;
  };
  const chNew = alloc(chs, [], 4000);
  const newCh = new Set<number>(chNew.values());
  const remapCh = (k: number) => chNew.get(k) ?? k;
  if (p.zones) p.zones = p.zones.map((z) => ({ ...z, members: z.members.map(remapCh) }));
  if (p.scanLists) p.scanLists = p.scanLists.map((sl) => ({ ...sl, members: sl.members.map(remapCh), priCh1: remapCh(sl.priCh1), priCh2: remapCh(sl.priCh2) }));
  const zNew = alloc(p.zones, [], 250); void zNew;
  const ridNew = alloc(p.radioIds, [], 250);
  const slNew = alloc(p.scanLists, [], 250);
  const glNew = alloc(p.groupLists, [], 250);
  if (chs) for (const c of chs) { c.radioId = ridNew.get(c.radioId) ?? c.radioId; if (c.scanListIndex !== 0xff) c.scanListIndex = slNew.get(c.scanListIndex) ?? c.scanListIndex; if (c.rxGroupIndex !== 0xff) c.rxGroupIndex = glNew.get(c.rxGroupIndex) ?? c.rxGroupIndex; }
  // ---- channel bitmap ----
  if (chs && p.channels) {
    const keep = new Set(chs.map((c) => c.index)); const bm = Buffer.from(lp.rawChBm);
    for (const c of lp.channels) if (!keep.has(c.index)) setBitIn(bm, c.index, false);
    for (const i of keep) setBitIn(bm, i, true);
    diffBlocks(CH_BITMAP_ADDR, lp.rawChBm, bm, extra);
  }
  // ---- zone / radio-ID / scan-list bitmaps (one 0x60-byte span of the ZSL region; hidden-zone bits at +0x60 are separate) ----
  const zsl = Buffer.from(lp.rawZsl);
  const listBits = (items: Array<{ index: number }> | undefined, prev: Array<{ index: number }>, off: number): Set<number> => {
    const gone = new Set<number>(); if (!items) return gone;
    const keep = new Set(items.map((x) => x.index));
    for (const x of prev) if (!keep.has(x.index)) { setBitIn(zsl.subarray(off), x.index, false); gone.add(x.index); }
    for (const i of keep) setBitIn(zsl.subarray(off), i, true);
    return gone;
  };
  const zGone = listBits(p.zones, lp.zones, ZONE_BIT_OFF);
  const ridGone = listBits(p.radioIds, lp.radioIds, RADIOID_BIT_OFF);
  const slGone = listBits(p.scanLists, lp.scanLists, SCANL_BIT_OFF);
  diffBlocks(ZSL_BITMAP_ADDR, lp.rawZsl.subarray(0, 0x60), zsl.subarray(0, 0x60), extra);
  for (const z of zGone) settingsPatch.push([ZONE_B_OFF + z * 2, 0]);   // OEM 3.06 resets the deleted zone's B channel only (A is kept)
  if (p.zones) for (const z of p.zones) { if (z.aPos != null) settingsPatch.push([ZONE_A_OFF + z.index * 2, z.aPos]); if (z.bPos != null) settingsPatch.push([ZONE_B_OFF + z.index * 2, z.bPos]); }
  // ---- talk-group list bitmap ----
  const glGone = new Set<number>();
  if (p.groupLists) {
    const bm = Buffer.from(lp.rawGlBm); const keep = new Set(p.groupLists.map((g) => g.index));
    for (const g of lp.groupLists) if (!keep.has(g.index)) { setBitIn(bm, g.index, false); glGone.add(g.index); }
    for (const i of keep) setBitIn(bm, i, true);
    diffBlocks(GLIST_BITMAP, lp.rawGlBm, bm, extra);
  }
  // ---- references to deleted fixed-slot items ----
  if (ridGone.size || slGone.size || glGone.size) for (const c of chList()) {
    if (ridGone.has(c.radioId)) c.radioId = 0;
    if (slGone.has(c.scanListIndex)) c.scanListIndex = 0xff;
    if (glGone.has(c.rxGroupIndex)) c.rxGroupIndex = 0xff;
  }
  // ---- contacts: compaction (OEM) ----
  let contactWrites: Array<{ rec: Buffer; addr: number }> | undefined;
  if (p.contacts) {
    const prev = lp.contacts;
    const structural = p.contacts.length !== prev.length || p.contacts.some((c, i) => c.index !== prev[i].index) || prev.some((c, i) => c.index !== i);
    if (structural) {
      if (lp.contactsTotal > prev.length) throw new Error(`the radio has ${lp.contactsTotal} contacts but only ${prev.length} were read — read them all before adding/deleting contacts`);
      const toPos = new Map<number, number>(); p.contacts.forEach((c, i) => toPos.set(c.index, i));
      const ref = (k: number) => (k === 0xffff ? 0xffff : toPos.get(k) ?? 0);
      const n = p.contacts.length; const oldN = Math.max(0, ...prev.map((c) => c.index + 1));
      contactWrites = [];
      p.contacts.forEach((c, i) => {
        const rec = encodeAnytoneContact(lp.rawCt.get(c.index) ?? Buffer.alloc(CONTACT_STRIDE, 0x00), { ...c, index: i });
        const cur = lp.rawCt.get(i);
        if (!cur || !rec.equals(cur.subarray(0, CONTACT_STRIDE))) contactWrites!.push({ rec, addr: CONTACT_BASE + i * CONTACT_STRIDE });
      });
      // The OEM writes contact data only up to the end of the last kept record: the 16-byte block holding that end is written
      // with zeros past it, so a freed tail record keeps everything after its first partial block (invalid via the bitmap).
      const end = n * CONTACT_STRIDE, padEnd = Math.ceil(end / 16) * 16;
      if (n < oldN && padEnd > end) { const cur = lp.rawCt.get(n); if (cur && !cur.subarray(0, padEnd - end).every((b) => b === 0)) contactWrites.push({ rec: Buffer.alloc(padEnd - end, 0x00), addr: CONTACT_BASE + end }); }
      const bm = Buffer.from(lp.rawCtBm);
      for (let i = 0; i < Math.max(n, oldN); i++) setBitIn(bm, i, i >= n);       // SET = invalid
      diffBlocks(CONTACT_BITMAP_ADDR, lp.rawCtBm, bm, extra);
      const span = Math.ceil((Math.max(n, oldN) + 1) * 4 / 16) * 16;
      const idx = Buffer.alloc(span, 0xff); for (let i = 0; i < n; i++) idx.writeUInt32LE(i, i * 4);
      for (let o = 0; o < span; o += 16) extra.push({ addr: CONTACT_INDEX_BASE + o, data: idx.subarray(o, o + 16) });
      if (!(lp.model ?? '').includes('878S')) {        // D878UV2 contact-ID map (the GD-AT10G map location is unverified — leave it)
        const ents = p.contacts.map((c, i) => [contactMapKey(c.id, c.type), i] as [number, number]).sort((a, b) => a[0] - b[0]);
        const tspan = Math.ceil(Math.max(n, oldN) * 8 / 16) * 16 || 16;
        const tab = Buffer.alloc(tspan, 0xff); ents.forEach(([k, i], j) => { tab.writeUInt32LE(k, j * 8); tab.writeUInt32LE(i, j * 8 + 4); });
        for (let o = 0; o < tspan; o += 16) extra.push({ addr: CONTACT_IDTABLE_878 + o, data: tab.subarray(o, o + 16) });
      }
      for (const c of chList()) c.contactIndex = ref(c.contactIndex);
      const gls = (p.groupLists ?? lp.groupLists).map((g) => ({ ...g, members: g.members.filter((k) => toPos.has(k)).map((k) => toPos.get(k)!) }));
      p.groupLists = gls;
      const hks = (p.hotKeys ?? lp.hotKeys).map((h) => (h.callType === 1 && h.callObject >= 0 ? { ...h, callObject: toPos.get(h.callObject) ?? 0 } : { ...h }));   // digital call object = contact slot
      p.hotKeys = hks;
      p.contacts = undefined;
    } else p.contacts = p.contacts.map((c) => ({ ...c }));
  }
  if (chs) p.channels = chs;
  return { payload: p, extra, settingsPatch, contactWrites, newCh };
}

export function planAnytoneWrite(lp: AnytoneCodeplug, payloadIn: AnytoneWritePayload) {
  const norm = normalizeAnytoneStructure(lp, payloadIn);
  const payload = norm.payload;
  // Encode each edited record against its raw baseline; write only records that actually changed.
  const changed = (rec: Buffer, base: Buffer | undefined) => !base || Buffer.compare(rec, base.subarray(0, rec.length)) !== 0;
  const chan = (payload.channels ?? []).map((c) => ({ rec: encodeAnytoneChannel(norm.newCh.has(c.index) ? OEM_NEW_CHANNEL : (lp.rawCh.get(c.index) ?? OEM_NEW_CHANNEL), c), addr: channelAddr(c.index), index: c.index }))
    .filter((e) => changed(e.rec, lp.rawCh.get(e.index)));
  // Per-channel extension (ch+0x2000): separate TX color code. Only write when the extension exists in the baseline.
  const chExt = (payload.channels ?? []).filter((c) => lp.rawChExt.has(c.index) || norm.newCh.has(c.index))
    .map((c) => ({ rec: encodeAnytoneChannelExt(norm.newCh.has(c.index) ? OEM_NEW_CHANNEL_EXT : lp.rawChExt.get(c.index)!, c), addr: channelAddr(c.index) + CHANNEL_EXT_OFFSET, index: c.index }))
    .filter((e) => changed(e.rec, lp.rawChExt.get(e.index)));
  for (const c of payload.vfoChannels ?? []) {   // VFO A / VFO B (OEM rows "VFO A"/"VFO B")
    if (c.index !== ANY_VFO_SLOT && c.index !== ANY_VFO_SLOT + 1) continue;
    const base = lp.rawCh.get(c.index); if (!base) continue;
    const rec = encodeAnytoneChannel(base, c); if (changed(rec, base)) chan.push({ rec, addr: channelAddr(c.index), index: c.index });
    const eb = lp.rawChExt.get(c.index); if (eb) { const er = encodeAnytoneChannelExt(eb, c); if (changed(er, eb)) chExt.push({ rec: er, addr: channelAddr(c.index) + CHANNEL_EXT_OFFSET, index: c.index }); }
  }
  const rids = (payload.radioIds ?? []).map((r) => ({ rec: encodeAnytoneRadioId(lp.rawRid.get(r.index) ?? Buffer.alloc(32, 0x00), r), addr: radioIdAddr(r.index), index: r.index }))
    .filter((e) => changed(e.rec, lp.rawRid.get(e.index)));
  const znames = (payload.zones ?? []).map((z) => ({ rec: encodeAnytoneZoneName(lp.rawZname.get(z.index) ?? Buffer.alloc(32, 0x00), z.name), addr: zoneNameAddr(z.index), index: z.index }))
    .filter((e) => changed(e.rec, lp.rawZname.get(e.index)));
  const zlists = (payload.zones ?? []).map((z) => ({ rec: encodeAnytoneZoneList(z.members), addr: zoneListAddr(z.index), index: z.index }))
    .filter((e) => changed(e.rec, lp.rawZlist?.get(e.index)));
  const glists = (payload.groupLists ?? []).map((g) => ({ rec: encodeAnytoneGroupList(lp.rawGl.get(g.index) ?? Buffer.alloc(320, 0xff), g), addr: grouplistAddr(g.index), index: g.index }))
    .filter((e) => changed(e.rec, lp.rawGl.get(e.index)));
  const slists = (payload.scanLists ?? []).map((sl) => ({ rec: encodeAnytoneScanList(lp.rawSl.get(sl.index) ?? Buffer.alloc(192, 0xff), sl), addr: scanlistAddr(sl.index), index: sl.index }))
    .filter((e) => changed(e.rec, lp.rawSl.get(e.index)));
  const cts = norm.contactWrites ? norm.contactWrites.map((w) => ({ ...w, index: Math.floor((w.addr - CONTACT_BASE) / CONTACT_STRIDE) })) : (payload.contacts ?? []).map((c) => ({ rec: encodeAnytoneContact(lp.rawCt.get(c.index) ?? Buffer.alloc(100, 0x00), c), addr: CONTACT_BASE + c.index * CONTACT_STRIDE, index: c.index }))
    .filter((e) => changed(e.rec, lp.rawCt.get(e.index)));
  // Analog Address Book: the OEM COMPACTS on write (OEM capture 2026-12-21: an entry typed in row 2 of an empty book was written to
  // slot 0) — entries with a Number go to slots 0..N-1, bytemap 0x00 for those and 0xFF for the rest (other records untouched).
  const dtList = (payload.dtmf ?? []).filter((d) => !!(d.number || '').trim()).slice(0, DTMF_COUNT).map((d, i) => ({ ...d, index: i }));
  const dtmfW = dtList.map((d) => ({ rec: encodeAnytoneDtmf(lp.rawDtmf.get(d.index) ?? Buffer.alloc(DTMF_STRIDE, 0x00), d), addr: DTMF_BASE + d.index * DTMF_STRIDE, index: d.index }))
    .filter((e) => changed(e.rec, lp.rawDtmf.get(e.index)));
  let dtBmNew: Buffer | undefined;
  let lpDtmfIdxNew: Buffer | undefined;
  if (payload.dtmf) { const bm = Buffer.from(lp.rawDtmfBm.subarray(0, DTMF_COUNT)); for (let i = 0; i < DTMF_COUNT; i++) bm[i] = i < dtList.length ? 0x00 : 0xff;
    if (!bm.equals(lp.rawDtmfBm.subarray(0, DTMF_COUNT))) { dtBmNew = bm; for (let o = 0; o < DTMF_COUNT; o += 16) if (!bm.subarray(o, o + 16).equals(lp.rawDtmfBm.subarray(o, o + 16))) norm.extra.push({ addr: DTMF_BYTEMAP + o, data: Buffer.from(bm.subarray(o, o + 16)) }); }
    // list-order index @0x02900000 = 0,1,…,n-1 then 0xFF (Massi compacts) — the OEM writes it with every address-book change
    const idx = Buffer.alloc(DTMF_COUNT, 0xff); for (let i = 0; i < dtList.length; i++) idx[i] = i;
    const oldIdx = lp.rawDtmfIdx ?? Buffer.alloc(DTMF_COUNT, 0xff);
    for (let o = 0; o < DTMF_COUNT; o += 16) if (!idx.subarray(o, o + 16).equals(oldIdx.subarray(o, o + 16))) norm.extra.push({ addr: DTMF_INDEX + o, data: Buffer.from(idx.subarray(o, o + 16)) });
    lpDtmfIdxNew = idx; }
  // 2Tone encode (24) + decode (16) lists = FIXED rows like the OEM: a row with a tone or name is present (bit set, record written
  // from zeros if new); an emptied row only clears its bit (OEM write capture 2026-12-21).
  const bmFor = (base: Buffer, count: number, present: number[]) => { const bm = Buffer.from(base.subarray(0, 16)); for (let i = 0; i < count; i++) bm[i >> 3] &= ~(1 << (i & 7)); for (const i of present) if (i >= 0 && i < count) bm[i >> 3] |= 1 << (i & 7); return bm.equals(base.subarray(0, 16)) ? undefined : bm; };
  const ttPresent = (payload.twoTone ?? []).filter((t) => twoTonePresent(t));
  const ttW = ttPresent.map((t) => ({ rec: encodeAnytoneTwoTone(lp.rawTwoTone.get(t.index) ?? Buffer.alloc(TWOTONE_STRIDE, 0x00), t), addr: TWOTONE_BASE + t.index * TWOTONE_STRIDE, index: t.index }))
    .filter((e) => changed(e.rec, lp.rawTwoTone.get(e.index)));
  const ttBmNew = payload.twoTone ? bmFor(lp.rawTwoToneBm, TWOTONE_COUNT, ttPresent.map((t) => t.index)) : undefined;
  if (ttBmNew) norm.extra.push({ addr: TWOTONE_BITMAP, data: ttBmNew });
  const tdPresent = (payload.twoToneDec ?? []).filter((t) => twoTonePresent(t));
  const tdW = tdPresent.map((t) => ({ rec: encodeAnytoneTwoToneDec(lp.rawTwoToneDec.get(t.index) ?? Buffer.alloc(TWOTONEDEC_STRIDE, 0x00), t), index: t.index }))
    .filter((e) => changed(e.rec, lp.rawTwoToneDec.get(e.index)));
  for (const e of tdW) for (let o = 0; o < TWOTONEDEC_STRIDE; o += 16) norm.extra.push({ addr: TWOTONEDEC_BASE + e.index * TWOTONEDEC_STRIDE + o, data: Buffer.from(e.rec.subarray(o, o + 16)) });
  const tdBmNew = payload.twoToneDec ? bmFor(lp.rawTwoToneDecBm, TWOTONEDEC_COUNT, tdPresent.map((t) => t.index)) : undefined;
  if (tdBmNew) norm.extra.push({ addr: TWOTONEDEC_BITMAP, data: tdBmNew });
  // 5Tone encode list = 100 FIXED rows like the OEM (OEM write capture 2026-12-21): a row is present iff it has an Encode ID —
  // its bitmap bit is set and its record written (new rows start from the OEM default record); an emptied row only clears its bit.
  const ftPresent = (payload.fiveTone ?? []).filter((f) => !!(f.id || '').trim());
  const ftW = ftPresent.map((f) => ({ rec: encodeAnytoneFiveTone(lp.rawFiveTone.get(f.index) ?? fiveToneNewRecord(), f), addr: FIVETONE_BASE + f.index * FIVETONE_STRIDE, index: f.index }))
    .filter((e) => changed(e.rec, lp.rawFiveTone.get(e.index)));
  let ftBmNew: Buffer | undefined;
  if (payload.fiveTone) {
    const bm = Buffer.from(lp.rawFiveToneBm.subarray(0, 16)); for (let i = 0; i < FIVETONE_COUNT; i++) bm[i >> 3] &= ~(1 << (i & 7));
    for (const f of ftPresent) if (f.index >= 0 && f.index < FIVETONE_COUNT) bm[f.index >> 3] |= 1 << (f.index & 7);
    if (!bm.equals(lp.rawFiveToneBm.subarray(0, 16))) { norm.extra.push({ addr: FIVETONE_BITMAP, data: bm }); ftBmNew = bm; }
  }
  const isGd = (lp.model ?? '').includes('878S');   // GD-AT10G idents "D878S" (hoisted; also used for AES below)
  // ⚠️ GD flash-sector hazard (HW-proven 2026-11-30): on the GD-AT10G, committing a targeted write to any block
  // in the 0x02501000–0x02501fff sector (APRS 0x02501000, analog-APRS 0x02501200, Talk Alias / ext 0x02501400)
  // ERASES the whole sector and, with it, the General settings region at 0x02500000 — a one-block Talk-Alias
  // write wiped 1311 bytes of general settings to 0xff. The GD has no independent ext-settings element there
  // (reads are real flash, but isolated writes trigger a cross-page erase). General-region writes (0x02500000)
  // are self-contained and safe. So on the GD we write ONLY the general region in this sector and skip the
  // ext-sector regions. (On the Anytone 878UV2 the erase granularity is per-page, so these stay enabled there.)
  let settingsRegion = payload.settings ? ((r) => changed(r, lp.settings) ? r : undefined)(encodeAnytoneSettings(lp.settings, payload.settings)) : undefined;
  if (norm.settingsPatch.length) {                       // zone A/B channel table lives in the general-settings region
    const r = Buffer.from(settingsRegion ?? lp.settings); for (const [o, v] of norm.settingsPatch) r.writeUInt16LE(v & 0xffff, o);
    if (!r.equals(lp.settings)) settingsRegion = r;
  }
  const aprsRegion = (payload.aprs && !isGd) ? ((r) => changed(r, lp.rawAprs) ? r : undefined)(encodeAnytoneAprs(lp.rawAprs, payload.aprs)) : undefined;
  // Optional Setting fields in the extended element (0x02501420+; Talk Alias owns +0x00..0x1f). The GD-AT10G CPS writes this
  // element too (ext 0x02501400–0x025014FF, captured 2026-12-21); the old "GD sector hazard" was the 16 KB erase unit, which the
  // two-session whole-unit write already handles. The GD page only shows ext fields ≤ +0x44, so nothing past 0x025014FF changes.
  if (payload.settings && lp.rawExt) {
    const ext = encodeAnytoneSettings(lp.rawExt, payload.settings, 'ext');
    for (let o = 0x20; o < ext.length; o += 16) if (!ext.subarray(o, o + 16).equals(lp.rawExt.subarray(o, o + 16))) norm.extra.push({ addr: EXT_SETTINGS_BASE + o, data: Buffer.from(ext.subarray(o, o + 16)) });
  }
  // Master Id / GPS Roaming (whole-unit rewrite keeps every neighbour — radio IDs share the Master Id unit)
  const diff16 = (base: number, oldB: Buffer, newB: Buffer) => { for (let o = 0; o < newB.length; o += 16) if (!newB.subarray(o, o + 16).equals(oldB.subarray(o, o + 16))) norm.extra.push({ addr: base + o, data: Buffer.from(newB.subarray(o, o + 16)) }); };
  const masterIdRec = payload.masterId && lp.rawMasterId && !isGd ? encodeAnytoneMasterId(lp.rawMasterId, payload.masterId) : undefined;
  if (masterIdRec) diff16(MASTERID_BASE, lp.rawMasterId, masterIdRec);
  const gpsRoamRec = payload.gpsRoam && lp.rawGpsRoam ? encodeAnytoneGpsRoam(lp.rawGpsRoam, payload.gpsRoam) : undefined;
  if (gpsRoamRec) diff16(GPSROAM_BASE, lp.rawGpsRoam, gpsRoamRec);
  const talkAliasRegion = (payload.talkAlias && lp.rawTalkAlias) ? ((r) => changed(r, lp.rawTalkAlias) ? r : undefined)(encodeAnytoneTalkAlias(lp.rawTalkAlias, payload.talkAlias)) : undefined;
  const extSectorSkipped = isGd && !!payload.aprs;   // the GD CPS has no APRS page; surfaced to the user in the write summary
  // Zone-hide bitmap: rebuild over the baseline from every zone's hidden flag; skip the write if unchanged.
  const zoneHiddenNew = payload.zones ? encodeZoneHidden(lp.rawZoneHidden, payload.zones) : undefined;
  const zoneHidden = zoneHiddenNew && changed(zoneHiddenNew, lp.rawZoneHidden) ? zoneHiddenNew : undefined;
  const roamChW = (payload.roamCh ?? []).map((c) => ({ rec: encodeAnytoneRoamCh(lp.rawRoamCh.get(c.index) ?? Buffer.alloc(ROAMCH_STRIDE, 0x00), c), addr: ROAMCH_BASE + c.index * ROAMCH_STRIDE, index: c.index }))
    .filter((e) => changed(e.rec, lp.rawRoamCh.get(e.index)));
  const roamZoneW = (payload.roamZone ?? []).map((z) => ({ rec: encodeAnytoneRoamZone(lp.rawRoamZone.get(z.index) ?? Buffer.alloc(ROAMZONE_STRIDE, 0xff), z), addr: ROAMZONE_BASE + z.index * ROAMZONE_STRIDE, index: z.index }))
    .filter((e) => changed(e.rec, lp.rawRoamZone.get(e.index)));
  // Encryption keys: slot = key id (ARC4 id 0 → slot 0). Records written over their baseline (new slots
  // start zero-filled, matching qdmr); both key bitmaps are REBUILT (SET=present) so the factory all-0xFF
  // normalizes and deleted keys drop out. A type's bitmap is only touched when that type is in play.
  const encIn = payload.encKeys ?? [];
  const arc4In = encIn.filter((k) => k.type === 'ARC4');
  const aesIn = encIn.filter((k) => k.type === 'AES');
  const arc4W = arc4In.map((k) => ({ rec: encodeAnytoneArc4(lp.rawArc4.get(k.id) ?? Buffer.alloc(ARC4_STRIDE, 0x00), k), addr: ARC4_BASE + k.id * ARC4_STRIDE, index: k.id }))
    .filter((e) => changed(e.rec, lp.rawArc4.get(e.index)));
  const encEdited = payload.encKeys !== undefined;
  // AES key write is model-specific:
  //  • GD-AT10G ("878S"): HW-proven 2026-11-29 — bank at GD_AES_BASE (0x024c8000), NO bitmap, and writing the
  //    region PAGE-ERASES the whole 0x1000 page, so we must rewrite EVERY present key in one session whenever
  //    the key set changes (else the others are wiped). Keys are raw hex, same [id+1][key][len@0x22] record.
  //  • Other models (Anytone 878UV2 etc.): AES write not yet HW-verified — stay disabled and warn, so a write
  //    can't silently fail or corrupt (on the Anytone 0x024c4000 is the real bank, but it's unproven here).
  type AesEdit = { rec: Buffer; addr: number; index: number };
  const aesRec = (k: { id: number; key: string }, base: number): AesEdit =>
    ({ rec: encodeAnytoneAes(lp.rawAes.get(k.id) ?? Buffer.alloc(AES_STRIDE, 0x00), k, isGd), addr: base + k.id * AES_STRIDE, index: k.id });  // GD left-aligns the key
  // Did the AES key set change vs the baseline on the radio?
  const aesChanged = encEdited && (aesIn.length !== lp.rawAes.size
    || aesIn.some((k) => changed(aesRec(k, 0).rec, lp.rawAes.get(k.id))));
  let aesW: AesEdit[] = [];
  let aesBlocked = false;
  const aesBitmap = undefined;                                    // GD has no bitmap; non-GD write is disabled
  if (isGd) {
    if (aesChanged) aesW = aesIn.map((k) => aesRec(k, GD_AES_BASE));  // page-safe: ALL present keys together
  } else {
    aesBlocked = encEdited && aesIn.some((k) => changed(aesRec(k, AES_BASE).rec, lp.rawAes.get(k.id)));
    void AES_BITMAP;
  }
  const basicEncRegion = payload.basicEncCodes ? ((r) => changed(r, lp.rawBasicEnc) ? r : undefined)(encodeBasicEncCodes(payload.basicEncCodes)) : undefined;
  const arc4Bitmap = encEdited && (arc4In.length > 0 || lp.rawArc4.size > 0) ? { addr: ARC4_BITMAP, bm: encodeEncBitmap(arc4In.map((k) => k.id), 0x20) } : undefined;
  const dtmfSetRegion = payload.dtmfSettings ? ((r) => changed(r, lp.rawDtmfSet) ? r : undefined)(encodeAnytoneDtmfSettings(lp.rawDtmfSet, payload.dtmfSettings)) : undefined;
  const twoToneSetRegion = payload.twoToneSettings ? ((r) => changed(r, lp.rawTwoToneSet) ? r : undefined)(encodeAnytoneTwoToneSettings(lp.rawTwoToneSet, payload.twoToneSettings)) : undefined;
  const fiveToneSetRegion = payload.fiveToneSettings ? ((r) => changed(r, lp.rawFiveToneSet) ? r : undefined)(encodeAnytoneFiveToneSettings(lp.rawFiveToneSet, payload.fiveToneSettings)) : undefined;
  const offsetFreqRegion = payload.offsetFreqs ? ((r) => changed(r, lp.rawOffsetFreq) ? r : undefined)(encodeAnytoneOffsetFreqs(payload.offsetFreqs)) : undefined;
  const quickCallRegion = payload.quickCalls ? ((r) => changed(r, lp.rawQuickCall) ? r : undefined)(encodeAnytoneQuickCalls(lp.rawQuickCall, payload.quickCalls)) : undefined;
  const fiveToneFnRegion = payload.fiveToneFns ? ((r) => changed(r, lp.rawFiveToneFns) ? r : undefined)(encodeAnytoneFiveToneFns(lp.rawFiveToneFns, payload.fiveToneFns)) : undefined;
  const hotKeyRegion = payload.hotKeys ? ((r) => changed(r, lp.rawHotKey) ? r : undefined)(encodeAnytoneHotKeys(payload.hotKeys, lp.rawHotKey)) : undefined;
  // Prefab SMS = 100 fixed slots like the OEM (payload.sms[slot], '' = empty): text written only for new/changed slots (a
  // deleted slot keeps its text, as the OEM does), bytemap per slot, index chain over present slots (encodeSmsSlots).
  let smsText: Array<{ rec: Buffer; addr: number }> | undefined, smsBytemap: Buffer | undefined, smsIndex: Buffer | undefined;
  if (payload.sms) {
    const texts = Array.from({ length: SMS_COUNT }, (_, n) => (payload.sms![n] ?? '').replace(/[^\x20-\x7e]/g, '').slice(0, 99));
    const edits: Array<{ rec: Buffer; addr: number }> = [];
    texts.forEach((t, n) => { if (!t) return; const rec = encodeSmsText(t); const old = lp.rawSms.get(n); if (!old || parseSmsText(old) !== t) edits.push({ rec, addr: smsMsgAddr(n) }); });
    const enc = encodeSmsSlots(lp.rawSmsBm, lp.rawSmsIndex, texts);
    smsText = edits.length ? edits : undefined;
    smsBytemap = changed(enc.bytemap, lp.rawSmsBm) ? enc.bytemap : undefined;
    smsIndex = changed(enc.index, lp.rawSmsIndex) ? enc.index : undefined;
  }
  let statusMsgRegion: Buffer | undefined, statusMsgBitmap: Buffer | undefined;
  if (payload.statusMsgs) {
    const sl = payload.statusMsgs.slice(0, STATUSMSG_COUNT);
    const reg = encodeStatusMsgRegion(sl); const bm = encodeStatusMsgBitmap(sl);
    statusMsgRegion = changed(reg, lp.rawStatusMsg) ? reg : undefined;
    statusMsgBitmap = changed(bm, lp.rawStatusMsgBm.subarray(0, bm.length)) ? bm : undefined;
  }
  const alarmRegion = payload.alarm ? ((r) => changed(r, lp.rawAlarm) ? r : undefined)(encodeAnytoneAlarm(lp.rawAlarm, payload.alarm)) : undefined;
  const alarmExtRegion = payload.alarm ? ((r) => changed(r, lp.rawAlarmExt) ? r : undefined)(encodeAnytoneAlarmExt(lp.rawAlarmExt, payload.alarm)) : undefined;
  // FM broadcast: dense — slot i = row i's freq (BCD); bitmap = first N bits; Scan bitmap per slot.
  let fmRegion: Buffer | undefined, fmBitmap: Buffer | undefined, fmVfo: Buffer | undefined, fmScanNew: Buffer | undefined;
  if (payload.fm) {
    const chs = payload.fm.channels ?? [];
    // overlay: only slots whose frequency changed are rewritten (his radio holds 0xFF past the first block — keep it; the bitmap
    // decides presence), instead of zero-filling the whole 0x200 region
    const region = Buffer.from(lp.rawFmRegion.subarray(0, FM_COUNT * FM_STRIDE));
    chs.forEach((mhz, i) => { if (i < FM_COUNT) { const b = mhzToFmBcd(mhz); if (!b.equals(region.subarray(i * FM_STRIDE, i * FM_STRIDE + FM_STRIDE))) b.copy(region, i * FM_STRIDE); } });
    fmRegion = changed(region, lp.rawFmRegion) ? region : undefined;
    const fbm = encodeFmBitmap(chs.map((_, i) => i));              // first N slots valid
    fmBitmap = changed(fbm, lp.rawFmBm) ? fbm : undefined;
    if (payload.fm.scan) {                                         // OEM Scan column (Add = bit set) @FM_SCAN_BITMAP
      const sb = Buffer.from(lp.rawFmScan.subarray(0, 16)); for (let i = 0; i < FM_COUNT; i++) { const on = i < chs.length && !!payload.fm.scan[i]; sb[i >> 3] = (sb[i >> 3] & ~(1 << (i & 7))) | (on ? 1 << (i & 7) : 0); }
      if (!sb.equals(lp.rawFmScan.subarray(0, 16))) { norm.extra.push({ addr: FM_SCAN_BITMAP, data: sb }); fmScanNew = sb; }
    }
    const vfo = mhzToFmBcd(payload.fm.vfo ?? 0);
    fmVfo = changed(vfo, lp.rawFmVfo) ? vfo : undefined;
  }
  const edits = { channels: chan, chExt, radioIds: rids, zoneNames: znames, zoneLists: zlists, groupLists: glists, scanLists: slists, contacts: cts, dtmf: dtmfW, twoTone: ttW, fiveTone: ftW, roamCh: roamChW, roamZone: roamZoneW, arc4: arc4W, aes: aesW, basicEncRegion, arc4Bitmap, aesBitmap, dtmfSetRegion, twoToneSetRegion, fiveToneSetRegion, offsetFreqRegion, hotKeyRegion, quickCallRegion, fiveToneFnRegion, smsText, smsBytemap, smsIndex, statusMsgRegion, statusMsgBitmap, alarmRegion, alarmExtRegion, fmRegion, fmBitmap, fmVfo, aprsRegion, talkAliasRegion, zoneHidden, settingsRegion, extra: norm.extra };
  const refresh = (): void => {
    // structural baselines: apply every bitmap/table write to the cached raw buffers, then adopt the final lists
    const applyTo = (base: number, buf: Buffer) => { for (const w of norm.extra) if (w.addr >= base && w.addr + 16 <= base + buf.length) w.data.copy(buf, w.addr - base); };
    if (lp.rawExt) applyTo(EXT_SETTINGS_BASE, lp.rawExt);
    if (masterIdRec) { lp.rawMasterId = masterIdRec; lp.masterId = payload.masterId!; }
    if (gpsRoamRec) { lp.rawGpsRoam = gpsRoamRec; lp.gpsRoam = payload.gpsRoam!.map((g) => ({ ...g })); }
    applyTo(CH_BITMAP_ADDR, lp.rawChBm); applyTo(ZSL_BITMAP_ADDR, lp.rawZsl); applyTo(GLIST_BITMAP, lp.rawGlBm); applyTo(CONTACT_BITMAP_ADDR, lp.rawCtBm);
    if (payload.channels) lp.channels = payload.channels.map((c) => ({ ...c }));
    if (payload.vfoChannels) lp.vfoChannels = payload.vfoChannels.map((c) => ({ ...c }));
    if (lpDtmfIdxNew) lp.rawDtmfIdx = lpDtmfIdxNew;   // includes channels re-pointed by a contact compaction
    if (payload.zones) lp.zones = payload.zones.map((z) => ({ ...z }));
    if (payload.radioIds) lp.radioIds = payload.radioIds.map((r) => ({ ...r }));
    if (payload.scanLists) lp.scanLists = payload.scanLists.map((x) => ({ ...x }));
    if (payload.groupLists) lp.groupLists = payload.groupLists.map((x) => ({ ...x }));
    if (norm.contactWrites && payloadIn.contacts) {
      lp.contacts = payloadIn.contacts.map((c, i) => ({ ...c, index: i })); lp.contactsTotal = lp.contacts.length;
      for (const w of norm.contactWrites) if (w.rec.length === CONTACT_STRIDE) lp.rawCt.set((w.addr - CONTACT_BASE) / CONTACT_STRIDE, w.rec);
      for (const k of Array.from(lp.rawCt.keys())) if (k >= lp.contacts.length) lp.rawCt.delete(k);
    }
    if (payload.hotKeys) lp.hotKeys = payload.hotKeys.map((h) => ({ ...h }));
    if (settingsRegion) lp.settings = settingsRegion;
    // refresh baselines so a second write diffs against what's now on the radio
    for (const e of chan) lp.rawCh.set(e.index, e.rec);
    for (const e of rids) lp.rawRid.set(e.index, e.rec);
    for (const e of znames) lp.rawZname.set(e.index, e.rec);
    for (const e of zlists) lp.rawZlist?.set(e.index, e.rec);
    for (const e of glists) lp.rawGl.set(e.index, e.rec);
    for (const e of slists) lp.rawSl.set(e.index, e.rec);
    for (const e of cts) lp.rawCt.set(e.index, e.rec);
    for (const e of dtmfW) lp.rawDtmf.set(e.index, e.rec);
    for (const e of ttW) lp.rawTwoTone.set(e.index, e.rec);
    for (const e of ftW) lp.rawFiveTone.set(e.index, e.rec);
    if (dtBmNew) { lp.rawDtmfBm = dtBmNew; for (let i = 0; i < DTMF_COUNT; i++) if (dtBmNew[i] !== 0x00) lp.rawDtmf.delete(i); }
    if (payload.dtmf) lp.dtmf = dtList.map((d) => ({ ...d }));
    if (ttBmNew) { lp.rawTwoToneBm = ttBmNew; for (let i = 0; i < TWOTONE_COUNT; i++) if (!((ttBmNew[i >> 3] >> (i & 7)) & 1)) lp.rawTwoTone.delete(i); }
    if (payload.twoTone) lp.twoTone = payload.twoTone.filter((t) => twoTonePresent(t)).map((t) => ({ ...t }));
    for (const e of tdW) lp.rawTwoToneDec.set(e.index, e.rec);
    if (tdBmNew) { lp.rawTwoToneDecBm = tdBmNew; for (let i = 0; i < TWOTONEDEC_COUNT; i++) if (!((tdBmNew[i >> 3] >> (i & 7)) & 1)) lp.rawTwoToneDec.delete(i); }
    if (payload.twoToneDec) lp.twoToneDec = payload.twoToneDec.filter((t) => twoTonePresent(t)).map((t) => ({ ...t }));
    if (ftBmNew) { lp.rawFiveToneBm = ftBmNew; for (let i = 0; i < FIVETONE_COUNT; i++) if (!((ftBmNew[i >> 3] >> (i & 7)) & 1)) lp.rawFiveTone.delete(i); }
    if (payload.fiveTone) lp.fiveTone = payload.fiveTone.filter((f) => !!(f.id || '').trim()).map((f) => ({ ...f }));
    if (aprsRegion) lp.rawAprs = aprsRegion;
    if (talkAliasRegion) lp.rawTalkAlias = talkAliasRegion;
    if (zoneHidden) lp.rawZoneHidden = zoneHidden;
    for (const e of chExt) lp.rawChExt.set(e.index, e.rec);
    for (const e of roamChW) lp.rawRoamCh.set(e.index, e.rec);
    for (const e of roamZoneW) lp.rawRoamZone.set(e.index, e.rec);
    for (const e of arc4W) lp.rawArc4.set(e.index, e.rec);
    if (isGd && aesW.length) { lp.rawAes.clear(); for (const e of aesW) lp.rawAes.set(e.index, e.rec); }  // GD page-safe: baseline = exactly what we wrote
    else for (const e of aesW) lp.rawAes.set(e.index, e.rec);
    if (basicEncRegion) lp.rawBasicEnc = basicEncRegion;
    if (encEdited) { lp.encKeys = encIn.map((k) => ({ slot: k.id, id: k.id, key: k.key, type: k.type })); }  // refresh baseline key set (slot=id)
    if (fmRegion) lp.rawFmRegion = fmRegion;
    if (fmBitmap) lp.rawFmBm = fmBitmap; if (fmScanNew) lp.rawFmScan = fmScanNew;
    if (fmVfo) lp.rawFmVfo = fmVfo;
    if (dtmfSetRegion) lp.rawDtmfSet = dtmfSetRegion;
    if (twoToneSetRegion) lp.rawTwoToneSet = twoToneSetRegion;
    if (fiveToneSetRegion) lp.rawFiveToneSet = fiveToneSetRegion;
    if (offsetFreqRegion) lp.rawOffsetFreq = offsetFreqRegion;
    if (hotKeyRegion) lp.rawHotKey = hotKeyRegion;
    if (fiveToneFnRegion) { lp.rawFiveToneFns = fiveToneFnRegion; lp.fiveToneFns = payload.fiveToneFns!.map((f) => ({ ...f })); }
    if (quickCallRegion) { lp.rawQuickCall = quickCallRegion; lp.quickCalls = payload.quickCalls!.map((q) => ({ ...q })); }
    if (payload.sms) {
      for (let n = 0; n < SMS_COUNT; n++) { const t = payload.sms[n] ?? ''; if (!t) lp.rawSms.delete(n); else if (!lp.rawSms.has(n) || parseSmsText(lp.rawSms.get(n)!) !== t) lp.rawSms.set(n, encodeSmsText(t)); }
      if (smsBytemap) lp.rawSmsBm = smsBytemap; if (smsIndex) lp.rawSmsIndex = smsIndex;
      lp.sms = Array.from(lp.rawSms.entries()).sort((a, b) => a[0] - b[0]).map(([index, b]) => ({ index, text: parseSmsText(b) }));
    }
    if (statusMsgRegion) lp.rawStatusMsg = statusMsgRegion;
    if (statusMsgBitmap) lp.rawStatusMsgBm = statusMsgBitmap;
    if (alarmRegion) lp.rawAlarm = alarmRegion;
    if (alarmExtRegion) lp.rawAlarmExt = alarmExtRegion;
  };
  const wrote = chan.length + chExt.length + rids.length + znames.length + zlists.length + glists.length + slists.length + cts.length + dtmfW.length + ttW.length + ftW.length + roamChW.length + roamZoneW.length + arc4W.length + aesW.length + (aprsRegion ? 1 : 0) + (talkAliasRegion ? 1 : 0) + (zoneHidden ? 1 : 0) + (fmRegion || fmBitmap || fmVfo ? 1 : 0) + (dtmfSetRegion ? 1 : 0) + (twoToneSetRegion ? 1 : 0) + (fiveToneSetRegion ? 1 : 0) + (offsetFreqRegion ? 1 : 0) + (hotKeyRegion ? 1 : 0) + (quickCallRegion ? 1 : 0) + (fiveToneFnRegion ? 1 : 0) + (smsText || smsBytemap || smsIndex ? 1 : 0) + (statusMsgRegion || statusMsgBitmap ? 1 : 0) + (alarmRegion || alarmExtRegion ? 1 : 0) + (settingsRegion ? 1 : 0) + (basicEncRegion ? 1 : 0);   // General settings + basic enc were missing from the count (GD app test 2026-12-22: 2 edits reported as 1)
  return { edits, refresh, wrote: wrote + norm.extra.length + (norm.contactWrites?.length ?? 0), aesBlocked, extSectorSkipped, isGd, slots: { channels: payload.channels?.map((c) => c.index), zones: payload.zones?.map((z) => z.index), radioIds: payload.radioIds?.map((r) => r.index), scanLists: payload.scanLists?.map((x) => x.index), groupLists: payload.groupLists?.map((x) => x.index) } };
}
