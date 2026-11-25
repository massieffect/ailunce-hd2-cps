// Pure UI — talks to the main process via the preload `radio` bridge.
export {};

interface Channel { num: number; name: string; rxMHz: number; txMHz: number; mode: string; bandwidth: string; power: string; }
declare global {
  interface Window {
    radio: {
      listPorts(): Promise<{ path: string; manufacturer: string; isRadio?: boolean }[]>;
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
};

saveBtn.onclick = async () => {
  const r = await window.radio.save();
  progress.textContent = r.ok ? 'saved ✓' : (r.error === 'canceled' ? '' : 'save failed: ' + r.error);
};

$('refresh').onclick = refresh;
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
refresh();
