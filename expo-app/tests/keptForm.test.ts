import type { Bundle } from 'fhir/r4';

import { blankPrescription, type Prescription } from '../src/prescription';
import { fromKept, toKept } from '../src/store/keptForm';
import { patientPart, quietPart } from '../src/store/patientPart';

let n = 0;
const newId = () => `3f0a1c52-6b1e-4c1d-9a55-${String(++n).padStart(12, '0')}`;
const item = (changes = {}) => ({ key: newId(), reg: '', generic: 'Zinc oxide', brand: '', strength: '', form: '', quantity: '', sig: '', ...changes });
const lab = (changes = {}) => ({ key: newId(), test: 'cbc', name: 'CBC', codes: [{ code: '58410-2', name: 'CBC panel' }], preparation: '', optional: false, ...changes });
const form = (changes: Partial<Prescription>): Prescription => ({ ...blankPrescription(newId), day: '2026-12-29', patientName: 'Maria Santos', doctorName: 'Local Example', ...changes });

test.each<[string, Partial<Prescription>]>([
  ['only a name', {}],
  ['no name', { patientName: '', notes: 'Rest.' }],
  ['all of a patient', { patientAge: '6 months', patientSex: 'female', patientAddress: '12 Example Street' }],
  ['medicines in their order', { items: [item({ reg: 'DR-1', brand: 'B', strength: '500 mg', form: 'Capsule', quantity: '30 tablets', sig: '1 daily' }), item({ quantity: 'one  bottle' }), item({ quantity: '007' })], notes: ' Rest. ' }],
  ['an empty line', { items: [item({ generic: '' })] }],
  ['tests', { tests: [lab({ preparation: 'Fast.', optional: true }), lab({ test: '', name: 'Na, K', codes: [{ code: '2951-2', name: 'Na' }, { code: '2823-3', name: 'K' }] }), lab({ test: '', codes: [], name: '' })], testNotes: 'Soon.', printPreparation: true }],
  ['a test still to be settled', { tests: [lab({ unsure: true }), lab({ unsure: false })] }],
  ['both', { items: [item()], tests: [lab()], notes: 'a', testNotes: 'b' }],
  ['notes without lines', { notes: 'a', testNotes: 'b', printPreparation: true }],
  ['a picked date and copied notes', { date: '2030-01-31', datePicked: true, notes: 'a', notesFrom: { notes: '2026-01-05', testNotes: '2026-01-06' } }],
  ['no date', { date: '' }],
  ['a vaccine, a device and what the doctor said they are', { items: [item({ generic: 'MMR' }), item({ generic: 'Glucometer' }), item({ generic: 'hepa B', kind: 'vaccine' }), item({ generic: 'MMR', kind: 'medicine' })], followUp: '2027-01-12' }],
  ['a day to come back and nothing else', { followUp: '2027-01-12' }],
])('a form with %s is kept as FHIR and comes back the same', (_, changes) => {
  for (const part of [patientPart(form(changes)), quietPart(form(changes))]) {
    const kept = JSON.parse(JSON.stringify(toKept(part))) as Bundle;
    expect(kept.resourceType).toBe('Bundle');
    expect(fromKept(kept)).toEqual(part);
    const resources = kept.entry!.map(({ resource }) => resource as { resourceType: string; status?: string });
    expect(resources.map(({ resourceType }) => resourceType)).toEqual(['Patient', 'RequestGroup', ...part.items.map(() => 'MedicationRequest'), ...part.tests.map(() => 'ServiceRequest')]);
    expect(resources.slice(1).every(({ status }) => status === 'draft')).toBe(true);
    // The prescriber is no part of it, and FHIR has no empty text or object.
    expect(JSON.stringify(kept)).not.toMatch(/Local Example|contained|requester|:""|\{\}/);
  }
});

test('what FHIR would change is kept as it was written, and so are the forms of earlier versions', () => {
  const part = patientPart(form({ items: [item({ note: 'something new' })] }));
  expect(toKept(part)).toBe(part);
  expect(fromKept(part)).toBe(part);
});
