import { useSyncExternalStore } from 'react';

export const ROUTES = ['search', 'rx', 'saved', 'page'] as const;
export type Route = (typeof ROUTES)[number];

const read = (): Route => ROUTES.find((route) => location.hash === `#${route}`) ?? 'search';

function subscribe(listener: () => void) {
  addEventListener('hashchange', listener);
  return () => removeEventListener('hashchange', listener);
}

/** Keeps the screen in the address, so the browser's Back button works. */
export function useRoute(): [Route, (route: Route) => void] {
  return [useSyncExternalStore(subscribe, read), (route) => (location.hash = route)];
}
