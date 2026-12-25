/** @jest-environment node */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DrugEngine } from '../src/drugs/engine';
import { Pack } from '../src/drugs/pack';
import type { HeardMedicine, Picks } from '../src/voice/ear';
import { difference, sounds } from '../src/voice/sound';
import { wordsOf } from '../src/voice/words';

const engine = new DrugEngine(new Pack(readFileSync(join(__dirname, '../assets/data/drugs.pack'), 'utf8')), () => new Date(2026, 11, 25).getTime());
const hear = (said: string, picks?: Picks) => engine.hear(said, picks).medicines;
const line = ({ asks, generic, strength, form, quantity, sig }: HeardMedicine) => [asks ?? 'ready', generic, strength, form, quantity, sig].join('|');
const names = (medicine: HeardMedicine | undefined) => medicine?.options.map((option) => option.name);

test.each([
  ['five hundred mg', '500 mg'],
  ['eight seventy five', '875'],
  ['one hundred twenty five', '125'],
  ['two point five', '2.5'],
  ['one thousand', '1000'],
  ['every eight hours for seven days twenty one', 'every 8 hours for 7 days 21'],
  ['500mg/5mL', '500 mg / 5 ml'],
])('%s is %s', (said, written) => expect(wordsOf(said).map((word) => word.text).join(' ')).toBe(written));

test('sounds are compared, not spellings', () => {
  for (const [said, meant] of [['amoksisilin', 'amoxicillin'], ['meth formin', 'metformin'], ['sefuroxim', 'cefuroxime'], ['low sartan', 'losartan']] as const) expect(sounds(said)).toBe(sounds(meant));
  expect(difference(sounds('lows are tan'), sounds('losartan'))).toBeLessThan(0.1);
  expect(difference(sounds('losartan'), sounds('valsartan'))).toBeGreaterThan(0.2);
});

test('medicines said one after another, with directions and quantity', () => {
  expect(hear('amoxicillin 500 milligram capsule one cap three times a day for seven days twenty one next losartan 50 one tablet once a day quantity 30').map(line)).toEqual([
    'ready|Amoxicillin|500 mg|Capsule|21|1 cap 3 times a day for 7 days',
    'ready|Losartan Potassium|50 mg|Tablet|30|1 tablet once a day',
  ]);
  // Without "next" or a pause.
  expect(hear('atorvastatin 40 mg one tab at bedtime clopidogrel 75 mg one tab once a day aspirin 80 mg one tab after lunch').map((m) => m.generic)).toEqual(['Atorvastatin', 'Clopidogrel', 'Aspirin']);
});

test.each([
  ['amoksisilin 500 mg capsule', 'Amoxicillin'],
  ['meth formin 500 mg tablet', 'Metformin Hydrochloride'],
  ['am load a pin 5 mg once daily', 'Amlodipine'],
  ['clarithromicin 500 mg', 'Clarithromycin'],
])('"%s" is %s, and says that it was misheard', (said, generic) => {
  const [medicine] = hear(said);
  expect(medicine).toMatchObject({ generic, inexact: true });
  expect(medicine!.asks).toBeUndefined();
});

test.each([
  ['hydralazine 25 mg', 'hydroxyzine'],
  ['hydroxyzine 25 mg', 'hydralazine'],
  ['prednisone 20 mg', 'prednisolone'],
  ['cefuroxime 500 mg', 'cefotaxime'],
  ['glipizide 5 mg', 'glimepiride'],
])('"%s" is asked about, because of %s', (said, other) => {
  const [medicine] = hear(said);
  expect(medicine!.asks).toBe('name');
  expect(names(medicine)).toContain(other);
});

test('the answer settles it', () => {
  const [asked] = hear('hydralazine 25 mg one tablet three times a day');
  expect(hear('hydralazine 25 mg one tablet three times a day', { [asked!.id]: { name: 'hydroxyzine' } }).map(line)).toEqual(['ready|Hydroxyzine Hydrochloride|25 mg|Tablet||1 tablet 3 times a day']);
});

test('a strength is never made up', () => {
  expect(hear('losartan')[0]).toMatchObject({ asks: 'strength', strengthIs: 'missing', strengths: ['50 mg', '100 mg'] });
  expect(hear('losartan 60 mg')[0]).toMatchObject({ asks: 'strength', strengthIs: 'unlisted', strength: '60 mg' });
  // Insulin units are a dose.
  expect(hear('insulin glargine 10 units at bedtime')[0]).toMatchObject({ asks: 'strength', strength: '', sig: '10 units at bedtime' });
});

test('combinations, brands, liquids and slow release', () => {
  expect(line(hear('losartan hydrochlorothiazide 50 over 12.5 one tab daily')[0]!)).toBe('ready|Losartan Potassium + Hydrochlorothiazide|50 mg/12.5 mg|Tablet||1 tab daily');
  expect(hear('exforge 5 over 160 one tablet daily')[0]).toMatchObject({ generic: 'Amlodipine + Valsartan', brand: 'Exforge', strength: '5 mg/160 mg' });
  expect(line(hear('paracetamol 250 mg per 5 ml syrup 5 ml every 4 hours for fever')[0]!)).toBe('ready|Paracetamol|250 mg/5 mL|Syrup||5 ml every 4 hours for fever');
  expect(hear('metformin extended release 500 mg once a day')[0]).toMatchObject({ form: 'Extended-Release Tablet', strength: '500 mg' });
  expect(hear('lagundi 600 mg tablet')[0]!.generic).toContain('Lagundi');
});

test('names of people and other talk do not become medicines', () => {
  for (const said of ['maria santos 58 female', 'good morning doctor how are you', 'maria santos 58 female diabetic', 'juan dela cruz']) expect(hear(said)).toEqual([]);
  const speech = engine.hear('maria santos 58 female diabetic amoxicillin 500 mg');
  expect(speech.medicines.map((m) => m.generic)).toEqual(['Amoxicillin']);
  expect(speech.left).toContain('maria santos');
});

test('directions do not start a new medicine', () => {
  for (const sig of ['1 tablet twice a day with meals', 'as needed for pain and fever', 'one drop on both eyes four times a day', 'half tablet every other day before breakfast', 'one tab at bedtime until finished'])
    expect(hear(`amlodipine 5 mg ${sig}`)).toHaveLength(1);
});

test('"scratch that" drops the last one, and earlier ones keep their place as more is said', () => {
  expect(hear('losartan 50 mg next metformin 500 mg scratch that omeprazole 20 mg capsule').map((m) => m.generic)).toEqual(['Losartan Potassium', 'Omeprazole']);
  const first = hear('losartan 50 mg\none tablet once a day')[0]!.id;
  expect(hear('losartan 50 mg\none tablet once a day\namlodipine 5 mg')[0]!.id).toBe(first);
  expect(hear('losartan 50 mg next metformin 500 mg', { [first]: { removed: true } }).map((m) => m.generic)).toEqual(['Metformin Hydrochloride']);
});
