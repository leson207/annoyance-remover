import { watch } from 'node:fs';
import { cp, rm } from 'node:fs/promises';
import * as esbuild from 'esbuild';

const options: esbuild.BuildOptions = {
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

const copyStatic = () => cp('static', 'dist', { recursive: true });

await rm('dist', { recursive: true, force: true });
await copyStatic();

if (process.argv.includes('--watch')) {
  await (await esbuild.context(options)).watch();
  // esbuild only follows the scripts; the manifest, styles and icons are ours to keep in sync.
  watch('static', { recursive: true }, () => void copyStatic().catch(console.error));
} else await esbuild.build(options);
