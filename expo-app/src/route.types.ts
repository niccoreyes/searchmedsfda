export const ROUTES = ['search', 'rx', 'saved', 'page', 'about'] as const;
export type Route = (typeof ROUTES)[number];

/** The saved list and the page belong to the prescription, so its tab stays marked. */
export type Tab = 'search' | 'rx' | 'about';
export const tabOf = (route: Route): Tab => (route === 'saved' || route === 'page' ? 'rx' : route);

/** Where Back leads when there is no browser history. Nothing means: leave the app. */
export const parentOf = (route: Route): Route | undefined =>
  route === 'saved' || route === 'page' ? 'rx' : route === 'search' ? undefined : 'search';
