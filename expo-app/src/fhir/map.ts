import type { Extension, MedicationRequest, Organization, Patient, Practitioner, PractitionerRole, ServiceRequest, Signature as FhirSignature } from 'fhir/r4';

import { DRUG_SYSTEM } from '../drugs/refresh';
import { dosageFor, dosageInWords, hasData } from './dosage';
import { asConcept, olderShape } from './medication';
import { kindOf, kindTitle, type Kind } from '../kinds';
import { medicineName, specialtyText, type Prescription, type PrescriptionItem, type RequestedTest, type Signature, type Specialty } from '../prescription';
import { strokesToSvg, svgToStrokes } from '../signature/svg';

export const BASE = 'https://rxbuilder.vercel.app/fhir';
export const EXTENSION = `${BASE}/StructureDefinition`;
/** R4 Patient holds a birth date, not an age, and a birth date must not be guessed from one. */
export const AGE = `${EXTENSION}/stated-age`;
export const SIGNATURE = `${EXTENSION}/prescriber-signature`;
export const NAMES = {
  generic: `${EXTENSION}/generic-name`,
  brand: `${EXTENSION}/brand-name`,
  strength: `${EXTENSION}/dosage-strength`,
  form: `${EXTENSION}/dosage-form`,
} as const;
/** Which test of the app's own list a request names, for when it has no LOINC code. */
const TEST = `${BASE}/lab-test`;
/** Whether the page of the lab request also prints how the patient prepares. */
export const PRINTED = `${EXTENSION}/printed-preparation`;
export const OPTIONAL = `${EXTENSION}/optional-test`;
export const FOLLOW_UP = `${EXTENSION}/follow-up`;
/** What the doctor said a line is: medicine, vaccine or device. */
export const KIND = `${BASE}/item-kind`;
/** Of HL7: "Immunization". */
export const VACCINE = { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'IMMUNIZ', display: 'Immunization' };
export const ABSENT = 'http://hl7.org/fhir/StructureDefinition/data-absent-reason';
const LOINC = 'http://loinc.org';
/** The LOINC release the codes and names come from. */
export const LOINC_VERSION = '2.83';
export const GROUP = `${BASE}/prescription`;
const LINE = `${GROUP}/line`;
export const NUMBERS = { doctorLicence: `${BASE}/prc-licence`, doctorPtr: `${BASE}/ptr`, doctorS2: `${BASE}/s2` } as const;

/** One medicine or one lab test. */
export type Request = MedicationRequest | ServiceRequest;
export interface PrescriptionResources {
  patient: Patient;
  requests: Request[];
}

/** The prescription a request belongs to. */
export const groupOf = (request: Request): string =>
  (request.resourceType === 'ServiceRequest' ? request.requisition : request.groupIdentifier)?.value ?? '';

