import { memo } from 'react';
import { StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';

import { form, useForm } from '../form';
import type { PrescriptionFields } from '../prescription';
import { Label } from './Label';
import { colors } from './theme';

type FieldProps = TextInputProps & { id: string; label: string; box?: StyleProp<ViewStyle> };

export function Field({ id, label, box, style, ...input }: FieldProps) {
  return (
    <View style={box}>
      <Label htmlFor={id}>{label}</Label>
      <TextInput
        id={id}
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        style={[inputStyle.input, input.multiline && inputStyle.tall, style]}
        {...input}
      />
    </View>
  );
}

/** A text field tied to one value of the prescription. */
export const FormField = memo(function FormField({
  name,
  ...props
}: Omit<FieldProps, 'id'> & { name: Exclude<keyof PrescriptionFields, 'patientSex'> }) {
  const value = useForm((rx) => rx[name]);
  return (
    <Field id={name} value={value} onChangeText={(next) => form.update({ [name]: next })} {...props} />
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
