/**
 * Turns running speech into medicines: "amoxicillin 500 mg capsule, one cap three times a day for seven
 * days, twenty one, next losartan 50". Names are compared by sound with the FDA list. When two names
 * could be meant, or a strength is not registered, the doctor is asked; nothing is guessed.
 */
import type { Drug } from '../drugs/pack';
import { difference, farApart, sounds, tallyOf } from './sound';
import { isUnit, listedStrength, matchesStart, saidStrength, soundsLikeAmount, strengthKey, type Amount } from './strength';
import { wordsOf, type Word } from './words';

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
const FILLER = set('uh um ah oh okay ok please and also then add give prescribe start the a an of with plus medicine medication drug number one i need want for');
/** Words of directions, which never begin the name of a medicine there. */
const DIRECTIONS = set(
  'a an the and or of to in on at as by for with without from until before after during every each per once twice thrice daily day days week weeks month months hour hours hourly minute minutes time times morning noon afternoon evening night nightly bedtime am pm meal meals breakfast lunch dinner supper food water milk take apply instill inject give use put inhale dissolve chew swallow drink place needed only if when needed pain fever cough itch itching cold dizziness vomiting headache sleep left right both eye eyes ear ears nose nostril skin mouth tongue area affected drop drops puff puffs spray sprays teaspoon teaspoons tablespoon tablespoons half quarter then stop continue finish same more less total sig signa directions oral orally by mouth sa umaga gabi tanghali kada araw beses isang dalawang pagkatapos kumain bago alternate other loading dose doses first second third last take maximum max prn bid tid qid od hs ac pc relief',
);
const NOT_NEXT = set('day week month morning visit dose hour');

const FORM_WORDS: [RegExp, string][] = [
  [/^tab(let)?s?$/, 'tablet'], [/^cap(sule|let)?s?$/, 'capsule'], [/^syrups?$/, 'syrup'], [/^suspensions?$/, 'suspension'],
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
  digits: string;
  /** Speeds up the comparison. */
  tally: number[];
  rows: number[];
}
interface Match extends Entry {
  off: number;
}
interface Found {
  matches: Match[];
  used: number;
}

/** A medicine being put together. */
interface Draft {
  id: number;
  heard: string;
  matches: Match[];
  /** Further names said right after, as in "losartan amlodipine". */
  more: Match[];
  salts: string[];
  strength?: { amounts: Amount[]; text: string };
  form?: string;
  slow?: true;
  quantity: string;
  sig: Word[];
}

const digitsOf = (text: string) => text.replace(/\D/g, '');
const bare = (text: string) => text.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
const titled = (text: string) => (text === text.toUpperCase() ? text.toLowerCase().replace(/(^|[ +/-])[a-z]/g, (start) => start.toUpperCase()) : text);

/** "Losartan Potassium + Amlodipine (as besilate)" is losartan and amlodipine. */
export function ingredientsOf(generic: string): string[] {
  return bare(generic.toLowerCase())
    .split(/\s*(?:[+/,;]| and )\s*/)
    .map((name) => {
      const words = name.replace(/^[^a-z0-9]+|[^a-z0-9)]+$/g, '').split(' ');
      while (words.length > 1 && SALTS.has(words.at(-1)!) && !(words.length === 2 && MINERAL.test(words.join(' ')))) words.pop();
      return words.join(' ');
    })
    .filter((name) => name.length > 2 && !name.startsWith('as '));
}
/** Other names given in brackets, such as Lagundi or Vitamin B1. */
const aliasesOf = (generic: string) =>
  [...generic.toLowerCase().matchAll(/\(([^)]*)\)/g)].map(([, inside]) => inside!.replace(/\s*leaf\s*/g, ' ').trim()).filter((name) => /^[a-z][a-z0-9 -]{4,}$/.test(name) && !name.startsWith('as ') && !name.split(' ').some((word) => SALTS.has(word)));

/** Names further apart than this are not worth offering. */
const FAR = 0.35;
const SLIP = 0.1;
/** Two names this close, which also begin alike, are asked about even when one was heard exactly. */
const ALIKE = 0.24;

export class Ear {
  private readonly entries: Entry[] = [];
  private readonly found = new Map<string, Match[]>();
  private readonly ingredients: string[][];

