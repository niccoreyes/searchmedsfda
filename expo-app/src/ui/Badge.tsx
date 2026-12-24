import { View } from 'react-native';

import { Text } from './Text';
import { radius, space, themed } from './tokens';

/** A short fact about the thing it sits on, such as Rx, OTC or Expired. Not a control. */
export function Badge({ text, tone = 'neutral' }: { text: string; tone?: 'warning' | 'info' | 'success' | 'danger' | 'neutral' }) {
  const styles = useStyles();
  return (
    <View style={[styles.badge, styles[tone]]}>
      <Text variant="caption" tone={tone === 'neutral' ? 'inkMuted' : tone}>
        {text}
      </Text>
    </View>
  );
}

/** How many, on a navigation icon. The navigation button speaks the number. */
export function CountBadge({ count }: { count: number }) {
  const styles = useStyles();
  return (
    <View style={styles.count} aria-hidden>
      <Text variant="caption" maxFontSizeMultiplier={1.3} style={styles.countText}>
        {count > 99 ? '99+' : count}
      </Text>
    </View>
  );
}

const useStyles = themed((c) => ({
  badge: { alignSelf: 'flex-start', paddingHorizontal: space.s, paddingVertical: 2, borderRadius: radius.small },
  warning: { backgroundColor: c.warningSoft },
  info: { backgroundColor: c.infoSoft },
  success: { backgroundColor: c.successSoft },
  danger: { backgroundColor: c.dangerSoft },
  neutral: { backgroundColor: c.sunken },
  count: {
    position: 'absolute',
    top: -2,
    left: '54%',
    minWidth: 18,
    paddingHorizontal: space.xs,
    alignItems: 'center',
    borderRadius: radius.full,
    backgroundColor: c.count,
  },
  countText: { color: c.onCount },
}));
