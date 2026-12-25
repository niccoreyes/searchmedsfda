import { useWindowDimensions, View } from 'react-native';

import { form, useForm } from '../../form';
import { Section } from '../../ui/Card';
import { DateField } from '../../ui/DateField';
import { FieldGroup, fieldRow } from '../../ui/FieldShell';
import { RadioField } from '../../ui/RadioField';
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
  return (
    <Section bare title="Patient">
      <FieldGroup>
        <FormField name="patientName" next="patientAge" label="Patient name" autoComplete="off" autoCapitalize="words" box={line} />
        {/* The date, then the choice, move to a line of their own when there is too little room. */}
        <View style={[fieldRow, line]}>
          <FormField name="patientAge" next="patientAddress" label="Age" autoComplete="off" inputMode="numeric" box={{ flexGrow: 1, flexShrink: 1, flexBasis: 72 * fontScale }} />
          <RadioField id="patientSex" label="Sex" options={SEXES} value={sex} onChange={(patientSex) => form.update({ patientSex })} box={{ flexGrow: 2, flexShrink: 1, flexBasis: 188 * fontScale }} />
          <DateField id="date" label="Date" value={date} onChange={form.pickDate} {...(picked && { hint: 'Date you chose' })} box={{ flexGrow: 2, flexShrink: 1, flexBasis: 140 * fontScale }} />
        </View>
        <FormField name="patientAddress" label="Patient address" autoComplete="off" autoCapitalize="words" box={line} />
      </FieldGroup>
    </Section>
  );
}
