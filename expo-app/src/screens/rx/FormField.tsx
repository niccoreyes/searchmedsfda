import { memo, useCallback } from 'react';

import { form, useForm } from '../../form';
import type { PrescriptionFields } from '../../prescription';
import { TextField, type TextFieldProps, type TextFieldRef } from '../../ui/TextField';

type TextName = Exclude<keyof PrescriptionFields, 'patientSex' | 'date'>;
type FormFieldProps = Omit<TextFieldProps, 'id' | 'ref' | 'value' | 'onChangeText'> & {
  name: TextName;
  /** Where the keyboard's Next key goes. `items` is the box that adds a medicine or a test. */
  next?: TextName | 'items';
};

const mounted = new Map<TextName | 'items', TextFieldRef>();
export const focusField = (name: TextName | 'items') => mounted.get(name)?.focus();

export const itemsField = (input: TextFieldRef | null) => {
  if (input) mounted.set('items', input);
  else mounted.delete('items');
};

/** A text field tied to one value of the prescription. */
export const FormField = memo(function FormField({ name, next, ...props }: FormFieldProps) {
  const value = useForm((rx) => rx[name]);
  const keep = useCallback(
    (input: TextFieldRef | null) => {
      if (input) mounted.set(name, input);
      else mounted.delete(name);
    },
    [name],
  );
  return (
    <TextField
      ref={keep}
      id={name}
      value={value}
      onChangeText={(text) => form.update({ [name]: text })}
      {...(!props.multiline && {
        enterKeyHint: next ? 'next' : 'done',
        submitBehavior: next ? 'submit' : 'blurAndSubmit',
        onSubmitEditing: () => next && mounted.get(next)?.focus(),
      })}
      {...props}
    />
  );
});
