/** @jest-environment node */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DrugEngine } from '../src/drugs/engine';
import { Pack } from '../src/drugs/pack';
import type { HeardMedicine, Picks } from '../src/voice/ear';
import { wordsOf } from '../src/voice/words';
import { mistake, phrases, wronglySettled } from './voicePhrases';

const engine = new DrugEngine(new Pack(readFileSync(join(__dirname, '../assets/data/drugs.pack'), 'utf8')), () => new Date(2026, 11, 25).getTime());
const hear = (said: string, picks?: Picks) => engine.hear(said, picks);
const line = ({ asks, generic, brand, strength, quantity, sig }: HeardMedicine) => [asks ?? 'ready', brand || generic, strength, quantity, sig].join('|');
const lines = (said: string) => hear(said).medicines.map(line);

test.each([
  ['voice-phrases.txt', 253],
  ['voice-phrases-new.txt', 100],
  // "High o scene" is offered as hyoscine, not as its butylbromide.
  ['voice-phrases-held-out.txt', 59],
])('%s is read as it was meant', (file, right) => {
  const all = phrases(file).map((phrase) => ({ phrase, speech: hear(phrase.said) }));
  const wrong = all.map(({ phrase, speech }) => [phrase.said, mistake(phrase, speech)]).filter(([, why]) => why);
  expect(all.filter(({ phrase, speech }) => wronglySettled(phrase, speech).length).map(({ phrase }) => phrase.said)).toEqual([]);
  if (all.length - wrong.length < right) expect(wrong).toEqual([]);
});

test('a phrase is read quickly', () => {
  const times = phrases('voice-phrases.txt').map(({ said }) => {
    const start = process.cpuUsage();
    // Said another way each time, so that nothing is remembered from the tests above.
    hear(said.replace(/a/g, 'e'));
    return process.cpuUsage(start).user / 1000;
  });
  times.sort((a, b) => a - b);
  expect(times[times.length >> 1]).toBeLessThan(50);
});

test.each([
  ['fifty one tablet once a day', '50 1 tablet once a day'],
  ['five hundred three times a day', '500 3 times a day'],
  ['twenty one capsules', '21 capsules'],
  ['twenty four hours', '24 hours'],
  ['limang daang milligram', '500 milligram'],
  ['siyento bente mg', '120 mg'],
  ['isang tableta sa umaga', 'isang tableta sa umaga'],
  ['q12h 5mg', 'q12h 5 mg'],
])('%s is %s', (said, written) => expect(wordsOf(said).map((word) => word.text).join(' ')).toBe(written));

test('a dose is not taken for the strength', () => {
  expect(lines('warfarin one tablet once a day')).toEqual(['strength|Warfarin sodium|||1 tablet once a day']);
  expect(lines('losartan fifty one tablet once a day')).toEqual(['ready|Losartan Potassium|50 mg||1 tablet once a day']);
  // The only strength there is does not stand in for another number.
  expect(hear('clopidogrel 57 once a day').medicines[0]).toMatchObject({ asks: 'strength', sig: '57 once a day' });
  // Registered as a syrup only.
  expect(hear('ventolin nebule every 4 hours').medicines[0]).toMatchObject({ asks: 'strength', form: 'Nebule', reg: '' });
});

test('a strength between two medicines goes to the one without, or is asked', () => {
  expect(lines('losartan 50 mg once a day 10 mg cetirizine at night')).toEqual(['ready|Losartan Potassium|50 mg||Once a day', 'ready|Cetirizine Hydrochloride|10 mg||At night']);
  expect(hear('losartan once a day 10 mg cetirizine at night').medicines.map((medicine) => medicine.asks)).toEqual(['strength', 'strength']);
});

test('a medicine named after a mineral is not lost as a salt of the one before', () => {
  expect(hear('furosemide 40 potassium citrate 10 meq').medicines).toHaveLength(2);
});

test('a word that only sounds like a brand is asked, never taken for it', () => {
  for (const said of ['spear 25 mg', 'nor vask 5 mg', 'herb a sartan 150 mg']) expect(hear(said).medicines.map((medicine) => medicine.asks === 'name' || !medicine.brand)).not.toContain(false);
});

test('generic names are offered before brands', () => {
  for (const { said } of phrases('voice-phrases.txt'))
    for (const { options } of hear(said).medicines) expect(options.map((option) => Number(option.brand))).toEqual(options.map((option) => Number(option.brand)).sort());
});

test('nothing more is added to a combination than what was said', () => {
  expect(hear('ginkgo biloba 40 mg').medicines[0]!.generic).toBe('Ginkgo Biloba');
});

test('a medicine that is taken back stays in sight, and one already added is not changed', () => {
  expect(hear('losartan 50 mg i mean telmisartan 40 mg').left).toBe('losartan 50 mg');
  expect(hear('losartan 50 mg no make that 100 mg', { 0: { removed: true } })).toEqual({ medicines: [], left: 'no make that 100 mg' });
  expect(hear('no make that 10 mg')).toEqual({ medicines: [], left: 'no make that 10 mg' });
});

test('medicines keep their place while more is said', () => {
  const said = 'losartan 50 mg losartan 50 mg once a day amlodipine 5 mg no make that 10 mg metformin 500 mg'.split(' ');
  for (let n = 1; n <= said.length; n++) {
    const ids = hear(said.slice(0, n).join(' ')).medicines.map((medicine) => medicine.id);
    expect(new Set(ids).size).toBe(ids.length);
    if (n > 1) expect(ids[0]).toBe(0);
  }
});

test('names that begin with the same word are asked', () => {
  const [medicine] = hear('betamethasone valerate cream').medicines;
  expect(medicine!.asks).toBe('name');
  expect(medicine!.options.map((option) => option.name)).toEqual(['betamethasone valerate', 'betamethasone dipropionate']);
});
