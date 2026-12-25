import { useMemo, useState } from 'react';
import { ScrollView } from 'react-native';

import { form, useForm } from '../../form';
import type { Catalogue, LabTest } from '../../labs/catalogue';
import { ask, mostRequested, usePrefs, writtenName } from '../../labs/prefs';
import { Chip } from '../../ui/Chip';
import { space } from '../../ui/tokens';
import { addLabs } from './addLabs';

/** One tap for the tests asked for most that were not on the request when the form opened. A second tap takes one off. Stands in for the list where that is a screen away. */
export function QuickTests({ catalogue }: { catalogue: Catalogue }) {
  const [used] = useState(usePrefs((prefs) => prefs.used));
  const top = useMemo(() => mostRequested(catalogue, used), [catalogue, used]);
  const tests = useForm((rx) => rx.tests);
  const fullNames = usePrefs((prefs) => prefs.fullNames);
  // Chosen once: a row that closes up under the finger makes the next tap add another test.
  const [left] = useState(() => {
    const have = new Set(tests.flatMap((line) => catalogue.byId.get(line.test)?.covers ?? []));
    return top.filter((test) => !test.covers.every((id) => have.has(id))).slice(0, 24);
  });
  const isOn = (test: LabTest) => tests.some((line) => line.test === test.id);
  const change = (test: LabTest, on: boolean) => (on ? addLabs([ask(test)], { quiet: true }) : form.setTests(form.get().tests.filter((line) => line.test !== test.id)));
  return (
    <ScrollView
      horizontal
      role="group"
      aria-label="Most requested tests"
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -space.l }}
      contentContainerStyle={{ gap: space.s, paddingHorizontal: space.l }}
    >
      {left.map((test) => (
        <Chip key={test.id} title={writtenName(test, fullNames)} label={test.name} icons={['plus', 'check']} selected={isOn(test)} onChange={(on) => change(test, on)} />
      ))}
    </ScrollView>
  );
}
