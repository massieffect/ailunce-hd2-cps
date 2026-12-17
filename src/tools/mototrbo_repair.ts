// MOTOTRBO read / backup / integrity-report, plus guarded test-write modes.
//   node dist/mototrbo_repair.cjs                 -> READ-ONLY: back up + integrity report
//   node dist/mototrbo_repair.cjs --edit-ch16     -> DRY RUN: show the diff for renaming ch16
//   node dist/mototrbo_repair.cjs --edit-ch16 --go-> WRITE: rename ch16 to MASSITEST (field edit)
//   node dist/mototrbo_repair.cjs --add-ch        -> DRY RUN: diff for adding 1 pool channel
//   node dist/mototrbo_repair.cjs --add-ch --go   -> WRITE: add 1 pool channel (structural integrity proof)
//   node dist/mototrbo_repair.cjs --restore FILE  -> DRY RUN: diff radio vs backup JSON
//   node dist/mototrbo_repair.cjs --restore FILE --go -> WRITE: restore radio to that backup
import { writeFileSync, readFileSync } from 'fs';
import { MototrboLink } from '../main/mototrbo_link';
import { MototrboRadio } from '../main/mototrbo';
import { loadMototrboKeys, keysPath } from '../main/mototrbo_keys';
import { channelsFromItems, rebuildChannelList, blankChannelRecord, MOTOTRBO_CHANNEL_TYPE, MOTOTRBO_CHANNEL_PTR_TYPE } from '../codeplug/mototrbo';
import {
  RAD_CFG_TYPE, DYNSIZE_OFFSET, fingerprint, computeDynamicSizeBytes,
  detectVariant, applyDynamicSize,
} from '../codeplug/mototrbo_integrity';

const GO = process.argv.includes('--go');
const EDIT = process.argv.includes('--edit-ch16');
const ADD = process.argv.includes('--add-ch');
const RESTORE_IDX = process.argv.indexOf('--restore');
const RESTORE = RESTORE_IDX >= 0 ? process.argv[RESTORE_IDX + 1] : null;
const TESTNAME = 'MASSITEST';

type Item = { part: number; type: number; id: number; data: Buffer };

function diff(oldItems: Item[], newItems: Item[]) {
  const oldBy = new Map<string, Buffer>();
  for (const it of oldItems) if (it.part === 0x80) oldBy.set(`${it.type}:${it.id}`, Buffer.from(it.data));
  const newKeys = new Set<string>();
  const creates: Item[] = [], overwrites: Item[] = [];
  for (const it of newItems) {
    if (it.part !== 0x80) continue;
    const key = `${it.type}:${it.id}`; newKeys.add(key);
    const data = Buffer.from(it.data); const orig = oldBy.get(key);
    if (!orig) creates.push({ part: 0x80, type: it.type, id: it.id, data });
    else if (!data.equals(orig)) overwrites.push({ part: 0x80, type: it.type, id: it.id, data });
  }
  const deletes: Item[] = [];
  for (const it of oldItems) if (it.part === 0x80 && !newKeys.has(`${it.type}:${it.id}`)) deletes.push({ part: 0x80, type: it.type, id: it.id, data: Buffer.from(it.data) });
  return { creates, overwrites, deletes };
}
const hx = (t: number) => '0x' + t.toString(16).padStart(4, '0');
function showDiff(d: { creates: Item[]; overwrites: Item[]; deletes: Item[] }) {
  console.log(`  creates  : ${d.creates.length}  ${d.creates.map(i => `${hx(i.type)}/${i.id}`).join(' ')}`);
  console.log(`  overwrites: ${d.overwrites.length}  ${d.overwrites.map(i => `${hx(i.type)}/${i.id}`).join(' ')}`);
  console.log(`  deletes  : ${d.deletes.length}  ${d.deletes.map(i => `${hx(i.type)}/${i.id}`).join(' ')}`);
}

