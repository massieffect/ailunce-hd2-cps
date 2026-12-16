// Bundles the Electron app with esbuild.
//   main    -> Node (serial + protocol), electron & serialport kept external
//   preload -> Node (contextBridge), electron external
//   renderer-> browser (pure UI)
import { build } from 'esbuild';
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

mkdirSync('dist', { recursive: true });

// macOS-only native IOKit helper (see native/*.c), for a MOTOTRBO USB device
// that libusb is blind to on macOS:
//   moto_reenum   — USBDeviceReEnumerate to unwedge the full-speed RNDIS link.
// Built universal when both slices compile; falls back to host arch. Skipped off
// macOS and when no compiler is available.
if (process.platform === 'darwin') {
  mkdirSync('dist/native', { recursive: true });
  for (const name of ['moto_reenum']) {
    const src = `native/${name}.c`;
    if (!existsSync(src)) continue;
    const out = `dist/native/${name}`;
    const base = [src, '-framework', 'IOKit', '-framework', 'CoreFoundation', '-O2', '-o', out];
    try {
      try {
        execFileSync('cc', ['-arch', 'arm64', '-arch', 'x86_64', ...base], { stdio: 'pipe' });
      } catch {
        execFileSync('cc', base, { stdio: 'pipe' }); // host arch only (e.g. one SDK slice)
      }
      console.log(`native helper built -> ${out}`);
    } catch (e) {
      console.warn(`WARN: could not build ${src} (MOTOTRBO USB on macOS may not link):`, e.message);
    }
  }
}

const common = { bundle: true, sourcemap: true, logLevel: 'info' };

await build({
  ...common,
  entryPoints: ['src/main/main.ts'],
  outfile: 'dist/main.js',
  platform: 'node',
  format: 'cjs',
  external: ['electron', 'serialport', 'usb'],
});

await build({
  ...common,
  entryPoints: ['src/main/preload.ts'],
  outfile: 'dist/preload.js',
  platform: 'node',
  format: 'cjs',
  external: ['electron'],
});

await build({
  ...common,
  entryPoints: ['src/renderer/renderer.ts'],
  outfile: 'dist/renderer.js',
  platform: 'browser',
  format: 'iife',
});

cpSync('src/renderer/index.html', 'dist/index.html');
console.log('build complete -> dist/');
