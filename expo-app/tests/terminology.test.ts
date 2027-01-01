/** @jest-environment node */
import type { Bundle, CodeSystem, ConceptMap, OperationOutcome, Parameters, ValueSet } from 'fhir/r4';

import type { Drug } from '../src/drugs/pack';
import { CVX_VERSION } from '../src/fhir/cvx';
import { buildTable, REVISION, type Sources } from '../src/terminology/build';
import { classify, displayOf, cleanProducts, genericCode, genericKey, isoDate, readAmount, type RxNorm } from '../src/terminology/clean';
import { namesOf, partsOf } from '../src/terminology/ingredients';
import { withRxNormRelease } from '../src/terminology/rxnorm-release';
import { LARGEST_PAGE, service } from '../src/terminology/service';
import { handle } from '../src/terminology/web';

const PRODUCTS = 'https://thomasreyes.vercel.app/ph-fda';
const BASE = 'https://rxbuilder.vercel.app/fhir';
const GENERICS = `${BASE}/CodeSystem/ph-generic`;
const RXNORM = 'http://www.nlm.nih.gov/research/umls/rxnorm';

const drug = (reg: string, generic: string, brand = '', strength = '', form = '', more: Partial<Drug> = {}): Drug => ({ reg, generic, brand, strength, form, classification: 'Prescription Drug (Rx)', category: '', manufacturer: 'Made Up Laboratories', expiry: '05 November 2030', ...more });
const rxnorm: RxNorm = {
  version: '07-Dec-2026',
  concepts: { '161': 'acetaminophen', '723': 'amoxicillin', '48203': 'clavulanate', '19711': 'amoxicillin / clavulanate', '17767': 'amlodipine', '105694': 'epoetin alfa' },
  combinations: { '19711': ['48203', '723'] },
  names: { paracetamol: '=161', amoxicillin: '=723', 'clavulanic acid': '=48203', amlodipine: '=17767', 'amlodipine besilate': '>17767', 'epoetin alfa': '=105694', multivitamins: '' },
};
const drugs = [
  drug('DR-1', 'Amoxicillin', 'Amoxil', '500 mg', 'Capsule'),
  drug('DR-2', 'AMOXICILLIN (as Trihydrate)', 'None', '250 mg/5 mL', 'Powder for Suspension', { classification: 'Prescription (Rx) Drug' }),
  drug('DR-3', 'Amoxicillin (as Trihydrate) + Clavulanic Acid (as Potassium)', 'Clavuxel', '500 mg/125 mg', 'Film-Coated Tablet'),
  drug('DR-4', 'Paracetamol', 'Biogesic', '500 mg', 'Tablet', { classification: 'Over-the-Counter (OTC) Drug', expiry: '01 December 2026' }),
  drug('DR-5', 'Myox', 'Etoricoxib', '120 mg', 'Film-Coated Tablet'),
  drug('DR-6 (FOR EXPORT ONLY)', 'Clotrimazole', 'Grille', '0.01', 'Cream'),
  drug('DR-6 (For Export Only)', 'Clotrimazole', 'Grille', '10 mg/g (1%)', 'Cream'),
  drug('DR-7', 'Amlodipine Besilate', '', '5 mg Tablet', ''),
  drug('DR-8', 'Dapagliflozin M', 'Dapagliflozin', '10mg/1g', 'Film-Coated Tablet'),
  drug('BR-1', 'Rabies Vaccine', 'Verorab', '2.5 IU', 'Powder for Injection'),
  drug('BR-2', 'Epoetin Alfa', 'Eprex', '4000 IU/0.4 mL', 'Solution for Injection'),
  drug('VR-1', 'Amoxicillin (Vet.)', 'Barnyard', '150 mg/mL', 'Suspension for Injection'),
  drug('MDR-1', 'Insulin Syringe', 'Pointy', '', '', { classification: 'Medical Device' }),
  drug('FR-1', 'GLOW UP FOOD SUPPLEMENT CAPSULE (Registered as Food Supplement with NO APPROVED THERAPEUTIC CLAIMS)', '', '', '', { classification: 'Supplement' }),
  drug('DRHR-1', 'Multivitamins', '', '(see reverse for formulation)', 'Capsule'),
];
const sources: Sources = {
  listVersion: '2026.12.10.0810',
  drugs,
  rxnorm,
  corrections: [{ reg: 'DR-5', generic: 'Etoricoxib', brand: 'Myox', issue: '' }, { reg: 'DR-8', generic: '', brand: '', issue: 'generic-incomplete' }],
  shorthand: [{ generic: 'epoetin', also: 'EPO; erythropoietin', broader: '' }, { generic: 'epoetin alfa', also: 'EPO', broader: 'epoetin' }, { generic: 'paracetamol', also: 'APAP', broader: '' }],
  same: [{ name: 'epoetin alfa (recombinant human erythropoietin)', same: 'epoetin alfa' }],
  retired: [{ reg: 'DR-90', generic: 'Paracetamol', brand: '', strength: '150 mg', form: 'Tablet', classification: 'Prescription Drug (Rx)', category: '', manufacturer: '', expiry: '10 December 2026' }],
  retiredGenerics: [{ code: 'ranitidine', display: 'Ranitidine' }],
};
const cleaned = (...rows: Drug[]) => cleanProducts(rows, [], rxnorm, '2026-12-10', new Map([['epoetin alfa recombinant human erythropoietin', 'epoetin alfa']]));
const table = buildTable(sources);
const terminology = service(table);

function ask<T>(path: string, query: Record<string, string | string[]> = {}, body?: unknown, method = body === undefined ? 'GET' : 'POST') {
  const search = new URLSearchParams(Object.entries(query).flatMap(([name, value]) => [value].flat().map((one) => [name, one])));
  const { status, body: said } = terminology.respond({ method, path, query: search, body });
  return { status, body: said as T };
}
const input = (parameter: object[]) => ({ resourceType: 'Parameters', parameter });
const inline = (compose: object, ...more: object[]) => input([{ name: 'valueSet', resource: { resourceType: 'ValueSet', status: 'draft', compose } }, ...more]);
const codes = (set: ValueSet) => (set.expansion!.contains ?? []).map((one) => one.code);
const out = (said: Parameters, name: string) => said.parameter!.filter((one) => one.name === name);
const property = (said: Parameters, code: string) => out(said, 'property').filter((one) => one.part![0]!.valueCode === code).map(({ part }) => Object.entries(part![1]!).find(([key]) => key.startsWith('value'))![1]);
const lookup = (code: string, more: Record<string, string | string[]> = {}) => ask<Parameters>('/CodeSystem/$lookup', { system: PRODUCTS, code, ...more }).body;

