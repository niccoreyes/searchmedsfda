import { newId } from '../ids';
import type { Prescription } from '../prescription';
import { LEGACY_KEYS, readWebDraft } from './readWebDraft';

const DONE = 'rx-expo-imported';

/** What the earlier web app kept in this browser, the first time only. Its own copy stays as it is. */
export function importWebDraft(): Prescription | undefined {
  if (localStorage.getItem(DONE)) return undefined;
  const found = readWebDraft(localStorage.getItem(LEGACY_KEYS.draft), localStorage.getItem(LEGACY_KEYS.signature), newId);
  if (found) localStorage.setItem(DONE, '1');
  return found;
}

export function describeImport(rx: Prescription): string {
  const medicines = rx.items.length;
  const unfinished = rx.patientName.trim() || rx.patientAge || rx.patientAddress || rx.notes || medicines;
  const parts = [
    ...(rx.doctorName || rx.clinicName || rx.doctorLicence ? ['your details'] : []),
    ...(rx.signature ? ['your signature'] : []),
    ...(unfinished
      ? [`the unfinished prescription${rx.patientName.trim() && ` for ${rx.patientName.trim()}`}${medicines ? ` with ${medicines} ${medicines === 1 ? 'medicine' : 'medicines'}` : ''}`]
      : []),
  ];
  const last = parts.pop() ?? 'your form';
  return `Brought over from the earlier Rx Builder: ${parts.length ? `${parts.join(', ')} and ` : ''}${last}.`;
}
