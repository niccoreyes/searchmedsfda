import type { LoincCode } from '../prescription';
import { askTyped, IMAGING, low, type Asked, type Catalogue, type LabPackage, type LabTest } from './catalogue';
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

const namesOf = ({ name, short, aliases }: LabTest) => [name, short, ...aliases];
const termsOf = (query: string) => spaced(query).split(' ').filter(Boolean);

/** By any of a test's names; 4 when the words are spread over several of them: "hepa b dna". */
function fitTest(test: LabTest, query: string, terms: string[]): number {
  const other = Math.min(...[test.short, ...test.aliases].map((alias) => fit(alias, query, terms)));
  const all = fit(namesOf(test).join(' '), query, terms) === 9 ? 9 : 4;
  return Math.min(fit(test.name, query, terms), other === 0 ? 0.5 : other + 0.2, all);
}

/** Tests by any of their names or their category, then packages, then the rest of LOINC. */
export function searchLabs(catalogue: Catalogue, query: string, otherLimit = 30): LabResult {
  const terms = termsOf(query);
  if (!terms.length) return { tests: [], packages: [], others: [] };
  // "and" stands in half of the categories.
  const inGroup = (group: string) => terms.every((term) => term.length > 2 && term !== 'and' && ` ${spaced(group)}`.includes(` ${term}`));
  const often = new Set(catalogue.top);
  const tests = ranked(catalogue.tests, (test) => {
    const score = Math.min(fitTest(test, query, terms), test.common && inGroup(test.group) ? 2.5 : 9);
    // Unless it is named exactly, a scan or a rare test comes after what is asked for often.
    const later = score < 1 ? 0 : (IMAGING.has(test.group) ? 0.3 : 0) + (often.has(test) ? 0 : 0.1);
    return score + later + (test.common ? 0 : 0.3);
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
  if (tests.length || packages.length || others.length) return { tests, packages, others };
  return { ...(misspelt(catalogue, query, 1) ?? misspelt(catalogue, query, 2) ?? { tests, packages }), others };
}

/** "UTZ" is "ultrasound", and "of the" says nothing: "ultrasound of the whole abdomen". */
const joined = (text: string) => bare(text.replace(/\([^)]*\)/g, (part) => part.replace(/,/g, ' '))).replace(/\b(?:utz|uts)\b/g, 'ultrasound').replace(/\b(?:of|the)\b| /g, '');
const same = (line: string) => (text: string) => joined(text) === joined(line);

/** The one test that a line names exactly. Nothing when several share the name, such as "glucose", or when it is only a hint. */
export function namedTest(catalogue: Catalogue, line: string): LabTest | undefined {
  const byName = catalogue.tests.find(({ name, short }) => [name, short].some(same(line)));
  if (byName) return byName;
  const sharing = sharedBy(catalogue, line);
  return sharing.length === 1 && !hinted(sharing[0]!, line) ? sharing[0] : undefined;
}
const hinted = ({ hints }: LabTest, line: string) => hints.some(same(line));
const sharedBy = (catalogue: Catalogue, line: string) => catalogue.tests.filter(({ common, aliases }) => common && aliases.some(same(line)));

export const namedPackage = (catalogue: Catalogue, line: string) => catalogue.packages.find(({ name }) => same(line)(name));

/** Letters to change, add, leave out or swap, until it is more than `most`. */
function typos(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j]!, before[j - 2]! + 1);
    }
    if (Math.min(...row) > most) return most + 1;
    [before, last] = [last, row];
  }
  return last[b.length]!;
}

interface Near {
  tests: LabTest[];
  packages: LabPackage[];
}

/** Those whose name is `most` letters away. Short names are all alike, so one of four letters may differ by one, one of eight by two. */
function misspelt({ tests, packages }: Catalogue, line: string, most: 1 | 2): Near | undefined {
  const typed = spaced(line);
  if (typed.length < most * 4) return;
  const near = (name: string) => typos(typed, spaced(name), most) <= most;
  const found = { tests: tests.filter((test) => test.common && namesOf(test).some(near)), packages: packages.filter(({ name }) => near(name)) };
  return found.tests.length || found.packages.length ? found : undefined;
}

