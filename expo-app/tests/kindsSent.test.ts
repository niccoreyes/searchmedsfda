import { webcrypto } from 'node:crypto';
import { TextEncoder } from 'node:util';
import { writeFileSync } from 'node:fs';

import type { Bundle, DeviceRequest, DocumentReference, MedicationRequest, ServiceRequest } from 'fhir/r4';

import { pack, unpack } from '../src/backup/bulk';
import { fromFhir, toFhir } from '../src/fhir/map';
import { blankPrescription, editItem, type Prescription } from '../src/prescription';
import { sendOrders } from '../src/smart/client';
import { contentsOfAll, contentsOfOrder } from '../src/smart/contents';
import { whyNotToSend } from '../src/smart/guard';
import { found, fromBase64, lookFor, orderBundle, ordersFor, toBase64, type Order } from '../src/smart/orders';
import { sameOrder, WRITTEN } from '../src/smart/same';
import { offeredBy, wantedScopes, type NewerType } from '../src/smart/scopes';
import { PNG } from './samples';

// The test page has none of its own.
globalThis.TextEncoder ??= TextEncoder as typeof globalThis.TextEncoder;

const id = (n: number) => `3f0a1c52-6b1e-4c1d-9a55-${String(n).padStart(12, '0')}`;
const line = (n: number, changes: object) => ({ key: id(n), reg: '', generic: '', brand: '', strength: '', form: '', quantity: '', sig: '', ...changes });
/** Made-up. */
const rx: Prescription = {
  ...blankPrescription(() => id(1)),
  patientName: 'Ana Santos', patientAge: '46', patientSex: 'female', patientAddress: '12 Example Street',
  date: '2026-12-29', doctorName: 'Alex Example, MD', doctorSpecialty: 'Family Medicine', clinicName: 'Sample Clinic', clinicAddress: '1 Sample Road', doctorEmail: 'a@example.com', doctorPhone: '0900 000 0000', doctorLicence: '0012345', doctorPtr: '77', doctorS2: '88',
  notes: 'Drink water – “plenty” 🙂.\nReturn after 2 weeks.', testNotes: 'Send the result to the clinic.', followUp: '2027-01-12',
  signature: { kind: 'picture', png: PNG },
  items: [
    line(11, { reg: 'DR-XY00001', generic: 'Amoxicillin', brand: 'Samplemox', strength: '500 mg', form: 'Capsule', quantity: '21', sig: '1 capsule by mouth three times a day for 7 days' }),
    line(12, { reg: 'BR-0001', generic: 'Hepatitis B Vaccine (rDNA)', brand: 'Samplevac', strength: '20 mcg/mL', form: 'Suspension for Injection', quantity: '1 vial', sig: 'For injection at the clinic' }),
    line(13, { reg: 'MDR-00001', generic: 'Blood Glucose Test Strips', brand: 'Samplecheck', quantity: '50 strips', sig: 'Test before breakfast' }),
  ],
  tests: [{ key: id(21), test: 'fbs', name: 'Fasting Blood Sugar', codes: [{ code: '1558-6', name: 'Fasting glucose [Mass/volume] in Serum or Plasma' }], preparation: 'Fast 8 hours.', optional: true }],
};
const BOTH: NewerType[] = ['DeviceRequest', 'DocumentReference'];
const local = (one = rx, offers: NewerType[] | undefined = BOTH) => ordersFor(one, 'ana', 'visit-1', undefined, offers);
const signedIn = (one = rx, offers: NewerType[] | undefined = BOTH) => ordersFor(one, 'ana', 'visit-1', 'PractitionerRole/r1', offers);

