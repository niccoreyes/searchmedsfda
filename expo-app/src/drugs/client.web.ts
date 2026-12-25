import type { DrugClient } from './client.types';
import type { WorkerRequest } from './worker';

const worker = new Worker(new URL('./worker', window.location.href));
interface Call {
  resolve(value: unknown): void;
  reject(error: Error): void;
  onDownload?: (() => void) | undefined;
}
const waiting = new Map<number, Call>();
let nextId = 0;

worker.onmessage = ({ data }) => {
  const call = waiting.get(data.id);
  if (data.downloading) return call?.onDownload?.();
  waiting.delete(data.id);
  if (data.error === undefined) call?.resolve(data.value);
  else call?.reject(new Error(data.error));
};
worker.onerror = (event) => {
  for (const call of waiting.values()) call.reject(new Error(event.message || 'Search stopped'));
  waiting.clear();
};

function ask<T>(request: WorkerRequest, transfer: Transferable[] = [], onDownload?: () => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve: resolve as (value: unknown) => void, reject, onDownload });
    worker.postMessage({ id, request }, transfer);
  });
}

/** The page head preloads this file, so the download overlaps with the app code. */
async function fetchShipped(): Promise<ArrayBuffer> {
  const response = await fetch(require('../../assets/data/drugs.packgz') as string);
  if (!response.ok) throw new Error(`Drug list: HTTP ${response.status}`);
  return response.arrayBuffer();
}

let loading: ReturnType<DrugClient['ready']> | undefined;

export const drugClient: DrugClient = {
  ready() {
    loading ??= fetchShipped()
      .catch(() => null)
      .then((shipped) => ask({ type: 'load', shipped }, shipped ? [shipped] : []));
    // Let a retry start again after a failure.
    loading.catch(() => (loading = undefined));
    return loading as ReturnType<DrugClient['ready']>;
  },
  search: (query, options) => ask({ type: 'search', query, options }),
  hear: (said, picks) => ask({ type: 'hear', said, picks }),
  mark: (lists, priced) => ask({ type: 'mark', lists, priced }),
  async refresh(force = false, onDownload) {
    const info = await this.ready();
    try {
      return await ask({ type: 'refresh', force }, [], onDownload);
    } catch {
      return { state: 'failed', info };
    }
  },
  async loadFile(name, text) {
    await this.ready();
    return ask({ type: 'loadFile', name, text });
  },
  async restoreShipped() {
    await this.ready();
    const shipped = await fetchShipped();
    return ask({ type: 'restoreShipped', shipped }, [shipped]);
  },
};
