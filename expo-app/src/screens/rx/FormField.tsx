import { memo } from 'react';

import { form, useForm } from '../../form';
import type { PrescriptionFields } from '../../prescription';
import { fields, focusField } from '../../ui/fields';
import { TextField, type TextFieldProps, type TextFieldRef } from '../../ui/TextField';
import { useNeeded } from './lead';

type TextName = Exclude<keyof PrescriptionFields, 'patientSex' | 'date' | 'followUp'>;
type FormFieldProps = Omit<TextFieldProps, 'id' | 'ref' | 'value' | 'onChangeText'> & {
  name: TextName;
  /** Where the keyboard's Next key goes. `items` is the box that adds a medicine or a test. */
  next?: TextName | 'items';
};

/** The box that adds a medicine or a test, whichever is on screen. */
export const itemsField = (input: TextFieldRef | null) => {
  if (input) fields.set('items', input);
  // Only its own: the other form may have registered its box already, as one gives way to the other.
  return () => void (fields.get('items') === input && fields.delete('items'));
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