describe('cleaning', () => {
  test('tea tree oil keeps its generic link and a beverage name stays excluded', () => {
    const [item] = cleaned(drug('VR-2', 'Amoxicillin + Tea Tree Oil (Vet.)'));
    expect(item?.genericCode?.code).toBe('amoxicillin-and-tea-tree-oil');
    expect(namesOf('Tea Tree Oil')).toEqual(['tea tree oil']);
    expect(namesOf('Green Tea')).toEqual([]);
  });

  test('the offline release fills gaps and keeps valid aliases without reusing outdated targets', () => {
    const cached: RxNorm = {
      ...rxnorm,
      concepts: { ...rxnorm.concepts, '100': 'old ingredient' },
      names: { old: '=100', paracetamol: '=161', amoxicillin: '=100', excluded: '' },
    };
    const release = { ...rxnorm, version: '2027 fixture', names: { amoxicillin: '=723', acetaminophen: '=161' } };
    expect(withRxNormRelease(release, cached).names).toEqual({ amoxicillin: '=723', acetaminophen: '=161', paracetamol: '=161' });
    expect(withRxNormRelease({ ...release, version: cached.version }, cached).names.old).toBe('=100');
  });

  test('a new terminology match adds a tag while keeping the FDA product and generic identity', () => {
    const row = drug('DR-500', 'Exampleine', 'Fixture', '50 mg', 'Tablet');
    const [before] = cleanProducts([row], [], rxnorm, '2026-12-10');
    const release = { ...rxnorm, concepts: { ...rxnorm.concepts, '90000': 'exampleine' }, names: { exampleine: '=90000' } };
    const [after] = cleanProducts([row], [], withRxNormRelease(release, rxnorm), '2026-12-10');
    expect(after).toMatchObject({ code: before!.code, generic: before!.generic, genericCode: before!.genericCode, fda: before!.fda });
    expect(after?.rxnorm).toEqual({ code: '90000', display: 'exampleine' });
  });

  test.each([
    ['500 mg', { value: 500, unit: 'mg' }], ['1,000 IU', { value: 1000, unit: '[iU]' }], ['50mcg', { value: 50, unit: 'ug' }],
    ['250 mg/5 mL', { value: 250, unit: 'mg', perValue: 5, perUnit: 'mL' }], ['10 mg/g (1% w/w)', { value: 10, unit: 'mg', perValue: 1, perUnit: 'g' }],
    ['50 mg/mL (500 mg/10 mL)', { value: 50, unit: 'mg', perValue: 1, perUnit: 'mL' }], ['100 mcg/actuation', { value: 100, unit: 'ug', perValue: 1, perUnit: '{actuation}' }],
  ])('the amount in %s', (text, amount) => expect(readAmount(text)).toEqual(amount));
  test.each(['500 mg/125 mg', '1 g/200 mg', '50 mg/mL (100 mg/mL)', '20 mg (equivalent to 25 mg salt)', '0.01', '', '0 mg', '1-2 mg'])('no single amount in "%s"', (text) => expect(readAmount(text)).toBeUndefined());

  test.each([['Prescription (Rx) Dug', 'prescription'], ['Over-the-Couter (OTC) Drug', 'over-the-counter'], ['Hone Remedy (HR)', 'household-remedy'], ['Supplement', 'supplement'], ['Medical Device', 'medical-device'], ['Prescription Drug (OTC)', undefined], ['', undefined]])('%s is %s', (text, is) => expect(classify(text)).toBe(is));

  test('a date is written so that it sorts', () => {
    expect(isoDate('05 November 2030')).toBe('2030-11-05');
    expect(isoDate('soon')).toBeUndefined();
  });

  test('ways of writing the same generic are one', () => {
    const ways = ['Amoxicillin (as Trihydrate) + Clavulanic Acid', 'CLAVULANIC ACID+AMOXICILLIN', 'amoxicillin and clavulanic  acid (as potassium)'];
    expect(new Set(ways.map((one) => genericCode(genericKey(one))))).toEqual(new Set(['amoxicillin-and-clavulanic-acid']));
    expect(partsOf('Iron (as Fumarate + Sulfate) + Folic Acid')).toEqual(['iron (as fumarate + sulfate)', 'folic acid']);
  });

  test('two products under one number are not published', () => {
    expect(() => buildTable({ ...sources, drugs: [drug('DR-1', 'Amoxicillin'), drug('dr-1', 'Ibuprofen')] })).toThrow('two products');
  });

  test('what the FDA wrote stays beside what was changed', () => {
    const [swapped] = cleanProducts([drugs[4]!], sources.corrections, rxnorm, '2026-12-10');
    expect(swapped).toMatchObject({ generic: 'Etoricoxib', brand: 'Myox', issues: ['corrected'], fda: { generic: 'Myox', brand: 'Etoricoxib' } });
    expect(displayOf(swapped!)).toBe('Etoricoxib 120 mg Film-Coated Tablet [Myox]');
  });
});

