import { EXTENSION, PRINTED, VACCINE } from '../fhir/map';
import { asMedication, olderShape, substancesOf } from '../fhir/medication';
import type { Sendable } from './orders';

const REQUEST = 'resourceType contained status intent subject requester encounter authoredOn note extension';
/**
 * What this app writes into an order, by the resource or the field it stands in, see src/fhir/map.ts. Anything else
 * in the record's copy was added there. A test checks that nothing is missing.
 */
export const WRITTEN: Record<string, string[]> = Object.fromEntries(
  Object.entries({
    MedicationRequest: `${REQUEST} groupIdentifier category medicationCodeableConcept dosageInstruction dispenseRequest`,
    ServiceRequest: `${REQUEST} requisition code orderDetail patientInstruction occurrenceDateTime`,
    DeviceRequest: `${REQUEST} groupIdentifier codeCodeableConcept parameter`,
    // Without its day: a record may write that in its own way.
    DocumentReference: 'resourceType contained status type subject author content context',
    PractitionerRole: 'resourceType id practitioner organization specialty telecom',
    Practitioner: 'resourceType id name identifier',
    Organization: 'resourceType id name address',
    medicationCodeableConcept: 'extension coding text',
    codeCodeableConcept: 'coding text',
    category: 'coding text',
    code: 'coding text',
    type: 'coding text',
    parameter: 'code valueQuantity',
    valueQuantity: 'value unit',
    content: 'attachment',
    attachment: 'contentType data',
    context: 'related',
    related: 'identifier',
    orderDetail: 'coding',
    dosageInstruction: 'text timing asNeededBoolean site route doseAndRate maxDosePerPeriod',
    timing: 'repeat',
    repeat: 'boundsDuration boundsRange count frequency frequencyMax period periodMax periodUnit when offset dayOfWeek',
    boundsDuration: 'value code',
    boundsRange: 'low high',
    site: 'text',
    route: 'text',
    doseAndRate: 'doseQuantity doseRange',
    doseQuantity: 'value unit',
    doseRange: 'low high',
    low: 'value unit',
    high: 'value unit',
    maxDosePerPeriod: 'numerator denominator',
    numerator: 'value unit',
    denominator: 'value code',
    dispenseRequest: 'quantity',
    quantity: 'value unit',
    note: 'text',
    extension: 'url valueString valueBoolean',
    groupIdentifier: 'system value',
    requisition: 'system value',
    identifier: 'system value',
    telecom: 'system value',
    name: 'text',
    address: 'text',
    specialty: 'coding text',
    // The names of a code follow from it, and a record may complete them.
    coding: 'system code',
  }).map(([place, names]) => [place, names.split(' ')]),
);

type Fields = Record<string, unknown>;

/** `https://ehr.example/fhir/Patient/1/_history/2` and `Patient/1` are the same. */
const shortened = (reference: string) => (reference.startsWith('#') ? reference : reference.replace(/\/_history\/[^/]*$/, '').split('/').slice(-2).join('/'));

/** What this app wrote of it, in one order of names and without what is empty. */
function own(value: unknown, within = ''): unknown {
  if (typeof value === 'string') return value.replace(/\r\n/g, '\n').trim() || undefined;
  if (Array.isArray(value)) {
    const ours = within === 'extension' ? value.filter((one: Fields) => String(one?.url).startsWith(EXTENSION)) : value;
    const kept = ours.map((one) => own(one, within)).filter((one) => one !== undefined);
    return kept.length ? kept : undefined;
  }
  if (!value || typeof value !== 'object') return value ?? undefined;
  const fields = value as Fields;
  if (typeof fields.reference === 'string') return { reference: shortened(fields.reference) };
  const names = WRITTEN[String(fields.resourceType ?? within)] ?? [];
  const kept = Object.keys(fields)
    .filter((name) => names.includes(name))
    .sort()
    .map((name) => [name, own(fields[name], name)] as const)
    .filter(([, one]) => one !== undefined);
  return kept.length ? Object.fromEntries(kept) : undefined;
}

/** What a record adds to an order in fields that this app does not always write does not make it another one. Data of the dose do where this app sends them itself (`strict`). */
function besideOurs(order: Sendable, inRecord: Sendable, strict: boolean): Sendable {
  if (inRecord.resourceType !== 'MedicationRequest') return inRecord;
  const { category, dosageInstruction, ...rest } = inRecord;
  const vaccine = category?.some(({ coding }) => coding?.some(({ system, code }) => system === VACCINE.system && code === VACCINE.code));
  const ours = order.resourceType === 'MedicationRequest' ? order.dosageInstruction : undefined;
  return {
    ...rest,
    ...(vaccine && { category: [{ coding: [VACCINE], text: 'Vaccine' }] }),
    ...(dosageInstruction && {
      dosageInstruction: dosageInstruction.map((one, at) => Object.fromEntries(Object.entries(one).filter(([name]) => strict || name === 'text' || (ours?.[at] && name in ours[at]))) as typeof one),
    }),
  };
}

/** Both shapes of an order say the same in the older one. How the page of a lab request is printed says nothing about the order. */
function oneShape(order: Sendable): Sendable {
  const older = olderShape(order);
  if (older.resourceType !== 'ServiceRequest' || !older.extension) return older;
  return { ...older, extension: older.extension.filter(({ url }) => url !== PRINTED) };
}

/** Whether the record's copy says what this order says. Only what this app writes counts. */
export function sameOrder(order: Sendable, inRecord: Sendable, strict = false): boolean {
  const content = ({ id, identifier, encounter, ...rest }: Sendable & { encounter?: object }) => JSON.stringify(own({ ...rest, ...('encounter' in order && order.encounter && { encounter }) }));
  const ours = oneShape(order);
  // The older shape has no numbers, so those of a Medication are held against what this order would write.
  const theirs = inRecord.resourceType === 'MedicationRequest' ? substancesOf(inRecord) : undefined;
  if (theirs !== undefined && ours.resourceType === 'MedicationRequest' && theirs !== substancesOf(asMedication(ours))) return false;
  return content(ours) === content(besideOurs(ours, oneShape(inRecord), strict));
}
