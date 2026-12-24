import { unstable_createElement } from 'react-native';

import { FieldShell, useFieldStyles } from './FieldShell';
import type { SelectProps } from './Select.types';

/** One of five or more choices: the browser's own list. */
export function Select<T extends string>({ options, value, onChange, ...shell }: SelectProps<T>) {
  const styles = useFieldStyles();
  return (
    <FieldShell {...shell}>
      {unstable_createElement('select', {
        id: shell.id,
        'aria-label': shell.label,
        value,
        onChange: (event: { target: HTMLSelectElement }) => onChange(event.target.value as T),
        style: [styles.frame, styles.input, FRAME],
        children: options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.title}
          </option>
        )),
      })}
    </FieldShell>
  );
}

const FRAME = { borderWidth: 1, borderStyle: 'solid', width: '100%', fontFamily: 'system-ui, sans-serif' };
