import { useState } from 'react';
import { unstable_createElement } from 'react-native';

import type { DateFieldProps } from './DateField.types';
import { FieldShell, useFieldStyles, useLabelRoom } from './FieldShell';

/** The browser's own date picker. */
export function DateField({ value, onChange, ...shell }: DateFieldProps) {
  const styles = useFieldStyles();
  const room = useLabelRoom(shell.hideLabel);
  const [focused, setFocused] = useState(false);
  return (
    <FieldShell {...shell}>
      {unstable_createElement('input', {
        id: shell.id,
        type: 'date',
        value,
        onFocus: () => setFocused(true),
        onBlur: () => setFocused(false),
        onChange: (event: { target: HTMLInputElement }) => onChange(event.target.value),
        ...(shell.hint && { 'aria-describedby': `${shell.id}-note` }),
        // Safari writes today into an empty one, as if it were chosen.
        style: [styles.input, room, NATIVE, !value && !focused && { color: 'transparent' }],
      })}
    </FieldShell>
  );
}

const NATIVE = { width: '100%', boxSizing: 'border-box', margin: 0, fontFamily: 'system-ui, sans-serif', cursor: 'pointer' };