export function toFhir(rx: Prescription, savedAt = new Date().toISOString()): PrescriptionResources {
  const patient: Patient = {
    resourceType: 'Patient',
    id: rx.patientId,
    meta: { lastUpdated: savedAt },
    name: [{ text: rx.patientName }],
    ...(rx.patientSex && { gender: rx.patientSex }),
    ...(rx.patientAddress && { address: [{ text: rx.patientAddress }] }),
    ...(rx.patientAge && { extension: [ageExtension(rx.patientAge)] }),
  };
  const common = (key: string, index: number) => ({
    id: key,
    meta: { lastUpdated: savedAt },
    contained: prescriber(rx),
    // Position on the page, so the printed order survives a reload.
    identifier: [{ system: LINE, value: String(index + 1) }],
    status: 'active' as const,
    intent: 'order' as const,
    subject: { reference: `Patient/${rx.patientId}`, display: rx.patientName },
    requester: { reference: '#prescriber-role' },
    ...(rx.date && { authoredOn: rx.date }),
  });
  const shared: Extension[] = [
    ...(rx.signature ? [{ url: SIGNATURE, valueSignature: toFhirSignature(rx.signature, savedAt) }] : []),
    ...(rx.followUp ? [{ url: FOLLOW_UP, valueDate: rx.followUp }] : []),
  ];
  const medicines = rx.items.map(
    (item, index): MedicationRequest => ({
      resourceType: 'MedicationRequest',
      ...common(item.key, index),
      groupIdentifier: { system: GROUP, value: rx.id },
      ...kindToFhir(item),
      medicationCodeableConcept: medication(item),
      ...(item.sig && { dosageInstruction: [item.meant ? (dosageFor(item) ?? { text: item.sig }) : { text: item.sig }] }),
      ...(item.quantity && { dispenseRequest: { quantity: toQuantity(item.quantity) } }),
      ...(rx.notes && { note: [{ text: rx.notes }] }),
      ...(shared.length && { extension: shared }),
    }),
  );
  const tests = rx.tests.map(
    (test, index): ServiceRequest => ({
      resourceType: 'ServiceRequest',
      ...common(test.key, index),
      requisition: { system: GROUP, value: rx.id },
      ...requestedTest(test),
      ...(test.preparation && { patientInstruction: test.preparation }),
      ...(rx.testNotes && { note: [{ text: rx.testNotes }] }),
      extension: [
        ...shared,
        ...(test.optional ? [{ url: OPTIONAL, valueBoolean: true }] : []),
        ...(rx.printPreparation ? [{ url: PRINTED, valueBoolean: true }] : []),
      ],
    }),
  );
  return { patient, requests: [...medicines, ...tests.map(({ extension, ...test }) => (extension?.length ? { ...test, extension } : test))] };
}

export const readSpecialties = (role: PractitionerRole | undefined): Specialty[] =>
  (role?.specialty ?? []).flatMap(({ text, coding }) => {
    if (!text?.trim()) return [];
    const codes = coding?.map(({ system, code, display }) => ({ ...(system && { system }), ...(code && { code }), ...(display && { display }) }));
    return [{ text: text.trim(), ...(codes?.length && { coding: codes }) }];
  });

/** Reads one prescription. Given the lines of several, it takes the one saved last. */
export function fromFhir({ patient, requests }: PrescriptionResources): Prescription {
  const line = (r: Request) => Number(r.identifier?.find((i) => i.system === LINE)?.value ?? 0);
  const saved = (r: Request) => r.meta?.lastUpdated ?? '';
  const last = requests.reduce<Request | undefined>((a, b) => (a && saved(a) >= saved(b) ? a : b), undefined);
  const sorted = requests
    .filter((r) => last && groupOf(r) === groupOf(last))
    .sort((a, b) => line(a) - line(b));
  const medicines = sorted.filter((r): r is MedicationRequest => r.resourceType === 'MedicationRequest');
  const tests = sorted.filter((r): r is ServiceRequest => r.resourceType === 'ServiceRequest');
  const first = sorted[0];
  const within = first?.contained ?? [];
  const doctor = within.find((r): r is Practitioner => r.resourceType === 'Practitioner');
  const role = within.find((r): r is PractitionerRole => r.resourceType === 'PractitionerRole');
  const clinic = within.find((r): r is Organization => r.resourceType === 'Organization');
  const contact = (system: string) => role?.telecom?.find((t) => t.system === system)?.value ?? '';
  const number = (name: keyof typeof NUMBERS) => doctor?.identifier?.find((i) => i.system === NUMBERS[name])?.value ?? '';
  const specialties = readSpecialties(role);
  const age = patient.extension?.find((e) => e.url === AGE);
  const followUp = first?.extension?.find((e) => e.url === FOLLOW_UP)?.valueDate;
  return {
    id: first ? groupOf(first) : '',
    patientId: patient.id!,
    patientName: patient.name?.[0]?.text ?? '',
    patientAge: age?.valueString ?? (age?.valueAge ? String(age.valueAge.value) : ''),
    patientSex: patient.gender === 'male' || patient.gender === 'female' ? patient.gender : '',
    patientAddress: patient.address?.[0]?.text ?? '',
    date: first?.authoredOn ?? '',
    notes: medicines[0]?.note?.[0]?.text ?? '',
    testNotes: tests[0]?.note?.[0]?.text ?? '',
    ...(followUp && { followUp }),
    printPreparation: flag(tests[0], PRINTED),
    doctorName: doctor?.name?.[0]?.text ?? '',
    doctorSpecialty: specialtyText(specialties),
    ...((specialties.length > 1 || specialties[0]?.coding) && { specialties }),
    clinicName: clinic?.name ?? '',
    clinicAddress: clinic?.address?.[0]?.text ?? '',
    doctorEmail: contact('email'),
    doctorPhone: contact('phone'),
    doctorLicence: number('doctorLicence'),
    doctorPtr: number('doctorPtr'),
    doctorS2: number('doctorS2'),
    signature: fromFhirSignature(first?.extension?.find((e) => e.url === SIGNATURE)?.valueSignature),
    tests: tests.map(fromRequestedTest),
    items: medicines.map(medicineOf),
  };
}

