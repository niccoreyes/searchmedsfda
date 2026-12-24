import { fromFhir, toFhir } from '../src/fhir/map';
import type { Prescription } from '../src/prescription';
import { renderPages } from '../src/rx-page/render';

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
  doctorAddress: '2 Clinic Road',
  doctorEmail: 'doctor@example.com',
  doctorPhone: '000 0000',
  doctorLicence: '0001',
  doctorPtr: '0002',
  signature: 'M10 10L200.5 90',
  items: [
    { key: 'a', reg: 'DR-1', generic: 'Amoxicillin', brand: 'Samplemox', strength: '500 mg', form: 'Capsule', quantity: '21', sig: '1 capsule 3 times a day' },
    { key: 'b', reg: 'DR-2', generic: 'Paracetamol', brand: '', strength: '', form: '', quantity: '10 tablets', sig: '' },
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

test('ages and quantities that are not plain numbers are kept as typed', () => {
  const odd = { ...rx, patientAge: '8 months', items: [{ ...rx.items[0]!, quantity: 'one bottle' }] };
  expect(fromFhir(toFhir(odd))).toEqual(odd);
});

describe('page', () => {
  test('shows typed text as text', () => {
    const { pages } = renderPages(rx);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain('Sample &lt;b&gt;Patient&lt;/b&gt;');
    expect(pages[0]).not.toContain('<b>');
  });

  test('continues on more sheets without losing a medicine', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ ...rx.items[0]!, key: String(i), generic: `Drug${i}`, strength: 'long '.repeat(i * 4) }));
    const { pages } = renderPages({ ...rx, items });
    expect(pages.length).toBeGreaterThan(2);
    for (let i = 0; i < 12; i++) expect(pages.join('')).toContain(`${i + 1}. Drug${i} `);
  });
});
