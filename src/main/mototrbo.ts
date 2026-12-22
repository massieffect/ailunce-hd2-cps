// MOTOTRBO XNL/XCMP/ISH protocol over the native RNDIS+TCP link (mototrbo_link.ts).
// Async TS port of the hardware-proven Python reference. Reads the codeplug off a
// password-locked radio via the fixed Motorola security-unlock handshake (no
// password), and recovers the stored codeplug password offline.
import { createHash } from 'crypto';
import { MototrboLink } from './mototrbo_link';
import { MototrboKeys } from './mototrbo_keys';

// ISH item type for a channel record (0x0FFB). Mirrors MOTOTRBO_CHANNEL_TYPE in ../codeplug/mototrbo;
// kept as a local literal so this transport module stays free of codeplug-codec imports.
const CHANNEL_ISH_TYPE = 0x0ffb;

const M = 0xffffffff;

// TEA (32 rounds, BIG-endian — CPS byte-swaps challenge dwords).
function tea(challenge: Buffer, keys: MototrboKeys): Buffer {
  const K = [keys.key.readUInt32LE(0), keys.key.readUInt32LE(4), keys.key.readUInt32LE(8), keys.key.readUInt32LE(12)];
  let v0 = challenge.readUInt32BE(0), v1 = challenge.readUInt32BE(4), s = 0;
  for (let i = 0; i < 32; i++) {
    s = (s + keys.delta) >>> 0;
    v0 = (v0 + ((((v1 << 4) >>> 0) + K[0] ^ (v1 + s) ^ ((v1 >>> 5) + K[1])) >>> 0)) >>> 0;
    v1 = (v1 + ((((v0 << 4) >>> 0) + K[2] ^ (v0 + s) ^ ((v0 >>> 5) + K[3])) >>> 0)) >>> 0;
  }
  const out = Buffer.alloc(8); out.writeUInt32BE(v0 >>> 0, 0); out.writeUInt32BE(v1 >>> 0, 4); return out;
}

// Fixed security-unlock transform: RadioKey -> UnlockKey (32-byte LFSR, no password).
export function transformRadioKey(rk: Buffer, seqSeed: number): Buffer {
  let input = rk;
  if (input.length < 32) input = Buffer.concat([input, Buffer.alloc(32 - input.length)]);
  const out = Buffer.alloc(32);
  let state = seqSeed >>> 0;
  for (let i = 0; i < 32; i++) {
    let b = input[i];
    for (let j = 7; j >= 1; j--) {
      const fb = ((state >>> 9) & 1) ^ ((input[31 - i] >>> j) & 1);
      state = (((state << 1) >>> 0) + fb) >>> 0;
      b ^= (fb << j);
    }
    out[i] = b & 0xff;
  }
  return out;
}

export interface IshItem { part: number; type: number; id: number; data: Buffer; }
export type Progress = (phase: string, done: number, total: number) => void;

export class MototrboRadio {
  private link: MototrboLink;
  private keys: MototrboKeys;
  private xnlAddr = Buffer.from([0, 0]);
  private transId = 0;
  private flag = 0;

  constructor(link: MototrboLink, keys: MototrboKeys) { this.link = link; this.keys = keys; }

  private async recvFrame(): Promise<Buffer> {
    const hdr = await this.link.recv(2);
    const n = hdr.readUInt16BE(0);
    return this.link.recv(n);
  }
  private async send(body: Buffer) {
    const len = Buffer.alloc(2); len.writeUInt16BE(body.length, 0);
    await this.link.sendAll(Buffer.concat([len, body]));
  }

  async authenticate(): Promise<boolean> {
    const ms = await this.recvFrame();               // master-status broadcast (0x0002)
    void ms;
    await this.send(Buffer.from([0, 4, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0])); // key request
    const kr = await this.recvFrame();
    if (kr.subarray(0, 2).toString('hex') !== '0005') return false;
    const tempAddr = kr.subarray(12, 14);
    const challenge = kr.subarray(14, 22);
    const resp = tea(Buffer.from(challenge), this.keys);
    const pkt = Buffer.concat([
      Buffer.from([0, 6, 0, 0, 0, 6]), tempAddr,
      Buffer.from([0, 0, 0, 0x0c, 0, 0, 0x0a, this.keys.kid & 0xff]), resp,
    ]);
    await this.send(pkt);
    const cr = await this.recvFrame();
    this.xnlAddr = Buffer.from(cr.subarray(14, 16));
    return cr[12] === 0x01;
  }

