import { Pressable, View } from 'react-native';

import type { Gap } from '../../gaps';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';
import { Text } from '../../ui/Text';
import { space, themed, TOUCH, useColors } from '../../ui/tokens';

interface GapsSheetProps {
  /** "Before you print". */
  title: string;
  /** "Print anyway". */
  anyway: string;
  gaps: Gap[];
  onClose: () => void;
  onFill: (gap: Gap) => void;
  onContinue: () => void;
}

/** Shown before a page leaves the app with something missing. The doctor may go on without it. */
export function GapsSheet({ title, anyway, gaps, onClose, onFill, onContinue }: GapsSheetProps) {
  const styles = useStyles();
  const c = useColors();
  const first = gaps[0]!;
  return (
    <Sheet
      visible
      title={title}
      icon="alert"
      onClose={onClose}
      footer={
        <View style={styles.actions}>
          <Button title={anyway} size="large" onPress={onContinue} style={GROW} />
          <Button title={first.field === 'signature' ? 'Sign' : 'Fill in'} kind="primary" size="large" onPress={() => onFill(first)} style={GROW} />
        </View>
      }
    >
      <View>
        <Text variant="small" tone="inkMuted">
          Missing on this page:
        </Text>
        {gaps.map((gap, i) => (
          <Pressable
            key={gap.field}
            role="button"
            aria-label={gap.detail ? `${gap.title}. ${gap.detail}` : gap.title}
            android_ripple={{ color: c.line }}
            onPress={() => onFill(gap)}
            style={({ pressed }) => [styles.row, i > 0 && styles.next, pressed && styles.pressed]}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="strong">{gap.title}</Text>
              {gap.detail && (
                <Text variant="small" tone="inkMuted">
                  {gap.detail}
                </Text>
              )}
            </View>
            <Icon name="next" size={18} color={c.accent} />
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

const GROW = { flexGrow: 1, flexBasis: 130 };

const useStyles = themed((c) => ({
  row: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.s },
  next: { borderTopWidth: 1, borderColor: c.line },
  pressed: { backgroundColor: c.sunken },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
}));
