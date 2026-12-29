import type { Bundle, BundleEntryResponse, MedicationRequest, OperationOutcome, ServiceRequest } from 'fhir/r4';

import { toFhir, type Request } from '../fhir/map';
import { medicineName, NO_PRESCRIBER, testLine, type Prescription } from '../prescription';
import { mayWrite, type OrderType } from './scopes';

const URI = 'urn:ietf:rfc:3986';

/** One medicine or lab test on its way to the record. */
export interface Order {
  key: string;
  type: OrderType;
  title: string;
  resource: Request;
}

export type Outcome =
  | { state: 'sent' }
  /** The record had this order before, so nothing was written. */
  | { state: 'there' }
  | { state: 'refused'; reason: string }
  /** No answer: it may or may not be in the record. */
  | { state: 'unknown'; reason: string };

/**
 * The orders of a form as the record gets them: about its own patient, each with an identifier that
 * never changes, so the same order is never written twice. The drawn signature stays here, because a
 * copy could be put under anything. From the demo, neither the notes nor the prescriber go either.
 */
export function ordersFor(rx: Prescription, patientId: string, encounterId?: string, requester?: string): Order[] {
  const titles = new Map([...rx.items.map((item) => [item.key, medicineName(item)] as const), ...rx.tests.map((test) => [test.key, testLine(test)] as const)]);
  const sent = rx.demo ? { ...rx, ...NO_PRESCRIBER, notes: '', testNotes: '' } : rx;
  return toFhir({ ...sent, patientId, signature: null }).requests.map(({ id, meta, identifier, ...request }) => ({
    key: id!,
    type: request.resourceType,
    title: titles.get(id!) ?? '',
    resource: {
      ...request,
      ...(!rx.demo && requester && { contained: undefined, requester: { reference: requester } }),
      identifier: [{ system: URI, value: nameOf(id!) }],
      ...(encounterId && { encounter: { reference: `Encounter/${encounterId}` } }),
    } as MedicationRequest | ServiceRequest,
  }));
}

const nameOf = (key: string) => `urn:uuid:${key}`;

/** One search for each kind of order, by the orders' identifiers. */
export const lookFor = (orders: Order[], patientId: string) =>
  [...new Set(orders.map(({ type }) => type))].map((kind) => {
    const identifiers = orders.filter(({ type }) => type === kind).map(({ key }) => `${URI}|${nameOf(key)}`);
    return `/${kind}?${new URLSearchParams({ patient: patientId, identifier: identifiers.join(',') })}`;
  });

/** Which of the orders are in the answer. Looks for itself, because a server may leave out a condition it does not know. */
export function found(answer: Bundle | undefined, orders: Order[], patientId: string): string[] {
  const resources = (answer?.resourceType === 'Bundle' ? (answer.entry ?? []) : []).map(({ resource }) => resource as Request | undefined);
  const isThere = ({ key, type }: Order) =>
    resources.some(
      (one) => one?.resourceType === type && one.subject?.reference?.endsWith(`Patient/${patientId}`) && one.identifier?.some(({ value }) => value === nameOf(key)),
    );
  return orders.filter(isThere).map(({ key }) => key);
}

/** A batch, so that one refused order does not hold back the others. */
export const orderBundle = (orders: Order[]): Bundle => ({
  resourceType: 'Bundle',
  type: 'batch',
  entry: orders.map(({ key, type, resource }) => ({
    fullUrl: nameOf(key),
    resource,
    request: { method: 'POST', url: type, ifNoneExist: `identifier=${encodeURIComponent(`${URI}|${nameOf(key)}`)}&subject=${encodeURIComponent(resource.subject.reference!)}` },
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
