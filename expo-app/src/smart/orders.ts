import type { Bundle, BundleEntryResponse, Coding, DeviceRequest, DocumentReference, Identifier, MedicationRequest, OperationOutcome, Reference, ServiceRequest } from 'fhir/r4';

import { CVX, cvxOf } from '../fhir/cvx';
import { dosageFor } from '../fhir/dosage';
import { FOLLOW_UP, GROUP, toFhir, toQuantity, VACCINE, type Request } from '../fhir/map';
import { asMedication } from '../fhir/medication';
import { kindOf } from '../kinds';
import { suited } from '../labs/suited';
import { medicineName, NO_PRESCRIBER, testLine, type Prescription, type PrescriptionItem } from '../prescription';
import { sameOrder } from './same';
import { mayWrite, type NewerType, type OrderType } from './scopes';

const URI = 'urn:ietf:rfc:3986';

export type Sendable = Request | DeviceRequest | DocumentReference;
/** One line of the form on its way to the record, or its notes, or the day to come back. */
export interface Order {
  key: string;
  type: OrderType;
  title: string;
  /** What it is, where the title does not say it. */
  about?: 'Vaccine' | 'Device' | 'Lab test';
  /** Never changes, so that the record knows it again. */
  identifier: Required<Pick<Identifier, 'system' | 'value'>>;
  resource: Sendable;
  /** As the record got this line before it took the newer form. If it has that, it has the order. */
  earlier?: Request;
}

export type Outcome =
  /** `replaced`: the record had an earlier version of this order, which this one took the place of. */
  | { state: 'sent'; replaced?: boolean }
  /** The record had this same order before, so nothing was written. */
  | { state: 'there' }
  /** The record has an order with this identifier that says something else, so nothing was written. With `replaces`, sending it again takes the place of that one. */
  | { state: 'changed'; replaces?: boolean }
  | { state: 'refused'; reason: string }
  /** No answer: it may or may not be in the record. */
  | { state: 'unknown'; reason: string };

/**
 * The orders of a form as the record gets them: about its own patient, each with an identifier that
 * never changes, so the same order is never written twice. The drawn signature stays here, because a
 * copy could be put under anything. From the demo, neither the notes nor the prescriber go either.
 *
 * A record that takes documents (`offers`) gets vaccines marked as such, directions also as data, the notes as documents
 * of their own and the day to come back. One that takes requests for devices gets those. Any other gets every line as
 * a medicine or a test, with the notes on each.
 */
export function ordersFor(rx: Prescription, patientId: string, encounterId?: string, requester?: string, offers: NewerType[] = []): Order[] {
  const newer = offers.includes('DocumentReference');
  const items = new Map(rx.items.map((item) => [item.key, item]));
  const tests = new Map(rx.tests.map((test) => [test.key, test]));
  const sent = rx.demo ? { ...rx, ...NO_PRESCRIBER, notes: '', testNotes: '' } : rx;
  // The record gets the instructions as they are printed for this patient.
  const worded = sent.tests.map((test) => ({ ...test, preparation: suited(test.preparation, sent) }));
  const { requests } = toFhir({ ...sent, tests: worded, patientId, signature: null });
  const encounter = encounterId && { encounter: { reference: `Encounter/${encounterId}` } };
  const lines = requests.map(({ id, meta, identifier: _, extension, ...request }): Order => {
    const key = id!;
    const identifier = { system: URI, value: `urn:uuid:${key}` };
    const own = extension?.filter(({ url }) => url !== FOLLOW_UP);
    const resource = {
      ...request,
      ...(own?.length && { extension: own }),
      ...(!rx.demo && requester && { contained: undefined, requester: { reference: requester } }),
      identifier: [identifier],
      ...encounter,
    } as Request;
    if (resource.resourceType === 'ServiceRequest') {
      const { note, ...test } = resource;
      return { key, type: 'ServiceRequest', title: testLine(tests.get(key)!), about: 'Lab test', identifier, resource: newer ? test : resource, ...(newer && note && { earlier: resource }) };
    }
    const { category, dosageInstruction, ...rest } = resource;
    // As it always was: only the words.
    const plain = { ...rest, ...(dosageInstruction && { dosageInstruction: dosageInstruction.map(({ text }) => ({ text })) }) };
    const item = items.get(key)!;
    const kind = kindOf(item);
    const common = { key, title: medicineName(item), identifier, ...(newer && kind !== 'medicine' && { about: kind === 'vaccine' ? ('Vaccine' as const) : ('Device' as const) }) };
    if (kind === 'device' && offers.includes('DeviceRequest')) return { ...common, about: 'Device', type: 'DeviceRequest', resource: deviceOf(plain, item, !newer), earlier: plain };
    return newer ? { ...common, type: 'MedicationRequest', resource: inDetail(plain, item), earlier: plain } : { ...common, type: 'MedicationRequest', resource: plain };
  });
  if (!newer || !lines.length) return lines;

  const { contained, requester: author } = lines[0]!.earlier ?? (lines[0]!.resource as Request);
  const by = contained && { contained };
  const subject = { reference: `Patient/${patientId}`, display: rx.patientName };
  const group = { system: GROUP, value: rx.id };
  const document = (kind: 'notes' | 'lab-notes', title: string, text: string): Order => {
    const identifier = { system: `${GROUP}/${kind}`, value: rx.id };
    return {
      key: `${kind} ${rx.id}`,
      type: 'DocumentReference',
      title,
      identifier,
      resource: {
        resourceType: 'DocumentReference',
        ...by,
        identifier: [identifier],
        status: 'current',
        type: { coding: [{ system: 'http://loinc.org', code: '69730-0', display: 'Instructions' }], text: title },
        subject,
        author: [author as Reference],
        // `date` would need the time of day, which the form does not know.
        content: [{ attachment: { contentType: 'text/plain; charset=utf-8', data: toBase64(text), ...(rx.date && { creation: rx.date }) } }],
        context: { ...(encounter && { encounter: [encounter.encounter] }), related: [{ identifier: group }] },
      },
    };
  };
  const followUp = (): Order => {
    const identifier = { system: `${GROUP}/follow-up`, value: rx.id };
    return {
      key: `follow-up ${rx.id}`,
      type: 'ServiceRequest',
      title: 'Follow-up',
      identifier,
      resource: {
        resourceType: 'ServiceRequest',
        ...by,
        identifier: [identifier],
        requisition: group,
        status: 'active',
        intent: 'order',
        code: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v2-0276', code: 'FOLLOWUP', display: 'A follow up visit from a previous appointment' }], text: 'Follow-up' },
        subject,
        ...encounter,
        occurrenceDateTime: rx.followUp!,
        ...(rx.date && { authoredOn: rx.date }),
        requester: author!,
      },
    };
  };
  return [
    ...lines,
    ...(items.size && sent.notes.trim() ? [document('notes', 'Prescription notes', sent.notes)] : []),
    ...(tests.size && sent.testNotes.trim() ? [document('lab-notes', 'Lab request notes', sent.testNotes)] : []),
    ...(rx.followUp ? [followUp()] : []),
  ];
}

