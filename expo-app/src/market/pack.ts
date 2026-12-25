/** The file made by `scripts/build-price-data.mts` from data/prices.tsv. Short arrays, because it is downloaded. */
export interface PricePack {
  /** Per source: its name, and whether it is a shop, a maker's list or a government ceiling. */
  sources: Record<string, [string, 'shop' | 'maker' | 'government']>;
  /** By medicine (see `keyOf`): source, brand, title on the page, pack, size, price, promo, day read, address. */
  medicines: Record<string, PriceRow[]>;
}

export type PriceRow = [string, string, string, number, number, number, number, string, string];
