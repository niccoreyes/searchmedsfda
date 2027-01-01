import { randomUUID, webcrypto } from 'node:crypto';
import { TextEncoder } from 'node:util';

import type { Bundle, MedicationRequest, OperationOutcome, PractitionerRole, ServiceRequest } from 'fhir/r4';

import { fromFhir, toFhir } from '../src/fhir/map';
import { blankPrescription, type Prescription } from '../src/prescription';
import { onToday } from '../src/rxDate';
import { DEMO, isDemo, serverAddress } from '../src/smart/address';
import { detailsFor, isAtAnotherClinic, matches, resolveClinician } from '../src/smart/clinician';
import { isOfAnotherChart, whyNotToSend } from '../src/smart/guard';
import { chartOrders, chartPrescriptions, loadedForm, removedLines, unchangedLines } from '../src/smart/chart';
import { mayUpdate } from '../src/smart/scopes';
import { localPatientId, sendOrders, pageAt } from '../src/smart/client';
import { contentsOfAll, contentsOfOrder } from '../src/smart/contents';
import { canReplace, found, lookFor, orderBundle, ordersFor, readOutcomes, refusedKinds, saysItReplaces } from '../src/smart/orders';
import { sameOrder, WRITTEN } from '../src/smart/same';
import { ageOn, isApproximate, readPatient, sameName } from '../src/smart/patient';
import { mayWrite, wantedScopes, maySearch } from '../src/smart/scopes';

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
  // Only a year or a month: approximate, and never in the future.
  ['1968', '58'], ['2025', '1'], ['2026', '0'], ['2027', ''], ['1968-03', '58'], ['1968-12', '58'], ['2024-12', '2'], ['2025-06', '18 months'], ['2026-11', '1 month'], ['2026-12', '0 months'], ['2027-01', ''],
  ['68', ''], ['1968-', ''], ['1968-3', ''], ['2025-00', ''], ['2025-13', ''], ['2025-99', ''], ['2025-13-01', ''], ['2027-01-01', ''], ['', ''],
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

test('the stated age counts only without a birth date, and only in years', () => {
  const years = { value: 46, unit: 'years', system: 'http://unitsofmeasure.org', code: 'a' };
  const age = (valueAge: object, birthDate?: string) =>
    readPatient({ resourceType: 'Patient', birthDate, extension: [{ url: 'https://rxbuilder.vercel.app/fhir/StructureDefinition/stated-age', valueAge }] }, '2026-12-25').patientAge;
  expect(age(years)).toBe('46');
  expect(age({ ...years, value: 46.9 })).toBe('46');
  expect(age({ ...years, value: 0 })).toBe('0');
  expect(age(years, '1990-01-02')).toBe('36');
  expect(age(years, '1990')).toBe('36');
  expect(['1968', '1968-03', '1968-03-04', ''].map(isApproximate)).toEqual([true, true, false, false]);
  for (const other of [{ ...years, code: 'mo' }, { ...years, system: undefined }, { ...years, comparator: '<' }, { ...years, value: -1 }, { ...years, value: undefined }]) expect(age(other)).toBe('');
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
      { response: { status: '409 Conflict' } },
      { response: { status: '412' } },
    ],
  };
  expect(readOutcomes(8, answer).map(({ state }) => state)).toEqual(['sent', 'there', 'refused', 'refused', 'unknown', 'unknown', 'changed', 'changed']);
  expect(readOutcomes(8, answer)[2]).toEqual({ state: 'refused', reason: 'No code' });
  expect(readOutcomes(2, answer).map(({ state }) => state)).toEqual(['unknown', 'unknown']);
  expect(readOutcomes(1, undefined)[0]!.state).toBe('unknown');
});

test('recognises only the same order of the same patient', () => {
  const orders = ordersFor(rx, 'pt-1');
  expect(lookFor(orders, 'pt-1')[0]).toBe('/MedicationRequest?patient=pt-1&identifier=urn%3Aietf%3Arfc%3A3986%7Curn%3Auuid%3Aa');
  const { resource } = orders[0]!;
  const answer = (...resources: object[]) => ({ resourceType: 'Bundle', type: 'searchset', entry: resources.map((one) => ({ resource: one })) }) as Bundle;
  expect(found(answer(resource), orders, 'pt-1')).toEqual(new Map([['a', 'there']]));
  expect(found(answer({ ...resource, subject: { reference: 'https://ehr.example/fhir/Patient/pt-1' } }), orders, 'pt-1')).toEqual(new Map([['a', 'there']]));
  // A server that leaves out the condition answers with everything it has.
  expect(found(answer({ ...resource, identifier: [{ value: 'urn:uuid:other' }] }, { ...resource, subject: { reference: 'Patient/pt-2' } }), orders, 'pt-1')).toEqual(new Map());
  expect(found(undefined, orders, 'pt-1')).toEqual(new Map());
});

