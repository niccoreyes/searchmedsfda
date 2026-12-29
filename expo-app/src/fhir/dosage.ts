import type { Dosage, Duration, Quantity, TimingRepeat } from 'fhir/r4';

import { dosesPerDay, plain, readOne, type Part } from '../sig/quantity';
import { readMedicine, readSig, write } from '../sig/sig';

const UCUM = 'http://unitsofmeasure.org';
const CODES: Record<string, string> = { mL: 'mL', mg: 'mg', g: 'g', mcg: 'ug' };
const MASSES: [RegExp, string][] = [[/^(?:mg|milli)/, 'mg'], [/^(?:mcg|µg|ug|micro)/, 'mcg'], [/^g/, 'g'], [/^iu/, 'IU'], [/^unit/, 'units']];

/**
 * The directions as data, of what the reader understands without a doubt, always beside the words. Every word has to be
 * known, and there must be one dose with one rhythm; if not, there are only the words.
 */
export function dosageOf(sig: string, generic: string, form: string): Dosage | undefined {
  if (!sig.trim()) return undefined;
  const text = { text: sig };
  const { choices, text: full } = write(readSig(sig, readMedicine(generic, form)), sig);
  if (choices.length) return text;
  return { ...dosageFrom(full ?? sig, readOne(full ?? sig, form)), ...text };
}

/**
 * What directions with other words in them seem to say, in words that `dosageOf` reads in full. The doctor is asked whether
 * it is meant. Nothing where they are data already, or where a word may change the dose.
 */
export function meaningOf(sig: string, generic: string, form: string): string | undefined {
  if (!sig.trim()) return undefined;
  const { choices, text: full } = write(readSig(sig, readMedicine(generic, form)), sig);
  if (choices.length || hasData(dosageOf(sig, generic, form))) return undefined;
  const dosage = dosageFrom(full ?? sig, readOne(full ?? sig, form, true));
  if (!dosage?.timing || (!dosage.doseAndRate && !APPLIED.test(sig))) return undefined;
  const words = dosageInWords(dosage);
  // Only what comes back as it was.
  return dosageInWords(dosageOf(words, generic, form) ?? {}) === words ? words : undefined;
}

/** Without an amount, how often is only about the medicine if it is put on. */
const APPLIED = /^\W*(?:please )?(?:apply|appl|aaa|rub|dab|spread|pahid|ipahid|thin)\b/i;

export const hasData = (dosage: Dosage | undefined): boolean => Object.keys(dosage ?? {}).some((name) => name !== 'text');

/** The directions as data: by themselves, or as the doctor confirmed them. The words always stay as written. */
export function dosageFor({ sig, meant, generic, form }: { sig: string; meant?: string; generic: string; form: string }): Dosage | undefined {
  const own = dosageOf(sig, generic, form);
  return meant && own && !hasData(own) ? { ...dosageOf(meant, generic, form), ...own } : own;
}

function dosageFrom(words: string, part: Part | undefined): Dosage | undefined {
  // "At most 4 a day" does not say four of what.
  if (!part || (part.most && (!part.most.unit || part.most.unit !== part.dose?.unit))) return undefined;
  const dose = doseOf(part);
  if (part.dose && !dose) return undefined;
  const repeat = repeatOf(part);
  if (repeat === null) return undefined;
  const place = plain(words);
  const route = ROUTES.find(([said]) => said.test(place))?.[1];
  const site = SITE.exec(place)?.[1];
  return {
    ...(repeat && { timing: { repeat } }),
    ...(part.asNeeded && { asNeededBoolean: true }),
    ...(site && { site: { text: site } }),
    ...(route && { route: { text: route } }),
    ...(dose && { doseAndRate: [dose] }),
    ...(part.most && { maxDosePerPeriod: { numerator: amount(part.most.count, unitOf(part)!), denominator: { value: 1, unit: 'day', system: UCUM, code: 'd' } } }),
  };
}

const ROUTES: [RegExp, string][] = [
  [/\b(?:by mouth|orally|per orem)\b/, 'Oral'],
  [/\b(?:rectally|by rectum|per rectum)\b/, 'Rectal'],
  [/\bvaginally\b/, 'Vaginal'],
  [/\b(?:sublingually|under the tongue)\b/, 'Sublingual'],
  [/\bbuccally\b/, 'Buccal'],
  [/\btopically\b/, 'Topical'],
  [/\bsubcutaneously\b/, 'Subcutaneous'],
  [/\bintramuscularly\b/, 'Intramuscular'],
  [/\bintravenously\b/, 'Intravenous'],
  [/\bby inhalation\b/, 'Inhalation'],
];
const SITE = /\b((?:both|each|left|right|affected|operated) (?:eyes?|ears?|nostrils?)|affected area)\b/;

function unitOf({ dose }: Part): string | undefined {
  if (!dose) return undefined;
  return dose.unit === 'unit' ? MASSES.find(([said]) => said.test(dose.mass ?? ''))?.[1] : dose.unit;
}
const amount = (value: number, unit: string): Quantity => ({ value, unit, ...(CODES[unit] && { system: UCUM, code: CODES[unit] }) });

