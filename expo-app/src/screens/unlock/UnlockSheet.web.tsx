import { useState } from 'react';
import { View } from 'react-native';

import { bringFormsBack } from '../../store/keeping.web';
import { WrongPassphrase } from '../../store/keys.web';
import { addPasskey, erase, savedBefore, setUp, unlock, unlockWithPasskey, vaultInfo, vaultState } from '../../store/vault.web';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { confirm } from '../../ui/ConfirmSheet';
import { Sheet } from '../../ui/Sheet';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { checkNew, NEW_HINT, PassphraseField, PassphraseForm, ShowPassphrase, usePasskeyOffer } from './PassphraseForm.web';
import type { UnlockSheetProps } from './unlock.web';

export const messageOf = (error: unknown) => (error instanceof WrongPassphrase ? 'That is not the passphrase. Nothing was changed.' : error instanceof Error ? error.message : 'That did not work.');

/** Sets the passphrase the first time, and asks for it from then on. */
export function UnlockSheet({ purpose, onDone }: UnlockSheetProps) {
  const isNew = vaultState.use((state) => state === 'none');
  const hasPasskey = vaultInfo.use(({ passkey }) => passkey);
  const offerPasskey = usePasskeyOffer();
  const [passphrase, setPassphrase] = useState('');
  const [again, setAgain] = useState('');
  const [shown, setShown] = useState(false);
  const [wantsPasskey, setWantsPasskey] = useState(false);
  const [tried, setTried] = useState(false);
  const [wrong, setWrong] = useState('');
  const [trouble, setTrouble] = useState('');
  const [busy, setBusy] = useState(false);
  /** Unlocked, but the passkey the doctor asked for could not be made. */
  const [noPasskey, setNoPasskey] = useState('');
  const problems = isNew && tried ? checkNew(passphrase, again) : {};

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
    if (isNew && Object.keys(checkNew(passphrase, again)).length) return;
    if (!passphrase) return setWrong('Enter the passphrase.');
    void run(async () => {
      if (isNew) await setUp(passphrase);
      else await unlock(passphrase);
      const passkeyError = wantsPasskey ? await addPasskey(passphrase).then(() => '', messageOf) : '';
      await bringFormsBack();
      setNoPasskey(passkeyError);
      return !passkeyError;
    });
  };

  const withPasskey = () =>
    run(async () => {
      await unlockWithPasskey().catch((error: Error) => {
        // The browser's own words for "you pressed Cancel" help nobody.
        throw error.name === 'NotAllowedError' ? new Error('Not unlocked. Try again, or use the passphrase.') : error;
      });
      await bringFormsBack();
      return true;
    });

  const forgotten = async () => {
    const sure = await confirm({
      title: 'Erase all saved patients?',
      message:
        'Nobody can open them without the passphrase, and it cannot be recovered. Erasing deletes every saved patient, prescription and locked away form in this browser, so that you can start again. This cannot be undone.',
      confirm: 'Erase saved patients',
    });
    if (!sure) return;
    await run(async () => {
      await erase();
      setPassphrase('');
      setTried(false);
      return purpose === 'open';
    });
  };

  if (noPasskey) {
    return (
      <Sheet visible title="Unlocked" onClose={() => onDone(true)}>
        <Banner tone="warning" text="Face ID, Touch ID or fingerprint could not be set up. Your passphrase works." />
        <Button title="Continue" kind="primary" onPress={() => onDone(true)} />
      </Sheet>
    );
  }

  return (
    <Sheet visible title={isNew ? 'Protect saved patients' : 'Unlock saved patients'} onClose={() => onDone(false)}>
      {isNew ? (
        <Text>
          Saved patients are encrypted, so that others who use this browser cannot read them. Only your passphrase opens them: it cannot be recovered, so keep it somewhere safe.
        </Text>
      ) : null}
      {isNew && savedBefore.get() && <Banner tone="warning" text="The browser has removed the patients saved here before. This starts a new, empty list." />}
      {trouble ? <Banner tone="danger" text={trouble} /> : null}
      {!isNew && hasPasskey && <Button title="Use Face ID, Touch ID or fingerprint" icon="person" disabled={busy} onPress={withPasskey} />}
      <PassphraseForm submit={isNew ? (purpose === 'save' ? 'Set passphrase and save' : 'Set passphrase') : purpose === 'save' ? 'Unlock and save' : 'Unlock'} busy={busy} onSubmit={submit}>
        <PassphraseField
          key={isNew ? 'new' : 'current'}
          id="passphrase"
          label="Passphrase"
          use={isNew ? 'new-password' : 'current-password'}
          first
          shown={shown}
          value={passphrase}
          onChange={(text) => {
            setPassphrase(text);
            setWrong('');
          }}
          {...(isNew && { hint: NEW_HINT })}
          error={wrong || problems.first}
        />
        {isNew && <PassphraseField id="passphrase-again" label="Passphrase again" use="new-password" shown={shown} value={again} onChange={setAgain} error={problems.again} />}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <ShowPassphrase shown={shown} onChange={setShown} />
          {offerPasskey && !hasPasskey && (
            <Chip title="Also use Face ID or fingerprint" label="Also unlock with Face ID, Touch ID or fingerprint from now on" icons={['lock-open', 'check']} selected={wantsPasskey} onChange={setWantsPasskey} />
          )}
        </View>
      </PassphraseForm>
      {!isNew && <Button title="Forgot the passphrase?" kind="ghost" disabled={busy} onPress={() => void forgotten()} />}
    </Sheet>
  );
}
