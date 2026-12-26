import type { ComponentRef, ReactNode, Ref } from 'react';
import { Platform, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon } from './Icon';
import type { IconName } from './icons';
import { Text } from './Text';
import { slop } from './slop';
import { HEIGHT, radius, space, themed, useColors } from './tokens';

type Kind = 'primary' | 'secondary' | 'ghost' | 'danger' | 'erase' | 'quiet' | 'added';
/** `call` is the one round button that a sheet is about. */
type Size = 'call' | 'large' | 'normal' | 'small';

interface BaseProps {
  onPress: () => void;
  kind?: Kind;
  /** `small` inside cards and beside titles, `large` in an `ActionBar`. */
  size?: Size;
  disabled?: boolean;
  expanded?: boolean;
  /** To move the focus here. */
  ref?: Ref<ComponentRef<typeof View>>;
  style?: StyleProp<ViewStyle>;
}

interface ButtonProps extends BaseProps {
  title: string;
  /** Spoken instead of the title when the title alone is unclear. Must contain the title. */
  label?: string;
  icon?: IconName;
}

/** One `primary` per screen or card; `ghost` for minor actions; `danger` only for removing or deleting, and `erase` for the last word on it in a question; `added` for a choice that was made; `quiet` is coloured words
 * without a box, for messages and the lesser way on. */
export function Button({ title, label, icon, kind = 'secondary', size = 'normal', ...props }: ButtonProps) {
  const tone = useTone(kind);
  return (
    <Base label={label ?? title} kind={kind} size={size} {...props}>
      {icon && <Icon name={icon} size={size === 'small' ? 15 : 18} color={tone.color} />}
      <Text variant={size === 'small' ? 'smallButton' : 'button'} style={{ color: tone.color, textAlign: 'center', flexShrink: 1 }}>
        {title}
      </Text>
    </Base>
  );
}

/** A square button showing only an icon, so it always needs a spoken label. */
export function IconButton({ label, icon, kind = 'secondary', size = 'normal', plain, round, style, ...props }: BaseProps & { label: string; icon: IconName; plain?: boolean; round?: boolean }) {
  const tone = useTone(kind);
  return (
    <Base label={label} kind={kind} size={size} square round={round ?? false} plain={plain ?? false} style={style} {...props}>
      <Icon name={icon} size={size === 'small' ? 16 : size === 'call' ? 24 : 20} color={tone.color} />
    </Base>
  );
}

interface InnerProps extends BaseProps {
  label: string;
  square?: boolean;
  round?: boolean;
  plain?: boolean;
  children: ReactNode;
}

function Base({ label, kind = 'secondary', size = 'normal', square, round, plain, disabled = false, expanded, ref, onPress, style, children }: InnerProps) {
  const styles = useStyles();
  const tone = useTone(kind);
  const height = HEIGHT[size];
  return (
    <View style={style}>
      <Pressable
        {...slop(height)}
        ref={ref}
        role="button"
        aria-label={label}
        aria-expanded={expanded}
        aria-disabled={disabled}
        disabled={disabled}
        onPress={onPress}
        android_ripple={{ color: tone.ripple }}
        style={({ pressed }) => [
          styles.button,
          { minHeight: height, minWidth: height },
          size === 'small' && styles.small,
          square && { width: height, paddingHorizontal: 0 },
          !plain && styles[kind],
          round && { borderRadius: height / 2, borderColor: 'transparent' },
          pressed && Platform.OS !== 'android' && (kind === 'primary' ? styles.primaryPressed : kind === 'erase' ? styles.erasePressed : styles.pressed),
          disabled && styles.disabled,
        ]}
      >
        {children}
      </Pressable>
    </View>
  );
}

function useTone(kind: Kind) {
  const c = useColors();
  if (kind === 'primary') return { color: c.onPrimary, ripple: c.primaryPressed };
  if (kind === 'quiet' || kind === 'added') return { color: c.accent, ripple: c.line };
  if (kind === 'erase') return { color: c.dangerSoft, ripple: c.dangerLine };
  return { color: kind === 'danger' ? c.danger : kind === 'ghost' ? c.inkMuted : c.inkButton, ripple: c.line };
}

const useStyles = themed((c) => ({
  button: {
    // On phones it would become as tall as the space below it.
    flexGrow: Platform.OS === 'web' ? 1 : 0,
    overflow: Platform.OS === 'android' ? 'hidden' : 'visible',
    paddingHorizontal: space.l,
    paddingVertical: space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s,
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: radius.control,
  },
  small: { paddingHorizontal: space.m, gap: 5 },
  primary: { backgroundColor: c.primary, borderColor: c.primary },
  primaryPressed: { backgroundColor: c.primaryPressed },
  secondary: { backgroundColor: c.sunken, borderColor: c.line },
  ghost: { backgroundColor: c.surface, borderColor: c.line },
  danger: { backgroundColor: c.surface, borderColor: c.dangerLine },
  quiet: {},
  added: { backgroundColor: c.accentSoft, borderColor: c.accentLine },
  erase: { backgroundColor: c.danger, borderColor: c.danger },
  erasePressed: { opacity: 0.85 },
  pressed: { backgroundColor: c.line },
  disabled: { opacity: 0.45 },
}));