describe('$lookup', () => {
  test('tells everything about a product', () => {
    const said = lookup('dr-2');
    expect(out(said, 'code')[0]!.valueCode).toBe('DR-2');
    expect(out(said, 'version')[0]!.valueString).toBe(`2026.12.10.0810-r${REVISION}`);
    expect(property(said, 'generic')).toEqual([{ system: GENERICS, code: 'amoxicillin', display: 'Amoxicillin' }]);
    expect(property(said, 'ingredient')).toEqual([{ system: RXNORM, code: '723', display: 'amoxicillin', version: rxnorm.version }]);
    expect([property(said, 'strengthValue'), property(said, 'strengthUnit'), property(said, 'strengthPerValue'), property(said, 'strengthPerUnit')]).toEqual([[250], ['mg'], [5], ['mL']]);
    // "None" is no brand.
    expect(property(said, 'brandName')).toEqual([]);
    expect(property(said, 'fdaBrandName')).toEqual(['None']);
  });

  test('a number that is listed twice is one product, with the fuller row', () => {
    const said = lookup('DR-6 (for export only)');
    expect(property(said, 'note')).toEqual(['listed-twice', 'export-only']);
    expect(property(said, 'dosageStrength')).toEqual(['10 mg/g (1%)']);
  });

  test('every ingredient has a code, that of RxNorm only where it is certain', () => {
    expect(property(lookup('DR-3'), 'ingredient').map((one) => (one as { code: string }).code).sort()).toEqual(['48203', '723']);
    expect(property(lookup('DRHR-1'), 'ingredient')).toEqual([{ system: GENERICS, code: 'multivitamins', display: 'Multivitamins' }]);
    // The name on the box of a supplement is no generic.
    expect([property(lookup('FR-1'), 'ingredient'), property(lookup('FR-1'), 'generic')]).toEqual([[], []]);
  });

  test('the strength of a combination, or of a name that leaves something out, is not one number', () => {
    expect(property(lookup('DR-3'), 'strengthValue')).toEqual([]);
    expect(property(lookup('DR-8'), 'strengthValue')).toEqual([]);
    expect(property(lookup('DR-8'), 'note')).toEqual(['generic-incomplete']);
    expect(property(lookup('DRHR-1'), 'note')).toEqual(['strength-on-label']);
  });

  test('the form is found where it is written with the strength', () => {
    expect([property(lookup('DR-7'), 'dosageStrength'), property(lookup('DR-7'), 'dosageForm'), property(lookup('DR-7'), 'fdaDosageStrength')]).toEqual([['5 mg'], ['Tablet'], ['5 mg Tablet']]);
  });

  test('gives only the properties that are asked for', () => {
    expect(out(lookup('DR-1', { property: ['brandName', 'inactive'] }), 'property')).toHaveLength(2);
    expect(out(lookup('DR-1', { property: 'brandName' }), 'designation')).toEqual([]);
  });

  test('takes a coding with POST', () => {
    const { body } = ask<Parameters>('/CodeSystem/$lookup', {}, input([{ name: 'coding', valueCoding: { system: PRODUCTS, code: 'DR-1' } }]));
    expect(out(body, 'display')[0]!.valueString).toBe('Amoxicillin 500 mg Capsule [Amoxil]');
  });

  test.each([
    [{ system: PRODUCTS, code: 'NOPE' }, 404, 'invalid-code'], [{ system: 'http://nope', code: '1' }, 404, 'not-found'], [{ system: PRODUCTS, code: 'DR-1', version: '1' }, 404, 'not-found'], [{ code: 'DR-1' }, 400, 'invalid-data'],
  ])('%j is refused', (query, status, kind) => {
    const said = ask<OperationOutcome>('/CodeSystem/$lookup', query);
    expect(said.status).toBe(status);
    expect(said.body.issue[0]!.details!.coding![0]!.code).toBe(kind);
  });
});

describe('$expand', () => {
  const find = (id: string, query: Record<string, string> = {}) => ask<ValueSet>('/ValueSet/$expand', { url: `${BASE}/ValueSet/${id}`, ...query }).body;

  test('each kind has its value set, without what is for animals', () => {
    expect(codes(find('ph-vaccines'))).toEqual(['BR-1']);
    expect(codes(find('ph-devices'))).toEqual(['MDR-1']);
    expect(codes(find('ph-animal-products'))).toEqual(['VR-1']);
    expect(codes(find('ph-medicines'))).not.toContain('VR-1');
    expect(ask<ValueSet>('/ValueSet/ph-vaccines/$expand').body.expansion!.total).toBe(1);
  });

  test('every word has to begin a word, in any order, in the name, the brand, shorthand or the number', () => {
    expect(codes(find('ph-medicines', { filter: '500 amox' }))).toEqual(['DR-1', 'DR-3']);
    expect(codes(find('ph-medicines', { filter: 'biogesic' }))).toEqual(['DR-4']);
    expect(codes(find('ph-medicines', { filter: 'acetaminophen' }))).toEqual(['DR-4', 'DR-90']);
    expect(codes(find('ph-medicines', { filter: 'EPO' }))).toEqual(['BR-2']);
    expect(codes(find('ph-medicines', { filter: 'dr-4' }))).toEqual(['DR-4']);
    for (const filter of ['oxil', '***']) expect(find('ph-medicines', { filter }).expansion).toMatchObject({ total: 0 });
  });

  test('epoetin is there without its kind', () => {
    const { contains } = find('ph-generics', { filter: 'epo', includeDesignations: 'true' }).expansion!;
    expect(contains!.map((one) => [one.code, one.display])).toEqual([['epoetin', 'Epoetin'], ['epoetin-alfa', 'Epoetin Alfa']]);
    expect(contains![0]!.designation!.map((one) => one.value)).toEqual(['EPO', 'erythropoietin']);
  });

  test('gives pages', () => {
    const all = codes(find('ph-medicines'));
    const page = find('ph-medicines', { count: '2', offset: '1' });
    expect(codes(page)).toEqual(all.slice(1, 3));
    expect(page.expansion).toMatchObject({ total: all.length, offset: 1 });
    expect(find('ph-medicines', { count: '0' }).expansion).not.toHaveProperty('contains', expect.anything());
    expect(find('ph-medicines', { offset: '99' }).expansion).toMatchObject({ total: all.length, offset: 99 });
    expect(ask('/ValueSet/$expand', { url: `${PRODUCTS}/vs`, count: '-1' }).status).toBe(400);
  });

  test('expired and withdrawn ones are marked, and can be left out', () => {
    const { contains } = find('ph-medicines').expansion!;
    expect(contains!.filter((one) => one.inactive).map((one) => one.code)).toEqual(['DR-4', 'DR-90']);
    expect(codes(find('ph-medicines', { activeOnly: 'true' }))).not.toContain('DR-4');
  });

  test('a definition that is sent finds the products of an ingredient, and those without a brand', () => {
    const products = (...filter: [string, string, string][]) => codes(ask<ValueSet>('/ValueSet/$expand', {}, inline({ include: [{ system: PRODUCTS, filter: filter.map(([name, op, value]) => ({ property: name, op, value })) }] })).body);
    expect(products(['ingredient', '=', '723'])).toEqual(['DR-1', 'DR-2', 'DR-3', 'VR-1']);
    expect(products(['ingredient', '=', `${RXNORM}|723`], ['species', '=', 'human'], ['brandName', 'exists', 'false'])).toEqual(['DR-2']);
    expect(products(['ingredient', '=', `${RXNORM}#161`])).toEqual(['DR-4', 'DR-90']);
    expect(products(['ingredient', 'in', '161,17767'])).toEqual(['DR-4', 'DR-7', 'DR-90']);
    expect(products(['generic', '=', 'multivitamins'])).toEqual(['DRHR-1']);
    expect(products(['strengthValue', '=', '500'])).toEqual(['DR-1', 'DR-4']);
  });

  test('takes lists, exclusions, other value sets and what is below a generic', () => {
    const expand = (compose: object, ...more: object[]) => codes(ask<ValueSet>('/ValueSet/$expand', {}, inline(compose, ...more)).body);
    expect(expand({ include: [{ system: PRODUCTS, concept: [{ code: 'DR-4' }, { code: 'NOPE' }, { code: 'DR-1' }, { code: 'DR-1' }] }] })).toEqual(['DR-4', 'DR-1']);
    expect(expand({ include: [{ valueSet: [`${BASE}/ValueSet/ph-vaccines`] }, { system: PRODUCTS, concept: [{ code: 'DR-1' }] }] })).toEqual(['BR-1', 'DR-1']);
    expect(expand({ include: [{ system: PRODUCTS, filter: [{ property: 'ingredient', op: '=', value: '723' }] }], exclude: [{ system: PRODUCTS, filter: [{ property: 'species', op: '=', value: 'animal' }] }] })).toEqual(['DR-1', 'DR-2', 'DR-3']);
    expect(expand({ include: [{ system: GENERICS, filter: [{ property: 'concept', op: 'is-a', value: 'epoetin' }] }] })).toEqual(['epoetin', 'epoetin-alfa']);
    expect(expand({ include: [{ system: GENERICS, filter: [{ property: 'concept', op: 'descendent-of', value: 'epoetin' }] }] })).toEqual(['epoetin-alfa']);
  });

  test('gives the properties and names that are asked for', () => {
    const [first] = find('ph-medicines', { filter: 'amoxil', property: 'brandName', includeDesignations: 'true' }).expansion!.contains!;
    expect(first!.extension![0]!.extension).toEqual([{ url: 'code', valueCode: 'brandName' }, { url: 'value', valueString: 'Amoxil' }]);
    expect(first!.designation).toEqual([{ language: 'en', value: 'Amoxicillin' }, { language: 'en', value: 'Amoxil' }]);
  });

  test('says so instead of sending too much, or something else than was asked', () => {
    const many = service(buildTable({ ...sources, drugs: Array.from({ length: LARGEST_PAGE + 1 }, (_, i) => drug(`DR-${i}`, 'Amoxicillin')) }));
    const expand = (query: string) => many.respond({ method: 'GET', path: '/ValueSet/ph-medicines/$expand', query: new URLSearchParams(query) });
    expect(expand('')).toMatchObject({ status: 422, body: { issue: [{ code: 'too-costly' }] } });
    expect((expand('count=5000').body as ValueSet).expansion!.contains).toHaveLength(LARGEST_PAGE);
    expect(ask('/ValueSet/$expand', { url: 'http://nope' }).status).toBe(404);
    expect(ask('/ValueSet/$expand').status).toBe(400);
    expect(ask('/ValueSet/$expand', { url: PRODUCTS, date: '2020' }).status).toBe(422);
    expect(ask('/ValueSet/$expand', {}, inline({ include: [{ system: PRODUCTS, filter: [{ property: 'nope', op: '=', value: '1' }] }] })).status).toBe(422);
    expect(ask('/ValueSet/$expand', {}, inline({ include: [{ system: PRODUCTS, filter: [{ property: 'brandName', op: 'regex', value: '(?=a)a' }] }] })).status).toBe(422);
    for (const compose of [{}, { include: [] }, { include: [{}] }, { include: [null] }, { include: [{ system: PRODUCTS, filter: [{}] }] }, { include: 'x' }]) expect([400, 422]).toContain(ask('/ValueSet/$expand', {}, inline(compose)).status);
  });
});

