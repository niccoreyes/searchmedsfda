import { otherNamesOf } from '../drugs/synonyms';
import { termsOf, wholeNumbers } from '../drugs/units';

export interface Part {
  text: string;
  match: boolean;
}

/** "500mg" as it may be written: "500 mg", "1,000 mg". */
const amount = (word: string) =>
  new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/(\d)(?=\d)/g, '$1,?').replace(/(\d)(?=[a-z%])/g, '$1\\s*').replace(/\//g, '\\s*/\\s*'), 'g');

/** Splits `text` where any word of `query` occurs. Overlapping matches become one. */
export function highlightParts(text: string, query: string): Part[] {
  const lower = text.toLowerCase();
  // Some letters change length in lower case, which would shift every later position.
  if (lower.length !== text.length) return [{ text, match: false }];
  const hit = new Uint8Array(text.length);
  const terms = termsOf(query);
  for (const word of [...terms, ...otherNamesOf(terms).flat()]) {
    if (/^\d/.test(word)) {
      for (const { index, 0: found } of lower.matchAll(amount(word))) if (wholeNumbers(lower, index, found)) hit.fill(1, index, index + found.length);
      continue;
    }
    for (let at = lower.indexOf(word); at >= 0; at = lower.indexOf(word, at + 1)) {
      hit.fill(1, at, at + word.length);
    }
  }
  const parts: Part[] = [];
  for (let start = 0, end = 1; start < text.length; start = end++) {
    while (end < text.length && hit[end] === hit[start]) end++;
    parts.push({ text: text.slice(start, end), match: hit[start] === 1 });
  }
  return parts;
}
