import { useEffect } from 'react';
import { AppState } from 'react-native';

import { flushDraft } from './form';

/** Returns a function that switches to a newly downloaded app version, when there is one. */
export function useLifecycle(): (() => void) | undefined {
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flushDraft();
    });
    return () => subscription.remove();
  }, []);
  return undefined;
}
