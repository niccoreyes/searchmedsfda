import { View } from 'react-native';

import { Button, IconButton } from './Button';
import { Emblem } from './Emblem';
import type { SheetProps } from './Sheet.types';
import { Heading } from './Text';
import { space } from './tokens';

type SheetHeaderProps = Pick<SheetProps, 'title' | 'icon' | 'onClose' | 'done'> & { id?: string };

/** Cancel on the leading edge and the main action on the trailing edge, as on iPhone. */
export const SheetHeader = ({ id, title, icon, onClose, done }: SheetHeaderProps) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.m, padding: space.l, paddingBottom: space.m }}>
    {done && <Button title="Cancel" onPress={onClose} />}
    {!done && icon && <Emblem icon={icon} size={36} />}
    <Heading {...(id && { id })} style={{ flexGrow: 1, flexShrink: 1, flexBasis: 80, textAlign: done ? 'center' : 'left' }}>
      {title}
    </Heading>
    {done ? (
      <Button title={done.title} kind="primary" disabled={done.disabled ?? false} onPress={done.onPress} />
    ) : (
      <IconButton round size="small" icon="close" label="Close" onPress={onClose} />
    )}
  </View>
);
