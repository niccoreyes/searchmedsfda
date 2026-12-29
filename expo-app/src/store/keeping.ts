import { AppState } from 'react-native';

import { form, refreshDate, restoreDraft } from '../form';
import { onUse } from '../inUse';
import { newId } from '../ids';
import { blankPrescription, hasPatient } from '../prescription';
import { clearExports } from '../rx-page/output';
import { clearPhotos } from '../signature/photos';
import { leaveRecord, startRecord } from '../smart/connection';
import { dismissQuestion } from '../ui/ConfirmSheet';
import { hideSnackbar, showSnackbar } from '../ui/Snackbar';
import { device } from './device';
import { toKept } from './keptForm';
import { awayPart, fateOf } from './patientPart';
import { remindOfUnfinished } from './reminder';
import { putDraftAway, store } from './store';
import * as vault from './vault';
import { waitingForms } from './waiting';

export * from './waiting';

/** Without use for this long, the app locks. Time in the background counts. */
const IDLE = 15 * 60_000;
const CHECK_EVERY = 15_000;

let used = Date.now();
const idle = () => Date.now() - used >= IDLE;

function noteUse() {
  // The first touch after a long pause can come before the timer has noticed the pause.
  checkIdle();
  used = Date.now();
}

/** Messages, their Undo, open questions and pages made to be shared can name a patient too. */
function clearTraces(): Promise<void> {
  hideSnackbar();
  const closed = dismissQuestion();
  waitingForms.set([]);
  leaveRecord();
  clearExports();
  clearPhotos();
  return closed;
}

/** Takes the patient off the screen and into a sealed form. Without a lock, or if that fails, all stays. */
async function putPatientAway() {
  refreshDate();
  const shown = form.own();
  if (!hasPatient(shown) || (await vault.refresh()) === 'none') return;
  const fate = fateOf(shown);
  if (fate !== 'drop') await vault.putFormsAway([toKept(awayPart(shown))]);
  if (fate === 'remind') remindOfUnfinished();
  // Someone started typing meanwhile: that stays, and is put away next time.
  if (form.own() !== shown) return;
  form.clearPatient();
  await store.writeDraft({ rx: blankPrescription(newId, shown), changed: Date.now() });
}

let puttingAway: Promise<void> | undefined;
let failed = false;
function putAway(): Promise<void> {
  puttingAway ??= putPatientAway()
    .then(() => void (failed = false))
    .catch((error: Error) => {
      if (!failed) showSnackbar({ text: `The unfinished form could not be locked away. ${error.message}`, tone: 'danger', stays: true, action: { title: 'OK', onPress: () => {} } });
      failed = true;
    })
    .finally(() => (puttingAway = undefined));
  return puttingAway;
}

/** The Lock button, and 15 minutes without use. */
export async function lockNow() {
  // The app's own sheet can only go once nothing of the system lies on it. Locking does not depend on that.
  await Promise.race([clearTraces(), new Promise((resolve) => setTimeout(resolve, 500))]);
  await Promise.all([vault.lock(), putAway()]);
}

function checkIdle(): Promise<void> | undefined {
  if (!idle()) return undefined;
  // Without a lock nothing was ever saved here, and only the record is left.
  if (vault.vaultState.get() === 'none') return void leaveRecord();
  return lockNow();
}

/** With a lock, the app starts locked, and the patient of the unfinished form waits behind it. */
export async function openForm(): Promise<void> {
  clearExports();
  clearPhotos();
  // First of all: whatever goes wrong here, the app must keep its place and be seen again.
  onUse(noteUse);
  AppState.addEventListener('change', (state) => {
    if (state !== 'active') return;
    void Promise.resolve(checkIdle()).finally(() => device.uncover().catch(() => {}));
  });
  setInterval(checkIdle, CHECK_EVERY);
  device.uncover().catch(() => {});
  if ((await vault.refresh()) !== 'none') await putDraftAway();
  await restoreDraft();
  await startRecord();
}

/** One short line saying how the form is kept. */
export const useKeepingNote = () =>
  vault.vaultState.use((state) =>
    state === 'none'
      ? 'This form is kept by itself. Save adds it to Saved.'
      : 'This form is kept by itself. After 15 minutes without use, the patient and medicines are locked away.',
  );
