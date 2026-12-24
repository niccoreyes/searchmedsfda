import { toFhir } from './fhir/map';
import type { Prescription } from './prescription';
import { store } from './store/store';

/** Returns what is missing, or saves and returns nothing. */
export function missingForSave(rx: Prescription): string | undefined {
  if (!rx.patientName.trim()) return 'Enter the patient’s name before saving.';
  if (!rx.items.length) return 'Add at least one medicine before saving.';
  return undefined;
}

export const savePrescription = (rx: Prescription) => store.save(toFhir(rx));
