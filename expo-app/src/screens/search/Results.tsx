import { useCallback } from 'react';
import { FlatList } from 'react-native';

import type { RefreshState } from '../../drugs/client.types';
import type { SearchResult } from '../../drugs/engine';
import { useDrugList } from '../../drugs/list';
import type { Drug } from '../../drugs/pack';
import { form } from '../../form';
import { EmptyState } from '../../ui/EmptyState';
import { showSnackbar } from '../../ui/Snackbar';
import { space } from '../../ui/tokens';
import { DrugCard } from './DrugCard';

const REFRESH_TEXT: Record<RefreshState, string> = {
  idle: '',
  checking: 'Checking for a newer list…',
  current: 'The list is up to date.',
  updated: 'The list was updated just now.',
  failed: 'Could not check for a newer list. Using this one.',
};

export function Results({ query, result }: { query: string; result: SearchResult | undefined }) {
  const { refresh } = useDrugList();
  const add = useCallback((drug: Drug) => {
    form.addDrug(drug);
    showSnackbar({ text: `Added ${drug.generic || drug.brand}.`, tone: 'success' });
  }, []);
  return (
    <FlatList
      role="list"
      data={result?.rows ?? []}
      extraData={query}
      keyExtractor={(drug) => drug.reg}
      renderItem={({ item }) => <DrugCard drug={item} query={query} onAdd={add} />}
      initialNumToRender={10}
      windowSize={7}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingHorizontal: space.l, paddingBottom: space.xl * 3, gap: space.m }}
      ListEmptyComponent={
        result ? (
          <EmptyState icon="search" title="No drugs found" text="No drug has all of those words in its generic or brand name." />
        ) : (
          <EmptyState icon="search" title="Find a drug" text={`Type any part of a name. Words can be in any order. ${REFRESH_TEXT[refresh]}`} />
        )
      }
    />
  );
}
