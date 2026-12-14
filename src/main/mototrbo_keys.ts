// MOTOTRBO auth constants are loaded at RUNTIME from a local file, never committed.
// This keeps the public repo free of Motorola's extracted keys (CLAUDE.md rule).
//
// File (JSON): $MOTOTRBO_KEYS  or  ~/.massi/mototrbo.json
//   { "key": "<32 hex>", "delta": <uint32>, "kid": <int>, "seqSeed": <uint32> }
// If absent, the MOTOTRBO driver reports "not configured" and stays disabled.
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export interface MototrboKeys { key: Buffer; delta: number; kid: number; seqSeed: number; }

export function keysPath(): string {
  return process.env.MOTOTRBO_KEYS || path.join(os.homedir(), '.massi', 'mototrbo.json');
}

export function loadMototrboKeys(): MototrboKeys | null {
  try {
    const j = JSON.parse(fs.readFileSync(keysPath(), 'utf8'));
    const key = Buffer.from(j.key, 'hex');
    if (key.length !== 16) return null;
    const num = (v: any) => (typeof v === 'string' ? parseInt(v, v.trim().startsWith('0x') ? 16 : 10) : v) >>> 0;
    return { key, delta: num(j.delta), kid: j.kid | 0, seqSeed: num(j.seqSeed) };
  } catch { return null; }
}
