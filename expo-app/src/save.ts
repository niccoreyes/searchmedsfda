import { fromLocalDate, today } from './dates';
import { toFhir } from './fhir/map';
import { form, refreshDate } from './form';
import type { Prescription } from './prescription';
import { store } from './store/store';

export const savePrescription = async (rx: Prescription) => {
  if (rx.demo) throw new Error('A demo form is never saved.');
  return store.save(toFhir(rx));
};

/** Saves the form and returns what was saved. It replaces a record of today, never one of an earlier day. */
export async function saveForm(): Promise<Prescription> {
  if (form.get().demo) throw new Error('A demo form is never saved.');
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
