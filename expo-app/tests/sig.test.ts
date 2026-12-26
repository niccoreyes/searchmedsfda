import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { find } from '../src/sig/lookup';
import { readRule } from '../src/sig/rules';
import { finish, readMedicine, readSig, write } from '../src/sig/sig';
import { agrees, outcome } from './sigContext';

const rows = (file: string) => readFileSync(join(__dirname, file), 'utf8').trimEnd().split('\n').slice(1).map((line) => line.split('\t'));
const read = (sig: string, form = 'Tablet', picked?: Record<number, string>, generic = 'Made-up') => write(readSig(sig, readMedicine(generic, form)), sig, picked);

test.each([
  ['BID', 'Twice a day'],
  ['1 tab b.i.d.', '1 tablet twice a day'],
  ['2 tabs po tid pc x7d', '2 tablets by mouth three times a day after meals for 7 days'],
  ['1tab tid x 7/7', '1 tablet three times a day for 7 days'],
  ['1 tab q4-6h prn', '1 tablet every 4 to 6 hours as needed'],
  ['1 tab bid pc prn', '1 tablet twice a day after meals as needed'],
  ['1 tab od hs', '1 tablet once a day at bedtime'],
  ['1 tab at hs', '1 tablet at bedtime'],
  ['1 tab in the am', '1 tablet in the morning'],
  ['1/2 tab bid', '1/2 tablet twice a day'],
  ['1 1/2 tabs bid', '1 1/2 tablets twice a day'],
  ['1 tab od x 5 days for cap', '1 tablet once a day for 5 days for community-acquired pneumonia'],
  ['1 tab bid cc', '1 tablet twice a day with meals'],
  ['1 tab 3x a day', '1 tablet three times a day'],
  ['1 tab every 8 hrs', '1 tablet every 8 hours'],
  ['1 tab po, tid', '1 tablet by mouth, three times a day'],
])('%s', (sig, text) => expect(read(sig)).toEqual({ choices: [], text }));

test.each([
  ['5cc q4h', 'Syrup', '5 mL every 4 hours'],
  ['2 cap tid for cap', 'Capsule', '2 capsules three times a day for community-acquired pneumonia'],
  ['1 nebule via neb q6h', 'Solution for Inhalation', '1 nebule by nebulizer every 6 hours'],
  ['1 gtt od bid', 'Ophthalmic Solution', '1 drop in the right eye twice a day'],
  ['1 gtt ou od', 'Ophthalmic Solution', '1 drop in both eyes once a day'],
  ['1 gtt to od bid', 'Ophthalmic Solution', '1 drop to the right eye twice a day'],
  ['3 gtts ad bid', 'Otic Solution', '3 drops in the right ear twice a day'],
  ['2 pfs bid', 'Metered Dose Inhaler', '2 puffs twice a day'],
  ['apply to aa bid', 'Cream', 'Apply to the affected area twice a day'],
  ['1 supp pr hs', 'Rectal Suppository', '1 suppository into the rectum at bedtime'],
  ['1 amp iv q8h', 'Solution for Injection (IV)', '1 ampoule into the vein every 8 hours'],
])('%s for %s', (sig, form, text) => expect(read(sig, form)).toEqual({ choices: [], text }));

test('what is plain, not known or waiting for a clinician stays exactly as typed', () => {
  for (const sig of ['1 tablet twice a day', 'sa umaga pagkatapos kumain', '500 mg', '1 tablet as needed', 'Take 1 tablet by mouth daily', '1 tablet anst', 'on it in no. 5', '5 mg/kg', 'iv infusion', 'nil po']) expect(read(sig)).toEqual({ choices: [] });
  expect(read('1 tab Bid sa gabi, 500mg').text).toBe('1 tablet twice a day sa gabi, 500mg');
  expect(read('1 TAB anst  bid').text).toBe('1 tablet anst twice a day');
});

test('what the doctor questions, and what is also an ordinary word, is asked', () => {
  expect(read('1 tab q4-6h?').choices).toEqual([{ at: 2, typed: 'q4-6h', labels: ['every 4 to 6 hours'] }]);
  expect(read('3 gtts a.s. bid', 'Otic Solution').choices).toEqual([{ at: 2, typed: 'as', labels: ['left ear'] }]);
  expect(read('1 tab as needed', 'Otic Solution').choices).toEqual([]);
});

