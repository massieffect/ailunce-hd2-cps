// Guarantee a COMPLETE ad-hoc signature on macOS. electron-builder with
// CSC_IDENTITY_AUTO_DISCOVERY=false has shipped apps with "Sealed Resources=none"
// (missing CodeResources) → macOS reports the app as "damaged and can't be opened".
// A clean deep ad-hoc re-sign seals the bundle resources so Gatekeeper gives the
// normal "unidentified developer" prompt (right-click → Open) instead of "damaged".
const { execFileSync } = require('node:child_process');
const path = require('node:path');
module.exports = async function afterSign(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  console.log('[afterSign] clean ad-hoc re-sign:', app);
  execFileSync('codesign', ['--remove-signature', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--deep', '--force', '--sign', '-', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
  console.log('[afterSign] signature sealed + verified OK');
};
