import { unstable_createElement, View } from 'react-native';

import { FieldShell, useFieldStyles, useLabelRoom } from './FieldShell';
import { Icon } from './Icon';
import type { SelectProps } from './Select.types';
import { HEIGHT, inset, space, useColors } from './tokens';

/** One of five or more choices: the browser's own list. */
export function Select<T extends string>({ options, value, onChange, slim, ...shell }: SelectProps<T>) {
  const { inkMuted } = useColors();
  const styles = useFieldStyles();
  const room = useLabelRoom(shell.hideLabel);
  return (
    <FieldShell {...shell}>
      {unstable_createElement('select', {
        id: shell.id,
        'aria-label': shell.label,
        value,
        onChange: (event: { target: HTMLSelectElement }) => onChange(event.target.value as T),
        style: [styles.input, room, NATIVE, slim && SLIM],
        children: options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.title}
          </option>
        )),
      })}
      <View style={ARROW}>
        <Icon name="down" size={16} color={inkMuted} />
      </View>
    </FieldShell>
  );
}

const ARROW = { position: 'absolute', right: space.m, top: 0, bottom: 0, justifyContent: 'center', pointerEvents: 'none' } as const;
const SLIM = { minHeight: HEIGHT.small + 2, paddingTop: 0, paddingBottom: 0, paddingLeft: inset - 1 };
const NATIVE = { appearance: 'none', paddingRight: 40, width: '100%', boxSizing: 'border-box', margin: 0, fontFamily: 'system-ui, sans-serif', cursor: 'pointer' };
