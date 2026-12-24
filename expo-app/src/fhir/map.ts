import type { Extension, MedicationRequest, Organization, Patient, Practitioner, PractitionerRole, Signature as FhirSignature } from 'fhir/r4';

import { DRUG_SYSTEM } from '../drugs/refresh';
import { medicineName, type Prescription, type PrescriptionItem, type Signature } from '../prescription';
import { strokesToSvg, svgToStrokes } from '../signature/svg';

const BASE = 'https://rxbuilder.vercel.app/fhir';
const EXTENSION = `${BASE}/StructureDefinition`;
/** R4 Patient holds a birth date, not an age, and a birth date must not be guessed from one. */
const AGE = `${EXTENSION}/stated-age`;
const SIGNATURE = `${EXTENSION}/prescriber-signature`;
const NAMES = {
  generic: `${EXTENSION}/generic-name`,
  brand: `${EXTENSION}/brand-name`,
  strength: `${EXTENSION}/dosage-strength`,
  form: `${EXTENSION}/dosage-form`,
} as const;
const GROUP = `${BASE}/prescription`;
const LINE = `${GROUP}/line`;
const NUMBERS = { doctorLicence: `${BASE}/prc-licence`, doctorPtr: `${BASE}/ptr`, doctorS2: `${BASE}/s2` } as const;

export interface PrescriptionResources {
  patient: Patient;
  requests: MedicationRequest[];
}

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
  const contained = prescriber(rx);
  const requests = rx.items.map(
    (item, index): MedicationRequest => ({
      resourceType: 'MedicationRequest',
      id: item.key,
      meta: { lastUpdated: savedAt },
      contained,
      // Position in the prescription, so the printed order survives a reload.
      identifier: [{ system: LINE, value: String(index + 1) }],
      groupIdentifier: { system: GROUP, value: rx.id },
      status: 'active',
      intent: 'order',
      medicationCodeableConcept: medication(item),
      subject: { reference: `Patient/${rx.patientId}`, display: rx.patientName },
      requester: { reference: '#prescriber-role' },
      ...(rx.date && { authoredOn: rx.date }),
      ...(item.sig && { dosageInstruction: [{ text: item.sig }] }),
      ...(item.quantity && { dispenseRequest: { quantity: toQuantity(item.quantity) } }),
      ...(rx.notes && { note: [{ text: rx.notes }] }),
      ...(rx.signature && { extension: [{ url: SIGNATURE, valueSignature: toFhirSignature(rx.signature, savedAt) }] }),
    }),
  );
  return { patient, requests };
}

/** Reads one prescription. Given the lines of several, it takes the one saved last. */
export function fromFhir({ patient, requests }: PrescriptionResources): Prescription {
  const line = (r: MedicationRequest) => Number(r.identifier?.find((i) => i.system === LINE)?.value ?? 0);
  const saved = (r: MedicationRequest) => r.meta?.lastUpdated ?? '';
  const last = requests.reduce<MedicationRequest | undefined>((a, b) => (a && saved(a) >= saved(b) ? a : b), undefined);
  const sorted = requests
    .filter((r) => r.groupIdentifier?.value === last?.groupIdentifier?.value)
    .sort((a, b) => line(a) - line(b));
  const first = sorted[0];
  const within = first?.contained ?? [];
  const doctor = within.find((r): r is Practitioner => r.resourceType === 'Practitioner');
  const role = within.find((r): r is PractitionerRole => r.resourceType === 'PractitionerRole');
  const clinic = within.find((r): r is Organization => r.resourceType === 'Organization');
  const contact = (system: string) => role?.telecom?.find((t) => t.system === system)?.value ?? '';
  const number = (name: keyof typeof NUMBERS) => doctor?.identifier?.find((i) => i.system === NUMBERS[name])?.value ?? '';
  const age = patient.extension?.find((e) => e.url === AGE);
  return {
    id: first?.groupIdentifier?.value ?? '',
    patientId: patient.id!,
    patientName: patient.name?.[0]?.text ?? '',
    patientAge: age?.valueString ?? (age?.valueAge ? String(age.valueAge.value) : ''),
    patientSex: patient.gender === 'male' || patient.gender === 'female' ? patient.gender : '',
    patientAddress: patient.address?.[0]?.text ?? '',
    date: first?.authoredOn ?? '',
    notes: first?.note?.[0]?.text ?? '',
    doctorName: doctor?.name?.[0]?.text ?? '',
    doctorSpecialty: role?.specialty?.[0]?.text ?? '',
    clinicName: clinic?.name ?? '',
    clinicAddress: clinic?.address?.[0]?.text ?? '',
    doctorEmail: contact('email'),
    doctorPhone: contact('phone'),
    doctorLicence: number('doctorLicence'),
    doctorPtr: number('doctorPtr'),
    doctorS2: number('doctorS2'),
    signature: fromFhirSignature(first?.extension?.find((e) => e.url === SIGNATURE)?.valueSignature),
    items: sorted.map((request) => {
      const concept = request.medicationCodeableConcept;
      const named = (name: keyof typeof NAMES) => concept?.extension?.find((e) => e.url === NAMES[name])?.valueString ?? '';
      const quantity = request.dispenseRequest?.quantity;
      return {
        key: request.id!,
        reg: concept?.coding?.find((c) => c.system === DRUG_SYSTEM)?.code ?? '',
        generic: named('generic'),
        brand: named('brand'),
        strength: named('strength'),
        form: named('form'),
        quantity: [quantity?.value, quantity?.unit].filter((v) => v !== undefined).join(' '),
        sig: request.dosageInstruction?.[0]?.text ?? '',
      };
    }),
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
          ...(rx.clinicName && { name: rx.clinicName }),
          ...(rx.clinicAddress && { address: [{ text: rx.clinicAddress }] }),
        }
      : undefined;
  const role: PractitionerRole = {
    resourceType: 'PractitionerRole',
    id: 'prescriber-role',
    practitioner: { reference: '#prescriber' },
    ...(clinic && { organization: { reference: '#clinic' } }),
    ...(rx.doctorSpecialty && { specialty: [{ text: rx.doctorSpecialty }] }),
    ...(telecom.length && { telecom }),
  };
  return clinic ? [role, practitioner, clinic] : [role, practitioner];
}

/** A custom or reworded medicine has text only: a code would claim it is a registered product. */
function medication(item: PrescriptionItem): MedicationRequest['medicationCodeableConcept'] {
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
function toQuantity(text: string): { value?: number; unit?: string } {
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
