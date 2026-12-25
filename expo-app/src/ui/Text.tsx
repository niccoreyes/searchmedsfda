import { Text as NativeText, type TextProps as NativeTextProps } from 'react-native';

import { typeScale, useColors, type Colors } from './tokens';

interface TextProps extends NativeTextProps {
  variant?: keyof typeof typeScale;
  tone?: 'ink' | 'inkMuted' | 'inkFaint' | 'inkButton' | 'accent' | 'danger' | 'warning' | 'success' | 'info' | 'onPrimary' | 'onHeader';
}

export function Text({ variant = 'body', tone = 'ink', style, ...props }: TextProps) {
  const colors: Colors = useColors();
  return <NativeText style={[typeScale[variant], { color: colors[tone] }, style]} {...props} />;
}

/** `level` 2 names a screen or sheet, 3 a section. */
export const Heading = ({ level = 2, ...props }: TextProps & { level?: 1 | 2 | 3 }) => (
  <Text role="heading" aria-level={level} {...(level === 3 ? { variant: 'section', tone: 'inkMuted' } : { variant: 'heading' })} {...props} style={[level === 3 ? SECTION : TIGHT, props.style]} />
);
const SECTION = { textTransform: 'uppercase', letterSpacing: 0.7 } as const;
const TIGHT = { letterSpacing: -0.3 } as const;
