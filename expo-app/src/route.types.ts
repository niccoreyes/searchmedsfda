export const ROUTES = ['search', 'rx', 'labs', 'tests', 'saved', 'page', 'lab-page', 'about'] as const;
export type Route = (typeof ROUTES)[number];

/** Each document has two sides: the list it is filled from, and its form. Phones show one at a time, wide screens both. */
export type Doc = 'rx' | 'labs';
export const LIST = { rx: 'search', labs: 'tests' } as const satisfies Record<Doc, Route>;
/** The document whose list or form this is. Nothing for the other screens. */
export const docOf = (route: Route): Doc | undefined =>
  route === 'search' || route === 'rx' ? 'rx' : route === 'tests' || route === 'labs' ? 'labs' : undefined;

/** Where Back leads when there is no browser history. Nothing means: leave the app. The saved list goes back to the form it was opened from. */
const PARENTS: Partial<Record<Route, Route>> = { rx: 'search', labs: 'tests', tests: 'search', page: 'rx', 'lab-page': 'labs', about: 'search' };
export const parentOf = (route: Route, form: Doc = 'rx'): Route | undefined => (route === 'saved' ? form : PARENTS[route]);

/** Pages and saved patients belong to a form, so its tab stays marked. */
export type Tab = Doc | 'about';
export const tabOf = (route: Route, form: Doc = 'rx'): Tab => {
  if (route === 'saved') return form;
  if (route === 'about') return 'about';
  return docOf(route) ?? (route === 'page' ? 'rx' : 'labs');
};

export interface Navigator {
  route: Route;
  go: (route: Route) => void;
  /** To the other side of the same document. Back does not bounce between the two. */
  turn: (route: Route) => void;
  /** Takes the place of the screen now shown, without a step for Back. */
  swap: (route: Route) => void;
}
