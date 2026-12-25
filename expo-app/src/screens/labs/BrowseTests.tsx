import { memo, useMemo, useState, type ReactNode } from 'react';
import { SectionList, View } from 'react-native';

import { form, useForm } from '../../form';
import { askLoinc, type Catalogue, type LabPackage, type LabTest } from '../../labs/catalogue';
import { useLabs, loadLabs } from '../../labs/list';
import { ask, mostRequested, usePrefs, type LabPrefs } from '../../labs/prefs';
import { searchLabs } from '../../labs/search';
import type { LoincCode } from '../../prescription';
import { BackHeader } from '../../ui/BackHeader';
import { Button } from '../../ui/Button';
import { Choice } from '../../ui/Choice';
import { EmptyState } from '../../ui/EmptyState';
import { Highlighted } from '../../ui/Highlighted';
import { Icon } from '../../ui/Icon';
import { Heading, Text } from '../../ui/Text';
import { TextField } from '../../ui/TextField';
import { radius, space, themed, TOUCH, useColors } from '../../ui/tokens';
import { addLabs, addPackage } from './addLabs';

type Row = { test: LabTest } | { pack: LabPackage } | { code: LoincCode };
interface Group {
  title: string;
  data: Row[];
}

const keyOf = (row: Row) => ('test' in row ? row.test.id : 'pack' in row ? `package ${row.pack.id}` : row.code.code);

function groupsOf(catalogue: Catalogue, query: string, used: LabPrefs['used']): Group[] {
  const groups: Group[] = query.trim()
    ? (() => {
        const { tests, packages, others } = searchLabs(catalogue, query);
        return [
          { title: 'Tests', data: tests.map((test) => ({ test })) },
          { title: 'Hi-Precision packages', data: packages.map((pack) => ({ pack })) },
          { title: 'Others in LOINC', data: others.map((code) => ({ code })) },
        ];
      })()
    : [
        { title: 'Most requested', data: mostRequested(catalogue, used).map((test) => ({ test })) },
        { title: 'Hi-Precision packages', data: catalogue.packages.map((pack) => ({ pack })) },
        ...catalogue.groups.map((title) => ({ title, data: catalogue.tests.filter((test) => test.group === title).map((test) => ({ test })) })),
      ];
  return groups.filter(({ data }) => data.length);
}

/** Every test and package, to tick as on a paper request. Beside the form on wide screens. */
export function BrowseTests({ onBack }: { onBack?: (() => void) | undefined }) {
  const styles = useStyles();
  const { catalogue, failed } = useLabs();
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set(['Hi-Precision packages', 'More tests']));
  // Taken once: a list that reorders itself under the finger is hard to tick.
  const [used] = useState(usePrefs((prefs) => prefs.used));
  const groups = useMemo(() => (catalogue ? groupsOf(catalogue, query, used) : []), [catalogue, query, used]);
  const searching = query.trim() !== '';
  const shown = useMemo(
    () => groups.map((group) => ({ ...group, count: group.data.length, open: searching || !closed.has(group.title), data: searching || !closed.has(group.title) ? group.data : [] })),
    [groups, closed, searching],
  );
  const toggle = (title: string) => {
    const next = new Set(closed);
    if (!next.delete(title)) next.add(title);
    setClosed(next);
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.top}>
        {onBack && <BackHeader title="Tests and packages" back="the lab request" onBack={onBack} />}
        <TextField
          id="test-search"
          label="Search tests"
          hideLabel
          icon="search"
          placeholder="Test or package, e.g. sgpt, thyroid"
          value={query}
          onChangeText={setQuery}
          onClear={() => setQuery('')}
          inputMode="search"
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
        />
      </View>
      <SectionList
        sections={shown}
        keyExtractor={keyOf}
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        initialNumToRender={24}
        contentContainerStyle={styles.list}
        renderSectionHeader={({ section }) => (
          <View style={styles.group}>
            <Heading level={3} style={{ flexShrink: 1 }}>
              {section.title}
            </Heading>
            {!searching && (
              <Button title={section.open ? 'Hide' : `Show ${section.count}`} label={`${section.open ? 'Hide' : `Show ${section.count}`} in ${section.title}`} kind="ghost" size="small" expanded={section.open} onPress={() => toggle(section.title)} />
            )}
          </View>
        )}
        renderItem={({ item, index, section }) => (
          <View style={[styles.row, index === 0 && styles.first, index === section.data.length - 1 && styles.last]}>
            {'test' in item ? (
              <TestChoice test={item.test} query={query} />
            ) : 'pack' in item ? (
              <PackageChoice pack={item.pack} />
            ) : (
              <CodeChoice code={item.code} query={query} />
            )}
          </View>
        )}
        ListEmptyComponent={
          failed ? (
            <EmptyState icon="alert" title="The list of tests could not be loaded" action={<Button title="Try again" size="small" onPress={() => void loadLabs()} />} />
          ) : !catalogue ? (
            <Text tone="inkMuted" style={{ padding: space.l }}>
              Loading…
            </Text>
          ) : (
            <EmptyState icon="search" title="No test with that name" text="Type it in the request to print it as you write it." />
          )
        }
      />
    </View>
  );
}

