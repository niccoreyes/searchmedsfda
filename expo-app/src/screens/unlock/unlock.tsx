import type { ComponentType } from 'react';
import { View } from 'react-native';

import { useForm } from '../../form';
import { observable } from '../../observable';
import { hasPatient } from '../../prescription';
import { connection } from '../../smart/connection';
import { lockNow } from '../../store/keeping';
import { stopReminding, useReminding } from '../../store/reminder';
import { gone, mustSetUp, refresh, savedBefore, vaultInfo, vaultState } from '../../store/vault';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { showSnackbar } from '../../ui/Snackbar';
import { space } from '../../ui/tokens';
import { words } from './words';

/** `restore` sets the lock up first, as `save` does, when nothing is saved yet. */
export type Purpose = 'save' | 'open' | 'restore';

export interface UnlockSheetProps {
  purpose: Purpose;
  onDone: (unlocked: boolean) => void;
}

const shown = observable<{ Sheet: ComponentType<UnlockSheetProps>; purpose: Purpose; onDone: (unlocked: boolean) => void } | undefined>(undefined);

function show(Sheet: ComponentType<UnlockSheetProps>, purpose: Purpose): Promise<boolean> {
  shown.get()?.onDone(false);
  return new Promise((resolve) => {
    shown.set({
      Sheet,
      purpose,
      onDone(unlocked) {
        shown.set(undefined);
        resolve(unlocked);
      },
    });
  });
}

/** Fetched when first needed, since most visits only write and print. */
const load = <T,>(sheet: Promise<T>): Promise<T> =>
  sheet.catch(() => {
    throw new Error('A part of the app could not be loaded. Check the connection and try again.');
  });

export async function askToUnlock(purpose: Purpose): Promise<boolean> {
  const state = await refresh();
  if (state === 'none' && purpose === 'open' && savedBefore.get()) throw gone();
  // With nothing saved there is nothing to open, and no passphrase to ask for yet.
  if (state === 'unlocked' || (state === 'none' && purpose === 'open' && !(await mustSetUp()))) return true;
  return show((await load(import('./UnlockSheet'))).UnlockSheet, purpose);
}

export async function askAboutPassphrase() {
  await show((await load(import('./PassphraseSheet'))).PassphraseSheet, 'open');
}

export function UnlockHost() {
  const current = shown.use((value) => value);
  return current ? <current.Sheet purpose={current.purpose} onDone={current.onDone} /> : null;
}

const tell = (error: Error) => showSnackbar({ text: error.message, tone: 'danger' });
const open = () => void askToUnlock('open').catch(tell);

export function LockButton() {
  const unlocked = vaultState.use((state) => state === 'unlocked');
  return unlocked ? <Button title="Lock" label="Lock saved patients" kind="ghost" size="small" icon="lock-closed" onPress={lockNow} /> : null;
}

export const PassphraseButton = () => <Button title="Unlocking" label={`Unlocking: passphrase, ${words.short()}`} kind="ghost" size="small" onPress={() => void askAboutPassphrase().catch(tell)} />;

/**
 * Work that was interrupted, such as by the lock or a closed app. Said only while there is nothing else to work on:
 * no patient on the form and no health record open.
 */
export function FormsAway() {
  const away = vaultInfo.use(({ forms }) => forms > 0);
  const locked = vaultState.use((state) => state === 'locked');
  const reminding = useReminding();
  const free = useForm((rx) => !rx.demo && !hasPatient(rx));
  const connected = connection.use((record) => record !== undefined);
  if (!away || !locked || !reminding || !free || connected) return null;
  return (
    <Banner
      text="An unfinished form is locked away."
      action={
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <Button size="small" title="Unlock" onPress={open} />
          <Button size="small" title="Not now" label="Not now: keep the unfinished form under Saved" kind="ghost" onPress={stopReminding} />
        </View>
      }
    />
  );
}
