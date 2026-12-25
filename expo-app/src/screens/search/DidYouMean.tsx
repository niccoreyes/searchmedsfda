import { View } from 'react-native';

import type { SearchResult } from '../../drugs/engine';
import { SuggestionChip } from '../../ui/SuggestionChip';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';

/** Listed names close to a word that is not in the list. A tap searches for one. */
export const DidYouMean = ({ near, onSearch }: { near: NonNullable<SearchResult['near']>; onSearch: (query: string) => void }) => (
  <View role="group" aria-label="Did you mean" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s }}>
    <Text variant="small" tone="inkMuted">
      Did you mean
    </Text>
    {near.map(({ name, query }) => (
      <SuggestionChip key={name} title={name} label={`Search for ${query}`} onPress={() => onSearch(query)} />
    ))}
  </View>
);