const TestChoice = memo(function TestChoice({ test, query }: { test: LabTest; query: string }) {
  const chosen = useForm((rx) => rx.tests.some((line) => line.test === test.id));
  const preparation = usePrefs((prefs) => prefs.notes[test.id]) ?? test.preparation;
  const press = () => (chosen ? form.setTests(form.get().tests.filter((line) => line.test !== test.id)) : addLabs([ask(test)]));
  return (
    <Tick chosen={chosen} label={test.name} onPress={press}>
      <Text variant="label">
        <Highlighted text={test.name} query={query} />
      </Text>
      {preparation || test.checked ? (
        <Text variant="meta" tone="inkMuted" numberOfLines={2}>
          {preparation || 'No preparation'}
        </Text>
      ) : null}
    </Tick>
  );
});

const CodeChoice = memo(function CodeChoice({ code, query }: { code: LoincCode; query: string }) {
  const chosen = useForm((rx) => rx.tests.some((line) => !line.test && line.codes[0]?.code === code.code));
  const press = () => (chosen ? form.setTests(form.get().tests.filter((line) => line.test || line.codes[0]?.code !== code.code)) : addLabs([askLoinc(code)]));
  return (
    <Tick chosen={chosen} label={code.name} onPress={press}>
      <Text variant="label">
        <Highlighted text={code.name} query={query} />
      </Text>
      <Text variant="meta" tone="inkMuted">
        LOINC {code.code}
      </Text>
    </Tick>
  );
});

function Tick({ chosen, label, onPress, children }: { chosen: boolean; label: string; onPress: () => void; children: ReactNode }) {
  const styles = useStyles();
  const c = useColors();
  return (
    <Choice type="checkbox" label={label} checked={chosen} onPress={onPress} style={styles.tick}>
      <View style={[styles.box, chosen && styles.chosen]}>{chosen && <Icon name="check" size={16} color={c.onPrimary} />}</View>
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
    </Choice>
  );
}

const PackageChoice = memo(function PackageChoice({ pack }: { pack: LabPackage }) {
  const styles = useStyles();
  return (
    <View style={styles.pack}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label">{pack.name}</Text>
        <Text variant="meta" tone="inkMuted">
          {[...pack.tests, ...pack.imaging].map((test) => test.short).join(', ')}
        </Text>
      </View>
      <Button title="Add" label={`Add the ${pack.name}`} kind="ghost" size="small" icon="plus" onPress={() => addPackage(pack)} />
    </View>
  );
});

const useStyles = themed((c) => ({
  top: { gap: space.m, paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.s },
  list: { paddingHorizontal: space.l, paddingBottom: space.xl * 2 },
  group: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s, minHeight: TOUCH, marginTop: space.xs },
  row: { borderWidth: 1, borderBottomWidth: 0, borderColor: c.line, backgroundColor: c.surface },
  first: { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  last: { borderBottomWidth: 1, borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
  tick: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: space.m, paddingVertical: space.s },
  box: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: radius.small, borderWidth: 1.5, borderColor: c.edge },
  chosen: { backgroundColor: c.primary, borderColor: c.primary },
  pack: { flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.m },
}));
