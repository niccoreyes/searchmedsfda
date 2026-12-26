import { draftTrouble, flushDraft, form, readKept, useForm } from '../form';
import { observable } from '../observable';
import { hasPatient } from '../prescription';
import { withDay } from '../rxDate';
import { showSnackbar } from '../ui/Snackbar';
import { patientPart, same, type PatientPart } from './patientPart';
import * as vault from './vault';

/** Names a form put away, for `forgetForms`. */
type Key = Parameters<typeof vault.forgetForms>[0][number];

interface WaitingForm {
  keys: Key[];
  part: PatientPart;
}
/** Forms unlocked again that found another patient on screen. The doctor decides about them. */
export const waitingForms = observable<WaitingForm[]>([]);

/** After unlocking: shows the form that was put away, unless another patient is on screen. */
export async function bringFormsBack() {
  const found: WaitingForm[] = [];
  for (const { key, form: part } of await vault.formsPutAway<PatientPart>()) {
    const twin = found.find((other) => same(other.part, part));
    if (twin) twin.keys.push(key);
    else found.push({ keys: [key], part });
  }
  const newest = found.at(-1);
  if (newest && !hasPatient(form.own()) && draftTrouble.get() !== 'other tab') await showAgain(newest);
  // What is on screen now is not waiting any more.
  waitingForms.set(found.filter(({ part }) => !same(part, form.own())));
}

async function showAgain({ keys, part }: WaitingForm) {
  const { notesFrom, ...rest } = form.own();
  form.replace({ ...rest, ...withDay(part, part.day) });
  flushDraft();
  // The encrypted copy goes only once the form is kept again.
  const kept = await readKept().catch(() => undefined);
  if (kept && same(kept.rx, form.own())) await vault.forgetForms(keys);
}

/** Trades the form on screen for one that is waiting, so that neither is lost. */
export async function showWaiting(waiting: WaitingForm) {
  if (draftTrouble.get() === 'other tab') return showSnackbar({ text: 'First choose which version to keep.', tone: 'danger' });
  const shown = form.own();
  if (hasPatient(shown)) await vault.putFormsAway([patientPart(shown)]);
  await showAgain(waiting);
  await bringFormsBack();
}

export async function discardWaiting({ keys }: WaitingForm) {
  await vault.forgetForms(keys);
  await bringFormsBack();
}

/** Nothing is left on screen because the form was locked away. What is printed then would be a signed, empty page. */
export const isLockedAway = () => vault.vaultState.get() === 'locked' && vault.vaultInfo.get().forms > 0 && !hasPatient(form.get()) && !form.get().demo;
export function useLockedAway(): boolean {
  const locked = vault.vaultState.use((state) => state === 'locked');
  const away = vault.vaultInfo.use(({ forms }) => forms > 0);
  const empty = useForm((rx) => !rx.demo && !hasPatient(rx));
  return locked && away && empty;
}
