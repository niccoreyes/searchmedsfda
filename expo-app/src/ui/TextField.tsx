import { useImperativeHandle, useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref, type RefObject } from 'react';
import { Platform, TextInput, View, type TextInputProps } from 'react-native';

import { IconButton } from './Button';
import { fields } from './fields';
import { FieldShell, useFieldStyles, useGrowRoom, useLabelRoom, type FieldShellProps } from './FieldShell';
import { useGrow } from './grow';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { useColors } from './tokens';

export type TextFieldRef = ComponentRef<typeof TextInput>;

export interface TextFieldProps extends Omit<TextInputProps, 'id' | 'style'>, FieldShellProps {
  icon?: IconName;
  /** Shows a button that empties the field. */
  onClear?: () => void;
  /** Stands where the clear button comes, while the field is empty. */
  end?: ReactNode;
  /** One paragraph that takes up to three lines. Enter still goes on, as in a field of one line. */
  grow?: boolean;
  ref?: Ref<TextFieldRef>;
}

/** With a real keyboard fields keep the focus after Enter: Safari would go on from the top of the page. */
export const REAL_KEYBOARD = Platform.OS === 'web' && typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;

/** Give `multiline` with `hideLabel` for notes, whose text would scroll under the label. With `numberOfLines` 1 it looks like any other field, and can grow. Pass `inputMode`, `autoComplete` and `enterKeyHint` whenever they fit. */
export function TextField({ id, label, shortLabel, hideLabel, hint, error, box, icon, onClear, end, grow = false, ref, onFocus, onBlur, ...input }: TextFieldProps) {
  const styles = useFieldStyles();
  const c = useColors();
  const room = useLabelRoom(hideLabel);
  const growRoom = useGrowRoom();
  const [focused, setFocused] = useState(false);
  const field = useRef<TextFieldRef>(null);
  useImperativeHandle(ref, () => field.current!, []);
  useLayoutEffect(() => {
    const own = field.current!;
    fields.set(id, own);
    // The next patient's field may have taken the name already.
    return () => void (fields.get(id) === own && fields.delete(id));
  }, [id]);
  const { height, measure } = useGrow(field, grow, input.value);
  // react-native-web only knows `blurOnSubmit`, and without it takes the focus away after Enter.
  const stays = input.submitBehavior === 'submit' || (REAL_KEYBOARD && input.submitBehavior === 'blurAndSubmit');
  const submit = { ...input, ...(stays && { submitBehavior: 'submit' as const, blurOnSubmit: false }) };
  return (
    <FieldShell {...{ id, label, shortLabel, hideLabel, hint, error, box, focused }}>
        {icon && (
          <View style={styles.icon}>
            <Icon name={icon} color={c.inkFaint} />
          </View>
        )}
        {measure}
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
          style={[styles.input, room, input.multiline && (input.numberOfLines === 1 ? styles.low : styles.tall), grow && growRoom, grow && height ? { minHeight: Math.min(Math.max(height, growRoom.minHeight ?? 0), growRoom.maxHeight) } : null]}
          {...(error || hint ? { 'aria-describedby': `${id}-note` } : {})}
          {...(error && { 'aria-invalid': true })}
          {...submit}
          {...(grow && oneParagraph(submit, field))}
        />
        {onClear && input.value ? <IconButton plain size="normal" icon="close" label={`Clear ${label.toLowerCase()}`} onPress={onClear} /> : input.value ? null : end}
    </FieldShell>
  );
}

/** Enter goes on instead of starting a line, and pasted lines become one paragraph. Browsers do neither by themselves. */
function oneParagraph({ value = '', onChangeText, onSubmitEditing, submitBehavior }: TextInputProps, field: RefObject<TextFieldRef | null>): TextInputProps {
  const next = () => {
    onSubmitEditing?.({ nativeEvent: { text: value } } as Parameters<NonNullable<typeof onSubmitEditing>>[0]);
    if (submitBehavior === 'blurAndSubmit') field.current?.blur();
  };
  return {
    multiline: true,
    rows: 1,
    onChangeText: (text) => {
      const joined = text.replace(/\s*\n\s*/g, ' ');
      // Some phone keyboards write the new line without a key.
      if (text.endsWith('\n') && joined.trimEnd() === value.trimEnd()) next();
      else onChangeText?.(joined);
    },
    ...(Platform.OS === 'web' && {
      onKeyPress: (event) => {
        const { key, isComposing, shiftKey } = event.nativeEvent as unknown as KeyboardEvent;
        if (key !== 'Enter' || shiftKey || isComposing) return;
        event.preventDefault();
        next();
      },
    }),
  };
}