  /** `drugs` are those that can be prescribed to people now. */
  constructor(private readonly drugs: Drug[]) {
    const byKey = new Map<string, { entry: Entry; names: Map<string, number> }>();
    const add = (name: string, brand: boolean, row: number) => {
      const sound = sounds(name);
      if (sound.length < 3 || name.length > 60) return;
      const digits = digitsOf(name);
      const key = `${brand} ${sound} ${digits}`;
      let kept = byKey.get(key);
      if (!kept) byKey.set(key, (kept = { entry: { name, brand, sound, digits, tally: tallyOf(sound), rows: [] }, names: new Map() }));
      kept.names.set(name, (kept.names.get(name) ?? 0) + 1);
      if (kept.entry.rows.at(-1) !== row) kept.entry.rows.push(row);
    };
    const generics = new Map<string, { parts: string[]; aliases: string[] }>();
    this.ingredients = drugs.map(({ generic, brand }, row) => {
      let known = generics.get(generic);
      if (!known) generics.set(generic, (known = { parts: [...new Set(ingredientsOf(generic))], aliases: aliasesOf(generic) }));
      for (const name of known.parts) add(name, false, row);
      if (known.parts.length === 1) for (const name of known.aliases) add(name, false, row);
      const own = bare(brand);
      if (own && own.toLowerCase() !== 'none') add(own, true, row);
      return known.parts;
    });
    for (const { entry, names } of byKey.values()) {
      entry.name = [...names].sort((a, b) => b[1] - a[1])[0]![0];
      this.entries.push(entry);
    }
  }

  /** `said` only ever grows, so a medicine keeps its `id` and with it what was picked. */
  hear(said: string, picks: Picks = {}): HeardSpeech {
    const { drafts, left } = this.split(wordsOf(said));
    return {
      medicines: drafts.filter((draft) => !picks[draft.id]?.removed).map((draft) => this.settle(draft, picks[draft.id] ?? {})),
      left: left.join(' '),
    };
  }

  private match(text: string): Match[] {
    let matches = this.found.get(text);
    if (!matches) {
      const sound = sounds(text);
      const digits = digitsOf(text);
      const tally = tallyOf(sound);
      matches = [];
      if (sound.length > 2) {
        for (const entry of this.entries) {
          if (farApart(tally, entry.tally, FAR * Math.max(sound.length, entry.sound.length))) continue;
          const off = difference(sound, entry.sound, FAR) + (digits === entry.digits ? 0 : 0.2);
          // Short brand names sound like too many words.
          if (off <= FAR && !(entry.brand && off > 0 && entry.sound.length < 5)) matches.push({ ...entry, off });
        }
        matches.sort((a, b) => a.off - b.off || Number(a.brand) - Number(b.brand) || b.rows.length - a.rows.length);
      }
      this.found.set(text, matches);
    }
    return matches;
  }

  /** The name that starts at `from`, in up to four words. */
  private nameAt(words: Word[], from: number): Found | undefined {
    let best: Found | undefined;
    let score = FAR + 0.001;
    for (let used = 1; used <= 4; used++) {
      const span = words.slice(from, from + used);
      const last = span.at(-1);
      if (span.length < used || !last || last.number || last.pause || isUnit(last.text) || last.text === '/' || (used > 1 && formWord(last.text))) break;
      const matches = this.match(span.map((word) => word.text).join(' '));
      if (!matches.length) continue;
      const off = matches[0]!.off;
      // A longer stretch wins when it fits as well.
      if (off < score - 1e-9 || (off <= score + 0.02 && off <= SLIP)) {
        best = { matches, used };
        score = off;
      }
    }
    return best;
  }