describe('an order the record already has', () => {
  const full = {
    ...rx, date: '2026-12-29', notes: 'Drink water.', testNotes: 'Call first.', printPreparation: true,
    doctorName: 'Alex Example', doctorSpecialty: 'Medicine', clinicName: 'Sample Clinic', clinicAddress: '1 Road', doctorEmail: 'a@example.com', doctorPhone: '1', doctorLicence: '1', doctorPtr: '2', doctorS2: '3',
    items: [{ ...rx.items[0]!, brand: 'Zed', quantity: '30 tablets' }],
    tests: [{ ...rx.tests[0]!, codes: [{ code: '1-1', name: 'One' }, { code: '2-2', name: 'Two' }], preparation: 'Fast.', optional: true }],
  };
  type Rx = typeof full;
  const signedIn = (one: Rx) => ordersFor(one, 'pt-1', 'enc-1', 'PractitionerRole/r1').map(({ resource }) => resource);
  const local = (one: Rx) => ordersFor(one, 'pt-1', 'enc-1').map(({ resource }) => resource);

  test('every name that is written into an order is compared', () => {
    const missing = new Set<string>();
    const walk = (value: unknown, within: string) => {
      if (Array.isArray(value)) return value.forEach((one) => walk(one, within));
      if (!value || typeof value !== 'object' || 'reference' in value) return;
      const place = 'resourceType' in value ? String(value.resourceType) : within;
      for (const [name, one] of Object.entries(value)) {
        if (!WRITTEN[place]?.includes(name)) missing.add(`${place}.${name}`);
        else walk(one, name);
      }
    };
    walk(local(full), '');
    // The names of a code follow from it, and an order is found by its identifier.
    expect([...missing].sort()).toEqual(['MedicationRequest.identifier', 'ServiceRequest.identifier', 'coding.display', 'coding.version']);
  });

  test('is the same whatever the record added, and in whatever order it keeps the names', () => {
    for (const orders of [signedIn(full), local(full)]) {
      for (const order of orders) {
        const { subject, requester, ...rest } = JSON.parse(JSON.stringify(order));
        const kept = {
          ...Object.fromEntries(Object.entries(rest).reverse()),
          id: '9', meta: { versionId: '1' }, text: { status: 'generated', div: '<div/>' }, priority: 'routine',
          subject: { reference: `https://ehr.example/fhir/${subject.reference}`, display: 'SANTOS, Ana' },
          requester: { ...requester, display: 'Dr. Example', identifier: { value: '1' } },
          extension: [...(rest.extension ?? []), { url: 'https://ehr.example/added', valueString: 'x' }],
          ...(rest.dosageInstruction && { dosageInstruction: [{ ...rest.dosageInstruction[0], id: 'd1', sequence: 1 }] }),
          ...(rest.dispenseRequest && { dispenseRequest: { numberOfRepeatsAllowed: 0, quantity: { ...rest.dispenseRequest.quantity, system: 'http://unitsofmeasure.org', code: '{tbl}' } } }),
          ...(rest.note && { note: [{ ...rest.note[0], time: '2026-12-29T00:00:00Z' }] }),
          ...(rest.code && { code: { ...rest.code, id: 'c1' } }),
        } as unknown as typeof order;
        expect(sameOrder(order, kept)).toBe(true);
      }
    }
  });

  test.each<[string, Partial<Rx>]>([
    ['directions', { items: [{ ...full.items[0]!, sig: 'twice a day' }] }],
    ['no directions any more', { items: [{ ...full.items[0]!, sig: '' }] }],
    ['quantity', { items: [{ ...full.items[0]!, quantity: '3 tablets' }] }],
    ['no quantity any more', { items: [{ ...full.items[0]!, quantity: '' }] }],
    ['medicine', { items: [{ ...full.items[0]!, strength: '10 mg' }] }],
    ['notes', { notes: 'Take with food.' }],
    ['no notes any more', { notes: '' }],
    ['date', { date: '2026-12-30' }],
  ])('is another one when it has other %s', (_, change) => {
    for (const orders of [signedIn, local]) {
      expect(sameOrder(orders({ ...full, ...change })[0]!, orders(full)[0]!)).toBe(false);
      expect(sameOrder(orders(full)[0]!, orders({ ...full, ...change })[0]!)).toBe(false);
    }
  });

  test.each<[string, Partial<Rx>]>([
    ['test', { tests: [{ ...full.tests[0]!, name: 'CBC with platelets' }] }],
    ['codes', { tests: [{ ...full.tests[0]!, codes: [full.tests[0]!.codes[0]!] }] }],
    ['preparation', { tests: [{ ...full.tests[0]!, preparation: '' }] }],
    ['necessity', { tests: [{ ...full.tests[0]!, optional: false }] }],
    ['notes', { testNotes: '' }],
  ])('lab request: is another one when it has another %s', (_, change) => {
    expect(sameOrder(signedIn({ ...full, ...change })[1]!, signedIn(full)[1]!)).toBe(false);
    expect(sameOrder(signedIn(full)[1]!, signedIn({ ...full, ...change })[1]!)).toBe(false);
  });

  test('is another one when somebody else asked for it, and when one of two copies differs', () => {
    const [mine] = ordersFor(full, 'pt-1', 'enc-1', 'PractitionerRole/r1');
    const [other] = ordersFor(full, 'pt-1', 'enc-1', 'PractitionerRole/r2');
    expect(sameOrder(mine!.resource, other!.resource)).toBe(false);
    const answer = { resourceType: 'Bundle', type: 'searchset', entry: [mine, other].map((one) => ({ resource: one!.resource })) } as Bundle;
    expect(found(answer, [mine!], 'pt-1')).toEqual(new Map([['a', 'changed']]));
  });
});

