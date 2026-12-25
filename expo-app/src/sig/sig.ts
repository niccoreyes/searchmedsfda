/**
 * Reads a sig the way doctors type it, such as "1 tab bid pc x 7 days". What the shorthand means comes
 * from SNOMED CT on the terminology server; only grammar is fixed here (numbers, durations, small
 * words). Words it does not know stay exactly as typed.
 */
import type { Ask, Concept } from './terminology';

type Kind = 'form' | 'frequency' | 'route' | 'instruction' | 'place' | 'reason' | 'duration';

interface Option {
  kind: Kind;
  label: string;
}

/** A stretch of the sig: one word, or up to four that mean something together. */
interface Part {
  raw: string;
  /** Lower case, without the punctuation around it. */
  typed: string;
  before: string;
  after: string;
  number?: boolean;
  /** None: not known. More than one: the doctor has to say which. */
  options: Option[];
}

/** What the server knows about the medicine that the sig is for. */
export interface Medicine {
  /** Words for its forms and counting units, such as tablet. */
  forms: string[];
  /** Words for where it goes, such as eye. `undefined` when the medicine is not known. */
  sites: Set<string> | undefined;
}

export interface Reading {
  /** The sig in full words. Missing while something is ambiguous, or when it would change nothing. */
  text?: string;
  /** Shorthand with several meanings here. */
  choices: { typed: string; labels: string[] }[];
}

const TIMING = '307430002';
const ROUTE = '284009009';
const BODY = '442083009';
const FINDING = '404684003';
const QUALIFIER = '362981000';
const PRODUCT = '763158003';

const SMALL = new Set('for to if me and with the in of by as at on or a an x until take per'.split(' '));
const FILLER = new Set('a an the for of to or and by is that dose form intended site administration in on into structure structures left right both with skin'.split(' '));

const lettersOf = (text: string): string[] => text.toLowerCase().match(/[a-z]+/g) ?? [];
const oneSpace = (text: string) => text.replace(/\s+/g, ' ').trim();
/** Only characters that cannot change the meaning of a question to the server. */
const plain = (text: string) => oneSpace(text.toLowerCase().replace(/[^a-z0-9./ -]/g, ' '));
const wild = (terms: string[]) => `{{ term = (${terms.map((term) => `wild:"${term}"`).join(' ')}) }}`;
const quiet = (question: Promise<Concept[]>) => question.catch(() => undefined);

/** "tid" matches "tid" and "tid - three times daily". */
const matches = (concept: Concept, term: string) => concept.names.some((name) => name === term || name.startsWith(`${term} - `));
const spelledOut = (concept: Concept, term: string) => concept.names.find((name) => name.startsWith(`${term} - `))?.slice(term.length + 3);
const tidy = (label: string) => label.toLowerCase().replace(/ - .*$| \([^)]*\)$/g, '').replace(/ structure( of)?| region/g, '').replace(/^structure of /, '');

export async function readMedicine(ask: Ask, generic: string, form: string): Promise<Medicine> {
  const ownForms = lettersOf(form).filter((word) => word.length > 2);
  const name = plain(generic.replace(/\([^)]*\)/g, ' '));
  const about = async (term: string) => {
    const products = `(< ${PRODUCT} {{ term = "${term}" }})`;
    const [forms, units, sites] = await Promise.all([
      ask(`${products}.411116001`),
      ask(`${products}.763032000`),
      ask(`(${products}.411116001).736474004`),
    ]);
    return forms.length ? { forms: [...units, ...forms], sites } : undefined;
  };
  if (name.length > 2) {
    // A salt after the name, as in "amlodipine besilate", is often not part of the product's name there.
    const known = (await about(name)) ?? (name.includes(' ') && !generic.includes('+') ? await about(name.split(' ')[0]!) : undefined);
    if (known) {
      return {
        forms: [...ownForms, ...known.forms.flatMap((concept) => lettersOf(concept.label))],
        sites: new Set(known.sites.flatMap((site) => site.names.flatMap(lettersOf)).filter((word) => word.length > 2 && !FILLER.has(word))),
      };
    }
  }
  return { forms: ownForms, sites: undefined };
}

