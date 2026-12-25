import { readWebDraft } from '../src/legacy/readWebDraft';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const NEWER = 'data:image/png;base64,AAAA';
const ids = () => {
  let n = 0;
  return () => `id-${n++}`;
};

/** Exactly what `saveLocal` in the earlier app's main.js writes. */
const draft = {
  meta: {
    clinic: 'Sample Clinic', clinicAddr: '2 Clinic Road', docName: 'Juan Dela Cruz, MD', docSpecialty: 'Family Medicine',
    docEmail: 'doctor@example.com', docPhone: '000 0000', prc: '0001', ptr: '0002', s2: 'S2-0003',
    ptName: 'Maria Santos', ptAge: '34', ptSex: 'Female', ptAddr: '1 Sample Street', rxDate: '2025-01-05', rxNotes: 'Rest.',
  },
  items: [
    { genericName: 'Amoxicillin', brandName: 'Samplemox', strength: '500 mg', form: 'Capsule', qty: '21', sig: '1 capsule 3 times a day' },
    { genericName: '', brandName: '', strength: '', form: '', qty: '', sig: '' },
  ],
  signature: PNG,
};

beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-24T08:00:00+08:00') }));
afterEach(() => jest.useRealTimers());

test('every field of a saved draft arrives, dated today', () => {
  expect(readWebDraft(JSON.stringify(draft), null, ids())).toEqual({
    id: 'id-0', patientId: 'id-1', date: '2026-12-24',
    clinicName: 'Sample Clinic', clinicAddress: '2 Clinic Road', doctorName: 'Juan Dela Cruz, MD', doctorSpecialty: 'Family Medicine',
    doctorEmail: 'doctor@example.com', doctorPhone: '000 0000', doctorLicence: '0001', doctorPtr: '0002', doctorS2: 'S2-0003',
    patientName: 'Maria Santos', patientAge: '34', patientSex: 'female', patientAddress: '1 Sample Street', notes: 'Rest.', testNotes: '', tests: [], printPreparation: false,
    signature: { kind: 'picture', png: PNG },
    items: [{ key: 'id-2', reg: '', generic: 'Amoxicillin', brand: 'Samplemox', strength: '500 mg', form: 'Capsule', quantity: '21', sig: '1 capsule 3 times a day' }],
  });
});

test('the signature stored on its own is newer than the one in the draft', () => {
  expect(readWebDraft(JSON.stringify(draft), NEWER, ids())!.signature).toEqual({ kind: 'picture', png: NEWER });
  expect(readWebDraft(null, NEWER, ids())).toMatchObject({ signature: { png: NEWER }, items: [], patientName: '' });
});

test('drafts from older versions, without some fields, still load', () => {
  expect(readWebDraft('{"meta":{"ptName":"Maria Santos","ptSex":""}}', '', ids())).toMatchObject({
    patientName: 'Maria Santos', patientSex: '', doctorSpecialty: '', signature: null, items: [],
  });
});

test.each([[null], [''], ['not json'], ['null'], ['[]'], ['{"meta":7,"items":{"a":1}}'], ['{"meta":{"rxDate":"2025-01-05"},"items":[null,3]}']])(
  'nothing useful in %j gives nothing',
  (text) => expect(readWebDraft(text, 'data:image/png;base64,"><script>', ids())).toBeUndefined(),
);
