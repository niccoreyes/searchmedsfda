import { useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Text, type TextInput } from 'react-native';

import { inputText, space } from './tokens';

/** Below the last line, as in `useLabelRoom`. */
const BELOW = 5;

/**
 * A field of a phone grows with what is typed, but iOS leaves it as it was when the app puts in the text.
 * So the same text is laid out behind the field, unseen, and the field gets at least its height, up to the `maxHeight` of its style.
 */
export function useGrow(_field: RefObject<ComponentRef<typeof TextInput> | null>, on: boolean, text: string | undefined): { height?: number; measure: ReactNode } {
  const [height, setHeight] = useState<number>();
  if (!on) return { measure: null };
  return {
    height: height && height + BELOW,
    measure: (
      <Text aria-hidden importantForAccessibility="no-hide-descendants" onLayout={(event) => setHeight(Math.ceil(event.nativeEvent.layout.height))} style={UNSEEN}>
        {text || ' '}
      </Text>
    ),
  };
}

const UNSEEN = { ...inputText, position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: space.m, opacity: 0, pointerEvents: 'none' } as const;
