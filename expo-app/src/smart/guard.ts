import type { Prescription } from '../prescription';
import { isDemo } from './address';
import { matches, type Clinician } from './clinician';
import { ordersFor, type Order } from './orders';
import type { RecordPatient } from './patient';
import type { NewerType } from './scopes';

interface Target {
  iss: string;
  clinician?: Clinician;
  encounterId?: string;
  offers?: NewerType[];
  unclear?: boolean;
  name: string;
  patientId: string;
  localId: string;
  patient: RecordPatient;
}

/** Patients of a chart have an id made from its address (version 8, see `localPatientId`). Those typed by hand have a random one. */
export const isOfChart = (patientId: string) => /^[\da-f]{8}-[\da-f]{4}-8[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(patientId);
/** Whether the form was written for another chart, of this server or of another. It must never move to this one, whatever the names are. */
export const isOfAnotherChart = (rx: Pick<Prescription, 'patientId'>, record: { localId: string }) => rx.patientId !== record.localId && isOfChart(rx.patientId);

const DETAILS = ['patientName', 'patientAge', 'patientSex', 'patientAddress'] as const;
/** Whether every detail is as the record gave it. */
export const isPatientOf = (rx: Prescription, patient: RecordPatient) => DETAILS.every((name) => rx[name] === patient[name]);

/**
 * Why these orders of this form must not go to this server, if there is a reason. Asked by the code that sends, right
 * before it does, so that no screen can go around it. What is written about a real patient never goes to a public test
 * server, and the demo never writes into a real record.
 */
export function whyNotToSend(record: Target, rx: Prescription, orders: Order[], confirmed = false): string | undefined {
  if (isDemo(record)) {
    if (!rx.demo) return 'Not sent. This is a public test server, and this form was not started in the demo.';
    if (rx.patientId !== record.localId || !isPatientOf(rx, record.patient))
      return `Not sent. The patient was changed. The demo only sends for its made-up patient, ${record.patient.patientName}, exactly as given.`;
  } else {
    if (rx.demo) return 'Not sent. This form belongs to the demo.';
    if (rx.patientId !== record.localId) return `Not sent. This form is not for ${record.patient.patientName}.`;
    if (!record.clinician && !rx.doctorName.trim()) return 'Not sent. Add your prescriber name first.';
    if (!confirmed && !matches(record.clinician, rx)) return 'Not sent. Confirm the requester first.';
  }
  if (record.unclear) return `Not sent. ${record.name} did not say which orders it takes. Connect again.`;
  const expected = new Map(ordersFor(rx, record.patientId, record.encounterId, record.clinician?.reference, record.offers).map(o => [o.key, JSON.stringify(o.resource)]));
  if (orders.some(o => JSON.stringify(o.resource) !== expected.get(o.key))) return 'Not sent. Review the orders again.';
  if (orders.some(({ resource }) => resource.subject?.reference !== `Patient/${record.patientId}`)) return 'Not sent. The form has changed since. Close this and try again.';
  return undefined;
}
