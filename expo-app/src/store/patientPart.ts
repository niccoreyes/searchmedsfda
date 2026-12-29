import { today } from '../dates';
import { isDone, medicineName, type Prescription } from '../prescription';
import { isOfChart } from '../smart/guard';

/** The part of a form that is about a patient. The rest is the prescriber's own. */
export type PatientPart = Pick<
  Prescription,
  'id' | 'patientId' | 'patientName' | 'patientAge' | 'patientSex' | 'patientAddress' | 'items' | 'notes' | 'tests' | 'testNotes' | 'printPreparation' | 'followUp' | 'date' | 'datePicked' | 'notesFrom' | 'loaded' | 'loadedDate'
> & {
  /** The day the form is of. An earlier version wrote the day it was put away, and no `datePicked`. */
  day: string;
  /** Finished, or left for another patient: it waits under Saved and nobody is reminded of it. */
  quiet?: boolean;
};

export function patientPart(rx: Prescription): PatientPart {
  const { id, patientId, patientName, patientAge, patientSex, patientAddress, items, notes, date, day = today(), datePicked = false, notesFrom } = rx;
  // A form kept by an earlier version has no lab request.
  const { tests = [], testNotes = '', printPreparation = false, followUp, loaded, loadedDate } = rx as Partial<Prescription>;
  return { id, patientId, patientName, patientAge, patientSex, patientAddress, items, notes, tests, testNotes, printPreparation, date, day, datePicked, ...(followUp && { followUp }), ...(notesFrom && { notesFrom }), ...(loaded && { loaded, loadedDate }) };
}

/** Two tabs showing the same form put it away twice, and each may have moved it on to a later day, which gives it a new id and date. */
export const same = (a: Prescription | PatientPart, b: Prescription | PatientPart) => content(a) === content(b);
function content(rx: Prescription | PatientPart): string {
  const { id, date, day, datePicked, notesFrom, items, tests, ...rest } = patientPart(rx as Prescription);
  const bare = (lines: { key: string }[]) => lines.map((line) => ({ ...line, key: '' }));
  return JSON.stringify({ ...rest, items: bare(items), tests: bare(tests) });
}

const isWritten = ({ items, tests = [], notes, testNotes = '', followUp }: Prescription) =>
  Boolean(items.some((item) => medicineName(item) || item.sig || item.quantity) || tests.some(({ name }) => name.trim()) || notes.trim() || testNotes.trim() || followUp);

/**
 * What happens to a form that leaves the screen. `drop`: there is a copy elsewhere, or it only names a patient the
 * health record gives again. `quiet`: printed but not saved. `remind`: work that was interrupted.
 */
export function fateOf(rx: Prescription): 'drop' | 'quiet' | 'remind' {
  if (rx.done?.filed || (isOfChart(rx.patientId) && !isWritten(rx))) return 'drop';
  return isDone(rx) ? 'quiet' : 'remind';
}
export const quietPart = (rx: Prescription): PatientPart => ({ ...patientPart(rx), quiet: true });
export const awayPart = (rx: Prescription): PatientPart => (fateOf(rx) === 'quiet' ? quietPart(rx) : patientPart(rx));
