/**
 * The orders a record system lists as current, put back on the form so that they can be edited. A line that stays as it
 * was loaded is never sent again: the form holds only part of what a record keeps, so writing it back could change it.
 * An edited line goes under the same identifier and, where the record replaces orders, takes the place of the earlier one.
 */
import type { Bundle, MedicationRequest, ServiceRequest } from 'fhir/r4';

import { olderShape } from '../fhir/medication';
import { fromRequestedTest, GROUP, groupOf, medicineOf, PRINTED, toFhir, type Request } from '../fhir/map';
import type { Prescription, PrescriptionItem, RequestedTest } from '../prescription';

/** What was sent together, on one day. */
export interface ChartPrescription {
  /** Whether Rx Builder wrote it, as far as the record keeps what says so. */
  own: boolean;
  /** Tells the days apart: lines sent together can since have been given other dates. */
  key: string;
  id: string;
  date: string;
  items: PrescriptionItem[];
  tests: RequestedTest[];
  notes: string;
  testNotes: string;
  printPreparation: boolean;
  /** The order behind a line, exactly as the record gave it, by the line's key. Not where two orders share a number. */
  orders: Map<string, Request>;
}

const LINE = /^urn:uuid:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** A number for a line that another app wrote, the same every time it is read. */
function numberFor(text: string): string {
  const hex = [1, 2, 3, 4]
    .map((round) => {
      let hash = 0x811c9dc5 ^ round;
      for (const one of text) hash = Math.imul(hash ^ one.codePointAt(0)!, 0x01000193) >>> 0;
      return hash.toString(16).padStart(8, '0');
    })
    .join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
}

/** Ideas, plans and refusals of an order are not one to put on a prescription. */
const NOT_ORDERS = ['proposal', 'plan', 'option'];

/** The name of what is ordered, as another app may have written it. */
const namedBy = (one: Request) => {
  const concept = one.resourceType === 'MedicationRequest' ? one.medicationCodeableConcept : one.code;
  return concept?.text ?? concept?.coding?.find(({ display }) => display)?.display ?? '';
};

const unique = (texts: (string | undefined)[]) => [...new Set(texts.filter(Boolean))].join('\n');

/**
 * The current orders in the answers, newest first. `unnamed` counts those that cannot be shown because the record
 * names them in a way this app cannot read.
 */
export function chartOrders(answers: (Bundle | undefined)[], patientId: string): { prescriptions: ChartPrescription[]; unnamed: number } {
  let unnamed = 0;
  const own = new Set<string>();
  /** `null` once a second order has the same number: then it is not clear which one a line means. */
  const given = new Map<string, Request | null>();
  const lines = answers.flatMap((answer) =>
    (answer?.entry ?? []).flatMap(({ resource }) => {
      const one = resource as Request | undefined;
      if (one?.resourceType !== 'MedicationRequest' && one?.resourceType !== 'ServiceRequest') return [];
      // One that says not to give or do something must never become a line that orders it.
      if (one.status !== 'active' || one.doNotPerform || NOT_ORDERS.includes(one.intent) || !one.subject?.reference?.endsWith(`Patient/${patientId}`)) return [];
      // The day to come back is not a line of the form.
      if (one.identifier?.some(({ system }) => system?.startsWith(`${GROUP}/`))) return [];
      const number = one.identifier?.find(({ system, value }) => system === 'urn:ietf:rfc:3986' && LINE.test(value ?? ''));
      const read = olderShape(one);
      const written = read.resourceType === 'MedicationRequest' ? medicineOf(read) : fromRequestedTest(read);
      const named = 'generic' in written ? written.generic || written.brand : written.name;
      // A medicine that stands in a resource of its own is called what the reference says.
      if (!named && !namedBy(read)) {
        unnamed += 1;
        return [];
      }
      // The key of the line is the number of the order, so that the record knows it again.
      const id = number ? LINE.exec(number.value!)![1]! : numberFor(`${one.resourceType}/${one.id ?? JSON.stringify(one)}`);
      if (number) own.add(id);
      const before = given.get(id);
      given.set(id, given.has(id) && (before?.resourceType !== one.resourceType || before.id !== one.id) ? null : one);
      return [{ ...read, id } as Request];
    }),
  );
  const groups = new Map<string, Request[]>();
  for (const line of lines) {
    const day = (line.authoredOn ?? '').slice(0, 10);
    const group = own.has(line.id!) ? `${groupOf(line) || line.id!} ${day}` : `record ${day}`;
    groups.set(group, [...(groups.get(group) ?? []), line]);
  }
  const prescriptions = [...groups]
    .map(([key, all]) => {
      const medicines = all.filter((one): one is MedicationRequest => one.resourceType === 'MedicationRequest');
      const tests = all.filter((one): one is ServiceRequest => one.resourceType === 'ServiceRequest');
      return {
        key,
        orders: new Map(all.flatMap(({ id }) => (given.get(id!) ? [[id!, given.get(id!)!] as const] : []))),
        own: own.has(all[0]!.id!),
        id: groupOf(all[0]!) || all[0]!.id!,
        date: (all[0]!.authoredOn ?? '').slice(0, 10),
        items: medicines.map((one) => {
          const item = medicineOf(one);
          // Without the parts of the name, the words of the order stay as they are.
          return item.generic || item.brand ? item : { ...item, generic: namedBy(one) };
        }),
        tests: tests.map((one) => {
          const test = fromRequestedTest(one);
          return test.name ? test : { ...test, name: namedBy(one) };
        }),
        notes: unique(medicines.map((one) => one.note?.[0]?.text)),
        testNotes: unique(tests.map((one) => one.note?.[0]?.text)),
        printPreparation: tests.some((one) => one.extension?.some(({ url, valueBoolean }) => url === PRINTED && valueBoolean)),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  return { prescriptions, unnamed };
}

export const chartPrescriptions = (answers: (Bundle | undefined)[], patientId: string) => chartOrders(answers, patientId).prescriptions;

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
    // What another app wrote gives the form neither its number nor its day.
    ...(newest!.own && { id: newest!.id }),
    items: chosen.flatMap(({ items }) => items),
    tests: chosen.flatMap(({ tests }) => tests),
    notes: unique(chosen.map(({ notes }) => notes)),
    testNotes: unique(chosen.map(({ testNotes }) => testNotes)),
    printPreparation: chosen.some(({ printPreparation }) => printPreparation),
    ...(newest!.own && newest!.date && { date: newest!.date, datePicked: newest!.date !== today }),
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
