import { fromLocalDate, today } from './dates';
import { toFhir } from './fhir/map';
import { form, refreshDate } from './form';
import type { Prescription } from './prescription';
import { store } from './store/store';

/** Returns what is missing, or saves and returns nothing. */
export function missingForSave(rx: Prescription): string | undefined {
  if (!rx.patientName.trim()) return 'Enter the patient’s name before saving.';
  if (!rx.items.length && !rx.tests.length) return 'Add at least one medicine or lab test before saving.';
  if (rx.items.some((item) => !item.generic.trim() && !item.brand.trim())) return 'Give every medicine a name before saving.';
  if (rx.tests.some((test) => !test.name.trim())) return 'Give every lab test a name before saving.';
  return undefined;
}

export const savePrescription = (rx: Prescription) => store.save(toFhir(rx));

/** Saves the form and returns what was saved. It replaces a record of today, never one of an earlier day. */
export async function saveForm(): Promise<Prescription> {
  refreshDate();
  const { id } = form.get();
  const saved = await store.lastSaved(id);
  if (saved !== undefined && fromLocalDate(new Date(saved)) !== today() && form.get().id === id) form.detach();
  const rx = form.get();
  await savePrescription(rx);
  return rx;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** "2 medicines and 1 lab test", leaving out what there is none of. */
export const contentsOf = ({ items, tests }: Prescription) =>
  [items.length && count(items.length, 'medicine'), tests.length && count(tests.length, 'lab test')].filter(Boolean).join(' and ');