test('a record that takes all of it gets each line as what it is', () => {
  const orders = local();
  expect(orders.map(({ type, about, title }) => [type, about, title])).toEqual([
    ['MedicationRequest', undefined, 'Amoxicillin (Samplemox) 500 mg Capsule'],
    ['MedicationRequest', 'Vaccine', 'Hepatitis B Vaccine (rDNA) (Samplevac) 20 mcg/mL Suspension for Injection'],
    ['DeviceRequest', 'Device', 'Blood Glucose Test Strips (Samplecheck)'],
    ['ServiceRequest', 'Lab test', 'Fasting Blood Sugar (Optional)'],
    ['DocumentReference', undefined, 'Prescription notes'],
    ['DocumentReference', undefined, 'Lab request notes'],
    ['ServiceRequest', undefined, 'Follow-up'],
  ]);
  const [medicine, vaccine, device, , notes, , followUp] = orders.map(({ resource }) => resource) as [MedicationRequest, MedicationRequest, DeviceRequest, ServiceRequest, DocumentReference, DocumentReference, ServiceRequest];
  expect(medicine).not.toHaveProperty('category');
  expect(medicine.dosageInstruction).toEqual([{
    text: rx.items[0]!.sig, route: { text: 'Oral' }, doseAndRate: [{ doseQuantity: { value: 1, unit: 'capsule' } }],
    timing: { repeat: { frequency: 3, period: 1, periodUnit: 'd', boundsDuration: { value: 7, unit: 'days', system: 'http://unitsofmeasure.org', code: 'd' } } },
  }]);
  expect(vaccine.category).toEqual([{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'IMMUNIZ', display: 'Immunization' }], text: 'Vaccine' }]);
  expect(vaccine.medicationCodeableConcept!.coding!.map(({ code }) => code)).toEqual(['BR-0001', '45']);
  expect(vaccine.dosageInstruction).toEqual([{ text: 'For injection at the clinic' }]);
  expect(device).toMatchObject({
    status: 'active', intent: 'order', authoredOn: '2026-12-29', requester: { reference: '#prescriber-role' }, groupIdentifier: { value: id(1) },
    codeCodeableConcept: { text: 'Blood Glucose Test Strips (Samplecheck)', coding: [{ code: 'MDR-00001' }] },
    parameter: [{ code: { text: 'Quantity' }, valueQuantity: { value: 50, unit: 'strips' } }], note: [{ text: 'Test before breakfast' }],
  });
  expect(fromBase64(notes.content[0]!.attachment.data!)).toBe(rx.notes);
  expect(Buffer.from(notes.content[0]!.attachment.data!, 'base64').toString()).toBe(rx.notes);
  expect(notes).toMatchObject({ status: 'current', author: [{ reference: '#prescriber-role' }], context: { related: [{ identifier: { value: id(1) } }] }, content: [{ attachment: { creation: '2026-12-29', contentType: 'text/plain; charset=utf-8' } }] });
  expect(notes).not.toHaveProperty('date');
  expect(followUp).toMatchObject({ occurrenceDateTime: '2027-01-12', requisition: { value: id(1) }, code: { coding: [{ code: 'FOLLOWUP' }] } });
  // The notes are a document now, and the app's own marks stay here.
  expect(JSON.stringify(orders.slice(0, 4).map(({ resource }) => resource))).not.toMatch(/Drink water|Send the result|follow-up|item-kind|iVBOR/);
  expect(new Set(orders.map(({ identifier }) => `${identifier.system}|${identifier.value}`)).size).toBe(orders.length);
});

test('a record that says nothing of it gets exactly what it always got', () => {
  const orders = local(rx, []);
  expect(orders.map(({ type }) => type)).toEqual(['MedicationRequest', 'MedicationRequest', 'MedicationRequest', 'ServiceRequest']);
  for (const { resource } of orders) {
    expect(resource).not.toHaveProperty('category');
    expect(JSON.stringify(resource)).not.toMatch(/follow-up|item-kind|IMMUNIZ|cvx|timing|2027/);
    expect((resource as MedicationRequest).note).toEqual([{ text: resource.resourceType === 'ServiceRequest' ? rx.testNotes : rx.notes }]);
  }
  expect((orders[0]!.resource as MedicationRequest).dosageInstruction).toEqual([{ text: rx.items[0]!.sig }]);
  expect(ordersFor(rx, 'ana', 'visit-1')).toEqual(orders);
});

