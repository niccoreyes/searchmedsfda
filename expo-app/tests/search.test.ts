import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { drugsFromCsv, parseCsv } from '../src/drugs/csv';
import { listFromCsv } from '../src/drugs/csvFile';
import { DrugEngine } from '../src/drugs/engine';
import { encodePack, Pack, type Drug } from '../src/drugs/pack';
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
    expect(regs(engine, 'zinc')).toEqual(['2', '1']);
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
    expect(regs(engine, '', { ...NO_FILTERS, descending: true })).toEqual(['1', '4', '5', 'VR-3', '2']);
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

  const scan = (query: string, column: string | undefined, o: Partial<SearchOptions>) => {
    const terms = low(query).split(/\s+/).filter(Boolean);
    return data
      .filter((d) =>
        !(o.onlyRx && !d.isRx) && !(o.onlyOtc && !d.isOtc) && !(o.onlyGeneric && !d.isGeneric) &&
        !(!o.showVet && d.isVet) && !(!o.showSupplement && d.isSupplement) && !(!o.showDevice && d.isDevice) &&
        terms.every((t) => (column ? low(d.row[column]) : d.all).includes(t)))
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
    const found = full.search(query, options);
    // Rows are handed out with tidied spacing.
    const reg = (d: Record<string, string>) => d['Registration Number']!.replace(/\s+/g, ' ');
    expect(found.total).toBe(expected.length);
    expect(found.hidden).toBe(scan(query, column, NO_FILTERS).length - expected.length);
    expect(found.rows.map((d) => d.reg)).toEqual(expected.slice(0, 50).map(reg));
    const last = full.search(query, { ...options, page: found.pages });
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
