// CLI probe: prove the native MOTOTRBO transport works end-to-end under plain Node.
//   node dist/mototrbo_probe.mjs
// Opens the radio over userspace RNDIS+TCP, authenticates XNL, does the
// security unlock, reads the codeplug, and recovers the stored password.
import { MototrboLink } from '../main/mototrbo_link';
import { MototrboRadio, findPasswordBlock, quickRecover } from '../main/mototrbo';
import { loadMototrboKeys, keysPath } from '../main/mototrbo_keys';

async function main() {
  const keys = loadMototrboKeys();
  if (!keys) { console.error(`[-] MOTOTRBO keys not configured (${keysPath()})`); process.exit(2); }
  const link = new MototrboLink();
  console.log('[*] opening native RNDIS+TCP link to the radio ...');
  await link.connect();
  console.log('[+] connected (192.168.10.1:8002)');
  const radio = new MototrboRadio(link, keys!);
  if (!(await radio.authenticate())) { console.error('[-] XNL auth failed'); process.exit(1); }
  console.log('[+] XNL AUTHENTICATED natively on this machine');
  await radio.drain();
  if (!(await radio.unlockSecurity())) { console.error('[-] security unlock refused'); process.exit(1); }
  console.log('[+] security UNLOCKED (no password)');
  console.log('[*] reading codeplug (partition 0x80) ...');
  const items = await radio.readCodeplug([0x80], (p, d, t) => process.stdout.write(`\r    ${p}: ${d}/${t} types   `));
  console.log(`\n[+] read ${items.length} ISH items`);
  const blk = findPasswordBlock(items);
  if (!blk) { console.log('[-] no password block found'); await link.close(); return; }
  console.log('    salt:', blk.salt.toString('hex'));
  console.log('    hash:', blk.hash.toString('hex'));
  const pw = quickRecover(blk.salt, blk.hash);
  console.log(pw ? `\n*** PASSWORD = ${pw} ***` : '\n[-] not cracked by quick list');
  await link.close();
}
main().catch(e => { console.error('ERROR:', e.message || e); process.exit(1); });
