import { useWindowDimensions, View } from 'react-native';

import { COLUMN_TITLES, SEARCHED, SORTABLE, type SearchField } from '../../drugs/query';
import { Button } from '../../ui/Button';
import { Segmented } from '../../ui/Segmented';
import { Select } from '../../ui/Select';
import { Text } from '../../ui/Text';
import { breakpoint, space } from '../../ui/tokens';
import { Filters } from './Filters';
import { GenericPrices } from './GenericPrices';
import { ListStatus } from './ListStatus';
import { setSearchOptions, useSearchOptions } from './options';
import type { Found } from './useDrugSearch';

const FIELDS: { value: SearchField; title: string }[] = [
  { value: 'all', title: 'Search all fields' },
  ...SEARCHED.map((value) => ({ value, title: `Search ${COLUMN_TITLES[value].toLowerCase()}` })),
];
const SORTS = [{ value: 'best' as const, title: 'Best match' }, { value: 'price' as const, title: 'Sort by price' }, ...SORTABLE.map((value) => ({ value, title: `Sort by ${COLUMN_TITLES[value].toLowerCase()}` }))];

/** Filters, choices and the count. Scrolls away with the results. */
export function SearchPanel({ found, table }: { found: Found | undefined; table: boolean }) {
  const { field, view, sort, descending } = useSearchOptions();
  const narrow = useWindowDimensions().width < breakpoint.medium;
  return (
    <View style={{ gap: space.m }}>
      <Filters />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
        <Select
          id="search-field"
          label="Search in"
          hideLabel
          slim
          box={{ flexGrow: 1, flexShrink: 1 }}
          options={FIELDS}
          value={field}
          onChange={(field) => setSearchOptions({ field })}
        />
        <Segmented
          id="view"
          label="View"
          hideLabel
          size="small"
          brief={narrow}
          options={[
            { value: 'cards', title: 'Cards', icon: 'cards' },
            { value: 'table', title: narrow ? 'List' : 'Table', icon: 'table' },
          ]}
          value={view}
          onChange={(view) => setSearchOptions({ view })}
        />
      </View>
      {view === 'table' && !table && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
          <Select id="sort" label="Sort by" hideLabel slim box={{ flexGrow: 1, flexShrink: 1 }} options={SORTS} value={sort!} onChange={(sort) => setSearchOptions({ sort })} />
          {sort !== 'best' && <Button
            kind="ghost"
            size="small"
            title={descending ? 'Descending' : 'Ascending'}
            label={`${descending ? 'Descending' : 'Ascending'}, reverse the order`}
            icon={descending ? 'arrow-down' : 'arrow-up'}
            onPress={() => setSearchOptions({ descending: !descending })}
          />}
        </View>
      )}
      <ListStatus found={found} />
      <GenericPrices found={found} />
      {sort === 'price' && (
        <Text variant="meta" tone="inkMuted">
          Tablets and other single pieces first, then prices per mL, per g and per pack. Medicines without a known price come last.
        </Text>
      )}
    </View>
  );
}
