/** The file made by `scripts/build-price-data.mts` from data/prices.tsv. Short arrays, because it is downloaded. */
export interface PricePack {
  /** Per source: its name, and whether it is a shop, a maker's list or a government ceiling. */
  sources: Record<string, [string, 'shop' | 'maker' | 'government']>;
  /** By medicine (see `keyOf`): source, brand, title on the page, pack, size, price, promo, day read. */
  medicines: Record<string, PriceRow[]>;
  /** By registration number: the chain that sells an entry without a brand under its own name. */
  houses: Record<string, string>;
  /** Registration numbers of the entries a card shows a price for. */
  priced: string[];
  /** Medicines with a brand, as `key|brand`, that the register lists from several makers. A shop does not say which it sells. */
  manyMakers: string[];
}

export type PriceRow = [string, string, string, number, number, number, number, string];
