// Writes one codeplug data block back to the radio over an open serial port.
// Per-block (safe): editing settings only rewrites the settings block.
import type { SerialPort } from 'serialport';
import { buildHandshake, buildHandshakePwd, handshakePwdRejected, buildWriteRequest, HD2_RADIO_ID } from '../protocol/rdtp.js';

const PAGE = 1024;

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

const isAck = (fr: Buffer | null) => !!fr && fr.length >= 4 && fr.subarray(0, 4).toString('latin1') === 'RDTP';

export type Progress = (phase: string, done: number, total: number) => void;

/** Write one data block (type) to the radio. `data` is the exact bytes for that block. */
export async function writeBlock(port: SerialPort, type: number, data: Buffer, progress?: Progress, pwd?: string): Promise<void> {
  const hs = await exchange(port, pwd ? buildHandshakePwd(HD2_RADIO_ID, pwd, true) : buildHandshake(HD2_RADIO_ID), 1800);
  if (handshakePwdRejected(hs)) throw new Error('PWD_REQUIRED');   // the radio has a writing password (OEM asks for it)
  if (!isAck(hs)) throw new Error('handshake failed — is the radio on and cabled?');

  const pageCount = Math.max(1, Math.ceil(data.length / PAGE));
  progress?.('Writing', 0, pageCount);
  for (let p = 0; p < pageCount; p++) {
    const page = data.subarray(p * PAGE, Math.min((p + 1) * PAGE, data.length));
    let ack: Buffer | null = null;
    for (let attempt = 0; attempt < 3 && !isAck(ack); attempt++) {
      ack = await exchange(port, buildWriteRequest(type, p, pageCount, page));
    }
    if (!isAck(ack)) throw new Error(`write not acknowledged (page ${p + 1}/${pageCount})`);
    progress?.('Writing', p + 1, pageCount); // report pages COMPLETED, so % reaches 100
  }
}

export interface AddrBookEntry { alias: string; callType: number; dmrId: number; city: string; state: string; country: string }
// Write the DMR Address Book (block type 31): REPLACES the radio's address book with `contacts`.
// Lets you load a small curated list instead of the full radioid.net database.
export async function writeAddrBook(port: SerialPort, contacts: AddrBookEntry[], progress?: Progress, pwd?: string): Promise<void> {
  const n = contacts.length;
  const buf = Buffer.alloc(4 + n * 68, 0);
  buf.writeUInt32LE(n, 0);
  const wstr = (off: number, len: number, v: string) => Buffer.from((v || '').slice(0, len), 'latin1').copy(buf, off);
  for (let i = 0; i < n; i++) {
    const o = 4 + i * 68; const c = contacts[i];
    wstr(o, 16, c.alias);
    buf[o + 16] = c.callType & 0xff;
    const id = c.dmrId >>> 0; buf[o + 17] = id & 0xff; buf[o + 18] = (id >> 8) & 0xff; buf[o + 19] = (id >> 16) & 0xff;
    wstr(o + 20, 16, c.city); wstr(o + 36, 16, c.state); wstr(o + 52, 16, c.country);
  }
  await writeBlock(port, 31, buf, progress, pwd);
}
