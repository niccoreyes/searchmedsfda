import { useState } from 'react';
import { View } from 'react-native';

import { planRestore, readBackup, restore, type Restore } from '../../backup/backup';
import { pickBackup } from '../../backup/files';
import { isEmpty } from '../../backup/merge';
import { WrongBackupPassphrase, type SealedBackup } from '../../backup/sealed';
import { fromLocalDate, inWords } from '../../dates';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { PassphraseField, PassphraseForm, ShowPassphrase } from '../unlock/PassphraseForm';

const count = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const patients = (n: number) => count(n, 'patient', 'patients');
const requests = (n: number) => count(n, 'prescription or lab request', 'prescriptions and lab requests');
const day = (iso: string) => inWords(fromLocalDate(new Date(iso)));

/** Picks a backup, opens it, shows what it would change, and only then writes. */
export function RestorePart({ onDone }: { onDone: () => void }) {
  const [sealed, setSealed] = useState<SealedBackup>();
  const [passphrase, setPassphrase] = useState('');
  const [shown, setShown] = useState(false);
  const [wrong, setWrong] = useState('');
  const [trouble, setTrouble] = useState('');
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState<Restore>();
  const [changed, setChanged] = useState(false);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setTrouble('');
    setWrong('');
    try {
      await work();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'That did not work. Nothing was changed.';
      if (error instanceof WrongBackupPassphrase) setWrong(message);
      else setTrouble(message);
    } finally {
      setBusy(false);
    }
  };
  const pick = () =>
    run(async () => {
      const file = await pickBackup();
      if (!file) return;
      setSealed(undefined);
      setPassphrase('');
      setSealed(await readBackup(file));
    });
  const open = () => {
    if (!passphrase) return setWrong('Enter the passphrase of the backup.');
    void run(async () => {
      setOpened(await planRestore(sealed!, passphrase));
      setPassphrase('');
    });
  };
  const write = () =>
    run(async () => {
      const again = await restore(opened!);
      if (again) {
        setOpened(again);
        setChanged(true);
        return;
      }
      showSnackbar({ text: `Restored. ${summary(opened!)}`, tone: 'success' });
      onDone();
    });

  const problem = trouble ? <Banner tone="danger" text={trouble} /> : null;
  if (opened) {
    const { found, plan } = opened;
    const nothing = isEmpty(plan);
    return (
      <>
        {problem}
        {changed && <Banner tone="warning" text="Something was saved here meanwhile. Look at this again before restoring." />}
        <Text>{`Backup of ${day(found.when)}, with ${patients(found.patients.length)} and ${requests(found.groups.length)}.`}</Text>
        {nothing ? (
          <Text tone="inkMuted">There is nothing to restore: all of it is here already.</Text>
        ) : (
          <Text tone="inkMuted">{explained(plan)}</Text>
        )}
        <Differing title="Changed since, and newer in the backup. The backup’s version replaces the one here:" names={plan.fromBackup} />
        <Differing title="Not the same here, and not older. The version here stays:" names={plan.fromDevice} />
        {nothing ? (
          <Button title="Close" kind="primary" size="large" onPress={onDone} />
        ) : (
          <>
            <Button title={busy ? 'One moment…' : 'Restore'} kind="primary" size="large" disabled={busy} onPress={() => void write()} />
            <Button title="Cancel" size="large" disabled={busy} onPress={onDone} />
          </>
        )}
      </>
    );
  }
  if (sealed) {
    return (
      <>
        {problem}
        <Text tone="inkMuted">{`Backup of ${day(sealed.made)}. Nothing changes until you have seen what is in it.`}</Text>
        <PassphraseForm submit="Open backup" busy={busy} onSubmit={open}>
          <PassphraseField
            id="restore-passphrase" label="Passphrase of the backup" use="current-password" first shown={shown} value={passphrase} error={wrong}
            onChange={(text) => {
              setPassphrase(text);
              setWrong('');
            }}
          />
          <View style={{ flexDirection: 'row' }}>
            <ShowPassphrase shown={shown} onChange={setShown} />
          </View>
        </PassphraseForm>
        <Button title="Choose another file" kind="quiet" disabled={busy} onPress={() => void pick()} />
      </>
    );
  }
  return (
    <>
      {problem}
      <Text tone="inkMuted">Brings back patients from a backup made in Rx Builder, on this device or another. You need the passphrase that was set for it. What is saved here stays.</Text>
      <Button title="Choose backup file" kind="primary" size="large" icon="upload" disabled={busy} onPress={() => void pick()} />
    </>
  );
}

const added = ({ added }: Restore['plan']) => [added.patients && patients(added.patients), added.groups && requests(added.groups)].filter(Boolean).join(' and ');
function explained(plan: Restore['plan']): string {
  const known = plan.same + plan.fromBackup.length + plan.fromDevice.length > 0;
  return [added(plan) && `Adds ${added(plan)}.`, added(plan) && known && 'What you deleted since the backup comes back.', 'Nothing here is deleted.'].filter(Boolean).join(' ');
}
function summary({ plan }: Restore): string {
  const replaced = plan.fromBackup.length;
  return [added(plan) && `${added(plan)} added.`, replaced && `${replaced.toLocaleString()} replaced by a newer version.`].filter(Boolean).join(' ');
}

const SHOWN = 6;
function Differing({ title, names }: { title: string; names: string[] }) {
  if (!names.length) return null;
  const more = names.length - SHOWN;
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="small" tone="inkMuted">{title}</Text>
      {names.slice(0, SHOWN).map((name, i) => <Text key={i} variant="small">{name}</Text>)}
      {more > 0 && <Text variant="small" tone="inkMuted">{`and ${more.toLocaleString()} more`}</Text>}
    </View>
  );
}
