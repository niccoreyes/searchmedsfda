/**
 * Builds a sig part by part: how much, where, how often, when, how long. The wording is common English
 * for a dosage form, in the same order for every medicine. It says nothing about which dose is right,
 * and shorthand is not explained here: SNOMED CT does that, see `sig.ts`.
 */
import { groupOf, wholeUnits } from './quantity';

interface Medicine {
  generic: string;
  strength: string;
  form: string;
}

const KINDS = ['place', 'often', 'when', 'needed', 'length'] as const;
type Kind = (typeof KINDS)[number];

export interface PartRow {
  /** What the row answers, for screen readers. */
  about: string;
  choices: { title: string; /** The whole sig with this part. What was typed stays as it is in front. */ text: string }[];
}

interface Kit {
  /** Shown while the sig is empty. */
  amounts: string[];
  /** Words after a typed number, singular. */
  units: string[];
  places: string[];
  often?: string[];
  /** The only frequency that is ever offered. */
  only?: string;
  /** Swallowed, so meals matter. `undefined` when the form is not known. */
  meals?: boolean;
  /** Said instead of amounts, where the dose belongs to one patient. */
  note?: string;
}

const EYES = ['in the right eye', 'in the left eye', 'in both eyes'];
const EARS = ['in the right ear', 'in the left ear', 'in both ears'];
const PLACES = [...EYES, ...EARS, 'in each nostril', 'to the affected area', 'to the skin', 'under the tongue', 'into the vagina', 'into the rectum', 'by nebulizer', 'by mouth'];
const A_DAY = ['once a day', 'twice a day', 'three times a day', 'four times a day'];
const OFTEN = [...A_DAY, 'at bedtime', 'every 4 hours', 'every 6 hours', 'every 8 hours', 'every 12 hours', 'every morning', 'every night', 'every other day', 'every 3 days', 'once a week', 'twice a week', 'once a month', 'before each meal', 'after each meal'];
const WITH_MEALS = ['before meals', 'after meals', 'with food', 'on an empty stomach'];
const ONE_MOMENT = ['in the morning', 'before breakfast', 'after breakfast', 'at bedtime'];

const NO_KIT: Kit = { amounts: [], units: [], places: [] };

function kitFor({ generic, strength, form }: Medicine): Kit {
  const text = groupOf(form.toLowerCase()) ? form.toLowerCase() : strength.toLowerCase();
  // "Film - Coated" is "Film-Coated".
  const kit = kitOfForm(text.replace(/ ?- ?/g, '-'), generic.toLowerCase());
  // Taken daily by mistake it kills, so nothing but weekly is ever a tap away.
  return /methotrexate/i.test(generic) ? { ...kit, only: 'once a week', meals: false } : kit;
}

