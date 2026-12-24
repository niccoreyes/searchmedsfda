import { useState } from 'react';
import { View } from 'react-native';

import { form, useForm } from '../../form';
import { SignatureSheet } from '../../signature/SignatureSheet';
import { SignatureView } from '../../signature/SignatureView';
import { Button } from '../../ui/Button';
import { Section } from '../../ui/Card';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { radius, space, themed } from '../../ui/tokens';

/** Shows a picture of the signature, so that scrolling past it can never change it. */
export function SignatureSection() {
  const styles = useStyles();
  const signature = useForm((rx) => rx.signature);
  const [signing, setSigning] = useState(false);
  const remove = () => {
    form.update({ signature: null });
    showSnackbar({ text: 'Signature removed.', action: { title: 'Undo', onPress: () => form.update({ signature }) } });
  };
  return (
    <Section title="Signature">
      <View style={[styles.box, signature && styles.paper]}>
        {signature ? <SignatureView signature={signature} /> : <Text tone="inkMuted">No signature yet</Text>}
      </View>
      <View style={styles.actions}>
        <Button title={signature ? 'Sign again' : 'Sign'} icon="pen" onPress={() => setSigning(true)} />
        {signature && <Button title="Remove" label="Remove signature" icon="trash" kind="danger" onPress={remove} />}
      </View>
      <SignatureSheet visible={signing} onClose={() => setSigning(false)} />
    </Section>
  );
}

const useStyles = themed((c) => ({
  box: { minHeight: 120, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: c.line, borderRadius: radius.control, backgroundColor: c.page },
  paper: { alignItems: 'stretch', backgroundColor: '#ffffff' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
}));
