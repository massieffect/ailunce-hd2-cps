// Live, READ-ONLY dump of the connected XPR 6550: saves a backup JSON and prints
// zones + channels (slot/CC/TX-contact/RX-group resolved) + all talkgroups (contacts) + RX group lists.
//   node dist/mototrbo_live.mjs [out.json]
import { writeFileSync } from 'fs';
import { MototrboLink } from '../main/mototrbo_link';
import { MototrboRadio } from '../main/mototrbo';
import { loadMototrboKeys, keysPath } from '../main/mototrbo_keys';
import {
  channelsFromItems, contactsFromItems, rxGroupsFromItems, zonesFromItems,
  MOTOTRBO_DIGITAL_CONTACT_TYPE,
} from '../codeplug/mototrbo';

const CALLTYPE = ['Group', 'Private', 'All'];       // DU_CALLTYPE 0/1/2 (digital)

async function main() {
  const out = process.argv[2] || `/private/tmp/claude-501/s/727277137024/scratchpad/trbo_live_${Date.now()}.json`;
  const keys = loadMototrboKeys();
  if (!keys) { console.error(`[-] no keys at ${keysPath()}`); process.exit(2); }
  const link = new MototrboLink();
  console.log('[*] connecting to radio (native RNDIS+TCP) ...');
  await link.connect();
  const radio = new MototrboRadio(link, keys);
  if (!(await radio.authenticate())) { console.error('[-] XNL auth failed'); process.exit(1); }
  await radio.drain();
  if (!(await radio.unlockSecurity())) { console.error('[-] security unlock refused'); process.exit(1); }
  console.log('[+] authenticated + unlocked; reading codeplug ...');
  const items = await radio.readCodeplug([0x80], (p: string, d: number, t: number) => process.stdout.write(`\r    ${p}: ${d}/${t}   `));
  console.log(`\n[+] ${items.length} ISH items read`);
  await link.close();

  // Save backup for offline re-analysis (no re-read of the radio needed).
  writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), items: items.map((i: any) => ({ part: i.part, type: i.type, id: i.id, data: Buffer.from(i.data).toString('hex') })) }));
  console.log(`[+] backup saved: ${out}\n`);

  const chans = channelsFromItems(items as any);
  const contacts = contactsFromItems(items as any);
  const rxGroups = rxGroupsFromItems(items as any);
  const zones = zonesFromItems(items as any);

  const digContactById = new Map<number, string>();
  for (const c of contacts) if (c.kind === 'digital') digContactById.set(c.itemId, c.name);
  const rxGroupById = new Map<number, string>();
  for (const g of rxGroups) rxGroupById.set((g as any).itemId, (g as any).name);
  const chByNum = new Map<number, any>();
  chans.forEach((c: any) => chByNum.set(c.number, c));

  const resolveContact = (ref: number) => {
    if (!ref) return '(none)';
    const refType = (ref >>> 16) & 0xffff, refId = ref & 0xffff;
    return refType === MOTOTRBO_DIGITAL_CONTACT_TYPE ? (digContactById.get(refId) ?? `#${refId}`) : `#${refId}`;
  };
  const resolveRxGroup = (ref: number) => !ref ? '(none)' : (rxGroupById.get(ref & 0xffff) ?? `#${ref & 0xffff}`);
  // channelType: 0 = Analog, 1 = conventional Digital, 2/3/4/6/7/8 = Capacity Plus (all digital).
  const CAPPLUS = new Set([2, 3, 4, 6, 7, 8]);
  const typeName = (t: number) => t === 0 ? 'Analog' : (t === 1 || CAPPLUS.has(t)) ? 'Digital' : `type${t}`;

  console.log('================= ZONES =================');
  for (const z of zones as any[]) {
    console.log(`\n■ ZONE "${z.name}"  (${z.channelNumbers.length} channels)${z.isPool ? '  [Channel Pool]' : ''}`);
    for (const n of z.channelNumbers) {
      const c = chByNum.get(n); if (!c) { console.log(`   #${n} (missing)`); continue; }
      if (typeName(c.channelType) === 'Digital') {
        console.log(`   ${String(n).padStart(2)}. ${(c.name||'').padEnd(16)} DIG  RX ${c.rxMHz.toFixed(4)} TX ${c.txMHz.toFixed(4)}  CC${c.colorCode} TS${c.timeslot + 1}  TX-TG=${resolveContact(c.contactRef)}  RX-list=${resolveRxGroup(c.groupListRef)}`);
      } else {
        console.log(`   ${String(n).padStart(2)}. ${(c.name||'').padEnd(16)} ANA  RX ${c.rxMHz.toFixed(4)} TX ${c.txMHz.toFixed(4)}`);
      }
    }
  }

  console.log('\n================= TALKGROUPS (digital contacts) =================');
  for (const c of contacts.filter((x: any) => x.kind === 'digital')) {
    console.log(`   letId ${String(c.itemId).padStart(5)}  ${(c.name||'').padEnd(20)} ${CALLTYPE[c.callType] ?? c.callType}  TG/ID ${c.callId}`);
  }

  console.log('\n================= RX GROUP LISTS =================');
  for (const g of rxGroups as any[]) {
    const members = (g.memberRefs ?? g.members ?? []).map((m: number) => digContactById.get(m & 0xffff) ?? `#${m & 0xffff}`);
    console.log(`   letId ${String(g.itemId).padStart(5)}  "${g.name}"  -> [${members.join(', ')}]`);
  }
}
main().catch((e) => { console.error('ERROR:', e?.message || e); process.exit(1); });
