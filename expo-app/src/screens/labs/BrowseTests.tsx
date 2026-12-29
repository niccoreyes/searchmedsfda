import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, SectionList, View, type ScrollViewInstance } from 'react-native';

import { useTappedAgain } from '../../again';
import { crossing } from '../../crossing';
import { drugClient } from '../../drugs/client';
import { form, useForm } from '../../form';
import { askLoinc, askTyped, type Catalogue, type LabPackage, type LabTest } from '../../labs/catalogue';
import { useLabs, loadLabs } from '../../labs/list';
import { onRequest } from '../../labs/packages';
import { ask, mostRequested, usePrefs, writtenName, type LabPrefs } from '../../labs/prefs';
import { readLines, searchLabs, type ReadLine } from '../../labs/search';
import { suited } from '../../labs/suited';
import type { LoincCode } from '../../prescription';
import { Button } from '../../ui/Button';
import { Choice } from '../../ui/Choice';
import { EmptyState } from '../../ui/EmptyState';
import { Highlighted } from '../../ui/Highlighted';
import { Icon } from '../../ui/Icon';
import { DISMISS_ON_DRAG } from '../../ui/keyboard';
import { Sheet } from '../../ui/Sheet';
import { showSnackbar } from '../../ui/Snackbar';
import { Heading, Text } from '../../ui/Text';
import { TextField } from '../../ui/TextField';
import { HEIGHT, radius, space, themed, TOUCH, useColors } from '../../ui/tokens';
import { useSearchOptions } from '../search/options';
import { addLabs, addList, addPackage, removePackage } from './addLabs';

type Item = { test: LabTest } | { pack: LabPackage } | { code: LoincCode };
interface Group {
  title: string;
  items: Item[];
}

const MOST = 'Most requested';
const PACKAGES = 'Packages';
/** From this width on, the categories stand beside the tests instead of above them. */
const BESIDE = 520;
const RAIL = 176;
/** The narrowest tile that still holds most names on one line. */
const TILE = 150;

/** Shorter names for the row of categories on narrow screens. */
const BRIEF: Record<string, string> = {
  'Blood count and clotting': 'Blood count',
  'Sugar and diabetes': 'Sugar',
  'Kidney, electrolytes and minerals': 'Kidney',
  'Cholesterol and heart': 'Heart',
  'Liver, pancreas and proteins': 'Liver',
  'Thyroid and hormones': 'Thyroid',
};

const keyOf = (item: Item) => ('test' in item ? item.test.id : 'pack' in item ? `package ${item.pack.id}` : item.code.code);

/** One category, what is asked for most first. */
function inCategory(catalogue: Catalogue, category: string, used: LabPrefs['used']): Item[] {
  if (category === MOST) return mostRequested(catalogue, used).map((test) => ({ test }));
  if (category === PACKAGES) return catalogue.packages.map((pack) => ({ pack }));
  const rank = new Map(catalogue.top.map((test, at) => [test, at]));
  return catalogue.tests
    .filter((test) => test.group === category)
    .sort((a, b) => (rank.get(a) ?? rank.size) - (rank.get(b) ?? rank.size))
    .map((test) => ({ test }));
}

function matching(catalogue: Catalogue, query: string): Group[] {
  const { tests, packages, others } = searchLabs(catalogue, query);
  const own: Group[] = [
    { title: 'Tests', items: tests.map((test) => ({ test })) },
    { title: 'Hi-Precision packages', items: packages.map((pack) => ({ pack })) },
  ];
  return [
    // A package is likelier than a rare test.
    ...(tests[0]?.common ? own : own.reverse()),
    { title: 'Others in LOINC', items: others.map((code) => ({ code })) },
  ].filter(({ items }) => items.length);
}

/** Splits into rows. Packages take a whole one, and official names are long. */
function inRows(items: Item[], columns: number): Item[][] {
  const width = !items[0] || 'pack' in items[0] ? 1 : 'code' in items[0] ? Math.ceil(columns / 2) : columns;
  return Array.from({ length: Math.ceil(items.length / width) }, (_, row) => items.slice(row * width, (row + 1) * width));
}

