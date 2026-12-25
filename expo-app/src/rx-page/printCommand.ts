import type { PageKind } from '../prescription';

/** Phone apps have no print command of their own. */
export function usePrintCommand(_kind: PageKind): void {}
