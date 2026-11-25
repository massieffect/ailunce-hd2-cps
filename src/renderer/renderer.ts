// Pure UI — talks to the main process via the preload `radio` bridge.
export {};

interface Channel { num: number; name: string; rxMHz: number; txMHz: number; mode: string; modeCode: number; bandwidth: string; bwCode: number; power: string; pwCode: number; }
interface ChannelEdit { num: number; name?: string; rxMHz?: number; txMHz?: number; modeCode?: number; bwCode?: number; pwCode?: number; }
interface Zone { name: string; channels: number[]; }
interface Settings {
  txRange: { vhf: [number, number]; uhf: [number, number] };
  squelch: number; batterySave: number;
  rogerBeep: boolean; keyBeep: boolean; voicePrompts: boolean; dmrTxBeep: boolean; fmTxBeep: boolean;
  nightMode: boolean; lowBatteryReminder: boolean; displayBatteryLevel: boolean;
}
type SettingsEdit = Partial<{
  txVhf: [number, number]; txUhf: [number, number];
  squelch: number; batterySave: number;
  rogerBeep: boolean; keyBeep: boolean; voicePrompts: boolean; dmrTxBeep: boolean; fmTxBeep: boolean;
  nightMode: boolean; lowBatteryReminder: boolean; displayBatteryLevel: boolean;
}>;
declare global {
  interface Window {
    radio: {
      listPorts(): Promise<{ path: string; manufacturer: string; isRadio?: boolean }[]>;
      connect(path: string): Promise<{ ok: boolean; error?: string }>;
      read(): Promise<{ ok: boolean; error?: string; model?: string; channelCount?: number; settings?: Settings; channels?: Channel[]; zones?: Zone[] }>;
      applySettings(edit: SettingsEdit): Promise<{ ok: boolean; error?: string; settings?: Settings }>;
      writeChannels(edits: ChannelEdit[]): Promise<{ ok: boolean; error?: string; channels?: Channel[] }>;
      save(): Promise<{ ok: boolean; error?: string; path?: string }>;
      onProgress(cb: (p: { phase: string; done: number; total: number }) => void): void;
    };
  }
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const g = (id: string) => $<HTMLInputElement>(id);
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
const setStatus = (k: 'ok' | 'bad' | 'idle', t: string) => { const e = $('status'); e.className = k; e.textContent = t; };

// ---- sidebar navigation ----
document.querySelectorAll<HTMLElement>('.navitem').forEach((item) => item.addEventListener('click', () => {
  document.querySelectorAll('.navitem').forEach((n) => n.classList.remove('active'));
  item.classList.add('active');
  const view = item.dataset.view!;
  document.querySelectorAll<HTMLElement>('main.content section').forEach((s) => (s.hidden = s.id !== 'view-' + view));
}));

// ---- ports ----
async function refresh() {
  const ports = $<HTMLSelectElement>('ports');
  const list = await window.radio.listPorts();
  list.sort((a, b) => (b.isRadio ? 1 : 0) - (a.isRadio ? 1 : 0));
  ports.innerHTML = list.length
    ? list.map((p) => `<option value="${p.path}">${p.isRadio ? '📻 ' : ''}${p.path}${p.isRadio ? ' (radio)' : ''}</option>`).join('')
    : '<option value="">— no radio —</option>';
  const radio = list.find((p) => p.isRadio);
  if (radio) ports.value = radio.path;
}
$('refresh').onclick = refresh;
window.radio.onProgress((p) => { const pct = p.total ? Math.round((p.done / p.total) * 100) : 0; $('progress').textContent = `${p.phase}… ${pct}%`; });

// ---- read ----
$('read').onclick = async () => {
  const path = $<HTMLSelectElement>('ports').value;
  if (!path || path.startsWith('—')) { setStatus('bad', 'no radio — plug in the cable'); return; }
  const readBtn = $<HTMLButtonElement>('read'); readBtn.disabled = true;
  setStatus('idle', 'connecting…');
  $('rows').innerHTML = '<tr><td colspan="7" class="placeholder">Reading from radio…</td></tr>';
  const c = await window.radio.connect(path);
  if (!c.ok) { setStatus('bad', 'connect failed'); readBtn.disabled = false; return; }
  setStatus('ok', 'reading');
  const r = await window.radio.read();
  readBtn.disabled = false;
  if (!r.ok) { setStatus('bad', 'read failed'); $('rows').innerHTML = `<tr><td colspan="7" class="placeholder">Read failed: ${esc(r.error ?? '')}</td></tr>`; return; }
  setStatus('ok', 'done'); $('progress').textContent = '';
  populate(r);
  ($('save') as HTMLButtonElement).disabled = false;
};

function populate(r: { model?: string; channelCount?: number; settings?: Settings; channels?: Channel[]; zones?: Zone[] }) {
  const ch = r.channels ?? [], zones = r.zones ?? [];
  $('c-channels').textContent = String(ch.length);
  $('c-zones').textContent = String(zones.length);
  const opt = (list: [number, string][], v: number) => list.map(([val, lab]) => `<option value="${val}"${val === v ? ' selected' : ''}>${lab}</option>`).join('');
  const MODES: [number, string][] = [[0, 'Analog'], [1, 'Digital']];
  const BWS: [number, string][] = [[0, '25 kHz'], [1, '20 kHz'], [3, '12.5 kHz']];
  const PWS: [number, string][] = [[0, 'Low'], [1, 'Mid'], [2, 'High'], [3, 'Turbo']];
  $('rows').innerHTML = ch.map((c) => `<tr data-num="${c.num}">
    <td class="num">${c.num}</td>
    <td><input class="ch-name" value="${esc(c.name)}" style="width:120px"></td>
    <td class="num"><input class="ch-rx" type="number" step="0.00001" value="${c.rxMHz || ''}" style="width:92px"></td>
    <td class="num"><input class="ch-tx" type="number" step="0.00001" value="${c.txMHz || ''}" style="width:92px"></td>
    <td><select class="ch-mode">${opt(MODES, c.modeCode)}</select></td>
    <td><select class="ch-bw">${opt(BWS, c.bwCode)}</select></td>
    <td><select class="ch-pw">${opt(PWS, c.pwCode)}</select></td></tr>`).join('') ||
    '<tr><td colspan="7" class="placeholder">No channels.</td></tr>';
  ($('writeChannels') as HTMLButtonElement).disabled = ch.length === 0;
  $('zoneRows').innerHTML = zones.map((z, i) => `<tr><td class="num">${i + 1}</td><td>${esc(z.name)}</td>
    <td class="muted">${z.channels.length} ch${z.channels.length ? ': ' + z.channels.slice(0, 20).join(', ') + (z.channels.length > 20 ? '…' : '') : ''}</td></tr>`).join('') ||
    '<tr><td colspan="3" class="placeholder">No zones.</td></tr>';
  $('contactsInfo').innerHTML = `Digital contacts are in the codeplug (editor coming). ${ch.length} channels, ${zones.length} zones read.`;
  $('infoBox').innerHTML = `<div class="frow"><b>Model</b> &nbsp;${esc(r.model ?? '')}</div><div class="frow"><b>Channels</b> &nbsp;${ch.length}</div><div class="frow"><b>Zones</b> &nbsp;${zones.length}</div>`;
  if (r.settings) populateSettings(r.settings);
}

// ---- settings ----
function populateSettings(s: Settings) {
  g('txVhfLo').value = String(s.txRange.vhf[0]); g('txVhfHi').value = String(s.txRange.vhf[1]);
  g('txUhfLo').value = String(s.txRange.uhf[0]); g('txUhfHi').value = String(s.txRange.uhf[1]);
  g('squelch').value = String(s.squelch); g('batterySave').value = String(s.batterySave);
  for (const k of ['rogerBeep', 'keyBeep', 'voicePrompts', 'dmrTxBeep', 'fmTxBeep', 'nightMode', 'lowBatteryReminder', 'displayBatteryLevel'] as const)
    g(k).checked = s[k];
}
const PRESETS: Record<string, { vhf: [number, number]; uhf: [number, number] }> = {
  iaru1: { vhf: [144, 146], uhf: [430, 440] }, iaru2: { vhf: [144, 148], uhf: [420, 450] },
  iaru3: { vhf: [144, 148], uhf: [430, 440] }, full: { vhf: [136, 174], uhf: [400, 520] },
};
document.querySelectorAll<HTMLElement>('[data-p]').forEach((btn) => btn.addEventListener('click', () => {
  const p = PRESETS[btn.dataset.p!]; if (!p) return;
  g('txVhfLo').value = String(p.vhf[0]); g('txVhfHi').value = String(p.vhf[1]);
  g('txUhfLo').value = String(p.uhf[0]); g('txUhfHi').value = String(p.uhf[1]);
}));
$('applySettings').onclick = async () => {
  const st = $('applyStatus');
  const edit: SettingsEdit = {
    txVhf: [parseFloat(g('txVhfLo').value), parseFloat(g('txVhfHi').value)],
    txUhf: [parseFloat(g('txUhfLo').value), parseFloat(g('txUhfHi').value)],
    squelch: parseInt(g('squelch').value, 10), batterySave: parseInt(g('batterySave').value, 10),
    rogerBeep: g('rogerBeep').checked, keyBeep: g('keyBeep').checked, voicePrompts: g('voicePrompts').checked,
    dmrTxBeep: g('dmrTxBeep').checked, fmTxBeep: g('fmTxBeep').checked, nightMode: g('nightMode').checked,
    lowBatteryReminder: g('lowBatteryReminder').checked, displayBatteryLevel: g('displayBatteryLevel').checked,
  };
  st.textContent = 'writing to radio…';
  const r = await window.radio.applySettings(edit);
  st.textContent = r.ok ? 'applied ✓ — power-cycle the radio to see changes' : 'failed: ' + (r.error ?? '');
};

$('writeChannels').onclick = async () => {
  const btn = $<HTMLButtonElement>('writeChannels'), st = $('chStatus');
  const edits: ChannelEdit[] = [];
  document.querySelectorAll<HTMLTableRowElement>('#rows tr[data-num]').forEach((tr) => {
    const v = (cls: string) => (tr.querySelector(cls) as HTMLInputElement | HTMLSelectElement).value;
    const rx = parseFloat(v('.ch-rx')), tx = parseFloat(v('.ch-tx'));
    edits.push({
      num: parseInt(tr.dataset.num!, 10), name: v('.ch-name'),
      rxMHz: isNaN(rx) ? undefined : rx, txMHz: isNaN(tx) ? undefined : tx,
      modeCode: parseInt(v('.ch-mode'), 10), bwCode: parseInt(v('.ch-bw'), 10), pwCode: parseInt(v('.ch-pw'), 10),
    });
  });
  btn.disabled = true; st.textContent = 'writing channels… (≈1 min)';
  const r = await window.radio.writeChannels(edits);
  btn.disabled = false; $('progress').textContent = '';
  st.textContent = r.ok ? 'channels written ✓ — power-cycle the radio' : 'failed: ' + (r.error ?? '');
};

$('save').onclick = async () => { const r = await window.radio.save(); $('progress').textContent = r.ok ? 'saved ✓' : (r.error === 'canceled' ? '' : 'save failed'); };
refresh();
