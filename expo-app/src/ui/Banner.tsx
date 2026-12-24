import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Icon } from './Icon';
import { Text } from './Text';
import { radius, space, themed, useColors } from './tokens';

const ICONS = { info: 'info', success: 'check', warning: 'alert', danger: 'alert' } as const;

interface BannerProps {
  tone?: keyof typeof ICONS;
  text: string;
  /** Usually one `Button`. */
  action?: ReactNode;
}

/** Something that stays true until it is dealt with. For a passing message use `showSnackbar`. */
export function Banner({ tone = 'info', text, action }: BannerProps) {
  const styles = useStyles();
  const c = useColors();
  return (
    <View role={tone === 'danger' ? 'alert' : 'status'} style={[styles.banner, styles[tone]]}>
      <Icon name={ICONS[tone]} color={c[tone]} />
      <Text variant="small" tone={tone} style={styles.text}>
        {text}
      </Text>
      {action}
    </View>
  );
}

const useStyles = themed((c) => ({
  banner: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.m, padding: space.m, borderRadius: radius.control },
  info: { backgroundColor: c.infoSoft },
  success: { backgroundColor: c.successSoft },
  warning: { backgroundColor: c.warningSoft },
  danger: { backgroundColor: c.dangerSoft },
  text: { flex: 1, minWidth: 160 },
}));
