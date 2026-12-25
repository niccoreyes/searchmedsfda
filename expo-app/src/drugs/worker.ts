/** Web only: owns the drug list so that reading and searching stay off the page thread. */
import { listFromCsv } from './csvFile';
import { DrugEngine } from './engine';
import { compareVersions, Pack } from './pack';
import type { SearchOptions } from './query';
import { refreshDrugs } from './refresh';
import type { DrugListInfo } from './client.types';
import type { GamotPack } from '../market/pack';
import type { Priced } from '../market/pricePack';
import type { Picks } from '../voice/ear';

export type WorkerRequest =
  | { type: 'load'; shipped: ArrayBuffer | null }
  | { type: 'search'; query: string; options?: Partial<SearchOptions> | undefined }
  | { type: 'hear'; said: string; picks?: Picks | undefined }
  | { type: 'mark'; lists: GamotPack | undefined; priced: Priced }
  | { type: 'refresh'; force: boolean }
  | { type: 'loadFile'; name: string; text: string }
  | { type: 'restoreShipped'; shipped: ArrayBuffer };

interface StoredPack {
  version: string;
  gzip: ArrayBuffer;
  /** Missing in lists stored before files could be loaded. */
  source?: 'server' | 'file';
  name?: string;
}

let engine: DrugEngine | undefined;
let lists: GamotPack | undefined;
let priced: Priced = [];
let details: Pick<DrugListInfo, 'source' | 'name' | 'lostFile'> = { source: 'shipped' };
/** Counts changes of list, so that a slow download cannot undo a later choice. */
let generation = 0;
const stored = readStored().catch(() => undefined);

self.onmessage = async ({ data }: MessageEvent<{ id: number; request: WorkerRequest }>) => {
  try {
    self.postMessage({ id: data.id, value: await handle(data.request, data.id) });
  } catch (error) {
    self.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};

async function handle(request: WorkerRequest, id: number) {
  switch (request.type) {
    case 'load':
      return load(request.shipped);
    case 'search':
      return engine!.search(request.query, request.options);
    case 'hear':
      return engine!.hear(request.said, request.picks);
    case 'mark':
      ({ lists, priced } = request);
      return engine!.mark(lists, priced);
    case 'refresh':
      return refresh(request.force, () => self.postMessage({ id, downloading: true }));
    case 'loadFile': {
      const { version, packText } = listFromCsv(request.text);
      const next = new DrugEngine(new Pack(packText));
      const zipped = await gzip(packText);
      use(next, { source: 'file', name: request.name });
      const kept = await writeStored({ version, gzip: zipped, source: 'file', name: request.name }).then(
        () => true,
        () => false,
      );
      return { info: info(), kept };
    }
    case 'restoreShipped': {
      const next = new DrugEngine(new Pack(await gunzip(request.shipped)));
      use(next, { source: 'shipped' });
      await writeStored(undefined).catch(() => {});
      return info();
    }
  }
}

function use(next: DrugEngine, from: typeof details) {
  generation++;
  engine = next;
  next.mark(lists, priced);
  details = from;
  setTimeout(() => next.warm());
}

async function refresh(force: boolean, onDownload: () => void) {
  if (details.source === 'file' && !force) return { state: 'idle', info: info() };
  const started = generation;
  const outcome = await refreshDrugs(force ? '' : engine!.version, onDownload);
  if (outcome.status === 'updated') {
    const next = new DrugEngine(new Pack(outcome.packText));
    const zipped = await gzip(outcome.packText);
    if (generation !== started) return { state: 'idle', info: info() };
    use(next, { source: 'server' });
    await writeStored({ version: outcome.version, gzip: zipped, source: 'server' }).catch((error) =>
      console.warn('The downloaded drug list was not kept.', error),
    );
  }
  return { state: outcome.status, info: info() };
}

async function load(shipped: ArrayBuffer | null): Promise<DrugListInfo> {
  let shippedEngine: DrugEngine | undefined;
  const saved = await stored;
  const file = saved?.source === 'file';
  // The shipped version is only known once unpacked, so a downloaded list is compared after that.
  if (shipped && !file) shippedEngine = new DrugEngine(new Pack(await gunzip(shipped)));
  if (saved && (file || !shippedEngine || compareVersions(saved.version, shippedEngine.version) > 0)) {
    try {
      engine = new DrugEngine(new Pack(await gunzip(saved.gzip)));
      details = file ? { source: 'file', name: saved.name! } : { source: 'server' };
    } catch (error) {
      console.warn('The stored drug list could not be read; using the shipped one.', error);
      if (file) details = { source: 'shipped', lostFile: saved.name! };
    }
  }
  if (!engine && !shippedEngine && shipped) shippedEngine = new DrugEngine(new Pack(await gunzip(shipped)));
  engine ??= shippedEngine;
  if (!engine) throw new Error('No drug list is available');
  setTimeout(() => engine?.warm());
  return info();
}

const info = (): DrugListInfo => ({ version: engine!.version, count: engine!.listed, ...details });

const gunzip = (bytes: ArrayBuffer) =>
  new Response(
    new Response(bytes).body!.pipeThrough(new DecompressionStream('gzip')),
  ).text();

const gzip = (text: string) =>
  new Response(
    new Response(text).body!.pipeThrough(new CompressionStream('gzip')),
  ).arrayBuffer();

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rx-expo-drugs', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('packs');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readStored(): Promise<StoredPack | undefined> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction('packs').objectStore('packs').get('current');
    request.onsuccess = () => resolve(request.result as StoredPack | undefined);
    request.onerror = () => reject(request.error);
  });
}

/** `undefined` removes the stored list. */
async function writeStored(pack: StoredPack | undefined): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('packs', 'readwrite');
    const packs = transaction.objectStore('packs');
    if (pack) packs.put(pack, 'current');
    else packs.delete('current');
    transaction.oncomplete = () => resolve();
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}
