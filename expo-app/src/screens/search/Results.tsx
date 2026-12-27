import { lazy, Suspense, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { FlatList, Platform, ScrollView, useWindowDimensions, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';

import { useTappedAgain } from '../../again';
import { useDrugList } from '../../drugs/list';
import { DEFAULT_FILTERS, NO_FILTERS, type Filters } from '../../drugs/query';
import { useLabs } from '../../labs/list';
import { searchLabs } from '../../labs/search';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { DISMISS_ON_DRAG } from '../../ui/keyboard';
import { Text } from '../../ui/Text';
import { breakpoint, space } from '../../ui/tokens';
import { CompactRow } from './CompactRow';
import { DidYouMean } from './DidYouMean';
import { DrugCard } from './DrugCard';
import { setSearchOptions, useSearchOptions } from './options';
import { SearchPanel } from './SearchPanel';
import { useAddDrug } from './useAddDrug';
import type { Found } from './useDrugSearch';

const DrugTable = lazy(() => import('./DrugTable').then((m) => ({ default: m.DrugTable })));

const content = { paddingHorizontal: space.l, paddingBottom: space.xl * 3, gap: 10 };
/** How far ahead the next drugs are fetched, in heights of the list, so that scrolling never meets the end. */
const AHEAD = 2;

const inResults = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].filter((element) => !element.closest('#form-pane'));
/** Whether the focus was last moved with the Tab key, not with a click or by scrolling on. */
let byTab = false;
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const SCROLLS = ['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'End', 'Home'];
  document.addEventListener('keydown', ({ key }) => (byTab = key === 'Tab' || (byTab && !SCROLLS.includes(key))), true);
  for (const event of ['pointerdown', 'wheel']) document.addEventListener(event, () => (byTab = false), { capture: true, passive: true });
}
/** The Tab key is among the results. A list that grows ahead of it could never be passed, so its last button adds more instead. */
const tabbing = () =>
  byTab && inResults('[role="listitem"] :focus-visible, tbody :focus-visible, [aria-label^="Show more"]:focus-visible').length > 0;

interface ResultsProps {
  /** Something small above the list, which scrolls away with it. */
  top?: ReactNode;
  query: string;
  found: Found | undefined;
  onMore: () => void;
  onSearch: (query: string) => void;
  onTests: (words: string) => void;
  /** Puts the words on the prescription as they are. */
  onTyped: (words: string) => void;
}

export function Results({ top, query, found, onMore, onSearch, onTests, onTyped }: ResultsProps) {
  const options = useSearchOptions();
  const { width } = useWindowDimensions();
  const add = useAddDrug();
  const list = useRef<FlatList>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const { view, sort, descending, field, onlyRx, onlyOtc, onlyGeneric, onlyGamot, showVet, showSupplement, showDevice } = options;

  const toTop = () => {
    list.current?.scrollToOffset({ offset: 0 });
    scroll.current?.scrollTo({ y: 0 });
  };
  useTappedAgain(toTop);

  // A new search, filter or order starts at the top.
  const start = [query, sort, descending, field, onlyRx, onlyOtc, onlyGeneric, onlyGamot, showVet, showSupplement, showDevice].join('\n');
  useEffect(() => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
    scroll.current?.scrollTo({ y: 0, animated: false });
    // Once more when the answer is drawn: the longer list before it could keep its place.
  }, [start, found?.query, found?.options]);

  const table = view === 'table' && Platform.OS === 'web' && width >= breakpoint.medium;
  const result = found?.result;
  const rows = result?.rows ?? [];
  const panel = <SearchPanel found={found} table={table} />;
  const header = top ? (
    <View style={{ gap: 10 }}>
      {top}
      {panel}
    </View>
  ) : (
    panel
  );
  const footer = result && rows.length ? <End shown={rows.length} total={result.total} onMore={onMore} /> : null;
  const empty = result ? <NoResults found={found!} {...{ onSearch, onTests, onTyped }} /> : null;

  // Asked again whenever the list moves or grows, so that a jump to the very end never leaves the reader there.
  const seen = useRef({ offset: 0, height: 0, content: 0 });
  // Another view has not been measured yet.
  const measured = useRef(table);
  if (measured.current !== table) {
    measured.current = table;
    seen.current = { offset: 0, height: 0, content: 0 };
  }
  const look = (now: Partial<(typeof seen)['current']>) => {
    const { offset, height, content } = Object.assign(seen.current, now);
    // At the top the first drugs may still be drawing, which looks like the end.
    if (offset > 0 && height > 0 && content - offset - height < height * AHEAD && !tabbing()) onMore();
  };
  const watch = {
    onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) =>
      look({ offset: nativeEvent.contentOffset.y, height: nativeEvent.layoutMeasurement.height, content: nativeEvent.contentSize.height }),
    onLayout: ({ nativeEvent }: LayoutChangeEvent) => look({ height: nativeEvent.layout.height }),
    onContentSizeChange: (_: number, content: number) => look({ content }),
    scrollEventThrottle: 50,
  };

  if (table) {
    return (
      <ScrollView ref={scroll} {...watch} contentContainerStyle={content} keyboardShouldPersistTaps="handled">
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
      {...watch}
      initialNumToRender={10}
      windowSize={7}
      keyboardShouldPersistTaps="handled"
      {...DISMISS_ON_DRAG}
      contentContainerStyle={content}
      ListHeaderComponent={header}
      ListFooterComponent={<View>{footer}</View>}
      {...(empty && { ListEmptyComponent: empty })}
    />
  );
}

