/**
 * Reads the medicine out of one listing of a shop. A listing that leaves any doubt about its
 * ingredients, strength or form is left out, and its pack stays empty unless the page says it.
 */
import { brandOf, entryIdentity, formOf, identity, isSalt, isSaltOf, keyOf, releaseOf, renamed, type Entry, type Identity } from '../../src/market/identify.ts';
import { BY_SIZE } from '../../src/market/prices.ts';
import type { Listing } from './common.mts';

export interface Known {
  /** Ingredient names of the FDA list, longest first. */
  names: string[];
  /** FDA entries by brand. */
  brands: Map<string, Identity[]>;
}

export function known(entries: Entry[]): Known {
  const names = new Set<string>();
  const brands = new Map<string, Identity[]>();
  for (const entry of entries) {
    const read = entryIdentity(entry);
    if (!read) continue;
    const own = read.parts.map((part) => part.name);
    for (const name of own) names.add(name);
    const brand = brandOf(entry.brand, own);
    if (brand) brands.set(brand, [...(brands.get(brand) ?? []), read]);
  }
  return { names: [...names].filter((name) => name.length > 2 && !name.split(' ').every(isSalt)).sort((a, b) => b.length - a.length), brands };
}

export interface Read {
  medicine: Identity;
  brand: string;
  /** Pieces or containers the price is for. */
  pack?: number;
  /** What one container holds, in ml or g. */
  size?: number;
  /** One piece at a high price, on the word of the description alone. */
  doubtful?: boolean;
}

