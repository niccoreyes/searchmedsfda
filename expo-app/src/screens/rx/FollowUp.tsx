import { Platform, View } from 'react-native';

import { inWords } from '../../dates';
import { followUpsIn, later } from '../../followUp';
import { form, useForm } from '../../form';
import { Button, IconButton } from '../../ui/Button';
import { DateField } from '../../ui/DateField';
import { SuggestionChip } from '../../ui/SuggestionChip';
import { space } from '../../ui/tokens';

const set = (followUp: string) => form.update({ followUp });

/** The day to come back. One that the notes name is offered, and taken over only with a tap. */
export function FollowUp() {
  const day = useForm((rx) => rx.followUp ?? '');
  const date = useForm((rx) => rx.date);
  const notes = useForm((rx) => `${rx.notes}\n${rx.testNotes}`);
  const found = followUpsIn(notes, date);
  const offered = found.includes(day) ? [] : found;
  return (
    <View style={{ gap: space.s }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
        {/* The picker of iOS cannot be empty. */}
        {Platform.OS === 'ios' && !day ? (
          <Button title="Add a follow-up date" kind="ghost" size="small" icon="calendar" onPress={() => set(later(date, 1, 'week'))} />
        ) : (
          <DateField id="followUp" label="Follow-up" value={day} onChange={set} {...(day && day <= date && { error: 'This is not after the date of the form.' })} box={{ flexGrow: 1, maxWidth: 260 }} />
        )}
        {day !== '' && <IconButton icon="close" label="Clear the follow-up date" kind="ghost" plain onPress={() => set('')} />}
      </View>
      {offered.length > 0 && (
        <View role="group" aria-label="Follow-up dates in the notes" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          {offered.map((one) => (
            <SuggestionChip key={one} title={`Follow-up ${inWords(one)}`} note="from the notes" label={`Set follow-up to ${inWords(one)}`} onPress={() => set(one)} />
          ))}
        </View>
      )}
    </View>
  );
}
