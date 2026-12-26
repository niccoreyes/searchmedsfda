import type { SQLiteDatabase } from 'expo-sqlite';

import { observable } from '../observable';
import { countUnlocked, deleteRecords, deviceFile, moveBehindLock, openRecords } from './database';
import { device } from './device';
import {
  createEnvelope, openForm, openWithPasskey, openWithPassphrase, sealForm, SensorChanged, withNewPassphrase, withPasskey, withSensorAgain, type Envelope, type Keys,
} from './keys';
import type { StoreState } from './types';

/** The lock of saved patients on phones. `vault.web.ts` is the one of browsers, with the same functions. */
export const vaultState = observable<StoreState>('none');
/** What unlocks, and how many forms are locked away. */
export const vaultInfo = observable({ passphrase: false, passkey: false, forms: 0 });
/** Only a browser can lose what was saved by itself. */
export const savedBefore = { get: () => false };
export const gone = () => new Error('The saved patients are not here any more.');

let envelope: Envelope | undefined;
let keys: Keys | undefined;
let records: SQLiteDatabase | undefined;
/** Whether the phone gave the key out no more, so that the passphrase sets it up again. */
let sensorChanged = false;

const LOCKED = 'Saved patients are locked. Unlock them first.';

let last: Promise<unknown> = Promise.resolve();
/**
 * Every use of saved patients goes through here, one after the other: a transaction holds whatever is
 * written on the connection meanwhile, so another save would be undone with it. Locking waits for the last.
 */
export function withRecords<T>(work: (db: SQLiteDatabase) => Promise<T>): Promise<T> {
  const db = records;
  if (!db) return Promise.reject(new Error(LOCKED));
  const job = last.then(() => work(db));
  last = job.catch(() => {});
  return job;
}