/** Every test and package, one category at a time, to tick as on a paper request. Beside the form on wide screens, its other side on phones. */
export function BrowseTests({ onMedicines }: { onMedicines: (words: string) => void }) {
  const styles = useStyles();
  const { catalogue, failed } = useLabs();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(MOST);
  const [width, setWidth] = useState(0);
  // Taken once: a list that reorders itself under the finger is hard to tick.
  const [used] = useState(usePrefs((prefs) => prefs.used));
  const asked = crossing.use((value) => value);
  useEffect(() => {
    if (asked?.to !== 'tests') return;
    setQuery(asked.words);
    crossing.set(undefined);
  }, [asked]);
  // The next patient starts from the first category again.
  const id = useForm((rx) => rx.id);
  const [shownFor, setShownFor] = useState(id);
  if (id !== shownFor) {
    setShownFor(id);
    setCategory(MOST);
    if (!asked) setQuery('');
  }
  const list = useRef<SectionList<Item[], { title: string }>>(null);
  useTappedAgain(() => sections.length && list.current?.scrollToLocation({ sectionIndex: 0, itemIndex: 0, viewOffset: 100 }));
  const searching = query.trim() !== '';
  /** A whole list, typed or pasted with commas. */
  const lines = useMemo(() => (catalogue ? readLines(catalogue, query) : []), [catalogue, query]);
  const several = lines.length > 1;
  const beside = width >= BESIDE;
  const columns = Math.max(1, Math.floor((width - space.l * 2 - (beside ? RAIL : 0) + space.s) / (TILE + space.s)));

  const groups = useMemo(
    () => (!catalogue || several ? [] : searching ? matching(catalogue, query) : [{ title: category, items: inCategory(catalogue, category, used) }]),
    [catalogue, several, searching, query, category, used],
  );
  const sections = useMemo(() => groups.map(({ title, items }) => ({ title, data: inRows(items, columns) })), [groups, columns]);
  const addAll = () => {
    if (!several) return;
    addList(lines);
    setQuery('');
  };
  const open = (next: string) => {
    setQuery('');
    setCategory(next);
  };

  return (
    <View style={{ flex: 1 }} onLayout={({ nativeEvent }) => nativeEvent.layout.width && setWidth(nativeEvent.layout.width)}>
      <View style={styles.top}>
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
          enterKeyHint={several ? 'done' : 'search'}
          onSubmitEditing={addAll}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
        />
      </View>
      {width > 0 && (
        <View style={{ flex: 1, flexDirection: beside ? 'row' : 'column' }}>
          {catalogue && <Categories catalogue={catalogue} beside={beside} active={searching ? '' : category} onOpen={open} />}
          <SectionList
            ref={list}
            // Another category or search starts at the top.
            key={searching ? `find ${query}` : category}
            style={{ flex: 1 }}
            sections={sections}
            keyExtractor={(row) => keyOf(row[0]!)}
            keyboardShouldPersistTaps="handled"
            {...DISMISS_ON_DRAG}
            stickySectionHeadersEnabled={false}
            initialNumToRender={16}
            contentContainerStyle={[styles.list, beside && styles.listBeside]}
            renderSectionHeader={({ section }) => (searching ? <Heading level={3} style={styles.found}>{section.title}</Heading> : null)}
            renderItem={({ item: row }) => (
              <View style={styles.row}>
                {row.map((item) =>
                  'test' in item ? (
                    <TestTile key={keyOf(item)} test={item.test} query={query} />
                  ) : 'pack' in item ? (
                    <PackageTile key={keyOf(item)} pack={item.pack} catalogue={catalogue!} />
                  ) : (
                    <CodeTile key={keyOf(item)} code={item.code} query={query} />
                  ),
                )}
                {/* Keeps the tiles of the last row as wide as the others. */}
                {!('test' in row[0]!) ? null : Array.from({ length: columns - row.length }, (_, at) => <View key={at} style={styles.gap} />)}
              </View>
            )}
            ListEmptyComponent={
              catalogue && several ? (
                <YourList lines={lines} onAdd={addAll} />
              ) : failed ? (
                <EmptyState icon="alert" title="The list of tests could not be loaded" action={<Button title="Try again" size="small" onPress={() => void loadLabs()} />} />
              ) : !catalogue ? (
                <Text tone="inkMuted" style={{ padding: space.l }}>
                  Loading…
                </Text>
              ) : (
                <NoTest words={query.trim()} onMedicines={onMedicines} onAdded={() => setQuery('')} />
              )
            }
          />
        </View>
      )}
    </View>
  );
}