describe('$validate-code', () => {
  const result = (said: Parameters) => out(said, 'result')[0]!.valueBoolean;
  const check = (query: Record<string, string>) => ask<Parameters>('/CodeSystem/$validate-code', { url: PRODUCTS, ...query }).body;

  test('knows a code and its names', () => {
    expect(result(check({ code: 'DR-1' }))).toBe(true);
    expect(result(check({ url: `${PRODUCTS}|${table.version}`, code: 'DR-1' }))).toBe(true);
    expect(result(check({ url: `${PRODUCTS}|unavailable`, code: 'DR-1' }))).toBe(false);
    for (const display of ['amoxil', 'Amoxicillin', 'Amoxicillin 500 mg  Capsule [AMOXIL]']) expect(result(check({ code: 'DR-1', display }))).toBe(true);
    const wrong = check({ code: 'DR-1', display: 'Ibuprofen' });
    expect(result(wrong)).toBe(false);
    expect((out(wrong, 'issues')[0]!.resource as OperationOutcome).issue[0]!.details!.coding![0]!.code).toBe('invalid-display');
    expect(result(check({ code: 'NOPE' }))).toBe(false);
    expect(result(check({ url: 'http://nope', code: '1' }))).toBe(false);
  });

  test('warns about one that has expired or is gone', () => {
    const said = check({ code: 'DR-4' });
    expect([result(said), out(said, 'inactive')[0]!.valueBoolean]).toEqual([true, true]);
    expect(out(check({ code: 'DR-90' }), 'message')[0]!.valueString).toMatch(/not in the registry any more/);
  });

  test('says whether a code is in a value set', () => {
    const inside = (query: Record<string, string>) => ask<Parameters>('/ValueSet/$validate-code', { url: `${BASE}/ValueSet/ph-vaccines`, ...query }).body;
    expect(result(inside({ system: PRODUCTS, code: 'BR-1' }))).toBe(true);
    expect(result(inside({ code: 'BR-1' }))).toBe(true);
    expect(result(inside({ system: PRODUCTS, code: 'DR-1' }))).toBe(false);
    const concept = input([{ name: 'url', valueUri: `${BASE}/ValueSet/ph-vaccines` }, { name: 'codeableConcept', valueCodeableConcept: { coding: [{ system: 'http://nope', code: '1' }, { system: PRODUCTS, code: 'BR-1' }] } }]);
    expect(result(ask<Parameters>('/ValueSet/$validate-code', {}, concept).body)).toBe(true);
  });
});

test('$subsumes', () => {
  const outcome = (codeA: string, codeB: string) => ask<Parameters>('/CodeSystem/$subsumes', { system: GENERICS, codeA, codeB }).body.parameter![0]!.valueCode;
  expect([outcome('epoetin', 'epoetin'), outcome('epoetin', 'epoetin-alfa'), outcome('epoetin-alfa', 'epoetin'), outcome('epoetin', 'amoxicillin')]).toEqual(['equivalent', 'subsumes', 'subsumed-by', 'not-subsumed']);
});

