import { ChangedMeanwhile } from './types';
import type { Envelope, Sealed, SealedForm, Bytes } from './keys.web';

/** One encrypted record. `name` stands for its id, `patient` for the patient a prescription belongs to. */
export interface Row extends Sealed {
  name: Bytes;
  patient?: Bytes;
}

/** `stored` holds the keys, `forms` the unfinished forms put away while locked. */
interface Stores {
  stored: Envelope;
  patients: Row;
  prescriptions: Row;
  forms: SealedForm;
}
type StoreName = keyof Stores;
const ALL: StoreName[] = ['stored', 'patients', 'prescriptions', 'forms'];

const ENVELOPE = 'keys';

/** Something about storage the doctor should read. The message says what to do. */
export class StorageTrouble extends Error {}

function explain(reason: unknown): Error {
  if (reason instanceof StorageTrouble || reason instanceof ChangedMeanwhile) return reason;
  const name = (reason as Error | null)?.name;
  if (name === 'QuotaExceededError') return new StorageTrouble('This browser’s storage is full. Free some space on this device and try again.');
  if (name === 'SecurityError' || name === 'NotAllowedError') {
    return new StorageTrouble('This browser blocks storage for this page. A private window or its privacy settings can cause that.');
  }
  return new StorageTrouble('This browser’s storage did not answer. Reload the page and try again.');
}

let connection: Promise<IDBDatabase> | undefined;

function connect(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rx-patients', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('stored');
      db.createObjectStore('patients', { keyPath: 'name' });
      db.createObjectStore('prescriptions', { keyPath: 'name' }).createIndex('patient', 'patient');
      db.createObjectStore('forms', { autoIncrement: true });
    };
    request.onsuccess = () => {
      const db = request.result;
      const forget = () => (connection = undefined);
      // Phones close it for apps in the background; clearing the site's data closes it too.
      db.onclose = forget;
      db.onversionchange = () => {
        db.close();
        forget();
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
  connection.catch(() => (connection = undefined));
  return connection;
}

export interface Access {
  envelope: Envelope | undefined;
  store: (name: StoreName) => IDBObjectStore;
  /** Undoes everything done in this transaction and rejects with `reason`. */
  refuse: (reason: Error) => void;
}

/**
 * Runs `work` in one transaction, after reading the keys in that same transaction, so that no other
 * tab can replace them in between. Resolves once everything is on disk; a failure changes nothing.
 */
export async function transact<T>(mode: IDBTransactionMode, work: (access: Access) => (() => T) | void): Promise<T> {
  const run = (db: IDBDatabase) =>
    new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(ALL, mode, { durability: 'strict' });
      let result: (() => T) | void;
      let refused: unknown;
      const refuse = (reason: unknown) => {
        refused = reason;
        transaction.abort();
      };
      transaction.oncomplete = () => resolve(result?.() as T);
      transaction.onabort = () => reject(refused ?? transaction.error);
      const store = (name: StoreName) => transaction.objectStore(name);
      const read = store('stored').get(ENVELOPE) as IDBRequest<Envelope | undefined>;
      read.onsuccess = () => {
        try {
          result = work({ envelope: read.result, store, refuse });
        } catch (error) {
          refuse(error);
        }
      };
    });
  try {
    try {
      return await run(await connect());
    } catch (reason) {
      // The browser closed the connection without saying so.
      if ((reason as Error | null)?.name !== 'InvalidStateError') throw reason;
      connection = undefined;
      return await run(await connect());
    }
  } catch (reason) {
    throw explain(reason);
  }
}

export const putEnvelope = ({ store }: Access, envelope: Envelope) => store('stored').put(envelope, ENVELOPE);

export const eraseAll = () => transact<void>('readwrite', ({ store }) => ALL.forEach((name) => store(name).clear()));

/** The unencrypted store of an earlier trial build. It was never released. */
export const removeTrialStore = () => {
  try {
    indexedDB.deleteDatabase('rx-expo-fhir');
  } catch {
    // Storage is blocked, so there is nothing to remove.
  }
};