function inDetail({ note, dosageInstruction, medicationCodeableConcept: concept, ...request }: MedicationRequest, item: PrescriptionItem): MedicationRequest {
  const vaccine = kindOf(item) === 'vaccine';
  const cvx = vaccine && cvxOf(item);
  const coding: Coding[] = [...(concept!.coding ?? []), ...(cvx ? [{ system: CVX, ...cvx }] : [])];
  const dosage = dosageInstruction && dosageFor(item);
  return {
    ...request,
    ...(vaccine && { category: [{ coding: [VACCINE], text: 'Vaccine' }] }),
    medicationCodeableConcept: { ...concept, ...(coding.length && { coding }) },
    ...(dosage && { dosageInstruction: [dosage] }),
  };
}

/** `notes`: the notes of the prescription stand on it, because they do not go on their own. */
function deviceOf({ resourceType, medicationCodeableConcept, dosageInstruction, dispenseRequest, note, extension, ...request }: MedicationRequest, item: PrescriptionItem, notes: boolean): DeviceRequest {
  const { extension: _, ...codeCodeableConcept } = medicationCodeableConcept!;
  const said = [...(item.sig ? [{ text: item.sig }] : []), ...(notes ? (note ?? []) : [])];
  return {
    resourceType: 'DeviceRequest',
    ...(request as Pick<MedicationRequest, 'contained' | 'identifier' | 'groupIdentifier' | 'subject' | 'encounter' | 'authoredOn' | 'requester'>),
    status: 'active',
    intent: 'order',
    codeCodeableConcept,
    ...(item.quantity && { parameter: [{ code: { text: 'Quantity' }, valueQuantity: toQuantity(item.quantity) }] }),
    ...(said.length && { note: said }),
  };
}

