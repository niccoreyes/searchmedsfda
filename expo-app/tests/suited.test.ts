import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { suited, WORDINGS, yearsOld } from '../src/labs/suited';

const preparations = ['tests.tsv', 'directory.tsv'].flatMap((file) =>
  readFileSync(join(__dirname, '../labs', file), 'utf8')
    .split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.split('\t')[5] ?? ''),
);

const man = { patientSex: 'male', patientAge: '40' } as const;
const woman = { patientSex: 'female', patientAge: '30' } as const;
const unknown = { patientSex: '', patientAge: '' } as const;
const urine = 'First morning or midstream clean-catch urine. After menstruation, wait 3 full days.';

test('every wording about menstruation, pregnancy, breastfeeding or an age has its rule', () => {
  const conditional = /menstru|pregnan|breastfeed|\bages\b|children|babies|female|rectal or prostate/i;
  // Kept for every patient: the test itself is only for one sex, or the sentence is about something else.
  const asWritten = ['No intercourse, douching or vaginal medicines for 2 days before. Best outside menstruation.'];
  const missing = preparations.filter((text) => conditional.test(text) && !WORDINGS.has(text) && !asWritten.includes(text));
  expect(missing).toEqual([]);
});

test('every rule is for a wording that is still in the list', () => {
  expect([...WORDINGS.keys()].filter((text) => !preparations.includes(text))).toEqual([]);
});

test('a man reads nothing about menstruation, pregnancy or breastfeeding', () => {
  for (const text of WORDINGS.keys()) expect(suited(text, man)).not.toMatch(/menstru|pregnan|breastfeed/i);
});

test('a woman of childbearing age reads all of it', () => {
  for (const text of WORDINGS.keys()) {
    if (/menstru|pregnan|breastfeed/i.test(text)) expect(suited(text, woman)).toMatch(/menstru|pregnan|breastfeed/i);
  }
});

test('the sentence follows the sex and the age', () => {
  expect(suited(urine, man)).toBe('First morning or midstream clean-catch urine.');
  expect(suited(urine, woman)).toBe(urine);
  expect(suited(urine, { patientSex: 'female', patientAge: '72' })).toBe('First morning or midstream clean-catch urine.');
  expect(suited(urine, { patientSex: 'female', patientAge: '6 months' })).toBe('First morning or midstream clean-catch urine.');
  expect(suited(urine, unknown)).toBe('First morning or midstream clean-catch urine. For women: after menstruation, wait 3 full days.');
  expect(suited('Fast 8 hours. Children do not have to fast.', man)).toBe('Fast 8 hours.');
  expect(suited('For ages 18 and up.', man)).toBe('');
  expect(suited('For ages 18 and up.', { patientSex: 'male', patientAge: '12' })).toBe('For ages 18 and up.');
});

test('what the doctor writes is never changed', () => {
  const own = `${urine} Bring it before 9.`;
  expect(suited(own, man)).toBe(own);
});

test.each([
  ['34', 34], ['007', 7], ['1.5', 1.5], ['6 months', 0.5], ['45 y/o', 45], ['3 days', 3 / 365], ['', undefined], ['1 y 6 mo', undefined],
])('the age %p is read as %p years', (typed, years) => {
  expect(yearsOld(typed)).toBe(years);
});
