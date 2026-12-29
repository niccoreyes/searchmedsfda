/** The code systems, value sets and maps the service offers, as FHIR R4 describes them. */
import type { CodeSystem, CodeSystemConcept, CodeSystemConceptProperty, CodeSystemProperty, ConceptMap, ValueSet, ValueSetComposeInclude } from 'fhir/r4';

import { DRUG_SYSTEM } from '../drugs/refresh';
import { CVX } from '../fhir/cvx';
import { BASE, KIND } from '../fhir/map';
import type { Amount, Code } from './clean';
import { cell, type Generic, type Table } from './table';

export const RXNORM = 'http://www.nlm.nih.gov/research/umls/rxnorm';
export const GENERIC_SYSTEM = `${BASE}/CodeSystem/ph-generic`;
export { BASE, CVX, DRUG_SYSTEM, KIND };

const PUBLISHER = 'Rx Builder';
const FDA = 'Based on the public registry of the Food and Drug Administration of the Philippines, which has not reviewed it. Check the label and the registry before use in care.';
const NLM = 'This product uses publicly available data from the U.S. National Library of Medicine (NLM), National Institutes of Health, Department of Health and Human Services; NLM is not responsible for the product and does not endorse or recommend this or any other product.';

type Type = CodeSystemProperty['type'];
interface Known {
  type: Type;
  is: string;
  uri?: string;
}
/** Names that the earlier version of this code system already had are kept. */
export const PRODUCT_PROPERTIES: Record<string, Known> = {
  inactive: { type: 'boolean', uri: 'http://hl7.org/fhir/concept-properties#inactive', is: 'The registration had expired on the date of this version. The product may still be in use. Also what left the registry, see note.' },
  kind: { type: 'string', is: 'medicine, vaccine or device.' },
  species: { type: 'string', is: 'human or animal.' },
  genericName: { type: 'string', is: 'Generic name, corrected where the registry had it in the wrong place.' },
  generic: { type: 'Coding', is: `The generic in ${GENERIC_SYSTEM}. Every way of writing the same generic has one code.` },
  ingredient: { type: 'Coding', is: `Every ingredient the generic name says. The code is that of RxNorm where it is certain, and otherwise one of ${GENERIC_SYSTEM}. Absent where the name cannot be read, as of most supplements.` },
  vaccine: { type: 'Coding', is: 'CVX code of the vaccine.' },
  brandName: { type: 'string', is: 'Brand name. A product without it is registered under its generic name only.' },
  dosageStrength: { type: 'string', is: 'Strength as text.' },
  strengthValue: { type: 'decimal', is: 'Strength of a product with one ingredient: the number.' },
  strengthUnit: { type: 'string', is: 'Unit of strengthValue, in UCUM.' },
  strengthPerValue: { type: 'decimal', is: 'What the strength is in, as 5 in 250 mg/5 mL.' },
  strengthPerUnit: { type: 'string', is: 'Unit of strengthPerValue, in UCUM.' },
  dosageForm: { type: 'string', is: 'Dosage form.' },
  classification: { type: 'string', is: 'prescription, over-the-counter, household-remedy, supplement or medical-device.' },
  pharmacologicCategory: { type: 'string', is: 'Pharmacologic category, as registered.' },
  manufacturer: { type: 'string', is: 'Manufacturer, as registered.' },
  expiryDate: { type: 'dateTime', is: 'Last day of the registration, not of the product in the box.' },
  note: { type: 'string', is: 'corrected: a name was corrected, by hand or where a line break had taken the place of the sign between two ingredients. fdaGenericName and fdaBrandName have what the registry says. listed-twice: two rows of the registry have this number. generic-missing: no generic name is registered. generic-incomplete: an ingredient seems to be left out. withdrawn: an earlier version of the registry had it and this one does not. number-unlikely: this does not look like a registration number. strength-on-label: the registry refers to the paper for the strength. export-only: registered for export only, not to be sold in the Philippines.' },
  fdaGenericName: { type: 'string', is: 'What the registry says, where genericName differs.' },
  fdaBrandName: { type: 'string', is: 'What the registry says, where brandName differs.' },
  fdaDosageStrength: { type: 'string', is: 'What the registry says, where dosageStrength differs.' },
  fdaDosageForm: { type: 'string', is: 'What the registry says, where dosageForm differs.' },
  fdaClassification: { type: 'string', is: 'What the registry says, where it is more than another way of writing classification.' },
};
export const GENERIC_PROPERTIES: Record<string, Known> = {
  inactive: { type: 'boolean', uri: 'http://hl7.org/fhir/concept-properties#inactive', is: 'No product of the list has it any more.' },
  parent: { type: 'code', uri: 'http://hl7.org/fhir/concept-properties#parent', is: 'The generic without what this one adds, as epoetin of epoetin alfa.' },
  ingredient: PRODUCT_PROPERTIES.ingredient!,
};
const declared = (known: Record<string, Known>): CodeSystemProperty[] => Object.entries(known).map(([code, { type, uri, is }]) => ({ code, ...(uri && { uri }), description: is, type }));

