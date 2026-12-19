// Native MOTOTRBO transport for Massi CPS.
//
// A first-gen MOTOTRBO radio (XPR/DP series) exposes its USB "programming cable
// link" as an RNDIS USB-Ethernet adapter: the radio is a DHCP server at
// 192.168.10.1, the host is 192.168.10.2, and the vendor CPS simply opens a TCP
// socket to 192.168.10.1:8002. Windows/Linux ship an RNDIS host driver that makes
// that IP link; macOS does not. So we BECOME the RNDIS host in userspace over
// libusb (node-usb) and run a tiny TCP/IP stack on top. The result is a
// socket-like object (connect/sendAll/recv/close) that the XNL/XCMP layer uses
// unchanged — no Motorola driver, no VM, on any platform.
//
// READ MODEL: node-usb cancels a bulk-IN transfer when its timeout fires, and
// then every later read returns "Cancelled". So we NEVER time a read out — one
// persistent reader issues infinite-timeout IN transfers and feeds a background
// frame handler; all OUT transfers are serialized through a tx chain.
//
// Proven end-to-end on real hardware (XPR 6550).
import { usb as usbHost } from 'usb';
import { reenumerateMototrbo } from './moto_reenum.js';

type CtrlSetup = {
  requestType: 'standard' | 'class' | 'vendor';
  recipient: 'device' | 'interface' | 'endpoint' | 'other';
  request: number; value: number; index: number;
};
interface UsbDev {
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(v: number): Promise<void>;
  claimInterface(n: number): Promise<void>;
  releaseInterface(n: number): Promise<void>;
  detachKernelDriver(n: number): Promise<void>;
  nativeControlTransferIn(setup: CtrlSetup, timeout: number, length: number): Promise<Uint8Array | null>;
  nativeControlTransferOut(setup: CtrlSetup, timeout: number, data?: Uint8Array | null): Promise<number>;
  nativeTransferIn(ep: number, timeout: number, length: number): Promise<Uint8Array | null>;
  nativeTransferOut(ep: number, timeout: number, data: Uint8Array): Promise<number>;
}

const VID = 0x0cad, PID = 0x1020;
// MOTOTRBO portables present the RNDIS programming interface under a few PIDs depending on firmware/variant
// (0x1020 seen on R01.08.x; 0x1021 on older R01.06.x). Try each.
const RNDIS_PIDS = [0x1020, 0x1021];
const COMM_IF = 0, DATA_IF = 1;
const EP_BULK_OUT = 3; // 0x03
const EP_BULK_IN = 2;  // 0x82

const MY_MAC = Buffer.from('020000000002', 'hex');
// Stock addresses. The radio's USB IP is its editable "Radio IP" (OEM CPS, e.g. 192.168.11.1); the radio does NOT answer
// DHCP on this link (verified on an XPR 6550), so connect() ARP-probes the candidate IPs (configured + remembered + stock).
const DEF_MY_IP = Buffer.from([192, 168, 10, 2]);
const DEF_RADIO_IP = Buffer.from([192, 168, 10, 1]);

const u32le = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0, 0); return b; };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const dbg = (...a: any[]) => { if (process.env.MOTO_DEBUG) console.error(...a); };

function ipChecksum(buf: Buffer): number {
  let b = buf;
  if (b.length % 2) b = Buffer.concat([b, Buffer.from([0])]);
  let s = 0;
  for (let i = 0; i < b.length; i += 2) s += b.readUInt16BE(i);
  while (s >> 16) s = (s & 0xffff) + (s >> 16);
  return (~s) & 0xffff;
}

