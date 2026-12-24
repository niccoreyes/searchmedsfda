// Writes dist/: everything a static site needs to serve.
import { build } from 'esbuild';
import { cpSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
await build({ entryPoints: ['src/index.ts'], bundle: true, minify: true, format: 'esm', target: 'es2022', outfile: 'dist/storage.js' });
await build({ entryPoints: ['ohs-worker/worker.js'], minify: true, format: 'esm', target: 'es2022', outfile: 'dist/worker.js' });
cpSync('vendor/sqlite3mc', 'dist/sqlite3mc', { recursive: true });

// The test site is dist plus a page script that drives it.
rmSync('build/site', { recursive: true, force: true });
cpSync('dist', 'build/site', { recursive: true });
for (const f of ['page.js', 'frame.html']) cpSync('test/' + f, 'build/site/' + f);