/** The categories, each with how many of its tests are on the request. A row that slides has a button for all of them. */
function Categories({ catalogue, beside, active, onOpen }: { catalogue: Catalogue; beside: boolean; active: string; onOpen: (category: string) => void }) {
  const styles = useStyles();
  const c = useColors();
  const tests = useForm((rx) => rx.tests);
  const chosen = new Map<string, number>();
  for (const line of tests) {
    const group = catalogue.byId.get(line.test)?.group;
    if (group) chosen.set(group, (chosen.get(group) ?? 0) + 1);
  }
  const [all, setAll] = useState(false);
  const strip = useRef<ScrollViewInstance>(null);
  const places = useRef<Record<string, number>>({});
  useEffect(() => {
    if (!beside && active) strip.current?.scrollTo({ x: Math.max(0, (places.current[active] ?? 0) - space.l), animated: false });
  }, [active, beside]);
  const names = [MOST, PACKAGES, ...catalogue.groups];
  const spoken = (name: string) => (chosen.has(name) ? `${name}, ${chosen.get(name)} on the request` : name);
  const items = names.map((name) => {
    const count = chosen.get(name) ?? 0;
    const on = name === active;
    const choice = (
      <Choice
        key={name}
        type="radio"
        group="lab-category"
        label={spoken(name)}
        checked={on}
        onPress={() => onOpen(name)}
        height={beside ? HEIGHT.normal : HEIGHT.small}
        style={[beside ? styles.railItem : styles.chip, on && styles.active]}
      >
        <Text variant="label" tone={on ? 'accent' : 'inkButton'} style={beside && { flex: 1, minWidth: 0 }}>
          {beside ? name : (BRIEF[name] ?? name)}
        </Text>
        <Count count={count} />
      </Choice>
    );
    return beside ? choice : <View key={name} onLayout={({ nativeEvent }) => (places.current[name] = nativeEvent.layout.x)}>{choice}</View>;
  });
  const row = (
    <ScrollView
      ref={strip}
      horizontal={!beside}
      role="radiogroup"
      aria-label="Categories"
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      style={beside ? styles.rail : styles.strip}
      contentContainerStyle={beside ? styles.railContent : styles.stripContent}
    >
      {items}
    </ScrollView>
  );
  if (beside) return row;
  return (
    <View style={styles.bar}>
      <View style={styles.all}>
        <Button title="All" label="All categories" icon="list" kind="ghost" size="small" expanded={all} onPress={() => setAll(true)} />
      </View>
      {row}
      <Sheet visible={all} title="Categories" icon="list" onClose={() => setAll(false)}>
        <View style={styles.grid}>
          {names.map((name) => (
            <Pressable
              key={name}
              role="button"
              aria-label={spoken(name)}
              {...{ 'aria-current': name === active }}
              android_ripple={{ color: c.line }}
              onPress={() => {
                setAll(false);
                onOpen(name);
              }}
              style={({ pressed }) => [styles.cell, name === active && styles.active, pressed && styles.pressed]}
            >
              <Text variant="label" tone={name === active ? 'accent' : 'inkButton'} style={{ flex: 1, minWidth: 0 }}>
                {name}
              </Text>
              <Count count={chosen.get(name) ?? 0} />
            </Pressable>
          ))}
        </View>
      </Sheet>
    </View>
  );
}

/** How many tests of a category are on the request. */
function Count({ count }: { count: number }) {
  const styles = useStyles();
  if (!count) return null;
  return (
    <View style={styles.count}>
      <Text variant="caption" style={styles.countText} maxFontSizeMultiplier={1.3}>
        {count}
      </Text>
    </View>
  );
}

/** What a list typed with commas would add. A line that is not known keeps its words. */
function YourList({ lines: read, onAdd }: { lines: ReadLine[]; onAdd: () => void }) {
  const styles = useStyles();
  const lines = read.flatMap(({ asked }) => asked);
  return (
    <View role="group" aria-label="Your list" style={styles.pack}>
      <View style={{ flex: 1, minWidth: 0, paddingVertical: space.xs }}>
        <Text variant="label">Your list</Text>
        {lines.map((line, at) => (
          <Text key={at} variant="small" tone="inkMuted">
            {line.test || line.codes.length ? line.name : `${line.name} (${line.unsure ? 'to check' : 'as typed'})`}
          </Text>
        ))}
      </View>
      <Button title={`Add ${lines.length}`} label={`Add these ${lines.length} tests`} kind="primary" size="small" icon="plus" onPress={onAdd} />
    </View>
  );
}

