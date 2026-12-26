import { fromLocalDate } from '../dates';
import { store } from '../store/store';
import { ChangedMeanwhile } from '../store/types';
import { BackupTrouble, pack, readable, unpack, type Found } from './bulk';
import { saveFile } from './files';
import { isEmpty, isSame, plan, type Plan } from './merge';
import { noteBackup } from './note';
import { MOST_BYTES, readSealed, seal, type SealedBackup } from './sealed';

/** Lets the screen say that it is busy before work that stops it. */
const breathe = () => new Promise((resolve) => setTimeout(resolve, 60));

export interface Ready {
  /** Those that cannot be read, and so are not in the file. */
  left: number;
  /** Opens the question where it goes. False when that was closed. */
  save: () => Promise<boolean>;
}

async function read() {
  const { damaged, patients, requests } = await store.everything();
  const { left, ...records } = readable({ patients, requests });
  return { records, left: damaged + left };
}

/** All saved patients in one encrypted file. */
export async function makeBackup(passphrase: string): Promise<Ready> {
  await breathe();
  const made = new Date();
  const { records, left } = await read();
  const file = await seal(pack(records, { signatures: true, when: made.toISOString() }), passphrase, made.toISOString());
  return {
    left,
    async save() {
      const saved = await saveFile(`Rx Builder backup ${fromLocalDate(made)}.rxbackup`, file, 'application/octet-stream');
      if (saved) noteBackup(made.toISOString());
      return saved;
    },
  };
}

/** The same files without encryption, for a program that reads FHIR. */
export async function makeExport(signatures: boolean): Promise<Ready> {
  await breathe();
  const made = new Date();
  const { records, left } = await read();
  const file = pack(records, { signatures, forOthers: true, when: made.toISOString() });
  return { left, save: () => saveFile(`Rx Builder export ${fromLocalDate(made)}.zip`, file, 'application/zip') };
}

export async function readBackup({ size, read }: { size: number; read: () => Promise<Uint8Array> }): Promise<SealedBackup> {
  // Before a huge file fills the memory.
  if (size > MOST_BYTES) throw new BackupTrouble('This file is too large to be a backup from Rx Builder. Nothing was changed.');
  return readSealed(await read());
}

export interface Restore {
  found: Found;
  plan: Plan;
}
/** Opens and checks the whole file, and compares it with what is here. Writes nothing. */
export async function planRestore(sealed: SealedBackup, passphrase: string): Promise<Restore> {
  await breathe();
  const found = unpack(await sealed.open(passphrase));
  return { found, plan: plan(found, await store.everything()) };
}

/** Restores what was shown. If something was saved here since, resolves to the new plan, to be shown first. */
export async function restore({ found, plan: shown }: Restore): Promise<Restore | undefined> {
  await breathe();
  for (;;) {
    const here = await store.everything();
    const next = plan(found, here);
    if (!isSame(next, shown)) return { found, plan: next };
    if (isEmpty(next)) return undefined;
    try {
      await store.putAll(next.patients, next.groups.map(({ requests }) => requests), here.seen);
      return undefined;
    } catch (error) {
      // Saved between the look and the writing: look again.
      if (!(error instanceof ChangedMeanwhile)) throw error;
    }
  }
}
