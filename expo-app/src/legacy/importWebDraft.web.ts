import { newId } from '../ids';
import type { Prescription } from '../prescription';
import { LEGACY_KEYS, readWebDraft } from './readWebDraft';

const DONE = 'rx-expo-imported';

/** Tells one saved draft from another without keeping a second copy of it. */
function fingerprint(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 33) ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}-${hash.toString(36)}`;
}

/**
 * What the earlier web app keeps in this browser, unless it was seen before. It can still save there
 * later, from a tab that was left open. Its own copy stays as it is. Call `seen` once it is dealt with.
 */
export function newWebDraft(): { rx: Prescription; seen: () => void; unsure: boolean } | undefined {
  const draft = localStorage.getItem(LEGACY_KEYS.draft);
  const signature = localStorage.getItem(LEGACY_KEYS.signature);
  const mark = fingerprint(`${draft}\n${signature}`);
  const done = localStorage.getItem(DONE);
  if (done === mark) return undefined;
  const rx = readWebDraft(draft, signature, newId);
  // The first version only noted that a draft had come over, not which one.
  return rx && { rx, seen: () => localStorage.setItem(DONE, mark), unsure: done === '1' };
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
