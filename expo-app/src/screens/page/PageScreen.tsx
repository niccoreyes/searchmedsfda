import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { form, useForm } from '../../form';
import { canSharePdf, printPrescription, savePng, sharePdf } from '../../rx-page/output';
import { Preview } from '../../rx-page/Preview';
import { Button } from '../../ui/Button';
import { colors, text } from '../../ui/theme';

export function PageScreen({ onBack }: { onBack: () => void }) {
  const rx = useForm((current) => current);
  const [message, setMessage] = useState('');

  const run = async (work: Promise<string | void>) => {
    setMessage('Working…');
    try {
      setMessage((await work) || '');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'That did not work.');
    }
  };

  return (
    <View style={styles.screen}>
      <View style={styles.bar}>
        <View style={styles.actions}>
          <Button title="Back" label="Back to the form" onPress={onBack} />
          <Button title="Print" kind="primary" style={styles.grow} onPress={() => run(printPrescription(form.get()))} />
          <Button title="Picture" label="Save picture" style={styles.grow} onPress={() => run(savePng(form.get()))} />
          {canSharePdf && <Button title="PDF" label="Share as PDF" onPress={() => run(sharePdf(form.get()))} />}
        </View>
        <View role="status" aria-live="polite">
          {message ? <Text style={text.small}>{message}</Text> : null}
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.sheet}>
          <Preview rx={rx} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { gap: 8, padding: 12, borderBottomWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  actions: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1 },
  content: { padding: 12, alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 820, borderWidth: 1, borderColor: colors.line },
});
