// macOS-only: run the native moto_reenum helper to unwedge a full-speed MOTOTRBO
// radio that macOS left in a half-failed enumeration (answers descriptors but
// STALLs SET_CONFIGURATION). See native/moto_reenum.c. A single IOKit
// USBDeviceReEnumerate lets the device configure; after that the normal RNDIS
// link (mototrbo_link.ts) works. No-op on non-macOS and on already-configured
// radios (the high-speed units), so it is always safe to call before connecting.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

function helperPath(): string | null {
  // Dev (npm start -> dist/main.js) and packaged (asarUnpacked) candidates.
  const candidates = [
    path.join(__dirname, 'native', 'moto_reenum'),               // dist/native/moto_reenum alongside main.js
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'dist', 'native', 'moto_reenum'),
    path.join(process.cwd(), 'dist', 'native', 'moto_reenum'),
  ];
  for (const c of candidates) { if (c && existsSync(c)) return c; }
  return null;
}

// Best-effort. Resolves whether or not the helper ran — connect() reports its own
// clear error if the link still can't be established.
export async function reenumerateMototrbo(log?: (s: string) => void): Promise<void> {
  if (process.platform !== 'darwin') return;
  const bin = helperPath();
  if (!bin) return;
  await new Promise<void>((resolve) => {
    execFile(bin, { timeout: 12000 }, (err, stdout) => {
      const line = (stdout || '').trim();
      if (line && log) log(line);
      // err (non-zero exit / timeout) is non-fatal: fall through to the normal connect.
      resolve();
    });
  });
}
