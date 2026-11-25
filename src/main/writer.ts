// Writes one codeplug data block back to the radio over an open serial port.
// Per-block (safe): editing settings only rewrites the settings block.
import type { SerialPort } from 'serialport';
import { buildHandshake, buildWriteRequest, HD2_RADIO_ID } from '../protocol/rdtp.js';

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
export async function writeBlock(port: SerialPort, type: number, data: Buffer, progress?: Progress): Promise<void> {
  const hs = await exchange(port, buildHandshake(HD2_RADIO_ID), 1800);
  if (!isAck(hs)) throw new Error('handshake failed — is the radio on and cabled?');

  const pageCount = Math.max(1, Math.ceil(data.length / PAGE));
  for (let p = 0; p < pageCount; p++) {
    const page = data.subarray(p * PAGE, Math.min((p + 1) * PAGE, data.length));
    progress?.('Writing', p, pageCount);
    let ack: Buffer | null = null;
    for (let attempt = 0; attempt < 3 && !isAck(ack); attempt++) {
      ack = await exchange(port, buildWriteRequest(type, p, pageCount, page));
    }
    if (!isAck(ack)) throw new Error(`write not acknowledged (page ${p + 1}/${pageCount})`);
  }
  progress?.('Done', pageCount, pageCount);
}