export interface Doubt extends Near {
  ask: string;
  /** The words stand for all of these tests together, such as "LFT". */
  panel: boolean;
}

const PANEL = /(?:function(?: tests?)?|panel)$|^[tlk]fts?$|\big[gma]\b.*\big[gma]\b/i;
const BOTH_IG = /\big[gma]\b.*\big[gma]\b/i;
/** More answers than this are a search, not a question. */
const ANSWERS = 6;

/** What a line that names no test may mean. The doctor answers; nothing is chosen here. */
export function doubtAbout(catalogue: Catalogue, line: string): Doubt | undefined {
  const which = (near: Near, text = `Which ${line.trim()}?`): Doubt => ({ ...near, panel: PANEL.test(line.trim()), ask: near.tests.length + near.packages.length > 1 ? text : 'Did you mean this?' });
  const sharing = sharedBy(catalogue, line);
  if (sharing.length && !PANEL.test(line.trim()) && sharing.every((test) => hinted(test, line))) {
    const more = begun()?.tests ?? [];
    return which({ tests: [...new Set([...sharing, ...more])].slice(0, ANSWERS), packages: [] }, `Which test for ${line.trim()}?`);
  }
  if (sharing.length) return which({ tests: sharing.slice(0, ANSWERS), packages: [] });
  const spelt = (most: 1 | 2) => {
    const near = misspelt(catalogue, line, most);
    return near && which({ tests: near.tests.slice(0, ANSWERS), packages: near.packages.slice(0, 2) }, 'Did you mean one of these?');
  };
  return spelt(1) ?? begun() ?? spelt(2);

  /** Tests and packages with all the words of the line, such as "hepatitis b" or "executive". */
  function begun(): Doubt | undefined {
    // "executive check up" asks about the executive packages.
    const meant = line.replace(/\b(?:check[ -]?up|package|panel)\b/gi, ' ').replace(BOTH_IG, ' ');
    const terms = termsOf(meant);
    if (spaced(meant).length < 2) return;
    // Pieces inside words say too little.
    const whole = (score: number) => (score >= 3 && score < 4 ? 9 : score);
    // "CMV IgG/IgM" asks about both of them, not about TORCH.
    const wanted = BOTH_IG.exec(line)?.[0].match(/ig[gma]/gi);
    const all = ranked(catalogue.tests, (test) => (wanted && !wanted.some((ig) => low(test.name).endsWith(low(ig))) ? 9 : whole(fitTest(test, meant, terms))));
    const common = all.filter((test) => test.common);
    const packages = ranked(catalogue.packages, ({ name }) => whole(fit(name, meant, terms))).slice(0, 2);
    const tests = (common.length || packages.length ? common : all).slice(0, ANSWERS - packages.length);
    return tests.length || packages.length ? which({ tests, packages }) : undefined;
  }
}

const ONLY_IG = /^(?:ig[gma]\b\W*(?:and\W+)?)+$/i;
const HEADING = /^\s*(?:request(?:s|ed)?(?: for\b|(?=\s*:|$))|(?:labs?|tests?)(?=\s*:))\s*:?\s*/i;
const MARK = /^\s*(?:(?:[-•*+&]|and\b|at\b)\s+|\d{1,2}[.)]\s*(?=[^\d\s]))/i;

/** Splits at new lines, and at commas outside brackets: "CBC, Serum Electrolytes (Na,K)" is two tests. */
export const splitLines = (text: string): string[] =>
  text
    .split('\n')
    // "1. CBC 2. UA" is numbered. In "FBS x 2. UA" the number belongs to the test.
    .flatMap((line) => (/^\s*1[.)]/.test(line) ? line.split(/\s+(?=\d{1,2}[.)]\s*[^\d\s])/) : line))
    .flatMap((line) => line.replace(HEADING, '').split(/[;•·|]+|\s\.\s|,(?![^(]*\))/))
    .map((line) => line.replace(MARK, '').trim())
    .filter(Boolean)
    // "Dengue IgG, IgM" does not ask for the total IgM.
    .reduce<string[]>((lines, line) => (ONLY_IG.test(line) && /\S\s+(?:ig[gma]|ns1)\b/i.test(lines.at(-1) ?? '') ? [...lines.slice(0, -1), `${lines.at(-1)}/${line}`] : [...lines, line]), []);

