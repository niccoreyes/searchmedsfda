/** What a generic costs across its brands: by strength and form, and by maker. Nothing is estimated. */
import { amountsOf, termsOf } from '../drugs/units';
import { entryIdentity, ingredients, keyOf, type Entry } from './identify';
import { pricesOf, type Offer } from './prices';
import type { PricePack } from './pricePack';

export interface BrandRange {
  brand: string;
  low: number;
  high: number;
}

/** One strength and form of a generic. */
export interface Variety {
  key: string;
  /** "5 mg", "125 mg/5 mL". */
  strength: string;
  /** "Tablet", "Capsule, slow release". */
  form: string;
  /** What a price is for: "tablet", "mL". Empty when it is a whole pack. */
  unit: string;
  low: number;
  high: number;
  /** Cheapest first. */
  brands: BrandRange[];
  /** The highest price the government allows for one unit. */
  ceiling?: number;
}

export interface GenericPrices {
  /** "Amoxicillin + Clavulanate". */
  name: string;
  varieties: Variety[];
  /** Prices of packs whose size is not stated, which cannot be put beside the others. */
  leftOut: number;
  sellers: string[];
  /** The first and last day a price was read. */
  read: [from: string, to: string];
}

export interface MakerRange {
  /** Empty when the register has several, or none, for the brand. */
  maker: string;
  several: boolean;
  /** Empty for a price that names no brand. */
  brands: string[];
  low: number;
  high: number;
}

const indexes = new WeakMap<PricePack, Map<string, string[]>>();

/** The medicines of each set of ingredients. */
function indexOf(pack: PricePack) {
  let index = indexes.get(pack);
  if (!index) {
    index = new Map();
    for (const key of Object.keys(pack.medicines)) {
      const names = key.slice(0, key.indexOf('|'));
      index.set(names, [...(index.get(names) ?? []), key]);
    }
    indexes.set(pack, index);
  }
  return index;
}

/** How many of the first results say which generic a search is about. */
const FIRST = 50;

/**
 * The generic a search is about, and the one strength of it when an amount was typed. It is the generic
 * that was named, or else the one most of the first results are, as when a brand was typed.
 */
export function genericOf(pack: PricePack, query: string, rows: readonly Entry[]): { names: string; key?: string } | undefined {
  const terms = termsOf(query);
  if (!terms.length) return undefined;
  const index = indexOf(pack);
  const first = rows.slice(0, FIRST).map((row) => {
    const identity = entryIdentity(row);
    return identity && { names: identity.parts.map((part) => part.name).join('+'), key: keyOf(identity) };
  });
  const typed = ingredients(terms.filter((term) => !amountsOf(term)).join(' '))?.sort((a, b) => a.localeCompare(b)).join('+');
  const names = typed && index.has(typed) ? typed : most(first.map((one) => one?.names));
  if (!names || !index.has(names)) return undefined;
  const key = terms.some(amountsOf) ? most(first.flatMap((one) => (one?.names === names ? [one.key] : []))) : undefined;
  return { names, ...(key && pack.medicines[key] && { key }) };
}

/** What more than half of them are. */
function most(values: (string | undefined)[]): string | undefined {
  const counts = new Map<string, number>();
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].find(([, count]) => count > values.length / 2)?.[0];
}

const capital = (text: string) => text.replace(/^[a-z]/, (letter) => letter.toUpperCase());
const round = (value: number) => String(Number(value.toPrecision(6)));

/** "0.05mg" as "50 mcg", and a syrup by the teaspoon, the way they are prescribed. */
export function strengthText(strength: string, form: string, volume = ''): string {
  const spoon = form === 'oral liquid' && /\/ml/.test(strength) ? 5 : 1;
  const parts = strength.split('+').map((part) => {
    const [, value = '', unit = '', per = ''] = /^([\d.]+)([a-z%]+)(?:\/([a-z]+))?$/.exec(part) ?? [];
    if (!value) return part;
    const amount = Number(value) * spoon;
    const said = unit === 'mg' && amount < 1 ? `${round(amount * 1000)} mcg` : `${round(amount)} ${unit === 'iu' ? 'IU' : unit === 'meq' ? 'mEq' : unit}`;
    return per ? `${said}/${spoon > 1 ? `${spoon} ` : ''}${per === 'ml' ? 'mL' : per}` : said;
  });
  return parts.join(' + ') + (volume && `, ${volume} mL`);
}

