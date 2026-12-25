import { useState } from 'react';
import { View } from 'react-native';

import { bringFormsBack } from '../../store/keeping.web';
import { WrongPassphrase } from '../../store/keys.web';
import { addPasskey, changePassphrase, erase, savedBefore, setUp, unlock, unlockWithPasskey, vaultInfo, vaultState } from '../../store/vault.web';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { confirm } from '../../ui/ConfirmSheet';
import { Sheet } from '../../ui/Sheet';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { checkNew, NEW_HINT, PassphraseField, PassphraseForm, ShowPassphrase, usePasskeyOffer } from './PassphraseForm.web';
import type { UnlockSheetProps } from './unlock.web';

/** The browser's own words for "you pressed Cancel" help nobody. */
export const messageOf = (error: unknown) => {
  if (error instanceof WrongPassphrase) return 'That is not the passphrase. Nothing was changed.';
  if ((error as Error | undefined)?.name === 'NotAllowedError') return 'Face ID, Touch ID or fingerprint did not answer. Try again, or use a passphrase.';
  return error instanceof Error ? error.message : 'That did not work.';
};

/** Sets up how to unlock the first time, and asks for it from then on. */
export function UnlockSheet({ purpose, onDone }: UnlockSheetProps) {
  const isNew = vaultState.use((state) => state === 'none');
  const { passkey: hasPasskey, passphrase: hasPassphrase } = vaultInfo.use((info) => info);
  const offerPasskey = usePasskeyOffer();
  /** What the doctor chose, instead of what is shown at first. */
  const [way, setWay] = useState<'words' | 'reset'>();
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
  const bySensor = !way && (isNew ? offerPasskey === true : hasPasskey);
  const choosing = isNew || resetting;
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
      if (resetting) await changePassphrase(undefined, passphrase);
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
      else await unlockWithPasskey();
      await bringFormsBack();
      return true;
    });

  const startAgain = async () => {
    const sure = await confirm({
      title: 'Reset and start again?',
      message:
        'Nobody can open the patients saved here without what locked them. A reset erases every saved patient, prescription and locked away form in this browser. The form you are writing stays. This cannot be undone.',
      confirm: 'Erase and reset',
    });
    if (!sure) return;
    await run(async () => {
      await erase();
      go(undefined);
      return purpose === 'open';
    });
  };

  if (noPasskey) {
    return (
      <Sheet visible title="Unlocked" icon="lock-open" onClose={() => onDone(true)}>
        <Banner tone="warning" text="Face ID, Touch ID or fingerprint could not be set up. Your passphrase works." />
        <Button title="Continue" kind="primary" size="large" onPress={() => onDone(true)} />
      </Sheet>
    );
  }

  const title = resetting ? 'Set a new passphrase' : isNew ? 'Protect saved patients' : 'Unlock saved patients';
  const why = 'Saved patients are encrypted, so that others who use this browser cannot read them.';
  return (
    <Sheet visible title={title} icon={bySensor ? 'face' : 'lock-closed'} onClose={() => onDone(false)}>
      {isNew && savedBefore.get() && <Banner tone="warning" text="The browser has removed the patients saved here before. This starts a new, empty list." />}
      {trouble ? <Banner tone="danger" text={trouble} /> : null}
      {bySensor ? (
        <>
          {isNew && <Text tone="inkMuted">{`${why} Only you can open them, with Face ID, Touch ID or your fingerprint. There is nothing to remember.`}</Text>}
          <Button title="Use Face ID, Touch ID or fingerprint" kind="primary" size="large" icon="face" disabled={busy} onPress={withPasskey} />
          {(isNew || hasPassphrase) && <Button title="Use a passphrase instead" size="large" disabled={busy} onPress={() => go('words')} />}
          {isNew && (
            <Text variant="small" tone="inkMuted">
              If this device loses its passkey, the saved patients are lost too. You can add a passphrase as a backup at any time, under Saved.
            </Text>
          )}
          {!isNew && !hasPassphrase && <Button title="Face ID or fingerprint does not work" kind="quiet" disabled={busy} onPress={() => void startAgain()} />}
        </>
      ) : offerPasskey === undefined ? null : (
        <>
          {resetting && <Text tone="inkMuted">Choose a new passphrase, then confirm with Face ID, Touch ID or your fingerprint. Your saved patients stay.</Text>}
          {isNew && <Text tone="inkMuted">{`${why} Only your passphrase opens them: it cannot be recovered, so keep it somewhere safe.`}</Text>}
          <PassphraseForm
            submit={resetting ? 'Confirm and set' : isNew ? (purpose === 'save' ? 'Set passphrase and save' : 'Set passphrase') : purpose === 'save' ? 'Unlock and save' : 'Unlock'}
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
                <Chip title="Also use Face ID or fingerprint" label="Also unlock with Face ID, Touch ID or fingerprint from now on" icons={['lock-open', 'check']} selected={wantsPasskey} onChange={setWantsPasskey} />
              )}
            </View>
          </PassphraseForm>
          {!choosing && <Button title="Forgot the passphrase?" kind="quiet" disabled={busy} onPress={() => (hasPasskey ? go('reset') : void startAgain())} />}
          {way && <Button title="Use Face ID or fingerprint instead" kind="quiet" disabled={busy} onPress={() => go(undefined)} />}
        </>
      )}
    </Sheet>
  );
}
