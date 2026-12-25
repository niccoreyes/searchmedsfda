/** The dated prices of the medicine an FDA entry stands for. Nothing is estimated. */
import { brandOf, entryIdentity, keyOf, type Entry, type Identity } from './identify.ts';
import type { PricePack, PriceRow } from './pack.ts';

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
  url: string;
}

export interface Prices {
  /** What one `perUnit` is of: "tablet", "mL", "g". */
  unit: string;
  /** Ceilings the government set, not what a shop asks. */
  government: Offer[];
  sameBrand: Offer[];
  otherBrands: Offer[];
}

/** Forms sold by what the container holds. */
export const BY_SIZE = /liquid|drops|cream|ointment|\bgel\b|lotion|shampoo|solution|nasal/;

function unitOf({ form, parts, volume }: Identity): string | undefined {
  if (BY_SIZE.test(form)) return /cream|ointment|gel|lotion/.test(form) ? 'g' : 'mL';
  // Inhalers differ in how many doses they hold.
  if (form.startsWith('inhaler')) return undefined;
  // "50 mg/ml" alone leaves open how much one vial or pen holds.
  if ((form === 'injection' || form === 'nebule') && volume === undefined && parts.some((part) => part.amount.endsWith('/ml'))) return undefined;
  return form.replace(/^.*\b(tablet|capsule)$/, '$1').replace('injection', 'vial or ampoule').replace('softgel', 'capsule');
}

function offer(identity: Identity, [source, brand, title, pack, size, price, promo, read, url]: PriceRow): Offer {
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
    url,
  };
}

/** Cheapest by the unit first; those without a certain pack come after. */
const byPrice = (a: Offer, b: Offer) => (a.perUnit ?? Infinity) - (b.perUnit ?? Infinity) || a.price - b.price || a.source.localeCompare(b.source);

export function pricesFor(pack: PricePack, entry: Entry): Prices | undefined {
  const identity = entryIdentity(entry);
  const rows = identity && pack.medicines[keyOf(identity)];
  if (!identity || !rows) return undefined;
  const brand = brandOf(entry.brand, identity.parts.map((part) => part.name));
  const offers = rows.map((row) => offer(identity, row)).sort(byPrice);
  const sold = offers.filter((one) => pack.sources[one.source]![1] !== 'government');
  return {
    unit: unitOf(identity) ?? '',
    government: offers.filter((one) => pack.sources[one.source]![1] === 'government'),
    sameBrand: sold.filter((one) => brand !== '' && one.brand === brand),
    otherBrands: sold.filter((one) => brand === '' || one.brand !== brand),
  };
}
