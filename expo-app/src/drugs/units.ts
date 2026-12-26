/** Amounts written one way, so that "500 mg" and "500mg" are the same word. */

const SAME: Record<string, string> = { ug: 'mcg', µg: 'mcg', μg: 'mcg', gm: 'g', cc: 'ml', 'i.u.': 'iu', 'i.u': 'iu' };
const UNIT = /(\d)[ \t]*(mg|mcg|ug|µg|μg|gm?|ml|cc|%|iu|i\.u\.?|meq)(?![a-z])/g;
const THOUSANDS = /(\d),(?=\d{3}(?!\d))/g;
/** "250 mg / 5 mL", but not the line between two names. */
const SLASH = /([\d%lgu])[ \t]*\/[ \t]*(?=\d)/g;

/** Lower case, with each number and its unit as one word. Keeps the lines of a list. */
export const joinUnits = (text: string) =>
  text.toLowerCase().replace(THOUSANDS, '$1').replace(UNIT, (_, digit: string, unit: string) => digit + (SAME[unit] ?? unit)).replace(SLASH, '$1/');

/** Marks that keyboards put around a word, as in "losartan, " or "losartan. ". */
const MARKS = /^[,;:"'“”‘’]+(?=.)|(?<=.)[.,;:"'“”‘’]+$/g;

/** The number in "MgSO4" is not a strength. */
const SALT_OR_STRENGTH = /\b(mgso4|nahco3|caco3|feso4)\b|([a-z]{4})-?(?=\d)/gi;
/** "Losartan/HCTZ" is two names. The list may have them in the other order. */
const BETWEEN_NAMES = /(?<=[a-z]{3})\s*[+/&]\s*(?=[a-z]{3})/gi;

/** The words that are searched for. "losartan50" and "losartan-50" are a name and its strength. */
export function termsOf(query: string): string[] {
  const spaced = query
    .replace(/\bhrze\b/gi, 'rifampicin isoniazid pyrazinamide ethambutol')
    .replace(SALT_OR_STRENGTH, (_, salt?: string, name?: string) => salt ?? `${name} `)
    .replace(BETWEEN_NAMES, ' ');
  const words = joinUnits(spaced).split(/\s+/).map((word) => word.replace(MARKS, '')).filter(Boolean);
  const names = words.filter((word) => !/^[+/&]$/.test(word));
  return [...new Set(names.length ? names : words)];
}

const digit = (text: string, at: number) => text.charCodeAt(at) >= 48 && text.charCodeAt(at) <= 57;

/** Whether the numbers at the ends of a term found at `at` are whole ones there: 50 is not in 500, 150 or 2.50. */
export function wholeNumbers(text: string, at: number, term: string): boolean {
  if (digit(term, 0) && (digit(text, at - 1) || (text[at - 1] === '.' && digit(text, at - 2)))) return false;
  const end = at + term.length;
  return !(digit(term, term.length - 1) && digit(term, 0) && (digit(text, end) || (/[.,]/.test(text[end] ?? '') && digit(text, end + 1))));
}

/** The parts of an amount such as "250mg/5ml" or "50". Nothing for a word. */
export const amountsOf = (term: string) => (/^\d[\d.]*(?:mg|mcg|g|ml|%|iu|meq)?(?:\/(?:\d[\d.]*)?(?:mg|mcg|g|ml|%|iu|meq)?)*$/.test(term) ? term.split('/').filter(Boolean) : undefined);
