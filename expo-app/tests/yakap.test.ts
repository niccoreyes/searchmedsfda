import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DrugEngine } from '../src/drugs/engine';
import { encodePack, Pack, type Drug } from '../src/drugs/pack';
import { NO_FILTERS } from '../src/drugs/query';
import { listOn, type GamotPack } from '../src/market/pack';
import { Gamot } from '../src/market/yakap';

const pack = JSON.parse(readFileSync(join(__dirname, '../assets/data/yakap.pack'), 'utf8')) as GamotPack;
const december = new Date(2026, 11, 25, 9).getTime();
const january = new Date(2027, 0, 1).getTime();
const [now, next] = [december, january].map((day) => new Gamot(listOn(pack, day)!)) as [Gamot, Gamot];

type Entry = [generic: string, strength: string, form: string, brand?: string];
const on = (list: Gamot, [generic, strength, form, brand = 'None']: Entry) => list.includes({ generic, strength, form, brand });

test('the list follows the day it takes effect', () => {
  const circular = (...day: [number, number, number, number?, number?]) => listOn(pack, new Date(...day).getTime())?.circular;
  expect(circular(2026, 9, 31, 23, 59)).toBeUndefined();
  expect(circular(2026, 10, 1)).toBe('2026-0018');
  expect(circular(2026, 11, 31, 23, 59)).toBe('2026-0018');
  expect(circular(2027, 0, 1)).toBe('2026-0022');
  expect(pack.lists.map(({ count }) => count)).toEqual([249, 396]);
});

test.each<Entry>([
  ['Amlodipine (as besilate)', '5 mg', 'Tablet'],
  ['Amlodipine (as Besylate)', '10 mg', 'Film-Coated Tablet'],
  ['Losartan Potassium', '50 mg', 'Film-Coated Tablet'],
  ['Co-Amoxiclav', '625 mg', 'Film-Coated Tablet'],
  ['Amoxicillin (as trihydrate) + Clavulanic Acid (as potassium clavulanate)', '500 mg/125 mg', 'Film-Coated Tablet'],
  ['Amoxicillin (as trihydrate)', '250 mg/5 mL', 'Powder for Suspension'],
  ['Amoxicillin (as trihydrate)', '100 mg/mL', 'Powder for Suspension (Oral Drops)'],
  ['Cefixime (as trihydrate)', '100 mg/5 mL', 'Granules for Suspension'],
  ['Cetirizine Dihydrochloride', '1 mg/mL', 'Oral Solution'],
  ['Ciprofloxacin( as Hydrochloride )', '500 mg', 'Film coated Tablet'],
  ['Metoprolol Tartrate', '100 mg', 'Tablet'],
  ['Metformin Hydrochloride', '500 mg', 'Tablet'],
  ['Salbutamol (as sulfate)', '1 mg/mL', 'Solution for Inhalation'],
  // Misspelt in the FDA list.
  ['Metfomin Hydrochloride', '500 mg', 'Film-Coated Tablet'],
  ['Clopidogrel (as bisuIfate)', '75 mg', 'Film-Coated Tablet'],
  ['Azithromycin (as dihtdrate)', '500 mg', 'Film-Coated Tablet'],
  ['Telmisartan.', '40 mg', 'Tablet'],
  ['Tobramycin + Dexamethasone', '3 mg/1 mg per mL', 'Ophthalmic Suspension (Eye Drops)'],
  // Decided in data/README.md, "How the circular is read".
  ['Cefixime (as trihydrate)', '100 mg/5 mL', 'Powder for Suspension'],
  ['Metoprolol', '100 mg', 'Tablet'],
  ['Omeprazole', '20 mg', 'Delayed-Release Capsule'],
  ['Rosuvastatin Calcium', '10 mg', 'Film-Coated Tablet'],
  ['Omeprazole', '20 mg', 'Enteric-coated Pellets in Capsule'],
  ['Cefuroxime (as axetil)', '250 mg/5 mL', 'Powder for Oral Suspension'],
  ['Azithromycin (as monohydrate)', '200 mg/5 mL', 'Suspension'],
  ['Tamsulosin Hydrochloride', '400 mcg', 'Film-Coated Tablet'],
  ['Nitrofurantoin', '100 mg', 'Capsule'],
  ['Salbutamol (as sulfate)', '2 mg/5 mL', 'Oral Solution'],
  ['Montelukast Sodium', '10 mg', 'Film-Coated Tablet'],
  ['Clopidogrel Bisulfate', '75 mg', 'Film-Coated Tablet'],
])('listed: %s %s %s', (...entry) => {
  expect(on(now, entry)).toBe(true);
  expect(on(next, entry)).toBe(true);
});

