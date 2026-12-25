import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

import type { LabPack } from './pack';

export async function readLabPack(): Promise<LabPack> {
  const asset = Asset.fromModule(require('../../assets/data/labs.pack') as number);
  await asset.downloadAsync();
  return JSON.parse(await new File(asset.localUri!).text());
}
