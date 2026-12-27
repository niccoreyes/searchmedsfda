import { observable } from '../observable';

/** Browsers have no store to ask. */
export const young = observable(false);
export const askAge = async (_again = false): Promise<void> => {};
export const questionClosed = askAge;