describe('$translate', () => {
  const matches = (query: Record<string, string>) => {
    const { body } = ask<Parameters>('/ConceptMap/$translate', query);
    expect(out(body, 'result')[0]!.valueBoolean).toBe(out(body, 'match').length > 0);
    return out(body, 'match').map(({ part }) => [part![0]!.valueCode, part![1]!.valueCoding!.code]);
  };
  test('to RxNorm and CVX, and back', () => {
    expect(matches({ system: PRODUCTS, code: 'DR-3', targetsystem: RXNORM })).toEqual([['wider', '19711']]);
    expect(matches({ system: PRODUCTS, code: 'BR-1' })).toEqual([['wider', '90']]);
    expect(out(ask<Parameters>('/ConceptMap/$translate', { system: PRODUCTS, code: 'BR-1' }).body, 'match')[0]?.part?.[1]?.valueCoding).toMatchObject({ version: CVX_VERSION });
    expect(matches({ system: GENERICS, code: 'amoxicillin-and-clavulanic-acid' })).toEqual([['equivalent', '19711']]);
    // The salt is part of this name and not of the ingredient.
    expect(matches({ system: GENERICS, code: 'amlodipine-besilate' })).toEqual([['wider', '17767']]);
    expect(matches({ url: `${BASE}/ConceptMap/ph-fda-to-rxnorm`, system: RXNORM, code: '161', reverse: 'true' })).toEqual([['narrower', 'DR-4'], ['narrower', 'DR-90']]);
    expect(matches({ system: PRODUCTS, code: 'DR-8' })).toEqual([]);
    expect(ask('/ConceptMap/$translate', { url: 'http://nope', system: PRODUCTS, code: 'DR-1' }).status).toBe(404);
  });

  test.each([
    [RXNORM, '723', rxnorm.version],
    ['http://hl7.org/fhir/sid/cvx', '90', CVX_VERSION],
  ])('checks the reverse input version for %s', (system, code, version) => {
    const query = { system, code, reverse: 'true' };
    expect(matches({ ...query, version }).length).toBeGreaterThan(0);
    expect(ask('/ConceptMap/$translate', { ...query, version: 'unavailable' }).status).toBe(404);
    const coding = input([{ name: 'coding', valueCoding: { system, code, version: 'unavailable' } }]);
    expect(ask('/ConceptMap/$translate', { reverse: 'true' }, coding).status).toBe(404);
  });

  test('forward matches stop at the documented limit', () => {
    const translate = (count: number) => ask<Parameters & OperationOutcome>('/ConceptMap/$translate', {}, input([
      { name: 'codeableConcept', valueCodeableConcept: { coding: Array.from({ length: count }, () => ({ system: PRODUCTS, code: 'DR-1' })) } },
    ]));
    expect(out(translate(LARGEST_PAGE).body, 'match')).toHaveLength(LARGEST_PAGE);
    expect(translate(LARGEST_PAGE + 1)).toMatchObject({ status: 422, body: { issue: [{ code: 'too-costly' }] } });
  });
});

describe('what there is', () => {
  test('the statements name what is answered', () => {
    const said = ask<{ rest: { resource: { type: string; operation: { name: string }[] }[] }[] }>('/metadata').body;
    expect(said.rest[0]!.resource.map((one) => [one.type, one.operation.map(({ name }) => name)])).toEqual([['CodeSystem', ['lookup', 'validate-code', 'subsumes']], ['ValueSet', ['expand', 'validate-code']], ['ConceptMap', ['translate']]]);
    expect(ask<{ resourceType: string }>('/metadata', { mode: 'terminology' }).body.resourceType).toBe('TerminologyCapabilities');
  });

  test('search and read', () => {
    const search = (path: string, query: Record<string, string>) => ask<Bundle>(path, query).body;
    expect(search('/CodeSystem', { url: PRODUCTS, _summary: 'true' })).toMatchObject({ total: 1, entry: [{ resource: { id: 'ph-fda', meta: { tag: [{ code: 'SUBSETTED' }] } } }] });
    expect(search('/ValueSet', { 'title:contains': 'vaccines' }).total).toBe(2);
    expect(search('/ValueSet', { url: 'http://nope' })).not.toHaveProperty('entry');
    expect(ask('/CodeSystem/ph-fda')).toMatchObject({ status: 200, body: { content: 'not-present', meta: { tag: [{ code: 'SUBSETTED' }] } } });
    expect(ask('/CodeSystem/ph-fda').body).not.toHaveProperty('concept');
    expect(ask<ConceptMap>('/ConceptMap/ph-fda-to-cvx').body.group).toEqual([
      expect.objectContaining({ sourceVersion: table.version, targetVersion: CVX_VERSION, element: [expect.objectContaining({ code: 'BR-1' })] }),
    ]);
    expect(ask('/ValueSet/nope').status).toBe(404);
    expect(ask('/Patient').status).toBe(404);
  });

  test('nothing can be written', () => {
    for (const method of ['PUT', 'DELETE', 'PATCH']) expect(ask('/CodeSystem/ph-fda', {}, {}, method).status).toBe(405);
    expect(ask('/CodeSystem', {}, { resourceType: 'CodeSystem' }).status).toBe(405);
  });

  test('the whole list has every property that it declares, and no other', () => {
    const whole = terminology.whole('ph-fda') as CodeSystem;
    expect(whole.concept).toHaveLength(whole.count!);
    const declared = new Set(whole.property!.map((one) => one.code));
    for (const one of whole.concept!.flatMap((concept) => concept.property!)) expect(declared).toContain(one.code);
    expect(new Set(whole.concept!.map((one) => one.code.toLowerCase())).size).toBe(whole.count);
    expect(whole.concept!.every((one) => one.display)).toBe(true);
  });

  test('a batch answers each question by itself', () => {
    const entry = [`CodeSystem/$lookup?system=${encodeURIComponent(PRODUCTS)}&code=DR-1`, 'CodeSystem/$lookup?code=x', 'http://elsewhere/x', ''].map((url) => ({ request: { method: 'GET', url } }));
    const { status, body } = ask<Bundle>('/', {}, { resourceType: 'Bundle', type: 'batch', entry });
    expect(status).toBe(200);
    expect(body.entry!.map((one) => one.response!.status)).toEqual(['200', '400', '400', '400']);
    expect(ask('/', {}, { resourceType: 'Bundle', type: 'transaction', entry: [] }).status).toBe(400);
  });
});