test('a form of a chart belongs to that chart of that server alone', async () => {
  // The test page has neither of its own.
  globalThis.TextEncoder ??= TextEncoder as typeof globalThis.TextEncoder;
  if (!globalThis.crypto.subtle) Object.defineProperty(globalThis.crypto, 'subtle', { value: webcrypto.subtle });
  const chart = (iss: string, patientId: string) => localPatientId({ iss, patientId });
  const [a, b, elsewhere] = await Promise.all([chart('https://ehr.example/fhir', 'a'), chart('https://ehr.example/fhir', 'b'), chart('https://other.example/fhir', 'a')]);
  expect(isOfAnotherChart({ patientId: a }, { localId: a })).toBe(false);
  expect(isOfAnotherChart({ patientId: a }, { localId: b })).toBe(true);
  expect(isOfAnotherChart({ patientId: a }, { localId: elsewhere })).toBe(true);
  // Typed by hand.
  for (let n = 0; n < 50; n++) expect(isOfAnotherChart({ patientId: randomUUID() }, { localId: a })).toBe(false);
});

describe('what may be sent where', () => {
  const patient = { patientName: 'Ana Santos', patientAge: '46', patientSex: 'female' as const, patientAddress: '12 Example Street' };
  const record = (iss: string) => ({ iss, clientId: 'x', name: 'It', token: 't', scope: '', patientId: 'ana', localId: 'local-ana', patient: { ...patient, birthDate: '1980-03-04', deceased: false } });
  const demo = record(DEMO.iss);
  const real = record('https://ehr.example/fhir');
  const form = (changes: Partial<Prescription> = {}): Prescription => ({
    ...blankPrescription(() => 'id'), ...patient, patientId: 'local-ana', doctorName: 'Juan Dela Cruz, MD', doctorLicence: '0012345', notes: 'Known to us', demo: true,
    items: [{ key: 'k1', reg: 'DR-1', generic: 'Zinc oxide', brand: '', strength: '10%', form: 'Cream', quantity: '1 tube', sig: 'Apply twice a day' }], ...changes,
  });
  const { demo: _, ...own } = form();
  let calls: [string, RequestInit | undefined][];
  beforeEach(() => {
    calls = [];
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      return { ok: true, status: 200, text: async () => JSON.stringify({ resourceType: 'Bundle', entry: init?.method === 'POST' ? [{ response: { status: '201' } }] : [] }) };
    }) as unknown as typeof fetch;
  });
  const send = (to: typeof demo, rx: Prescription) => sendOrders(to, rx, ordersFor(rx, to.patientId), () => true, true);

  test('a public test server is known by its address, however it is written', () => {
    const addresses = ['https://launch.smarthealthit.org/v/r4/fhir', 'https://r4.smarthealthit.org', serverAddress('LAUNCH.SMARTHEALTHIT.ORG/v/r4/fhir')!, 'https://launch.smarthealthit.org./fhir'];
    expect(addresses.map((iss) => isDemo({ iss }))).toEqual([true, true, true, true]);
    expect(isDemo({ iss: 'https://smarthealthit.org.example/fhir' })).toBe(false);
  });

  test.each<[string, typeof demo, Prescription]>([
    ['a form of a saved patient', demo, own],
    ['an unfinished form of the same name and id', demo, { ...own, items: form().items }],
    ['a demo form with another name', demo, form({ patientName: 'Maria Reyes' })],
    ['a demo form with a space more', demo, form({ patientName: 'Ana Santos ' })],
    ['a demo form with another age', demo, form({ patientAge: '47' })],
    ['a demo form with another sex', demo, form({ patientSex: 'male' })],
    ['a demo form with another address', demo, form({ patientAddress: 'Elsewhere' })],
    ['a demo form of another patient', demo, form({ patientId: 'other' })],
    ['a demo form to a real record', real, form()],
    ['a form of another patient to a real record', real, { ...own, patientId: 'other' }],
  ])('nothing leaves for %s', async (_name, to, rx) => {
    await expect(send(to, rx)).rejects.toThrow(/^Not sent\./);
    expect(calls).toEqual([]);
  });

  test('nothing is written once the app was locked or disconnected, also halfway', async () => {
    const { demo: __, ...mine } = form();
    let on = true;
    const sending = sendOrders(real, mine, ordersFor(mine, 'ana'), () => on, true);
    on = false;
    await expect(sending).rejects.toThrow(/has ended/);
    expect(calls.map(([, init]) => init?.method)).not.toContain('POST');
  });

  test.each([
    ['says that it replaces', true],
    ['says nothing about it', false],
  ])('a changed order is written again only where the record %s', async (_name, tagged) => {
    const { demo: __, ...mine } = form();
    const [medicine] = ordersFor(mine, 'ana');
    const earlier = { ...medicine!.resource, dosageInstruction: [{ text: 'Once a day' }] };
    const tag = [{ system: 'https://vitalscribe.vercel.app/fhir', code: 'replaces-orders' }];
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      const posted = init?.method === 'POST';
      return { ok: true, status: 200, text: async () => JSON.stringify({ resourceType: 'Bundle', ...(tagged && !posted && { meta: { tag } }), entry: posted ? [{ response: { status: '201' } }] : [{ resource: earlier }] }) };
    }) as unknown as typeof fetch;
    const written = () => calls.filter(([, init]) => init?.method === 'POST').length;
    // Not without being asked to.
    expect(await sendOrders(real, mine, [medicine!], () => true, true)).toEqual([tagged ? { state: 'changed', replaces: true } : { state: 'changed' }]);
    expect(written()).toBe(0);
    expect(await sendOrders(real, mine, [medicine!], () => true, true, new Set([medicine!.key]))).toEqual([tagged ? { state: 'sent', replaced: true } : { state: 'changed' }]);
    expect(written()).toBe(tagged ? 1 : 0);
  });

  test.each([
    ['chosen to be replaced', true],
    ['of a kind known to be replaced', false],
  ])('nothing %s is written while the search fails', async (_name, chosen) => {
    const { demo: __, ...mine } = form();
    const [medicine] = ordersFor(mine, 'ana');
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      return { ok: false, status: 500, text: async () => '' };
    }) as unknown as typeof fetch;
    const outcomes = await sendOrders(real, mine, [medicine!], () => true, true, new Set(chosen ? [medicine!.key] : []), new Set(chosen ? [] : ['MedicationRequest']));
    expect(outcomes).toEqual([{ state: 'unknown', reason: 'It could not be checked, so it was not sent.' }]);
    expect(calls.map(([, init]) => init?.method)).not.toContain('POST');
  });

  test('what was chosen to be replaced is not written as new once the record says nothing about replacing', async () => {
    const { demo: __, ...mine } = form();
    const [medicine] = ordersFor(mine, 'ana');
    const outcomes = await sendOrders(real, mine, [medicine!], () => true, true, new Set([medicine!.key]));
    expect(outcomes).toEqual([{ state: 'unknown', reason: 'It could not be checked, so it was not sent.' }]);
    expect(calls.map(([, init]) => init?.method)).not.toContain('POST');
  });

  test('a replacement answered "already there" about the earlier version can be tried again', async () => {
    const { demo: __, ...mine } = form();
    const [medicine] = ordersFor(mine, 'ana');
    const earlier = { ...medicine!.resource, dosageInstruction: [{ text: 'Once a day' }] };
    const tag = [{ system: 'https://vitalscribe.vercel.app/fhir', code: 'replaces-orders' }];
    globalThis.fetch = (async (_url: string, init?: RequestInit) => ({
      ok: true, status: 200, text: async () => JSON.stringify(init?.method === 'POST' ? { resourceType: 'Bundle', entry: [{ response: { status: '200' } }] } : { resourceType: 'Bundle', meta: { tag }, entry: [{ resource: earlier }] }),
    })) as unknown as typeof fetch;
    expect(await sendOrders(real, mine, [medicine!], () => true, true, new Set([medicine!.key]))).toEqual([{ state: 'changed', replaces: true }]);
  });

  test('only medicines and tests can be replaced, not notes or the day to come back', () => {
    const orders = ordersFor({ ...own, followUp: '2027-01-05' }, 'ana', undefined, undefined, ['DocumentReference']);
    expect(orders.map((order) => [order.title, canReplace(order)])).toEqual([['Zinc oxide 10% Cream', true], ['Prescription notes', false], ['Follow-up', false]]);
    expect(saysItReplaces({ resourceType: 'Bundle', type: 'searchset' })).toBe(false);
  });

  test('orders of one form cannot go with another', async () => {
    await expect(sendOrders(demo, form({ items: [] }), ordersFor(own, 'ana'), () => true)).rejects.toThrow(/^Not sent\./);
    expect(calls).toEqual([]);
  });

  test('from the demo go the made-up patient and the medicine, without the notes and the prescriber', async () => {
    expect(await send(demo, form())).toEqual([{ state: 'sent' }]);
    const written = JSON.stringify(calls.map(([url, init]) => [url, init?.body]));
    expect(written).toContain('Zinc oxide');
    expect(written).not.toMatch(/Dela Cruz|0012345|Known to us/);
    expect(await send(real, own)).toEqual([{ state: 'sent' }]);
    expect(JSON.stringify(calls.map(([, init]) => init?.body))).toMatch(/Dela Cruz.*Known to us/);
  });

  test('the question shows every text that is sent', () => {
    const rx: Prescription = {
      ...own, doctorSpecialty: 'Family medicine', clinicName: 'Sample Clinic', clinicAddress: '1 Sample Road', doctorEmail: 'doctor@example.com', doctorPhone: '0900 000 0000', doctorPtr: '77', doctorS2: '88', testNotes: 'Bring results',
      tests: [{ key: 't1', test: 'fbs', name: 'FBS', codes: [{ code: '1558-6', name: 'Fasting glucose' }, { code: '4548-4', name: 'Hemoglobin A1c' }], preparation: 'Fast for 8 hours', optional: true }],
    };
    const orders = ordersFor(rx, 'ana');
    const shown = [...orders.flatMap((order) => [order.title, ...contentsOfOrder(order)]), ...contentsOfAll(orders), ...Object.values(patient)].join('\n').toLowerCase();
    const texts: string[] = [];
    // Everything a person wrote: names, numbers and free text. Codes and links of the standard are left out.
    const walk = (value: unknown, name = '') => {
      if (value && typeof value === 'object') return Object.entries(value).forEach(([key, inner]) => walk(inner, Array.isArray(value) ? name : key));
      if (/^(text|value|name|patientInstruction|valueString|authoredOn|unit|display)$/.test(name) && !/^urn:|^http/.test(String(value))) texts.push(String(value));
    };
    orders.forEach(({ resource }) => walk(resource));
    expect(texts.length).toBeGreaterThan(20);
    expect(texts.filter((text) => !shown.includes(text.toLowerCase()))).toEqual([]);
  });
});


