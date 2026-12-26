import { loadGamot } from '../market/list';
import type { GamotPack } from '../market/pack';
import { loadPrices, onPrices } from '../market/priceList';
import type { PricePack } from '../market/pricePack';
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
  const marks = [loadGamot().then((lists) => ({ lists })), loadPrices().then((prices) => ({ prices }))];
  let info;
  try {
    info = await drugClient.ready();
  } catch {
    return state.set({ ...state.get(), failed: true });
  }
  // Each as it comes, so that one that hangs does not keep the other away.
  const marked = Promise.all(marks.map((mark) => mark.then(markProducts)));
  // A price puts a product before its equals. Known before the first answer, it moves nothing that is about to be tapped.
  await Promise.race([marked, new Promise((resolve) => setTimeout(resolve, PATIENCE))]);
  // A newer list may have come during the wait.
  state.set({ ...state.get(), info: state.get().info ?? info });
}

const known: { lists?: GamotPack | undefined; prices?: PricePack | undefined } = {};

async function markProducts(next: typeof known) {
  const news = { ...known, ...next };
  if (news.lists === known.lists && news.prices === known.prices) return;
  Object.assign(known, news);
  await drugClient.mark(known.lists, known.prices?.priced ?? []);
  const { info } = state.get();
  // When they came late, what is on the screen is looked up again, now with its marks.
  if (info) state.set({ ...state.get(), info: { ...info } });
}

// Prices that were read after all, when someone tried again.
onPrices((prices) => {
  if (state.get().info) void markProducts({ prices });
});

/** Counts the lists someone chose, so that the answer to an earlier check cannot name another list than the one in use. */
let choices = 0;

/** `force` downloads the server's list again, replacing even a loaded file. */
export async function checkForNewerList(force = false): Promise<RefreshState> {
  const before = choices;
  state.set({ ...state.get(), refresh: 'checking' });
  const { info, state: refresh } = await drugClient.refresh(force, () => {
    if (choices === before) state.set({ ...state.get(), refresh: 'updating' });
  });
  if (choices !== before) return 'idle';
  state.set({ info, failed: false, refresh });
  return refresh;
}

/** Rejects with a sentence that can be shown. The list in use stays when it does. */
export async function loadListFile(name: string, text: string): Promise<boolean> {
  const { info, kept } = await drugClient.loadFile(name, text);
  choices++;
  state.set({ info, failed: false, refresh: 'idle' });
  return kept;
}

export async function restoreShippedList(): Promise<void> {
  const info = await drugClient.restoreShipped();
  choices++;
  state.set({ info, failed: false, refresh: 'idle' });
}
