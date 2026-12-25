import { drugClass } from '../src/screens/search/drugText';

it('writes the drug class on one line, and leaves out marks for none', () => {
  expect(drugClass({ category: 'Proton Pump Inhibitor' })).toBe('Proton Pump Inhibitor');
  expect(drugClass({ category: 'Calcium Homeostatic \tAgent (Parathyroid Hormone/ Analogue).' })).toBe('Calcium Homeostatic Agent (Parathyroid Hormone/ Analogue)');
  for (const category of ['', '-', 'N/A', 'None']) expect(drugClass({ category })).toBe('');
});
