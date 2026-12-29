import type { Patient } from 'fhir/r4';
import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';
import { BackHandler, FlatList, Platform, useWindowDimensions, View } from 'react-native';

import { backupNote, closeReminder, isDue } from '../../backup/note';
import { fromLocalDate, inWords } from '../../dates';
import { fromFhir } from '../../fhir/map';
import { useForm } from '../../form';
import type { PageKind } from '../../prescription';
import { store } from '../../store/store';
import { ActionBar } from '../../ui/ActionBar';
import { BackHeader } from '../../ui/BackHeader';
import { Banner } from '../../ui/Banner';
import { Button, IconButton } from '../../ui/Button';
import { confirm } from '../../ui/ConfirmSheet';
import { EmptyState } from '../../ui/EmptyState';
import { Icon } from '../../ui/Icon';
import { MenuRow } from '../../ui/Menu';
import { Sheet } from '../../ui/Sheet';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { TextField } from '../../ui/TextField';
import { breakpoint, inset, screenContent, space, themed, TOUCH, useColors } from '../../ui/tokens';
import { askToUnlock, LockButton, unlocking } from '../unlock/unlock';
import { matchName, plain } from './matchName';
import { NotSaved } from './NotSaved';
import { SavedPatient } from './SavedPatient';
import { SelectAll, SelectLine, useListScroll, useSelection, type Line } from './selection';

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
  const [selecting, setSelecting] = useState(false);
  /** The patient that the selecting began with. */
  const [held, setHeld] = useState<string>();
  const [menu, setMenu] = useState(false);
  const styles = useStyles();
  const c = useColors();
  const wide = useWindowDimensions().width >= breakpoint.medium;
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
    setSelecting(false);
    setBackup(undefined);
    setMenu(false);
  }, [state]);
  const list = state === 'unlocked' ? loaded : undefined;

  const named = useMemo(() => (list?.patients ?? []).map((patient) => ({ patient, name: plain(patient.name?.[0]?.text ?? '') })), [list]);
  const found = useMemo(() => named.filter(({ name }) => matchName(name, query)).map(({ patient }) => patient), [named, query]);
  const total = named.length;

  const onDeleted = useCallback((ids: string[]) => setLoaded((now) => now && { ...now, patients: now.patients.filter(({ id }) => !ids.includes(id!)) }), []);

  const scroll = useListScroll<Patient>();
  const { picked, set, start, line } = useSelection(found.map(({ id }) => id!), scroll);
  // Also those that another search does not show now.
  const chosen = selecting ? named.filter(({ patient }) => picked.has(patient.id!)).map(({ patient }) => patient) : [];
  const shown = found.filter(({ id }) => picked.has(id!)).length;
  const select = (on: boolean, first?: string) => {
    start(first ? [first] : []);
    setSelecting(on);
    setHeld(first);
  };
  // The lines are shorter than the cards were. They are measured as they come up, so the place of the one that was held is found in steps.
  const place = held === undefined ? -1 : found.findIndex(({ id }) => id === held);
  useEffect(() => {
    if (!selecting || place < 0) return;
    const show = () => scroll.list.current?.scrollToIndex({ index: place, viewPosition: 0.4, animated: false });
    const timers = [0, 60, 150, 300].map((after) => setTimeout(show, after));
    return () => timers.forEach(clearTimeout);
    // Only when it begins.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selecting, held]);
  // Back and Escape first end the selecting, and only then leave.
  useEffect(() => {
    if (!selecting) return;
    if (Platform.OS !== 'web') {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        setSelecting(false);
        return true;
      });
      return () => back.remove();
    }
    const escape = (event: KeyboardEvent) => {
      // A question on the screen takes it for itself.
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('[role="alertdialog"]')) setSelecting(false);
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [selecting]);
  const deleteChosen = async () => {
    const many = chosen.length > 1;
    const ids = chosen.map(({ id }) => id!);
    const names = chosen.slice(0, chosen.length > 5 ? 4 : 5).map(nameOf);
    const more = chosen.length - names.length;
    const sure = await confirm({
      title: many ? `Delete ${chosen.length.toLocaleString()} patients?` : `Delete ${names[0]}?`,
      message: `${many ? `${names.join(', ')}${more ? ` and ${more.toLocaleString()} more` : ''}. ` : ''}This deletes ${many ? 'them' : 'the patient'} and all their saved prescriptions. It cannot be undone.`,
      confirm: many ? 'Delete patients' : 'Delete patient',
    });
    if (!sure) return;
    try {
      await store.deletePatients(ids);
      onDeleted(ids);
      select(false);
      // Locked meanwhile, no patient is named any more.
      if (store.state.get() === 'unlocked') showSnackbar({ text: many ? `${ids.length.toLocaleString()} patients were deleted.` : `${names[0]} was deleted.` });
    } catch (reason) {
      showSnackbar({ text: `Nothing was deleted. ${messageOf(reason)}`, tone: 'danger' });
    }
  };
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
  const backedUp = note.made ? `Last backup: ${lastBackup(note.made)}` : 'No backup yet';
  const choose = (work: () => void) => {
    setMenu(false);
    // An iPhone shows nothing new until the sheet has gone.
    setTimeout(work, Platform.OS === 'ios' ? 500 : 0);
  };
  const due = isDue(note, list?.patients[0]?.meta?.lastUpdated);

  return (
    <>
      <FlatList
        // Another list, without the heights of the cards.
        key={selecting ? 'select' : 'cards'}
        ref={scroll.list}
        role="list"
        onScroll={scroll.onScroll}
        scrollEventThrottle={16}
        onScrollToIndexFailed={({ index, averageItemLength }) => scroll.list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false })}
        data={found}
        keyExtractor={(patient) => patient.id!}
        renderItem={({ item }) => (selecting ? <SelectPatient patient={item} line={line(item.id!)} /> : <SavedPatient patient={item} onOpen={onOpen} onDeleted={onDeleted} onSelect={total > 1 ? () => select(true, item.id!) : undefined} />)}
        contentContainerStyle={[screenContent, { paddingTop: space.m, gap: selecting ? 0 : space.s }]}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ gap: space.s }}>
            <BackHeader title={selecting ? 'Select patients' : 'Saved patients'} back={selecting ? 'saved patients' : 'the form'} onBack={selecting ? () => select(false) : onBack}>
              {state === 'unlocked' && !selecting && (
                <>
                  <LockButton />
                  {wide && total > 0 && !due && <Button title="Backup" label="Backup and restore" kind="ghost" icon="save" onPress={() => void askBackup('backup')} />}
                  <IconButton icon="more" kind="ghost" label="More about saved patients" onPress={() => setMenu(true)} />
                </>
              )}
            </BackHeader>
            {state === 'unlocked' && !selecting && total > 0 && due && (
              <View role="status" style={styles.reminder}>
                <Icon name="info" size={18} color={c.accent} />
                <Text variant="small" style={{ flex: 1 }}>{backedUp}</Text>
                <Button size="small" title="Back up" onPress={() => void askBackup('backup')} />
                <IconButton size="small" plain kind="ghost" icon="close" label="Not now: remind me in 30 days" onPress={closeReminder} />
              </View>
            )}
            {state === 'unlocked' && !selecting && <NotSaved onOpen={onOpen} scroll={scroll} />}
            {list?.damaged ? <Banner tone="danger" text={`${list.damaged} saved ${list.damaged === 1 ? 'patient is' : 'patients are'} damaged and cannot be read.`} /> : null}
            {total > 0 && (
              <>
                <View style={styles.search}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <TextField
                      id="saved-search" label="Search saved patients" hideLabel placeholder="Search by patient name" icon="search" inputMode="search" enterKeyHint="search"
                      autoComplete="off" autoCorrect={false} value={query} onChangeText={setQuery} onClear={() => setQuery('')}
                    />
                  </View>
                  {!selecting && total > 1 && <Button kind="ghost" title="Select" label="Select patients to delete" onPress={() => select(true)} />}
                </View>
                {selecting ? (
                  <SelectAll label={query.trim() ? 'Select all patients found' : 'Select all saved patients'} state={found.length && shown === found.length ? 'all' : shown ? 'some' : 'none'} onPress={() => set(found.map(({ id }) => id!), shown < found.length)}>
                    <Text role="status" variant="small" tone="inkMuted">
                      {`${chosen.length.toLocaleString()} of ${total.toLocaleString()} selected`}
                    </Text>
                  </SelectAll>
                ) : (
                  <Text role="status" variant="small" tone="inkMuted" style={{ paddingHorizontal: inset }}>
                    {query.trim() ? `${found.length.toLocaleString()} of ${total.toLocaleString()} patients` : `${total.toLocaleString()} ${total === 1 ? 'patient' : 'patients'}, last saved first`}
                  </Text>
                )}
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
      {selecting && (
        <ActionBar>
          <Button size="large" title="Cancel" label="Cancel selecting" onPress={() => select(false)} />
          <Button size="large" kind="danger" icon="trash" title={chosen.length ? `Delete ${chosen.length.toLocaleString()} ${chosen.length === 1 ? 'patient' : 'patients'}` : 'Delete'} disabled={!chosen.length} onPress={() => void deleteChosen()} />
        </ActionBar>
      )}
      <Sheet visible={menu && state === 'unlocked'} title="Saved patients" onClose={() => setMenu(false)}>
        <Text variant="small" tone="inkMuted">
          Encrypted, on this device only. Each prescription keeps the patient, medicines, lab tests, notes, your details and signature.
        </Text>
        <View>
          {total > 0 && <MenuRow title="Backup and restore" subtitle={backedUp} onPress={() => choose(() => void askBackup('backup'))} />}
          <MenuRow title="Unlocking" subtitle={unlocking.about()} onPress={() => choose(unlocking.open)} />
          {total > 0 && <MenuRow danger title="Delete all saved patients" subtitle="Asks first. It cannot be undone." onPress={() => choose(() => void deleteAll())} />}
        </View>
      </Sheet>
      {backup && state === 'unlocked' && <backup.Sheet total={total} first={backup.first} onClose={closeBackup} />}
    </>
  );
}

