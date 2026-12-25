import { observable } from './observable';

/** Words that only the other list knows, on their way to its search field. */
export const crossing = observable<{ to: 'search' | 'tests'; words: string } | undefined>(undefined);