function kitOfForm(form: string, generic: string): Kit {
  const group = groupOf(form);
  if (/\binsulin\b/.test(generic) && (!group || group === 'injection' || group === 'liquid')) {
    return { ...NO_KIT, units: ['unit'], often: ['once a day', 'twice a day', 'at bedtime', 'before each meal'], meals: false, note: 'Type the number of units first.' };
  }
  switch (group) {
    case 'unit': {
      const [unit, other] = wholeUnits(form);
      if (!unit || other || /inhal|inject|infus|topical|ocular|nasal|implant|external|shampoo|cream|(?<!soft )\bgel\b/.test(form)) return NO_KIT;
      const places = /vagin/.test(form) ? ['into the vagina'] : /rectal/.test(form) ? ['into the rectum'] : /sublingual/.test(form) ? ['under the tongue'] : unit === 'suppository' ? ['into the rectum', 'into the vagina'] : [];
      const word = /pessar/.test(form) ? 'pessary' : unit;
      if (unit === 'suppository' && !form.includes(word.slice(0, -1))) return NO_KIT;
      if (!['tablet', 'capsule', 'lozenge', 'suppository', 'sachet'].includes(unit)) return NO_KIT;
      const amounts = [`1 ${word}`];
      if (unit === 'tablet' || unit === 'capsule') amounts.push(`2 ${word}s`);
      // Only what may be cut.
      if (/tablet|caplet/.test(form) && !/(?<!un)coated|releas|extended|retard|enteric|gastro|chew|efferv|dispers|disint|lingual|buccal|vagin|layer|\bfor\b|\b[escmpx]r\b/.test(form)) amounts.push('Half a tablet');
      return { amounts, units: [word], places, meals: !places.length && unit !== 'lozenge' };
    }
    case 'nebule':
      return { ...NO_KIT, amounts: ['1 nebule'], units: ['nebule'], places: ['by nebulizer'], meals: false };
    case 'puffs': {
      if (/\bnasal/.test(form)) return { ...NO_KIT, amounts: ['1 spray', '2 sprays'], units: ['spray'], places: ['in each nostril'], meals: false };
      // A plain "Inhaler" may be a stick with menthol.
      if (!/metered|(?=.*inhal)(?:aerosol|actuation|pressuri|powder)/.test(form) || /liniment|topical|oral spray|throat|capsule/.test(form)) return NO_KIT;
      const word = /powder/.test(form) ? 'inhalation' : 'puff';
      return { ...NO_KIT, amounts: [`1 ${word}`, `2 ${word}s`], units: [word], meals: false };
    }
    case 'applied':
      if (!/cream|ointment|\bgel\b|lotion/.test(form) || /op\w*h\w*mic|\beye|\bear\b|otic|nasal|vagin|rect|transdermal|patch|stick|shower|instill|cervi|dressing|oral|dental|mouth|scalp|shampoo|wash|cleans|soap/.test(form)) return NO_KIT;
      return { ...NO_KIT, amounts: ['Apply a thin layer'], places: ['to the affected area'], meals: false };
    case 'patch':
      if (!/patch/.test(form)) return NO_KIT;
      return { ...NO_KIT, amounts: ['1 patch'], units: ['patch'], places: ['to the skin'], often: ['once a day', 'every 3 days', 'once a week'], meals: false };
    case 'drops': {
      const places = [...(/op\w*h\w*mic|\beye/.test(form) ? EYES : []), ...(/\bear\b|\botic/.test(form) ? EARS : []), ...(/\bnasal/.test(form) ? ['in each nostril'] : [])];
      return places.length ? { ...NO_KIT, amounts: ['1 drop', '2 drops'], units: ['drop'], places, meals: false } : NO_KIT;
    }
    case 'oral drops':
      return { ...NO_KIT, units: ['mL'], meals: true, note: 'Type the amount in mL first.' };
    case 'liquid':
      return /syrup|suspension|elixir|oral|granules/.test(form) && !/mammary|feed|ocular|nasal/.test(form) ? { ...NO_KIT, units: ['mL'], meals: true, note: 'Type the amount in mL first.' } : NO_KIT;
    case 'injection':
      return { ...NO_KIT, units: ['mL', 'mg'], meals: false, note: 'Type the dose first.' };
    default:
      return NO_KIT;
  }
}

/** Whether the dose depends on the patient so much that one written for another must not be offered. */
export const dosedByPatient = (medicine: Medicine) => /\binsulin\b/i.test(medicine.generic) || kitFor(medicine).note !== undefined;

const NUMBER = '(?:\\d+ )?\\d+\\/\\d+|\\d+(?:\\.\\d+)?|(?:\\d+ ?)?[¼½¾]';
const VERB = '(?:(?:take|give|apply|use|insert|inhale|inject|instill?|place|put|chew|dissolve) )?';
const UNIT = 'tablets?|caplets?|capsules?|softgels?|lozenges?|suppository|suppositories|pessary|pessaries|sachets?|nebules?|patch|patches|vials?|ampoules?|drops?|puffs?|inhalations?|sprays?|units?|ml|mg|mcg|g';
const END = '(?=$|[ ,])';
const AMOUNT = new RegExp(`^${VERB}(?:(?:${NUMBER})(?: ?(?:-|to) ?(?:${NUMBER}))? ?(${UNIT})|half an? (tablet)|a (thin layer))${END}`, 'i');
const TYPED = new RegExp(`^${VERB}(${NUMBER})( ?(?:-|to) ?(${NUMBER}))?( ?)([a-z]*)$`, 'i');

