// Offline analyzer of a saved live backup: correct Analog/Digital mapping + slot/CC/TX-contact/RX-group.
//   node dist/mototrbo_analyze.cjs <backup.json> [zoneNameFilter]
import { readFileSync } from 'fs';
import { channelsFromItems, contactsFromItems, rxGroupsFromItems, zonesFromItems, MOTOTRBO_DIGITAL_CONTACT_TYPE } from '../codeplug/mototrbo';

const CALLTYPE = ['Group', 'Private', 'All'];
const CAPPLUS = new Set([2, 3, 4, 6, 7, 8]);
const isDig = (ct: number) => ct === 1 || CAPPLUS.has(ct);
const typeName = (ct: number) => ct === 0 ? 'Analog' : CAPPLUS.has(ct) ? `Cap+(${ct})` : 'Digital';

const path = process.argv[2];
const filter = process.argv[3];
const bak = JSON.parse(readFileSync(path, 'utf8'));
const items = bak.items.map((i: any) => ({ part: i.part, type: i.type, id: i.id, data: Buffer.from(i.data, 'hex') }));

const chans = channelsFromItems(items as any);
const contacts = contactsFromItems(items as any);
const rxGroups = rxGroupsFromItems(items as any);
const zones = zonesFromItems(items as any);

const digById = new Map<number, string>();
for (const c of contacts) if ((c as any).kind === 'digital') digById.set(c.itemId, c.name);
const rxById = new Map<number, string>();
for (const g of rxGroups as any[]) rxById.set(g.itemId, g.name);
const chByNum = new Map<number, any>(); chans.forEach((c: any) => chByNum.set(c.number, c));

const rc = (ref: number) => { if (!ref) return '(NONE)'; const t = (ref >>> 16) & 0xffff, id = ref & 0xffff; return t === MOTOTRBO_DIGITAL_CONTACT_TYPE ? (digById.get(id) ?? `#${id}`) : `#${id}`; };
const rg = (ref: number) => !ref ? '(NONE)' : (rxById.get(ref & 0xffff) ?? `#${ref & 0xffff}`);

for (const z of zones as any[]) {
  if (filter && !z.name.toLowerCase().includes(filter.toLowerCase())) continue;
  console.log(`\n■ ZONE "${z.name}"  (${z.channelNumbers.length} ch)${z.isPool ? ' [pool]' : ''}`);
  for (const n of z.channelNumbers) {
    const c = chByNum.get(n); if (!c) { console.log(`   #${n} missing`); continue; }
    const base = `   ${String(n).padStart(3)}. ${(c.name || '').padEnd(17)} ${typeName(c.channelType).padEnd(8)} RX ${c.rxMHz.toFixed(4)} TX ${c.txMHz.toFixed(4)}`;
    if (isDig(c.channelType)) console.log(`${base}  CC${c.colorCode} TS${c.timeslot + 1}  TX-TG=${rc(c.contactRef)}  RX-list=${rg(c.groupListRef)}`);
    else console.log(base);
  }
}

console.log('\n================= TALKGROUPS (digital contacts) =================');
for (const c of contacts.filter((x: any) => x.kind === 'digital')) console.log(`   letId ${String(c.itemId).padStart(5)}  ${(c.name || '').padEnd(22)} ${CALLTYPE[(c as any).callType] ?? (c as any).callType}  TG/ID ${(c as any).callId}`);
console.log('\n================= RX GROUP LISTS =================');
for (const g of rxGroups as any[]) console.log(`   letId ${String(g.itemId).padStart(5)}  "${g.name}" -> [${(g.memberRefs ?? []).map((m: number) => digById.get(m & 0xffff) ?? `#${m & 0xffff}`).join(', ')}]`);
