import { today } from './dates';
import { newId } from './ids';
import type { Prescription, RequestedTest } from './prescription';

const copied = <T extends { key: string }>(line: T): T => ({ ...line, key: newId() });

/** LOINC codes the app gave earlier and LOINC now advises against. A saved record keeps them, a new request does not. */
const RETIRED = new Set(['2532-0']);
const withoutRetired = (test: RequestedTest): RequestedTest => ({ ...test, codes: test.codes.filter(({ code }) => !RETIRED.has(code)) });

/** The same content as a prescription of its own, so that saving it leaves the earlier record as it was. */
export const asNew = (rx: Prescription): Prescription => ({ ...rx, id: newId(), items: rx.items.map(copied), tests: rx.tests.map(copied).map(withoutRetired) });

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const digits = (day: string) => parseInt(day.replace(/-/g, ''), 16);

/**
 * The id a prescription or line has on a later day. It follows from the id and the two days alone, so
 * two tabs, or a reload, make one prescription and not two. By way of a day between it is the same.
 */
export function idOn(id: string, from: string, to: string): string {
  if (!UUID.test(id)) return newId();
  const end = (parseInt(id.slice(-8), 16) ^ digits(from) ^ digits(to)) >>> 0;
  return id.slice(0, -8) + end.toString(16).padStart(8, '0');
}

/** The one rule for a form on a later day: a new prescription, dated today unless the doctor picked the date. */
export function onToday(rx: Prescription): Prescription {
  const day = today();
  if (rx.day === day) return rx.date ? rx : { ...rx, date: day };
  // A picked day that has come is a date like any other, also when the app was not opened on it.
  const datePicked = Boolean(rx.datePicked) && !(rx.date <= day && rx.day !== undefined && rx.date > rx.day);
  const { day: before } = rx;
  const moved = <T extends { key: string }>(line: T): T => ({ ...line, key: idOn(line.key, before!, day) });
  const later = before ? { ...rx, id: idOn(rx.id, before, day), items: rx.items.map(moved), tests: rx.tests.map(moved).map(withoutRetired) } : asNew(rx);
  return { ...later, day, datePicked, date: datePicked ? rx.date : day };
}

/**
 * Forms kept by an earlier version do not say which day they are of, or whether their date was
 * picked. That version never dated a form ahead by itself, but could leave an old date behind.
 */
export function withDay<T extends Pick<Prescription, 'date' | 'day' | 'datePicked'>>(rx: T, lastDay: string): T {
  const { date, day = lastDay } = rx;
  return rx.datePicked === undefined ? { ...rx, day: date < day ? date : day, datePicked: date > day } : { ...rx, day };
}
