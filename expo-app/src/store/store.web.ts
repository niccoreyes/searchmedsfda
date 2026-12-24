import type { MedicationRequest, Patient } from 'fhir/r4';

import type { Prescription } from '../prescription';
import { patientReference, type FhirStore } from './types';

const DRAFT = 'rx-expo-draft';

/** IndexedDB. The browser does not encrypt it: anyone using this browser profile can read it. */
class IndexedDbStore implements FhirStore {
  readonly protection = 'not encrypted';
  private database: Promise<IDBDatabase> | undefined;

  private open(): Promise<IDBDatabase> {
    this.database ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('rx-expo-fhir', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('Patient', { keyPath: 'id' }).createIndex(
          'updated',
          'meta.lastUpdated',
        );
        const requests = db.createObjectStore('MedicationRequest', { keyPath: 'id' });
        requests.createIndex('subject', 'subject.reference');
        requests.createIndex('group', 'groupIdentifier.value');
      };
      request.onsuccess = () => {
        // Lets another tab upgrade the database instead of waiting for this one to close.
        request.result.onversionchange = () => {
          request.result.close();
          this.database = undefined;
        };
        resolve(request.result);
      };
      request.onerror = () => {
        this.database = undefined;
        reject(request.error);
      };
    });
    return this.database;
  }

  private async write(stores: string[], work: (transaction: IDBTransaction) => void) {
    const transaction = (await this.open()).transaction(stores, 'readwrite');
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
    work(transaction);
    return done;
  }

  private async read<T>(store: string, work: (s: IDBObjectStore) => IDBRequest): Promise<T> {
    const request = work((await this.open()).transaction(store).objectStore(store));
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result as T);
      request.onerror = () => reject(request.error);
    });
  }

  save: FhirStore['save'] = ({ patient, requests }) =>
    this.write(['Patient', 'MedicationRequest'], (transaction) => {
      transaction.objectStore('Patient').put(patient);
      const lines = transaction.objectStore('MedicationRequest');
      const group = requests[0]?.groupIdentifier?.value;
      if (!group) return;
      const old = lines.index('group').getAllKeys(group);
      old.onsuccess = () => {
        for (const key of old.result) lines.delete(key);
        for (const request of requests) lines.put(request);
      };
    });

  async patients() {
    const oldestFirst = await this.read<Patient[]>('Patient', (s) => s.index('updated').getAll());
    return oldestFirst.reverse();
  }

  requestsFor = (patientId: string) =>
    this.read<MedicationRequest[]>('MedicationRequest', (s) =>
      s.index('subject').getAll(patientReference(patientId)),
    );

  countPatients = () => this.read<number>('Patient', (s) => s.count());

  // localStorage, because it finishes writing even while the page is being closed or reloaded.
  async readDraft() {
    const draft = localStorage.getItem(DRAFT);
    return draft ? (JSON.parse(draft) as Prescription) : undefined;
  }

  async writeDraft(draft: Prescription) {
    localStorage.setItem(DRAFT, JSON.stringify(draft));
  }
}

export const store: FhirStore = new IndexedDbStore();
