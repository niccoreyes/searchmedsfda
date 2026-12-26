import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Emblem } from './Emblem';
import { Text } from './Text';
import { radius, space, themed } from './tokens';

const LOOK = {
  info: { icon: 'info', tone: 'accent' },
  success: { icon: 'check', tone: 'accent' },
  warning: { icon: 'alert', tone: 'warning' },
  danger: { icon: 'alert', tone: 'danger' },
} as const;

interface BannerProps {
  tone?: keyof typeof LOOK;
  text: string;
  /** Usually one small `Button`. */
  action?: ReactNode;
}

/** Something that stays true until it is dealt with. For a passing message use `showSnackbar`. */
export function Banner({ tone = 'info', text, action }: BannerProps) {
  const styles = useStyles();
  return (
    <View role={tone === 'danger' ? 'alert' : 'status'} style={styles.banner}>
      <Emblem {...LOOK[tone]} size={28} />
      <Text variant="small" style={[styles.text, text.length > 90 && styles.long]}>
        {text}
      </Text>
      {action}
    </View>
  );
}

const useStyles = themed((c) => ({
  banner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: space.m,
    paddingVertical: 10,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.surface,
  },
  text: { flex: 1, minWidth: 150 },
  // On a phone the button then goes below, not beside a narrow column of words.
  long: { minWidth: 230 },
}));
