/**
 * Turns running speech into medicines: "amoxicillin 500 mg capsule, one cap three times a day for seven
 * days, twenty one, next losartan 50". Names are compared by sound with the FDA list. When two names
 * could be meant, or a strength is not registered, the doctor is asked; nothing is guessed.
 */
import type { Drug } from '../drugs/pack';
import { apart, codesOf, difference, sounds, CONSONANTS, GROUPS, tallyOf } from './sound';
import { isUnit, isWeight, listedStrength, matchesStart, saidStrength, soundsLikeAmount, strengthKey, type Amount } from './strength';
import { SMALL, wordsOf, type Word } from './words';

/** What the doctor chose for a medicine, by its `id`. */
export interface Pick {
  name?: string;
  strength?: string;
  form?: string;
  removed?: true;
}
export type Picks = Record<number, Pick>;

export interface NameOption {
  /** As in the list, which is also how it is picked. */
  name: string;
  brand: boolean;
  /** Generic names without salts, for looking up in SNOMED CT. */
  ingredients: string[];
}

export interface HeardMedicine {
  id: number;
  /** The words taken for its name. */
  heard: string;
  /** Set when the name was not heard letter for letter. */
  inexact: boolean;
  /** Names it could be. One: that is it. None: not in the list. */
  options: NameOption[];
  generic: string;
  brand: string;
  reg: string;
  strength: string;
  form: string;
  quantity: string;
  sig: string;
  /** The question to settle before it can be added. */
  asks?: 'name' | 'strength';
  /** Why the strength is asked. */
  strengthIs?: 'missing' | 'unlisted' | 'several' | 'rare';
  strengths: string[];
  /** Offered, not asked. */
  forms: string[];
}

export interface HeardSpeech {
  medicines: HeardMedicine[];
  /** Words that could not be placed. */
  left: string;
}

const set = (words: string) => new Set(words.split(' '));
const SALTS = set('hydrochloride hcl dihydrochloride sodium disodium potassium calcium magnesium besilate besylate camsilate maleate mesilate mesylate tartrate bitartrate succinate sulfate sulphate phosphate citrate fumarate trihydrate monohydrate dihydrate anhydrous hydrobromide hbr acetate bromide nitrate medoxomil hci hc1');
/** Names that begin with a mineral keep what follows, as in ferrous sulfate. */
const MINERAL = /^(ferrous|ferric|calcium|sodium|potassium|magnesium|zinc|alumini?um|barium|lithium|silver)\b/;
const FILLER = set('uh um ah oh okay ok please and also then add give prescribe start the a an of with plus medicine medication drug number one i need want for so let us lets now sige tapos saka pati yung ang ng bigyan natin po first second third fourth fifth');
/** Words of directions, which never begin the name of a medicine there. */
const DIRECTIONS = set(
  'a an the and or of to in on at as by for with without from until before after during every each per once twice thrice daily day days week weeks month months hour hours hourly minute minutes time times morning noon afternoon evening night nightly bedtime am pm meal meals breakfast lunch dinner supper food water milk take apply instill inject give use put inhale dissolve chew swallow drink place needed only if when needed pain fever cough itch itching cold dizziness vomiting headache sleep left right both eye eyes ear ears nose nostril skin mouth tongue area affected drop drops puff puffs spray sprays teaspoon teaspoons tablespoon tablespoons half quarter then stop continue finish same more less total sig signa directions oral orally by mouth sa umaga gabi tanghali kada araw beses isang dalawang pagkatapos kumain bago alternate other loading dose doses first second third last take maximum max prn bid tid qid od hs ac pc relief weekly monthly single loose stool exceed exceeding not than isa isang dalawa tatlo tatlong apat lima limang anim pito pitong walo walong siyam sampu sampung na oras tuwing kung may lagnat ubo sipon masakit sakit para pag kapag matulog hapon tanghalian hapunan almusal linggo buwan patak at saka tapos po natin',
);
/** Left over at the end of directions when the next medicine is said. */
const JOINS = set('and then plus also with at tapos saka pati yung ng medicine medication gamot');
/** A number after these is a dose, not what the medicine comes in. */
const DOSE = set('take give use apply inject every each at of to up max maximum by per exceed exceeding than or for');
/** Never a part of a name, also not of one that was misheard. */
const APART = set('once twice thrice daily day days week weeks every each times morning afternoon evening night bedtime hours breakfast lunch dinner meals isang beses araw umaga gabi tuwing kada tatlong dalawang kumain');
const PERIOD = /^(minutes?|hours?|days?|weeks?|months?|times?|to|ml)$/;
const DOSES = /^(ml|x|to|times?|drops?|puffs?|sprays?|units?|iu|teaspoons?|tablespoons?|pieces?|pcs?|minutes?|hours?|days?|weeks?|months?)$/;
const NOT_NEXT = set('day week month morning visit dose hour');

const FORM_WORDS: [RegExp, string][] = [
  [/^tab(let)?s?$/, 'tablet'], [/^(cap(sule|let)?s?|kapsula)$/, 'capsule'], [/^syrups?$/, 'syrup'], [/^suspensions?$/, 'suspension'],
  [/^drops?$/, 'drops'], [/^creams?$/, 'cream'], [/^ointments?$/, 'ointment'], [/^gels?$/, 'gel'], [/^lotions?$/, 'lotion'],
  [/^(injections?|injectables?|ampoules?|ampules?|amps?|vials?)$/, 'injection'], [/^inhalers?$/, 'inhaler'], [/^(nebules?|nebulizers?)$/, 'nebule'],
  [/^patch(es)?$/, 'patch'], [/^sachets?$/, 'sachet'], [/^suppositor(y|ies)$/, 'suppository'], [/^solutions?$/, 'solution'], [/^sprays?$/, 'spray'],
  [/^shampoos?$/, 'shampoo'], [/^lozenges?$/, 'lozenge'],
];
const formWord = (word: string | undefined) => FORM_WORDS.find(([pattern]) => pattern.test(word ?? ''))?.[1];
/** Said between the strength and the form. */
const FORM_DETAIL = /^(film|coated|enteric|extended|sustained|prolonged|modified|release|xr|sr|er|mr|chewable|eye|ear|oral|nasal|ophthalmic|otic|topical|sterile|for)$/;
const SLOW = /^(extended|sustained|prolonged|modified|xr|sr|er|mr)$/;

