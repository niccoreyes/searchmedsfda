import { View } from 'react-native';

import { IconButton } from './Button';
import { Heading } from './Text';
import { space } from './tokens';

/** The top of a screen opened from another one. */
export const BackHeader = ({ title, back, onBack }: { title: string; back: string; onBack: () => void }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
    <IconButton kind="ghost" icon="back" label={`Back to ${back}`} onPress={onBack} />
    <Heading style={{ flex: 1 }}>{title}</Heading>
  </View>
);