const coded = (code: string, system: string, one: Code, version?: string): CodeSystemConceptProperty => ({ code, valueCoding: { system, code: one.code, display: one.display, ...(version && { version }) } });
const OWN = 'own:';
const ingredient = (table: Table, id: string) => (id.startsWith(OWN) ? coded('ingredient', GENERIC_SYSTEM, { code: id.slice(OWN.length), display: table.concepts[id]! }) : coded('ingredient', RXNORM, { code: id, display: table.concepts[id]! }, table.rxnorm));
const KINDS: Record<string, string> = { medicine: 'Medicine', vaccine: 'Vaccine', device: 'Device or supply' };

export function productConcept(table: Table, row: number): CodeSystemConcept {
  const get = <T = string>(name: string) => cell<T>(table, name, row);
  const text = (code: string, value: string | undefined): CodeSystemConceptProperty[] => (value ? [{ code, valueString: value }] : []);
  const generic = get('generic');
  const brand = get('brand');
  const code = cell<string>(table, 'genericCode', row);
  const amount = get<Amount>('amount');
  const expires = get('expires');
  const vaccine = get<Code>('cvx');
  return {
    code: get('code')!,
    display: get('display')!,
    ...((generic || brand) && { designation: [...new Set([generic, brand])].filter((one) => one).map((value) => ({ language: 'en', value: value! })) }),
    property: [
      { code: 'inactive', valueBoolean: get<boolean>('inactive')! },
      ...text('kind', get('kind')),
      ...text('species', get('species')),
      ...text('genericName', generic),
      ...(code ? [coded('generic', GENERIC_SYSTEM, { code, display: get('genericDisplay')! })] : []),
      ...(get<string[]>('ingredients') ?? []).map((id) => ingredient(table, id)),
      ...(vaccine ? [coded('vaccine', CVX, vaccine, table.cvx)] : []),
      ...text('brandName', brand),
      ...text('dosageStrength', get('strength')),
      ...(amount ? [{ code: 'strengthValue', valueDecimal: amount.value }, { code: 'strengthUnit', valueString: amount.unit }] : []),
      ...(amount?.perUnit ? [{ code: 'strengthPerValue', valueDecimal: amount.perValue! }, { code: 'strengthPerUnit', valueString: amount.perUnit }] : []),
      ...text('dosageForm', get('form')),
      ...text('classification', get('classification')),
      ...text('pharmacologicCategory', get('category')),
      ...text('manufacturer', get('manufacturer')),
      ...(expires ? [{ code: 'expiryDate', valueDateTime: expires }] : []),
      ...(get<string[]>('issues') ?? []).flatMap((one) => text('note', one)),
      ...text('fdaGenericName', get('fdaGeneric')),
      ...text('fdaBrandName', get('fdaBrand')),
      ...text('fdaDosageStrength', get('fdaStrength')),
      ...text('fdaDosageForm', get('fdaForm')),
      ...text('fdaClassification', get('fdaClassification')),
    ],
  };
}

