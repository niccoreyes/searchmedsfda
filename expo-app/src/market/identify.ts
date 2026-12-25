/**
 * Says which medicine a few words mean: its ingredients with their strengths, the kind of form and how
 * it releases. The FDA list and the price pages go through the same rules, and two things are the same
 * medicine only when all of it is equal. Anything unsure gives nothing.
 */

export interface Part {
  name: string;
  /** "5mg", "50mg/ml", "100iu", "90mcg/dose". */
  amount: string;
}

export interface Identity {
  /** Sorted by name. */
  parts: Part[];
  form: string;
  release: '' | 'ec' | 'mr';
  /** What one ampoule or nebule holds, when the strength says so. */
  volume?: number;
}

/** Salts whose amount is by custom that of the ingredient itself, whatever the ingredient. */
const SALTS = 'hydrochloride dihydrochloride hcl hydrobromide hbr besilate besylate maleate mesilate mesylate bisulfate bisulphate fumarate monohydrate dihydrate trihydrate anhydrous hemihydrate sesquihydrate hydrate';
/** Salts that may be left unsaid only after these ingredients. */
const SALTS_OF: Record<string, string> = {
  losartan: 'potassium',
  atorvastatin: 'calcium',
  rosuvastatin: 'calcium',
  pitavastatin: 'calcium',
  montelukast: 'sodium',
  pantoprazole: 'sodium',
  rabeprazole: 'sodium',
  esomeprazole: 'magnesium',
  clopidogrel: 'hydrogen sulfate sulphate',
  sitagliptin: 'phosphate',
  salbutamol: 'sulfate sulphate',
  gentamicin: 'sulfate sulphate',
  tobramycin: 'sulfate sulphate',
  amikacin: 'sulfate sulphate',
  morphine: 'sulfate sulphate',
  clavulanate: 'potassium',
  cefuroxime: 'axetil sodium',
  ceftriaxone: 'sodium disodium',
  cefazolin: 'sodium',
  cefoxitin: 'sodium',
  ceftazidime: 'pentahydrate',
  levothyroxine: 'sodium',
  cloxacillin: 'sodium',
  flucloxacillin: 'sodium',
  piperacillin: 'sodium',
  tazobactam: 'sodium',
  ampicillin: 'sodium',
  sulbactam: 'sodium',
  pravastatin: 'sodium',
  cefpodoxime: 'proxetil',
  oseltamivir: 'phosphate',
  dabigatran: 'etexilate',
  dapagliflozin: 'propanediol',
  butamirate: 'citrate',
  sildenafil: 'citrate',
  tamoxifen: 'citrate',
  orphenadrine: 'citrate',
  zolpidem: 'tartrate',
  brimonidine: 'tartrate',
  candesartan: 'cilexetil',
  olmesartan: 'medoxomil',
  enoxaparin: 'sodium',
  heparin: 'sodium',
  fondaparinux: 'sodium',
  mometasone: 'furoate',
  clobetasol: 'propionate',
  miconazole: 'nitrate',
  solifenacin: 'succinate',
  hydroxychloroquine: 'sulfate sulphate',
  ipratropium: 'bromide',
  tiotropium: 'bromide',
  salmeterol: 'xinafoate',
  terbutaline: 'sulfate sulphate',
  neomycin: 'sulfate sulphate',
  escitalopram: 'oxalate',
  abiraterone: 'acetate',
  caspofungin: 'acetate',
  cetrorelix: 'acetate',
  ketorolac: 'trometamol tromethamine',
  sultamicillin: 'tosilate tosylate',
  fosfomycin: 'trometamol',
  citicoline: 'sodium',
  cefotaxime: 'sodium',
  oxacillin: 'sodium',
};