async function readStored() {
  const db = await deviceFile();
  const row = await db.getFirstAsync<{ body: string }>('SELECT body FROM lock');
  const forms = (await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM form'))?.n ?? 0;
  return { stored: row ? (JSON.parse(row.body) as Envelope) : undefined, forms };
}

function adopt(stored: Envelope | undefined, forms: number) {
  envelope = stored;
  vaultInfo.set({ passphrase: Boolean(stored?.passphrase), passkey: Boolean(stored?.passkey), forms });
  const next = !stored ? 'none' : records ? 'unlocked' : 'locked';
  if (next !== vaultState.get()) vaultState.set(next);
}

export async function refresh(): Promise<StoreState> {
  const { stored, forms } = await readStored();
  adopt(stored, forms);
  return vaultState.get();
}

let first: Promise<unknown> | undefined;
/** What the draft is sealed for, or nothing before there is a lock. */
async function currentEnvelope() {
  first ??= refresh();
  first.catch(() => (first = undefined));
  await first;
  return envelope;
}
/** Seals something that only the unlocked app may read. Nothing while there is no lock. */
export async function sealed(value: unknown): Promise<string | undefined> {
  const stored = await currentEnvelope();
  return stored && sealForm(stored, value);
}
/** Nothing while locked. */
export const unsealed = async <T>(text: string): Promise<T | undefined> => (envelope && keys ? openForm<T>(envelope, keys, text) : undefined);

/** Whether patients of the first trial versions wait for a lock. */
export const mustSetUp = async () => vaultState.get() === 'none' && (await countUnlocked()) > 0;

const writeEnvelope = async (next: Envelope) => void (await (await deviceFile()).runAsync('INSERT OR REPLACE INTO lock VALUES (1, ?)', JSON.stringify(next)));

async function enter(stored: Envelope, opened: Keys) {
  const db = await openRecords(stored.id, opened.records);
  // Locked and opened twice at once: one is enough.
  if (records) await db.closeAsync();
  else records = db;
  keys = opened;
  // In line before anything that reads as soon as it is unlocked.
  const moving = withRecords(moveBehindLock);
  await Promise.all([refresh(), moving]);
}

/** Without a passphrase, a face or fingerprint is what unlocks. */
export async function setUp(passphrase?: string) {
  if ((await refresh()) !== 'none') throw new Error('This was just set up. Unlock with what you chose.');
  const { envelope: made, keys: opened } = await createEnvelope(passphrase);
  await writeEnvelope(made);
  await enter(made, opened);
}

async function current(): Promise<Envelope> {
  await refresh();
  if (!envelope) throw gone();
  return envelope;
}

export async function unlock(passphrase: string) {
  const stored = await current();
  await enter(stored, await openWithPassphrase(stored, passphrase));
  if (!sensorChanged || !stored.passkey) return;
  // Not worth stopping for: the passphrase has just worked.
  await replace(stored, () => withSensorAgain(stored, passphrase)).then(() => (sensorChanged = false), () => {});
}
export async function unlockWithPasskey() {
  const stored = await current();
  const opened = await openWithPasskey(stored).catch((error: unknown) => {
    sensorChanged = error instanceof SensorChanged;
    throw error;
  });
  await enter(stored, opened);
}

/** Forgets the keys. A save that has begun is finished first. */
export async function lock() {
  const closing = records;
  records = undefined;
  keys?.forms.fill(0);
  keys = undefined;
  if (vaultState.get() === 'unlocked') vaultState.set('locked');
  await last;
  await closing?.closeAsync();
}

/** The earlier secret goes only once the new keys are written. */
async function replace(before: Envelope, make: () => Promise<Envelope>) {
  const next = await make();
  await writeEnvelope(next);
  if (before.passkey && before.passkey.secret !== next.passkey?.secret) await device.removeSecret(before.passkey.secret).catch(() => {});
  await refresh();
}
async function change(make: (stored: Envelope) => Promise<Envelope>) {
  const before = await current();
  await replace(before, () => make(before));
}
/** `from` is left out when a face or fingerprint answers instead. */
export const changePassphrase = (from: string | undefined, to: string) => change((stored) => withNewPassphrase(stored, from, to));
export const addPasskey = (passphrase: string) => change((stored) => withPasskey(stored, passphrase));
export const removePasskey = () =>
  change(async ({ passkey, ...rest }) => {
    if (!rest.passphrase) throw new Error('Set a passphrase first, or nothing could open the saved patients.');
    return rest;
  });

/** Deletes the keys, every saved patient and every form locked away. */
export async function erase() {
  const stored = await current();
  await lock();
  await deleteRecords(stored.id);
  const db = await deviceFile();
  await db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM lock; DELETE FROM form;');
  });
  if (stored.passkey) await device.removeSecret(stored.passkey.secret).catch(() => {});
  sensorChanged = false;
  await refresh();
}

/** Puts unfinished forms away. Works while locked; only unlocking brings them back. */
export async function putFormsAway(forms: unknown[]) {
  const stored = await current();
  const bodies = await Promise.all(forms.map((form) => sealForm(stored, form)));
  await putSealedAway(bodies);
}
export async function putSealedAway(bodies: string[]) {
  const db = await deviceFile();
  for (const body of bodies) await db.runAsync('INSERT INTO form (body) VALUES (?)', body);
  await refresh();
}

/** The forms put away, oldest first, with the number that `forgetForms` takes. */
export async function formsPutAway<T>(): Promise<{ key: number; form: T }[]> {
  const [stored, open] = [envelope, keys];
  if (!stored || !open) throw new Error(LOCKED);
  const rows = await (await deviceFile()).getAllAsync<{ id: number; body: string }>('SELECT id, body FROM form ORDER BY id');
  return Promise.all(rows.map(async ({ id, body }) => ({ key: id, form: await openForm<T>(stored, open, body) })));
}

export async function forgetForms(ids: number[]) {
  const db = await deviceFile();
  for (const id of ids) await db.runAsync('DELETE FROM form WHERE id = ?', id);
  await refresh();
}