const NUMBER = /^(\d+([.,]\d+)?|\d+\/\d+|\d*[¼½¾⅓⅔⅛])(\s?(-|–|to)\s?(\d+([.,]\d+)?|\d+\/\d+))?$/;
const isMany = (number: string) => !/^(1|0[.,]\d+|1\/\d+|[¼½¾⅓⅔⅛])$/.test(number);

function wordsOf(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).map((raw) => {
    const [, before = '', core = '', after = ''] = /^([("']*)(.*?)([,;:.)"']*)$/.exec(raw)!;
    // "b.i.d." is "bid".
    const typed = /^([a-z]\.)+[a-z]?$/i.test(core + after.slice(0, 1)) ? core.replace(/\./g, '').toLowerCase() : core.toLowerCase();
    return { raw, before, after: /^([a-z]\.)+[a-z]?$/i.test(core + after.slice(0, 1)) ? after.slice(1) : after, typed, number: NUMBER.test(typed) };
  });
}
type Word = ReturnType<typeof wordsOf>[number];

const DURATION = /^(?:x|for|x (?=\d))? ?(\d+) ?(d|days?|w|wks?|weeks?|months?)$/;

/** Splits the sig into parts and finds what each can mean. Throws when the server cannot say. */
export async function readSig(ask: Ask, text: string, medicine: Medicine): Promise<Part[]> {
  const words = wordsOf(text);
  /** Up to four words in a row, unless punctuation or an odd character comes between. */
  const span = (from: number, length: number) => {
    const inside = words.slice(from, from + length);
    if (inside.length < length || inside.some((word, i) => (i > 0 && word.before) || (i < length - 1 && word.after))) return undefined;
    return inside.map((word) => word.typed).join(' ');
  };
  const terms = new Set<string>();
  words.forEach((_, i) => {
    for (let n = 1; n <= 4; n++) {
      const term = span(i, n);
      if (term && plain(term) === term && /[a-z]{2}|\d[a-z]/.test(term) && !SMALL.has(term)) terms.add(term);
    }
  });
  if (!terms.size) return words.map((word) => ({ ...word, options: [] }));

  const all = [...terms];
  const short = all.filter((term) => /^[a-z0-9]{1,5}$/.test(term));
  const spelled = short.map((term) => `${term} - *`);
  const any = wild([...all, ...spelled]);
  const [timing, qualifiers, routes, places, findings, compounds, abbreviations] = await Promise.all([
    ask(`<<${TIMING} ${any}`),
    // Qualifiers without the units of measurement, where "pl" would be a picolitre.
    ask(`(<<${QUALIFIER} MINUS (<<767524001 MINUS <<(>!404218003))) ${wild([...all, ...spelled, ...short.map((term) => `${term}s`)])}`),
    ask(`<<${ROUTE} ${any}`),
    quiet(ask(`<<${BODY} ${any}`)),
    / for /i.test(` ${text} `) ? quiet(ask(`<<${FINDING} ${any}`)) : undefined,
    short.length ? ask(`<<${TIMING} ${wild(short.flatMap((term) => [`bid${term}`, `q${term}`]))}`) : [],
    // Must not fail quietly: it is what shows that "od" can also be an eye.
    short.length ? ask(`* ${wild(spelled)}`) : [],
  ]);

  // "iv - intravenous" is a route when SNOMED CT has an "intravenous route".
  const expansions = new Map(short.map((term) => [term, [...new Set(abbreviations.flatMap((concept) => spelledOut(concept, term) ?? []))]]));
  const wanted = [...new Set([...expansions.values()].flat())].filter((name) => /^[a-z]+$/.test(name));
  const named = wanted.length ? await ask(`<<${ROUTE} ${wild(wanted.map((name) => `${name} route`))}`) : [];

  const fits = (words: string) => medicine.sites !== undefined && lettersOf(words).some((word) => medicine.sites!.has(word) || medicine.sites!.has(word.replace(/s$/, '')));

  const meanings = (term: string, previous: Word | undefined): Option[] => {
    const options: Option[] = [];
    const add = (kind: Kind, label: string) => {
      if (!options.some((option) => option.kind === kind && option.label === label)) options.push({ kind, label });
    };
    const single = !term.includes(' ');
    for (const concept of timing) if (matches(concept, term)) add('frequency', tidy(concept.label));
    for (const concept of routes) {
      if (!matches(concept, term)) continue;
      add('route', concept.names.find((name) => /^by [a-z ]+$/.test(name)) ?? `by ${tidy(concept.label)}`);
    }
    if (!options.some((option) => option.kind === 'route')) for (const name of expansions.get(term) ?? []) if (named.some((route) => route.names.includes(`${name} route`))) add('route', `by ${name} route`);
    if (single && /^[a-z]{3,}$/.test(term)) {
      const stem = term.replace(/s$/, '');
      const form = medicine.forms.find((word) => word.startsWith(stem));
      if (form) add('form', form.replace(/s$/, ''));
    }
    // "bidpc" is twice a day after meals, so "pc" is after meals.
    if (!options.length && single) {
      for (const concept of compounds) {
        if (!concept.names.includes(`bid${term}`) && !concept.names.includes(`q${term}`)) continue;
        const label = tidy(concept.label);
        const rest = label.replace(/^(once|twice|two times|three times|four times) (a day|daily),? ?/, '');
        if (rest && rest !== label) add('instruction', rest);
      }
    }
    if (!options.length) {
      for (const concept of qualifiers) {
        if (!matches(concept, term) && !(single && term.length < 4 && concept.names.includes(`${term}s`))) continue;
        add(concept.names.some((name) => name.includes('unit of product usage')) ? 'form' : 'instruction', tidy(concept.names.find((name) => /^(in|at) [a-z ]+$/.test(name)) ?? concept.label));
      }
    }
    for (const concept of places ?? []) if (concept.names.includes(term)) add('place', term);
    if (single) {
      const found = abbreviations.flatMap((concept) => {
        const label = concept.names.some((name) => name.endsWith('(body structure)')) ? spelledOut(concept, term) : undefined;
        return label ? [{ label, sided: /\b(left|right|both)\b/.test(label) }] : [];
      });
      // Without a known medicine "od" may be an eye, so it has to be asked.
      const possible = found.filter(({ label, sided }) => (medicine.sites ? fits(label) : sided));
      const sided = possible.filter((place) => place.sided);
      for (const { label } of sided.length ? sided : possible) add('place', label);
    }
    if (!options.length && previous?.typed === 'for') {
      const exact = findings?.find((concept) => concept.names.includes(term));
      // Diseases share too many abbreviations to choose for the doctor, so only one with a single meaning is spelled out.
      const only = expansions.get(term);
      const finding = exact ? term : only?.length === 1 && findings?.some((concept) => spelledOut(concept, term)) ? only[0] : undefined;
      if (finding) add('reason', finding);
    }
    return options;
  };

  const parts: Part[] = [];
  for (let i = 0; i < words.length; ) {
    let part: Part | undefined;
    let used = 1;
    for (let n = Math.min(4, words.length - i); n && !part; n--) {
      const term = span(i, n);
      if (term === undefined) continue;
      const time = DURATION.exec(term);
      const options = time ? [{ kind: 'duration' as const, label: durationText(time[1]!, time[2]!) }] : terms.has(term) ? meanings(term, words[i - 1]) : [];
      if (!options.length) continue;
      used = n;
      part = { raw: words.slice(i, i + n).map((word) => word.raw).join(' '), typed: term, before: words[i]!.before, after: words[i + n - 1]!.after, options };
    }
    parts.push(part ?? { ...words[i]!, options: [] });
    i += used;
  }
  // "1 gtt od bid" already says how often, so "od" is the eye.
  for (let round = 0; round < 3; round++) {
    const settled = new Set<Kind>(parts.filter((part) => part.options.length === 1).map((part) => part.options[0]!.kind));
    for (const part of parts) {
      const left = part.options.filter((option) => !settled.has(option.kind));
      if (part.options.length > 1 && left.length) part.options = left;
    }
  }
  return parts;
}

function durationText(count: string, unit: string) {
  const name = unit.startsWith('d') ? 'day' : unit.startsWith('w') ? 'week' : 'month';
  return `for ${count} ${name}${count === '1' ? '' : 's'}`;
}

/** `picked` holds the doctor's answers, by shorthand. */
export function write(parts: Part[], typedText: string, picked: Record<string, string> = {}): Reading {
  const chosen = (part: Part) => (part.options.length === 1 ? part.options[0] : part.options.find((option) => option.label === picked[part.typed]));
  const choices = parts
    .filter((part, i) => part.options.length > 1 && !chosen(part) && parts.findIndex((other) => other.typed === part.typed && other.options.length > 1) === i)
    .map((part) => ({ typed: part.typed, labels: part.options.map((option) => option.label) }));
  if (choices.length) return { choices };

  const words = parts.map((part, i) => {
    const option = chosen(part);
    if (!option) return part.raw;
    const { kind, label } = option;
    const previous = parts[i - 1];
    // Full words stay as the doctor wrote them; only shorthand is replaced.
    const inFull = kind !== 'duration' && (part.typed.includes(' ') || part.typed.length > 5 || lettersOf(label).includes(part.typed));
    let text = inFull ? part.raw.slice(part.before.length, part.raw.length - part.after.length) : label;
    if (kind === 'form' && !inFull && previous?.number && isMany(previous.typed + (parts[i - 2]?.number ? ' more' : ''))) text += /s$/.test(text) ? '' : 's';
    if (kind === 'place' && !inFull && !/^(to|in|on|the|each|per|both)$/.test(previous?.typed ?? '')) text = text.startsWith('both ') ? `to ${text}` : `to the ${text}`;
    if (kind === 'duration' && previous?.typed === 'for') text = text.slice(4);
    return part.before + text + part.after;
  });
  const sentence = words.join(' ');
  const text = sentence.charAt(0).toUpperCase() + sentence.slice(1);
  return text.toLowerCase() === oneSpace(typedText).toLowerCase() ? { choices } : { choices, text };
}

/** Ways to finish the last words, each as the whole sig. */
export async function finish(ask: Ask, text: string, parts: Part[]): Promise<{ label: string; text: string }[]> {
  const last = parts.at(-1);
  if (!last || last.options.length || last.number || last.after || /\s$/.test(text)) return [];
  const words = text.split(' ');
  for (let n = Math.min(3, words.length); n; n--) {
    const start = words.slice(-n).join(' ');
    const term = start.toLowerCase();
    if (term.length < 3 || plain(term) !== term || SMALL.has(term) || !/^[a-z]/.test(term)) continue;
    const [timing, others] = await Promise.all([
      ask(`<<${TIMING} ${wild([`${term}*`])}`, 60),
      ask(`(<<${QUALIFIER} MINUS <<${TIMING}) ${wild([`${term}*`])}`, 60),
    ]);
    const endings = [timing, others].flatMap((concepts) => {
      const names = concepts.flatMap((concept: Concept) => concept.names.filter((name) => name.startsWith(term) && name !== term && /^[a-z0-9 ,'-]+$/.test(name) && !/ - |unit of/.test(name)).slice(0, 1));
      return [...new Set(names)].sort((a, b) => a.length - b.length).slice(0, 3);
    });
    if (endings.length) {
      const kept = text.slice(0, text.length - start.length);
      return [...new Set(endings)].slice(0, 4).map((label) => ({ label, text: kept + label }));
    }
  }
  return [];
}
