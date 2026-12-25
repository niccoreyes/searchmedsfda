/**
 * Finds the medicines of the FDA list on the PhilHealth YAKAP GAMOT list, by name, salt, strength and form.
 * Every word of an entry must be understood. One that is not leaves the entry without a mark, because a
 * missing mark costs less than a wrong one.
 */
import type { Drug } from '../drugs/pack';
import type { GamotList } from './pack';
import { COMBINATIONS, SPELLINGS, SUBSTANCES, type Substance } from './substances';

/** Micrograms or units in one dose, in one millilitre or in one gram. A percentage is one of the last two. */
interface Amount {
  value: number;
  kind: 'weight' | 'units' | 'percent';
}
type Per = 'dose' | 'ml' | 'g';

interface Ingredient {
  key: string;
  /** Without water of crystals. Empty when none is named. */
  salt: string;
  /** Written as a part of the name, so the strength may be that of the salt. */
  whole: boolean;
}

interface Preparation {
  forms: string[];
  parts: { key: string; salts: string[]; amount: Amount }[];
  per: Per;
}

const NAMES = new Map<string, string>();
const COMPOUNDS = new Map<string, string>();
for (const [key, { names, compounds }] of Object.entries(SUBSTANCES)) {
  for (const name of names.split('|')) NAMES.set(name, key);
  for (const name of compounds?.split('|') ?? []) COMPOUNDS.set(name, key);
}
/** Names by their first word, the longest first. */
const BY_WORD = new Map<string, string[]>();
for (const name of [...NAMES.keys()].sort((a, b) => b.length - a.length)) {
  const [word = ''] = name.split(' ');
  BY_WORD.set(word, [...(BY_WORD.get(word) ?? []), name]);
}

const WATER = /\b(?:anhydrous|hemihydrate|monohydrate|dihydrate|trihydrate|sesquihydrate|heptahydrate|hemipentahydrate|hydrate|base)\b/g;
function saltOf(text: string) {
  const salt = text.replace(WATER, ' ').replace(/\s+/g, ' ').trim();
  const words = salt.split(' ').map((word) => SPELLINGS[word] ?? word).join(' ').trim();
  return SPELLINGS[words] ?? words;
}

const has = (words: string | undefined, word: string) => (words?.split('|') ?? []).includes(word);

/** A name with its salt, as in "amlodipine (as besilate)" or "losartan potassium". */
function ingredientOf(text: string): Ingredient | undefined {
  const known = NAMES.get(text);
  if (known) return { key: known, salt: '', whole: false };
  const compound = COMPOUNDS.get(text.replace(WATER, ' ').replace(/\s+/g, ' ').trim());
  if (compound) return { key: compound, salt: saltOf(text), whole: true };
  const name = BY_WORD.get(text.slice(0, text.indexOf(' ')))?.find((name) => text.startsWith(`${name} `));
  if (!name) return undefined;
  const [, after = '', inside = ''] = /^([^()]*)(?:\((?:as )?([^()]*)\))?$/.exec(text.slice(name.length + 1)) ?? [undefined, '?'];
  const whole = saltOf(after.replace(/^as /, ''));
  const as = saltOf(inside);
  if (whole && as) return undefined;
  const key = NAMES.get(name)!;
  const salt = whole || as;
  return { key, salt: SUBSTANCES[key]!.alike?.[salt] ?? salt, whole: !!whole && !after.startsWith('as ') };
}

/** Splits at the marks between ingredients, but not inside parentheses. */
function split(text: string, marks: RegExp) {
  const parts = [''];
  let depth = 0;
  for (const piece of text.split(/([()])/)) {
    if (piece === '(') depth++;
    const [first = '', ...more] = depth ? [piece] : piece.split(marks);
    parts[parts.length - 1] += first;
    parts.push(...more);
    if (piece === ')') depth--;
  }
  return parts.map((part) => part.trim());
}

/** What stands between two ingredients. */
const BETWEEN = /[+/&;]| and /;
const FLAVOUR = /[([][^()[\]]*flavou?r(?:ed)?[)\]]|(?<=\)) [a-z, -]*flavou?r$/g;

