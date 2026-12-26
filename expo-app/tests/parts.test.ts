import { toFhir } from '../src/fhir/map';
import { blankPrescription, type PrescriptionItem } from '../src/prescription';
import { sigsIn } from '../src/sig/earlier';
import { dosedByPatient, nextParts } from '../src/sig/parts';
import { quantityFor } from '../src/sig/quantity';

const drug = (form: string, strength = '500 mg', generic = 'Medicine') => ({ generic, strength, form });
const TABLET = drug('Tablet');
const titles = (sig: string, medicine = TABLET) => nextParts(sig, medicine).rows.map(({ choices }) => choices.map(({ title }) => title));
const texts = (sig: string, medicine = TABLET) => nextParts(sig, medicine).rows.flatMap(({ choices }) => choices.map(({ text }) => text));

test.each([
  ['Tablet', '500 mg', ['1 tablet', '2 tablets', 'Half a tablet']],
  ['Uncoated Tablet', '500 mg', ['1 tablet', '2 tablets', 'Half a tablet']],
  ['Film-Coated Tablet', '500 mg', ['1 tablet', '2 tablets']],
  ['Film - Coated Tablet', '500 mg', ['1 tablet', '2 tablets']],
  ['Extended Tablet', '500 mg', ['1 tablet', '2 tablets']],
  ['Tablet for Oral Suspension', '500 mg', ['1 tablet', '2 tablets']],
  ['Soft Gelatin Capsule (For Vaginbal Use)', '500 mg', ['1 capsule into the vagina', '2 capsules into the vagina']],
  ['Extended-Release Tablet', '500 mg', ['1 tablet', '2 tablets']],
  ['Capsule', '500 mg', ['1 capsule', '2 capsules']],
  ['Soft Gel Capsule', '500 mg', ['1 capsule', '2 capsules']],
  ['Vaginal Tablet', '100 mg', ['1 tablet into the vagina', '2 tablets into the vagina']],
  ['Sublingual Tablet', '5 mg', ['1 tablet under the tongue', '2 tablets under the tongue']],
  ['Rectal Suppository', '10 mg', ['1 suppository into the rectum']],
  ['Suppository', '10 mg', ['1 suppository']],
  ['Topical Cream', '1%', ['Apply a thin layer to the affected area']],
  ['Ophthalmic Solution (Eye Drops)', '0.3%', ['1 drop', '2 drops']],
  ['Metered Dose Inhaler', '100 mcg/dose', ['1 puff', '2 puffs']],
  ['Dry Powder for Inhalation', '100 mcg', ['1 inhalation', '2 inhalations']],
  ['Nasal Spray', '50 mcg', ['1 spray in each nostril', '2 sprays in each nostril']],
  ['Solution for Nebulization', '1 mg/mL', ['1 nebule by nebulizer']],
  ['Transdermal Patch', '25 mcg/hr', ['1 patch to the skin']],
])('%s starts with an amount', (form, strength, amounts) => {
  expect(titles('', drug(form, strength))).toEqual([amounts]);
});

test.each([
  '', 'None', 'Shampoo', 'Shower Gel', 'Cervical Gel', 'Transdermal Gel', 'Inhaler', 'Liniment/Inhaler (Lavender Scent)', 'Freeze-Dried Tablet for Suspension (Intranasal/Oral)', 'Feed Premix Granules', 'Vaginal Cream', 'Ophthalmic Ointment', 'Oral Gel', 'Throat Spray Solution', 'Powder for Inhalation in Hard Capsule', 'Dry Powder for Inhalation in Capsule',
  'Solution for IV Infusion', 'Medical Gas', 'Solution', 'Tablet + Cream', 'Syrup', 'Syrup (Oral Drops)', 'Solution for Injection (SC)',
])('"%s" gets no amount', (form) => {
  expect(titles('', drug(form, ''))).toEqual([]);
});

test('a dose that belongs to one patient is typed, and only its unit is offered', () => {
  const syrup = drug('Syrup', '250 mg/5 mL');
  expect(nextParts('', syrup)).toEqual({ rows: [], note: 'Type the amount in mL first.' });
  expect(texts('7.5', syrup)).toEqual(['7.5 mL']);
  expect(texts('7.5 m', syrup)).toEqual(['7.5 mL']);
  expect(texts('0.6', drug('Syrup (Oral Drops)', '100 mg/mL'))).toEqual(['0.6 mL']);
  const insulin = drug('Solution for Injection (SC)', '100 IU/mL', 'Insulin glargine');
  expect(nextParts('', insulin).note).toBe('Type the number of units first.');
  expect(texts('10', insulin)).toEqual(['10 units']);
  expect(titles('10 units', insulin)).toEqual([['once a day', 'twice a day', 'at bedtime', 'before each meal']]);
  expect([syrup, insulin, drug('Solution for Injection (IM)')].every(dosedByPatient)).toBe(true);
  // The register does not always say that it is injected.
  for (const form of ['Solution', 'Suspension', 'Powder', '']) expect(dosedByPatient(drug(form, '100 IU/mL', 'Insulin glargine'))).toBe(true);
  expect(nextParts('', drug('Suspension', '100 IU/mL', 'Insulin isophane')).note).toBe('Type the number of units first.');
  expect(dosedByPatient(TABLET)).toBe(false);
});

