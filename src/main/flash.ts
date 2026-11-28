// HD2 firmware flasher — drives the on-radio IAP bootloader (text menu + YMODEM-1K).
// Read-first + adaptive: it reads the live menu, finds the "download" option, and aborts
// cleanly (never sends garbage) if anything doesn't match what we expect.
import type { SerialPort } from 'serialport';

export type FlashProgress = (phase: string, done: number, total: number) => void;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// CRC-16/CCITT-FALSE (XMODEM/YMODEM): poly 0x1021, init 0x0000.
function crc16(data: Buffer): number {
  let crc = 0;
  for (const b of data) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc & 0xffff;
}

const SOH = 0x01, STX = 0x02, EOT = 0x04, ACK = 0x06, NAK = 0x15, CAN = 0x18, C = 0x43;

function frameBlock(blockNum: number, data: Buffer): Buffer {
  const is1k = data.length === 1024;
  const out = Buffer.alloc(3 + data.length + 2);
  out[0] = is1k ? STX : SOH;
  out[1] = blockNum & 0xff;
  out[2] = (255 - blockNum) & 0xff;
  data.copy(out, 3);
  const crc = crc16(data);
  out[out.length - 2] = (crc >> 8) & 0xff;
  out[out.length - 1] = crc & 0xff;
  return out;
}

function headerBlock(name: string, size: number): Buffer {
  const payload = Buffer.alloc(128, 0); // YMODEM block 0 is 128 bytes
  const s = Buffer.from(`${name}\0${size}\0`, 'latin1');
  s.copy(payload, 0, 0, Math.min(s.length, 128));
  return frameBlock(0, payload);
}
const nullHeaderBlock = () => frameBlock(0, Buffer.alloc(128, 0));

function parseMenuOptions(menu: string): { n: string; label: string }[] {
  const text = menu.replace(/[^\x20-\x7e\r\n]/g, ' ');
  const opts: { n: string; label: string }[] = [];
  // Format A: "1 - Download image…" / "1: Flash" / "1) …"  (number first)
  const reA = /(\d)\s*[-.:)\]]\s*([^\r\n]*)/g;
  let m: RegExpExecArray | null;
  while ((m = reA.exec(text))) opts.push({ n: m[1], label: m[2] });
  // Format B (HD2 IAP v1.0.03): "Through UART Download Image To the MCU CHIP Flash --------- 1"  (number last, after a dash/dot run)
  const reB = /([A-Za-z][A-Za-z0-9 _/]*?)[ .\-]{3,}(\d+)/g;
  while ((m = reB.exec(text))) opts.push({ n: m[2], label: m[1] });
  return opts;
}
/** Find which menu number downloads firmware to flash. Returns the digit as a string, or null. */
export function parseDownloadOption(menu: string): string | null {
  const isDownload = (s: string) => /(download|internal flash|flash the|to the mcu|mcu chip flash|update|write)/.test(s.toLowerCase());
  return parseMenuOptions(menu).find((o) => isDownload(o.label))?.n ?? null;
}
/** Find which menu number executes/boots the newly-flashed program ("4" on the HD2 IAP). */
export function parseExecuteOption(menu: string): string | null {
  const isExec = (s: string) => /(execute|run|boot|start).{0,20}(program|app|firmware)|execute the new/.test(s.toLowerCase());
  return parseMenuOptions(menu).find((o) => isExec(o.label))?.n ?? null;
}

/** Collector that lets us await specific reply bytes. */
class RxBuf {
  private data: number[] = [];
  push(d: Buffer) { for (const b of d) this.data.push(b); }
  clear() { this.data.length = 0; }
  text() { return Buffer.from(this.data).toString('latin1'); }
  async waitFor(targets: number[], timeoutMs: number): Promise<number | null> {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      for (let i = 0; i < this.data.length; i++) if (targets.includes(this.data[i])) { const v = this.data[i]; this.data.splice(0, i + 1); return v; }
      await sleep(15);
    }
    return null;
  }
}

async function sendBlock(port: SerialPort, rx: RxBuf, block: Buffer, label: string, log: string[]): Promise<void> {
  for (let attempt = 1; attempt <= 6; attempt++) {
    port.write(block);
    const r = await rx.waitFor([ACK, NAK, CAN], 4000);
    if (r === ACK) return;
    if (r === CAN) throw new Error(`bootloader cancelled during ${label}`);
    log.push(`${label}: ${r === NAK ? 'NAK' : 'timeout'}, retry ${attempt}`);
  }
  throw new Error(`no ACK for ${label} after 6 tries — aborting (radio not written past this point)`);
}

export interface FlashResult { ok: boolean; log: string[]; error?: string; }

