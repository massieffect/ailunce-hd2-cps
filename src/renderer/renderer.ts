// Pure UI — talks to the main process via the preload `radio` bridge.
export {}; // make this file a module so the `declare global` below is valid

interface PortInfo { path: string; manufacturer: string; vendorId?: string; productId?: string; }
declare global {
  interface Window {
    radio: {
      listPorts(): Promise<PortInfo[]>;
      connect(path: string): Promise<{ ok: boolean; error?: string }>;
      disconnect(): Promise<{ ok: boolean }>;
      handshake(): Promise<{ ok: boolean; error?: string; sent?: string; received?: string; bytes?: number }>;
    };
  }
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ports = $<HTMLSelectElement>('ports');
const statusEl = $<HTMLSpanElement>('status');
const connectBtn = $<HTMLButtonElement>('connect');
const handshakeBtn = $<HTMLButtonElement>('handshake');
const log = $<HTMLPreElement>('log');

let connected = false;
const write = (s: string) => { log.textContent = s + '\n\n' + log.textContent; };

async function refresh() {
  const list = await window.radio.listPorts();
  ports.innerHTML = '';
  if (!list.length) { ports.innerHTML = '<option>— no ports found —</option>'; return; }
  for (const p of list) {
    const o = document.createElement('option');
    o.value = p.path;
    o.textContent = `${p.path}${p.manufacturer ? ' — ' + p.manufacturer : ''}`;
    ports.appendChild(o);
  }
}

function setStatus(kind: 'ok' | 'bad' | 'idle', text: string) {
  statusEl.className = kind;
  statusEl.textContent = text;
}

$('refresh').onclick = refresh;

connectBtn.onclick = async () => {
  if (connected) {
    await window.radio.disconnect();
    connected = false;
    setStatus('idle', 'not connected');
    connectBtn.textContent = 'Connect';
    handshakeBtn.disabled = true;
    return;
  }
  const path = ports.value;
  if (!path || path.startsWith('—')) return;
  const r = await window.radio.connect(path);
  if (r.ok) {
    connected = true;
    setStatus('ok', 'connected ' + path);
    connectBtn.textContent = 'Disconnect';
    handshakeBtn.disabled = false;
    write('Connected to ' + path + ' @ 115200.');
  } else {
    setStatus('bad', 'connect failed');
    write('Connect error: ' + r.error);
  }
};

handshakeBtn.onclick = async () => {
  write('Sending handshake…');
  const r = await window.radio.handshake();
  if (!r.ok) { write('Handshake error: ' + r.error); return; }
  write(`Handshake sent (${r.sent?.length! / 2} bytes):\n  ${r.sent}\nRadio replied (${r.bytes} bytes):\n  ${r.received || '(nothing — check cable/port/radio powered on)'}`);
};

refresh();