function doseOf(part: Part): NonNullable<Dosage['doseAndRate']>[number] | undefined {
  const unit = unitOf(part);
  if (!part.dose || !unit) return undefined;
  const [low, high] = part.dose.amount;
  // A third of a tablet has no exact number.
  if (![low, high].every((value) => value > 0 && Number.isInteger(value * 1000)) || low > high) return undefined;
  return low === high ? { doseQuantity: amount(low, unit) } : { doseRange: { low: amount(low, unit), high: amount(high, unit) } };
}

const lasting = (value: number, unit: 'day' | 'week' | 'month'): Duration => ({ value, unit: value === 1 ? unit : `${unit}s`, system: UCUM, code: { day: 'd', week: 'wk', month: 'mo' }[unit] });

/** `null` when the times do not agree with each other. Nothing when none are said, or they do not say how often. */
function repeatOf(part: Part): TimingRepeat | null | undefined {
  const { perDay, hours, moments, every, perWeek, daysAWeek, perMonth, everyMonths, duration, once, upTo, weekdays } = part;
  const timed = Boolean(perDay || moments.length || every || perWeek || daysAWeek || perMonth || everyMonths);
  const when = whenOf(part);
  // Food by itself is no moment.
  if (part.said?.some(({ side, time }) => !side && /^(?:food|eating)$/.test(time))) return null;
  if (once) return timed || duration ? null : { count: 1 };
  if (!timed) return duration ? null : undefined;
  // "For 3 days every week" is no length of the whole.
  if (duration?.unit === 'day' && (perWeek || daysAWeek || perMonth || everyMonths || (every ?? 1) > duration.count[0])) return null;
  if ([every, perWeek ?? daysAWeek, perMonth, everyMonths].filter((one) => one !== undefined).length > 1) return null;
  if (perDay && (every || perWeek || perMonth || everyMonths)) return null;
  const often = dosesPerDay(part);
  // "Before meals" does not say how many meals.
  if (when === null || part.shifted) return null;
  if (!often && !when) return undefined;
  if (!often && (perDay || every || perWeek || daysAWeek || perMonth || everyMonths)) return null;
  const rhythm = often ? howOften() : when;
  if (!rhythm) return null;
  if (often && when) Object.assign(rhythm, when);
  if (!duration) return rhythm;
  const [low, high] = duration.count;
  if (low > high) return null;
  if (duration.unit === 'dose') return low === high && !upTo ? { ...rhythm, count: low } : null;
  const { unit } = duration;
  if (upTo) return { ...rhythm, boundsRange: { high: lasting(high, unit) } };
  return { ...rhythm, ...(low === high ? { boundsDuration: lasting(low, unit) } : { boundsRange: { low: lasting(low, unit), high: lasting(high, unit) } }) };

  function howOften(): TimingRepeat | undefined {
    const [least, most] = often!;
    if (hours && !(hours[0] > 0 && hours[0] <= hours[1])) return undefined;
    if (hours) return { frequency: 1, period: hours[0], ...(hours[1] !== hours[0] && { periodMax: hours[1] }), periodUnit: 'h' };
    if (![least, most].every((n) => Number.isInteger(n) && n > 0) || least > most) return undefined;
    if (![perWeek, perMonth, everyMonths].every((n) => n === undefined || (Number.isInteger(n) && n > 0))) return undefined;
    const single = least === 1 && most === 1;
    if (perMonth || everyMonths) return single ? { frequency: perMonth ?? 1, period: everyMonths ?? 1, periodUnit: 'mo' } : undefined;
    // The days say more than how many they are.
    if (weekdays) return !perWeek || (single && perWeek === weekdays.length) ? { frequency: least, ...(most !== least && { frequencyMax: most }), period: 1, periodUnit: 'd', dayOfWeek: weekdays } : undefined;
    if (perWeek || daysAWeek) return single && (!perWeek || !daysAWeek || perWeek === daysAWeek) ? { frequency: perWeek ?? daysAWeek!, period: 1, periodUnit: 'wk' } : undefined;
    return { frequency: least, ...(most !== least && { frequencyMax: most }), period: every ?? 1, periodUnit: 'd' };
  }
}

