import type { MedicationRequest, Patient } from 'fhir/r4';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { today } from '../../dates';
import { fromFhir } from '../../fhir/map';
import { form } from '../../form';
import { medicineName, type Prescription } from '../../prescription';
import { store } from '../../store/store';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { space, themed } from '../../ui/tokens';

/** The patient's prescriptions, the one saved last first. */
function prescriptions(patient: Patient, requests: MedicationRequest[]): Prescription[] {
  const groups = new Map<string, MedicationRequest[]>();
  const newestFirst = [...requests].sort((a, b) => (b.meta?.lastUpdated ?? '').localeCompare(a.meta?.lastUpdated ?? ''));
  for (const request of newestFirst) {
    const group = request.groupIdentifier?.value ?? '';
    groups.set(group, [...(groups.get(group) ?? []), request]);
  }
  return [...groups.values()].map((lines) => fromFhir({ patient, requests: lines }));
}

/** Puts another prescription in the form, and offers the replaced one back. */
function load(change: () => void, onOpen: () => void) {
  const earlier = form.get();
  change();
  onOpen();
  if (earlier.patientName || earlier.items.length || earlier.notes) {
    showSnackbar({
      text: `Replaced the unfinished form${earlier.patientName ? ` for ${earlier.patientName}` : ''}.`,
      action: { title: 'Undo', onPress: () => form.replace(earlier) },
    });
  }
}

export function SavedPatient({ patient, onOpen }: { patient: Patient; onOpen: () => void }) {
  const styles = useStyles();
  const [requests, setRequests] = useState<MedicationRequest[]>([]);
  const [all, setAll] = useState(false);
  useEffect(() => {
    store.requestsFor(patient.id!).then(setRequests, () => setRequests([]));
  }, [patient]);
  const saved = useMemo(() => prescriptions(patient, requests), [patient, requests]);
  const last = saved[0] ?? fromFhir({ patient, requests: [] });
  const name = last.patientName || 'Unnamed';
  const about = [last.patientAge && `Age ${last.patientAge}`, last.patientSex === 'female' ? 'Female' : last.patientSex === 'male' ? 'Male' : ''].filter(Boolean).join(' · ');

  return (
    <View role="listitem">
      <Card style={styles.card}>
        <View>
          <Text variant="strong" selectable>
            {name}
          </Text>
          {about ? (
            <Text variant="small" tone="inkMuted">
              {about}
            </Text>
          ) : null}
        </View>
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
                    {medicineName(item)}
                  </Text>
                ))}
                {rx.notes ? (
                  <Text variant="small" tone="inkMuted" numberOfLines={2}>
                    Notes: {rx.notes}
                  </Text>
                ) : null}
              </View>
              <Button title={verb} label={`${verb} ${name}, ${rx.date}`} onPress={() => load(() => form.open(rx), onOpen)} />
            </View>
          );
        })}
        <View style={styles.actions}>
          <Button title="New prescription" label={`New prescription for ${name}`} icon="plus" onPress={() => load(() => form.startFor(last), onOpen)} />
          {saved.length > 1 && (
            <Button
              title={all ? 'Hide earlier' : `Earlier (${saved.length - 1})`}
              label={all ? `Hide earlier prescriptions of ${name}` : `Earlier (${saved.length - 1}) prescriptions of ${name}`}
              expanded={all}
              onPress={() => setAll(!all)}
            />
          )}
        </View>
      </Card>
    </View>
  );
}

const useStyles = themed((c) => ({
  card: { gap: space.m },
  prescription: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.m, paddingTop: space.m, borderTopWidth: 1, borderColor: c.line },
  lines: { flexGrow: 1, flexShrink: 1, flexBasis: 180, gap: space.xs / 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
}));
