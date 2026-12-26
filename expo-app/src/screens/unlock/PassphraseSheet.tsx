import { useState } from 'react';
import { View } from 'react-native';

import { WrongPassphrase } from '../../store/keys';
import { addPasskey, changePassphrase, removePasskey, vaultInfo } from '../../store/vault';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Segmented } from '../../ui/Segmented';
import { Sheet } from '../../ui/Sheet';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { checkNew, NEW_HINT, PassphraseField, PassphraseForm, ShowPassphrase, usePasskeyOffer } from './PassphraseForm';
import type { UnlockSheetProps } from './unlock';
import { messageOf } from './UnlockSheet';
import { words } from './words';

const tasks = () => [
  { value: 'change', title: 'Passphrase' },
  { value: 'passkey', title: cap(words.short()) },
] as const;
const cap = (text: string) => text.replace(/^./, (first) => first.toUpperCase());

/** Changes the passphrase, and adds or removes the passkey. */
export function PassphraseSheet({ onDone }: UnlockSheetProps) {
  const { passkey: hasPasskey, passphrase: hasPassphrase } = vaultInfo.use((info) => info);
  const offerPasskey = usePasskeyOffer();
  const [task, setTask] = useState<'change' | 'passkey'>('change');
  /** Face ID or fingerprint answers in place of the present passphrase. */
  const [bySensor, setBySensor] = useState(!hasPassphrase);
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
      else setTrouble(messageOf(error));
    } finally {
      setBusy(false);
    }
  };
  const submit = () => {
    setTried(true);
    const needsWords = !changing || !bySensor;
    if (needsWords && !current) return setWrong('Enter the present passphrase.');
    if (!changing) return void run(() => addPasskey(current), `You can now unlock with ${words.sensor()}.`);
    if (Object.keys(checkNew(next, again)).length) return;
    void run(() => changePassphrase(bySensor ? undefined : current, next), hasPassphrase ? 'The passphrase was changed.' : 'The passphrase is set. Either one unlocks now.');
  };

  return (
    <Sheet visible title="Unlocking" icon="lock-closed" onClose={() => onDone(false)}>
      {(offerPasskey || hasPasskey) && <Segmented id="passphrase-task" label="What to do" options={tasks()} value={task} onChange={setTask} />}
      {trouble ? <Banner tone="danger" text={trouble} /> : null}
      {!changing && hasPasskey ? (
        <>
          <Text tone="inkMuted">
            {hasPassphrase
              ? `${cap(words.sensor())} unlocks saved patients on this device. The passphrase works too.`
              : `${cap(words.sensor())} is the only way to open the saved patients. ${words.onlyWay}`}
          </Text>
          {hasPassphrase && <Button title="Stop using it" kind="danger" disabled={busy} onPress={() => void run(removePasskey, 'Only the passphrase unlocks now.')} />}
        </>
      ) : (
        <PassphraseForm submit={!changing ? 'Set up' : hasPassphrase ? 'Change passphrase' : 'Add a passphrase'} busy={busy} onSubmit={submit}>
          {!changing && <Text tone="inkMuted">{`Enter the passphrase one last time. From then on ${words.yours()} unlocks.`}</Text>}
          {(!changing || !bySensor) && <PassphraseField id="passphrase" label="Present passphrase" use="current-password" first shown={shown} value={current} onChange={(text) => { setCurrent(text); setWrong(''); }} error={wrong} />}
          {changing && bySensor && <Text tone="inkMuted">{`You will confirm with ${words.yours()}.`}</Text>}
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
      {changing && hasPasskey && hasPassphrase && (
        <Button title={bySensor ? 'Enter the present passphrase instead' : `Forgot it? Confirm with ${words.short()}`} kind="quiet" disabled={busy} onPress={() => setBySensor(!bySensor)} />
      )}
    </Sheet>
  );
}
