import { readNote, writeNote } from '../kept';
import { observable } from '../observable';
import { device } from '../store/device';
import { isYoung, mayAsk } from './answer';

/** The day someone did not want to say. Nothing about an age is kept. */
const NOTE = 'age-declined';

/** True once the App Store or Google Play said that the person is under 18. The app is for licensed prescribers. */
export const young = observable(false);

const asking = observable(false);

/**
 * Some US states want apps to ask the store for the age range of the person. The phone knows where that is the case, and elsewhere nobody is
 * asked. The answer is used here and then forgotten.
 */
export async function askAge(again = false): Promise<void> {
  try {
    if (!again && !mayAsk(readNote(NOTE), Date.now())) return;
    // Where no law asks any more, an earlier answer does not count either.
    if (!(await device.ageNeeded())) return young.set(false);
    asking.set(true);
    const said = await device.ageRange();
    if (said.answer === 'declined') writeNote(NOTE, new Date().toISOString().slice(0, 10));
    young.set(isYoung(said));
  } catch (error) {
    // A clear answer from before stays: going offline must not be the way around it.
    console.warn('The age range could not be asked.', error);
  } finally {
    asking.set(false);
  }
}

/** Resolves when no question is open. The tour waits for that, so that it does not start under one, but it never waits for a slow store. */
export const questionClosed = () => new Promise<void>((resolve) => (asking.get() ? void asking.subscribe(resolve) : resolve()));
