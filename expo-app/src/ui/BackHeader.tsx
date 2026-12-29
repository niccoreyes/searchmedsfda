import type { ReactNode } from 'react';
import { View } from 'react-native';

import { IconButton } from './Button';
import { Heading } from './Text';
import { space } from './tokens';

/** The top of a screen opened from another one. `children` are its few actions, at the end of the line. */
export const BackHeader = ({ title, back, onBack, children }: { title: string; back: string; onBack: () => void; children?: ReactNode }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
    <IconButton kind="ghost" icon="back" label={`Back to ${back}`} onPress={onBack} />
    <Heading style={{ flex: 1, marginLeft: space.xs }}>{title}</Heading>
    {children}
  </View>
);
