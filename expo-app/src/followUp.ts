import { fromLocalDate, toLocalDate } from './dates';

/** Words that ask the patient to come back. */
const BACK = /\bfollow(?:s|ing)?[ -]?ups?\b|\bff\b[ -]?(?:up)?|\bffup\b|\bf ?\/ ?up?\b|\bcomes? back\b|\breturns?\b|\bbumalik\b|\bbalik\b|\btcb\b|\brtc\b|\bcheck[ -]?ups?\b|\bre-?check\b|\bre-?assess(?:ment)?\b|\bre-?evaluat(?:e|ion)\b|\bsee (?:me|you|us)\b|\bnext visit\b/g;
/** "Return if there is no better in 3 days" names no day to come back. */
const IF = /\b(?:if|when|unless|once|kung|kapag|pag|sakaling)\b/;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const NUMBERS = ['a', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const SOON = new RegExp(`(?:(after|in|within)(?: about| another)?|^[ ,:-]*(?:up |visit |again |on )*)\\s*(\\d{1,3}|an?|${NUMBERS.slice(1).join('|')}) ?(days?|weeks?|wks?|months?|mos?)\\b`, 'g');
/** Longer than this is more likely a slip. */
const MOST_YEARS = 2;

const day = (year: number, month: number, date: number): string | undefined => {
  const found = new Date(year, month - 1, date, 12);
  return found.getMonth() === month - 1 && found.getDate() === date ? fromLocalDate(found) : undefined;
};
export function later(from: string, count: number, unit: string): string {
  const date = toLocalDate(from);
  if (/^mo/.test(unit)) {
    const end = new Date(date.getFullYear(), date.getMonth() + count + 1, 0, 12);
    return fromLocalDate(new Date(end.getFullYear(), end.getMonth(), Math.min(date.getDate(), end.getDate()), 12));
  }
  date.setDate(date.getDate() + count * (unit.startsWith('w') ? 7 : 1));
  return fromLocalDate(date);
}

/**
 * The days for coming back that notes name, to offer to the doctor and never to take over unasked. "After 2 weeks"
 * counts from the date of the prescription. 1/2/2027 is January here; where it can also be February, both are given.
 */
export function followUpsIn(notes: string, from: string): string[] {
  if (!/^\d{4}-\d\d-\d\d$/.test(from)) return [];
  const [year] = from.split('-').map(Number) as [number];
  const found: string[] = [];
  const years = [0, 1, 2].map((more) => String(year + more).slice(2)).join('|');
  let exact = false;
  const add = (one: string | undefined) => {
    if (!one || one <= from || Number(one.slice(0, 4)) > year + MOST_YEARS) return;
    exact = true;
    if (!found.includes(one)) found.push(one);
  };
  const full = (written: string | undefined) => (written === undefined ? undefined : Number(written) + (written.length === 2 ? 2000 : 0));
  const named = (month: string, date: string, written: string | undefined) => {
    const number = MONTHS.indexOf(month.slice(0, 3)) + 1;
    const own = full(written);
    const one = day(own ?? year, number, Number(date));
    add(own === undefined && one && one <= from ? day(year + 1, number, Number(date)) : one);
  };
  const text = notes.toLowerCase().replace(new RegExp(`\\b(${MONTHS.join('|')}|sept|wks?|mos?)\\.`, 'g'), '$1').replace(/\bf\.? ?\/? ?u\.?p?\b(?=\W)/g, 'ff-up');
  for (const sentence of text.split(/\n|;|\.(?=\s|$)/)) {
    exact = false;
    const [first] = sentence.matchAll(BACK);
    if (!first) continue;
    const rest = sentence.slice(first.index + first[0].length);
    const condition = IF.exec(rest)?.index ?? Infinity;
    const said = rest.slice(0, condition);
    // "On Jan 5, come back" has the day in front.
    const whole = `${sentence.slice(0, first.index)} ${said}`;
    for (const [, month, date, written] of whole.matchAll(new RegExp(`(?<!\\d(?:st|nd|rd|th)?(?: of)? )\\b${MONTH} (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}|${years}))?\\b(?![/-])`, 'g'))) named(month!, date!, written);
    for (const [, date, month, written] of whole.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MONTH}\\b(?:,? (\\d{4}|${years})\\b)?(?! ?\\d{1,2}\\b)`, 'g'))) named(month!, date!, written);
    for (const [, y, m, d] of whole.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g)) add(day(Number(y), Number(m), Number(d)));
    for (const [, a, b, written] of whole.matchAll(/(?<![\d/-])(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})(?![\d/-])/g)) {
      add(day(full(written)!, Number(a), Number(b)));
      add(day(full(written)!, Number(b), Number(a)));
    }
    if (exact) continue;
    for (const { 2: count, 3: unit } of said.matchAll(SOON)) {
      const number = NUMBERS.indexOf(count === 'an' ? 'a' : count!);
      const n = number < 0 ? Number(count) : Math.max(1, number);
      if (n) add(later(from, n, unit!));
    }
  }
  return found.slice(0, 2);
}
