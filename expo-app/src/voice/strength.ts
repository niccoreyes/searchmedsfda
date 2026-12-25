/** Compares a strength as said ("five over one sixty") with one as registered ("5 mg/160 mg"). */
import type { Word } from './words';

export interface Amount {
  value: number;
  /** Missing when only the number was said. */
  unit?: string;
}

const UNITS: Record<string, string> = {};
for (const [unit, names] of Object.entries({
  mg: 'mg mgs milligram milligrams milligramme miligram miligrams miligramo miligramos',
  mcg: 'mcg ug µg microgram micrograms',
  g: 'g gm gram grams',
  ml: 'ml mls cc milliliter milliliters millilitre millilitres mililiter',
  '%': '% percent',
  iu: 'iu unit units',
  meq: 'meq milliequivalent milliequivalents',
})) {
  for (const name of names.split(' ')) UNITS[name] = unit;
}
export const isUnit = (word: string | undefined) => word !== undefined && word in UNITS;
export const isWeight = (word: string | undefined) => isUnit(word) && !['ml', 'iu'].includes(UNITS[word!]!);

/** Weights are compared in milligrams, so that 1 g is 1000 mg. */
function amount(value: number, unit: string | undefined): Amount {
  if (!unit) return { value };
  if (unit === 'g') return { value: value * 1000, unit: 'mg' };
  if (unit === 'mcg') return { value: value / 1000, unit: 'mg' };
  return { value, unit };
}

/** Reads the strength that starts at `from`, if one does. */
export function saidStrength(words: Word[], from: number): { amounts: Amount[]; text: string; used: number } | undefined {
  const amounts: Amount[] = [];
  let text = '';
  let i = from;
  while (amounts.length < 4) {
    const number = words[i]?.number ? words[i]! : undefined;
    const unit = UNITS[words[number ? i + 1 : i]?.text ?? ''];
    // "Per ml" has no number of its own.
    if (!number && !(unit && amounts.length)) break;
    amounts.push(amount(number ? Number(number.text) : 1, unit));
    text += [number?.text, unit === 'ml' ? 'mL' : unit === 'iu' ? 'IU' : unit].filter(Boolean).join(unit === '%' ? '' : ' ');
    i += (number ? 1 : 0) + (unit ? 1 : 0);
    const joined = ['/', 'per', 'over', 'slash'].includes(words[i]?.text ?? '');
    const next = joined ? i + 1 : i;
    const more = joined ? words[next]?.number || isUnit(words[next]?.text) : unit === 'mg' && words[next]?.number && ['mg', 'mcg', 'g'].includes(UNITS[words[next + 1]?.text ?? ''] ?? '');
    if (!more) break;
    text += '/';
    i = next;
  }
  // "5 ml" alone is a dose.
  if (!amounts.length || amounts[0]!.unit === 'ml') return undefined;
  return { amounts, text, used: i - from };
}

const read = new Map<string, Amount[]>();
/** The list has the same few thousand over and over, so each is read once. */
export function listedStrength(text: string): Amount[] {
  let amounts = read.get(text);
  if (!amounts) read.set(text, (amounts = readStrength(text)));
  return amounts;
}

function readStrength(text: string): Amount[] {
  const amounts: Amount[] = [];
  const plain = text.toLowerCase().replace(/\([^)]*\)?/g, ' ').replace(/,(?=\d{3})/g, '');
  for (const [, number, unit] of plain.matchAll(/(?:(\d+(?:\.\d+)?)\s*|(?:per|\/)\s*)(mg|mcg|µg|g|ml|%|iu|units?|meq)?(?![a-z])/g)) {
    if (!number && !unit) continue;
    amounts.push(amount(number ? Number(number) : 1, unit && UNITS[unit]));
  }
  return amounts;
}

const equal = (a: number, b: number) => Math.abs(a - b) < 1e-9 * Math.max(1, a);
/** A bare "50" can also be the 50 mcg of levothyroxine. */
const same = (a: Amount, b: Amount) => (equal(a.value, b.value) && (!a.unit || !b.unit || a.unit === b.unit)) || (!a.unit && b.unit === 'mg' && b.value < 1 && equal(a.value / 1000, b.value));
export const matchesStart = (said: Amount[], listed: Amount[]) => said.length > 0 && said.length <= listed.length && said.every((part, i) => same(part, listed[i]!));
export const strengthKey = (amounts: Amount[]) => amounts.map(({ value, unit }) => `${Number(value.toPrecision(9))}${unit ?? ''}`).join('/');

/** "Fifteen" and "fifty" sound alike. */
export function soundsLikeAmount([first, ...rest]: Amount[]): Amount[] | undefined {
  const value = first?.value ?? 0;
  const other = value >= 13 && value <= 19 ? (value - 10) * 10 : value >= 30 && value <= 90 && value % 10 === 0 ? value / 10 + 10 : undefined;
  return other === undefined ? undefined : [{ ...first, value: other }, ...rest];
}