/** One short line for each patient, so that many are in reach of one drag. */
function SelectPatient({ patient, line }: { patient: Patient; line: Line }) {
  const styles = useStyles();
  const name = nameOf(patient);
  const saved = patient.meta?.lastUpdated;
  const { patientAge, patientSex } = fromFhir({ patient, requests: [] });
  return (
    <View role="listitem" style={[styles.line, line.picked && styles.picked]} onLayout={({ nativeEvent }) => line.onHeight(nativeEvent.layout.height)}>
      <SelectLine label={`Select ${name}`} line={line}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="small">{name}</Text>
          <Text variant="small" tone="inkMuted">
            {[patientAge && `Age ${patientAge}`, patientSex === 'female' ? 'Female' : patientSex === 'male' ? 'Male' : '', saved && `Saved ${fromLocalDate(new Date(saved))}`].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </SelectLine>
    </View>
  );
}

const useStyles = themed((c) => ({
  reminder: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingLeft: inset },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  // Selecting text ends a drag.
  line: { flexDirection: 'row', userSelect: 'none', borderBottomWidth: 1, borderColor: c.line, paddingVertical: space.xs, paddingHorizontal: space.m, minHeight: TOUCH + space.m, backgroundColor: c.surface },
  picked: { backgroundColor: c.accentSoft },
}));
const nameOf = (patient: Patient) => patient.name?.[0]?.text || 'Unnamed';
const lastBackup = (made: string) => inWords(fromLocalDate(new Date(made)));
const messageOf = (reason: unknown) => (reason instanceof Error ? reason.message : '');
