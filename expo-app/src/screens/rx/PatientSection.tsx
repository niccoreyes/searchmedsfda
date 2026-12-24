import { View } from 'react-native';

import { form, useForm } from '../../form';
import { Section } from '../../ui/Card';
import { DateField } from '../../ui/DateField';
import { Segmented } from '../../ui/Segmented';
import { FormField } from './FormField';
import { row, wide } from './layout';

const SEXES = [
  { value: 'female', title: 'Female' },
  { value: 'male', title: 'Male' },
] as const;

export function PatientSection() {
  const sex = useForm((rx) => rx.patientSex);
  const date = useForm((rx) => rx.date);
  return (
    <Section title="Patient">
      <View style={row}>
        <FormField name="patientName" next="patientAge" label="Patient name" autoComplete="off" autoCapitalize="words" box={wide} />
        <View style={[row, wide, { flexWrap: 'nowrap' }]}>
          <FormField name="patientAge" next="patientAddress" label="Age" autoComplete="off" inputMode="numeric" box={{ width: 88 }} />
          <View style={{ flex: 1 }}>
            <Segmented id="patientSex" label="Sex" options={SEXES} value={sex} onChange={(patientSex) => form.update({ patientSex })} />
          </View>
        </View>
        <FormField name="patientAddress" label="Patient address" autoComplete="off" autoCapitalize="words" box={wide} />
        <DateField id="date" label="Date" value={date} onChange={(next) => form.update({ date: next })} box={{ flexGrow: 1, flexBasis: 160 }} />
      </View>
    </Section>
  );
}