test('PTR and S2 numbers of the record fill only what the same prescriber left empty', async () => {
  const identifier = Object.entries({ 'prc-licence': '01', ptr: ' 77 ', s2: 'S2-88' }).map(([name, value]) => ({ system: `https://rxbuilder.vercel.app/fhir/${name}`, value }));
  const user = await resolveClinician('https://record.example/fhir', 'Practitioner/p', async () => ({ resourceType: 'Practitioner', id: 'p', name: [{ text: 'Alex Example' }], identifier }));
  expect(user).toEqual({ reference: 'Practitioner/p', name: 'Alex Example', licence: '01', ptr: '77', s2: 'S2-88' });
  const rx = { ...blankPrescription(() => 'id'), doctorName: 'Alex Example', doctorLicence: '01' };
  expect(detailsFor(user, rx)).toEqual({ doctorPtr: '77', doctorS2: 'S2-88' });
  expect(detailsFor(user, { ...rx, doctorPtr: '99' })).toEqual({ doctorS2: 'S2-88' });
  expect(detailsFor({ ...user, s2: undefined }, rx)).toEqual({ doctorPtr: '77' });
  for (const other of [{ doctorName: 'Other' }, { doctorLicence: '02' }]) expect(detailsFor(user, { ...rx, ...other })).toEqual({});
  // A form that says nothing about the prescriber takes the one who is signed in.
  expect(detailsFor(user, { ...rx, doctorName: '', doctorLicence: '' })).toEqual({ doctorName: 'Alex Example', doctorLicence: '01', doctorPtr: '77', doctorS2: 'S2-88' });
  // Another way of writing the same name is the same person.
  for (const doctorName of ['Dr. Alex Example', 'ALEX  EXAMPLE, MD, FPCP', 'Example, Alex', 'Alex B. Example']) expect(matches(user, { ...rx, doctorName })).toBe(true);
  expect(matches(user, { ...rx, doctorLicence: ' 0001 ' })).toBe(true);
  expect(detailsFor(undefined, rx)).toEqual({});
  // Neither number decides whether the requester is confirmed.
  for (const doctorPtr of ['', '77', '99']) expect(matches(user, { ...rx, doctorPtr })).toBe(true);
  expect(matches({ ...user, ptr: undefined, s2: undefined }, { ...rx, doctorPtr: '99' })).toBe(true);
});

