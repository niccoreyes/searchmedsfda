import type { PricePack } from './pricePack';

/** Only fetched once a price is asked for. */
export async function readPricePack(): Promise<PricePack> {
  const response = await fetch(require('../../assets/data/prices.packgz') as string);
  if (!response.ok) throw new Error(`Prices: HTTP ${response.status}`);
  return new Response(response.body!.pipeThrough(new DecompressionStream('gzip'))).json();
}
