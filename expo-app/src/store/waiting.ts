import type { Patient } from 'fhir/r4';

import { draftTrouble, flushDraft, form, readKept, useForm } from '../form';
import { observable } from '../observable';
import { hasPatient, type Prescription } from '../prescription';
import { withDay } from '../rxDate';
import { prescriptions } from '../save';
import { connection } from '../smart/held';
import { showSnackbar } from '../ui/Snackbar';
import { fromKept, toKept } from './keptForm';
import { fateOf, quietPart, same, type PatientPart } from './patientPart';
import { isReminding, stopReminding, useReminding } from './reminder';
import { store } from './store';
import * as vault from './vault';

/** Names a form put away, for `forgetForms`. */
type Key = Parameters<typeof vault.forgetForms>[0][number];

export interface WaitingForm {
  keys: Key[];
  part: PatientPart;
}
/** Forms put away and never saved, oldest first. They are listed under Saved, never while a prescription is written. */
export const waitingForms = observable<WaitingForm[]>([]);

/** Whether all of it is saved, to the patient's address and a date that was picked. Then the form was finished after all. */
async function isSaved(part: PatientPart, patients: Patient[]): Promise<boolean> {
  const patient = patients.find(({ id }) => id === part.patientId);
  if (!patient) return false;
  const saved = prescriptions(patient, await store.requestsFor(part.patientId));
  return saved.some((rx) => same(rx, part) && (!part.datePicked || rx.date === part.date));
}

async function look() {
  const found: WaitingForm[] = [];
  for (const { key, form: kept } of await vault.formsPutAway<Parameters<typeof fromKept>[0]>()) {
    const part = fromKept(kept);
    const twin = found.find((other) => same(other.part, part));
    if (twin) {
      twin.keys.push(key);
      if (part.quiet) twin.part = part;
    } else found.push({ keys: [key], part });
  }
  // What cannot be read counts as not saved.
  const patients = found.length ? await store.patients().then((all) => all.patients, () => []) : [];
  const saved = await Promise.all(found.map(({ part }) => isSaved(part, patients).catch(() => false)));
  const done = found.filter((_, at) => saved[at]);
  if (done.length) await vault.forgetForms(done.flatMap(({ keys }) => keys));
  // What is on screen now is not waiting any more.
  waitingForms.set(found.filter(({ part }, at) => !saved[at] && !same(part, form.own())));
  if (waitingForms.get().every(({ part }) => part.quiet)) stopReminding();
}

/** After unlocking: shows the form that was interrupted, unless there is other work on screen or in the health record. */
export async function bringFormsBack() {
  await look();
  const newest = waitingForms.get().findLast(({ part }) => !part.quiet);
  if (!newest || !isReminding() || hasPatient(form.own()) || connection.get() || draftTrouble.get() === 'other tab') return;
  await showAgain(newest);
  stopReminding();
  await look();
}

async function showAgain({ keys, part: { quiet, ...part } }: WaitingForm) {
  const { notesFrom, done, ...rest } = form.own();
  form.replace({ ...rest, ...withDay(part, part.day) });
  flushDraft();
  // The encrypted copy goes only once the form is kept again.
  const kept = await readKept().catch(() => undefined);
  if (kept && same(kept.rx, form.own())) await vault.forgetForms(keys);
}

/** Keeps a form that gives way to other work, without a word about it later. Without a lock there is no place for it. */
export async function setAside(rx: Prescription) {
  if (rx.demo || !hasPatient(rx) || fateOf(rx) === 'drop' || (await vault.refresh()) === 'none') return;
  await vault.putFormsAway([toKept(quietPart(rx))]);
  if (vault.vaultState.get() === 'unlocked') await look();
}

/** Trades the form on screen for one that is waiting, so that neither is lost. */
export async function showWaiting(waiting: WaitingForm): Promise<boolean> {
  if (draftTrouble.get() === 'other tab') {
    showSnackbar({ text: 'First choose which version to keep.', tone: 'danger' });
    return false;
  }
  const shown = form.own();
  if (hasPatient(shown) && fateOf(shown) !== 'drop') await vault.putFormsAway([toKept(quietPart(shown))]);
  await showAgain(waiting);
  await look();
  return true;
}

/** Resolves to the way back. That also works while the app is locked. */
export async function discardWaiting(forms: WaitingForm[]): Promise<() => Promise<void>> {
  await vault.forgetForms(forms.flatMap(({ keys }) => keys));
  await look();
  return async () => {
    await vault.putFormsAway(forms.map(({ part }) => toKept(part)));
    if (vault.vaultState.get() === 'unlocked') await look();
  };
}

/** Nothing is on screen while the app is locked, mostly because the form was locked away. What is printed then would be a signed, empty page. */
export const isLockedAway = () => vault.vaultState.get() === 'locked' && !hasPatient(form.get()) && !form.get().demo;
/** For the page: `away` can be unlocked there, and with `nothing` there is only an empty page with a signature. */
export function useLockedAway(): 'away' | 'nothing' | undefined {
  const locked = vault.vaultState.use((state) => state === 'locked');
  const away = vault.vaultInfo.use(({ forms }) => forms > 0);
  const empty = useForm((rx) => !rx.demo && !hasPatient(rx));
  const reminding = useReminding();
  return locked && empty ? (away && reminding ? 'away' : 'nothing') : undefined;
}
