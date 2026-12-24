import { useState, type ComponentRef, type Ref } from 'react';
import { Platform, TextInput, View, type TextInputProps } from 'react-native';

import { IconButton } from './Button';
import { FieldShell, useFieldStyles, type FieldShellProps } from './FieldShell';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { useColors } from './tokens';

export type TextFieldRef = ComponentRef<typeof TextInput>;

export interface TextFieldProps extends Omit<TextInputProps, 'id' | 'style'>, FieldShellProps {
  icon?: IconName;
  /** Shows a button that empties the field. */
  onClear?: () => void;
  ref?: Ref<TextFieldRef>;
}

/** Give `multiline` for notes. Pass `inputMode`, `autoComplete` and `enterKeyHint` whenever they fit. */
export function TextField({ id, label, hideLabel, hint, error, box, icon, onClear, ref, onFocus, onBlur, ...input }: TextFieldProps) {
  const styles = useFieldStyles();
  const c = useColors();
  const [focused, setFocused] = useState(false);
  return (
    <FieldShell {...{ id, label, hint, error, box }} {...(hideLabel && { hideLabel })}>
      <View style={[styles.frame, error ? styles.invalid : null, focused && Platform.OS !== 'web' && styles.focused]} {...FOCUS_RING}>
        {icon && (
          <View style={styles.icon}>
            <Icon name={icon} color={c.inkMuted} />
          </View>
        )}
        <TextInput
          ref={ref}
          id={id}
          aria-label={label}
          placeholderTextColor={c.inkMuted}
          selectionColor={c.accent}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[styles.input, input.multiline && styles.tall]}
          {...(error || hint ? { 'aria-describedby': `${id}-note` } : {})}
          {...(error && { 'aria-invalid': true })}
          {...input}
        />
        {onClear && input.value ? <IconButton plain icon="close" label={`Clear ${label.toLowerCase()}`} onPress={onClear} /> : null}
      </View>
    </FieldShell>
  );
}

/** The browser page draws the focus ring around the whole frame, see `public/index.html`. */
const FOCUS_RING = { dataSet: { focusring: '' } } as object;
