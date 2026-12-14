// Bundles the Electron app with esbuild.
//   main    -> Node (serial + protocol), electron & serialport kept external
//   preload -> Node (contextBridge), electron external
//   renderer-> browser (pure UI)
import { build } from 'esbuild';
import { cpSync, mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });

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
