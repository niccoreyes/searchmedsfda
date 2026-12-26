import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { drugsFromCsv, parseCsv } from '../src/drugs/csv';
import { listFromCsv } from '../src/drugs/csvFile';
import { DrugEngine } from '../src/drugs/engine';
import { encodePack, Pack, type Drug } from '../src/drugs/pack';
import { OTHER_NAMES } from '../src/drugs/synonyms';
import { expiresSoon, isExpired, NO_FILTERS, type SearchOptions } from '../src/drugs/query';

const drug = (reg: string, patch: Partial<Drug>): Drug => ({
  reg, generic: '', brand: '', strength: '', form: '', classification: '', category: '', manufacturer: '', expiry: '', ...patch,
});
const engineOf = (drugs: Drug[]) => new DrugEngine(new Pack(encodePack('1', drugs)));
const regs = (engine: DrugEngine, query: string, options?: Partial<SearchOptions>) => engine.search(query, options).rows.map((d) => d.reg);

describe('search', () => {
  const engine = engineOf([
    drug('1', { generic: 'Zinc', brand: 'Exforge', strength: '50 mg', classification: 'Prescription Drug (Rx)', expiry: '02 October 2028' }),
    drug('2', { generic: 'amlodipine', brand: 'None', classification: 'Over-the-Counter (OTC) Drug', manufacturer: 'Zinc Labs', expiry: '10 January 2027' }),
    drug('VR-3', { generic: 'Ivermectin', brand: 'Sample', classification: 'Prescription Drug (Rx)' }),
    drug('4', { generic: 'Zinc', brand: 'None', classification: 'Supplement' }),
    drug('5', { generic: 'Suture', classification: 'Medical Device' }),
  ]);

  test('looks in the columns of today, or in the chosen one', () => {
    // Zinc by name comes before Zinc as the maker.
    expect(regs(engine, 'zinc')).toEqual(['1', '2']);
    expect(regs(engine, '50 EXFO')).toEqual(['1']);
    expect(regs(engine, 'zinc', { field: 'manufacturer' })).toEqual(['2']);
    expect(regs(engine, '2028')).toEqual([]);
  });

  test('hides veterinary products, supplements and devices until asked, and counts them', () => {
    expect(engine.search('')).toMatchObject({ total: 2, hidden: 3 });
    expect(regs(engine, '', NO_FILTERS)).toEqual(['2', 'VR-3', '5', '1', '4']);
    expect(regs(engine, '', { onlyRx: true })).toEqual(['1']);
    expect(regs(engine, '', { onlyOtc: true })).toEqual(['2']);
    expect(regs(engine, '', { onlyGeneric: true, showSupplement: true })).toEqual(['2', '4']);
    expect(engine.search('ivermectin')).toMatchObject({ total: 0, hidden: 1 });
  });

  test('tells animal products by their registration number, not by letters in a brand', () => {
    const mixed = engineOf([
      drug('VR-1', { generic: 'Fipronil', brand: 'Sample Spot-On' }), drug('VRP-24-1', { generic: 'Amoxicillin' }), drug('FDA-1', { generic: 'Florfenicol ( Vet. )' }),
      drug('DRP-1', { generic: 'Levetiracetam', brand: 'Levetra' }),
    ]);
    expect(regs(mixed, '')).toEqual(['DRP-1']);
    expect(mixed.search('', { showVet: true }).total).toBe(4);
  });

  test('sorts either way, keeping list order for equals, and dates by time', () => {
    expect(regs(engine, '', { ...NO_FILTERS, sort: 'generic', descending: true })).toEqual(['1', '4', '5', 'VR-3', '2']);
    expect(regs(engine, '', { ...NO_FILTERS, sort: 'expiry' })).toEqual(['VR-3', '4', '5', '2', '1']);
    expect(regs(engine, '', { ...NO_FILTERS, sort: null })).toEqual(['1', '2', 'VR-3', '4', '5']);
  });

  test('pages, and turns a page past the end into the last', () => {
    expect(engine.search('', { ...NO_FILTERS, perPage: 2, page: 2 })).toMatchObject({ total: 5, page: 2, pages: 3 });
    const past = engine.search('', { ...NO_FILTERS, perPage: 2, page: 9 });
    expect([past.page, past.rows.length]).toEqual([3, 1]);
    expect(engine.search('zzzz', { page: 4 })).toEqual({ total: 0, hidden: 0, page: 1, pages: 1, rows: [] });
  });
});

