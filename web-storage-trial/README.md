# Encrypted offline patient storage in the browser (trial)

Patient records kept in the browser, encrypted, for two kinds of app:

- an app built on the Open Health Stack Kotlin FHIR engine (wasmJs), without changing the engine;
- a plain TypeScript app such as Rx Builder.

Synthetic data only. Nothing here is wired into the existing app.

| Part | What it is |
|---|---|
| `src/vault.ts` | Keys: create, unlock, lock, change passphrase, rotate the data key, passkey, destroy |
| `src/key-handoff.ts` | Gives the key to the storage worker, including the one the OHS engine starts itself |
| `src/store.ts` | `openStore` and `wipe`: one interface over the storage options |
| `ohs-worker/` | Drop-in for the engine's `sqlite-wasm-worker`, also used by the TypeScript store |
| `vendor/sqlite3mc/` | SQLite3MultipleCiphers 2.8.0 (SQLite 3.54.1), as released |
| `ohs-host/` | Small page around `dev.ohs.fhir:fhir-engine:2.0.0-alpha05`, for the tests |
| `test/` | Browser tests and benchmark. Results as run: `test/results/` |

## Use it in a TypeScript app

`npm ci && npm run build` writes `dist/`. Serve that folder as it is.

```ts
import { Vault, openStore, wipe } from './storage.js';

const vault = await Vault.open();
if (vault.state === 'empty') await vault.create(passphrase);   // first use
else await vault.unlock(passphrase);                           // throws WrongPassphraseError

const store = await openStore({ vault, workerUrl: new URL('worker.js', location.href) });
await store.put(patient);
await store.search('Patient', { name: 'rey', limit: 20 });

await store.close(); vault.lock();                             // lock: always both
await vault.changePassphrase(oldOne, newOne);                  // rewrites no records
await vault.rotateDataKey(passphrase, store.migrate);          // new data key, rewrites all records
await wipe(vault);                                             // forgotten passphrase or sign-out
```

`openStore` picks SQLite when the page is cross-origin isolated, otherwise IndexedDB, and stores that
choice. It never switches later, because that would show an empty store next to the real one.

| Storage | Headers needed | Several tabs | Search |
|---|---|---|---|
| `opfs` (encrypted SQLite) | COOP and COEP | yes | indexed SQL |
| `opfs-sahpool` (encrypted SQLite) | none | no, the second tab is refused | indexed SQL |
| `idb` (AES-256-GCM per record) | none | yes | decrypts every record |

## Use it with the OHS engine

1. Point the npm dependency the engine already asks for at `ohs-worker`:
   `implementation(npm("sqlite-wasm-worker", file(".../web-storage-trial/ohs-worker")))`
2. Copy `vendor/sqlite3mc/` next to the built bundle, as `sqlite3mc/`.
3. Before the engine's script runs:

```js
import { Vault, installKeyHandoff } from './storage.js';
const vault = await Vault.open();
// create or unlock, as above
const handoff = installKeyHandoff({ keys: vault.sqliteKeys });   // add vfs: 'opfs-sahpool' if there are no COOP/COEP headers
```

- Leave `enableEncryption` off. The engine refuses it on web, because it does not know the worker encrypts.
- Lock: `vault.lock(); await (await handoff.channel).lock();` then reload the page.
- Rotate the data key, then reload:
  `vault.rotateDataKey(passphrase, async (a, b) => (await handoff.channel).rekey(['resources.db'], [await a.sqlite(), await b.sqlite()]))`
- Forgotten passphrase or sign-out: reload, then `wipe(vault, ['resources.db'])` before the engine starts. Also
  reset the engine's sync timestamps in `localStorage`, or old records are never downloaded again.
- Do not wipe while the engine is running. The keys are deleted either way, but with `opfs-sahpool` the encrypted
  files stay (`wipe` reports an error) and the running page can still read the records until it reloads. With
  `opfs` the file is deleted; in WebKit the engine then creates an empty one.
