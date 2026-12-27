/** What the App Store or Google Play said. The ages are the ends of a range. A birth date is never asked for. */
export interface AgeAnswer {
  answer: 'shared' | 'declined';
  lowest: number | null;
  highest: number | null;
}

/** Only a clear answer counts. Without one the app stays open: a doctor must not be kept from patients by a question that failed. */
export const isYoung = (said: AgeAnswer | undefined) => said?.answer === 'shared' && said.highest !== null && said.highest < 18;

const DAY = 86_400_000;
/** Whoever did not want to say is left alone for a month. */
export const mayAsk = (declined: string | undefined, now: number) => {
  const passed = now - Date.parse(declined ?? '');
  // Also when the note cannot be read, or the clock was set back.
  return !(passed >= 0 && passed < 30 * DAY);
};
