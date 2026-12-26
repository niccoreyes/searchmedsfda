import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { forgetBackup } from '../../backup/note';
import { bringFormsBack } from '../../store/keeping';
import { SensorChanged, WrongPassphrase } from '../../store/keys';
import { addPasskey, changePassphrase, erase, savedBefore, setUp, unlock, unlockWithPasskey, vaultInfo, vaultState } from '../../store/vault';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { confirm } from '../../ui/ConfirmSheet';
import { Sheet } from '../../ui/Sheet';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { checkNew, NEW_HINT, PassphraseField, PassphraseForm, ShowPassphrase, usePasskeyOffer } from './PassphraseForm';
import type { UnlockSheetProps } from './unlock';
import { ASKS_AT_ONCE, OFFERS_BACKUP, words } from './words';

/** A browser's own words for "you pressed Cancel" help nobody. */
export const messageOf = (error: unknown) => {
  if (error instanceof WrongPassphrase) return 'That is not the passphrase. Nothing was changed.';
  if ((error as Error | undefined)?.name === 'NotAllowedError') return `${words.sensor()} did not answer. Try again, or use a passphrase.`;
  return error instanceof Error ? error.message : 'That did not work.';
};

const cap = (text: string) => text.replace(/^./, (first) => first.toUpperCase());

