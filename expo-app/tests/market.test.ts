import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { brandOf, entryIdentity, keyOf, type Entry } from '../src/market/identify';
import type { PricePack, PriceRow } from '../src/market/pricePack';
import { lowestOf, ownPrice, pricesFor } from '../src/market/prices';
import { brandName, day, ownText, packText, pesos } from '../src/screens/details/priceText';
import { known, readListing } from '../scripts/prices/listing';

const entry = (generic: string, strength: string, form = 'Tablet', brand = ''): Entry => ({ generic, strength, form, brand });
const key = (one: Entry) => {
  const read = entryIdentity(one);
  return read && keyOf(read);
};

test('one medicine written two ways is one', () => {
  expect(key(entry('Losartan Potassium', '50 mg', 'Film-Coated Tablet'))).toBe(key(entry('Losartan', '50mg')));
  expect(key(entry('Amlodipine (as besilate) + Losartan Potassium', '5 mg/ 50 mg'))).toBe(key(entry('Losartan + Amlodipine', '50mg/5mg')));
  expect(key(entry('Paracetamol', '250 mg / 5 mL', 'Syrup'))).toBe(key(entry('Paracetamol', '50 mg/mL', 'Oral Suspension')));
  expect(key(entry('Valsartan + Amlodipine', '160/5 mg'))).toBe(key(entry('Amlodipine + Valsartan', '5 mg/160 mg')));
  expect(key(entry('Candesartan Cilexetil', '8 mg'))).toBe(key(entry('Candesartan (as cilexetil)', '8 mg')));
  expect(key(entry('Acyclovir', '400 mg'))).toBe(key(entry('Aciclovir', '400 mg')));
  expect(key(entry('Vitex negundo L. (Lagundi leaf)', '600 mg'))).toBe(key(entry('Lagundi Leaf', '600 mg')));
  expect(key(entry('Clindamycin', '75 mg/5 mL', 'Granules for Oral Solution'))).toBe(key(entry('Clindamycin', '15 mg/mL', 'Oral Solution')));
  expect(key(entry('Tamsulosin', '400 mcg', 'Capsule'))).toBe(key(entry('Tamsulosin', '400 mcg', 'Prolonged-Release Capsule')));
  expect(key(entry('Metformin Hydrochloride', '1 g'))).toBe(key(entry('Metformin', '1000 mg')));
});

test.each([
  ['another salt with another dose basis', entry('Metoprolol Tartrate', '50 mg'), entry('Metoprolol Succinate', '50 mg')],
  ['perindopril salts', entry('Perindopril (as arginine)', '5 mg'), entry('Perindopril erbumine', '5 mg')],
  ['modified release against plain', entry('Gliclazide', '30 mg', 'Modified-Release Tablet'), entry('Gliclazide', '30 mg')],
  ['a release said by the brand', entry('Trimetazidine', '35 mg', 'Film-Coated Tablet', 'Acme MR'), entry('Trimetazidine', '35 mg')],
  ['a combination against one ingredient', entry('Losartan + Hydrochlorothiazide', '50 mg/12.5 mg'), entry('Losartan', '50 mg')],
  ['per 5 ml against per ml', entry('Cetirizine', '5 mg/5 mL', 'Syrup'), entry('Cetirizine', '5 mg/mL', 'Syrup')],
  ['drops against syrup', entry('Paracetamol', '100 mg/mL', 'Syrup (Oral Drops)'), entry('Paracetamol', '100 mg/mL', 'Syrup')],
  ['chewable against swallowed', entry('Montelukast', '5 mg', 'Chewable Tablet'), entry('Montelukast', '5 mg')],
  ['ampoules of two sizes', entry('Furosemide', '20 mg/2 mL', 'Solution for Injection'), entry('Furosemide', '40 mg/4 mL', 'Solution for Injection')],
  ['coated to pass the stomach', entry('Aspirin', '80 mg', 'Enteric-Coated Tablet'), entry('Aspirin', '80 mg')],
])('%s is not the same', (_, first, second) => {
  expect(key(first)).toBeDefined();
  expect(key(second)).toBeDefined();
  expect(key(first)).not.toBe(key(second));
});