/** Other names of the same ingredient. */
const NAMES: [RegExp, string][] = [
  [/\bacetaminophen\b/g, 'paracetamol'],
  [/\balbuterol\b/g, 'salbutamol'],
  [/\bcephalexin\b/g, 'cefalexin'],
  [/\bamoxycillin\b/g, 'amoxicillin'],
  [/\bchlorpheniramine\b/g, 'chlorphenamine'],
  [/\bcefadroxyl\b/g, 'cefadroxil'],
  [/\bfrusemide\b/g, 'furosemide'],
  [/\bglyburide\b/g, 'glibenclamide'],
  [/\bclavulanic acid\b/g, 'clavulanate'],
  [/\bco\s*-?\s*amoxiclav\b/g, 'amoxicillin + clavulanate'],
  [/\bco\s*-?\s*trimoxazole\b/g, 'sulfamethoxazole + trimethoprim'],
  [/\b(vitex negundo( l\b\.?)?|lagundi)( leaf| leaves)?(?![a-z])/g, 'lagundi'],
  [/\b(sambong|blumea balsamifera)( leaf)?\b/g, 'sambong'],
  [/\bisoniazide\b/g, 'isoniazid'],
  [/\brifampin\b/g, 'rifampicin'],
  [/\bglyceryl guaiacolate\b/g, 'guaifenesin'],
  [/\b(vitamin c|sodium ascorbate)\b/g, 'ascorbic acid'],
  [/\bamlodipine camsylate\b/g, 'amlodipine'],
  [/\b(hctz|htcz)\b/g, 'hydrochlorothiazide'],
  [/\balendronate( sodium)?\b/g, 'alendronic acid'],
  [/\bibandronate( sodium)?\b/g, 'ibandronic acid'],
  [/\brisedronate( sodium)?\b/g, 'risedronic acid'],
  [/\b(val)?acyclovir\b/g, '$1aciclovir'],
  [/\bcolecalciferol\b/g, 'cholecalciferol'],
  [/\bbeclomethasone\b/g, 'beclometasone'],
  [/\bhyoscine\s*-?\s*n\s*-?\s*(butyl)\s*-?\s*bromide\b/g, 'hyoscine butylbromide'],
  [/\bcarbocistine\b/g, 'carbocisteine'],
  [/\bindometacin\b/g, 'indomethacin'],
  [/\bsimeticone\b/g, 'simethicone'],
  [/\bpovidone\s*-?\s*iodine\b/g, 'povidone-iodine'],
  [/\bpyrantel (pamoate|embonate)\b/g, 'pyrantel'],
  // Misspelt in the FDA list.
  [/\b(hci|hc1|hydrocloride|hydrochoride|hydrchloride|hydrocholoride|hyydrochloride|hydrochlorid|hydrochlorde)\b/g, 'hydrochloride'],
  [/\bmedoximil\b/g, 'medoxomil'],
  [/\bdiproprionate\b/g, 'dipropionate'],
  [/\bglimeperide\b/g, 'glimepiride'],
  [/\btrimetazidime\b/g, 'trimetazidine'],
  [/\bmeformin\b/g, 'metformin'],
  [/\brosuvastation\b/g, 'rosuvastatin'],
  [/\batorvastation\b/g, 'atorvastatin'],
  [/\bdoxycyline\b/g, 'doxycycline'],
  [/\banastrazole\b/g, 'anastrozole'],
  [/\btadalafii\b/g, 'tadalafil'],
  [/\bgu(a|ia)fenesin\b/g, 'guaifenesin'],
];

const words = (text: string) => text.split(' ').filter(Boolean);

function clean(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‐-―]/g, '-')
    .replace(/[®™]|\((r|tm)\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const isSalt = (word: string) => words(SALTS).includes(word);
/** Whether a word said after an ingredient is only its salt. */
export const isSaltOf = (name: string, word: string) => isSalt(word) || words(SALTS_OF[words(name)[0]!] ?? '').includes(word);

/** Writes other names of an ingredient the one way used here. */
export const renamed = (text: string) => NAMES.reduce((said, [from, to]) => said.replace(from, to), clean(text));

/** One ingredient: "Losartan Potassium" and "Losartan (as potassium salt)" are both "losartan". */
export function ingredient(text: string): string {
  let name = clean(text);
  // What the amount is of, or a second name, in brackets. A salt kept apart for this ingredient stays.
  const inner = /\(([^)]*)\)?/.exec(name)?.[1] ?? '';
  name = name.replace(/\([^)]*\)?/g, ' ').replace(/[,;*.]+$/g, '').replace(/\s+/g, ' ').trim();
  for (const [from, to] of NAMES) name = name.replace(from, to);
  // These salts change how much of the ingredient a tablet of the same number holds, or how it acts.
  if (/^(metoprolol|perindopril|diclofenac)$/.test(name)) {
    const salt = /(tartrate|succinate|arginine|erbumine|tert-butylamine|sodium|potassium|diethylamine|epolamine)/.exec(inner)?.[1];
    if (salt) name = `${name} ${salt === 'tert-butylamine' ? 'erbumine' : salt}`;
  }
  const said = words(name);
  while (said.length > 1) {
    const last = said.at(-1)!;
    const first = said[0]!;
    const own = words(SALTS_OF[first] ?? '');
    // "Potassium chloride" and "sodium chloride" are not an ingredient and its salt.
    if (/^(potassium|sodium|calcium|magnesium|ferrous|ferric|zinc|aluminium|aluminum)$/.test(first)) break;
    if (own.includes(last) || words(SALTS).includes(last)) said.pop();
    else break;
  }
  return said.join(' ').replace(/ as$/, '');
}

