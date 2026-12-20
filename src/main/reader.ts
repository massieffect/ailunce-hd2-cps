// Reads an HD2 codeplug over an open serial port and returns the assembled blob.
import type { SerialPort } from 'serialport';
import { buildHandshake, buildHandshakePwd, handshakePwdRejected, buildReadRequest, HD2_RADIO_ID } from '../protocol/rdtp.js';
import { BLOCKS, BLOB_SIZE } from '../codeplug/layout.js';

const PAGE = 1024;
const CHDATA_TYPE = 8;
// Only read the blocks the editor currently uses. The big ones we don't parse yet
// (contacts=342pg, RX groups, encrypt info, FM/DTMF/roam…) are skipped so a read is fast.
// They get added back as each editor is built. chData is additionally capped to the
// channels that actually exist, instead of all 3000 slots.
const USED_TYPES = new Set([3, 4, 6, 7, 8, 9, 11, 12, 13, 14, 15, 30, 32, 33, 34, 35, 36, 37]); // +contacts(32) +rxGroups(33) so the channel editor shows contact/group NAMES after a read (NOT the 342-pg address book, type 31)

function exchange(port: SerialPort, frame: Uint8Array, maxMs = 1500): Promise<Buffer | null> {
  return new Promise((resolve) => {
    let buf = Buffer.alloc(0);
    const onData = (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      if (buf.length >= 14) {
        const len = buf[12] | (buf[13] << 8);
        if (buf.length >= 14 + len + 3) { cleanup(); resolve(buf); }
      }
    };
    const to = setTimeout(() => { cleanup(); resolve(buf.length ? buf : null); }, maxMs);
    const cleanup = () => { port.off('data', onData); clearTimeout(to); };
    port.on('data', onData);
    port.write(Buffer.from(frame));
  });
}

function payloadOf(fr: Buffer): { total: number; payload: Buffer } {
  const len = fr[12] | (fr[13] << 8);
  const body = fr.subarray(14, 14 + len);
  const total = body.length >= 6 ? (body[4] | (body[5] << 8)) : 0;
  return { total, payload: body.subarray(6) };
}

export type Progress = (phase: string, done: number, total: number) => void;
export type BlockLengths = Record<number, number>;
export interface ReadResult { blob: Buffer; lengths: BlockLengths; }

const ADDRBOOK_TYPE = 31;
const atrim = (b: Buffer) => { let s = ''; for (const x of b) { if (x === 0 || x === 0xff) break; s += String.fromCharCode(x); } return s; };
export interface AddrBookEntry { alias: string; callType: number; dmrId: number; city: string; state: string; country: string }
export interface AddrBookResult { total: number; contacts: AddrBookEntry[] }
// Read the radio's bulk DMR Address Book (block type 31). Read-only.
// `limit` caps how many contacts to actually transfer (0 = all). At 115200 baud the full
// radioid.net DB (~310k contacts, 21MB) takes ~30 min, so the UI reads a fast preview by default.
export async function readAddrBook(port: SerialPort, progress?: Progress, limit = 0, pwd?: string): Promise<AddrBookResult> {
  const hs = await exchange(port, pwd ? buildHandshakePwd(HD2_RADIO_ID, pwd, false) : buildHandshake(HD2_RADIO_ID), 1800);
  if (handshakePwdRejected(hs)) throw new Error('PWD_REQUIRED');   // the radio has a reading password (OEM asks for it)
  if (!hs || hs.subarray(0, 4).toString('latin1') !== 'RDTP') throw new Error('handshake failed — is the radio on and cabled?');
  const f0 = await exchange(port, buildReadRequest(ADDRBOOK_TYPE, 0));
  if (!f0) return { total: 0, contacts: [] };
  const payload = payloadOf(f0).payload;
  // first 4 bytes = contact count (Int32 LE); all-0xff means empty
  const head = payload.subarray(0, 4);
  const total = head.length === 4 && !head.every((x) => x === 0xff) ? payload.readUInt32LE(0) : 0;
  if (total <= 0 || total > 500000) return { total: 0, contacts: [] };
  const want = limit > 0 ? Math.min(limit, total) : total;
  const needPages = Math.ceil((4 + want * 68) / PAGE);
  let acc = Buffer.from(payload);
  for (let p = 1; p < needPages; p++) {
    const f = await exchange(port, buildReadRequest(ADDRBOOK_TYPE, p));
    if (!f) break;
    acc = Buffer.concat([acc, Buffer.from(payloadOf(f).payload)]);
    progress?.('Reading address book', p, needPages);
  }
  const out: AddrBookEntry[] = [];
  for (let i = 0; i < want; i++) {
    const o = 4 + i * 68;
    if (o + 68 > acc.length) break;
    const r = acc.subarray(o, o + 68);
    out.push({ alias: atrim(r.subarray(0, 16)), callType: r[16], dmrId: r[17] | (r[18] << 8) | (r[19] << 16), city: atrim(r.subarray(20, 36)), state: atrim(r.subarray(36, 52)), country: atrim(r.subarray(52, 68)) });
  }
  return { total, contacts: out };
}

