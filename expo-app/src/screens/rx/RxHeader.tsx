import { View } from 'react-native';

import { form, useForm } from '../../form';
import type { PageKind } from '../../prescription';
import { contentsOf } from '../../save';
import { Button } from '../../ui/Button';
import { confirm } from '../../ui/ConfirmSheet';
import { Heading } from '../../ui/Text';
import { inset, space } from '../../ui/tokens';
import { LockButton } from '../unlock/unlock';

/** Both forms start over together: they are for the same patient. */
export function RxHeader({ kind, alone, onSaved }: { kind: PageKind; alone: boolean; onSaved: () => void }) {
  const patient = useForm((rx) => rx.patientName.trim());
  const demo = useForm((rx) => rx.demo);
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
      {/* Alone, the switch above already says which form this is, so the heading says for whom. */}
      <Heading numberOfLines={1} style={{ flexGrow: 1, flexShrink: 1, paddingLeft: inset }}>
        {alone ? patient || 'No patient yet' : kind === 'rx' ? 'Prescription' : 'Lab request'}
      </Heading>
      <View style={{ flexDirection: 'row', gap: space.s }}>
        <LockButton />
        {!demo && <Button title="Saved" label="Saved patients" kind="ghost" size="small" icon="person" onPress={onSaved} />}
        <Button title="New" label={kind === 'rx' ? 'New prescription' : 'New lab request'} kind="ghost" size="small" icon="plus" onPress={startNew} />
      </View>
    </View>
  );
}
