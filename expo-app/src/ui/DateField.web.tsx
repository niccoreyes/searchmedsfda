import { unstable_createElement } from 'react-native';

import type { DateFieldProps } from './DateField.types';
import { FieldShell, useFieldStyles } from './FieldShell';

/** The browser's own date picker. */
export function DateField({ value, onChange, ...shell }: DateFieldProps) {
  const styles = useFieldStyles();
  return (
    <FieldShell {...shell}>
      {unstable_createElement('input', {
        id: shell.id,
        type: 'date',
        value,
        onChange: (event: { target: HTMLInputElement }) => onChange(event.target.value),
        style: [styles.frame, styles.input, FRAME],
      })}
    </FieldShell>
  );
}

const FRAME = { borderWidth: 1, borderStyle: 'solid', width: '100%', boxSizing: 'border-box', fontFamily: 'system-ui, sans-serif' };
