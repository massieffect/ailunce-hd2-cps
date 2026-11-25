// Pure UI — talks to the main process via the preload `radio` bridge.
export {};

interface Channel { num: number; name: string; rxMHz: number; txMHz: number; mode: string; bandwidth: string; power: string; }
interface Settings { txRange: { vhf: [number, number]; uhf: [number, number] }; rogerBeep: boolean; keyBeep: boolean; voicePrompts: boolean; dmrTxBeep: boolean; }
interface SettingsEdit { txVhf?: [number, number]; txUhf?: [number, number]; rogerBeep?: boolean; keyBeep?: boolean; voicePrompts?: boolean; dmrTxBeep?: boolean; }
declare global {
  interface Window {
    radio: {
      listPorts(): Promise<{ path: string; manufacturer: string; isRadio?: boolean }[]>;
      connect(path: string): Promise<{ ok: boolean; error?: string }>;
      disconnect(): Promise<{ ok: boolean }>;
      read(): Promise<{ ok: boolean; error?: string; model?: string; channelCount?: number; settings?: Settings; channels?: Channel[] }>;
      applySettings(edit: SettingsEdit): Promise<{ ok: boolean; error?: string; settings?: Settings }>;
      save(): Promise<{ ok: boolean; error?: string; path?: string }>;
      onProgress(cb: (p: { phase: string; done: number; total: number }) => void): void;
    };
  }
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ports = $<HTMLSelectElement>('ports');
const statusEl = $<HTMLSpanElement>('status');
const readBtn = $<HTMLButtonElement>('read');
const saveBtn = $<HTMLButtonElement>('save');
const progress = $<HTMLSpanElement>('progress');
const info = $<HTMLDivElement>('info');
const rows = $<HTMLTableSectionElement>('rows');

const setStatus = (k: 'ok' | 'bad' | 'idle', t: string) => { statusEl.className = k; statusEl.textContent = t; };

async function refresh() {
  const list = await window.radio.listPorts();
  list.sort((a, b) => (b.isRadio ? 1 : 0) - (a.isRadio ? 1 : 0));
  ports.innerHTML = list.length
    ? list.map((p) => `<option value="${p.path}">${p.isRadio ? '📻 ' : ''}${p.path}${p.isRadio ? '  (radio)' : (p.manufacturer ? ' — ' + p.manufacturer : '')}</option>`).join('')
    : '<option value="">— no radio found — plug in the cable, Refresh —</option>';
  const radio = list.find((p) => p.isRadio);
  if (radio) ports.value = radio.path;
}

window.radio.onProgress((p) => {
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  progress.textContent = `${p.phase}… ${pct}%`;
});

// One button: auto-pick radio, connect, read, show.
readBtn.onclick = async () => {
  const path = ports.value;
  if (!path || path.startsWith('—')) { setStatus('bad', 'no radio — plug in the cable'); return; }
  readBtn.disabled = true; saveBtn.disabled = true; info.textContent = '';
  setStatus('idle', 'connecting…');
  rows.innerHTML = '<tr><td colspan="7" class="muted" style="padding:16px">Reading from radio…</td></tr>';

  const c = await window.radio.connect(path);
  if (!c.ok) { setStatus('bad', 'connect failed'); info.textContent = c.error ?? ''; readBtn.disabled = false; return; }
  setStatus('ok', 'reading');

  const r = await window.radio.read();
  readBtn.disabled = false;
  if (!r.ok) {
    setStatus('bad', 'read failed');
    info.textContent = r.error ?? '';
    rows.innerHTML = '<tr><td colspan="7" class="muted" style="padding:16px">Read failed. Make sure the radio is on and fully plugged in, then try again.</td></tr>';
    return;
  }
  setStatus('ok', 'done'); progress.textContent = '';
  info.textContent = `${r.model ?? ''}  ·  ${r.channelCount} channels`;
  const ch = r.channels ?? [];
  rows.innerHTML = ch.map((c2) => `<tr>
    <td class="num">${c2.num}</td><td>${esc(c2.name)}</td>
    <td class="num">${c2.rxMHz ? c2.rxMHz.toFixed(4) : '—'}</td>
    <td class="num">${c2.txMHz ? c2.txMHz.toFixed(4) : '—'}</td>
    <td>${c2.mode}</td><td>${c2.bandwidth}</td><td>${c2.power}</td></tr>`).join('');
  saveBtn.disabled = false;
  if (r.settings) populateSettings(r.settings);
};

// --- settings panel ---
const g = (id: string) => $<HTMLInputElement>(id);
function populateSettings(s: Settings) {
  g('txVhfLo').value = String(s.txRange.vhf[0]); g('txVhfHi').value = String(s.txRange.vhf[1]);
  g('txUhfLo').value = String(s.txRange.uhf[0]); g('txUhfHi').value = String(s.txRange.uhf[1]);
  g('rogerBeep').checked = s.rogerBeep; g('keyBeep').checked = s.keyBeep;
  g('voicePrompts').checked = s.voicePrompts; g('dmrTxBeep').checked = s.dmrTxBeep;
  $('settings').style.display = 'block';
}
const PRESETS: Record<string, { vhf: [number, number]; uhf: [number, number] }> = {
  iaru1: { vhf: [144, 146], uhf: [430, 440] },
  iaru2: { vhf: [144, 148], uhf: [420, 450] },
  iaru3: { vhf: [144, 148], uhf: [430, 440] },
  full: { vhf: [136, 174], uhf: [400, 520] },
};
document.querySelectorAll('[data-p]').forEach((btn) => btn.addEventListener('click', () => {
  const p = PRESETS[(btn as HTMLElement).dataset.p!]; if (!p) return;
  g('txVhfLo').value = String(p.vhf[0]); g('txVhfHi').value = String(p.vhf[1]);
  g('txUhfLo').value = String(p.uhf[0]); g('txUhfHi').value = String(p.uhf[1]);
}));
$('applySettings').onclick = async () => {
  const st = $('applyStatus');
  const edit: SettingsEdit = {
    txVhf: [parseFloat(g('txVhfLo').value), parseFloat(g('txVhfHi').value)],
    txUhf: [parseFloat(g('txUhfLo').value), parseFloat(g('txUhfHi').value)],
    rogerBeep: g('rogerBeep').checked, keyBeep: g('keyBeep').checked,
    voicePrompts: g('voicePrompts').checked, dmrTxBeep: g('dmrTxBeep').checked,
  };
  st.textContent = 'writing to radio…';
  const r = await window.radio.applySettings(edit);
  st.textContent = r.ok ? 'applied to radio ✓ — power-cycle to see changes' : 'failed: ' + r.error;
};

saveBtn.onclick = async () => {
  const r = await window.radio.save();
  progress.textContent = r.ok ? 'saved ✓' : (r.error === 'canceled' ? '' : 'save failed: ' + r.error);
};

$('refresh').onclick = refresh;
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
refresh();