/** Of the text in UTF-8, as FHIR has it. */
export function toBase64(text: string): string {
  let bytes = '';
  for (const byte of new TextEncoder().encode(text)) bytes += String.fromCharCode(byte);
  return btoa(bytes);
}
// Not every phone has a TextDecoder.
export const fromBase64 = (data: string) => decodeURIComponent([...atob(data)].map((one) => `%${one.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''));

/** A record system says in its search answers that a changed order which is sent again replaces the earlier one. */
export const saysItReplaces = (answer: Bundle | undefined) =>
  answer?.resourceType === 'Bundle' && Boolean(answer.meta?.tag?.some(({ system, code }) => system === 'https://vitalscribe.vercel.app/fhir' && code === 'replaces-orders'));

/** A record says in its search answers that it takes a medicine as a FHIR Medication. Without this it gets the older shape. */
export const saysItTakesMedication = (answer: Bundle | undefined) =>
  answer?.resourceType === 'Bundle' && Boolean(answer.meta?.tag?.some(({ system, code }) => system === 'https://vitalscribe.vercel.app/fhir' && code === 'takes-medication'));

/** Such a record does that for the medicines and tests of the form, not for notes or the day to come back. */
export const canReplace = ({ type, identifier }: Order) => identifier.system === URI && (type === 'MedicationRequest' || type === 'ServiceRequest');

const token = ({ identifier: { system, value } }: Order) => `${system}|${value}`;

/** One search for each kind of order, by the orders' identifiers. */
export const lookFor = (orders: Order[], patientId: string) => {
  // A device may be there as the medicine it was sent as before.
  const asked = orders.flatMap((order) => [...new Set([order.type, order.earlier?.resourceType ?? order.type])].map((type) => ({ type, order })));
  return [...new Set(asked.map(({ type }) => type))].map((kind) => `/${kind}?${new URLSearchParams({ patient: patientId, identifier: asked.filter(({ type }) => type === kind).map(({ order }) => token(order)).join(',') })}`);
};

/**
 * Which of the orders are in the answer, and whether they say the same there. Looks for itself, because a server may
 * leave out a condition it does not know. If the record has several with one identifier, all of them must say the same.
 */
export function found(answer: Bundle | undefined, orders: Order[], patientId: string): Map<string, 'there' | 'changed'> {
  const resources = (answer?.resourceType === 'Bundle' ? (answer.entry ?? []) : []).map(({ resource }) => resource as Sendable | undefined);
  return new Map(
    orders.flatMap(({ key, identifier, resource, earlier }) => {
      const forms = earlier ? [resource, earlier] : [resource];
      const copies = resources.filter(
        (one): one is Sendable =>
          forms.some(({ resourceType }) => resourceType === one?.resourceType) &&
          Boolean(one!.subject?.reference?.endsWith(`Patient/${patientId}`) && one!.identifier?.some(({ value, system }) => value === identifier.value && (system === undefined || system === identifier.system))),
      );
      return copies.length ? [[key, copies.every((one) => forms.some((form) => form.resourceType === one.resourceType && sameOrder(form, one, Boolean(earlier)))) ? 'there' : 'changed'] as const] : [];
    }),
  );
}

/** A batch, so that one refused order does not hold back the others. */
export const orderBundle = (orders: Order[], medication: ReadonlySet<string> = new Set()): Bundle => ({
  resourceType: 'Bundle',
  type: 'batch',
  entry: orders.map((order, i) => ({
    // Only a line has an id of its own. The others get one that is unlike the rest of this batch and means nothing outside it.
    fullUrl: order.identifier.system === URI ? order.identifier.value : `urn:uuid:${order.identifier.value.slice(0, -2)}${i.toString(16).padStart(2, '0')}`,
    resource: medication.has(order.type) ? asMedication(order.resource) : order.resource,
    request: { method: 'POST', url: order.type, ifNoneExist: `identifier=${encodeURIComponent(token(order))}&subject=${encodeURIComponent(order.resource.subject!.reference!)}` },
  })),
});

export function readOutcomes(count: number, answer: Bundle | undefined): Outcome[] {
  const entries = answer?.resourceType === 'Bundle' ? (answer.entry ?? []) : [];
  if (entries.length !== count) return Array.from({ length: count }, () => ({ state: 'unknown', reason: UNCLEAR }));
  return entries.map(({ response }) => readOutcome(response));
}

const UNCLEAR = 'The answer was not clear.';

function readOutcome(response: BundleEntryResponse | undefined): Outcome {
  const status = Number.parseInt(response?.status ?? '', 10);
  if (status === 201) return { state: 'sent' };
  if (status === 200) return { state: 'there' };
  // The identifier is taken by an order that says something else.
  if (status === 409 || status === 412) return { state: 'changed' };
  const reason = reasonOf(response?.outcome as OperationOutcome | undefined);
  if (status >= 400 && status < 500) return { state: 'refused', reason: reason || refusal(status) };
  return { state: 'unknown', reason: reason || UNCLEAR };
}

/** What a server says about an error, kept short. */
export function reasonOf(outcome: OperationOutcome | undefined): string {
  const issue = outcome?.issue?.find(({ severity }) => severity === 'error' || severity === 'fatal') ?? outcome?.issue?.[0];
  return String(issue?.details?.text || issue?.diagnostics || '').slice(0, 200);
}

export const refusal = (status: number) => (status === 401 || status === 403 ? 'It does not allow this.' : `It answered with error ${status}.`);

/** Those the record does not let this app write. */
export const refusedKinds = (granted: string, orders: Order[]) =>
  [...new Set(orders.map(({ type }) => type))].filter((type) => !mayWrite(granted, type));
