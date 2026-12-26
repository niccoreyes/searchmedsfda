/**
 * Which meaning of a shorthand fits its place in the sentence. The meanings are listed in
 * `sig-shorthand/senses.tsv`. Here stand the reasons for and against each: the words beside it, what the
 * sentence already says, and the dosage form.
 */
import { fit, type Forms } from './forms';

export type Kind = 'unit' | 'measure' | 'route' | 'site' | 'side' | 'frequency' | 'timing' | 'condition' | 'duration' | 'disorder' | 'finding' | 'medicine' | 'reason' | 'action' | 'word' | 'small word' | 'form';

export interface Sense {
  kind: Kind;
  /** "=" keeps an ordinary word as it was typed. */
  writes: string;
}

/** Where the shorthand stands. */
export interface Place {
  /** Up to three words before and after it, in lower case and shorthand in full, nearest first. */
  before: readonly string[];
  after: readonly string[];
  /** Straight after a number. */
  counted: boolean;
  /** After "for", "history of", "if" and the like. */
  reason: 'why' | 'if' | undefined;
  /** Kinds that the same part of the sentence already has from other words. */
  taken: ReadonlySet<string>;
  forms: Forms;
  generic: string;
  /** Where an eye is named, as "OD" is in "1 gtt OD bid". */
  asPlace: boolean;
  /** The eye or ear stands right before it. */
  besideSite: boolean;
  /** The sentence is about an eye. */
  eyeNamed: boolean;
  /** Given through a feeding tube. */
  tube: boolean;
  /** A mouthwash. */
  rinse: boolean;
  /** The words on both sides belong to directions: amounts, places, times, "take", "then". */
  among: boolean;
  /** What follows belongs to directions, or nothing follows. */
  ends: boolean;
}

/** 0 cannot be meant here. 1 is possible. 2 fits, but is not certain. Only 3, which the sentence shows clearly, is written without asking. */
type Score = 0 | 1 | 2 | 3;

