import { useSyncExternalStore } from 'react';

import { ROUTES, type Navigator, type Route } from './route.types';

const read = (): Route => ROUTES.find((route) => location.hash === `#${route}`) ?? 'search';

function subscribe(listener: () => void) {
  addEventListener('hashchange', listener);
  return () => removeEventListener('hashchange', listener);
}

// Set where the browser has already moved the page itself, as a swipe back does on iPhone.
let shownByBrowser = false;
addEventListener('popstate', (event) => (shownByBrowser = (event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true));
/** Whether the step just taken should not be animated: the browser has done it, or nothing is being drawn. Answers once. */
export const movedByBrowser = () => {
  const moved = shownByBrowser || document.hidden;
  shownByBrowser = false;
  return moved;
};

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