  // one XCMP command; returns the matching reply payload (opcode = req|0x8000) or null
  async xcmp(xcmp: Buffer, timeoutMs = 8000): Promise<Buffer | null> {
    this.transId = (this.transId + 1) & 0xff;
    this.flag = (this.flag + 1) & 0x07;
    const header = Buffer.concat([
      Buffer.from([0, 0x0b, 0x01, this.flag, 0, 0x06]), this.xnlAddr,
      Buffer.from([0x01, this.transId]), Buffer.from([(xcmp.length >> 8) & 0xff, xcmp.length & 0xff]),
    ]);
    await this.send(Buffer.concat([header, xcmp]));
    const replyOp = Buffer.from([xcmp[0] | 0x80, xcmp[1]]);
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      let f: Buffer;
      try { f = await this.recvFrame(); } catch { break; }
      if (f.subarray(0, 2).toString('hex') === '000b') {       // DATA -> XCMP payload
        const flag = f.subarray(3, 4), msgId = f.subarray(10, 12);
        try {
          await this.send(Buffer.concat([Buffer.from([0, 0x0c, 0x01]), flag, Buffer.from([0, 0x06]), this.xnlAddr, msgId, Buffer.from([0, 0])]));
        } catch { /* */ }
        const payload = f.subarray(12);
        if (payload.subarray(0, 2).equals(replyOp)) return Buffer.from(payload);
      }
    }
    return null;
  }

  async drain(ms = 400) {
    const t = Date.now();
    while (Date.now() - t < ms) {
      let f: Buffer;
      try { f = await this.link.recv(2); } catch { break; }
      // recv(2) consumed a length; read + discard the body
      try { await this.link.recv(f.readUInt16BE(0)); } catch { break; }
    }
  }

  // --- security unlock (no password) ---
  async readRadioKey(): Promise<Buffer | null> {
    const r = await this.xcmp(Buffer.from([0x03, 0x00]));
    if (!r || r.subarray(0, 2).toString('hex') !== '8300' || r[2] !== 0) return null;
    return Buffer.from(r.subarray(3, 35));
  }
  async unlockSecurity(): Promise<boolean> {
    const rk = await this.readRadioKey();
    if (!rk) return false;
    const uk = transformRadioKey(rk, this.keys.seqSeed);
    const r = await this.xcmp(Buffer.concat([Buffer.from([0x03, 0x01]), uk]));
    return !!r && r.subarray(0, 2).toString('hex') === '8301' && r[2] === 0;
  }

  // --- ISH item store ---
  async programMode(action: number) {
    const r = await this.xcmp(Buffer.from([0x01, 0x06, action]));
    return !!r && r.subarray(0, 2).toString('hex') === '8106' && r[2] === 0;
  }
  async unlockPartition(part: number) {
    const r = await this.xcmp(Buffer.from([0x01, 0x08, part]));
    return !!r && r.subarray(0, 2).toString('hex') === '8108' && r[2] === 0;
  }
  async readIshTypes(part: number, want = 0x00ff, offset = 0): Promise<[number[], number] | null> {
    const body = Buffer.concat([Buffer.from([0x01, 0x05, part]), be16(want), be16(offset)]);
    const r = await this.xcmp(body);
    if (!r || r.subarray(0, 2).toString('hex') !== '8105' || r[2] !== 0) return null;
    const num = r.readUInt16BE(4), total = r.readUInt16BE(6);
    const types: number[] = [];
    for (let i = 0; i < num; i++) types.push(r.readUInt16BE(8 + i * 2));
    return [types, total];
  }
  async readIshIds(part: number, type: number, want = 0x80, offset = 0): Promise<[number[], number] | null> {
    const body = Buffer.concat([Buffer.from([0x01, 0x04, part]), be16(type), be16(want), be16(offset)]);
    const r = await this.xcmp(body);
    if (!r || r.subarray(0, 2).toString('hex') !== '8104' || r[2] !== 0) return null;
    const num = r.readUInt16BE(6), total = r.readUInt16BE(10);
    const ids: number[] = [];
    for (let i = 0; i < num; i++) ids.push(r.readUInt16BE(12 + i * 2));
    return [ids, total];
  }
  async readIshItem(part: number, type: number, id: number, nbytes: number, offset: number): Promise<[Buffer, number] | null> {
    const body = Buffer.concat([Buffer.from([0x01, 0x00, part]), be16(type), be16(id), be16(nbytes), be16(offset)]);
    const r = await this.xcmp(body);
    if (!r || r.subarray(0, 2).toString('hex') !== '8100' || r[2] !== 0) return null;
    return [Buffer.from(r.subarray(14)), r.readUInt16BE(12)];
  }
  async readItemFull(part: number, type: number, id: number): Promise<Buffer | null> {
    const probe = await this.readIshItem(part, type, id, 0, 0);
    if (!probe) return null;
    const isize = probe[1];
    let blob = Buffer.alloc(0), off = 0;
    while (off < isize) {
      const n = Math.min(0x80, isize - off);
      const r = await this.readIshItem(part, type, id, n, off);
      if (!r || r[0].length === 0) break;
      blob = Buffer.concat([blob, r[0]]); off += r[0].length;
    }
    return blob;
  }

  // ── DELETE (RcmpDeleteIshIDs 0x0102) ──
  // req = 01 02 [part][type:2][startId:2][endId:2] (inclusive id range of ONE type); reply 8102,
  // result @[2]==0. RE'd from CommonIshHandler.DeleteIshItem + RcmpDeleteIshIDs (Opcode 258). ⚠ RE
  // only, NOT yet HW-proven — structural callers back up every item before deleting and recreate on
  // failure (a delete's inverse = WriteIshItem of the backed-up bytes).
  async deleteIshIds(part: number, type: number, startId: number, endId: number): Promise<boolean> {
    const body = Buffer.concat([Buffer.from([0x01, 0x02, part]), be16(type), be16(startId), be16(endId)]);
    const r = await this.xcmp(body);
    return !!r && r.subarray(0, 2).toString('hex') === '8102' && r[2] === 0;
  }

  // ── WRITE (RcmpWriteIshItem 0x0101) ──
  // req = 01 01 [part][type:2][id:2][nbytes:2][off:2][itemsize:2][data], chunked ≤0x80; reply
  // 8101, result @[2]==0 on success. ⚠ RE'd from the CPS write code but NOT captured from a real
  // CPS write — so callers MUST back up and verify. (The reset tool's write uses this exact frame.)
  async writeIshItem(part: number, type: number, id: number, itemsize: number, off: number, chunk: Buffer): Promise<boolean> {
    const body = Buffer.concat([Buffer.from([0x01, 0x01, part]), be16(type), be16(id), be16(chunk.length), be16(off), be16(itemsize), chunk]);
    const r = await this.xcmp(body);
    return !!r && r.subarray(0, 2).toString('hex') === '8101' && r[2] === 0;
  }
  /** Overwrite an EXISTING item (its slot is already sized), chunked ≤0x80. Returns false on the
   * first refused chunk. Chunking is only valid for overwrites: the radio appends into a pre-sized
   * slot. For a brand-new item use writeItemCreate — a new item is sized by the FIRST write's byte
   * count, so a chunked create would allocate only the first chunk and the next chunk fails
   * IshOffsetOutOfRange (HW-proven on the XPR 6550). */
  async writeItemFull(part: number, type: number, id: number, data: Buffer): Promise<boolean> {
    const isize = data.length;
    for (let off = 0; off < isize; off += 0x80) {
      const chunk = data.subarray(off, Math.min(off + 0x80, isize));
      if (!(await this.writeIshItem(part, type, id, isize, off, chunk))) return false;
    }
    return true;
  }
  /** Create a NEW item. The radio sizes a new item by the FIRST write's byte count (it ignores the
   * declared itemsize for allocation), so the WHOLE record must go in ONE RcmpWriteIshItem — a
   * chunked create allocates only the first chunk's size and the next chunk fails IshOffsetOutOfRange.
   * HW-proven: a single 132-byte channel-record write to a free id reads back byte-identical; the old
   * 0x80-chunked path failed at offset 0x80. Every creatable item (channel 132, zone ~48, contact,
   * assignment let) fits one write; large items are only ever overwrites (pre-sized slots). */
  async writeItemCreate(part: number, type: number, id: number, data: Buffer): Promise<boolean> {
    return this.writeIshItem(part, type, id, data.length, 0, data);
  }
  /**
   * Write edited items back, byte-safe: for each (part,type,id) in `edits`, read the live item
   * first as a BACKUP, write the new bytes, read back and verify byte-identical. On ANY failure or
   * mismatch, restore every already-written item from its backup and throw. `commit` resets the
   * radio to apply (ExitWithRadioReset); otherwise exits without reset (edits staged, not applied).
   */
  async writeItems(edits: IshItem[], progress?: Progress, commit = true): Promise<{ written: number }> {
    const part = edits.length ? edits[0].part : 0x80;
    await this.programMode(0); // EnterProgramMode
    const backups: IshItem[] = [];
    try {
      await this.drain(100);
      await this.unlockPartition(part);
      let done = 0;
      for (const e of edits) {
        const live = await this.readItemFull(e.part, e.type, e.id);
        if (!live) throw new Error(`cannot read item ${e.type.toString(16)}/${e.id} for backup`);
        backups.push({ part: e.part, type: e.type, id: e.id, data: live });
        if (!(await this.writeItemFull(e.part, e.type, e.id, e.data))) throw new Error(`write refused for item ${e.type.toString(16)}/${e.id}`);
        const back = await this.readItemFull(e.part, e.type, e.id);
        if (!back || !back.equals(e.data)) throw new Error(`verify mismatch for item ${e.type.toString(16)}/${e.id}`);
        done++;
        if (progress) progress('writing', done, edits.length);
      }
      await this.programMode(commit ? 1 : 3); // commit (reset) or exit-without-reset
      return { written: done };
    } catch (err) {
      // best-effort restore of everything we overwrote, then exit without reset
      for (const b of backups) { try { await this.writeItemFull(b.part, b.type, b.id, b.data); } catch { /* ignore */ } }
      try { await this.programMode(3); } catch { /* ignore */ }
      throw err;
    }
  }

  /**
   * Structural write: create new items, overwrite changed ones, and delete removed ones in one
   * session. Byte-safe with full rollback — every create is read-back-verified then deleted on any
   * later failure; every overwrite/delete is backed up first and restored on any later failure.
   * ⚠ create/delete are RE'd from the CPS but NOT yet HW-proven — callers gate this behind an
   * explicit user confirm. `commit` resets the radio to apply.
   */
  async writeItemsStructural(
    creates: IshItem[], overwrites: IshItem[], deletes: IshItem[], progress?: Progress, commit = true,
  ): Promise<{ written: number; created: number; deleted: number }> {
    const part = (creates[0] ?? overwrites[0] ?? deletes[0])?.part ?? 0x80;
    await this.programMode(0);
    const createdOk: IshItem[] = [];     // to delete on rollback
    const overBackups: IshItem[] = [];   // to restore on rollback
    const delBackups: IshItem[] = [];    // to recreate on rollback
    const total = creates.length + overwrites.length + deletes.length;
    let done = 0;
    try {
      await this.drain(100);
      await this.unlockPartition(part);
      for (const e of overwrites) {
        const live = await this.readItemFull(e.part, e.type, e.id);
        if (!live) throw new Error(`cannot read item ${e.type.toString(16)}/${e.id} for backup`);
        overBackups.push({ part: e.part, type: e.type, id: e.id, data: live });
        if (!(await this.writeItemFull(e.part, e.type, e.id, e.data))) throw new Error(`write refused ${e.type.toString(16)}/${e.id}`);
        const back = await this.readItemFull(e.part, e.type, e.id);
        if (!back || !back.equals(e.data)) throw new Error(`verify mismatch ${e.type.toString(16)}/${e.id}`);
        if (progress) progress('writing', ++done, total);
      }
      for (const e of creates) {
        // Collision guard (independent of read completeness): a "create" must land on a FREE id. If the
        // target already exists, the id allocation raced a stale/truncated read (e.g. the reserved
        // channel record was missed) — writing would clobber a real item. Abort so the caller re-reads.
        const pre = await this.readItemFull(e.part, e.type, e.id);
        if (pre) throw new Error(`create target ${e.type.toString(16)}/${e.id} already exists — refusing to overwrite (re-read the radio)`);
        if (!(await this.writeItemCreate(e.part, e.type, e.id, e.data))) throw new Error(`create refused ${e.type.toString(16)}/${e.id}`);
        const back = await this.readItemFull(e.part, e.type, e.id);
        if (!back || !back.equals(e.data)) throw new Error(`create verify mismatch ${e.type.toString(16)}/${e.id}`);
        createdOk.push(e);
        if (progress) progress('writing', ++done, total);
      }
      for (const e of deletes) {
        const live = await this.readItemFull(e.part, e.type, e.id);
        if (live) delBackups.push({ part: e.part, type: e.type, id: e.id, data: live });
        if (!(await this.deleteIshIds(e.part, e.type, e.id, e.id))) throw new Error(`delete refused ${e.type.toString(16)}/${e.id}`);
        if (progress) progress('writing', ++done, total);
      }
      await this.programMode(commit ? 1 : 3);
      return { written: overwrites.length, created: creates.length, deleted: deletes.length };
    } catch (err) {
      // Recreating a deleted item is a CREATE → single-write (writeItemCreate), not chunked.
      for (const b of delBackups) { try { await this.writeItemCreate(b.part, b.type, b.id, b.data); } catch { /* ignore */ } }
      for (const c of createdOk) { try { await this.deleteIshIds(c.part, c.type, c.id, c.id); } catch { /* ignore */ } }
      for (const b of overBackups) { try { await this.writeItemFull(b.part, b.type, b.id, b.data); } catch { /* ignore */ } }
      try { await this.programMode(3); } catch { /* ignore */ }
      throw err;
    }
  }

  async readCodeplug(parts: number[], progress?: Progress): Promise<IshItem[]> {
    const items: IshItem[] = [];
    // Data-integrity guard. A degraded radio (busy from a prior rapid program-mode session) can drop
    // items from a multi-item sweep; silently returning the partial result hands the user an incomplete
    // codeplug (missing channels/contacts) with no warning. The ONE unambiguous data-loss signal is an
    // item the radio ENUMERATED (so it provably exists) but then could not return: that is a guaranteed
    // lost item, so we throw a loud, actionable error rather than hand back a hole. (List-length/total
    // heuristics are NOT reliable here — the radio's reported totals over-count and some zero-instance
    // types answer an id-list request with an error, so a complete 172-item read trips them falsely;
    // verified on hardware. So pagination stays exactly as before and only `missing` is fatal.)
    let missing = 0; // ids the radio listed but readItemFull could not fetch = guaranteed lost items
    await this.programMode(0); // EnterProgramMode
    try {
      for (const part of parts) {
        await this.drain(100);
        await this.unlockPartition(part);
        const tr = await this.readIshTypes(part);
        if (!tr) continue;
        let [types, total] = tr;
        while (types.length < total) {
          const more = await this.readIshTypes(part, 0x00ff, types.length);
          if (!more || more[0].length === 0) break;
          types = types.concat(more[0]); total = more[1];
        }
        let done = 0;
        for (const type of types) {
          const ir = await this.readIshIds(part, type);
          if (!ir) { done++; continue; }
          let [ids, itot] = ir;
          while (ids.length < itot) {
            const more = await this.readIshIds(part, type, 0x80, ids.length);
            if (!more || more[0].length === 0) break;
            ids = ids.concat(more[0]); itot = more[1];
          }
          // Channel-pool completeness backstop. The radio intermittently UNDER-REPORTS the channel
          // id-set when tired (observed: it returns 42 ids + total 42 while the pool actually holds 43
          // — the dropped record is the reserved 128-byte tail record at id = channel-count). The
          // protocol gives no signal for an under-report (the short total matches the short list), so
          // the pagination loop above cannot catch it. A missed reserved record makes a structural
          // write allocate a NEW channel at the reserved id → it overwrites a real record. Backstop:
          // probe forward from the enumerated max; append any existing 0x0FFB item until the first
          // free id (bounded). Channel-type only — cheap (1 extra read when the enum was complete).
          if (part === 0x80 && type === CHANNEL_ISH_TYPE && ids.length) {
            const have = new Set(ids);
            for (let id = Math.max(...ids) + 1, probes = 0; probes < 8; id++, probes++) {
              if (have.has(id)) continue;
              const extra = await this.readItemFull(part, type, id);
              if (!extra) break; // first free id ⇒ enumeration was complete from here
              ids.push(id); have.add(id);
            }
          }
          for (const id of ids) {
            const data = await this.readItemFull(part, type, id);
            if (data) items.push({ part, type, id, data });
            else missing++;
          }
          done++;
          if (progress) progress(`part 0x${part.toString(16)}`, done, types.length);
        }
      }
    } finally {
      await this.programMode(3); // ExitWithoutRadioReset
    }
    if (missing > 0) {
      throw new Error(
        `incomplete codeplug read (${items.length} items read, ${missing} listed item(s) could not be ` +
        'fetched) — the radio was busy from a prior read/write; wait ~30s (or power-cycle the radio) and read again',
      );
    }
    return items;
  }

  // ── FIRMWARE: version read (RcmpDatecode 0x0019, READ-ONLY) ──
  // RE'd from Common.Communication.RcmpWrapper RcmpDatecode (Opcode 25): a READ sends only
  // [00 19][operation]; reply 8019, result @[2], then the datecode/version payload. Non-destructive.
  async datecode(operation = 0): Promise<Buffer | null> {
    const r = await this.xcmp(Buffer.from([0x00, 0x19, operation & 0xff]));
    if (!r || r.subarray(0, 2).toString('hex') !== '8019' || r[2] !== 0) return null;
    return Buffer.from(r.subarray(3));
  }

  // ── FIRMWARE: version / capability info (RcmpVersionInformation 0x000F, READ-ONLY) ──
  // RE'd from RcmpWrapper RcmpVersionInformation (Opcode 15): req [00 0F][VersionInfoType];
  // reply 800F, result @[2], then m_rawReply. VersionInfoType (byte): HostSoftwareVersion=0,
  // DspSoftwareVersion=16, FlashBootAppVersion=48, PsdtVersion=80, FlashSize=109. For FlashSize,
  // rawReply[0] = FlashSizeType (3=8MB, 5=32MB). Pure read — never writes.
  async versionInfo(type: number): Promise<Buffer | null> {
    const r = await this.xcmp(Buffer.from([0x00, 0x0f, type & 0xff]));
    if (!r || r.subarray(0, 2).toString('hex') !== '800f' || r[2] !== 0) return null;
    return Buffer.from(r.subarray(3));
  }

  /** RcmpRadioStatus (0x000E) — read a status condition. req=[00 0E][condition], reply 800E + result@[2]
   *  + payload. Conditions (RcmpWrapper.RadioStatusCondition): 3=BatteryValue, 4=LowBattery, 5=PowerUpStatus.
   *  Returns payload bytes or null. SAFE — pure read. */
  async radioStatus(condition: number): Promise<Buffer | null> {
    const r = await this.xcmp(Buffer.from([0x00, 0x0e, condition & 0xff]));
    if (!r || r.subarray(0, 2).toString('hex') !== '800e' || r[2] !== 0) return null;
    return Buffer.from(r.subarray(3));
  }

  /** Battery safety read before a firmware flash (over the normal link, BEFORE EnterBootMode). Returns
   *  {low, raw}: low=true ONLY on a confident low signal (LowBattery reports nonzero). Unknown/unsupported
   *  → low=false (never false-block a flash on an unverified reply; the raw bytes are returned for logging
   *  so the format is learned on the first real read). SAFE — pure read. */
  async batteryStatus(): Promise<{ low: boolean; raw: string }> {
    const lb = await this.radioStatus(4);           // LowBattery
    if (lb && lb.length) return { low: lb[0] !== 0, raw: 'low[' + lb.toString('hex') + ']' };
    const bv = await this.radioStatus(3);           // BatteryValue (advisory only)
    return { low: false, raw: bv && bv.length ? 'val[' + bv.toString('hex') + ']' : 'unsupported' };
  }
  /** Flash-size variant: 32 or 8 (MB), or 0 if unknown. Picks the firmware package (.lmx vs .lmx1). */
  async flashSizeMB(): Promise<number> {
    const p = await this.versionInfo(109);
    if (!p || p.length < 1) return 0;
    return p[0] === 5 ? 32 : p[0] === 3 ? 8 : 0;
  }

  // ── FIRMWARE: flat memory read (RcmpReadMemory 0x0201, READ-ONLY) ──
  // RE'd from RcmpReadMemory (Opcode 513): req [02 01][addr:BE32][count:BE16]; reply 8201,
  // result @[2], then [addr:BE32][count:BE16][data]. The clone route's DUMP primitive — reading
  // never erases or writes, so this is safe to probe. Returns the data bytes, or null on refusal.
  async readMemory(addr: number, count: number): Promise<Buffer | null> {
    const body = Buffer.concat([Buffer.from([0x02, 0x01]), be32(addr), be16(count)]);
    const r = await this.xcmp(body);
    if (!r || r.subarray(0, 2).toString('hex') !== '8201' || r[2] !== 0) return null;
    // reply tail = [addr:4][count:2][data]; be tolerant of a radio that omits the echoed header
    const n = r.length >= 9 ? r.readUInt16BE(7) : 0;
    if (n > 0 && r.length >= 9 + n) return Buffer.from(r.subarray(9, 9 + n));
    return Buffer.from(r.subarray(3));
  }

}

