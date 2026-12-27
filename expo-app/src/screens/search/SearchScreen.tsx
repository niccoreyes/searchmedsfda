import { useEffect } from 'react';
import { View } from 'react-native';

import { crossing } from '../../crossing';
import { form } from '../../form';
import { announce } from '../../ui/Snackbar';
import { tour } from '../../tour/tour';
import { TextField } from '../../ui/TextField';
import { space } from '../../ui/tokens';
import { CompareTray } from '../compare/CompareTray';
import { writeNext } from '../rx/place';
import { DropZone } from './DropZone';
import { Results } from './Results';
import { TourOffer } from './TourOffer';
import { useDrugSearch } from './useDrugSearch';

/** `onTests` looks for the words among the lab tests instead, `onForm` turns to the form. */
export function SearchScreen({ onTests, onForm }: { onTests: (words: string) => void; onForm: () => void }) {
  const { query, search, found, more } = useDrugSearch();
  const asked = crossing.use((value) => value);
  useEffect(() => {
    if (asked?.to !== 'search') return;
    search(asked.words);
    crossing.set(undefined);
  }, [asked, search]);
  const offer = tour.use((state) => state === 'offer');
  const addTyped = (name: string) => {
    writeNext(form.addCustom(name));
    announce(`Added ${name} as typed.`);
    search('');
    onForm();
  };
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
      <Results top={offer && !query && <TourOffer />} query={query} found={found} onMore={more} onSearch={search} onTests={onTests} onTyped={addTyped} />
      <CompareTray />
      <DropZone />
    </View>
  );
}
