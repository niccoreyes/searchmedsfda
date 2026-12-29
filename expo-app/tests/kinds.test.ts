import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Pack } from '../src/drugs/pack';
import { cvxOf } from '../src/fhir/cvx';
import { countKinds, kindInList, kindOf } from '../src/kinds';
import { DEVICE_WORDS, USED_AS_MEDICINES, VACCINE_BRANDS } from '../src/kinds.generated';

const pack = new Pack(readFileSync(join(__dirname, '../assets/data/drugs.pack'), 'utf8'));
const typed = (generic: string, reg = '', brand = '') => ({ reg, generic, brand });

const lists = (file: string) => readFileSync(join(__dirname, 'data', file), 'utf8').trim().split('\n').slice(1).map((line) => line.split('\t') as [string, string]);
const wrong = (file: string) => lists(file).filter(([kind, name]) => kindOf(typed(name)) !== kind).map(([, name]) => name);

test('names as doctors type them are known without a question', () => {
  expect(wrong('item-kinds-typed.tsv')).toEqual([]);
  // ARV are also the medicines against HIV, and "chromic" is a suture only for a surgeon.
  expect(wrong('item-kinds-more.tsv')).toEqual(['ARV day 3', 'Chromic 2-0']);
});

test.each([
  ['Hepatitis B vaccine', 'vaccine'], ['hepa B', 'vaccine'], ['flu shot', 'vaccine'], ['Engerix B', 'vaccine'], ['Tozinameran', 'vaccine'],
  ['Hepatitis B immunoglobulin', 'medicine'], ['ATS 1500 IU', 'medicine'], ['Enoxaparin 40 mg prefilled syringe', 'medicine'], ['Vaccinium macrocarpon', 'medicine'], ['Ascorbic acid', 'medicine'], ['', 'medicine'], ['No such name', 'medicine'],
  ['Accu-Chek', 'device'], ['Insulin syringe 100 units', 'device'], ['foley catheter', 'device'],
])('%j is a %s', (name, kind) => {
  expect(kindOf(typed(name))).toBe(kind);
  // What the list said of its own product counts.
  expect(kindOf({ ...typed(name), kind: 'device' })).toBe('device');
});

test('tears and creams with the number of a device are medicines, dressings and lens solution are not', () => {
  expect(kindOf(typed('Sodium Hyaluronate Eye Drops', 'MDR-1'))).toBe('medicine');
  expect(kindOf(typed('Eye drops for contact lenses', 'MDR-1'))).toBe('device');
  expect(kindOf(typed('Hydrocolloid dressing', 'MDR-1'))).toBe('device');
});

test.each([
  ['Chlorhexidine 2% impregnated dressing', 'device'], ['Silver 10% gauze', 'device'], ['Povidone iodine 10% solution for dressing', 'medicine'], ['Silver sulfadiazine 1% cream for burn dressing', 'medicine'],
])('%j is a %s', (name, kind) => expect(kindOf(typed(name))).toBe(kind));

test('no text takes long to read', () => {
  const start = performance.now();
  for (const one of ['1', '1 ', 'covid-19 ', 'anti', 'anti-', ', ', '+', 'flu +', 'im and ', '#1 ', 'day 1 ', 'hepa a and b ', '5 in 1 ']) for (const n of [5, 12, 30, 3000]) kindOf(typed(`flu ${one.repeat(n)}x`)), kindOf(typed(`${one.repeat(n)}x`));
  expect(performance.now() - start).toBeLessThan(1500);
});

test('the generated lists are those of item-kinds', () => {
  const read = (file: string) => readFileSync(join(__dirname, '../item-kinds', file), 'utf8').trim().split('\n').slice(1).map((line) => line.split('\t')[0]!);
  expect(USED_AS_MEDICINES.split(' ')).toEqual(read('used-as-medicines.tsv'));
  expect(VACCINE_BRANDS.split('|').map((one) => one.split(':')[0])).toEqual(read('vaccine-brands.tsv'));
  expect(DEVICE_WORDS.split('|').length).toBeGreaterThan(1500);
});