describe('over the web', () => {
  const send = (address: string, init: RequestInit = {}) => {
    const url = new URL(`${BASE}${address}`);
    return handle(new Request(url, init), url.pathname.slice('/fhir'.length), url.searchParams, () => terminology);
  };
  test('answers are open to every page and are kept by the network', async () => {
    const said = await send('/metadata');
    expect(said.headers.get('content-type')).toMatch('application/fhir+json');
    expect(said.headers.get('access-control-allow-origin')).toBe('*');
    expect(said.headers.get('cdn-cache-control')).toMatch('max-age=31536000');
    expect((await send('/CodeSystem/$lookup?code=1')).headers.get('cache-control')).toBe('no-store');
    expect((await send('/metadata', { method: 'OPTIONS' })).status).toBe(204);
  });
  test('refuses what it cannot give or read', async () => {
    expect((await send('/metadata', { headers: { Accept: 'application/fhir+xml' } })).status).toBe(406);
    expect((await send('/metadata?_format=xml')).status).toBe(406);
    expect((await send('/ValueSet/$expand', { method: 'POST', body: '{' })).status).toBe(400);
    expect((await send('/ValueSet/$expand', { method: 'POST', body: 'x'.repeat(1_000_001) })).status).toBe(413);
  });
  test('a form can be sent to search', async () => {
    const said = await send('/CodeSystem/_search', { method: 'POST', body: new URLSearchParams({ url: PRODUCTS }) });
    expect(((await said.json()) as Bundle).total).toBe(1);
  });
});

describe('one thing under one code', () => {
  test.each([
    ['Amlodipine (as besilate)', 'Amlodipine ( as besilate )'],
    ['Cefepime (as hydrochloride)', 'Cefepime (as hydrochloride'],
    ['Ascorbic Acid', 'Ascorbic Acid (Vitamin C)'],
    ['Dexamethasone (Vet.)', 'Dexamethasone ( Vet.)'],
    ['Epoetin Alfa', 'Epoetin Alfa (Recombinant Human Erythropoietin)'],
  ])('%s and %s', (one, other) => {
    const [a, b] = cleaned(drug('DR-1', one), drug('DR-2', other));
    expect(b!.genericCode).toEqual(a!.genericCode);
  });

  test('another substance in brackets, or another salt, stays another generic', () => {
    const [a, b, c] = cleaned(drug('DR-1', 'Insulin'), drug('DR-2', 'Insulin (Costus igneus)'), drug('DR-3', 'Insulin Lispro'));
    expect(new Set([a, b, c].map((one) => one!.genericCode!.code)).size).toBe(3);
  });

  test('an animal product is known also with a space in the brackets', () => {
    expect(cleaned(drug('DR-1', 'Ivermectin ( Vet.)'))[0]!.species).toBe('animal');
  });
});

describe('what an app has to know first', () => {
  test('a product for export only says so and is not offered as a medicine', () => {
    const [said] = cleaned(drug('DR-1', 'Ibuprofen (For Export Only)', 'Alaxan Fr "For Export Only"'));
    expect([said!.generic, said!.brand, said!.issues]).toEqual(['Ibuprofen', 'Alaxan Fr', ['export-only']]);
    expect(cleaned(drug('FR-1', 'COLLAGEN - FOR EXPORT'), drug('FR-2', 'GLUCAN (FOR LOCAL AND EXPORT MARKET)')).map((one) => one.issues)).toEqual([['export-only'], undefined]);
    const offered = ask<ValueSet>('/ValueSet/ph-medicines/$expand', { filter: 'clotrimazole' });
    expect(codes(offered.body)).toEqual([]);
    expect(codes(ask<ValueSet>('/ValueSet/ph-fda-products/$expand', { filter: 'clotrimazole' }).body)).toHaveLength(1);
  });

  test('a product that left the registry keeps its names and its ingredient', () => {
    const said = ask<Parameters>('/CodeSystem/$lookup', { system: 'https://thomasreyes.vercel.app/ph-fda', code: 'DR-90' }).body;
    expect(property(said, 'note')).toEqual(['withdrawn']);
    expect(property(said, 'genericName')).toEqual(['Paracetamol']);
    expect(JSON.stringify(said)).toContain('"161"');
  });

  test.each(['00', '1193768', 'Ampicillin Sodium'])('%s is no registration number', (reg) => {
    expect(cleaned(drug(reg, 'Ampicillin'))[0]!.issues).toContain('number-unlikely');
  });

  test('signs and brackets that were left over are gone', () => {
    const [said] = cleaned(drug('BR-1', 'Vaccine', 'For Dogs (&gt;15 Kg)', '[see reverse for formulation]'));
    expect([said!.brand, said!.strength]).toEqual(['For Dogs (>15 Kg)', undefined]);
  });
});

describe('a sign that was lost between two ingredients', () => {
  const name = (generic: string, strength: string) => cleaned(drug('DR-1', generic, '', strength, 'Tablet'))[0]!;

  test('is put back where the strength has an amount for each', () => {
    expect(name('Paracetamol \tAmlodipine (as besilate)', '500 mg/5 mg')).toMatchObject({ generic: 'Paracetamol + Amlodipine (as besilate)', issues: ['corrected'], fda: { generic: 'Paracetamol Amlodipine (as besilate)' } });
    expect(name('Paracetamol +\tAmlodipine\nAmoxicillin', '500 mg/5 mg/1 g per 5 mL').generic).toBe('Paracetamol + Amlodipine + Amoxicillin');
  });

  test.each([
    ['one amount', 'Paracetamol\tAmlodipine', '500 mg'],
    ['an ingredient that is not known', 'Paracetamol\tMadeupine', '500 mg/5 mg'],
    ['a name that only goes on in the next line', 'Amoxicillin (as\tTrihydrate)', '500 mg/5 mg'],
  ])('is not guessed with %s', (_, generic, strength) => {
    expect(name(generic, strength)).toMatchObject({ generic: generic.replace('\t', ' ') });
    expect(name(generic, strength).issues).toBeUndefined();
  });

  test('a second ingredient in brackets is no salt', () => {
    expect(genericKey('Amlodipine (as besilate) + Paracetamol')).toBe('amlodipine + paracetamol');
    expect(genericKey('Amlodipine (as besilate + Paracetamol)')).not.toBe('amlodipine');
    for (const open of ['Amlodipine (as besilate + Paracetamol', 'Amlodipine (as besilate and Paracetamol', 'Amlodipine (as besilate, Paracetamol']) expect(genericKey(open)).toContain('paracetamol');
    expect(genericKey('Amlodipine (as besilate')).toBe('amlodipine');
  });
});

