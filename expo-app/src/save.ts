import { toFhir } from './fhir/map';
import type { Prescription } from './prescription';
import { store } from './store/store';

export const savePrescription = (rx: Prescription) => store.save(toFhir(rx));

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** "2 medicines and 1 lab test", leaving out what there is none of. */
export const contentsOf = ({ items, tests }: Prescription) =>
  [items.length && count(items.length, 'medicine'), tests.length && count(tests.length, 'lab test')].filter(Boolean).join(' and ');