test.each<Entry>([
  // Another strength, or the same number in another unit.
  ['Amlodipine (as besilate)', '2.5 mg', 'Tablet'],
  ['Amlodipine (as besilate)', '5 mcg', 'Tablet'],
  ['Amlodipine (as besilate)', '5 mg/mL', 'Tablet'],
  ['Amoxicillin (as trihydrate)', '250 mg/mL', 'Powder for Suspension'],
  // Another medicine or salt, or the weight of the salt.
  ['Levamlodipine (as besilate)', '5 mg', 'Tablet'],
  ['Amlodipine Besilate', '5 mg', 'Tablet'],
  ['Amlodipine (as maleate)', '5 mg', 'Tablet'],
  ['Esomeprazole', '20 mg', 'Capsule'],
  ['Metoprolol Succinate', '100 mg', 'Tablet'],
  ['Diclofenac', '50 mg', 'Tablet'],
  // Decided in data/README.md, or still open there.
  ['Tamsulosin Hydrochloride', '400 mcg', 'Prolonged-Release Capsule'],
  ['Tamsulosin Hydrochloride', '400 mcg', 'Enteric-Coated Tablet'],
  ['Tamsulosin Hydrochloride', '200 mcg', 'Prolonged Release Capsule'],
  ['Isosorbide Dinitrate', '5 mg', 'Tablet'],
  ['Aspirin', '80 mg', 'Enteric-Coated Tablet'],
  ['Cloxacillin (as Sodium)', '250 mg/5 mL', 'Powder for Oral Suspension'],
  ['Hydrocortisone Acetate', '10 mg/g (1% w/w)', 'Cream'],
  ['Doxycycline (as Hydrochloride)', '100 mg', 'Capsule'],
  ['Omeprazole', '40 mg', 'Powder for Injection (IV)'],
  // A combination is not one of its parts, nor the other way round.
  ['Amlodipine (as besilate) + Losartan Potassium', '5 mg/50 mg', 'Film-Coated Tablet'],
  ['Losartan Potassium + Amlodipine (as besilate)', '50 mg/5 mg', 'Tablet'],
  ['Clavulanic Acid (as potassium clavulanate)', '125 mg', 'Tablet'],
  ['Amoxicillin (as trihydrate)', '625 mg', 'Tablet'],
  ['Paracetamol + Caffeine', '500 mg/65 mg', 'Tablet'],
  ['Co-Amoxiclav', '375 mg', 'Film-Coated Tablet'],
  // Another form.
  ['Amlodipine (as besilate)', '5 mg', 'Capsule'],
  ['Amlodipine (as besilate)', '5 mg', 'Orodispersible Tablet'],
  ['Aspirin', '80 mg', 'Enteric-Coated Tablet'],
  ['Aspirin', '100 mg', 'Tablet', 'Aspec-EC'],
  ['Paracetamol', '500 mg', 'Extended-Release Tablet'],
  ['Paracetamol', '500 mg', 'Tablet for Vaginal Use'],
  ['Ibuprofen', '40 mg/mL', 'Suspension', 'Sample Infant’s Relief'],
  ['Metronidazole (as Benzoate)', '500 mg', 'Tablet'],
  ['Diphenhydramine Hydrochloride', '12.5 mg/5 mL', 'Oral Solution'],
  ['Tobramycin + Dexamethasone', '3 mg/1 mg per mL', 'Ophthalmic Solution (Eye Drops)'],
  ['Tobramycin', '3 mg/mL', 'Ophthalmic Suspension'],
  ['Prednisolone Acetate', '10 mg/mL (1% w/v)', 'Sterile Ophthalmic Solution (Eye Drops)'],
  // Contradicts itself.
  ['Nicotine', '2 mg (equivalent to 2 mg Nicotine Polacrilex)', 'Pastille'],
  // Nothing to go by.
  ['', '', ''],
  ['Amlodipine (as besilate)', '', 'Tablet'],
  ['Amlodipine (as besilate)', '5 mg', ''],
  ['Amlodipine (as besilate) sample', '5 mg', 'Tablet'],
])('not listed: %s %s %s', (...entry) => {
  expect(on(now, entry)).toBe(false);
  expect(on(next, entry)).toBe(false);
});

