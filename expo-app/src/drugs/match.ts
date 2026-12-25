/** How well a name fits what was typed. Lower is better. */
export const FIT = {
  /** One ingredient that starts with the word, or a brand that is the word. */
  plain: 1,
  brand: 2,
  firstOfSeveral: 3,
  otherOfSeveral: 4,
  /** The word starts here, but no ingredient does, as in "sodium valproate". */
  word: 5,
  /** Only the letters are there, as in "esomeprazole" for "omeprazole". */
  letters: 6,
  /** Found by its class, form or maker. */
  none: 7,
} as const;
export const FITS = 8;

const LETTER = /[a-z0-9\u00b5-\u024f]/;
/** What may stand before the first ingredient: marks, and amounts as in "0.9% sodium chloride". */
const LEAD = /^(?:[\s.:;"'([\]]|\d[\d.]*(?:%|mg|mcg|g|ml)?(?=\s))*/;

/** "Carnitine" is as good a start as "L-carnitine", and "tocopherol" as "d-alpha tocopherol". */
const TWIN = /^(?:dl|d|l)-(?:alpha[- ])?/;

/** One ingredient, with nothing before it or in brackets. */
const SIMPLE = /^[a-z](?:(?! and )[^+/&;,()])*$/;

/** Where the ingredients of a name start. Brackets hold salts and synonyms, not more ingredients. */
export function ingredientStarts(name: string): number[] {
  if (SIMPLE.test(name)) return [0];
  const starts: number[] = [];
  let depth = 0;
  let from = 0;
  const add = (to: number) => {
    const at = from + LEAD.exec(name.slice(from, to))![0].length;
    if (/[a-z]/.test(name.slice(at, to))) starts.push(at);
  };
  for (let i = 0; i < name.length; i++) {
    const mark = name[i]!;
    if (mark === '(') depth++;
    else if (mark === ')') depth = Math.max(0, depth - 1);
    else {
      const long = mark === ' ' && name.startsWith(' and ', i) ? 5 : 1;
      const splits = mark === '+' || (depth === 0 && (long > 1 || mark === '/' || mark === '&' || mark === ';' || (mark === ',' && !/\d/.test(name[i + 1] ?? ''))));
      if (!splits) continue;
      add(i);
      from = i + long;
    }
  }
  add(name.length);
  return starts;
}

/** How well a word fits when it is found at each place of the generic names, one per line. */
export function genericFits(text: string): Uint8Array {
  const fits = wordFits(text);
  let line = 0;
  for (const name of text.split('\n')) {
    ingredientStarts(name).forEach((at, i, all) => {
      const fit = all.length === 1 ? FIT.plain : i ? FIT.otherOfSeveral : FIT.firstOfSeveral;
      fits[line + at] = fit;
      const mark = TWIN.exec(name.slice(at, at + 10));
      if (mark) fits[line + at + mark[0].length] = fit;
    });
    line += name.length + 1;
  }
  return fits;
}

/** The same for brands. That a brand is the whole word is seen when it is found. */
export function brandFits(text: string): Uint8Array {
  const fits = wordFits(text);
  let line = 0;
  for (const name of text.split('\n')) {
    if (name !== 'none') fits[line] = FIT.brand;
    line += name.length + 1;
  }
  return fits;
}

function wordFits(text: string): Uint8Array {
  const fits = new Uint8Array(text.length + 1).fill(FIT.letters);
  let before = false;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const letter = (code >= 97 && code <= 122) || (code >= 48 && code <= 57) || (code > 127 && LETTER.test(text[i]!));
    if (letter && !before) fits[i] = FIT.word;
    before = letter;
  }
  return fits;
}

/** 0 when a strength is just what was typed, 1 when it starts with it, 2 otherwise. */
export function strengthFit(strength: string, typed: string[]): number {
  const amounts = strength.replace(/\([^)]*\)?/g, ' ').match(/\d[\d.]*[a-z%]*|\/ *[a-z]+/g)?.map((part) => part.replace(/^\/ */, '')) ?? [];
  if (!typed.every((part, i) => amounts[i] === part || (/\d$/.test(part) && amounts[i]?.replace(/[a-z%]+$/, '') === part))) return 2;
  return amounts.length === typed.length ? 0 : 1;
}

function letterSet(word: string): number {
  let set = 0;
  for (let i = 0; i < word.length; i++) set |= 1 << (word.charCodeAt(i) & 31);
  return set;
}

/** Letters added, left out, changed or swapped between two words, counted up to `most`. */
export function lettersApart(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  // Quick to rule out: each change adds or takes away at most two kinds of letters.
  let kinds = letterSet(a) ^ letterSet(b);
  for (let i = 0; kinds; kinds &= kinds - 1) if (++i > most * 2) return most + 1;
  let two: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let best = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, two[j - 2]! + 1);
      row.push(best);
    }
    if (Math.min(...row) > most) return most + 1;
    two = last;
    last = row;
  }
  return last[b.length]!;
}