export class MototrboLink {
  private dev!: UsbDev;
  private inbuf: Buffer = Buffer.alloc(0);
  private snd = 0;
  private rcv = 0;
  private sport = 20000 + Math.floor(Math.random() * 40000);
  private radioMac: Buffer | null = null;
  private myIp: Buffer = Buffer.from(DEF_MY_IP);
  private radioIp: Buffer = Buffer.from(DEF_RADIO_IP);
  /** Radio IPs to try, in order (the OEM CPS has an "IP to connect" box; the radio's USB IP = its editable "Radio IP"). */
  private candidates: string[];
  constructor(candidates?: string[], dport = 8002) {
    this.dport = dport;
    const def = [...DEF_RADIO_IP].join('.');
    this.candidates = [...new Set([...(candidates ?? []), def].filter((x) => /^\d+\.\d+\.\d+\.\d+$/.test(x)))];
  }
  /** The radio IP this link connected to (dotted). */
  get radioAddress(): string { return [...this.radioIp].join('.'); }
  private useRadioIp(ip: string) {
    const o = ip.split('.').map(Number);
    this.radioIp = Buffer.from(o);
    const host = o[3] === 254 ? 253 : o[3] + 1;             // our address: next host in the radio's /24 (.1 → .2, the stock pair)
    this.myIp = Buffer.from([o[0], o[1], o[2], host]);
  }
  private reading = false;
  private synAck = false;
  private txChain: Promise<unknown> = Promise.resolve();
  timeout = 8000;
  private dport: number;


  // ---- control channel (RNDIS) ----
  private ctrlSetup(request: number): CtrlSetup {
    return { requestType: 'class', recipient: 'interface', request, value: 0, index: COMM_IF };
  }
  private async sendEncap(msg: Buffer) { await this.dev.nativeControlTransferOut(this.ctrlSetup(0x00), 1500, msg); }
  private async getEncap(len = 1025): Promise<Buffer> {
    const r = await this.dev.nativeControlTransferIn(this.ctrlSetup(0x01), 1500, len);
    return r ? Buffer.from(r) : Buffer.alloc(0);
  }

  // ---- serialized bulk OUT (one in flight at a time) ----
  private txFrame(eth: Buffer): Promise<unknown> {
    const hdr = Buffer.alloc(44);
    hdr.writeUInt32LE(1, 0); hdr.writeUInt32LE(44 + eth.length, 4);
    hdr.writeUInt32LE(36, 8); hdr.writeUInt32LE(eth.length, 12);
    const pkt = Buffer.concat([hdr, eth]);
    const p = this.txChain.then(() => this.dev.nativeTransferOut(EP_BULK_OUT, 2000, pkt));
    this.txChain = p.catch(() => {});
    return p;
  }

  // ---- persistent reader: infinite-timeout IN transfers, never cancelled ----
  private async readerLoop() {
    while (this.reading) {
      let r: Uint8Array | null = null;
      try { r = await this.dev.nativeTransferIn(EP_BULK_IN, 0, 8192); }
      catch { if (!this.reading) break; await sleep(5); continue; }
      if (!r || r.length === 0) continue;
      const raw = Buffer.from(r);
      let off = 0;
      while (off + 16 <= raw.length) {
        const mt = raw.readUInt32LE(off), ml = raw.readUInt32LE(off + 4);
        const doff = raw.readUInt32LE(off + 8), dlen = raw.readUInt32LE(off + 12);
        if (ml <= 0 || off + ml > raw.length) break;
        if (mt === 1) this.handleEth(raw.subarray(off + 8 + doff, off + 8 + doff + dlen));
        off += ml;
      }
    }
  }

