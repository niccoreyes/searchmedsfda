import type { Patient } from 'fhir/r4';

import { groupOf, type Request } from '../fhir/map';
import type { Access, Row } from './database.web';
import { StorageTrouble, transact } from './database.web';
import { observable } from '../observable';
import { nameOf, openRecord, sealRecord, type Keys } from './keys.web';
import { shareSignatures } from './signatures';
import { ChangedMeanwhile, patientReference, type FhirStore, type KeptForm } from './types';
import { checkedKeys, checkSame, savedBefore, vaultState } from './vault.web';

const DRAFT = 'rx-expo-draft';

const written = observable(0);
const bump = () => written.set(written.get() + 1);
/** Tells the other open tabs that something was saved or deleted, and not what. */
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('rx-expo-saved') : undefined;
channel?.addEventListener('message', bump);
const noteWritten = () => {
  bump();
  channel?.postMessage('written');
};

const DAMAGED = 'A saved prescription is damaged and cannot be read.';

const openPatient = (keys: Keys, row: Row) => openRecord<Patient>(keys, row, 'patient', row.name);
const openPrescription = (keys: Keys, row: Row) =>
  openRecord<Request[]>(keys, row, 'prescription', row.name, row.patient!).catch(() => {
    throw new StorageTrouble(DAMAGED);
  });

function allRows({ store }: Access, then?: () => void): () => [Row[], Row[]] {
  const [patients, prescriptions] = [store('patients').getAll(), store('prescriptions').getAll()] as [IDBRequest<Row[]>, IDBRequest<Row[]>];
  // They answer in the order they were asked.
  if (then) prescriptions.onsuccess = then;
  return () => [patients.result, prescriptions.result];
}
/** Each time something is saved it gets a new random `iv`. */
const markOf = (rows: [Row[], Row[]]) => rows.map((some) => some.map(({ iv }) => iv.join()).join(' ')).join('/');

/** Asks the browser to keep the data when space is short. Some ask the reader, so nothing waits for it. */
function afterSaving() {
  if (savedBefore.get()) return;
  savedBefore.set(true);
  navigator.storage?.persist?.().catch(() => {});
}