function NoTest({ words, onMedicines, onAdded }: { words: string; onMedicines: (words: string) => void; onAdded: () => void }) {
  const { onlyRx, onlyOtc, onlyGeneric, onlyGamot, showVet, showSupplement, showDevice } = useSearchOptions();
  const [medicines, setMedicines] = useState(0);
  useEffect(() => {
    let wanted = true;
    setMedicines(0);
    const filters = { onlyRx, onlyOtc, onlyGeneric, onlyGamot, showVet, showSupplement, showDevice };
    drugClient
      .ready()
      .then(() => drugClient.search(words, { ...filters, field: 'all', sort: null, page: 1, perPage: 1 }))
      .then(({ total }) => wanted && setMedicines(total))
      .catch(() => {});
    return () => void (wanted = false);
  }, [words, onlyRx, onlyOtc, onlyGeneric, onlyGamot, showVet, showSupplement, showDevice]);
  const add = () => {
    addLabs([askTyped(words)]);
    onAdded();
  };
  return (
    <EmptyState
      icon="search"
      title="No test with that name"
      action={
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.s }}>
          {medicines > 0 && <Button title={`Show ${medicines.toLocaleString()} in medicines`} kind="primary" icon="logo" onPress={() => onMedicines(words)} />}
          <Button title="Add as typed" label={`Add ${words} as typed`} onPress={add} />
        </View>
      }
    />
  );
}

const TestTile = memo(function TestTile({ test, query }: { test: LabTest; query: string }) {
  const { catalogue } = useLabs();
  const chosen = useForm((rx) => rx.tests.some((line) => line.test === test.id));
  /** The line that asks for this test together with others, such as the lipid profile for HDL. */
  const within = useForm((rx) => rx.tests.find((line) => line.test !== test.id && test.covers.every((id) => catalogue?.byId.get(line.test)?.covers.includes(id)))?.name);
  const written = usePrefs((prefs) => prefs.notes[test.id]) ?? test.preparation;
  const preparation = useForm((rx) => suited(written, rx));
  const name = usePrefs((prefs) => writtenName(test, prefs.fullNames));
  const add = () => addLabs([ask(test)], { quiet: true });
  const press = () => {
    if (chosen) form.setTests(form.get().tests.filter((line) => line.test !== test.id));
    else if (within) showSnackbar({ text: `${name} is part of ${within}.`, action: { title: 'Add anyway', onPress: add } });
    else add();
  };
  const included = !chosen && within ? `Included in ${within}` : '';
  // A search may have found the test by the name that is not written.
  const other = name === test.name ? test.short : test.name;
  const detail = included || (query.trim() && other !== name ? other : preparation);
  return (
    <Tile chosen={chosen} label={included ? `${test.name}, ${included.toLowerCase()}` : test.name} onPress={press} detail={detail && <Highlighted text={detail} query={included ? '' : query} />} included={included !== ''}>
      <Highlighted text={name} query={query} />
    </Tile>
  );
});

const CodeTile = memo(function CodeTile({ code, query }: { code: LoincCode; query: string }) {
  const chosen = useForm((rx) => rx.tests.some((line) => !line.test && line.codes[0]?.code === code.code));
  const press = () => (chosen ? form.setTests(form.get().tests.filter((line) => line.test || line.codes[0]?.code !== code.code)) : addLabs([askLoinc(code)], { quiet: true }));
  return (
    <Tile chosen={chosen} label={code.name} onPress={press} detail={`LOINC ${code.code}`}>
      <Highlighted text={code.name} query={query} />
    </Tile>
  );
});

interface TileProps {
  chosen: boolean;
  label: string;
  onPress: () => void;
  detail: ReactNode;
  /** Another line of the request asks for it already. */
  included?: boolean;
  children: ReactNode;
}

