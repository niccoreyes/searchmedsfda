import { memo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { form, useForm } from '../../form';
import type { PrescriptionItem } from '../../prescription';
import { missingForSave, savePrescription } from '../../save';
import { SignaturePad } from '../../signature/SignaturePad';
import { Button } from '../../ui/Button';
import { DateField } from '../../ui/DateField';
import { Field, FormField } from '../../ui/Field';
import { SexField } from '../../ui/SexField';
import { colors, text } from '../../ui/theme';

export function RxScreen({ onPreview, onSaved }: { onPreview: () => void; onSaved: () => void }) {
  const items = useForm((rx) => rx.items);
  const date = useForm((rx) => rx.date);
  const signed = useForm((rx) => rx.signature !== '');
  const [message, setMessage] = useState('');

  const save = async () => {
    const missing = missingForSave(form.get());
    if (missing) return setMessage(missing);
    try {
      await savePrescription(form.get());
      setMessage('Saved on this device.');
    } catch (error) {
      setMessage(`Not saved. ${error instanceof Error ? error.message : ''}`);
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <Section title="Patient">
          <FormField name="patientName" next="patientAge" label="Patient name" autoComplete="off" autoCapitalize="words" />
          <View style={styles.pair}>
            <FormField name="patientAge" next="patientAddress" label="Age" box={styles.narrow} inputMode="numeric" />
            <View style={styles.grow}>
              <SexField />
            </View>
          </View>
          <FormField name="patientAddress" label="Patient address" autoComplete="off" autoCapitalize="words" />
          <DateField id="date" label="Date" value={date} onChange={(next) => form.update({ date: next })} />
        </Section>

        <Section title="Medicines">
          {items.length === 0 && (
            <Text style={text.small}>None yet. Find a drug in Search and press Add.</Text>
          )}
          {items.map((item, index) => (
            <Medicine key={item.key} item={item} index={index} count={items.length} />
          ))}
        </Section>

        <Section title="Doctor">
          <FormField name="doctorName" next="doctorSpecialty" label="Doctor name" autoComplete="name" autoCapitalize="words" />
          <FormField name="doctorSpecialty" next="doctorAddress" label="Specialty" autoCapitalize="words" />
          <FormField name="doctorAddress" next="doctorEmail" label="Clinic address" autoComplete="street-address" autoCapitalize="words" />
          <FormField name="doctorEmail" next="doctorPhone" label="Email" autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect={false} />
          <FormField name="doctorPhone" next="doctorLicence" label="Phone" autoComplete="tel" inputMode="tel" />
          <View style={styles.pair}>
            <FormField name="doctorLicence" next="doctorPtr" label="Licence number" box={styles.grow} inputMode="numeric" />
            <FormField name="doctorPtr" label="PTR number" box={styles.grow} inputMode="numeric" />
          </View>
        </Section>

        <Section title="Signature">
          <SignaturePad />
          <View style={styles.actions}>
            <Text style={[text.small, styles.grow]}>Draw with a finger, pen or mouse.</Text>
            <Button title="Clear" label="Clear signature" disabled={!signed} onPress={() => form.update({ signature: '' })} />
          </View>
        </Section>
      </ScrollView>

      <View style={styles.bar}>
        <View role="status" aria-live="polite">
          {message ? <Text style={text.small}>{message}</Text> : null}
        </View>
        <View style={styles.actions}>
          <Button
            title="New"
            label="New prescription"
            onPress={() => {
              form.startNew();
              setMessage('New prescription. The doctor’s details were kept.');
            }}
          />
          <Button title="Saved" onPress={onSaved} />
          <Button title="Save" style={styles.grow} onPress={save} />
          <Button title="View page" kind="primary" style={styles.grow} onPress={onPreview} />
        </View>
      </View>
    </View>
  );
}

const Medicine = memo(function Medicine({ item, index, count }: { item: PrescriptionItem; index: number; count: number }) {
  const number = index + 1;
  return (
    <View role="group" accessibilityLabel={`Medicine ${number}`} style={styles.medicine}>
      <Text selectable style={text.strong}>
        {number}. {item.generic}
        {item.brand ? ` (${item.brand})` : ''}
      </Text>
      <Text selectable style={text.small}>
        {[item.strength, item.form].filter(Boolean).join(' · ')}
      </Text>
      <View style={styles.pair}>
        <Field
          id={`quantity-${item.key}`}
          label={`Quantity ${number}`}
          box={styles.narrow}
          inputMode="numeric"
          enterKeyHint="next"
          value={item.quantity}
          onChangeText={(quantity) => form.updateItem(item.key, { quantity })}
        />
        <Field
          id={`sig-${item.key}`}
          label={`Sig ${number}`}
          box={styles.grow}
          placeholder="1 tablet twice a day"
          enterKeyHint="done"
          value={item.sig}
          onChangeText={(sig) => form.updateItem(item.key, { sig })}
        />
      </View>
      <View style={styles.actions}>
        <Button title="↑" label={`Move medicine ${number} up`} disabled={index === 0} onPress={() => form.moveItem(item.key, -1)} />
        <Button title="↓" label={`Move medicine ${number} down`} disabled={index === count - 1} onPress={() => form.moveItem(item.key, 1)} />
        <Button title="Duplicate" label={`Duplicate medicine ${number}`} onPress={() => form.duplicateItem(item.key)} />
        <Button title="Remove" label={`Remove medicine ${number}`} kind="danger" onPress={() => form.removeItem(item.key)} />
      </View>
    </View>
  );
});

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text role="heading" aria-level={2} style={text.title}>
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 16 },
  section: { gap: 12, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  pair: { flexDirection: 'row', gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  narrow: { width: 100 },
  medicine: { gap: 8, paddingTop: 12, borderTopWidth: 1, borderColor: colors.line },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  bar: { gap: 8, padding: 12, borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
});
