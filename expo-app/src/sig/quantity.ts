/**
 * Works out how much to dispense from a sig in full words, such as "1 capsule three times daily for 7
 * days". Every word has to be counted or be known to change nothing: a sig that is not understood
 * completely gets no quantity. Shorthand is not read here, the sig reading spells it out first.
 */
import { listedStrength } from '../voice/strength';

export interface QuantityIdea {
  /** `sig`: the sig says it. `days`: the sig says no duration, so the title does. `note`: only to know. */
  kind: 'sig' | 'days' | 'note';
  /** What goes into the field. A note has none. */
  quantity?: string;
  title: string;
  /** What it was worked out from, with every assumption. */
  why: string;
}

interface Medicine {
  /** The sig in full words. */
  words: string;
  strength: string;
  /** May be empty, for a medicine typed by hand. The unit in the sig then leads. */
  form: string;
}

type Unit = 'tablet' | 'capsule' | 'lozenge' | 'suppository' | 'film' | 'sachet' | 'nebule' | 'vial' | 'ampoule' | 'syringe' | 'patch' | 'mL' | 'g' | 'drop' | 'puff' | 'spray' | 'unit';
type Range = [low: number, high: number];

// ---- Forms ----

type Group = 'unit' | 'none' | 'nebule' | 'puffs' | 'injection' | 'applied' | 'patch' | 'oral drops' | 'drops' | 'liquid';
/** The first match wins. Written against every form in the drug list. */
const GROUPS: [Group, RegExp][] = [
  ['unit', /tablet|caplet|dragee|capsule|softgel|lozenge|pastille|suppositor|pessary|vaginal insert|sachet|tea bag|chewing gum|film(?!.coated hydro)|strip|lyophilisate/],
  ['none', /volatile|\bgas\b|liquid for inhal|liquid inhal|dialysis|ha?emofilt|irrigat|enema|implant|intrauterine|intratracheal|wipe|sponge/],
  ['nebule', /nebuli[sz]|^(saline )?solution for (oral )?inhalation/],
  ['puffs', /inhal|actuation|metered|spray|aerosol/],
  ['injection', /inject|infus|\bi\.? ?[vm]\b|vial|depot|parenteral|intra(ven|musc|ocular|vesical|peritoneal)/],
  ['applied', /cream|ointment|gel\b|paste|lotion|liniment|shampoo|soap|topical|cleans|scalp|wash|\boil\b|lacquer|embrocation|paint|tincture|astringent|dusting|moisturizer|douche|\bscent/],
  ['patch', /patch|transdermal|plaster/],
  ['oral drops', /(oral|adult|pediatric|syrup|granules|powder).*drops?\b/],
  ['drops', /op\w*h\w*mic|\beye\b|\bear\b|\botic\b|nasal|\bdrops?\b/],
  ['liquid', /syrup|suspension|solution|elixir|liquid|granules|powder|gargle/],
];
export const groupOf = (text: string) => GROUPS.find(([, form]) => form.test(text))?.[0];

/** Whole things that can be counted, by the words that name them in a sig or a form. */
const WHOLE: [Unit, string][] = [
  ['tablet', 'tablets?|caplets?|dragees?'],
  ['capsule', 'capsules?|soft ?gels?'],
  ['lozenge', 'lozenges?|pastilles?'],
  ['suppository', 'suppository|suppositories|pessary|pessaries|vaginal inserts?'],
  ['film', 'films?|strips?'],
  ['sachet', 'sachets?|packets?'],
  ['nebule', 'nebules?'],
  ['vial', 'vials?'],
  ['ampoule', 'ampoules?|ampules?|ampuls?'],
  ['syringe', 'syringes?'],
  ['patch', 'patch|patches'],
];
const MEASURED: [Unit, string][] = [
  ['mL', 'ml|cc|millilit(?:er|re)s?'],
  ['drop', 'drops?'],
  ['puff', 'puffs?|inhalations?|actuations?'],
  ['spray', 'sprays?'],
];
const UNITS = [...WHOLE, ...MEASURED].map(([unit, words]) => [unit, new RegExp(`^(?:${words})$`)] as const);
const unitOf = (word: string) => UNITS.find(([, words]) => words.test(word))?.[0];
export const wholeUnits = (form: string) => WHOLE.filter(([, words]) => new RegExp(`\\b(?:${words})\\b`).test(form.replace(/film.coated/g, ''))).map(([unit]) => unit);

/** Whether a medicine in this group is counted by this unit. */
const COUNTED: Partial<Record<Unit, (Group | undefined)[]>> = {
  sachet: [undefined, 'liquid'],
  nebule: [undefined, 'nebule', 'liquid'],
  vial: [undefined, 'injection', 'nebule', 'drops'],
  ampoule: [undefined, 'injection', 'nebule', 'drops'],
  syringe: [undefined, 'injection'],
  patch: [undefined, 'patch'],
  mL: [undefined, 'liquid', 'oral drops'],
  g: ['applied'],
  drop: [undefined, 'drops'],
  puff: [undefined, 'puffs'],
  spray: [undefined, 'puffs'],
  unit: ['injection'],
};

// ---- From words to steps ----

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const FRACTIONS: Record<string, string> = { '¼': '1/4', '½': '1/2', '¾': '3/4', '⅓': '1/3', '⅔': '2/3' };
/** Anything that changes the count in a way that is not read here, wherever it stands. */
const UNREAD = /\b(?:(?:until|till|except|skip|stop|hold|pause|resume|continue|thereafter|afterwards?|double|alternating|alternate(?! days?\b| weeks?\b)|directed|instructed|advised|taper|reduce|decrease|increase|adjust|titrate|unless|depending|repeat|refills?)\b|not? (?:to )?(?!more than|take more than|to exceed|exceed))/;

