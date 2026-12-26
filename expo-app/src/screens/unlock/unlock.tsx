import type { ComponentType } from 'react';
import { View } from 'react-native';

import { useForm } from '../../form';
import { observable } from '../../observable';
import { discardWaiting, lockNow, showWaiting, waitingForms } from '../../store/keeping';
import { gone, mustSetUp, refresh, savedBefore, vaultInfo, vaultState } from '../../store/vault';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { confirm } from '../../ui/ConfirmSheet';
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

export function FormsAway() {
  const locked = vaultState.use((state) => state === 'locked');
  const count = vaultInfo.use(({ forms }) => forms);
  const waiting = waitingForms.use((forms) => forms.at(-1));
  // They are about real patients, and stay away from the demo.
  const demo = useForm((rx) => rx.demo);
  if (demo) return null;
  if (locked && count) {
    return (
      <Banner
        text={count === 1 ? 'An unfinished form is locked away.' : `${count} unfinished forms are locked away.`}
        action={<Button size="small" title="Unlock" onPress={open} />}
      />
    );
  }
  if (!waiting) return null;
  const { patientName, items } = waiting.part;
  const whose = patientName.trim() ? `for ${patientName.trim()}` : `with ${items.length} ${items.length === 1 ? 'medicine' : 'medicines'}`;
  const discard = async () => {
    const sure = await confirm({ title: 'Discard this unfinished form?', message: `The form ${whose} was never saved. This cannot be undone.`, confirm: 'Discard form' });
    if (sure) await discardWaiting(waiting);
  };
  return (
    <Banner
      text={`An unfinished form ${whose} was locked away earlier.`}
      action={
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <Button size="small" title="Show it" label="Show it and set the present form aside" onPress={() => void showWaiting(waiting).catch(tell)} />
          <Button size="small" title="Discard" kind="danger" onPress={() => void discard().catch(tell)} />
        </View>
      }
    />
  );
}
