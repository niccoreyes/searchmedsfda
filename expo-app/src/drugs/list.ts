import { loadGamot } from '../market/list';
import { loadPrices } from '../market/priceList';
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
    return state.set({ ...state.get(), failed: true });
  }
  void markProducts();
}

/** Comes after the list, so that searching never waits for it. */
async function markProducts() {
  const [lists, prices] = await Promise.all([loadGamot(), loadPrices()]);
  if (!lists && !prices) return;
  await drugClient.mark(lists, prices?.priced ?? []);
  const { info } = state.get();
  // What is on the screen is looked up again, now with its marks.
  if (info) state.set({ ...state.get(), info: { ...info } });
}

/** `force` downloads the server's list again, replacing even a loaded file. */
export async function checkForNewerList(force = false): Promise<RefreshState> {
  state.set({ ...state.get(), refresh: 'checking' });
  const { info, state: refresh } = await drugClient.refresh(force, () =>
    state.set({ ...state.get(), refresh: 'updating' }),
  );
  state.set({ info, failed: false, refresh });
  return refresh;
}

/** Rejects with a sentence that can be shown. The list in use stays when it does. */
export async function loadListFile(name: string, text: string): Promise<boolean> {
  const { info, kept } = await drugClient.loadFile(name, text);
  state.set({ info, failed: false, refresh: 'idle' });
  return kept;
}

export async function restoreShippedList(): Promise<void> {
  state.set({ info: await drugClient.restoreShipped(), failed: false, refresh: 'idle' });
}
