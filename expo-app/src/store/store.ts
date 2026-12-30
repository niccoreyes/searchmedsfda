import type { SQLiteDatabase } from 'expo-sqlite';
import type { Patient } from 'fhir/r4';

import { groupOf, type Request } from '../fhir/map';
import { newId } from '../ids';
import { observable } from '../observable';
import { blankPrescription, hasPatient } from '../prescription';
import { deviceFile } from './database';
import { fromKept, toKept } from './keptForm';
import { awayPart, fateOf, patientPart } from './patientPart';
import { remindOfUnfinished } from './reminder';
import { shareSignatures } from './signatures';
import { ChangedMeanwhile, patientReference, type FhirStore, type KeptForm } from './types';
import { putSealedAway, sealed, unsealed, vaultState, withRecords } from './vault';

const written = observable(0);
const noteWritten = () => written.set(written.get() + 1);

/** The unfinished form as it lies on the phone. Once there is a lock, the part about the patient is sealed. */
interface Draft extends KeptForm {
  sealed?: string;
  /** Written beside it, because it is needed at the start, while the patient cannot be read. */
  fate?: ReturnType<typeof fateOf>;
}

let last: Promise<unknown> = Promise.resolve();
/** Sealing takes a moment: an earlier draft must not land on a later one, and what is read is the last one written. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const mine = last.then(work);
  last = mine.catch(() => {});
  return mine;
}

/** Thousands of rows one at a time would take a phone minutes: each statement takes many, as one list. */
const columns = (n: number) => `SELECT ${Array.from({ length: n }, (_, i) => `json_extract(value, '$[${i}]')`).join(', ')} FROM json_each(?)`;
async function inChunks<T>(all: T[], write: (list: string) => Promise<unknown>, rowOf: (one: T) => string | string[]) {
  let [some, size]: [string[], number] = [[], 0];
  for (const [i, one] of all.entries()) {
    const row = JSON.stringify(rowOf(one));
    some.push(row);
    size += row.length;
    // Each line can hold a photo of a signature.
    if (some.length < 500 && size < 2e6 && i < all.length - 1) continue;
    await write(`[${some.join(',')}]`);
    [some, size] = [[], 0];
  }
}
/** Some at a time, so that a phone never holds the text of all. Returns how many could not be read. */
async function readAll<T>(db: SQLiteDatabase, table: 'patient' | 'medication_request', take: (one: T) => void): Promise<number> {
  let damaged = 0;
  for (let after = 0; ; ) {
    const rows = await db.getAllAsync<{ at: number; resource: string }>(`SELECT rowid AS at, resource FROM ${table} WHERE rowid > ? ORDER BY rowid LIMIT 200`, after);
    if (!rows.length) return damaged;
    after = rows.at(-1)!.at;
    for (const { resource } of rows) {
      try {
        take(JSON.parse(resource) as T);
      } catch {
        damaged++;
      }
    }
  }
}
/** Goes up with every row that this connection changes, and there is no other. */
const changes = async (db: SQLiteDatabase) => (await db.getFirstAsync<{ n: number }>('SELECT total_changes() AS n'))!.n;
interface At {
  db: SQLiteDatabase;
  changes: number;
}

