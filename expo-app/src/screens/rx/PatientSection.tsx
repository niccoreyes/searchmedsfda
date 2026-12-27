import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { form, useForm } from '../../form';
import { Section } from '../../ui/Card';
import { DateField } from '../../ui/DateField';
import { FieldGroup, fieldRow, GroupLine } from '../../ui/FieldShell';
import { RadioField } from '../../ui/RadioField';
import { SuggestionChip } from '../../ui/SuggestionChip';
import { Text } from '../../ui/Text';
import { REAL_KEYBOARD } from '../../ui/TextField';
import { space } from '../../ui/tokens';
import { FormField } from './FormField';
import { line } from './layout';

const SEXES = [
  { value: 'female', title: 'Female' },
  { value: 'male', title: 'Male' },
] as const;

export function PatientSection() {
  const sex = useForm((rx) => rx.patientSex);
  const { fontScale } = useWindowDimensions();
  const date = useForm((rx) => rx.date);
  const picked = useForm((rx) => rx.datePicked);
  // The number pad of an iPhone has no letters for "months". Asked only while the doctor is at the age.
  const [atAge, setAtAge] = useState(false);
  const done = () => setAtAge(false);
  return (
    <Section bare title="Patient">
      <FieldGroup>
        <FormField name="patientName" next="patientAge" label="Patient name" autoComplete="off" autoCorrect={false} autoCapitalize="words" box={line} onFocus={done} />
        {/* The date, then the choice, move to a line of their own when there is too little room. */}
        <View style={[fieldRow, line]}>
          {/* With nothing chosen yet, Next closes the keyboard over the choice. */}
          <FormField
            name="patientAge"
            {...((sex || REAL_KEYBOARD) && { next: 'patientAddress' })}
            label="Age"
            autoComplete="off"
            inputMode="numeric"
            box={{ flexGrow: 1, flexShrink: 1, flexBasis: 72 * fontScale }}
            onFocus={() => setAtAge(true)}
          />
          <RadioField
            id="patientSex"
            label="Sex"
            options={SEXES}
            value={sex}
            onChange={(patientSex) => {
              done();
              form.update({ patientSex });
            }}
            box={{ flexGrow: 2, flexShrink: 1, flexBasis: 188 * fontScale }}
          />
          <DateField id="date" label="Date" value={date} onChange={form.pickDate} {...(picked && { hint: 'Date you chose' })} box={{ flexGrow: 2, flexShrink: 1, flexBasis: 140 * fontScale }} />
        </View>
        {atAge && <AgeUnits />}
        <FormField name="patientAddress" next="items" label="Patient address" autoComplete="off" autoCorrect={false} autoCapitalize="words" box={line} onFocus={done} />
      </FieldGroup>
    </Section>
  );
}

/** A number alone means years. Offers months and days for the ages where they are used, and the way back. */
function AgeUnits() {
  const age = useForm((rx) => rx.patientAge).trim();
  const [, number, unit] = /^(\d{1,2})(?: (month|day)s?)?$/.exec(age) ?? [];
  const count = Number(number);
  if (!count || count > 36) return null;
  const write = (patientAge: string) => form.update({ patientAge });
  const counted = (word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
  return (
    <GroupLine role="group" aria-label="Unit of the age" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s }}>
      <Text variant="small" tone="inkMuted">
        {`${unit ? age : counted('year')}, or`}
      </Text>
      {unit ? (
        <SuggestionChip title={`Back to ${counted('year')}`} onPress={() => write(String(count))} />
      ) : (
        ['month', 'day'].map((word) => <SuggestionChip key={word} title={counted(word)} onPress={() => write(counted(word))} />)
      )}
    </GroupLine>
  );
}
