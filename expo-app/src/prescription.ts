import { today } from './dates';
import type { Kind } from './kinds';

/** One line of the prescription, in printing order. */
export interface PrescriptionItem {
  key: string;
  /** FDA registration number. Empty for a custom medicine, or once its text no longer matches the list. */
  reg: string;
  generic: string;
  brand: string;
  strength: string;
  form: string;
  quantity: string;
  sig: string;
  /** What the doctor confirmed that the sig says, where it has other words too. In words that `dosageOf` reads. */
  meant?: string;
  /** Only where the list says it of its own product and the words do not. Otherwise `kindOf` in `kinds.ts` works it out. */
  kind?: Kind;
}

export interface LoincCode {
  code: string;
  /** The official LOINC name, unchanged. */
  name: string;
}

/** One line of the lab request, in printing order. */
export interface RequestedTest {
  key: string;
  /** Which test of `src/labs` it is. Empty for one typed by hand or taken from LOINC itself. */
  test: string;
  /** As the doctor writes it, and as it is printed. */
  name: string;
  /** What the line asks for. More than one for a line such as "Serum Electrolytes (Na,K)". */
  codes: LoincCode[];
  /** What the patient does before it, in a sentence or two. */
  preparation: string;
  optional: boolean;
  /** Typed in a list, near the name of a known test, and still to be settled by the doctor. Not part of the record. */
  unsure?: boolean;
}

/** A specialty as a health record gives it. */
export interface Specialty {
  text: string;
  coding?: { system?: string; code?: string; display?: string }[];
}
export const specialtyText = (all: Specialty[]) => all.map(({ text }) => text).join(', ');

export interface PrescriberFields {
  doctorName: string;
  doctorSpecialty: string;
  clinicName: string;
  clinicAddress: string;
  doctorEmail: string;
  doctorPhone: string;
  /** PRC licence. */
  doctorLicence: string;
  doctorPtr: string;
  /** Needed only for dangerous drugs. */
  doctorS2: string;
}

export interface PrescriptionFields extends PrescriberFields {
  patientName: string;
  patientAge: string;
  patientSex: '' | 'male' | 'female';
  patientAddress: string;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  notes: string;
  /** Printed under the lab tests, not on the prescription. */
  testNotes: string;
  /** The day the patient comes back, YYYY-MM-DD. */
  followUp?: string;
}

/** x and y in pad units, then milliseconds since the stroke began, from which the pen width follows. */
export type InkPoint = [x: number, y: number, ms: number];

export type Signature =
  | { kind: 'strokes'; width: number; height: number; strokes: InkPoint[][] }
  /** A PNG as a `data:image/png;base64,` address, from a photo or from the earlier web app. */
  | { kind: 'picture'; png: string };

/** What is written for one patient on one day: medicines, lab tests or both. Each prints on a page of its own. */
export interface Prescription extends PrescriptionFields {
  id: string;
  patientId: string;
  items: PrescriptionItem[];
  tests: RequestedTest[];
  /** Whether the lab request also prints how the patient prepares. */
  printPreparation: boolean;
  signature: Signature | null;
  /** What `doctorSpecialty` was filled from. It counts only while that text is the same. */
  specialties?: Specialty[];
  /** The clinic a health record gave last. While the form still says the same, another clinic chosen there may take its place. */
  recordClinic?: Pick<PrescriberFields, 'clinicName' | 'clinicAddress'>;
  /** The day an unfinished form is of. On a later day it becomes a prescription of its own, see `rxDate.ts`. */
  day?: string;
  /** The doctor picked a date other than today's, so it stays on a later day. */
  datePicked?: boolean;
  /** Written in the demo, for a made-up patient of a public test server. Never saved, and marked on paper. */
  demo?: boolean;
  /** What each line said when it was loaded from a health record, by its key, see `smart/chart.ts`. */
  loaded?: Record<string, string>;
  /** The date the loaded orders had there. */
  loadedDate?: string;
  /** What became of the form as it is now. Any change to it takes this away. */
  done?: Done;
  /** The date of the record that notes were copied from, until they are edited. */
  notesFrom?: Partial<Record<NotesName, string>>;
}