export const store: FhirStore = {
  state: vaultState,
  written,
  save: ({ patient, requests }) => store.putAll([patient], requests.length ? [requests] : []),
  async putAll(patients, groups, seen) {
    // Not the "exclusive" variant: that opens a second connection, which would lack the key.
    await withRecords((db) => db.withTransactionAsync(async () => {
      const then = seen?.at as At | undefined;
      if (then && (then.db !== db || then.changes !== (await changes(db)))) throw new ChangedMeanwhile();
      await inChunks(patients, (list) => db.runAsync(`INSERT OR REPLACE INTO patient ${columns(3)}`, list), (patient) =>
        [patient.id!, patient.meta?.lastUpdated ?? '', JSON.stringify(patient)]);
      const grouped = groups.filter((requests) => groupOf(requests[0]!));
      await inChunks(grouped, (list) => db.runAsync('DELETE FROM medication_request WHERE grouping IN (SELECT value FROM json_each(?))', list), (requests) =>
        groupOf(requests[0]!));
      await inChunks(grouped.flat(), (list) => db.runAsync(`INSERT OR REPLACE INTO medication_request ${columns(4)}`, list), (request) =>
        // Two saved prescriptions can hold a line of one number, when it came from a health record.
        [`${groupOf(request)}/${request.id}`, request.subject.reference ?? '', groupOf(request), JSON.stringify(request)]);
    }));
    noteWritten();
  },
  everything: () =>
    withRecords(async (db) => {
      const [patients, requests, share]: [Patient[], Request[], (request: Request) => Request] = [[], [], shareSignatures()];
      const damaged =
        (await readAll<Patient>(db, 'patient', (patient) => patients.push(patient))) +
        (await readAll<Request>(db, 'medication_request', (request) => requests.push(share(request))));
      return { patients, requests, damaged, seen: { at: { db, changes: await changes(db) } satisfies At } };
    }),
  async patients() {
    const rows = await withRecords((db) => db.getAllAsync<{ resource: string }>(
      'SELECT resource FROM patient ORDER BY updated DESC',
    ));
    return { patients: rows.map((row) => JSON.parse(row.resource) as Patient), damaged: 0 };
  },
  async requestsFor(patientId) {
    const rows = await withRecords((db) => db.getAllAsync<{ resource: string }>(
      'SELECT resource FROM medication_request WHERE subject = ?',
      patientReference(patientId),
    ));
    return rows.map((row) => JSON.parse(row.resource) as Request);
  },
  async requests() {
    const rows = await withRecords((db) => db.getAllAsync<{ resource: string }>('SELECT resource FROM medication_request'));
    return rows.flatMap((row) => {
      try {
        const request = JSON.parse(row.resource) as Request | null;
        return request && typeof request === 'object' ? [request] : [];
      } catch {
        return [];
      }
    });
  },
  async lastSaved(id) {
    const row = await withRecords((db) => db.getFirstAsync<{ resource: string }>(
      'SELECT resource FROM medication_request WHERE grouping = ?',
      id,
    ));
    return row ? ((JSON.parse(row.resource) as Request).meta?.lastUpdated ?? '') : undefined;
  },
  async countPatients() {
    const row = await withRecords((db) => db.getFirstAsync<{ n: number }>(
      'SELECT count(*) AS n FROM patient',
    ));
    return row?.n ?? 0;
  },
  async deletePrescription(id) {
    await withRecords((db) => db.runAsync('DELETE FROM medication_request WHERE grouping = ?', id));
    noteWritten();
  },
  async deletePatients(ids) {
    await withRecords((db) => db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM medication_request WHERE subject IN (SELECT value FROM json_each(?))', JSON.stringify(ids.map(patientReference)));
      await db.runAsync('DELETE FROM patient WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(ids));
    }));
    noteWritten();
  },
  async deleteAll() {
    await withRecords((db) => db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM medication_request');
      await db.runAsync('DELETE FROM patient');
    }));
    noteWritten();
  },
  readDraft: () =>
    inTurn(async () => {
      const row = await (await deviceFile()).getFirstAsync<{ body: string }>('SELECT body FROM draft');
      if (!row) return undefined;
      const { rx, changed, sealed: away } = JSON.parse(row.body) as Draft;
      const kept = away && (await unsealed<Parameters<typeof fromKept>[0]>(away));
      return { rx: { ...rx, ...(kept && fromKept(kept)) }, changed };
    }),
  writeDraft: ({ rx, changed }) =>
    inTurn(async () => {
      const away = hasPatient(rx) ? await sealed(toKept(patientPart(rx))) : undefined;
      const draft: Draft = away ? { rx: { ...blankPrescription(newId, rx), ...(rx.done && { done: rx.done }) }, changed, sealed: away, fate: fateOf(rx) } : { rx, changed };
      await (await deviceFile()).runAsync('INSERT OR REPLACE INTO draft VALUES (1, ?)', JSON.stringify(draft));
    }),
};

/**
 * At the start with a lock: puts the patient of the unfinished form away, still sealed, and leaves only the
 * prescriber's own details. Stopped halfway, it is put away twice, which `bringFormsBack` notices.
 */
export const putDraftAway = () =>
  inTurn(async () => {
    const db = await deviceFile();
    const row = await db.getFirstAsync<{ body: string }>('SELECT body FROM draft');
    if (!row) return;
    const { rx, changed, sealed: away, fate = away ? 'remind' : fateOf(rx) } = JSON.parse(row.body) as Draft;
    // Not sealed yet when it was written just before the lock was set up.
    const body = away ?? (hasPatient(rx) ? await sealed(toKept(awayPart({ ...rx, day: rx.day ?? rx.date }))) : undefined);
    if (!body) return;
    if (fate !== 'drop') await putSealedAway([body]);
    if (fate === 'remind') remindOfUnfinished();
    await db.runAsync('INSERT OR REPLACE INTO draft VALUES (1, ?)', JSON.stringify({ rx: blankPrescription(newId, rx), changed } satisfies Draft));
  });
