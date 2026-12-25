import { View } from 'react-native';

import { form } from '../../form';
import type { PageKind } from '../../prescription';
import { contentsOf } from '../../save';
import { Button } from '../../ui/Button';
import { confirm } from '../../ui/ConfirmSheet';
import { Heading } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { LockButton } from '../unlock/unlock';

/** Both forms start over together: they are for the same patient. */
export function RxHeader({ kind, onSaved }: { kind: PageKind; onSaved: () => void }) {
  const startNew = async () => {
    const rx = form.get();
    const contents = contentsOf(rx);
    const empty = !rx.patientName && !rx.patientAge && !rx.patientAddress && !rx.notes && !rx.testNotes && !contents;
    const question = {
      title: kind === 'rx' ? 'Start a new prescription?' : 'Start a new lab request?',
      message: `This clears the patient${contents && ` and ${contents}`}. The prescriber’s details stay.`,
      confirm: 'Clear and start new',
    };
    if (empty || (await confirm(question))) form.startNew();
  };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s }}>
      <Heading style={{ flexGrow: 1 }}>{kind === 'rx' ? 'Prescription' : 'Lab request'}</Heading>
      <View style={{ flexDirection: 'row', gap: space.s }}>
        <LockButton />
        <Button title="Saved" label="Saved patients" kind="ghost" size="small" icon="person" onPress={onSaved} />
        <Button title="New" label={kind === 'rx' ? 'New prescription' : 'New lab request'} kind="ghost" size="small" icon="plus" onPress={startNew} />
      </View>
    </View>
  );
}
