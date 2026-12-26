import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import type { Patient } from 'fhir/r4';

import { groupOf, type Request } from '../fhir/map';
import { observable } from '../observable';
import { patientReference, type FhirStore, type KeptForm, type StoreState } from './types';

const KEY_NAME = 'rx-expo-database-key';

/** SQLite encrypted with SQLCipher. The key is random and lives in the Keychain or Keystore. */
async function open(): Promise<SQLite.SQLiteDatabase> {
  let key = await SecureStore.getItemAsync(KEY_NAME);
  if (!key) {
    const bytes = await getRandomBytesAsync(32);
    key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    await SecureStore.setItemAsync(KEY_NAME, key, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  }
  const db = await SQLite.openDatabaseAsync('rx-expo-fhir.db');
  // Without SQLCipher in the build, PRAGMA key is silently ignored and data would be readable.
  if (!(await db.getFirstAsync('PRAGMA cipher_version'))) {
    throw new Error('This build cannot encrypt saved patients, so nothing is saved.');
  }
  await db.execAsync(`PRAGMA key = "x'${key}'"`);
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS patient (id TEXT PRIMARY KEY, updated TEXT, resource TEXT NOT NULL);
    -- Holds lab tests (ServiceRequest) too.
    CREATE TABLE IF NOT EXISTS medication_request (
      id TEXT PRIMARY KEY, subject TEXT, grouping TEXT, resource TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS by_subject ON medication_request (subject);
    CREATE INDEX IF NOT EXISTS by_group ON medication_request (grouping);
    CREATE TABLE IF NOT EXISTS draft (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
  `);
  return db;
}

let opening: Promise<SQLite.SQLiteDatabase> | undefined;
const database = () => {
  opening ??= open();
  opening.catch(() => (opening = undefined));
  return opening;
};

const written = observable(0);
const noteWritten = () => written.set(written.get() + 1);

export const store: FhirStore = {
  state: observable<StoreState>('unlocked'),
  written,
  async save({ patient, requests }) {
    const db = await database();
    // Not the "exclusive" variant: that opens a second connection, which would lack the key.
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        'INSERT OR REPLACE INTO patient VALUES (?, ?, ?)',
        patient.id!,
        patient.meta?.lastUpdated ?? '',
        JSON.stringify(patient),
      );
      const group = requests[0] && groupOf(requests[0]);
      if (!group) return;
      await db.runAsync('DELETE FROM medication_request WHERE grouping = ?', group);
      for (const request of requests) {
        await db.runAsync(
          'INSERT OR REPLACE INTO medication_request VALUES (?, ?, ?, ?)',
          request.id!,
          request.subject.reference ?? '',
          group,
          JSON.stringify(request),
        );
      }
    });
    noteWritten();
  },
  async patients() {
    const rows = await (await database()).getAllAsync<{ resource: string }>(
      'SELECT resource FROM patient ORDER BY updated DESC',
    );
    return { patients: rows.map((row) => JSON.parse(row.resource) as Patient), damaged: 0 };
  },
  async requestsFor(patientId) {
    const rows = await (await database()).getAllAsync<{ resource: string }>(
      'SELECT resource FROM medication_request WHERE subject = ?',
      patientReference(patientId),
    );
    return rows.map((row) => JSON.parse(row.resource) as Request);
  },
  async requests() {
    const rows = await (await database()).getAllAsync<{ resource: string }>('SELECT resource FROM medication_request');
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
    const row = await (await database()).getFirstAsync<{ resource: string }>(
      'SELECT resource FROM medication_request WHERE grouping = ?',
      id,
    );
    return row ? ((JSON.parse(row.resource) as Request).meta?.lastUpdated ?? '') : undefined;
  },
  async countPatients() {
    const row = await (await database()).getFirstAsync<{ n: number }>(
      'SELECT count(*) AS n FROM patient',
    );
    return row?.n ?? 0;
  },
  async deletePrescription(id) {
    await (await database()).runAsync('DELETE FROM medication_request WHERE grouping = ?', id);
    noteWritten();
  },
  async deletePatient(id) {
    const db = await database();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM medication_request WHERE subject = ?', patientReference(id));
      await db.runAsync('DELETE FROM patient WHERE id = ?', id);
    });
    noteWritten();
  },
  async deleteAll() {
    const db = await database();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM medication_request');
      await db.runAsync('DELETE FROM patient');
    });
    noteWritten();
  },
  async readDraft() {
    const row = await (await database()).getFirstAsync<{ body: string }>('SELECT body FROM draft');
    return row ? (JSON.parse(row.body) as KeptForm) : undefined;
  },
  async writeDraft(form) {
    await (await database()).runAsync(
      'INSERT OR REPLACE INTO draft VALUES (1, ?)',
      JSON.stringify(form),
    );
  },
};