/** IndexedDB, with every patient and every prescription encrypted on its own. See `keys.web.ts`. */
export const store: FhirStore = {
  state: vaultState,
  written,

  save: ({ patient, requests }) => store.putAll([patient], requests.length ? [requests] : []),

  async putAll(patients, groups, seen) {
    const keys = checkedKeys();
    const rows = await Promise.all(
      patients.map(async (patient): Promise<Row> => {
        const name = await nameOf(keys, 'patient', patient.id!);
        return { name, ...(await sealRecord(keys, patient, 'patient', name)) };
      }),
    );
    const prescriptions = await Promise.all(
      groups.filter((requests) => groupOf(requests[0]!)).map(async (requests): Promise<Row> => {
        const [own, patient] = await Promise.all([
          nameOf(keys, 'prescription', groupOf(requests[0]!)),
          nameOf(keys, 'patient', requests[0]!.subject.reference!.slice(patientReference('').length)),
        ]);
        return { name: own, patient, ...(await sealRecord(keys, requests, 'prescription', own, patient)) };
      }),
    );
    await transact('readwrite', (access) => {
      checkSame(access);
      const write = () => {
        rows.forEach((row) => access.store('patients').put(row));
        prescriptions.forEach((row) => access.store('prescriptions').put(row));
      };
      if (!seen) return write();
      // Another tab can have saved since.
      const now = allRows(access, () => (markOf(now()) === seen.at ? write() : access.refuse(new ChangedMeanwhile())));
    });
    afterSaving();
    noteWritten();
  },

  async everything() {
    const keys = checkedKeys();
    const [patients, prescriptions] = await transact('readonly', (access) => {
      checkSame(access);
      return allRows(access);
    });
    const share = shareSignatures();
    const read = await Promise.all(patients.map((row) => openPatient(keys, row).catch(() => undefined)));
    const written = await Promise.all(prescriptions.map((row) => openPrescription(keys, row).then((requests) => requests.map(share), () => undefined)));
    const whole = <T,>(all: (T | undefined)[]) => all.filter((one) => one !== undefined);
    return {
      patients: whole(read),
      requests: whole(written).flat(),
      damaged: [...read, ...written].filter((one) => one === undefined).length,
      seen: { at: markOf([patients, prescriptions]) },
    };
  },

  async patients() {
    const keys = checkedKeys();
    const rows = await transact('readonly', (access) => {
      checkSame(access);
      const all = access.store('patients').getAll() as IDBRequest<Row[]>;
      return () => all.result;
    });
    const read = await Promise.all(rows.map((row) => openPatient(keys, row).catch(() => undefined)));
    const patients = read.filter((patient) => patient !== undefined);
    const saved = (patient: Patient) => patient.meta?.lastUpdated ?? '';
    return { patients: patients.sort((a, b) => (saved(a) < saved(b) ? 1 : -1)), damaged: read.length - patients.length };
  },

  async requestsFor(patientId) {
    const keys = checkedKeys();
    const name = await nameOf(keys, 'patient', patientId);
    const rows = await transact('readonly', (access) => {
      checkSame(access);
      const all = access.store('prescriptions').index('patient').getAll(name) as IDBRequest<Row[]>;
      return () => all.result;
    });
    return (await Promise.all(rows.map((row) => openPrescription(keys, row)))).flat();
  },

  async requests() {
    const keys = checkedKeys();
    const rows = await transact('readonly', (access) => {
      checkSame(access);
      const all = access.store('prescriptions').getAll() as IDBRequest<Row[]>;
      return () => all.result;
    });
    return (await Promise.all(rows.map((row) => openPrescription(keys, row).catch(() => [])))).flat();
  },

  async lastSaved(id) {
    const keys = checkedKeys();
    const name = await nameOf(keys, 'prescription', id);
    const row = await transact('readonly', (access) => {
      checkSame(access);
      const own = access.store('prescriptions').get(name) as IDBRequest<Row | undefined>;
      return () => own.result;
    });
    if (!row) return undefined;
    const requests = await openPrescription(keys, row).catch(() => []);
    return requests[0]?.meta?.lastUpdated ?? '';
  },

  async countPatients() {
    checkedKeys();
    return transact('readonly', (access) => {
      checkSame(access);
      const count = access.store('patients').count();
      return () => count.result;
    });
  },

  async deletePrescription(id) {
    const name = await nameOf(checkedKeys(), 'prescription', id);
    await transact<void>('readwrite', (access) => {
      checkSame(access);
      access.store('prescriptions').delete(name);
    });
    noteWritten();
  },

  async deletePatients(ids) {
    const keys = checkedKeys();
    const names = await Promise.all(ids.map((id) => nameOf(keys, 'patient', id)));
    await transact<void>('readwrite', (access) => {
      checkSame(access);
      const prescriptions = access.store('prescriptions');
      names.forEach((name) => {
        access.store('patients').delete(name);
        const own = prescriptions.index('patient').getAllKeys(name);
        own.onsuccess = () => own.result.forEach((key) => prescriptions.delete(key));
      });
    });
    noteWritten();
  },

  async deleteAll() {
    checkedKeys();
    await transact<void>('readwrite', (access) => {
      checkSame(access);
      access.store('patients').clear();
      access.store('prescriptions').clear();
    });
    noteWritten();
  },

  // localStorage, because it finishes writing even while the page is being closed or reloaded. It is
  // not encrypted: `keeping.web.ts` takes the patient out of it.
  async readDraft() {
    const kept = localStorage.getItem(DRAFT);
    const form = kept ? (JSON.parse(kept) as Partial<KeptForm>) : {};
    return form.rx ? { rx: form.rx, changed: form.changed ?? 0 } : undefined;
  },

  async writeDraft(form) {
    localStorage.setItem(DRAFT, JSON.stringify(form));
  },
};
