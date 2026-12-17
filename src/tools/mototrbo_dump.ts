// Offline: compare channel orderings from a backup JSON (no radio).
//   node dist/mototrbo_dump.cjs <backup.json>            -> print orderings + zone chains
//   node dist/mototrbo_dump.cjs <backup.json> --sim-add  -> simulate adding 1 channel, show the exact write diff
import { readFileSync } from 'fs';
import { channelsFromItems, zoneName, rebuildChannelList, blankChannelRecord, MOTOTRBO_CHANNEL_TYPE, MOTOTRBO_CHANNEL_PTR_TYPE } from '../codeplug/mototrbo';
import { applyDynamicSize, RAD_CFG_TYPE, DYNSIZE_OFFSET } from '../codeplug/mototrbo_integrity';

const CH = 0x0ffb, PTR = 0x0ffd, ZHDR = 0x0ffc;
type Item = { part: number; type: number; id: number; data: Buffer };

const path = process.argv[2];
const SIM_ADD = process.argv.includes('--sim-add');
const SIM_NOOP = process.argv.includes('--sim-noop');
const bak = JSON.parse(readFileSync(path, 'utf8'));
const items: Item[] = bak.items.map((i: any) => ({ part: i.part, type: i.type, id: i.id, data: Buffer.from(i.data, 'hex') }));

if (SIM_NOOP) {
  // Round-trip safety: rebuilding the UNCHANGED channel list must leave every part-0x80 item byte-identical.
  const chans = channelsFromItems(items as any);
  const newItems = rebuildChannelList(items as any, chans as any) as any as Item[];
  const oldBy = new Map<string, Buffer>();
  for (const it of items) if (it.part === 0x80) oldBy.set(`${it.type}:${it.id}`, Buffer.from(it.data));
  const newKeys = new Set<string>(); let changed = 0, added = 0, removed = 0;
  for (const it of newItems) {
    if (it.part !== 0x80) continue;
    const key = `${it.type}:${it.id}`; newKeys.add(key);
    const orig = oldBy.get(key);
    if (!orig) { added++; console.log(`  + ${key}`); }
    else if (!Buffer.from(it.data).equals(orig)) { changed++; console.log(`  ~ ${key}`); }
  }
  for (const it of items) if (it.part === 0x80 && !newKeys.has(`${it.type}:${it.id}`)) { removed++; console.log(`  - ${it.type}:${it.id}`); }
  const clean = changed === 0 && added === 0 && removed === 0;
  console.log(`[sim-noop] no-op rebuild diff: ~${changed} +${added} -${removed}  => ${clean ? 'BYTE-IDENTICAL (safe)' : 'DIVERGED (bug!)'}`);
  process.exit(clean ? 0 : 1);
}

