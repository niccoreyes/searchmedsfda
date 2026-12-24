import { useEffect } from 'react';
import { AppState } from 'react-native';

import { flushDraft, refreshDate } from './form';
import type { UpdateCheck } from './updates.types';

/** New versions of the phone apps come from their stores. */
export const checkForUpdate: (() => Promise<UpdateCheck>) | undefined = undefined;

/** Returns a function that switches to a newly downloaded app version, when there is one. */
export function useLifecycle(): (() => void) | undefined {
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshDate();
      else flushDraft();
    });
    return () => subscription.remove();
  }, []);
  return undefined;
}
