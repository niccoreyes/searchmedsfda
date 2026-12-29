/**
 * Turns the rows of the FDA list into products with one way of writing each thing. Nothing is guessed: what cannot be read
 * with certainty stays as the FDA wrote it, and what was changed is kept beside the new text.
 */
import type { Drug } from '../drugs/pack';
import { cvxOf } from '../fhir/cvx';
import { kindInList, type Kind } from '../kinds';
import { lookupsOf, partsOf, SALE, wordsOf } from './ingredients';

export interface Code {
  code: string;
  display: string;
}
/** `own`: the code is one of the generics of this service. */
export interface Ingredient extends Code {
  own?: true;
}
export type Classification = 'prescription' | 'over-the-counter' | 'household-remedy' | 'supplement' | 'medical-device';
/** What an app should know before it relies on a product. */
export type Issue = 'corrected' | 'listed-twice' | 'generic-missing' | 'generic-incomplete' | 'number-unlikely' | 'strength-on-label' | 'export-only' | 'withdrawn';

export interface Product {
  code: string;
  kind: Kind;
  species: 'human' | 'animal';
  generic?: string;
  genericCode?: Code;
  /** Every ingredient the generic name says, each with the code of RxNorm or, where that is not certain, its own code as a generic. */
  ingredients?: Ingredient[];
  /** The combination, or the only ingredient. */
  rxnorm?: Code;
  cvx?: Code;
  brand?: string;
  strength?: string;
  amount?: Amount;
  form?: string;
  classification?: Classification;
  category?: string;
  manufacturer?: string;
  /** As 2030-11-05. */
  expires?: string;
  inactive: boolean;
  issues?: Issue[];
  /** The text of the FDA, where it differs from the one above. */
  fda: { generic?: string; brand?: string; strength?: string; form?: string; classification?: string };
}

/** An amount with its UCUM units: 250 mg per 5 mL. */
export interface Amount {
  value: number;
  unit: string;
  perValue?: number;
  perUnit?: string;
}

export interface RxNorm {
  version: string;
  concepts: Record<string, string>;
  combinations: Record<string, string[]>;
  names: Record<string, string>;
}
/** Other ways of writing an ingredient, each checked by hand, with the one its code is made from. */
export type Same = Map<string, string>;
/** A correction by registration number, each checked by hand. An empty text empties the field. */
export type Correction = { reg: string; generic: string; brand: string; issue: string };

