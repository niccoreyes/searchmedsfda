import { useLayoutEffect, useState } from 'react';
import { Platform, View } from 'react-native';

import { form, useForm } from '../../form';
import { useLabs } from '../../labs/list';
import { renamed, setFullNames, usePrefs } from '../../labs/prefs';
import { DEMO_MARK, testLine } from '../../prescription';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Section } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { FieldGroup } from '../../ui/FieldShell';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { copyText } from '../rx/clipboard';
import { target } from '../rx/lead';
import { AddTest } from './AddTest';
import { PackageHint } from './PackageHint';
import { suited } from '../../labs/suited';
import { QuickTests } from './QuickTests';
import { TestRow } from './TestRow';

const MOVED = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 } as const;

/** The tests asked for, one line each, as they are printed. */
export function TestsSection({ alone }: { alone: boolean }) {
  const tests = useForm((rx) => rx.tests);
  const printed = useForm((rx) => rx.printPreparation);
  const { catalogue, failed } = useLabs();
  const fullNames = usePrefs((prefs) => prefs.fullNames);
  const [open, setOpen] = useState<string>();
  const [said, setSaid] = useState('');
  const wanted = target.use((field) => tests.find(({ key }) => field === `test-${key}`)?.key);
  useLayoutEffect(() => {
    if (wanted) setOpen(wanted);
  }, [wanted]);

  const copy = () =>
    // Called straight from the press: WebKit refuses a copy that comes later.
    copyText([...(form.get().demo ? [DEMO_MARK] : []), 'Request for', ...form.get().tests.map(testLine)].join('\n')).then(
      () => showSnackbar({ text: 'Copied to clipboard.', tone: 'success' }),
      () => showSnackbar({ text: 'Copy failed. Nothing was copied.', tone: 'danger' }),
    );
  const change = (next: typeof tests, text: string) => showSnackbar({ text, action: { title: 'Undo', onPress: form.setTests(next) } });
  const remove = (key: string, name: string) => change(form.get().tests.filter((test) => test.key !== key), `Removed ${name || 'the test'}.`);
  const move = (key: string, by: -1 | 1) => {
    form.moveTest(key, by);
    const now = form.get().tests;
    const at = now.findIndex((test) => test.key === key);
    setSaid(`Moved ${now[at]!.name} to line ${at + 1} of ${now.length}.`);
  };
  const shorten = (shorthand: boolean) => {
    setFullNames(!shorthand);
    if (catalogue) form.setTests(renamed(form.get().tests, catalogue, !shorthand));
  };
  const prepared = useForm((rx) => rx.tests.some((test) => suited(test.preparation, rx)));

  return (
    <Section
      bare
      title="Request for"
      action={
        tests.length > 0 ? (
          <View style={{ flexDirection: 'row', gap: space.s }}>
            <Button title="Copy" label="Copy the request as text" kind="ghost" size="small" icon="copy" onPress={copy} />
            <Button title="Clear all" label="Clear all tests" kind="danger" size="small" onPress={() => change([], 'All tests removed.')} />
          </View>
        ) : null
      }
    >
      <AddTest catalogue={catalogue} />
      {catalogue && alone && <QuickTests catalogue={catalogue} />}
      {failed && <Banner tone="danger" text="The list of tests could not be loaded. You can still type the tests." />}
      {tests.length === 0 ? (
        <Text variant="small" tone="inkFaint" style={{ textAlign: 'center', paddingVertical: space.m }}>
          {`No tests yet. Type one, or a whole list with commas: CBC, FBS, HbA1c${alone ? '. Or tick them under Tests above.' : ''}`}
        </Text>
      ) : (
        <View role="list" aria-label="Tests on the request">
          <FieldGroup>
            {tests.map((test, index) => (
              <TestRow
                key={test.key}
                test={test}
                index={index}
                count={tests.length}
                catalogue={catalogue}
                open={open === test.key}
                onOpen={() => setOpen(open === test.key ? undefined : test.key)}
                onMove={(by) => move(test.key, by)}
                onRemove={() => remove(test.key, test.name)}
              />
            ))}
          </FieldGroup>
        </View>
      )}
      {catalogue && <PackageHint catalogue={catalogue} />}
      {tests.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <Chip title="Shorthand" label="Shorthand names, such as FBS and Crea" icons={['plus', 'check']} selected={!fullNames} onChange={shorten} />
          {prepared && <Chip
            title="Print the instructions"
            label="Print the instructions for the patient under the tests"
            icons={['page', 'check']}
            selected={printed}
            onChange={(printPreparation) => form.update({ printPreparation })}
          />}
        </View>
      )}
      <Text role="status" aria-live={Platform.OS === 'ios' ? undefined : 'polite'} style={MOVED}>
        {said}
      </Text>
    </Section>
  );
}
