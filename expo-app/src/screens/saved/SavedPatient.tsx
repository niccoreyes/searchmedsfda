import type { Patient } from 'fhir/r4';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { inWords, today } from '../../dates';
import { fromFhir, type Request } from '../../fhir/map';
import { form } from '../../form';
import { kindOf, kindTitle } from '../../kinds';
import { forgetPlaces } from '../rx/place';
import { isDone, medicineName, testLine, type PageKind, type Prescription } from '../../prescription';
import { prescriptions } from '../../save';
import { store } from '../../store/store';
import { Banner } from '../../ui/Banner';
import { Button, IconButton } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { confirm } from '../../ui/ConfirmSheet';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { REAL_KEYBOARD } from '../../ui/TextField';
import { space, themed } from '../../ui/tokens';
import { byFinger, StartSelecting } from './selection';

/** Puts another prescription in the form, and offers the replaced one back. */
function replaceForm(change: () => void, onOpen: () => void) {
  const earlier = form.get();
  change();
  forgetPlaces();
  onOpen();
  if (isDone(earlier)) return;
  if (earlier.patientName || earlier.items.length || earlier.notes || earlier.tests.length || earlier.testNotes) {
    showSnackbar({
      text: `Replaced the unfinished form${earlier.patientName ? ` for ${earlier.patientName}` : ''}.`,
      action: { title: 'Undo', onPress: () => form.replace(earlier) },
    });
  }
}

interface SavedPatientProps {
  patient: Patient;
  onOpen: (page: PageKind) => void;
  onDeleted: (ids: string[]) => void;
  /** Begins selecting with this patient: by holding the name, or with a mouse by the box beside it. */
  onSelect?: (() => void) | undefined;
}

