/** The dated prices of the medicine an FDA entry stands for. Nothing is estimated. */
import { brandOf, entryIdentity, keyOf, type Entry, type Identity } from './identify.ts';
import type { PricePack, PriceRow } from './pricePack.ts';

export interface Offer {
  source: string;
  brand: string;
  /** As the page or order words it. */
  title: string;
  /** Pieces or containers the price is for, when the page says so. */
  pack?: number;
  /** What one container holds, in ml or g. */
  size?: number;
  /** The regular price in pesos. */
  price: number;
  promo?: number;
  /** The price of one tablet, ml and so on, only when the pack is certain. */
  perUnit?: number;
  /** The day the page was read, YYYY-MM-DD. */
  read: string;
}

export interface Prices {
  /** What one `perUnit` is of: "tablet", "mL", "g". */
  unit: string;
  /** The brand asked about, or the chain that sells it under its own name. Empty for a generic with neither. */
  brand: string;
  /** The brand is that of a chain, and not in the register. */
  house: boolean;
  /** The register lists the brand from several makers. */
  anyMaker: boolean;
  /** Ceilings the government set, not what a shop asks. */
  government: Offer[];
  sameBrand: Offer[];
  otherBrands: Offer[];
}

/** Forms sold by what the container holds. */
export const BY_SIZE = /liquid|drops|cream|ointment|\bgel\b|lotion|shampoo|solution|nasal/;

function unitOf({ form }: Pick<Identity, 'form'>): string | undefined {
  if (BY_SIZE.test(form)) return /cream|ointment|gel|lotion/.test(form) ? 'g' : 'mL';
  // Inhalers differ in how many doses they hold.
  if (form.startsWith('inhaler')) return undefined;
  return form.replace(/^.*\b(tablet|capsule)$/, '$1').replace('injection', 'vial or ampoule').replace('softgel', 'capsule');
}

function offer(identity: Pick<Identity, 'form'>, [source, brand, title, pack, size, price, promo, read]: PriceRow): Offer {
  const unit = unitOf(identity);
  const count = BY_SIZE.test(identity.form) ? pack * size : pack;
  return {
    source,
    brand,
    title,
    pack: pack || undefined,
    size: size || undefined,
    price,
    promo: promo || undefined,
    perUnit: unit && count ? price / count : undefined,
    read,
  };
}

/** Cheapest by the unit first; those without a certain pack come after. */
const byPrice = (a: Offer, b: Offer) => (a.perUnit ?? Infinity) - (b.perUnit ?? Infinity) || a.price - b.price || a.source.localeCompare(b.source);

/** Every price of one medicine, with what a `perUnit` is of. */
export const pricesOf = (pack: PricePack, key: string, form: string): { unit: string; offers: Offer[] } => ({
  unit: unitOf({ form }) ?? '',
  offers: (pack.medicines[key] ?? []).map((row) => offer({ form }, row)).sort(byPrice),
});

export function pricesFor(pack: PricePack, entry: Entry & { reg?: string }): Prices | undefined {
  const identity = entryIdentity(entry);
  const key = identity && keyOf(identity);
  if (!identity || !key || !pack.medicines[key]) return undefined;
  const named = brandOf(entry.brand, identity.parts.map((part) => part.name));
  const brand = named || (pack.houses[entry.reg ?? ''] ?? '');
  const { unit, offers } = pricesOf(pack, key, identity.form);
  const sold = offers.filter((one) => pack.sources[one.source]![1] !== 'government');
  return {
    unit,
    brand,
    house: !named && brand !== '',
    anyMaker: pack.manyMakers.includes(`${key}|${brand}`),
    government: offers.filter((one) => pack.sources[one.source]![1] === 'government'),
    sameBrand: sold.filter((one) => brand !== '' && one.brand === brand),
    otherBrands: sold.filter((one) => brand === '' || one.brand !== brand),
  };
}

export interface OwnPrice {
  /** What one is of: "tablet", "mL". Empty when only the price of a whole pack is certain. */
  unit: string;
  low: number;
  high: number;
  /** The register lists this brand from several makers, and a shop does not say which it sells. */
  anyMaker: boolean;
  /** The chain that sells it under its own name, when the register gives no brand. */
  house: string;
}

/** What this very product costs: this brand, strength and form. Never the price of another brand. */
export function ownPrice({ unit, brand, house, sameBrand, anyMaker }: Prices): OwnPrice | undefined {
  const each = sameBrand.flatMap(({ perUnit }) => perUnit ?? []);
  const amounts = each.length ? each : sameBrand.map(({ price }) => price);
  return amounts.length ? { unit: each.length ? unit : '', low: Math.min(...amounts), high: Math.max(...amounts), anyMaker, house: house ? brand : '' } : undefined;
}

/** Which have the lowest price. Nothing unless at least two can be compared, by the same unit. */
export function lowestOf(prices: (Pick<OwnPrice, 'unit' | 'low'> | undefined)[]): Set<number> {
  const known = prices.flatMap((price, at) => (price ? [{ at, ...price }] : []));
  if (known.length < 2 || known.some(({ unit }) => !unit || unit !== known[0]!.unit)) return new Set();
  const low = Math.min(...known.map((price) => price.low));
  const those = known.filter((price) => price.low.toFixed(2) === low.toFixed(2));
  return those.length < known.length ? new Set(those.map(({ at }) => at)) : new Set();
}
