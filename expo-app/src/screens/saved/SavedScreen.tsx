import type { Patient } from 'fhir/r4';
import { useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';

import { store } from '../../store/store';
import { BackHeader } from '../../ui/BackHeader';
import { Banner } from '../../ui/Banner';
import { EmptyState } from '../../ui/EmptyState';
import { Text } from '../../ui/Text';
import { screenContent, space } from '../../ui/tokens';
import { SavedPatient } from './SavedPatient';

export function SavedScreen({ onBack, onOpen }: { onBack: () => void; onOpen: () => void }) {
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
      contentContainerStyle={[screenContent, { gap: space.m }]}
      ListHeaderComponent={
        <View style={{ gap: space.m }}>
          <BackHeader title="Saved patients" back="the prescription" onBack={onBack} />
          <Protection />
          <Text variant="small" tone="inkMuted">
            Each saved prescription keeps the patient, medicines, notes, your details and signature.
          </Text>
        </View>
      }
      ListEmptyComponent={
        error ? (
          <Banner tone="danger" text={`The saved patients could not be read. ${error}`} />
        ) : patients ? (
          <EmptyState icon="person" title="Nothing saved yet" text="Write a prescription and press Save." />
        ) : (
          <Text tone="inkMuted">Loading…</Text>
        )
      }
    />
  );
}

const Protection = () =>
  store.protection === 'encrypted' ? (
    <Banner text="Saved on this device only, encrypted." />
  ) : (
    <Banner tone="warning" text="Saved in this browser only, not encrypted. Anyone who can use this browser can read it." />
  );
