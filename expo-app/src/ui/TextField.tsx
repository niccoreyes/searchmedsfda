import { useState, type ComponentRef, type Ref } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';

import { IconButton } from './Button';
import { FieldShell, useFieldStyles, useLabelRoom, type FieldShellProps } from './FieldShell';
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

/** Give `multiline` with `hideLabel` for notes, whose text would scroll under the label. Pass `inputMode`, `autoComplete` and `enterKeyHint` whenever they fit. */
export function TextField({ id, label, shortLabel, hideLabel, hint, error, box, icon, onClear, ref, onFocus, onBlur, ...input }: TextFieldProps) {
  const styles = useFieldStyles();
  const c = useColors();
  const room = useLabelRoom(hideLabel);
  const [focused, setFocused] = useState(false);
  return (
    <FieldShell {...{ id, label, shortLabel, hideLabel, hint, error, box, focused }}>
        {icon && (
          <View style={styles.icon}>
            <Icon name={icon} color={c.inkFaint} />
          </View>
        )}
        <TextInput
          ref={ref}
          id={id}
          aria-label={label}
          placeholderTextColor={c.inkFaint}
          selectionColor={c.accent}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[styles.input, room, input.multiline && styles.tall]}
          {...(error || hint ? { 'aria-describedby': `${id}-note` } : {})}
          {...(error && { 'aria-invalid': true })}
          {...input}
        />
        {onClear && input.value ? <IconButton plain size="normal" icon="close" label={`Clear ${label.toLowerCase()}`} onPress={onClear} /> : null}
    </FieldShell>
  );
}
