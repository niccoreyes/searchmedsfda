import type { CodeableConcept, Coding, Medication, MedicationIngredient, MedicationRequest, Ratio, ServiceRequest } from 'fhir/r4';

import { ABSENT, NAMES, OPTIONAL, PRINTED, type Request } from './map';

/**
 * A medicine as an order carries it to a record that takes a FHIR Medication: the product in a contained
 * resource, with its substances, strength and form, and no extension of this app. Saved forms and backups keep
 * the older shape, and both are read.
 */
const ORIGINAL = 'http://hl7.org/fhir/StructureDefinition/originalText';
const UCUM = 'http://unitsofmeasure.org';
const ID = 'medication';
/** R4 has no element for a test the patient may leave out, so the order says it in words. */
const OPTIONAL_NOTE = 'Optional test';
const UNITS: Record<string, string> = { mg: 'mg', g: 'g', mcg: 'ug', 'µg': 'ug', ug: 'ug', ml: 'mL', l: 'L', iu: '[iU]' };
/** Forms of which one is one unit, so that "500 mg" means per one of them. */
const COUNTED = /\b(tablet|capsule|caplet|lozenge|suppository|sachet|patch)\b/i;
const AMOUNT = /^(\d+(?:\.\d+)?) ?(mg|mcg|µg|ug|g|iu)$/i;
const RATIO = /^(\d+(?:\.\d+)?) ?(mg|mcg|µg|ug|g|iu|ml) ?\/ ?(\d+(?:\.\d+)?)? ?(ml|l|g)$/i;

const quantity = (value: string, unit: string) => ({ value: Number(value), unit, system: UCUM, code: UNITS[unit.toLowerCase()]! });

/** The words as typed, always, and the numbers beside them only where they can be read in one way. */
function strengthOf(text: string, form: string): Ratio {
  const extension = [{ url: ORIGINAL, valueString: text }];
  const [, value, unit, per, of] = RATIO.exec(text) ?? [];
  if (value) return { extension, numerator: quantity(value, unit!), denominator: quantity(per ?? '1', of!) };
  const [, one, unitOfOne] = AMOUNT.exec(text) ?? [];
  if (one && COUNTED.test(form)) return { extension, numerator: quantity(one, unitOfOne!), denominator: { value: 1 } };
  return { extension };
}

const balanced = (text: string) => text.split('(').length === text.split(')').length;

/** Several substances are told apart only where each name has a plain amount of its own. */
function ingredientsOf(generic: string, strength: string, form: string): MedicationIngredient[] {
  const names = generic.split(/\s*\+\s*/);
  const amounts = strength.split(/\s*[+/]\s*/);
  // "1 mg/1 g" of a cream is a concentration, so only a counted form holds one amount of each.
  if (names.length > 1 && COUNTED.test(form) && amounts.length === names.length && names.every((name) => name && balanced(name)) && amounts.every((amount) => AMOUNT.test(amount)))
    return names.map((name, at) => ({ itemCodeableConcept: { text: name }, strength: strengthOf(amounts[at]!, form) }));
  if (!generic && !strength) return [];
  // R4 asks every ingredient for its substance, and with a brand alone it is not known here.
  const itemCodeableConcept: CodeableConcept = generic ? { text: generic } : { extension: [{ url: ABSENT, valueCode: 'unknown' }] };
  return [{ itemCodeableConcept, ...(strength && { strength: strengthOf(strength, form) }) }];
}

const named = (concept: CodeableConcept | undefined, name: keyof typeof NAMES) => concept?.extension?.find(({ url }) => url === NAMES[name])?.valueString ?? '';
const brandOf = (brand: string) => (brand.toLowerCase() === 'none' ? '' : brand);

/**
 * The order as a record that takes a Medication gets it. A lab test says in a note that it is optional, and loses how
 * its page is printed.
 */
export function asMedication<T extends { resourceType?: string }>(resource: T): T {
  const request = resource as unknown as Request;
  if (request.resourceType === 'ServiceRequest') {
    const { extension, note = [], ...rest } = request;
    const kept = extension?.filter(({ url }) => url !== PRINTED && url !== OPTIONAL);
    const optional = extension?.some(({ url, valueBoolean }) => url === OPTIONAL && valueBoolean);
    const notes = optional ? [...note, { text: OPTIONAL_NOTE }] : note;
    return { ...rest, ...(notes.length && { note: notes }), ...(kept?.length && { extension: kept }) } as unknown as T;
  }
  if (request.resourceType !== 'MedicationRequest' || !request.medicationCodeableConcept) return resource;
  const { medicationCodeableConcept: concept, contained = [], ...rest } = request;
  const generic = named(concept, 'generic');
  const brand = brandOf(named(concept, 'brand'));
  const form = named(concept, 'form');
  const text = brand || generic || concept.text;
  const ingredient = ingredientsOf(generic, named(concept, 'strength'), form);
  const medication: Medication = {
    resourceType: 'Medication',
    id: ID,
    code: { ...(concept.coding && { coding: concept.coding }), ...(text && { text }) },
    ...(form && { form: { text: form } }),
    ...(ingredient.length && { ingredient }),
  };
  return { ...rest, contained: [...contained, medication], medicationReference: { reference: `#${ID}`, ...(concept.text && { display: concept.text }) } } as unknown as T;
}