export const genericConcept = (table: Table, { code, display, also = [], parent, ingredients = [], inactive = false }: Generic): CodeSystemConcept => ({
  code,
  display,
  ...(also.length && { designation: also.map((value) => ({ language: 'en', value })) }),
  property: [
    { code: 'inactive', valueBoolean: inactive },
    ...(parent ? [{ code: 'parent', valueCode: parent }] : []),
    // One that is its own ingredient says nothing more.
    ...ingredients.filter((id) => id !== OWN + code).map((id) => ingredient(table, id)),
  ],
});

const about = (table: Table) => ({ version: table.version, status: 'active' as const, experimental: false, date: table.date, publisher: PUBLISHER, contact: [{ telecom: [{ system: 'url' as const, value: 'https://github.com/niccoreyes/searchmedsfda' }] }], jurisdiction: [{ coding: [{ system: 'urn:iso:std:iso:3166', code: 'PH', display: 'Philippines' }] }] });
const FILTER = { operator: ['=', 'in', 'not-in', 'exists'] as ('=' | 'in' | 'not-in' | 'exists')[], value: 'The value, or values with commas between. For a Coding system#code, system|code, or the code alone.' };

/** All codes of the products. The earlier copy on another server had this address too. */
const PRODUCT_SET = `${DRUG_SYSTEM}/vs`;
export const productSystem = (table: Table): CodeSystem => ({
  resourceType: 'CodeSystem',
  id: 'ph-fda',
  url: DRUG_SYSTEM,
  ...about(table),
  name: 'PhilippineFdaProducts',
  title: 'Products registered with the FDA of the Philippines',
  description: `Medicines, vaccines and devices by registration number. ${FDA} Text that was cleaned is kept beside as the registry has it, in the properties that begin with fda.`,
  copyright: NLM,
  caseSensitive: false,
  valueSet: PRODUCT_SET,
  compositional: false,
  versionNeeded: false,
  content: 'complete',
  count: table.count,
  filter: Object.entries(PRODUCT_PROPERTIES).map(([code, { is }]) => ({ code, description: is, ...FILTER })),
  property: declared(PRODUCT_PROPERTIES),
});
export const genericSystem = (table: Table): CodeSystem => ({
  resourceType: 'CodeSystem',
  id: 'ph-generic',
  url: GENERIC_SYSTEM,
  ...about(table),
  name: 'PhilippineGenerics',
  title: 'Generic names of products registered with the FDA of the Philippines',
  description: `One code for each generic, however the registry writes it. The code is made from the name, so it stays the same between versions. ${FDA}`,
  copyright: NLM,
  caseSensitive: true,
  valueSet: `${BASE}/ValueSet/ph-generics`,
  hierarchyMeaning: 'is-a',
  compositional: false,
  versionNeeded: false,
  content: 'complete',
  count: table.generics.length,
  filter: Object.entries(GENERIC_PROPERTIES).map(([code, { is }]) => ({ code, description: is, ...FILTER })),
  property: declared(GENERIC_PROPERTIES),
});
export const kindSystem = (): CodeSystem => ({
  resourceType: 'CodeSystem',
  id: 'item-kind',
  url: KIND,
  version: '1.0.0',
  name: 'ItemKind',
  title: 'Kinds of prescribed items of Rx Builder',
  status: 'active',
  experimental: false,
  date: '2026-12-26',
  publisher: PUBLISHER,
  description: 'What the prescriber said a line of the prescription is.',
  caseSensitive: true,
  content: 'complete',
  count: 3,
  concept: Object.entries(KINDS).map(([code, display]) => ({ code, display })),
});

