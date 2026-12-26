import type { PricePack, PriceRow } from '../src/market/pricePack';
import { byMaker, commonest, ends, genericOf, rangesOf, strengthText } from '../src/market/ranges';

const row = (source: string, brand: string, pack: number, price: number, size = 0, read = '2026-12-01'): PriceRow => [source, brand, brand, pack, size, price, 0, read];
const five = 'amlodipine|5mg|tablet||';
const pack: PricePack = {
  sources: { law: ['Law', 'government'], one: ['Shop One', 'shop'], two: ['Shop Two', 'shop'] },
  medicines: {
    'amlodipine|10mg|tablet||': [row('one', 'norvasc', 1, 38), row('two', 'cheap', 100, 300)],
    [five]: [row('law', '', 1, 22), row('one', 'norvasc', 10, 230), row('two', 'norvasc', 1, 24, 0, '2026-12-03'), row('one', 'cheap', 1, 2), row('two', 'cheaper', 1, 5), row('one', '', 1, 3), row('one', 'house', 1, 4), row('one', 'unsure', 0, 900)],
    'amlodipine|1mg/ml|oral liquid||': [row('one', 'liquid', 1, 120, 60)],
    'amlodipine+losartan|5mg+50mg|tablet||': [row('one', 'both', 1, 20)],
    'salbutamol|0.1mg/dose|inhaler aerosol||': [row('one', 'puff', 1, 245), row('one', 'gust', 1, 490)],
  },
  priced: [],
  houses: {},
  manyMakers: [`${five}|house`],
  makers: { [`${five}|norvasc`]: 'Pfizer', [`${five}|cheap`]: 'Acme', [`${five}|cheaper`]: 'Acme' },
};
const entry = (generic: string, strength: string, brand = '', form = 'Tablet') => ({ generic, strength, brand, form });
const many = <T>(count: number, one: T) => Array.from({ length: count }, () => one);

test('the generic is the one that was named, or what most results are', () => {
  const plain = entry('Amlodipine (as besilate)', '5 mg', 'Norvasc');
  const both = entry('Losartan + Amlodipine', '50 mg/5 mg');
  expect(genericOf(pack, 'amlodipine', many(9, both))).toEqual({ names: 'amlodipine' });
  expect(genericOf(pack, 'Amlodipine besilate', [])).toEqual({ names: 'amlodipine' });
  expect(genericOf(pack, 'albuterol', [])).toEqual({ names: 'salbutamol' });
  expect(genericOf(pack, 'norvasc', [plain, plain, both])).toEqual({ names: 'amlodipine' });
  expect(genericOf(pack, 'losartan amlodipine', [both])).toEqual({ names: 'amlodipine+losartan' });
  expect(genericOf(pack, 'a', [plain, both])).toBeUndefined();
  expect(genericOf(pack, '', [plain])).toBeUndefined();
});

test('a typed amount picks its strength and form', () => {
  expect(genericOf(pack, 'amlodipine 5 mg', many(3, entry('Amlodipine', '5 mg')))).toEqual({ names: 'amlodipine', key: five });
  expect(genericOf(pack, 'amlodipine 7 mg', [])).toEqual({ names: 'amlodipine' });
});

test('each strength and form has its own range, without ceilings or packs of unknown size', () => {
  const found = rangesOf(pack, 'amlodipine')!;
  expect(found.name).toBe('Amlodipine');
  expect(found.varieties.map(({ strength, form, unit, low, high }) => [strength, form, unit, low, high])).toEqual([
    ['5 mg', 'Tablet', 'tablet', 2, 24],
    ['10 mg', 'Tablet', 'tablet', 3, 38],
    ['5 mg/5 mL', 'Oral liquid', 'mL', 2, 2],
  ]);
  expect(found.varieties[0]!.ceiling).toBe(22);
  expect(found.leftOut).toBe(1);
  expect(found.sellers).toEqual(['Shop One', 'Shop Two']);
  expect(found.read).toEqual(['2026-12-01', '2026-12-03']);
  // Millilitres are not put in one range with tablets.
  expect(ends(commonest(found.varieties))).toEqual({ low: 2, high: 38 });
});

test('inhalers are compared by the pack', () => {
  expect(rangesOf(pack, 'salbutamol')!.varieties[0]).toMatchObject({ unit: '', low: 245, high: 490, strength: '100 mcg/dose' });
});

test('brands of one maker are one row, and a brand of several makers names none', () => {
  expect(byMaker(pack, rangesOf(pack, 'amlodipine')!.varieties[0]!)).toEqual([
    { maker: 'Acme', several: false, brands: ['cheap', 'cheaper'], low: 2, high: 5 },
    { maker: '', several: false, brands: [], low: 3, high: 3 },
    { maker: '', several: true, brands: ['house'], low: 4, high: 4 },
    { maker: 'Pfizer', several: false, brands: ['norvasc'], low: 23, high: 24 },
  ]);
});

test('strengths read as they are prescribed', () => {
  expect(strengthText('0.05mg', 'tablet')).toBe('50 mcg');
  expect(strengthText('25mg/ml', 'oral liquid')).toBe('125 mg/5 mL');
  expect(strengthText('100mg/ml', 'oral drops')).toBe('100 mg/mL');
  expect(strengthText('500mg+125mg', 'tablet')).toBe('500 mg + 125 mg');
  expect(strengthText('10mg/ml', 'injection', '2')).toBe('10 mg/mL, 2 mL');
});