/** Seldom seen, because the next drugs come before it is reached. The button is for the keyboard and for screen readers. */
function End({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  const more = () => {
    // The new drugs come before this button. The next Tab goes to the first of them.
    if (tabbing()) inResults('[role="listitem"] button, tbody button').at(-1)?.focus();
    onMore();
  };
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.m }}>
      {shown < total ? (
        <Button title="Show more" label={`Show more, ${shown.toLocaleString()} of ${total.toLocaleString()} so far`} kind="ghost" size="small" onPress={more} />
      ) : (
        <Text variant="meta" tone="inkMuted">
          {total === 1 ? 'Only one drug found' : `All ${total.toLocaleString()} are listed`}
        </Text>
      )}
    </View>
  );
}

function NoResults({ found, onSearch, onTests, onTyped }: { found: Found } & Pick<ResultsProps, 'onSearch' | 'onTests' | 'onTyped'>) {
  const options = useSearchOptions();
  const { info } = useDrugList();
  const { hidden, near } = found.result;
  const { catalogue } = useLabs();
  const words = found.query.trim();
  const tests = useMemo(() => (catalogue && words ? searchLabs(catalogue, words).tests.length : 0), [catalogue, words]);
  const filtered = (Object.keys(DEFAULT_FILTERS) as (keyof Filters)[]).some((key) => options[key] !== DEFAULT_FILTERS[key]);
  const where = options.field === 'all' ? 'No drug has all of those words.' : 'No drug has all of those words in the chosen column.';
  return (
    <EmptyState
      icon="search"
      title="No drugs found"
      text={hidden ? `${hidden.toLocaleString()} ${hidden === 1 ? 'match is' : 'matches are'} hidden by the filters.` : info?.count ? where : ''}
      action={
        <View style={{ alignItems: 'center', gap: space.m }}>
        {near && <DidYouMean near={near} onSearch={onSearch} />}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.s }}>
          {tests > 0 && <Button title={`Show ${tests} in lab tests`} kind="primary" icon="labs" onPress={() => onTests(words)} />}
          {hidden > 0 && <Button title="Show hidden" kind={tests ? 'ghost' : 'primary'} onPress={() => setSearchOptions(NO_FILTERS)} />}
          {filtered && <Button title="Clear filters" onPress={() => setSearchOptions(DEFAULT_FILTERS)} />}
          {words && options.field === 'all' ? <Button title={`Add “${words}” to Rx as typed`} kind="ghost" icon="plus" onPress={() => onTyped(words)} /> : null}
          {found.query ? <Button title="Clear search" onPress={() => onSearch('')} /> : null}
        </View>
        </View>
      }
    />
  );
}
