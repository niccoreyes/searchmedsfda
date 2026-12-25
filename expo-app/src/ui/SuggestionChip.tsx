import { Platform, Pressable } from 'react-native';

import { Icon } from './Icon';
import { slop } from './slop';
import { Text } from './Text';
import { HEIGHT, space, themed, useColors } from './tokens';

interface SuggestionChipProps {
  title: string;
  /** Why it is suggested, in quieter words after the title. */
  note?: string;
  label?: string;
  main?: boolean;
  onPress: () => void;
}

/** One answer to tap. `main` marks the most likely one. */
export function SuggestionChip({ title, note, label = title, main, onPress }: SuggestionChipProps) {
  const styles = useStyles();
  const c = useColors();
  return (
    <Pressable
      {...slop(HEIGHT.small)}
      role="button"
      aria-label={label}
      onPress={onPress}
      android_ripple={{ color: c.line }}
      style={({ pressed }) => [styles.chip, main && styles.main, pressed && Platform.OS !== 'android' && styles.pressed]}
    >
      {main && <Icon name="check" size={15} color={c.accent} />}
      <Text variant="label" tone={main ? 'accent' : 'inkButton'} style={{ flexShrink: 1 }}>
        {title}
        {note && <Text variant="small" tone="inkMuted">{`  ${note}`}</Text>}
      </Text>
    </Pressable>
  );
}

const useStyles = themed((c) => ({
  chip: {
    maxWidth: '100%',
    minHeight: HEIGHT.small,
    paddingHorizontal: 10,
    paddingVertical: space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: HEIGHT.small / 2,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.sunken,
  },
  main: { backgroundColor: c.accentSoft, borderColor: c.accentLine },
  pressed: { backgroundColor: c.line },
}));