test('each kind is offered on its own', () => {
  const devices = local(rx, ['DeviceRequest']);
  expect(devices.map(({ type }) => type)).toEqual(['MedicationRequest', 'MedicationRequest', 'DeviceRequest', 'ServiceRequest']);
  // No document will carry the notes.
  expect((devices[2]!.resource as DeviceRequest).note).toEqual([{ text: 'Test before breakfast' }, { text: rx.notes }]);
  expect(JSON.stringify(devices)).not.toMatch(/IMMUNIZ|"timing"/);
  const documents = local(rx, ['DocumentReference']);
  expect(documents.map(({ type }) => type)).toEqual(['MedicationRequest', 'MedicationRequest', 'MedicationRequest', 'ServiceRequest', 'DocumentReference', 'DocumentReference', 'ServiceRequest']);
  const bare = { ...rx, notes: ' ', testNotes: '', followUp: '' };
  expect(local(bare)).toHaveLength(4);
  expect(local({ ...rx, items: [], tests: [] })).toEqual([]);
});

const all = { rest: [{ mode: 'server', resource: ['MedicationRequest', 'DeviceRequest', 'DocumentReference'].map((type) => ({ type, interaction: [{ code: 'create' }, { code: 'search-type' }] })) }] };
test('a newer kind needs its scope, given by name, and the word of the server that it takes new ones', () => {
  const given = 'patient/MedicationRequest.cs patient/DeviceRequest.cs patient/DocumentReference.cs';
  expect(offeredBy(given, all)).toEqual(BOTH);
  expect(offeredBy('patient/DeviceRequest.cs', all)).toEqual(['DeviceRequest']);
  expect(offeredBy('patient/DocumentReference.rs', all)).toEqual([]);
  // A server that does not say what it gave was not asked for these either, or did not say yes.
  expect(offeredBy('', all)).toEqual([]);
  expect(offeredBy(given, undefined)).toEqual([]);
  expect(offeredBy(given, { rest: [{ mode: 'server', resource: [{ type: 'DocumentReference', interaction: [{ code: 'read' }] }] }] })).toEqual([]);
  const supported = ['patient/DeviceRequest.cs', 'patient/DocumentReference.cs'];
  expect(wantedScopes(['permission-v2'], true, false, supported)).toBe('launch patient/Patient.r patient/MedicationRequest.cs patient/ServiceRequest.cs patient/DeviceRequest.cs patient/DocumentReference.cs');
  expect(wantedScopes(['permission-v2'], true, false, ['patient/*.cs'])).not.toMatch(/Device|Document/);
  expect(wantedScopes(['permission-v1'], true, false, supported)).not.toMatch(/Device|Document/);
});

