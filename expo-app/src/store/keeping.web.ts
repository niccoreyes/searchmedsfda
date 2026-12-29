import { today } from '../dates';
import { draftTrouble, form, noticeOtherWrite, readKept, refreshDate, restoreDraft } from '../form';
import { newId } from '../ids';
import { describeImport, newWebDraft } from '../legacy/importWebDraft.web';
import { blankPrescription, hasPatient } from '../prescription';
import { leaveRecord, startRecord } from '../smart/connection';
import { dismissQuestion } from '../ui/ConfirmSheet.web';
import { hideSnackbar, showSnackbar } from '../ui/Snackbar';
import { toKept } from './keptForm';
import { awayPart, fateOf, same } from './patientPart';
import { remindOfUnfinished } from './reminder';
import { store } from './store.web';
import * as vault from './vault.web';
import { waitingForms } from './waiting';

export * from './waiting';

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

/** Messages, their Undo and open questions can name a patient too. */
function clearMessages() {
  hideSnackbar();
  dismissQuestion();
  waitingForms.set([]);
  leaveRecord();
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
  // Another tab may have saved or printed the same form.
  const left = distinct.map(({ rx }) => found.find((twin) => twin.rx.done && same(twin.rx, rx))?.rx ?? rx);
  const fates = left.map(fateOf);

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
    const kept = left.filter((_, i) => fates[i] !== 'drop');
    if (kept.length) await vault.putFormsAway(kept.map((rx) => toKept(awayPart(rx))));
    if (fates.includes('remind')) remindOfUnfinished();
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
  if (state !== 'none' || !fates.includes('remind')) return;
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

/** One short line saying how long the form is kept. */
export const useKeepingNote = () =>
  vault.vaultState.use((state) =>
    state === 'none'
      ? 'Kept in this browser. After 12 hours without changes, the patient and medicines are cleared.'
      : 'Kept in this browser. After 15 minutes without use, the patient and medicines are locked away.',
  );
