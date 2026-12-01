import { codeplugToJson, detectZoneFormat, setZoneFormat } from '../codeplug/hd2.js';
import fs from 'node:fs';
const blob = fs.readFileSync(process.argv[2]);
setZoneFormat(detectZoneFormat(blob));
const parsed = codeplugToJson(blob);
// strip the per-record `raw` base64 blobs — they're an impl detail, noise for a decode reference
const clean = JSON.stringify(parsed, (k, v) => (k === 'raw' || k === '_rawBase64' ? undefined : v), 2);
fs.writeFileSync(process.argv[3], clean);
console.log(`wrote ${process.argv[3]} (${clean.length} bytes)`);