const RELEASE: Record<string, string> = { mr: ', slow release', ec: ', enteric coated' };

export function rangesOf(pack: PricePack, names: string): GenericPrices | undefined {
  let leftOut = 0;
  const used: Offer[] = [];
  const varieties = (indexOf(pack).get(names) ?? []).flatMap((key): Variety[] => {
    const [, strength = '', form = '', release = '', volume = ''] = key.split('|');
    const { unit, offers } = pricesOf(pack, key, form);
    const sold = offers.filter((one) => pack.sources[one.source]![1] !== 'government');
    // Without a unit, as for inhalers, the price of the pack is all there is to compare.
    const amountOf = (one: Offer) => (unit ? one.perUnit : one.price);
    const brands = new Map<string, BrandRange>();
    for (const one of sold) {
      const amount = amountOf(one);
      if (amount === undefined) {
        leftOut++;
        continue;
      }
      used.push(one);
      const { low, high } = brands.get(one.brand) ?? { low: Infinity, high: 0 };
      brands.set(one.brand, { brand: one.brand, low: Math.min(low, amount), high: Math.max(high, amount) });
    }
    if (!brands.size) return [];
    const allowed = offers.flatMap((one) => (pack.sources[one.source]![1] === 'government' ? amountOf(one) ?? [] : []));
    const sorted = [...brands.values()].sort((a, b) => a.low - b.low || a.high - b.high);
    return [{
      key,
      strength: strengthText(strength, form, volume),
      form: capital(form) + (RELEASE[release] ?? ''),
      unit,
      ...ends(sorted),
      brands: sorted,
      ...(allowed.length && { ceiling: Math.min(...allowed) }),
    }];
  });
  if (!varieties.length) return undefined;
  const count = new Map<string, number>();
  for (const { form, brands } of varieties) count.set(form, (count.get(form) ?? 0) + brands.length);
  // The form with the most brands first, and in it the weakest strength.
  varieties.sort((a, b) => count.get(b.form)! - count.get(a.form)! || a.form.localeCompare(b.form) || size(a) - size(b) || a.key.localeCompare(b.key));
  const days = used.map((one) => one.read).sort();
  return {
    name: names.split('+').map(capital).join(' + '),
    varieties,
    leftOut,
    sellers: [...new Set(used.map((one) => pack.sources[one.source]![0]))].sort(),
    read: [days[0]!, days.at(-1)!],
  };
}

const size = ({ key }: Variety) => parseFloat(key.split('|')[1]!);
export const ends = (ranges: readonly { low: number; high: number }[]) => ({ low: Math.min(...ranges.map((one) => one.low)), high: Math.max(...ranges.map((one) => one.high)) });

/** The varieties sold by the unit that most brands are sold by. Prices of different units have no common range. */
export function commonest(varieties: readonly Variety[]): Variety[] {
  const units = new Map<string, number>();
  for (const { unit, brands } of varieties) units.set(unit, (units.get(unit) ?? 0) + brands.length);
  const unit = [...units].reduce((best, next) => (next[1] > best[1] ? next : best))[0];
  return varieties.filter((one) => one.unit === unit);
}

/** Who makes each brand of one strength and form, cheapest first. A brand of several makers stands by itself. */
export function byMaker(pack: PricePack, { key, brands }: Variety): MakerRange[] {
  const rows = new Map<string, MakerRange>();
  for (const { brand, low, high } of brands) {
    const id = `${key}|${brand}`;
    const maker = pack.makers[id] ?? '';
    const row = rows.get(maker || `|${brand}`);
    if (row) {
      row.brands.push(brand);
      Object.assign(row, ends([row, { low, high }]));
    } else rows.set(maker || `|${brand}`, { maker, several: pack.manyMakers.includes(id), brands: brand ? [brand] : [], low, high });
  }
  return [...rows.values()].sort((a, b) => a.low - b.low || a.high - b.high);
}
