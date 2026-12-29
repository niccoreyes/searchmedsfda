import type { Bundle, Extension, FhirResource, Patient, RequestGroup, ServiceRequest } from 'fhir/r4';

import { ABSENT, BASE, EXTENSION, FOLLOW_UP, fromFhir, GROUP, PRINTED, toFhir, type Request } from '../fhir/map';
import { NO_PRESCRIBER } from '../prescription';
import type { PatientPart } from './patientPart';

/** What a form has beyond the resources of a saved prescription, on the RequestGroup that holds it together. */
const OWN = {
  day: `${EXTENSION}/form-day`,
  datePicked: `${EXTENSION}/date-picked`,
  quiet: `${EXTENSION}/form-finished`,
  notes: `${EXTENSION}/prescription-notes`,
  testNotes: `${EXTENSION}/lab-notes`,
  notesFrom: `${EXTENSION}/prescription-notes-from`,
  testNotesFrom: `${EXTENSION}/lab-notes-from`,
} as const;
const UNCLEAR = `${EXTENSION}/unclear-test`;

/**
 * A form that was not saved, as FHIR R4: a Bundle with the Patient, a RequestGroup and one draft request for each
 * line. The prescriber is left out, as it is not part of what is kept. If anything would come back changed, the form
 * stays as it is: nothing the doctor wrote may get lost over the format.
 */
export function toKept(part: PatientPart): Bundle | PatientPart {
  try {
    const kept = write(part);
    return sameText(read(kept), part) ? kept : part;
  } catch {
    return part;
  }
}

/** Also reads the forms that earlier versions kept in the app's own format. */
export const fromKept = (kept: Bundle | PatientPart): PatientPart => ('resourceType' in kept ? read(kept) : kept);

function write(part: PatientPart): Bundle {
  const { patient, requests } = toFhir({ ...NO_PRESCRIBER, ...part });
  if (!part.patientName) delete patient.name;
  const drafts = requests.map((request, at): Request => {
    const { contained, requester, ...draft } = request;
    draft.status = 'draft';
    if (!part.patientName) delete draft.subject.display;
    if (draft.resourceType === 'MedicationRequest') {
      // FHIR asks every order for a medicine, so a line without one says that it is not known yet.
      if (!Object.keys(draft.medicationCodeableConcept!).length) draft.medicationCodeableConcept = { extension: [{ url: ABSENT, valueCode: 'unknown' }] };
      return draft;
    }
    if (!Object.keys(draft.code!).length) delete draft.code;
    const { unsure } = part.tests[at - part.items.length]!;
    return unsure === undefined ? draft : { ...draft, extension: [...(draft.extension ?? []), { url: UNCLEAR, valueBoolean: unsure }] };
  });
  const { notes, testNotes } = part.notesFrom ?? {};
  const extension: Extension[] = [
    { url: OWN.day, valueDate: part.day },
    { url: OWN.datePicked, valueBoolean: part.datePicked ?? false },
    ...(part.quiet ? [{ url: OWN.quiet, valueBoolean: true }] : []),
    // Otherwise each line has them, as in a saved prescription.
    ...(part.notes && !part.items.length ? [{ url: OWN.notes, valueString: part.notes }] : []),
    ...(part.testNotes && !part.tests.length ? [{ url: OWN.testNotes, valueString: part.testNotes }] : []),
    ...(part.followUp && !drafts.length ? [{ url: FOLLOW_UP, valueDate: part.followUp }] : []),
    ...(part.printPreparation && !part.tests.length ? [{ url: PRINTED, valueBoolean: true }] : []),
    ...(notes ? [{ url: OWN.notesFrom, valueString: notes }] : []),
    ...(testNotes ? [{ url: OWN.testNotesFrom, valueString: testNotes }] : []),
  ];
  const group: RequestGroup = {
    resourceType: 'RequestGroup',
    id: part.id,
    extension,
    groupIdentifier: { system: GROUP, value: part.id },
    status: 'draft',
    intent: 'order',
    subject: { reference: `Patient/${part.patientId}` },
    ...(part.date && { authoredOn: part.date }),
    ...(drafts.length && { action: drafts.map(({ resourceType, id }) => ({ resource: { reference: `${resourceType}/${id}` } })) }),
  };
  const entry = [patient, group, ...drafts].map((resource: FhirResource) => ({ fullUrl: `${BASE}/${resource.resourceType}/${resource.id}`, resource }));
  return { resourceType: 'Bundle', type: 'collection', timestamp: patient.meta!.lastUpdated!, entry };
}

function read(kept: Bundle): PatientPart {
  const all = (kept.entry ?? []).flatMap(({ resource }) => (resource ? [resource] : []));
  const patient = all.find((one): one is Patient => one.resourceType === 'Patient')!;
  const group = all.find((one): one is RequestGroup => one.resourceType === 'RequestGroup')!;
  const requests = all.filter((one): one is Request => one.resourceType === 'MedicationRequest' || one.resourceType === 'ServiceRequest');
  const own = (url: string) => group.extension?.find((one) => one.url === url);
  const rx = fromFhir({ patient, requests });
  const followUp = rx.followUp ?? own(FOLLOW_UP)?.valueDate;
  const unclear = new Map(requests.filter((one): one is ServiceRequest => one.resourceType === 'ServiceRequest').map(({ id, extension }) => [id, extension?.find(({ url }) => url === UNCLEAR)?.valueBoolean]));
  const [notes, testNotes] = [own(OWN.notesFrom)?.valueString, own(OWN.testNotesFrom)?.valueString];
  return {
    id: group.id!,
    patientId: rx.patientId,
    patientName: rx.patientName,
    patientAge: rx.patientAge,
    patientSex: rx.patientSex,
    patientAddress: rx.patientAddress,
    items: rx.items,
    notes: rx.notes || (own(OWN.notes)?.valueString ?? ''),
    tests: rx.tests.map((test) => ({ ...test, ...(unclear.get(test.key) !== undefined && { unsure: unclear.get(test.key)! }) })),
    testNotes: rx.testNotes || (own(OWN.testNotes)?.valueString ?? ''),
    printPreparation: rx.printPreparation || (own(PRINTED)?.valueBoolean ?? false),
    date: group.authoredOn ?? '',
    day: own(OWN.day)?.valueDate ?? '',
    datePicked: own(OWN.datePicked)?.valueBoolean ?? false,
    ...(followUp && { followUp }),
    ...((notes || testNotes) && { notesFrom: { ...(notes && { notes }), ...(testNotes && { testNotes }) } }),
    ...(own(OWN.quiet)?.valueBoolean && { quiet: true }),
  };
}

/** The same whatever the order in which it was put together. */
const sameText = (a: unknown, b: unknown) => inOrder(a) === inOrder(b);
const inOrder = (value: unknown) =>
  JSON.stringify(value, (_, one: unknown) => (one && typeof one === 'object' && !Array.isArray(one) ? Object.fromEntries(Object.entries(one).sort(([a], [b]) => (a < b ? -1 : 1))) : one));