const oneOf = (phrases: string[]) => new RegExp(`^[ ,]*(${phrases.join('|')})${END}`, 'i');
const READ: Record<Kind, RegExp> = {
  place: oneOf([...PLACES, '(?:in|to) the affected (?:eye|ear)', 'orally', 'rectally', 'vaginally']),
  often: oneOf([...OFTEN, '(?:once |twice |(?:three|four|five|six|\\d) times )?daily', '(?:five|six|\\d) times a day', '(?:three|\\d) times a week', 'every \\d+ (?:hours|days|weeks)']),
  when: oneOf([...WITH_MEALS, ...ONE_MOMENT, 'with meals']),
  needed: oneOf(['as needed']),
  length: oneOf(['for \\d+ (?:days?|weeks?|months?)']),
};
/** An amount and once a week, with at most where, the weekday and how long. Anything else could be about another moment. */
const WEEKLY = new RegExp(`${AMOUNT.source}(?:[ ,]*(?:${[...PLACES, 'orally'].join('|')}))?[ ,]*(?:once a week|once weekly|weekly|every week)(?:[ ,]*(?:on|every) (?:mon|tues|wednes|thurs|fri|satur|sun)days?)?(?:[ ,]*for \\d+ (?:weeks?|months?))?\\.?$`, 'i');

/** Whether a sig written before may be offered again: for a medicine taken once a week, only one that says no more than that. */
export const mayRepeat = (sig: string, medicine: Medicine) => !kitFor(medicine).only || WEEKLY.test(sig.trim());

const ABOUT: Record<Kind, string> = { place: 'Where', often: 'How often', when: 'When', needed: 'When', length: 'How long' };

const lengths = (often = '') => (/week/.test(often) ? ['for 4 weeks', 'for 12 weeks'] : /month/.test(often) ? ['for 3 months', 'for 6 months'] : /days|other/.test(often) ? ['for 14 days', 'for 30 days'] : [3, 5, 7, 14, 30].map((days) => `for ${days} days`));
const plural = (unit: string) => (/^m[lg]$/i.test(unit) ? unit : unit === 'patch' ? 'patches' : unit.endsWith('y') ? `${unit.slice(0, -1)}ies` : `${unit}s`);

/** The chips for a sig as it stands. Empty when it goes its own way, or has everything. */
export function nextParts(sig: string, medicine: Medicine): { rows: PartRow[]; note?: string } {
  const kit = kitFor(medicine);
  const [place, otherPlace] = kit.places;
  const starters = kit.amounts.map((amount) => (place && !otherPlace ? `${amount} ${place}` : amount));
  if (!sig.trim()) return { rows: row('How much', starters.map((title) => ({ title, text: title }))), note: kit.note };

  const amount = AMOUNT.exec(sig);
  if (!amount) {
    const started = ending(sig, sig, [...starters, ...numbered(sig, kit)]);
    return { rows: row('How much', started.length ? started : lastWords(sig, sig, KINDS, kit)) };
  }

  let rest = sig.slice(amount[0].length);
  const said: Partial<Record<Kind, string>> = {};
  let next = 0;
  for (let i = 0; i < KINDS.length; i++) {
    const found = READ[KINDS[i]!].exec(rest);
    if (!found) continue;
    said[KINDS[i]!] = found[1]!.toLowerCase();
    rest = rest.slice(found[0].length);
    next = i + 1;
  }
  const unit = (amount[1] ?? amount[2] ?? '').toLowerCase();
  const meals = kit.meals ?? /^(tablet|caplet|capsule|softgel|ml)/.test(unit);
  const left = KINDS.slice(next);
  const shown = (kind: Kind) => phrases(kind, kit, meals, said.often);

  if (/^[ ,]*$/.test(rest)) {
    const join = sig.endsWith(' ') ? sig : `${sig} `;
    const add = (kinds: Kind[]) => row(ABOUT[kinds[0]!], kinds.filter((kind) => left.includes(kind)).flatMap(shown).map((title) => ({ title, text: join + title })));
    if (left.includes('place') && (place || /^drop/.test(unit))) return { rows: add(['place']) };
    if (left.includes('often')) return { rows: add(['often']) };
    return { rows: [...add(['when', 'needed']), ...add(['length'])] };
  }
  const tail = rest.replace(/^[ ,]+/, '');
  // "Tabletx" is no new word.
  if (tail === rest) return { rows: [] };
  const all = left.flatMap((kind) => typeable(kind, kit, meals, said.often, tail));
  const found = ending(sig, tail, all);
  return { rows: row('Finish with', found.length ? found : lastWords(sig, tail, left, kit)) };
}

