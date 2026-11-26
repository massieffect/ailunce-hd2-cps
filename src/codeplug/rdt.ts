// Anytone .rdt codeplug parser (covers the Anytone D878UVII+ and its rebrand, the Radioddity
// GD-AT10G — both report model "D878S" in the header and share the .rdt format).
//
// Reverse-engineered from real codeplugs (Maximus Radioddity.rdt / Maximus Plus.rdt):
//   Header starts "V1294" then model string ("D878S"). CHANNEL records = 80 (0x50) bytes:
//     +0x02  rxFreq  u32 LE, 10 Hz units (462.5625 MHz = 46256250)
//     +0x07  txFreq  u32 LE, 10 Hz units
//     +0x30  name    16 bytes, ASCII, 0x00-terminated
//   DMR/analog flag fields (color code / slot / contact / power / bandwidth / tone) live in
//   +0x0c..+0x2f and are still being mapped — TODO before write-back.
// READ-ONLY for now (channel list). Write-back + other record types (contacts, zones, talkgroups)
// are the next phase; do not ship a write until the full record round-trips 0-diff.

// Channel-record stride differs by model: GD-AT10G ("D878S") = 80 (0x50), D878UVII+ = 84 (0x54).
export const RDT_STRIDES = [0x50, 0x54];
export const RDT_RX_OFF = 0x02;
export const RDT_TX_OFF = 0x07;
export const RDT_NAME_OFF = 0x30;
export const RDT_NAME_LEN = 16;

export interface RdtChannel { num: number; name: string; rxMHz: number; txMHz: number; off: number; }
export interface RdtCodeplug { model: string; radioName: string; channels: RdtChannel[]; }

function u32le10ToMHz(buf: Buffer, off: number): number {
  if (off + 4 > buf.length) return NaN;
  return (buf.readUInt32LE(off) * 10) / 1e6;
}
function validFreq(mhz: number): boolean {
  return (mhz >= 130 && mhz <= 180) || (mhz >= 400 && mhz <= 520);
}
function nameAt(buf: Buffer, off: number): string {
  let s = '';
  for (let i = 0; i < RDT_NAME_LEN; i++) { const c = buf[off + i]; if (c === 0x00) break; if (c >= 0x20 && c < 0x7f) s += String.fromCharCode(c); else return ''; }
  return s;
}

function runLen(buf: Buffer, start: number, stride: number): number {
  let n = 0;
  while (start + n * stride + stride <= buf.length) {
    const rec = start + n * stride;
    if (validFreq(u32le10ToMHz(buf, rec + RDT_RX_OFF)) && nameAt(buf, rec + RDT_NAME_OFF).length > 0) n++;
    else break;
  }
  return n;
}

/** Find the channel table: the (start, stride) giving the longest run of consecutive records
 *  each with a valid freq AND a printable name. Auto-detects stride (GD=80, D878=84). */
function findChannelTable(buf: Buffer): { start: number; stride: number } | null {
  let best: { start: number; stride: number; len: number } | null = null;
  for (let start = 0; start < Math.min(buf.length, 0x1000); start++) {
    for (const stride of RDT_STRIDES) {
      const len = runLen(buf, start, stride);
      if (len >= 3 && (!best || len > best.len)) best = { start, stride, len };
    }
  }
  return best ? { start: best.start, stride: best.stride } : null;
}

export function parseRdt(buf: Buffer): RdtCodeplug {
  const model = (() => { const m = buf.subarray(0, 0x40).toString('latin1'); const hit = m.match(/D878\w?|GD-?AT10G|D578\w?/); return hit ? hit[0] : 'Anytone'; })();
  const radioName = (() => { // the DMR radio name — first printable run after the fixed header region
    const area = buf.subarray(0x30, 0x90).toString('latin1'); const m = area.match(/[A-Za-z0-9 _-]{3,16}/); return m ? m[0].trim() : '';
  })();
  const channels: RdtChannel[] = [];
  const tbl = findChannelTable(buf);
  if (tbl) {
    const { start, stride } = tbl;
    for (let i = 0; start + i * stride + stride <= buf.length; i++) {
      const rec = start + i * stride;
      const rxMHz = u32le10ToMHz(buf, rec + RDT_RX_OFF);
      const name = nameAt(buf, rec + RDT_NAME_OFF);
      if (!validFreq(rxMHz) || !name) break;         // channel table is a contiguous run
      const txRaw = u32le10ToMHz(buf, rec + RDT_TX_OFF);   // some models store 0 = simplex (= rx)
      channels.push({ num: channels.length + 1, name, rxMHz, txMHz: txRaw > 0 ? txRaw : rxMHz, off: rec });
    }
  }
  return { model, radioName, channels };
}