describe('the clinic and the specialty of the role', () => {
  const iss = 'https://record.example/fhir';
  const rx = { ...blankPrescription(() => 'id'), doctorName: 'Alex Example', doctorLicence: '01' };
  const coding = [{ system: 'http://snomed.info/sct', code: '394579002', display: 'Cardiology' }];
  const at = (role: object, organization: (id: string) => object | undefined = (id) => ({ name: `Clinic ${id}`, address: [{ text: `${id} Road` }] })) =>
    resolveClinician(iss, 'PractitionerRole/r', async (path) => {
      const [, type, id] = path.split('/');
      if (type === 'PractitionerRole') return { resourceType: type, id, practitioner: { reference: 'Practitioner/p' }, ...role };
      if (type === 'Practitioner') return { resourceType: type, id, name: [{ text: 'Alex Example' }], identifier: [{ system: 'https://rxbuilder.vercel.app/fhir/prc-licence', value: '01' }] };
      const found = organization(id!);
      if (!found) throw Error();
      return { resourceType: type, id, ...found };
    });
  const clinic = (id: string) => ({ organization: { reference: `Organization/${id}`, display: `Clinic ${id}` } });

  test('the address is read also when the role names the clinic, and may be missing', async () => {
    expect(await at(clinic('a'))).toMatchObject({ clinic: 'Clinic a', clinicAddress: 'a Road' });
    expect(await at(clinic('a'), () => undefined)).not.toHaveProperty('clinicAddress');
    expect((await at(clinic('a'), () => undefined)).clinic).toBe('Clinic a');
    await expect(at({ organization: { reference: 'Organization/a' } }, () => undefined)).rejects.toThrow();
  });

  test('another clinic chosen in the record takes the place of the last one, not of a typed one', async () => {
    const [a, b] = [await at(clinic('a')), await at(clinic('b'))];
    const first = { ...rx, ...detailsFor(a, rx) };
    expect(first).toMatchObject({ clinicName: 'Clinic a', clinicAddress: 'a Road' });
    expect(matches(b, first)).toBe(false);
    expect(isAtAnotherClinic(a, first)).toBe(false);
    expect(isAtAnotherClinic(b, first)).toBe(true);
    // The next patient, and a form that was kept, still know where the clinic came from.
    const next = blankPrescription(() => 'next', JSON.parse(JSON.stringify(first)));
    const second = { ...next, ...detailsFor(b, next) };
    expect(second).toMatchObject({ clinicName: 'Clinic b', clinicAddress: 'b Road' });
    expect(matches(b, second)).toBe(true);
    // One typed the same as the record has it counts as from there.
    const same = { ...rx, clinicName: 'Clinic a' };
    expect(isAtAnotherClinic(b, { ...same, ...detailsFor(a, same) })).toBe(true);
    for (const typed of [{ ...rx, clinicName: 'Typed' }, { ...first, clinicName: 'Typed' }, { ...first, clinicAddress: 'Typed' }, { ...rx, clinicAddress: 'Typed' }]) {
      expect(detailsFor(b, typed)).toEqual({});
      expect(isAtAnotherClinic(b, typed)).toBe(false);
    }
    // Without a chosen clinic, or without its address this time, what is there stays.
    expect(detailsFor(await at({}), first)).toEqual({});
    expect(detailsFor(await at(clinic('a'), () => undefined), first)).toMatchObject({ clinicAddress: 'a Road' });
  });

  test('fills blank prescriber contact with work contact from the verified role', async () => {
    const email = 'clinic@example.com';
    const phone = '+63 2 555 0100';
    const typed = 'other@example.com';
    const user = await at({
      telecom: [
        { system: 'email', use: 'home', value: 'personal@example.com' },
        { system: 'email', value: 'office@example.com' },
        { system: 'email', use: 'work', value: ' ' + email + ' ' },
        { system: 'phone', value: phone },
        { system: 'fax', use: 'work', value: '555 0111' },
      ],
    });
    expect(user).toMatchObject({ email, phone });
    expect(detailsFor(user, rx)).toEqual({ doctorEmail: email, doctorPhone: phone });
    expect(detailsFor(user, { ...rx, doctorEmail: typed })).toEqual({ doctorPhone: phone });
    expect(detailsFor(user, { ...rx, doctorPhone: phone })).toEqual({ doctorEmail: email });
    expect(detailsFor(user, { ...rx, doctorName: 'Another Example' })).toEqual({});
    expect(detailsFor(await at({ telecom: [{ system: 'phone', use: 'home', value: phone }] }), rx)).toEqual({});
  });

  test('all specialties are joined, and their codes are written while the text stays', async () => {
    const user = await at({ specialty: [{ text: 'Cardiology', coding }, { text: ' Internal Medicine ' }, { coding }] });
    const filled = { ...rx, ...detailsFor(user, rx), date: '2026-12-29', items: [{ key: 'k', reg: '', generic: 'Zinc oxide', brand: '', strength: '', form: '', quantity: '', sig: '' }] };
    expect(filled.doctorSpecialty).toBe('Cardiology, Internal Medicine');
    const written = (one: Prescription) => (toFhir(one).requests[0]!.contained![0] as PractitionerRole).specialty;
    expect(written(filled)).toEqual([{ text: 'Cardiology', coding }, { text: 'Internal Medicine' }]);
    expect(fromFhir(toFhir(filled))).toMatchObject({ doctorSpecialty: filled.doctorSpecialty, specialties: filled.specialties });
    expect(written({ ...filled, doctorSpecialty: 'Surgery' })).toEqual([{ text: 'Surgery' }]);
    expect(contentsOfAll(ordersFor(filled, 'pt')).join()).toContain('Cardiology, Internal Medicine');
    expect(detailsFor(user, { ...rx, doctorSpecialty: 'Surgery' })).toEqual({});
    expect(detailsFor(user, { ...rx, doctorSpecialty: 'Cardiology, Internal Medicine' }).specialties).toHaveLength(2);
  });
});

