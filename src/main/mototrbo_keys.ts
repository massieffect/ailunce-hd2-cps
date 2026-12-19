// MOTOTRBO auth constants are loaded at RUNTIME from a local file, never committed.
// This keeps the public repo free of Motorola's extracted keys (CLAUDE.md rule).
//
// File (JSON): $MOTOTRBO_KEYS  or  ~/.massi/mototrbo.json
//   { "key": "<32 hex>", "delta": <uint32>, "kid": <int>, "seqSeed": <uint32>,
//     "ctbKey": "<base64 32-byte AES-256 key>", "ctbIv": "<base64 16-byte IV>" }
// `key`/`delta`/`kid`/`seqSeed` = the XNL radio-link auth (radio read/write).
// `ctbKey`/`ctbIv` = the AES-256-CBC key/IV for decoding `.ctb` codeplug FILES (optional; `.ctb` open
// reports "not configured" if absent). All are Motorola's and live only in this out-of-repo file.
// If absent, the MOTOTRBO driver reports "not configured" and stays disabled.
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export interface MototrboKeys { key: Buffer; delta: number; kid: number; seqSeed: number; }
export interface CtbKeys { key: Buffer; iv: Buffer; }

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

/** The `.ctb` file AES key/IV, or null if not configured. */
export function loadCtbKeys(): CtbKeys | null {
  try {
    const j = JSON.parse(fs.readFileSync(keysPath(), 'utf8'));
    if (!j.ctbKey || !j.ctbIv) return null;
    const key = Buffer.from(j.ctbKey, 'base64');
    const iv = Buffer.from(j.ctbIv, 'base64');
    if (key.length !== 32 || iv.length !== 16) return null;
    return { key, iv };
  } catch { return null; }
}

// ── Enhanced Privacy key store (like the Motorola CPS's own key store) ──
// The radio hides key values on read, so Massi remembers the keys you enter (or import from a .ctb) and
// re-injects them whenever a key slot is rewritten (Write / Clone). Local only: ~/.massi/privacy_keys.json,
// mode 0600, never in the repo. Format: { "keys": { "<keyId>": "<10 hex>", ... } }
export function privacyStorePath(): string {
  return path.join(os.homedir(), '.massi', 'privacy_keys.json');
}
export function loadPrivacyStore(): Map<number, string> {
  const m = new Map<number, string>();
  try {
    const j = JSON.parse(fs.readFileSync(privacyStorePath(), 'utf8'));
    for (const [k, v] of Object.entries(j.keys ?? {})) {
      const id = parseInt(k, 10); const hex = String(v).replace(/[^0-9a-fA-F]/g, '').toUpperCase();
      if (id >= 1 && id <= 255 && hex.length === 10) m.set(id, hex);
    }
  } catch { /* none saved */ }
  return m;
}
/** Merge keyId→hex entries into the store (only valid 10-hex values). Returns the merged map. */
export function savePrivacyStore(entries: Array<{ keyId: number; key: string }>): Map<number, string> {
  const m = loadPrivacyStore();
  for (const e of entries) {
    const hex = String(e.key ?? '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
    if (e.keyId >= 1 && e.keyId <= 255 && hex.length === 10) m.set(e.keyId, hex);
  }
  const dir = path.dirname(privacyStorePath());
  fs.mkdirSync(dir, { recursive: true });
  const obj: Record<string, string> = {}; for (const [k, v] of [...m.entries()].sort((a, b) => a[0] - b[0])) obj[String(k)] = v;
  fs.writeFileSync(privacyStorePath(), JSON.stringify({ keys: obj }, null, 2), { mode: 0o600 });
  try { fs.chmodSync(privacyStorePath(), 0o600); } catch { /* ignore */ }
  return m;
}

/** Basic Privacy index→value table (OEM PRISVC_PKEYIND_Converter: 256 entries, index 0..255 → 16-bit value
 *  stored as PRISVC_PKEY). Key material → lives only in ~/.massi/mototrbo.json "basicPrivacy", never in the repo. */
export function loadBasicPrivacyTable(): number[] | null {
  try {
    const j = JSON.parse(fs.readFileSync(keysPath(), 'utf8'));
    const t = j.basicPrivacy;
    return Array.isArray(t) && t.length === 256 && t.every((v: any) => Number.isInteger(v) && v >= 0 && v <= 0xffff) ? t : null;
  } catch { return null; }
}
