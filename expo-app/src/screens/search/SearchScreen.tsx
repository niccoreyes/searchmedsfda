import { useEffect } from 'react';
import { View } from 'react-native';

import { crossing } from '../../crossing';

import { TextField } from '../../ui/TextField';
import { space } from '../../ui/tokens';
import { DropZone } from './DropZone';
import { Results } from './Results';
import { useDrugSearch } from './useDrugSearch';

/** `onTests` looks for the words among the lab tests instead. */
export function SearchScreen({ onTests }: { onTests: (words: string) => void }) {
  const { query, search, found, more } = useDrugSearch();
  const asked = crossing.use((value) => value);
  useEffect(() => {
    if (asked?.to !== 'search') return;
    search(asked.words);
    crossing.set(undefined);
  }, [asked, search]);
  return (
    <View style={{ flex: 1 }}>
      {/* The search box stays in view; everything below it scrolls. */}
      <View style={{ paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.s }}>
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
      </View>
      <Results query={query} found={found} onMore={more} onClear={() => search('')} onTests={onTests} />
      <DropZone />
    </View>
  );
}
