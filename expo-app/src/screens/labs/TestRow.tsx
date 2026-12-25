import { memo } from 'react';
import { Pressable, View } from 'react-native';

import { form } from '../../form';
import type { LabTest } from '../../labs/catalogue';
import { rememberNote, usePrefs } from '../../labs/prefs';
import type { RequestedTest } from '../../prescription';
import { Button, IconButton } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { Text } from '../../ui/Text';
import { TextField } from '../../ui/TextField';
import { space, themed, TOUCH, useColors } from '../../ui/tokens';
import { line } from '../rx/layout';
import { useNeeded } from '../rx/lead';

interface TestRowProps {
  test: RequestedTest;
  index: number;
  count: number;
  /** The test in the app's list. Missing for one typed by hand. */
  known: LabTest | undefined;
  /** Shows what the line means and what can be done with it. */
  open: boolean;
  onOpen: () => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}

/** One line of the request: the name as printed and, for the doctor only, how the patient prepares. */
export const TestRow = memo(function TestRow({ test, index, count, known, open, onOpen, onMove, onRemove }: TestRowProps) {
  const styles = useStyles();
  const c = useColors();
  const { key, name, optional, preparation, codes } = test;
  const own = usePrefs((prefs) => (known ? prefs.notes[known.id] : undefined));
  const usual = own ?? known?.preparation ?? '';
  const needed = useNeeded(`test-${key}`, name.trim() !== '');
  const reword = (text: string) => form.updateTest(key, { preparation: text });
  return (
    <View role="listitem" style={line}>
      <View style={[styles.part, styles.head]}>
        <Pressable role="button" aria-label={`${name || 'Unnamed test'}, details`} aria-expanded={open} onPress={onOpen} style={styles.name}>
          <Text variant="strong">
            {name || 'Unnamed test'}
            {optional && <Text tone="inkMuted"> (Optional)</Text>}
          </Text>
          {preparation ? (
            <View style={styles.preparation}>
              <View style={{ paddingTop: 1 }}>
                <Icon name="info" size={14} color={c.accent} />
              </View>
              <Text variant="small" tone="inkMuted" style={{ flex: 1 }}>
                {preparation}
              </Text>
            </View>
          ) : null}
        </Pressable>
        <IconButton plain size="small" icon="close" label={`Remove ${name || 'the test'}`} onPress={onRemove} />
      </View>
      {open && (
        <View style={styles.details}>
          <TextField
            id={`test-${key}`}
            label={`Printed name of test ${index + 1}`}
            shortLabel="Printed as"
            value={name}
            onChangeText={(text) => form.updateTest(key, { name: text })}
            autoComplete="off"
            autoCorrect={false}
            enterKeyHint="done"
            submitBehavior="blurAndSubmit"
            {...(needed && { error: needed })}
          />
          <TextField
            id={`note-${key}`}
            label={`Instructions for ${name || 'the test'}`}
            shortLabel="Instructions"
            placeholder={known?.checked ? 'No preparation' : undefined}
            value={preparation}
            onChangeText={reword}
            autoComplete="off"
            multiline
          />
          {known && (preparation.trim() !== usual || own !== undefined) ? (
            <View style={[styles.part, styles.choices]}>
              {preparation.trim() !== usual && (
                <Button title="Use for every request" label={`Use these instructions for every ${name}`} kind="secondary" size="small" onPress={() => rememberNote(known.id, preparation.trim())} />
              )}
              {own !== undefined && preparation.trim() === own && (
                <Text variant="meta" tone="inkMuted">
                  Your own instructions, on this device.
                </Text>
              )}
              <Button
                title="Reset"
                label={`Back to the usual instructions for ${name}`}
                kind="ghost"
                size="small"
                onPress={() => {
                  if (own !== undefined) rememberNote(known.id);
                  reword(known.preparation);
                }}
              />
            </View>
          ) : null}
          <View style={[styles.part, styles.facts]}>
            {codes.length ? (
              codes.map(({ code, name: official }) => (
                <Text key={code} variant="meta" tone="inkMuted" selectable>
                  LOINC {code} · {official}
                </Text>
              ))
            ) : (
              <Text variant="meta" tone="inkMuted">
                No LOINC code. The request carries the name only.
              </Text>
            )}
            {known?.interference ? (
              <Text variant="meta" tone="inkMuted">
                May affect the result: {known.interference}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Chip title="Optional" label={`${name}, optional`} icons={['plus', 'check']} selected={optional} onChange={(next) => form.updateTest(key, { optional: next })} />
              <View style={{ flexGrow: 1 }} />
              <IconButton plain size="small" icon="arrow-up" label={`Move ${name} up`} disabled={index === 0} onPress={() => onMove(-1)} />
              <IconButton plain size="small" icon="arrow-down" label={`Move ${name} down`} disabled={index === count - 1} onPress={() => onMove(1)} />
            </View>
          </View>
        </View>
      )}
    </View>
  );
});

const useStyles = themed((c) => ({
  part: { paddingLeft: space.m, backgroundColor: c.surface },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingRight: space.s },
  facts: { alignItems: 'flex-start', gap: space.s, paddingVertical: space.s, paddingRight: space.s },
  name: { flex: 1, minWidth: 0, minHeight: TOUCH, justifyContent: 'center', paddingVertical: space.s },
  choices: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s, paddingVertical: space.s },
  preparation: { flexDirection: 'row', gap: 6 },
  details: { gap: 1, marginTop: 1, backgroundColor: c.line },
  actions: { alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
}));
