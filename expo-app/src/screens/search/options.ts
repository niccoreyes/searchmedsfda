/** How the list is searched and shown. Kept for this visit only, as today. Quick add follows the filters. */
import { DEFAULT_OPTIONS, type SearchOptions } from '../../drugs/query';
import { observable } from '../../observable';

interface SearchState extends SearchOptions {
  view: 'cards' | 'table';
}

const state = observable<SearchState>({ ...DEFAULT_OPTIONS, view: 'cards' });

export const useSearchOptions = () => state.use((value) => value);

/** A change to what is searched or how much is shown goes back to the first page. */
export function setSearchOptions(patch: Partial<SearchState>) {
  const keepsPage = 'sort' in patch || 'descending' in patch || 'view' in patch;
  state.set({ ...state.get(), ...(!keepsPage && { page: 1 }), ...patch });
}
