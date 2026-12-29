import type { Patient } from 'fhir/r4';
import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';
import { FlatList, View } from 'react-native';

import { backupNote, closeReminder, isDue } from '../../backup/note';
import { fromLocalDate, inWords } from '../../dates';
import { useForm } from '../../form';
import type { PageKind } from '../../prescription';
import { store } from '../../store/store';
import { BackHeader } from '../../ui/BackHeader';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { confirm } from '../../ui/ConfirmSheet';
import { EmptyState } from '../../ui/EmptyState';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { TextField } from '../../ui/TextField';
import { screenContent, space } from '../../ui/tokens';
import { askToUnlock, LockButton, PassphraseButton } from '../unlock/unlock';
import { matchName, plain } from './matchName';
import { NotSaved } from './NotSaved';
import { SavedPatient } from './SavedPatient';

type Loaded = Awaited<ReturnType<typeof store.patients>>;

type BackupSheetType = ComponentType<{ total: number; first: 'backup' | 'restore'; onClose: () => void }>;

interface SavedScreenProps {
  onBack: () => void;
  onOpen: (page: PageKind) => void;
}

/** During the demo nothing is unlocked or read. */
export function SavedScreen(props: SavedScreenProps) {
  const demo = useForm((rx) => rx.demo);
  if (!demo) return <SavedPatients {...props} />;
  return (
    <View style={screenContent}>
      <BackHeader title="Saved patients" back="the form" onBack={props.onBack} />
      <EmptyState icon="lock-closed" title="Not open during the demo" text="Your saved patients stay out of the demo. Leave it to open them." />
    </View>
  );
}

