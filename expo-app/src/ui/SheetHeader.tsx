import { View } from 'react-native';

import { Button, IconButton } from './Button';
import type { SheetProps } from './Sheet.types';
import { Heading } from './Text';
import { space } from './tokens';

/** Cancel on the leading edge and the main action on the trailing edge, as on iPhone. */
export const SheetHeader = ({ id, title, onClose, done }: Pick<SheetProps, 'title' | 'onClose' | 'done'> & { id?: string }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s, padding: space.m }}>
    {done && <Button title="Cancel" onPress={onClose} />}
    <Heading {...(id && { id })} style={{ flexGrow: 1, flexShrink: 1, flexBasis: 80, textAlign: done ? 'center' : 'left' }}>
      {title}
    </Heading>
    {done ? (
      <Button title={done.title} kind="primary" disabled={done.disabled ?? false} onPress={done.onPress} />
    ) : (
      <IconButton plain icon="close" label="Close" onPress={onClose} />
    )}
  </View>
);
