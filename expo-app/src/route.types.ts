export const ROUTES = ['search', 'rx', 'labs', 'tests', 'saved', 'page', 'lab-page', 'about'] as const;
export type Route = (typeof ROUTES)[number];

/** Where Back leads when there is no browser history. Nothing means: leave the app. The saved list goes back to the form it was opened from. */
const PARENTS: Partial<Record<Route, Route>> = { rx: 'search', labs: 'search', tests: 'labs', saved: 'rx', page: 'rx', 'lab-page': 'labs', about: 'search' };
export const parentOf = (route: Route, form: 'rx' | 'labs' = 'rx'): Route | undefined => (route === 'saved' ? form : PARENTS[route]);

/** Pages, lists and saved patients belong to a form, so its tab stays marked. */
export type Tab = 'search' | 'rx' | 'labs' | 'about';
export const tabOf = (route: Route, form: 'rx' | 'labs' = 'rx'): Tab => {
  if (route === 'saved') return form;
  if (route === 'page') return 'rx';
  return route === 'tests' || route === 'lab-page' ? 'labs' : route;
};
