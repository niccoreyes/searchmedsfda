import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

export interface ChoiceProps {
  type: 'checkbox' | 'radio';
  /** Radios with the same group name exclude each other. */
  group?: string;
  label: string;
  checked: boolean;
  onPress: () => void;
  /** Its height as seen, when that is lower than a fingertip needs. */
  height?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}
