import { useEffect } from 'react';

import { observable } from '../observable';
import { readPack, type Catalogue } from './catalogue';
import { readLabPack } from './read';

const state = observable<{ catalogue?: Catalogue; failed: boolean }>({ failed: false });
let loading: Promise<void> | undefined;

export function loadLabs(): Promise<void> {
  loading ??= readLabPack()
    .then((pack) => state.set({ catalogue: readPack(pack), failed: false }))
    .catch((error) => {
      console.warn('The lab tests could not be read.', error);
      loading = undefined;
      state.set({ failed: true });
    });
  return loading;
}

/** The lab tests, read when a screen first needs them. */
export function useLabs() {
  useEffect(() => void loadLabs(), []);
  return state.use((value) => value);
}