/**
 * Flash `firmware` to a radio already in IAP/DFU mode on an open port.
 * Reads the menu, selects download, and YMODEM-1K transfers. Aborts cleanly on mismatch.
 */
export async function flashFirmware(port: SerialPort, firmware: Buffer, progress: FlashProgress, forceOption?: string): Promise<FlashResult> {
  const log: string[] = [];
  const rx = new RxBuf();
  const onData = (d: Buffer) => rx.push(d);
  port.on('data', onData);
  try {
    // 1) Knock the bootloader until it prints its menu.
    const UPDATE = Buffer.from('557064617465', 'hex'); // "Update"
    progress('Waking bootloader', 0, 1);
    for (let i = 0; i < 200; i++) { port.write(UPDATE); await sleep(10); if (rx.text().length > 60) break; }
    await sleep(400);
    const menu = rx.text();
    log.push('menu: ' + menu.replace(/[^\x20-\x7e]/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, 300));
    if (!/menu|flash|download|\b1\b.*\b2\b|IAP/i.test(menu)) {
      return { ok: false, log, error: 'No bootloader menu — is the radio in DFU (power off, hold PTT+PF1, power on)?' };
    }

    // 2) Pick the download + execute options (from the live menu, or an override).
    const opt = forceOption ?? parseDownloadOption(menu);
    const execOpt = parseExecuteOption(menu); // "4" on the HD2 IAP — sent after the transfer to boot the new firmware
    if (!opt) return { ok: false, log, error: 'Could not identify the download option in the menu. Paste the menu to Claude.' };
    log.push('download option = ' + opt + (execOpt ? `, execute option = ${execOpt}` : ''));
    rx.clear();
    port.write(Buffer.from(opt + '\r', 'ascii')); // the IAP expects the digit; CR is harmless if ignored

    // 3) Wait for the receiver to request a CRC transfer ('C').
    progress('Starting transfer', 0, 1);
    const c1 = await rx.waitFor([C], 6000);
    if (c1 === null) {
      // Surface whatever the bootloader actually said (e.g. an "Invalid Number" or a "1 or 2" sub-prompt)
      // so we can adapt, rather than guessing. Nothing has been written at this point.
      const reply = rx.text().replace(/[^\x20-\x7e]/g, ' ').replace(/ {2,}/g, ' ').trim().slice(-200);
      sendCancel(port);
      return { ok: false, log, error: `bootloader never requested the file ('C') after sending "${opt}". Nothing was written. Its reply: «${reply}». Paste this to Claude.` };
    }

    // 4) YMODEM header block (filename + size), then data blocks.
    await sendBlock(port, rx, headerBlock('firmware.bin', firmware.length), 'header', log);
    const c2 = await rx.waitFor([C], 6000);
    if (c2 === null) { sendCancel(port); return { ok: false, log, error: 'bootloader did not start data phase after header' }; }

    const total = Math.ceil(firmware.length / 1024);
    for (let i = 0; i < total; i++) {
      const data = Buffer.alloc(1024, 0x1a); // pad final block with CPMEOF
      firmware.subarray(i * 1024, i * 1024 + 1024).copy(data);
      await sendBlock(port, rx, frameBlock(i + 1, data), `block ${i + 1}/${total}`, log);
      progress('Flashing', i + 1, total);
    }

    // 5) EOT (receiver NAKs the first, ACKs the second), then the final null block.
    port.write(Buffer.from([EOT]));
    let e = await rx.waitFor([ACK, NAK], 4000);
    if (e === NAK) { port.write(Buffer.from([EOT])); e = await rx.waitFor([ACK], 4000); }
    await rx.waitFor([C], 3000); // some bootloaders send C before the batch-end block
    await sendBlock(port, rx, nullHeaderBlock(), 'end-of-batch', log);

    // 6) Boot the newly-flashed program ("Execute The New Program" = 4 on the HD2 IAP). Without this the
    //    radio stays in the bootloader. We send it best-effort — the transfer is already complete.
    if (execOpt) {
      await sleep(300);
      rx.clear();
      port.write(Buffer.from(execOpt + '\r', 'ascii'));
      log.push('sent execute option ' + execOpt);
    }

    progress('Done', total, total);
    log.push('flash complete');
    return { ok: true, log };
  } catch (e: any) {
    sendCancel(port);
    return { ok: false, log, error: String(e?.message ?? e) };
  } finally {
    port.off('data', onData);
  }
}

function sendCancel(port: SerialPort) {
  try { port.write(Buffer.from([CAN, CAN, CAN, CAN, CAN, 0x08, 0x08, 0x08])); } catch { /* ignore */ }
}
