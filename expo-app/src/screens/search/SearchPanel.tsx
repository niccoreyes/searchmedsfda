import { useWindowDimensions, View } from 'react-native';

import { COLUMN_TITLES, SEARCHED, SORTABLE, type SearchField } from '../../drugs/query';
import { Button } from '../../ui/Button';
import { Segmented } from '../../ui/Segmented';
import { Select } from '../../ui/Select';
import { breakpoint, space } from '../../ui/tokens';
import { Filters } from './Filters';
import { ListStatus } from './ListStatus';
import { setSearchOptions, useSearchOptions } from './options';
import type { Found } from './useDrugSearch';

const FIELDS: { value: SearchField; title: string }[] = [
  { value: 'all', title: 'All fields' },
  ...SEARCHED.map((value) => ({ value, title: COLUMN_TITLES[value] })),
];
const SORTS = SORTABLE.map((value) => ({ value, title: COLUMN_TITLES[value] }));

/** Filters, choices and the count. Scrolls away with the results. */
export function SearchPanel({ found, table }: { found: Found | undefined; table: boolean }) {
  const { field, view, sort, descending, perPage } = useSearchOptions();
  const narrow = useWindowDimensions().width < breakpoint.medium;
  return (
    <View style={{ gap: space.m }}>
      <Filters />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: space.m }}>
        <Select
          id="search-field"
          label="Search in"
          box={{ flexGrow: 1, flexBasis: 140 }}
          options={FIELDS}
          value={field}
          onChange={(field) => setSearchOptions({ field })}
        />
        <View style={{ flexGrow: 1, flexBasis: 180 }}>
          <Segmented
            id="view"
            label="View"
            hideLabel
            options={[
              { value: 'cards', title: 'Cards', icon: 'cards' },
              { value: 'table', title: narrow ? 'List' : 'Table', icon: 'table' },
            ]}
            value={view}
            onChange={(view) => setSearchOptions({ view })}
          />
        </View>
      </View>
      {view === 'table' && !table && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: space.m }}>
          <Select id="sort" label="Sort by" box={{ flexGrow: 1, flexBasis: 140 }} options={SORTS} value={sort!} onChange={(sort) => setSearchOptions({ sort })} />
          <Button
            title={descending ? 'Descending' : 'Ascending'}
            label={`${descending ? 'Descending' : 'Ascending'}, reverse the order`}
            icon={descending ? 'arrow-down' : 'arrow-up'}
            onPress={() => setSearchOptions({ descending: !descending })}
          />
        </View>
      )}
      <ListStatus found={found} perPage={perPage} />
    </View>
  );
}
