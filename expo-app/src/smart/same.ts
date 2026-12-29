import { EXTENSION, type Request } from '../fhir/map';

const REQUEST = 'resourceType contained status intent subject requester encounter authoredOn note extension';
/**
 * What this app writes into an order, by the resource or the field it stands in, see src/fhir/map.ts. Anything else
 * in the record's copy was added there. A test checks that nothing is missing.
 */
export const WRITTEN: Record<string, string[]> = Object.fromEntries(
  Object.entries({
    MedicationRequest: `${REQUEST} groupIdentifier medicationCodeableConcept dosageInstruction dispenseRequest`,
    ServiceRequest: `${REQUEST} requisition code orderDetail patientInstruction`,
    PractitionerRole: 'resourceType id practitioner organization specialty telecom',
    Practitioner: 'resourceType id name identifier',
    Organization: 'resourceType id name address',
    medicationCodeableConcept: 'extension coding text',
    code: 'coding text',
    orderDetail: 'coding',
    dosageInstruction: 'text',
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

/** Whether the record's copy says what this order says. Only what this app writes counts. */
export function sameOrder(order: Request, inRecord: Request): boolean {
  const content = ({ id, identifier, encounter, ...rest }: Request) => JSON.stringify(own({ ...rest, ...(order.encounter && { encounter }) }));
  return content(order) === content(inRecord);
}
