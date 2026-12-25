/** How the list is searched and shown. Kept for this visit only, as today. Quick add follows the filters. */
import { DEFAULT_OPTIONS, type SearchOptions } from '../../drugs/query';
import { observable } from '../../observable';

interface SearchState extends SearchOptions {
  view: 'cards' | 'table';
}

const state = observable<SearchState>({ ...DEFAULT_OPTIONS, view: 'cards' });

export const useSearchOptions = () => state.use((value) => value);

export const setSearchOptions = (patch: Partial<SearchState>) => state.set({ ...state.get(), ...patch });
