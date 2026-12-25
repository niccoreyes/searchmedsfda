import { unstable_createElement } from 'react-native';

import { typeScale, useColors } from './tokens';

export function Label({ children, htmlFor }: { children: string; htmlFor: string }) {
  const { inkFaint } = useColors();
  return unstable_createElement('label', {
    htmlFor,
    style: [typeScale.caption, { display: 'block', color: inkFaint, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', fontFamily: 'system-ui, sans-serif' }],
    children,
  });
}