describe('one request cannot keep the service busy', () => {
  const costly = ({ status, body }: { status: number; body: OperationOutcome }) => [status, body.issue?.[0]!.code];
  // A list as large as the real one.
  const large = service(buildTable({ ...sources, drugs: Array.from({ length: 60_000 }, (_, i) => drug(`DR-${i}`, 'Amoxicillin', `Brand ${i}`, '500 mg', 'Capsule')), corrections: [], retired: [] }));
  const post = (path: string, body: unknown) => large.respond({ method: 'POST', path, query: new URLSearchParams(), body }) as { status: number; body: OperationOutcome };
  const include = Array.from({ length: 5000 }, () => ({ system: PRODUCTS, filter: [{ property: 'kind', op: '=', value: 'medicine' }] }));
  const expansion = (compose: object) => inline(compose, { name: 'count', valueInteger: 1 });

  test('a definition with thousands of parts is refused soon', () => {
    const begun = Date.now();
    expect(costly(post('/ValueSet/$expand', expansion({ include })))).toEqual([422, 'too-costly']);
    expect(costly(post('/ValueSet/$expand', expansion({ include: include.slice(0, 1), exclude: include })))).toEqual([422, 'too-costly']);
    expect(Date.now() - begun).toBeLessThan(8000);
    expect(post('/ValueSet/$expand', expansion({ include: include.slice(0, 3) })).status).toBe(200);
  });

  test('a batch counts as one request, and the next starts anew', () => {
    const entry = Array.from({ length: 100 }, () => ({ resource: expansion({ include: include.slice(0, 20) }), request: { method: 'POST', url: 'ValueSet/$expand' } }));
    const said = post('/', { resourceType: 'Bundle', type: 'batch', entry }).body as unknown as Bundle;
    const statuses = said.entry!.map((one) => one.response!.status.slice(0, 3));
    expect([statuses[0], statuses.at(-1)]).toEqual(['200', '422']);
    expect(post('/ValueSet/$expand', expansion({ include: include.slice(0, 3) })).status).toBe(200);
  });

  test('thousands of parameters are refused', () => {
    expect(costly(ask<OperationOutcome>('/CodeSystem/$lookup', { system: PRODUCTS, code: 'DR-1', property: Array.from({ length: 20_000 }, () => 'x') }))).toEqual([422, 'too-costly']);
  });
});

