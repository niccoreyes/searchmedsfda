import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { DEMO_MARK } from '../../prescription';
import { form, useForm } from '../../form';
import { Button } from '../../ui/Button';
import { Section } from '../../ui/Card';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { breakpoint, radius, space, themed } from '../../ui/tokens';
import { copyText } from './clipboard';
import { rxBlocks, rxText } from './rxText';

/** The medicines as short text, which is also what Copy puts on the clipboard. Folded on phones. */
export function LivePreviewSection() {
  const { width } = useWindowDimensions();
  const [chosen, setChosen] = useState<boolean>();
  const open = chosen ?? width >= breakpoint.medium;

  const copy = () => {
    const { items, demo } = form.get();
    if (!items.length) return showSnackbar({ text: 'No items to copy.', tone: 'danger' });
    // Called straight from the press: WebKit refuses a copy that comes later.
    copyText([...(demo ? [DEMO_MARK] : []), rxText(items)].join('\n\n')).then(
      () => showSnackbar({ text: 'Copied to clipboard.', tone: 'success' }),
      () => showSnackbar({ text: 'Copy failed. Nothing was copied.', tone: 'danger' }),
    );
  };

  return (
    <Section
      bare
      title="Live preview"
      action={
        <View style={{ flexDirection: 'row', gap: space.s }}>
          <Button title="Copy" label="Copy as text" kind="ghost" size="small" icon="copy" onPress={copy} />
          <Button title={open ? 'Hide' : 'Show'} label={`${open ? 'Hide' : 'Show'} preview`} kind="ghost" size="small" expanded={open} onPress={() => setChosen(!open)} />
        </View>
      }
    >
      {open && <Lines />}
    </Section>
  );
}

function Lines() {
  const styles = useStyles();
  const items = useForm((rx) => rx.items);
  return (
    <View testID="rx-preview" style={styles.box}>
      {items.length === 0 && <Text tone="inkMuted">No medications added yet</Text>}
      {rxBlocks(items).map(({ line, sig }, index) => (
        <View key={items[index]!.key}>
          <Text variant="small" selectable>
            {line.replace(/ {2,}/g, ' ')}
          </Text>
          {sig ? (
            <Text variant="small" tone="inkMuted" selectable style={styles.sig}>
              {sig}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const useStyles = themed((c) => ({
  box: { gap: space.s, padding: space.m, borderRadius: radius.card, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface },
  sig: { paddingLeft: space.l },
}));
