import { View } from 'react-native';

import type { SearchResult } from '../../drugs/engine';
import { Card } from '../../ui/Card';
import { TextField } from '../../ui/TextField';
import { space } from '../../ui/tokens';
import { Filters } from './Filters';
import { ListStatus } from './ListStatus';

interface SearchPanelProps {
  query: string;
  onChange: (query: string) => void;
  result: SearchResult | undefined;
}

/** Stays in view above the results. */
export const SearchPanel = ({ query, onChange, result }: SearchPanelProps) => (
  <View style={{ padding: space.l, paddingBottom: space.s, gap: space.s }}>
    <Card style={{ gap: space.m }}>
      <TextField
        id="drug-search"
        label="Search drugs"
        hideLabel
        icon="search"
        placeholder="Generic or brand, e.g. amlo exfo"
        value={query}
        onChangeText={onChange}
        onClear={() => onChange('')}
        inputMode="search"
        enterKeyHint="search"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
      />
      <Filters />
    </Card>
    <ListStatus result={result} />
  </View>
);
