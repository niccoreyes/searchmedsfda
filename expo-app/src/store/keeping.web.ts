import { today } from '../dates';
import { draftTrouble, form, noticeOtherWrite, readKept, refreshDate, restoreDraft, useForm } from '../form';
import { newId } from '../ids';
import { describeImport, newWebDraft } from '../legacy/importWebDraft.web';
import { observable } from '../observable';
import { blankPrescription, hasPatient, type Prescription } from '../prescription';
import { withDay } from '../rxDate';
import { leaveRecord, startRecord } from '../smart/connection.web';
import { dismissQuestion } from '../ui/ConfirmSheet.web';
import { hideSnackbar, showSnackbar } from '../ui/Snackbar';
import { store } from './store.web';
import * as vault from './vault.web';

/** Without use for this long, the app locks. */
const IDLE = 15 * 60_000;
/** Without a passphrase, the patient of a form unchanged for this long is cleared. */
const STALE = 12 * 60 * 60_000;
const CHECK_EVERY = 15_000;

/** When any tab was last used, so that a forgotten tab never locks the one in use. */
const USED = 'rx-expo-used';
let usedHere = 0;

function lastUse(): number {
  try {
    return Math.max(usedHere, Number(localStorage.getItem(USED)));
  } catch {
    return usedHere;
  }
}
const idle = () => Date.now() - lastUse() >= IDLE;

function onUse() {
  // The first touch after a long pause can come before the timer has noticed the pause.
  checkIdle();
  if (Date.now() - usedHere < CHECK_EVERY) return;
  usedHere = Date.now();
  try {
    localStorage.setItem(USED, String(usedHere));
  } catch {
    // Then each tab counts only its own use.
  }
}

/** The part of a form that is about a patient. The rest is the prescriber's own. */
type PatientPart = Pick<
  Prescription,
  'id' | 'patientId' | 'patientName' | 'patientAge' | 'patientSex' | 'patientAddress' | 'items' | 'notes' | 'tests' | 'testNotes' | 'printPreparation' | 'date' | 'datePicked' | 'notesFrom'
> & {
  /** The day the form is of. An earlier version wrote the day it was put away, and no `datePicked`. */
  day: string;
};

function patientPart(rx: Prescription): PatientPart {
  const { id, patientId, patientName, patientAge, patientSex, patientAddress, items, notes, date, day = today(), datePicked = false, notesFrom } = rx;
  // A form kept by an earlier version has no lab request.
  const { tests = [], testNotes = '', printPreparation = false } = rx as Partial<Prescription>;
  return { id, patientId, patientName, patientAge, patientSex, patientAddress, items, notes, tests, testNotes, printPreparation, date, day, datePicked, ...(notesFrom && { notesFrom }) };
}

/** Messages, their Undo and open questions can name a patient too. */
function clearMessages() {
  hideSnackbar();
  dismissQuestion();
  waitingForms.set([]);
  leaveRecord();
}

/** Two tabs showing the same form put it away twice, and each may have moved it on to a later day, which gives it a new id and date. */
const same = (a: Prescription | PatientPart, b: Prescription | PatientPart) => content(a) === content(b);
function content(rx: Prescription | PatientPart): string {
  const { id, date, day, datePicked, notesFrom, items, tests, ...rest } = patientPart(rx as Prescription);
  const bare = (lines: { key: string }[]) => lines.map((line) => ({ ...line, key: '' }));
  return JSON.stringify({ ...rest, items: bare(items), tests: bare(tests) });
}

/**
 * Takes the patient out of the form on screen and out of the copy in localStorage: into the
 * encrypted store, or away once it is stale and there is no passphrase. If that fails, all stays.
 * `alsoKept` is false when another tab was locked, because that tab sees to the kept copy.
 */
async function putPatientAway(alsoKept: boolean) {
  // A form left on screen overnight moves on first: a change halfway would look like typing.
  refreshDate();
  const shown = form.own();
  const kept = await readKept().catch(() => undefined);
  const found = [...(kept && alsoKept ? [kept] : []), { rx: shown, changed: form.lastChange() }].filter(({ rx }) => hasPatient(rx));
  if (!found.length) return;
  const distinct = found.filter(({ rx }, i) => !found.slice(0, i).some((earlier) => same(earlier.rx, rx)));

  let state = vault.vaultState.get();
  try {
    state = await vault.refresh();
  } catch (error) {
    // There may be a passphrase after all, so nothing is cleared.
    if (vault.savedBefore.get()) throw error;
  }
  if (state === 'none') {
    if (found.some(({ changed }) => Date.now() - changed < STALE)) return;
  } else {
    await vault.putFormsAway(distinct.map(({ rx }) => patientPart(rx)));
  }

  const now = await readKept().catch(() => undefined);
  let prescriber = shown;
  if (now && distinct.some(({ rx }) => same(rx, now.rx))) {
    prescriber = { ...blankPrescription(newId, now.rx), date: today() };
    await store.writeDraft({ rx: prescriber, changed: Date.now() });
  }
  // Someone started typing meanwhile: that stays, and is put away next time.
  if (form.own() !== shown) return;
  form.clearPatient(prescriber);
  document.getElementById('rx-print')?.remove();
  clearMessages();
  if (state !== 'none') return;
  // This happens when nobody is at the app, so the message stays until someone has read it.
  showSnackbar({ text: 'The patient and medicines of the unfinished form were cleared after 12 hours without changes.', stays: true, action: { title: 'OK', onPress: () => {} } });
}

