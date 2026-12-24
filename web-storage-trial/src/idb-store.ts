import {
  exclusively, fieldsOf, holdShared, idbName, normalise,
  type FhirResource, type Query, type ResourceStore,
} from './store.js';
import type { DataKeys, Migrate, Vault } from './vault.js';

type Bytes = Uint8Array<ArrayBuffer>;
/** `k` is HMAC(type, id) and `t` is HMAC(type), so neither ids nor types are readable. */
interface Row {
  k: Bytes;
  t: Bytes;
  iv: Bytes;
  ct: Bytes;
}
interface Keys {
  records: CryptoKey;
  index: CryptoKey;
}

const enc = new TextEncoder();
const dec = new TextDecoder();
const derive = async (k: DataKeys): Promise<Keys> => ({ records: await k.records(), index: await k.index() });

/** IndexedDB with one AES-GCM ciphertext per record. Needs no headers, worker or WebAssembly. */
export class IdbStore implements ResourceStore {
  readonly backend = 'idb';
  private constructor(
    private name: string,
    private db: IDBDatabase,
    private keys: Keys | null,
    private held: { release(): Promise<void> },
  ) {
    db.onversionchange = () => db.close(); // let another tab wipe
  }

  static async open(vault: Vault): Promise<IdbStore> {
    // Until a rotation finishes the data is still wholly under the first key, or wholly under the second.
    const candidates = await Promise.all(vault.dataKeys.map(derive));
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(idbName(vault.name), 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('rows', { keyPath: 'k' }).createIndex('t', 't');
        r.result.createObjectStore('meta');
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    try {
      const check = (await wait(db.transaction('meta').objectStore('meta').get('check'))) as Row | undefined;
      let keys: Keys | undefined;
      if (!check) {
        keys = candidates[0]!;
        const row = await seal(keys, CHECK);
        await commit(db, 'meta', (s) => s.put(row, 'check'));
      } else {
        for (const c of candidates) if (await unseal(c, check).then(() => true, () => false)) keys = c;
      }
      if (!keys) throw new Error('wrong key, or the data is damaged');
      return new IdbStore(vault.name, db, keys, await holdShared(vault.name));
    } catch (e) {
      db.close();
      throw e;
    }
  }

  #keys(): Keys {
    if (!this.keys) throw new Error('The store is closed');
    return this.keys;
  }

  async put(...resources: FhirResource[]) {
    const keys = this.#keys();
    const rows = await Promise.all(resources.map((r) => seal(keys, r)));
    await commit(this.db, 'rows', (s) => rows.forEach((r) => s.put(r)));
  }
  async get(type: string, id: string) {
    const keys = this.#keys();
    const k = await mac(keys, 'id', type, id);
    const row = (await wait(this.db.transaction('rows').objectStore('rows').get(k))) as Row | undefined;
    return row && unseal(keys, row);
  }
  async delete(type: string, id: string) {
    const k = await mac(this.#keys(), 'id', type, id);
    await commit(this.db, 'rows', (s) => s.delete(k));
  }
  async count(type: string) {
    const t = await mac(this.#keys(), 'type', type);
    return wait(this.db.transaction('rows').objectStore('rows').index('t').count(t));
  }
  async search(type: string, q: Query = {}) {
    const keys = this.#keys();
    const t = await mac(keys, 'type', type);
    const rows = (await wait(this.db.transaction('rows').objectStore('rows').index('t').getAll(t))) as Row[];
    const all = await Promise.all(rows.map((r) => unseal(keys, r)));
    const name = q.name && ' ' + normalise(q.name);
    return all
      .map((r) => ({ r, f: fieldsOf(r) }))
      .filter(
        ({ f }) =>
          (!name || (' ' + f.name).includes(name)) &&
          (!q.birthDate || f.birthDate === q.birthDate) &&
          (!q.identifier || f.identifier.includes(`\n${q.identifier}\n`)),
      )
      .sort((a, b) => order(a.f.name, b.f.name) || order(a.r.id, b.r.id))
      .slice(0, q.limit ?? undefined)
      .map(({ r }) => r);
  }

  migrate: Migrate = async (_from, to) => {
    const next = await derive(to);
    const keys = this.#keys();
    await this.held.release();
    try {
      await exclusively(this.name, async () => {
        const check = (await wait(this.db.transaction('meta').objectStore('meta').get('check'))) as Row;
        if (await unseal(next, check).then(() => true, () => false)) return; // already done before a crash
        const rows = (await wait(this.db.transaction('rows').objectStore('rows').getAll())) as Row[];
        const moved = await Promise.all(rows.map(async (r) => seal(next, await unseal(keys, r))));
        const newCheck = await seal(next, CHECK);
        // One transaction: after a crash everything is still under the old key, or all under the new.
        await commit(this.db, ['rows', 'meta'], (_s, t) => {
          t.objectStore('rows').clear();
          moved.forEach((r) => t.objectStore('rows').put(r));
          t.objectStore('meta').put(newCheck, 'check');
        });
      });
      this.keys = next;
    } finally {
      this.held = await holdShared(this.name);
    }
  };

  async close() {
    this.keys = null;
    this.db.close();
    await this.held.release();
  }
}

const CHECK: FhirResource = { resourceType: '#check', id: '#check' };
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

async function mac(keys: Keys, ...parts: string[]): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.sign('HMAC', keys.index, enc.encode(JSON.stringify(parts))));
}

/** The row key is authenticated with the record, so rows cannot be swapped. */
async function seal(keys: Keys, r: FhirResource): Promise<Row> {
  const [k, t] = await Promise.all([mac(keys, 'id', r.resourceType, r.id), mac(keys, 'type', r.resourceType)]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const params = { name: 'AES-GCM', iv, additionalData: k };
  return { k, t, iv, ct: new Uint8Array(await crypto.subtle.encrypt(params, keys.records, enc.encode(JSON.stringify(r)))) };
}
async function unseal(keys: Keys, row: Row): Promise<FhirResource> {
  const params = { name: 'AES-GCM', iv: row.iv, additionalData: row.k };
  return JSON.parse(dec.decode(await crypto.subtle.decrypt(params, keys.records, row.ct)));
}

const wait = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
function commit(db: IDBDatabase, stores: string | string[], run: (s: IDBObjectStore, t: IDBTransaction) => unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, 'readwrite');
    t.oncomplete = () => resolve();
    t.onabort = () => reject(t.error);
    run(t.objectStore(typeof stores === 'string' ? stores : stores[0]!), t);
  });
}
