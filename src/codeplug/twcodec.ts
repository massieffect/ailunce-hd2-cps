// Codec for the RETEVIS Ailunce HD2 V1.10 CPS ".tw" codeplug file — cracked 2026-12-19.
//
// The OEM CPS (VB6) compresses its 1,055,489-byte codeplug image with the module it names
// `modEnDecode_Eliminator`: Marco v/d Berg's public "Comp_Eliminator" algorithm (Planet Source Code,
// "Compression methods v1.04"), in its *_Loop form. This is an independent TypeScript implementation of
// that algorithm; it decodes every OEM-saved .tw to the exact image the OEM wrote, and re-encodes it
// byte-identical to the OEM file.
//
// One elimination pass over a buffer B:
//   c    = the most frequent byte (ties → highest byte value)
//   most = count of c in B
//   out  = [OutPos:3 BE][c:1][most:3 BE][control bytes…][B with every c removed]   (OutPos = 4 + #control)
// Control bytes: 0x00–0x7F = bitmap of the next 7 positions (bit6 first; 1 = c, 0 = next kept byte);
//                0x80|k    = k+7 kept bytes, then one c;   0xFF = 134 kept bytes, no c.
// Loop: repeat while a pass shrinks the data (or most ≥ 1100); the last byte of the file = pass count.

function decompressPass(b: Uint8Array): Uint8Array {
  let filepos = ((b[0] << 16) | (b[1] << 8) | b[2]) + 3;
  const c = b[3];
  const most = (b[4] << 16) | (b[5] << 8) | b[6];
  let inp = 7, cnt = 0;
  const out: number[] = [];
  while (cnt < most) {
    const d = b[inp++];
    if (d & 0x80) {
      const n = (d & 0x7f) + 7;
      for (let k = 0; k < n; k++) out.push(b[filepos + k]);
      filepos += n;
      if (n !== 134) { out.push(c); cnt++; }
    } else {
      for (let x = 6; x >= 0; x--) {
        if (cnt === most) break;
        if (d & (1 << x)) { out.push(c); cnt++; } else out.push(b[filepos++]);
      }
    }
  }
  const tail = b.subarray(filepos);
  const res = new Uint8Array(out.length + tail.length);
  res.set(out, 0); res.set(tail, out.length);
  return res;
}

/** Decode an OEM .tw file into the CPS's raw codeplug image. */
export function decodeTw(tw: Uint8Array): Uint8Array {
  if (tw.length < 8) throw new Error('not an HD2 V1 .tw file (too short)');
  const passes = tw[tw.length - 1];
  let b: Uint8Array = tw.subarray(0, tw.length - 1);
  for (let i = 0; i < passes; i++) b = decompressPass(b);
  return b;
}

function compressPass(b: Uint8Array): Uint8Array | null {
  const counts = new Uint32Array(256);
  for (let i = 0; i < b.length; i++) counts[b[i]]++;
  let most = 0, c = 0;
  for (let x = 0; x < 256; x++) if (counts[x] >= most) { most = counts[x]; c = x; }
  const ctl: number[] = [c, (most >> 16) & 0xff, (most >> 8) & 0xff, most & 0xff];
  const kept = new Uint8Array(b.length); let kn = 0;
  let fp = 0, cnt = 0, pc = 0, bp = 0;
  while (cnt < most) {
    const v = b[fp];
    if (v === c) {
      if (pc < 7) bp |= 1 << (6 - pc);
      else { ctl.push(((pc - 7) | 128) & 0xff); bp = 0; pc = -1; }
      cnt++;
    } else kept[kn++] = v;
    fp++; pc++;
    if (pc === 7) { if (bp > 0) { ctl.push(bp); bp = 0; pc = 0; } }
    else if (pc === 134) { ctl.push(((pc - 7) | 128) & 0xff); bp = 0; pc = 0; }
  }
  if (bp > 0) ctl.push(bp);
  const rest = b.subarray(fp);
  const outpos = ctl.length;
  const total = 3 + outpos + kn + rest.length;
  if (outpos + kn + rest.length + 1 > b.length - 1 && most < 1100) return null;
  const r = new Uint8Array(total);
  r[0] = (outpos >> 16) & 0xff; r[1] = (outpos >> 8) & 0xff; r[2] = outpos & 0xff;
  r.set(ctl, 3); r.set(kept.subarray(0, kn), 3 + outpos); r.set(rest, 3 + outpos + kn);
  return r;
}

/** Encode a codeplug image into an OEM .tw file (byte-identical to what the OEM CPS writes). */
export function encodeTw(img: Uint8Array): Uint8Array {
  let b: Uint8Array = img; let loops = 0;
  for (;;) { const r = compressPass(b); if (!r) break; b = r; loops++; }
  const out = new Uint8Array(b.length + 1); out.set(b, 0); out[b.length] = loops & 0xff;
  return out;
}
