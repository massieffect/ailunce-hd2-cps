// Pure UI — talks to the main process via the preload `radio` bridge.
export {};

interface Channel { num: number; name: string; rxMHz: number; txMHz: number; mode: string; bandwidth: string; power: string; }
declare global {
  interface Window {
    radio: {
      listPorts(): Promise<{ path: string; manufacturer: string }[]>;
      connect(path: string): Promise<{ ok: boolean; error?: string }>;
      disconnect(): Promise<{ ok: boolean }>;
      read(): Promise<{ ok: boolean; error?: string; model?: string; channelCount?: number; channels?: Channel[] }>;
      save(): Promise<{ ok: boolean; error?: string; path?: string }>;
      onProgress(cb: (p: { phase: string; done: number; total: number }) => void): void;
    };
  }
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ports = $<HTMLSelectElement>('ports');
const statusEl = $<HTMLSpanElement>('status');
const connectBtn = $<HTMLButtonElement>('connect');
const readBtn = $<HTMLButtonElement>('read');
const saveBtn = $<HTMLButtonElement>('save');
const progress = $<HTMLSpanElement>('progress');
const info = $<HTMLDivElement>('info');
const rows = $<HTMLTableSectionElement>('rows');
let connected = false;

async function refresh() {
  const list = await window.radio.listPorts();
  ports.innerHTML = list.length
    ? list.map((p) => `<option value="${p.path}">${p.path}${p.manufacturer ? ' — ' + p.manufacturer : ''}</option>`).join('')
    : '<option>— no ports found —</option>';
}
const setStatus = (k: 'ok' | 'bad' | 'idle', t: string) => { statusEl.className = k; statusEl.textContent = t; };

$('refresh').onclick = refresh;

connectBtn.onclick = async () => {
  if (connected) {
    await window.radio.disconnect();
    connected = false; setStatus('idle', 'not connected'); connectBtn.textContent = 'Connect';
    readBtn.disabled = true; return;
  }
  const path = ports.value;
  if (!path || path.startsWith('—')) return;
  const r = await window.radio.connect(path);
  if (r.ok) { connected = true; setStatus('ok', 'connected ' + path); connectBtn.textContent = 'Disconnect'; readBtn.disabled = false; }
  else { setStatus('bad', 'connect failed'); info.textContent = r.error ?? ''; }
};

window.radio.onProgress((p) => {
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  progress.textContent = `${p.phase}… ${pct}%`;
});

readBtn.onclick = async () => {
  readBtn.disabled = true; saveBtn.disabled = true;
  rows.innerHTML = '<tr><td colspan="7" class="muted" style="padding:16px">Reading…</td></tr>';
  const r = await window.radio.read();
  readBtn.disabled = false;
  if (!r.ok) { progress.textContent = ''; info.textContent = 'Read failed: ' + r.error; return; }
  progress.textContent = 'Read complete ✓';
  info.textContent = `${r.model ?? ''}  ·  ${r.channelCount} channels`;
  const ch = r.channels ?? [];
  rows.innerHTML = ch.map((c) => `<tr>
    <td class="num">${c.num}</td>
    <td>${esc(c.name)}</td>
    <td class="num">${c.rxMHz ? c.rxMHz.toFixed(4) : '—'}</td>
    <td class="num">${c.txMHz ? c.txMHz.toFixed(4) : '—'}</td>
    <td>${c.mode}</td><td>${c.bandwidth}</td><td>${c.power}</td></tr>`).join('');
  saveBtn.disabled = false;
};

saveBtn.onclick = async () => {
  const r = await window.radio.save();
  progress.textContent = r.ok ? 'Saved ✓' : (r.error === 'canceled' ? '' : 'Save failed: ' + r.error);
};

function esc(s: string) { return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!)); }

refresh();
