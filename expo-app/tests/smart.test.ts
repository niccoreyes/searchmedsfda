import type { Bundle, MedicationRequest, OperationOutcome, ServiceRequest } from 'fhir/r4';

import { blankPrescription } from '../src/prescription';
import { serverAddress } from '../src/smart/address';
import { found, lookFor, orderBundle, ordersFor, readOutcomes, refusedKinds } from '../src/smart/orders';
import { ageOn, readPatient, sameName } from '../src/smart/patient';
import { mayWrite, wantedScopes } from '../src/smart/scopes';

test.each([
  ['https://ehr.example/fhir/', 'https://ehr.example/fhir'],
  [' ehr.example/fhir ', 'https://ehr.example/fhir'],
  ['ehr.example:8443/fhir', 'https://ehr.example:8443/fhir'],
  ['https%3A%2F%2Fehr.example%2Ffhir', 'https://ehr.example/fhir'],
  ['http://ehr.example/fhir', undefined],
  ['https://user:word@ehr.example/fhir', undefined],
  ['https://ehr.example/fhir?a=b', undefined],
  ['javascript:alert(1)', undefined],
  ['https://*/fhir', undefined],
  ['https://ehr.example;script-src/fhir', undefined],
  ['', undefined],
])('%j is the address %j', (text, address) => expect(serverAddress(text)).toBe(address));

test('asks for one patient and for writing orders, and for nothing else', () => {
  expect(wantedScopes(['permission-v1', 'permission-v2'], true)).toBe('launch patient/Patient.r patient/MedicationRequest.cs patient/ServiceRequest.cs');
  expect(wantedScopes(['permission-v1'], false)).toBe(
    'launch/patient patient/Patient.read patient/MedicationRequest.read patient/MedicationRequest.write patient/ServiceRequest.read patient/ServiceRequest.write',
  );
});

test.each([
  ['patient/MedicationRequest.cs', true], ['patient/*.cruds', true], ['patient/*.write', true], ['user/MedicationRequest.*', true], ['', true],
  ['patient/MedicationRequest.cs?category=community', true],
  ['patient/MedicationRequest.rs', false], ['patient/MedicationRequest.read', false], ['patient/ServiceRequest.cs', false], ['launch', false],
])('scope %j lets medicines be written: %s', (scope, may) => expect(mayWrite(scope, 'MedicationRequest')).toBe(may));

test.each([
  ['1980-03-04', '46'], ['1980-12-26', '45'], ['1980-12-25', '46'], ['2025-12-26', '11 months'], ['2025-11-25', '13 months'],
  ['2026-11-25', '1 month'], ['2026-12-20', '5 days'], ['2026-12-24', '1 day'], ['2026-12-25', '0 days'],
  ['1980', ''], ['1980-03', ''], ['2027-01-01', ''], ['', ''],
])('born %j is %j on 25 December 2026', (birth, age) => expect(ageOn(birth, '2026-12-25')).toBe(age));

test('reads a patient with the address written the Philippine way', () => {
  const place = (name: string, display: string) => ({ url: `http://doh.gov.ph/fhir/ph-core/StructureDefinition/${name}`, valueCoding: { display } });
  expect(
    readPatient(
      {
        resourceType: 'Patient',
        gender: 'female',
        birthDate: '1980-03-04',
        name: [{ use: 'old', text: 'Ana Reyes' }, { use: 'official', family: 'Santos', given: ['Ana', 'Lim'] }],
        address: [{ use: 'work', text: 'Elsewhere' }, { use: 'home', line: ['12 Example Street'], extension: [place('region', 'NCR'), place('barangay', 'Barangay 1'), place('city-municipality', 'City of Manila')], postalCode: '1000' }],
      },
      '2026-12-25',
    ),
  ).toEqual({
    patientName: 'Ana Lim Santos', patientAge: '46', patientSex: 'female', birthDate: '1980-03-04', deceased: false,
    patientAddress: '12 Example Street, Barangay 1, City of Manila, NCR, 1000',
  });
  expect(readPatient({ resourceType: 'Patient', gender: 'unknown' }, '2026-12-25')).toEqual({
    patientName: '', patientAge: '', patientSex: '', patientAddress: '', birthDate: '', deceased: false,
  });
  expect(sameName(' ana  SANTOS', 'Ana Santos')).toBe(true);
});

