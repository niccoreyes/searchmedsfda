import { Pressable } from 'react-native';

import type { ChoiceProps } from './Choice.types';
import { slop } from './slop';
import { TOUCH } from './tokens';

/** The behaviour shared by chips, segments and option lists. The look comes from `children`. */
export const Choice = ({ type, label, checked, mixed = false, onPress, height = TOUCH, style, children }: ChoiceProps) => (
  <Pressable role={type} aria-checked={mixed ? 'mixed' : checked} aria-label={label} onPress={onPress} {...slop(height)} style={style}>
    {children}
  </Pressable>
);
