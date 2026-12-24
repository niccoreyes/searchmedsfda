// The real OHS Kotlin FHIR engine (dev.ohs.fhir:fhir-engine, wasmJs) on top of the encrypted worker.
import fs from 'node:fs';
import path from 'node:path';
import { APP, MARK, ROOT, assert, engines, eq, newProfile, patient, patients, persistent, rejects, remove, reporter, scan, serve } from './lib.mjs';

const ENC = path.join(ROOT, 'build/ohs-encrypted');
const STOCK = path.join(ROOT, 'build/ohs-stock');
for (const f of ['storage.js', 'page.js']) fs.copyFileSync(path.join(ROOT, 'build/site', f), path.join(ENC, f));
const { rows, check } = reporter();
const stop = await serve({ e: ENC, u: STOCK });
const P1 = 'correct horse battery';
const DB = 'resources.db'; // the engine's own file name

/** Opens the page, unlocks, then starts the engine. The engine code itself is not told about any of this. */
async function start(page, { mode = 'iso', dir = 'e', pass = P1, vfs = 'opfs', handoff = true, wrongKey = false } = {}) {
  await page.goto(`${APP}/${mode}/${dir}/blank.html`);
  await page.evaluate(async ([handoff, pass, vfs, wrongKey]) => {
    if (handoff) {
      await import('./page.js');
      if (pass) await t.unlock(pass);
      else t.vault = await t.S.Vault.open();
      t.handoff = t.S.installKeyHandoff({ keys: wrongKey ? async () => [crypto.getRandomValues(new Uint8Array(32))] : t.vault.sqliteKeys, vfs });
    }
    await new Promise((ok, no) => {
      const s = document.createElement('script');
      Object.assign(s, { src: 'host.js', onload: ok, onerror: no });
      document.head.append(s);
    });
    const host = await globalThis['ohs-host'];
    window.engine = new Proxy({}, {
      get: (_, name) => async (...args) => {
        const out = await host[name](...args);
        if (out.startsWith('!')) throw new Error(out.slice(1));
        return out;
      },
    });
  }, [handoff, pass, vfs, wrongKey]);
}
const lines = (list) => list.map((p) => JSON.stringify(p)).join('\n');
const count = (page) => page.evaluate(() => engine.countPatients()).then(Number);

