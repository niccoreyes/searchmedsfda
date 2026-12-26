import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

export async function readAbbreviations(): Promise<string> {
  const asset = Asset.fromModule(require('../../assets/data/abbreviations.pack') as number);
  await asset.downloadAsync();
  return new File(asset.localUri!).text();
}
