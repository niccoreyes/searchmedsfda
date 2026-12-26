import { CryptoDigestAlgorithm, digestStringAsync, getRandomBytesAsync } from 'expo-crypto';
import { File } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';

import { device } from './device';
import { hex } from './keys';

const KEY_NAME = 'rx-expo-database-key';

/** SQLite encrypted with SQLCipher. */
async function open(name: string, key: string, tables: string): Promise<SQLite.SQLiteDatabase> {
  // Android makes no backups of the app at all (`allowBackup` in app.json).
  device.keepOutOfBackups(SQLite.defaultDatabaseDirectory);
  const db = await SQLite.openDatabaseAsync(name, { useNewConnection: true });
  try {
    // Without SQLCipher in the build, PRAGMA key is silently ignored and data would be readable.
    if (!(await db.getFirstAsync('PRAGMA cipher_version'))) throw new Error('This build cannot encrypt saved patients, so nothing is saved.');
    await db.execAsync(`PRAGMA key = "x'${key}'"`);
    await db.execAsync(`PRAGMA journal_mode = WAL; PRAGMA secure_delete = ON; ${tables}`);
    return db;
  } catch (error) {
    await db.closeAsync().catch(() => {});
    throw error;
  }
}

const RECORDS = `
  CREATE TABLE IF NOT EXISTS patient (id TEXT PRIMARY KEY, updated TEXT, resource TEXT NOT NULL);
  -- Holds lab tests (ServiceRequest) too.
  CREATE TABLE IF NOT EXISTS medication_request (
    id TEXT PRIMARY KEY, subject TEXT, grouping TEXT, resource TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS by_subject ON medication_request (subject);
  CREATE INDEX IF NOT EXISTS by_group ON medication_request (grouping);
`;

const DRAFT = 'CREATE TABLE IF NOT EXISTS draft (id INTEGER PRIMARY KEY, body TEXT NOT NULL);';

const recordsName = (id: string) => `saved-${id}.db`;
/** Saved patients. Only the unlocked app has the key. */
export const openRecords = (id: string, key: string) => open(recordsName(id), key, RECORDS);
export const deleteRecords = (id: string) => SQLite.deleteDatabaseAsync(recordsName(id)).catch(() => {});

/**
 * What the app needs while it is locked: the prescriber's own details, the unfinished form and forms put
 * away, both sealed once there is a lock, and the wrapped keys. Its own key is random and lives in the
 * Keychain or Keystore. The first trial versions kept saved patients here too.
 */
async function openDevice() {
  let key = await SecureStore.getItemAsync(KEY_NAME);
  if (!key) {
    key = hex(await getRandomBytesAsync(32));
    await SecureStore.setItemAsync(KEY_NAME, key, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  }
  // A phone restored from a backup gets the file of the old phone, but never its key. With the key in the name, it starts a new file.
  const mark = (await digestStringAsync(CryptoDigestAlgorithm.SHA256, key)).slice(0, 12);
  const db = await open(`rx-${mark}.db`, key, `
    ${RECORDS}
    ${DRAFT}
    CREATE TABLE IF NOT EXISTS lock (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS form (id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL);
  `);
  await bringEarlier(db, key);
  return db;
}

/** The one file of the very first trial versions, with the same key. */
const EARLIER = 'rx-expo-fhir.db';
/** Brings what is in it over, before anything is read. Stopped halfway, or if it fails, all is still there for the next start. */
async function bringEarlier(to: SQLite.SQLiteDatabase, key: string) {
  const folder = SQLite.defaultDatabaseDirectory as string;
  if (!new File(folder.startsWith('file:') ? folder : `file://${folder}`, EARLIER).exists) return;
  // Made with a key this phone does not have, it opens for nobody.
  const from = await open(EARLIER, key, `${RECORDS} ${DRAFT}`).catch(() => undefined);
  if (!from) return;
  try {
    // Once it is all here it is never copied again, or a file that could not be emptied would bring back what was deleted since.
    const done = (await to.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version;
    if (!done) await copyRecords(from, to);
    const draft = await from.getFirstAsync<{ body: string }>('SELECT body FROM draft');
    if (draft && !done) await to.runAsync('INSERT OR IGNORE INTO draft VALUES (1, ?)', draft.body);
    await to.execAsync('PRAGMA user_version = 1');
    await from.execAsync('DELETE FROM medication_request; DELETE FROM patient; DELETE FROM draft;');
  } catch {
    return void (await from.closeAsync().catch(() => {}));
  }
  await from.closeAsync().catch(() => {});
  await SQLite.deleteDatabaseAsync(EARLIER).catch(() => {});
}

let opening: Promise<SQLite.SQLiteDatabase> | undefined;
export const deviceFile = () => {
  opening ??= openDevice();
  opening.catch(() => (opening = undefined));
  return opening;
};

interface PatientRow {
  id: string;
  updated: string;
  resource: string;
}
interface RequestRow {
  id: string;
  subject: string;
  grouping: string;
  resource: string;
}

/** How many patients the first trial versions left outside the lock. */
export const countUnlocked = async () => (await (await deviceFile()).getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM patient'))?.n ?? 0;

/** Writes the copy whole, and compares it before the caller may delete the original. A record saved since then is newer and stays. */
async function copyRecords(from: SQLite.SQLiteDatabase, records: SQLite.SQLiteDatabase): Promise<boolean> {
  const patients = await from.getAllAsync<PatientRow>('SELECT id, updated, resource FROM patient');
  const requests = await from.getAllAsync<RequestRow>('SELECT id, subject, grouping, resource FROM medication_request');
  if (!patients.length && !requests.length) return false;
  await records.withTransactionAsync(async () => {
    for (const { id, updated, resource } of patients) await records.runAsync('INSERT OR IGNORE INTO patient VALUES (?, ?, ?)', id, updated, resource);
    for (const { id, subject, grouping, resource } of requests) await records.runAsync('INSERT OR IGNORE INTO medication_request VALUES (?, ?, ?, ?)', id, subject, grouping, resource);
  });
  const there = async (table: string) => new Set((await records.getAllAsync<{ id: string }>(`SELECT id FROM ${table}`)).map(({ id }) => id));
  const [arrived, orders] = [await there('patient'), await there('medication_request')];
  if (!patients.every(({ id }) => arrived.has(id)) || !requests.every(({ id }) => orders.has(id))) throw new Error('The patients saved before could not be moved behind the lock. They are still here.');
  return true;
}

/** Moves the patients of the first trial versions behind the lock. Stopped halfway, it starts again. */
export async function moveBehindLock(records: SQLite.SQLiteDatabase) {
  const from = await deviceFile();
  if (!(await copyRecords(from, records))) return;
  await from.withTransactionAsync(async () => {
    await from.execAsync('DELETE FROM medication_request; DELETE FROM patient;');
  });
  // Nothing of them stays in the file.
  await from.execAsync('PRAGMA wal_checkpoint(TRUNCATE); VACUUM; PRAGMA wal_checkpoint(TRUNCATE);').catch(() => {});
}