export function medicineOf(order: MedicationRequest): PrescriptionItem {
  const request = asConcept(order);
  const concept = request.medicationCodeableConcept;
  const named = (name: keyof typeof NAMES) => concept?.extension?.find((e) => e.url === NAMES[name])?.valueString ?? '';
  const quantity = request.dispenseRequest?.quantity;
  const said = request.category?.flatMap(({ coding }) => coding ?? []).find(({ system }) => system === KIND)?.code;
  const kind = (['medicine', 'vaccine', 'device'] as const).find((one) => one === said);
  const dosage = request.dosageInstruction?.[0];
  return {
    key: request.id!,
    reg: concept?.coding?.find((c) => c.system === DRUG_SYSTEM)?.code ?? '',
    generic: named('generic'),
    brand: named('brand'),
    strength: named('strength'),
    form: named('form'),
    quantity: [quantity?.value, quantity?.unit].filter((v) => v !== undefined).join(' '),
    sig: dosage?.text ?? '',
    ...(hasData(dosage) && { meant: dosageInWords(dosage!) }),
    ...(kind && { kind }),
  };
}

/** Who prescribed, and at which clinic, kept inside each request as they were on that day. */
function prescriber(rx: Prescription): [PractitionerRole, Practitioner, ...Organization[]] {
  const identifier = (Object.keys(NUMBERS) as (keyof typeof NUMBERS)[])
    .filter((name) => rx[name])
    .map((name) => ({ system: NUMBERS[name], value: rx[name] }));
  const telecom = [
    ...(rx.doctorEmail ? [{ system: 'email' as const, value: rx.doctorEmail }] : []),
    ...(rx.doctorPhone ? [{ system: 'phone' as const, value: rx.doctorPhone }] : []),
  ];
  const practitioner: Practitioner = {
    resourceType: 'Practitioner',
    id: 'prescriber',
    ...(rx.doctorName && { name: [{ text: rx.doctorName }] }),
    ...(identifier.length && { identifier }),
  };
  const clinic: Organization | undefined =
    rx.clinicName || rx.clinicAddress
      ? {
          resourceType: 'Organization',
          id: 'clinic',
          // R4 asks every organization for a name (org-1), so a missing one is stated as such.
          ...(rx.clinicName ? { name: rx.clinicName } : { _name: { extension: [{ url: ABSENT, valueCode: 'unknown' }] } }),
          ...(rx.clinicAddress && { address: [{ text: rx.clinicAddress }] }),
        }
      : undefined;
  const role: PractitionerRole = {
    resourceType: 'PractitionerRole',
    id: 'prescriber-role',
    practitioner: { reference: '#prescriber' },
    ...(clinic && { organization: { reference: '#clinic' } }),
    ...(rx.doctorSpecialty && { specialty: rx.specialties && specialtyText(rx.specialties) === rx.doctorSpecialty.trim() ? rx.specialties : [{ text: rx.doctorSpecialty }] }),
    ...(telecom.length && { telecom }),
  };
  return clinic ? [role, practitioner, clinic] : [role, practitioner];
}

/**
 * Every line is kept as a MedicationRequest, so that no version of the app loses one. A vaccine or a device says so in
 * its category. The app's own code is there only when the doctor said it.
 */
