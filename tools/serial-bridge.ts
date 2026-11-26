// Serial capture bridge (CLIENT): connects to the VM's TCP-server serial, bridges to the real radio, logs all bytes.
// UTM: Serial device Mode = "TCP Server Connection", port 7777 (VM listens on host 127.0.0.1:7777).
import { SerialPort } from 'serialport';
import * as net from 'net';
import * as fs from 'fs';
import * as path from 'path';

const RADIO = process.env.RADIO_PORT || '/dev/cu.usbserial-210';
const BAUD = Number(process.env.RADIO_BAUD || 120000);
const TCP_PORT = Number(process.env.BRIDGE_PORT || 7777);
const LOG = path.join(__dirname, 'capture.log');
const log = fs.createWriteStream(LOG, { flags: 'a' });
function stamp(dir: string, buf: Buffer) {
  const t = new Date().toISOString().slice(11, 23);
  const hex = [...buf].map((b) => b.toString(16).padStart(2, '0')).join(' ');
  const asc = [...buf].map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
  const line = `${t} ${dir} [${buf.length}] ${hex}   |${asc}|`;
  log.write(line + '\n'); console.log(line);
}
const radio = new SerialPort({ path: RADIO, baudRate: BAUD, dataBits: 8, parity: 'none', stopBits: 1, rtscts: false, autoOpen: false });
let sock: net.Socket | null = null;
radio.on('data', (d: Buffer) => { stamp('RADIO2PC', d); if (sock) sock.write(d); });
radio.open((err) => {
  if (err) { console.error('RADIO OPEN FAIL:', err.message); process.exit(1); }
  radio.set({ dtr: true, rts: true }, () => {});
  console.log(`[bridge] radio ${RADIO} @ ${BAUD}, DTR/RTS high.`);
  connect();
});
function connect() {
  const s = net.connect(TCP_PORT, '127.0.0.1');
  s.setNoDelay(true);
  s.on('connect', () => { sock = s; console.log('[bridge] connected to VM serial :' + TCP_PORT); });
  s.on('data', (d: Buffer) => { stamp('PC2RADIO', d); radio.write(d); });
  s.on('close', () => { sock = null; console.log('[bridge] VM serial closed; retrying in 1s'); setTimeout(connect, 1000); });
  s.on('error', () => { /* retry via close */ });
}
