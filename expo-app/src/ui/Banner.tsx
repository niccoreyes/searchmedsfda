import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Emblem } from './Emblem';
import { Text } from './Text';
import { elevation, radius, space, themed } from './tokens';

const LOOK = {
  info: { icon: 'info', tone: 'accent' },
  success: { icon: 'check', tone: 'accent' },
  warning: { icon: 'alert', tone: 'warning', word: 'Caution' },
  danger: { icon: 'alert', tone: 'danger', word: 'Problem' },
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
  const look = LOOK[tone];
  return (
    <View role={tone === 'danger' ? 'alert' : 'status'} style={styles.banner}>
      <Emblem icon={look.icon} tone={look.tone} size={28} />
      <View style={[styles.text, text.length > 90 && styles.long]}>
        {'word' in look && (
          <Text variant="small" style={styles.word}>
            {look.word}
          </Text>
        )}
        <Text variant="small">{text}</Text>
      </View>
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
    backgroundColor: c.surface,
    ...elevation.thumb,
  },
  text: { flex: 1, minWidth: 150 },
  word: { fontWeight: '700' },
  // On a phone the button then goes below, not beside a narrow column of words.
  long: { minWidth: 230 },
}));
