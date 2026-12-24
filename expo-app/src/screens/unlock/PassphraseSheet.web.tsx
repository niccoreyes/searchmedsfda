import { useState } from 'react';
import { View } from 'react-native';

import { WrongPassphrase } from '../../store/keys.web';
import { addPasskey, changePassphrase, removePasskey, vaultInfo } from '../../store/vault.web';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Segmented } from '../../ui/Segmented';
import { Sheet } from '../../ui/Sheet';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { checkNew, NEW_HINT, PassphraseField, PassphraseForm, ShowPassphrase, usePasskeyOffer } from './PassphraseForm.web';
import type { UnlockSheetProps } from './unlock.web';
import { messageOf } from './UnlockSheet.web';

const TASKS = [
  { value: 'change', title: 'Change passphrase' },
  { value: 'passkey', title: 'Face ID or fingerprint' },
] as const;

/** Changes the passphrase, and adds or removes the passkey. */
export function PassphraseSheet({ onDone }: UnlockSheetProps) {
  const hasPasskey = vaultInfo.use(({ passkey }) => passkey);
  const offerPasskey = usePasskeyOffer();
  const [task, setTask] = useState<(typeof TASKS)[number]['value']>('change');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [shown, setShown] = useState(false);
  const [tried, setTried] = useState(false);
  const [wrong, setWrong] = useState('');
  const [trouble, setTrouble] = useState('');
  const [busy, setBusy] = useState(false);
  const changing = task === 'change';
  const problems = changing && tried ? checkNew(next, again) : {};

  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true);
    setTrouble('');
    setWrong('');
    try {
      await work();
      showSnackbar({ text: done, tone: 'success' });
      onDone(true);
    } catch (error) {
      if (error instanceof WrongPassphrase) setWrong(messageOf(error));
      else if ((error as Error).name === 'NotAllowedError') setTrouble('Not set up. Try again, or keep using the passphrase.');
      else setTrouble(messageOf(error));
    } finally {
      setBusy(false);
    }
  };
  const submit = () => {
    setTried(true);
    if (!current) return setWrong('Enter the present passphrase.');
    if (!changing) return void run(() => addPasskey(current), 'You can now unlock with Face ID, Touch ID or fingerprint.');
    if (Object.keys(checkNew(next, again)).length) return;
    void run(() => changePassphrase(current, next), 'The passphrase was changed.');
  };

  return (
    <Sheet visible title="Passphrase" onClose={() => onDone(false)}>
      {(offerPasskey || hasPasskey) && <Segmented id="passphrase-task" label="What to do" options={TASKS} value={task} onChange={setTask} />}
      {trouble ? <Banner tone="danger" text={trouble} /> : null}
      {!changing && hasPasskey ? (
        <>
          <Text>Face ID, Touch ID or fingerprint unlocks saved patients on this device. The passphrase always works too.</Text>
          <Button title="Stop using it" kind="danger" disabled={busy} onPress={() => void run(removePasskey, 'Only the passphrase unlocks now.')} />
        </>
      ) : (
        <PassphraseForm submit={changing ? 'Change passphrase' : 'Set up'} busy={busy} onSubmit={submit}>
          <PassphraseField id="passphrase" label="Present passphrase" use="current-password" first shown={shown} value={current} onChange={(text) => { setCurrent(text); setWrong(''); }} error={wrong} />
          {changing && (
            <>
              <PassphraseField id="passphrase-new" label="New passphrase" use="new-password" shown={shown} value={next} onChange={setNext} hint={NEW_HINT} error={problems.first} />
              <PassphraseField id="passphrase-again" label="New passphrase again" use="new-password" shown={shown} value={again} onChange={setAgain} error={problems.again} />
            </>
          )}
          <View style={{ flexDirection: 'row' }}>
            <ShowPassphrase shown={shown} onChange={setShown} />
          </View>
        </PassphraseForm>
      )}
    </Sheet>
  );
}
