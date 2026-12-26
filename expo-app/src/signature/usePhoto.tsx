import { launchImageLibraryAsync } from 'expo-image-picker';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { PhonePage, type Ask } from '../rx-page/PhonePage';
import { clearPhotos } from './photos';
import type { PhotoReader } from './usePhoto.types';

/** The system's own photo picker, so the app never sees other photos. Pixels are read in a hidden web view. */
export function usePhoto(): PhotoReader {
  const [waiting, setWaiting] = useState<(ask: Ask) => void>();
  const page = useRef<Promise<Ask>>(undefined);
  return {
    async choose() {
      const { assets } = await launchImageLibraryAsync({ mediaTypes: 'images', base64: true, quality: 1 });
      const photo = assets?.[0];
      clearPhotos();
      return photo?.base64 ? `data:${photo.mimeType ?? 'image/jpeg'};base64,${photo.base64}` : undefined;
    },
    async findInk(source) {
      page.current ??= new Promise((resolve) => setWaiting(() => resolve));
      return (await page.current)<string | null>({ type: 'photo', source });
    },
    host: waiting && (
      <View pointerEvents="none" aria-hidden style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}>
        <PhonePage onReady={waiting} />
      </View>
    ),
  };
}