- `wipe` removes the whole `opfs-sahpool` folder, so it also deletes the records of any other vault stored there.
- **Gradle does not notice a changed worker.** After changing the worker module, run
  `kotlinWasmUpgradeYarnLock` and then `wasmJsBrowserProductionWebpack --rerun`. Otherwise the old
  worker, possibly the unencrypted one, stays in the bundle. Check that the bundle contains `__rxHello`.
- An existing unencrypted `resources.db` is refused, not converted. Delete it and sync again.

### How the key gets there

The engine creates its worker itself and its protocol has no key message. `installKeyHandoff` wraps the
page's `Worker` constructor. Our worker says hello; the wrapper answers with a private `MessagePort`
before the engine's own handler sees anything. Key requests use only that port. Without the wrapper, or
while locked, opening the database fails with an error. It never falls back to plain storage.

## Keys

- Data key: 32 random bytes. HKDF-SHA-256 derives separate keys for SQLite, records and record ids.
- The data key is stored only wrapped: AES-256-GCM under PBKDF2-HMAC-SHA256 with 600,000 iterations and
  a random 16-byte salt. That is the figure in the
  [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
  (read 2026-12-24). OWASP prefers Argon2id, which browsers do not all offer in Web Crypto.
- Unlocked keys live in memory only. Nothing remembers them across a reload, so each tab asks again.
- A wrong passphrase gives an error and changes nothing. There is no attempt limit: someone with a copy
  of the browser profile can guess offline, so the strength of the passphrase is the protection.
- A forgotten passphrase cannot be recovered. Records not yet sent to the server are lost.
- Changing the passphrase does not help against someone who already copied the profile and knows the old
  one. Rotating the data key protects only what is stored from then on.
- A rotation can be interrupted at any point: the new key is stored, wrapped, before any data changes.
- Passkey unlock (`addPasskey`) is an addition to the passphrase. It needs the WebAuthn PRF extension.

## What it does not protect against

- Script running on the app's own origin (XSS, a hostile dependency or extension) while unlocked.
- Memory or swap of a running, unlocked browser.
- Someone putting back an older copy of the whole database.
- What stays visible: number and size of records, write times, the vault name, the first 24 bytes of the
  SQLite file (a random salt, the page size and fixed format numbers; checked in all three browsers), and
  the OHS engine's sync timestamps in `localStorage`.

## Browser limits

Tested with Playwright 1.66.1's Chromium, WebKit and Firefox on macOS. Its WebKit is not Safari, and no phone was
tested. Each result file in `test/results/` holds the details.

| Situation | Result |
|---|---|
| Two tabs, `opfs` or `idb` | Both work; interleaved writes from both were kept |
| Two tabs, `opfs-sahpool` | The second tab gets an error until the first closes |
| Private window | Chromium and Firefox: all work. WebKit: no OPFS, so IndexedDB is used. All is lost when the window closes |
| No OPFS | IndexedDB is used |
| In another site's iframe, parent without COOP/COEP | `opfs` fails. `opfs-sahpool` and `idb` work, also after a reload and a browser restart |
| In an iframe, parent with COOP/COEP | Works in all three. In Chromium, `opfs` also needs `allow="cross-origin-isolated"` on the iframe |
| Storage full | The write fails with an error and old data stays readable. Tested in Chromium (SQLite) and Firefox (all three) |
| Browser clears the site | The app sees an empty vault, not an error. Tested in Chromium |
| Worker killed during a write | The old data is intact after reopening, in all three |

- **For an app inside an EHR page:** use `idb` for a TypeScript app and `opfs-sahpool` for the OHS engine. The engine
  was tested this way in all three browsers.
- An iframe has its own storage. In Chromium and WebKit it did not see what the same app stored in its own tab.
  In the tested Firefox it did.
- WebKit's [documentation](https://webkit.org/tracking-prevention/) says IndexedDB in a third-party iframe is lost
  when the browser quits. The test build kept it. Assume Safari loses it.
- Browsers may delete storage when space is short or a site is unused. `navigator.storage.persist()` was refused in
  Chromium and WebKit here. Firefox shows a question, so do not make the app wait for the answer.
- Treat this storage as a cache. Send unsent records to the server soon.
- Passkey unlock was tested only in Chromium, with a simulated passkey.

## Speed and size

Milliseconds or seconds, shown as Chromium / WebKit / Firefox. Median of 3 runs, except the OHS engine rows for
10,000 records, which are **one run each**. One Apple M4 Mac shared with other builds: load was high during
the run, so read these as sizes, not exact figures. Every row wrote 500 patients per call, one transaction
per call. Raw data: `test/results/bench.json`.

1,000 patients:

| Storage | Insert all | Get one | Search by name |
|---|---|---|---|
| `opfs`, encrypted | 74 ms / 63 ms / 183 ms | 0.65 ms / 0.91 ms / 2.67 ms | 3 ms / 7 ms / 12 ms |
| `opfs`, not encrypted | 48 ms / 51 ms / 359 ms | 0.55 ms / 1.21 ms / 4.35 ms | 3 ms / 6 ms / 8 ms |
| `opfs-sahpool`, encrypted | 36 ms / 23 ms / 64 ms | 0.09 ms / 0.1 ms / 0.2 ms | 2 ms / 2 ms / 3 ms |
| `opfs-sahpool`, not encrypted | 36 ms / 20 ms / 104 ms | 0.07 ms / 0.09 ms / 1.88 ms | 3 ms / 1 ms / 45 ms |
| IndexedDB, encrypted | 65 ms / 37 ms / 182 ms | 0.04 ms / 0.25 ms / 0.27 ms | 12 ms / 9 ms / 25 ms |
| IndexedDB, not encrypted | 34 ms / 25 ms / 153 ms | 0.04 ms / 0.21 ms / 0.11 ms | 4 ms / 4 ms / 11 ms |
| OHS engine on `opfs`, encrypted | 5.7 s / 6.0 s / 89 s | 0.54 ms / 1.43 ms / 5.73 ms | 2 ms / 3 ms / 8 ms |
| OHS engine, own worker, not encrypted | 6.3 s / 5.4 s / 67 s | 0.79 ms / 0.84 ms / 7.27 ms | 3 ms / 3 ms / 6 ms |

10,000 patients:

| Storage | Insert all | Get one | Search by name |
|---|---|---|---|
| `opfs`, encrypted | 1.2 s / 1.1 s / 3.1 s | 0.74 ms / 1.14 ms / 1.09 ms | 24 ms / 55 ms / 30 ms |
| `opfs`, not encrypted | 1.0 s / 1.2 s / 3.9 s | 0.55 ms / 1.52 ms / 1.62 ms | 18 ms / 49 ms / 23 ms |
| `opfs-sahpool`, encrypted | 324 ms / 238 ms / 459 ms | 0.09 ms / 0.15 ms / 0.15 ms | 16 ms / 21 ms / 23 ms |
| `opfs-sahpool`, not encrypted | 271 ms / 177 ms / 272 ms | 0.07 ms / 0.11 ms / 0.09 ms | 12 ms / 8 ms / 15 ms |
| IndexedDB, encrypted | 508 ms / 595 ms / 828 ms | 0.06 ms / 0.25 ms / 0.09 ms | 118 ms / 114 ms / 129 ms |
| IndexedDB, not encrypted | 426 ms / 406 ms / 210 ms | 0.05 ms / 0.22 ms / 0.05 ms | 42 ms / 37 ms / 57 ms |
| OHS engine on `opfs`, encrypted (1 run) | 70 s / 108 s / 145 s | 0.58 ms / 4.03 ms / 1.71 ms | 5 ms / 90 ms / 6 ms |
| OHS engine, own worker, not encrypted (1 run) | 69 s / 87 s / 168 s | 0.64 ms / 0.89 ms / 1.1 ms | 5 ms / 7 ms / 4 ms |

- Encryption costs little next to the choice of storage. For the engine it is below the noise.
- The Firefox engine rows for 1,000 patients are not usable: they take about half as long as 10,000 do. On
  a quieter machine Firefox stored 300 patients in about 2 s (below).
- The 90 ms WebKit engine search is one measurement of one run.
- Opening takes under 0.2 s, apart from the Firefox engine at 1,000. Unlocking adds 0.06 to 0.19 s for the
  passphrase on this Mac; expect more on a phone. No phone was tested.

Download, compressed with Brotli: encrypted SQLite 509 KB against 394 KB for the engine's own SQLite. The
TypeScript module is 5 KB, and is all that the IndexedDB storage needs.

### Why engine inserts are slow

The cost is in the engine, with or without encryption. `node test/insert-cost.mjs` counts what the engine
sends to its worker (`test/results/insert-cost-*.json`):

- One synthetic Patient takes 55 SQL statements: 17 inserts (the record, 15 search index rows, the change log),
  36 savepoint statements around them, and 2 small queries. Each statement is prepared, run and closed in
  separate messages, and the engine waits for the first two. That is about 110 waits per patient.
- In the engine source, `DatabaseImpl.insert` opens one transaction for the whole `create()` call but then
  loops over the resources, and `ResourceDao` inserts each index row with its own call.

So one `create()` with many resources helps, but only with part of the cost:

| Browser, storage | One `create()` with 300 | 300 `create()` calls | Extra per call |
|---|---|---|---|
| chromium, encrypted opfs | 1.5 s | 9.1 s | 26 ms |
| chromium, encrypted opfs-sahpool | 1.5 s | 2.7 s | 4 ms |
| chromium, stock opfs | 1.5 s | 9.5 s | 27 ms |
| webkit, encrypted opfs | 1.6 s | 8.9 s | 24 ms |
| webkit, encrypted opfs-sahpool | 1.4 s | 2.5 s | 3 ms |
| webkit, stock opfs | 1.5 s | 6.7 s | 18 ms |
| firefox, encrypted opfs | 2.2 s | 37.8 s | 119 ms |
| firefox, encrypted opfs-sahpool | 2.1 s | 3.8 s | 6 ms |
| firefox, stock opfs | 1.9 s | 36.5 s | 115 ms |

- It saves one disk commit per patient. That is large on `opfs` and small on `opfs-sahpool`.
- It does not reduce the 55 statements. With 2,000 patients in one call Chromium still needed 13.5 s, or 6.8 ms
  each. The benchmark's 7 ms each, with 500 per call, is therefore already the grouped speed.
- Going faster needs a change in the engine: insert index rows as lists. From the source, records downloaded
  by sync take the same path, with one more query each and no change log entry. That was not measured.
- Practical advice: group writes, a few hundred per call, load in the background, and keep only the patients needed.

## Run the tests

```
npm ci && npx playwright install chromium webkit firefox
npm test                                   # storage module; ENGINES=webkit for one browser
cd ohs-host && ./gradlew wasmJsBrowserProductionWebpack && cd ..
mkdir -p build/ohs-encrypted && cp -R ohs-host/build/kotlin-webpack/wasmJs/productionExecutable/. vendor/sqlite3mc build/ohs-encrypted/
npm run test:ohs                           # the real engine
npm run bench                              # about 30 minutes
node test/insert-cost.mjs                  # N=2000 for more patients
```

`-Pworker=stock` builds the engine with its own unencrypted worker into `build/ohs-stock`, for the
control test and the benchmark. The `cp` line puts the bundle and the `sqlite3mc` folder side by side.
Ports 4230, 4231 and 4235 are used.
