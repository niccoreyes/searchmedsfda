import { today } from '../dates';
import type { Prescription } from '../prescription';

/** The part of a form that is about a patient. The rest is the prescriber's own. */
export type PatientPart = Pick<
  Prescription,
  'id' | 'patientId' | 'patientName' | 'patientAge' | 'patientSex' | 'patientAddress' | 'items' | 'notes' | 'tests' | 'testNotes' | 'printPreparation' | 'date' | 'datePicked' | 'notesFrom'
> & {
  /** The day the form is of. An earlier version wrote the day it was put away, and no `datePicked`. */
  day: string;
};

export function patientPart(rx: Prescription): PatientPart {
  const { id, patientId, patientName, patientAge, patientSex, patientAddress, items, notes, date, day = today(), datePicked = false, notesFrom } = rx;
  // A form kept by an earlier version has no lab request.
  const { tests = [], testNotes = '', printPreparation = false } = rx as Partial<Prescription>;
  return { id, patientId, patientName, patientAge, patientSex, patientAddress, items, notes, tests, testNotes, printPreparation, date, day, datePicked, ...(notesFrom && { notesFrom }) };
}

/** Two tabs showing the same form put it away twice, and each may have moved it on to a later day, which gives it a new id and date. */
export const same = (a: Prescription | PatientPart, b: Prescription | PatientPart) => content(a) === content(b);
function content(rx: Prescription | PatientPart): string {
  const { id, date, day, datePicked, notesFrom, items, tests, ...rest } = patientPart(rx as Prescription);
  const bare = (lines: { key: string }[]) => lines.map((line) => ({ ...line, key: '' }));
  return JSON.stringify({ ...rest, items: bare(items), tests: bare(tests) });
}
