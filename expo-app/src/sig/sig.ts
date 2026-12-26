/**
 * Reads a sig the way doctors type it, such as "1 tab bid pc x 7 days". Everything it needs is in the app: the
 * list and the patterns of shorthand, and which meanings go with which dosage form. Where a shorthand has
 * several meanings they are weighed together with the rest of the sentence. What is not known stays exactly as typed.
 */
import { endsWithMeals, stands, withMeals } from './beside';
import { fit, formsOf, formsSaid, narrow, type Forms } from './forms';
import { readRule } from './rules';
import { CAREFUL, score, type Kind, type Place, type Sense } from './senses';
import { SHORTHAND, WAITING } from './shorthand.generated';

/** What is known about the medicine that the sig is for. */
export interface Medicine {
  generic: string;
  form?: string;
  forms: Forms;
}

interface Meaning extends Sense {
  /** What to look up for the dosage form, where `writes` says more than that. */
  about?: string;
  /** Never written without asking. */
  weak?: boolean;
}

/** A stretch of the sig: one word, or a few that mean something together. */
export interface Part {
  raw: string;
  /** Lower case, without the punctuation around it. */
  typed: string;
  before: string;
  after: string;
  /** Typed against the number before it, as in "1tab". */
  glued?: boolean;
  number?: boolean;
  /** Already in full words. */
  plain?: Kind;
  /** What it can mean here, likeliest first. */
  options: Meaning[];
  /** The doctor has to say which. */
  ask?: boolean;
  /** Not known, but it looks like an abbreviation: `why` after "for", `caps` when typed in capitals. */
  look?: 'why' | 'caps';
}

export interface Choice {
  /** Place of the part in the sig. */
  at: number;
  typed: string;
  labels: string[];
}

export interface Reading {
  /** The sig in full words. Missing while something is ambiguous, or when it would change nothing. */
  text?: string;
  /** Shorthand with several meanings here. */
  choices: Choice[];
}

const UNIT_WORDS = 'tablet capsule caplet softgel drop puff spray nebule ampoule vial suppository pessary patch sachet lozenge bottle inhalation unit'.split(' ');
const listed = new Map<string, Meaning[]>();
/** Full words and what they say, so that "in the right eye" counts as much as "OD". */
const plain = new Map<string, Meaning>();
const say = (kind: Kind, writes: string, words = writes) => plain.set(words.toLowerCase(), { kind, writes });
for (const line of SHORTHAND.split('\n')) {
  const [shorthand, ...meanings] = line.split('\t');
  listed.set(shorthand!, meanings.map((meaning) => {
    const kind = meaning.slice(0, meaning.indexOf(':')) as Kind;
    const writes = meaning.slice(kind.length + 1);
    const own: Meaning = { kind: writes === 'left' || writes === 'right' ? 'side' : kind === 'form' && UNIT_WORDS.includes(writes) ? 'unit' : writes === 'mL' || writes === 'teaspoon' || writes === 'tablespoon' || writes === 'unit' || writes === 'international unit' ? 'unit' : kind, writes };
    if (own.writes.length > 3 && !['medicine', 'word', 'small word', 'disorder', 'finding'].includes(own.kind)) say(own.kind, own.writes);
    return own;
  }));
}
for (const unit of [...UNIT_WORDS, 'teaspoon', 'tablespoon']) for (const words of [unit, many(unit)]) say('unit', unit, words);
say('unit', 'mL', 'ml');
for (const side of ['right', 'left', 'both', 'each', 'affected']) for (const at of ['eye', 'eyes', 'ear', 'ears', 'nostril', 'nostrils', 'arm', 'side']) say('site', `${side} ${at}`);
for (const often of ['daily', 'once daily', 'twice daily', 'three times daily', 'four times daily', '2 times a day', '3 times a day', '4 times a day', 'two times a day', 'three times a week', 'nightly', 'weekly', 'monthly', 'every day', 'every other day', 'once', 'hourly']) say('frequency', often);
for (const when of ['every morning', 'every evening', 'every night', 'before bedtime', 'in the evening', 'in the afternoon', 'at night', 'before food', 'after food', 'with meals', 'before breakfast', 'after breakfast']) say('timing', when);
for (const finding of ['pain', 'fever', 'headache', 'cough', 'colds', 'itch', 'itchiness', 'rash', 'nausea', 'vomiting', 'diarrhea', 'dizziness', 'wheezing', 'infection', 'constipation']) say('finding', finding);
// Full words that the list also has.
for (const [words, kind] of Object.entries({ oral: 'route', orally: 'route', topically: 'route', rectally: 'route', vaginally: 'route', sublingually: 'route', bedtime: 'timing', noon: 'timing' } as const)) say(kind, words);
const waiting = new Set(WAITING.split('\n'));
const LONGEST = 5;
const LONG = 500;

