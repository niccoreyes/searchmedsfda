import type { ComponentRef, ReactNode, Ref } from 'react';
import { Platform, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon } from './Icon';
import type { IconName } from './icons';
import { Text } from './Text';
import { radius, space, themed, TOUCH, useColors } from './tokens';

type Kind = 'primary' | 'secondary' | 'danger';

interface BaseProps {
  onPress: () => void;
  kind?: Kind;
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

/** One `primary` per screen; `danger` only for removing or deleting. */
export function Button({ title, label, icon, kind = 'secondary', ...props }: ButtonProps) {
  const tone = useTone(kind);
  return (
    <Base label={label ?? title} kind={kind} {...props}>
      {icon && <Icon name={icon} size={18} color={tone.color} />}
      <Text variant="label" style={{ color: tone.color, textAlign: 'center', flexShrink: 1 }}>
        {title}
      </Text>
    </Base>
  );
}

/** A square button showing only an icon, so it always needs a spoken label. */
export function IconButton({ label, icon, kind = 'secondary', plain, style, ...props }: BaseProps & { label: string; icon: IconName; plain?: boolean }) {
  const styles = useStyles();
  const tone = useTone(kind);
  return (
    <Base label={label} kind={kind} style={[styles.square, plain && styles.plain, style]} {...props}>
      <Icon name={icon} color={tone.color} />
    </Base>
  );
}

function Base({ label, kind = 'secondary', disabled = false, expanded, ref, onPress, style, children }: BaseProps & { label: string; children: ReactNode }) {
  const styles = useStyles();
  const tone = useTone(kind);
  return (
    // The outer view keeps the ripple inside the rounded corners on Android.
    <View style={[styles.clip, style]}>
      <Pressable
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
          kind === 'primary' && styles.primary,
          kind === 'primary' && pressed && styles.primaryPressed,
          kind !== 'primary' && pressed && Platform.OS !== 'android' && styles.pressed,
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
  return { color: kind === 'danger' ? c.danger : c.ink, ripple: c.line };
}

const useStyles = themed((c) => ({
  clip: { borderRadius: radius.control, overflow: Platform.OS === 'android' ? 'hidden' : 'visible', backgroundColor: c.sunken },
  button: {
    flexGrow: 1,
    minHeight: TOUCH,
    minWidth: TOUCH,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s,
    borderRadius: radius.control,
  },
  primary: { backgroundColor: c.primary },
  primaryPressed: { backgroundColor: c.primaryPressed },
  pressed: { backgroundColor: c.line },
  disabled: { opacity: 0.45 },
  square: { width: TOUCH, height: TOUCH },
  plain: { backgroundColor: 'transparent' },
}));
