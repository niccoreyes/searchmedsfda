import { Text as NativeText, type TextProps as NativeTextProps } from 'react-native';

import { typeScale, useColors, type Colors } from './tokens';

interface TextProps extends NativeTextProps {
  variant?: keyof typeof typeScale;
  tone?: 'ink' | 'inkMuted' | 'accent' | 'danger' | 'warning' | 'success' | 'info' | 'onPrimary' | 'onHeader';
}

export function Text({ variant = 'body', tone = 'ink', style, ...props }: TextProps) {
  const colors: Colors = useColors();
  return <NativeText style={[typeScale[variant], { color: colors[tone] }, style]} {...props} />;
}

/** `level` 2 names a screen or sheet, 3 a section. */
export const Heading = ({ level = 2, ...props }: TextProps & { level?: 1 | 2 | 3 }) => (
  <Text role="heading" aria-level={level} variant={level === 3 ? 'title' : 'heading'} {...props} />
);
