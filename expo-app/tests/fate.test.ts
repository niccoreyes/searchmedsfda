import { blankPrescription, isDone, type Prescription } from '../src/prescription';
import { awayPart, fateOf } from '../src/store/patientPart';

const items = [{ key: 'k', reg: '', generic: 'Zinc oxide', brand: '', strength: '', form: '', quantity: '', sig: '' }];
const tests = [{ key: 't', test: 'cbc', name: 'CBC', codes: [], preparation: '', optional: false }];
const typed = '3f0a1c52-6b1e-4c1d-9a55-0123456789ab';
const chart = '3f0a1c52-6b1e-8c1d-9a55-0123456789ab';
const form = (changes: Partial<Prescription>): Prescription => ({ ...blankPrescription(() => typed), patientName: 'Maria Santos', ...changes });

test.each<[string, Partial<Prescription>, string]>([
  ['medicines, nothing done with them', { items }, 'remind'],
  ['saved or sent', { items, done: { filed: true } }, 'drop'],
  ['printed', { items, done: { pages: ['rx'] } }, 'quiet'],
  ['only one of two pages printed', { items, tests, done: { pages: ['rx'] } }, 'remind'],
  ['both pages printed', { items, tests, done: { pages: ['rx', 'labs'] } }, 'quiet'],
  ['a patient of the record and nothing written', { patientId: chart }, 'drop'],
  ['a patient of the record and an empty line', { patientId: chart, items: [{ ...items[0]!, generic: '' }] }, 'drop'],
  ['a patient of the record with notes', { patientId: chart, notes: 'Rest.' }, 'remind'],
  ['a patient typed by hand', {}, 'remind'],
])('%s: %#', (_, changes, fate) => {
  const rx = form(changes);
  expect(fateOf(rx)).toBe(fate);
  expect(awayPart(rx).quiet).toBe(fate === 'quiet' ? true : undefined);
});

test('the next form does not take over that the last one is finished', () => {
  const next = blankPrescription(() => 'next', form({ items, done: { filed: true } }));
  expect(isDone(next)).toBe(false);
  expect(next).not.toHaveProperty('done');
});