/** Lower case, numbers as digits, ranges as "4-6", and every pause as " , ". */
export function plain(text: string): string {
  const words = ` ${text.toLowerCase()} `
    // One half, or one and a half.
    .replace(/\bone (?=1\/[2-4]\b)/g, 'unclear ')
    .replace(/[¼½¾⅓⅔]/g, (sign) => ` ${FRACTIONS[sign]}`)
    .replace(/[–—]/g, '-')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/([a-z])-(?=[a-z])/g, '$1 ')
    .replace(/\bx(?=\d)/g, 'x ')
    .replace(/(\d)(?=(?:ml|cc|mg|mcg|g|iu|x|d|days?|wks?|weeks?|months?)\b)/g, '$1 ')
    .replace(new RegExp(`\\b(${TENS.join('|')})(?: (${ONES.slice(1, 10).join('|')}))?\\b`, 'g'), (_, ten: string, one?: string) => String((TENS.indexOf(ten) + 2) * 10 + (one ? ONES.indexOf(one) : 0)))
    .replace(new RegExp(`\\b(${ONES.join('|')})\\b`, 'g'), (word) => String(ONES.indexOf(word)))
    .replace(/\bonce\b/g, '1 time')
    .replace(/\btwice\b/g, '2 times')
    .replace(/\bthrice\b/g, '3 times')
    // "Two half tablets" stays unread.
    .replace(/(\d )?\b(?:an? )?half(?: an?| of an?)?(?= (?!glass|cup))/g, (all, before?: string) => (before ? all : '1/2'))
    .replace(/(\d)(?: and |[ -])(?:a )?(?=[1-3]\/[2-4]\b)/g, '$1 ')
    .replace(/(^|[^\d./])(?:(\d+) )?([1-3])\/([2-4])(?![\d/])/g, (_, lead: string, whole: string | undefined, top: string, bottom: string) => lead + String(Number(whole ?? 0) + Number(top) / Number(bottom)))
    .replace(/(\s)\.(?=\d)/g, '$10.')
    // "3x a day", "3x/day" and "3 tablets/day".
    .replace(/(\d) ?x ?(?=\/|a day|per day|daily|a week|per week|weekly)/g, '$1 times ')
    .replace(/ ?\/ ?(?=day\b|week\b)/g, ' a ')
    .replace(/(\d) ?\( ?(\d[\d.]*) ?\)/g, (all, one: string, again: string) => (one === again ? one : all))
    .replace(/(\d) ?(?:-|to|or) ?(?=\d)/g, '$1-')
    .replace(/\.(?!\d)|[,;:()\n]| - /g, ' , ')
    .replace(/[&+]/g, ' and ')
    .replace(/\s+/g, ' ')
    .replace(/(?: ,)+/g, ' ,')
    .replace(/ , and /g, ' and ')
    .trim();
  return words.replace(/^[, ]+|[, ]+$/g, '').replace(/\bwith or without (food|meals)\b/, 'with food');
}

interface Dose {
  amount: Range;
  unit: Unit;
  /** What was assumed to get here, such as a teaspoon as 5 mL. */
  as?: string;
}
/** `mass` is the unit of a dose in mg, or the mg said after a number of tablets. */
type SaidDose = Dose & { mass?: string };
interface Duration {
  count: Range;
  unit: 'day' | 'week' | 'month' | 'dose';
}
/** One dose with its own times: "1 tablet in the morning and 2 at bedtime" has two. */
export interface Part {
  dose?: SaidDose;
  once?: boolean;
  perDay?: Range;
  /** As said in "every 4 to 6 hours", of which `perDay` follows. */
  hours?: Range;
  /** Days from one dose, or day of doses, to the next. */
  every?: number;
  perWeek?: number;
  daysAWeek?: number;
  /** Those days, if they are named. */
  weekdays?: Weekday[];
  /** "On days 2 to 5": it does not start on the first day. */
  shifted?: boolean;
  perMonth?: number;
  everyMonths?: number;
  /** Moments of the day, each with the times that name it. */
  moments: { at: Set<string>; joined: string }[];
  /** The same moments as said, such as "before breakfast". */
  said?: { side: 'before' | 'after' | 'with' | undefined; time: string; offset?: string }[];
  sites?: number;
  duration?: Duration;
  /** The duration stood before the first dose, so it is for all of them. */
  early?: boolean;
  asNeeded?: boolean;
  most?: { count: number; unit?: Unit | 'time' };
  /** Meals without saying how many: "before meals", "with each meal". */
  eachMeal?: boolean;
  upTo?: boolean;
  injected?: boolean;
}

const N = '(\\d+(?:\\.\\d+)?)(?:-(\\d+(?:\\.\\d+)?))?';
const A = '(?:a|per|each|every|in a)';
const DAY = `(?:${A} day|daily|(?:in|every|per) 24 hours)`;
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
const short = (day: string) => day.slice(0, 3) as Weekday;
const WEEKDAY = `(?:${WEEKDAYS.join('|')})s?`;
const SINGLE = 'tongue|skin|chest|upper arm|upper back|back|abdomen|cheek|vagina|rectum|affected area';
const TIMES: [string, string][] = [
  ['snack', 'late evening snack'],
  ['morning', 'morning|breakfast'],
  ['noon', 'noon|midday|lunch|lunchtime'],
  ['afternoon', 'afternoon'],
  ['evening', 'evening meal|evening|night|nightly|dinner|supper'],
  ['bedtime', 'bedtime|going to bed|going to sleep|bed|sleeping|sleep'],
  ['meals', 'meals?|food|eating'],
];
/** What a medicine is for. Any other word after "for" may change the count, as in "for husband and wife". */
const REASON = new RegExp(`^(?:${[
  'pains?|fevers?|coughs?|colds?|flu|itch|itching|itchiness|rash|rashes|hives|allergy|allergies|allergic|infections?|inflammation|swelling|redness|burning|irritation',
  'nausea|vomiting|dizziness|vertigo|motion|sickness|asthma|wheezing|breathing|shortness|breath|heartburn|reflux|acidity|hyperacidity|ulcers?|bloating|gas|constipation|diarrh?o?ea|lbm|cramps?|spasms?',
  'gout|acne|diabetes|cholesterol|triglycerides|uric|acid|blood|pressure|sugar|high|low|heart|chest|back|neck|knees?|eyes?|ears?|throat|nose|nasal|sore|runny|stuffy|congestion|phlegm|plema|tooth|gum|mouth|oral',
  'abdominal|stomach|muscle|joint|nerve|bone|skin|scalp|fungal|bacterial|viral|urinary|tract|vaginal|bladder|prostate|kidney|liver|lung|thyroid|wounds?|burns?|worms|deworming|bleeding|menstrual|menopausal',
  'anxiety|depression|seizures?|epilepsy|insomnia|sleep|stroke|palpitations|angina|failure|attack|disease|disorder|deficiency|syndrome|vitamin|iron|calcium|bones|pneumonia|dementia|tuberculosis|malaria|dengue',
  'relief|control|treatment|maintenance|prevention|prophylaxis|supplement|supplementation|symptoms?|severe|mild|moderate|chronic|acute|dry|productive|breakthrough',
  '[a-z]+(?:itis|osis|emia|uria|ache|algia|pathy|tension|iasis|spasm|rrhea|rrhoea)',
].join('|')})$`);

