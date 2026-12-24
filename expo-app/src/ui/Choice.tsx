import { Pressable } from 'react-native';

import type { ChoiceProps } from './Choice.types';

/** The behaviour shared by chips, segments and option lists. The look comes from `children`. */
export const Choice = ({ type, label, checked, onPress, style, children }: ChoiceProps) => (
  <Pressable role={type} aria-checked={checked} aria-label={label} onPress={onPress} style={style}>
    {children}
  </Pressable>
);
