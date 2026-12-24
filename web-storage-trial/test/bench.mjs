// Speed and size: encrypted SQLite, the same SQLite without encryption, and IndexedDB with and without AES-GCM.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { APP, MARK, ROOT, assert, engines, newProfile, patients, persistent, remove, serve } from './lib.mjs';

const SITE = path.join(ROOT, 'build/site');
const ENC = path.join(ROOT, 'build/ohs-encrypted');
const STOCK = path.join(ROOT, 'build/ohs-stock');
const ROUNDS = Number(process.env.ROUNDS ?? 3);
const SIZES = (process.env.SIZES ?? '1000,10000').split(',').map(Number);

// The same worker with the cipher taken out. Test only; never copied to dist.
let plain = fs.readFileSync(path.join(ROOT, 'ohs-worker/worker.js'), 'utf8');
for (const [from, to] of [
  ['const rc = capi.sqlite3_key(db, text, text.length);', 'const rc = 0;'],
  ["vfsName = 'multipleciphers-' + inner;", 'vfsName = inner;'],
]) {
  assert(plain.includes(from), 'the worker changed: update the benchmark');
  plain = plain.replace(from, to);
}
fs.writeFileSync(path.join(SITE, 'plain-worker.js'), plain);
for (const f of ['storage.js', 'page.js']) fs.copyFileSync(path.join(SITE, f), path.join(ENC, f));

const stop = await serve({ s: SITE, e: ENC, u: STOCK });
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const results = [];