const range = (low: string, high?: string): Range => [Number(low), Number(high ?? low)];
const same = (a: Range | undefined, b: Range) => a === undefined || (a[0] === b[0] && a[1] === b[1]);

type Rule = [words: RegExp, take: (part: Part, found: RegExpExecArray, joined: string) => boolean];
const rule = (words: string, take: Rule[1] = () => true): Rule => [new RegExp(`^(?:${words})(?= |$)`), take];

const daily = (part: Part, times: Range) => same(part.perDay, times) && ((part.perDay = times), true);
const spaced = (part: Part, days: number) => (part.every ?? days) === days && ((part.every = days), true);

const LENGTH = '(fortnights?|d|days?|wks?|weeks?|months?|doses)';
function lasts(part: Part, [least, most]: Range, unit: string, upTo: string | undefined, joined: string) {
  if (part.duration || joined === 'and' || ![least, most].every((n) => Number.isInteger(n) && n > 0)) return false;
  if (unit.startsWith('fortnight')) part.duration = { count: [least * 14, most * 14], unit: 'day' };
  else part.duration = { count: [least, most], unit: unit === 'doses' ? 'dose' : unit.startsWith('d') ? 'day' : unit.startsWith('w') ? 'week' : 'month' };
  if (upTo) part.upTo = true;
  return true;
}

