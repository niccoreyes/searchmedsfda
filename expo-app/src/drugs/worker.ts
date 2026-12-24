/** Web only: owns the drug list so that reading and searching stay off the page thread. */
import { DrugEngine } from './engine';
import { compareVersions, Pack } from './pack';
import { refreshDrugs } from './refresh';
import type { DrugListInfo } from './client.types';

export type WorkerRequest =
  | { type: 'load'; shipped: ArrayBuffer | null }
  | { type: 'search'; query: string }
  | { type: 'refresh' };

interface StoredPack {
  version: string;
  gzip: ArrayBuffer;
}

let engine: DrugEngine | undefined;
let source: DrugListInfo['source'] = 'shipped';
const stored = readStored().catch(() => undefined);

self.onmessage = async ({ data }: MessageEvent<{ id: number; request: WorkerRequest }>) => {
  try {
    self.postMessage({ id: data.id, value: await handle(data.request) });
  } catch (error) {
    self.postMessage({ id: data.id, error: String(error) });
  }
};

async function handle(request: WorkerRequest) {
  switch (request.type) {
    case 'load':
      return load(request.shipped);
    case 'search':
      return engine!.search(request.query);
    case 'refresh': {
      const outcome = await refreshDrugs(engine!.version);
      if (outcome.status === 'updated') {
        const next = new DrugEngine(new Pack(outcome.packText));
        await writeStored({ version: outcome.version, gzip: await gzip(outcome.packText) });
        next.warm();
        engine = next;
        source = 'downloaded';
      }
      return { state: outcome.status, info: info() };
    }
  }
}

async function load(shipped: ArrayBuffer | null): Promise<DrugListInfo> {
  let shippedEngine: DrugEngine | undefined;
  const saved = await stored;
  // The shipped version is only known once unpacked, so a saved list is compared after that.
  if (shipped) shippedEngine = new DrugEngine(new Pack(await gunzip(shipped)));
  if (saved && (!shippedEngine || compareVersions(saved.version, shippedEngine.version) > 0)) {
    try {
      engine = new DrugEngine(new Pack(await gunzip(saved.gzip)));
      source = 'downloaded';
    } catch (error) {
      console.warn('The downloaded drug list could not be read; using the shipped one.', error);
    }
  }
  engine ??= shippedEngine;
  if (!engine) throw new Error('No drug list is available');
  setTimeout(() => engine?.warm());
  return info();
}

const info = (): DrugListInfo => ({ version: engine!.version, count: engine!.count, source });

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

async function writeStored(pack: StoredPack): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('packs', 'readwrite');
    transaction.objectStore('packs').put(pack, 'current');
    transaction.oncomplete = () => resolve();
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}