test('an ampoule is the same only with the same content', () => {
  const inj = (strength: string) => key(entry('Paclitaxel', strength, 'Solution for Injection'));
  expect(inj('6 mg/mL (260 mg/43.4 mL)')).toBe(inj('260.4 mg/43.4 mL'));
  expect(inj('6 mg/mL (260 mg/43.4 mL)')).not.toBe(inj('300 mg/50 mL'));
  expect(inj('6 mg/mL')).toBeUndefined();
});

test('what cannot be told is left out', () => {
  expect(key(entry('Metoprolol', '50 mg'))).toBeUndefined();
  expect(key(entry('Amoxicillin + Clavulanate', '625 mg'))).toBeUndefined();
  expect(key(entry('Paracetamol', '250 mg', 'Syrup'))).toBeUndefined();
  expect(key(entry('Enalapril maleate (Vet.)', '5 mg'))).toBeUndefined();
  expect(brandOf('Amlo-X 5 Tab')).toBe('amlo x');
  expect(brandOf('Losartan', ['losartan'])).toBe('');
  expect(brandOf('Tareg Tab 80mg')).toBe('tareg');
});

const list = known([
  entry('Amlodipine', '5 mg', 'Tablet', 'Norvasc'),
  entry('Amlodipine + Losartan', '5 mg/50 mg', 'Film-Coated Tablet', 'Cardea'),
  entry('Metoprolol Tartrate', '50 mg', 'Tablet', 'Acme'),
  entry('Metoprolol Succinate', '50 mg', 'Extended-Release Tablet', 'Longacme'),
  entry('Paracetamol', '500 mg', 'Tablet', 'Biogesic'),
  entry('Paracetamol', '250 mg/5 mL', 'Syrup', 'Biogesic'),
  entry('Paracetamol + Ibuprofen', '325 mg/200 mg', 'Capsule', 'Alaxan'),
  entry('Furosemide', '10 mg/mL (20 mg/2 mL)', 'Solution for Injection', 'Lasix'),
  entry('Ethinylestradiol + Levonorgestrel', '30 mcg/150 mcg', 'Tablet', 'Pillx'),
]);
const listing = (title: string, more = {}) => ({ title, price: 10, url: 'https://shop.example/a', read: '2026-12-01', ...more });
const read = (title: string, more = {}) => {
  const got = readListing('shop', listing(title, more), list);
  return got && { key: keyOf(got.medicine), brand: got.brand, pack: got.pack, size: got.size };
};

test('a listing is read with its pack only when the page says it', () => {
  expect(read('Rx: NORVASC Amlodipine Tablet – 5mg-1 Tablet Only')).toEqual({ key: 'amlodipine|5mg|tablet||', brand: 'norvasc', pack: 1 });
  expect(read('NORVASC TAB 5MG', { each: 'Tablet' })).toMatchObject({ pack: 1 });
  expect(read('NORVASC TAB 5MG')).toMatchObject({ pack: undefined });
  expect(read('Norvasc 5mg Tablet - 30s')).toMatchObject({ pack: 30 });
  expect(read('CARDEA FILM COATED TAB 5MG/50MG')).toMatchObject({ key: 'amlodipine+losartan|5mg+50mg|tablet||', brand: 'cardea' });
  expect(read('Biogesic 250mg/5ml 60ml Syrup')).toMatchObject({ key: 'paracetamol|50mg/ml|oral liquid||', pack: 1, size: 60 });
  expect(read('Biogesic Paracetamol Syrup 250mg – 5ml/120ml')).toMatchObject({ size: 120 });
  expect(read('Furosemide 10mg/ml Solution for Injection 2ml')).toMatchObject({ key: 'furosemide|10mg/ml|injection||2' });
  // Another size is another medicine, which the FDA list here does not have.
  expect(read('Furosemide 10mg/ml Solution for Injection 4ml')?.key).toBe('furosemide|10mg/ml|injection||4');
  // A number in a name is no count, and a count in the description alone is not believed.
  expect(read('NORVASC 40 TAB 5MG')).toMatchObject({ pack: undefined });
  expect(read('Norvasc 5mg Tablet', { text: 'Amlodipine 5 mg 20 pcs Tablet' })).toMatchObject({ pack: undefined });
  expect(read('NORVASC TAB 5MG 30S', { each: 'Tablet' })).toMatchObject({ pack: undefined });
  // The description counts otherwise, or counts bottles.
  expect(read('Norvasc 5mg 1pc. Tablet', { text: 'Amlodipine 5mg Tablet 28pcs/1 box' })).toMatchObject({ pack: undefined });
  expect(read('Norvasc 5mg Tablet', { text: 'Amlodipine 5 mg 1 bottle' })).toMatchObject({ pack: undefined });
  // A box of pills that the shop calls one piece.
  expect(read('Pillx Tablet 150mcg/30mcg 1pc')).toMatchObject({ pack: undefined });
});