for (const engine of engines) {
  for (const [vfs, mode] of [['opfs', 'iso'], ['opfs-sahpool', 'plain']]) {
    const area = `engine/${vfs}`;
    const dir = newProfile();
    let ctx = await persistent(engine, dir);
    let page = await ctx.newPage();
    const secrets = [];

    await check(engine, area, 'create, read, search, update, delete', async () => {
      await start(page, { vfs, mode });
      eq(await page.evaluate((x) => engine.createPatients(x), lines(patients(300))), '300');
      eq(await count(page), 300);
      const got = JSON.parse(await page.evaluate(() => engine.getPatient('synthetic-7')));
      eq([got.name[0].family, got.birthDate], [patient(7).name[0].family, patient(7).birthDate]);
      eq(await page.evaluate((m) => engine.searchPatients('family', m + '00042'), MARK), 'synthetic-42');
      got.name[0].family = 'Changedname';
      await page.evaluate((x) => engine.updatePatient(x), JSON.stringify(got));
      eq(await page.evaluate(() => engine.searchPatients('family', 'Changedname')), 'synthetic-7');
      eq(await page.evaluate((m) => engine.searchPatients('family', m + '00007'), MARK), '');
      await page.evaluate(() => engine.deletePatient('synthetic-8'));
      eq(await count(page), 299);
      const info = await page.evaluate(async () => (await t.handoff.channel).info());
      secrets.push(...(await page.evaluate(async () => (await t.vault.sqliteKeys()).map((k) => [...k]))).map((k) => Buffer.from(k)));
      return { cipher: info.open[0].cipherName, vfs: info.vfs, connections: info.open.map((o) => `${o.fileName} journal=${o.journalMode}`) };
    });

    await check(engine, area, 'data survives a page reload and a browser restart', async () => {
      await start(page, { vfs, mode });
      eq(await count(page), 299, 'after reload');
      await ctx.close();
      ctx = await persistent(engine, dir);
      page = await ctx.newPage();
      await start(page, { vfs, mode });
      eq(await count(page), 299, 'after restart');
      eq(await page.evaluate(() => engine.searchPatients('family', 'Changedname')), 'synthetic-7');
    });

    await check(engine, area, 'locked: the engine gets an error, then works after unlocking without a reload', async () => {
      await start(page, { vfs, mode, pass: null });
      await rejects(count(page), /23|locked/);
      await page.evaluate((p) => t.unlock(p), P1);
      eq(await count(page), 299);
    });

    await check(engine, area, 'wrong key: the engine gets an error and the data is untouched', async () => {
      await start(page, { vfs, mode, wrongKey: true });
      await rejects(count(page), /26/);
      await start(page, { vfs, mode });
      eq(await count(page), 299);
    });

    await check(engine, area, 'rotate the data key, reload, and keep all data', async () => {
      const before = await page.evaluate(async () => [...(await t.vault.sqliteKeys())[0]].join());
      await page.evaluate(async ([p, db]) => {
        const channel = await t.handoff.channel;
        await t.vault.rotateDataKey(p, async (a, b) => channel.rekey([db], [await a.sqlite(), await b.sqlite()]));
      }, [P1, DB]);
      await start(page, { vfs, mode });
      const after = await page.evaluate(async () => [...(await t.vault.sqliteKeys())[0]].join());
      assert(before !== after, 'the key did not change');
      eq(await count(page), 299);
      eq(await page.evaluate(() => engine.searchPatients('family', 'Changedname')), 'synthetic-7');
    });

    await check(engine, area, 'lock closes the database at once', async () => {
      await page.evaluate(async () => {
        t.vault.lock();
        await (await t.handoff.channel).lock();
      });
      await rejects(count(page), /.+/);
      await start(page, { vfs, mode });
      eq(await count(page), 299);
    });

    await check(engine, area, 'two tabs', async () => {
      const second = await ctx.newPage();
      await start(second, { vfs, mode });
      const seen = await count(second).then(String, (e) => 'refused: ' + String(e.message).split('\n')[0].slice(0, 120));
      if (vfs === 'opfs-sahpool') {
        assert(seen.startsWith('refused'), 'expected a refusal, got ' + seen);
        await second.close();
        return seen;
      }
      eq(seen, '299');
      const add = (p, from) => p.evaluate(async (list) => { for (const x of list) await engine.createPatients(x); }, patients(30, from).map((x) => JSON.stringify(x)));
      const results = await Promise.allSettled([add(page, 5000), add(second, 6000)]);
      const errors = results.filter((r) => r.status === 'rejected').map((r) => String(r.reason.message).split('\n')[0].slice(0, 160));
      const totals = [await count(page), await count(second)];
      await second.close();
      eq(errors, [], 'write errors');
      eq(totals, [359, 359]);
      return '60 interleaved writes from both tabs kept';
    });

    await check(engine, area, 'no patient text or key anywhere in the browser profile on disk', async () => {
      secrets.push(...(await page.evaluate(async () => (await t.vault.sqliteKeys()).map((k) => [...k]))).map((k) => Buffer.from(k)));
      const needles = [MARK, 'Changedname', 'Sample Street', P1, ...secrets, ...secrets.map((k) => k.toString('hex'))];
      const live = scan(dir, needles);
      await ctx.close();
      const closed = scan(dir, needles);
      eq([live.hits, closed.hits], [[], []], 'files with plaintext');
      return `${closed.files} files, ${(closed.bytes / 1e6).toFixed(1)} MB scanned`;
    });
    remove(dir);
  }

  if (fs.existsSync(STOCK)) {
    await check(engine, 'engine/stock', 'control: with the engine\'s own worker the same scan finds patient text', async () => {
      const dir = newProfile();
      const ctx = await persistent(engine, dir);
      const page = await ctx.newPage();
      await start(page, { dir: 'u', handoff: false });
      await page.evaluate((x) => engine.createPatients(x), lines(patients(300)));
      eq(await count(page), 300);
      await ctx.close();
      const { hits } = scan(dir, [MARK]);
      remove(dir);
      assert(hits.length, 'nothing found');
      return hits.map((h) => path.basename(h)).join(', ');
    });
  }
}

stop();
fs.mkdirSync(path.join(ROOT, 'test/results'), { recursive: true });
fs.writeFileSync(path.join(ROOT, `test/results/ohs.json`), JSON.stringify(rows, null, 1));
const failed = rows.filter((r) => !r.ok).length;
console.log(`\n${rows.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