const rx = {
  ...blankPrescription(() => 'group'),
  patientName: 'Ana Santos',
  signature: { kind: 'picture' as const, png: 'data:image/png;base64,AAAA' },
  items: [{ key: 'a', reg: 'DR-1', generic: 'Zinc', brand: '', strength: '20 mg', form: 'Tablet', quantity: '30', sig: 'once a day' }],
  tests: [{ key: 'b', test: 'cbc', name: 'CBC', codes: [], preparation: '', optional: false }],
};

test('orders are for the patient of the record and carry an identifier that never changes', () => {
  const orders = ordersFor(rx, 'pt-1', 'enc-1');
  expect(orders.map(({ type, title }) => [type, title])).toEqual([['MedicationRequest', 'Zinc 20 mg Tablet'], ['ServiceRequest', 'CBC']]);
  for (const { resource, key } of orders) {
    expect(resource).toMatchObject({
      status: 'active', intent: 'order', subject: { reference: 'Patient/pt-1' }, encounter: { reference: 'Encounter/enc-1' },
      identifier: [{ system: 'urn:ietf:rfc:3986', value: `urn:uuid:${key}` }],
    });
    expect(resource).not.toHaveProperty('id');
    expect(resource).not.toHaveProperty('meta');
    expect(JSON.stringify(resource)).not.toContain('AAAA');
  }
  expect((orders[0]!.resource as MedicationRequest).dosageInstruction).toEqual([{ text: 'once a day' }]);
  expect((orders[1]!.resource as ServiceRequest).code?.text).toBe('CBC');
  expect(orderBundle(orders)).toMatchObject({
    type: 'batch',
    entry: [{ request: { method: 'POST', url: 'MedicationRequest', ifNoneExist: 'identifier=urn%3Aietf%3Arfc%3A3986%7Curn%3Auuid%3Aa&subject=Patient%2Fpt-1' } }, { request: { url: 'ServiceRequest' } }],
  });
  expect(refusedKinds('patient/MedicationRequest.cs', orders)).toEqual(['ServiceRequest']);
});

test('says what became of each order, and takes nothing for granted', () => {
  const answer: Bundle = {
    resourceType: 'Bundle',
    type: 'batch-response',
    entry: [
      { response: { status: '201 Created' } },
      { response: { status: '200 OK' } },
      { response: { status: '422', outcome: { resourceType: 'OperationOutcome', issue: [{ severity: 'error', code: 'invalid', diagnostics: 'No code' }] } as OperationOutcome } },
      { response: { status: '403 Forbidden' } },
      { response: { status: '500' } },
      {},
    ],
  };
  expect(readOutcomes(6, answer).map(({ state }) => state)).toEqual(['sent', 'there', 'refused', 'refused', 'unknown', 'unknown']);
  expect(readOutcomes(6, answer)[2]).toEqual({ state: 'refused', reason: 'No code' });
  expect(readOutcomes(2, answer).map(({ state }) => state)).toEqual(['unknown', 'unknown']);
  expect(readOutcomes(1, undefined)[0]!.state).toBe('unknown');
});

test('recognises only the same order of the same patient', () => {
  const orders = ordersFor(rx, 'pt-1');
  expect(lookFor(orders, 'pt-1')[0]).toBe('/MedicationRequest?patient=pt-1&identifier=urn%3Aietf%3Arfc%3A3986%7Curn%3Auuid%3Aa');
  const { resource } = orders[0]!;
  const answer = (...resources: object[]) => ({ resourceType: 'Bundle', type: 'searchset', entry: resources.map((one) => ({ resource: one })) }) as Bundle;
  expect(found(answer(resource), orders, 'pt-1')).toEqual(['a']);
  expect(found(answer({ ...resource, subject: { reference: 'https://ehr.example/fhir/Patient/pt-1' } }), orders, 'pt-1')).toEqual(['a']);
  // A server that leaves out the condition answers with everything it has.
  expect(found(answer({ ...resource, identifier: [{ value: 'urn:uuid:other' }] }, { ...resource, subject: { reference: 'Patient/pt-2' } }), orders, 'pt-1')).toEqual([]);
  expect(found(undefined, orders, 'pt-1')).toEqual([]);
});
