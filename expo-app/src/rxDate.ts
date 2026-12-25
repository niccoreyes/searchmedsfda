import { today } from './dates';
import { newId } from './ids';
import type { Prescription } from './prescription';

const copied = <T extends { key: string }>(line: T): T => ({ ...line, key: newId() });

/** The same content as a prescription of its own, so that saving it leaves the earlier record as it was. */
export const asNew = (rx: Prescription): Prescription => ({ ...rx, id: newId(), items: rx.items.map(copied), tests: rx.tests.map(copied) });

/** The one rule for a form on a later day: a new prescription, dated today unless the doctor picked the date. */
export function onToday(rx: Prescription): Prescription {
  const day = today();
  if (rx.day === day) return rx.date ? rx : { ...rx, date: day };
  // A picked day that has come is a date like any other.
  const datePicked = Boolean(rx.datePicked) && rx.date !== day;
  return { ...asNew(rx), day, datePicked, date: datePicked ? rx.date : day };
}

/**
 * Forms kept by an earlier version do not say which day they are of, or whether their date was
 * picked. That version never dated a form ahead by itself, but could leave an old date behind.
 */
export function withDay<T extends Pick<Prescription, 'date' | 'day' | 'datePicked'>>(rx: T, lastDay: string): T {
  const { date, day = lastDay } = rx;
  return rx.datePicked === undefined ? { ...rx, day: date < day ? date : day, datePicked: date > day } : { ...rx, day };
}
