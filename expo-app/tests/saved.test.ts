import { describeImport } from '../src/legacy/importWebDraft.web';
import { blankPrescription, type Prescription } from '../src/prescription';
import { matchName, plain } from '../src/screens/saved/matchName';

test.each([
  ['pat', true], ['patiño', true], ['PATINO', true], ['santos maria', true], ['ma sa', true], ['', true], ['  ', true],
  ['ntos', false], ['maria reyes', false],
])('%j finds Maria Santos-Patiño: %s', (query, found) => expect(matchName(plain('Maria Santos-Patiño'), query)).toBe(found));

test('the message names what was brought over, and nothing else', () => {
  let n = 0;
  const say = (values: Partial<Prescription>) => describeImport({ ...blankPrescription(() => `${n++}`), ...values });
  const item = { key: 'a', reg: '', generic: 'Zinc', brand: '', strength: '', form: '', quantity: '', sig: '' };
  expect(say({ doctorName: 'Juan Dela Cruz, MD', signature: { kind: 'picture', png: '' }, patientName: 'Maria Santos', items: [item] })).toBe(
    'Brought over from the earlier Rx Builder: your details, your signature and the unfinished prescription for Maria Santos with 1 medicine.',
  );
  expect(say({ signature: { kind: 'picture', png: '' } })).toBe('Brought over from the earlier Rx Builder: your signature.');
});