test('parts follow one another', () => {
  expect(titles('1 tablet')).toEqual([['once a day', 'twice a day', 'three times a day', 'four times a day', 'at bedtime']]);
  expect(titles('1 tablet twice a day')).toEqual([['before meals', 'after meals', 'as needed'], ['for 3 days', 'for 5 days', 'for 7 days', 'for 14 days', 'for 30 days']]);
  expect(titles('1 tablet once a day')[0]).toEqual(['in the morning', 'before breakfast', 'after breakfast', 'at bedtime', 'as needed']);
  expect(titles('1 tablet twice a day after meals')[0]).toEqual(['as needed']);
  expect(titles('1 tablet twice a day after meals as needed')).toEqual([['for 3 days', 'for 5 days', 'for 7 days', 'for 14 days', 'for 30 days']]);
  expect(titles('1 tablet once a week')).toEqual([['as needed'], ['for 4 weeks', 'for 12 weeks']]);
  expect(titles('1 tablet twice a day for 7 days')).toEqual([]);
  expect(titles('1 drop', drug('Ophthalmic Solution', '0.3%'))).toEqual([['in the right eye', 'in the left eye', 'in both eyes']]);
  expect(titles('1 drop', drug('Otic Solution', '0.3%'))).toEqual([['in the right ear', 'in the left ear', 'in both ears']]);
  expect(titles('1 patch to the skin', drug('Transdermal Patch'))).toEqual([['once a day', 'every 3 days', 'once a week']]);
});

test('methotrexate is only ever offered once a week', () => {
  const methotrexate = drug('Tablet', '2.5 mg', 'Methotrexate');
  expect(titles('4 tablets', methotrexate)).toEqual([['once a week']]);
  for (const sig of ['4 tablets on', '4 tablets t', '4 tablets at b', '4 tablets ever', '4 tabs onc', '4 tabs twi', '4 tabs ever']) {
    expect(texts(sig, methotrexate).filter((text) => !text.endsWith('once a week'))).toEqual([]);
  }
  expect(titles('4 tablets once a week', methotrexate)).toEqual([['for 4 weeks', 'for 12 weeks']]);
});

test('typing narrows the chips', () => {
  expect(texts('1')).toEqual(['1 tablet']);
  expect(texts('3 ')).toEqual(['3 tablets']);
  expect(texts('1/2')).toEqual(['1/2 tablet']);
  expect(texts('1-2')).toEqual(['1-2 tablets']);
  expect(texts('500')).toEqual([]);
  expect(texts('0')).toEqual([]);
  expect(texts('0.5', drug('Capsule'))).toEqual([]);
  expect(texts('TAKE 1 TAB')).toEqual(['TAKE 1 TABlet']);
  expect(texts('1 tablet tw')).toEqual(['1 tablet twice a day', '1 tablet twice a week']);
  expect(texts('1 tablet every')).toContain('1 tablet every 8 hours');
  expect(texts('1 tablet twice a day for 10')).toEqual(['1 tablet twice a day for 10 days', '1 tablet twice a day for 10 weeks', '1 tablet twice a day for 10 months']);
  expect(texts('1 tablet twice a day for 1')).toEqual(['1 tablet twice a day for 14 days', '1 tablet twice a day for 1 day', '1 tablet twice a day for 1 week', '1 tablet twice a day for 1 month']);
  // After words of the doctor's own.
  expect(texts('Dissolve in water, then drink twi')).toEqual(['Dissolve in water, then drink twice a day', 'Dissolve in water, then drink twice a week']);
  // Typed by hand, without a form.
  expect(titles('1 tablet', drug('', ''))).toHaveLength(1);
});

test.each(['1 tab bid', 'bid', 'od', '1 tablet od', '1 tablet bid pc', 'sa umaga', '1 tabletx', 'as directed', '1 tablet twice a day for 7 days then stop'])('“%s” is left to SNOMED CT or to the doctor', (sig) => {
  expect(texts(sig)).toEqual([]);
});

