/**
 * Gives the database key to the storage worker over a private MessagePort.
 *
 * The OHS engine creates its own worker and has no key message. `installKeyHandoff` therefore wraps
 * the page's `Worker` constructor: our worker says hello, and the wrapper answers it with a port
 * before the engine's own message handler can see it. Workers that never say hello are untouched.
 */
export type Vfs = 'opfs' | 'opfs-sahpool';

export interface HandoffOptions {
  /** Returns fresh copies of the keys to try in order, or null while locked. The copies are wiped. */
  keys: () => Promise<Uint8Array[] | null>;
  vfs?: Vfs;
  /** Absolute URL of the folder holding sqlite3.mjs, with a trailing slash. Default: next to the worker. */
  assetBase?: string;
}

export interface WorkerInfo {
  vfs: string;
  sqlite: string;
  cipher: string;
  open: { fileName: string; journalMode: string; tempStore: number; cipherName: string }[];
}

/** The control side of one storage worker. */
export class KeyChannel {
  #port: MessagePort;
  #next = 0;
  #waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();

  constructor(worker: Worker, options: HandoffOptions) {
    const { port1, port2 } = new MessageChannel();
    this.#port = port1;
    port1.onmessage = async ({ data }) => {
      if (data.op === 'needKey') {
        const keys = await options.keys().catch(() => null);
        port1.postMessage({ op: 'key', ask: data.ask, keys }, keys ? keys.map((k) => k.buffer) : []);
      } else if (data.op === 'done') {
        const w = this.#waiting.get(data.ref);
        this.#waiting.delete(data.ref);
        if (data.error) w?.reject(new Error(data.error));
        else w?.resolve(data.result);
      }
    };
    const config = { vfs: options.vfs ?? 'opfs', assetBase: options.assetBase };
    worker.postMessage({ __rxKeyPort: port2, config }, [port2]);
  }

  #ask<T>(op: string, args: object = {}, transfer: Transferable[] = []): Promise<T> {
    const ref = this.#next++;
    return new Promise<T>((resolve, reject) => {
      this.#waiting.set(ref, { resolve, reject });
      this.#port.postMessage({ op, ref, ...args }, transfer);
    });
  }

  /** Closes every database in the worker. Reload an engine page afterwards. */
  lock = () => this.#ask<void>('lock');
  info = () => this.#ask<WorkerInfo>('info');
  /** Re-encrypts `files` under the last key. All databases in the worker are closed first. */
  rekey = (files: string[], keys: Uint8Array[]) =>
    this.#ask<void>('rekey', { files, keys }, keys.map((k) => k.buffer as ArrayBuffer));
}

const isHello = (e: MessageEvent) => e.data?.__rxHello === 1;

/** Connects a worker this page created itself. Call before the worker can answer (same task). */
export function attachKeyChannel(worker: Worker, options: HandoffOptions): Promise<KeyChannel> {
  return new Promise((resolve) => {
    const onHello = (e: MessageEvent) => {
      if (!isHello(e)) return;
      e.stopImmediatePropagation();
      worker.removeEventListener('message', onHello);
      resolve(new KeyChannel(worker, options));
    };
    worker.addEventListener('message', onHello);
  });
}

export interface InstalledHandoff {
  /** The engine's worker channel, once the engine has started its worker. */
  channel: Promise<KeyChannel>;
  uninstall(): void;
}

/** Must run before the engine opens its database. */
export function installKeyHandoff(options: HandoffOptions): InstalledHandoff {
  const Original = globalThis.Worker;
  let found!: (c: KeyChannel) => void;
  const channel = new Promise<KeyChannel>((r) => (found = r));
  globalThis.Worker = class extends Original {
    constructor(url: string | URL, init?: WorkerOptions) {
      super(url, init);
      void attachKeyChannel(this, options).then(found);
    }
  };
  return { channel, uninstall: () => void (globalThis.Worker = Original) };
}
