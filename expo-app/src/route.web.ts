import { useSyncExternalStore } from 'react';

import { ROUTES, type Route } from './route.types';

const read = (): Route => ROUTES.find((route) => location.hash === `#${route}`) ?? 'search';

function subscribe(listener: () => void) {
  addEventListener('hashchange', listener);
  return () => removeEventListener('hashchange', listener);
}

const go = (route: Route) => {
  location.hash = route;
};

/** Keeps the screen in the address, so the browser's Back button works. */
export const useRoute = (): [Route, (route: Route) => void] => [useSyncExternalStore(subscribe, read), go];