const FORMS = ['Tablet', 'Capsule', 'Vaginal Tablet', 'Sublingual Tablet', 'Suppository', 'Topical Cream', 'Ophthalmic Solution', 'Otic Solution', 'Metered Dose Inhaler', 'Nasal Spray', 'Solution for Nebulization', 'Transdermal Patch', 'Syrup', 'Lozenge', ''];
test('a chip only ever adds to what was typed, at every letter', () => {
  const sigs = ['take 1 TABLET Twice a day After meals for 14 days', '1 drop in the right eye every 6 hours as needed', '5  mL, three times a day', 'apply a thin layer to the affected area at bedtime', '½ tablet daily'];
  for (const form of FORMS) for (const sig of sigs) for (let i = 1; i <= sig.length; i++) for (const text of texts(sig.slice(0, i), drug(form))) {
    expect(text.startsWith(sig.slice(0, i))).toBe(true);
    expect(text.length).toBeGreaterThan(i);
  }
});

/** Every sig that chips alone can build. */
function build(medicine: typeof TABLET, sig: string): string[] {
  const next = texts(sig, medicine);
  return [sig, ...next.flatMap((text) => build(medicine, text))];
}
test.each([
  ['Tablet', '500 mg', ''], ['Capsule', '500 mg', ''], ['Vaginal Tablet', '100 mg', ''], ['Suppository', '10 mg', ''], ['Sublingual Tablet', '5 mg', ''], ['Lozenge', '2 mg', ''],
  ['Solution for Nebulization', '1 mg/mL', ''], ['Transdermal Patch', '25 mcg/hr', ''], ['Syrup', '250 mg/5 mL', '5 mL'], ['Syrup (Oral Drops)', '100 mg/mL', '0.6 mL'],
  ['Ophthalmic Solution (Drops)', '0.3%', ''], ['Metered Dose Inhaler', '100 mcg/dose', ''], ['Nasal Spray', '50 mcg/actuation', ''],
])('every sig built for %s with a length gets a quantity', (form, strength, start) => {
  const medicine = drug(form, strength);
  const complete = build(medicine, start).filter((sig) => / for \d/.test(sig));
  expect(complete.length).toBeGreaterThan(5);
  expect(complete.filter((words) => quantityFor({ words, strength, form }).length !== 1)).toEqual([]);
});

const line = (sig: string, item: Partial<PrescriptionItem> = {}): PrescriptionItem => ({ key: Math.random().toString(), reg: '', generic: 'Amlodipine', brand: '', strength: '5 mg', form: 'Tablet', quantity: '', sig, ...item });
const saved = (day: number, ...items: PrescriptionItem[]) => toFhir({ ...blankPrescription(() => Math.random().toString()), items }, `2026-12-0${day}T00:00:00Z`).requests;

test('earlier sigs are for the same medicine, strength and form, most used first', () => {
  const sigs = sigsIn([
    ...saved(1, line('1 tablet once a day')),
    ...saved(2, line('1 tablet  Once a day')),
    ...saved(3, line('1 tablet at bedtime')),
    ...saved(4, line('Half a tablet once a day')),
    ...saved(5, line('2 tablets once a day')),
    ...saved(6, line('1 tablet twice a day', { strength: '10 mg' }), line(''), line('x'.repeat(121))),
    ...saved(7, line('5 mL twice a day', { form: 'Syrup' }), line('1 tablet daily', { strength: '' }), line('10 units', { generic: 'Insulin glargine', form: 'Solution for Injection' })),
  ]);
  expect([...sigs]).toEqual([
    ['amlodipine\n5 mg\ntablet', ['1 tablet  Once a day', '2 tablets once a day', 'Half a tablet once a day']],
    ['amlodipine\n10 mg\ntablet', ['1 tablet twice a day']],
  ]);
});

test('of earlier methotrexate sigs only the weekly ones are offered', () => {
  const weekly = ['4 tablets once a week', '4 tablets weekly for 4 weeks', 'Take 4 tablets by mouth once a week on Monday'];
  const written = [...weekly, '1 tablet at bedtime, review weekly', '1 tablet, review weekly', '1 tablet once a week and at bedtime', '1 tablet once a day', '1 tablet daily', '4 tablets', '1 tablet twice weekly', '1 tablet three times weekly', '1 tab OD, review weekly', '1 tablet bid weekly', 'as directed'];
  for (const name of [{ generic: 'Methotrexate' }, { generic: '', brand: 'Methotrexate Example' }]) {
    const sigs = sigsIn(written.flatMap((sig) => saved(1, line(sig, { ...name, strength: '2.5 mg' }))));
    expect([...sigs.values()].flat().toSorted()).toEqual(weekly);
  }
});
