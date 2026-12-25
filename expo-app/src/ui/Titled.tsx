import type { ReactNode } from 'react';
import { View } from 'react-native';

/** Short words with a longer meaning, which is spoken in their place. Browsers also show it under the pointer. */
export const Titled = ({ title, children }: { title: string; children: ReactNode }) => (
  <View accessible role="img" aria-label={title}>
    {children}
  </View>
);
