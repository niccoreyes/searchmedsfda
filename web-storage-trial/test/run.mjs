import fs from 'node:fs';
import path from 'node:path';
import { APP, EHR, MARK, ROOT, assert, engines, eq, launch, newProfile, patient, patients, persistent, rejects, remove, reporter, reports, scan, serve } from './lib.mjs';

const { rows, check } = reporter();
const stop = await serve({ s: path.join(ROOT, 'build/site') });
const P1 = 'correct horse battery';
const P2 = 'another long passphrase';
const ISO = APP + '/iso/s/blank.html';
const PLAIN = APP + '/plain/s/blank.html';

async function load(target, url) {
  if (url) await target.goto(url);
  await target.evaluate(async (u) => void (await import(u)), new URL('page.js', target.url()).href);
  return target;
}
const errors = (p) => p.then(() => 'ok', (e) => String(e.message).split('\n')[0].slice(0, 160));

for (const engine of engines) {
  for (const backend of ['opfs', 'opfs-sahpool', 'idb']) {
    const url = backend === 'opfs' ? ISO : PLAIN; // the last two must work without special headers
    const dir = newProfile();
    const secrets = [];
    let ctx = await persistent(engine, dir);
    let page = await load(await ctx.newPage(), url);
    const area = `store/${backend}`;
    const reload = async () => {
      await page.evaluate(() => t.close());
      await load(page, url);
    };

    await check(engine, area, 'create, read, search, update, delete, count', async () => {
      await page.evaluate(() => t.unlock());
      eq(await page.evaluate((b) => t.open(b), backend), backend);
      await page.evaluate((r) => t.store.put(...r), patients(500));
      const out = await page.evaluate(async (mark) => {
        const s = t.store;
        const ids = async (q) => (await s.search('Patient', q)).map((r) => r.id);
        const r = {
          count: await s.count('Patient'),
          byFamily: await ids({ name: mark.toLowerCase() + '00042' }),
          byGiven: (await ids({ name: 'carla' })).length,
          middle: (await ids({ name: 'marker' })).length,
          byId: await ids({ identifier: 'SYN-7' }),
          byBirth: (await ids({ birthDate: '1941-02-11' })).length,
          limited: await ids({ limit: 2 }),
          missing: (await s.get('Patient', 'nope')) === undefined,
          otherType: await s.count('Observation'),
        };
        const p = await s.get('Patient', 'synthetic-3');
        p.name[0].family = 'Changedname';
        await s.put(p);
        await s.delete('Patient', 'synthetic-4');
        r.changed = await ids({ name: 'changedname' });
        r.old = await ids({ name: mark + '00003' });
        r.after = await s.count('Patient');
        return r;
      }, MARK);
      eq(out, {
        count: 500, byFamily: ['synthetic-42'], byGiven: 125, middle: 0, byId: ['synthetic-7'],
        byBirth: patients(500).filter((p) => p.birthDate === '1941-02-11').length,
        limited: ['synthetic-0', 'synthetic-1'], missing: true, otherType: 0,
        changed: ['synthetic-3'], old: [], after: 499,
      });
    });

    await check(engine, area, 'data survives a browser restart', async () => {
      const keys = await page.evaluate(async () => (await t.vault.sqliteKeys()).map((k) => [...k]));
      secrets.push(...keys.map((k) => Buffer.from(k)), ...keys.map((k) => Buffer.from(k).toString('hex')));
      await page.evaluate(() => t.close());
      await ctx.close();
      ctx = await persistent(engine, dir);
      page = await load(await ctx.newPage(), url);
      eq(await page.evaluate(async () => (await S_state(), t.vault.state), await page.evaluate(() => {
        window.S_state = async () => (t.vault = await t.S.Vault.open());
      })), 'locked');
      await page.evaluate(() => t.unlock());
      await page.evaluate(() => t.open());
      eq(await page.evaluate(() => t.store.count('Patient')), 499);
    });

    await check(engine, area, 'wrong passphrase refused, data intact', async () => {
      await reload();
      await rejects(page.evaluate(() => t.unlock('not the passphrase')), /Wrong passphrase/);
      await rejects(page.evaluate((b) => t.open(b), backend), /locked/i);
      await page.evaluate(() => t.unlock());
      await page.evaluate(() => t.open());
      eq(await page.evaluate(() => t.store.count('Patient')), 499);
    });

    await check(engine, area, 'change passphrase without rewriting data', async () => {
      const ms = await page.evaluate(async ([a, b]) => {
        const s = performance.now();
        await t.vault.changePassphrase(a, b);
        return Math.round(performance.now() - s);
      }, [P1, P2]);
      await reload();
      await rejects(page.evaluate((p) => t.unlock(p), P1), /Wrong passphrase/);
      await page.evaluate((p) => t.unlock(p), P2);
      await page.evaluate(() => t.open());
      eq(await page.evaluate(() => t.store.count('Patient')), 499);
      return `${ms} ms`;
    });

    await check(engine, area, 'rotate the data key', async () => {
      const before = await page.evaluate(async () => [...(await t.vault.sqliteKeys())[0]].join());
      const after = await page.evaluate(async (p) => {
        await t.vault.rotateDataKey(p, t.store.migrate);
        const k = await t.vault.sqliteKeys();
        return { n: k.length, key: [...k[0]].join() };
      }, P2);
      eq(after.n, 1);
      assert(before !== after.key, 'the data key did not change');
      eq(await page.evaluate(() => t.store.count('Patient')), 499);
      await reload();
      await page.evaluate((p) => t.unlock(p), P2);
      await page.evaluate(() => t.open());
      eq(await page.evaluate(() => t.store.count('Patient')), 499);
    });

    for (const when of ['before', 'after']) {
      await check(engine, area, `rotation interrupted ${when} the data moved, then resumed`, async () => {
        await rejects(page.evaluate(([p, w]) => t.vault.rotateDataKey(p, async (a, b) => {
          if (w === 'after') await t.store.migrate(a, b);
          throw new Error('simulated crash');
        }), [P2, when]), /simulated crash/);
        await reload();
        await page.evaluate((p) => t.unlock(p), P2);
        eq(await page.evaluate(() => t.vault.rotationPending), true);
        await page.evaluate(() => t.open());
        eq(await page.evaluate(() => t.store.count('Patient')), 499, 'rows while pending');
        await page.evaluate((p) => t.vault.resumeRotation(p, t.store.migrate), P2);
        eq(await page.evaluate(() => t.vault.rotationPending), false);
        await reload();
        await page.evaluate((p) => t.unlock(p), P2);
        await page.evaluate(() => t.open());
        eq(await page.evaluate(() => t.store.count('Patient')), 499, 'rows afterwards');
      });
    }

    await check(engine, area, 'no name, passphrase or key anywhere in the browser profile on disk', async () => {
      const keys = await page.evaluate(async () => (await t.vault.sqliteKeys()).map((k) => [...k]));
      secrets.push(...keys.map((k) => Buffer.from(k)), ...keys.map((k) => Buffer.from(k).toString('hex')));
      await page.evaluate(() => t.close());
      const live = scan(dir, [MARK, MARK.toLowerCase(), 'Changedname', P1, P2, ...secrets]);
      await ctx.close();
      const closed = scan(dir, [MARK, MARK.toLowerCase(), 'Changedname', P1, P2, ...secrets]);
      eq([live.hits, closed.hits], [[], []], 'files with plaintext');
      return `${closed.files} files, ${(closed.bytes / 1e6).toFixed(1)} MB scanned`;
    });

    await check(engine, area, 'two tabs', async () => {
      ctx = await persistent(engine, dir);
      const a = await load(await ctx.newPage(), url);
      const b = await load(await ctx.newPage(), url);
      for (const p of [a, b]) await p.evaluate((x) => t.unlock(x), P2);
      await a.evaluate(() => t.open());
      const second = await errors(b.evaluate(() => t.open()));
      if (backend === 'opfs-sahpool') {
        assert(second !== 'ok', 'a second tab was expected to be refused');
        await a.evaluate(() => t.close());
        eq(await b.evaluate(async () => (await t.open(), t.store.count('Patient'))), 499, 'rows in tab 2 after tab 1 closed');
        return `second tab refused (${second}); works after the first closes`;
      }
      eq(second, 'ok');
      const write = (p, from) => p.evaluate(async (r) => {
        for (const x of r) await t.store.put(x);
      }, patients(100, from));
      await Promise.all([write(a, 1000), write(b, 2000)]);
      eq([await a.evaluate(() => t.store.count('Patient')), await b.evaluate(() => t.store.count('Patient'))], [699, 699]);
      await rejects(a.evaluate((p) => t.vault.rotateDataKey(p, t.store.migrate), P2), /Close other tabs/);
      eq(await b.evaluate(() => t.store.count('Patient')), 699, 'tab 2 after a refused rotation');
      await b.evaluate(() => t.close());
      await a.evaluate((p) => t.vault.resumeRotation(p, t.store.migrate), P2);
      eq(await a.evaluate(() => t.store.count('Patient')), 699);
      return '200 interleaved writes from both tabs kept; rotation refused until the other tab closed';
    });

    await check(engine, area, 'forgotten passphrase: wipe leaves nothing and allows a fresh start', async () => {
      await ctx.close();
      ctx = await persistent(engine, dir);
      page = await load(await ctx.newPage(), url);
      await page.evaluate(async () => t.S.wipe(await t.S.Vault.open()));
      eq(await page.evaluate(() => t.opfsFiles().catch(() => ({}))), {}, 'files left');
      eq(await page.evaluate(() => t.unlock('a brand new passphrase')), 'unlocked');
      await page.evaluate((b) => t.open(b), backend);
      eq(await page.evaluate(() => t.store.count('Patient')), 0);
    });
    await ctx.close();
    remove(dir);
  }

  // ---- Files written while a transaction is open -------------------------------------------------
  for (const [mode, setup] of [
    ['rollback journal', ['PRAGMA journal_mode=DELETE']],
    ['WAL', ['PRAGMA locking_mode=EXCLUSIVE', 'PRAGMA journal_mode=WAL', 'PRAGMA wal_autocheckpoint=0']],
  ]) {
    await check(engine, 'files', `${mode} and temp files hold no plaintext while a transaction is open`, async () => {
      const dir = newProfile();
      const ctx = await persistent(engine, dir);
      const page = await load(await ctx.newPage(), ISO);
      await page.evaluate(() => t.unlock());
      const got = await page.evaluate(async ([setup, mark]) => {
        const r = await t.worker();
        await r.open('files.db');
        let journal;
        for (const s of setup) journal = await r.sql(s);
        await r.sql('PRAGMA cache_size=5'); // makes SQLite spill unfinished pages to disk
        await r.sql('CREATE TABLE p(id INTEGER PRIMARY KEY, j TEXT)');
        const fill = `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<4000)
          INSERT INTO p SELECT i, '${mark}' || i || hex(randomblob(150)) FROM n`;
        await r.sql(fill);
        await r.sql('BEGIN IMMEDIATE');
        await r.sql(`UPDATE p SET j = '${mark}new' || id || hex(randomblob(150))`);
        // Ask for temp files on disk, although the worker sets them to memory.
        await r.sql('PRAGMA temp_store=FILE');
        await r.sql('CREATE TEMP TABLE tmp(j TEXT)');
        await r.sql('PRAGMA temp.cache_size=2');
        await r.sql('INSERT INTO tmp SELECT j FROM p ORDER BY j DESC');
        return journal[0][0];
      }, [setup, MARK]);
      const live = scan(dir, [MARK]);
      const files = await page.evaluate(() => t.opfsFiles());
      const names = Object.keys(files);
      const temp = names.filter((n) => !n.startsWith('files.db') && files[n] > 100_000);
      assert(temp.length, 'no temp file was on disk: ' + JSON.stringify(files));
      assert(names.some((n) => n.endsWith(mode === 'WAL' ? '-wal' : '-journal')), 'no journal was on disk: ' + JSON.stringify(files));
      const count = await page.evaluate(async () => (await t.raw.sql('COMMIT'), (await t.raw.sql('SELECT count(*) FROM p'))[0][0]));
      eq(count, 4000);
      await ctx.close();
      const closed = scan(dir, [MARK]);
      eq([live.hits, closed.hits], [[], []], 'files with plaintext');
      remove(dir);
      return { journal: got, files };
    });
  }

  await check(engine, 'files', 'control: the scan does find plaintext written without encryption', async () => {
    const dir = newProfile();
    const ctx = await persistent(engine, dir);
    const page = await load(await ctx.newPage(), ISO);
    await page.evaluate(async (rows) => {
      const root = await navigator.storage.getDirectory();
      const src = `onmessage=async e=>{const r=await navigator.storage.getDirectory();const h=await(await r.getFileHandle('c.db',{create:true})).createSyncAccessHandle();h.write(new TextEncoder().encode(e.data));h.flush();h.close();postMessage(1)}`;
      const w = new Worker(URL.createObjectURL(new Blob([src])));
      await new Promise((ok) => { w.onmessage = ok; w.postMessage(JSON.stringify(rows)); });
      await new Promise((ok, no) => {
        const r = indexedDB.open('control', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('p', { keyPath: 'id' });
        r.onsuccess = () => {
          const x = r.result.transaction('p', 'readwrite');
          rows.forEach((p) => x.objectStore('p').put(p));
          x.oncomplete = ok; x.onabort = no;
        };
      });
    }, patients(500));
    await ctx.close();
    const { hits } = scan(dir, [MARK]);
    remove(dir);
    assert(hits.some((h) => /indexeddb|idb/i.test(h)), 'IndexedDB plaintext not found: ' + hits);
    assert(hits.length >= 2, 'OPFS plaintext not found: ' + hits);
    return `${hits.length} files found`;
  });

  if (engine === 'firefox') {
    for (const backend of ['opfs', 'opfs-sahpool', 'idb']) {
      await check(engine, 'durability', `storage full: ${backend} write fails cleanly, old data stays readable`, async () => {
        const full = await launch(engine, { firefoxUserPrefs: { 'dom.quotaManager.temporaryStorage.fixedLimit': 6000 } });
        try {
          const page = await load(await full.newPage(), ISO);
          await page.evaluate(async (b) => (await t.unlock(), await t.open(b)), backend);
          await page.evaluate((r) => t.store.put(...r), patients(100));
          const e = await errors(page.evaluate((r) => t.store.put(...r), patients(20000, 1000)));
          assert(e !== 'ok', 'the write was expected to fail');
          eq(await page.evaluate(() => t.store.count('Patient')), 100);
          return e;
        } finally {
          await full.close();
        }
      });
    }
  }

  await check(engine, 'worker', 'locked, wrong key, tampered file, and no key channel are all refused', async () => {
    const dir = newProfile();
    const ctx = await persistent(engine, dir);
    const page = await load(await ctx.newPage(), ISO);
    await page.evaluate(() => t.unlock());
    const out = await page.evaluate(async () => {
      const fail = (p) => p.then(() => 'OPENED', (e) => e.message);
      const done = async (r) => { await r.channel.lock(); r.w.terminate(); };
      let r = await t.worker();
      await r.open('x.db');
      await r.sql('CREATE TABLE a(b)');
      await r.sql(`INSERT INTO a SELECT hex(randomblob(9000))`);
      const info = await r.channel.info();
      await done(r);
      const out = { info };
      r = await t.worker('opfs', async () => null);
      out.locked = await fail(r.open('x.db'));
      await done(r);
      r = await t.worker('opfs', async () => [crypto.getRandomValues(new Uint8Array(32))]);
      out.wrong = await fail(r.open('x.db'));
      await done(r);
      const root = await navigator.storage.getDirectory();
      const src = `onmessage=async()=>{const r=await navigator.storage.getDirectory();const h=await(await r.getFileHandle('x.db')).createSyncAccessHandle();const b=new Uint8Array(1);const at=h.getSize()-5000;h.read(b,{at});b[0]^=1;h.write(b,{at});h.close();postMessage(1)}`;
      const w = new Worker(URL.createObjectURL(new Blob([src])));
      await new Promise((ok) => { w.onmessage = ok; w.postMessage(1); });
      r = await t.worker();
      out.tampered = await fail(r.open('x.db').then(() => r.sql('SELECT * FROM a')));
      await done(r);
      out.noChannel = await new Promise((ok) => {
        const w2 = new Worker(new URL('worker.js', location.href), { type: 'module' });
        w2.onmessage = ({ data }) => data.id === 0 && ok(data.error ?? 'OPENED');
        w2.postMessage({ id: 0, data: { cmd: 'open', fileName: 'x.db' } });
      });
      return out;
    });
    await ctx.close();
    remove(dir);
    assert(/code 23.*no key channel/.test(out.noChannel), 'no channel: ' + out.noChannel);
    assert(/code 23/.test(out.locked), 'locked: ' + out.locked);
    assert(/code 26/.test(out.wrong), 'wrong: ' + out.wrong);
    assert(out.tampered !== 'OPENED', 'a changed byte was not noticed');
    return out;
  });

  for (const vfs of ['opfs', 'opfs-sahpool']) {
    for (const pageSize of ['default', 4096]) {
      // Upstream issue 302: before 2.7.1 an interrupted or rolled back transaction stayed half applied.
      await check(engine, 'crash safety', `${vfs}, page size ${pageSize}: rollback and a killed worker both leave the old data`, async () => {
        const dir = newProfile();
        const ctx = await persistent(engine, dir);
        const page = await load(await ctx.newPage(), ISO);
        await page.evaluate(() => t.unlock());
        const out = await page.evaluate(async ([vfs, pageSize]) => {
          let r = await t.worker(vfs);
          await r.open('crash.db');
          if (pageSize !== 'default') await r.sql(`PRAGMA page_size=${pageSize}`);
          await r.sql('PRAGMA cache_size=10');
          await r.sql('CREATE TABLE a(id INTEGER PRIMARY KEY, k INTEGER, v BLOB)');
          await r.sql('WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<400) INSERT INTO a SELECT i,i,randomblob(3000) FROM n');
          const change = 'UPDATE a SET k=k+1000000, v=randomblob(3000)';
          const wrong = async () => (await r.sql('SELECT count(*) FROM a WHERE k<>id'))[0][0];
          const out = { size: (await r.sql('PRAGMA page_size'))[0][0] };
          for (let i = 0; i < 2; i++) {
            await r.sql('BEGIN');
            await r.sql(change);
            await r.sql('ROLLBACK');
          }
          out.afterRollback = await wrong();
          await r.sql('BEGIN');
          await r.sql(change);
          r.w.terminate(); // no commit, no close: as when the tab crashes
          for (let tries = 0; ; tries++) {
            await new Promise((ok) => setTimeout(ok, 500));
            r = await t.worker(vfs);
            try {
              await r.open('crash.db');
              break;
            } catch (e) {
              r.w.terminate(); // the browser has not released the dead worker's file handle yet
              if (tries > 20) throw e;
            }
          }
          out.afterCrash = await wrong();
          out.rows = (await r.sql('SELECT count(*) FROM a'))[0][0];
          out.integrity = (await r.sql('PRAGMA integrity_check'))[0][0];
          return out;
        }, [vfs, pageSize]);
        await ctx.close();
        remove(dir);
        eq([out.afterRollback, out.afterCrash, out.rows, out.integrity], [0, 0, 400, 'ok'], JSON.stringify(out));
        return `page size ${out.size}`;
      });
    }
  }

  await check(engine, 'worker', 'a writer waits for another tab that holds the lock, instead of crashing', async () => {
    const dir = newProfile();
    const ctx = await persistent(engine, dir);
    const tabs = [];
    for (let i = 0; i < 2; i++) {
      const p = await load(await ctx.newPage(), ISO);
      await p.evaluate(() => t.unlock());
      await p.evaluate(async () => (await t.worker()).open('busy.db'));
      tabs.push(p);
    }
    const [a, b] = tabs;
    await a.evaluate(() => t.raw.sql('CREATE TABLE a(b)'));
    await a.evaluate(() => t.raw.sql('BEGIN IMMEDIATE'));
    await a.evaluate(() => t.raw.sql('INSERT INTO a VALUES(1)'));
    const waiting = b.evaluate(async () => {
      const s = performance.now();
      await t.raw.sql('INSERT INTO a VALUES(2)');
      return Math.round(performance.now() - s);
    });
    waiting.catch(() => {});
    await new Promise((r) => setTimeout(r, 3000));
    await a.evaluate(() => t.raw.sql('COMMIT'));
    const ms = await waiting;
    eq(await a.evaluate(() => t.raw.sql('SELECT count(*) FROM a')), [[2]]);
    await ctx.close();
    remove(dir);
    assert(ms > 1500, `did not wait (${ms} ms)`);
    return `waited ${ms} ms`;
  });

  // ---- Private browsing: a context with no profile on disk ---------------------------------------
  let browser = await launch(engine);
  for (const [mode, url] of [['isolated', ISO], ['plain', PLAIN]]) {
    await check(engine, 'private window', `automatic choice, page ${mode}`, async () => {
      const ctx = await browser.newContext();
      const page = await load(await ctx.newPage(), url);
      await page.evaluate(() => t.unlock());
      const chosen = await page.evaluate(() => t.open());
      await page.evaluate((r) => t.store.put(...r), patients(20));
      eq(await page.evaluate(() => t.store.count('Patient')), 20);
      const opfs = await errors(page.evaluate(() => navigator.storage.getDirectory().then(() => 0)));
      const persist = await page.evaluate(async () => ({ persisted: await navigator.storage.persisted(), asked: await Promise.race([navigator.storage.persist().catch(String), new Promise((r) => setTimeout(r, 4000, 'no answer (permission prompt)'))]) }));
      await ctx.close();
      const again = await browser.newContext();
      const p2 = await load(await again.newPage(), url);
      const left = await p2.evaluate(async () => (await t.S.Vault.open()).state);
      await again.close();
      eq(left, 'empty', 'state in the next private window');
      return { chosen, opfs, ...persist };
    });
  }

  await check(engine, 'no OPFS', 'falls back to IndexedDB when the browser has no OPFS', async () => {
    const ctx = await browser.newContext();
    await ctx.addInitScript(() => { delete StorageManager.prototype.getDirectory; });
    const page = await load(await ctx.newPage(), ISO);
    // Workers do not get init scripts, so the worker is served without OPFS as well.
    await ctx.route('**/worker.js', async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, body: 'delete StorageManager.prototype.getDirectory;' + (await res.text()) });
    });
    await page.evaluate(() => t.unlock());
    const chosen = await page.evaluate(() => t.open());
    await page.evaluate((r) => t.store.put(...r), patients(20));
    eq([chosen, await page.evaluate(() => t.store.count('Patient'))], ['idb', 20]);
    await ctx.close();
  });

  // ---- Inside another site's page ----------------------------------------------------------------
  for (const [name, parent, app, allow] of [
    ['parent without COOP/COEP, app without', '/plain', PLAIN, false],
    ['parent without COOP/COEP, app with', '/plain', ISO, false],
    ['parent with COOP/COEP, no iframe permission', '/iso', ISO, false],
    ['parent with COOP/COEP and allow="cross-origin-isolated"', '/iso', ISO, true],
  ]) {
    await check(engine, 'EHR iframe', name, async () => {
      // WebKit has no OPFS in private windows, so use a normal profile where Playwright allows it.
      const dir = newProfile();
      const ctx = engine === 'chromium' ? await browser.newContext() : await persistent(engine, dir);
      if (engine === 'firefox' && parent === '/iso') {
        // Playwright cannot attach to this frame in Firefox (it runs in another process), so the page tests itself.
        const visit = async () => {
          reports.length = 0;
          const p = await ctx.newPage();
          const src = `${EHR}${parent}?src=${encodeURIComponent(app.replace('blank', 'frame'))}${allow ? '&allow=1' : ''}`;
          await p.goto(src, { waitUntil: 'commit' });
          for (let i = 0; !reports.length; i++) {
            assert(i < 120, 'the frame did not report within 60 s');
            await new Promise((r) => setTimeout(r, 500));
          }
          await p.close();
          return reports[0];
        };
        const out = await visit();
        const { isolated: _, ...afterReload } = await visit();
        await ctx.close();
        remove(dir);
        eq([out.idb, afterReload.idb], ['ok', 10], 'the fallback');
        return { ...out, afterReload };
      }
      const page = await ctx.newPage();
      const src = `${EHR}${parent}?src=${encodeURIComponent(app)}${allow ? '&allow=1' : ''}`;
      const enter = async () => {
        await page.goto(src);
        return load(page.frame('app'));
      };
      let f = await enter();
      const isolated = await f.evaluate(() => crossOriginIsolated);
      const out = { isolated };
      for (const backend of ['opfs', 'opfs-sahpool', 'idb']) {
        out[backend] = await errors(f.evaluate(async ([b, r]) => {
          const vault = await t.S.Vault.open('frame-' + b);
          await vault.create('correct horse battery');
          const store = await t.S.openStore({ vault, backend: b, workerUrl: new URL('worker.js', location.href) });
          await store.put(...r);
          await store.close();
        }, [backend, patients(10)]));
      }
      f = await enter();
      out.afterReload = await f.evaluate(async (names) => {
        const res = {};
        for (const b of names) {
          const vault = await t.S.Vault.open('frame-' + b);
          if (vault.state === 'empty') { res[b] = 'lost'; continue; }
          await vault.unlock('correct horse battery');
          const s = await t.S.openStore({ vault, workerUrl: new URL('worker.js', location.href) });
          res[b] = await s.count('Patient');
          await s.close();
        }
        return res;
      }, ['opfs', 'opfs-sahpool', 'idb'].filter((b) => out[b] === 'ok'));
      const top = await load(await ctx.newPage(), app);
      out.sharedWithOwnTab = (await top.evaluate(async () => (await t.S.Vault.open('frame-idb')).state)) !== 'empty';
      await ctx.close();
      remove(dir);
      eq(out.idb, 'ok', 'the fallback');
      eq(out.afterReload.idb, 10, 'fallback rows after reload');
      return out;
    });
  }

  await check(engine, 'EHR iframe', 'what is left after the browser restarts (parent without COOP/COEP)', async () => {
    const dir = newProfile();
    const open = async () => {
      if (engine !== 'chromium') return persistent(engine, dir);
      const b = await launch(engine, { dir, keep: true });
      const c = b.contexts()[0];
      c.close = () => b.close();
      return c;
    };
    const visit = async (ctx) => {
      const page = await ctx.newPage();
      await page.goto(`${EHR}/plain?src=${encodeURIComponent(PLAIN)}`);
      return load(page.frame('app'));
    };
    const kinds = ['opfs-sahpool', 'idb'];
    if (engine === 'chromium') await browser.close(); // one debugging port
    let ctx = await open();
    let f = await visit(ctx);
    await f.evaluate(async ([kinds, rows]) => {
      for (const b of kinds) {
        const vault = await t.S.Vault.open('frame-' + b);
        await vault.create('correct horse battery');
        const s = await t.S.openStore({ vault, backend: b, workerUrl: new URL('worker.js', location.href) });
        await s.put(...rows);
        await s.close();
      }
    }, [kinds, patients(10)]);
    await new Promise((r) => setTimeout(r, 1000));
    await ctx.close();
    ctx = await open();
    f = await visit(ctx);
    const out = await f.evaluate(async (kinds) => {
      const res = {};
      for (const b of kinds) {
        const vault = await t.S.Vault.open('frame-' + b);
        if (vault.state === 'empty') { res[b] = 'gone'; continue; }
        await vault.unlock('correct horse battery');
        const s = await t.S.openStore({ vault, workerUrl: new URL('worker.js', location.href) });
        res[b] = await s.count('Patient');
        await s.close();
      }
      return { ...res, opfsFiles: Object.keys(await t.opfsFiles().catch(() => ({}))).length };
    }, kinds);
    await ctx.close();
    remove(dir);
    if (engine === 'chromium') browser = await launch(engine);
    return out;
  });

  // ---- Durability --------------------------------------------------------------------------------
  await check(engine, 'durability', 'persist() in a normal profile', async () => {
    const dir = newProfile();
    const ctx = await persistent(engine, dir);
    const page = await load(await ctx.newPage(), ISO);
    const out = await page.evaluate(async () => ({
      before: await navigator.storage.persisted(),
      asked: await Promise.race([navigator.storage.persist().catch(String), new Promise((r) => setTimeout(r, 4000, 'no answer (permission prompt)'))]),
      quotaGB: +((await navigator.storage.estimate()).quota / 1e9).toFixed(1),
    }));
    await ctx.close();
    remove(dir);
    return out;
  });

  if (engine === 'chromium') {
    for (const backend of ['opfs', 'opfs-sahpool']) {
      await check(engine, 'durability', `storage full: ${backend} write fails cleanly, old data stays readable`, async () => {
        const ctx = await browser.newContext();
        const page = await load(await ctx.newPage(), ISO);
        await page.evaluate(async (b) => (await t.unlock(), await t.open(b)), backend);
        await page.evaluate((r) => t.store.put(...r), patients(100));
        const cdp = await ctx.newCDPSession(page);
        const { usage } = await page.evaluate(() => navigator.storage.estimate());
        await cdp.send('Storage.overrideQuotaForOrigin', { origin: APP, quotaSize: usage + 200_000 });
        const e = await errors(page.evaluate((r) => t.store.put(...r), patients(5000, 1000)));
        assert(e !== 'ok', 'the write was expected to fail');
        eq(await page.evaluate(() => t.store.count('Patient')), 100);
        await cdp.send('Storage.overrideQuotaForOrigin', { origin: APP });
        await page.evaluate((r) => t.store.put(...r), patients(5000, 1000));
        eq(await page.evaluate(() => t.store.count('Patient')), 5100);
        await ctx.close();
        return e;
      });
    }
    await check(engine, 'durability', 'browser clears the site (eviction): app sees an empty vault, not an error', async () => {
      const ctx = await browser.newContext();
      const page = await load(await ctx.newPage(), ISO);
      await page.evaluate(async () => (await t.unlock(), await t.open('opfs')));
      await page.evaluate((r) => t.store.put(...r), patients(10));
      await page.evaluate(() => t.close());
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Storage.clearDataForOrigin', { origin: APP, storageTypes: 'all' });
      await load(page, ISO);
      eq(await page.evaluate(async () => (await t.S.Vault.open()).state), 'empty');
      eq(await page.evaluate(() => t.opfsFiles()), {});
      await ctx.close();
    });
    await check(engine, 'passkey', 'optional passkey unlock (virtual authenticator with PRF)', async () => {
      const ctx = await browser.newContext();
      const page = await load(await ctx.newPage(), ISO.replace('127.0.0.1', 'localhost'));
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('WebAuthn.enable');
      await cdp.send('WebAuthn.addVirtualAuthenticator', {
        options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: true },
      });
      return page.evaluate(async ([p1, p2]) => {
        await t.unlock(p1);
        const k = async () => [...(await t.vault.sqliteKeys())[0]].join();
        const before = await k();
        await t.vault.addPasskey(p1, { name: 'clinician', displayName: 'Synthetic Clinician' });
        t.vault.lock();
        await t.vault.unlockWithPasskey();
        if ((await k()) !== before) throw new Error('different key');
        await t.vault.changePassphrase(p1, p2);
        t.vault.lock();
        await t.vault.unlockWithPasskey();
        if ((await k()) !== before) throw new Error('lost after a passphrase change');
        await t.vault.rotateDataKey(p2, async () => {});
        if (t.vault.hasPasskey) throw new Error('still there after a key rotation');
        return 'unlocks; survives a passphrase change; dropped by a key rotation';
      }, [P1, P2]);
    }).catch(() => {});
  }
  await browser.close();
}

stop();
fs.mkdirSync(path.join(ROOT, 'test/results'), { recursive: true });
for (const e of engines) {
  fs.writeFileSync(path.join(ROOT, `test/results/store-${e}.json`), JSON.stringify(rows.filter((r) => r.engine === e), null, 1));
}
const failed = rows.filter((r) => !r.ok).length;
console.log(`\n${rows.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
