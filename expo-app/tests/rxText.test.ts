import type { PrescriptionItem } from '../src/prescription';
import { rxText } from '../src/screens/rx/rxText';

const item = (generic: string, brand: string, strength: string, form: string, quantity: string, sig: string): PrescriptionItem => ({
  key: generic + brand, reg: '', generic, brand, strength, form, quantity, sig,
});

/** Each expected text is what `copyRx` in the earlier web app's `main.js` puts on the clipboard. */
test.each([
  ['a full medicine', [item('Amoxicillin', 'Samplemox', '500 mg', 'Capsule', '21', '1 capsule 3 times a day')], '1. Amoxicillin (Samplemox) 500 mg Capsule #21\nSig. 1 capsule 3 times a day'],
  ['no brand, quantity or sig', [item('Paracetamol', '', '500 mg', 'Tablet', '', '')], '1. Paracetamol 500 mg Tablet'],
  ['gaps left by empty parts', [item('Zinc oxide + calamine', '', '', 'Lotion', '1', 'Apply twice a day'), item('Salbutamol', '', '2.5 mg / 2.5 mL', '', '', '')], '1. Zinc oxide + calamine  Lotion #1\nSig. Apply twice a day\n\n2. Salbutamol 2.5 mg / 2.5 mL'],
  ['surrounding spaces and symbols', [item('  Cefuroxime ', ' <Sample> & Co ', ' 500 mg ', ' Film-coated tablet ', ' 14 tablets ', '  1 tab BID × 7 days — Patiño  ')], '1. Cefuroxime (<Sample> & Co) 500 mg Film-coated tablet #14 tablets\nSig. 1 tab BID × 7 days — Patiño'],
  ['empty custom medicines', [item('', '', '', '', '', ''), item('', 'Onlybrand', '', '', '', 'as needed')], '1.\n\n2.  (Onlybrand)\nSig. as needed'],
])('%s', (_name, items, expected) => {
  expect(rxText(items)).toBe(expected);
});
