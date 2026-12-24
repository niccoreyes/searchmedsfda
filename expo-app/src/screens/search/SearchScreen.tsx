import { View } from 'react-native';

import { Card } from '../../ui/Card';
import { TextField } from '../../ui/TextField';
import { space } from '../../ui/tokens';
import { DropZone } from './DropZone';
import { Results } from './Results';
import { useDrugSearch } from './useDrugSearch';

export function SearchScreen() {
  const { query, search, found } = useDrugSearch();
  return (
    <View style={{ flex: 1 }}>
      {/* The search box stays in view; everything below it scrolls. */}
      <View style={{ padding: space.l, paddingBottom: space.m }}>
        <Card style={{ padding: space.m }}>
          <TextField
            id="drug-search"
            label="Search drugs"
            hideLabel
            icon="search"
            placeholder="Generic or brand, e.g. amlo exfo"
            value={query}
            onChangeText={search}
            onClear={() => search('')}
            inputMode="search"
            enterKeyHint="search"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            spellCheck={false}
          />
        </Card>
      </View>
      <Results query={query} found={found} onClear={() => search('')} />
      <DropZone />
    </View>
  );
}