/** Some boxes are described as "1 pc". Few single pieces cost more than this. */
const DEAR = 300;
const BUNDLE = /(?<![\d.])\d{1,3}\s*(\+|plus)\s*\d{1,3}(?![\d.]|\s*(mg|mcg|g|iu|ml|%|\/))|\b(buy\s*\d|free|bundle|promo|twin ?pack|pack of|assorted|starter|kit|sulit)\b|\d\s*\+\s*\d+\s*(pcs|s)\b|\bx\s*\d+\s*(pcs|s|bottles?|boxes|box)?\s*$/i;
/** "30s", "100pcs", "7 tablets", "1 tablet only". "40 TAB" is part of a name. */
const COUNT = /(?<![\d./])(?:(\d+)\s*(?:'?s|pcs\.?|pieces|tablets|tabs|capsules|caps|softgels|sachets|vials|ampou?les|nebules|lozenges|bottles|patches|suppositories)|(1)\s*(?:pc\.?|piece|tablet|capsule|softgel|sachet|vial|ampou?le|nebule|lozenge|bottle|patch|suppository))(?![a-z\d])(?:\s+only)?/gi;
const AMOUNT = /(?<![a-z\d.])(\d+(?:[.,]\d+)*\s*\/\s*)*\d+(?:[.,]\d+)*\s*(?:mg|mcg|µg|μg|ug|gm|g|iu|units?|meq|%|ml)(?![a-z])(?:\s*(?:\/|\+|per|-|,|and)?\s*(?:\d+(?:[.,]\d+)*\s*)?(?:mg|mcg|µg|μg|ug|gm|g|iu|units?|meq|%|ml|dose|actuation|puff)(?![a-z]))*/i;
const FORM_WORD = /\b(film|fc|tab|tabs|tablets?|caps?|capsules?|softgel|syr|syrup|susp|suspension|solution|soln?|cream|crm|ointment|oint|gel|lotion|drops?|drps|inj|injection|vial|amp|ampou?le|neb|nebule|inhaler|powder|pow|granules|sachet|supp|suppository|patch|lozenges?|chewable|chew|oral|ophth|opth|nasal|sr|xr|er|mr|cr|od|for|forte?\s+syrup)\b/i;

const HOUSE = /^(tgp|ritemed|southstar drug)$/;
const PIECE = /tablet|capsule|softgel|suppository|patch|lozenge|sachet/;

/** The ingredient names said in the text, and where the first one starts. */
function saidNames(text: string, names: string[]): { said: string[]; at: number } {
  let rest = ` ${text.replace(/[^a-z0-9+&.%/-]+/g, ' ')} `;
  const said: string[] = [];
  let at = Infinity;
  for (const name of names) {
    // Most names are not there at all, and looking for plain words is far quicker.
    if (!rest.includes(name)) continue;
    const found = new RegExp(`(?<=[ +&/-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[ +&/,.-])`).exec(rest);
    if (!found) continue;
    said.push(name);
    at = Math.min(at, found.index - 1);
    let end = found.index + name.length;
    for (let next; (next = /^ ([a-z]+)(?= )/.exec(rest.slice(end))) && isSaltOf(name, next[1]!); ) end += next[0].length;
    // Blanked rather than cut out, so that places stay where they were.
    rest = rest.slice(0, found.index) + '#'.repeat(end - found.index) + rest.slice(end);
  }
  return { said, at };
}

const base = (name: string) => name.replace(/ (tartrate|succinate|arginine|erbumine|sodium|potassium|diethylamine|epolamine)$/, '');
const sameNames = (said: string[], medicine: Identity) => said.length === medicine.parts.length && medicine.parts.every((part) => said.includes(part.name) || said.includes(base(part.name)));
const numbers = (medicine: Identity) => medicine.parts.map((part) => parseFloat(part.amount)).sort((a, b) => a - b).join();

const tidy = (text: string) =>
  renamed(text.replace(/[–—‑]/g, '-'))
    // "125 mg - 5ml/60ml" is 125 mg in 5 ml, in a bottle of 60 ml.
    .replace(/(mg|mcg|g)\s*-\s*(\d+(?:\.\d+)?)\s*ml\s*\/\s*(\d+\s*ml)\b/g, '$1/$2ml $3')
    .replace(/\bone (tablet|capsule|sachet|softgel)\b/g, '1 $1')
    // "625 mg (500 mg/125 mg)": the parts, when they add up to the total.
    .replace(/(\d+(?:\.\d+)?)\s*(mg)\s*\((\d+(?:\.\d+)?\s*mg\s*\/\s*\d+(?:\.\d+)?\s*mg)\)/g, (whole, total, _unit, parts: string) =>
      (parts.match(/\d+(\.\d+)?/g) ?? []).reduce((sum, part) => sum + Number(part), 0) === Number(total) ? parts : whole,
    );

/** Sold by the strip or box even when a shop writes "1pc". */
const PACKED = /ethinylestradiol|estradiol|levonorgestrel|desogestrel|drospirenone|norethisterone|dienogest|cyproterone|lynestrenol|gestodene|norgest/;

export function readListing(source: string, listing: Listing, list: Known): Read | undefined {
  if (BUNDLE.test(listing.title)) return undefined;
  const title = tidy(listing.title.replace(/^\s*rx\s*:?/i, ''));
  // A shop that describes a medicine often starts with its generic name, strength and pack.
  const head = listing.text && !/^product overview/i.test(listing.text) ? tidy(listing.text.split(/reminder/i)[0]!.slice(0, 110)) : '';
  const inTitle = saidNames(title, list.names);
  const inHead = saidNames(head, list.names);
  // The description is only believed about names when it opens with one of them.
  const headNames = inHead.at < 3 ? inHead.said : [];
  if (inTitle.said.length && headNames.length && [...inTitle.said].sort().join() !== [...headNames].sort().join()) return undefined;
  const said = inTitle.said.length ? inTitle.said : headNames;
  // "A + B" must have been read as two names.
  const joined = (inTitle.said.length || !headNames.length ? title : head.split(/\d/)[0]!).split(/\s*[+&]\s*|\s+and\s+/).length;
  if (said.length && joined > 1 && said.length !== joined) return undefined;

  let form = formOf(title) ?? formOf(head);
  if (form === 'sachet' && /mg\s*\/\s*[\d.]*\s*ml/.test(title)) form = 'oral liquid';
  if (!form) return undefined;

  const counts = new Set<number>();
  const bare = (text: string, into: Set<number>) => text.replace(COUNT, (_, many, one) => (into.add(Number(many ?? one)), ' '));
  const stripped = bare(title, counts);
  const described = new Set<number>();
  const strippedHead = bare(head, described);
  // A shop's description is only believed about one piece; its other counts have been wrong.
  const fromTitle = counts.size > 0;
  // "1pc" above "28pcs/1 box" could be either.
  if (!fromTitle || (PIECE.test(form) && described.size > 0)) for (const count of described) counts.add(count);

  // Brand: the words before the ingredient, the form or the first number.
  const cut = Math.min(inTitle.at, FORM_WORD.exec(stripped)?.index ?? Infinity, /(?<![a-z])\d+(\.\d+)?\s*(mg|mcg|g\b|ml|%|iu)|\s\d+(\.\d+)?\s*\/|\(/.exec(stripped)?.index ?? Infinity, stripped.length);
  let brand = source === 'ritemed' ? 'ritemed' : brandOf(stripped.slice(0, cut), said);
  // "LOSARTAN TAB 50MG RITEMED"
  if (!brand && /\britemed\b/.test(title)) brand = 'ritemed';

  // A size that is not "per" something is what the container holds.
  const sizes = new Set<number>();
  const unsized = (text: string) =>
    BY_SIZE.test(form)
      ? text.replace(/(?<!(\/|\bper)\s*)(?<![\d./])(\d+(?:\.\d+)?)\s*(ml|g|l)(?![a-z])(?!\s*\/)/g, (_, _slash, value, unit) => (sizes.add(Number(value) * (unit === 'l' ? 1000 : 1)), ' '))
      : text;
  const strength = AMOUNT.exec(unsized(stripped))?.[0] ?? AMOUNT.exec(unsized(strippedHead))?.[0];
  if (!strength) return undefined;
  const headStrength = AMOUNT.exec(unsized(strippedHead))?.[0];

  // Further on, a description is only believed when it spells the release out.
  const release = `${title} ${head.split(/\d/)[0]} ${/\b(sustained|modified|extended|prolonged|controlled|delayed)\s*-?\s*release|\benteric\b/.exec(head)?.[0] ?? ''}`;
  // Millilitres beside the strength of an ampoule or nebule are what it holds.
  const held =
    form === 'injection' || form === 'nebule'
      ? [...`${stripped} ${headNames.length ? strippedHead : ''}`.replace(strength, ' ').matchAll(/(?<!(\/|\bper)\s*)(?<![\d./])(\d+(?:\.\d+)?)\s*ml(?![a-z])/g)].map((match) => Number(match[2]))
      : [];
  // A shop's own name stands on many medicines, of which the list may have one.
  const registered = HOUSE.test(brand) && said.length ? undefined : list.brands.get(brand)?.filter((entry) => entry.form === form);
  let medicine: Identity | undefined;
  if (registered?.length) {
    const fits = registered.filter((entry) => {
      if (said.length && !sameNames(said, entry)) return false;
      if (entry.release !== releaseOf(release, entry.parts.map((part) => part.name))) return false;
      const read = identity(entry.parts.map((part) => part.name), strength, form, release, held);
      // The order of two ingredients may differ from ours, and "per 5 ml" is often left unsaid.
      if (read && numbers(read) === numbers(entry) && keyOf({ ...read, parts: entry.parts, volume: entry.volume }) === keyOf(entry)) return true;
      if (form === 'injection' || form === 'nebule') return false;
      const written = [...strength.matchAll(/(\d+(?:\.\d+)?)\s*(mg|mcg|iu)/g)].map((match) => Number(match[1]) * (match[2] === 'mcg' ? 0.001 : 1)).sort((a, b) => a - b);
      if (written.length !== entry.parts.length) return false;
      if (entry.parts.every((part) => !part.amount.includes('/'))) return written.join() === numbers(entry);
      return false;
    });
    if (new Set(fits.map(keyOf)).size === 1) medicine = fits[0];
    else if (fits.length) return undefined;
    // A registered brand with another strength than any registered one is not trusted.
    else if (registered.some((entry) => said.length && sameNames(said, entry))) return undefined;
  }
  if (!medicine) {
    if (!said.length || (registered?.length ?? 0) > 0) return undefined;
    medicine = identity(said, strength, form, release, held);
    if (!medicine) return undefined;
  }
  // The title and the description must not say different strengths.
  if (headStrength && headStrength !== strength && headNames.length) {
    const other = identity(medicine.parts.map((part) => part.name), headStrength, form, release, held);
    if (other && numbers(other) !== numbers(medicine)) return undefined;
  }

  const each = listing.each?.toLowerCase();
  const count = counts.size === 1 ? [...counts][0] : undefined;
  // A bottle of tablets is not one tablet.
  if (counts.size > 1 || (PIECE.test(form) && /\bbottles?\b/.test(`${title} ${head}`))) return { medicine, brand };
  const size = sizes.size === 1 ? [...sizes][0] : undefined;
  let pack: number | undefined;
  const eachOne = !!each && /^(tablet|capsule|piece|sachet|patch)$/.test(each);
  // "30S" priced "per tablet" could be either.
  if (PIECE.test(form)) pack = eachOne ? (count && count > 1 ? undefined : 1) : count && count > 1 && !fromTitle ? undefined : count;
  else if (BY_SIZE.test(form)) pack = count ?? (each === 'bottle' || each === 'piece' || size ? 1 : undefined);
  else pack = each && /^(ampule|ampoule|vial|piece)$/.test(each) ? 1 : count;
  // Eye drops under 1 ml are single doses, sold several to a box.
  if (/eye/.test(form) && size !== undefined && size < 1) pack = undefined;
  if (PACKED.test(keyOf(medicine)) && PIECE.test(form) && !(count && count > 1)) pack = undefined;
  return { medicine, brand, pack, size, doubtful: PIECE.test(form) && pack === 1 && !each && !fromTitle && listing.price > DEAR };
}