export function SavedPatient({ patient, onOpen, onDeleted, onSelect }: SavedPatientProps) {
  const styles = useStyles();
  const [requests, setRequests] = useState<Request[]>();
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);
  const load = useCallback(() => store.requestsFor(patient.id!).then(setRequests, (reason: Error) => setError(reason.message)), [patient]);
  useEffect(() => void load(), [load]);
  const saved = useMemo(() => prescriptions(patient, requests ?? []), [patient, requests]);
  const last = saved[0] ?? fromFhir({ patient, requests: [] });
  const name = last.patientName || 'Unnamed';
  const about = [last.patientAge && `Age ${last.patientAge}`, last.patientSex === 'female' ? 'Female' : last.patientSex === 'male' ? 'Male' : ''].filter(Boolean).join(' · ');

  const remove = async (question: Parameters<typeof confirm>[0], work: () => Promise<unknown>, done: string) => {
    if (!(await confirm(question))) return;
    try {
      await work();
      // Locked meanwhile, no patient is named any more.
      if (store.state.get() === 'unlocked') showSnackbar({ text: done });
    } catch (reason) {
      showSnackbar({ text: `Nothing was deleted. ${reason instanceof Error ? reason.message : ''}`, tone: 'danger' });
    }
  };
  const deleteOne = (rx: Prescription) =>
    remove(
      { title: 'Delete this prescription?', message: `The prescription of ${rx.date} for ${name} will be deleted. This cannot be undone.`, confirm: 'Delete prescription' },
      () => store.deletePrescription(rx.id).then(load),
      'Prescription deleted.',
    );
  const deletePatient = () =>
    remove(
      { title: `Delete ${name}?`, message: `This deletes the patient${saved.length === 1 ? ' and the saved prescription' : saved.length ? ` and all ${saved.length} saved prescriptions` : ''}. It cannot be undone.`, confirm: 'Delete patient' },
      () => store.deletePatients([patient.id!]).then(() => onDeleted([patient.id!])),
      `${name} was deleted.`,
    );

  return (
    <View role="listitem">
      <Card style={styles.card}>
        <View style={styles.head}>
          {REAL_KEYBOARD && onSelect && <StartSelecting label={`Select ${name}`} onPress={onSelect} />}
          <Pressable accessible={false} focusable={false} onLongPress={() => byFinger() && onSelect?.()} style={styles.name}>
            <Text variant="strong" style={!REAL_KEYBOARD && styles.hold}>{name}</Text>
            {about ? (
              <Text variant="small" tone="inkMuted">
                {about}
              </Text>
            ) : null}
          </Pressable>
        </View>
        {error ? <Banner tone="danger" text={`The prescriptions could not be read. ${error}`} /> : null}
        {requests && !saved.length && (
          <Text variant="small" tone="inkMuted">
            No saved prescriptions.
          </Text>
        )}
        {(all ? saved : saved.slice(0, 1)).map((rx) => {
          const verb = rx.date === today() ? 'Open' : 'Repeat';
          return (
            <View key={rx.id} style={styles.prescription}>
              <View style={styles.lines}>
                <Text variant="label" tone="inkMuted">
                  {rx.date}
                </Text>
                {rx.items.map((item) => (
                  <Text variant="small" selectable key={item.key}>
                    {kindOf(item) !== 'medicine' && <Text variant="label">{kindTitle(kindOf(item))}: </Text>}
                    {medicineName(item)}
                  </Text>
                ))}
                {rx.tests.length ? (
                  <Text variant="small" selectable>
                    <Text variant="label">Request for </Text>
                    {rx.tests.map(testLine).join(', ')}
                  </Text>
                ) : null}
                {rx.followUp ? (
                  <Text variant="small" selectable>
                    <Text variant="label">Follow-up </Text>
                    {inWords(rx.followUp)}
                  </Text>
                ) : null}
                {[rx.notes, rx.testNotes].filter(Boolean).map((notes, at) => (
                  <Text key={at} variant="small" tone="inkMuted" numberOfLines={2}>
                    Notes: {notes}
                  </Text>
                ))}
              </View>
              <Button kind="ghost" size="small" title={verb} label={`${verb} ${name}, ${rx.date}`} onPress={() => replaceForm(() => form.open(rx), () => onOpen(rx.items.length ? 'rx' : 'labs'))} />
              <IconButton icon="trash" kind="danger" size="small" plain label={`Delete prescription of ${rx.date} for ${name}`} onPress={() => deleteOne(rx)} />
            </View>
          );
        })}
        <View style={styles.actions}>
          <Button kind="ghost" size="small" title="Prescription" label={`New prescription for ${name}`} icon="plus" onPress={() => replaceForm(() => form.startFor(last), () => onOpen('rx'))} />
          <Button kind="ghost" size="small" title="Lab request" label={`New lab request for ${name}`} icon="plus" onPress={() => replaceForm(() => form.startFor(last), () => onOpen('labs'))} />
          {saved.length > 1 && (
            <Button
              kind="ghost"
              size="small"
              title={all ? 'Hide earlier' : `Earlier (${saved.length - 1})`}
              label={all ? `Hide earlier prescriptions of ${name}` : `Earlier (${saved.length - 1}) prescriptions of ${name}`}
              expanded={all}
              onPress={() => setAll(!all)}
            />
          )}
          <Button title="Delete" label={`Delete patient ${name}`} kind="danger" size="small" onPress={deletePatient} />
        </View>
      </Card>
    </View>
  );
}

const useStyles = themed((c) => ({
  card: { gap: space.s },
  head: { flexDirection: 'row', alignItems: 'center' },
  hold: { userSelect: 'none' },
  name: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: space.s, ...(Platform.OS === 'web' ? ({ cursor: 'auto', WebkitTouchCallout: 'none' } as object) : {}) },
  prescription: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.m, paddingTop: space.s, borderTopWidth: 1, borderColor: c.line },
  lines: { flexGrow: 1, flexShrink: 1, flexBasis: 140, gap: space.xs / 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
}));
