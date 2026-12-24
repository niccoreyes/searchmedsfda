import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

import { FONT_FILES } from './fonts';
import type { PhoneFont } from './phone';

let fonts: Promise<PhoneFont[]> | undefined;

/** Reads the fonts from the app package, to be put inside the web view and the printed document. */
export function loadPhoneFonts(): Promise<PhoneFont[]> {
  fonts ??= Promise.all(
    FONT_FILES.map(async ({ file, ...font }) => {
      const asset = Asset.fromModule(file as number);
      await asset.downloadAsync();
      return { ...font, base64: await new File(asset.localUri!).base64() };
    }),
  );
  fonts.catch(() => (fonts = undefined));
  return fonts;
}
