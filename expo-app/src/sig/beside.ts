/**
 * Where a shorthand can stand. A short code is only spelled out between words that go with it: "PR" after
 * "1 supp" is a route, after "BP" it is the pulse. Everywhere else it stays exactly as it was typed.
 */
import { EYE_SHOT, fit, type Forms } from './forms';
import type { Kind } from './senses';

interface Word {
  typed: string;
  after: string;
  number?: boolean;
  plain?: Kind;
  options: readonly { kind: Kind; writes: string }[];
}

/** An amount with its unit in one word: "500mg", "10mg/kg". */
const AMOUNT = /^[<>~=]?[\d½¼¾][\d.,/½¼¾-]* ?(mg|mcg|ug|g|gm|kg|ml|l|cc|iu|units?|u|meq|mmol|%|cm|mm)(\/[a-z0-9.]+)*$/;
const COUNT = /^(#?[\d½¼¾⅓⅔⅛][\d.,/½¼¾⅓⅔⅛]*([-–][\d½¼¾][\d.,/½¼¾]*)?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|half|an?|i{1,3}|iv|vi?)$/;
/** "2x", "x2", "x": a number of times that goes on with what follows. */
const TIMES = /^(x|×|x ?\d+|\d+ ?[x×])$/;
const GIVE = /^(take|give|inject|insert|apply|instill|inhale|put|chew|swallow)$/;
const LINK = /^(and|&|\+|then|or|\/|->|→|,|-|–|;)$/;
const PULSE = /\b(bp|sbp|dbp|rr|temp|spo2|o2 ?sat|vs|vitals?|map|hr|cr|t)\b/;
const BODY = /^(eyes?|ears?|nostrils?|nares?|arms?|forearms?|legs?|feet|foot|hands?|knees?|elbows?|shoulders?|cheeks?|thighs?|buttocks?|deltoids?|side|breasts?|ankles?|wrists?|hips?|axilla|palms?|heels?|lower|upper|lateral|cheek|jaw|lid|eyelids?|toe|toes|finger|fingers)$/;
const MEALS = /^(meals?|bfast|bkfst|brkfst|breakfast|lunch|dinner|supper)\b/;

/** Everyday words of directions. A code beside any other word may belong to that word: "brain MR", "AC joint", "PR interval". */
const KNOWN = /^(a|an|the|and|or|of|to|in|into|on|onto|over|at|for|from|by|with|w|w\/|c|per|via|then|now|again|take|give|apply|use|inject|instill|inhale|put|insert|drink|chew|swallow|dissolve|mix|spray|rinse|gargle|start|continue|cont|resume|repeat|increase|inc|decrease|dec|slowly|slow|only|once|twice|thrice|times?|x|×|=|-|–|→|->|\+|&|@|\/|dose|doses|dosing|day|days|daily|week|weeks|month|months|hour|hours|minutes?|morning|noon|afternoon|evening|night|bedtime|today|tonight|tomorrow|first|last|next|until|till|if|when|while|awake|before|after|between|during|every|each|other|alternate|alternating|as|needed|directed|prn|max|maximum|up|not|exceed|more|than|same|time|both|left|right|side|area|areas|skin|face|scalp|body|affected|thin|layer|thinly|sparingly|water|milk|juice|glass|food|meals?|breakfast|lunch|dinner|supper|snack|empty|stomach|full|half|one|two|three|four|isa|isang|dalawa|dalawang|tatlo|tatlong|umaga|gabi|hapon|tanghali|inumin|inom|ipahid|ipatak|po|lang|tapos|pagkatapos|kumain|kain|bago|kung|may|loading|bolus|drip|infusion|total|remaining|divided|div|maintenance|initially|initial|dc|stop|off|hold|p|anst|nst|td|pre-\w+|post-\w+|[x×]\d+|am|pm|mwf|tths?|mon|tues?|wed|thurs?|fri|sat|sun)$/;
const TWO_MEANINGS = /^(od|os|ad|pr|pv|ac|pc|a\/c|p\/c|acb|acl|acd|pcb|pcl|pcd|po|sl|sc|sq|subq|im|iv|ivp|sivp|it|ngt|ogt|mdi|dpi|top|er|sr|xr|xl|mr|bd|tds|td|ic|mn|nn|am|pm|noc|hs|cp|pf|om|(ac|pc)[ &]+(and )?hs)$/;
const COMPLAINT = /^(pain|ache|aching|redness|red|itch|itching|itchy|swelling|swollen|swell|discharge|infection|sore|soreness|blurred|blurry|blurring|tearing|glaucoma|cataract|vision|stye|hordeolum|chalazion|conjunctivitis|keratitis|uveitis|trauma|injury|irritation|burning|loss|sx|surgery|op)$/;

/** Whether the meaning may be written (`true`), must be asked (`'ask'`) or the shorthand stays as it was typed (`false`). */
const isKnown = (typed: string) => typed.split(' ').every((word) => KNOWN.test(word));

/**
 * Whether "ac" or "pc" at the end of "qid, ac" goes with the meals of that dose. "qid, AC cells 2+" is about the eye,
 * "bid ac bath" about the bath, and "od, AC until INR 2" about another medicine.
 */
export function endsWithMeals(comma: boolean, forms: Forms, next: { typed: string; number?: boolean } | undefined, closed: boolean): boolean {
  if (!withMeals(forms)) return false;
  if (!next || closed) return true;
  return !comma && !next.number && !/^(the|first|last|only|am|pm|meals?|bath|shower|main|to|by|in|at|c)$/.test(next.typed) && (isKnown(next.typed) || /^(x ?\d.*|prn|po|hs|&|sos)$/.test(next.typed));
}

export function stands(parts: readonly Word[], at: number, forms: Forms, generic: string, text: string): boolean | 'ask' {
  const verdict = fits(parts, at, forms, text);
  if (!verdict) return false;
  const { typed, after, options } = parts[at]!;
  const last = parts[at - 1];
  const next = parts[at + 1];
  const kindOf = (part: Word | undefined) => part && (part.plain ?? part.options[0]?.kind);
  const number = (part: Word) => Boolean(part.number) || AMOUNT.test(part.typed) || COUNT.test(part.typed) || /^[\d½¼¾]/.test(part.typed);
  const known = (part: Word) => !/^(l|r)$/.test(part.typed) && (number(part) || part.plain !== undefined || part.options.length > 0 || isKnown(part.typed));
  const apart = Boolean(last && /[,;.:(]/.test(last.after));
  const solid = forms !== undefined && forms.every((form) => form === 'tablet' || form === 'capsule');
  const eye = !forms || forms.some((form) => form.startsWith('eye'));

  // "OD / OD?": whoever wrote it was not sure either.
  if (after.includes('?')) return 'ask';
  if (/^[a-z.\/]+$/.test(typed) && new RegExp(`\\b${typed.replace(/[./]/g, '\\$&')} ?\\?`).test(text)) return 'ask';
  if (/^(od|os)$/.test(typed)) {
    // Eye pressure and sight are written for each eye: "IOP 24 OD 26 OS".
    if (/\b(iop|va|bcva|cdr?|sph|cyl)\b/.test(text) && last && (last.number || /^(iop|va|bcva)$/.test(last.typed) || next?.number)) return false;
    if (EYE_SHOT.test(generic)) return 'ask';
    // Once a day cannot also be on some days of the week only.
    if (/\b[bt]iw\b/.test(text)) return 'ask';
    const dose = parts.slice(0, at).map((part) => kindOf(part) === 'unit').lastIndexOf(true);
    const often = parts.slice(dose + 1, at).filter((part) => kindOf(part) === 'frequency').length;
    if (typed === 'od' && eye && (/\b(taper\w*|wean|reduce|dec|decrease|down|step)\b/.test(text) || often > 1)) return 'ask';
    if (!forms?.includes('skin') && last && (/ (for )?(pain|fever)$/.test(last.typed) || kindOf(last) === 'finding' || kindOf(last) === 'disorder' || kindOf(last) === 'reason' || COMPLAINT.test(last.typed))) return 'ask';
    if (!forms?.includes('skin') && last && !apart && !known(last)) return 'ask';
    // "1 tab bid x 3 d, OD": how often was said, and nothing follows.
    if (typed === 'od' && solid && apart && often && (!next || !/^(x|for|then|until)/.test(next.typed) && kindOf(next) !== 'duration')) return 'ask';
    if (next && !after && !known(next) && !forms?.includes('skin')) return 'ask';
    return true;
  }
  if (TWO_MEANINGS.test(typed)) {
    const doubt = /^(hs|am|pm|nn|mn|noc)$/.test(typed) ? 'ask' : false;
    if (last && !apart && !known(last)) return doubt;
    // "IM R thigh".
    if (next && !after && !known(next) && !(/^(l|r)$/.test(next.typed) && BODY.test(parts[at + 2]?.typed ?? ''))) return doubt;
    // After the dose and how often it is given, "PR q4h", "IM in 1 wk" and "AC until INR 2" are about something else.
    if (!/^(hs|am|pm|nn|mn|noc|bd|tds)$/.test(typed) && last && /[,;.]/.test(last.after) && next && !after && parts.slice(0, at).some((part) => /frequency|timing/.test(kindOf(part) ?? ''))) return false;
  }
  // "Drops AD" without how often can also be "as directed".
  if (/^a\.?d\.?$/.test(typed) && !parts.some((part, i) => i !== at && /frequency|timing/.test(kindOf(part) ?? ''))) return 'ask';
  // "ocular HTN" is no high blood pressure.
  if (options.length === 1 && options[0]!.kind === 'reason' && last && !apart && !known(last) && !/^(hx|dx|tx|severe|mild|acute|chronic|uncontrolled|recurrent|has|no|s\/p|h\/o|due|because)$/.test(last.typed)) return false;
  return verdict;
}

/** Whether meals can matter for the medicine. */
export const withMeals = (forms: Forms) => !forms || forms.some((form) => /^(tablet|capsule|liquid|oral drops|lozenge|injection)$/.test(form));

function fits(parts: readonly Word[], at: number, forms: Forms, text: string): boolean {
  const mine = parts[at]!;
  const { typed } = mine;
  const last = parts[at - 1];
  const next = parts[at + 1];
  const kinds = new Set(mine.options.map(({ kind }) => kind));
  const kindOf = (part: Word | undefined) => part && (part.plain ?? part.options[0]?.kind);
  const is = (part: Word | undefined, ...wanted: Kind[]) => wanted.includes(kindOf(part)!);
  const words = last?.typed ?? '';
  const stop = !last || /[;.:]/.test(last.after);
  const comma = Boolean(last && /,/.test(last.after));
  const counted = Boolean(last && !last.after && (last.number || COUNT.test(words)));
  /** Straight after what is given: "1 tab", "500mg", "10 units", "tid", "SC". */
  const dosed = (part: Word | undefined): boolean => is(part, 'unit', 'measure', 'form', 'route', 'frequency', 'timing', 'duration', 'condition', 'site', 'side') || AMOUNT.test(part?.typed ?? '');
  const linked = LINK.test(words) && dosed(parts[at - 2]);
  const [only] = mine.options;

  // "q 8 w meals" is every 8 hours with meals, and "x 7 w food" 7 days with food.
  if (/(^|[\d ])w$/.test(typed) && /\d/.test(typed) && next && !mine.after && !next.number && (!dosed(next) || /^(bf|bfast|b|meals?|ac|pc)\b/.test(next.typed)) && !/^(then|and|&|only|\+)$/.test(next.typed)) return false;
  // A capful of powder is no capsule.
  if (/^(caps?)$/.test(typed) && !forms?.includes('capsule') && /\b(water|juice|dissolve|mix|gargle|glass|swish|rinse|full|capful|laundry)\b/.test(text)) return false;
  if (/^po$/.test(typed) && ((forms && forms.every((form) => form === 'inhaler' || form === 'nose')) || parts.slice(0, at).some((part, i) => part.typed === 'po' && !parts.slice(i, at).some((other) => other.number)))) return false;
  if (/^(caps?|capl?s?)$/.test(typed) && forms && !forms.some((form) => form === 'capsule' || form === 'tablet')) return false;
  if (typed === 'top' && next && (next.number || /^(half|part|third|quarter|of|portion|section|layer|coat|\d.*)$/.test(next.typed))) return false;
  if (typed === 'inhal' && counted) return false;
  if (/^(mdi|dpi)$/.test(typed) && /^(through|with|w\/)$/.test(words)) return false;
  if (typed === 'prn' && words === 'as') return false;
  if (typed === 'pv' && /^(d\/c|dc|bleed\w*|exam|discharge|spotting)$/.test(next?.typed ?? '')) return false;
  // A tablet can go into the rectum when it says so: "4 tab PR".
  if (typed === 'pr' && forms && fit('route:into the rectum', forms) === 'no' && !(is(last, 'unit') && !last!.after)) return false;
  // "SL" of an injection is a saline lock.
  if (mine.options.some(({ writes }) => /tongue|cheek/.test(writes)) && forms && !forms.some((form) => /^(tablet|capsule|liquid|oral drops|lozenge)$/.test(form))) return false;
  if (/^[ap]\.?\/?c\b/.test(typed) && forms && !forms.some((form) => /^(tablet|capsule|liquid|oral drops|lozenge|injection)$/.test(form))) return false;
  if (/^(er|sr|xr|xl)$/.test(typed)) return Boolean(forms === undefined || forms.some((form) => /^(tablet|capsule|liquid)$/.test(form))) && Boolean(next && !mine.after && (/^(tablets?|capsules?|caplets?|tabs?|caps?)$/.test(next.typed) || (dosed(next) && last && AMOUNT.test(words) || last && is(last, 'measure') && dosed(next))));

  // How often.
  if (kinds.has('frequency')) {
    if (typed === 'bd' && /^(needles?|syringes?|pen|ultra\w*|\d+ ?mm|\d+g)$/.test(next?.typed ?? '')) return false;
    if (last && !last.after && (TIMES.test(words) || /^(q|every|each|per|once|twice|thrice|times?|alt|alternate|other|bi|tri|semi|half|d|days?|doses?|one|two|three|four|five|six|eight|ten|twelve|[½¼¾])$/.test(words) || (last.number && TIMES.test(parts[at - 2]?.typed ?? '')))) return false;
    // "3 - 4x a day", "1 to 2x/wk".
    if (/^\d/.test(typed) && /^(-|–|to|or)$/.test(words) && (parts[at - 2]?.number || COUNT.test(parts[at - 2]?.typed ?? ''))) return false;
    // "q wk day", "q day 1-5".
    if (/^q ?(day|wk|week|w|mo|month)$/.test(typed) && !mine.after && next && (next.number || /^(\d.*|days?|ends?)$/.test(next.typed))) return false;
    // A patch is a TDS, a transdermal system.
    if (/^tds$/.test(typed) && forms?.includes('patch')) return false;
    if (/^(bd|tds)$/.test(typed) && !(stop || comma ? next && !next.number && dosed(next) : counted || linked || dosed(last) || /^(area|areas|face|scalp|to|then|up|lesions?|rash|skin|dose|same|x)$/.test(words) || BODY.test(words))) return false;
    // "VA 20/40 OD", "IOP 28 OD".
    if (/^od\b/.test(typed) && last?.number && !last.after && parts[at - 2] && !parts[at - 2]!.after && !dosed(parts[at - 2]) && !LINK.test(parts[at - 2]!.typed) && !GIVE.test(parts[at - 2]!.typed) && !/^(to|target|start|continue|resume|inc|increase|dec|decrease|up|↑|↓|dose|by)$/.test(parts[at - 2]!.typed)) return false;
  }

  // An infusion runs as a "gtt", a drip.
  if (/^gtts?\b/.test(typed) && forms && !forms.some((form) => /eye|ear|nose|oral drops|liquid|skin|nebule/.test(form))) return false;

  // How much.
  if (mine.options.length === 1 && (only!.kind === 'unit' || only!.kind === 'measure')) return counted || (only!.kind === 'unit' && Boolean(last && !last.after && AMOUNT.test(words))) || is(last, 'measure');
  if (mine.options.length === 1 && only!.kind === 'form' && !/^(er|sr|xr|xl)$/.test(typed)) return Boolean(last && !last.after) && (counted || AMOUNT.test(words) || is(last, 'measure', 'unit') || /^(apply|of|layer)$/.test(words));

  // How it goes in. "via NGT" says so itself.
  if (mine.options.length === 1 && only!.kind === 'route') {
    if (/^(via|per|thru|by)\b/.test(typed)) return next?.typed !== 'tube' && !(/\bos$/.test(typed) && forms?.some((form) => /eye|ear/.test(form)));
    if (typed === 'pr' && (PULSE.test(text) || next?.number)) return false;
    if (/^(via|per|thru|through|by)$/.test(words)) return next?.typed !== 'tube';
    if (/tube|inhaler/.test(only!.writes)) return Boolean(last && !stop) && dosed(last);
    // "IV L AC", "PC", "IM, Cardio" and the like are not a way to give something.
    if (stop) return is(next, 'frequency') && !mine.after;
    return dosed(last) || linked || GIVE.test(words) || (counted && is(next, 'frequency')) || (/^(iv|im|sc|sq|po)$/.test(typed) && /^(then|slow|deep|single|dose|now|crushed|tolerate|tolerating|to|shift)$/.test(words));
  }

  // When.
  if (mine.options.length === 1 && only!.kind === 'timing') {
    if (/^[ap]\.?\/?c\.?\b/.test(typed)) {
      // "1 h ac hs" can also be an hour before bedtime.
      if (/hs|bedtime/.test(typed) && !stop && is(last, 'duration')) return false;
      // "1 pc" is a piece, "on AC" an anticoagulant, "ac the largest meal" goes on.
      if (stop || counted || !(dosed(last) || linked)) return false;
      if (comma && !is(last, 'unit', 'measure', 'frequency', 'duration', 'route')) return false;
      if (!/meal|breakfast|lunch|dinner|bed/.test(typed) && parts.slice(at + 1, at + 5).some((part) => MEALS.test(part.typed)) && !mine.after) return false;
      return !(next && !mine.after && (next.number && !/^(x|for)/.test(next.typed) || /^(the|\d+(st|nd|rd|th)|b|largest|biggest|main|am|pm)$/.test(next.typed)));
    }
    // "q 8 hs" is hours, "30 mn" minutes, "8 am" and "12 am" clock times.
    if (counted && !/^\d/.test(typed)) return false;
    if (words === 'per') return false;
    // "in MN" is a place, and "in the NN" a ward.
    if (/^(mn|nn|hs)$/.test(typed) && /^(in|from|the|of|to)$/.test(words) && !last!.after) return false;
    if (typed === 'hs' && next && !mine.after && /^(at|bedtime)$/.test(next.typed)) return false;
    if (/^(q|every|other|alt|alternate|omni|omne|each|x)$/.test(words) && !last!.after) return !/^(hs|mn|nn|noc|nocte?|mane|q|\d.*)$/.test(typed) && words !== 'q' && words !== 'x';
    // In Tagalog "at" is "and".
    const earlier = parts[at - 2];
    if (words === 'at' && earlier && !/[;.,:]/.test(earlier.after) && !(is(earlier, 'unit', 'measure', 'form', 'route', 'duration', 'condition') || AMOUNT.test(earlier.typed) || earlier.number || GIVE.test(earlier.typed) || LINK.test(earlier.typed))) return false;
  }

  // Which side.
  if (/^(lt|rt|\(l\)|\(r\))$/.test(typed)) return BODY.test(next?.typed ?? '') && !mine.after;

  // How long.
  if (mine.options.length === 1 && only!.kind === 'duration') {
    if (/^(for|x|×|\d)/.test(typed) && /\d/.test(typed)) {
      if (last && !last.after && (last.number || COUNT.test(words) || TIMES.test(words) || words === 'until')) return false;
      // "x3 wk" can also be three times a week.
      if (/^x[1-7] (wk|week|mo|mth|month)$/.test(typed)) return false;
      if (/^x ?\d+ ?day$/.test(typed) && !/^x ?1 ?day$/.test(typed)) return false;
      if (next && !mine.after && (/^(old|ago|days?|d|wks?|weeks?|mos?|months?|ends?)$/.test(next.typed) || (/^x/.test(typed) && next.number))) return false;
      // "for 2/12 procedure" is a date.
      if (/\/(7|12|52)$/.test(typed)) {
        if (/^for/.test(typed) && !(last && dosed(last))) return false;
        if (last && !dosed(last) && !/^(area|areas|plaques|then|cont|continue|max|up|and|complete)$/.test(words) && !BODY.test(words)) return false;
        if (/^for/.test(typed) && next && !mine.after && !dosed(next) && !LINK.test(next.typed)) return false;
        // "x 3/7 q wk" is three days of each week.
        if (is(next, 'frequency') && /^(q|every|each|per|once)/.test(next!.typed) && !mine.after) return false;
        const count = Number(/(\d+)\//.exec(typed)?.[1]);
        return !(typed.endsWith('/7') && count > 21);
      }
      return true;
    }
    // "at 6 H" and "0800H" are clock times.
    if (/^h(rs?)?$/.test(typed) && (/(^| )(at|@) ?\d+ ?h\b/.test(text) || /^\d{4}$/.test(words))) return false;
    if (/^mins?$/.test(typed) && last?.number && /\b(sbp|dbp|map|bp|hr|rr)\b/.test(text) && !/^(q|every|x|for|after|over|wait|in|within|at|by|give|then|rest|recheck|repeat)$/.test(parts[at - 2]?.typed ?? '')) return false;
    // "HR 55", "max 4 min 4 h apart", "2 Mo 2 Tu".
    if (/^hrs?$/.test(typed) && (PULSE.test(text.replace(/\bhrs?\b/g, '')) || (typed === 'hr' && next && !mine.after && (next.number || /^[<>≤≥]/.test(next.typed))))) return false;
    if (typed === 'min' && (/^(max|maximum)$/.test(parts[at - 2]?.typed ?? '') || (next?.number && !mine.after))) return false;
    if (/^mo$/.test(typed) && /\b(tu|we|th|fr|sa|su)\b/.test(text)) return false;
  }
  return true;
}
