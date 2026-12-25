import { unstable_createElement } from 'react-native';

import type { DateFieldProps } from './DateField.types';
import { FieldShell, useFieldStyles, useLabelRoom } from './FieldShell';

/** The browser's own date picker. */
export function DateField({ value, onChange, ...shell }: DateFieldProps) {
  const styles = useFieldStyles();
  const room = useLabelRoom(shell.hideLabel);
  return (
    <FieldShell {...shell}>
      {unstable_createElement('input', {
        id: shell.id,
        type: 'date',
        value,
        onChange: (event: { target: HTMLInputElement }) => onChange(event.target.value),
        ...(shell.hint && { 'aria-describedby': `${shell.id}-note` }),
        style: [styles.input, room, NATIVE],
      })}
    </FieldShell>
  );
}

const NATIVE = { width: '100%', boxSizing: 'border-box', margin: 0, fontFamily: 'system-ui, sans-serif', cursor: 'pointer' };
