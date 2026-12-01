import { SerialPort } from 'serialport';
import { readCodeplug } from '../main/reader.js';
import { DEFAULT_BAUD } from '../protocol/rdtp.js';
import fs from 'node:fs';

const path = process.argv[2];
const out = process.argv[3] ?? '/tmp/hd2.bin';
const port = new SerialPort({ path, baudRate: DEFAULT_BAUD, autoOpen: false });
await new Promise<void>((res, rej) => port.open((e) => (e ? rej(e) : res())));
try {
  const { blob } = await readCodeplug(port, (ph, d, t) => process.stderr.write(`\r${ph} ${d}/${t}        `));
  fs.writeFileSync(out, blob);
  process.stderr.write(`\nOK saved ${blob.length} bytes -> ${out}\n`);
} finally {
  await new Promise<void>((res) => port.close(() => res()));
}
