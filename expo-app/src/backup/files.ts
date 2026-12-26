import { File } from 'expo-file-system';
import { Platform } from 'react-native';

import { device } from '../store/device';
import type { PickedBackup } from './files.web';

export const saveFile = (name: string, content: Uint8Array<ArrayBuffer>, type: string): Promise<boolean> =>
  device.saveFile(name, content, type).catch(() => {
    throw new Error('The file could not be saved there. Try another place.');
  });
/** Phones say whether a place was chosen. */
export const SAVED = 'where you chose';

export async function pickBackup(): Promise<PickedBackup | undefined> {
  const picked = await File.pickFileAsync();
  if (picked.canceled) return undefined;
  const file = picked.result;
  return {
    size: file.size ?? 0,
    async read() {
      try {
        return await file.bytes();
      } finally {
        // iPhones hand over a copy. On Android it is the clinician's own file.
        if (Platform.OS === 'ios') file.delete();
      }
    },
  };
}
