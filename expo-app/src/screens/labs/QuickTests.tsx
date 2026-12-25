import { useMemo, useState } from 'react';
import { ScrollView } from 'react-native';

import { form, useForm } from '../../form';
import type { Catalogue } from '../../labs/catalogue';
import { ask, mostRequested, usePrefs } from '../../labs/prefs';
import { Chip } from '../../ui/Chip';
import { space } from '../../ui/tokens';
import { addLabs } from './addLabs';

/** One tap for the tests asked for most. Stands in for the list where that is a screen away. */
export function QuickTests({ catalogue }: { catalogue: Catalogue }) {
  const [used] = useState(usePrefs((prefs) => prefs.used));
  const top = useMemo(() => mostRequested(catalogue, used).slice(0, 24), [catalogue, used]);
  const tests = useForm((rx) => rx.tests);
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
      {top.map((test) => {
        const chosen = tests.some((line) => line.test === test.id);
        const press = () => (chosen ? form.setTests(form.get().tests.filter((line) => line.test !== test.id)) : addLabs([ask(test)]));
        return <Chip key={test.id} title={test.short} label={test.name} icons={['plus', 'check']} selected={chosen} onChange={press} />;
      })}
    </ScrollView>
  );
}