function Tile({ chosen, label, onPress, detail, included = false, children }: TileProps) {
  const styles = useStyles();
  const c = useColors();
  return (
    <Choice type="checkbox" label={label} checked={chosen} onPress={onPress} style={[styles.tile, chosen && styles.tileChosen]}>
      <View style={[styles.box, included && styles.boxIncluded, chosen && styles.boxChosen]}>{chosen ? <Icon name="check" size={14} color={c.onPrimary} /> : included && <Icon name="minus" size={14} color={c.accent} />}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        {/* Never cut: the end can be all that tells two tests apart, such as the specimen. */}
        <Text variant="label" tone={chosen ? 'accent' : 'ink'}>
          {children}
        </Text>
        {detail ? (
          <Text variant="meta" tone={chosen || included ? 'accent' : 'inkMuted'} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
    </Choice>
  );
}

const PackageTile = memo(function PackageTile({ pack, catalogue }: { pack: LabPackage; catalogue: Catalogue }) {
  const styles = useStyles();
  const tests = useForm((rx) => rx.tests);
  const fullNames = usePrefs((prefs) => prefs.fullNames);
  const { all, missing } = onRequest(pack, tests, catalogue.byId);
  const have = all.length - missing.length;
  const complete = missing.length === 0;
  return (
    <View role="group" aria-label={pack.name} style={[styles.pack, complete && styles.tileChosen]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label" tone={complete ? 'accent' : 'ink'}>
          {pack.name}
        </Text>
        <Text variant="meta" tone={complete ? 'accent' : 'inkMuted'}>
          {all.map((test) => writtenName(test, fullNames)).join(', ')}
        </Text>
        {have > 0 && (
          <Text variant="caption" tone="accent" style={{ marginTop: space.xs }}>
            {complete ? `All ${all.length} on the request` : `${have} of ${all.length} on the request`}
          </Text>
        )}
      </View>
      {complete ? (
        <Button title="Remove" label={`Remove the ${pack.name}`} kind="ghost" size="small" onPress={() => removePackage(pack, catalogue)} />
      ) : (
        <Button
          title={have ? `Add ${missing.length} more` : `Add ${all.length}`}
          label={have ? `Add the other ${missing.length} of the ${pack.name}` : `Add the ${pack.name}`}
          kind="ghost"
          size="small"
          icon="plus"
          onPress={() => addPackage(pack, missing)}
        />
      )}
    </View>
  );
});

const useStyles = themed((c) => ({
  top: { gap: space.m, paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.s },
  list: { paddingHorizontal: space.l, paddingTop: space.xs, paddingBottom: space.xl * 2 },
  listBeside: { paddingLeft: space.s },
  found: { marginTop: space.s, marginBottom: space.s },
  row: { flexDirection: 'row', gap: space.s, marginBottom: space.s },
  gap: { flexGrow: 1, flexShrink: 1, flexBasis: 0, paddingHorizontal: 11 },
  rail: { flexGrow: 0, flexShrink: 0, width: RAIL },
  railContent: { paddingTop: space.xs, paddingLeft: space.l, paddingBottom: space.xl, gap: 2 },
  railItem: { minHeight: HEIGHT.normal, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.s, paddingVertical: space.xs, borderRadius: radius.control, borderWidth: 1, borderColor: 'transparent' },
  bar: { flexDirection: 'row', alignItems: 'center' },
  all: { paddingLeft: space.l, paddingRight: space.s, borderRightWidth: 1, borderColor: c.line },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  cell: { flexGrow: 1, flexShrink: 1, flexBasis: '45%', minWidth: 0, minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.m, paddingVertical: space.xs, borderRadius: radius.control, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface },
  pressed: { backgroundColor: c.line },
  strip: { flex: 1 },
  stripContent: { gap: space.s, paddingLeft: space.s, paddingRight: space.l, paddingVertical: space.s },
  chip: { minHeight: HEIGHT.small, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.m, borderRadius: radius.full, borderWidth: 1, borderColor: c.line, backgroundColor: c.sunken },
  active: { backgroundColor: c.accentSoft, borderColor: c.accentLine },
  count: { minWidth: 20, alignItems: 'center', paddingHorizontal: 5, paddingVertical: 1, borderRadius: radius.full, backgroundColor: c.primary },
  countText: { color: c.onPrimary },
  tile: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.control, borderWidth: 1, borderStyle: 'solid', borderColor: c.line, backgroundColor: c.surface },
  tileChosen: { borderColor: c.accent, backgroundColor: c.accentSoft },
  box: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: radius.small, borderWidth: 1.5, borderColor: c.edge },
  boxIncluded: { borderColor: c.accent },
  boxChosen: { backgroundColor: c.primary, borderColor: c.primary },
  pack: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingLeft: space.m, paddingRight: space.xs, paddingVertical: space.s, borderRadius: radius.control, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface },
}));
