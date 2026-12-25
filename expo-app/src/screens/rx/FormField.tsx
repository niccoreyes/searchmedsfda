import { memo } from 'react';

import { form, useForm } from '../../form';
import type { PrescriptionFields } from '../../prescription';
import { focusField } from '../../ui/fields';
import { TextField, type TextFieldProps } from '../../ui/TextField';
import { useNeeded } from './lead';

type TextName = Exclude<keyof PrescriptionFields, 'patientSex' | 'date'>;
type FormFieldProps = Omit<TextFieldProps, 'id' | 'ref' | 'value' | 'onChangeText'> & {
  name: TextName;
  /** Where the keyboard's Next key goes. */
  next?: TextName;
};

/** A text field tied to one value of the prescription. */
export const FormField = memo(function FormField({ name, next, ...props }: FormFieldProps) {
  const value = useForm((rx) => rx[name]);
  const error = useNeeded(name, value.trim() !== '');
  return (
    <TextField
      id={name}
      value={value}
      onChangeText={(text) => form.update({ [name]: text })}
      {...(!props.multiline && {
        enterKeyHint: next ? 'next' : 'done',
        submitBehavior: next ? 'submit' : 'blurAndSubmit',
        onSubmitEditing: () => next && focusField(next),
      })}
      {...(error && { error })}
      {...props}
    />
  );
});