describe('what a request names is what is answered', () => {
  const said = (path: string, query: Record<string, string>) => ask<Parameters & OperationOutcome>(path, query);
  const result = (path: string, query: Record<string, string>) => out(said(path, query).body, 'result')[0]?.valueBoolean;

  test('a version that is not here is not answered with another', () => {
    const map = `${BASE}/ConceptMap/ph-fda-to-rxnorm`;
    const asked = { system: PRODUCTS, code: 'DR-1' };
    expect(said('/ValueSet/ph-medicines/$expand', { valueSetVersion: '1', count: '1' }).status).toBe(404);
    expect(result('/ConceptMap/$translate', { ...asked, url: `${map}|${table.version}` })).toBe(true);
    expect(said('/ConceptMap/$translate', { ...asked, url: `${map}|1` }).status).toBe(404);
    expect(said('/ConceptMap/$translate', { ...asked, url: map, conceptMapVersion: '1' }).status).toBe(404);
    expect(said('/ConceptMap/$translate', { ...asked, version: '1' }).status).toBe(404);
    const codings = (version?: string) => input([{ name: 'codingA', valueCoding: { system: GENERICS, code: 'epoetin' } }, { name: 'codingB', valueCoding: { system: GENERICS, code: 'epoetin-alfa', version } }]);
    expect(ask('/CodeSystem/$subsumes', {}, codings()).status).toBe(200);
    expect(ask('/CodeSystem/$subsumes', {}, codings('1')).status).toBe(404);
  });

  test('a code of another system does not make a code of this one good', () => {
    const both = (...coding: object[]) => input([{ name: 'url', valueUri: GENERICS }, { name: 'codeableConcept', valueCodeableConcept: { coding } }]);
    const product = { system: PRODUCTS, code: 'DR-1' };
    expect(out(ask<Parameters>('/CodeSystem/$validate-code', {}, both(product, { system: GENERICS, code: 'nothing' })).body, 'result')[0]!.valueBoolean).toBe(false);
    expect(ask('/CodeSystem/$validate-code', {}, both(product)).status).toBe(400);
  });

  test('back from RxNorm, only what the value set takes in', () => {
    const back = (target: string) => out(said('/ConceptMap/$translate', { system: RXNORM, code: '723', reverse: 'true', target }).body, 'match').map((one) => one.part!.find(({ name }) => name === 'concept')!.valueCoding!.code);
    expect(back(PRODUCTS)).toContain('VR-1');
    const medicines = back(`${BASE}/ValueSet/ph-medicines`);
    expect(medicines).toContain('DR-1');
    expect(medicines).not.toContain('VR-1');
  });

  test('a generic that only withdrawn products have is not active', () => {
    const old = service(buildTable({ ...sources, retired: [...sources.retired, { ...sources.retired[0]!, reg: 'DR-91', generic: 'Oldamine' }] }));
    const inactive = (code: string) => property(old.respond({ method: 'GET', path: '/CodeSystem/$lookup', query: new URLSearchParams({ system: GENERICS, code }) }).body as Parameters, 'inactive');
    expect([inactive('oldamine'), inactive('paracetamol')]).toEqual([[true], [false]]);
  });

  test('a form may say the format', async () => {
    const form = (body: string) => handle(new Request(`${BASE}/CodeSystem`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/fhir+xml' }, body }), '/CodeSystem/_search', new URLSearchParams(), () => terminology);
    expect((await form('_format=json')).status).toBe(200);
    expect((await form('_format=xml')).status).toBe(406);
  });
});

describe('lists that come with a question', () => {
  const URL = 'urn:test:list';
  const list = (more: object = {}) => ({ name: 'tx-resource', resource: { resourceType: 'CodeSystem', url: URL, status: 'active', content: 'complete', ...more } });
  const concept = (code: string, property: object[] = []) => ({ code, display: code, ...(property.length && { property }) });
  const set = (include: object[], more: object = {}) => ({ name: 'valueSet', resource: { resourceType: 'ValueSet', status: 'draft', compose: { include }, ...more } });
  const codes = (answer: { body: ValueSet }) => (answer.body.expansion!.contains ?? []).map((one) => one.code);
  const expand = (...parameter: object[]) => ask<ValueSet>('/ValueSet/$expand', {}, input(parameter));
  const result = (answer: { body: Parameters }) => out(answer.body, 'result')[0]!.valueBoolean;

  test('what one caller sends in is not seen by the next', () => {
    const inner = { resourceType: 'ValueSet', id: 'mine', status: 'draft', compose: { include: [{ system: URL }] } };
    expect(codes(expand(set([{ valueSet: ['#mine'] }], { contained: [inner] }), list({ concept: [concept('secret')] })))).toEqual(['secret']);
    expect(expand(set([{ valueSet: ['#mine'] }])).status).toBe(404);
  });

  test('an imported value set finds what it contains itself', () => {
    const imported = { name: 'tx-resource', resource: { resourceType: 'ValueSet', url: 'urn:test:outer', status: 'draft', contained: [{ resourceType: 'ValueSet', id: 'in', status: 'draft', compose: { include: [{ system: URL }] } }], compose: { include: [{ valueSet: ['#in'] }] } } };
    expect(codes(expand(set([{ valueSet: ['urn:test:outer'] }]), imported, list({ concept: [concept('a')] })))).toEqual(['a']);
  });

  test('a description without codes does not replace a list that is here', () => {
    const lookup = ask('/CodeSystem/$lookup', {}, input([{ name: 'system', valueUri: GENERICS }, { name: 'code', valueCode: 'amoxicillin' }, { name: 'tx-resource', resource: ask('/CodeSystem/ph-generic').body }]));
    expect(lookup.status).toBe(200);
  });

  test('a regular expression takes no longer than its length allows, and sees the whole code', () => {
    const long = `${'a'.repeat(64)}b`;
    const filtered = (value: string) => expand(set([{ system: URL, filter: [{ property: 'code', op: 'regex', value }] }]), list({ concept: [concept(long), concept('aa')] }));
    expect(codes(filtered('a+'))).toEqual(['aa']);
    const start = Date.now();
    expect(codes(filtered(`${'a?'.repeat(25)}${'a'.repeat(25)}`))).toEqual([]);
    expect(codes(filtered('(a|a)*(a|a)*(a|a)*c'))).toEqual([]);
    expect(Date.now() - start).toBeLessThan(2000);
    expect(filtered('(a)\\1').status).toBe(422);
  });

  test('parents and flags follow the rules of the code system', () => {
    const about = { caseSensitive: false, property: [{ code: 'gone', uri: 'http://hl7.org/fhir/concept-properties#inactive', type: 'boolean' }], concept: [concept('P'), concept('C', [{ code: 'parent', valueCode: 'p' }]), concept('Old', [{ code: 'gone', valueBoolean: true }])] };
    expect(codes(expand(set([{ system: URL, filter: [{ property: 'concept', op: 'descendent-of', value: 'P' }] }]), list(about)))).toEqual(['C']);
    expect(codes(expand(set([{ system: URL }]), list(about), { name: 'activeOnly', valueBoolean: true }))).toEqual(['P', 'C']);
  });

  test('each coding is read in its own version, and one without a version in any the value set takes', () => {
    const versions = [list({ version: '1', concept: [concept('A'), concept('B', [{ code: 'parent', valueCode: 'A' }])] }), list({ version: '2', concept: [concept('A'), concept('B')] })];
    const check = (value: object, include: object[] = [{ system: URL }]) => ask<Parameters>('/ValueSet/$validate-code', {}, input([set(include), ...versions, { name: 'codeableConcept', valueCodeableConcept: value }]));
    expect(result(check({ coding: [{ system: URL, version: '1', code: 'A' }, { system: URL, version: '2', code: 'A' }] }))).toBe(true);
    expect(result(check({ coding: [{ system: URL, code: 'B' }] }, [{ system: URL, version: '1' }, { system: URL, version: '2', concept: [{ code: 'A' }] }]))).toBe(true);
    const coding = (code: string) => ({ system: URL, version: '1', code });
    expect(out(ask<Parameters>('/CodeSystem/$subsumes', {}, input([...versions, { name: 'codingA', valueCoding: coding('A') }, { name: 'codingB', valueCoding: coding('B') }])).body, 'outcome')[0]!.valueCode).toBe('subsumes');
  });

  test('the definition and asked properties are given', () => {
    const about = { concept: [{ code: 'a', display: 'a', definition: 'the first', property: [{ code: 'status', valueCode: 'retired' }] }] };
    expect(expand(set([{ system: URL }]), list(about), { name: 'includeDefinition', valueBoolean: true }).body.compose).toBeDefined();
    const said = ask<Parameters>('/CodeSystem/$lookup', {}, input([list(about), { name: 'system', valueUri: URL }, { name: 'code', valueCode: 'a' }, { name: 'property', valueCode: 'inactive' }])).body;
    expect(property(said, 'inactive')).toEqual([true]);
  });
});

describe('what the safety review found', () => {
  const regex = (value: string) => ask('/ValueSet/$expand', {}, input([{ name: 'valueSet', resource: { resourceType: 'ValueSet', status: 'draft', compose: { include: [{ system: PRODUCTS, filter: [{ property: 'code', op: 'regex', value }] }] } } }]));

  test('a repetition of nothing is refused at once', () => {
    const start = Date.now();
    expect(regex('(((){999}){999}){999}').status).toBe(422);
    expect(Date.now() - start).toBeLessThan(1000);
  });

  test('a body nested too deeply is refused', () => {
    let deep: object = {};
    for (let i = 0; i < 5000; i++) deep = { concept: [deep] };
    expect(ask('/ValueSet/$expand', {}, input([{ name: 'valueSet', resource: deep }])).status).toBe(422);
  });

  test('an older name on a second coding does not fail a code that is right', () => {
    const check = (codings: object[]) => out(ask<Parameters>('/ValueSet/ph-medicines/$validate-code', {}, input([{ name: 'codeableConcept', valueCodeableConcept: { coding: codings } }])).body, 'result')[0]!.valueBoolean;
    const older = { system: GENERICS, code: 'amoxicillin', display: 'Previous catalog label' };
    expect(check([{ system: PRODUCTS, code: 'DR-1' }, older])).toBe(true);
    expect(check([older])).toBe(false);
  });

  test('an expansion still names the version the old way', () => {
    const said = ask<ValueSet>('/ValueSet/ph-medicines/$expand', { count: '1' }).body.expansion!.parameter!;
    expect(said.map((one) => one.name)).toEqual(expect.arrayContaining(['used-codesystem', 'version']));
  });
});
