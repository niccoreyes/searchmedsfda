import { unstable_createElement } from 'react-native';

import type { ChoiceProps } from './Choice.types';
import { TOUCH } from './tokens';

/** A real checkbox or radio button lies invisibly over `children`, so every key works as usual. */
export const Choice = ({ type, group, label, checked, mixed = false, onPress, height = TOUCH, style, children }: ChoiceProps) =>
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
          ref={(input) => {
            if (input) input.indeterminate = mixed;
          }}
          onChange={onPress}
          style={{ position: 'absolute', left: 0, top: -Math.ceil((TOUCH - height) / 2), width: '100%', height: `calc(100% + ${TOUCH - height}px)`, margin: 0, zIndex: 1, opacity: 0, cursor: 'pointer' }}
        />
        {children}
      </>
    ),
  });
