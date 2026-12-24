import { lazy, Suspense, useEffect, useRef } from 'react';
import { FlatList, Platform, ScrollView, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';

import { useDrugList } from '../../drugs/list';
import { DEFAULT_FILTERS, NO_FILTERS, type Filters } from '../../drugs/query';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { breakpoint, space } from '../../ui/tokens';
import { CompactRow } from './CompactRow';
import { DrugCard } from './DrugCard';
import { setSearchOptions, useSearchOptions } from './options';
import { Pager } from './Pager';
import { SearchPanel } from './SearchPanel';
import { useAddDrug } from './useAddDrug';
import type { Found } from './useDrugSearch';

const DrugTable = lazy(() => import('./DrugTable').then((m) => ({ default: m.DrugTable })));

const content = { paddingHorizontal: space.l, paddingBottom: space.xl * 3, gap: space.m };

export function Results({ query, found, onClear }: { query: string; found: Found | undefined; onClear: () => void }) {
  const options = useSearchOptions();
  const { width } = useWindowDimensions();
  const add = useAddDrug();
  const list = useRef<FlatList>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const { view, sort, descending, page, perPage, field, onlyRx, onlyOtc, onlyGeneric, showVet, showSupplement, showDevice } = options;

  // A new search, filter or page starts at the top.
  const start = [query, page, perPage, field, onlyRx, onlyOtc, onlyGeneric, showVet, showSupplement, showDevice].join('\n');
  useEffect(() => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [start]);

  const table = view === 'table' && Platform.OS === 'web' && width >= breakpoint.medium;
  const result = found?.result;
  const rows = result?.rows ?? [];
  const header = <SearchPanel found={found} table={table} />;
  const footer = result ? <Pager result={result} /> : null;
  const empty = result ? <NoResults found={found!} onClear={onClear} /> : null;

  if (table) {
    return (
      <ScrollView ref={scroll} contentContainerStyle={content} keyboardShouldPersistTaps="handled">
        {header}
        {rows.length ? (
          <Suspense fallback={null}>
            <DrugTable
              rows={rows}
              query={found!.query}
              sort={sort}
              descending={descending}
              onSort={(column) => setSearchOptions({ sort: column, descending: column === sort && !descending })}
              onAdd={add}
            />
          </Suspense>
        ) : (
          empty
        )}
        {footer}
      </ScrollView>
    );
  }
  const Row = view === 'table' ? CompactRow : DrugCard;
  return (
    <FlatList
      ref={list}
      role="list"
      data={rows}
      extraData={found?.query}
      keyExtractor={(drug, index) => `${drug.reg} ${index}`}
      renderItem={({ item }) => <Row drug={item} query={found!.query} onAdd={add} />}
      initialNumToRender={10}
      windowSize={7}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={content}
      ListHeaderComponent={header}
      ListFooterComponent={<View>{footer}</View>}
      {...(empty && { ListEmptyComponent: empty })}
    />
  );
}

function NoResults({ found, onClear }: { found: Found; onClear: () => void }) {
  const options = useSearchOptions();
  const { info } = useDrugList();
  const { hidden } = found.result;
  const filtered = (Object.keys(DEFAULT_FILTERS) as (keyof Filters)[]).some((key) => options[key] !== DEFAULT_FILTERS[key]);
  const where = options.field === 'all' ? 'No drug has all of those words.' : 'No drug has all of those words in the chosen column.';
  return (
    <EmptyState
      icon="search"
      title="No drugs found"
      text={hidden ? `${hidden.toLocaleString()} ${hidden === 1 ? 'match is' : 'matches are'} hidden by the filters.` : info?.count ? where : ''}
      action={
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.s }}>
          {hidden > 0 && <Button title="Show hidden" kind="primary" onPress={() => setSearchOptions(NO_FILTERS)} />}
          {filtered && <Button title="Clear filters" onPress={() => setSearchOptions(DEFAULT_FILTERS)} />}
          {found.query ? <Button title="Clear search" onPress={onClear} /> : null}
        </View>
      }
    />
  );
}
