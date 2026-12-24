import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { drugClient } from '../../drugs/client';
import type { DrugListInfo, RefreshState } from '../../drugs/client.types';
import { PAGE_SIZE, type SearchResult } from '../../drugs/engine';
import type { Drug } from '../../drugs/pack';
import { form } from '../../form';
import { onListReady } from '../../marks';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { colors, text } from '../../ui/theme';

const REFRESH_TEXT: Record<RefreshState, string> = {
  idle: '',
  checking: 'Checking for a newer list…',
  current: 'Up to date.',
  updated: 'Updated just now.',
  failed: 'Could not check for a newer list. Using this one.',
};

export function SearchScreen() {
  const [query, setQuery] = useState('');
  const [info, setInfo] = useState<DrugListInfo>();
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState<RefreshState>('idle');
  const [result, setResult] = useState<SearchResult>();
  const [added, setAdded] = useState('');
  const latest = useRef('');
  const busy = useRef(false);

  // Only the newest text is searched next; anything typed while one search runs is skipped.
  const run = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      let asked: string;
      do {
        asked = latest.current;
        const found = asked.trim() ? await drugClient.search(asked) : undefined;
        if (asked === latest.current) setResult(found);
      } while (asked !== latest.current);
    } finally {
      busy.current = false;
    }
  }, []);

  const checkForNewer = useCallback(async () => {
    setRefresh('checking');
    const outcome = await drugClient.refresh();
    setInfo(outcome.info);
    setRefresh(outcome.state);
    if (outcome.state === 'updated') void run();
  }, [run]);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setInfo(await drugClient.ready());
      void run();
    } catch {
      setFailed(true);
    }
  }, [run]);

  useEffect(() => void load(), [load]);

  const ready = info !== undefined;
  useEffect(() => {
    if (!ready) return;
    onListReady();
    // Leaves the first seconds to the person typing.
    const timer = setTimeout(checkForNewer, 4000);
    return () => clearTimeout(timer);
  }, [ready, checkForNewer]);

  const add = useCallback((drug: Drug) => {
    form.addDrug(drug);
    setAdded(`Added ${drug.generic}.`);
  }, []);

  const change = (value: string) => {
    setQuery(value);
    setAdded('');
    latest.current = value;
    if (ready) void run();
  };

  const status = failed
    ? 'The drug list could not be loaded.'
    : !info
      ? 'Loading the drug list…'
      : result
        ? `${result.total.toLocaleString()} found${result.total > PAGE_SIZE ? `, first ${PAGE_SIZE} shown` : ''}`
        : `${info.count.toLocaleString()} drugs, list ${info.version}`;

  return (
    <View style={styles.screen}>
      <View style={styles.top}>
        <Field
          id="drug-search"
          label="Search drugs"
          placeholder="Generic or brand, e.g. amlo exfo"
          value={query}
          onChangeText={change}
          inputMode="search"
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          clearButtonMode="while-editing"
        />
        <View role="status" aria-live="polite" style={styles.status}>
          <Text style={text.small}>{added || status}</Text>
        </View>
        {failed && <Button title="Try again" onPress={load} />}
      </View>
      <FlatList
        role="list"
        data={result?.rows ?? []}
        keyExtractor={(drug) => drug.reg}
        renderItem={({ item }) => <DrugRow drug={item} onAdd={add} />}
        initialNumToRender={10}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          result ? (
            <Text style={text.body}>No drug has all of those words in its generic or brand name.</Text>
          ) : (
            <Text style={text.small}>
              Type any part of a name. Words can be in any order. {REFRESH_TEXT[refresh]}
            </Text>
          )
        }
      />
    </View>
  );
}

const DrugRow = memo(function DrugRow({ drug, onAdd }: { drug: Drug; onAdd: (drug: Drug) => void }) {
  const brand = drug.brand.toLowerCase() === 'none' ? '' : drug.brand;
  return (
    <View role="listitem" style={styles.row}>
      <View style={styles.rowText}>
        <Text selectable style={text.strong}>
          {drug.generic || brand}
        </Text>
        {brand && brand !== drug.generic ? (
          <Text selectable style={styles.brand}>
            {brand}
          </Text>
        ) : null}
        <Text selectable style={text.small}>
          {[drug.strength, drug.form].filter(Boolean).join(' · ')}
        </Text>
        <Text selectable style={text.small}>
          {[drug.manufacturer, `Reg. ${drug.reg}`, drug.expiry && `Exp. ${drug.expiry}`]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <Button
        title="Add"
        label={`Add ${[drug.generic, brand, drug.strength].filter(Boolean).join(' ')}`}
        kind="primary"
        onPress={() => onAdd(drug)}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { padding: 16, paddingBottom: 8, gap: 8, backgroundColor: colors.page },
  status: { minHeight: 20 },
  list: { paddingHorizontal: 16, paddingBottom: 24, gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  brand: { fontSize: 15, color: colors.tealDark, fontWeight: '600' },
});