if (SIM_ADD) {
  const hx = (t: number) => '0x' + t.toString(16).padStart(4, '0');
  const chans = channelsFromItems(items as any);
  console.log(`[sim-add] current channels: ${chans.length}`);
  // New channel cloned from channel #1 (blank record so feature bytes are faithful), pool-only (no zone).
  const tmpl = chans[0];
  const newCh: any = { ...tmpl, itemId: -1, raw: blankChannelRecord(tmpl.raw), name: 'MASSI ADD' };
  const ordered = [...chans, newCh];
  const newItems = rebuildChannelList(items as any, ordered as any) as any as Item[];
  const dyn = applyDynamicSize(newItems as any, items as any);
  // diff
  const oldBy = new Map<string, Buffer>();
  for (const it of items) if (it.part === 0x80) oldBy.set(`${it.type}:${it.id}`, Buffer.from(it.data));
  const newKeys = new Set<string>();
  const creates: Item[] = [], overwrites: Item[] = [], deletes: Item[] = [];
  for (const it of newItems) {
    if (it.part !== 0x80) continue;
    const key = `${it.type}:${it.id}`; newKeys.add(key);
    const data = Buffer.from(it.data); const orig = oldBy.get(key);
    if (!orig) creates.push(it); else if (!data.equals(orig)) overwrites.push(it);
  }
  for (const it of items) if (it.part === 0x80 && !newKeys.has(`${it.type}:${it.id}`)) deletes.push(it);
  console.log(`[sim-add] creates   : ${creates.length}  ${creates.map(i => `${hx(i.type)}/${i.id}`).join(' ')}`);
  console.log(`[sim-add] overwrites: ${overwrites.length}  ${overwrites.map(i => `${hx(i.type)}/${i.id}`).join(' ')}`);
  console.log(`[sim-add] deletes   : ${deletes.length}  ${deletes.map(i => `${hx(i.type)}/${i.id}`).join(' ')}`);
  console.log(`[sim-add] dynamic-size: ${dyn ? `${dyn.oldVal} -> ${dyn.newVal} (changed=${dyn.changed})` : 'n/a'}`);
  // SAFETY CHECK: no deletes at all; existing 16 records all survive; existing lets all survive.
  const origRecIds = items.filter(it => it.part === 0x80 && it.type === CH).map(it => it.id).sort((a, b) => a - b);
  const newRecIds = newItems.filter(it => it.part === 0x80 && it.type === CH).map(it => it.id).sort((a, b) => a - b);
  const origLetIds = items.filter(it => it.part === 0x80 && it.type === PTR).map(it => it.id).sort((a, b) => a - b);
  const newLetIds = newItems.filter(it => it.part === 0x80 && it.type === PTR).map(it => it.id).sort((a, b) => a - b);
  const keptAllRecs = origRecIds.every(id => newRecIds.includes(id));
  const keptAllLets = origLetIds.every(id => newLetIds.includes(id));
  console.log(`[sim-add] records  : ${origRecIds.length} -> ${newRecIds.length}  (kept all original: ${keptAllRecs})  ids: ${newRecIds.join(',')}`);
  console.log(`[sim-add] lets     : ${origLetIds.length} -> ${newLetIds.length}  (kept all original: ${keptAllLets})  ids: ${newLetIds.join(',')}`);
  // Expected add shape: +1 channel record AND +1 pool let (so the OEM shows it); overwrites limited to the
  // dynamic-size header (0x000a) and the pool header (0x0ffc, head pointer); nothing deleted; all kept.
  const createTypes = creates.map(i => i.type).sort((a, b) => a - b);
  const createsOk = creates.length === 2 && createTypes[0] === CH && createTypes[1] === PTR;
  const overwritesOk = overwrites.every(o => o.type === 0x000a || o.type === ZHDR) && overwrites.some(o => o.type === 0x000a);
  const expected = createsOk && overwritesOk && deletes.length === 0 && keptAllRecs && keptAllLets;
  console.log(`[sim-add] VERDICT  : ${expected ? 'SAFE — +1 channel record +1 pool let (OEM-visible), integrity+pool-header updated, nothing dropped' : 'UNEXPECTED — review before any write'}`);
  process.exit(expected ? 0 : 1);
}

// channel record id -> {name, rx}
const chans = channelsFromItems(items as any);
const nameById = new Map<number, { name: string; rx: number }>();
for (const c of chans) nameById.set(c.itemId, { name: c.name, rx: c.rxMHz });

console.log('===== Massi channelsFromItems() order =====');
chans.forEach(c => console.log(`  massi#${String(c.number).padStart(2)}  itemId=${String(c.itemId).padStart(3)}  rx=${c.rxMHz.toFixed(4)}  "${c.name}"`));

// let map
const lets = new Map<number, Buffer>();
for (const it of items) if (it.part === 0x80 && it.type === PTR) lets.set(it.id, it.data);

function followChain(headLetId: number): number[] {
  const out: number[] = []; let cur = headLetId; const seen = new Set<number>();
  while (cur && lets.has(cur) && !seen.has(cur)) {
    seen.add(cur);
    const d = lets.get(cur)!;
    const refType = (d[6] << 8) | d[7];
    const refId = (d[8] << 8) | d[9];
    if (refType === CH) out.push(refId);
    const nextType = (d[0] << 8) | d[1];
    const nextId = (d[2] << 8) | d[3];
    if (nextType !== PTR || !nextId) break;
    cur = nextId;
  }
  return out;
}

// zone headers
console.log('\n===== Zone / Pool chains =====');
for (const it of items) {
  if (it.part !== 0x80 || it.type !== ZHDR) continue;
  const d = it.data;
  const disc = (d[4] << 8) | d[5];
  const headType = (d[8] << 8) | d[9];
  const headId = (d[10] << 8) | d[11];
  const kind = disc === 0x00a0 ? 'POOL' : disc === 0x0010 ? 'ZONE' : `disc=0x${disc.toString(16)}`;
  const nm = (() => { try { return zoneName(d); } catch { return ''; } })();
  const order = headType === PTR && headId ? followChain(headId) : [];
  console.log(`\n  [${kind}] id=${it.id} name="${nm}" head=${headId} (${order.length} channels):`);
  order.forEach((recId, i) => {
    const info = nameById.get(recId);
    console.log(`     pos${String(i + 1).padStart(2)}  itemId=${String(recId).padStart(3)}  ${info ? `rx=${info.rx.toFixed(4)} "${info.name}"` : '(record not found)'}`);
  });
}