describe('best match', () => {
  const rx = (reg: string, generic: string, brand: string, strength: string) => drug(reg, { generic, brand, strength });
  const engine = engineOf([
    rx('1', 'Losartan Potassium + Hydrochlorothiazide', 'Hyzaar', '50 mg/12.5 mg'),
    rx('2', 'Amlodipine + Losartan', 'None', '5 mg/50 mg'),
    rx('3', 'Losartan Potassium', 'Cozaar', '50 mg'),
    rx('4', 'Losartan Potassium', 'None', '100 mg'),
    rx('5', 'Losartan Potassium', 'None', '50mg'),
    rx('6', 'Esomeprazole', 'None', '20 mg'),
    rx('7', 'Omeprazole', 'Risek', '20 mg'),
    rx('8', 'Ascorbic Acid + Zinc', 'None', '500 mg'),
    drug('9', { generic: 'Calcitriol', category: 'Vitamin' }),
    drug('10', { generic: 'Ascorbic Acid', category: 'Vitamin', strength: '500 mg' }),
  ]);

  test('puts the plain medicine first, the exact strength next, and generics before brands', () => {
    expect(regs(engine, 'losartan')).toEqual(['4', '5', '3', '1', '2']);
    expect(regs(engine, 'losartan 50')).toEqual(['5', '3', '1', '2']);
    expect(regs(engine, 'omeprazole')).toEqual(['7', '6']);
    expect(regs(engine, 'hyzaar')).toEqual(['1']);
    expect(regs(engine, 'vitamin c')[0]).toBe('10');
    const vitamins = engineOf([rx('1', 'Vitamin B1 + B6 + B12', 'None', '100 mg'), rx('2', 'Cyanocobalamin (Vitamin B12)', 'Sample', '1 mg'), rx('3', 'd-Alpha Tocopherol (Vitamin E)', 'None', '400 IU'), rx('4', 'Zinc + Vitamin E', 'None', '10 mg')]);
    expect(regs(vitamins, 'vitamin b12')).toEqual(['2', '1']);
    expect(regs(vitamins, 'vitamin e').slice(0, 2)).toEqual(['3', '4']);
  });

  test('reads a number and its unit as one word, and never as part of a longer number', () => {
    expect(regs(engine, 'losartan 50mg')).toEqual(regs(engine, 'losartan 50 mg'));
    expect(regs(engine, 'losartan 10')).toEqual([]);
    expect(regs(engine, 'losartan 100mg')).toEqual(['4']);
  });

  test('reads a name with a mark or a strength against it', () => {
    for (const query of ['losartan, 50', 'losartan. 50', '“losartan” 50mg', 'losartan50', 'losartan-50mg']) expect([query, regs(engine, query)]).toEqual([query, regs(engine, 'losartan 50')]);
    expect(engine.search('losartn, 50').near).toEqual([{ name: 'Losartan', query: 'Losartan 50' }]);
  });

  test('names one product only when a single one has the typed name and strength', () => {
    expect(engine.search('omeprazole 20').exact?.reg).toBe('7');
    expect(engine.search('cozaar').exact?.reg).toBe('3');
    const family = engineOf([rx('1', 'Salbutamol', 'Ventolin', '2 mg/5 mL'), rx('2', 'Salbutamol', 'Ventolin Inhaler', '100 mcg')]);
    expect(family.search('ventolin').exact).toBeUndefined();
    expect(family.search('ventolin 2mg/5ml').exact?.reg).toBe('1');
    for (const query of ['losartan', 'losartan 50', 'losar', '50', 'omeprazole 2', 'esomeprazole 40']) expect([query, engine.search(query).exact]).toEqual([query, undefined]);
  });

  test('offers a listed name for a misspelt one, and searches nothing else by itself', () => {
    expect(engine.search('losartn 50')).toMatchObject({ total: 0, near: [{ name: 'Losartan', query: 'Losartan 50' }] });
    expect(engine.search('qwerty').near).toBeUndefined();
  });
});

