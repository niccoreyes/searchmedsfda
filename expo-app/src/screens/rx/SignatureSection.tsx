import { useState } from 'react';
import { View } from 'react-native';

import { flushDraft, form, useForm } from '../../form';
import { keepSignature, SignatureSheet } from '../../signature/SignatureSheet';
import { SignatureView } from '../../signature/SignatureView';
import { usePhoto } from '../../signature/usePhoto';
import { Button } from '../../ui/Button';
import { Section } from '../../ui/Card';
import { confirm } from '../../ui/ConfirmSheet';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { radius, space, themed } from '../../ui/tokens';

/** Shows a picture of the signature, so that scrolling past it can never change it. */
export function SignatureSection() {
  const styles = useStyles();
  const signature = useForm((rx) => rx.signature);
  const [signing, setSigning] = useState(false);
  const [reading, setReading] = useState(false);
  const photo = usePhoto();

  const upload = async () => {
    const source = await photo.choose();
    if (!source) return;
    setReading(true);
    const png = await photo.findInk(source).catch(() => null);
    setReading(false);
    if (png) keepSignature({ kind: 'picture', png }, 'Signature uploaded.');
    else showSnackbar({ text: 'No signature found in that picture. Try a clearer photo on white paper.', tone: 'danger' });
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Remove your saved signature?', confirm: 'Remove signature' }))) return;
    form.update({ signature: null });
    flushDraft();
  };
  return (
    <Section bare title="Signature">
      <View style={[styles.box, signature && styles.paper]}>
        {signature ? <SignatureView signature={signature} /> : <Text variant="small" tone="inkFaint" style={{ paddingVertical: space.xl }}>No signature yet</Text>}
      </View>
      <View style={styles.actions}>
        <Button title={signature ? 'Sign again' : 'Sign'} kind="ghost" icon="pen" disabled={reading} onPress={() => setSigning(true)} />
        <Button title={reading ? 'Reading photo…' : 'Upload photo'} kind="ghost" icon="upload" disabled={reading} onPress={upload} />
        {signature && <Button title="Remove" label="Remove signature" icon="trash" kind="danger" disabled={reading} onPress={remove} />}
      </View>
      {photo.host}
      <SignatureSheet visible={signing} onClose={() => setSigning(false)} />
    </Section>
  );
}

const useStyles = themed((c) => ({
  box: { overflow: 'hidden', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: c.line, borderRadius: radius.card, backgroundColor: c.surface },
  paper: { minHeight: 120, alignItems: 'stretch', backgroundColor: '#ffffff' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
}));
