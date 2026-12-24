import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { colors } from './theme';

interface ButtonProps {
  title: string;
  /** Spoken instead of the title when the title alone is unclear. */
  label?: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({ title, label, onPress, kind = 'secondary', disabled, style }: ButtonProps) {
  return (
    <Pressable
      role="button"
      accessibilityLabel={label ?? title}
      disabled={disabled ?? false}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        kind === 'primary' && styles.primary,
        (pressed || disabled) && styles.faded,
        style,
      ]}
    >
      <Text
        style={[
          styles.title,
          kind === 'primary' && styles.primaryTitle,
          kind === 'danger' && styles.dangerTitle,
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  primary: { backgroundColor: colors.teal, borderColor: colors.teal },
  faded: { opacity: 0.6 },
  title: { fontSize: 15, fontWeight: '600', color: colors.tealDark },
  primaryTitle: { color: '#fff' },
  dangerTitle: { color: colors.danger },
});