/** Kinds of form, the most telling first. */
const FAMILIES: [RegExp, string][] = [
  [/(eye|ophthalmic).*(drop|solution|suspension)|eye drop/, 'Eye Drops'], [/(ear|otic).*(drop|solution|suspension)/, 'Ear Drops'], [/oral drop|drops/, 'Oral Drops'],
  [/ophthalmic ointment|eye ointment/, 'Eye Ointment'], [/nasal spray/, 'Nasal Spray'], [/inhal.*(nebul)|nebul/, 'Nebule'], [/inhal/, 'Inhaler'], [/suppositor/, 'Suppository'],
  [/injection|infusion|parenteral|\bi\.?v\b/, 'Injection'], [/cream/, 'Cream'], [/ointment/, 'Ointment'], [/\bgel\b/, 'Gel'], [/lotion/, 'Lotion'], [/shampoo/, 'Shampoo'], [/patch/, 'Patch'],
  [/lozenge/, 'Lozenge'], [/spray/, 'Spray'], [/syrup/, 'Syrup'], [/suspension/, 'Suspension'],
  [/(extended|sustained|prolonged|modified|controlled)[ -]*release/, 'Extended-Release Tablet'], [/capsule/, 'Capsule'], [/tablet/, 'Tablet'], [/sachet|granule/, 'Sachet'], [/solution/, 'Solution'],
];
const familyOf = (form: string) => FAMILIES.find(([pattern]) => pattern.test(form.toLowerCase()))?.[1] ?? '';

interface Entry {
  name: string;
  brand: boolean;
  sound: string;
  codes: Uint8Array;
  digits: string;
  rows: number[];
}
interface Match extends Entry {
  off: number;
  /** `off`, with common generic names put first. */
  rank: number;
}
interface Found {
  matches: Match[];
  used: number;
  /** How much of what was said it accounts for. */
  worth: number;
}

type Strength = NonNullable<ReturnType<typeof saidStrength>>;
interface Before {
  at: number;
  name: Found;
  strength: Strength | undefined;
  form: string | undefined;
}

/** A medicine being put together. */
interface Draft {
  id: number;
  heard: string;
  matches: Match[];
  /** Further names said right after, as in "losartan amlodipine". */
  more: Match[];
  salts: string[];
  strength: Strength | undefined;
  form: string | undefined;
  slow?: true;
  quantity: string;
  sig: Word[];
}

const SALT_SOUNDS = [...SALTS].filter((salt) => salt.length > 5).map(sounds);
/** The list has salts misspelled in many ways. */
const isSalt = (word: string) => SALTS.has(word) || (word.length > 5 && SALT_SOUNDS.some((salt) => difference(sounds(word), salt, 0.09) <= 0.09));
/** Names doctors shorten. */
const SHORT: Record<string, string> = { hctz: 'hydrochlorothiazide' };

const lettersOf = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
const digitsOf = (text: string) => text.replace(/\D/g, '');
const bare = (text: string) => text.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
const titled = (text: string) => (text === text.toUpperCase() ? text.toLowerCase().replace(/(^|[ +/-])[a-z]/g, (start) => start.toUpperCase()) : text);

/** "Losartan Potassium + Amlodipine (as besilate)" is losartan and amlodipine. */
export function ingredientsOf(generic: string): string[] {
  return bare(generic.toLowerCase())
    .split(/\s*(?:[+/,;]| - | and )\s*/)
    .map((name) => {
      const words = name.replace(/^[^a-z0-9]+|[^a-z0-9)]+$/g, '').split(' ');
      while (words.length > 1 && isSalt(words.at(-1)!) && !(words.length === 2 && MINERAL.test(words.join(' ')))) words.pop();
      return words.join(' ');
    })
    .filter((name) => name.length > 2 && !name.startsWith('as '));
}
/** Other names given in brackets, such as Lagundi or Vitamin B1. */
const aliasesOf = (generic: string) =>
  [...generic.toLowerCase().matchAll(/\(([^)]*)\)/g)].map(([, inside]) => inside!.replace(/\s*leaf\s*/g, ' ').trim()).filter((name) => /^[a-z][a-z0-9 -]{4,}$/.test(name) && !name.startsWith('as ') && !name.split(' ').some((word) => SALTS.has(word)));

/** Names further apart than this are not worth offering. */
const FAR = 0.35;
const FAR_BRAND = 0.2;
/** Several words run together have to fit better than one. */
const FAR_JOINED = 0.26;
const SLIP = 0.1;
const MISSPELLED = 0.081;
/** Two names this close, which also begin alike, are asked about even when one was heard exactly. */
const ALIKE = 0.24;

/** Close enough to be taken for that name when no other is near. A word that only sounds like a brand never is,
 * nor a short one: "that" is not Tawa-Tawa. */
const isSure = ({ brand, off, codes }: Match) => off <= (brand ? 0 : codes.length < 6 ? 0.02 : SLIP);

const COUNTED = /^(tab(let)?s|cap(sule|let)?s|sachets|nebules|suppositories|patches|lozenges|vials|ampoules|ampules)$/;
const OFTEN = /^(?:(?:once|twice|thrice|\d+ times)(?: (?:(?:a|per|every|each) (?:day|week|month)|daily|weekly))?|every \d+(?: to \d+)? (?:hours?|days?)|every (?:other )?(?:day|night|morning|week)|daily)(?= |$)/;
const singular = (word: string | undefined) => word?.replace(/s$/, '');
const textFrom = (words: Word[], at: number) => words.slice(at, at + 6).map((word) => word.text).join(' ');
const trim = (sig: Word[]) => {
  for (let word = sig.at(-1)?.text; word && JOINS.has(word); word = sig.at(-1)?.text) {
    sig.pop();
    if (/^(medicine|medication|gamot)$/.test(word) && /^(first|second|third|fourth|fifth|last)$/.test(sig.at(-1)?.text ?? '')) sig.pop();
  }
};