/** "every morning" can stand beside "once a day", unlike a second number of times. */
const moment = (meaning: Meaning): Meaning => (/^(every|each) (morning|evening|night)$/.test(meaning.writes) ? { ...meaning, kind: 'timing' } : meaning);

export const readMedicine = (generic: string, form: string, soldAs: readonly string[] = []): Medicine => ({ generic, form, forms: formsOf(form.trim() ? [form] : soldAs, generic) });

const NUMBER = /^#?(\d+([.,]\d+)?|\d+\/\d+|\d*[¼½¾⅓⅔⅛]|one|two|three|four|half|1½|2½)(\s?(-|–|to)\s?(\d+([.,]\d+)?|\d+\/\d+))?$/;
const isMany = (number: string) => !/^(1|0?[.,]\d+|1\/\d+|[¼½¾⅓⅔⅛]|one|half|an?)$/.test(number);
const DOTTED = /^([a-z]\.)+[a-z]?$/i;
const MULTIPLY = /^(unit|duration)$/;

function many(unit: string): string {
  if (/^(mL|half)$/.test(unit)) return unit;
  return unit === 'suppository' ? 'suppositories' : unit === 'pessary' ? 'pessaries' : /(ch|s|x)$/.test(unit) ? `${unit}es` : unit === 'prefilled syringe' ? 'prefilled syringes' : `${unit}s`;
}

