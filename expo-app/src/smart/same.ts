import { EXTENSION, type Request } from '../fhir/map';

/**
 * Every name this app writes into an order, see src/fhir/map.ts. Anything else in the record's copy was added
 * there. A test checks that none is missing. `encounter` stands apart: the record may add the visit itself.
 */
export const WRITTEN = new Set(
  `resourceType id contained status intent subject requester reference authoredOn extension url valueString valueBoolean
  medicationCodeableConcept coding system code text dosageInstruction dispenseRequest quantity value unit note
  groupIdentifier requisition orderDetail patientInstruction encounter
  identifier name telecom address specialty practitioner organization`.split(/\s+/),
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
  // The names of a code follow from it, and a record may complete them.
  if (within === 'coding') return { system: fields.system, code: fields.code };
  const kept = Object.keys(fields)
    // In a resource, `text` is a page made from it.
    .filter((name) => WRITTEN.has(name) && !(name === 'text' && 'resourceType' in fields))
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