test('one dear piece on the word of the description alone is doubted', () => {
  const text = 'Amlodipine 5 mg 1 pc Tablet';
  const doubtful = (title: string, price: number) => readListing('shop', { ...listing(title, { text }), price }, list)?.doubtful;
  expect(doubtful('Norvasc 5mg Tablet', 900)).toBe(true);
  expect(doubtful('Norvasc 5mg Tablet', 40)).toBe(false);
  expect(doubtful('Norvasc 5mg Tablet 1pc', 900)).toBe(false);
});

test('a release spelt out only in the description counts', () => {
  expect(read('Longacme 50mg Tablet', { text: 'Metoprolol Succinate 50 mg Extended Release Tablet 1 pc' })?.key).toBe('metoprolol succinate|50mg|tablet|mr|');
  expect(read('Longacme 50mg Tablet', { text: 'Metoprolol Succinate 50 mg Tablet 1 pc' })).toBeUndefined();
});

test("a shop's own name is not one medicine", () => {
  expect(readListing('shop', listing('TGP Amlodipine Tablet 5mg-1 Tablet Only'), { ...list, brands: new Map(list.brands).set('tgp', list.brands.get('alaxan')!) })?.brand).toBe('tgp');
});

test.each([
  'NORVASC TAB 10MG',
  'NORVASC PLUS TAB 5MG/50MG',
  'Metoprolol 50mg Tablet',
  'LONGACME TAB 50MG',
  'Paracetamol + Unheardof 500mg Tablet',
  'Paracetamol + Ibuprofen 500mg Capsule',
  'Biogesic 500mg Tablet Buy 9+1',
  'Amlodipine 5mg',
  'Paracetamol Syrup 250mg 60ml',
  'Furosemide 10mg/ml Solution for Injection',
  'Norvasc 5mg 9+1 Tablet',
  'Biogesic 500 mg 8 Plus 2 Tablet',
])('%s is not read', (title) => {
  expect(read(title)).toBeUndefined();
});

test('prices: ceilings apart, the same brand apart, per unit only with a sure pack', () => {
  const row = (source: string, brand: string, pack: number, price: number): PriceRow => [source, brand, `${brand} ${price}`, pack, 0, price, 0, '2026-12-01'];
  const pack: PricePack = {
    sources: { eo: ['Ceiling', 'government'], shop: ['Shop', 'shop'] },
    medicines: { 'amlodipine|5mg|tablet||': [row('shop', 'norvasc', 30, 600), row('shop', '', 1, 3), row('shop', 'other', 0, 1), row('eo', '', 1, 40)] },
    priced: [],
    houses: {},
    manyMakers: [],
    makers: {},
  };
  const found = pricesFor(pack, entry('Amlodipine (as besilate)', '5 mg', 'Tablet', 'Norvasc 5'))!;
  expect(found.unit).toBe('tablet');
  expect(found.government.map((one) => one.price)).toEqual([40]);
  expect(found.sameBrand.map((one) => one.perUnit)).toEqual([20]);
  expect(found.otherBrands.map((one) => one.perUnit)).toEqual([3, undefined]);
  expect(pricesFor(pack, entry('Amlodipine', '10 mg'))).toBeUndefined();
});