/** The sum of a co-amoxiclav is enough to know its parts, wherever they are printed. */
const ON_REVERSE = /\(see (?:formulation on )?reverse(?: side)?(?: for (?:unit dose )?formulation)?\)/g;

function ingredientsOf(generic: string): Ingredient[] | undefined {
  const text = generic.toLowerCase().replace(FLAVOUR, ' ').replace(/\s*\(\s*/g, ' (').replace(/\s+\)/g, ')').replace(/\s+/g, ' ').replace(/^[^a-z]+|[.`\s]+$/g, '').replace(/^co - /, 'co-').trim();
  const together = COMBINATIONS[text.replace(ON_REVERSE, '').trim()];
  if (together) return together.map((key) => ({ key, salt: '', whole: false }));
  const found: Ingredient[] = [];
  for (const part of split(text, BETWEEN)) {
    const one = ingredientOf(part);
    if (!one || found.some(({ key }) => key === one.key)) return undefined;
    found.push(one);
  }
  return found;
}

const RELEASE = '(?:modified|extended|sustained|prolonged|controlled) release';
/** Whole names of forms. A form that is not here is never matched. */
const FORMS: [string, RegExp][] = [
  ['tablet', /^(?:(?:film|sugar) coated )?tablets?$/],
  ['enteric-coated tablet', /^enteric (?:film )?coated tablets?$/],
  ['modified-release tablet', new RegExp(`^(?:film coated ${RELEASE}|${RELEASE}(?: film coated)?) tablets?$`)],
  ['modified-release capsule', new RegExp(`^${RELEASE}(?: hard gelatin| softgel)? capsules?$`)],
  ['delayed-release capsule', /^(?:delayed released?|enteric coated|gastro resistant)(?: hard gelatin)? capsules?$|^enteric coated pellets in capsules?$/],
  ['chewable tablet', /^chewable tablets?$/],
  ['dispersible tablet', /^dispersible tablets?$/],
  ['orodispersible tablet', /^(?:orodispersible|orally disintegrating)(?: film coated)? tablets?$/],
  ['sublingual tablet', /^sublingual tablets?$/],
  ['capsule', /^(?:(?:hard|soft)(?: gelatin| gel)?|softgel|micronized)?(?: oral)? ?capsules?$/],
  ['syrup', /^(?:oral )?syrup$/],
  ['solution', /^(?:oral )?solution$/],
  ['suspension', /^(?:oral )?suspension$/],
  // The list names powder and granules one by one, and both where it means both.
  ['powder for solution', /^powder for (?:oral )?solution$/],
  ['powder for suspension', /^powder for (?:oral )?suspension$/],
  ['granules for suspension', /^granules for (?:oral )?suspension$/],
  ['oral drops', /^(?:oral )?(?:syrup|solution|suspension) \((?:(?:oral|pediatric) )?drops\)$|^oral drops(?: solution| suspension)?$|^(?:syrup|solution|suspension)(?: for)? oral drops$/],
  ['powder for oral drops', /^powder for (?:oral )?(?:solution|suspension)(?: \((?:oral )?drops\)|(?: for)? oral drops)$/],
  ['granules for oral drops', /^granules for (?:oral )?(?:solution|suspension)(?: \((?:oral )?drops\)|(?: for)? oral drops)$/],
  ['oral granules', /^(?:oral )?granules$/],
  ['cream', /^(?:topical )?cream$/],
  ['ointment', /^(?:topical )?ointment$/],
  ['shampoo', /^shampoo$/],
  // Drops that do not say which of the two they are fit neither.
  ['eye drops solution', /^(?:ophthalmic|eye) (?:drops )?solution(?: \((?:eye )?drops\))?$/],
  ['eye drops suspension', /^(?:ophthalmic|eye) (?:drops )?suspension(?: \((?:eye )?drops\))?$/],
  ['eye ointment', /^(?:ophthalmic|eye) ointment$/],
  ['nebuliser solution', /^(?:respiratory )?solution for (?:inhalation|nebuli[sz]ation)$|^(?:respiratory|inhalation) solution(?: \(for nebuli[sz]ation\))?$|^nebuli(?:zing|zer) solution$/],
  ['metered dose inhaler', /^(?:suspension |pressuri[sz]ed )?metered dose inhaler(?: \(?suspension\)?)?$|^metered dose pressurized inhalation suspension$|^inhalation aerosol \(pressurized suspension for inhalation\)$/],
  ['dry powder inhaler', /^(?:pre metered dose )?(?:dry )?powder for inhalation(?: \(?in (?:hard )?capsules?\)?)?$|^dry powder inhaler$/],
  ['injection solution', /^solution for injection(?: \([a-z./ ]*\))?$/],
  ['injection suspension', /^suspension for injection(?: \([a-z./ ]*\))?$/],
  ['suppository', /^(?:rectal )?suppository$/],
  ['gum', /^(?:(?:medicated )?chewing )?gum$/],
  ['lozenge', /^(?:lozenge|pastille)s?$/],
];
/** The kind of a form. Undefined when it is not known. */
function formOf(text: string) {
  const plain = text
    .replace(FLAVOUR, ' ')
    .replace(/\((?:hfa|cfc[ -]free|alcohol[ -]free|(?:120|200) (?:doses|actuations))\)|\bsterile\b/g, ' ')
    .replace(/^(?:per|in) /, '')
    .replace(/^actuation /, '')
    .replace(/[-\s]+/g, ' ')
    .replace(/^[,.\s]+|[,.\s]+$/g, '');
  return FORMS.find(([, name]) => name.test(plain))?.[0];
}

const UNIT = '(mg|mcg|µg|ug|g|iu|i\\.u\\.|units?|%)';
const NUMBER = '(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?|\\.\\d+)';
const AMOUNT = new RegExp(`^${NUMBER} ?${UNIT}(?![a-z])`);
const VOLUME = new RegExp(`^(?:/|per) ?${NUMBER}? ?(ml|g|gram|grams|gm)(?![a-z])`);
const FIRST_AMOUNT = new RegExp(`(?:^|[\\s(])${NUMBER} ?${UNIT}(?![a-z])`);
const NEXT_AMOUNT = new RegExp(`^${NUMBER} ?${UNIT}`);
/** "equivalent to 27.5 mg/5 mL zinc sulfate", or only another way to write the strength. */
const EQUAL = new RegExp(`^(?:(?:equivalent|eq\\.?|equiv\\.?) (?:to )?|= ?)?${NUMBER} ?${UNIT}(?: ?(?:/|per) ?${NUMBER}? ?(ml|g))?(?: (.+))?$`);
const NAMED = new RegExp(`^([a-z ]*?) ?${NUMBER} ?${UNIT}(?: (?:of )?(.*))?$`);
const DOSE = /^(?:\/|per) ?(?:actuation|dose|puff)(?![a-z])/;
const number = (text: string) => Number(text.replaceAll(',', ''));

function amountOf(value: string, unit: string): Amount {
  const n = number(value);
  if (unit === '%') return { value: n, kind: 'percent' };
  if (/^(?:iu|i\.u\.|unit)/.test(unit)) return { value: n, kind: 'units' };
  return { value: n * (unit === 'g' ? 1e6 : unit === 'mg' ? 1000 : 1), kind: 'weight' };
}

interface Dose {
  amounts: Amount[];
  per: Per;
  size: number;
}

interface Strength extends Dose {
  /** What stands in parentheses after each amount. */
  notes: string[][];
  /** What is left, before and after. */
  rest: string[];
}

/** Reads amounts such as "20 mg/12.5 mg" or "200 mg + 40 mg per 5 mL". Undefined when they are not in one piece. */
function strengthOf(source: string): Strength | undefined {
  const start = source.search(FIRST_AMOUNT);
  if (start < 0) return undefined;
  const before = source.slice(0, start).trim();
  let text = source.slice(start).trim();
  if (before.endsWith('(') || text.startsWith('(')) return undefined;
  const amounts: Amount[] = [];
  const notes: string[][] = [];
  const pers: { per: Per; size: number; at: number }[] = [];
  let open = true;
  while (text) {
    const amount = open ? AMOUNT.exec(text) : null;
    const volume = VOLUME.exec(text);
    const dose = DOSE.exec(text);
    const note = /^\(((?:[^()]|\([^()]*\))*)\)/.exec(text);
    const between = /^(?:\+|\/|&|;|,|and )/.exec(text);
    let used: string;
    if (amount) {
      amounts.push(amountOf(amount[1]!, amount[2]!));
      notes.push([]);
      open = false;
      used = amount[0];
    } else if (volume && !open && !(volume[1] && volume[2] !== 'ml' && !text.startsWith('per') && !/^\/ ?100 ?g/.test(text))) {
      pers.push({ per: volume[2] === 'ml' ? 'ml' : 'g', size: volume[1] ? number(volume[1]) : 1, at: amounts.length });
      used = volume[0];
    } else if (dose && !open) {
      pers.push({ per: 'dose', size: 1, at: amounts.length });
      used = dose[0];
    } else if (note && !open) {
      notes.at(-1)!.push(note[1]!.trim());
      used = note[0];
    } else if (between && !open && NEXT_AMOUNT.test(text.slice(between[0].length).trim())) {
      open = true;
      used = between[0];
    } else break;
    text = text.slice(used.length).trim();
  }
  // One volume after the last amount, or the same one after each.
  const [first] = pers;
  if (first && (pers.some(({ per, size }) => per !== first.per || size !== first.size) || pers.at(-1)!.at !== amounts.length || (pers.length > 1 && pers.length !== amounts.length))) return undefined;
  return { amounts, notes, per: first?.per ?? 'dose', size: first?.size ?? 1, rest: [before, text].filter(Boolean) };
}

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(a, b);

/** The same strength, however it is written: 20 mg/g is 2 %, 5 mg/5 mL is 1 mg/mL. */
function same(a: Amount, aPer: Per, aSize: number, b: Amount, bPer: Per, bSize: number) {
  if (a.kind === 'percent' || b.kind === 'percent') {
    const share = ({ value, kind }: Amount, per: Per, size: number) => (kind === 'percent' ? value : kind === 'weight' && per !== 'dose' ? value / size / 10000 : NaN);
    return near(share(a, aPer, aSize), share(b, bPer, bSize));
  }
  return a.kind === b.kind && aPer === bPer && near(a.value / aSize, b.value / bSize);
}

/** "300 mg/5 mL Syrup (Orange Flavor)" and the column for forms, which often is empty or holds the rest of the strength. */
function readStrength(strength: string, form: string, together: boolean) {
  const clean = (text: string) => (together ? text.toLowerCase().replace(ON_REVERSE, ' ') : text.toLowerCase()).replace(/% ?(?:\([wv] ?\/ ?[wv]\)|[wv] ?\/ ?[wv](?![a-z]))/g, '%').replace(/\s+/g, ' ').trim();
  const [first, second] = [clean(strength), clean(form)];
  const whole = (first.match(/\(/g)?.length ?? 0) > (first.match(/\)/g)?.length ?? 0);
  const read = strengthOf(whole ? `${first} ${second}` : first);
  if (!read) return undefined;
  const texts = whole || !second ? read.rest : [...read.rest, second];
  const said: string[] = [];
  const kinds = new Set<string>();
  for (const text of texts) {
    // Equivalents and salts can also follow the form.
    const bare = text.replace(/[([]((?:equivalent|eq\.?) (?:to )?[^()]*|as [^()]*)[)\]]/g, (_, note: string) => (said.push(note), ' ')).replace(FLAVOUR, ' ').trim();
    if (!bare || bare === 'per') continue;
    const kind = formOf(bare);
    if (!kind) return undefined;
    kinds.add(kind);
  }
  if (kinds.size !== 1) return undefined;
  if (said.length) {
    if (read.amounts.length > 1) return undefined;
    read.notes[0]!.push(...said);
  }
  return { ...read, form: [...kinds][0]! };
}

/** Takes in what the parentheses say about an ingredient. False when one of them is not understood. */
function explain(part: Ingredient & { amount: Amount }, notes: string[], per: Per, size: number): boolean {
  const { whole } = SUBSTANCES[part.key]!;
  for (const note of notes) {
    if (/flavou?r/.test(note)) continue;
    const as = /^(?:as|(?:equivalent|eq\.?) to) ([^\d]+)$/.exec(note);
    if (as) {
      const named = saltOf(as[1]!);
      const salt = SUBSTANCES[part.key]!.alike?.[named] ?? named;
      if (part.salt && part.salt !== salt) return false;
      part.salt = salt;
      continue;
    }
    const equal = EQUAL.exec(note);
    if (!equal) return false;
    const amount = amountOf(equal[1]!, equal[2]!);
    const name = equal[5]?.replace(/^(?:of|as) /, '').replace(/^elemental /, '').replace(/ ?(?:\/|per) ?[\d.]* ?ml$/, '');
    if (!name) {
      // The weight of a dose of insulin that is measured in units.
      if (part.amount.kind === 'units' && amount.kind === 'weight') continue;
      // The same strength over another volume.
      if (!same(part.amount, per, size, amount, equal[4] ? (equal[4] === 'ml' ? 'ml' : 'g') : per, equal[4] ? Number(equal[3] ?? 1) : size)) return false;
      continue;
    }
    const other = ingredientOf(name);
    if (other?.key !== part.key) return false;
    if (other.salt) {
      // "10 mg (equivalent to 70 mg zinc gluconate)" names the salt; the strength is that of the medicine itself.
      if (part.whole || (part.salt && part.salt !== other.salt) || near(amount.value, part.amount.value)) return false;
      part.salt = other.salt;
    } else if (part.whole && !has(whole, part.salt)) {
      // "325 mg (equivalent to 65 mg elemental iron)".
      part.amount = amount;
      part.whole = false;
    } else if (!part.whole && !near(amount.value, part.amount.value)) return false;
  }
  return true;
}

/** Medicines whose strength is often given as one sum, as in "co-amoxiclav 625 mg" for 500 mg + 125 mg. */
const TOTALS = new Set(['amoxicillin+clavulanic acid', 'sulfamethoxazole+trimethoprim', 'sacubitril+valsartan']);

/** Whether "equivalent to 500 mg amoxicillin + 125 mg clavulanic acid" gives the strengths of the preparation. */
function saysParts(note: string, row: Preparation, read: Dose): boolean {
  const pieces = split(note.replace(/^(?:equivalent|eq\.?) (?:to )?/, '').replace(/ sodium salt complex$/, ''), BETWEEN);
  return pieces.length === row.parts.length && pieces.every((piece, i) => {
    const [, before = '', value, unit, after = ''] = NAMED.exec(piece) ?? [];
    if (!value || (before && after)) return false;
    const name = before || after;
    const one = name ? ingredientOf(name) : { key: row.parts[i]!.key, salt: '' };
    const part = row.parts.find(({ key }) => key === one?.key);
    if (!part || (one!.salt && !part.salts.includes(one!.salt))) return false;
    return same(amountOf(value, unit!), read.per, read.size, part.amount, row.per, 1);
  });
}

function fits(entry: (Ingredient & { amount: Amount })[], read: Dose, row: Preparation) {
  return row.parts.every(({ key, salts, amount }) => {
    const part = entry.find((one) => one.key === key);
    if (!part) return false;
    const known: Substance = SUBSTANCES[key]!;
    if (part.salt ? !(salts.includes(part.salt) || (!salts.length && (has(known.salts, part.salt) || has(known.whole, part.salt)))) : known.exact && salts.length && !salts.includes('')) return false;
    if (part.whole && !has(known.whole, part.salt)) return false;
    return same(part.amount, read.per, read.size, amount, row.per, 1);
  });
}

/** `amoxicillin[trihydrate] 200 mg + clavulanic acid 28.5 mg / 5 ml`, as written in data/yakap.tsv. */
function preparationOf(forms: string, content: string): Preparation {
  const [, all = '', size = '1', unit] = /^(.*?)(?: \/ ([\d.]+) (ml))?$/.exec(content)!;
  const parts = all.split(' + ').map((text) => {
    const [, key = '', salts, value, unit] = /^([^[\d]+?)(?:\[([^\]]*)\])? ([\d.]+) (mg|mcg|iu|%)$/.exec(text) ?? [];
    if (!SUBSTANCES[key] || !value) throw new Error(`Not understood: ${content}`);
    const amount = amountOf(value!, unit!);
    amount.value /= Number(size);
    return { key, salts: salts === 'base' ? [''] : (salts?.split('|').map(saltOf) ?? []), amount };
  });
  return { forms: forms.split('|'), parts, per: unit ? 'ml' : 'dose' };
}

type Entry = Pick<Drug, 'generic' | 'brand' | 'strength' | 'form'>;

/** A brand such as "Aspec-EC" says what the form leaves out. */
const RELEASED = /\b(?:ec|er|sr|mr|cr|xr|xl|la|retard)\b/i;
/** Drops for infants are stronger than the syrup or suspension of the same name. */
const DROPS = /\b(?:drops|infants?)\b/i;

export class Gamot {
  private readonly rows = new Map<string, Preparation[]>();
  /** The FDA list has far fewer names and strengths than entries. */
  private readonly known = new Map<string, boolean>();
  private readonly read = new Map<string, Ingredient[] | undefined>();
  /** Entries in words that no rule reads, decided one by one in data/yakap-meaning.tsv. */
  private readonly texts: Set<string>;

  constructor({ rows, texts }: Pick<GamotList, 'rows' | 'texts'>) {
    this.texts = new Set(texts);
    for (const [forms, content] of rows) {
      for (const one of content.split(' or ')) {
        const row = preparationOf(forms, one);
        const key = keyOf(row.parts);
        this.rows.set(key, [...(this.rows.get(key) ?? []), row]);
      }
    }
  }

  /** Whether an entry of the FDA list is one of the preparations printed in the list. */
  includes(drug: Entry): boolean {
    const key = `${drug.generic}\n${drug.strength}\n${drug.form}`;
    let listed = this.known.get(key);
    if (listed === undefined) this.known.set(key, (listed = this.texts.has(key) || this.look(drug)));
    if (!listed) return this.texts.has(`${key}\n${drug.brand}`);
    const said = `${drug.strength} ${drug.form}`;
    return !(RELEASED.test(drug.brand) && !/release|enteric/i.test(said)) && !(DROPS.test(drug.brand) && /syrup|solution|suspension/i.test(said) && !/drops|ophthalmic/i.test(said));
  }

  private look({ generic, strength, form }: Entry): boolean {
    if (!this.read.has(generic)) this.read.set(generic, ingredientsOf(generic));
    const ingredients = this.read.get(generic);
    const rows = ingredients && this.rows.get(keyOf(ingredients));
    if (!rows) return false;
    const read = readStrength(strength, form, TOTALS.has(keyOf(ingredients)));
    if (!read) return false;
    const candidates = rows.filter((row) => row.forms.includes(read.form));
    if (read.amounts.length === 1 && ingredients.length > 1) {
      if (!TOTALS.has(keyOf(ingredients)) || ingredients.some(({ salt }) => salt)) return false;
      const [total] = read.amounts;
      return candidates.some((row) => {
        const sum = { ...total!, value: row.parts.reduce((all, { amount }) => all + amount.value, 0) };
        return same(total!, read.per, read.size, sum, row.per, 1) && read.notes[0]!.every((note) => saysParts(note, row, read));
      });
    }
    if (read.amounts.length !== ingredients.length) return false;
    const parts = ingredients.map((one, i) => ({ ...one, amount: { ...read.amounts[i]! } }));
    if (!parts.every((part, i) => explain(part, read.notes[i]!, read.per, read.size))) return false;
    return candidates.some((row) => fits(parts, read, row));
  }
}

const keyOf = (parts: { key: string }[]) => parts.map(({ key }) => key).sort().join('+');