describe('what the record has already', () => {
  const answer = (...orders: Order[]) => ({ resourceType: 'Bundle', type: 'searchset', entry: orders.map(({ resource }) => ({ resource: JSON.parse(JSON.stringify(resource)) })) }) as Bundle;

  test('is known again, also in the older form', () => {
    for (const make of [local, signedIn]) {
      const now = make();
      expect([...found(answer(...now), now, 'ana').values()]).toEqual(now.map(() => 'there'));
      const before = found(answer(...make(rx, [])), now, 'ana');
      expect([...before]).toEqual(now.slice(0, 4).map(({ key }) => [key, 'there']));
    }
    const asked = lookFor(local(), 'ana').map((path) => decodeURIComponent(path));
    expect(asked.map((path) => path.split('?')[0])).toEqual(['/MedicationRequest', '/DeviceRequest', '/ServiceRequest', '/DocumentReference']);
    expect(asked[0]).toContain(id(13));
    expect(asked[2]).toContain(`https://rxbuilder.vercel.app/fhir/prescription/follow-up|${id(1)}`);
  });

  test.each<[string, number, Partial<Prescription>]>([
    ['notes', 4, { notes: 'Other.' }],
    ['lab notes', 5, { testNotes: 'Other.' }],
    ['a follow-up day', 6, { followUp: '2027-01-13' }],
    ['a device', 2, { items: rx.items.map((item) => (item.key === id(13) ? { ...item, quantity: '100 strips' } : item)) }],
    ['a vaccine that is a medicine after all', 1, { items: rx.items.map((item) => (item.key === id(12) ? { ...item, kind: 'medicine' as const } : item)) }],
  ])('%s changed since is told apart', (_, at, change) => {
    const [was, now] = [local(), local({ ...rx, ...change })];
    const states = [...found(answer(...was), now, 'ana').values()];
    expect(states[at]).toBe('changed');
    expect(states.filter((state) => state === 'changed')).toHaveLength(1);
  });

  test('what a record adds to a line that only had words is not a change', () => {
    const [order] = local(rx, []);
    const kept = { ...order!.resource, category: [{ text: 'Outpatient' }], dosageInstruction: [{ text: rx.items[0]!.sig, timing: { repeat: { frequency: 3 } } }] } as MedicationRequest;
    expect(sameOrder(order!.resource, kept)).toBe(true);
  });

  test('a dose that was changed there is not hidden by the older form', () => {
    const now = local();
    const copy = JSON.parse(JSON.stringify(now[0])) as Order;
    const [dosage] = (copy.resource as MedicationRequest).dosageInstruction!;
    dosage!.timing!.repeat!.frequency = 2;
    expect(found(answer(copy), now, 'ana').get(now[0]!.key)).toBe('changed');
    // Taken back here, still there. Data that the record added by itself look the same, so the doctor is told to check them too.
    const before = local({ ...rx, items: [{ ...rx.items[0]!, sig: '1 capsule BID, drink water', meant: '1 capsule, twice a day' }] });
    expect(found(answer(before[0]!), local({ ...rx, items: [{ ...rx.items[0]!, sig: '1 capsule BID, drink water' }] }), 'ana').get(before[0]!.key)).toBe('changed');
  });

  test('every name that is written is compared', () => {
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
    const more = { ...rx, items: [...rx.items, line(14, { generic: 'Zinc', form: 'Syrup', sig: '5 to 10 mL every 4 to 6 hours as needed for 3 to 5 days, maximum 40 mL a day' }), line(15, { generic: 'Zinc', form: 'Ophthalmic Solution', sig: '1 drop in the left eye once a day' }), line(19, { generic: 'Zinc', form: 'Tablet', sig: '1 tablet every Monday' }), line(18, { generic: 'Zinc', form: 'Tablet', sig: '1 tablet once a day 30 minutes before breakfast' })] };
    local(more).forEach(({ resource }) => walk(resource, ''));
    expect([...missing].filter((name) => !name.endsWith('.identifier') || name === 'related.identifier').sort()).toEqual([
      'attachment.creation', 'boundsDuration.system', 'boundsDuration.unit', 'coding.display', 'coding.version', 'context.encounter', 'denominator.system', 'denominator.unit',
      'high.code', 'high.system', 'low.code', 'low.system', 'numerator.code', 'numerator.system',
    ].sort());
  });
});