/** Runs in the page. Times are in milliseconds. */
async function measureStore([kind, data, mark]) {
  const { S } = t;
  const time = async (f) => {
    const s = performance.now();
    const v = await f();
    return [performance.now() - s, v];
  };
  let open;
  if (kind === 'idb-plain') {
    open = async () => {
      const db = await new Promise((ok, no) => {
        const r = indexedDB.open('plain', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('p', { keyPath: 'id' });
        r.onsuccess = () => ok(r.result);
        r.onerror = no;
      });
      const wait = (r) => new Promise((ok, no) => ((r.onsuccess = () => ok(r.result)), (r.onerror = no)));
      return {
        put: (...rs) => new Promise((ok, no) => {
          const x = db.transaction('p', 'readwrite');
          rs.forEach((r) => x.objectStore('p').put(r));
          x.oncomplete = ok;
          x.onabort = no;
        }),
        get: (_t, id) => wait(db.transaction('p').objectStore('p').get(id)),
        search: async (_t, q) => (await wait(db.transaction('p').objectStore('p').getAll()))
          .filter((r) => (' ' + [r.name[0].family, ...r.name[0].given].join(' ').toLowerCase()).includes(' ' + q.name.toLowerCase())),
        close: async () => db.close(),
      };
    };
  } else {
    const vault = await S.Vault.open('bench-' + kind);
    if (vault.state === 'empty') await vault.create('correct horse battery');
    const [backend, variant] = kind.split('/');
    const workerUrl = new URL(variant === 'plain' ? 'plain-worker.js' : 'worker.js', location.href);
    open = () => S.openStore({ vault, backend, workerUrl });
  }
  let store = await open();
  const out = {};
  [out.insert] = await time(async () => {
    for (let i = 0; i < data.length; i += 500) await store.put(...data.slice(i, i + 500));
  });
  await store.close();
  [out.open, store] = await time(open);
  [out.get] = await time(async () => {
    for (let i = 0; i < 200; i++) if (!(await store.get('Patient', 'synthetic-' + ((i * 37) % data.length)))) throw new Error('missing');
  });
  out.get /= 200;
  let hits;
  [out.search, hits] = await time(() => store.search('Patient', { name: mark + '0004' }));
  if (hits.length !== 10) throw new Error('search found ' + hits.length);
  await store.close();
  return out;
}

async function measureEngine([data, mark, encrypted]) {
  const time = async (f) => {
    const s = performance.now();
    await f();
    return performance.now() - s;
  };
  if (encrypted) {
    await import('./page.js');
    await t.unlock();
    t.S.installKeyHandoff({ keys: t.vault.sqliteKeys });
  }
  await new Promise((ok) => {
    const s = document.createElement('script');
    Object.assign(s, { src: 'host.js', onload: ok });
    document.head.append(s);
  });
  const e = await globalThis['ohs-host'];
  const ok = (x) => { if (x.startsWith('!')) throw new Error(x); return x; };
  const out = {};
  out.open = await time(async () => ok(await e.countPatients()));
  out.insert = await time(async () => {
    for (let i = 0; i < data.length; i += 500) ok(await e.createPatients(data.slice(i, i + 500).map((p) => JSON.stringify(p)).join('\n')));
  });
  out.get = (await time(async () => {
    for (let i = 0; i < 200; i++) ok(await e.getPatient('synthetic-' + ((i * 37) % data.length)));
  })) / 200;
  out.search = await time(async () => {
    if (ok(await e.searchPatients('family', mark + '0004')).split(',').length !== 10) throw new Error('search');
  });
  return out;
}

const kinds = ['opfs/encrypted', 'opfs/plain', 'opfs-sahpool/encrypted', 'opfs-sahpool/plain', 'idb/encrypted', 'idb-plain', 'engine/encrypted', 'engine/plain'];
for (const engine of engines) {
  for (const n of SIZES) {
    const samples = Object.fromEntries(kinds.map((k) => [k, []]));
    for (let round = 0; round < ROUNDS; round++) {
      // Rotate the order, so that a busy moment on the machine does not always hit the same one.
      for (const kind of [...kinds.slice(round), ...kinds.slice(0, round)]) {
        if (kind.startsWith('engine') && n > 1000 && round > 0) continue; // minutes per run
        const dir = newProfile();
        const ctx = await persistent(engine, dir);
        try {
          const page = await ctx.newPage();
          if (kind.startsWith('engine')) {
            const enc = kind === 'engine/encrypted';
            await page.goto(`${APP}/iso/${enc ? 'e' : 'u'}/blank.html`);
            samples[kind].push(await page.evaluate(measureEngine, [patients(n), MARK, enc]));
          } else {
            await page.goto(`${APP}/iso/s/blank.html`);
            await page.evaluate(() => import('./page.js'));
            samples[kind].push(await page.evaluate(measureStore, [kind, patients(n), MARK]));
          }
        } catch (e) {
          console.log('ERROR', engine, n, kind, String(e.message).split('\n')[0]);
        }
        await ctx.close();
        remove(dir);
      }
    }
    for (const kind of kinds) {
      const s = samples[kind];
      if (!s.length) continue;
      const row = { engine, n, kind, runs: s.length };
      for (const m of ['open', 'insert', 'get', 'search']) row[m] = +median(s.map((x) => x[m])).toFixed(m === 'get' ? 2 : 0);
      results.push(row);
      console.log(JSON.stringify(row));
    }
  }
}
stop();

const size = (...files) => {
  const list = files.map((f) => fs.readFileSync(f));
  const kb = (f) => +(list.reduce((a, b) => a + f(b).length, 0) / 1000).toFixed(0);
  return { raw: kb((b) => b), gzip: kb((b) => zlib.gzipSync(b, { level: 9 })), brotli: kb((b) => zlib.brotliCompressSync(b)) };
};
const mc = ['sqlite3.mjs', 'sqlite3.wasm', 'sqlite3-opfs-async-proxy.js'].map((f) => path.join(ROOT, 'dist/sqlite3mc', f));
const stockFiles = fs.readdirSync(STOCK).filter((f) => /^\d+\.js$|\.wasm$/.test(f)).map((f) => path.join(STOCK, f)).filter((f) => fs.statSync(f).size < 2e6);
const sizes = {
  'TypeScript module (storage.js)': size(path.join(ROOT, 'dist/storage.js')),
  'encrypted SQLite (worker + library)': size(path.join(ROOT, 'dist/worker.js'), ...mc),
  'stock SQLite in the engine (worker + library)': size(...stockFiles),
};
console.log(sizes);
const load = os.loadavg().map((x) => +x.toFixed(1));
fs.mkdirSync(path.join(ROOT, 'test/results'), { recursive: true });
fs.writeFileSync(path.join(ROOT, `test/results/bench.json`), JSON.stringify({ cpu: os.cpus()[0].model, load, rounds: ROUNDS, results, sizes }, null, 1));
process.exit();