test('an eye medicine has nothing to do with meals', () => {
  for (const sig of ['1 gtt QIDPC', '1 gtt QID PC', '1 gtt qid ac prn']) expect(read(sig, 'Ophthalmic Solution').text).not.toMatch(/meals/);
  expect(read('1 tab QIDPC').text).toBe('1 tablet four times a day after meals');
});

test('a page pasted by mistake is left alone at once', () => {
  const start = performance.now();
  for (const sig of ['1 gtt od bid and '.repeat(3000), `${'.'.repeat(50_000)}X`]) expect(read(sig, 'Ophthalmic Solution')).toEqual({ choices: [] });
  expect(performance.now() - start).toBeLessThan(100);
  expect(read('ß 1 tab bid').text).toBe('ß 1 tablet twice a day');
});

test('a gtt is a drop from a dropper, and stays as typed for an infusion', () => {
  expect(read('start ufh iv gtt per nomogram', 'Solution for Injection')).toEqual({ choices: [] });
  expect(read('2 gtts po q6h', 'Oral Drops').text).toBe('2 drops by mouth every 6 hours');
});

test('OD is asked when it may be an eye, and the answer goes on into the sentence', () => {
  expect(read('1 gtt od', 'Ophthalmic Solution').choices).toEqual([{ at: 2, typed: 'od', labels: expect.arrayContaining(['once a day', 'right eye']) }]);
  expect(read('1 gtt od', 'Ophthalmic Solution', { 2: 'right eye' }).text).toBe('1 drop in the right eye');
  expect(read('1 gtt od prn', 'Ophthalmic Solution').choices[0]!.labels).toEqual(expect.arrayContaining(['once a day as needed', 'right eye as needed']));
  expect(read('od', '').choices).toHaveLength(1);
});

test('without a form, the forms that the medicine is sold in decide', () => {
  const how = (soldAs: string[]) => write(readSig('od', readMedicine('Made-up', '', soldAs)), 'od').text;
  expect(how(['Tablet', 'Film-Coated Tablet'])).toBe('Once a day');
  expect(how(['Tablet', 'Ophthalmic Solution'])).toBeUndefined();
});

test('every combination in the list is read as listed', () => {
  const wrong = rows('../sig-shorthand/combinations.tsv').flatMap(([shorthand, writes]) => {
    const rule = readRule(shorthand!);
    return rule?.label === writes ? [] : [`${shorthand}: ${rule?.label}, not ${writes}`];
  });
  expect(wrong).toEqual([]);
});

test('every entry of the list does what its status says', () => {
  const several = new Set(rows('../sig-shorthand/senses.tsv').map(([shorthand]) => shorthand));
  const wrong: string[] = [];
  for (const [status, , shorthand, writes] of rows('../sig-shorthand/shorthand.tsv')) {
    if (status === 'rule' || /^(q|mr tab)$/.test(shorthand!) || (status === 'review' && several.has(shorthand!.split(' ')[0]!)) || several.has(shorthand!.replace(/[.()]/g, '')) || readRule(shorthand!)) continue;
    const parts = [`2 ${shorthand}`, `1 tablet ${shorthand}`, `a ${shorthand} tablet`, `1 drop ${shorthand} eye`].map((sig) => readSig(sig, readMedicine('Made-up', '')).slice(1)).find((rest) => rest.some(({ options, plain, typed }) => (options.length || plain) && !/^(tablet|drop|eye|50 mg)$/.test(typed))) ?? [];
    const labels = parts.flatMap((part) => part.options.map((option) => option.writes));
    // A pattern may read what is waiting in the list. It then has to say the same.
    if (status === 'ready' ? !labels.length && !parts.some((part) => part.plain) : labels.some((label) => label !== writes && !(status === 'ask'))) wrong.push(`${status} ${shorthand}: ${labels.join(' / ') || 'nothing'}, not ${writes}`);
  }
  expect(wrong).toEqual([]);
});

