import { observable } from '../observable';
import { eraseAll, putEnvelope, removeTrialStore, StorageTrouble, transact, type Access } from './database.web';
import { createEnvelope, openForm, openWithPasskey, openWithPassphrase, sealForm, withNewPassphrase, withPasskey, type Envelope, type Keys } from './keys.web';
import type { StoreState } from './types';

/** Set after the first save. If the keys are gone while this is still here, the browser removed them. */
const SAVED_BEFORE = 'rx-expo-saved';
export const savedBefore = {
  get: () => {
    try {
      return localStorage.getItem(SAVED_BEFORE) !== null;
    } catch {
      return false;
    }
  },
  set(value: boolean) {
    try {
      if (value) localStorage.setItem(SAVED_BEFORE, '1');
      else localStorage.removeItem(SAVED_BEFORE);
    } catch {
      // Only makes a later message less exact.
    }
  },
};

export const vaultState = observable<StoreState>('none');
/** What unlocks, and how many forms are locked away. */
export const vaultInfo = observable({ passphrase: false, passkey: false, forms: 0 });

let envelope: Envelope | undefined;
let keys: Keys | undefined;

type Message = 'lock' | 'changed';
/** Tells the other open tabs what happened, never with any content. */
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('rx-expo-vault') : undefined;
const tell = (message: Message) => channel?.postMessage(message);

/** Calls `onLock` when another tab was locked, after the keys here are gone. */
export function followOtherTabs(onLock: () => void) {
  channel?.addEventListener('message', ({ data }: MessageEvent<Message>) => {
    if (data === 'lock') {
      forgetKeys();
      onLock();
    }
    refresh().catch(() => {});
  });
}

function forgetKeys() {
  keys = undefined;
  if (vaultState.get() === 'unlocked') vaultState.set('locked');
}

function adopt(stored: Envelope | undefined, forms: number) {
  if (stored?.id !== envelope?.id) keys = undefined;
  envelope = stored;
  vaultInfo.set({ passphrase: Boolean(stored?.passphrase), passkey: Boolean(stored?.passkey), forms });
  const next = !stored ? 'none' : keys ? 'unlocked' : 'locked';
  if (next !== vaultState.get()) vaultState.set(next);
}

/** Looks at what is stored now. Another tab, or the browser, may have changed it. */
export async function refresh(): Promise<StoreState> {
  const [stored, forms] = await transact('readonly', ({ envelope: found, store }) => {
    const count = store('forms').count();
    return () => [found, count.result] as const;
  });
  adopt(stored, forms);
  return vaultState.get();
}

/** Only the first trial versions on phones kept patients without a lock. */
export const mustSetUp = async () => false;

/** Why patients that were here are not any more. */
export const gone = () =>
  new StorageTrouble(
    savedBefore.get()
      ? 'The browser has removed the patients saved here. Browsers do that when space is short, when the site was not used for long, or when its data is cleared.'
      : 'The saved patients were erased in another tab.',
  );

/** Refuses to go on when the stored keys are not the ones this tab unlocked. */
export function checkedKeys(): Keys {
  if (!keys) throw new StorageTrouble('Saved patients are locked. Unlock them first.');
  return keys;
}
export function checkSame({ envelope: stored }: Access) {
  if (stored?.id === envelope?.id) return;
  adopt(stored, 0);
  throw gone();
}

/** Without a passphrase, Face ID, Touch ID or a fingerprint is what unlocks. */
export async function setUp(passphrase?: string) {
  const { envelope: made, keys: opened } = await createEnvelope(passphrase);
  await transact('readwrite', (access) => {
    if (access.envelope) throw new StorageTrouble('This was just set up in another tab. Unlock with what you chose there.');
    putEnvelope(access, made);
  }).catch(async (error) => {
    await refresh().catch(() => {});
    throw error;
  });
  envelope = made;
  keys = opened;
  adopt(made, 0);
  tell('changed');
}

async function current(): Promise<Envelope> {
  await refresh();
  if (!envelope) throw gone();
  return envelope;
}

async function unlockWith(open: (stored: Envelope) => Promise<Keys>) {
  const stored = await current();
  const opened = await open(stored);
  if (envelope?.id !== stored.id) throw gone();
  keys = opened;
  vaultState.set('unlocked');
}
export const unlock = (passphrase: string) => unlockWith((stored) => openWithPassphrase(stored, passphrase));
export const unlockWithPasskey = () => unlockWith(openWithPasskey);

/** Forgets the keys in every tab. */
export function lock() {
  forgetKeys();
  tell('lock');
}

/** Replaces the stored keys by a new version, unless another tab did so meanwhile. */
async function change(make: (stored: Envelope) => Promise<Envelope>) {
  const before = await current();
  const next = await make(before);
  const mark = (e: Envelope | undefined) => [e?.id, e?.passphrase?.dataKey.iv, e?.passkey?.dataKey.iv].join();
  await transact('readwrite', (access) => {
    if (mark(access.envelope) !== mark(before)) throw new StorageTrouble('The passphrase was changed in another tab. Try again.');
    putEnvelope(access, next);
  });
  await refresh();
  tell('changed');
}
/** `from` is left out when the passkey answers instead. */
export const changePassphrase = (from: string | undefined, to: string) => change((stored) => withNewPassphrase(stored, from, to));
export const addPasskey = (passphrase: string) => change((stored) => withPasskey(stored, passphrase));
export const removePasskey = () =>
  change(async ({ passkey, ...rest }) => {
    if (!rest.passphrase) throw new Error('Set a passphrase first, or nothing could open the saved patients.');
    return rest;
  });

/** Deletes the keys, every saved patient and every form locked away. */
export async function erase() {
  await eraseAll();
  savedBefore.set(false);
  adopt(undefined, 0);
  tell('changed');
}

/** Puts unfinished forms away. Works while locked; only unlocking brings them back. */
export async function putFormsAway(forms: unknown[]) {
  const stored = await current();
  const sealed = await Promise.all(forms.map((form) => sealForm(stored, form)));
  await transact('readwrite', (access) => {
    checkSame(access);
    sealed.forEach((form) => access.store('forms').add(form));
  });
  await refresh();
  tell('changed');
}

/** The forms put away, oldest first, with the number that `forgetForms` takes. */
export async function formsPutAway<T>(): Promise<{ key: IDBValidKey; form: T }[]> {
  const open = checkedKeys();
  const stored = envelope!;
  const [ids, sealed] = await transact('readonly', (access) => {
    checkSame(access);
    const ids = access.store('forms').getAllKeys();
    const all = access.store('forms').getAll();
    return () => [ids.result, all.result] as const;
  });
  return Promise.all(sealed.map(async (form, i) => ({ key: ids[i]!, form: await openForm<T>(stored, open, form) })));
}

export async function forgetForms(ids: IDBValidKey[]) {
  await transact('readwrite', (access) => {
    checkSame(access);
    ids.forEach((id) => access.store('forms').delete(id));
  });
  await refresh();
  tell('changed');
}

removeTrialStore();