function wordsOf(text: string): Part[] {
  return text.trim().split(/\s+/).filter(Boolean).map((raw) => {
    const [, before = '', core = '', after = ''] = /^([("'[]*)(.*?)([,;:.!?)"'\]]*)$/.exec(raw)!;
    const dotted = DOTTED.test(core + after.slice(0, 1));
    // "b.i.d." is "bid".
    const typed = dotted ? core.replace(/\./g, '').toLowerCase() : core.toLowerCase();
    return { raw, before, after: dotted ? after.slice(1) : after, typed, number: NUMBER.test(typed), options: [] };
  });
}

const JOINED_MEALS = /^(od|qd|bid|bd|tid|tds|qid|qds)[ ,/-]*[ap]\/?c(hs)?( ?prn)?$/;

/** One meal by name: "pc bfast". */
const MEAL = /^(ac|pc|p) (bf|bfast|bkfast|bkfst|brkfst|brkfast|breakfast|lunch|dinner|supper|meals?)$/;

/** What a stretch can mean, before the rest of the sentence is looked at. */
function look(typed: string, solid: boolean): Pick<Part, 'options' | 'plain'> | undefined {
  // The sentence decides about these two, and "tab" is a word of its own.
  if (/^[mc]r tab/.test(typed)) return undefined;
  const full = plain.get(typed);
  if (full) return { options: [], plain: moment(full).kind };
  const [, side, meal] = MEAL.exec(typed) ?? [];
  // "bf" is breakfast for a tablet, and can be a breastfeed for drops: that one stays as it was typed.
  if (meal) return { options: meal === 'bf' && !solid ? [] : [{ kind: 'timing', writes: `${side === 'ac' ? 'before' : 'after'} ${/^b/.test(meal) ? 'breakfast' : meal === 'meal' ? 'meals' : meal}` }] };
  if (typed === 'q h s') return { options: listed.get('qhs')!.map(moment) };
  const rule = readRule(typed);
  if (rule) {
    const meaning: Meaning = { kind: rule.kind, writes: rule.label, ...(rule.bare && { weak: true }) };
    return { options: rule.od ? [meaning, { kind: 'site', writes: `right eye ${rule.od}`, about: 'right eye' }] : [meaning] };
  }
  // Half of a phrase that waits must not be written: "nil po" is not "nil by mouth".
  if (typed.includes(' ') && waiting.has(typed) && (listed.get(typed.split(' ')[0]!)?.length ?? 0) < 2) return { options: [] };
  const known = listed.get(typed);
  return known && { options: known.map(moment) };
}

function partsOf(text: string, forms: Forms): Part[] {
  const solid = forms !== undefined && forms.every((form) => form === 'tablet' || form === 'capsule');
  const words = wordsOf(text);
  const parts: Part[] = [];
  for (let i = 0; i < words.length; ) {
    let used = 0;
    for (let n = Math.min(LONGEST, words.length - i); n && !used; n--) {
      const inside = words.slice(i, i + n);
      // Punctuation between the words keeps them apart, but for "bid, prn".
      if (inside.some((word, k) => (k > 0 && word.before) || (k < n - 1 && word.after && !(word.after === ',' && n === 2)))) continue;
      const typed = inside.map((word, k) => word.typed + (k < n - 1 ? word.after : '')).join(' ');
      const found = look(typed, solid);
      // In "od pc bfast" the "pc" goes with the breakfast.
      if (n > 1 && !inside[n - 1]!.after && !MEAL.test(typed) && MEAL.test(`${inside[n - 1]!.typed} ${words[i + n]?.typed}`)) continue;
      // "QIDPC" of an eye medicine has nothing to do with meals.
      if (JOINED_MEALS.test(typed) && !withMeals(forms)) continue;
      if (found && n > 1 && /[ ,][ap]\/?c$/.test(typed) && !endsWithMeals(/,/.test(typed), forms, words[i + n], Boolean(inside[n - 1]!.after))) continue;
      if (!found || (n > 1 && /,/.test(typed) && !found.options.length)) continue;
      used = n;
      parts.push({ raw: inside.map((word) => word.raw).join(' '), typed, before: inside[0]!.before, after: inside[n - 1]!.after, number: n === 1 && inside[0]!.number && !found.options.length, ...found });
    }
    if (!used) {
      const word = words[i]!;
      const [, count = '', unit = ''] = /^(.*[\d½¼¾])([a-zµμ]+)$/.exec(word.typed) ?? [];
      const found = count && NUMBER.test(count) ? look(unit, solid) : undefined;
      if (found && (found.plain === 'unit' || found.options.some(({ kind }) => MULTIPLY.test(kind) || kind === 'measure'))) {
        const cut = word.before.length + count.length;
        parts.push({ raw: word.raw.slice(0, cut), typed: count, before: word.before, after: '', number: true, options: [] });
        parts.push({ raw: word.raw.slice(cut), typed: unit, before: '', after: word.after, glued: true, ...found });
      } else parts.push(word);
      used = 1;
    }
    i += used;
  }
  return parts;
}

const BODY = /^(eyes?|ears?|nostrils?)$/;
const WHY = /^(for|treat|treats|treating|hx|history|s\/p|h\/o|dx|diagnosed|against|due|because|d\/t|2°|prevent|vs|post)$/;
const IF = /^(if|when|with|w\/|until|no|has|without|w\/o|as needed|recurrent|persistent|during|unless|develops?|having|also)$/;
const LINK = /^(and|or|&|\+|,|a|an|the|of|to|severe|mild|acute|chronic|recurrent|suspected|possible|probable|moderate|bad|any|worsening)$/;
const FORM_NOUN = /^(infusion|injections?|fluids?|drip|bolus|push|line|antibiotics?|access|shot|dose|solution|suspension|cannula|site|catheter|form|preparation|syringe)$/;

/** What each part says once the unclear ones have been given a meaning (`undefined`: none). */
function placeOf(parts: Part[], chosen: readonly (Meaning | undefined)[], clauses: readonly number[], at: number, medicine: Medicine): Place {
  const words = (i: number) => (chosen[i] && chosen[i]!.writes !== '=' ? chosen[i]!.writes : parts[i]!.typed);
  const kindOf = (i: number) => (chosen[i] && chosen[i]!.writes !== '=' ? chosen[i]!.kind : parts[i]?.plain);
  const near = (step: number) => [1, 2, 3].flatMap((n) => (clauses[at + n * step] === clauses[at] || (parts[at + n * step] && step < 0 && n === 1 && !parts[at - 1]!.after) ? words(at + n * step).toLowerCase() : []));
  const before = near(-1);
  const taken = new Set<string>();
  let forms = medicine.forms;
  let said: Forms;
  parts.forEach((part, i) => {
    if (i === at) return;
    let kind = kindOf(i);
    let full = words(i);
    if (BODY.test(part.typed) && (kindOf(i - 1) === 'side' || i === at + 1)) [kind, full] = ['site', part.typed];
    // The eye in "r eye" is the place that the "r" is about.
    if (kind && clauses[i] === clauses[at] && !(i === at + 1 && BODY.test(part.typed)) && !linked(parts, Math.min(i, at), Math.max(i, at), kind)) taken.add(kind);
    const mine = kind && formsSaid(kind, kind === 'unit' ? (plain.get(full.toLowerCase())?.writes ?? full) : full);
    if (mine) said = said ? narrow(said, mine) : mine;
  });
  if (said) forms = narrow(forms, said);
  let reason: Place['reason'];
  for (let i = at - 1; i >= 0 && i >= at - 6 && clauses[i] === clauses[at]; i--) {
    const word = words(i);
    if (WHY.test(word)) reason = 'why';
    else if (IF.test(word)) reason = 'if';
    if (reason) break;
    // "for fever, HA", "for severe HA", "for productive cough and HA".
    if (!LINK.test(word) && kindOf(i) !== 'finding' && kindOf(i) !== 'reason' && kindOf(i) !== 'disorder' && (kindOf(i) || parts[i]!.number)) break;
  }
  if (!reason && /^as needed/.test(before[0] ?? '')) reason = 'if';
  const last = parts[at - 1];
  const next = parts[at + 1];
  const mine = parts[at]!;
  if ([...taken].includes('frequency') && parts.some((_, i) => i !== at && clauses[i] === clauses[at] && kindOf(i) === 'frequency' && /twice|three|four|five|six|every \d+ (hours|minutes)/.test(words(i)))) taken.add('several a day');
  const colon = /[:]/.test(mine.after);
  const ends = !colon && (!next || /[,;.)]/.test(mine.after) || belongs(next, FOLLOWS));
  const starts = !last || /[;.:]/.test(last.after) || belongs(last, LEADS);
  return { among: starts && ends, ends, before, after: near(1), counted: Boolean(last?.number && !last.after), reason, taken, forms, generic: medicine.generic, asPlace: standsAsPlace(parts, at, kindOf), besideSite: isBesideSite(parts, at, kindOf), eyeNamed: parts.some((part, i) => i !== at && (/^(eyes?|iop|va|vision|gtts?|ophth)$/.test(part.typed) || (kindOf(i) === 'site' && /eye/.test(words(i))))), tube: [...parts.keys()].some((i) => i !== at && kindOf(i) === 'route' && /tube$/.test(words(i))), rinse: /rinse|mouthwash|gargle/i.test(medicine.form ?? '') };
}

/**
 * "OD" stands where an eye is named: "1 gtt OD", "OD bid", "OD and OS", or at the end when no other eye is named.
 * In "OS QID x 1 wk, OD x 1 wk" and "qid, bid, od" it does not.
 */
function standsAsPlace(parts: Part[], at: number, kindOf: (i: number) => Kind | undefined): boolean {
  const last = parts[at - 1];
  const next = parts[at + 1];
  const mine = parts[at]!;
  const apart = Boolean(last && /[,;.]/.test(last.after));
  if (last && !apart && (kindOf(at - 1) === 'unit' || /^(apply|instill|put|to|in|into|on|ribbon|strip|inch|cm)$/.test(last.typed))) return true;
  if (kindOf(at + 1) === 'frequency' && !mine.after) return true;
  const beside = (i: number, joined: string | undefined) => kindOf(i) === 'site' && joined === ',';
  if (beside(at - 1, last?.after) || beside(at + 1, mine.after)) return true;
  if (next && /^(and|&|\+|then|or)$/.test(next.typed) && kindOf(at + 2) === 'site') return true;
  if (last && /^(and|&|\+|then|or)$/.test(last.typed) && kindOf(at - 2) === 'site') return true;
  return kindOf(at - 1) === 'frequency' && !apart && !parts.some((_, i) => i !== at && kindOf(i) === 'site');
}

/** "1 gtt OS OD" and "1 drop each eye OD": the place is said, and no other dose follows. */
function isBesideSite(parts: Part[], at: number, kindOf: (i: number) => Kind | undefined): boolean {
  const last = parts[at - 1];
  if (!last || last.after || parts[at + 1]?.number) return false;
  return (kindOf(at - 1) === 'site' && kindOf(at - 2) === 'unit') || BODY.test(last.typed);
}

/** "OD and OS" are two places, and "bid to tid" two frequencies, for one dose. */
function linked(parts: Part[], from: number, to: number, kind: string): boolean {
  if (to - from > 2) return false;
  const between = parts[from + 1]!.typed;
  if (kind === 'site') return to - from === 1 ? parts[from]!.after === ',' : /^(and|&|\+|or|then|\/)$/.test(between);
  return kind === 'frequency' && to - from === 2 && /^(to|or|-|–)$/.test(between);
}

/** "x 1 wk," or "for 7 days," ends a step of the treatment. */
const lasts = (parts: Part[], i: number) => /^(for|x) ?\d/.test(parts[i]!.options[0]?.writes ?? parts[i]!.typed) || (parts[i]!.options[0]?.kind === 'duration' && Boolean(parts[i - 1]?.number));

/** A new dose starts a new part: "1 tab od, 2 tabs hs", "then", and so does what follows a duration. */
function clausesOf(parts: Part[]): number[] {
  let clause = 0;
  return parts.map((part, i) => {
    const last = parts[i - 1];
    if (last && (/[;.]/.test(last.after) || part.typed === 'then' || (/,/.test(last.after) && part.number) || (last.typed === 'and' && part.number) || (/,/.test(last.after) && lasts(parts, i - 1)))) clause++;
    return clause;
  });
}

const LEADS = /^(take|give|apply|use|inject|instill|inhale|put|insert|drink|chew|swallow|start|continue|increase|decrease|then|and|&|to|in|into|on|over|tapos|inumin|dose|same|area|site|now|sterile|at|from)$/;
const FOLLOWS = /^(x|for|then|and|&|\+|or|with|w\/|until|after|before|if|when|till|while|at|by|every|per|only|max|hold|to|in|into|on|under|over|take|tapos|para|sa|pag|mwf|tths?|c|am|pm|in am|in pm|kung|habang|bago|pagkatapos|umaga|gabi|hapon|tanghali|lang|kapag|lalo|prior|during|starting|start|stop|today|tomorrow|now|total|dispense|disp|no|not|do|avoid|continue|as|but|except|maintain|via|the|shake|wait|=|-|–|\/|\(|once|using|since|because|due|once|recheck|monitor|follow|ff|may|repeat|even|regardless|daily|everyday)$/;
const AMOUNT = /^[<>~]?\d[\d.,/-]*[a-zµμ%]*(\/[a-z0-9.]+)*$/;
/** Is this word part of directions? */
const belongs = (part: Part, small: RegExp) => Boolean(part.number || part.plain || part.options.length || AMOUNT.test(part.typed) || waiting.has(part.typed) || small.test(part.typed));

const MOST = 2000;

export function readSig(text: string, medicine: Medicine): Part[] {
  // Directions are never this long. A page that was pasted by mistake would hold up the app.
  if (text.length > LONG) return [];
  const parts = partsOf(text, medicine.forms);
  // An hour is only an hour after a number: "4 h", "every h".
  parts.forEach((part, i) => {
    const last = parts[i - 1];
    if (part.options[0]?.kind === 'duration' && !/^(for|x)/.test(part.options[0].writes) && (!last?.number || last.after) && !/^(q|every|per|a)$/.test(last?.typed ?? '')) part.options = [];
    const [only] = part.options;
    // A route or a place that this medicine cannot have is some other abbreviation. Tablets are also put under the tongue, crushed for a tube and so on.
    if (part.options.length === 1 && (only?.kind === 'route' || only?.kind === 'site') && !/tongue|cheek|tube|rectum|vagina/.test(only.writes) && fit(`${only.kind}:${only.writes}`, medicine.forms) === 'no') part.options = [];
    // "OD ear".
    if (/^(od|os)$/.test(part.typed) && /^ears?$/.test(parts[i + 1]?.typed ?? '')) part.options = [];
    if (part.typed === 'q' && !(parts[i + 1]?.number || /^(other|hour|day|night|morning|evening|week|month|meal|(mon|tues|wednes|thurs|fri|satur|sun)day|mwf|tths?)$/.test(parts[i + 1]?.typed ?? ''))) part.options = [];
  });
  const lower = text.toLowerCase();
  const about = `${medicine.generic} ${medicine.form ?? ''}`.toLowerCase();
  const doubted = new Set<number>();
  const standing = parts.map((part, i) => !part.options.length || stands(parts, i, medicine.forms, about, lower));
  parts.forEach((part, i) => {
    if (!standing[i]) part.options = [];
    else if (standing[i] === 'ask') doubted.add(i);
  });
  const clauses = clausesOf(parts);
  const open = parts.flatMap((part, i) => (part.options.length > 1 || (doubted.has(i) && part.options.length) || part.options[0]?.weak || (part.options.length === 1 && (CAREFUL.test(part.typed) || /^(hs|sos)$/.test(part.typed))) ? [i] : []));
  const first = parts.map((part, i) => (open.includes(i) ? undefined : part.options[0]));

  // Every way to read the unclear ones together. The ways that leave the fewest without a meaning count.
  let ways: (Meaning | undefined)[][] = [first];
  for (const i of open) {
    const more = ways.flatMap((way) => [...parts[i]!.options, undefined].map((option) => way.map((old, k) => (k === i ? option : old))));
    if (more.length > MOST) break;
    ways = more;
  }
  let fewest = Infinity;
  let best = new Map<number, Map<Meaning, number>>();
  for (const way of ways) {
    const scores = open.map((i) => {
      const meaning = way[i];
      if (!meaning) return -1;
      if (meaning.weak) return 1;
      const shorthand = parts[i]!.typed.replace(/\./g, '');
      return score(/^(od|qd)\b/.test(shorthand) ? 'od' : shorthand, meaning.about ? { ...meaning, writes: meaning.about } : meaning, placeOf(parts, way, clauses, i, medicine));
    });
    if (scores.includes(0)) continue;
    const without = scores.filter((value) => value < 0).length;
    if (without > fewest) continue;
    if (without < fewest) [fewest, best] = [without, new Map()];
    open.forEach((i, k) => {
      if (scores[k]! < 0) return;
      const mine = best.get(i) ?? best.set(i, new Map()).get(i)!;
      mine.set(way[i]!, Math.max(mine.get(way[i]!) ?? 0, scores[k]!));
    });
  }
  for (const i of open) {
    const part = parts[i]!;
    const ranked = [...(best.get(i) ?? [])].sort((a, b) => b[1] - a[1]);
    const [top, second] = ranked;
    // "AS" is also an ordinary word, so the left ear is always asked.
    const word = /^a\.?s\.?$/.test(part.typed) && top?.[0].writes !== '=';
    const sure = !doubted.has(i) && !word && top !== undefined && top[1] === 3 && (second?.[1] ?? 0) < 3;
    const left = (sure ? [top] : ranked).map(([meaning]) => meaning).filter(({ writes }) => writes !== '=');
    part.options = left;
    if (left.length && !sure) {
      part.ask = true;
      // Both are offered for an eye medicine, also where only one of them fits the rest.
      const { typed } = part;
      if (typed === 'od' && (!medicine.forms || fit('site:right eye', medicine.forms) === 'yes')) part.options = [...left, ...(listed.get('od') ?? []).filter(({ writes }) => !left.some((meaning) => meaning.writes === writes))];
    }
  }

  const shouting = text === text.toUpperCase();
  parts.forEach((part, i) => {
    if (part.options.length || part.plain || part.number || !/^[a-z][a-z0-9/&-]{1,9}$/.test(part.typed)) return;
    const last = parts[i - 1]?.typed ?? '';
    const core = part.raw.slice(part.before.length, part.raw.length - part.after.length);
    const capitals = !shouting && core === core.toUpperCase();
    if (/^(for|prn|if|hx|s\/p|h\/o|dx)$/.test(last) || /^as needed for$/.test(last)) part.look = 'why';
    else if (capitals && !waiting.has(part.typed)) part.look = 'caps';
    else if (waiting.has(part.typed) && capitals) part.look = 'caps';
  });
  return parts;
}

const PREPOSITION = /^(at|in|into|on|by|with|before|after|to|through|for|every|between|under)$/;

/** The words for a meaning in its place, or `undefined` to leave what was typed. */
function wordsFor(parts: Part[], i: number, { kind, writes }: Meaning): string | undefined {
  const last = parts[i - 1]?.typed ?? '';
  const next = parts[i + 1];
  if (kind === 'unit' || kind === 'duration' && !/^for /.test(writes)) {
    const count = parts[i - 1]?.number && !parts[i - 1]!.after ? last : '';
    return count && (isMany(count) || (parts[i - 2]?.number && !parts[i - 2]!.after && /\/|[¼½¾⅓⅔⅛]/.test(count))) ? many(writes) : !count && /^(gtts|tabs|caps)$/.test(parts[i]!.typed) ? many(writes) : writes;
  }
  if (kind === 'duration') return last === 'for' || last === 'x' ? writes.slice(4) : writes;
  if (kind === 'site') {
    if (/^(to|in|on|into|over|onto|the|each|per|both|of|at)$/.test(last)) return /^(both|each)/.test(writes) || last === 'the' ? writes : `the ${writes}`;
    const at = /area/.test(writes) ? 'to' : 'in';
    return /^(both|each)/.test(writes) ? `${at} ${writes}` : `${at} the ${writes}`;
  }
  if (kind === 'route' && next && (next.plain === 'unit' || FORM_NOUN.test(next.typed) || (next.options.length === 1 && ['unit', 'form'].includes(next.options[0]!.kind))) && !parts[i]!.after) return undefined;
  // "1 patch TD" names the patch already.
  if (kind === 'route' && /patch$/.test(writes) && parts.some((part, k) => k !== i && (part.typed === 'patch' || part.options[0]?.writes === 'patch' || part.plain === 'unit' && /^patch/.test(part.typed)))) return undefined;
  // "switch to MDI", "flush NGT", "slow IV".
  if (kind === 'route' && /^(to|from|with|w\/|the|no|flush|on|for|of|if|slow|deep|without|w\/o|and|&|or|start|stop)$/.test(last)) return undefined;
  const [lead, ...rest] = writes.split(' ');
  // "at hs", "in the am", "every am", "before hs".
  if (kind === 'timing' && PREPOSITION.test(lead!)) {
    const bare = rest.join(' ').replace(/^the /, '');
    if (last === lead || (/^(at|in)$/.test(lead!) && /^(before|b4|bef|after|every|each|around|until|till?|this|by|from|to|since|post|past)$/.test(last))) return bare;
    if (last === 'the' && lead === 'in') return bare;
  }
  return writes;
}

/** The part before says "via", which the words of the route already say. */
const says = (part: Part | undefined, option: Meaning | undefined) => option?.kind === 'route' && /^(via|per|thru|by)$/.test(part?.typed ?? '') && /^(by|into|on|through|under|between) /.test(option.writes);

/** The answer that leaves a shorthand as it was typed. */
export const KEEP = '=';

const oneSpace = (text: string) => text.replace(/\s+/g, ' ').trim();

/** `picked` holds the doctor's answers, by the place of the part. */
export function write(parts: Part[], typedText: string, picked: Readonly<Record<number, string>> = {}): Reading {
  if (!parts.length) return { choices: [] };
  const chosen = parts.map((part, i): Meaning | undefined => {
    const label = picked[i];
    if (label === KEEP) return undefined;
    if (label !== undefined) return part.options.find(({ writes }) => writes === label) ?? { kind: 'reason', writes: label };
    return part.ask ? undefined : part.options[0];
  });
  const choices = parts.flatMap((part, at) => (part.ask && !chosen[at] && picked[at] !== KEEP ? [{ at, typed: part.typed, labels: part.options.map(({ writes }) => writes) }] : []));
  if (choices.length) return { choices };

  let sentence = '';
  parts.forEach((part, i) => {
    if (says(part, chosen[i + 1])) return;
    const meaning = chosen[i];
    const typed = part.raw.slice(part.before.length, part.raw.length - part.after.length);
    const full = meaning && wordsFor(parts, i, meaning);
    const text = full === undefined || full.toLowerCase() === typed.toLowerCase() ? typed : full;
    const space = !sentence || (part.glued && text === typed) ? '' : ' ';
    sentence += space + part.before + text + part.after;
  });
  // "ii tabs" starts with a number.
  const text = /^i{1,3}v? /.test(sentence) ? sentence : sentence.replace(/^[a-z]/, (letter) => letter.toUpperCase());
  return text.toLowerCase() === oneSpace(typedText).toLowerCase() ? { choices } : { choices, text };
}

/** Directions in full words that an unfinished word can become, the usual ones first. */
const ENDINGS = [...new Set([
  'once a day', 'twice a day', 'three times a day', 'four times a day', 'every morning', 'every night', 'every other day', 'every 4 hours', 'every 6 hours', 'every 8 hours', 'every 12 hours',
  'at bedtime', 'before meals', 'after meals', 'before breakfast', 'after breakfast', 'as needed', 'as directed', 'by mouth',
  ...[...listed.values()].flat().filter(({ kind }) => ['frequency', 'timing', 'condition', 'route'].includes(kind)).map(({ writes }) => writes),
])];

/** Ways to finish the last words, each as the whole sig. */
export function finish(text: string, parts: Part[]): { label: string; text: string }[] {
  const last = parts.at(-1);
  if (!last || last.options.length || last.number || last.after || /\s$/.test(text)) return [];
  const words = text.split(' ');
  for (let n = Math.min(3, words.length); n; n--) {
    const start = words.slice(-n).join(' ');
    const term = start.toLowerCase();
    if (term.length < 3 || !/^[a-z]/.test(term) || (n === 1 && /^(for|the|and|with|take)$/.test(term))) continue;
    const found = ENDINGS.filter((ending) => ending.startsWith(term) && ending !== term).slice(0, 4);
    if (found.length) return found.map((label) => ({ label, text: text.slice(0, text.length - start.length) + label }));
  }
  return [];
}