export function valueSets(table: Table): ValueSet[] {
  const set = (id: string, name: string, title: string, description: string, include: ValueSetComposeInclude, exclude?: ValueSetComposeInclude, url = `${BASE}/ValueSet/${id}`): ValueSet => ({ resourceType: 'ValueSet', id, url, ...about(table), name, title, description, compose: { include: [include], ...(exclude && { exclude: [exclude] }) } });
  const of = (kind: string, species = 'human'): ValueSetComposeInclude => ({ system: DRUG_SYSTEM, filter: [{ property: 'kind', op: '=', value: kind }, { property: 'species', op: '=', value: species }] });
  const abroad: ValueSetComposeInclude = { system: DRUG_SYSTEM, filter: [{ property: 'note', op: '=', value: 'export-only' }] };
  return [
    set('ph-medicines', 'PhilippineMedicines', 'Medicines for people registered in the Philippines', 'For Medication.code and for medication[x] of MedicationRequest, MedicationStatement, MedicationAdministration and MedicationDispense.', of('medicine'), abroad),
    set('ph-vaccines', 'PhilippineVaccines', 'Vaccines for people registered in the Philippines', 'For Immunization.vaccineCode and ImmunizationRecommendation.recommendation.vaccineCode. The map ph-fda-to-cvx gives the CVX code to send beside it.', of('vaccine'), abroad),
    set('ph-devices', 'PhilippineDevices', 'Medical devices registered in the Philippines', 'For DeviceRequest.code and Device.type. The code is a registration, not the identifier of one device.', of('device'), abroad),
    set('ph-animal-products', 'PhilippineAnimalProducts', 'Products for animals registered in the Philippines', 'Not for prescribing to people.', { system: DRUG_SYSTEM, filter: [{ property: 'species', op: '=', value: 'animal' }] }, abroad),
    set('ph-generics', 'PhilippineGenericNames', 'Generic names of medicines and vaccines registered in the Philippines', 'For prescribing by generic name, without a brand.', { system: GENERIC_SYSTEM }),
    set('ph-fda-products', 'PhilippineFdaProductsAll', 'All products registered with the FDA of the Philippines', 'Everything in the code system: medicines, vaccines and devices, for people and for animals, also those for export only.', { system: DRUG_SYSTEM }, undefined, PRODUCT_SET),
  ];
}

export interface Mapping {
  id: string;
  source: string;
  target: string;
  targetVersion: string;
  resource: ConceptMap;
}
export function maps(table: Table): Mapping[] {
  const map = (id: string, name: string, title: string, description: string, source: string, sourceUri: string, target: string): Mapping => ({
    id,
    source,
    target,
    targetVersion: target === CVX ? table.cvx : table.rxnorm,
    resource: { resourceType: 'ConceptMap', id, url: `${BASE}/ConceptMap/${id}`, ...about(table), name, title, description, copyright: NLM, sourceUri },
  });
  return [
    map('ph-fda-to-rxnorm', 'PhilippineFdaToRxNorm', 'Registered products to RxNorm ingredients', 'The ingredient of a product, or the combination of its ingredients. The target is wider: it has no strength, form or brand.', DRUG_SYSTEM, PRODUCT_SET, RXNORM),
    map('ph-fda-to-cvx', 'PhilippineFdaToCvx', 'Registered vaccines to CVX', 'The kind of vaccine. The target is wider: it does not name the product.', DRUG_SYSTEM, `${BASE}/ValueSet/ph-vaccines`, CVX),
    map('ph-generic-to-rxnorm', 'PhilippineGenericToRxNorm', 'Generic names to RxNorm ingredients', 'Equivalent where RxNorm has the same ingredient or combination, wider where the generic name also says the salt.', GENERIC_SYSTEM, `${BASE}/ValueSet/ph-generics`, RXNORM),
  ];
}
