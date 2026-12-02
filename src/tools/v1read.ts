import { C7000Session } from '../main/c7000.js';
import fs from 'node:fs';
const PORT = process.argv[2] || '/dev/cu.usbserial-210';
const OUT  = process.argv[3] || '/tmp/v1cfg.bin';
const LO = 0x2000, HI = 0x6000;                 // config partition sweep (settings 0x2900, radioIds 0x4000, …)
const s = await C7000Session.open(PORT);
const ver = await s.begin();
process.stderr.write('radio version: ' + ver + '\n');
const img = Buffer.alloc(HI - LO, 0xff);
for (let a = LO; a < HI; a += 0x80) {
  const c = await (s as any).readSmall(a);
  if (c) (c as Buffer).copy(img, a - LO);
  process.stderr.write(`\r0x${a.toString(16)}  `);
}
await s.end();
fs.writeFileSync(OUT, img);
process.stderr.write(`\nOK saved ${img.length}B (config 0x${LO.toString(16)}-0x${HI.toString(16)}) -> ${OUT}\n`);
