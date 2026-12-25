/** Splits what was said into words, with numbers written as digits. */

export interface Word {
  text: string;
  /** Position in everything said. Never changes when more is said after it. */
  at: number;
  number?: true;
  /** A pause, a full stop or a new line. */
  pause?: true;
}

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');

const spoken = (word: string | undefined): number | undefined => {
  if (word === undefined) return undefined;
  const one = ONES.indexOf(word);
  if (one >= 0) return one;
  const ten = TENS.indexOf(word);
  return ten >= 0 ? (ten + 2) * 10 : undefined;
};

/** Reads "five hundred", "one twenty five" and "two point five". */
function spokenNumber(words: string[], from: number): { text: string; used: number } | undefined {
  let value = spoken(words[from]);
  if (value === undefined) return undefined;
  let i = from + 1;
  const small = () => {
    const next = spoken(words[i]);
    if (next === undefined || next === 0) return undefined;
    i++;
    const unit = next >= 20 ? spoken(words[i]) : undefined;
    if (unit === undefined || unit === 0 || unit > 9) return next;
    i++;
    return next + unit;
  };
  if (value >= 20) {
    const unit = spoken(words[i]);
    if (unit && unit < 10) (value += unit), i++;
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

export function wordsOf(said: string): Word[] {
  const raw = said
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/(\d)\s*(?:-|–)\s*(?=\d)/g, '$1 to ')
    .replace(/(\d)(?=[a-z%µ])/g, '$1 ')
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
    else {
      const number = spokenNumber(raw, at);
      words.push(number ? { text: number.text, at, number: true } : { text, at });
      at += number?.used ?? 1;
    }
  }
  return words;
}
