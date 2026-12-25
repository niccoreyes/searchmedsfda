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

/** How long the first search waits for the GAMOT lists and prices, in milliseconds. They are small, and load beside the drug list. */
const PATIENCE = 2000;

export async function loadDrugList(): Promise<void> {
  state.set({ ...state.get(), failed: false });
  const marks = Promise.all([loadGamot(), loadPrices()]);
  let info;
  try {
    info = await drugClient.ready();
  } catch {
    return state.set({ ...state.get(), failed: true });
  }
  const marked = marks.then(markProducts);
  // A price puts a product before its equals. Known before the first answer, it moves nothing that is about to be tapped.
  await Promise.race([marked, new Promise((resolve) => setTimeout(resolve, PATIENCE))]);
  state.set({ ...state.get(), info });
}

async function markProducts([lists, prices]: [Awaited<ReturnType<typeof loadGamot>>, Awaited<ReturnType<typeof loadPrices>>]) {
  if (!lists && !prices) return;
  await drugClient.mark(lists, prices?.priced ?? []);
  const { info } = state.get();
  // When they came late, what is on the screen is looked up again, now with its marks.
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
