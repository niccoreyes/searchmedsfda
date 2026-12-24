import { View } from 'react-native';

import type { SearchResult } from '../../drugs/engine';
import { PER_PAGE } from '../../drugs/query';
import { Button } from '../../ui/Button';
import { Select } from '../../ui/Select';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { setSearchOptions, useSearchOptions } from './options';

const SIZES = PER_PAGE.map((size) => ({ value: String(size), title: String(size) }));

export function Pager({ result }: { result: SearchResult }) {
  const { perPage } = useSearchOptions();
  const { page, pages } = result;
  if (result.total <= PER_PAGE[0]) return null;
  return (
    <View role="group" aria-label="Pages" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.m }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s }}>
        <Button title="Previous" label="Previous page" icon="back" disabled={page <= 1} onPress={() => setSearchOptions({ page: page - 1 })} />
        <Text variant="small" tone="inkMuted">{`Page ${page.toLocaleString()} of ${pages.toLocaleString()}`}</Text>
        <Button title="Next" label="Next page" icon="next" disabled={page >= pages} onPress={() => setSearchOptions({ page: page + 1 })} />
      </View>
      <Select id="per-page" label="Per page" box={{ minWidth: 96 }} options={SIZES} value={String(perPage)} onChange={(size) => setSearchOptions({ perPage: Number(size) })} />
    </View>
  );
}
