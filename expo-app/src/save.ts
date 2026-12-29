import type { Patient } from 'fhir/r4';

import { fromLocalDate, today } from './dates';
import { fromFhir, groupOf, toFhir, type Request } from './fhir/map';
import { form, refreshDate } from './form';
import { countKinds } from './kinds';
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
  return form.finish(rx, { filed: true });
}

/** The patient's prescriptions, the one saved last first. */
export function prescriptions(patient: Patient, requests: Request[]): Prescription[] {
  const groups = new Map<string, Request[]>();
  const newestFirst = [...requests].sort((a, b) => (b.meta?.lastUpdated ?? '').localeCompare(a.meta?.lastUpdated ?? ''));
  for (const request of newestFirst) {
    const group = groupOf(request);
    groups.set(group, [...(groups.get(group) ?? []), request]);
  }
  return [...groups.values()].map((lines) => fromFhir({ patient, requests: lines }));
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** "2 medicines, 1 vaccine and 1 lab test", leaving out what there is none of. */
export function contentsOf({ items, tests }: Prescription): string {
  const all = [...countKinds(items), ...(tests.length ? [count(tests.length, 'lab test')] : [])];
  return all.length < 3 ? all.join(' and ') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
}
