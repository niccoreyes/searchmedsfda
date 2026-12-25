import { useImperativeHandle, useLayoutEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { Platform, TextInput, View, type TextInputProps } from 'react-native';

import { IconButton } from './Button';
import { fields } from './fields';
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

/** With a real keyboard the field keeps the focus after Enter: Safari would go on from the top of the page. */
export const KEEPS_FOCUS = Platform.OS === 'web' && typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;

/** Give `multiline` with `hideLabel` for notes, whose text would scroll under the label. With `numberOfLines` 1 it looks like any other field, and can grow. Pass `inputMode`, `autoComplete` and `enterKeyHint` whenever they fit. */
export function TextField({ id, label, shortLabel, hideLabel, hint, error, box, icon, onClear, ref, onFocus, onBlur, ...input }: TextFieldProps) {
  const styles = useFieldStyles();
  const c = useColors();
  const room = useLabelRoom(hideLabel);
  const [focused, setFocused] = useState(false);
  const field = useRef<TextFieldRef>(null);
  useImperativeHandle(ref, () => field.current!, []);
  useLayoutEffect(() => {
    const own = field.current!;
    fields.set(id, own);
    // The next patient's field may have taken the name already.
    return () => void (fields.get(id) === own && fields.delete(id));
  }, [id]);
  return (
    <FieldShell {...{ id, label, shortLabel, hideLabel, hint, error, box, focused }}>
        {icon && (
          <View style={styles.icon}>
            <Icon name={icon} color={c.inkFaint} />
          </View>
        )}
        <TextInput
          ref={field}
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
          style={[styles.input, room, input.multiline && (input.numberOfLines === 1 ? styles.low : styles.tall)]}
          {...(error || hint ? { 'aria-describedby': `${id}-note` } : {})}
          {...(error && { 'aria-invalid': true })}
          {...input}
          {...(KEEPS_FOCUS && input.submitBehavior === 'blurAndSubmit' && { submitBehavior: 'submit' as const, blurOnSubmit: false })}
        />
        {onClear && input.value ? <IconButton plain size="normal" icon="close" label={`Clear ${label.toLowerCase()}`} onPress={onClear} /> : null}
    </FieldShell>
  );
}
