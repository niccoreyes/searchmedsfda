import { useMemo, useState } from 'react';
import { ScrollView } from 'react-native';

import { useForm } from '../../form';
import type { Catalogue } from '../../labs/catalogue';
import { ask, mostRequested, usePrefs, writtenName } from '../../labs/prefs';
import { Chip } from '../../ui/Chip';
import { space } from '../../ui/tokens';
import { addLabs } from './addLabs';

/** One tap for the tests asked for most that are not on the request yet. Stands in for the list where that is a screen away. */
export function QuickTests({ catalogue }: { catalogue: Catalogue }) {
  const [used] = useState(usePrefs((prefs) => prefs.used));
  const top = useMemo(() => mostRequested(catalogue, used), [catalogue, used]);
  const tests = useForm((rx) => rx.tests);
  const fullNames = usePrefs((prefs) => prefs.fullNames);
  const have = new Set(tests.flatMap((line) => catalogue.byId.get(line.test)?.covers ?? []));
  const left = top.filter((test) => !test.covers.every((id) => have.has(id))).slice(0, 24);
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
        <Chip key={test.id} title={writtenName(test, fullNames)} label={test.name} icons={['plus', 'check']} selected={false} onChange={() => addLabs([ask(test)])} />
      ))}
    </ScrollView>
  );
}
