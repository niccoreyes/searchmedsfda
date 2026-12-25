import { gapsOf, missingForSave } from '../src/gaps';
import { blankPrescription, type Prescription } from '../src/prescription';
import { fileNames, sentNames } from '../src/rx-page/names';

const item = (key: string, fields: object = {}) => ({ key, reg: '', generic: 'Amlodipine', brand: '', strength: '5 mg', form: 'tab', quantity: '30', sig: 'Once a day', ...fields });
const test1 = { key: 't', test: '', name: 'CBC', codes: [], preparation: '', optional: false };
const full: Prescription = {
  ...blankPrescription(() => 'id'),
  patientName: 'Maria Santos',
  doctorName: 'Sample Doctor, MD',
  doctorLicence: '0000001',
  signature: { kind: 'picture', png: 'data:image/png;base64,' },
  items: [item('a')],
  tests: [test1],
};
const lines = (rx: Partial<Prescription>, kind: 'rx' | 'labs' = 'rx') =>
  gapsOf({ ...full, ...rx }, kind).map(({ field, title, detail }) => `${field}: ${title}${detail ? `. ${detail}` : ''}`);

test('a complete page has no gaps', () => {
  expect(lines({})).toEqual([]);
  expect(lines({}, 'labs')).toEqual([]);
});

test('gaps come in the order they are filled in, one line for each medicine', () => {
  expect(
    lines({
      patientName: ' ',
      doctorName: '',
      doctorLicence: '',
      signature: null,
      items: [item('a'), item('b', { quantity: '', sig: ' ' }), item('c', { sig: '' }), item('d', { generic: '', strength: '', quantity: '', sig: '' })],
    }),
  ).toEqual([
    'patientName: Patient name',
    'doctorName: Your name and PRC number',
    'quantity-b: 2. Amlodipine 5 mg. No quantity or directions',
    'sig-c: 3. Amlodipine 5 mg. No directions',
    'generic-d: 4. Medicine. No name, quantity or directions',
    'signature: Signature',
  ]);
  expect(lines({ doctorLicence: '' })).toEqual(['doctorLicence: Your PRC number']);
  expect(lines({ doctorName: '' })).toEqual(['doctorName: Your name']);
});

test('each page only asks for what is printed on it', () => {
  expect(lines({ items: [item('a', { quantity: '' })], tests: [] }, 'labs')).toEqual(['add-test: No lab tests yet']);
  expect(lines({ items: [], tests: [{ ...test1, name: '' }] })).toEqual(['quick-add: No medicines yet']);
  expect(lines({ tests: [{ ...test1, name: '' }] }, 'labs')).toEqual(['test-t: 1. Lab test. No name']);
});

test('Save needs a patient, and a name for everything on either form', () => {
  const missing = (rx: Partial<Prescription>, kind: 'rx' | 'labs' = 'rx') => {
    const gap = missingForSave({ ...full, ...rx }, kind);
    return gap && [gap.on, gap.field];
  };
  expect(missing({ signature: null, doctorName: '', items: [item('a', { quantity: '', sig: '' })] })).toBeUndefined();
  expect(missing({ patientName: '' }, 'labs')).toEqual(['labs', 'patientName']);
  expect(missing({ items: [], tests: [] })).toEqual(['rx', 'quick-add']);
  expect(missing({ items: [], tests: [] }, 'labs')).toEqual(['labs', 'add-test']);
  expect(missing({ items: [] })).toBeUndefined();
  expect(missing({ items: [item('a', { generic: '' })] }, 'labs')).toEqual(['rx', 'generic-a']);
});

test('files that are sent do not carry the name of the patient', () => {
  expect(fileNames(full, 1, 'png')[0]).toContain('Maria');
  expect(sentNames(full, 2, 'png').join()).not.toMatch(/Maria|Santos/);
  expect(sentNames({ ...full, kind: 'labs' }, 1, 'pdf')[0]).toMatch(/^lab-request-[\d-]+\.pdf$/);
});
