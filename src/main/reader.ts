// Reads a full HD2 codeplug over an open serial port and returns the assembled blob.
import type { SerialPort } from 'serialport';
import { buildHandshake, buildReadRequest, HD2_RADIO_ID } from '../protocol/rdtp.js';
import { BLOCKS, BLOB_SIZE } from '../codeplug/layout.js';

const PAGE = 1024;

/** Send a frame and resolve when a complete RDTP reply (or timeout) arrives. */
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

/** Per-block byte length that the radio actually returned (needed to write it back). */
export type BlockLengths = Record<number, number>;

export interface ReadResult { blob: Buffer; lengths: BlockLengths; }

export async function readCodeplug(port: SerialPort, progress?: Progress): Promise<ReadResult> {
  const hs = await exchange(port, buildHandshake(HD2_RADIO_ID), 1800);
  if (!hs || hs.subarray(0, 4).toString('latin1') !== 'RDTP') throw new Error('handshake failed — is the radio on and cabled?');

  const blob = Buffer.alloc(BLOB_SIZE, 0xff);
  const lengths: BlockLengths = {};
  const totalBlocks = BLOCKS.length;
  for (let bi = 0; bi < totalBlocks; bi++) {
    const { type, name, offset } = BLOCKS[bi];
    progress?.(`Reading ${name}`, bi, totalBlocks);
    const f0 = await exchange(port, buildReadRequest(type, 0));
    if (!f0) continue;
    let { total, payload } = payloadOf(f0);
    if (total < 1 || total > 900) total = 1;
    let acc = Buffer.from(payload);
    for (let p = 1; p < total; p++) {
      const f = await exchange(port, buildReadRequest(type, p));
      if (!f) break;
      acc = Buffer.concat([acc, Buffer.from(payloadOf(f).payload)]);
    }
    const len = Math.min(acc.length, BLOB_SIZE - offset);
    blob.set(acc.subarray(0, len), offset);
    lengths[type] = len;
  }
  progress?.('Done', totalBlocks, totalBlocks);
  return { blob, lengths };
}
