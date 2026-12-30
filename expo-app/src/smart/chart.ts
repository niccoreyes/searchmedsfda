/**
 * The orders a record system lists as current, put back on the form so that they can be edited. A line that stays as it
 * was loaded is never sent again: the form holds only part of what a record keeps, so writing it back could change it.
 * An edited line goes under the same identifier and, where the record replaces orders, takes the place of the earlier one.
 */
import type { Bundle, MedicationRequest, ServiceRequest } from 'fhir/r4';

import { asConcept } from '../fhir/medication';
import { fromRequestedTest, groupOf, medicineOf, PRINTED, toFhir, type Request } from '../fhir/map';
import type { Prescription, PrescriptionItem, RequestedTest } from '../prescription';

const tagged = (answer: Bundle | undefined, wanted: string) =>
  answer?.resourceType === 'Bundle' && Boolean(answer.meta?.tag?.some(({ system, code }) => system === 'https://vitalscribe.vercel.app/fhir' && code === wanted));

/** The record lists a patient's current orders when it is searched without numbers. */
export const saysItLists = (answer: Bundle | undefined) => tagged(answer, 'lists-orders');
/** The record has further pages, which are not read. */
export const saysThereIsMore = (answer: Bundle | undefined) => Boolean(answer?.link?.some(({ relation }) => relation === 'next'));

/** What was sent together, on one day. */
export interface ChartPrescription {
  /** Tells the days apart: lines sent together can since have been given other dates. */
  key: string;
  id: string;
  date: string;
  items: PrescriptionItem[];
  tests: RequestedTest[];
  notes: string;
  testNotes: string;
  printPreparation: boolean;
}

const LINE = /^urn:uuid:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

const unique = (texts: (string | undefined)[]) => [...new Set(texts.filter(Boolean))].join('\n');

/** The lines of the answers that Rx Builder can take back, newest day first. */
export function chartPrescriptions(answers: (Bundle | undefined)[], patientId: string): ChartPrescription[] {
  const lines = answers.flatMap((answer) =>
    (answer?.entry ?? []).flatMap(({ resource }) => {
      const one = resource as Request | undefined;
      if (one?.resourceType !== 'MedicationRequest' && one?.resourceType !== 'ServiceRequest') return [];
      const own = one.identifier?.find(({ system, value }) => system === 'urn:ietf:rfc:3986' && LINE.test(value ?? ''));
      if (!own || one.status !== 'active' || !one.subject?.reference?.endsWith(`Patient/${patientId}`)) return [];
      // The key of the line is the number of the order, so that the record knows it again.
      return [{ ...one, id: LINE.exec(own.value!)![1]! } as Request];
    }),
  );
  const groups = new Map<string, Request[]>();
  for (const line of lines) {
    const group = `${groupOf(line) || line.id!} ${line.authoredOn ?? ''}`;
    groups.set(group, [...(groups.get(group) ?? []), line]);
  }
  return [...groups]
    .map(([key, all]) => {
      const medicines = all.filter((one): one is MedicationRequest => one.resourceType === 'MedicationRequest');
      const tests = all.filter((one): one is ServiceRequest => one.resourceType === 'ServiceRequest');
      return {
        key,
        id: groupOf(all[0]!) || all[0]!.id!,
        date: all[0]!.authoredOn ?? '',
        items: medicines.map((one) => {
          const item = medicineOf(one);
          // Without the parts of the name, the words of the order stay as they are.
          return item.generic || item.brand ? item : { ...item, generic: asConcept(one).medicationCodeableConcept?.text ?? asConcept(one).medicationCodeableConcept?.coding?.[0]?.display ?? '' };
        }),
        tests: tests.map((one) => {
          const test = fromRequestedTest(one);
          return test.name ? test : { ...test, name: one.code?.coding?.[0]?.display ?? '' };
        }),
        notes: unique(medicines.map((one) => one.note?.[0]?.text)),
        testNotes: unique(tests.map((one) => one.note?.[0]?.text)),
        printPreparation: tests.some((one) => one.extension?.some(({ url, valueBoolean }) => url === PRINTED && valueBoolean)),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** What a line says by itself, apart from who sends it, when, and with what else. */
function lineContents(rx: Prescription): Map<string, string> {
  const { requests } = toFhir({ ...rx, signature: null, followUp: undefined });
  return new Map(requests.map(({ id, meta, identifier, contained, requester, subject, authoredOn, ...line }) => {
    const { groupIdentifier, requisition, ...said } = line as { groupIdentifier?: unknown; requisition?: unknown };
    return [id!, JSON.stringify(said)];
  }));
}

/** A form with the chosen prescriptions on it. `empty` is a new form for the patient, with the prescriber's details. */
export function loadedForm(empty: Prescription, chosen: ChartPrescription[], today: string): Prescription {
  const [newest] = chosen;
  const rx: Prescription = {
    ...empty,
    id: newest!.id,
    items: chosen.flatMap(({ items }) => items),
    tests: chosen.flatMap(({ tests }) => tests),
    notes: unique(chosen.map(({ notes }) => notes)),
    testNotes: unique(chosen.map(({ testNotes }) => testNotes)),
    printPreparation: chosen.some(({ printPreparation }) => printPreparation),
    ...(newest!.date && { date: newest!.date, datePicked: newest!.date !== today }),
  };
  return { ...rx, loaded: Object.fromEntries(lineContents(rx)), loadedDate: rx.date };
}

/** The lines that still say what the record gave. */
export function unchangedLines(rx: Prescription): Set<string> {
  if (!rx.loaded) return new Set();
  return new Set([...lineContents(rx)].filter(([key, said]) => rx.loaded![key] === said).map(([key]) => key));
}

/** What the record has for these lines is now what the form says. */
export function sentFromForm(rx: Prescription, keys: string[]): Record<string, string> | undefined {
  if (!rx.loaded) return undefined;
  const said = lineContents(rx);
  const changed = keys.filter((key) => key in rx.loaded! && said.has(key));
  return changed.length ? { ...rx.loaded, ...Object.fromEntries(changed.map((key) => [key, said.get(key)!])) } : undefined;
}

/** How many of the loaded lines are no longer on the form. The record still has them. */
export function removedLines(rx: Prescription): number {
  const here = new Set([...rx.items, ...rx.tests].map(({ key }) => key));
  return Object.keys(rx.loaded ?? {}).filter((key) => !here.has(key)).length;
}
