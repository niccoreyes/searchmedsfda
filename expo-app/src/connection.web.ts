import { useSyncExternalStore } from 'react';

function subscribe(listener: () => void) {
  addEventListener('online', listener);
  addEventListener('offline', listener);
  return () => {
    removeEventListener('online', listener);
    removeEventListener('offline', listener);
  };
}

/** False as soon as the device says it has no network. */
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine);