function be16(n: number): Buffer { const b = Buffer.alloc(2); b.writeUInt16BE(n & 0xffff, 0); return b; }
function be32(n: number): Buffer { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0, 0); return b; }

// Extract the stored password block from part 0x80 type 0x000A:
// [AlgorithmID:4=00000001][salt:24][SHA256(salt+pw):32]
export function findPasswordBlock(items: IshItem[]): { salt: Buffer; hash: Buffer } | null {
  for (const it of items) {
    if (it.part !== 0x80 || it.type !== 0x000a) continue;
    let blk: Buffer | null = null;
    const d = Buffer.isBuffer(it.data) ? it.data : Buffer.from(it.data);   // edited items are plain Uint8Array copies
    for (let off = 0; off + 60 <= d.length; off++) {
      if (d.readUInt32BE(off) === 1) blk = d.subarray(off, off + 60);
    }
    if (blk) return { salt: Buffer.from(blk.subarray(4, 28)), hash: Buffer.from(blk.subarray(28, 60)) };
  }
  return null;
}

export function quickRecover(salt: Buffer, hash: Buffer): string | null {
  const ok = (pw: string) => createHash('sha256').update(Buffer.concat([salt, Buffer.from(pw, 'utf8')])).digest().equals(hash);
  const words = ['fun', 'password', 'radio', 'motorola', 'mototrbo', 'trbo', 'admin', 'test', 'arizona', 'xpr', 'xpr6550', 'dmr', 'ham'];
  const sufs = ['', '1', '12', '123', '1234', '!', '00', '01', '2024', '2025', '2026', '99', '007'];
  for (const w of words) for (const v of new Set([w, w.toLowerCase(), w.toUpperCase(), w[0].toUpperCase() + w.slice(1)])) for (const s of sufs) if (ok(v + s)) return v + s;
  for (let L = 1; L <= 6; L++) { // numeric up to 6
    const max = 10 ** L;
    for (let n = 0; n < max; n++) { const pw = String(n).padStart(L, '0'); if (ok(pw)) return pw; }
  }
  return null;
}
