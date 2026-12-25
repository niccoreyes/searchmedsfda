import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Choice } from './Choice';
import { FieldShell, useFieldStyles, useLabelRoom } from './FieldShell';
import { Icon } from './Icon';
import type { SelectProps } from './Select.types';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { slop } from './slop';
import { HEIGHT, space, TOUCH, useColors } from './tokens';

/** One of five or more choices: a field that opens the list in a sheet. */
export function Select<T extends string>({ options, value, onChange, slim, ...shell }: SelectProps<T>) {
  const styles = useFieldStyles();
  const room = useLabelRoom(shell.hideLabel);
  const c = useColors();
  const [open, setOpen] = useState(false);
  const title = options.find((option) => option.value === value)?.title ?? '';
  return (
    <FieldShell {...shell}>
      <Pressable role="button" aria-label={`${shell.label}, ${title}`} aria-expanded={open} onPress={() => setOpen(true)} style={[styles.press, room, slim && { minHeight: HEIGHT.small + 2 }]} {...(slim && slop(HEIGHT.small + 4))}>
        <Text style={{ flex: 1 }}>{title}</Text>
        <Icon name="down" color={c.inkMuted} />
      </Pressable>
      <Sheet visible={open} title={shell.label} onClose={() => setOpen(false)}>
        {options.map((option) => (
          <Choice
            key={option.value}
            type="radio"
            label={option.title}
            checked={option.value === value}
            onPress={() => {
              onChange(option.value);
              setOpen(false);
            }}
            style={{ minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.m }}
          >
            <View style={{ width: 20 }}>{option.value === value && <Icon name="check" color={c.accent} />}</View>
            <Text variant={option.value === value ? 'strong' : 'body'}>{option.title}</Text>
          </Choice>
        ))}
      </Sheet>
    </FieldShell>
  );
}