const OPTIONAL = /\s*\(?\boptional\b\)?\s*$/i;

/** The first word also counts for what follows: "CMV IgG/IgM", "Free T3/T4", "Random urine Na/K". */
const TOGETHER = /[a-z0-9]\W+ig[gma]\b.*\big[gma]\b|\bfree t[34]\W+(?:and\W+)?t[34]\b|\b(?:random|spot|24\W?h\w*)\W+urine\b/i;

/** "CBC FBS lipid profile" and "CBC/UA/FA" are three tests, because each part names one, or is an abbreviation that several share. */
function apart(catalogue: Catalogue, line: string): string[] {
  if (TOGETHER.test(line) && !ONLY_IG.test(line)) return [line];
  const isTest = (part: string) => namedTest(catalogue, part) || (part.length < 4 && sharedBy(catalogue, part).length);
  /** The words as names, the longest first. */
  const names = (words: string[]): string[] | undefined => {
    for (let end = Math.min(words.length, 6); end > 0; end--) {
      const name = words.slice(0, end).join(' ');
      if (!isTest(name)) continue;
      const rest = end < words.length ? names(words.slice(end)) : [];
      if (rest) return [name, ...rest];
    }
  };
  const parts = line.split(/\s*[/+&]\s*|\s+(?:and|at)\s+/i).map((part) => (isTest(part) ? [part] : names(part.split(/\s+/))));
  return parts.every((part) => part !== undefined) ? parts.flat() : [line];
}

/** The spelling of the list, "HbA1c" for "hba1c", for the word that was typed. */
function spelling(test: LabTest, typed: string): string {
  const names = [test.short, test.name, ...test.aliases];
  const listed = names.find((name) => low(name) === low(typed)) ?? names.find(same(typed));
  if (listed && /[A-Z]/.test(listed)) return listed;
  return typed === typed.toLowerCase() ? typed.charAt(0).toUpperCase() + typed.slice(1) : typed;
}

export interface ReadLine {
  asked: Asked[];
  /** The package that the line names. */
  pack?: LabPackage;
}

/** A pasted or typed list, line by line. What is not known stays as typed, with a doubt when it is near something. */
export const readLines = (catalogue: Catalogue, text: string): ReadLine[] =>
  text.split('\n').flatMap((line) => (namedTest(catalogue, line.trim()) ? line : splitLines(line))).flatMap((line): ReadLine[] => {
    const optional = OPTIONAL.test(line);
    const typed = line.replace(OPTIONAL, '').trim();
    const pack = namedTest(catalogue, typed) ? undefined : namedPackage(catalogue, typed);
    if (pack) return [{ pack, asked: [...pack.tests, ...pack.imaging].map((test) => ask(test, optional)) }];
    const parts = namedTest(catalogue, typed) || sharedBy(catalogue, typed).length ? [typed] : apart(catalogue, typed);
    return parts.map((part) => ({ asked: [readName(catalogue, part, optional)] }));
  });

function readName(catalogue: Catalogue, typed: string, optional: boolean): Asked {
  const test = namedTest(catalogue, typed);
  if (!test) return { ...askTyped(typed, optional), ...(doubtAbout(catalogue, typed) && { unsure: true }) };
  const asked = ask(test, optional);
  const name = spelling(test, typed);
  // The doctor's own wording is printed, unless the shorthand saves room: "SGPT" stays "SGPT".
  return name.length <= asked.name.length || asked.name === test.name ? { ...asked, name } : asked;
}

export const readList = (catalogue: Catalogue, text: string): Asked[] => readLines(catalogue, text).flatMap(({ asked }) => asked);