function kindToFhir(item: PrescriptionItem): Pick<MedicationRequest, 'category'> {
  const kind: Kind = kindOf(item);
  const coding = [...(kind === 'vaccine' ? [VACCINE] : []), ...(item.kind ? [{ system: KIND, code: kind }] : [])];
  return kind === 'medicine' && !item.kind ? {} : { category: [{ ...(coding.length && { coding }), text: kindTitle(kind) }] };
}

/** A custom or reworded medicine has text only: a code would claim it is a registered product. */
function medication(item: PrescriptionItem): NonNullable<MedicationRequest['medicationCodeableConcept']> {
  const extension = (Object.keys(NAMES) as (keyof typeof NAMES)[])
    .filter((name) => item[name])
    .map((name) => ({ url: NAMES[name], valueString: item[name] }));
  const text = medicineName(item);
  return {
    ...(extension.length && { extension }),
    ...(item.reg && { coding: [{ system: DRUG_SYSTEM, code: item.reg, ...(item.brand && { display: item.brand }) }] }),
    ...(text && { text }),
  };
}

/**
 * A line that asks for one LOINC test is coded as that test. One that asks for several, such as
 * "Serum Electrolytes (Na,K)", names them as details, because codings side by side mean the same thing.
 */
function requestedTest({ test, name, codes }: RequestedTest): Pick<ServiceRequest, 'code' | 'orderDetail'> {
  const coding = codes.map(({ code, name: display }) => ({ system: LOINC, version: LOINC_VERSION, code, display }));
  const own = test ? [{ system: TEST, code: test }] : [];
  const several = coding.length > 1;
  const all = [...(several ? [] : coding), ...own];
  return {
    code: { ...(all.length && { coding: all }), ...(name && { text: name }) },
    ...(several && { orderDetail: coding.map((one) => ({ coding: [one] })) }),
  };
}

export function fromRequestedTest(order: ServiceRequest): RequestedTest {
  const request = olderShape(order);
  const coding = [request.code, ...(request.orderDetail ?? [])].flatMap((concept) => concept?.coding ?? []);
  return {
    key: request.id!,
    test: coding.find((c) => c.system === TEST)?.code ?? '',
    name: request.code?.text ?? '',
    codes: coding.filter((c) => c.system === LOINC).map((c) => ({ code: c.code!, name: c.display ?? '' })),
    preparation: request.patientInstruction ?? '',
    optional: flag(request, OPTIONAL),
  };
}

const flag = (request: ServiceRequest | undefined, url: string) => request?.extension?.find((e) => e.url === url)?.valueBoolean ?? false;

function ageExtension(age: string): Extension {
  return isPlainNumber(age)
    ? {
        url: AGE,
        valueAge: { value: Number(age), unit: 'years', system: 'http://unitsofmeasure.org', code: 'a' },
      }
    : { url: AGE, valueString: age };
}

/** Whether a number gives back the same text. "007" and "1.50" do not, so they stay text. */
const isPlainNumber = (text: string) => /^\d+(\.\d+)?$/.test(text) && String(Number(text)) === text;

/** "30", "30 tablets" and "one bottle" all keep what the prescriber typed. */
export function toQuantity(text: string): { value?: number; unit?: string } {
  const [, value, unit] = /^(\S+)(?: (\S.*))?$/s.exec(text) ?? [];
  return value && isPlainNumber(value) ? { value: Number(value), ...(unit && { unit }) } : { unit: text };
}

function toFhirSignature(signature: Signature, when: string): FhirSignature {
  const image =
    signature.kind === 'picture'
      ? { sigFormat: 'image/png', data: signature.png.slice(signature.png.indexOf(',') + 1) }
      : { sigFormat: 'image/svg+xml', data: btoa(strokesToSvg(signature)) };
  return {
    type: [{ system: 'urn:iso-astm:E1762-95:2013', code: '1.2.840.10065.1.12.1.1', display: "Author's Signature" }],
    when,
    who: { reference: '#prescriber' },
    ...image,
  };
}

function fromFhirSignature(signature: FhirSignature | undefined): Signature | null {
  if (!signature?.data) return null;
  if (signature.sigFormat === 'image/png') return { kind: 'picture', png: `data:image/png;base64,${signature.data}` };
  return svgToStrokes(atob(signature.data));
}