test('only what the form says against the signed-in clinician asks for a check', async () => {
  const iss = 'https://record.example/fhir';
  const read = jest.fn(async () => ({ resourceType: 'Practitioner', id: 'p', name: [{ given: ['Alex'], family: 'Example' }] }));
  const direct = await resolveClinician(iss, 'Practitioner/p', read);
  expect(direct).toEqual({ reference: 'Practitioner/p', name: 'Alex Example', licence: '' });
  const clinician = { ...direct, clinic: 'Sample Clinic', licence: '01' };
  const rx = { ...blankPrescription(() => 'id'), patientId: 'local', doctorName: 'Alex Example', clinicName: 'Sample Clinic', doctorLicence: '01' };
  expect(matches(clinician, rx)).toBe(true);
  expect(matches(direct, rx)).toBe(true);
  for (const changes of [{ doctorName: 'Other' }, { clinicName: 'Other Clinic' }, { doctorLicence: '02' }]) {
    expect(matches(clinician, { ...rx, ...changes })).toBe(false);
  }
  // Nothing typed, or typed in another way, is no conflict.
  for (const changes of [{ doctorName: '' }, { clinicName: '' }, { doctorLicence: '' }, { clinicName: ' sample  clinic. ' }]) expect(matches(clinician, { ...rx, ...changes })).toBe(true);
  // Without a clinic in the record, the name and the licence decide, whatever clinic is on the form.
  const { clinic, ...anywhere } = clinician;
  for (const clinicName of ['Sample Clinic', 'Other', '']) expect(matches(anywhere, { ...rx, clinicName })).toBe(true);
  expect(matches(anywhere, { ...rx, doctorLicence: '02' })).toBe(false);
  expect(matches(anywhere, { ...rx, doctorName: 'Other' })).toBe(false);
  // One that the record gives without its name cannot be compared with a clinic on the form, so that is confirmed.
  expect(matches({ ...clinician, clinic: '' }, rx)).toBe(false);
  const role = (organization?: object) => async (path: string) =>
    path.startsWith('/PractitionerRole') ? { resourceType: 'PractitionerRole', id: 'r', practitioner: { reference: 'Practitioner/p' }, organization }
    : path.startsWith('/Organization') ? { resourceType: 'Organization', id: 'o' }
    : { resourceType: 'Practitioner', id: 'p', name: [{ text: 'Alex Example' }] };
  expect(await resolveClinician(iss, 'PractitionerRole/r', role())).not.toHaveProperty('clinic');
  expect((await resolveClinician(iss, 'PractitionerRole/r', role({ reference: 'Organization/o' }))).clinic).toBe('');
  expect((await resolveClinician(iss, 'PractitionerRole/r', role({ display: 'Sample Clinic' }))).clinic).toBe('Sample Clinic');
  // A record that names nobody still says who it is by reference. That is confirmed, not refused.
  const nameless = await resolveClinician(iss, 'Practitioner/p', async () => ({ resourceType: 'Practitioner', id: 'p' }));
  expect(nameless).toEqual({ reference: 'Practitioner/p', name: '', licence: '' });
  expect(matches({ ...clinician, name: '' }, { ...rx, doctorName: '' })).toBe(false);
  const record = { iss, clinician, name: 'Record', localId: 'local', patientId: 'pt', patient: readPatient({ resourceType: 'Patient' }, '2026-01-01') };
  expect(whyNotToSend(record, { ...rx, doctorName: 'Other' }, [])).toMatch(/Confirm/);
  expect(whyNotToSend({ ...record, clinician: undefined }, { ...rx, doctorName: '' }, [], true)).toMatch(/name/);
  for (const ref of ['Practitioner/..', 'Practitioner/p?q', 'Patient/p', 'https://record.example/fhir2/Practitioner/p']) {
    await expect(resolveClinician(iss, ref, read)).rejects.toThrow();
  }
  expect(read).toHaveBeenCalledTimes(1);
  await expect(resolveClinician(iss, 'Practitioner/other', read)).rejects.toThrow();
});

