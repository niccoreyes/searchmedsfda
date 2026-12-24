import type { MedicationRequest, Patient } from 'fhir/r4';
import { useEffect, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { fromFhir } from '../../fhir/map';
import { form } from '../../form';
import { store } from '../../store/store';
import { Button } from '../../ui/Button';
import { colors, text } from '../../ui/theme';

const PROTECTION = {
  encrypted: 'Saved on this device only, encrypted.',
  'not encrypted':
    'Saved in this browser only, not encrypted. Anyone who can use this browser can read it.',
};

export function SavedScreen({ onOpen }: { onBack: () => void; onOpen: () => void }) {
  const [patients, setPatients] = useState<Patient[]>();
  const [error, setError] = useState('');

  useEffect(() => {
    store.patients().then(setPatients, (reason) => setError(String(reason?.message ?? reason)));
  }, []);

  return (
    <FlatList
      role="list"
      data={patients ?? []}
      keyExtractor={(patient) => patient.id!}
      renderItem={({ item }) => <SavedPatient patient={item} onOpen={onOpen} />}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text role="heading" aria-level={2} style={text.title}>
            Saved patients
          </Text>
          <Text style={text.small}>{PROTECTION[store.protection]}</Text>
        </View>
      }
      ListEmptyComponent={
        <Text style={text.body}>{error || (patients ? 'Nothing saved yet.' : 'Loading…')}</Text>
      }
    />
  );
}

function SavedPatient({ patient, onOpen }: { patient: Patient; onOpen: () => void }) {
  const [requests, setRequests] = useState<MedicationRequest[]>([]);
  useEffect(() => {
    store.requestsFor(patient.id!).then(setRequests, () => setRequests([]));
  }, [patient]);
  const name = patient.name?.[0]?.text ?? 'Unnamed';

  return (
    <View role="listitem" style={styles.row}>
      <View style={styles.rowText}>
        <Text selectable style={text.strong}>
          {name}
        </Text>
        {requests.map((request) => (
          <Text selectable key={request.id} style={text.small}>
            {request.medicationCodeableConcept?.text}
          </Text>
        ))}
      </View>
      <Button
        title="Open"
        label={`Open ${name}`}
        disabled={!requests.length}
        onPress={() => {
          form.open(fromFhir({ patient, requests }));
          onOpen();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 8 },
  header: { gap: 4, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
});