/** Times and places, tried in order. Each returns false when it contradicts what was read before. */
const RULES: Rule[] = [
  rule(`(?:for )?(\\d) days ${A} week`, (part, [, days]) => part.daysAWeek === undefined && Number(days) <= 7 && ((part.daysAWeek = Number(days)), true)),
  rule(`(?:up to|(?:up to )?(?:a )?max(?:imum)?(?: of)?|(?:no|not|do not take) more than|(?:do not|not to) exceed|not exceeding) (\\d+) ([a-z]+ )?${DAY}`, (part, [, count, word], joined) => {
    // "Up to 4 times a day" is how often, not how many.
    const unit = word && (/^times? $/.test(word) ? 'time' : unitOf(word.trim()));
    if (part.most || joined === 'and' || (word && !unit)) return false;
    part.most = { count: Number(count), unit: unit || undefined };
    return true;
  }),
  rule(`${N} times? ${DAY}`, (part, [, low, high]) => daily(part, range(low!, high))),
  rule(`${N} times? (?:${A} week|weekly)`, (part, [, low, high]) => part.perWeek === undefined && !high && ((part.perWeek = Number(low)), true)),
  rule(`(\\d+) times? (?:${A} (?:calendar )?month|monthly)`, (part, [, times]) => part.perMonth === undefined && ((part.perMonth = Number(times)), true)),
  rule(`(?:1 time )?every ${N} ?(?:hours?|hourly)`, (part, [, low, high]) => {
    const [from, to] = range(low!, high);
    if (from > 24) return from === to && spaced(part, from / 24);
    if (!Number.isInteger(24 / from) || to > 24 || !daily(part, [24 / to, 24 / from])) return false;
    part.hours = [from, to];
    return true;
  }),
  rule('every hour|hourly', (part) => daily(part, [24, 24]) && ((part.hours = [1, 1]), true)),
  rule('(?:1 time )?(?:every (?:other|2nd|second) day|(?:on |every )?alternate days?)', (part) => spaced(part, 2)),
  rule(`(?:1 time )?every (\\d+) (day|week|month)s?`, (part, [, count, unit]) => {
    if (unit === 'month') return part.everyMonths === undefined && ((part.everyMonths = Number(count)), true);
    return Number(count) > 0 && spaced(part, Number(count) * (unit === 'week' ? 7 : 1));
  }),
  rule('(?:every|on alternate|every other|alternate) weeks?', (part, [found]) => (found === 'every week' ? part.perWeek === undefined && ((part.perWeek = 1), true) : spaced(part, 14))),
  rule('weekly|(?:a|per|each) week', (part) => part.perWeek === undefined && ((part.perWeek = 1), true)),
  rule('monthly|(?:every|a|per) (?:calendar )?month', (part) => part.perMonth === undefined && ((part.perMonth = 1), true)),
  rule(`(?:(?:on|every|each) )?(${WEEKDAY})(?: through | to )(${WEEKDAY})`, (part, [, from, to]) => {
    const days = WEEKDAYS.indexOf(to!.replace(/s$/, '')) - WEEKDAYS.indexOf(from!.replace(/s$/, '')) + 1;
    return part.daysAWeek === undefined && days > 0 && ((part.daysAWeek = days), (part.weekdays = WEEKDAYS.slice(WEEKDAYS.indexOf(from!.replace(/s$/, '')), days + WEEKDAYS.indexOf(from!.replace(/s$/, ''))).map(short)), true);
  }),
  rule(`(?:(?:on|every|each) )?${WEEKDAY}(?:(?: ,| and| ,? ?and)(?: (?:on|every))? ${WEEKDAY})*`, (part, [found]) => {
    const days = found.match(new RegExp(WEEKDAY, 'g'))!.map((day) => day.replace(/s$/, ''));
    return part.daysAWeek === undefined && new Set(days).size === days.length && ((part.daysAWeek = days.length), (part.weekdays = days.map(short)), true);
  }),
  rule('(?:as )?(?:a )?(?:1 )?single dose|1 dose only|1 time only|(?:1 time )?(?:immediately(?! (?:before|after))|now|right away|on day 1)', (part) => ((part.once = true), true)),
  rule('on days? (\\d+)-(\\d+)', (part, [, from, to]) => part.duration === undefined && ((part.duration = { count: [Number(to) - Number(from) + 1, Number(to) - Number(from) + 1], unit: 'day' }), (part.shifted = from !== '1'), true)),
  // "A day" without "for" is a frequency.
  rule(`(?:for|x) (up to )?a ${LENGTH}(?: only)?`, (part, [, upTo, unit], joined) => lasts(part, [1, 1], unit!, upTo, joined)),
  rule(`(?:(?:for|x) (?:the next |a total of )?)?(up to )?${N} ${LENGTH}(?: only)?`, (part, [, upTo, low, high, unit], joined) => lasts(part, range(low!, high), unit!, upTo, joined)),
  rule(`(?:(?:${N} (minutes?|hours?)|immediately|right|1 time) )?((?:(?:before|after|with|at|in|on|during|every|each|a) )*)(?:the )?(?:each |every )?(${TIMES.map(([, words]) => words).join('|')})`, (part, [found, low, high, unit, before, time], joined) => {
    const at = TIMES.find(([, words]) => new RegExp(`^(?:${words})$`).test(time!))![0];
    const last = part.moments.at(-1);
    // "In the evening after dinner" is one moment, "in the morning and at bedtime" are two.
    const close = last && (at === 'meals' || last.at.has(at) || last.at.has('meals') || (['evening', 'bedtime'].includes(at) && (last.at.has('evening') || last.at.has('bedtime'))));
    if (last && !joined && !close) return false;
    if (last && joined === 'and' && last.at.has(at)) return false;
    if (last && (!joined || (joined === ',' && last.at.has(at)))) last.at.add(at);
    else part.moments.push({ at: new Set([at]), joined: last ? joined : '' });
    const side = (['before', 'after', 'with'] as const).find((one) => before!.includes(one));
    // "After breakfast, lunch and dinner" is after each of them.
    // "At dinner" after "before breakfast" is not before it.
    const earlier = joined && !/\b(?:at|in|on|during)\b/.test(before!) && at !== 'bedtime' && /breakfast|lunch|dinner|supper|meal/.test(time!) ? part.said?.at(-1)?.side : undefined;
    (part.said ??= []).push({ side: side ?? earlier, time: time!, ...(unit && { offset: high ? '?' : String(Number(low) * (unit.startsWith('h') ? 60 : 1)) }) });
    if (at === 'meals' && /meals$|(?:each|every) meal$/.test(found)) part.eachMeal = true;
    return true;
  }),
  rule(DAY, (part) => daily(part, [1, 1])),
  rule('(?:only )?(?:as|if|when|whenever) (?:needed|required|necessary)', (part, _, joined) => joined !== 'and' && ((part.asNeeded = true), true)),
  rule('(?:(?:to|in|into|on|for) )?(?:the )?(both|each|every|per|left|right|affected|operated|1) (eyes?|ears?|nostrils?)', (part, [, which, place], joined) => {
    const two = /both|each|every|per/.test(which!);
    if (part.sites || joined === 'and' || (place!.endsWith('s') && which !== 'both')) return false;
    part.sites = two ? 2 : 1;
    return true;
  }),
  rule('(?:by|per|via) (?:the )?(?:mouth|orem|rectum|inhalation|injection|nebuli[sz]er|nebuli[sz]ation|[a-z]+(?: [a-z]+)? route)|orally|rectally|vaginally|sublingually|buccally|topically|subcutaneously|intramuscularly|intravenously', (part, [found]) => {
    if (/inject|venous|muscular|cutaneous|intra/.test(found)) part.injected = true;
    return true;
  }),
  rule(`(?:to|on|onto|in|into|over|under|inside) (?:the |your )?(?:${SINGLE})`),
  rule(`(?:(?:dissolved?|mixed|mix|diluted?) )?(?:in|with) (?:(?:${N}|a|half|1/2|plenty|full|ml|of|glass|glasses|cup|cups|some) )*(?:water|juice|milk)`),
  rule('on an empty stomach|swallow(?:ed)? whole|shake well(?: before use)?'),
  rule('please|takes?|give|apply|instill?|insert|inhale|inject|use|place|put|spray|chew|dissolve|drink|swallow|administer|nebuli[sz]e|infuse|gargle'),
];

/** Words that may change how much or how often, so that nothing can be read past them. */
const WEIGHTY = new RegExp(`\\d|^(?:or|if|but|not?|never|without|except|only|other|than|least|more|less|above|below|over|under|max|maximum|minimum|total|start|end|last|first|second|third|next|remaining|finally|gradually|slowly|load|loading|dose|doses|bolus|drip|kg|kilogram|body|weight|minutes?|mins?|hours?|hourly|hrs?|days?|daily|nightly|weeks?|weekly|months?|monthly|years?|times?|every|each|per|am|pm|x|half|quarter|additional|extra|add|plus|minus|missed|instead|q|pc|ac|cc|shift|desired|wkly|wks?|mos?|nn|mn|bi|semi|while|awake|long|lib|omit|unless|whenever|kung|pag|kapag|habang|hanggang|saka|tapos|muna|pagkatapos|sun|mon|tues?|wed|thu(?:rs)?|fri|sat|mwf|tths?|twice|thrice|od|bd|bid|tds|tid|qid|qds|qd|qod|hs|prn|stat|sos|${[...WHOLE, ...MEASURED].map(([, words]) => words).join('|')}|${WEEKDAYS.join('s?|')}s?)$`);