export interface Done {
  /** Saved here, or all of it sent to the health record: there is another copy. */
  filed?: boolean;
  /** Printed, sent as a page or saved as a picture. */
  pages?: PageKind[];
}
/** Whether the work on it is finished. With medicines and lab tests, both pages have to be out. */
export const isDone = ({ done, items, tests }: Prescription) =>
  Boolean(done?.filed || (done?.pages && (!items.length || done.pages.includes('rx')) && (!tests?.length || done.pages.includes('labs'))));

export type NotesName = 'notes' | 'testNotes';

/** Whether anything is written that is about a patient. A form kept by an earlier version has no lab request. */
export const hasPatient = (rx: Prescription) =>
  Boolean(rx.patientName.trim() || rx.patientAge.trim() || rx.patientSex || rx.patientAddress.trim() || rx.notes.trim() || rx.items.length || rx.testNotes?.trim() || rx.followUp || rx.tests?.length);

export type PageKind = 'rx' | 'labs';
/** On everything of the demo that leaves the app. */
export const DEMO_MARK = 'DEMO: NOT A PRESCRIPTION OR LAB REQUEST';

/** What goes on paper. It is the prescription unless `kind` says otherwise. */
export type Sheet = Prescription & { kind?: PageKind };

export const NO_PRESCRIBER: PrescriberFields & { signature: null } = {
  doctorName: '',
  doctorSpecialty: '',
  clinicName: '',
  clinicAddress: '',
  doctorEmail: '',
  doctorPhone: '',
  doctorLicence: '',
  doctorPtr: '',
  doctorS2: '',
  signature: null,
};

/** An empty prescription dated today. Pass an earlier one to keep its prescriber and signature. */
export function blankPrescription(newId: () => string, earlier: PrescriberFields & Pick<Prescription, 'signature' | 'specialties' | 'recordClinic'> = NO_PRESCRIBER): Prescription {
  const prescriber = Object.fromEntries(
    Object.keys(NO_PRESCRIBER).map((name) => [name, earlier[name as keyof typeof NO_PRESCRIBER]]),
  ) as unknown as typeof NO_PRESCRIBER;
  return {
    ...prescriber,
    ...(earlier.specialties && { specialties: earlier.specialties }),
    ...(earlier.recordClinic && { recordClinic: earlier.recordClinic }),
    id: newId(),
    patientId: newId(),
    patientName: '',
    patientAge: '',
    patientSex: '',
    patientAddress: '',
    date: today(),
    notes: '',
    testNotes: '',
    items: [],
    tests: [],
    printPreparation: false,
  };
}

/** Changes one medicine. New wording drops the registration number and what the list said of it, which would be about another product. */
export function editItem(item: PrescriptionItem, patch: Partial<Omit<PrescriptionItem, 'key' | 'reg'>>): PrescriptionItem {
  const { meant, ...next } = { ...item, ...patch };
  const same = (['generic', 'brand', 'strength', 'form'] as const).every((name) => next[name].trim() === item[name].trim());
  // What was confirmed was about these very words.
  const kept = meant && same && next.sig === item.sig ? { ...next, meant } : next;
  if (same) return kept;
  const { kind, ...reworded } = kept;
  return { ...reworded, reg: '' };
}

/** Changes one test. New wording may mean another test, so its codes and preparation go. */
export function editTest(test: RequestedTest, patch: Partial<Pick<RequestedTest, 'name' | 'optional' | 'preparation' | 'unsure'>>): RequestedTest {
  const next = { ...test, ...patch };
  return next.name.trim() === test.name.trim() ? next : { ...next, test: '', codes: [], preparation: '' };
}

export const testLine = ({ name, optional }: RequestedTest) => `${name.trim()}${optional ? ' (Optional)' : ''}`;

export function medicineName(item: PrescriptionItem): string {
  const brand = item.brand && item.brand.toLowerCase() !== 'none' ? `(${item.brand})` : '';
  return [item.generic, brand, item.strength, item.form].filter(Boolean).join(' ');
}
