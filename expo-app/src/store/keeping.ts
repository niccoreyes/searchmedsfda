import { restoreDraft } from '../form';

/**
 * How the unfinished form is kept. On phones it is encrypted like everything else. In browsers
 * `keeping.web.ts` also takes the patient out of it when nobody is using the app.
 */
export async function openForm(): Promise<void> {
  await restoreDraft();
}

/** Whether the form is empty because it was locked away. */
export const useLockedAway = () => false;

export const useKeepingNote = () => 'This form is kept by itself. Save adds it to Saved.';