/** Something else to do than taking the medicine. What is said after it may be about that. */
const ELSE_TO_DO = /^(?:change|check|monitor|measure|record|log|clean|wash|rinse|gargle|remove|rotate|limit|assess|observe|examine?|exam|test|draw|read|flush|call|visit|review|see|buy|supply|return|follow|next|restrict|exercise|massage|compress|soak|care|cbg|bg|fbs|bp|pr|rr|hr|inr|labs?|sugar)$/;

/** Reads one step. `undefined` when a word is left over, or with `past` when that word may matter. */
function readStep(step: string, medicine: { form: string; own: Unit | undefined; before: Unit | undefined }, past = false): Part[] | undefined {
  const parts: Part[] = [{ moments: [] }];
  let rest = step;
  let joined = '';
  let aside = false;
  const move = (used: number) => {
    rest = rest.slice(used).trimStart();
    joined = '';
  };
  while (rest) {
    const pause = /^(,|and)(?: |$)/.exec(rest);
    if (pause) {
      if (joined === 'and') return undefined;
      move(pause[0].length);
      joined = pause[1]!;
      if (!rest) return undefined;
      continue;
    }
    const part = parts.at(-1)!;
    const time = RULES.map(([words, take]) => ({ found: words.exec(rest), take })).find(({ found }) => found);
    const dose = readDose(rest, medicine, parts.flatMap(({ dose }) => dose?.unit ?? []).at(-1) ?? medicine.before);
    if (aside && (dose || time)) return undefined;
    if (dose && !(dose.bare && time)) {
      const { used, bare, dose: value } = dose;
      // "Twice a day, 8 in the morning" is a clock, not eight tablets.
      if (past && bare) return undefined;
      if (bare && parts.some((other) => other.dose && (other.perDay || !joined))) return undefined;
      if (part.dose) parts.push({ moments: [], dose: value });
      else {
        part.dose = value;
        if (part.duration) part.early = true;
      }
      move(used);
      continue;
    }
    if (time) {
      // "Pap smear 1 month" is no duration.
      const lasting = part.duration;
      if (!time.take(part, time.found!, joined)) return undefined;
      if (past && part.duration !== lasting && !/^(?:for|x|on days?)\b/.test(rest)) return undefined;
      move(time.found![0].length);
      continue;
    }
    const reason = readReason(rest) || (parts.at(-1)!.asNeeded && !joined ? readReason(`for ${rest}`) - 4 : 0);
    if (reason > 0) {
      move(reason);
      continue;
    }
    const word = rest.split(' ', 1)[0]!;
    if (!past || WEIGHTY.test(word)) return undefined;
    aside ||= ELSE_TO_DO.test(word);
    move(word.length);
  }
  return parts;
}

/** "For pain and fever" says nothing about how much. Returns its length. */
function readReason(rest: string): number {
  if (!rest.startsWith('for ')) return 0;
  const words = rest.split(' ').slice(1);
  let count = 0;
  while (count < words.length) {
    const joined = words[count] === 'and' || words[count] === 'of' ? 1 : 0;
    if (!REASON.test(words[count + joined] ?? '')) break;
    count += joined + 1;
  }
  return count && ['for', ...words.slice(0, count)].join(' ').length;
}

const MASS = '(mg|milligrams?|mcg|µg|ug|micrograms?|g|gm|grams?|iu|units?)';
const inMg = (value: number, unit: string) => (/^(mcg|µg|ug|micro)/.test(unit) ? value / 1000 : /^g/.test(unit) ? value * 1000 : value);

function readDose(rest: string, medicine: { form: string; own: Unit | undefined }, before: Unit | undefined): { dose: SaidDose; used: number; bare?: boolean } | undefined {
  const spoon = new RegExp(`^${N} (tea|table)spoon(?:ful)?s?(?: , ${N} (?:ml|cc) ,?)?(?= |$)`).exec(rest);
  if (spoon) {
    const [found, low, high, kind, volume] = spoon;
    const each = kind === 'tea' ? 5 : 15;
    if (volume && (high || Number(volume) !== Number(low) * each)) return undefined;
    const [a, b] = range(low!, high);
    return { dose: { amount: [a * each, b * each], unit: 'mL', as: `1 ${kind}spoon as ${each} mL` }, used: found.length };
  }
  const mass = new RegExp(`^${N} ${MASS}(?= |$)`).exec(rest);
  if (mass) return { dose: { amount: range(mass[1]!, mass[2]), unit: 'unit', mass: mass[3] }, used: mass[0].length };

  const counted = new RegExp(`^(?:${N}|an?) (?:(?:film coated|enteric coated|effervescent|chewable|vaginal|rectal|sublingual|soft|prefilled|pre filled|transdermal) )*([a-z]+)(?= |$)`).exec(rest);
  const amount = counted?.[1] ? range(counted[1], counted[2]) : ([1, 1] as Range);
  const word = counted?.[3] ?? '';
  // "Tab" and "caps" are the first letters of the medicine's own form.
  const stem = word.replace(/s$/, '');
  const inForm = stem.length > 2 ? medicine.form.match(/[a-z]+/g)?.find((other) => other.startsWith(stem)) : undefined;
  const unit = unitOf(word) ?? (inForm && unitOf(inForm));
  if (counted && unit) {
    const spoons = unit === 'mL' && /^ , ([\d.]+) (tea|table)spoon(?:ful)?s? ?,?(?= |$)/.exec(rest.slice(counted[0].length));
    if (spoons) return amount[0] === amount[1] && Number(spoons[1]) * (spoons[2] === 'tea' ? 5 : 15) === amount[0] ? { dose: { amount, unit }, used: counted[0].length + spoons[0].length } : undefined;
    const said = new RegExp(`^ ,? ?(\\d+(?:\\.\\d+)?) ${MASS}(?: ,|(?= |$))`).exec(rest.slice(counted[0].length));
    return { dose: { amount, unit, ...(said && { mass: `${said[1]} ${said[2]}` }) }, used: counted[0].length + (said?.[0].length ?? 0) };
  }
  const bare = new RegExp(`^${N}(?= |$)`).exec(rest);
  const known = before ?? medicine.own;
  // "500 twice a day" and "0.25 daily" leave out mg, not tablets.
  const likely = bare && [bare[1], bare[2] ?? bare[1]].every((one) => Number(one) <= 20 && Number.isInteger(Number(one) * 2));
  return bare && likely && known ? { dose: { amount: range(bare[1]!, bare[2]), unit: known }, used: bare[0].length, bare: true } : undefined;
}

