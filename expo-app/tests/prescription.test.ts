import type { MedicationRequest } from 'fhir/r4';

import { fromFhir, toFhir } from '../src/fhir/map';
import { blankPrescription, editItem, type Prescription } from '../src/prescription';
import { asNew } from '../src/rxDate';

const rx: Prescription = {
  id: 'rx-1',
  patientId: 'patient-1',
  patientName: 'Sample <b>Patient</b>',
  patientAge: '34',
  patientSex: 'female',
  patientAddress: '1 Sample Street',
  date: '2026-12-24',
  doctorName: 'Sample Doctor, MD',
  doctorSpecialty: 'General Medicine',
  clinicName: 'Sample Clinic',
  clinicAddress: '2 Clinic Road',
  doctorEmail: 'doctor@example.com',
  doctorPhone: '000 0000',
  doctorLicence: '0001',
  doctorPtr: '0002',
  doctorS2: 'S2-0003',
  notes: 'Return after 7 days.\nBring the X-ray.',
  testNotes: 'Fax the result.',
  printPreparation: true,
  tests: [
    { key: 't1', test: 'fbs', name: 'Fasting Blood Sugar', codes: [{ code: '1558-6', name: 'Fasting glucose [Mass/volume] in Serum or Plasma' }], preparation: 'Fast 8 hours.', optional: true },
    { key: 't2', test: 'na-k', name: 'Serum Electrolytes (Na,K)', codes: [{ code: '2951-2', name: 'Sodium [Moles/volume] in Serum or Plasma' }, { code: '2823-3', name: 'Potassium [Moles/volume] in Serum or Plasma' }], preparation: '', optional: false },
    { key: 't3', test: '', name: 'Sample <i>assay</i>', codes: [], preparation: '', optional: false },
  ],
  signature: { kind: 'strokes', width: 600, height: 200, strokes: [[[10, 10, 0], [200.5, 90, 16]], [[300, 100, 0]]] },
  items: [
    { key: 'a', reg: 'DR-1', generic: 'Amoxicillin', brand: 'Samplemox', strength: '500 mg', form: 'Capsule', quantity: '21', sig: '1 capsule 3 times a day' },
    { key: 'b', reg: 'DR-2', generic: 'Paracetamol', brand: '', strength: '', form: '', quantity: '10 tablets', sig: '' },
    { key: 'c', reg: '', generic: 'Zinc oxide + calamine', brand: '', strength: '', form: 'Lotion', quantity: '1', sig: 'Apply twice a day' },
  ],
};

test('a prescription survives FHIR and back, whatever order the lines are read in', () => {
  const { patient, requests } = toFhir(rx);
  expect(patient).toMatchObject({ resourceType: 'Patient', gender: 'female' });
  expect(patient.birthDate).toBeUndefined();
  expect(requests[0]).toMatchObject({
    resourceType: 'MedicationRequest', status: 'active', intent: 'order',
    subject: { reference: 'Patient/patient-1' }, dispenseRequest: { quantity: { value: 21 } },
  });
  expect(fromFhir({ patient, requests: [...requests].reverse() })).toEqual(rx);
});

test('the prescriber and clinic are described inside every request', () => {
  const { requests } = toFhir(rx);
  for (const request of requests) {
    expect(request.contained?.map((r) => [r.resourceType, r.id])).toEqual([
      ['PractitionerRole', 'prescriber-role'], ['Practitioner', 'prescriber'], ['Organization', 'clinic'],
    ]);
    expect(request.requester).toEqual({ reference: '#prescriber-role' });
    expect(request.note).toEqual([{ text: request.resourceType === 'ServiceRequest' ? rx.testNotes : rx.notes }]);
  }
  expect(toFhir({ ...rx, clinicName: '', clinicAddress: '' }).requests[0]!.contained).toHaveLength(2);
});

test('a custom medicine has text and no code', () => {
  const [coded, , custom] = toFhir(rx).requests.map((r) => (r as MedicationRequest).medicationCodeableConcept!);
  expect(coded!.coding).toEqual([expect.objectContaining({ code: 'DR-1', display: 'Samplemox' })]);
  expect(custom!.coding).toBeUndefined();
  expect(custom!.text).toBe('Zinc oxide + calamine Lotion');
});

test('rewording a medicine drops its registration number, quantity and sig do not', () => {
  const item = rx.items[0]!;
  expect(editItem(item, { quantity: '7', sig: 'x' }).reg).toBe('DR-1');
  expect(editItem(item, { strength: '500 mg ' }).reg).toBe('DR-1');
  expect(editItem(item, { strength: '250 mg' }).reg).toBe('');
});

