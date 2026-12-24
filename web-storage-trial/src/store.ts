/** One small interface over the encrypted storage options, for a TypeScript app. */
import { IdbStore } from './idb-store.js';
import { SqliteStore } from './sqlite-store.js';
import type { Vault } from './vault.js';

export interface FhirResource {
  resourceType: string;
  id: string;
  [key: string]: unknown;
}

/** Conditions are combined with AND. Results are sorted by name, then id. */
export interface Query {
  /** Matches the start of any word in any of the names, ignoring case. */
  name?: string;
  birthDate?: string;
  identifier?: string;
  limit?: number;
}

export interface ResourceStore {
  readonly backend: Backend;
  /** Creates or replaces. All or nothing. */
  put(...resources: FhirResource[]): Promise<void>;
  get(type: string, id: string): Promise<FhirResource | undefined>;
  delete(type: string, id: string): Promise<void>;
  search(type: string, query?: Query): Promise<FhirResource[]>;
  count(type: string): Promise<number>;
  /** Pass to `Vault.rotateDataKey`. Refused while another tab has the store open. */
  migrate: import('./vault.js').Migrate;
  /** Closes the database and drops the keys this store holds. */
  close(): Promise<void>;
}

/**
 * - `opfs`: encrypted SQLite. Several tabs. The page must be cross-origin isolated (COOP and COEP).
 * - `opfs-sahpool`: encrypted SQLite, faster, no special headers, but only one tab at a time.
 * - `idb`: IndexedDB with AES-GCM per record. Works everywhere tested. Search decrypts every record.
 */
export type Backend = 'opfs' | 'opfs-sahpool' | 'idb';

export interface StoreOptions {
  vault: Vault;
  /** `auto` picks `opfs` where it works, otherwise `idb`, and remembers the choice in the vault. */
  backend?: Backend | 'auto';
  /** URL of the built storage worker. Needed for the SQLite backends. */
  workerUrl?: string | URL;
  /** Folder holding sqlite3.mjs, with a trailing slash. Default: `sqlite3mc/` next to the worker. */
  assetBase?: string;
}

export async function openStore(options: StoreOptions): Promise<ResourceStore> {
  const { vault } = options;
  const wanted = options.backend ?? 'auto';
  const saved = vault.backend as Backend | undefined;
  if (saved && wanted !== 'auto' && wanted !== saved) {
    throw new Error(`This vault's data is in '${saved}', not '${wanted}'`);
  }
  const open = (b: Backend): Promise<ResourceStore> =>
    b === 'idb' ? IdbStore.open(vault) : SqliteStore.open(b, options);
  if (saved) return open(saved); // never fall back: that would show an empty store beside the real one
  let store: ResourceStore;
  if (wanted !== 'auto') store = await open(wanted);
  else if (!globalThis.crossOriginIsolated || !options.workerUrl) store = await open('idb');
  else store = await open('opfs').catch(() => open('idb'));
  await vault.setBackend(store.backend);
  return store;
}

/** Deletes the wrapped keys first, then the data. For a forgotten passphrase or signing out for good. */
export async function wipe(vault: Vault, extraFiles: string[] = []): Promise<void> {
  await vault.destroy();
  const root = await navigator.storage?.getDirectory?.().catch(() => null);
  for (const file of [sqliteFile(vault.name), ...extraFiles]) {
    for (const suffix of ['', '-journal', '-wal', '-shm']) await root?.removeEntry(file + suffix).catch(notFoundOk);
  }
  await root?.removeEntry('.rx-sahpool', { recursive: true }).catch(notFoundOk);
  await new Promise<void>((resolve, reject) => {
    const r = indexedDB.deleteDatabase(idbName(vault.name));
    r.onsuccess = () => resolve();
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('Close other tabs first'));
  });
}
const notFoundOk = (e: DOMException) => {
  if (e.name !== 'NotFoundError') throw e;
};

export const sqliteFile = (vaultName: string) => `rx-${vaultName}.db`;
export const idbName = (vaultName: string) => `rx-records-${vaultName}`;

/** What search looks at. Both backends use the same rules. */
export interface Fields {
  name: string;
  birthDate: string;
  identifier: string;
}
export function fieldsOf(r: FhirResource): Fields {
  const names = [(r.name as any) ?? []].flat() as any[];
  const words = names.flatMap((n) =>
    typeof n === 'string' ? [n] : [n.family, ...(n.given ?? []), ...(n.family || n.given ? [] : [n.text])],
  );
  const ids = ([(r.identifier as any) ?? []].flat() as any[]).map((i) => i.value).filter(Boolean);
  return {
    name: normalise(words.filter(Boolean).join(' ')),
    birthDate: (r.birthDate as string) ?? '',
    identifier: ids.length ? `\n${ids.join('\n')}\n` : '',
  };
}
export const normalise = (s: string) => s.toLowerCase().trim().split(/\s+/).join(' ');

/** Held for as long as a store is open, so a key rotation can tell that no other tab is using it. */
export async function holdShared(vaultName: string): Promise<{ release(): Promise<void> }> {
  let release!: () => void;
  const until = new Promise<void>((r) => (release = r));
  let done!: Promise<unknown>;
  await new Promise<void>((acquired, reject) => {
    done = navigator.locks.request(`rx-store-${vaultName}`, { mode: 'shared' }, () => (acquired(), until));
    done.catch(reject);
  });
  return { release: async () => (release(), void (await done)) };
}
export async function exclusively(vaultName: string, run: () => Promise<void>): Promise<void> {
  await navigator.locks.request(`rx-store-${vaultName}`, { ifAvailable: true }, async (lock) => {
    if (!lock) throw new Error('Close other tabs that use this data first');
    await run();
  });
}
