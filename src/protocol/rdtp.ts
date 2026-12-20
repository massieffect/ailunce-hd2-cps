// RDTP serial protocol for Retevis/Ailunce radios (HD2 etc.).
// Clean reimplementation from the observed wire format — see PROTOCOL.md.
//
// Frame layout (all big-endian multi-byte fields unless noted):
//   "RDTP"              4 bytes  magic
//   01 00 00 00 00 00 00 00   8 bytes  fixed header (version/flags)
//   len                 2 bytes  length of BODY in bytes
//   body                N bytes
//   crc                 2 bytes  rdtpCrc(magic..body)   (CRC-16/ARC, byte-swapped)
//   FF                  1 byte   trailer
//
// Handshake body:  00 00 00 00 01 00 | radioId(32B ASCII, zero-padded) | pwd(ASCII)

import { rdtpCrc } from './crc16.js';

const MAGIC = new Uint8Array([0x52, 0x44, 0x54, 0x50]); // "RDTP"
const HEADER = new Uint8Array([0x01, 0, 0, 0, 0, 0, 0, 0]);

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// Length field is little-endian (vendor GetPackageNum swaps the two bytes).
function u16le(n: number): Uint8Array {
  return new Uint8Array([n & 0xff, (n >> 8) & 0xff]);
}

function ascii(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

/** Build a complete RDTP frame around a body. */
export function buildFrame(body: Uint8Array): Uint8Array {
  const prefix = concat(MAGIC, HEADER, u16le(body.length), body);
  const [c0, c1] = rdtpCrc(prefix);
  return concat(prefix, new Uint8Array([c0, c1, 0xff]));
}

/** 32-byte radio-id field: ASCII name, zero-padded. */
function radioIdField(radioId: string): Uint8Array {
  const out = new Uint8Array(32); // zero-filled
  out.set(ascii(radioId).subarray(0, 32), 0);
  return out;
}

/**
 * Build the handshake frame. For the HD2, radioId is "HD2  " (HD2 + two spaces).
 * pwd is the optional radio password (truncated to 18 chars by the vendor CPS).
 */
/**
 * Handshake carrying the radio's read/write password, exactly as the OEM RetevisCps does (PasswordUtil.GetPwd +
 * RDTP GetHandshakeStr): after the radio-id field, one op byte (0x00 = read, 0x01 = write) then the password's ASCII,
 * zero-padded to 8 bytes. Only used when the radio refused the plain handshake (reply byte 20 == 1 = wrong password).
 */
export function buildHandshakePwd(radioId: string, pwd: string, write: boolean): Uint8Array {
  const pw = new Uint8Array(8); const a = ascii(pwd.slice(0, 8)); pw.set(a.subarray(0, 8));
  const body = concat(new Uint8Array([0x00, 0x00, 0x00, 0x00, 0x01, 0x00]), radioIdField(radioId), new Uint8Array([write ? 1 : 0]), pw);
  return buildFrame(body);
}
/** True when a handshake reply says the password was wrong / required (OEM: buffer[20] == 1). */
export const handshakePwdRejected = (reply: Uint8Array | null): boolean => !!reply && reply.length > 20 && reply[20] === 1;
export function buildHandshake(radioId: string, pwd: string = ''): Uint8Array {
  const body = concat(
    new Uint8Array([0x00, 0x00, 0x00, 0x00, 0x01, 0x00]),
    radioIdField(radioId),
    ascii(pwd.slice(0, 18)),
  );
  return buildFrame(body);
}

/**
 * Build a codeplug read request for one `dataType`, one `pageIndex` (0-based).
 * Body: [dataType] [dataCode=02] [00 00 01 00] [pageIndex little-endian u16].
 */
export function buildReadRequest(dataType: number, pageIndex: number, dataCode = 0x02): Uint8Array {
  const body = new Uint8Array([
    dataType & 0xff, dataCode & 0xff, 0x00, 0x00, 0x01, 0x00,
    pageIndex & 0xff, (pageIndex >> 8) & 0xff,
  ]);
  return buildFrame(body);
}

/**
 * Build a codeplug write request: one page of one data type.
 * Body: [dataType] [00] [pageIndex LE u16] [pageCount LE u16] [data].
 */
export function buildWriteRequest(dataType: number, pageIndex: number, pageCount: number, data: Uint8Array): Uint8Array {
  const head = new Uint8Array([dataType & 0xff, 0x00, pageIndex & 0xff, (pageIndex >> 8) & 0xff, pageCount & 0xff, (pageCount >> 8) & 0xff]);
  const body = new Uint8Array(head.length + data.length);
  body.set(head, 0);
  body.set(data, head.length);
  return buildFrame(body);
}

export const HD2_RADIO_ID = 'HD2  ';
export const DEFAULT_BAUD = 115200;