/** "No, make that", "sorry", "I mean". `weak` when it may be other talk. */
function correctionAt(words: Word[], at: number): { used: number; weak: boolean } | undefined {
  const said = textFrom(words, at);
  const [strong] = /^(?:(?:no|wait|ay|sorry|actually) )*(?:(?:make|change) (?:that|it|this)(?: to)?|i (?:mean|meant)|correction|mali)(?: (?:is|its|it's))?(?= |$)/.exec(said) ?? [];
  const [weak] = strong ? [] : (/^(?:(?:no|wait|ay) )*sorry(?= |$)/.exec(said) ?? /^no(?= \d+(?:\.\d+)? (?:mg|mcg|g|milligrams?|grams?|micrograms?)(?: |$))/.exec(said) ?? []);
  const found = strong ?? weak;
  return found ? { used: found.split(' ').length, weak: !strong } : undefined;
}

export class Ear {
  /** By length of sound. */
  private readonly entries: Entry[] = [];
  private readonly starts: number[] = [];
  /** Letters of each entry, counted by group: a quick look that rules most names out. */
  private readonly tallies: Uint8Array;
  private readonly branded: Uint8Array;
  private readonly brands = new Map<string, Entry>();
  private readonly found = new Map<string, Match[]>();
  private readonly named = new WeakMap<Word[], Map<number, Found | undefined>>();
  private readonly ingredients: string[][];

  /** `drugs` are those that can be prescribed to people now. */
  constructor(private readonly drugs: Drug[]) {
    const byKey = new Map<string, { entry: Entry; names: Map<string, number> }>();
    const add = (name: string, brand: boolean, row: number) => {
      const sound = sounds(name);
      if (sound.length < 3 || name.length > 60) return;
      const digits = digitsOf(name);
      // Generic names come in several spellings. Brands that only sound the same are different products.
      const key = brand ? `brand ${lettersOf(name)}` : `${sound} ${digits}`;
      let kept = byKey.get(key);
      if (!kept) byKey.set(key, (kept = { entry: { name, brand, sound, codes: codesOf(sound), digits, rows: [] }, names: new Map() }));
      kept.names.set(name, (kept.names.get(name) ?? 0) + 1);
      if (kept.entry.rows.at(-1) !== row) kept.entry.rows.push(row);
    };
    const generics = new Map<string, { parts: string[]; aliases: string[] }>();
    const single = new Set([...new Set(drugs.map(({ generic }) => generic))].flatMap(ingredientsOf).filter((name) => /^[a-z]{6,}$/.test(name) && !isSalt(name)));
    // "Sacubitril-Valsartan" is written without a plus.
    const apartIn = (name: string) => (name.split(/[ -]/).every((word) => single.has(word)) ? name.split(/[ -]/) : [name]);
    this.ingredients = drugs.map(({ generic }, row) => {
      let known = generics.get(generic);
      if (!known) generics.set(generic, (known = { parts: [...new Set(ingredientsOf(generic).flatMap(apartIn))], aliases: aliasesOf(generic) }));
      for (const name of known.parts) add(name, false, row);
      if (known.parts.length === 1) for (const name of known.aliases) add(name, false, row);
      return known.parts;
    });
    for (const [key, { entry, names }] of byKey) {
      entry.name = [...names].sort((a, b) => b[1] - a[1])[0]![0];
      if (this.mergeMisspelled(entry, byKey)) byKey.delete(key);
    }
    drugs.forEach(({ brand }, row) => {
      const own = bare(brand);
      // Some products have the generic name in the place of the brand.
      const generic = () => ingredientsOf(own).every((name) => byKey.has(`${sounds(name)} ${digitsOf(name)}`));
      if (own && own.toLowerCase() !== 'none' && !generic()) add(own, true, row);
    });
    for (const { entry, names } of byKey.values()) {
      if (entry.brand) this.brands.set(lettersOf(entry.name), entry);
      if (entry.brand) entry.name = [...names].sort((a, b) => b[1] - a[1])[0]![0];
      this.entries.push(entry);
    }
    this.entries.sort((a, b) => a.sound.length - b.sound.length);
    this.tallies = new Uint8Array(this.entries.flatMap(({ sound }) => tallyOf(sound)));
    this.branded = Uint8Array.from(this.entries, ({ brand }) => Number(brand));
    this.entries.forEach(({ sound }, i) => {
      while (this.starts.length <= sound.length) this.starts.push(i);
    });
    this.starts.push(this.entries.length);
  }

  /** "Losaratan", registered once, is losartan. */
  private mergeMisspelled(rare: Entry, all: Map<string, { entry: Entry }>) {
    if (rare.rows.length > 4 || rare.sound.length < 7 || rare.digits) return false;
    for (const { entry } of all.values()) {
      if (entry.rows.length < 20 * rare.rows.length || entry.digits || apart(rare.codes, entry.codes, MISSPELLED) > MISSPELLED) continue;
      entry.rows = [...new Set([...entry.rows, ...rare.rows])].sort((a, b) => a - b);
      return true;
    }
    return false;
  }

  /** `said` only ever grows, so a medicine keeps its `id` and with it what was picked. */
  hear(said: string, picks: Picks = {}): HeardSpeech {
    const { drafts, left } = this.split(wordsOf(said), picks);
    return {
      medicines: drafts.filter((draft) => !picks[draft.id]?.removed).map((draft) => this.settle(draft, picks[draft.id] ?? {})),
      left: left.join(' '),
    };
  }

  private match(said: string): Match[] {
    let matches = this.found.get(said);
    if (matches) return matches;
    this.found.set(said, (matches = []));
    const text = SHORT[said] ?? said;
    const codes = codesOf(sounds(text));
    if (codes.length < 3) return matches;
    const letters = lettersOf(text);
    const digits = digitsOf(text);
    const tally = tallyOf(sounds(text));
    const { entries, tallies, branded, starts } = this;
    const farthest = text.includes(' ') ? FAR_JOINED : FAR;
    const shortest = Math.max(3, Math.floor(codes.length * (1 - farthest / 0.4)) - 1);
    for (let length = shortest; length < starts.length - 1; length++) {
      const size = Math.max(codes.length, length);
      if ((Math.abs(codes.length - length) - 1) * 0.4 > farthest * size) continue;
      const near = [farthest * size, FAR_BRAND * size];
      for (let i = starts[length]!, at = i * GROUPS; i < starts[length + 1]!; i++, at += GROUPS) {
        let more = 0;
        let less = 0;
        for (let group = 0; group < CONSONANTS; group++) {
          const by = tally[group]! - tallies[at + group]!;
          if (by > 0) more += by;
          else less -= by;
        }
        const vowels = tally[CONSONANTS]! - tallies[at + CONSONANTS]!;
        // Every consonant too many or too few costs at least 0.8, every vowel 0.4.
        if ((more > less ? more : less) * 0.8 + (vowels > 0 ? vowels : -vowels) * 0.4 > near[branded[i]!]! + 1e-9) continue;
        const entry = entries[i]!;
        const far = entry.brand ? FAR_BRAND : farthest;
        const off = apart(codes, entry.codes, far) + (digits === entry.digits ? 0 : 0.2);
        // Short brand names sound like too many words.
        if (off > far || (entry.brand && off > 0 && entry.codes.length < 5)) continue;
        // "Bio gesic" is that brand, but two short words may well be something else.
        const exact = entry.brand && lettersOf(entry.name) === letters && (letters.length > 6 || !text.includes(' ') || entry.name.includes(' '));
        matches.push({ ...entry, off: entry.brand && !exact ? Math.max(off, 0.01) : off, rank: exact ? 0 : off + (entry.brand ? 0.08 : 0) + (entry.rows.length < 5 ? 0.03 : 0) });
      }
    }
    return matches.sort((a, b) => a.rank - b.rank || Number(a.brand) - Number(b.brand) || b.rows.length - a.rows.length);
  }

  /** The name that starts at `from`, in up to five words. */
  private nameAt(words: Word[], from: number): Found | undefined {
    const first = words[from];
    if (!first) return undefined;
    let known = this.named.get(words);
    if (!known) this.named.set(words, (known = new Map()));
    if (!known.has(from)) known.set(from, this.findName(words, from));
    return known.get(from);
  }

  private findName(words: Word[], from: number): Found | undefined {
    let best: Found | undefined;
    let text = '';
    for (let used = 1; used <= 5; used++) {
      const word = words[from + used - 1];
      if (!word || word.pause || isUnit(word.text) || APART.has(word.text) || word.text === '/' || (used > 1 && formWord(word.text))) break;
      if (word.number) {
        // "Met four min", but not "losartan fifty".
        const small = SMALL[Number(word.text)];
        if (used === 1 || !small) break;
        text += ` ${small}`;
        continue;
      }
      text += `${text && ' '}${word.text}`;
      const matches = this.match(text);
      const { codes, rank } = matches[0] ?? { codes: [], rank: 1 };
      const worth = Math.max(codes.length, sounds(text).length) * (FAR + 0.001 - rank);
      if (worth > (best?.worth ?? 0)) best = { matches, used, worth };
      // Brands such as "Co-Life 625" have a number in their name.
      const number = words[from + used];
      if (!number?.number || isUnit(words[from + used + 1]?.text)) continue;
      const numbered = this.brands.get(lettersOf(text) + lettersOf(number.text));
      if (numbered) return { matches: [{ ...numbered, off: 0, rank: 0 }], used: used + 1, worth };
    }
    return best;
  }

  /** The same, but it gives way to a clear name that starts within it: "colds amoxicillin". */
  private bestAt(words: Word[], at: number): Found | undefined {
    const name = this.nameAt(words, at);
    if (!name || name.matches[0]!.rank === 0) return name;
    for (let i = 1; i < name.used; i++) {
      const later = this.nameAt(words, at + i);
      if (!later || !isSure(later.matches[0]!)) continue;
      const first = this.nameAt(words.slice(at, at + i), 0);
      // "Losartan hydrochlorothiazide" is two names.
      if (first && isSure(first.matches[0]!) && (later.worth > name.worth || !isSure(name.matches[0]!))) return first;
      if (later.worth > name.worth) return undefined;
    }
    return name;
  }

  private split(words: Word[], picks: Picks) {
    const drafts: Draft[] = [];
    const left: string[] = [];
    let current: Draft | undefined;
    let head = false;
    let paused = false;
    /** "One amlodipine, two losartan": the numbers count the medicines. */
    let numbered = false;
    /** The last word that could not be placed. */
    let talk = -1;
    const text = (from: number, used: number) => words.slice(from, from + used).map((word) => word.text).join(' ');
    const begin = (at: number, used: number, matches: Match[], before?: Before) => {
      if (current) trim(current.sig);
      current = { id: words[at]!.at, heard: words.slice(at, at + used).map((word) => word.spelled ?? word.text).join(' '), matches, more: [], salts: [], strength: before?.strength, form: before?.form, quantity: '', sig: [] };
      drafts.push(current);
      head = true;
    };
    const drop = (draft: Draft) => drafts.splice(drafts.indexOf(draft), 1);

    for (let i = 0; i < words.length; ) {
      const word = words[i]!;
      if (word.pause) {
        paused = true;
        i++;
        continue;
      }
      const afterPause = paused;
      paused = false;
      const next = words[i + 1]?.text;
      if ((word.text === 'next' && !NOT_NEXT.has(next ?? '')) || word.text === 'sunod' || (word.text === 'another' && /^(medicine|medication|drug)$/.test(next ?? ''))) {
        current = undefined;
        i += /^(medicine|medication|drug|one|is|item)$/.test(next ?? '') ? 2 : 1;
        continue;
      }
      if (/^(scratch|delete|remove|undo|cancel)$/.test(word.text) && /^(that|last)$/.test(next ?? '')) {
        drafts.pop();
        current = undefined;
        i += 2;
        continue;
      }
      const marker = this.markerAt(words, i, drafts.length + 1, numbered || !drafts.length);
      if (marker) {
        numbered = true;
        if (current) trim(current.sig);
        current = undefined;
        i += marker;
        continue;
      }
      const wrong = correctionAt(words, i);
      if (wrong) {
        const open = current && !picks[current.id]?.removed ? current : undefined;
        const used = open && this.correct(open, words, i + wrong.used);
        if (used) {
          i += wrong.used + used;
          head = !open.sig.length;
          continue;
        }
        const instead = this.before(words, i + wrong.used) ?? this.clearAt(words, i + wrong.used);
        if (instead) {
          // "I mean telmisartan" takes the place of the last one, whose words stay in sight.
          if (open && !(wrong.weak && open.sig.length) && !open.quantity) {
            drop(open);
            left.push([open.heard, open.strength?.text, ...open.sig.map((other) => other.text)].filter(Boolean).join(' '));
          }
          current = undefined;
          i += wrong.used;
          continue;
        }
        if (!open) {
          // What it corrects is not here any more.
          current = undefined;
          left.push(text(i, wrong.used));
          talk = i + wrong.used - 1;
          i += wrong.used;
          continue;
        }
      }

      const before = this.before(words, i);
      if (before) {
        const then = before.at + before.name.used;
        const own = this.strengthFollows(words, then) && !this.before(words, then);
        if (!current || (current.strength && !own)) {
          begin(before.at, before.name.used, before.name.matches, before);
          i = before.at + before.name.used;
          continue;
        }
        // "Once a day 10 mg losartan": it could belong to either, so both are asked.
        if (!own && !head) {
          current.sig.push(...words.slice(i, before.at));
          i = before.at;
          continue;
        }
      }

      if (!current) {
        const name = this.bestAt(words, i);
        const near = name?.matches[0];
        // "Female diabetic amoxicillin 500 mg": a name that is clear further on wins over a vague one here.
        const clear = near && !isSure(near) ? this.clearAhead(words, i, name.used) : 0;
        if (clear) {
          left.push(text(i, clear));
          i += clear;
          talk = i - 1;
          continue;
        }
        // Without a strength after it, it could be any word, such as the name of a patient.
        if (name && near && (near.off <= (near.brand ? 0 : 0.15) || this.strengthFollows(words, i + name.used, true))) {
          // A brand among words that made no sense may be a part of something else.
          begin(i, name.used, talk === i - 1 && near.brand && i > 0 ? name.matches.map((match) => ({ ...match, off: Math.max(match.off, 0.01) })) : name.matches);
          i += name.used;
          continue;
        }
        const filler = FILLER.has(word.text);
        const unknown = filler ? 0 : this.unknownAt(words, i);
        if (unknown) {
          begin(i, unknown, name?.used === unknown ? name.matches : []);
          i += unknown;
          continue;
        }
        // Small words are only kept within other talk.
        if (!filler || (left.length && i === talk + 1)) {
          left.push(word.text);
          talk = i;
        }
        i++;
        continue;
      }

      const draft: Draft = current;
      if (head) {
        if ((isSalt(word.text) && !this.mineralAt(draft, words, i) && !(draft.strength && this.strengthFollows(words, i + 1))) || (word.text === 'as' && isSalt(next ?? ''))) {
          if (word.text !== 'as') draft.salts.push(word.text);
          i++;
          continue;
        }
        const strength = this.strengthAt(draft, words, i);
        if (strength && (!draft.strength || strength.text === draft.strength.text)) {
          draft.strength = strength;
          i += strength.used;
          continue;
        }
        if (FORM_DETAIL.test(word.text) && (word.text === 'release' || formWord(next) || FORM_DETAIL.test(next ?? '') || SLOW.test(word.text))) {
          if (SLOW.test(word.text)) draft.slow = true;
          if (/^(eye|ophthalmic)$/.test(word.text)) draft.form = 'eye';
          if (/^(ear|otic)$/.test(word.text)) draft.form = 'ear';
          i++;
          continue;
        }
        const form = formWord(word.text);
        if (form) {
          draft.form = draft.form === 'eye' || draft.form === 'ear' ? `${draft.form} ${form}` : form;
          i++;
          continue;
        }
        const joins = /^(and|plus|with)$/.test(word.text) ? 1 : 0;
        const other = words[i + joins] && !words[i + joins]!.number ? this.bestAt(words, i + joins) : undefined;
        const [added] = other?.matches ?? [];
        if (other && added && isSure(added) && !(other.used === 1 && DIRECTIONS.has(words[i + joins]!.text))) {
          // "Losartan losartan 50 mg" is said twice, not a combination.
          if ([draft.matches[0], ...draft.more].some((said) => said?.name === added.name && said.brand === added.brand) && this.saidAgain(draft, words, i + joins + other.used)) {
            i += joins + other.used;
            continue;
          }
          if (!draft.strength && this.together(draft, added)) {
            draft.more.push(added);
            draft.heard += ` ${text(i + joins, other.used)}`;
            i += joins + other.used;
            continue;
          }
        }
        if (joins) {
          i++;
          continue;
        }
        // "Losartan 50 mg, 30 tablets": too many for a dose.
        if (word.number && draft.strength && !draft.quantity && Number(word.text) >= 10 && COUNTED.test(next ?? '')) {
          draft.quantity = word.text;
          i += 2;
          continue;
        }
      }

      const begins = this.begins(words, i, afterPause);
      if (begins) {
        begin(i, begins.used, begins.matches);
        i += begins.used;
        continue;
      }
      if (/^(quantity|qty|dispense|total|number)$/.test(word.text)) {
        const at = words[i + 1]?.text === 'of' ? i + 2 : i + 1;
        if (words[at]?.number) {
          draft.quantity = words[at]!.text;
          i = at + 1 + (/^(pieces?|pcs?)$/.test(words[at + 1]?.text ?? '') || formWord(words[at + 1]?.text) ? 1 : 0);
          // The rest may still name the strength: "losartan, quantity 30, 50 mg".
          head = false;
          continue;
        }
      }
      if (word.number && /^(pieces?|pcs?)$/.test(next ?? '')) {
        draft.quantity = word.text;
        i += 2;
        continue;
      }
      head = false;
      // "Amlodipine once a day, 10 mg".
      const late = !draft.strength && word.number && isWeight(next) && !DOSE.has(words[i - 1]?.text ?? '') && saidStrength(words, i);
      if (late && this.isListed(draft, late.amounts)) {
        draft.strength = late;
        i += late.used;
        continue;
      }
      if (!/^(sig|signa|directions)$/.test(word.text)) draft.sig.push(word);
      i++;
    }
    for (const draft of drafts) this.takeQuantity(draft);
    return { drafts, left };
  }

  /** The strength that starts here, as far as it can be one of this medicine. */
  private strengthAt(draft: Draft, words: Word[], at: number): Strength | undefined {
    const strength = saidStrength(words, at);
    if (!strength) return undefined;
    const { amounts } = strength;
    // "One tablet", "5 times a day": a dose. "Losartan 50 tablet" is a strength.
    const then = words[at + strength.used]?.text ?? '';
    if (amounts.length === 1 && !amounts[0]!.unit && (DOSES.test(then) || COUNTED.test(then) || (formWord(then) && amounts[0]!.value <= 4))) return undefined;
    // "Sitagliptin metformin 50 500".
    const second = words[at + strength.used];
    if (amounts.length === 1 && !amounts[0]!.unit && second?.number) {
      const both = saidStrength(words, at + strength.used)!;
      const joined = both && { amounts: [...amounts, ...both.amounts], text: `${strength.text}/${both.text}`, used: strength.used + both.used };
      if (joined && this.isListed(draft, joined.amounts)) return joined;
    }
    // "5 mg 5 mg" is said twice.
    if (amounts.length === 2 && strengthKey([amounts[0]!]) === strengthKey([amounts[1]!]) && words[at + 2]?.number && !this.isListed(draft, amounts))
      return { amounts: [amounts[0]!], text: strength.text.split('/')[0]!, used: strength.used };
    // A bare number, or units as of insulin, is only a strength when it is registered.
    return (amounts[0]!.unit && amounts[0]!.unit !== 'iu') || this.isListed(draft, amounts) ? strength : undefined;
  }

  /** "Aluminum hydroxide magnesium hydroxide": magnesium is not a salt of the first there. */
  private mineralAt(draft: Draft, words: Word[], at: number) {
    const name = MINERAL.test(words[at]!.text) ? this.nameAt(words, at) : undefined;
    return name !== undefined && name.used > 1 && isSure(name.matches[0]!) && (draft.strength !== undefined || this.together(draft, name.matches[0]!));
  }

  /** Whether the name just repeated goes on with nothing that differs. */
  private saidAgain(draft: Draft, words: Word[], at: number) {
    const strength = this.strengthAt(draft, words, at);
    return !draft.strength || !strength || strength.text === draft.strength.text;
  }

  /** "500 mg capsule of amoxicillin": what is said ahead of the name. */
  private before(words: Word[], at: number): Before | undefined {
    const weighs = words[at]?.number && isWeight(words[at + 1]?.text);
    if (!weighs && !formWord(words[at]?.text)) return undefined;
    const strength = weighs ? saidStrength(words, at) : undefined;
    let i = at + (strength?.used ?? 0);
    let form: string | undefined;
    for (; formWord(words[i]?.text); i++) form = formWord(words[i]!.text);
    if (words[i]?.text === 'of') i++;
    if (!words[i] || words[i]!.number || DIRECTIONS.has(words[i]!.text) || formWord(words[i]!.text)) return undefined;
    const name = this.bestAt(words, i);
    const near = name?.matches[0];
    if (!name || !near || !(isSure(near) || (strength && !near.brand && near.off <= 0.2))) return undefined;
    // "Amlodipine 5 mg tablet losartan": without a strength the form belongs to what came before.
    return strength || !this.after(words, at) ? { at: i, name, strength, form } : undefined;
  }
  private after(words: Word[], at: number) {
    return at > 0 && !words[at - 1]!.pause && !FILLER.has(words[at - 1]!.text) && words[at - 1]!.text !== 'next';
  }

  private clearAt(words: Word[], at: number) {
    const name = words[at] && !words[at]!.number && !words[at]!.pause ? this.bestAt(words, at) : undefined;
    return name && (isSure(name.matches[0]!) || this.strengthFollows(words, at + name.used, true)) ? name : undefined;
  }

  /** How many words to pass over for a clear name that starts soon after. */
  private clearAhead(words: Word[], at: number, used: number) {
    for (let ahead = 1; ahead <= Math.max(3, used); ahead++) {
      const last = words[at + ahead - 1];
      if (!last || last.number || last.pause) return 0;
      if (!words[at + ahead] || DIRECTIONS.has(words[at + ahead]!.text)) continue;
      const near = this.bestAt(words, at + ahead)?.matches[0];
      // "Herb a sartan" is not the brand Sartan.
      if (near && isSure(near) && near.off <= 0.05 && near.sound.length > 4 && !(near.brand && ahead < used)) return ahead;
    }
    return 0;
  }

  /** An unknown name is only believed when a strength follows it. */
  private unknownAt(words: Word[], at: number) {
    for (let used = 1; used <= 3; used++) {
      const word = words[at + used - 1];
      if (!word || word.number || word.pause || isUnit(word.text) || DIRECTIONS.has(word.text) || formWord(word.text)) return 0;
      const known = used > 1 && this.bestAt(words, at + used - 1)?.matches[0];
      if (known && isSure(known)) return 0;
      if (words[at + used]?.number && isWeight(words[at + used + 1]?.text)) return used;
    }
    return 0;
  }

  /** "Number two losartan": how many words count the medicine that follows. */
  private markerAt(words: Word[], at: number, count: number, counting: boolean) {
    const named = words[at]!.text === 'number' ? 1 : 0;
    if (!words[at + named]?.number || Number(words[at + named]!.text) !== count || !(named || counting)) return 0;
    return this.clearAt(words, at + named + 1) ? named + 1 : 0;
  }

  /** Puts what is said after "no, make that" in the place of what it corrects. Returns how many words that took. */
  private correct(draft: Draft, words: Word[], at: number): number {
    const { sig } = draft;
    const strength = saidStrength(words, at);
    if (strength && words[at + 1] && isWeight(words[at + 1]!.text)) {
      if (this.before(words, at)) return 0;
      draft.strength = strength;
      return strength.used;
    }
    const often = OFTEN.exec(textFrom(words, at))?.[0];
    if (often) {
      const used = often.split(' ').length;
      for (let i = sig.length - 1; i >= 0; i--) {
        const old = OFTEN.exec(textFrom(sig, i))?.[0];
        // "2 times a day" also ends in "a day", and "every 8 hours" is not "8 hours".
        if (!old || (i > 0 && OFTEN.exec(textFrom(sig, i - 1))?.[0].endsWith(old))) continue;
        sig.splice(i, old.split(' ').length, ...words.slice(at, at + used));
        return used;
      }
      return 0;
    }
    if (!words[at]?.number) return 0;
    const unit = singular(words[at + 1]?.text);
    if (unit && !words[at + 1]!.pause) {
      const old = sig.findLastIndex((word, i) => word.number && singular(sig[i + 1]?.text) === unit);
      if (old < 0) return 0;
      sig.splice(old, 2, words[at]!, words[at + 1]!);
      return 2;
    }
    if (draft.quantity) draft.quantity = words[at]!.text;
    else if (!sig.length && draft.strength && strength && this.isListed(draft, strength.amounts)) draft.strength = strength;
    else return 0;
    return 1;
  }

  /** A number at the very end, after full directions, is the quantity: "… for 7 days, 21". */
  private takeQuantity(draft: Draft) {
    const { sig } = draft;
    if (draft.quantity || sig.length < 4) return;
    const unit = formWord(sig.at(-1)!.text) ? 1 : 0;
    const number = sig.at(-1 - unit)!;
    const before = sig.at(-2 - unit)!.text;
    const dosed = sig.slice(0, -2).some((word, i) => word.number && formWord(sig[i + 1]?.text));
    if (!number.number || (unit && !dosed && !/^(days?|weeks?|months?)$/.test(before)) || /^(for|every|each|to|take|give|apply|x|by|then|per|or|and|than|above|below|over|under|is|at|least|exceed|reaches|until)$/.test(before)) return;
    draft.quantity = number.text;
    sig.splice(sig.length - 1 - unit);
  }

  private strengthFollows(words: Word[], at: number, withUnit = false) {
    while (isSalt(words[at]?.text ?? '') || formWord(words[at]?.text)) at++;
    return words[at]?.number === true && (!withUnit || isUnit(words[at + 1]?.text));
  }

  /** Whether another medicine starts within the directions of this one. */
  private begins(words: Word[], at: number, afterPause: boolean): Found | undefined {
    const word = words[at]!;
    if (word.number || formWord(word.text) || isUnit(word.text)) return undefined;
    const direction = DIRECTIONS.has(word.text);
    if (direction) {
      const number = words.slice(at, at + 7).findIndex((other) => other.number);
      if (number < 2 || PERIOD.test(words[at + number + 1]?.text ?? '')) return undefined;
    }
    const name = this.bestAt(words, at);
    const best = name?.matches[0];
    // "Am load a pin 5" is amlodipine, although "am" is a word of directions.
    if (direction) return name && name.used > 1 && isSure(best!) && this.strengthFollows(words, at + name.used) ? name : undefined;
    const follows = name && this.strengthFollows(words, at + name.used, true);
    if (name && best) {
      const long = best.sound.length > 4;
      const strong = long && isSure(best) && best.off <= 0.05 && (!best.brand || afterPause || this.strengthFollows(words, at + name.used));
      if (strong || (follows && best.off <= 0.25) || (afterPause && long && best.off <= 0.15 && !best.brand)) return name;
    }
    const unknown = this.unknownAt(words, at);
    return unknown ? { matches: name?.used === unknown ? name.matches : [], used: unknown, worth: 0 } : undefined;
  }

  private isListed(draft: Draft, amounts: Amount[]) {
    return this.offered(draft.matches).some((match) => this.comesIn(match, draft.more, amounts));
  }

  private comesIn(match: Match, more: Match[], amounts: Amount[]) {
    return this.rowsOf(match, more).some((row) => matchesStart(amounts, listedStrength(this.drugs[row]!.strength)));
  }

  private together(draft: Draft, other: Match) {
    const rows = new Set(other.rows);
    return !draft.matches[0] || draft.matches[0].rows.some((row) => rows.has(row));
  }

  /** The names worth asking about, generic ones first. */
  private offered(all: Match[], more: Match[] = [], strength?: Amount[]): Match[] {
    // A combination that is not registered is not what was said.
    const matches = more.length ? all.filter((match) => this.rowsOf(match, more).length) : all;
    const [best] = matches;
    if (!best) return [];
    const sure = isSure(best);
    const alike = matches.filter((match) => {
      if (match === best) return true;
      // Names registered once or twice are mostly misspellings of a common one.
      if (match.off > 0 && (match.rows.length < 3 || match.rows.length < best.rows.length / 50)) return false;
      if (!sure) return match.rank <= best.rank + 0.1;
      // Another spelling, or the same name with a salt.
      if (match.off <= 0.05 && best.off <= 0.05 && !best.brand) return false;
      if (/^vitamin/.test(best.name)) return false;
      const [short, long] = [match.name.toLowerCase(), best.name.toLowerCase()].sort((a, b) => a.length - b.length);
      if (long!.startsWith(`${short} `)) return false;
      if (match.brand && !best.brand) return false;
      // A little further for betamethasone valerate and dipropionate.
      const alike = long!.split(' ')[0] === short!.split(' ')[0] ? ALIKE + 0.02 : ALIKE;
      const between = difference(match.sound, best.sound, alike);
      if (best.brand) return between <= 0.12 && match.sound[0] === best.sound[0];
      // What was misheard may as well be the other one.
      if (best.off > 0 && match.off <= best.off + 0.06) return true;
      return between > 0.05 && between <= alike && match.sound.slice(0, 3) === best.sound.slice(0, 3);
    });
    // The nearest one is always asked about; others only when they come in the strength that was said.
    return alike
      .filter((match, i) => i < 2 || !sure || !strength || this.comesIn(match, more, strength))
      .slice(0, 4)
      .sort((a, b) => Number(a.brand) - Number(b.brand) || a.rank - b.rank);
  }

  /** Rows with exactly these ingredients, else those that at least have them. */
  private rowsOf(match: Match, more: Match[]): number[] {
    const others = more.map((other) => new Set(other.rows));
    const rows = match.rows.filter((row) => others.every((other) => other.has(row)));
    const branded = match.brand || more.some((other) => other.brand);
    if (branded) return rows;
    const exact = rows.filter((row) => this.ingredients[row]!.length === 1 + more.length);
    return exact.length ? exact : rows;
  }

  private settle(draft: Draft, pick: Pick): HeardMedicine {
    let matches = this.offered(draft.matches, draft.more, draft.strength?.amounts);
    const result: HeardMedicine = {
      id: draft.id, heard: draft.heard, inexact: false, options: [], generic: '', brand: '', reg: '', strength: '', form: '',
      quantity: draft.quantity, sig: '', strengths: [], forms: [],
    };
    const sig = draft.sig.map((word) => word.text).join(' ').replace(/ ([/%]) ?/g, '$1');
    result.sig = sig.charAt(0).toUpperCase() + sig.slice(1);

    if (pick.name !== undefined) {
      const named = this.entries.filter((entry) => entry.name === pick.name);
      const picked = named.find((entry) => !entry.brand) ?? named[0];
      if (!picked) {
        // Kept as it was said.
        const strength = pick.strength ?? draft.strength?.text ?? '';
        return { ...result, generic: pick.name.charAt(0).toUpperCase() + pick.name.slice(1), strength, form: draft.form ? titled(draft.form.toUpperCase()) : '' };
      }
      matches = [{ ...picked, off: 0, rank: 0 }];
    }
    result.options = matches.map((match) => this.option(match, draft.more));
    const [best] = matches;
    result.inexact = !best || best.off > 0 || (pick.name === undefined && [best, ...draft.more].map((match) => match.name.toLowerCase().replace(/[^a-z0-9]/g, '')).join('') !== draft.heard.toLowerCase().replace(/[^a-z0-9]/g, ''));
    if (!best || matches.length > 1 || !isSure(best)) {
      return { ...result, strength: draft.strength?.text ?? '', asks: 'name' };
    }

    let rows = this.rowsOf(best, draft.more);
    const said = [best, ...draft.more];
    if (!said.some((match) => match.brand) && this.ingredients[rows[0]!]!.length > said.length) {
      // Only registered together with something else, which was not said.
      return { ...result, generic: said.map((match) => titled(match.name.toUpperCase())).join(' + '), strength: pick.strength ?? draft.strength?.text ?? '', form: draft.form ? titled(draft.form.toUpperCase()) : '' };
    }
    if (draft.salts.length) {
      const salted = rows.filter((row) => draft.salts.every((salt) => this.drugs[row]!.generic.toLowerCase().includes(salt)));
      if (salted.length) rows = salted;
    }
    const counted = this.unitOf(draft);
    const family = draft.form ?? counted;
    const inForm = family ? rows.filter((row) => this.inFamily(row, family)) : rows;
    const slow = (list: number[]) => list.filter((row) => familyOf(this.drugs[row]!.form) === 'Extended-Release Tablet');
    // "Ventolin nebule" when only the syrup is registered under that name.
    const otherForm = draft.form !== undefined && !inForm.length;
    if (inForm.length) rows = inForm;
    if (draft.slow && slow(rows).length) rows = slow(rows);

    this.settleStrength(result, draft, pick, rows, otherForm);
    if (result.strength) {
      const key = strengthKey(listedStrength(result.strength));
      const strong = rows.filter((row) => strengthKey(listedStrength(this.drugs[row]!.strength)) === key);
      if (strong.length) rows = strong;
    }
    if (otherForm) result.form = pick.form ?? titled(draft.form!.toUpperCase());
    else this.settleForm(result, draft, pick, rows, family);
    this.nameIt(result, best, best.brand || draft.more.some((other) => other.brand), rows);
    return result;
  }

  /** "One cap three times a day" says that it is a capsule. */
  private unitOf({ sig }: Draft) {
    const at = sig.findIndex((word, i) => (word.number || /^(half|isang|dalawang)$/.test(word.text)) && /^(tablet|capsule|drops|sachet|suppository|nebule)$/.test(formWord(sig[i + 1]?.text) ?? ''));
    return at < 0 ? undefined : formWord(sig[at + 1]!.text);
  }

  private inFamily(row: number, family: string) {
    const form = this.drugs[row]!.form.toLowerCase();
    if (family === 'eye drops') return familyOf(form) === 'Eye Drops';
    if (family.startsWith('eye')) return /eye|ophthalmic/.test(form);
    if (family.startsWith('ear')) return /\bear\b|otic/.test(form);
    return familyOf(form).toLowerCase().includes(family) || form.includes(family);
  }

  private settleStrength(result: HeardMedicine, draft: Draft, pick: Pick, rows: number[], otherForm: boolean) {
    const byKey = new Map<string, { amounts: Amount[]; names: Map<string, number>; count: number }>();
    for (const row of rows) {
      const text = this.drugs[row]!.strength;
      const amounts = listedStrength(text);
      if (!amounts.length) continue;
      const key = strengthKey(amounts);
      const kept = byKey.get(key) ?? { amounts, names: new Map<string, number>(), count: 0 };
      const name = text.replace(/\s*\([^)]*\)?/g, '').replace(/\s*\/\s*/g, '/').replace(/(\d)(?=(mg|mcg|g|mL|IU)\b)/g, '$1 ').trim();
      kept.names.set(name, (kept.names.get(name) ?? 0) + 1);
      kept.count++;
      byKey.set(key, kept);
    }
    const all = [...byKey.values()].sort((a, b) => b.count - a.count).map((kept) => ({ ...kept, name: [...kept.names].sort((a, b) => b[1] - a[1])[0]![0] }));
    const said = draft.strength;
    // Long recipes are no help as a choice, and one entry among hundreds is mostly a slip in the list.
    const known = all.filter((option) => option.name.length <= 40);
    const total = all.reduce((sum, option) => sum + option.count, 0);
    const rare = (option: (typeof all)[number]) => total >= 100 && option.count <= 2;
    if (pick.strength !== undefined) {
      result.strength = pick.strength;
      return;
    }
    const ask = (why: NonNullable<HeardMedicine['strengthIs']>, options: typeof all) => {
      result.asks = 'strength';
      result.strengthIs = why;
      result.strengths = options.slice(0, 6).map((option) => option.name);
      result.strength = said?.text ?? '';
    };
    if (!said) {
      const usual = known.filter((option) => !rare(option));
      // Vitamins and the like mostly come as recipes, which nobody says.
      if (usual.length > 1 && usual.reduce((sum, option) => sum + option.count, 0) > rows.length / 2) ask('missing', usual);
      else if (otherForm && known.length) ask('missing', known);
      // "Clopidogrel 57": something else was said.
      else if (draft.sig[0]?.number && !DOSES.test(draft.sig[1]?.text ?? '') && !formWord(draft.sig[1]?.text)) ask('missing', known);
      // The only one there is.
      else if (all.length === 1) result.strength = known[0]?.name ?? '';
      return;
    }
    if (!all.length) {
      result.strength = said.text;
      return;
    }
    const fits = all.filter((option) => matchesStart(said.amounts, option.amounts));
    // "Fifty" could be 50 mg or 50 mcg. One among many is a slip in the list.
    const same = fits.filter((option) => option.amounts.length === said.amounts.length);
    const whole = same.filter((option) => option.count * 20 >= same[0]!.count);
    const exact = whole.length === 1 ? whole[0] : undefined;
    const twin = soundsLikeAmount(said.amounts);
    const twins = twin ? all.filter((option) => matchesStart(twin, option.amounts) && option.amounts.length === (exact ?? fits[0])?.amounts.length) : [];
    if (!fits.length) return ask('unlisted', known.filter((option) => !rare(option)));
    if (twins.length) return ask('several', [...(exact ? [exact] : fits), ...twins]);
    if (exact && rare(exact)) return ask('rare', [exact, ...known.filter((option) => !rare(option))]);
    if (exact) result.strength = exact.name;
    // The other half of a combination is not filled in.
    else if (fits.length === 1 && !fits[0]!.amounts.slice(said.amounts.length).some(({ unit }) => unit === 'mg')) result.strength = fits[0]!.name;
    else ask('several', fits);
  }

  private settleForm(result: HeardMedicine, draft: Draft, pick: Pick, rows: number[], family: string | undefined) {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const name = familyOf(this.drugs[row]!.form);
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    let names = [...counts].sort((a, b) => b[1] - a[1]).map(([name]) => name);
    if (pick.form !== undefined) result.form = pick.form;
    else if (family && !draft.slow && names.length > 1) {
      const plain = names.find((name) => name.toLowerCase() === family) ?? names.find((name) => name.toLowerCase().includes(family));
      if (plain) names = [plain];
    }
    if (pick.form === undefined && names.length === 1) result.form = names[0]!;
    else if (pick.form === undefined && !names.length && draft.form) result.form = draft.form.charAt(0).toUpperCase() + draft.form.slice(1);
    result.forms = names.length > 1 ? names.slice(0, 5) : [];
  }

  private nameIt(result: HeardMedicine, { name }: Match, brand: boolean, rows: number[]) {
    const most = (values: string[]) => {
      const counts = new Map<string, number>();
      for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
      return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    };
    const drugs = rows.map((row) => this.drugs[row]!);
    // "Vitex negundo L. (Lagundi Leaf)" was asked for by the name in brackets.
    result.generic = titled(most(drugs.map((drug) => (!brand && !bare(drug.generic).toLowerCase().includes(name) && drug.generic.toLowerCase().includes(name) ? drug.generic : bare(drug.generic) || drug.generic))));
    if (!brand) return;
    result.brand = most(drugs.map((drug) => drug.brand));
    const own = drugs.filter((drug) => drug.brand === result.brand && (!result.form || familyOf(drug.form) === result.form));
    const forms = new Set(own.map((drug) => drug.form));
    // The registration number says which product it is, so it is only kept when there is one.
    if (own.length === 1 && !result.asks && (!result.strength || strengthKey(listedStrength(own[0]!.strength)) === strengthKey(listedStrength(result.strength)))) {
      result.reg = own[0]!.reg;
      result.strength = own[0]!.strength;
    }
    if (forms.size === 1 && result.form) result.form = own[0]!.form;
  }

  private option(match: Match, more: Match[]): NameOption {
    const row = this.rowsOf(match, more)[0] ?? match.rows[0]!;
    const own = match.brand ? this.ingredients[row]! : [match, ...more].filter((other) => !other.brand).map((other) => other.name);
    return { name: match.name, brand: match.brand, ingredients: own };
  }
}
