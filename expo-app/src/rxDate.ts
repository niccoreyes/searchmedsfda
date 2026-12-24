import { today } from './dates';

/** The day the app itself last filled in. A different date in the form was picked by the doctor. */
let filledIn = '';

/** For a new, opened or loaded prescription: always today, never the day it was saved with. */
export const startDate = (): string => (filledIn = today());

/** For a form that is already open, when the app comes back to the front. */
export const resumeDate = (date: string): string => (date && date !== filledIn ? date : startDate());
