// Pure part (no Buffer — the renderer imports it): the OEM's built-in satellite table + celestrak TLE parsing. See anytone_sat.ts.
export const SAT_BASE = 0x02ec0000, SAT_STRIDE = 0x200, SAT_SLOTS = 11, SAT_LEN = SAT_STRIDE * SAT_SLOTS;
export interface SatRow { write: boolean; name: string; l1: string; l2: string; rx: number; tx: number; rxTone: number; txTone: number }   // freqs in 10 Hz; tone = CTCSS Hz or 0
/** The OEM's built-in table (exe string pool; every entry confirmed by loading it in the OEM): key = lower-case substring of the name. */
export const SAT_DB: Array<{ key: string; rx: number; tx: number; rxTone: number; txTone: number }> = [
  { key: 'lilacsat', rx: 43720000, tx: 14435000, rxTone: 0, txTone: 0 },
  { key: 'iss ', rx: 43780000, tx: 14599000, rxTone: 67.0, txTone: 67.0 },
  { key: 'io-86', rx: 43588000, tx: 14588000, rxTone: 0, txTone: 88.5 },
  { key: 'po-101', rx: 14590000, tx: 43750000, rxTone: 141.3, txTone: 141.3 },
  ...['tevel-2', 'tevel-3', 'tevel-4', 'tevel-7', 'tevel-8'].map((key) => ({ key, rx: 43640000, tx: 14597000, rxTone: 0, txTone: 0 })),
  { key: 'ao-27', rx: 43679500, tx: 14585000, rxTone: 0, txTone: 0 },
  { key: 'ao-91', rx: 14596000, tx: 43525000, rxTone: 67.0, txTone: 67.0 },
  { key: 'so-50', rx: 43679500, tx: 14585000, rxTone: 67.0, txTone: 67.0 },
];
/** celestrak TLE text (name line + line 1 + line 2) → table rows with the OEM's defaults. */
export function parseTleFile(text: string): SatRow[] {
  const L = text.split(/\r?\n/).map((s) => s.replace(/\s+$/, '')).filter((s) => s.length);
  const out: SatRow[] = [];
  for (let i = 0; i + 2 < L.length + 0; i++) {
    if (!L[i + 1]?.startsWith('1 ') || !L[i + 2]?.startsWith('2 ')) continue;
    const name = L[i].trim(); const key = (name.toLowerCase() + ' ');
    const db = SAT_DB.find((d) => key.includes(d.key));
    out.push({ write: !!db, name, l1: L[i + 1], l2: L[i + 2], rx: db?.rx ?? 0, tx: db?.tx ?? 0, rxTone: db?.rxTone ?? 0, txTone: db?.txTone ?? 0 });
    i += 2;
  }
  return out;
}