/**
 * Directions of a single dose, such as "1 tablet twice a day for 7 days". Nothing when any word is left over, or there are
 * more. With `past`, words that say nothing about the dose are passed over: what comes out is a question for the doctor.
 */
export function readOne(words: string, form: string, past = false): Part | undefined {
  const formText = form.toLowerCase().trim();
  const own = wholeUnits(formText);
  const sig = plain(words).replace(/ ,?(?: and)? ?then stop$/, '');
  if (!sig || UNREAD.test(sig) || /\b(?:then|followed by|total)\b/.test(sig)) return undefined;
  const parts = readStep(sig, { form: formText, own: own.length === 1 ? own[0] : undefined, before: undefined }, past);
  return parts?.length === 1 ? parts[0] : undefined;
}

// ---- From steps to a number ----

/** Doses on a day with doses, or `undefined` when the times of day do not agree with it. */
export function dosesPerDay({ perDay, moments, eachMeal, every, perWeek, daysAWeek, perMonth, everyMonths }: Part): Range | undefined {
  const real = moments.filter(({ at }) => !(at.size === 1 && at.has('meals')));
  const meals = moments.length - real.length;
  const mealsAnd = moments.some(({ at, joined }, i) => at.size === 1 && at.has('meals') && (joined === 'and' || moments[i + 1]?.joined === 'and'));
  const count = real.length + (mealsAnd ? 3 : 0);
  if (meals > 1) return undefined;
  if (perDay) {
    const once = perDay[1] === 1 && real.every(({ at, joined }) => joined !== 'and' && (at.has('evening') || at.has('bedtime')));
    return !count || once || (perDay[0] === count && perDay[1] === count) ? perDay : undefined;
  }
  if (mealsAnd) return undefined;
  if (!real.length) return !meals || (!eachMeal && (every || perWeek || daysAWeek || perMonth || everyMonths)) ? [1, 1] : undefined;
  // A list without "and" may be one moment said twice.
  return real.length > 1 && !real.some(({ joined }) => joined === 'and') ? undefined : [count, count];
}

interface Course {
  total: number;
  why: string;
  atMost: boolean;
}

const show = (value: number) => String(Math.round(value * 100) / 100);
const many = (count: number, word: string) => `${show(count)} ${count === 1 ? word : word === 'suppository' ? 'suppositories' : word === 'patch' ? 'patches' : word === 'mL' || word === 'g' ? word : `${word}s`}`;

function course(part: Part, duration: Duration | undefined): Course | undefined {
  const { dose, every, perWeek, perMonth, everyMonths, most } = part;
  if (!dose) return undefined;
  const size = dose.amount[1] * (part.sites ?? 1);
  const amount = show(size) + (dose.unit === 'mL' || dose.unit === 'g' ? ` ${dose.unit}` : '');
  const timed = part.perDay || part.moments.length || every || perWeek || part.daysAWeek || perMonth || everyMonths;
  if (part.once) return timed || part.duration || part.asNeeded || most ? undefined : { total: size, why: `${amount} once`, atMost: dose.amount[0] !== dose.amount[1] };
  // "As needed, at most 4 a day" says enough without a frequency.
  if (!duration || (!timed && !most)) return undefined;

  const perDay = dosesPerDay(part);
  if (!perDay) return undefined;
  const { count, unit } = duration;
  const length = count[1];
  const lengthText = `${show(length)} ${unit}${length === 1 ? '' : 's'}`;
  const days = unit === 'day' ? length : unit === 'week' ? length * 7 : length * 30;
  const daysText = unit === 'month' ? `${lengthText} (${days} days)` : lengthText;
  let atMost = Boolean(part.asNeeded || part.upTo || most) || [dose.amount, perDay, count].some(([low, high]) => low !== high);
  const done = (total: number, why: string): Course => ({ total, why: `${atMost ? 'at most ' : ''}${why}`, atMost });
  if (dose.amount[0] > dose.amount[1] || perDay[0] > perDay[1] || count[0] > count[1]) return undefined;

  if ([every, perWeek ?? part.daysAWeek, perMonth, everyMonths].filter((value) => value !== undefined).length > 1) return undefined;
  // "Daily" and "once a week" cannot both be true.
  if (part.perDay && (every || perWeek || perMonth || everyMonths)) return undefined;
  if (most && (every || perWeek || part.daysAWeek || perMonth || everyMonths || unit === 'dose')) return undefined;
  if (unit === 'dose') return done(size * length, `${lengthText} of ${amount}`);
  if (perMonth || everyMonths) {
    if (unit !== 'month' || perDay[1] !== 1) return undefined;
    if (everyMonths) return done(size * Math.ceil(length / everyMonths), `${amount} every ${everyMonths} months for ${lengthText}`);
    return done(size * perMonth! * length, `${show(size * perMonth!)} a month for ${lengthText}`);
  }
  if (perWeek || part.daysAWeek) {
    // A month is not a whole number of weeks.
    if (unit === 'month' || days % 7) return undefined;
    if (perWeek && (perDay[1] !== 1 || (part.daysAWeek && part.daysAWeek !== perWeek))) return undefined;
    const weekly = (perWeek ?? part.daysAWeek! * perDay[1]) * size;
    return done((weekly * days) / 7, `${show(weekly)}${amount.replace(/^[\d.]+/, '')} a week for ${lengthText}`);
  }
  if (every && every !== 1) {
    if ((every >= 7 && unit === 'month') || every > days) return undefined;
    const doses = Math.ceil(days / every - 1e-9) * perDay[1];
    const rhythm = every === 2 ? 'every other day' : Number.isInteger(every) ? `every ${every} days` : `every ${every * 24} hours`;
    return done(doses * size, `${amount}${perDay[1] > 1 ? ` ${perDay[1]} times` : ''} ${rhythm} for ${daysText}`);
  }
  let aDay = size * perDay[1];
  if (most) {
    if (most.unit && most.unit !== 'time' && most.unit !== dose.unit) return undefined;
    const limit = most.unit === 'time' ? most.count * size : most.count;
    aDay = timed ? Math.min(aDay, limit) : limit;
  }
  atMost ||= Boolean(most);
  return done(aDay * days, `${show(aDay)}${amount.replace(/^[\d.]+/, '')} a day for ${daysText}`);
}