test('a price says what it buys, and what is not known about that', () => {
  const offer = { source: 'shop', brand: '', title: '', price: 1234.5, read: '2026-12-01' };
  expect(pesos(1234.5)).toBe('₱1,234.50');
  expect(day('2026-12-01')).toBe('1 Dec 2026');
  expect(packText({ ...offer, pack: 30 }, 'tablet')).toBe('₱1,234.50 for 30 tablets');
  expect(packText({ ...offer, pack: 3 }, 'suppository')).toBe('₱1,234.50 for 3 suppositories');
  expect(packText({ ...offer, pack: 1 }, 'patch')).toBe('Sold as 1 patch');
  expect(packText(offer, 'tablet')).toBe('₱1,234.50, pack not stated');
  expect(packText({ ...offer, pack: 2, size: 5 }, 'mL')).toBe('₱1,234.50 for 2 × 5 mL');
  expect(packText({ ...offer, pack: 1 }, 'mL')).toBe('₱1,234.50, size not stated');
  expect(packText({ ...offer, pack: 1 }, '')).toBe('₱1,234.50 for 1 inhaler');
  expect(brandName('tgp')).toBe('TGP');
  expect(brandName('amlo x')).toBe('Amlo X');
});

test('every shipped row has a price, the day it was read and its page', () => {
  const [, ...rows] = readFileSync(join(__dirname, '../data/prices.tsv'), 'utf8').trim().split('\n');
  expect(rows.length).toBeGreaterThan(3000);
  for (const row of rows) {
    const cells = row.split('\t');
    expect(cells).toHaveLength(14);
    expect(Number(cells[10])).toBeGreaterThan(0);
    expect(cells[12]).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(cells[13]).toMatch(/^https:\/\//);
  }
});

test('a card says what this very product costs, and never what another brand does', () => {
  const row = (source: string, brand: string, count: number, price: number): PriceRow => [source, brand, brand, count, 0, price, 0, '2026-12-01'];
  const key = 'amlodipine|5mg|tablet||';
  const pack: PricePack = {
    sources: { shop: ['Shop', 'shop'], law: ['Law', 'government'] },
    medicines: { [key]: [row('law', '', 1, 40), row('shop', 'norvasc', 10, 200), row('shop', 'norvasc', 1, 21.5), row('shop', 'tgp', 1, 3), row('shop', 'odd', 0, 350)] },
    priced: [],
    houses: { 'DR-1': 'tgp' },
    manyMakers: ['amlodipine|5mg|tablet|||norvasc'],
    makers: {},
  };
  const say = (brand: string, reg = '') => {
    const prices = pricesFor(pack, { ...entry('Amlodipine', '5 mg', 'Tablet', brand), reg });
    const own = prices && ownPrice(prices);
    return own && Object.values(ownText(own)).join(' ');
  };
  expect(say('Norvasc')).toBe('₱20.00–₱21.50 per tablet, any maker');
  // Registered without a brand, but sold by a chain as its own.
  expect(say('None', 'DR-1')).toBe('₱3.00 per tablet, TGP');
  expect(say('Odd')).toBe('₱350.00 a pack');
  expect(say('None', 'DR-2')).toBeUndefined();
  expect(say('Amvasc')).toBeUndefined();
});

test('the lowest price is named only among prices of the same unit', () => {
  const tablet = (low: number) => ({ unit: 'tablet', low });
  expect([...lowestOf([tablet(5), tablet(4), undefined])]).toEqual([1]);
  expect([...lowestOf([tablet(4), tablet(4.001), tablet(9)])]).toEqual([0, 1]);
  for (const prices of [[tablet(4)], [tablet(4), tablet(4)], [tablet(4), { unit: 'mL', low: 1 }], [{ unit: '', low: 4 }, { unit: '', low: 5 }]]) expect(lowestOf(prices).size).toBe(0);
});
