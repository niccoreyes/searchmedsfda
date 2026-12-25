import { useLayoutEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { useForm } from '../../form';
import { Button } from '../../ui/Button';
import { Card, Section } from '../../ui/Card';
import { focusField } from '../../ui/fields';
import { FieldGroup, fieldRow } from '../../ui/FieldShell';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { FormField } from './FormField';
import { line, narrow, wide } from './layout';
import { target } from './lead';

/** One line unless it is being filled in, so that the patient comes first. */
export function PrescriberSection() {
  const name = useForm((rx) => rx.doctorName.trim());
  const clinic = useForm((rx) => rx.clinicName.trim());
  const licence = useForm((rx) => rx.doctorLicence.trim());
  const ptr = useForm((rx) => rx.doctorPtr.trim());
  const [editing, setEditing] = useState(false);

  const wanted = target.use((field) => field === 'doctorName' || field === 'doctorLicence');
  useLayoutEffect(() => {
    if (wanted) setEditing(true);
  }, [wanted]);

  const known = name !== '' && licence !== '';
  const toName = useRef(false);
  const open = () => {
    toName.current = !known;
    setEditing(true);
  };
  // As the fields are drawn, not on a timer: a late one takes the cursor out of the field being typed in.
  useLayoutEffect(() => {
    if (editing && toName.current) focusField('doctorName');
    toName.current = false;
  }, [editing]);

  if (!editing) {
    return (
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: 10 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="strong" numberOfLines={2}>
            {name || 'Your details'}
          </Text>
          <Text variant="small" tone="inkMuted" numberOfLines={2}>
            {known ? [clinic, `PRC ${licence}`, ptr && `PTR ${ptr}`].filter(Boolean).join(' · ') : name ? 'PRC number missing. It is printed on every page.' : 'Name, clinic and PRC number, printed on every page'}
          </Text>
        </View>
        <Button title={known ? 'Edit' : 'Add'} kind="ghost" size="small" label={known ? 'Edit prescriber' : 'Add your details'} onPress={open} />
      </Card>
    );
  }

  return (
    <View>
      <Section bare title="Prescriber" action={<Button title="Done" kind="ghost" size="small" label="Done with prescriber" onPress={() => setEditing(false)} />}>
        <FieldGroup>
          <FormField
            name="doctorName"
            next="doctorSpecialty"
            label="Prescriber name"
            placeholder="e.g. Juan Dela Cruz, MD"
            autoComplete="name"
            autoCapitalize="words"
            box={wide}
          />
          <FormField
            name="doctorSpecialty"
            next="clinicName"
            label="Specialty"
            placeholder="e.g. Family Medicine"
            autoComplete="organization-title"
            autoCapitalize="words"
            box={wide}
          />
          <FormField name="clinicName" next="clinicAddress" label="Clinic name" autoComplete="organization" autoCapitalize="words" box={wide} />
          <FormField name="clinicAddress" next="doctorEmail" label="Clinic address" autoComplete="street-address" autoCapitalize="words" box={wide} />
          <FormField name="doctorEmail" next="doctorPhone" label="Email" autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect={false} box={wide} />
          <FormField name="doctorPhone" next="doctorLicence" label="Phone" autoComplete="tel" inputMode="tel" box={wide} />
          <View style={[fieldRow, line]}>
            <FormField name="doctorLicence" next="doctorPtr" label="PRC number" autoComplete="off" inputMode="numeric" box={narrow} />
            <FormField name="doctorPtr" next="doctorS2" label="PTR number" autoComplete="off" inputMode="numeric" box={narrow} />
            <FormField name="doctorS2" next="patientName" label="S2 number" placeholder="If needed" autoComplete="off" autoCapitalize="characters" box={narrow} />
          </View>
        </FieldGroup>
      </Section>
    </View>
  );
}