  private handleEth(e: Buffer) {
    const et = e.length >= 14 ? e.readUInt16BE(12) : 0;
    if (et === 0x0806 && e.length >= 42) {
      const op = e.readUInt16BE(20);
      if (op === 2) { if (!this.radioMac) this.radioMac = Buffer.from(e.subarray(22, 28)); return; }
      if (op === 1 && e.subarray(38, 42).equals(this.myIp)) { // ARP for us -> reply
        const sndMac = e.subarray(6, 12), sip = e.subarray(28, 32);
        const rep = Buffer.concat([Buffer.from([0, 1, 0x08, 0x00, 6, 4, 0, 2]), MY_MAC, this.myIp, sndMac, sip]);
        void this.txFrame(Buffer.concat([sndMac, MY_MAC, Buffer.from([0x08, 0x06]), rep]));
      }
      return;
    }
    if (et !== 0x0800) return;
    const ip = e.subarray(14), ihl = (ip[0] & 0xf) * 4;
    if (ip[9] !== 6) return;
    const tot = ip.readUInt16BE(2), tcp = ip.subarray(ihl, tot);
    if (tcp.length < 20) return;
    const seq = tcp.readUInt32BE(4), dof = (tcp[12] >> 4) * 4, flags = tcp[13];
    const pl = tcp.subarray(dof);
    dbg(`  [rx] flags=0x${flags.toString(16)} seq=${seq} paylen=${pl.length} (rcv=${this.rcv})`);
    if ((flags & 0x12) === 0x12 && !this.synAck) { // SYN-ACK
      this.rcv = (seq + 1) >>> 0; this.synAck = true;
      void this.sendIpTcp(0x10, this.snd, this.rcv);
      return;
    }
    if (pl.length && seq === this.rcv) {
      this.inbuf = Buffer.concat([this.inbuf, Buffer.from(pl)]);
      this.rcv = (this.rcv + pl.length) >>> 0;
      void this.sendIpTcp(0x10, this.snd, this.rcv); // ACK data
    }
    if (flags & 0x01) this.rcv = (this.rcv + 1) >>> 0; // FIN
  }

  private sendIpTcp(flags: number, seq: number, ack: number, payload = Buffer.alloc(0)) {
    const tcp = Buffer.alloc(20 + payload.length);
    tcp.writeUInt16BE(this.sport, 0); tcp.writeUInt16BE(this.dport, 2);
    tcp.writeUInt32BE(seq >>> 0, 4); tcp.writeUInt32BE(ack >>> 0, 8);
    tcp.writeUInt8(5 << 4, 12); tcp.writeUInt8(flags, 13); tcp.writeUInt16BE(0xffff, 14);
    payload.copy(tcp, 20);
    const ph = Buffer.concat([this.myIp, this.radioIp, Buffer.from([0, 6, (tcp.length >> 8) & 0xff, tcp.length & 0xff])]);
    tcp.writeUInt16BE(ipChecksum(Buffer.concat([ph, tcp])), 16);
    const ip = Buffer.alloc(20);
    ip.writeUInt8(0x45, 0); ip.writeUInt16BE(20 + tcp.length, 2);
    ip.writeUInt16BE(Math.floor(Math.random() * 65535), 4); ip.writeUInt16BE(0x4000, 6);
    ip.writeUInt8(64, 8); ip.writeUInt8(6, 9); this.myIp.copy(ip, 12); this.radioIp.copy(ip, 16);
    ip.writeUInt16BE(ipChecksum(ip), 10);
    return this.txFrame(Buffer.concat([this.radioMac!, MY_MAC, Buffer.from([0x08, 0x00]), ip, tcp]));
  }

  // ---- RNDIS bring-up ----
  private async rndisUp() {
    // HALT first: clears stale TCP/XNL state on the radio so it greets cleanly.
    try { await this.sendEncap(Buffer.concat([u32le(0x03), u32le(12), u32le(99)])); await sleep(1200); } catch { /* */ }
    await this.sendEncap(Buffer.concat([u32le(0x02), u32le(24), u32le(1), u32le(1), u32le(0), u32le(0x4000)]));
    await sleep(50); await this.getEncap();
    const d = u32le(0x2f);
    await this.sendEncap(Buffer.concat([u32le(0x05), u32le(28 + d.length), u32le(2), u32le(0x0001010e), u32le(d.length), u32le(20), u32le(0), d]));
    await sleep(50); await this.getEncap();
    await sleep(4000); // radio network/DHCP needs a few seconds after (re)init
  }

