import { form } from '../form';
import { observable } from '../observable';
import type { Prescription } from '../prescription';
import { showSnackbar } from '../ui/Snackbar';
import { isDemo } from './address';
import type { Access, Way } from './client';
import { detailsFor, isAtAnotherClinic } from './clinician';
import { isOfAnotherChart, isPatientOf } from './guard';
import { isApproximate, sameName, type RecordPatient } from './patient';

/** A health record this app is connected to, for the one patient that was open there. */
export interface Connection extends Access {
  patient: RecordPatient;
  /** What the patient is called on this device. The form is for this patient while it has this id. */
  localId: string;
}

/** What is on screen about it. `connect` with `launch` was asked for by a page outside this app. */
export type RecordSheet =
  | ({ kind: 'connect'; iss: string; clientId: string; error?: string } & Way)
  | { kind: 'patient' }
  /** The record's current orders, to choose which to edit. */
  | { kind: 'load' }
  /** As they were when the question was asked, so that what is confirmed is what goes. */
  | { kind: 'send'; record: Connection; rx: Prescription };

/** What was sent on this connection, and what it was then. The server recognises the rest by its identifier. */
export const sent = new Map<string, string>();

/** The differences from the record that the clinician has already looked at, on this connection. */
export const accepted = new Set<string>();

export const connection = observable<Connection | undefined>(undefined);
export const recordSheet = observable<RecordSheet | undefined>(undefined);

export const lasting = (text: string) => showSnackbar({ text, tone: 'danger', stays: true, action: { title: 'OK', onPress: () => {} } });
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'The health record could not be opened.');

/** Whether what is written now is for the patient who is open in the record. */
export const isForPatient = (rx: Prescription, record: Connection | undefined) =>
  record !== undefined &&
  rx.patientId === record.localId &&
  (isDemo(record) ? isPatientOf(rx, record.patient) : sameName(rx.patientName, record.patient.patientName));

export const patientOf = ({ patient: { patientName, patientAge, patientSex, patientAddress }, localId }: Connection) => ({ patientId: localId, patientName, patientAge, patientSex, patientAddress });

const ADDED = [['doctorName', 'name'], ['doctorLicence', 'PRC number'], ['doctorSpecialty', 'specialty'], ['clinicName', 'clinic'], ['clinicAddress', 'clinic address'], ['doctorPtr', 'PTR number'], ['doctorS2', 'S2 number'], ['doctorEmail', 'work email'], ['doctorPhone', 'work phone']] as const;

/** Whether to ask about the form first: it is for somebody else, or another clinic was chosen in the record since. */
export const needsAnswer = (rx: Prescription, record: Connection) => !isForPatient(rx, record) || isAtAnotherClinic(record.clinician, rx);

/** A form for the patient who is open takes what it leaves empty about the prescriber from the record. */
export function takeDetails(record: Connection) {
  const rx = form.get();
  if (isDemo(record) || !isForPatient(rx, record)) return;
  const details = detailsFor(record.clinician, rx);
  // An update that changes nothing would still count as a change to the form.
  if (ADDED.some(([name]) => details[name] !== undefined && details[name] !== rx[name])) form.update(details);
}

/** Puts the patient on the form that is there, or on a new one with the prescriber's details. A form of another chart always gives way to a new one. */
export function putOnForm(record: Connection, startNew: boolean) {
  const { patient, localId } = record;
  if (isDemo(record)) return form.update(patientOf(record));
  const earlier = form.get();
  const { patientName, patientAge, patientSex, patientAddress } = patient;
  const fresh = startNew || isOfAnotherChart(earlier, record);
  const about = patientAge !== '' && isApproximate(patient.birthDate);
  // An age that was typed may be the exact one.
  const typed = !fresh && about && earlier.patientAge.trim() !== '';
  if (fresh) form.startFor({ ...earlier, patientId: localId, patientName, patientAge, patientSex, patientAddress });
  // What the record does not know, such as the age, stays as it was typed for the same patient.
  else form.update({ patientId: localId, patientName, patientAge: typed ? earlier.patientAge : patientAge || earlier.patientAge, patientSex: patientSex || earlier.patientSex, patientAddress: patientAddress || earlier.patientAddress });
  const details = detailsFor(record.clinician, earlier);
  if (Object.keys(details).length) form.update(details);
  const added = ADDED.filter(([name]) => details[name] && details[name] !== earlier[name]).map(([name, label]) => (name === 'clinicName' ? `${label} (${details[name]})` : label));
  recordSheet.set(undefined);
  showSnackbar({ text: `The form is for ${patientName}.${about && !typed ? ` The age, about ${patientAge}, comes from the ${patient.birthDate.length === 4 ? 'year' : 'month'} of birth alone.` : ''}${added.length ? ` From the record: your ${added.join(', ')}.` : ''}`, tone: 'success', action: { title: 'Undo', onPress: () => form.replace(earlier) } });
}
