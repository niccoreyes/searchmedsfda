import { useEffect, useState } from 'react';

import { flushDraft, refreshDate } from './form';

/** Returns a function that switches to a newly downloaded app version, when there is one. */
export function useLifecycle(): (() => void) | undefined {
  const [waiting, setWaiting] = useState<ServiceWorker>();

  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === 'hidden') flushDraft();
      else refreshDate();
    };
    document.addEventListener('visibilitychange', onChange);
    addEventListener('pagehide', flushDraft);
    addEventListener('pageshow', refreshDate);
    return () => {
      document.removeEventListener('visibilitychange', onChange);
      removeEventListener('pagehide', flushDraft);
      removeEventListener('pageshow', refreshDate);
    };
  }, []);

  useEffect(() => {
    if (__DEV__ || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').then(
      (registration) => {
        const offer = () => {
          // With no controller this is the first install, which needs no reload.
          if (registration.waiting && navigator.serviceWorker.controller) setWaiting(registration.waiting);
        };
        offer();
        registration.addEventListener('updatefound', () => {
          registration.installing?.addEventListener('statechange', offer);
        });
      },
      (error) => console.warn('Offline use is not available.', error),
    );
  }, []);

  if (!waiting) return undefined;
  return () => {
    flushDraft();
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    waiting.postMessage('activate');
  };
}