export async function readCodeplug(port: SerialPort, progress?: Progress): Promise<ReadResult> {
  const hs = await exchange(port, buildHandshake(HD2_RADIO_ID), 1800);
  if (!hs || hs.subarray(0, 4).toString('latin1') !== 'RDTP') throw new Error('handshake failed — is the radio on and cabled?');

  const blob = Buffer.alloc(BLOB_SIZE, 0xff);
  const lengths: BlockLengths = {};
  const blocks = BLOCKS.filter((b) => USED_TYPES.has(b.type));
  // progress is approximated by pages so the bar reflects the (now much smaller) read
  const totalPagesGuess = 24;
  let pagesDone = 0;

  for (const { type, name, offset } of blocks) {
    const f0 = await exchange(port, buildReadRequest(type, 0));
    if (!f0) continue;
    let { total, payload } = payloadOf(f0);
    if (total < 1 || total > 900) total = 1;

    // chData: only read the pages covering the channels that exist.
    if (type === CHDATA_TYPE && payload.length >= 2) {
      const count = payload[0] | (payload[1] << 8);
      const needBytes = 2 + 3000 * 2 + count * 64;     // count + index table + active records
      const needPages = Math.max(1, Math.ceil(needBytes / PAGE));
      total = Math.min(total, needPages);
    }
    // contacts (type 32, 5000-slot block) + RX groups (type 33, 250-slot): read only the used count,
    // NOT the whole block — otherwise the contact read alone is ~330 pages and looks like it hangs.
    if (type === 32 && payload.length >= 2) {
      const count = payload[0] | (payload[1] << 8);
      if (count !== 0xffff && count <= 5000) total = Math.min(total, Math.max(1, Math.ceil((2 + 5000 * 2 + count * 68) / PAGE)));
    }
    if (type === 33 && payload.length >= 2) {
      const count = payload[0] | (payload[1] << 8);
      if (count !== 0xffff && count <= 250) total = Math.min(total, Math.max(1, Math.ceil((2 + 250 * 2 + count * 276) / PAGE)));
    }

    let acc = Buffer.from(payload);
    pagesDone++; progress?.(`Reading ${name}`, pagesDone, Math.max(totalPagesGuess, pagesDone + total));
    for (let p = 1; p < total; p++) {
      const f = await exchange(port, buildReadRequest(type, p));
      if (!f) break;
      acc = Buffer.concat([acc, Buffer.from(payloadOf(f).payload)]);
      pagesDone++; progress?.(`Reading ${name}`, pagesDone, Math.max(totalPagesGuess, pagesDone + (total - p)));
    }
    const len = Math.min(acc.length, BLOB_SIZE - offset);
    blob.set(acc.subarray(0, len), offset);
    lengths[type] = len;
  }
  progress?.('Done', 1, 1);
  return { blob, lengths };
}

/** Read a single block (by type) into an existing blob at `offset`. Used for lazy-loading big blocks. */
export async function readBlockInto(port: SerialPort, type: number, offset: number, blob: Buffer, progress?: Progress, label = 'Reading'): Promise<void> {
  await exchange(port, buildHandshake(HD2_RADIO_ID), 1800);
  const f0 = await exchange(port, buildReadRequest(type, 0));
  if (!f0) throw new Error('no response from radio');
  let { total, payload } = payloadOf(f0);
  if (total < 1 || total > 2000) total = 1;
  let acc = Buffer.from(payload);
  progress?.(label, 1, total);
  for (let p = 1; p < total; p++) {
    const f = await exchange(port, buildReadRequest(type, p));
    if (!f) break;
    acc = Buffer.concat([acc, Buffer.from(payloadOf(f).payload)]);
    progress?.(label, p + 1, total);
  }
  const len = Math.min(acc.length, blob.length - offset);
  blob.set(acc.subarray(0, len), offset);
}