test('what the record lists comes back on the form, and only an edited line counts as changed', () => {
  const [a, b, c] = ['1', '2', '3'].map((n) => `${n}0000000-0000-4000-8000-000000000000`);
  const written: Prescription = {
    ...blankPrescription(() => 'group-1'), patientId: 'pt-1', date: '2026-12-01', notes: 'Drink water', testNotes: 'Fasting',
    items: [{ key: a!, reg: 'DR-1', generic: 'Zinc oxide', brand: 'Sample', strength: '10%', form: 'Cream', quantity: '1 tube', sig: 'Apply twice a day' }, { key: b!, reg: '', generic: 'Something mixed', brand: '', strength: '', form: '', quantity: 'one bottle', sig: '' }],
    tests: [{ key: c!, test: 'fbs', name: 'FBS', codes: [{ code: '1558-6', name: 'Fasting glucose' }], preparation: 'Fast for 8 hours', optional: true }],
  };
  const orders = ordersFor(written, 'pt-1');
  const answer = { resourceType: 'Bundle', type: 'searchset', meta: { tag: [{ system: 'https://vitalscribe.vercel.app/fhir', code: 'lists-orders' }] }, entry: orders.map(({ resource }) => ({ resource: { ...resource, id: 'x', meta: { versionId: '1' } } })) } as Bundle;
  const found = chartPrescriptions([answer], 'pt-1');
  expect(found).toMatchObject([{ id: 'group-1', date: '2026-12-01', notes: 'Drink water', testNotes: 'Fasting', items: written.items, tests: written.tests }]);
  // Of another patient, nothing is taken.
  expect(chartPrescriptions([answer], 'pt-2')).toEqual([]);
  const rx = loadedForm({ ...blankPrescription(() => 'new'), patientId: 'local' }, found, '2026-12-30');
  expect(rx).toMatchObject({ id: 'group-1', date: '2026-12-01', datePicked: true });
  expect([...unchangedLines(rx)]).toEqual([a, b, c]);
  expect([...unchangedLines({ ...rx, items: [{ ...rx.items[0]!, sig: 'Once a day' }, rx.items[1]!] })]).toEqual([b, c]);
  expect(removedLines({ ...rx, items: [] })).toBe(2);
  // On a later day the loaded lines keep their numbers and words, so they stay as loaded.
  expect([...unchangedLines(onToday({ ...rx, day: '2000-01-01' }))]).toEqual([a, b, c]);
  expect(rx.loadedDate).toBe('2026-12-01');
  // A line since given another date is of another day.
  const moved = { ...answer, entry: answer.entry!.map((one, at) => (at ? one : { resource: { ...one.resource!, authoredOn: '2026-12-02' } as MedicationRequest })) };
  expect(chartPrescriptions([moved], 'pt-1').map(({ id, date }) => [id, date])).toEqual([['group-1', '2026-12-02'], ['group-1', '2026-12-01']]);
});