/** The bottle size a strength states, as in "250 mg/5 mL, 60 mL". The 5 mL there is not one. */
function bottle(text: string): number | undefined {
  const size = '(\\d+(?:\\.\\d+)?) ?ml\\b';
  const rest = text
    .replace(/\([^)]*(?:teaspoon|v\/v|each|dose|contain)[^)]*\)/g, ' ')
    .replace(new RegExp(`(?:teaspoon\\w*|doses?|each|contains?:?) *\\(? *${size}\\)?`, 'g'), ' ')
    .replace(new RegExp(`(?:/|\\bper|\\bin|\\bevery) *${size}`, 'g'), '/#');
  const after = [...rest.matchAll(new RegExp(`(?:^|x *|/#[ ,;]*\\(?|[(,;] *)${size}(?! *(?:/|per|\\())`, 'g'))];
  const before = [...rest.matchAll(new RegExp(`${size} *(?:bottle|vial|tube)`, 'g'))];
  const sizes = new Set([...after, ...before].map((found) => Number(found[1])));
  return sizes.size === 1 && !sizes.has(0) ? [...sizes][0] : undefined;
}

const LENGTHS: Record<'day' | 'few' | 'week' | 'month', Duration[]> = {
  day: [7, 14, 30].map((n) => ({ count: [n, n], unit: 'day' })),
  few: [14, 30].map((n) => ({ count: [n, n], unit: 'day' })),
  week: [4, 12].map((n) => ({ count: [n, n], unit: 'week' })),
  month: [3, 6].map((n) => ({ count: [n, n], unit: 'month' })),
};
function lengthsFor({ every, perWeek, daysAWeek, perMonth, everyMonths }: Part): keyof typeof LENGTHS | undefined {
  if (perMonth || everyMonths) return everyMonths && everyMonths > 3 ? undefined : 'month';
  if (perWeek || daysAWeek) return 'week';
  if (!every || every === 1) return 'day';
  return every < 7 ? 'few' : every % 7 || every > 28 ? undefined : 'week';
}