test('the question shows every text that is sent', () => {
  const orders = local();
  const shown = [...orders.flatMap((order) => [order.title, order.about ?? '', ...contentsOfOrder(order)]), ...contentsOfAll(orders), 'Ana Santos'].join('\n').toLowerCase();
  const texts: string[] = [];
  const walk = (value: unknown, name = '') => {
    if (value && typeof value === 'object') return Object.entries(value).forEach(([key, inner]) => walk(inner, Array.isArray(value) ? name : key));
    if (name === 'data') texts.push(fromBase64(String(value)));
    else if (/^(text|value|name|patientInstruction|valueString|authoredOn|unit)$/.test(name) && !/^urn:|^http/.test(String(value)) && value !== id(1)) texts.push(String(value));
  };
  orders.forEach(({ resource }) => walk(resource));
  expect(texts.length).toBeGreaterThan(30);
  expect(texts.filter((text) => !shown.includes(text.toLowerCase()) && text !== 'Quantity' && text !== 'Oral')).toEqual([]);
  expect(shown).toContain('by mouth');
  expect(shown).toContain('12 jan 2027');
});

test('sending twice writes once, and only what was shown goes', async () => {
  if (!globalThis.crypto.subtle) Object.defineProperty(globalThis.crypto, 'subtle', { value: webcrypto.subtle });
  const stored: { resourceType: string; identifier: { system: string; value: string }[] }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const bundle = init?.method === 'POST' ? (JSON.parse(String(init.body)) as Bundle) : undefined;
    if (bundle) stored.push(...bundle.entry!.map(({ resource }) => resource as never));
    const kind = /fhir\/(\w+)\?/.exec(url)?.[1];
    const entry = bundle ? bundle.entry!.map(() => ({ response: { status: '201' } })) : stored.filter(({ resourceType }) => resourceType === kind).map((resource) => ({ resource }));
    return { ok: true, status: 200, text: async () => JSON.stringify({ resourceType: 'Bundle', entry }) };
  }) as unknown as typeof fetch;
  const record = {
    iss: 'https://ehr.example/fhir', clientId: 'x', name: 'It', token: 't', scope: '', patientId: 'ana', localId: 'local-ana', offers: BOTH,
    patient: { patientName: 'Ana Santos', patientAge: '46', patientSex: 'female' as const, patientAddress: '', birthDate: '1980-03-04', deceased: false },
  };
  const mine = { ...rx, patientId: 'local-ana' };
  const orders = ordersFor(mine, 'ana', undefined, undefined, BOTH);
  const send = () => sendOrders(record, mine, orders, () => true, true);
  expect((await send()).map(({ state }) => state)).toEqual(orders.map(() => 'sent'));
  expect((await send()).map(({ state }) => state)).toEqual(orders.map(() => 'there'));
  expect(stored).toHaveLength(orders.length);
  expect(whyNotToSend({ ...record, offers: [] }, mine, orders, true)).toMatch(/^Not sent/);
  expect(whyNotToSend(record, { ...mine, notes: 'Other.' }, orders, true)).toMatch(/^Not sent/);
  // The device as it is now was changed in the record, and its older copy was not.
  const device = orders.find(({ type }) => type === 'DeviceRequest')!;
  const kept = stored.splice(0);
  stored.push({ ...(device.resource as DeviceRequest), note: [{ text: 'Other.' }] } as never, device.earlier as never);
  expect((await sendOrders(record, mine, [device], () => true, true)).map(({ state }) => state)).toEqual(['changed']);
  stored.splice(0, 2, ...kept);
  // It did not say what it takes, so nothing goes in the older form either.
  const unclear = { ...record, offers: undefined, unclear: true };
  await expect(sendOrders(unclear, mine, ordersFor(mine, 'ana'), () => true, true)).rejects.toThrow(/did not say which orders it takes/);
  expect(stored).toHaveLength(orders.length);
  const urls = orderBundle(orders).entry!.map(({ fullUrl }) => fullUrl!);
  expect(new Set(urls).size).toBe(orders.length);
  for (const url of urls) expect(url).toMatch(/^urn:uuid:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  // For the check with the validator of HL7, see the README.
  if (process.env.FHIR_EXAMPLES) writeFileSync(process.env.FHIR_EXAMPLES, JSON.stringify([orderBundle(orders), orderBundle(signedIn()), toFhir(rx)], null, 2));
});

