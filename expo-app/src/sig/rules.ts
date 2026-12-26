/**
 * Shorthand that follows a pattern, such as "q4-6h", "3x/day", "bid pc prn" and "x 7/7". What the rules
 * read is listed in `sig-shorthand/combinations.tsv`, and a test reads all of it.
 */
export interface Ruled {
  kind: 'frequency' | 'duration';
  label: string;
  /** For "od": what follows it, since "od" can also be the right eye. */
  od?: string;
  /** "5/7" alone can be a date or a fraction as well. */
  bare?: boolean;
}

const UNITS: [unit: string, spellings: string][] = [
  ['minute', 'mins?|minutes?'],
  ['hour', 'h|hrs?|hourly|hours?|°'],
  ['day', 'd|days?'],
  ['week', 'w|wks?|weeks?'],
  ['month', 'mos?|mth|months?'],
];
const unitOf = (text: string) => UNITS.find(([, spellings]) => new RegExp(`^(?:${spellings})$`).test(text))?.[0];
const ANY = UNITS.map(([, spellings]) => spellings).join('|');
const many = (count: number, unit: string) => (count === 1 ? unit : `${count} ${unit}s`);

const EVERY = new RegExp(`^(?:q|every) ?(\\d{1,2})(?:(?:-| ?– ?| to |-to-| - )(\\d{1,2}))? ?(${ANY})$`);
const HOURLY = /^(?:(?:q|every) ?)?(\d{1,2})(?:(?:-| ?– ?| to )(\d{1,2}))?[ -]?(?:hrly|hourly|hly)$/;
const TIMES_LY = /^(?:([1-6]) ?[x×]|(once|twice|thrice)) ?(daily|dly|weekly|wkly)$/;
const TIMES = /^([1-6]) ?[x×] ?(?:\/|a|per) ?(d|day|w|wk|week|mo|month)$/;
const TIMES_WORDS = ['', 'once', 'twice', 'three times', 'four times', 'five times', 'six times'];
const LENGTH = /^(x ?|× ?|for )?(\d{1,2})(?: ?(d|days?|w|wks?|weeks?|mos?|months?)|(\/7|\/52|\/12))$/;
const FRACTION: Record<string, string> = { '/7': 'day', '/52': 'week', '/12': 'month' };
const MOST: Record<string, number> = { day: 31, week: 12, month: 12 };

const OFTEN: Record<string, string> = { od: 'once a day', qd: 'once a day', bid: 'twice a day', bd: 'twice a day', tid: 'three times a day', tds: 'three times a day', qid: 'four times a day', qds: 'four times a day' };
const WHEN: Record<string, string> = { ac: 'before meals', pc: 'after meals', achs: 'before meals and at bedtime', pchs: 'after meals and at bedtime', prn: 'as needed' };
/** Only with once a day. */
const ONE_MOMENT: Record<string, string> = { hs: 'at bedtime', am: 'in the morning', pm: 'in the evening' };
const JOINED = /^(od|qd|bid|bd|tid|tds|qid|qds)(?:, | |-|\/)?(achs|pchs|ac|pc|hs|am|pm|prn)( prn)?$/;
const EVERY_AS_NEEDED = /^(q ?\d{1,2}(?:-\d{1,2})? ?h)(?:, | |-|\/)?prn$/;

/** `text` in lower case, with single spaces. */
export function readRule(text: string): Ruled | undefined {
  const needed = EVERY_AS_NEEDED.exec(text);
  if (needed) {
    const every = readRule(needed[1]!);
    return every && { ...every, label: `${every.label} as needed` };
  }
  const every = EVERY.exec(text);
  if (every) {
    const [, low, high, unit] = every;
    const [a, b, name] = [Number(low), Number(high), unitOf(unit!)!];
    // "q6-4h" and "q2-12h" are more likely slips.
    if (!a || (high && !(a < b && b <= 2 * a))) return undefined;
    return { kind: 'frequency', label: high ? `every ${a} to ${b} ${name}s` : `every ${many(a, name)}` };
  }
  // "4 hrly" is "q4h".
  const hourly = HOURLY.exec(text);
  if (hourly) return readRule(`q${hourly[1]}${hourly[2] ? `-${hourly[2]}` : ''}h`);
  const often = TIMES_LY.exec(text);
  if (often) return { kind: 'frequency', label: `${often[1] ? TIMES_WORDS[Number(often[1])] : often[2] === 'thrice' ? 'three times' : often[2]} a ${often[3]!.startsWith('d') ? 'day' : 'week'}` };
  const times = TIMES.exec(text);
  if (times) return { kind: 'frequency', label: `${TIMES_WORDS[Number(times[1])]} a ${unitOf(times[2]!)}` };
  const joined = JOINED.exec(text);
  if (joined) {
    const [, given, when, prn] = joined as unknown as [string, string, string, string | undefined];
    const moment = WHEN[when] ?? (OFTEN[given] === 'once a day' ? ONE_MOMENT[when] : undefined);
    if (!moment || (when === 'prn' && prn)) return undefined;
    const rest = moment + (prn ? ' as needed' : '');
    return { kind: 'frequency', label: `${OFTEN[given]} ${rest}`, ...(given === 'od' && { od: rest }) };
  }
  const length = LENGTH.exec(text);
  if (length) {
    const [, lead, digits, unit, fraction] = length;
    const count = Number(digits);
    const name = unit ? unitOf(unit)! : FRACTION[fraction!]!;
    // "30 days" alone may be a pack.
    if (!count || count > MOST[name]! || (!lead && !fraction)) return undefined;
    return { kind: 'duration', label: `for ${count} ${name}${count === 1 ? '' : 's'}`, ...(!lead && { bare: true }) };
  }
  return undefined;
}