  // ---- public, socket-like API ----
  async connect() {
    // macOS: unwedge an older full-speed radio stuck pre-configuration before we
    // try to open it (no-op otherwise). See moto_reenum.ts / native/moto_reenum.c.
    await reenumerateMototrbo(dbg);
    let d: UsbDev | null = null;
    for (let i = 0; i < 6 && !d; i++) {
      for (const pid of RNDIS_PIDS) {
        d = (await (usbHost as any).findDeviceByIds(VID, pid)) as UsbDev | null;
        if (d) break;
      }
      if (!d) await sleep(800);
    }
    if (!d) throw new Error(`MOTOTRBO radio not found on USB (VID ${VID.toString(16)} PID ${RNDIS_PIDS.map((p) => p.toString(16)).join('/')})`);
    this.dev = d;
    await this.dev.open();
    try { await this.dev.selectConfiguration(1); } catch { /* already */ }
    for (const i of [COMM_IF, DATA_IF]) {
      try { await this.dev.detachKernelDriver(i); } catch { /* macOS: none */ }
      try { await this.dev.claimInterface(i); } catch { /* */ }
    }
    await this.rndisUp();
    this.reading = true;
    void this.readerLoop();                // start the persistent reader
    // ARP each candidate radio IP until one answers (first candidate gets the long window, the rest a short one).
    for (let ci = 0; ci < this.candidates.length && !this.radioMac; ci++) {
      this.useRadioIp(this.candidates[ci]);
      const arp = Buffer.concat([Buffer.from([0, 1, 0x08, 0x00, 6, 4, 0, 1]), MY_MAC, this.myIp, Buffer.alloc(6), this.radioIp]);
      const arpFrame = Buffer.concat([Buffer.alloc(6, 0xff), MY_MAC, Buffer.from([0x08, 0x06]), arp]);
      const aT = Date.now(); const win = ci === 0 ? 8000 : 3000;
      while (!this.radioMac && Date.now() - aT < win) { await this.txFrame(arpFrame); await sleep(400); }
      dbg(`  [arp] ${this.candidates[ci]}: ${this.radioMac ? 'answered' : 'no answer'}`);
    }
    if (!this.radioMac) throw new Error(`radio did not answer at ${this.candidates.join(' / ')} — set Setting ▸ Radio IP to connect to the radio's Radio IP`);
    // TCP handshake
    const isn = Math.floor(Math.random() * 0x7fffffff);
    this.snd = (isn + 1) >>> 0;
    await this.sendIpTcp(0x02, isn, 0); // SYN
    const hT = Date.now();
    while (!this.synAck && Date.now() - hT < 4000) await sleep(20);
    if (!this.synAck) throw new Error('no SYN-ACK from radio');
    await sleep(800); // absorb the master-status greeting
  }

  async sendAll(data: Buffer) {
    for (let i = 0; i < data.length; i += 1400) {
      const seg = data.subarray(i, i + 1400);
      await this.sendIpTcp(0x18, this.snd, this.rcv, Buffer.from(seg)); // PSH|ACK
      this.snd = (this.snd + seg.length) >>> 0;
    }
  }

  async recv(n: number): Promise<Buffer> {
    const t = Date.now();
    while (this.inbuf.length < n) {
      if (Date.now() - t > this.timeout) throw new Error('timeout');
      await sleep(5); // reader fills inbuf in the background
    }
    const out = Buffer.from(this.inbuf.subarray(0, n));
    this.inbuf = Buffer.from(this.inbuf.subarray(n));
    return out;
  }

  async close() {
    this.reading = false;
    try { await this.sendIpTcp(0x11, this.snd, this.rcv); } catch { /* */ } // FIN|ACK
    try { await this.dev.releaseInterface(COMM_IF); } catch { /* */ }
    try { await this.dev.releaseInterface(DATA_IF); } catch { /* */ }
    try { await this.dev.close(); } catch { /* */ }
  }
}