/** "A + B (as salt)" to the ingredients; nothing when it is not a list of names. */
export function ingredients(generic: string): string[] | undefined {
  let text = clean(generic);
  if (/\bvet\b|veterinar/.test(text)) return undefined;
  for (const [from, to] of NAMES) text = text.replace(from, to);
  const names = text.split(/\s*(?:\+|&|\/|\band\b)\s*(?![^(]*\))/).map(ingredient);
  if (names.some((name) => name.length < 3 || name.length > 60 || !/^[a-z]/.test(name) || /\d\s*(mg|mcg|ml)\b|\b(supplement|feed)\b/.test(name))) return undefined;
  return new Set(names).size === names.length ? names : undefined;
}

export interface Amount {
  value: number;
  /** mg, iu or meq; "%" is read into mg per ml or g. */
  unit: string;
  per?: 'ml' | 'g' | 'dose';
  /** The number written before the per unit: 5 in "250 mg/5 ml". */
  of?: number;
}

const SCALE: Record<string, [number, string]> = { mg: [1, 'mg'], g: [1000, 'mg'], gm: [1000, 'mg'], mcg: [0.001, 'mg'], 'µg': [0.001, 'mg'], 'μg': [0.001, 'mg'], ug: [0.001, 'mg'], iu: [1, 'iu'], units: [1, 'iu'], unit: [1, 'iu'], u: [1, 'iu'], meq: [1, 'meq'], '%': [1, '%'] };
const TOKEN = /(\d+(?:\.\d+)?)?\s*(mg|mcg|µg|μg|ug|gm|g|iu|units?|u|meq|%|ml|l|dose|actuation|puff|spray)(?![a-z])/g;

/**
 * The amounts of the ingredients, in the order written. `count` is how many ingredients there are:
 * "50 mg/1 g" is two ingredients, and "250 mg/5 ml" one in five millilitres.
 */
export function amounts(text: string, count: number): Amount[] | undefined {
  let plain = clean(text)
    .replace(/\([^)]*\)?/g, ' ')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/\b(w\/w|w\/v|v\/v)\b/g, ' ')
    .replace(/(\/|\bper)\s*(1\s*)?(film[- ]coated )?(tablet|tab|capsule|cap|vial|ampule|ampoule|amp|sachet|suppository|patch|nebule|neb|pc|piece|bottle|syringe|pen)s?\b/g, ' ');
  // "5/160 mg" says mg twice.
  for (let was = ''; was !== plain; ) {
    was = plain;
    plain = plain.replace(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*(mg|mcg|g|iu)(?![a-z])/, '$1$3/$2$3');
  }
  const found = [...plain.matchAll(TOKEN)].map((match) => ({ number: match[1] === undefined ? undefined : Number(match[1]), unit: match[2]!, at: match.index, end: match.index + match[0].length }));
  const isPer = (unit: string) => /^(ml|l|dose|actuation|puff|spray)$/.test(unit);
  const list = found.filter((token) => token.number !== undefined || isPer(token.unit) || token.unit === 'g');
  let per: Amount['per'];
  let of: number | undefined;
  const last = list.at(-1);
  const slashed = (at: number) => /(\/|\bper)\s*$/.test(plain.slice(0, at));
  if (last && list.length === count + 1 && (isPer(last.unit) || (last.unit === 'g' && slashed(last.at))) && slashed(last.at)) {
    list.pop();
    per = last.unit === 'ml' || last.unit === 'l' ? 'ml' : last.unit === 'g' ? 'g' : 'dose';
    of = last.number === undefined ? undefined : last.unit === 'l' ? last.number * 1000 : last.number;
  }
  if (list.length !== count) return undefined;
  const result: Amount[] = [];
  for (const token of list) {
    const scale = SCALE[token.unit];
    if (!scale || !token.number) return undefined;
    result.push({ value: token.number * scale[0], unit: scale[1], per, of });
  }
  return result;
}

