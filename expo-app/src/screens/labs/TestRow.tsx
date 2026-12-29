import { memo, useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { form, useForm } from '../../form';
import type { Catalogue, LabTest } from '../../labs/catalogue';
import { rememberNote, usePrefs, writtenName } from '../../labs/prefs';
import { doubtAbout, namedTest } from '../../labs/search';
import { suited } from '../../labs/suited';
import type { RequestedTest } from '../../prescription';
import { Button, IconButton } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { announce } from '../../ui/Snackbar';
import { SuggestionChip } from '../../ui/SuggestionChip';
import { Text } from '../../ui/Text';
import { TextField } from '../../ui/TextField';
import { space, themed, TOUCH, useColors } from '../../ui/tokens';
import { Question } from '../rx/HeardRow';
import { line } from '../rx/layout';
import { useNeeded } from '../rx/lead';
import { settle } from './addLabs';

interface TestRowProps {
  test: RequestedTest;
  index: number;
  count: number;
  catalogue: Catalogue | undefined;
  /** Shows what the line means and what can be done with it. */
  open: boolean;
  onOpen: () => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}

/** One line of the request: the name as printed and, for the doctor only, how the patient prepares. */
export const TestRow = memo(function TestRow({ test, index, count, catalogue, open, onOpen, onMove, onRemove }: TestRowProps) {
  const styles = useStyles();
  const c = useColors();
  const { key, name, optional, preparation, codes } = test;
  /** The test in the app's list. Missing for one typed by hand. */
  const known = catalogue?.byId.get(test.test);
  /** The instructions as they fit this patient, which is how they are shown and printed. */
  const shown = useForm((rx) => suited(preparation, rx));
  const own = usePrefs((prefs) => (known ? prefs.notes[known.id] : undefined));
  const usual = own ?? known?.preparation ?? '';
  const typed = !test.test && !codes.length && name.trim() !== '';
  const doubt = useMemo(() => (catalogue && typed && test.unsure ? doubtAbout(catalogue, name) : undefined), [catalogue, typed, test.unsure, name]);
  const unlisted = catalogue && typed && !doubt && !namedTest(catalogue, name);
  // What the doctor wrote must not be missing from the page without a word.
  const left = useForm((rx) => !rx.printPreparation) && preparation.trim() !== '' && preparation.trim() !== (known?.preparation ?? '');
  const print = () => {
    form.update({ printPreparation: true });
    announce('The instructions are printed for every test.');
  };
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
          {shown ? (
            <View style={styles.preparation}>
              <View style={{ paddingTop: 1 }}>
                <Icon name="info" size={14} color={c.accent} />
              </View>
              <Text variant="small" tone="inkMuted" style={{ flex: 1 }}>
                {shown}
                {left && !open && <Text variant="label" tone="warning">{'  '}Not printed</Text>}
              </Text>
            </View>
          ) : null}
          {unlisted && (
            <Text variant="meta" tone="inkFaint">
              Not in the list. Printed as typed.
            </Text>
          )}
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
            value={shown}
            onChangeText={reword}
            autoComplete="off"
            multiline
          />
          {shown !== preparation && (
            <Text variant="meta" tone="inkMuted" style={[styles.part, styles.suited]}>
              Worded for this patient’s age and sex. You can rewrite it.
            </Text>
          )}
          {left && (
            <View style={[styles.part, styles.choices]}>
              <Text variant="label" tone="warning">
                Not printed
              </Text>
              <Button title="Print instructions" label="Print instructions of every test" kind="secondary" size="small" icon="page" onPress={print} />
            </View>
          )}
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
      {/* Below the fields, so that they stay where they are while the name is typed. */}
      {doubt && (
        <View style={[styles.part, styles.doubt]}>
          <Question text={doubt.ask}>
            {doubt.tests.map((option) => (
              <SuggestionChip key={option.id} title={writtenName(option)} label={option.name} onPress={() => settle(test, [option])} />
            ))}
            {doubt.panel && doubt.tests.length > 1 && <SuggestionChip title={`All ${doubt.tests.length}`} onPress={() => settle(test, doubt.tests)} />}
            {doubt.packages.map((pack) => (
              <SuggestionChip key={pack.id} title={pack.name} onPress={() => settle(test, [...pack.tests, ...pack.imaging], pack)} />
            ))}
            <SuggestionChip title="Keep as typed" label={`Keep ${name} as typed`} onPress={() => form.updateTest(key, { unsure: false })} />
          </Question>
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
  suited: { paddingVertical: space.s, paddingRight: space.s },
  doubt: { paddingRight: space.m, paddingBottom: space.s },
  preparation: { flexDirection: 'row', gap: 6 },
  details: { gap: 1, marginTop: 1, backgroundColor: c.line },
  actions: { alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
}));
