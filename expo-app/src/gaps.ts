import type { PageKind, Prescription } from './prescription';

/** Something a page usually has and this one does not. */
export interface Gap {
  /** The `id` of the field that fills it, or `signature`. */
  field: string;
  title: string;
  detail?: string;
  /** Save refuses without it, and says this under the field. */
  save?: string;
}

const NEEDED = 'Needed to save';
const either = (words: (string | false)[]) => words.filter(Boolean).join(' or ').replace(/ or (?=.* or )/, ', ');

/** What is missing on a page, in the order it is filled in. Nothing here keeps the page from being printed. */
export function gapsOf(rx: Prescription, kind: PageKind): Gap[] {
  const gaps: Gap[] = [];
  if (!rx.patientName.trim()) gaps.push({ field: 'patientName', title: 'Patient name', save: NEEDED });

  const name = rx.doctorName.trim();
  const licence = rx.doctorLicence.trim();
  if (!name) gaps.push({ field: 'doctorName', title: licence ? 'Your name' : 'Your name and PRC number' });
  else if (!licence) gaps.push({ field: 'doctorLicence', title: 'Your PRC number' });

  const nothing = rx.items.length + rx.tests.length === 0 && { save: 'Add a medicine or a lab test to save' };
  if (kind === 'rx') {
    if (!rx.items.length) gaps.push({ field: 'quick-add', title: 'No medicines yet', ...nothing });
    rx.items.forEach(({ key, generic, brand, strength, quantity, sig }, i) => {
      const called = generic.trim() || brand.trim();
      const missing = [!called && 'name', !quantity.trim() && 'quantity', !sig.trim() && 'directions'];
      if (!missing.some(Boolean)) return;
      gaps.push({
        field: `${!called ? 'generic' : !quantity.trim() ? 'quantity' : 'sig'}-${key}`,
        title: [`${i + 1}.`, called || 'Medicine', strength.trim()].filter(Boolean).join(' '),
        detail: `No ${either(missing)}`,
        ...(!called && { save: NEEDED }),
      });
    });
  } else {
    if (!rx.tests.length) gaps.push({ field: 'add-test', title: 'No lab tests yet', ...nothing });
    rx.tests.forEach((test, i) => {
      if (!test.name.trim()) gaps.push({ field: `test-${test.key}`, title: `${i + 1}. Lab test`, detail: 'No name', save: NEEDED });
    });
  }

  if (!rx.signature) gaps.push({ field: 'signature', title: 'Signature' });
  return gaps;
}

/** The first thing Save cannot do without. Medicines and tests are kept together, so both forms count; `kind` is the one on screen. */
export function missingForSave(rx: Prescription, kind: PageKind): (Gap & { on: PageKind }) | undefined {
  const both: PageKind[] = kind === 'rx' ? ['rx', 'labs'] : ['labs', 'rx'];
  return both.flatMap((on) => gapsOf(rx, on).map((gap) => ({ ...gap, on }))).find(({ save }) => save);
}
