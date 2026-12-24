import { unstable_createElement } from 'react-native';

import type { ChoiceProps } from './Choice.types';

/** A real checkbox or radio button lies invisibly over `children`, so every key works as usual. */
export const Choice = ({ type, group, label, checked, onPress, style, children }: ChoiceProps) =>
  unstable_createElement('label', {
    style: [{ boxSizing: 'border-box', position: 'relative', display: 'flex', cursor: 'pointer' }, style],
    dataSet: { focusring: '' },
    children: (
      <>
        <input
          type={type}
          name={group}
          aria-label={label}
          checked={checked}
          onChange={onPress}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, zIndex: 1, opacity: 0, cursor: 'pointer' }}
        />
        {children}
      </>
    ),
  });
