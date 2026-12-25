/** Prescription dates are plain calendar days, YYYY-MM-DD, in the device's own time zone. */
export function fromLocalDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const today = (): string => fromLocalDate(new Date());

/** Noon, so that no time zone or clock change can move it to another day. */
export function toLocalDate(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  return year && month && date ? new Date(year, month - 1, date, 12) : new Date();
}
