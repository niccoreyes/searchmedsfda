import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

import type { PricePack } from './pricePack';

export async function readPricePack(): Promise<PricePack> {
  const asset = Asset.fromModule(require('../../assets/data/prices.pack') as number);
  await asset.downloadAsync();
  return JSON.parse(await new File(asset.localUri!).text());
}