/** What to offer as the quantity, best first. Empty when the sig is not understood completely. */
export function quantityFor({ words, strength, form }: Medicine): QuantityIdea[] {
  const formText = form.toLowerCase().trim();
  const strengthText = strength.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').trim();
  const group = groupOf(formText) ?? groupOf(strengthText);
  const own = wholeUnits(groupOf(formText) ? formText : strengthText);
  const sig = plain(words).replace(/ ,?(?: and)? ?then stop$/, '');
  if (group === 'none' || !sig || UNREAD.test(sig)) return [];

  const steps: Part[][] = [];
  for (const text of sig.split(/(?: ,)?(?: and)? (?:then|followed by)(?: ,)? /)) {
    const earlier = steps.at(-1);
    // "Once" alone may be the start of "once a day", unless another step follows.
    const once = text.replace(/ 1 time$/, sig.endsWith(text) ? '$&' : ' now');
    const step = readStep(once, { form: formText, own: own.length === 1 ? own[0] : undefined, before: earlier?.at(-1)?.dose?.unit });
    if (!step) return [];
    // "Then once a day" goes on with the same dose.
    if (step.length === 1 && !step[0]!.dose && earlier?.length === 1) Object.assign(step[0]!, { dose: earlier[0]!.dose, sites: step[0]!.sites ?? earlier[0]!.sites });
    steps.push(step);
  }
  const parts = steps.flat();
  // "2 now, then 1 daily for a total of 5 days" may count the first day or not.
  if (/ total /.test(sig) && (steps.length > 1 || parts.some(({ once }) => once) || parts.filter(({ duration }) => duration).length > 1)) return [];
  if (parts.some(({ dose }) => !dose || dose.amount[1] <= 0 || dose.amount[1] > 100_000)) return [];
  const notes = new Set<string>();
  for (const part of parts) {
    part.dose = convert(part.dose!, own, group, strengthText);
    if (!part.dose) return [];
    if (part.dose.as) notes.add(part.dose.as);
  }

  const { unit } = parts[0]!.dose!;
  if (parts.some(({ dose }) => dose!.unit !== unit)) return [];
  const whole = WHOLE.some(([name]) => name === unit);
  if (own.length && whole ? !own.includes(unit) : !(COUNTED[unit] ?? [undefined]).includes(group)) return [];
  // Only a tablet can be cut and the other piece kept.
  if (whole && unit !== 'tablet' && parts.some(({ dose }) => !dose!.amount.every(Number.isInteger))) return [];
  if (unit === 'mL' && parts.some(({ injected }) => injected)) return [];

  const aimed = unit === 'drop' || unit === 'puff' || unit === 'spray';
  const places = new Set(parts.flatMap(({ sites }) => sites ?? []));
  if (places.size && !aimed) return [];
  if (unit === 'drop' && !places.size) return [];
  if (/nasal/.test(formText) && !places.size) return [];
  if (parts.some(({ sites }) => !sites)) {
    if (places.size > 1) return [];
    for (const part of parts) part.sites ??= [...places][0];
  }

  const add = (lasting?: Duration): Course | undefined => {
    const courses: Course[][] = [];
    for (const step of steps) {
      const own = step.filter(({ duration }) => duration);
      const shared = own.length === 1 && (step.at(-1)!.duration ?? (step[0]!.early ? step[0]!.duration : undefined));
      const results = step.map((part) => course(part, part.duration ?? (shared || lasting)));
      if (results.some((result) => !result)) return undefined;
      courses.push(results as Course[]);
    }
    const all = courses.flat();
    const whys = courses.map((step) => {
      // "1 a day and 2 a day for 10 days" is 3 a day.
      const a = step.map(({ why }) => /^([\d.]+)( mL| g)?( a day for .*)$/.exec(why));
      if (step.length > 1 && a.every((found) => found && found[3] === a[0]![3])) return show(a.reduce((sum, found) => sum + Number(found![1]), 0)) + (a[0]![2] ?? '') + a[0]![3];
      return step.map(({ why }) => why).join(' and ');
    });
    return { total: all.reduce((sum, { total }) => sum + total, 0), why: whys.join(', then '), atMost: all.some(({ atMost }) => atMost) };
  };

  const sayWhy = (why: string, rounded = false) => [...notes, why, ...(rounded ? ['rounded up'] : [])].join(', ');
  /** The amount as written in the field. The form says "tablet" on the page, so the number is enough there. */
  const written = (total: number) => {
    const count = whole ? Math.ceil(total - 1e-6) : Math.ceil(total * 10 - 1e-6) / 10;
    return { text: whole && own.includes(unit) ? show(count) : many(count, unit), rounded: whole && count - total > 1e-6 };
  };

  const open = steps.length === 1 && parts.every((part) => !part.duration && !part.once && !part.asNeeded && !part.most && !part.upTo && part.dose!.amount[0] === part.dose!.amount[1]);
  if (open) {
    if (aimed || unit === 'unit') return [];
    const kinds = new Set(parts.map(lengthsFor));
    const [kind] = kinds;
    if (kinds.size > 1 || !kind) return [];
    return LENGTHS[kind].flatMap((lasting) => {
      const result = add(lasting);
      if (!result || result.atMost || result.total > 5000) return [];
      const { text, rounded } = written(result.total);
      const time = `for ${lasting.count[1]} ${lasting.unit}s${rounded ? ', rounded up' : ''}`;
      return [{ kind: 'days' as const, quantity: text, title: `${text} ${time}`, why: sayWhy(result.why.replace(/ for \d+ (?:day|week|month)s$/, '')) }];
    });
  }

  const result = add();
  if (!result || result.total > 5000) return [];
  const { text, rounded } = written(result.total);
  const why = sayWhy(result.why, rounded);
  const offer = (quantity: string, reason: string): QuantityIdea[] => [{ kind: 'sig', quantity, title: `Quantity ${quantity}`, why: reason }];
  const size = bottle(strengthText);
  if (unit === 'mL' && size) {
    const count = Math.ceil(result.total / size - 1e-6);
    if (count <= 6) return offer(many(count, 'bottle'), `${show(size)} mL each, ${text}: ${why}`);
  }
  if (unit === 'drop' && size) {
    // Droppers give 12 to 40 drops from a mL. The count is offered only when that makes no difference.
    const [few, more] = [result.total / 40 / size, result.total / 12 / size].map((need) => Math.ceil(need - 1e-6));
    if (few === more) return offer(many(more!, 'bottle'), `${show(size)} mL each, ${text} at 12 to 40 a mL: ${why}`);
  }
  if (unit === 'puff' || unit === 'spray') {
    const doses = /\b(\d+) ?(?:metered )?(?:doses|actuations|puffs|sprays)\b/.exec(`${strengthText} ; ${formText}`)?.[1];
    if (doses && Number(doses) > 0) return offer(many(Math.ceil(result.total / Number(doses)), /inhal/.test(formText) ? 'inhaler' : 'bottle'), `${doses} doses each, ${text}: ${why}`);
  }
  if (aimed || unit === 'unit') return [{ kind: 'note', title: `${text} needed`, why: unit === 'unit' ? `${why}, without priming` : why }];
  return offer(text, why);
}

/** Turns a dose in mg into tablets or capsules, where the strength allows it. `undefined` when it cannot be used. */
function convert({ mass, ...dose }: SaidDose, own: Unit[], group: Group | undefined, strength: string): Dose | undefined {
  if (!mass) return dose;
  const listed = listedStrength(strength);
  const single = listed.length === 1 && !/%|\/|\bper\b|\+/.test(strength.replace(/\([^)]*\)/g, '')) ? listed[0]! : undefined;
  const international = (unit: string) => /^(iu|units?)$/.test(unit);
  if (dose.unit !== 'unit') {
    // "1 tablet (500 mg)" has to agree with the listed strength.
    const [value, unit] = mass.split(' ');
    if (!single) return strength ? undefined : dose;
    const said = inMg(Number(value), unit!);
    return (single.unit === 'iu') === international(unit!) && (said === single.value || said === single.value * dose.amount[1]) ? dose : undefined;
  }
  if (group === 'applied') return /^g/.test(mass) ? { ...dose, unit: 'g' } : undefined;
  if (group === 'injection') return international(mass) ? dose : undefined;
  if (own.length !== 1 || single?.unit !== (international(mass) ? 'iu' : 'mg')) return undefined;
  const amount = dose.amount.map((value) => Math.round((inMg(value, mass) / single.value) * 1e6) / 1e6) as Range;
  if (!amount.every((value) => Number.isInteger(value) && value > 0 && value <= 10)) return undefined;
  return { amount, unit: own[0]!, as: `${amount[0] === amount[1] ? '' : `${amount[0]} to `}${many(amount[1], own[0]!)} a dose` };
}