const PRODUCT = /^(tablets?|capsules?|caplets?)$/;
const STRENGTH = /^[\d.,/-]*\d ?(mg|mcg|g|ml|iu|units?|%|meq)(\/\S+)?$|^(mg|mcg|g|ml|iu|units?|%|meq)$/;
const NUMBER = /^[#\d¼½¾]/;
const BODY = /^(eyes?|ears?|nostrils?|arms?|legs?|feet|foot|hands?|knees?|elbows?|shoulders?|cheeks?|thighs?|buttocks?|deltoids?|side|breasts?|ankles?|wrists?|hips?)$/;
/** Shorthand with one meaning in directions that is another word or abbreviation elsewhere: "go to ER", "SC card", "stage IV". */
export const CAREFUL = /^(ac|acd|acl|am|amp|au|bd|bot|buc|cap|er|g|gm|garg|im|inj|iv|ivp|lot|min|mn|mo|nas|nn|ou|pc|per|pess|pr|pulv|pv|rect|sc|sl|sol|sp|spr|sq|sr|stat|sup|syr|top|u|vag|wm|xl|xr)$/;
const RELEASE = /^(er|sr|xr|xl)$/;

const LINE = /^(via|per|thru|through|by)$/;
const PACK = /^(vials?|packs?|cups?|packaging|blister|containers?|syringes?|ampoules?|nebules?)$/;

const solid = (forms: Forms) => forms !== undefined && forms.every((form) => form === 'tablet' || form === 'capsule');
const goes = (subject: string, forms: Forms) => fit(subject, forms) === 'yes';
const never = (subject: string, forms: Forms) => fit(subject, forms) === 'no';

/** Reasons that hold for one shorthand only. `undefined` leaves it to the general rules. */
const OWN: Record<string, (writes: string, place: Place) => Score | undefined> = {
  ad: (writes, { forms, asPlace, before: [last = ''] }) => (writes === '=' ? (never('site:right ear', forms) ? 3 : 0) : asPlace && !/^(use|same|as|for)$/.test(last) ? undefined : 2),
  as: (writes, { after: [next = ''], before: [last = ''], counted, forms, among, asPlace }) => {
    const word = /^(needed|directed|required|tolerated|instructed|prescribed|advised|desired|necessary|soon|per|a|an|the|much|many|well|long|before|ordered|often|indicated|wanted|follows|discussed|usual|maintenance|prophylaxis|single|one|part|needed\/.*)$/.test(next);
    if (!asPlace || /^(use|same|start|continue|give|put|then|to)$/.test(last)) return writes === '=' ? (word || !counted ? 3 : 1) : word ? 0 : 1;
    // "AU as bid", "as 1st line", "as 7-day course".
    if (/^(in the |in )?(both|left|right|each) ears?$|^(au|ad)$/.test(last) || NUMBER.test(next)) return writes === '=' ? 3 : 0;
    if (writes === '=') return word || never('site:left ear', forms) ? 3 : among ? 0 : 1;
    return word ? 0 : undefined;
  },
  // "1 gtt OD" stays open: neither meaning is certain while an eye is possible and no eye is named.
  od: (writes, { after: [next = ''], forms, taken, among, asPlace, besideSite, eyeNamed }) => (/^(to|in|into|on)$/.test(next) && !never('site:right eye', forms) ? 2 : writes.startsWith('once a day') ? (goes('site:right ear', forms) && !taken.has('site') ? 2 : !never('site:right eye', forms) && forms && !besideSite ? 2 : solid(forms) && eyeNamed ? 2 : !taken.has('site') && !never('site:right eye', forms) ? (among ? 2 : 1) : undefined) : never('site:right eye', forms) ? 0 : solid(forms) ? 0 : !asPlace ? 2 : taken.has('frequency') ? undefined : goes('site:right eye', forms) ? 2 : 1),
  os: (writes, { forms, taken }) => (writes === 'by mouth' ? (taken.has('site') || goes('site:left eye', forms) ? 0 : 2) : solid(forms) ? 2 : undefined),
  cc: (writes, { counted }) => (writes === 'with meals' && counted ? 0 : undefined),
  cap: (writes, place) => {
    const { counted, reason, forms, before: [last = ''], after: [next = ''], ends } = place;
    if (/^(the|bottle|its|to|a|at|dose|daily|each|per)$/.test(last) || /^(total|at|dose|off|on|tightly)$/.test(next)) return writes === 'capsule' && last === 'per' ? 1 : 0;
    if (writes === 'capsule') return counted && (!forms || goes('unit:capsule', forms)) ? 3 : reason === 'why' ? 0 : counted ? 1 : never('unit:capsule', forms) ? 0 : 2;
    return counted ? 0 : reason === 'why' ? (ends ? 3 : 2) : 1;
  },
  cp: (writes, { counted, reason, forms, ends, generic, before: [last = ''] }) => (writes === 'capsule' ? (counted ? (goes('unit:capsule', forms) ? 3 : 1) : 0) : counted ? 0 : reason ? (ends && /nitrate|nitro|glyceryl|aspirin|trimetazidine|ranolazine|morphine/i.test(generic) ? 3 : 2) : 1),
  gt: (writes, { before: [last = ''], after: [next = ''], counted, forms }) => {
    if (NUMBER.test(next) || /^(left|right|the|if|temp|>)$/.test(last)) return writes === 'drop' && /^(eyes?|ears?)$/.test(last) ? 3 : 0;
    if (writes === 'drop') return counted ? (goes('unit:drop', forms) && !forms!.includes('oral drops') ? 3 : 2) : LINE.test(last) ? 0 : 1;
    return LINE.test(last) ? 3 : counted ? (never('route:through the gastrostomy tube', forms) ? 0 : 1) : never('route:through the gastrostomy tube', forms) ? 0 : 2;
  },
  neb: (writes, place) => nebulizer(writes, place),
  nebs: (writes, place) => nebulizer(writes, place),
  bm: (writes, { before: [last = '', earlier = ''], after: [next = ''], reason, forms, taken, among, ends }) => {
    if (/^(expressed|breast|ebm|mixed?|own|mother's|<|>)$/.test(last) || /^[<>≤≥\d]/.test(next)) return 0;
    const stool = /^(each|every|loose|watery|bloody|no|last|without|soft|formed|next|first|after)$/.test(last) || (last === 'with' && /^(if|when|until|hold)$/.test(earlier)) || (reason === 'if' && last === 'if');
    if (writes === 'bowel movement') return stool ? (ends ? 3 : 2) : reason ? 2 : 1;
    return stool || reason ? 0 : among && taken.has('frequency') && /(times|twice) a day/.test(last) && goes('meals', forms) && !forms!.includes('oral drops') ? 2 : never('meals', forms) ? 0 : 1;
  },
  bf: (writes, { before: [last = ''], forms, ends }) => {
    const named = /^(before|after|with)$/.test(last);
    return writes === 'breakfast' ? (named ? 2 : 1) : named ? 0 : never('meals', forms) ? 0 : 1;
  },
  pfs: (writes, { counted, forms, before: [last = ''] }) => (writes === 'puff' ? (counted ? undefined : 0) : counted && goes('unit:prefilled syringe', forms) ? 3 : never('unit:prefilled syringe', forms) ? 0 : counted || STRENGTH.test(last) ? 2 : 1),
  pf: (writes, { counted, before: [last = ''], forms, generic }) => {
    const eye = goes('route:into the eye', forms);
    return writes === 'puff' ? (counted ? (goes('unit:puff', forms) ? 3 : eye ? 0 : 2) : 0) : counted ? (eye ? 2 : goes('unit:puff', forms) ? 0 : 1) : eye && /^(drops?|solution|tears|vials?)$/.test(last) ? (/prednisolone/i.test(generic) ? 2 : 3) : 1;
  },
  cr: (writes, { counted, before: [last = ''], after: [next = ''], forms, ends }) => {
    if (/^(repeat|serum|recheck|check|monitor|baseline|s\.|bun|urine|if|crea|with|w\/|and|&|for|k|na)$/.test(last) || /^(clearance|level|monitoring|>|<|q\d+h|every \d.*)$/.test(next)) return 0;
    if (writes === 'cream') return solid(forms) || counted ? 0 : /^(apply|of|layer)$/.test(last) && ends ? 3 : goes('unit:cream', forms) ? 2 : 1;
    return solid(forms) && (PRODUCT.test(last) || STRENGTH.test(last) || PRODUCT.test(next)) ? 3 : goes('unit:cream', forms) ? 0 : 1;
  },
  la: (writes, { before: [last = ''], forms, ends }) => {
    if (writes === 'left arm') return never('site:left arm', forms) ? 0 : /^(to|in|on|into|the)$/.test(last) && ends ? 3 : 2;
    return solid(forms) && (PRODUCT.test(last) || STRENGTH.test(last)) ? 3 : /^(to|in|on|into|the)$/.test(last) ? 0 : 2;
  },
  td: (writes, { forms, before: [last = ''], among, counted }) => (writes.startsWith('through') ? (goes('unit:patch', forms) && among && !counted ? 3 : fit('route:on the skin', forms) === 'yes' ? 2 : 0) : goes('unit:patch', forms) ? 1 : /^(severe|for|after|the|give)$/.test(last) ? 0 : among ? 2 : 1),
  om: (writes, { reason, ends }) => (writes === 'otitis media' ? (reason === 'why' ? 2 : 1) : reason ? 0 : 1),
  biw: () => 2,
  qs: () => 2,
  ss: (writes, { after: [next = ''], before: [last = ''], generic, counted }) => {
    // Single strength.
    if (/sulfa|trimoxazole/i.test(generic)) return 1;
    const measured = /^(tablets?|capsules?|teaspoons?|tablespoons?|suppositor\w+|sachets?|grains?|ampoules?)$/.test(next);
    if (writes === 'half') return measured && !counted && !/^i+$/.test(last) ? 3 : measured ? 2 : 1;
    return measured ? 0 : /insulin/i.test(generic) && LINE.test(last) ? 3 : /insulin/i.test(generic) || last === 'insulin' ? 2 : 1;
  },
  l: (writes, { counted, after: [next = ''], forms }) => {
    const beside = BODY.test(next);
    return writes === 'left' ? (beside ? (counted ? 2 : 3) : 0) : counted ? (/^(over|iv|into the vein|q\d.*)$/.test(next) && !beside && !solid(forms) ? 3 : 2) : 0;
  },
  r: (writes, { counted, after: [next = ''] }) => (writes === 'right' && BODY.test(next) ? (counted ? 2 : 3) : 0),
  ha: (writes, { reason, before: [last = ''], after: [next = ''], generic, ends, forms }) => {
    const filler = /hyaluron/i.test(generic) || /^(filler|serum|fillers)$/.test(next);
    return writes === 'headache' ? (filler ? 0 : reason && ends && !goes('route:into the skin', forms) ? (reason === 'why' || /needed$|^if$/.test(last) ? 3 : 2) : /^(of|the|a|with)$/.test(last) || reason ? 2 : 1) : filler ? 3 : /^(with|containing|\+)$/.test(last) ? 1 : 0;
  },
  inh: (writes, { before: [last = ''], after: [next = ''], generic, forms, counted, among }) => {
    const substance = /isoniazid/i.test(generic) || /^(prophylaxis|therapy|treatment|resistance|resistant)$/.test(next) || /^(taking|on)$/.test(last);
    if (writes === 'isoniazid') return substance ? 3 : never('route:by inhalation', forms) || /^(with|w\/|\+|and|plus|of)$/.test(last) ? 2 : 0;
    if (substance || never('route:by inhalation', forms)) return 0;
    if (writes === 'inhalation') return counted ? (goes('unit:inhalation', forms) ? 3 : 2) : 0;
    return counted ? 0 : among && /^(puffs?|nebules?|ml)$/.test(last) && goes('route:by inhalation', forms) ? 3 : LINE.test(last) && goes('route:by inhalation', forms) ? 3 : 2;
  },
  's/s': (writes, place) => swish(writes, place),
  's&s': (writes, place) => swish(writes, place),
  ip: (writes, { before: [last = ''], after: [next = ''], forms, generic }) => {
    const stay = /^(as|while|during|an)$/.test(last) || /^(only|use|unit|ward|care|stay|admission|pharmacy|pharma)$/.test(next);
    return writes === 'inpatient' ? (stay ? 3 : 1) : stay || never('route:into the muscle', forms) && !/dialys|dextrose/i.test(generic) ? 0 : /dialys/i.test(generic) ? 3 : 2;
  },
  id: (writes, { before: [last = ''], after: [next = ''], forms }) => {
    if (/^(service|consult|clinic|specialist|doctor|dr|team|md|referral|ff)$/.test(next) || /^(refer|per|w\/|see)$/.test(last)) return 0;
    const card = /^(patient|valid|photo|show|present|senior|pwd|bring|check|verify|government|company)$/.test(last) || /^(card|number|band|bracelet)$/.test(next);
    return writes === 'identification' ? (card ? 3 : 1) : card || never('route:into the muscle', forms) ? 0 : last === 'ml' ? 3 : 2;
  },
  peg: (writes, { before: [last = ''], after: [next = ''], generic }) => {
    const beside = /^(3350|4000|400|solution|powder|with|electrolytes?)$/.test(next) || NUMBER.test(next) && !LINE.test(last) || /^(add|start|drink)$/.test(last);
    if (/^(site|tube|care|dressing|feeding|feeds?|insertion|tract)$/.test(next) || /^(around|new|clean|flush)$/.test(last)) return 0;
    if (writes.startsWith('through')) return LINE.test(last) ? 3 : beside ? 0 : /macrogol|polyethylene/i.test(generic) ? 1 : 2;
    return LINE.test(last) ? 0 : beside ? 3 : 1;
  },
  aa: (writes, { before: [last = ''], after: [next = ''], forms }) => (writes === 'of each' ? (NUMBER.test(next) && last ? 3 : 1) : NUMBER.test(next) ? 0 : /^(to|on|over|onto|apply)$/.test(last) && !never('site:affected area', forms) ? 3 : never('site:affected area', forms) ? 1 : 2),
  pcs: (writes, { counted, forms }) => (writes === 'piece' ? (counted ? 3 : 1) : counted || never('meals', forms) ? 0 : 1),
  nte: (writes, { after: [next = ''], taken }) => (writes === 'not to exceed' ? (NUMBER.test(next) ? (taken.has('frequency') ? 3 : 2) : 1) : NUMBER.test(next) ? 1 : 2),
  es: (writes, { before: [last = ''], forms }) => (writes === 'extra strength' ? (PRODUCT.test(last) || STRENGTH.test(last) ? 2 : 1) : never('meals', forms) ? 0 : /a day$|morning$/.test(last) ? 2 : 1),
  // "hold feeds 1h ac & pc" is about the dose.
  ac: (_, { tube }) => (tube ? 1 : undefined),
  pc: (_, { tube }) => (tube ? 1 : undefined),
  // Also "i c", one capsule.
  ic: (writes, { forms }) => (never(writes === 'with meals' ? 'meals' : 'route:into the heart', forms) ? 0 : 1),
  'd/c': (writes, place) => stop(writes, place),
  dc: (writes, place) => stop(writes, place),
  ins: (writes, { after: [next = '', second = ''], generic }) => {
    const thing = NUMBER.test(next) ? second : next;
    const put = /^(suppositor\w+|pessar\w+|tablets?|rectally|vaginally|applicator\w*)$/.test(thing);
    const insulin = /^(units?|regular|glargine|sliding|lispro|aspart|degludec)$/.test(thing);
    return writes === 'insert' ? (insulin ? 0 : put ? 3 : 2) : put ? 0 : insulin ? 3 : /insulin/i.test(generic) ? 2 : 1;
  },
  sw: (writes, { before: [last = ''], after: [next = ''], forms, rinse }) => {
    const liquid = /^(with|w\/|in|ml|using)$/.test(last) || next === 'for';
    if (writes === 'sterile water') return /^(with|w\/|in|using)$/.test(last) ? 3 : solid(forms) ? 0 : liquid ? 2 : 1;
    return liquid ? 0 : next === '' && /day$|hours?$|needed$/.test(last) && goes('unit:mL', forms) && never('route:into the vein', forms) && !rinse ? 3 : 2;
  },
  ud: (writes, { counted, before: [last = ''], after: [next = ''], ends }) => (writes === 'unit dose' ? (PACK.test(next) ? 3 : 1) : PACK.test(next) ? 0 : !counted && ends && /^(take|use|apply|give|inject|instill|inhale)$/.test(last) ? 3 : 2),
  mr: (writes, { before: [last = ''], after: [next = '', second = ''], forms }) => {
    const again = /^(x\d|×)|^(once|twice)$|^every \d+ minutes/.test(next) || (next === 'x' && NUMBER.test(second)) || (/^(after|in)$/.test(next) && NUMBER.test(second));
    const release = PRODUCT.test(next) || (solid(forms) && (PRODUCT.test(last) || STRENGTH.test(last)));
    if (/^(with|severe|mild|moderate|for|and|w\/)$/.test(last)) return 0;
    if (release && again) return 1;
    return writes === 'may repeat' ? (again ? 3 : release ? 0 : 1) : release ? 3 : again ? 0 : PRODUCT.test(last) || STRENGTH.test(last) ? 2 : 1;
  },
};

/** Swallowed or spat out: only the medicine tells. */
function swish(writes: string, { reason, after: [next = ''], before: [last = ''], generic, among }: Place): Score {
  const signs = next === 'of' || /^(of|no|any|for|with|w\/|watch|monitor|other)$/.test(last) || reason;
  if (writes === 'signs and symptoms') return signs ? 3 : 1;
  return signs ? 0 : writes === 'by swish and swallow' && /nystatin/i.test(generic) && among ? 3 : 2;
}

function nebulizer(writes: string, { counted, before: [last = ''], after: [next = ''], forms, taken }: Place): Score {
  if (/^(mask|cup|kit|machine|set|tubing|parts?|equipment)$/.test(next) || /^(wash|clean|the)$/.test(last)) return 0;
  const through = LINE.test(last);
  if (writes === 'nebule') return through ? 0 : counted ? (goes('unit:nebule', forms) ? 3 : never('unit:nebule', forms) ? 0 : 2) : 1;
  if (counted || never('route:by nebulizer', forms) || taken.has('route')) return 0;
  return through ? 3 : /^(ml|nebules?|ampoules?|vials?)$/.test(last) || (STRENGTH.test(last) && goes('route:by nebulizer', forms)) ? 3 : 2;
}

function stop(writes: string, { before: [last = ''], after: [next = '', second = ''] }: Place): Score {
  if (/^(s\/p|post|cardioversion|shock)$/.test(last) || /^(cardioversion|shock|current)$/.test(next)) return 0;
  const end = /^(if|when|once)$/.test(next) && !/^(at|on|upon|for|until|before|after)$/.test(last);
  const home = /^(home|summary|instructions|medications?|meds)$/.test(next) || (/^(upon|on|at)$/.test(last) && /^(from|home)$/.test(next));
  if (end) return writes === 'discontinue' && !/^(stable|afebrile|home)$/.test(second) ? 2 : 1;
  if (home) return writes === 'discharge' ? 2 : 1;
  return 2;
}

/** Several kinds only together: "once a day" with "right eye", but not with "twice a day". */
export function score(shorthand: string, sense: Sense, place: Place): Score {
  const { kind, writes } = sense;
  const { counted, reason, taken, forms, before, after, among, ends } = place;
  if (RELEASE.test(shorthand)) return (STRENGTH.test(before[0] ?? '') && !reason) || PRODUCT.test(after[0] ?? '') ? 3 : 0;
  if (CAREFUL.test(shorthand) && shorthand !== 'cap' && !(place.tube && /^[ap]c$/.test(shorthand))) return among || (ends && before[0] === 'the' && kind === 'timing') ? 3 : 0;
  const own = OWN[shorthand]?.(writes, place);
  // A sentence says once where, how often and when.
  if ((kind === 'route' || kind === 'site' || kind === 'frequency') && taken.has(kind)) return 0;
  if (own !== undefined) return own;
  // "for tid" says nothing that such a meaning could answer.
  if (before[0] === 'for' && !/^(use|dosing|doses?|injection|infusion|administration)$/.test(after[0] ?? '') && !['disorder', 'finding', 'medicine', 'duration', 'word', 'unit'].includes(kind)) return 0;
  switch (kind) {
    case 'unit':
      return counted ? (never(`unit:${writes}`, forms) ? 1 : fit(`unit:${writes}`, forms) === 'yes' ? 3 : 2) : 0;
    case 'disorder':
    case 'finding':
      return reason === 'why' ? (ends ? 3 : 2) : reason === 'if' ? 2 : 0;
    case 'medicine':
      return 1;
    case 'site':
    case 'route':
      return never(`${kind}:${writes}`, forms) ? 0 : goes(`${kind}:${writes}`, forms) && among ? 3 : goes(`${kind}:${writes}`, forms) ? 2 : 1;
    case 'timing':
      if (/meal|food|stomach|dinner|breakfast|lunch/.test(writes)) return never('meals', forms) ? 0 : among && taken.has('frequency') && solid(forms) ? 3 : 1;
      // "TID HS" and "HS stage 1" are something else.
      return among && !(shorthand === 'hs' && ((taken.has('several a day') && !/^(and|&)$/.test(before[0] ?? '')) || after[0] === 'to')) ? 3 : 2;
    case 'frequency':
      return among ? 3 : 1;
    default:
      return among ? 3 : 2;
  }
}