test('a registration number says device also where the list is not at hand', () => {
  for (const reg of ['MDR-08417', 'CMDR-2023-1', 'IVDR-1', 'DVR-1', 'RR-1', 'CDRRHR-CMDN-1']) expect(kindOf(typed('Hepatitis B vaccine carrier', reg))).toBe('device');
  for (const reg of ['DRP-1', 'DR-XY1', 'BR-1', 'FR-1', 'HRP-1']) expect(kindOf(typed('Syringe', reg))).toBe('medicine');
});

test('every product of the list: its words say what its class and category say, and no antiserum is a vaccine', () => {
  const [other, passive]: string[][] = [[], []];
  let vaccines = 0;
  const coded: string[] = [];
  for (let i = 0; i < pack.header.count; i++) {
    const drug = pack.row(i);
    const kind = kindInList(drug);
    if (kind !== kindOf(drug)) other!.push(`${drug.reg} ${drug.generic}`);
    if (kind === 'vaccine' && /globulin|antitoxin|serum/i.test(drug.generic)) passive!.push(drug.generic);
    if (kind !== 'vaccine' || /^v/i.test(drug.reg) || /\(vet/i.test(drug.generic)) continue;
    vaccines++;
    if (cvxOf(drug)) coded.push(drug.reg);
  }
  expect(passive).toEqual([]);
  // One suture without a number that says what it is.
  expect(other!.length).toBeLessThan(5);
  expect(vaccines).toBeGreaterThan(100);
  expect(coded.length / vaccines).toBeGreaterThan(0.9);
});

test.each<[string, string | undefined]>([
  ['Hepatitis B vaccine', '45'],
  ['hepa B vaccine', '45'],
  ['Hepatitis A vaccine', '85'],
  ['Hepatitis A and B vaccine', '104'],
  ['Measles, Mumps and Rubella Vaccine (Live)', '03'],
  ['MMRV', '94'],
  ['Pneumococcal conjugate vaccine 13-valent', '133'],
  ['PCV 20', '216'],
  ['Meningococcal Polysaccharide Diphtheria Toxoid Conjugate Vaccine', '167'],
  ['Diphtheria, Tetanus, Pertussis (Whole Cell), Hepatitis B and Haemophilus influenzae Type B Vaccine', '198'],
  // For adults or for children, and a combination without a code of its own: not one of its parts.
  ['Diphtheria, Tetanus and Acellular Pertussis Vaccine', undefined],
  ['Diphtheria, Tetanus, Acellular Pertussis, Hepatitis B, Polio (Inactivated) and Haemophilus influenzae Type B Vaccine', undefined],
  ['Influenza vaccine', '88'],
  ['Haemophilus influenzae type b vaccine', '17'],
  ['Measles vaccine + tetanus toxoid', undefined],
  ['Newcastle Disease Vaccine (Vet.)', undefined],
  ['Hepatitis B immunoglobulin', undefined],
  ['Sample vaccine', undefined],
  // Joined and shortened names, and a part that is not known here.
  ['HepA + HepB vaccine', undefined],
  ['Hep A + Hep B vaccine', '104'],
  ['Hepa vaccine', undefined],
  ['HepB vaccine', '45'],
  ['DTwP + Hib vaccine', undefined],
  ['DTwP-HepB-Hib vaccine', '198'],
  ['DTaP-HepB-Hib vaccine', undefined],
  ['MR vaccine', '04'],
  ['Hib + Samplepox vaccine', undefined],
])('%s has the vaccine code %s', (name, code) => expect(cvxOf(typed(name))?.code).toBe(code));

test('counts say what there is', () => {
  expect(countKinds([typed('Zinc'), typed('Zinc'), typed('MMR'), typed('Glucometer')])).toEqual(['2 medicines', '1 vaccine', '1 device']);
  expect(countKinds([])).toEqual([]);
});
