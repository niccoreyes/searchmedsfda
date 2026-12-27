import type { ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { Icon } from './Icon';
import { Heading, Text } from './Text';
import { elevation, radius, space, themed, useColors } from './tokens';

/** Rows that belong together, on one card. */
export function MenuGroup({ title, children }: { title: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.group}>
      <Heading level={3} style={styles.name}>{title}</Heading>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

interface MenuRowProps {
  title: string;
  subtitle: string;
  /** In browsers, the address of the screen it opens: the row is then a real link. */
  href?: string;
  onPress: () => void;
}

/** One entry: it opens a screen or a sheet. */
export function MenuRow({ title, subtitle, href, onPress }: MenuRowProps) {
  const styles = useStyles();
  const c = useColors();
  const platform =
    Platform.OS === 'web' && href
      ? ({ role: 'link', href } as object)
      : ({ role: 'button', onPress, android_ripple: { color: c.sunken } } as const);
  return (
    <Pressable {...platform} aria-label={title} accessibilityHint={subtitle} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.words}>
        <Text variant="strong">{title}</Text>
        <Text variant="small" tone="inkMuted">
          {subtitle}
        </Text>
      </View>
      <Icon name="next" size={20} color={c.inkFaint} />
    </Pressable>
  );
}

const useStyles = themed((c) => ({
  group: { gap: space.s, marginTop: space.xs },
  name: { paddingHorizontal: space.m + 2 },
  card: { borderRadius: radius.card, backgroundColor: c.surface, overflow: 'hidden', ...elevation.thumb },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: space.m + 2, paddingVertical: space.s, textDecorationLine: 'none' },
  pressed: { backgroundColor: c.sunken },
  words: { flex: 1, gap: 2 },
}));
