import { useSyncExternalStore } from 'react';

import { ROUTES, type Navigator, type Route } from './route.types';

const read = (): Route => ROUTES.find((route) => location.hash === `#${route}`) ?? 'search';

function subscribe(listener: () => void) {
  addEventListener('hashchange', listener);
  return () => removeEventListener('hashchange', listener);
}

const go = (route: Route) => {
  location.hash = route;
};

function turn(route: Route) {
  const from = read();
  // The step before this one was the other side: go back to it instead of adding one more.
  if ((history.state as { from?: Route } | null)?.from === route) return history.back();
  go(route);
  history.replaceState({ from }, '');
}

const swap = (route: Route) => location.replace(`#${route}`);

/** Keeps the screen in the address, so the browser's Back button works. */
export const useRoute = (): Navigator => ({ route: useSyncExternalStore(subscribe, read), go, turn, swap });