/** Sets up how to unlock the first time, and asks for it from then on. */
export function UnlockSheet({ purpose, onDone }: UnlockSheetProps) {
  const isNew = vaultState.use((state) => state === 'none');
  const { passkey: hasPasskey, passphrase: hasPassphrase } = vaultInfo.use((info) => info);
  const offerPasskey = usePasskeyOffer();
  /** What the doctor chose, instead of what is shown at first. */
  const [way, setWay] = useState<'words' | 'reset' | 'backup'>();
  const [passphrase, setPassphrase] = useState('');
  const [again, setAgain] = useState('');
  const [shown, setShown] = useState(false);
  const [wantsPasskey, setWantsPasskey] = useState(false);
  const [tried, setTried] = useState(false);
  const [wrong, setWrong] = useState('');
  const [trouble, setTrouble] = useState('');
  const [busy, setBusy] = useState(false);
  /** Unlocked, but the passkey the doctor asked for could not be made. */
  const [noPasskey, setNoPasskey] = useState(false);

  const resetting = way === 'reset';
  /** Set up a moment ago without a passphrase, and asked whether to add one. */
  const backingUp = way === 'backup';
  const bySensor = !way && (isNew ? offerPasskey === true : hasPasskey);
  const choosing = isNew || resetting || backingUp;
  const problems = choosing && tried ? checkNew(passphrase, again) : {};
  const go = (next: typeof way) => {
    setWay(next);
    setPassphrase('');
    setAgain('');
    setTried(false);
    setWrong('');
    setTrouble('');
  };

  const run = async (work: () => Promise<boolean>) => {
    setBusy(true);
    setTrouble('');
    setWrong('');
    try {
      if (await work()) onDone(true);
    } catch (error) {
      if (error instanceof WrongPassphrase) setWrong(messageOf(error));
      else setTrouble(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    setTried(true);
    if (choosing && Object.keys(checkNew(passphrase, again)).length) return;
    if (!passphrase) return setWrong('Enter the passphrase.');
    void run(async () => {
      if (resetting || backingUp) await changePassphrase(undefined, passphrase);
      if (backingUp) return true;
      if (isNew) await setUp(passphrase);
      else await unlock(passphrase);
      const failed = wantsPasskey ? await addPasskey(passphrase).then(() => false, () => true) : false;
      await bringFormsBack();
      setNoPasskey(failed);
      if (resetting) showSnackbar({ text: 'The new passphrase is set. Your saved patients are all here.', tone: 'success' });
      return !failed;
    });
  };

  const withPasskey = () =>
    run(async () => {
      if (isNew) await setUp();
      else {
        try {
          await unlockWithPasskey();
        } catch (error) {
          // The passphrase opens them, and from then on the device does so again.
          if (!(error instanceof SensorChanged) || !hasPassphrase) throw error;
          go('words');
          throw new Error(`${error.message} Enter the passphrase once, then ${words.sensor()} unlocks again.`);
        }
      }
      await bringFormsBack();
      if (isNew && OFFERS_BACKUP) go('backup');
      return !(isNew && OFFERS_BACKUP);
    });
  const atOnce = ASKS_AT_ONCE && !isNew && hasPasskey;
  useEffect(() => {
    if (!atOnce) return;
    // The sheet comes up first, so that it says what the question is about.
    const timer = setTimeout(withPasskey, 400);
    return () => clearTimeout(timer);
    // Once, as it was when it opened.
  }, []);

  const startAgain = async () => {
    const sure = await confirm({
      title: 'Reset and start again?',
      message: words.reset,
      confirm: 'Erase and reset',
    });
    if (!sure) return;
    await run(async () => {
      await erase();
      forgetBackup();
      go(undefined);
      return purpose === 'open';
    });
  };

  if (noPasskey) {
    return (
      <Sheet visible title="Unlocked" icon="lock-open" onClose={() => onDone(true)}>
        <Banner tone="warning" text={`${words.sensor()} could not be set up. Your passphrase works.`} />
        <Button title="Continue" kind="primary" size="large" onPress={() => onDone(true)} />
      </Sheet>
    );
  }

  const title = backingUp ? 'Add a backup passphrase?' : resetting ? 'Set a new passphrase' : isNew ? 'Protect saved patients' : 'Unlock saved patients';
  return (
    <Sheet visible title={title} icon={bySensor ? words.icon() : 'lock-closed'} onClose={() => onDone(backingUp)}>
      {isNew && savedBefore.get() && <Banner tone="warning" text="The browser has removed the patients saved here before. This starts a new, empty list." />}
      {trouble ? <Banner tone="danger" text={trouble} /> : null}
      {bySensor ? (
        <>
          {isNew && <Text tone="inkMuted">{`${words.why} Only you can open them, with ${words.yours()}. There is nothing to remember.`}</Text>}
          <Button title={`Use ${words.sensor()}`} kind="primary" size="large" icon={words.icon()} disabled={busy} onPress={withPasskey} />
          {(isNew || hasPassphrase) && <Button title="Use a passphrase instead" size="large" disabled={busy} onPress={() => go('words')} />}
          {isNew && (
            <Text variant="small" tone="inkMuted">
              {words.loss()}
            </Text>
          )}
          {!isNew && !hasPassphrase && <Button title={`${cap(words.short())} does not work`} kind="quiet" disabled={busy} onPress={() => void startAgain()} />}
        </>
      ) : offerPasskey === undefined ? null : (
        <>
          {resetting && <Text tone="inkMuted">{`Choose a new passphrase, then confirm with ${words.yours()}. Your saved patients stay.`}</Text>}
          {backingUp && (
            <Text tone="inkMuted">
              {`Your saved patients are protected by ${words.yours()}. If that ever stops working, a passphrase is the only other way to open them: there is no other copy. Keep it somewhere safe.`}
            </Text>
          )}
          {isNew && <Text tone="inkMuted">{`${words.why} Only your passphrase opens them: it cannot be recovered, so keep it somewhere safe.`}</Text>}
          <PassphraseForm
            submit={backingUp ? 'Add passphrase' : resetting ? 'Confirm and set' : isNew ? (purpose === 'save' ? 'Set passphrase and save' : 'Set passphrase') : purpose === 'save' ? 'Unlock and save' : 'Unlock'}
            busy={busy}
            onSubmit={submit}
          >
            <PassphraseField
              key={choosing ? 'new' : 'current'}
              id="passphrase"
              label={resetting ? 'New passphrase' : 'Passphrase'}
              use={choosing ? 'new-password' : 'current-password'}
              first
              shown={shown}
              value={passphrase}
              onChange={(text) => {
                setPassphrase(text);
                setWrong('');
              }}
              {...(choosing && { hint: NEW_HINT })}
              error={wrong || problems.first}
            />
            {choosing && (
              <PassphraseField id="passphrase-again" label={resetting ? 'New passphrase again' : 'Passphrase again'} use="new-password" shown={shown} value={again} onChange={setAgain} error={problems.again} />
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
              <ShowPassphrase shown={shown} onChange={setShown} />
              {offerPasskey && !hasPasskey && (
                <Chip title={`Also use ${words.short()}`} label={`Also unlock with ${words.sensor()} from now on`} icons={['lock-open', 'check']} selected={wantsPasskey} onChange={setWantsPasskey} />
              )}
            </View>
          </PassphraseForm>
          {!choosing && <Button title="Forgot the passphrase?" kind="quiet" disabled={busy} onPress={() => (hasPasskey ? go('reset') : void startAgain())} />}
          {backingUp && <Button title="Not now" size="large" disabled={busy} onPress={() => onDone(true)} />}
          {way && !backingUp && <Button title={`Use ${words.short()} instead`} kind="quiet" disabled={busy} onPress={() => go(undefined)} />}
        </>
      )}
    </Sheet>
  );
}