const row = (about: string, choices: PartRow['choices']): PartRow[] => (choices.length ? [{ about, choices }] : []);

/** What a tap away is shown. */
function phrases(kind: Kind, kit: Kit, meals: boolean, often: string | undefined): string[] {
  const daily = !often || /day$|daily$/.test(often);
  switch (kind) {
    case 'place':
      return kit.places;
    case 'often':
      return kit.only ? [kit.only] : (kit.often ?? [...A_DAY, 'at bedtime']);
    case 'when':
      if (!meals || !daily || /other|\d days/.test(often ?? '')) return [];
      return /^(once a day|once daily|daily)$/.test(often ?? '') ? ONE_MOMENT : ['before meals', 'after meals'];
    case 'needed':
      return kit.only || kit.places.includes('to the skin') || kit.units.includes('unit') ? [] : ['as needed'];
    case 'length':
      return lengths(often);
  }
}

/** What typing can also end in. */
function typeable(kind: Kind, kit: Kit, meals: boolean, often: string | undefined, tail: string): string[] {
  const shown = phrases(kind, kit, meals, often);
  if (kind === 'place') return kit.places.length ? shown : kit.meals === undefined ? PLACES : kit.meals ? ['by mouth'] : [];
  if (kind === 'often') return kit.only ? shown : [...shown, ...OFTEN];
  if (kind === 'when') return shown.length ? [...shown, ...WITH_MEALS] : [];
  const count = kind === 'length' && /^for ([1-9]\d?)\b/i.exec(tail)?.[1];
  return count ? [...shown, ...['day', 'week', 'month'].map((unit) => `for ${count} ${unit}${count === '1' ? '' : 's'}`)] : shown;
}

/** Phrases that begin with what was typed last. Only the missing letters are added. */
function ending(sig: string, tail: string, all: string[]): PartRow['choices'] {
  const typed = tail.toLowerCase();
  return [...new Set(all)]
    .filter((phrase) => phrase.length > tail.length && phrase.toLowerCase().startsWith(typed))
    .slice(0, 6)
    .map((title) => ({ title, text: sig + title.slice(tail.length) }));
}

/** "5" can become "5 mL". */
function numbered(sig: string, { units }: Kit): string[] {
  const [, low, , high, space, letters = ''] = TYPED.exec(sig) ?? [];
  if (!low) return [];
  const lead = sig.slice(0, sig.length - letters.length - space!.length);
  const last = high ?? low;
  const single = !high && (/^(1|0\.\d+)$/.test(low) || /^(\d\/\d+|[¼½¾])$/.test(low));
  return units.flatMap((unit) => {
    const measured = /^(mL|mg|unit)$/.test(unit);
    if (/^0+(\.0+)?$/.test(last) || (!measured && Number(last) > 10)) return [];
    // Only a tablet can be cut.
    if (!measured && unit !== 'tablet' && /[./¼½¾]/.test(low + last)) return [];
    return [`${lead}${letters && !space ? '' : ' '}${single ? unit : plural(unit)}`];
  });
}

/** After words that are not read here, the last few can still be the start of a phrase. */
function lastWords(sig: string, rest: string, kinds: readonly Kind[], kit: Kit): PartRow['choices'] {
  const words = [...rest.matchAll(/(?<= )\S/g)].map(({ index }) => rest.slice(index)).slice(-4);
  for (const tail of words) {
    if (tail.trim().length < 3) continue;
    const found = ending(sig, tail, kinds.filter((kind) => kind !== 'place').flatMap((kind) => typeable(kind, kit, kit.meals ?? true, undefined, tail)));
    if (found.length) return found;
  }
  return [];
}
