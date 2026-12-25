import type { LoincCode } from '../prescription';
import { askTyped, low, type Catalogue, type LabPackage, type LabTest } from './catalogue';
import { ask } from './prefs';

export interface LabResult {
  tests: LabTest[];
  packages: LabPackage[];
  others: LoincCode[];
}

/** Brackets and marks say nothing about which test is meant: "Lp(a)" is "lpa", "u/a" is "ua". */
const bare = (text: string) => low(text).replace(/[()[\]./'’-]/g, '');
const spaced = (text: string) => low(text).replace(/[^a-z0-9+&,ñ]+/g, ' ').trim();

/** How well `name` answers: 0 is the same, 1 begins with it, 2 has every word, 3 has every piece, 9 not at all. */
function fit(name: string, query: string, terms: string[]): number {
  if (bare(name) === bare(query)) return 0;
  if (bare(name).startsWith(bare(query))) return 1;
  const text = ` ${spaced(name)}`;
  if (terms.every((term) => text.includes(` ${term}`))) return 2;
  return terms.every((term) => text.includes(term)) ? 3 : 9;
}

function ranked<T>(items: T[], score: (item: T) => number): T[] {
  return items
    .map((item, at) => ({ item, at, score: score(item) }))
    .filter((found) => found.score < 9)
    .sort((a, b) => a.score - b.score || a.at - b.at)
    .map((found) => found.item);
}

/** Tests by any of their names, then packages, then the rest of LOINC. */
export function searchLabs(catalogue: Catalogue, query: string, otherLimit = 30): LabResult {
  const terms = spaced(query).split(' ').filter(Boolean);
  if (!terms.length) return { tests: [], packages: [], others: [] };
  const tests = ranked(catalogue.tests, (test) => {
    const own = fit(test.name, query, terms);
    const other = Math.min(9, ...[test.short, ...test.aliases].map((alias) => fit(alias, query, terms)));
    // The same words spread over several names count too: "hepa b dna".
    const all = fit([test.name, test.short, ...test.aliases].join(' '), query, terms) === 9 ? 9 : 4;
    return Math.min(own, other === 0 ? 0.5 : other + 0.2, all) + (test.common ? 0 : 0.3);
  });
  const packages = ranked(catalogue.packages, ({ name }) => fit(name, query, terms));
  const others: LoincCode[] = [];
  // Short words are in almost every official name.
  if (terms.some((term) => term.length > 2)) {
    for (const code of catalogue.others) {
      const text = ` ${spaced(code.name)}`;
      if (code.code !== query.trim() && !terms.every((term) => text.includes(` ${term}`))) continue;
      others.push(code);
      if (others.length === otherLimit) break;
    }
  }
  return { tests, packages, others };
}

/** The one test that a line names exactly. Nothing when several share the name, such as "glucose". */
export function namedTest(catalogue: Catalogue, line: string): LabTest | undefined {
  const same = (text: string) => bare(text).replace(/ /g, '') === bare(line).replace(/ /g, '');
  const byName = catalogue.tests.find(({ name, short }) => same(name) || same(short));
  if (byName) return byName;
  const byAlias = catalogue.tests.filter(({ common, aliases }) => common && aliases.some(same));
  return byAlias.length === 1 ? byAlias[0] : undefined;
}

/** Splits at new lines, and at commas outside brackets: "CBC, Serum Electrolytes (Na,K)" is two tests. */
export const splitLines = (text: string): string[] =>
  text
    .split(/[\n;]+|,(?![^(]*\))/)
    .map((line) => line.replace(/^\s*(?:[-•*]|\d{1,2}[.)])\s+/, '').trim())
    .filter((line) => line && !/^request(?:s|ed)?(?: for)?:?$/i.test(line));

const OPTIONAL = /\s*\(?\boptional\b\)?\s*$/i;

/** A pasted or typed list as lines of the request. What is not known stays as typed. */
export const readList = (catalogue: Catalogue, text: string) =>
  text.split('\n').flatMap((line) => (namedTest(catalogue, line.trim()) ? line : splitLines(line))).map((line) => {
    const optional = OPTIONAL.test(line);
    const name = line.replace(OPTIONAL, '').trim();
    const test = namedTest(catalogue, name);
    if (!test) return askTyped(name, optional);
    const asked = ask(test, optional);
    // The doctor's own wording is printed, unless the shorthand saves room: "SGPT" stays "SGPT".
    return name.length <= asked.name.length || asked.name === test.name ? { ...asked, name } : asked;
  });
