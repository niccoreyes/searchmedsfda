import { useState } from 'react';
import { View } from 'react-native';

import { useForm } from '../../form';
import { Button } from '../../ui/Button';
import { Card, Section } from '../../ui/Card';
import { FieldGroup, fieldRow } from '../../ui/FieldShell';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { FormField } from './FormField';
import { line, narrow, wide } from './layout';

/** Once name and licence are known this is one line, so that the patient comes first. */
export function PrescriberSection() {
  const name = useForm((rx) => rx.doctorName.trim());
  const clinic = useForm((rx) => rx.clinicName.trim());
  const licence = useForm((rx) => rx.doctorLicence.trim());
  const [editing, setEditing] = useState(false);

  if (name && licence && !editing) {
    return (
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: 10 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="strong" numberOfLines={2}>
            {name}
          </Text>
          <Text variant="small" tone="inkMuted" numberOfLines={2}>
            {[clinic, `PRC ${licence}`].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Button title="Edit" kind="ghost" size="small" label="Edit prescriber" onPress={() => setEditing(true)} />
      </Card>
    );
  }

  return (
    // Typing the last missing detail must not fold the section away under the cursor.
    <View onFocus={() => setEditing(true)}>
      <Section bare title="Prescriber" action={editing && name && licence ? <Button title="Done" kind="ghost" size="small" label="Done with prescriber" onPress={() => setEditing(false)} /> : null}>
        <FieldGroup>
          <FormField
            name="doctorName"
            next="doctorSpecialty"
            label="Prescriber name"
            placeholder="Juan Dela Cruz, MD"
            autoComplete="name"
            autoCapitalize="words"
            box={wide}
          />
          <FormField
            name="doctorSpecialty"
            next="clinicName"
            label="Specialty"
            placeholder="Family Medicine"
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