  private split(words: Word[]) {
    const drafts: Draft[] = [];
    const left: string[] = [];
    let current: Draft | undefined;
    let head = false;
    let paused = false;
    const text = (from: number, used: number) => words.slice(from, from + used).map((word) => word.text).join(' ');
    const begin = (at: number, used: number, matches: Match[]) => {
      current = { id: words[at]!.at, heard: text(at, used), matches, more: [], salts: [], quantity: '', sig: [] };
      drafts.push(current);
      head = true;
    };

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

      if (!current) {
        let start = i;
        let name = this.nameAt(words, start);
        // "Add a moxicillin": small words may be part of the name or not.
        while ((!name || name.matches[0]!.off > SLIP) && FILLER.has(words[start]?.text ?? '')) {
          start++;
          const later = this.nameAt(words, start);
          if (later && (!name || later.matches[0]!.off < name.matches[0]!.off)) (name = later), (i = start);
        }
        // Without a strength after it, it could be any word, such as the name of a patient.
        const near = name?.matches[0];
        // "Female diabetic amoxicillin 500 mg": a name that is clear further on wins over a vague one here.
        if (!near || near.off > (near.brand ? 0.04 : SLIP)) {
          let clear = 0;
          for (let ahead = 1; !clear && ahead <= 3; ahead++) {
            const before = words[i + ahead - 1];
            if (!before || before.number || before.pause) break;
            if (DIRECTIONS.has(words[i + ahead]?.text ?? '')) continue;
            const later = this.nameAt(words, i + ahead)?.matches[0];
            if (later && later.off <= 0.05 && later.sound.length > 4) clear = ahead;
          }
          if (clear) {
            left.push(text(i, clear));
            i += clear;
            continue;
          }
        }
        if (name && near && (near.off <= (near.brand ? 0.05 : 0.15) || this.strengthFollows(words, i + name.used, true))) {
          begin(i, name.used, name.matches);
          i += name.used;
          continue;
        }
        // An unknown name is only believed when a strength follows it.
        i = Math.max(i, start < words.length ? start : i);
        const unknown = [1, 2, 3].find((used) => words.slice(i, i + used).every((other) => !other.number && !other.pause && !isUnit(other.text)) && words[i + used]?.number && isUnit(words[i + used + 1]?.text));
        if (unknown && words[i]) {
          begin(i, unknown, name?.matches ?? []);
          i += unknown;
        } else {
          if (words[i]) left.push(words[i]!.text);
          i++;
        }
        continue;
      }

      const draft: Draft = current;
      if (head) {
        if (SALTS.has(word.text) || (word.text === 'as' && SALTS.has(next ?? ''))) {
          if (word.text !== 'as') draft.salts.push(word.text);
          i++;
          continue;
        }
        const strength = !draft.strength && saidStrength(words, i);
        // A bare number, or units as of insulin, is only a strength when it is registered.
        if (strength && ((strength.amounts[0]!.unit && strength.amounts[0]!.unit !== 'iu') || this.isListed(draft, strength.amounts))) {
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
        const other = words[i + joins] && !words[i + joins]!.number && !DIRECTIONS.has(words[i + joins]!.text) ? this.nameAt(words, i + joins) : undefined;
        if (other && other.matches[0]!.off <= SLIP && !draft.strength && this.together(draft, other.matches[0]!)) {
          draft.more.push(other.matches[0]!);
          draft.heard += ` ${text(i + joins, other.used)}`;
          i += joins + other.used;
          continue;
        }
        if (joins) {
          i++;
          continue;
        }
      }

      const begins = this.begins(words, i, afterPause);
      if (begins) {
        while (/^(and|then|plus|also|with)$/.test(draft.sig.at(-1)?.text ?? '')) draft.sig.pop();
        begin(i, begins.used, begins.matches);
        i += begins.used;
        continue;
      }
      if (/^(quantity|qty|dispense|total|number)$/.test(word.text)) {
        const at = words[i + 1]?.text === 'of' ? i + 2 : i + 1;
        if (words[at]?.number) {
          draft.quantity = words[at]!.text;
          i = at + 1 + (/^(pieces?|pcs?)$/.test(words[at + 1]?.text ?? '') || formWord(words[at + 1]?.text) ? 1 : 0);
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
      if (!/^(sig|signa|directions)$/.test(word.text)) draft.sig.push(word);
      i++;
    }
    for (const draft of drafts) this.takeQuantity(draft);
    return { drafts, left };
  }

  /** A number at the very end, after full directions, is the quantity: "… for 7 days, 21". */
  private takeQuantity(draft: Draft) {
    const { sig } = draft;
    if (draft.quantity || sig.length < 4) return;
    const unit = formWord(sig.at(-1)!.text) ? 1 : 0;
    const number = sig.at(-1 - unit)!;
    const before = sig.at(-2 - unit)!.text;
    const dosed = sig.slice(0, -2).some((word, i) => word.number && formWord(sig[i + 1]?.text));
    if (!number.number || (unit && !dosed && !/^(days?|weeks?|months?)$/.test(before)) || /^(for|every|each|to|take|give|apply|x|by|then|per|or|and)$/.test(before)) return;
    draft.quantity = number.text;
    sig.splice(sig.length - 1 - unit);
  }

  private strengthFollows(words: Word[], at: number, withUnit = false) {
    while (SALTS.has(words[at]?.text ?? '') || formWord(words[at]?.text)) at++;
    return words[at]?.number === true && (!withUnit || isUnit(words[at + 1]?.text));
  }

  /** Whether another medicine starts within the directions of this one. */
  private begins(words: Word[], at: number, afterPause: boolean): Found | undefined {
    const word = words[at]!;
    if (word.number || formWord(word.text) || isUnit(word.text) || (!afterPause && DIRECTIONS.has(word.text))) return undefined;
    const name = this.nameAt(words, at);
    if (!name) return undefined;
    const [best] = name.matches;
    // "Am load a pin 5 mg" after a pause is amlodipine, although "am" is a word of directions.
    if (DIRECTIONS.has(word.text)) return name.used > 1 && best!.off <= SLIP && this.strengthFollows(words, at + name.used) ? name : undefined;
    const long = best!.sound.length > 4;
    const strong = long && best!.off <= 0.05 && (!best!.brand || afterPause || this.strengthFollows(words, at + name.used));
    const likely = best!.off <= 0.25 && this.strengthFollows(words, at + name.used, true);
    return strong || likely || (afterPause && long && best!.off <= 0.15) ? name : undefined;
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

  /** The names worth asking about. */
  private offered(matches: Match[], more: Match[] = [], strength?: Amount[]): Match[] {
    const [best] = matches;
    if (!best) return [];
    const exact = best.off <= SLIP;
    const alike = matches.filter((match) => {
      if (match === best) return true;
      // Names registered once or twice are mostly misspellings of a common one.
      if (match.off > 0 && (match.rows.length < 3 || match.rows.length < best.rows.length / 50)) return false;
      if (!exact) return match.off <= best.off + 0.08 && (!match.brand || match.off <= best.off);
      // Another spelling, or the same name with a salt.
      if (match.off <= 0.05 && best.off <= 0.05) return false;
      if (/^vitamin/.test(best.name)) return false;
      const [short, long] = [match.name.toLowerCase(), best.name.toLowerCase()].sort((a, b) => a.length - b.length);
      if (long!.startsWith(`${short} `)) return false;
      if (match.brand && !best.brand) return false;
      const apart = difference(match.sound, best.sound, ALIKE);
      if (best.brand) return apart <= 0.12 && match.sound[0] === best.sound[0];
      return apart > 0.05 && apart <= ALIKE && match.sound.slice(0, 3) === best.sound.slice(0, 3);
    });
    // The nearest one is always asked about; others only when they come in the strength that was said.
    return alike.filter((match, i) => i < 2 || !exact || !strength || this.comesIn(match, more, strength)).slice(0, 4);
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
      const picked = this.entries.find((entry) => entry.name === pick.name);
      if (!picked) {
        // Kept as it was said.
        const strength = pick.strength ?? draft.strength?.text ?? '';
        return { ...result, generic: pick.name.charAt(0).toUpperCase() + pick.name.slice(1), strength, form: draft.form ? titled(draft.form.toUpperCase()) : '' };
      }
      matches = [{ ...picked, off: 0 }];
    }
    result.options = matches.map((match) => this.option(match, draft.more));
    const [best] = matches;
    result.inexact = !best || best.off > 0 || (pick.name === undefined && [best, ...draft.more].map((match) => match.name.toLowerCase().replace(/[^a-z0-9]/g, '')).join('') !== draft.heard.toLowerCase().replace(/[^a-z0-9]/g, ''));
    // A brand is less common than a word that sounds like it, so it has to fit better.
    if (!best || matches.length > 1 || best.off > (best.brand ? 0.04 : SLIP)) {
      return { ...result, strength: draft.strength?.text ?? '', asks: 'name' };
    }

    let rows = this.rowsOf(best, draft.more);
    if (draft.salts.length) {
      const salted = rows.filter((row) => draft.salts.every((salt) => this.drugs[row]!.generic.toLowerCase().includes(salt)));
      if (salted.length) rows = salted;
    }
    const counted = this.unitOf(draft);
    const family = draft.form ?? counted;
    const inForm = family ? rows.filter((row) => this.inFamily(row, family)) : rows;
    const slow = (list: number[]) => list.filter((row) => familyOf(this.drugs[row]!.form) === 'Extended-Release Tablet');
    if (inForm.length) rows = inForm;
    if (draft.slow && slow(rows).length) rows = slow(rows);

    this.settleStrength(result, draft, pick, rows);
    if (result.strength) {
      const key = strengthKey(listedStrength(result.strength));
      const strong = rows.filter((row) => strengthKey(listedStrength(this.drugs[row]!.strength)) === key);
      if (strong.length) rows = strong;
    }
    this.settleForm(result, draft, pick, rows, family);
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

  private settleStrength(result: HeardMedicine, draft: Draft, pick: Pick, rows: number[]) {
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
      // The only one there is.
      else if (all.length === 1) result.strength = known[0]?.name ?? '';
      return;
    }
    if (!all.length) {
      result.strength = said.text;
      return;
    }
    const fits = all.filter((option) => matchesStart(said.amounts, option.amounts));
    const exact = fits.find((option) => option.amounts.length === said.amounts.length);
    const twin = soundsLikeAmount(said.amounts);
    const twins = twin ? all.filter((option) => matchesStart(twin, option.amounts) && option.amounts.length === (exact ?? fits[0])?.amounts.length) : [];
    if (!fits.length) return ask('unlisted', known.filter((option) => !rare(option)));
    if (twins.length) return ask('several', [...(exact ? [exact] : fits), ...twins]);
    if (exact && rare(exact)) return ask('rare', [exact, ...known.filter((option) => !rare(option))]);
    if (exact) result.strength = exact.name;
    else if (fits.length === 1) result.strength = fits[0]!.name;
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
    if (own.length === 1 && !result.asks) {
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
