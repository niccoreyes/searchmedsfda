import { useState } from 'react';
import { View } from 'react-native';

import { makeBackup, makeExport, type Ready } from '../../backup/backup';
import { SAVED } from '../../backup/files';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { confirm } from '../../ui/ConfirmSheet';
import { Segmented } from '../../ui/Segmented';
import { Sheet } from '../../ui/Sheet';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { checkNew, NEW_HINT, PassphraseField, PassphraseForm, ShowPassphrase } from '../unlock/PassphraseForm';
import { RestorePart } from './RestorePart';

type Task = 'backup' | 'restore';
const TASKS = [
  { value: 'backup', title: 'Back up' },
  { value: 'restore', title: 'Restore' },
] as const;

interface BackupSheetProps {
  /** How many patients are saved. With none there is nothing to back up. */
  total: number;
  first: Task;
  onClose: () => void;
}

/** Shown only while saved patients are unlocked. */
export function BackupSheet({ total, first, onClose }: BackupSheetProps) {
  const [task, setTask] = useState<Task>(first);
  const [exporting, setExporting] = useState(false);
  const title = exporting ? 'Export for another system' : total ? 'Backup' : 'Restore a backup';
  return (
    <Sheet visible title={title} icon={exporting ? 'share' : 'save'} onClose={onClose}>
      {exporting ? (
        <ExportPart total={total} onDone={onClose} onBack={() => setExporting(false)} />
      ) : (
        <>
          {total > 0 && <Segmented id="backup-task" label="What to do" hideLabel options={TASKS} value={task} onChange={setTask} />}
          {total > 0 && task === 'backup' ? <BackupPart total={total} onDone={onClose} onExport={() => setExporting(true)} /> : <RestorePart onDone={onClose} />}
        </>
      )}
    </Sheet>
  );
}

const patients = (n: number) => (n === 1 ? 'the saved patient' : `all ${n.toLocaleString()} saved patients`);

/** The file is made first and then saved with a press of its own, which some browsers insist on. */
function useMaking(done: string, onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState('');
  const [ready, setReady] = useState<Ready>();
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setTrouble('');
    try {
      await work();
    } catch (error) {
      setTrouble(error instanceof Error ? error.message : 'That did not work.');
    } finally {
      setBusy(false);
    }
  };
  const save = (file: Ready) =>
    run(async () => {
      if (!(await file.save())) return;
      showSnackbar({ text: done, tone: 'success' });
      onDone();
    });
  return { busy, trouble, ready, make: (work: () => Promise<Ready>) => run(async () => setReady(await work())), save: () => ready && void save(ready) };
}

function ReadyPart({ making: { busy, trouble, ready, save }, what }: { making: ReturnType<typeof useMaking>; what: string }) {
  return (
    <>
      {trouble ? <Banner tone="danger" text={trouble} /> : null}
      {ready!.left > 0 && (
        <Banner
          tone="warning"
          text={`${ready!.left} saved ${ready!.left === 1 ? 'record is damaged and is' : 'records are damaged and are'} not in the file. Everything else is.`}
        />
      )}
      <Text tone="inkMuted">{`${what} is ready. Choose where to keep it.`}</Text>
      <Button title={busy ? 'One moment…' : 'Save file'} kind="primary" size="large" icon="load" disabled={busy} onPress={save} />
    </>
  );
}

function BackupPart({ total, onDone, onExport }: { total: number; onDone: () => void; onExport: () => void }) {
  const [passphrase, setPassphrase] = useState('');
  const [again, setAgain] = useState('');
  const [shown, setShown] = useState(false);
  const [tried, setTried] = useState(false);
  const making = useMaking(`The backup was saved ${SAVED}. Keep its passphrase safe.`, onDone);
  if (making.ready) return <ReadyPart making={making} what="The encrypted backup" />;
  const problems = tried ? checkNew(passphrase, again) : {};
  const submit = () => {
    setTried(true);
    if (Object.keys(checkNew(passphrase, again)).length) return;
    void making.make(() => makeBackup(passphrase));
  };
  return (
    <>
      {making.trouble ? <Banner tone="danger" text={making.trouble} /> : null}
      <Text tone="inkMuted">
        {`Puts ${patients(total)} in one encrypted file, with prescriptions, lab requests and signatures. You choose where to keep it. Only the passphrase you set here opens it, on this device or another: nobody can recover it.`}
      </Text>
      <PassphraseForm submit="Make backup" busy={making.busy} onSubmit={submit}>
        <PassphraseField id="backup-passphrase" label="Backup passphrase" use="new-password" first shown={shown} value={passphrase} onChange={setPassphrase} hint={NEW_HINT} error={problems.first} />
        <PassphraseField id="backup-again" label="Backup passphrase again" use="new-password" shown={shown} value={again} onChange={setAgain} error={problems.again} />
        <View style={{ flexDirection: 'row' }}>
          <ShowPassphrase shown={shown} onChange={setShown} />
        </View>
      </PassphraseForm>
      <Button title="Export for another system" kind="quiet" disabled={making.busy} onPress={onExport} />
    </>
  );
}

function ExportPart({ total, onDone, onBack }: { total: number; onDone: () => void; onBack: () => void }) {
  const [signatures, setSignatures] = useState(false);
  const making = useMaking(`The export was saved ${SAVED}. It is not encrypted.`, onDone);
  if (making.ready) return <ReadyPart making={making} what="The export, which is not encrypted," />;
  const start = async () => {
    const sure = await confirm({
      title: 'Export without encryption?',
      message: `Anyone who gets the file can read ${patients(total)}${signatures ? ', and copy your signature' : ''}.`,
      icon: 'alert',
      confirm: 'Export without encryption',
    });
    if (sure) await making.make(() => makeExport(signatures));
  };
  return (
    <>
      {making.trouble ? <Banner tone="danger" text={making.trouble} /> : null}
      <Banner tone="warning" text="This file is not encrypted. Anyone who gets it can read every patient, medicine and lab test in it. To keep a copy for yourself, make a backup instead." />
      <Text tone="inkMuted">For a system that reads FHIR: a ZIP with one file for patients, one for medicines and one for lab tests, in the format of the HL7 FHIR Bulk Data Access guide. This app cannot restore from it.</Text>
      <View style={{ flexDirection: 'row' }}>
        <Chip title="Include signature" label="Include signature images" icons={['plus', 'check']} selected={signatures} onChange={setSignatures} />
      </View>
      <Button title={making.busy ? 'One moment…' : 'Export without encryption'} kind="danger" size="large" disabled={making.busy} onPress={() => void start()} />
      <Button title="Make an encrypted backup instead" kind="quiet" disabled={making.busy} onPress={onBack} />
    </>
  );
}