async function main() {
  const keys = loadMototrboKeys();
  if (!keys) { console.error(`[-] MOTOTRBO keys not configured (${keysPath()})`); process.exit(2); }
  const link = new MototrboLink();
  console.log('[*] connecting ...');
  await link.connect();
  const radio = new MototrboRadio(link, keys);
  if (!(await radio.authenticate())) { console.error('[-] XNL auth failed'); process.exit(1); }
  await radio.drain();
  if (!(await radio.unlockSecurity())) { console.error('[-] security unlock refused'); process.exit(1); }
  console.log('[+] authenticated + unlocked');
  console.log('[*] reading codeplug ...');
  const items = (await radio.readCodeplug([0x80])) as any as Item[];
  console.log(`[+] read ${items.length} items`);

  // always back up the live state first
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `/private/tmp/claude-501/s/727277137024/scratchpad/trbo_backup_${stamp}.json`;
  writeFileSync(backupPath, JSON.stringify({ when: stamp, count: items.length, items: items.map(it => ({ part: it.part, type: it.type, id: it.id, data: Buffer.from(it.data).toString('hex') })) }));
  console.log(`[+] backup: ${backupPath}`);

  // ---------- RESTORE ----------
  if (RESTORE) {
    const bak = JSON.parse(readFileSync(RESTORE, 'utf8'));
    const want: Item[] = bak.items.map((i: any) => ({ part: i.part, type: i.type, id: i.id, data: Buffer.from(i.data, 'hex') }));
    const d = diff(items, want);
    console.log(`\n[restore] diff radio -> ${RESTORE}:`); showDiff(d);
    if (!d.creates.length && !d.overwrites.length && !d.deletes.length) { console.log('[=] radio already matches backup; nothing to do.'); await link.close(); return; }
    if (!GO) { console.log('\n[DRY RUN] add --go to apply.'); await link.close(); return; }
    const res = await radio.writeItemsStructural(d.creates as any, d.overwrites as any, d.deletes as any, (p, dn, t) => process.stdout.write(`\r  ${p} ${dn}/${t}  `), true);
    console.log(`\n[+] restored: +${res.created} ~${res.written} -${res.deleted}`);
    await link.close(); return;
  }

  // ---------- EDIT CH16 ----------
  if (EDIT) {
    const chans = channelsFromItems(items as any);
    const ch16 = chans.find(c => c.number === 16) ?? chans[chans.length - 1];
    const origName = ch16.name;
    console.log(`\n[edit] channel 16: itemId=${ch16.itemId}  name="${origName}" -> "${TESTNAME}"`);
    ch16.name = TESTNAME;
    let newItems = rebuildChannelList(items as any, chans as any) as any as Item[];
    applyDynamicSize(newItems as any, items as any);
    const d = diff(items, newItems);
    console.log('[edit] diff:'); showDiff(d);
    // SAFETY: a field edit of one channel must be exactly ONE overwrite (that channel's record),
    // no creates, no deletes, nothing else touched.
    const badChan = d.overwrites.some(o => o.type === MOTOTRBO_CHANNEL_TYPE && o.id !== ch16.itemId);
    if (d.creates.length || d.deletes.length || d.overwrites.length !== 1 || d.overwrites[0].type !== MOTOTRBO_CHANNEL_TYPE || d.overwrites[0].id !== ch16.itemId || badChan) {
      console.log('[-] ABORT: diff is not exactly the single ch16 record overwrite. Not writing.');
      await link.close(); return;
    }
    console.log('[+] diff is clean: exactly ch16 record changes (dynamic-size field unchanged, as expected for a field edit).');
    if (!GO) { console.log('\n[DRY RUN] add --go to write the rename.'); await link.close(); return; }
    const res = await radio.writeItems(d.overwrites as any, (p, dn, t) => process.stdout.write(`\r  ${p} ${dn}/${t}  `), true);
    console.log(`\n[+] wrote ${res.written} item (ch16 renamed to ${TESTNAME}). Read it in the OEM CPS now.`);
    await link.close(); return;
  }

  // ---------- ADD ONE POOL CHANNEL (structural integrity proof) ----------
  if (ADD) {
    const chans = channelsFromItems(items as any);
    console.log(`\n[add] current channels: ${chans.length}  (adding 1 pool-only channel "MASSI ADD")`);
    const tmpl: any = chans[0];
    const newCh: any = { ...tmpl, itemId: -1, raw: blankChannelRecord(tmpl.raw), name: 'MASSI ADD' };
    const ordered = [...chans, newCh];
    const newItems = rebuildChannelList(items as any, ordered as any) as any as Item[];
    const dyn = applyDynamicSize(newItems as any, items as any);
    const d = diff(items, newItems);
    console.log('[add] diff:'); showDiff(d);
    console.log(`[add] dynamic-size: ${dyn ? `${dyn.oldVal} -> ${dyn.newVal} (changed=${dyn.changed})` : 'n/a'}`);
    // SAFETY: a pool add must be EXACTLY one new 0x0FFB record + one new 0x0FFD pool let (so the OEM shows
    // it), with overwrites limited to the 0x000a dynamic-size header and the 0x0FFC pool header (its head
    // pointer), and NOTHING deleted. Every pre-existing channel record AND every assignment let must survive.
    const origRecIds = items.filter(it => it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_TYPE).map(it => it.id);
    const newRecIds = new Set(newItems.filter(it => it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_TYPE).map(it => it.id));
    const origLetIds = items.filter(it => it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_PTR_TYPE).map(it => it.id);
    const newLetIds = new Set(newItems.filter(it => it.part === 0x80 && it.type === MOTOTRBO_CHANNEL_PTR_TYPE).map(it => it.id));
    const keptAll = origRecIds.every(id => newRecIds.has(id)) && origLetIds.every(id => newLetIds.has(id));
    const ZONE_HDR = 0x0ffc;
    const createTypes = d.creates.map(c => c.type).sort((a, b) => a - b);
    const createsOk = d.creates.length === 2 && createTypes[0] === MOTOTRBO_CHANNEL_TYPE && createTypes[1] === MOTOTRBO_CHANNEL_PTR_TYPE;
    const overwritesOk = d.overwrites.every(o => o.type === RAD_CFG_TYPE || o.type === ZONE_HDR) && d.overwrites.some(o => o.type === RAD_CFG_TYPE);
    const safe = createsOk && keptAll && d.deletes.length === 0 && overwritesOk;
    console.log(`[add] kept all originals: ${keptAll}   SAFE: ${safe}`);
    if (!safe) { console.log('[-] ABORT: add diff is not the expected +1 record +1 pool-let / integrity+pool-header shape. Not writing.'); await link.close(); return; }
    if (!GO) { console.log('\n[DRY RUN] add --go to write the new channel. (Then read it in the OEM CPS; a backup was saved above to restore from.)'); await link.close(); return; }
    const res = await radio.writeItemsStructural(d.creates as any, d.overwrites as any, d.deletes as any, (p, dn, t) => process.stdout.write(`\r  ${p} ${dn}/${t}  `), true);
    console.log(`\n[+] wrote: +${res.created} ~${res.written} -${res.deleted}. Read it in the OEM CPS now; restore with --restore ${backupPath} --go`);
    await link.close(); return;
  }

  // ---------- default: integrity report ----------
  const radCfg = items.find(it => it.part === 0x80 && it.type === RAD_CFG_TYPE);
  if (radCfg) {
    const stored = Buffer.from(radCfg.data).readUInt32BE(DYNSIZE_OFFSET);
    const fp = fingerprint(items as any);
    console.log('\n===== INTEGRITY (0x000a [284..287]) =====');
    console.log(`  stored=${stored}  excl=${computeDynamicSizeBytes(fp, false)}  incl=${computeDynamicSizeBytes(fp, true)}  variant=${detectVariant(items as any)}`);
  }
  await link.close();
}
main().catch(e => { console.error('ERROR:', e?.message || e); process.exit(1); });
