import { useEffect } from 'react';

import { observable } from '../observable';
import type { PricePack } from './pricePack';
import { readPricePack } from './readPrices';

const state = observable<{ pack?: PricePack; failed: boolean }>({ failed: false });
let loading: Promise<PricePack | undefined> | undefined;

/** Tells when they have been read. */
export const onPrices = (tell: (pack: PricePack) => void) =>
  state.subscribe(() => {
    const { pack } = state.get();
    if (pack) tell(pack);
  });

/** Undefined when they cannot be read. */
export function loadPrices(): Promise<PricePack | undefined> {
  state.set({ ...state.get(), failed: false });
  loading ??= readPricePack().then(
    (pack) => (state.set({ pack, failed: false }), pack),
    (error) => {
      console.warn('The prices could not be read.', error);
      state.set({ failed: true });
      return (loading = undefined);
    },
  );
  return loading;
}

/** The dated prices. */
export function usePrices() {
  useEffect(() => {
    if (!state.get().pack) void loadPrices();
  }, []);
  return state.use((value) => value);
}