/** The parts of the name, from the printed name and what the Medication says apart. */
function conceptOf(medication: Medication, display: string): CodeableConcept {
  const code = medication.code?.text ?? '';
  const substances = (medication.ingredient ?? []).flatMap(({ itemCodeableConcept }) => itemCodeableConcept?.text || []);
  const form = (medication.form?.text ?? '').trim();
  // A brand is in the printed name in brackets, and is the only name where no substance is named.
  const brand = code && (!substances.length || display.includes(`(${code})`)) ? code : '';
  // The substance may say the same in brackets of its own, so the brand is looked for after it.
  const at = brand ? display.indexOf(`(${brand})`, substances.join('+').length) : -1;
  const generic = !brand ? code : !substances.length ? '' : at > 0 ? display.slice(0, at).trim() : substances.join(' + ');
  const start = brand ? (at < 0 ? undefined : at + brand.length + 2) : display.startsWith(generic) ? generic.length : undefined;
  const after = start === undefined ? undefined : display.slice(start).trim();
  const between = after !== undefined && form && after.endsWith(form) ? after.slice(0, -form.length).trim() : after;
  // A record may have written the name its own way.
  const strength = between ?? (medication.ingredient ?? []).flatMap(({ strength }) => strength?.extension?.find(({ url }) => url === ORIGINAL)?.valueString ?? []).join('/');
  const parts = { generic, brand, strength, form };
  const extension = (Object.keys(NAMES) as (keyof typeof NAMES)[]).flatMap((name) => (parts[name] ? [{ url: NAMES[name], valueString: parts[name] }] : []));
  const coding: Coding[] | undefined = medication.code?.coding;
  return { ...(extension.length && { extension }), ...(coding && { coding }), ...(display && { text: display }) };
}

/** What a medicine says of each substance and its amount, however the record keeps the rest. */
export function substancesOf(order: MedicationRequest): string | undefined {
  const reference = order.medicationReference?.reference;
  const medication = order.contained?.find((one): one is Medication => one.resourceType === 'Medication' && `#${one.id}` === reference);
  if (!medication) return undefined;
  const amount = (one: Ratio['numerator']) => [one?.value, one?.code];
  return JSON.stringify(
    (medication.ingredient ?? []).map(({ itemCodeableConcept, strength }) => [
      itemCodeableConcept?.text,
      strength?.extension?.find(({ url }) => url === ORIGINAL)?.valueString,
      amount(strength?.numerator),
      amount(strength?.denominator),
    ]),
  );
}

/** An order of either shape in the older one, which the rest of the app reads. */
export function asConcept(request: MedicationRequest): MedicationRequest {
  const { medicationReference: reference, contained, medicationCodeableConcept: concept, ...rest } = request;
  if (!reference) {
    // "none" is no brand, and the newer shape cannot say it.
    if (concept?.extension?.every(({ url, valueString }) => url !== NAMES.brand || brandOf(valueString ?? ''))) return request;
    const extension = concept?.extension?.filter(({ url, valueString }) => url !== NAMES.brand || brandOf(valueString ?? ''));
    return concept ? { ...request, medicationCodeableConcept: { ...concept, extension: extension?.length ? extension : undefined } } : request;
  }
  const medication = contained?.find((one): one is Medication => one.resourceType === 'Medication' && `#${one.id}` === reference.reference);
  const others = contained?.filter((one) => one !== medication);
  return {
    ...rest,
    ...(others?.length && { contained: others }),
    medicationCodeableConcept: medication ? conceptOf(medication, reference.display ?? '') : { ...(reference.display && { text: reference.display }) },
  };
}

/** Any order, of either shape, in the older one. */
export function olderShape<T extends { resourceType?: string }>(resource: T): T {
  const request = resource as unknown as Request;
  if (request.resourceType === 'MedicationRequest') return asConcept(request) as unknown as T;
  if (request.resourceType !== 'ServiceRequest') return resource;
  const at = request.note?.map(({ text }) => text).lastIndexOf(OPTIONAL_NOTE) ?? -1;
  if (at < 0) return resource;
  const { note, extension = [], ...rest } = request as ServiceRequest;
  const others = note!.filter((_, index) => index !== at);
  return { ...rest, ...(others.length && { note: others }), extension: [...extension, { url: OPTIONAL, valueBoolean: true }] } as unknown as T;
}