test('the sentence and the medicine settle the meaning', () => {
  const wrong = rows('data/sig-context.tsv').flatMap(([medicine, form, sig, shorthand, expected]) => {
    const found = outcome(medicine!, form!, sig!, shorthand!);
    return agrees(found, expected!) ? [] : [`${medicine} (${form}) "${sig}": ${shorthand} is ${found}, not ${expected}`];
  });
  expect(wrong).toEqual([]);
});

// Reviewed line by line. A change here has to be read before it is saved: a wrong meaning can reach a patient.
test('reviewed instructions keep their reading', () => {
  const changed = rows('data/sig-reviewed.tsv').flatMap(([medicine, form, sig, written, asked = '']) => {
    const parts = readSig(sig!, readMedicine(medicine!, form!));
    const { choices } = write(parts, sig!);
    const { text = '' } = write(parts, sig!, Object.fromEntries(choices.map(({ at }) => [at, '='])));
    const asks = choices.map(({ typed }) => typed).join(', ');
    return text === written && asks === asked ? [] : [`${medicine} (${form}) "${sig}": "${text}" [${asks}], not "${written}" [${asked}]`];
  });
  expect(changed).toEqual([]);
});

/** Written where the list would ask. Each was judged right in its sentence. */
const SETTLED = new Set(['6.25 mg/kg q6h SOS', '10 GT OD', '50 mg MR q6h']);
test.each(['clinic', 'hospital', 'heldout'])('no wrong meaning is written: %s', (file) => {
  const wrong = rows(`data/sig-${file}.tsv`).flatMap(([medicine, form, sig, shorthand, expected]) => {
    const found = outcome(medicine!, form!, sig!, shorthand!);
    return ['ASK', 'TYPED', 'MISSING'].includes(found) || agrees(found, expected!) || SETTLED.has(sig!) ? [] : [`${medicine} (${form}) "${sig}": ${shorthand} is ${found}, not ${expected}`];
  });
  expect(wrong).toEqual([]);
});

test('an abbreviation that is only looked up is written when it was picked', () => {
  const parts = readSig('1 tab bid for RA', readMedicine('Made-up', 'Tablet'));
  expect(parts.at(-1)).toMatchObject({ look: 'why', options: [] });
  expect(write(parts, '1 tab bid for RA').text).toBe('1 tablet twice a day for RA');
  expect(write(parts, '1 tab bid for RA', { [parts.length - 1]: 'rheumatoid arthritis' }).text).toBe('1 tablet twice a day for rheumatoid arthritis');
  const list = '\nra\t\t1rrheumatoid arthritis\t1oroom air\t9rrare one\npain\tword\t9onociceptive\nfun\tword\t1rfunny one\n';
  expect(find(list, 'ra', 'why', true)).toEqual({ first: ['rheumatoid arthritis'], more: ['room air', 'rare one'] });
  expect(find(list, 'ra', 'caps', true)!.first).toEqual(['rheumatoid arthritis', 'room air']);
  // An unlikely meaning is not offered first, but can be opened after "for".
  expect(find('\ncrf\t\t9rchronic renal failure\n', 'crf', 'why', true)).toEqual({ first: [], more: ['chronic renal failure'] });
  expect(find('\ncrf\t\t9rchronic renal failure\n', 'crf', 'caps', true)).toBeUndefined();
  expect([find(list, 'pain', 'why', false), find(list, 'fun', 'why', false), find(list, 'nothing', 'why', true)]).toEqual([undefined, undefined, undefined]);
});

test('meals are asked about when it goes through a feeding tube', () => {
  const asked = (sig: string) => readSig(sig, readMedicine('Omeprazole', 'Suspension')).filter(({ ask }) => ask).map(({ typed }) => typed);
  expect(['10 mL NGT ac', '10 mL via PEG 1h pc'].map(asked)).toEqual([['ac'], ['pc']]);
  expect(asked('10 mL po 1h ac')).toEqual([]);
});

test('unfinished words get endings', () => {
  const ends = (sig: string) => finish(sig, readSig(sig, readMedicine('Made-up', 'Tablet'))).map(({ text }) => text);
  expect(ends('1 tablet twi')).toEqual(['1 tablet twice a day', expect.any(String), expect.any(String), expect.any(String)]);
  expect(ends('1 tablet bid')).toEqual([]);
  expect(ends('1 tablet ')).toEqual([]);
});
