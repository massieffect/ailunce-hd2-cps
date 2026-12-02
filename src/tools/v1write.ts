import { C7000Session } from '../main/c7000.js';
import fs from 'node:fs';
// Restore config pages (128-byte, 0x0F bank) from a 0x2000-based baseline image to the radio.
// usage: v1write.mjs <baseline.bin> <0xADDR,0xADDR,...>   (addresses must be 128-byte aligned)
const PORT = '/dev/cu.usbserial-210', BASE = 0x2000;
const img = fs.readFileSync(process.argv[2]);
const addrs = process.argv[3].split(',').map(s => parseInt(s, 16));
const s = await C7000Session.open(PORT);
const ver = await s.begin(); process.stderr.write('radio: ' + ver + '\n');
const en = await s.writeEnable();
if (!en) { process.stderr.write('writeEnable FAILED — aborting (nothing committed)\n'); await s.end(); process.exit(1); }
for (const a of addrs) {
  const data = Buffer.from(img.subarray(a - BASE, a - BASE + 0x80));
  const ok = await (s as any).writeSmall(a, data);
  process.stderr.write(`write 0x${a.toString(16)} (128B): ${ok ? 'ACK' : 'FAIL'}\n`);
}
await s.end();  // commit + reboot
process.stderr.write('committed (END).\n');
