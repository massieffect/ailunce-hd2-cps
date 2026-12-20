import { SerialPort } from 'serialport';
import { writeBlock } from '../main/writer.js';
import { DEFAULT_BAUD } from '../protocol/rdtp.js';
import { OFF, SETTINGDATA_TYPE, ZONE_TYPE, ZONE_BLOCK_LEN, ENCRYPT_TYPE, ENC_BLOCK_LEN, ONETOUCH_TYPE, ONETOUCH_BLOCK_LEN, DMRBASIC_TYPE, DMRBASIC_BLOCK_LEN, CONTACT_TYPE, CONTACT_BLOCK_LEN, CHDATA_TYPE, CHDATA_FULL_LEN, VFOCH_TYPE, VFOCH_OFF, VFOCH_BLOCK_LEN, FM_TYPE, FM_BLOCK_LEN, DTMF_TYPE, DTMF_BLOCK_LEN } from '../codeplug/hd2.js';
import fs from 'node:fs';

// Restore the blocks the OEM CPS clobbered, from a baseline blob.
const BLOCKS: [string, number, number, number][] = [
  ['settingData', SETTINGDATA_TYPE, OFF.settingData, 148],
  ['dmrBasic',    DMRBASIC_TYPE,    OFF.dmrBasic,    DMRBASIC_BLOCK_LEN],
  ['zoneData',    ZONE_TYPE,        OFF.zoneData,    ZONE_BLOCK_LEN],
  ['encryptInfo', ENCRYPT_TYPE,     OFF.encryptInfo, ENC_BLOCK_LEN],
  ['oneTouch',    ONETOUCH_TYPE,    OFF.oneTouch,    ONETOUCH_BLOCK_LEN],
  ['contacts',    CONTACT_TYPE,     OFF.favoriteContact, CONTACT_BLOCK_LEN],
  ['chData',      CHDATA_TYPE,      OFF.chData,      CHDATA_FULL_LEN],
  ['vfoChData',   VFOCH_TYPE,       VFOCH_OFF,       VFOCH_BLOCK_LEN],
  ['fmData',      FM_TYPE,          OFF.fmData,      FM_BLOCK_LEN],
  ['dtmfData',    DTMF_TYPE,        OFF.dtmfData,    DTMF_BLOCK_LEN],
];
const blobPath = process.argv[2];
const only = process.argv.slice(3); // optional subset of block names
const blob = fs.readFileSync(blobPath);
const port = new SerialPort({ path: '/dev/cu.usbserial-210', baudRate: DEFAULT_BAUD, autoOpen: false });
await new Promise<void>((res, rej) => port.open((e) => (e ? rej(e) : res())));
try {
  for (const [name, type, off, len] of BLOCKS) {
    if (only.length && !only.includes(name)) continue;
    const data = Buffer.from(blob.subarray(off, off + len));
    process.stderr.write(`writing ${name} (type ${type}, ${len}B)... `);
    await writeBlock(port, type, data, (_p, d, t) => process.stderr.write(`\rwriting ${name} ${d}/${t}   `));
    process.stderr.write(`done\n`);
  }
} finally {
  await new Promise<void>((res) => port.close(() => res()));
}