test('orders another app wrote are shown, keep their own day off the form, and what is not an order is left out', () => {
  const subject = { reference: 'Patient/pt-1' };
  const medicine = (id: string, more: Partial<MedicationRequest>) => ({ resource: { resourceType: 'MedicationRequest', id, status: 'active', intent: 'order', subject, authoredOn: '2019-04-05T08:00:00+08:00', ...more } as MedicationRequest });
  const answer: Bundle = {
    resourceType: 'Bundle',
    type: 'searchset',
    entry: [
      medicine('a', { medicationCodeableConcept: { coding: [{ system: 'http://www.nlm.nih.gov/research/umls/rxnorm', code: '1', display: 'Sample 10 MG Tablet' }] } }),
      medicine('b', { medicationReference: { reference: 'Medication/9', display: 'Named by reference' } }),
      medicine('c', { medicationReference: { reference: 'Medication/10' } }),
      medicine('d', { intent: 'plan', medicationCodeableConcept: { text: 'Only planned' } }),
      medicine('e', { status: 'stopped', medicationCodeableConcept: { text: 'Stopped' } }),
      { resource: { resourceType: 'ServiceRequest', id: 'f', status: 'active', intent: 'order', subject, code: { text: 'Chest X-ray' } } as ServiceRequest },
      { resource: { resourceType: 'OperationOutcome', issue: [] } as OperationOutcome },
    ],
  };
  const { prescriptions, unnamed } = chartOrders([answer], 'pt-1');
  expect(unnamed).toBe(1);
  expect(prescriptions.map(({ own, date, items, tests }) => [own, date, items.map((item) => item.generic), tests.map((test) => test.name)])).toEqual([
    [false, '2019-04-05', ['Sample 10 MG Tablet', 'Named by reference'], []],
    [false, '', [], ['Chest X-ray']],
  ]);
  // Read again, the lines keep their numbers.
  expect(chartOrders([answer], 'pt-1').prescriptions).toEqual(prescriptions);
  const rx = loadedForm({ ...blankPrescription(() => 'new'), patientId: 'local', date: '2026-12-31' }, prescriptions, '2026-12-31');
  expect(rx).toMatchObject({ id: 'new', date: '2026-12-31' });
  expect(unchangedLines(rx).size).toBe(3);
});

test('a further page is followed only on the same record, and only who may search does', () => {
  const iss = 'https://record.example/fhir';
  expect(pageAt(`${iss}?_getpages=1`, iss)).toBe('?_getpages=1');
  expect(pageAt(`${iss}/MedicationRequest?page=2`, iss)).toBe('/MedicationRequest?page=2');
  for (const elsewhere of ['https://other.example/fhir?page=2', 'https://record.example/fhir2?page=2', 'http://record.example/fhir?page=2', `${iss}/../admin`, '/MedicationRequest?page=2'])
    expect(pageAt(elsewhere, iss)).toBeUndefined();
  expect(['patient/MedicationRequest.cs', 'patient/*.rs', 'patient/*.read', 'user/*.*', ''].map((scope) => maySearch(scope, 'MedicationRequest'))).toEqual([true, true, true, true, true]);
  expect(['patient/MedicationRequest.c', 'patient/MedicationRequest.r', 'patient/MedicationRequest.write', 'patient/ServiceRequest.rs', 'launch'].map((scope) => maySearch(scope, 'MedicationRequest'))).toEqual([false, false, false, false, false]);
});

describe('removing an order', () => {
  test('is asked for only where the server names a scope that covers changing', () => {
    const asked = (supported: string[], capabilities = ['permission-v2']) => wantedScopes(capabilities, true, false, supported).split(' ').filter((scope) => scope.endsWith('.ru'));
    expect(asked([])).toEqual([]);
    expect(asked(['patient/MedicationRequest.cs', 'patient/ServiceRequest.cs'])).toEqual([]);
    expect(asked(['patient/MedicationRequest.ru'])).toEqual(['patient/MedicationRequest.ru']);
    expect(asked(['patient/*.*'])).toEqual(['patient/MedicationRequest.ru', 'patient/ServiceRequest.ru']);
    expect(asked(['patient/*.*'], ['permission-v1'])).toEqual([]);
  });

  test('is offered only on a grant that allows it', () => {
    for (const scope of ['patient/MedicationRequest.ru', 'patient/*.cruds', 'patient/MedicationRequest.write', 'user/*.*']) expect(mayUpdate(scope, 'MedicationRequest')).toBe(true);
    for (const scope of ['', 'patient/MedicationRequest.cs', 'patient/MedicationRequest.read', 'patient/ServiceRequest.ru', 'patient/*.rs']) expect(mayUpdate(scope, 'MedicationRequest')).toBe(false);
  });
});

describe('orders that must not be taken up', () => {
  const line = '6f1c3a2e-9b7d-4c11-8e52-1a2b3c4d5e6f';
  const identifier = [{ system: 'urn:ietf:rfc:3986', value: `urn:uuid:${line}` }];
  const answer = (...resources: object[]) => ({ resourceType: 'Bundle', type: 'searchset', entry: resources.map((resource) => ({ resource })) }) as unknown as Bundle;
  const medicine = { resourceType: 'MedicationRequest', id: 'same', status: 'active', intent: 'order', identifier, subject: { reference: 'Patient/ana' }, medicationCodeableConcept: { text: 'Sample' } };
  const request = { resourceType: 'ServiceRequest', id: 'same', status: 'active', intent: 'order', identifier, subject: { reference: 'Patient/ana' }, code: { text: 'Sample count' } };

  test('one that forbids is not a line of the form', () => {
    expect(chartOrders([answer({ ...medicine, doNotPerform: true })], 'ana').prescriptions).toEqual([]);
  });

  test('two kinds with one number give no order to remove', () => {
    const [one] = chartOrders([answer(medicine, request)], 'ana').prescriptions;
    expect(one!.orders.size).toBe(0);
  });
});
