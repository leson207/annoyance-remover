import { cp, rm } from 'node:fs/promises';
import * as esbuild from 'esbuild';

/** @type {import('esbuild').BuildOptions} */
const options = {
  entryPoints: {
    facebook: 'src/sites/facebook/page.ts',
    bridge: 'src/extension/bridge.ts',
    background: 'src/extension/background.ts',
    popup: 'src/extension/popup.ts',
  },
  outdir: 'dist',
  bundle: true,
  // IIFE keeps every name private: page-world scripts must not leak globals.
  format: 'iife',
  target: 'chrome111',
  logLevel: 'info',
};

await rm('dist', { recursive: true, force: true });
await cp('static', 'dist', { recursive: true });

if (process.argv.includes('--watch')) await (await esbuild.context(options)).watch();
else await esbuild.build(options);