describe('other names', () => {
  const rx = (reg: string, generic: string, brand = 'None', strength = '') => drug(reg, { generic, brand, strength, classification: 'Prescription Drug (Rx)' });
  const engine = engineOf([
    rx('1', 'Losartan Potassium + Hydrochlorothiazide', 'None', '50 mg + 12.5 mg'), rx('2', 'Losartan Potassium', 'None', '50 mg'), rx('3', 'Paracetamol', 'None', '500 mg'),
    rx('4', 'Co-Amoxiclav', 'None', '625 mg'), rx('5', 'Amoxicillin', 'None', '500 mg'), rx('6', 'Aciclovir', 'None', '400 mg'), rx('7', 'Acyclovir', 'Sample', '400 mg'),
    rx('8', 'Magnesium Sulfate'), rx('9', 'Pyrazinamide + Ethambutol + Rifampicin + Isoniazid'), rx('10', 'Rifampicin + Isoniazid'),
    rx('11', 'Nitroglycerin', 'None', '400 mcg'), rx('12', 'Cotrimoxazole'),
  ]);

  test.each([
    ['losartan hctz', ['1']], ['losartan/hctz 50', ['1']], ['losartan + hydrochlorothiazide', ['1']], ['HCTZ/losartan', ['1']], ['pcm 500', ['3']], ['acetaminophen', ['3']], ['acetamino', ['3']],
    ['amox clav', ['4']], ['amoxicillin/clavulanate 625', ['4']], ['amoxicillin + clavulanic acid', ['4']], ['amoxicillin', ['5']], ['acyclovir', ['6', '7']], ['aciclovir 400', ['6', '7']], ['mgso4', ['8']], ['HRZE', ['9']], ['pcms', []],
    ['losartan /hctz', ['1']], ['losartan/ hctz', ['1']], ['glyceryl trinitrate 400 mcg', ['11']], ['trimethoprim sulfamethoxazole', ['12']], ['trimetazidine sulfamethoxazole', []],
  ])('%s', (query, expected) => expect(regs(engine, query)).toEqual(expected));

  test('every one is a name in the list', () => {
    const text = readFileSync(join(__dirname, '../../Combined_All_CPR.csv'), 'utf8').toLowerCase();
    for (const [name, listed] of Object.entries(OTHER_NAMES)) expect([name, listed.filter((other) => !text.includes(other))]).toEqual([name, []]);
  });
});

test('products with a known price come before their equals, and after generics when they are brands', () => {
  const rx = (reg: string, brand = 'None', strength = '50 mg') => drug(reg, { generic: 'Losartan', brand, strength });
  const engine = engineOf([rx('1'), rx('2', 'Sample'), rx('3'), rx('4', 'Other'), rx('5', 'None', '100 mg')]);
  expect(regs(engine, 'losartan 50')).toEqual(['1', '3', '2', '4']);
  engine.mark(undefined, [['5', '4'], ['3']]);
  expect(regs(engine, 'losartan 50')).toEqual(['3', '1', '4', '2']);
  expect(engine.search('other').exact?.reg).toBe('4');
  // By price: each kind in its own order, and what has no price at the end either way.
  expect(regs(engine, 'losartan', { sort: 'price' })).toEqual(['5', '4', '3', '1', '2']);
  expect(regs(engine, 'losartan', { sort: 'price', descending: true })).toEqual(['4', '5', '3', '1', '2']);
  engine.mark(undefined, [['2']]);
  expect(regs(engine, 'losartan 50', { sort: 'price' })).toEqual(['2', '1', '3', '4']);
});

