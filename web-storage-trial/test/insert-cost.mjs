// Where the engine's insert time goes: counts the messages between the engine and its SQLite worker.
// One create() call with N patients against N create() calls with one patient each.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { APP, ROOT, engines, newProfile, patients, persistent, remove, serve } from './lib.mjs';

const N = Number(process.env.N ?? 300);
const ENC = path.join(ROOT, 'build/ohs-encrypted');
for (const f of ['storage.js', 'page.js']) fs.copyFileSync(path.join(ROOT, 'build/site', f), path.join(ENC, f));
const stop = await serve({ e: ENC, u: path.join(ROOT, 'build/ohs-stock') });
const rows = [];

async function measure([encrypted, vfs, one, single]) {
  // Installed below the key handoff, so it sees exactly what the engine sends.
  const log = { on: false, sent: {}, waited: 0, sql: {} };
  const Base = globalThis.Worker;
  let engineWorker;
  globalThis.Worker = class extends Base {
    #at = new Map();
    constructor(...a) {
      super(...a);
      engineWorker ??= this;
      this.addEventListener('message', (e) => {
        const at = this.#at.get(e.data?.id);
        if (at !== undefined && log.on) log.waited += performance.now() - at;
        this.#at.delete(e.data?.id);
      });
    }
    postMessage(m, ...rest) {
      const cmd = m?.data?.cmd;
      if (cmd && log.on) {
        log.sent[cmd] = (log.sent[cmd] ?? 0) + 1;
        if (cmd === 'prepare') log.sql[m.data.sql.trim().split(/\s+/).slice(0, 5).join(' ')] = (log.sql[m.data.sql.trim().split(/\s+/).slice(0, 5).join(' ')] ?? 0) + 1;
      }
      if (cmd && cmd !== 'close') this.#at.set(m.id, performance.now());
      super.postMessage(m, ...rest);
    }
  };
  if (encrypted) {
    await import('./page.js');
    await t.unlock();
    t.S.installKeyHandoff({ keys: t.vault.sqliteKeys, vfs });
  }
  await new Promise((ok) => {
    const s = document.createElement('script');
    Object.assign(s, { src: 'host.js', onload: ok });
    document.head.append(s);
  });
  const e = await globalThis['ohs-host'];
  const ok = (x) => { if (x.startsWith('!')) throw new Error(x); return x; };
  ok(await e.countPatients());
  const run = async (f) => {
    Object.assign(log, { on: true, sent: {}, waited: 0, sql: {} });
    const s = performance.now();
    await f();
    log.on = false;
    return { ms: Math.round(performance.now() - s), waitedForWorkerMs: Math.round(log.waited), messages: { ...log.sent }, sql: { ...log.sql } };
  };
  const out = {
    oneCall: await run(async () => ok(await e.createPatients(one.join('\n')))),
    manyCalls: await run(async () => { for (const p of single) ok(await e.createPatients(p)); }),
  };
  // The cheapest possible request on the same worker: the cost of one message there and back.
  let id = 1e9;
  const ask = (data) => new Promise((done) => {
    const mine = id++;
    const h = (ev) => { if (ev.data?.id === mine) { engineWorker.removeEventListener('message', h); ev.stopImmediatePropagation(); done(ev.data); } };
    engineWorker.addEventListener('message', h);
    engineWorker.postMessage({ id: mine, data });
  });
  const mem = (await ask({ cmd: 'open', fileName: ':memory:' })).data.databaseId;
  const st = (await ask({ cmd: 'prepare', databaseId: mem, sql: 'SELECT 1' })).data.statementId;
  const s = performance.now();
  for (let i = 0; i < 1000; i++) await ask({ cmd: 'step', statementId: st, bindings: [] });
  out.emptyRoundTripMs = +((performance.now() - s) / 1000).toFixed(3);
  return out;
}

for (const engine of engines) {
  for (const [kind, encrypted, vfs, mode, site] of [
    ['encrypted opfs', true, 'opfs', 'iso', 'e'],
    ['encrypted opfs-sahpool', true, 'opfs-sahpool', 'plain', 'e'],
    ['stock opfs', false, 'opfs', 'iso', 'u'],
  ]) {
    const dir = newProfile();
    const ctx = await persistent(engine, dir);
    const page = await ctx.newPage();
    await page.goto(`${APP}/${mode}/${site}/blank.html`);
    const json = (from) => patients(N, from).map((p) => JSON.stringify(p));
    const out = await page.evaluate(measure, [encrypted, vfs, json(0), json(100000)]);
    rows.push({ engine, kind, n: N, load: os.loadavg()[0].toFixed(1), ...out });
    console.log(JSON.stringify(rows.at(-1)));
    await ctx.close();
    remove(dir);
  }
}
stop();
fs.writeFileSync(path.join(ROOT, `test/results/insert-cost-${N}.json`), JSON.stringify(rows, null, 1));
process.exit(0);