describe('matched by meaning', () => {
  const lines = readFileSync(join(__dirname, '../data/yakap-meaning.tsv'), 'utf8').split('\n').filter((line) => line && !line.startsWith('#')).map((line) => line.split('\t'));
  const lists = Object.fromEntries(pack.lists.map((list) => [list.circular, { all: new Gamot(list), rules: new Gamot({ ...list, texts: [] }) }]));

  test('every line marks its entry, says why and when, and is needed', () => {
    for (const [circular, , , generic, strength, form, brand, why, day] of lines) {
      const entry: Entry = [generic!, strength!, form!, brand || 'None'];
      expect([entry, on(lists[circular!]!.all, entry), on(lists[circular!]!.rules, entry)]).toEqual([entry, true, false]);
      expect(why).toBeTruthy();
      expect(day).toMatch(/^\d{4}-\d\d-\d\d$/);
    }
    expect(new Set(lines.map((line) => [line[0], ...line.slice(3, 7)].join('\n'))).size).toBe(lines.length);
  });

  test('an entry that only its brand decides is not marked for another brand', () => {
    const insulin = (brand: string): Entry => ['Insulin Human (rDNA)', '100 IU/mL', 'Suspension for Injection (SC)', brand];
    expect(on(next, insulin('Humulin N'))).toBe(true);
    expect(on(next, insulin('Sample'))).toBe(false);
    expect(on(next, ['Amoxicillin (as trihydrate)', '100mg/mL', 'Powder for suspension', 'Sample'])).toBe(false);
  });

  test('a brand with another release is not marked', () => {
    const entry = (brand: string): Entry => ['Simvastatin (Reformulated)', '20 mg', 'Film-Coated Tablet', brand];
    expect(on(next, entry('Sample'))).toBe(true);
    expect(on(next, entry('Sample XR'))).toBe(false);
  });
});

test('an insulin is told apart by solution and suspension, from the day insulins are listed', () => {
  expect(on(now, ['Isophane Insulin Human', '100 IU/mL', 'Suspension for Injection'])).toBe(false);
  expect(on(next, ['Isophane Insulin Human', '100 IU/mL', 'Suspension for Injection'])).toBe(true);
  expect(on(next, ['Isophane Insulin Human', '100 IU/mL', 'Solution for Injection'])).toBe(false);
});

describe('in the search', () => {
  const drug = (reg: string, patch: Partial<Drug>): Drug => ({
    reg, generic: 'Amlodipine (as besilate)', brand: 'None', strength: '5 mg', form: 'Tablet', classification: 'Prescription Drug (Rx)', category: '', manufacturer: '', expiry: '02 January 2099', ...patch,
  });
  const small = new Pack(encodePack('1', [
    drug('1', {}), drug('2', { strength: '7 mg' }), drug('VR-3', {}), drug('4', { classification: 'Medical Device' }),
    drug('5', { generic: 'Isophane Insulin Human', strength: '100 IU/mL', form: 'Suspension for Injection' }),
    drug('6', { generic: ':  Amlodipine\n(as besilate)' }), drug('7', { expiry: '01 January 2020' }),
  ]));
  const marked = (engine: DrugEngine) => engine.search('', { ...NO_FILTERS, sort: null }).rows.filter(({ gamot }) => gamot).map(({ reg }) => reg);
  const filtered = (engine: DrugEngine) => engine.search('', { ...NO_FILTERS, sort: null, onlyGamot: true });

  test('marks and filters the same medicines, never animal products or devices', () => {
    const engine = new DrugEngine(small, () => december);
    expect(marked(engine)).toEqual([]);
    expect(filtered(engine)).toMatchObject({ total: 0, hidden: 6 });
    engine.mark(pack);
    expect(marked(engine)).toEqual(['1', '6']);
    expect(filtered(engine).rows.map(({ reg }) => reg)).toEqual(['1', '6']);
    expect(filtered(engine).hidden).toBe(4);
  });

  test('changes list at midnight while the app stays open', () => {
    let time = new Date(2026, 11, 31, 23, 59).getTime();
    const engine = new DrugEngine(small, () => time);
    engine.mark(pack);
    expect(filtered(engine).total).toBe(2);
    time = january;
    expect(marked(engine)).toEqual(['1', '5', '6']);
    expect(filtered(engine).total).toBe(3);
  });

  test('the whole FDA list is searched within 50 ms, with its marks', () => {
    const engine = new DrugEngine(new Pack(readFileSync(join(__dirname, '../assets/data/drugs.pack'), 'utf8')), () => december);
    engine.mark(pack);
    engine.warm();
    expect(engine.search('', { onlyGamot: true }).total).toBeGreaterThan(5000);
    expect(engine.search('losartan 50').rows.some(({ gamot }) => gamot)).toBe(true);
    for (const query of ['para', 'amlo', 'a', 'losartan 50']) {
      const times = [1, 2, 3, 4, 5].map(() => {
        const start = performance.now();
        engine.search(query);
        return performance.now() - start;
      });
      expect(Math.min(...times)).toBeLessThan(50);
    }
  });
});