/**
 * A plain scan of the shipped CSV written after `main.js`: trimmed cells, its seven searched
 * columns, its filter rules (apart from animal products, see below) and its sort by lower-cased text.
 */
describe('agrees with a plain scan of the whole shipped list', () => {
  const text = readFileSync(join(__dirname, '../../Combined_All_CPR.csv'), 'utf8');
  const [head, ...body] = parseCsv(text);
  const rows = body.map((cells) => Object.fromEntries(head!.map((h, i) => [h.trim(), (cells[i] ?? '').trim()])));
  const low = (v: string | undefined) => String(v ?? '').toLowerCase().trim();
  const KEYS = ['Generic Name', 'Brand Name', 'Pharmacologic Category', 'Classification', 'Manufacturer', 'Dosage Form', 'Dosage Strength'];
  const today = new Date().setHours(0, 0, 0, 0);
  const data = rows.filter((row) => !(new Date(row['Expiry Date']!).getTime() < today)).map((row) => {
    const classification = low(row['Classification']);
    const category = low(row['Pharmacologic Category']);
    const brand = low(row['Brand Name']);
    const generic = low(row['Generic Name']);
    return {
      row,
      all: KEYS.map((k) => low(row[k])).join(' '),
      isRx: classification.includes('prescription') || classification === 'rx',
      isOtc: classification.includes('over-the-counter') || classification.includes('otc'),
      isGeneric: brand === 'none' || brand === '',
      // Unlike `main.js`, which missed 145 animal products and took Levetra and other human brands for them.
      isVet: low(row['Registration Number']).startsWith('v') || [category, classification, brand, generic].some((value) => /veterina|\( ?vet/.test(value)),
      isSupplement: classification.includes('supplement'),
      isDevice: classification.includes('medical device') || classification.includes('medicaldevice'),
    };
  });
  const full = engineOf(drugsFromCsv(text));

  /** A typed number is a whole one, and may stand apart from its unit: "500" is not in "2500 mg". */
  const holds = (text: string, term: string) =>
    /^\d+(mg)?$/.test(term) ? new RegExp(`(?<!\\d|\\d[.,])${parseInt(term, 10)}${term.endsWith('mg') ? '(?:mg|\\s+mg(?![a-z]))' : '(?![\\d]|[.,]\\d)'}`).test(text) : text.includes(term);
  const scan = (query: string, column: string | undefined, o: Partial<SearchOptions>) => {
    const terms = low(query).replace(/(\d) (mg)\b/g, '$1$2').split(/\s+/).filter(Boolean);
    return data
      .filter((d) =>
        !(o.onlyRx && !d.isRx) && !(o.onlyOtc && !d.isOtc) && !(o.onlyGeneric && !d.isGeneric) &&
        !(!o.showVet && d.isVet) && !(!o.showSupplement && d.isSupplement) && !(!o.showDevice && d.isDevice) &&
        terms.every((t) => holds(column ? low(d.row[column]) : d.all, t)))
      .map((d) => d.row);
  };
  const sorted = (found: Record<string, string>[], key: string, descending: boolean) =>
    found.slice().sort((a, b) => {
      const av = a[key]!.toLowerCase();
      const bv = b[key]!.toLowerCase();
      return av < bv ? (descending ? 1 : -1) : av > bv ? (descending ? -1 : 1) : 0;
    });

  const cases: [string, Partial<SearchOptions>, string?][] = [
    ['para', {}], ['amox', {}], ['amlo exfo', {}], ['losartan 50', {}], ['neozep', {}], ['cefuroxime', {}], ['met', {}],
    ['insulin', {}], ['zzzz', {}], ['salbutamol neb', {}], ['a', {}], ['+', {}], ['ñ', {}], ['', {}], ['', NO_FILTERS],
    ['para', { onlyRx: true }], ['para', { onlyOtc: true }], ['amox', { onlyGeneric: true }], ['met', { onlyRx: true, onlyGeneric: true }],
    ['vet', {}], ['vet', { showVet: true }], ['vitamin', { showSupplement: true }], ['catheter', {}], ['catheter', { showDevice: true }],
    ['ascorbic', NO_FILTERS], ['unilab', { field: 'manufacturer' }], ['antibacterial', { field: 'category' }],
    ['prescription', { field: 'classification' }], ['bio', { field: 'brand' }], ['sodium', { field: 'generic' }],
    ['tablet', { field: 'form' }], ['500 mg', { field: 'strength' }], ['  CAPSULE   mefenamic ', {}],
  ];
  const HEADER: Record<string, string> = {
    generic: 'Generic Name', brand: 'Brand Name', strength: 'Dosage Strength', form: 'Dosage Form',
    classification: 'Classification', category: 'Pharmacologic Category', manufacturer: 'Manufacturer',
  };

  test.each(cases)('%j %j', (query, options) => {
    const column = options.field && HEADER[options.field];
    const expected = sorted(scan(query, column, options), 'Generic Name', false);
    const found = full.search(query, { sort: 'generic', ...options });
    // Rows are handed out with tidied spacing.
    const reg = (d: Record<string, string>) => d['Registration Number']!.replace(/\s+/g, ' ');
    expect(found.total).toBe(expected.length);
    expect(found.hidden).toBe(scan(query, column, NO_FILTERS).length - expected.length);
    expect(found.rows.map((d) => d.reg)).toEqual(expected.slice(0, 50).map(reg));
    const last = full.search(query, { sort: 'generic', ...options, page: found.pages });
    // Best match changes the order only.
    const best = full.search(query, { ...options, perPage: rows.length });
    expect(best.rows.map((d) => d.reg).sort()).toEqual(expected.map(reg).sort());
    expect(last.rows.map((d) => d.reg)).toEqual(expected.slice((found.pages - 1) * 50).map(reg));
  });
});

test('expiry is past, within six months, or neither', () => {
  const now = new Date(2026, 11, 25, 9).getTime();
  expect(['24 December 2026', '25 December 2026', '02 October 2028', '', 'unknown'].map((d) => isExpired(d, now))).toEqual([true, false, false, false, false]);
  expect(['24 December 2026', '25 December 2026', '02 June 2027', '02 October 2028', ''].map((expiry) => expiresSoon({ expiry }, now))).toEqual([false, true, true, false, false]);
});

test('expired registrations are never found or counted, also when the day changes', () => {
  let now = new Date(2026, 11, 25, 23).getTime();
  const pack = new Pack(encodePack('1', [
    drug('1', { generic: 'Zinc', expiry: '24 December 2026' }),
    drug('2', { generic: 'Zinc', expiry: '25 December 2026' }),
    drug('3', { generic: 'Zinc' }),
  ]));
  const engine = new DrugEngine(pack, () => now);
  expect(engine.listed).toBe(2);
  expect(engine.search('zinc', NO_FILTERS)).toMatchObject({ total: 2, hidden: 0 });
  now += 2 * 60 * 60 * 1000;
  expect(regs(engine, 'zinc')).toEqual(['3']);
  expect(engine.listed).toBe(1);
});

test('a loaded file must be a drug list with drugs in it', () => {
  const header = 'Registration Number,Generic Name,Brand Name,Dosage Strength,Dosage Form,Classification,Pharmacologic Category,Manufacturer,Expiry Date';
  const list = listFromCsv(`Updated as of 1 May 2026\n${header}\n1,A,B,,,,,,\n`);
  expect(list.version).toBe('1 May 2026');
  expect(new Pack(list.packText).header.count).toBe(1);
  expect(() => listFromCsv('name,age\nx,1\n')).toThrow('not an FDA drug list');
  expect(() => listFromCsv(`${header}\n`)).toThrow('no drugs');
  expect(() => listFromCsv(`${header}\n"1,A`)).toThrow('not an FDA drug list');
});
