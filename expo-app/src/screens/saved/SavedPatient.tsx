import type { MedicationRequest, Patient } from 'fhir/r4';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { fromFhir } from '../../fhir/map';
import { form } from '../../form';
import { medicineName } from '../../prescription';
import { store } from '../../store/store';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';

export function SavedPatient({ patient, onOpen }: { patient: Patient; onOpen: () => void }) {
  const [requests, setRequests] = useState<MedicationRequest[]>([]);
  useEffect(() => {
    store.requestsFor(patient.id!).then(setRequests, () => setRequests([]));
  }, [patient]);
  const rx = fromFhir({ patient, requests });
  const name = rx.patientName || 'Unnamed';

  return (
    <View role="listitem">
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <View style={{ flex: 1, minWidth: 0, gap: space.xs / 2 }}>
          <Text variant="strong" selectable>
            {name}
          </Text>
          <Text variant="small" tone="inkMuted">
            {rx.date}
          </Text>
          {rx.items.map((item) => (
            <Text variant="small" selectable key={item.key}>
              {medicineName(item)}
            </Text>
          ))}
        </View>
        <Button
          title="Open"
          label={`Open ${name}`}
          disabled={!requests.length}
          onPress={() => {
            form.open(rx);
            onOpen();
          }}
        />
      </Card>
    </View>
  );
}
