import type { Extension, MedicationRequest, Patient, Practitioner } from 'fhir/r4';

import { medicineName, type Prescription, type PrescriptionItem } from '../prescription';
import { DRUG_SYSTEM } from '../drugs/refresh';

const EXTENSION = 'https://rxbuilder.vercel.app/fhir/StructureDefinition';
/** R4 Patient holds a birth date, not an age, and a birth date must not be guessed from one. */
const AGE = `${EXTENSION}/stated-age`;
const SIGNATURE = `${EXTENSION}/prescriber-signature`;
const FORM = `${EXTENSION}/dosage-form`;
const STRENGTH = `${EXTENSION}/dosage-strength`;
const GROUP = 'https://rxbuilder.vercel.app/fhir/prescription';
const LICENCE = 'https://rxbuilder.vercel.app/fhir/prc-licence';
const PTR = 'https://rxbuilder.vercel.app/fhir/ptr';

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

  const practitioner: Practitioner = {
    resourceType: 'Practitioner',
    id: 'prescriber',
    ...(rx.doctorName && { name: [{ text: rx.doctorName }] }),
    ...(rx.doctorSpecialty && { qualification: [{ code: { text: rx.doctorSpecialty } }] }),
    ...(rx.doctorAddress && { address: [{ text: rx.doctorAddress }] }),
  };
  const telecom = [
    ...(rx.doctorEmail ? [{ system: 'email' as const, value: rx.doctorEmail }] : []),
    ...(rx.doctorPhone ? [{ system: 'phone' as const, value: rx.doctorPhone }] : []),
  ];
  if (telecom.length) practitioner.telecom = telecom;
  const identifier = [
    ...(rx.doctorLicence ? [{ system: LICENCE, value: rx.doctorLicence }] : []),
    ...(rx.doctorPtr ? [{ system: PTR, value: rx.doctorPtr }] : []),
  ];
  if (identifier.length) practitioner.identifier = identifier;

  const requests = rx.items.map(
    (item, index): MedicationRequest => ({
      resourceType: 'MedicationRequest',
      id: item.key,
      meta: { lastUpdated: savedAt },
      contained: [practitioner],
      // Position in the prescription, so the printed order survives a reload.
      identifier: [{ system: `${GROUP}/line`, value: String(index + 1) }],
      groupIdentifier: { system: GROUP, value: rx.id },
      status: 'active',
      intent: 'order',
      medicationCodeableConcept: medication(item),
      subject: { reference: `Patient/${rx.patientId}`, display: rx.patientName },
      requester: { reference: '#prescriber' },
      ...(rx.date && { authoredOn: rx.date }),
      ...(item.sig && { dosageInstruction: [{ text: item.sig }] }),
      ...(item.quantity && { dispenseRequest: { quantity: toQuantity(item.quantity) } }),
      ...(rx.signature && { extension: [signatureExtension(rx.signature, savedAt)] }),
    }),
  );
  return { patient, requests };
}

export function fromFhir({ patient, requests }: PrescriptionResources): Prescription {
  const line = (r: MedicationRequest) => Number(r.identifier?.[0]?.value ?? 0);
  const sorted = [...requests].sort((a, b) => line(a) - line(b));
  const first = sorted[0];
  const doctor = first?.contained?.find(
    (r): r is Practitioner => r.resourceType === 'Practitioner',
  );
  const contact = (system: string) =>
    doctor?.telecom?.find((t) => t.system === system)?.value ?? '';
  const number = (system: string) =>
    doctor?.identifier?.find((i) => i.system === system)?.value ?? '';
  const age = patient.extension?.find((e) => e.url === AGE);
  const signature = first?.extension?.find((e) => e.url === SIGNATURE)?.valueSignature?.data;
  return {
    id: first?.groupIdentifier?.value ?? '',
    patientId: patient.id!,
    patientName: patient.name?.[0]?.text ?? '',
    patientAge: age?.valueString ?? (age?.valueAge ? String(age.valueAge.value) : ''),
    patientSex: patient.gender === 'male' || patient.gender === 'female' ? patient.gender : '',
    patientAddress: patient.address?.[0]?.text ?? '',
    date: first?.authoredOn ?? '',
    doctorName: doctor?.name?.[0]?.text ?? '',
    doctorSpecialty: doctor?.qualification?.[0]?.code.text ?? '',
    doctorAddress: doctor?.address?.[0]?.text ?? '',
    doctorEmail: contact('email'),
    doctorPhone: contact('phone'),
    doctorLicence: number(LICENCE),
    doctorPtr: number(PTR),
    signature: signature ? (/ d="([^"]*)"/.exec(atob(signature))?.[1] ?? '') : '',
    items: sorted.map((request) => {
      const concept = request.medicationCodeableConcept;
      const text = (url: string) =>
        concept?.extension?.find((e) => e.url === url)?.valueString ?? '';
      const quantity = request.dispenseRequest?.quantity;
      return {
        key: request.id!,
        reg: concept?.coding?.[0]?.code ?? '',
        generic: concept?.coding?.[0]?.extension?.[0]?.valueString ?? '',
        brand: concept?.coding?.[0]?.display ?? '',
        strength: text(STRENGTH),
        form: text(FORM),
        quantity: [quantity?.value, quantity?.unit].filter((v) => v !== undefined).join(' '),
        sig: request.dosageInstruction?.[0]?.text ?? '',
      };
    }),
  };
}

function medication(item: PrescriptionItem): MedicationRequest['medicationCodeableConcept'] {
  const extension = [
    ...(item.strength ? [{ url: STRENGTH, valueString: item.strength }] : []),
    ...(item.form ? [{ url: FORM, valueString: item.form }] : []),
  ];
  return {
    ...(extension.length && { extension }),
    coding: [
      {
        extension: [{ url: `${EXTENSION}/generic-name`, valueString: item.generic }],
        system: DRUG_SYSTEM,
        code: item.reg,
        ...(item.brand && { display: item.brand }),
      },
    ],
    text: medicineName(item),
  };
}

function ageExtension(age: string): Extension {
  return /^\d+(\.\d+)?$/.test(age)
    ? {
        url: AGE,
        valueAge: { value: Number(age), unit: 'years', system: 'http://unitsofmeasure.org', code: 'a' },
      }
    : { url: AGE, valueString: age };
}

/** "30", "30 tablets" and "one bottle" all keep what the prescriber typed. */
function toQuantity(text: string): { value?: number; unit?: string } {
  const [, value, unit] = /^(\d+(?:\.\d+)?)\s*(.*)$/.exec(text.trim()) ?? [, , text.trim()];
  return { ...(value && { value: Number(value) }), ...(unit && { unit }) };
}

function signatureExtension(path: string, when: string): Extension {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 200"><path fill="none" stroke="#000" stroke-width="4" d="${path}"/></svg>`;
  return {
    url: SIGNATURE,
    valueSignature: {
      type: [{ system: 'urn:iso-astm:E1762-95:2013', code: '1.2.840.10065.1.12.1.1', display: "Author's Signature" }],
      when,
      who: { reference: '#prescriber' },
      sigFormat: 'image/svg+xml',
      data: btoa(svg),
    },
  };
}