test.each(['8 months', '007', '1.50', '3'])('age %s is kept as typed', (patientAge) => {
  expect(fromFhir(toFhir({ ...rx, patientAge })).patientAge).toBe(patientAge);
});

test.each(['one bottle', '10  tablets', '1.50 mL', '30', '2 boxes of 10', '5 '])('quantity %j is kept as typed', (quantity) => {
  expect(fromFhir(toFhir({ ...rx, items: [{ ...rx.items[0]!, quantity }] })).items[0]!.quantity).toBe(quantity);
});

test('a picture signature and no signature both survive', () => {
  for (const signature of [{ kind: 'picture', png: 'data:image/png;base64,iVBORw0KGgo=' } as const, null]) {
    expect(fromFhir(toFhir({ ...rx, signature })).signature).toEqual(signature);
  }
  expect(toFhir({ ...rx, signature: { kind: 'picture', png: 'data:image/png;base64,iVBORw0KGgo=' } }).requests[0]!.extension![0]!.valueSignature).toMatchObject({
    sigFormat: 'image/png', data: 'iVBORw0KGgo=',
  });
});

test('of several prescriptions for one patient, the one saved last is read', () => {
  const old = toFhir({ ...rx, id: 'old' }, '2026-01-01T00:00:00Z');
  const recent = { ...rx, id: 'new', items: [{ ...rx.items[1]!, key: 'z' }] };
  const { patient, requests } = toFhir(recent, '2026-02-01T00:00:00Z');
  expect(fromFhir({ patient, requests: [...old.requests, ...requests] })).toEqual(recent);
});

test('the next patient starts empty, with the same prescriber and signature', () => {
  let n = 0;
  const next = blankPrescription(() => `id-${n++}`, rx);
  expect(next).toMatchObject({ doctorName: rx.doctorName, clinicName: rx.clinicName, doctorS2: rx.doctorS2, signature: rx.signature });
  expect(next).toMatchObject({ id: 'id-0', patientId: 'id-1', patientName: '', patientSex: '', notes: '', items: [] });
});

test('lab tests carry LOINC codes, and a line for several tests names each of them', () => {
  const [fasting, electrolytes, typed] = toFhir(rx).requests.filter((r) => r.resourceType === 'ServiceRequest');
  expect(fasting).toMatchObject({
    status: 'active', intent: 'order', requisition: { value: 'rx-1' }, patientInstruction: 'Fast 8 hours.',
    code: { text: 'Fasting Blood Sugar', coding: [{ system: 'http://loinc.org', version: '2.83', code: '1558-6', display: 'Fasting glucose [Mass/volume] in Serum or Plasma' }, { code: 'fbs' }] },
  });
  expect(electrolytes!.orderDetail!.map((detail) => detail.coding![0]!.code)).toEqual(['2951-2', '2823-3']);
  expect(electrolytes!.code!.coding!.some((coding) => coding.system === 'http://loinc.org')).toBe(false);
  expect(typed!.code).toEqual({ text: 'Sample <i>assay</i>' });
});

test('LDH is ordered by name, an old record keeps its code, and a repeat of it does not', () => {
  const ldh = { key: 't', test: 'ldh', name: 'LDH', codes: [], preparation: '', optional: false };
  const [request] = toFhir({ ...rx, items: [], tests: [ldh] }).requests;
  expect(request).toMatchObject({ resourceType: 'ServiceRequest', code: { text: 'LDH', coding: [{ code: 'ldh' }] } });
  expect(JSON.stringify(request)).not.toContain('loinc.org');

  const old = { ...rx, items: [], notes: '', tests: [{ ...ldh, codes: [{ code: '2532-0', name: 'Lactate dehydrogenase [Enzymatic activity/volume] in Serum or Plasma' }] }] };
  expect(fromFhir(toFhir(old))).toEqual(old);
  expect(asNew(old).tests).toEqual([{ ...ldh, key: expect.any(String) }]);
  expect(asNew(rx).tests.map(({ codes }) => codes)).toEqual(rx.tests.map(({ codes }) => codes));
});

test('a repeat asks for a test with the code for ordering it, and keeps the others in their order', () => {
  const coombs = { key: 't', test: 'coombs', name: 'Coombs (DAT/IAT)', codes: [{ code: '1007-4', name: 'Direct' }, { code: '1008-2', name: 'Indirect' }], preparation: '', optional: false };
  const old = { ...rx, items: [], notes: '', tests: [coombs] };
  expect(fromFhir(toFhir(old))).toEqual(old);
  expect(asNew(old).tests[0]!.codes.map(({ code }) => code)).toEqual(['1007-4', '50959-6']);
});

test('a lab request without medicines survives too', () => {
  const labs = { ...rx, items: [], notes: '' };
  expect(fromFhir(toFhir(labs))).toEqual(labs);
});
