import { observable } from '../observable';
import { drugClient } from './client';
import type { DrugListInfo, RefreshState } from './client.types';

interface DrugListState {
  /** Missing until the list has been read. */
  info?: DrugListInfo;
  failed: boolean;
  refresh: RefreshState;
}

const state = observable<DrugListState>({ failed: false, refresh: 'idle' });

/** The state of the drug list, for the header, the search and the About screen. */
export const useDrugList = () => state.use((value) => value);

export async function loadDrugList(): Promise<void> {
  state.set({ ...state.get(), failed: false });
  try {
    state.set({ ...state.get(), info: await drugClient.ready() });
  } catch {
    state.set({ ...state.get(), failed: true });
  }
}

export async function checkForNewerList(): Promise<void> {
  state.set({ ...state.get(), refresh: 'checking' });
  const { info, state: refresh } = await drugClient.refresh();
  state.set({ info, failed: false, refresh });
}