const number = (value: number) => String(Number(value.toPrecision(6)));

/** "250 mg/5 ml" and "50 mg/ml" are one strength. */
function written({ value, unit, per, of }: Amount, form: string): string {
  if (unit === '%') {
    const base = /cream|ointment|gel\b|lotion|topical/.test(form) ? 'g' : 'ml';
    return `${number(value * 10)}mg/${base}`;
  }
  return per ? `${number(value / (of ?? 1))}${unit}/${per}` : `${number(value)}${unit}`;
}

/** The kind of form. Different kinds are never compared. */
export function formOf(text: string): string | undefined {
  const form = clean(text).replace(/\(see reverse[^)]*\)|\([^)]*flavou?r[^)]*\)/g, ' ');
  if (/\b(vet|veterinary|feed|premix)\b/.test(form)) return undefined;
  const has = (pattern: RegExp) => pattern.test(form);
  if (has(/vaginal/)) return has(/tab/) ? 'vaginal tablet' : has(/supp|ovule|pessar/) ? 'vaginal suppository' : has(/cream/) ? 'vaginal cream' : has(/cap/) ? 'vaginal capsule' : undefined;
  if (has(/inject|\binj\b|infusion|\bvial\b|ampou?le|\bamp\b|pre-?filled|\bpen\b|\bi\.?[mv]\b|for iv\b/)) return 'injection';
  if (has(/ophth|\beye\b|opth/)) return has(/oint/) ? 'eye ointment' : has(/gel\b/) ? 'eye gel' : 'eye drops';
  if (has(/\botic\b|\bear\b/)) return 'ear drops';
  if (has(/nasal/)) return 'nasal';
  if (has(/nebu|\bneb\b|respir|for inhalation (solution|suspension)|(solution|suspension) for inhalation/)) return 'nebule';
  if (has(/inhal|\bmdi\b|\bdpi\b|aerosol|diskus|turbuhaler|accuhaler|evohaler/)) return has(/dry powder|\bdpi\b|diskus|turbuhaler|accuhaler|powder/) ? 'inhaler powder' : has(/aerosol|metered|\bmdi\b|evohaler|pressur/) ? 'inhaler aerosol' : undefined;
  if (has(/suppos/)) return 'suppository';
  if (has(/patch|transdermal/)) return 'patch';
  if (has(/lozenge|pastille/)) return 'lozenge';
  if (has(/chew/)) return 'chewable tablet';
  if (has(/orodispers|orally disintegrat|mouth[- ]dissolv|\bodt\b|oral dispersible/)) return 'orodispersible tablet';
  if (has(/dispersible/)) return 'dispersible tablet';
  if (has(/efferv/)) return 'effervescent tablet';
  if (has(/sublingual/)) return 'sublingual tablet';
  if (has(/soft ?gel|soft gelatin/)) return 'softgel';
  if (has(/\b(tablets?|tabs?|caplets?|fctab|srfc)\b/)) return 'tablet';
  if (has(/\b(capsules?|caps?)\b/)) return 'capsule';
  if (has(/\bdrops?\b|\bdrps?\b/)) return 'oral drops';
  if (has(/cream|\bcrm\b/)) return 'cream';
  if (has(/ointment|\boint\b/)) return 'ointment';
  if (has(/lotion/)) return 'lotion';
  if (has(/shampoo/)) return 'shampoo';
  if (has(/\bgel\b/)) return has(/oral/) ? undefined : 'gel';
  if (has(/syrup|\bsyr\b|suspension|\bsusp\b|elixir|oral (solution|soln)|(solution|soln)\b.*oral|for oral/)) return has(/granules? for oral solution|powder for oral solution|sachet/) ? 'sachet' : 'oral liquid';
  if (has(/sachet|granules/)) return 'sachet';
  if (has(/topical|cutaneous|external/) && has(/solution|soln|liquid/)) return 'topical solution';
  return undefined;
}

const PPI = /^(dex)?(omeprazole|esomeprazole|pantoprazole|rabeprazole|lansoprazole)$/;

