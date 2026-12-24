// Runs in the page. Loaded by the tests as a module next to storage.js.
import * as S from './storage.js';

const workerUrl = new URL('worker.js', import.meta.url);
const P1 = 'correct horse battery';
const t = {
  S, vault: null, store: null, raw: null,
  async unlock(pass = P1) {
    t.vault ??= await S.Vault.open();
    if (t.vault.state === 'empty') await t.vault.create(pass);
    else await t.vault.unlock(pass);
    return t.vault.state;
  },
  async open(backend = 'auto') {
    t.store = await S.openStore({ vault: t.vault, backend, workerUrl });
    return t.store.backend;
  },
  async close() {
    await t.store?.close();
    t.store = null;
  },
  /** A worker driven with the engine's own protocol. `keys` overrides the vault's. */
  async worker(vfs = 'opfs', keys = () => t.vault.sqliteKeys()) {
    const w = new Worker(workerUrl, { type: 'module' });
    const channel = await S.attachKeyChannel(w, { keys, vfs });
    let next = 0;
    const waiting = new Map();
    w.onmessage = ({ data }) => waiting.get(data.id)?.(data);
    const send = (data) =>
      new Promise((ok, no) => {
        const id = next++;
        waiting.set(id, (m) => (m.error ? no(new Error(m.error)) : ok(m.data)));
        w.postMessage({ id, data });
      });
    const api = {
      w, channel, send, db: null,
      async open(fileName) { api.db = (await send({ cmd: 'open', fileName })).databaseId; },
      async sql(sql, bindings = []) {
        const { statementId } = await send({ cmd: 'prepare', databaseId: api.db, sql });
        const { rows } = await send({ cmd: 'step', statementId, bindings });
        w.postMessage({ id: next++, data: { cmd: 'close', statementId } });
        return rows;
      },
    };
    return (t.raw = api);
  },
  async opfsFiles() {
    const out = {};
    const walk = async (dir, prefix) => {
      for await (const [name, h] of dir.entries()) {
        if (h.kind === 'directory') await walk(h, prefix + name + '/');
        else out[prefix + name] = await h.getFile().then((f) => f.size, () => 'locked');
      }
    };
    await walk(await navigator.storage.getDirectory(), '');
    return out;
  },
};
window.t = t;