describe('directions the doctor confirmed', () => {
  const sig = '1 capsule BID, drink lots of water';
  const meant = '1 capsule, twice a day';
  const items = [{ ...rx.items[0]!, sig, meant }];
  const said = { text: sig, timing: { repeat: { frequency: 2, period: 1, periodUnit: 'd' } }, doseAndRate: [{ doseQuantity: { value: 1, unit: 'capsule' } }] };
  const dosageOfFirst = (orders: Order[]) => (orders[0]!.resource as MedicationRequest).dosageInstruction;

  test('go as data beside the words, and only to a record that takes them', () => {
    expect(dosageOfFirst(local({ ...rx, items }))).toEqual([said]);
    expect(contentsOfOrder(local({ ...rx, items })[0]!)).toContain(`Also as data: ${meant}`);
    expect(dosageOfFirst(local({ ...rx, items: [{ ...rx.items[0]!, sig }] }))).toEqual([{ text: sig }]);
    expect(dosageOfFirst(local({ ...rx, items }, []))).toEqual([{ text: sig }]);
  });

  test('come back from the device and from a backup', () => {
    const { patient, requests } = toFhir({ ...rx, items });
    expect((requests[0] as MedicationRequest).dosageInstruction).toEqual([said]);
    expect(fromFhir({ patient, requests })).toEqual({ ...rx, items });
    const { groups, patients } = unpack(pack({ patients: [patient], requests }, { signatures: true }));
    expect(fromFhir({ patient: patients[0]!, requests: groups[0]!.requests })).toEqual({ ...rx, items });
  });

  test('are about these words and this medicine only', () => {
    const [item] = items;
    expect(editItem(item!, { quantity: '14' })).toHaveProperty('meant', meant);
    for (const change of [{ sig: `${sig}.` }, { generic: 'Zinc' }, { strength: '250 mg' }, { form: 'Tablet' }]) expect(editItem(item!, change)).not.toHaveProperty('meant');
  });
});

test('another name for the line is judged anew', () => {
  const strips = line(1, { reg: 'X-1', generic: 'Sample strips', kind: 'device' as const });
  expect(editItem(strips, { quantity: '2', sig: 'Daily' }).kind).toBe('device');
  expect(editItem(strips, { generic: 'Zinc' })).not.toHaveProperty('kind');
});

describe('kept on the device', () => {
  test('kinds and the follow-up day come back, and every line stays a MedicationRequest', () => {
    const chosen = { ...rx, items: [...rx.items, line(16, { generic: 'Hepa B', kind: 'vaccine' as const }), line(17, { generic: 'Zinc', kind: 'medicine' as const })] };
    const { patient, requests } = toFhir(chosen);
    expect(requests.map(({ resourceType }) => resourceType)).toEqual([...chosen.items.map(() => 'MedicationRequest'), 'ServiceRequest']);
    expect(fromFhir({ patient, requests })).toEqual(chosen);
    expect(requests.map((request) => (request as MedicationRequest).category?.[0]?.text)).toEqual([undefined, 'Vaccine', 'Device', 'Vaccine', 'Medicine', undefined]);
    const zip = pack({ patients: [patient], requests }, { signatures: true });
    const { groups, patients } = unpack(zip);
    expect(fromFhir({ patient: patients[0]!, requests: groups[0]!.requests })).toEqual(chosen);
  });

  test('a prescription saved before opens unchanged', () => {
    const { patient, requests } = toFhir({ ...rx, followUp: '' });
    const old = requests.map((request) => {
      const { category, ...rest } = request as MedicationRequest;
      return rest as typeof request;
    });
    const { followUp, ...before } = rx;
    expect(fromFhir({ patient, requests: old })).toEqual(before);
  });
});

test('text goes to base64 and back as UTF-8', () => {
  for (const text of ['', 'abc', 'ñ ½ – 🙂', 'a\r\nb\t']) expect(fromBase64(toBase64(text))).toBe(text);
});
