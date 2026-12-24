import { View } from 'react-native';

import { Results } from './Results';
import { SearchPanel } from './SearchPanel';
import { useDrugSearch } from './useDrugSearch';

export function SearchScreen() {
  const { query, search, result } = useDrugSearch();
  return (
    <View style={{ flex: 1 }}>
      <SearchPanel query={query} onChange={search} result={result} />
      <Results query={query} result={result} />
    </View>
  );
}
