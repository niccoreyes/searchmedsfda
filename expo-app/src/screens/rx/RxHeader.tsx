import { View } from 'react-native';

import { form } from '../../form';
import { useKeepingNote } from '../../store/keeping';
import { Button } from '../../ui/Button';
import { confirm } from '../../ui/ConfirmSheet';
import { Heading, Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { LockButton } from '../unlock/unlock';

export function RxHeader({ onSaved }: { onSaved: () => void }) {
  const note = useKeepingNote();
  const startNew = async () => {
    const { patientName, patientAge, patientAddress, items, notes } = form.get();
    const empty = !patientName && !patientAge && !patientAddress && !notes && !items.length;
    const question = {
      title: 'Start a new prescription?',
      message: 'This clears the patient and all medicines. The prescriber’s details stay.',
      confirm: 'Clear and start new',
    };
    if (empty || (await confirm(question))) form.startNew();
  };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s }}>
      <Heading style={{ flexGrow: 1 }}>Prescription</Heading>
      <View style={{ flexDirection: 'row', gap: space.s }}>
        <Button title="Saved" label="Saved patients" icon="person" onPress={onSaved} />
        <Button title="New" label="New prescription" icon="plus" onPress={startNew} />
      </View>
      <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <Text variant="small" tone="inkMuted" style={{ flex: 1 }}>
          {note} Save adds it to Saved.
        </Text>
        <LockButton />
      </View>
    </View>
  );
}
