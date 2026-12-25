import { useEffect } from 'react';

import { observable } from '../observable';
import type { PricePack } from './pricePack';
import { readPricePack } from './readPrices';

const state = observable<{ pack?: PricePack; failed: boolean }>({ failed: false });
let loading: Promise<void> | undefined;

export function loadPrices(): Promise<void> {
  state.set({ ...state.get(), failed: false });
  loading ??= readPricePack().then(
    (pack) => state.set({ pack, failed: false }),
    (error) => {
      console.warn('The prices could not be read.', error);
      loading = undefined;
      state.set({ failed: true });
    },
  );
  return loading;
}

/** The dated prices, read when the first medicine is on screen. */
export function usePrices() {
  useEffect(() => {
    if (!state.get().pack) void loadPrices();
  }, []);
  return state.use((value) => value);
}