let puttingAway: Promise<void> | undefined;
let failed = false;
function putAway(alsoKept: boolean): Promise<void> {
  puttingAway ??= putPatientAway(alsoKept)
    .then(() => void (failed = false))
    .catch((error: Error) => {
      if (!failed) showSnackbar({ text: `The unfinished form could not be locked away and is still readable in this browser. ${error.message}`, tone: 'danger', stays: true, action: { title: 'OK', onPress: () => {} } });
      failed = true;
    })
    .finally(() => (puttingAway = undefined));
  return puttingAway;
}

function checkIdle() {
  if (!idle()) return;
  leaveRecord();
  if (vault.vaultState.get() === 'unlocked') {
    vault.lock();
    clearMessages();
  }
  void putAway(true);
}

/** The Lock button. */
export async function lockNow() {
  vault.lock();
  clearMessages();
  await putAway(true);
}

interface WaitingForm {
  keys: IDBValidKey[];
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

/** Brings the unfinished form back when the app opens, and watches over it from then on. */
export async function openForm() {
  // Left open or closed for a while: nobody should find a patient on screen.
  if (idle()) await putAway(true);
  try {
    if (await restoreDraft()) offerEarlier();
    else bringOver();
  } catch {
    draftTrouble.set('failed');
  }
  vault.followOtherTabs(() => {
    clearMessages();
    void putAway(false);
  });
  onUse();
  for (const event of ['pointerdown', 'keydown', 'wheel', 'touchmove']) addEventListener(event, onUse, { capture: true, passive: true });
  document.addEventListener('visibilitychange', checkIdle);
  addEventListener('pageshow', ({ persisted }) => persisted && noticeOtherWrite().catch(() => {}));
  setInterval(checkIdle, CHECK_EVERY);
  await vault.refresh().catch(() => {});
  await startRecord();
}

/** The form of the earlier web app, when there is none here yet. */
function bringOver() {
  const earlier = newWebDraft();
  if (!earlier) return;
  form.replace(earlier.rx);
  earlier.seen();
  showSnackbar({ text: describeImport(earlier.rx), tone: 'success', stays: true, action: { title: 'Show', onPress: () => (location.hash = 'rx') } });
}

/** A draft saved in the earlier app after the first one came over. The form here stays until the doctor asks for it. */
function offerEarlier() {
  const earlier = newWebDraft();
  if (!earlier) return;
  const { rx, seen, unsure } = earlier;
  const shown = form.own();
  // Most likely the draft that came over before.
  if (unsure && (!hasPatient(rx) || rx.patientName.trim() === shown.patientName.trim())) return seen();
  // No name: the message can stand on a screen that someone else sees.
  showSnackbar({
    text: 'The earlier Rx Builder has a saved draft that is not shown here.',
    stays: true,
    action: {
      title: 'Bring over',
      onPress: () => {
        const mine = form.own();
        form.replace({ ...rx, signature: rx.signature ?? mine.signature });
        seen();
        showSnackbar({ text: describeImport(rx), tone: 'success', action: { title: 'Undo', onPress: () => form.replace(mine) } });
      },
    },
    onClose: seen,
  });
}

/** Nothing is left on screen because the form was locked away. What is printed then would be a signed, empty page. */
export const isLockedAway = () => vault.vaultState.get() === 'locked' && vault.vaultInfo.get().forms > 0 && !hasPatient(form.get()) && !form.get().demo;
export function useLockedAway(): boolean {
  const locked = vault.vaultState.use((state) => state === 'locked');
  const away = vault.vaultInfo.use(({ forms }) => forms > 0);
  const empty = useForm((rx) => !rx.demo && !hasPatient(rx));
  return locked && away && empty;
}

/** One short line saying how long the form is kept. */
export const useKeepingNote = () =>
  vault.vaultState.use((state) =>
    state === 'none'
      ? 'Kept in this browser. After 12 hours without changes, the patient and medicines are cleared.'
      : 'Kept in this browser. After 15 minutes without use, the patient and medicines are locked away.',
  );