export function releaseOf(text: string, names: string[]): Identity['release'] {
  const said = clean(text);
  if (/\b(sr|xr|er|mr|cr|xl|la|od|pr|srfc|gits|retard|prolong\w*)\b|extended|sustained|modified[- ]?rel|controlled[- ]?rel|\bchrono\b/.test(said)) return 'mr';
  // Stomach acid destroys these, so every capsule or tablet of them is coated.
  if (names.every((name) => PPI.test(name))) return '';
  if (/enteric|delayed|gastro[- ]?resist|\bec\b/.test(said)) return 'ec';
  // Only made to release slowly, which the list often leaves unsaid.
  return names.join() === 'tamsulosin' ? 'mr' : '';
}

const AMBIGUOUS = /^(metoprolol|perindopril|diclofenac)$/;
const VOLUME_FORMS = new Set(['injection', 'nebule']);

/**
 * The medicine of ingredient names with their amounts in the same order. `held` are the millilitres said
 * to be in one container, apart from the strength.
 */
export function identity(names: string[], strength: string, form: string, releaseWords: string, held: number[] = []): Identity | undefined {
  // Without the salt these can be either of two medicines that are not interchangeable.
  if (names.some((name) => AMBIGUOUS.test(name))) return undefined;
  const read = amounts(strength, names.length);
  // Granules with a strength per ml are taken as the liquid they are mixed into.
  if (form === 'sachet' && read?.[0]!.per === 'ml') form = 'oral liquid';
  if (!read) return undefined;
  // Liquids without "per" say nothing about how strong they are.
  if (/oral liquid|oral drops/.test(form) && read.some((amount) => !amount.per && amount.unit !== '%')) return undefined;
  // "10 mg/ml" of an ampoule says nothing about how much it holds, and neither does a price for one.
  const sizes = new Set(held);
  if (read[0]!.per === 'ml' && read[0]!.of !== undefined) sizes.add(read[0]!.of);
  const contained = VOLUME_FORMS.has(form) && (read[0]!.per === 'ml' || sizes.size > 0);
  if (contained && sizes.size !== 1) return undefined;
  return {
    parts: names.map((name, at) => ({ name, amount: written(read[at]!, form) })).sort((a, b) => a.name.localeCompare(b.name)),
    form,
    release: releaseOf(releaseWords, names),
    volume: contained ? [...sizes][0] : undefined,
  };
}

export const keyOf = ({ parts, form, release, volume }: Identity) => [parts.map((part) => part.name).join('+'), parts.map((part) => part.amount).join('+'), form, release, volume ?? ''].join('|');

/** A brand without its form and strength: "Amlo-X 5 Tab" is "amlo x". Nothing for a generic. */
export function brandOf(brand: string, names: string[] = []): string {
  let text = clean(brand)
    .replace(/\([^)]*\)?/g, ' ')
    .replace(/\brm\b/g, 'ritemed')
    .replace(/(\d+(\.\d+)?\s*|(?<![a-z]))(mg|mcg|ml|gm?|iu|%)(?![a-z])|\/|\+/g, ' ')
    .replace(/\b(film|coated|fc|tablets?|tabs?|capsules?|caps?|syrup|suspension|injection|vial|drops|cream|ointment|chewable|oral|solution|sr|xr|er|mr|cr|xl|od|la)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/(^| )\d+(?= |$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (/^(none|unbranded|n a|na|generic)$/.test(text)) text = '';
  // What only repeats the generic name is no part of the brand: "Acme Losartan" is Acme.
  for (const name of names.flatMap((own) => [own, own.replace(/^(metoprolol|perindopril|diclofenac) .*/, '$1')])) text = text.replace(new RegExp(`(^| )${name.replace(/[^a-z0-9]+/g, ' ').trim()}(?=$| )`, 'g'), ' ');
  text = text.replace(new RegExp(`(^| )(${words(SALTS).join('|')}|potassium|sodium|calcium)(?=$| )`, 'g'), (whole) => (names.length && brand.toLowerCase().includes(names[0]!) ? ' ' : whole));
  return text.replace(/\s+/g, ' ').trim();
}

export interface Entry {
  generic: string;
  brand: string;
  strength: string;
  form: string;
}

export function entryIdentity({ generic, brand, strength, form }: Entry): Identity | undefined {
  const names = ingredients(generic);
  const kind = formOf(form);
  // "10 mg/ml (20 mg/2 ml)": the bracket says how much there is.
  const held = [...strength.matchAll(/\([^)]*?(\d+(?:\.\d+)?)\s*ml\b[^)]*\)/gi)].map((match) => Number(match[1]));
  return names && kind ? identity(names, strength, kind, `${form} ${brand}`, held) : undefined;
}
