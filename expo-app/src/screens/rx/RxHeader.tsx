import { View } from 'react-native';

import { form } from '../../form';
import { Button } from '../../ui/Button';
import { confirm } from '../../ui/ConfirmSheet';
import { Heading } from '../../ui/Text';
import { space } from '../../ui/tokens';

export function RxHeader({ onSaved }: { onSaved: () => void }) {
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
    </View>
  );
}
