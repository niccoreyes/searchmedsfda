import { View } from 'react-native';

import { Icon } from './Icon';
import type { IconName } from './icons';
import { radius, themed, useColors } from './tokens';

export type EmblemTone = 'accent' | 'warning' | 'danger';

/** An icon on a soft disc, which gives messages, questions and sheets their colour. */
export function Emblem({ icon, tone = 'accent', size = 32 }: { icon: IconName; tone?: EmblemTone; size?: number }) {
  const styles = useStyles();
  const c = useColors();
  return (
    <View style={[styles.disc, styles[tone], { width: size, height: size }]}>
      <Icon name={icon} size={Math.round(size * 0.56)} color={c[tone]} />
    </View>
  );
}

const useStyles = themed((c) => ({
  disc: { flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full },
  accent: { backgroundColor: c.accentSoft },
  warning: { backgroundColor: c.warningSoft },
  danger: { backgroundColor: c.dangerSoft },
}));