const SIGNS: Record<string, string> = { amp: '&', lt: '<', gt: '>', '#39': "'" };
/** In one line, and with the signs that the registry has as in a web page. */
const squeeze = (text: string) => text.replace(/&(amp|lt|gt|#39);/g, (_, name: string) => SIGNS[name]!).replace(/\s+/g, ' ').trim();
const NOTHING = /^(?:n\.?\/?a\.?|none|nil|not applicable|-+|\.+)$/i;
const filled = (text: string) => (NOTHING.test(text) ? '' : text);

/** "(see reverse for formulation)" and the like, which only makes sense on the paper. */
const ELSEWHERE = /[([]?\s*\b(?:please )?see (?:the )?(?:formulation|reverse|back|below|attach|other side|unit dose|insert|label)[^()[\]]*[)\]]?\.?/i;
/** Said in any of the fields, the number included. */
const EXPORT = /[\s(["-]*\bfor export\b(?: (?:market|use)\b)?(?: only\b)?[\s)\]"]*/i;

/** What supplements have to say on the box, which is not a name. */
const DISCLAIMER = /\*?\s*\(?\s*(?:registered|reg\.) as [^()]*?(?:supplement|product)[^()]*?(?:\)|$)|\(?\s*no approved therapeutic claims?\s*\)?/gi;

export function classify(text: string): Classification | undefined {
  const words = text.toLowerCase();
  const otc = /over[- ]?the[- ]?cou|\botc\b/.test(words);
  const rx = /prescri|\brx\b/.test(words);
  // One row says both.
  if (otc !== rx) return otc ? 'over-the-counter' : 'prescription';
  if (/remedy/.test(words)) return 'household-remedy';
  if (/supplement/.test(words)) return 'supplement';
  return /medical ?device/.test(words) ? 'medical-device' : undefined;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export function isoDate(text: string): string | undefined {
  const [, day, month, year] = /^(\d{1,2}) ([a-z]+) (\d{4})$/i.exec(squeeze(text)) ?? [];
  const at = MONTHS.indexOf(month?.toLowerCase() ?? '') + 1;
  return at && Number(day) <= 31 ? `${year}-${String(at).padStart(2, '0')}-${day!.padStart(2, '0')}` : undefined;
}

const UNITS: [string, string][] = [
  ['mg|milligrams?', 'mg'], ['mcg|µg|μg|ug|micrograms?', 'ug'], ['g|gm|grams?', 'g'], ['kg', 'kg'], ['ng', 'ng'], ['ml|cc|milliliters?', 'mL'], ['l|liters?|litres?', 'L'],
  ['i\\.?u\\.?|international units?', '[iU]'], ['meq', 'meq'], ['mmol', 'mmol'], ['%', '%'],
];
const NUMBER = '\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?|\\.\\d+';
const UNIT = UNITS.map(([words]) => words).join('|');
const number = (text: string) => Number(text.replaceAll(',', ''));
const ucum = (text: string) => UNITS.find(([words]) => new RegExp(`^(?:${words})$`, 'i').test(text))![1];
const AMOUNT = new RegExp(`^(${NUMBER}) ?(${UNIT})(?:(?: ?/ ?| per )(${NUMBER})? ?(mg|g|gm|grams?|ml|cc|milliliters?|l|liters?|dose|actuation|puff|spray|tablet|capsule|sachet|vial|ampoule|ampule))?$`, 'i');
const COUNTED = /^(?:dose|actuation|puff|spray|tablet|capsule|sachet|vial|ampoule|ampule)$/i;

/** One amount, with what it is in. More than one, or anything beside it that is not the same amount again, is not read. */
export function readAmount(text: string): Amount | undefined {
  const [, first, again] = /^([^()]*?)(?: ?\(([^()]*)\))?$/.exec(squeeze(text)) ?? [];
  const found = first === undefined ? null : AMOUNT.exec(first);
  if (!found) return undefined;
  const [, value, unit, perValue, perUnit] = found;
  const amount: Amount = { value: number(value!), unit: ucum(unit!) };
  if (!amount.value) return undefined;
  if (perUnit) {
    // "20 mg/10 mg" is two ingredients.
    if (/^mg$/i.test(perUnit) || (/^(?:g|gm|grams?)$/i.test(perUnit) && amount.unit === 'g')) return undefined;
    amount.perValue = perValue ? number(perValue) : 1;
    amount.perUnit = COUNTED.test(perUnit) ? `{${perUnit.toLowerCase()}}` : ucum(perUnit);
    if (!amount.perValue) return undefined;
  }
  if (again !== undefined) {
    if (/^[\d.,]+ ?% ?(?:\(?[wv] ?\/ ?[wv]\)?)?$/i.test(again)) return amount;
    const other = AMOUNT.exec(again);
    const ratio = (one: Amount) => one.value / (one.perValue ?? 1);
    const second = other && /^[^()]*$/.test(again) ? readAmount(again) : undefined;
    const thousand: Record<string, number> = { g: 1e6, mg: 1e3, ug: 1 };
    const scale = (one: Amount) => ratio(one) * (thousand[one.unit] ?? 1);
    const comparable = second && second.perUnit === amount.perUnit && (second.unit === amount.unit || (thousand[second.unit] && thousand[amount.unit]));
    if (!comparable || Math.abs(scale(second) / scale(amount) - 1) > 0.02) return undefined;
  }
  return amount;
}

const FORM = '(?:(?:film|sugar|enteric|chewable|softgel|soft|hard|gelatin|orally|disintegrating|modified|extended|sustained|delayed|prolonged|controlled|release|effervescent|dispersible|coated|topical|vaginal|rectal|oral|ophthalmic|nasal|lyophilized|dry)[ -])*(?:tablets?|capsules?|caplets?|softgels?|syrup|suspension|cream|ointment|gel|lotion|suppository|lozenge|elixir|powder for (?:oral )?(?:suspension|injection|solution for injection)|solution for (?:injection|infusion))(?: ?\\([^()\\d]*\\))?';
/** Where the form is empty and the strength is an amount and a form, or a form alone. Forms of more words stay together. */
function splitForm(text: string): { strength: string; form: string } | undefined {
  const after = new RegExp(`^(.*?\\d.*?) (${FORM})$`, 'i').exec(text);
  if (after && readAmount(after[1]!)) return { strength: after[1]!, form: after[2]! };
  const before = new RegExp(`^(${FORM}) (.*\\d.*)$`, 'i').exec(text);
  if (before && readAmount(before[2]!)) return { strength: before[2]!, form: before[1]! };
  return new RegExp(`^${FORM}$`, 'i').test(text) ? { strength: '', form: text } : undefined;
}

/** Something that can be a name: "b6" or "with" cannot. */
const isName = (key: string) => /[a-z]{3}/.test(key) && !SALE.test(key);

/** The salt in brackets does not make another generic: "Amlodipine (as besilate)". Nor does the number of a vitamin, or how it was made. Brackets with a second ingredient in them stay, and those that are never closed also with only a comma or "and". */
const withoutSalt = (text: string) => squeeze(text.replace(/\s*[([]\s*(?:(?:as|eq\.?|equivalent to|in the form of)\b[^()[\]+;&/]*|vet(?:erinary)?\.?\s*|vit(?:amin|\.)? ?[a-z]?\d{0,2}\s*|r-?dna(?: origin)?\s*|recombinant(?: dna)?(?: origin)?\s*)(?:[)\]]|$)/gi, (found) => (/[)\]]$/.test(found) || !/,|\b(?:and|with)\b/i.test(found) ? '' : found)));
const AMOUNTS = new RegExp(`(?:${NUMBER}) ?(?:mg|milligrams?|mcg|µg|μg|ug|micrograms?|g|gm|grams?|i\\.?u\\.?|meq|mmol)(?![a-z])`, 'gi');
/** "Valsartan", a new line, "Amlodipine": the sign between two ingredients was lost. It is put back where the strength has an amount for each and each is known. */
function rejoined(generic: string, strength: string, rx: RxNorm): string | undefined {
  if (!/\S[ \r]*[\n\t]\s*\S/.test(generic)) return undefined;
  const joined = squeeze(generic.replace(/([^\s+,;/&(-])[ \r]*[\n\t]\s*(?=[^\s+,;/&()-])/g, '$1 + '));
  const parts = partsOf(joined);
  const amounts = squeeze(strength).replace(/\([^()]*\)/g, '').replace(/ per .*$/i, '').match(AMOUNTS)?.length;
  const known = (part: string) => lookupsOf(part).some((name) => rx.names[name] || rx.names[plainly(name)]);
  return parts.length > partsOf(squeeze(generic)).length && parts.length === amounts && parts.every(known) ? joined : undefined;
}
/** Without signs. */
const plainly = (text: string) => text.replace(/[^a-z0-9%.]+/g, ' ').trim();
/** The same for every way of writing it: case, spaces, signs and the order of ingredients. */
export const genericKey = (generic: string, same?: Same) =>
  partsOf(withoutSalt(generic)).map(plainly).filter(Boolean).map((part) => same?.get(part) ?? part).sort().join(' + ');
export const sameOf = (rows: { name: string; same: string }[]): Same => new Map(rows.map((one) => [genericKey(one.name), genericKey(one.same)]));

/** Reads the same from the same text on every device. */
function hash(text: string): string {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return value.toString(36);
}
const LONGEST = 80;
export const genericCode = (key: string) => {
  const slug = key.replace(/\+/g, 'and').replace(/%/g, ' percent').replace(/\./g, '-').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return slug.length <= LONGEST ? slug : `${slug.slice(0, LONGEST - 8).replace(/-$/, '')}-${hash(key)}`;
};

/** The codes of a generic name. `whole` is there only when every ingredient is known to RxNorm. */
export function ingredientsOf(generic: string, rx: RxNorm, together: Map<string, string>, same?: Same): { ingredients: Ingredient[]; whole?: Code; exact: boolean } | undefined {
  const named = (id: string): Code => ({ code: id, display: rx.concepts[id]! });
  const find = (text: string) => lookupsOf(text).flatMap((name) => [rx.names[name], rx.names[plainly(name)]]).find(Boolean);
  const whole = find(wordsOf(generic));
  if (whole) {
    const id = whole.slice(1);
    return { ingredients: (rx.combinations[id] ?? [id]).map(named), whole: named(id), exact: whole[0] === '=' };
  }
  const parts = partsOf(generic);
  const found = parts.map(find);
  if (!found.some(Boolean) && parts.length < 2) {
    const key = genericKey(generic, same);
    return isName(key) ? { ingredients: [{ code: genericCode(key), display: key, own: true }], exact: false } : undefined;
  }
  if (found.some((one) => !one)) {
    // Not all of it is read, so nothing is told.
    if (parts.some((part, i) => !found[i] && !isName(genericKey(part)))) return undefined;
    const all = parts.flatMap((part, i): Ingredient[] => {
      const id = found[i]?.slice(1);
      if (id) return (rx.combinations[id] ?? [id]).map(named);
      const key = genericKey(part, same);
      return [{ code: genericCode(key), display: key, own: true }];
    });
    return { ingredients: [...new Map(all.map((one) => [one.code, one])).values()], exact: false };
  }
  const ids = [...new Set(found.flatMap((one) => rx.combinations[one!.slice(1)] ?? [one!.slice(1)]))].sort();
  const id = ids.length === 1 ? ids[0] : together.get(ids.join(' '));
  return { ingredients: ids.map(named), ...(id && { whole: named(id) }), exact: found.every((one) => one![0] === '=') };
}

/**
 * What the Library answers, without what is wrong for this list: "mg" is no magnesium and "CLA" no clarithromycin, an
 * extract for allergy tests is no food, and a combination has as many ingredients as its name. `byHand` was checked one by one.
 */
export function trusted(rx: RxNorm, byHand: { name: string; rxnorm: string }[]): RxNorm {
  const names = Object.fromEntries(
    Object.entries(rx.names).filter(([name, found]) => {
      const id = found.slice(1);
      const parts = partsOf(name).length;
      return found && name.replace(/[^a-z]/g, '').length > 3 && !/allergenic|pollen/i.test(rx.concepts[id]!) && (parts < 2 || rx.combinations[id]?.length === parts);
    }),
  );
  const ids = new Map(Object.entries(rx.concepts).map(([id, name]) => [name.toLowerCase(), id]));
  for (const { name, rxnorm } of byHand) {
    const id = ids.get(rxnorm.toLowerCase());
    if (!rxnorm) delete names[name];
    else if (id) names[plainly(name)] = `>${id}`;
    else throw new Error(`${rxnorm} (${name}) is not in rxnorm.json.`);
  }
  return { ...rx, names };
}

export function combinationsBy(rx: RxNorm): Map<string, string> {
  const candidates = new Map<string, string>();
  for (const [id, parts] of Object.entries(rx.combinations)) {
    const key = [...parts].sort().join(' ');
    candidates.set(key, candidates.has(key) ? '' : id);
  }
  return candidates;
}

/** Of two rows with the same number, the one that says more of the strength. */
const fuller = (a: Drug, b: Drug) => (squeeze(b.strength).length > squeeze(a.strength).length ? b : a);
export const numberOf = (reg: string) => squeeze(reg);

/** `withdrawn`: what an earlier list had and `rows` has not. */
export function cleanProducts(rows: Iterable<Drug>, corrections: Correction[], rx: RxNorm, asOf: string, same: Same = new Map(), withdrawn: Iterable<Drug> = [], forNameRepairs = rx): Product[] {
  const corrected = new Map(corrections.map((one) => [one.reg.toLowerCase(), one]));
  const byNumber = new Map<string, { drug: Drug; twice: boolean }>();
  for (const drug of rows) {
    const key = numberOf(drug.reg).toLowerCase();
    const known = byNumber.get(key);
    // Two rows of one number are the same product written twice. Another product under it would need a decision.
    if (known && genericKey(known.drug.generic.replace(ELSEWHERE, ' ')) !== genericKey(drug.generic.replace(ELSEWHERE, ' '))) throw new Error(`${drug.reg} is the number of two products.`);
    byNumber.set(key, known ? { drug: fuller(known.drug, drug), twice: true } : { drug, twice: false });
  }
  const gone = new Set<Drug>();
  for (const drug of withdrawn) {
    const key = numberOf(drug.reg).toLowerCase();
    if (byNumber.has(key)) continue;
    gone.add(drug);
    byNumber.set(key, { drug, twice: false });
  }
  const together = combinationsBy(rx);
  const codes = new Map<string, ReturnType<typeof ingredientsOf>>();
  const spellings = new Map<string, Map<string, number>>();
  const products: Product[] = [];
  for (const { drug, twice } of byNumber.values()) {
    const fda = { generic: squeeze(drug.generic), brand: squeeze(drug.brand), strength: squeeze(drug.strength), form: squeeze(drug.form), classification: squeeze(drug.classification) };
    const code = numberOf(drug.reg);
    const issues: Issue[] = twice ? ['listed-twice'] : [];
    const correction = corrected.get(code.toLowerCase());
    let generic = filled(fda.generic);
    let brand = filled(fda.brand);
    if (correction && (correction.generic || correction.brand)) {
      generic = correction.generic;
      brand = correction.brand;
      issues.push('corrected');
    }
    const whole = correction?.generic || correction?.issue ? undefined : rejoined(drug.generic, drug.strength, forNameRepairs);
    if (whole) {
      generic = whole;
      if (!issues.includes('corrected')) issues.push('corrected');
    }
    if (correction?.issue) issues.push(correction.issue as Issue);
    if (gone.has(drug)) issues.push('withdrawn');
    if ([code, fda.generic, fda.brand, fda.strength, fda.form].some((text) => EXPORT.test(text))) issues.push('export-only');
    generic = squeeze(generic.replace(EXPORT, ' '));
    brand = squeeze(brand.replace(EXPORT, ' ').replace(/^\[([^[\]]*)\]$/, '$1'));
    const kind = kindInList({ ...drug, generic, brand });
    generic = squeeze(generic.replace(ELSEWHERE, ' ').replace(DISCLAIMER, ' '));
    if (!generic) issues.push('generic-missing');
    if (!/\d/.test(code) || !/[a-z]/i.test(code)) issues.push('number-unlikely');
    let strength = squeeze(filled(fda.strength).replace(ELSEWHERE, ' '));
    let form = squeeze(filled(fda.form).replace(ELSEWHERE, ' '));
    if (strength !== fda.strength && !strength && fda.strength && !NOTHING.test(fda.strength)) issues.push('strength-on-label');
    const split = !form && strength && kind !== 'device' ? splitForm(strength) : undefined;
    if (split) ({ strength, form } = split);
    // The amount of a combination, or of a device, is not that of one ingredient. "10 mg/1 g" of a tablet is two of them.
    const read = kind === 'device' || partsOf(generic).length !== 1 || issues.includes('generic-incomplete') ? undefined : readAmount(strength);
    const amount = read?.perUnit === 'g' && /tablet|capsule|caplet/i.test(form) ? undefined : read;
    const animal = /^v(?:r|bpr)/i.test(code) || /[([]\s*vet/i.test(fda.generic);
    const product: Product = { code, kind, species: animal ? 'animal' : 'human', inactive: false, fda: {} };
    if (generic) product.generic = generic;
    if (brand) product.brand = brand;
    if (strength) product.strength = strength;
    if (amount) product.amount = amount;
    if (form) product.form = form;
    const classification = classify(fda.classification);
    if (classification) product.classification = classification;
    const category = filled(squeeze(drug.category));
    if (category) product.category = category;
    const manufacturer = filled(squeeze(drug.manufacturer));
    if (manufacturer) product.manufacturer = manufacturer;
    const expires = isoDate(drug.expiry);
    if (expires) product.expires = expires;
    product.inactive = gone.has(drug) || Boolean(expires && expires < asOf);
    if (issues.length) product.issues = issues;
    for (const [name, now] of [['generic', generic], ['brand', brand], ['strength', strength], ['form', form], ['classification', classification ? fda.classification : '']] as const) if (fda[name] && fda[name] !== now) product.fda[name] = fda[name];
    if (kind === 'vaccine') {
      const cvx = cvxOf({ reg: code, generic, brand, kind });
      if (cvx) product.cvx = cvx;
    }
    if (kind !== 'device' && generic) {
      const key = genericKey(generic, same);
      if (kind === 'medicine' && !codes.has(generic)) codes.set(generic, ingredientsOf(generic, rx, together, same));
      const found = codes.get(generic);
      // The names of supplements are mostly those of the sale. They are generics only where every part is known.
      const known = classification !== 'supplement' || Boolean(found?.ingredients.every((one) => !one.own));
      if (known && isName(key)) {
        const spelt = withoutSalt(generic);
        const counts = spellings.get(key) ?? new Map<string, number>();
        // The name of an entry is written as the one its code is made from, where a product has that.
        spellings.set(key, counts.set(spelt, (counts.get(spelt) ?? 0) + (genericKey(generic) === key ? 1 : 0)));
        product.genericCode = { code: genericCode(key), display: key };
      }
      if (known && found) {
        product.ingredients = found.ingredients;
        if (found.whole && !issues.includes('generic-incomplete')) product.rxnorm = found.whole;
      }
    }
    products.push(product);
  }
  // The spelling most rows have, and of two the one that is not all capitals.
  const loud = (text: string) => Number(text === text.toUpperCase());
  const best = new Map([...spellings].map(([key, counts]) => [key, [...counts].sort(([a, m], [b, n]) => Number(!m) - Number(!n) || loud(a) - loud(b) || n - m || (a < b ? -1 : 1))[0]![0]]));
  for (const product of products) if (product.genericCode) product.genericCode = { code: product.genericCode.code, display: best.get(product.genericCode.display)! };
  return products;
}

/** As RxNorm writes a product: what it is, how much, the form, and the brand in square brackets. */
export const displayOf = (product: Product): string =>
  [product.generic ?? product.brand ?? product.code, product.strength, product.form, product.generic && product.brand && `[${product.brand}]`].filter(Boolean).join(' ');
