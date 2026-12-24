import { memo, useCallback, type ComponentRef, type Ref } from 'react';
import { StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';

import { form, useForm } from '../form';
import type { PrescriptionFields } from '../prescription';
import { Label } from './Label';
import { colors } from './theme';

type InputRef = ComponentRef<typeof TextInput>;
type FieldProps = TextInputProps & {
  id: string;
  label: string;
  box?: StyleProp<ViewStyle>;
  ref?: Ref<InputRef>;
};

export function Field({ id, label, box, style, ref, ...input }: FieldProps) {
  return (
    <View style={box}>
      <Label htmlFor={id}>{label}</Label>
      <TextInput
        ref={ref}
        id={id}
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        style={[inputStyle.input, input.multiline && inputStyle.tall, style]}
        {...input}
      />
    </View>
  );
}

type TextName = Exclude<keyof PrescriptionFields, 'patientSex'>;
const mounted = new Map<TextName, InputRef>();

/** A text field tied to one value of the prescription. `next` is where the Next key goes. */
export const FormField = memo(function FormField({
  name,
  next,
  ...props
}: Omit<FieldProps, 'id' | 'ref'> & { name: TextName; next?: TextName }) {
  const value = useForm((rx) => rx[name]);
  const keep = useCallback(
    (input: InputRef | null) => {
      if (input) mounted.set(name, input);
      else mounted.delete(name);
    },
    [name],
  );
  return (
    <Field
      ref={keep}
      id={name}
      value={value}
      onChangeText={(text) => form.update({ [name]: text })}
      enterKeyHint={next ? 'next' : 'done'}
      submitBehavior={next ? 'submit' : 'blurAndSubmit'}
      onSubmitEditing={next && (() => mounted.get(next)?.focus())}
      {...props}
    />
  );
});

export const inputStyle = StyleSheet.create({
  input: {
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: 8,
    backgroundColor: colors.card,
    color: colors.ink,
    // iPhone browsers zoom the page when a smaller field gets the cursor.
    fontSize: 16,
  },
  tall: { minHeight: 70, textAlignVertical: 'top' },
});
