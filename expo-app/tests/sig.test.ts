import { finish, readMedicine, readSig, write } from '../src/sig/sig';
import type { Ask, Concept } from '../src/sig/terminology';

/** A few SNOMED CT concepts as the server words them, by the branch they are found under. */
const TREE: Record<string, [label: string, ...names: string[]][]> = {
  '307430002': [
    ['Twice a day', 'bid - twice a day'],
    ['Three times daily', 'tid - three times daily'],
    ['Once daily', 'od - once daily'],
    ['Every six hours', 'q6h - every six hours'],
    ['Once a day, at bedtime', 'qhs'],
    ['Twice a day after meals', 'bidpc'],
  ],
  '362981000': [
    ['As required', 'prn', 'prn - as required'],
    ['Drop - unit of product usage', 'drop', 'drops', 'gtts'],
    ['Intravenous', 'iv - intravenous'],
    ['Intervertebral', 'iv - intervertebral'],
    ['Morning', 'in the morning', 'am - ante meridiem'],
    ['With plenty of water'],
  ],
  '284009009': [['Oral route', 'po - per os', 'by mouth'], ['Intravenous route']],
  '442083009': [['Scalp structure', 'scalp']],
  '404684003': [
    ['Dyspnea', 'sob - shortness of breath'],
    ['Bullous pemphigoid', 'bp - bullous pemphigoid'],
    ['Fever'],
  ],
  other: [
    ['Right eye structure', 'right eye structure (body structure)', 'od - right eye'],
    ['Blood pressure', 'bp - blood pressure'],
  ],
};
const concept = ([label, ...names]: [string, ...string[]]): Concept => ({ label, names: [label.toLowerCase(), ...names] });
const products: Record<string, { forms: string[]; units: string[]; sites: string[] }> = {
  amlodipine: { forms: ['Oral tablet'], units: ['Tablet'], sites: ['oral'] },
  tobramycin: { forms: ['Eye drops'], units: [], sites: ['ocular eye'] },
};

const ask: Ask = async (expression) => {
  const product = /term = "([^"]+)"/.exec(expression)?.[1];
  if (product) {
    const found = products[product];
    const list = expression.endsWith('736474004') ? found?.sites : expression.endsWith('763032000') ? found?.units : found?.forms;
    return (list ?? []).map((label) => concept([label]));
  }
  const branch = /^\*/.test(expression) ? Object.keys(TREE) : [/\d{9}/.exec(expression)![0]];
  const patterns = [...expression.matchAll(/wild:"([^"]+)"/g)].map((m) => m[1]!);
  return branch
    .flatMap((name) => TREE[name]!.map(concept))
    .filter((c) => patterns.some((p) => c.names.some((n) => (p.endsWith('*') ? n.startsWith(p.slice(0, -1)) : n === p))));
};

const read = async (sig: string, generic = 'Amlodipine', form = 'Tablet', picked?: Record<string, string>) =>
  write(await readSig(ask, sig, await readMedicine(ask, generic, form)), sig, picked);

test.each([
  ['BID', 'Twice a day'],
  ['1 tab b.i.d.', '1 tablet twice a day'],
  ['2 tabs po tid pc x7d', '2 tablets by mouth three times daily after meals for 7 days'],
  ['1-2 tab q6h prn for sob', '1-2 tablets every six hours as required for shortness of breath'],
  ['1 tab od am for 1 week', '1 tablet once daily in the morning for 1 week'],
  ['1 cap hs', '1 cap at bedtime'],
  ['apply to scalp bid', 'Apply to scalp twice a day'],
])('%s is written out', async (sig, text) => {
  expect(await read(sig)).toEqual({ choices: [], text });
});

test('nothing that was typed is lost, known or not', async () => {
  expect((await read('½ tab, bid (inumin); hold if BP <90/60')).text).toBe('½ tablet, twice a day (inumin); hold if BP <90/60');
  expect((await read('0.5 tab bid')).text).toBe('0.5 tablet twice a day');
});

test('nothing is offered for text that is already plain or not known', async () => {
  for (const sig of ['Twice a day', 'as before', '1 tablet  twice a day', '120/80']) expect(await read(sig)).toEqual({ choices: [] });
});

test('OD is asked when it may be an eye, and told apart when it cannot', async () => {
  const both = { choices: [{ typed: 'od', labels: ['once daily', 'right eye'] }] };
  expect(await read('1 gtt od', 'Tobramycin', 'Eye drops')).toEqual(both);
  expect(await read('1 gtt od', 'Not in SNOMED', 'Drops')).toEqual(both);
  expect((await read('1 gtt od', 'Tobramycin', 'Eye drops', { od: 'right eye' })).text).toBe('1 drop to the right eye');
  expect((await read('1 gtt od bid', 'Tobramycin', 'Eye drops')).text).toBe('1 drop to the right eye twice a day');
  expect((await read('1 tab od')).text).toBe('1 tablet once daily');
});

test('an abbreviation with several meanings is a route if it can be, and is left alone as a disease', async () => {
  expect((await read('5 mg IV bid')).text).toBe('5 mg by intravenous route twice a day');
  expect((await read('1 tab prn for bp')).text).toBe('1 tablet as required for bp');
});

test('a salt or a note in the generic name does not hide the medicine', async () => {
  expect((await read('1 tab od', 'Amlodipine (as besilate)', '')).text).toBe('1 tablet once daily');
  expect((await read('1 tab od', 'Amlodipine Besilate', '')).text).toBe('1 tablet once daily');
});

test('unfinished words get endings', async () => {
  const sig = '1 tab with pl';
  expect(await finish(ask, sig, await readSig(ask, sig, await readMedicine(ask, 'Amlodipine', '')))).toEqual([
    { label: 'with plenty of water', text: '1 tab with plenty of water' },
  ]);
});

test('no guess is made when the server cannot say everything', async () => {
  const failing: Ask = (expression) => (expression.startsWith('*') ? Promise.reject(new Error('HTTP 503')) : ask(expression));
  await expect(readSig(failing, '1 gtt od', { forms: [], sites: undefined })).rejects.toThrow('503');
});
