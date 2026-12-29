import type { Dosage } from 'fhir/r4';

import { dosageFor, dosageInWords, dosageOf, hasData, meaningOf } from '../src/fhir/dosage';

const read = (sig: string, form = 'Tablet') => dosageOf(sig, 'Sample', form)!;

test.each<[string, string, string]>([
  ['1 tablet three times a day for 7 days', 'Tablet', '1 tablet, 3 times a day, for 7 days'],
  ['1 tab TID x 7 days', 'Tablet', '1 tablet, 3 times a day, for 7 days'],
  ['1 tablet every 8 hours as needed for pain', 'Tablet', '1 tablet, every 8 hours, as needed'],
  ['1 to 2 tablets every 4 to 6 hours as needed', 'Tablet', '1 to 2 tablets, every 4 to 6 hours, as needed'],
  ['1 capsule once a day by mouth', 'Capsule', '1 capsule, once a day, by mouth'],
  ['1 tablet once a week for 4 weeks', 'Tablet', '1 tablet, once a week, for 4 weeks'],
  ['1 tablet every other day', 'Tablet', '1 tablet, every 2 days'],
  ['1 tablet every Monday and Thursday', 'Tablet', '1 tablet, on Monday and Thursday'],
  ['1 tablet twice a day Monday to Friday', 'Tablet', '1 tablet, twice a day, on Monday, Tuesday, Wednesday, Thursday and Friday'],
  ['1 tablet once a week on Sunday', 'Tablet', '1 tablet, on Sunday'],
  ['1 tablet 3 times a week', 'Tablet', '1 tablet, 3 times a week'],
  ['1 tablet once a day on days 1 to 5', 'Tablet', '1 tablet, once a day, for 5 days'],
  ['1 tablet before breakfast and at dinner', 'Tablet', '1 tablet, twice a day, before breakfast and with dinner'],
  ['1 tablet before breakfast and dinner', 'Tablet', '1 tablet, twice a day, before breakfast and before dinner'],
  ['5 mL twice a day for 5 days', 'Syrup', '5 mL, twice a day, for 5 days'],
  ['500 mg twice a day', 'Tablet', '500 mg, twice a day'],
  ['1 drop in both eyes 4 times a day', 'Ophthalmic Solution', '1 drop, 4 times a day, in both eyes'],
  ['1 tablet as a single dose', 'Tablet', '1 tablet, as a single dose'],
  ['1 tablet every 6 hours, maximum 4 tablets a day', 'Tablet', '1 tablet, every 6 hours, at most 4 tablets a day'],
])('%j is also data', (sig, form, words) => {
  const dosage = read(sig, form);
  expect(dosage.text).toBe(sig);
  expect(dosageInWords(dosage)).toBe(words);
});

test('the data are those of FHIR', () => {
  expect(read('1 tablet three times a day for 7 days')).toEqual<Dosage>({
    text: '1 tablet three times a day for 7 days',
    timing: { repeat: { frequency: 3, period: 1, periodUnit: 'd', boundsDuration: { value: 7, unit: 'days', system: 'http://unitsofmeasure.org', code: 'd' } } },
    doseAndRate: [{ doseQuantity: { value: 1, unit: 'tablet' } }],
  });
});

test.each([
  '2 tablets now, then 1 tablet daily for 4 days',
  '1 tablet in the morning and 2 tablets at bedtime',
  'Take as directed',
  '1 tablet daily until the pain is gone',
  '1 tablet daily every other day',
  '1 tablet 3 times a day, up to 4 a day',
  'Apply thinly',
  '1/3 tablet daily',
  'something else entirely',
  '1 tablet 3 times a week food',
  '1 tablet 30 minutes before bedtime',
  '1 tablet once a day for up to 4 doses',
  '1 tablet once a day on days 2 to 5',
  '1 tablet every 6 to 4 hours',
  '1 tablet every 4 to 0 hours',
  '1 tablet 1.5 times a week',
])('%j has only its words', (sig) => expect(read(sig)).toEqual({ text: sig }));

test('no directions are no dosage', () => expect(dosageOf('  ', 'Sample', 'Tablet')).toBeUndefined());

test.each<[string, string, string]>([
  ['1 tablet once a day before breakfast', '1 tablet, once a day, before breakfast', 'ACM'],
  ['1 tablet at bedtime', '1 tablet, once a day, at bedtime', 'HS'],
  ['1 tablet 3 times a day after meals', '1 tablet, 3 times a day, after meals', 'PC'],
])('%j says when in the codes of FHIR', (sig, words, code) => {
  const dosage = read(sig);
  expect(dosageInWords(dosage)).toBe(words);
  expect(dosage.timing!.repeat!.when).toEqual([code]);
});
test('named days go as those days', () =>
  expect(read('1 tablet every Monday and Thursday').timing!.repeat).toEqual({ frequency: 1, period: 1, periodUnit: 'd', dayOfWeek: ['mon', 'thu'] }));
test('how long before a meal goes in minutes', () => expect(read('1 tablet once a day 30 minutes before breakfast').timing!.repeat).toMatchObject({ when: ['ACM'], offset: 30 }));

describe('words around the directions', () => {
  const ask = (sig: string, form = 'Tablet') => meaningOf(sig, 'Sample', form);

  test.each<[string, string, string]>([
    ['1 tab BID, drink lots of water', 'Tablet', '1 tablet, twice a day'],
    ['1 tab TID x 7 days sana gumaling', 'Tablet', '1 tablet, 3 times a day, for 7 days'],
    ['5 mL swish & swallow QID', 'Syrup', '5 mL, 4 times a day'],
  ])('%j is asked about', (sig, form, words) => {
    expect(hasData(dosageOf(sig, 'Sample', form))).toBe(false);
    expect(ask(sig, form)).toBe(words);
    // What is confirmed is data, and the words stay as the doctor wrote them.
    const dosage = dosageFor({ sig, meant: words, generic: 'Sample', form })!;
    expect(dosage.text).toBe(sig);
    expect(dosageInWords(dosage)).toBe(words);
    expect(dosageFor({ sig, generic: 'Sample', form })).toEqual({ text: sig });
  });

  test.each([
    '1 tablet twice a day',
    '',
    'Take as directed',
    'limit fluid 1 L/day',
    'Pap smear 1 mo',
    '1 tab bi-monthly',
    '1 tab daily kung masakit',
    '1 tab BID pagkatapos 2 tabs OD',
    '1 tab wkly 30 mins ac',
    '1 sachet in half glass water PC supper',
    '1 tab daily, check BP twice a day',
    '1 tab daily unless dizzy',
    '10 mg/kg/day in 3 doses',
    'balik sa clinic after 2 weeks',
  ])('%j is not', (sig) => expect(ask(sig)).toBeUndefined());
});