const BY: Record<string, string> = { Oral: 'by mouth', Rectal: 'rectally', Vaginal: 'vaginally', Sublingual: 'sublingually', Buccal: 'buccally', Topical: 'topically', Subcutaneous: 'subcutaneously', Intramuscular: 'intramuscularly', Intravenous: 'intravenously', Inhalation: 'by inhalation' };
const AT: Record<string, [none: string | undefined, before?: string, after?: string, together?: string]> = {
  meal: ['C', 'AC', 'PC', 'C'],
  breakfast: ['CM', 'ACM', 'PCM', 'CM'],
  lunch: ['CD', 'ACD', 'PCD', 'CD'],
  dinner: ['CV', 'ACV', 'PCV', 'CV'],
  morning: ['MORN'],
  noon: ['NOON'],
  afternoon: ['AFT'],
  evening: ['EVE'],
  night: ['NIGHT'],
  bedtime: ['HS', 'HS'],
};
const SAME: [RegExp, string][] = [[/^(?:meals?|food|eating)$/, 'meal'], [/^lunch/, 'lunch'], [/^(?:dinner|supper|evening meal)$/, 'dinner'], [/^(?:noon|midday)$/, 'noon'], [/^night/, 'night'], [/bed|sleep/, 'bedtime']];
/** The moments of the day in the codes of FHIR. `null` if there is none for one of them. */
function whenOf({ said, moments }: Part): Pick<TimingRepeat, 'when' | 'offset'> | null | undefined {
  if (!said || !moments.length) return undefined;
  const all = said.map(({ side, time }) => {
    const codes = AT[SAME.find(([words]) => words.test(time))?.[1] ?? time];
    return codes?.[side === 'before' ? 1 : side === 'after' ? 2 : side === 'with' ? 3 : 0];
  });
  // "Every night at bedtime" is one moment.
  const codes = all.includes('HS') ? all.filter((code) => code !== 'NIGHT') : all;
  const offsets = [...new Set(said.map(({ offset }) => offset))];
  if (codes.some((code) => !code) || offsets.length > 1) return null;
  const offset = offsets[0] === undefined ? undefined : Number(offsets[0]);
  // How long before is only for before and after.
  if (offset !== undefined && (!Number.isInteger(offset) || codes.some((code) => !/^[AP]C/.test(code!)))) return null;
  return { when: [...new Set(codes)] as TimingRepeat['when'], ...(offset && { offset }) };
}
const WHEN: Record<string, string> = {
  C: 'with meals', AC: 'before meals', PC: 'after meals', CM: 'with breakfast', ACM: 'before breakfast', PCM: 'after breakfast', CD: 'with lunch', ACD: 'before lunch', PCD: 'after lunch',
  CV: 'with dinner', ACV: 'before dinner', PCV: 'after dinner', MORN: 'in the morning', NOON: 'at noon', AFT: 'in the afternoon', EVE: 'in the evening', NIGHT: 'at night', HS: 'at bedtime',
};
const WEEKDAYS: Record<string, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
const listed = (all: string[]) => (all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all.join(''));

const UNITS: Record<string, string> = { h: 'hour', d: 'day', wk: 'week', mo: 'month' };
const many = (n: number, one: string) => `${n} ${one}${n === 1 || /^(?:mL|mg|g|mcg|IU|units)$/.test(one) || one.endsWith('s') ? '' : one === 'patch' ? 'es' : 's'}`.replace(/ suppositorys$/, ' suppositories');
const said = (low?: Quantity, high?: Quantity) => (high && low && high.value !== low.value ? `${low.value} to ${many(high.value!, high.unit!)}` : high || low ? many((high ?? low)!.value!, (high ?? low)!.unit!) : '');

/** The data of a dosage in words, so that what goes beside the directions is seen too. */
export function dosageInWords({ timing, asNeededBoolean, site, route, doseAndRate, maxDosePerPeriod }: Dosage): string {
  const { count, frequency, frequencyMax, period = 1, periodMax, periodUnit = '', boundsDuration, boundsRange, when, offset, dayOfWeek } = timing?.repeat ?? {};
  const { doseQuantity, doseRange } = doseAndRate?.[0] ?? {};
  const unit = UNITS[periodUnit]!;
  const often = frequencyMax ? `${frequency} to ${frequencyMax} times` : frequency === 1 ? 'once' : frequency === 2 ? 'twice' : `${frequency} times`;
  const spaced = periodMax ? `every ${period} to ${periodMax} ${unit}s` : `every ${period} ${unit}s`;
  return [
    doseQuantity || doseRange ? said(doseQuantity ?? doseRange?.low, doseRange?.high) : '',
    frequency && !(dayOfWeek && frequency === 1 && !frequencyMax) && (periodUnit === 'h' ? (period === 1 && !periodMax ? 'every hour' : spaced) : period === 1 ? `${often} a ${unit}` : frequency === 1 && !frequencyMax ? spaced : `${often} ${spaced}`),
    dayOfWeek && `on ${listed(dayOfWeek.map((day) => WEEKDAYS[day]!))}`,
    when && `${offset ? (offset % 60 ? `${offset} minutes ` : many(offset / 60, 'hour') + ' ') : ''}${frequency && when.length > (frequencyMax ?? frequency) ? when.map((code) => WHEN[code]!).join(' ') : listed(when.map((code) => WHEN[code]!))}`,
    count && (frequency || when ? `for ${count} doses` : 'as a single dose'),
    boundsDuration && `for ${boundsDuration.value} ${boundsDuration.unit}`,
    boundsRange && `for ${boundsRange.low ? `${boundsRange.low.value} to ` : 'up to '}${boundsRange.high!.value} ${boundsRange.high!.unit}`,
    asNeededBoolean && 'as needed',
    maxDosePerPeriod && `at most ${said(maxDosePerPeriod.numerator)} a day`,
    route?.text && (BY[route.text] ?? route.text.toLowerCase()),
    site?.text && (/^affected area/.test(site.text) ? `on the ${site.text}` : `in the ${site.text}`.replace('the both', 'both').replace('the each', 'each')),
  ].filter(Boolean).join(', ');
}
