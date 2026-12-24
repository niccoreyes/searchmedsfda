import { Text } from 'react-native';

import { text } from './theme';

/** On phones the field itself carries the spoken label, so this copy is hidden from it. */
export function Label({ children }: { children: string; htmlFor: string }) {
  return (
    <Text style={text.label} accessible={false} importantForAccessibility="no">
      {children}
    </Text>
  );
}