function SavedPatients({ onBack, onOpen }: SavedScreenProps) {
  const state = store.state.use((value) => value);
  const [loaded, setLoaded] = useState<Loaded>();
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [backup, setBackup] = useState<{ Sheet: BackupSheetType; first: 'backup' | 'restore' }>();
  const note = backupNote.use((value) => value);

  const load = useCallback(async () => {
    setError('');
    try {
      await askToUnlock('open');
      const read = store.state.get() === 'unlocked' ? await store.patients() : undefined;
      // It can have been locked while they were read.
      setLoaded(store.state.get() === 'unlocked' ? read : undefined);
    } catch (reason) {
      setError(messageOf(reason));
    }
  }, []);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    // Locking, here or in another tab, leaves no patient behind, on screen or in memory.
    if (state === 'unlocked') return;
    setLoaded(undefined);
    setQuery('');
    setBackup(undefined);
  }, [state]);
  const list = state === 'unlocked' ? loaded : undefined;

  const named = useMemo(() => (list?.patients ?? []).map((patient) => ({ patient, name: plain(patient.name?.[0]?.text ?? '') })), [list]);
  const found = useMemo(() => named.filter(({ name }) => matchName(name, query)).map(({ patient }) => patient), [named, query]);
  const total = named.length;

  const onDeleted = useCallback((id: string) => setLoaded((now) => now && { ...now, patients: now.patients.filter((patient) => patient.id !== id) }), []);
  const deleteAll = async () => {
    const sure = await confirm({
      title: `Delete ${total === 1 ? 'the saved patient' : `all ${total.toLocaleString()} saved patients`}?`,
      message: 'This deletes every saved patient and prescription on this device. It cannot be undone.',
      confirm: 'Delete everything',
    });
    if (!sure) return;
    try {
      await store.deleteAll();
      setLoaded({ patients: [], damaged: 0 });
      setQuery('');
      showSnackbar({ text: 'All saved patients were deleted.' });
    } catch (reason) {
      showSnackbar({ text: `Nothing was deleted. ${messageOf(reason)}`, tone: 'danger' });
    }
  };

  const askBackup = async (first: 'backup' | 'restore') => {
    try {
      if (!(await askToUnlock(first === 'restore' ? 'restore' : 'open')) || store.state.get() !== 'unlocked') return;
      const { BackupSheet } = await import('../backup/BackupSheet').catch(() => {
        throw new Error('A part of the app could not be loaded. Check the connection and try again.');
      });
      setBackup({ Sheet: BackupSheet, first });
      // The lock may have been set up just now.
      void load();
    } catch (reason) {
      showSnackbar({ text: messageOf(reason), tone: 'danger' });
    }
  };
  const closeBackup = () => {
    setBackup(undefined);
    void load();
  };
  const restoreButton = <Button size="small" title="Restore a backup" onPress={() => void askBackup('restore')} />;
  const due = isDue(note, list?.patients[0]?.meta?.lastUpdated);

  return (
    <>
      <FlatList
        role="list"
        data={found}
        keyExtractor={(patient) => patient.id!}
        renderItem={({ item }) => <SavedPatient patient={item} onOpen={onOpen} onDeleted={onDeleted} />}
        contentContainerStyle={[screenContent, { gap: space.m }]}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ gap: space.m }}>
            <BackHeader title="Saved patients" back="the form" onBack={onBack} />
            {state === 'unlocked' && (
              <>
                <Text variant="small" tone="inkMuted">
                  Encrypted, on this device only. Each prescription keeps the patient, medicines, lab tests, notes, your details and signature.
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
                  <LockButton />
                  <PassphraseButton />
                  {total > 0 && <Button title="Backup" label="Backup and restore" kind="ghost" size="small" icon="save" onPress={() => void askBackup('backup')} />}
                  {total > 0 && <Button title="Delete all" label="Delete all saved patients" kind="danger" size="small" onPress={deleteAll} />}
                </View>
                {total > 0 &&
                  (due ? (
                    <Banner
                      text={note.made ? `The last backup is from ${lastBackup(note.made)}. Patients saved since are only on this device.` : 'There is no backup yet. If this device is lost, so are the saved patients.'}
                      action={
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
                          <Button size="small" title="Back up" onPress={() => void askBackup('backup')} />
                          <Button size="small" title="Not now" label="Not now: remind me in 30 days" kind="ghost" onPress={closeReminder} />
                        </View>
                      }
                    />
                  ) : (
                    <Text variant="small" tone="inkMuted">{note.made ? `Last backup: ${lastBackup(note.made)}` : 'No backup yet'}</Text>
                  ))}
              </>
            )}
            {state === 'unlocked' && <NotSaved onOpen={onOpen} />}
            {list?.damaged ? <Banner tone="danger" text={`${list.damaged} saved ${list.damaged === 1 ? 'patient is' : 'patients are'} damaged and cannot be read.`} /> : null}
            {total > 0 && (
              <>
                <TextField
                  id="saved-search" label="Search saved patients" hideLabel placeholder="Search by patient name" icon="search" inputMode="search" enterKeyHint="search"
                  autoComplete="off" autoCorrect={false} value={query} onChangeText={setQuery} onClear={() => setQuery('')}
                />
                <Text role="status" variant="small" tone="inkMuted">
                  {query.trim() ? `${found.length.toLocaleString()} of ${total.toLocaleString()} patients` : `${total.toLocaleString()} ${total === 1 ? 'patient' : 'patients'}, last saved first`}
                </Text>
              </>
            )}
          </View>
        }
        ListEmptyComponent={
          error ? (
            <Banner tone="danger" text={`The saved patients could not be read. ${error}`} action={<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}><Button size="small" title="Try again" onPress={load} />{state === 'none' && restoreButton}</View>} />
          ) : state === 'locked' ? (
            <EmptyState icon="lock-closed" title="Saved patients are locked" text="Unlock to see them on this device." action={<Button size="small" title="Unlock" kind="primary" onPress={load} />} />
          ) : total ? (
            <EmptyState icon="search" title="No saved patient with that name" text="Try fewer letters, or only the family name." />
          ) : state === 'unlocked' && !list ? (
            <Text tone="inkMuted">Loading…</Text>
          ) : list?.damaged ? undefined : (
            <EmptyState icon="person" title="Nothing saved yet" text="Write a prescription or lab request and press Save. Or bring your patients over from another device." action={restoreButton} />
          )
        }
      />
      {backup && state === 'unlocked' && <backup.Sheet total={total} first={backup.first} onClose={closeBackup} />}
    </>
  );
}

const lastBackup = (made: string) => inWords(fromLocalDate(new Date(made)));
const messageOf = (reason: unknown) => (reason instanceof Error ? reason.message : '');
