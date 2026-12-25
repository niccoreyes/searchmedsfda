import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

import type { GamotPack } from './pack';

export async function readGamotPack(): Promise<GamotPack> {
  const asset = Asset.fromModule(require('../../assets/data/yakap.pack') as number);
  await asset.downloadAsync();
  return JSON.parse(await new File(asset.localUri!).text());
}
