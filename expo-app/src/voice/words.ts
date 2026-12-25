/** Splits what was said into words, with numbers written as digits. */
import { isWeight } from './strength';

export interface Word {
  text: string;
  /** Position in everything said. Never changes when more is said after it. */
  at: number;
  number?: true;
  /** A number as it was heard, since it can be part of a name: "met four min". */
  spelled?: string;
  /** A pause, a full stop or a new line. */
  pause?: true;
}

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
/** Numbers that can be part of a name as it is written down. */
export const SMALL = ONES.slice(0, 11);
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');

const spoken = (word: string | undefined): number | undefined => {
  if (word === undefined) return undefined;
  const one = ONES.indexOf(word);
  if (one >= 0) return one;
  const ten = TENS.indexOf(word);
  return ten >= 0 ? (ten + 2) * 10 : undefined;
};

/** "Fifty one tablet" is 50 and one tablet, "five hundred three times" is 500 and three times. */
const counts = (words: string[], at: number) => {
  const next = words[at + 1] ?? '';
  return (spoken(words[at]) ?? 10) < 10 && (/^(times|puffs?|drops?|sprays?)$/.test(next) || (spoken(words[at]) === 1 ? /^(tab|tablet|cap|capsule|sachet|nebule|lozenge|suppository|teaspoon|tablespoon)$/ : /^(teaspoons|tablespoons)$/).test(next));
};

/** Reads "five hundred", "one twenty five" and "two point five". */
function spokenNumber(words: string[], from: number): { text: string; used: number } | undefined {
  let value = spoken(words[from]);
  if (value === undefined) return undefined;
  let i = from + 1;
  const small = () => {
    const next = spoken(words[i]);
    if (next === undefined || next === 0 || counts(words, i)) return undefined;
    i++;
    const unit = next >= 20 && !counts(words, i) ? spoken(words[i]) : undefined;
    if (unit === undefined || unit === 0 || unit > 9) return next;
    i++;
    return next + unit;
  };
  if (value >= 20) {
    const unit = spoken(words[i]);
    if (unit && unit < 10 && !counts(words, i)) (value += unit), i++;
  }
  if (words[i] === 'hundred') {
    i++;
    value *= 100;
    const and = words[i] === 'and' && spoken(words[i + 1]) !== undefined;
    if (and) i++;
    value += small() ?? 0;
  } else if (value > 0 && value < 10 && (spoken(words[i]) ?? 0) >= 10) {
    // "Eight seventy five" is 875.
    value = value * 100 + small()!;
  }
  if (words[i] === 'thousand') {
    i++;
    value *= 1000;
    if (spoken(words[i]) !== undefined) {
      const rest = spokenNumber(words, i)!;
      value += Number(rest.text);
      i += rest.used;
    }
  }
  let text = String(value);
  if (words[i] === 'point' && spoken(words[i + 1]) !== undefined) {
    i++;
    text += '.';
    for (let digit = spoken(words[i]); digit !== undefined && digit < 10; digit = spoken(words[++i])) text += digit;
    if (text.endsWith('.')) text += spokenNumber(words, i)?.text ?? '0';
  }
  return { text, used: i - from };
}

const FILIPINO: Record<string, number> = { kinyentos: 500, kinientos: 500, quinientos: 500 };
const count = (names: string, by: number, from: number) =>
  names.split('|').forEach((same, i) => same.split(' ').forEach((name) => (FILIPINO[name] = (from + i) * by)));
count('isa uno|dalawa dos|tatlo tres|apat kwatro cuatro|lima singko cinco|anim sais seis|pito syete siete|walo otso ocho|siyam nwebe nueve|sampu diyes dies diez|onse|dose|trese|katorse|kinse quince', 1, 1);
count('dalawampu bente beinte beynte veinte|tatlumpu trenta treinta|apatnapu kwarenta cuarenta|limampu singkwenta sinkwenta cincuenta|animnapu sisenta sesenta|pitumpu sitenta setenta|walumpu otsenta ochenta|siyamnapu nobenta noventa', 10, 2);
const HUNDRED = /^([dr]aang?|siyentos?|sento|cientos?)$/;

/** Reads "limang daang" and "siyento bente" before a weight. Elsewhere they are left as they were said. */
function filipinoNumber(words: string[], from: number): { text: string; used: number } | undefined {
  let thousands = 0;
  let value = 0;
  let i = from;
  for (; i < words.length; i++) {
    const word = words[i]!;
    const plain = word in FILIPINO ? word : word.replace(/(ng|'t)$/, '');
    if (HUNDRED.test(word)) value = (value || 1) * 100;
    else if (/^(libo|mil)$/.test(plain)) {
      thousands += (value || 1) * 1000;
      value = 0;
    } else if (plain in FILIPINO) value += FILIPINO[plain]!;
    else if (i === from || !/^(na|at|y)$/.test(word)) break;
  }
  return i > from && isWeight(words[i]) ? { text: String(thousands + value), used: i - from } : undefined;
}

/** Sounds made while thinking. */
const HESITATION = /^(uh+|uhm+|um+|erm*|hmm+|ano)$/;

export function wordsOf(said: string): Word[] {
  const raw = said
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/(\d)\s*(?:-|–)\s*(?=\d)/g, '$1 to ')
    .replace(/\b(\d+) point (?=\d)/g, '$1.')
    // Names shortened in a row, which are registered in full.
    .replace(/\b(alumini?um) (?:and |plus )?magnesium hydroxide\b/g, '$1 hydroxide magnesium hydroxide')
    .replace(/\bvitamins? b ?\d+(?:,? (?:and )?b ?\d+)+\b/g, (all) => all.match(/\d+/g)!.map((number) => `vitamin b${number}`).join(' '))
    .replace(/\b(q\d+h)\b|(\d)(?=[a-z%µ])/g, (_, kept?: string, digit?: string) => kept ?? `${digit} `)
    .replace(/\b(m|em) (g|gee)\b/g, 'mg')
    .replace(/\b(m c|mc|em see) (g|gee)\b/g, 'mcg')
    .replace(/\b(milli|micro) (?=grams?\b)/g, '$1')
    .replace(/#\s*(?=\d)/g, ' quantity ')
    .replace(/[/%]/g, ' $& ')
    .replace(/\.(?=\s|$)|[\n;!?]/g, ' | ')
    .replace(/[,:()"]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const words: Word[] = [];
  for (let at = 0; at < raw.length; ) {
    const text = raw[at]!;
    if (text === '|') words.push({ text, at: at++, pause: true });
    else if (/^\d+(\.\d+)?$/.test(text)) words.push({ text, at: at++, number: true });
    else if (HESITATION.test(text)) at++;
    else {
      const number = spokenNumber(raw, at) ?? filipinoNumber(raw, at);
      words.push(number ? { text: number.text, at, number: true, spelled: raw.slice(at, at + number.used).join(' ') } : { text, at });
      at += number?.used ?? 1;
    }
  }
  return words;
}
