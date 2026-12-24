import { unstable_createElement } from 'react-native';

import { space, typeScale, useColors } from './tokens';

export function Label({ children, htmlFor }: { children: string; htmlFor: string }) {
  const { inkMuted } = useColors();
  return unstable_createElement('label', {
    htmlFor,
    style: [typeScale.label, { display: 'block', color: inkMuted, marginBottom: space.xs, fontFamily: 'system-ui, sans-serif' }],
    children,
  });
}
